use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use tauri::State;

use super::{active_shop_identity, active_shop_kind, background_state, db, AppState};

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    id: String,
    revision: i64,
    product: String,
    url: String,
    spec: String,
    quantity: String,
    order_no: String,
    carrier: String,
    tracking_no: String,
    note: String,
}

fn ensure(connection: &Connection) -> Result<(), String> {
    connection
        .execute_batch(
            "CREATE TABLE IF NOT EXISTS purchase_tracking (
            id TEXT PRIMARY KEY, revision INTEGER NOT NULL, body TEXT NOT NULL
        );",
        )
        .map_err(|error| error.to_string())
}

fn shop_connection(
    state: &AppState,
    shop_id: &str,
    wb: Option<bool>,
) -> Result<Connection, String> {
    if wb == Some(true) {
        let connection = super::procurement_storage::connection(state, Some(shop_id))?;
        ensure(&connection)?;
        return Ok(connection);
    }
    let snapshot = background_state(state)?;
    if active_shop_kind(&snapshot)? != "cross_border"
        || active_shop_identity(&snapshot)?.0 != shop_id
    {
        return Err("请切换至对应的跨境店铺".into());
    }
    let connection = db(&snapshot)?;
    ensure(&connection)?;
    Ok(connection)
}

#[tauri::command]
pub fn purchase_tracking_list(
    state: State<'_, AppState>,
    shop_id: String,
    wb: Option<bool>,
) -> Result<Vec<Entry>, String> {
    let connection = shop_connection(&state, &shop_id, wb)?;
    let mut query = connection
        .prepare("SELECT body FROM purchase_tracking ORDER BY rowid DESC")
        .map_err(|error| error.to_string())?;
    let rows = query
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(|error| error.to_string())?;
    rows.map(|row| {
        let body = row.map_err(|error| error.to_string())?;
        serde_json::from_str(&body).map_err(|error| error.to_string())
    })
    .collect()
}

fn save(connection: &Connection, mut entry: Entry) -> Result<Entry, String> {
    for field in [
        &mut entry.product,
        &mut entry.url,
        &mut entry.spec,
        &mut entry.quantity,
        &mut entry.order_no,
        &mut entry.carrier,
        &mut entry.tracking_no,
        &mut entry.note,
    ] {
        *field = field.trim().to_owned();
    }
    if entry.product.is_empty() && entry.url.is_empty() {
        return Err("请填写商品名称或商品链接".into());
    }
    if !entry.url.is_empty() {
        let url = tauri::Url::parse(&entry.url).map_err(|_| "请填写完整的商品链接")?;
        if !matches!(url.scheme(), "https" | "http") || !url.has_host() {
            return Err("商品链接须为 HTTP 或 HTTPS 地址".into());
        }
    }
    if !entry.quantity.is_empty() && !matches!(entry.quantity.parse::<u32>(), Ok(1..)) {
        return Err("数量须为正整数".into());
    }
    let previous = entry.revision;
    entry.revision = previous.checked_add(1).ok_or("记录版本无效")?;
    let body = serde_json::to_string(&entry).map_err(|error| error.to_string())?;
    let changed = if previous == 0 {
        connection.execute(
            "INSERT INTO purchase_tracking (id, revision, body) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO NOTHING",
            params![entry.id, entry.revision, body],
        )
    } else {
        connection.execute(
            "UPDATE purchase_tracking SET revision=?2, body=?3 WHERE id=?1 AND revision=?4",
            params![entry.id, entry.revision, body, previous],
        )
    }.map_err(|error| error.to_string())?;
    if changed != 1 {
        return Err("记录已更新，请重新进入页面后再编辑".into());
    }
    Ok(entry)
}

#[tauri::command]
pub fn purchase_tracking_save(
    state: State<'_, AppState>,
    shop_id: String,
    wb: Option<bool>,
    entry: Entry,
) -> Result<Entry, String> {
    save(&shop_connection(&state, &shop_id, wb)?, entry)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn records_keep_their_own_tracking_number_and_reject_stale_edits() {
        let connection = Connection::open_in_memory().unwrap();
        ensure(&connection).unwrap();
        let entry = |id: &str| Entry {
            id: id.into(),
            revision: 0,
            product: "样品".into(),
            url: String::new(),
            spec: "蓝色".into(),
            quantity: "2".into(),
            order_no: "shared-order".into(),
            carrier: String::new(),
            tracking_no: String::new(),
            note: String::new(),
        };
        let mut first = save(&connection, entry("first")).unwrap();
        save(&connection, entry("second")).unwrap();
        first.tracking_no = " 001234 ".into();
        let old_version = serde_json::to_string(&first).unwrap();
        let saved = save(&connection, first).unwrap();
        assert_eq!(saved.tracking_no, "001234");
        assert!(save(&connection, serde_json::from_str(&old_version).unwrap()).is_err());
        let second_body: String = connection
            .query_row(
                "SELECT body FROM purchase_tracking WHERE id='second'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        let second: Entry = serde_json::from_str(&second_body).unwrap();
        assert!(second.tracking_no.is_empty());
    }
}
