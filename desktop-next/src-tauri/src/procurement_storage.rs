use std::{fs, path::PathBuf, time::Duration};

use rusqlite::Connection;

use super::{db, wb_shop_center, AppState};

pub(super) fn connection(state: &AppState, wb_shop_id: Option<&str>) -> Result<Connection, String> {
    let Some(shop_id) = wb_shop_id else {
        return db(state);
    };
    if shop_id.is_empty()
        || !shop_id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
    {
        return Err("WB 店铺 ID 无效".into());
    }
    let registry = wb_shop_center::db(state)?;
    let exists: bool = registry.query_row(
        "SELECT EXISTS(SELECT 1 FROM wb_shops WHERE id=?1 AND organization_id='local' AND platform='wildberries')",
        [shop_id],
        |row| row.get(0),
    ).map_err(|error| error.to_string())?;
    if !exists {
        return Err("WB 店铺不存在，请重新选择店铺".into());
    }
    let folder = state.data_dir.join("wb-v2").join("procurement");
    fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    let connection = Connection::open(folder.join(format!("{shop_id}.sqlite")))
        .map_err(|error| error.to_string())?;
    connection
        .busy_timeout(Duration::from_secs(5))
        .map_err(|error| error.to_string())?;
    connection
        .pragma_update(None, "foreign_keys", true)
        .map_err(|error| error.to_string())?;
    Ok(connection)
}

pub(super) fn export_folder(folder: PathBuf, wb_shop_id: Option<&str>) -> PathBuf {
    match wb_shop_id {
        Some(shop_id) => folder.join("wb").join(shop_id),
        None => folder,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wb_procurement_isolated_by_registered_shop() {
        let state = AppState {
            data_dir: std::env::temp_dir().join(format!("wb-procurement-{}", uuid::Uuid::new_v4())),
            active_shop_id: std::sync::Mutex::new(String::new()),
        };
        {
            let registry = wb_shop_center::db(&state).unwrap();
            registry
                .execute_batch(
                    "INSERT INTO wb_shops (id, organization_id, name, created_at, updated_at)
                 VALUES ('wb-a', 'local', 'A', '', ''), ('wb-b', 'local', 'B', '', '');",
                )
                .unwrap();
            let first = connection(&state, Some("wb-a")).unwrap();
            let second = connection(&state, Some("wb-b")).unwrap();
            first
                .execute_batch("CREATE TABLE shop_marker(id INTEGER);")
                .unwrap();
            assert!(second.prepare("SELECT * FROM shop_marker").is_err());
            assert!(connection(&state, Some("wb-missing")).is_err());
            assert!(connection(&state, Some("../outside")).is_err());
        }
        assert!(state
            .data_dir
            .file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("wb-procurement-"));
        fs::remove_dir_all(&state.data_dir).unwrap();
    }
}
