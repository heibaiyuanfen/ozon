use crate::{background_state, db, AppState, DateRange};
use chrono::NaiveDate;
use rusqlite::{params, Connection, Row};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Adjustment {
    id: Option<i64>,
    day: String,
    campaign_id: String,
    changes: String,
    reason: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JournalRow {
    #[serde(flatten)]
    entry: Adjustment,
    action_log_id: Option<i64>,
    created_at: Option<String>,
    status: Option<String>,
    campaign_name: Option<String>,
}

fn open_journal(state: &AppState, shop_id: &str) -> Result<Connection, String> {
    let snapshot = background_state(state)?;
    if snapshot
        .active_shop_id
        .lock()
        .map_err(|_| "店铺状态锁异常")?
        .as_str()
        != shop_id
    {
        return Err("店铺已切换，请重新打开广告调整日志".into());
    }
    let conn = db(&snapshot)?;
    ensure(&conn)?;
    Ok(conn)
}

pub(crate) fn ensure(conn:&Connection)->Result<(),String>{
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS ad_adjustment_journal (
            id INTEGER PRIMARY KEY,
            day TEXT NOT NULL,
            campaign_id TEXT NOT NULL,
            changes TEXT NOT NULL,
            reason TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ad_adjustment_journal_day ON ad_adjustment_journal(day);
        CREATE TABLE IF NOT EXISTS ad_adjustment_remarks (
            action_log_id INTEGER PRIMARY KEY,
            reason TEXT NOT NULL
        );",
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn date(value: &str) -> Result<NaiveDate, String> {
    NaiveDate::parse_from_str(value, "%Y-%m-%d").map_err(|_| "日期无效".into())
}

fn read_adjustment(row: &Row<'_>) -> rusqlite::Result<Adjustment> {
    Ok(Adjustment {
        id: row.get(0)?,
        day: row.get(1)?,
        campaign_id: row.get(2)?,
        changes: row.get(3)?,
        reason: row.get(4)?,
    })
}

#[tauri::command]
pub fn list_ad_adjustments(
    state: State<'_, AppState>,
    shop_id: String,
    range: DateRange,
) -> Result<Vec<JournalRow>, String> {
    let from = date(&range.from)?;
    let to = date(&range.to)?;
    if from > to {
        return Err("开始日期不能晚于结束日期".into());
    }
    let conn = open_journal(&state, &shop_id)?;
    let mut statement = conn
        .prepare(
            "SELECT j.id, j.day, j.campaign_id, j.changes, j.reason,
                    NULL AS log_id, NULL AS created_at, NULL AS status, c.name
             FROM ad_adjustment_journal j LEFT JOIN campaigns c ON c.campaign_id=j.campaign_id
             WHERE j.day BETWEEN ?1 AND ?2
             UNION ALL
             SELECT NULL, substr(l.created_at,1,10), l.campaign_id,
                    CASE l.action
                        WHEN 'budget' THEN '周预算：₽' || l.before_budget || ' → ₽' ||
                            COALESCE(NULLIF(l.requested_value,''), CAST(l.after_budget AS TEXT))
                        WHEN 'activate' THEN '开启广告'
                        WHEN 'deactivate' THEN '暂停广告'
                        ELSE trim(l.action || ' ' || l.requested_value)
                    END,
                    COALESCE(r.reason,''), l.id, l.created_at, l.status, c.name
             FROM campaign_action_logs l
             LEFT JOIN ad_adjustment_remarks r ON r.action_log_id=l.id
             LEFT JOIN campaigns c ON c.campaign_id=l.campaign_id
             WHERE l.created_at >= ?1 AND l.created_at < date(?2, '+1 day')
             ORDER BY 2 DESC, 7 DESC, 6 DESC, 1 DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map(params![from.to_string(), to.to_string()], |row| {
            Ok(JournalRow {
                entry: read_adjustment(row)?,
                action_log_id: row.get(5)?,
                created_at: row.get(6)?,
                status: row.get(7)?,
                campaign_name: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_ad_adjustment(
    state: State<'_, AppState>,
    shop_id: String,
    mut entry: Adjustment,
) -> Result<Adjustment, String> {
    entry.day = date(&entry.day)?.to_string();
    entry.campaign_id = entry.campaign_id.trim().to_owned();
    entry.changes = entry.changes.trim().to_owned();
    entry.reason = entry.reason.trim().to_owned();
    if entry.changes.is_empty() || entry.reason.is_empty() {
        return Err("请填写调整内容和调整原因".into());
    }
    let conn = open_journal(&state, &shop_id)?;
    if let Some(id) = entry.id {
        let updated = conn.execute(
            "UPDATE ad_adjustment_journal SET day=?1, campaign_id=?2, changes=?3, reason=?4 WHERE id=?5",
            params![entry.day, entry.campaign_id, entry.changes, entry.reason, id],
        ).map_err(|e| e.to_string())?;
        if updated == 0 {
            return Err("这条调整记录已不存在".into());
        }
    } else {
        conn.execute(
            "INSERT INTO ad_adjustment_journal(day, campaign_id, changes, reason) VALUES (?1, ?2, ?3, ?4)",
            params![entry.day, entry.campaign_id, entry.changes, entry.reason],
        ).map_err(|e| e.to_string())?;
        entry.id = Some(conn.last_insert_rowid());
    }
    Ok(entry)
}

#[tauri::command]
pub fn save_ad_adjustment_remark(
    state: State<'_, AppState>,
    shop_id: String,
    action_log_id: i64,
    reason: String,
) -> Result<(), String> {
    let conn = open_journal(&state, &shop_id)?;
    let written = conn
        .execute(
            "INSERT INTO ad_adjustment_remarks(action_log_id, reason)
         SELECT id, ?2 FROM campaign_action_logs WHERE id=?1
         ON CONFLICT(action_log_id) DO UPDATE SET reason=excluded.reason",
            params![action_log_id, reason.trim()],
        )
        .map_err(|e| e.to_string())?;
    if written == 0 {
        return Err("这条活动操作日志已不存在".into());
    }
    Ok(())
}
