use crate::{active_shop_identity, background_state, db, AppState};
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    id: String,
    time: String,
    category: String,
    target: String,
    changes: String,
    status: String,
    reason: String,
    revision: i64,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Archive {
    version: u8,
    shop_id: String,
    rows: Vec<Record>,
}

pub fn schema(c: &Connection) -> Result<(), String> {
    c.execute_batch("CREATE TABLE IF NOT EXISTS product_journal(
        id TEXT PRIMARY KEY, time TEXT NOT NULL, category TEXT NOT NULL,
        target TEXT NOT NULL, changes TEXT NOT NULL, status TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS journal_origin(id TEXT PRIMARY KEY);
        INSERT INTO journal_origin SELECT lower(hex(randomblob(16))) WHERE NOT EXISTS(SELECT 1 FROM journal_origin);")
        .map_err(|e|e.to_string())
}

pub fn install(c: &Connection) -> Result<(), String> {
    schema(c)?;
    let fields = [
        ("unit_cost_cny", "采购成本 ¥"),
        ("first_mile_cost", "头程 ₽"),
        ("weight_kg", "重量 kg"),
        ("length_cm", "长 cm"),
        ("width_cm", "宽 cm"),
        ("height_cm", "高 cm"),
        ("note", "备注"),
    ];
    for event in ["INSERT", "UPDATE"] {
        let mut parts = Vec::new();
        for (field, label) in fields {
            let before = if event == "INSERT" {
                "NULL".to_owned()
            } else {
                format!("OLD.{field}")
            };
            parts.push(format!("CASE WHEN {before} IS NOT NEW.{field} THEN '{label} '||coalesce({before},'—')||' → '||coalesce(NEW.{field},'—')||'  ' ELSE '' END"));
        }
        let changes = parts.join("||");
        c.execute_batch(&format!("CREATE TRIGGER IF NOT EXISTS journal_cost_{event} AFTER {event} ON product_costs
            WHEN length({changes})>0 BEGIN
            INSERT INTO product_journal(id,time,category,target,changes,status)
            VALUES(lower(hex(randomblob(16))),datetime('now','localtime'),'成本',NEW.sku,trim({changes}),'已保存');
            END;")).map_err(|e|e.to_string())?;
    }
    Ok(())
}

pub fn log(c: &Connection, category: &str, target: &str, changes: &str) -> Result<(), String> {
    c.execute(
        "INSERT INTO product_journal(id,time,category,target,changes,status)
        VALUES(?1,datetime('now','localtime'),?2,?3,?4,'已保存')",
        params![uuid::Uuid::new_v4().to_string(), category, target, changes],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

fn open(state: &AppState, shop: &str) -> Result<Connection, String> {
    let snapshot = background_state(state)?;
    if active_shop_identity(&snapshot)?.0 != shop {
        return Err("店铺已切换，请重新打开日志".into());
    }
    let c = db(&snapshot)?;
    crate::insights::ensure(&c)?;
    crate::ad_adjustment_journal::ensure(&c)?;
    collect(&c)?;
    Ok(c)
}

fn collect(c: &Connection) -> Result<(), String> {
    let origin: String = c
        .query_row("SELECT id FROM journal_origin", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;
    let tx = c.unchecked_transaction().map_err(|e| e.to_string())?;
    let sources=[
        ("product_price_action_logs","'price:'||id,created_at,'价格',sku||' '||offer_id,
            before_price||' → '||requested_price||' '||currency_code||'，原价 '||requested_old_price||'，最低价 '||requested_min_price,status,'' FROM product_price_action_logs"),
        ("ozon_promotion_action_logs","'promo:'||id,created_at,'促销',cast(product_id as text),
            '活动 '||action_id||' '||action||' 价格 '||coalesce(action_price,'—')||' 库存 '||coalesce(stock,'—'),status,'' FROM ozon_promotion_action_logs"),
        ("ad_adjustment_journal","'manual:'||id,day,'广告',campaign_id,changes,'手工补记',reason FROM ad_adjustment_journal"),
        ("campaign_action_logs","'ad:'||l.id,l.created_at,'广告',l.campaign_id||' '||coalesce(c.name,''),
            CASE l.action WHEN 'budget' THEN '周预算 ₽'||coalesce(l.before_budget,0)||' → ₽'||coalesce(nullif(l.requested_value,''),l.after_budget,'—')
            WHEN 'activate' THEN '开启广告' WHEN 'deactivate' THEN '暂停广告' ELSE trim(l.action||' '||l.requested_value) END,
            l.status,coalesce(r.reason,'') FROM campaign_action_logs l LEFT JOIN campaigns c ON c.campaign_id=l.campaign_id
            LEFT JOIN ad_adjustment_remarks r ON r.action_log_id=l.id"),
        ("cross_shop_bulk","'bulk:'||b.id||':'||j.key,datetime(json_extract(b.payload,'$.createdAt'),'unixepoch','localtime'),
            CASE WHEN json_extract(j.value,'$.warehouse') IS NULL THEN '价格' ELSE '库存' END,
            json_extract(j.value,'$.offer'),coalesce(json_extract(j.value,'$.warehouseName'),'')||' '||
            coalesce(json_extract(j.value,'$.before'),'—')||' → '||coalesce(json_extract(j.value,'$.after'),'—')||' '||
            coalesce(json_extract(j.value,'$.currency'),''),json_extract(j.value,'$.status'),'' FROM cross_shop_bulk b,
            json_each(b.payload,'$.rows') j WHERE json_extract(j.value,'$.status') IN ('accepted','rejected','unknown')"),
    ];
    for (table, query) in sources {
        if !tx
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name=?1)",
                [table],
                |r| r.get::<_, bool>(0),
            )
            .map_err(|e| e.to_string())?
        {
            continue;
        }
        let condition = if table == "cross_shop_bulk" {
            ""
        } else {
            "WHERE true"
        };
        tx.execute(
            &format!(
                "INSERT INTO product_journal(id,time,category,target,changes,status,reason)
            SELECT ?1||':'||{query} {condition} ON CONFLICT(id) DO UPDATE SET status=excluded.status
            WHERE product_journal.status<>excluded.status"
            ),
            [&origin],
        )
        .map_err(|e| e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn product_journal(state: State<AppState>, shop_id: String) -> Result<Archive, String> {
    let c = open(&state, &shop_id)?;
    let mut q=c.prepare("SELECT id,time,category,target,changes,status,reason,revision FROM product_journal ORDER BY time DESC,id DESC").map_err(|e|e.to_string())?;
    let rows = q
        .query_map([], |r| {
            Ok(Record {
                id: r.get(0)?,
                time: r.get(1)?,
                category: r.get(2)?,
                target: r.get(3)?,
                changes: r.get(4)?,
                status: r.get(5)?,
                reason: r.get(6)?,
                revision: r.get(7)?,
            })
        })
        .map_err(|e| e.to_string())?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| e.to_string())?;
    Ok(Archive {
        version: 1,
        shop_id,
        rows,
    })
}

#[tauri::command]
pub fn edit_product_journal(
    state: State<AppState>,
    shop_id: String,
    row: Record,
) -> Result<(), String> {
    let c = open(&state, &shop_id)?;
    let count=if row.id.is_empty(){
        if row.changes.trim().is_empty() || chrono::NaiveDate::parse_from_str(&row.time,"%Y-%m-%d").is_err(){return Err("请填写日期和调整内容".into());}
        c.execute("INSERT INTO product_journal VALUES(?1,?2,?3,?4,?5,'手工补记',?6,1)",
            params![uuid::Uuid::new_v4().to_string(),row.time,row.category,row.target,row.changes,row.reason])
    }else{
        c.execute("UPDATE product_journal SET reason=?1,revision=revision+1,
            changes=CASE WHEN status='手工补记' THEN ?2 ELSE changes END,
            target=CASE WHEN status='手工补记' THEN ?3 ELSE target END,
            time=CASE WHEN status='手工补记' THEN ?4 ELSE time END,
            category=CASE WHEN status='手工补记' THEN ?5 ELSE category END WHERE id=?6 AND revision=?7",
            params![row.reason,row.changes,row.target,row.time,row.category,row.id,row.revision])
    }.map_err(|e|e.to_string())?;
    if count != 1 {
        return Err("记录已更新，请刷新后重试".into());
    }
    Ok(())
}

#[tauri::command]
pub fn import_product_journal(
    state: State<AppState>,
    shop_id: String,
    archive: Archive,
) -> Result<usize, String> {
    if archive.version != 1 || archive.shop_id != shop_id {
        return Err("日志版本或店铺不匹配".into());
    }
    let c = open(&state, &shop_id)?;
    merge(&c, archive.rows)
}

fn merge(c: &Connection, rows: Vec<Record>) -> Result<usize, String> {
    let tx = c.unchecked_transaction().map_err(|e| e.to_string())?;
    let mut count = 0;
    for r in rows {
        if r.id.trim().is_empty()
            || r.revision < 0
            || r.changes.trim().is_empty()
            || r.time
                .get(..10)
                .and_then(|v| chrono::NaiveDate::parse_from_str(v, "%Y-%m-%d").ok())
                .is_none()
        {
            return Err("日志记录格式错误，已取消导入".into());
        }
        count+=tx.execute("INSERT INTO product_journal VALUES(?1,?2,?3,?4,?5,?6,?7,?8)
          ON CONFLICT(id) DO UPDATE SET reason=excluded.reason,revision=excluded.revision,
          time=excluded.time,category=excluded.category,target=excluded.target,changes=excluded.changes
          WHERE excluded.revision>product_journal.revision AND excluded.status=product_journal.status",
          params![r.id,r.time,r.category,r.target,r.changes,r.status,r.reason,r.revision]).map_err(|e|e.to_string())?;
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(count)
}

#[tauri::command]
pub fn export_product_journal(state: State<AppState>, shop_id: String) -> Result<String, String> {
    let snapshot = background_state(&state)?;
    let archive = product_journal(state, shop_id)?;
    if active_shop_identity(&snapshot)?.0 != archive.shop_id {
        return Err("店铺已切换".into());
    }
    crate::write_analysis_json(
        crate::ProductAnalysisJsonExport {
            file_name: format!("journal-{}", uuid::Uuid::new_v4()),
            payload: serde_json::to_value(archive).map_err(|e| e.to_string())?,
        },
        &crate::shop_exports(&snapshot)?.join("产品调整日志"),
        None,
    )
}

pub fn transfer_log(
    state: &AppState,
    shop: &str,
    offer: &str,
    category: &str,
    changes: &str,
) -> Result<(), String> {
    let registry = crate::read_registry(&state.data_dir)?;
    let target = registry
        .shops
        .iter()
        .find(|s| s.id == shop)
        .ok_or("目标店铺不存在")?;
    let conn = Connection::open_with_flags(
        state.data_dir.join(&target.database_file),
        rusqlite::OpenFlags::SQLITE_OPEN_READ_WRITE,
    )
    .map_err(|e| e.to_string())?;
    schema(&conn)?;
    log(&conn, category, offer, changes)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn record(id: &str, revision: i64) -> Record {
        Record {
            id: id.into(),
            time: "2026-01-01".into(),
            category: "广告".into(),
            target: "1".into(),
            changes: "预算调整".into(),
            status: "手工补记".into(),
            reason: revision.to_string(),
            revision,
        }
    }
    #[test]
    fn import_is_idempotent_and_rolls_back_invalid_batches() {
        let c = Connection::open_in_memory().unwrap();
        schema(&c).unwrap();
        assert_eq!(merge(&c, vec![record("a", 1)]).unwrap(), 1);
        assert_eq!(merge(&c, vec![record("a", 1)]).unwrap(), 0);
        assert_eq!(merge(&c, vec![record("a", 2)]).unwrap(), 1);
        assert_eq!(merge(&c, vec![record("a", 1)]).unwrap(), 0);
        assert!(merge(&c, vec![record("b", 1), record("", 1)]).is_err());
        assert_eq!(
            c.query_row("SELECT count(*) FROM product_journal", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
    #[test]
    fn cost_history_and_existing_ads_are_preserved() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(r#"CREATE TABLE product_costs(sku TEXT PRIMARY KEY,unit_cost_cny REAL,first_mile_cost REAL,weight_kg REAL,length_cm REAL,width_cm REAL,height_cm REAL,note TEXT);
            CREATE TABLE campaigns(campaign_id TEXT,name TEXT);
            CREATE TABLE campaign_action_logs(id INTEGER,created_at TEXT,campaign_id TEXT,action TEXT,before_budget REAL,requested_value TEXT,after_budget REAL,status TEXT);
            INSERT INTO campaign_action_logs VALUES(1,'2026-01-01','c','budget',10,'20',20,'success');
            CREATE TABLE cross_shop_bulk(id TEXT,payload TEXT);
            INSERT INTO cross_shop_bulk VALUES('b','{"createdAt":1700000000,"rows":[{"status":"accepted","offer":"A","before":1,"after":2}]}');"#).unwrap();
        install(&c).unwrap();
        crate::ad_adjustment_journal::ensure(&c).unwrap();
        crate::insights::ensure(&c).unwrap();
        c.execute_batch("INSERT INTO product_costs(sku,unit_cost_cny) VALUES('x',10);UPDATE product_costs SET unit_cost_cny=12;UPDATE product_costs SET unit_cost_cny=12;").unwrap();
        collect(&c).unwrap();
        collect(&c).unwrap();
        assert_eq!(
            c.query_row("SELECT count(*) FROM product_journal", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            4
        );
    }
}
