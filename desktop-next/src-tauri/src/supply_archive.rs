use super::{db, export_root, seller_post, shop_exports, supply_json_i64, AppState};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};

fn route(order: &serde_json::Value) -> Result<&'static str, String> {
    let rows = order["supplies"].as_array().ok_or("缺少子供应单")?;
    let mut modes = rows.iter().map(|s| s["is_crossdock"].as_bool());
    match modes.next().flatten() {
        Some(first) if modes.all(|v| v == Some(first)) => {
            Ok(if first { "越库" } else { "直送" })
        }
        _ => Err("供应单配送方式缺失或混合，请核对后再导出".into()),
    }
}

pub(super) fn batch(state: &AppState, id: i64) -> Result<PathBuf, String> {
    let shop = shop_exports(state)?;
    let folder = shop.file_name().ok_or("无法识别店铺")?;
    let path = |mode: &str| {
        export_root(state)
            .join(mode)
            .join(folder)
            .join(format!("供应单-{id}"))
    };
    for mode in ["越库", "直送"] {
        let p = path(mode);
        if p.is_dir() {
            return Ok(p);
        }
    }
    let c = db(state)?;
    let response = seller_post(
        &c,
        "/v3/supply-order/get",
        &serde_json::json!({"order_ids":[id]}),
    )?;
    let order = response["orders"]
        .as_array()
        .and_then(|rows| {
            rows.iter()
                .find(|o| supply_json_i64(o.get("order_id")) == id)
        })
        .ok_or("请检查当前店铺是否拥有该供应单")?;
    Ok(path(route(order)?))
}

pub(super) fn bundle(dir: &Path) -> Result<(), String> {
    let path = dir.with_extension("zip");
    let file = fs::File::create_new(&path).map_err(|e| e.to_string())?;
    let mut zip = zip::ZipWriter::new(file);
    for entry in fs::read_dir(dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        if !entry.file_type().map_err(|e| e.to_string())?.is_file()
            || entry.path().extension().is_none_or(|ext| ext != "pdf")
        {
            continue;
        }
        zip.start_file(
            entry.file_name().to_string_lossy(),
            zip::write::SimpleFileOptions::default(),
        )
        .map_err(|e| e.to_string())?;
        zip.write_all(&fs::read(entry.path()).map_err(|e| e.to_string())?)
            .map_err(|e| e.to_string())?;
    }
    zip.finish().map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn export_route() {
        for (mode, expected) in [(true, "越库"), (false, "直送")] {
            assert_eq!(
                route(&serde_json::json!({"supplies":[{"is_crossdock":mode}]})).unwrap(),
                expected
            );
        }
        assert!(route(&serde_json::json!({"supplies":[{}]})).is_err());
        assert!(route(
            &serde_json::json!({"supplies":[{"is_crossdock":true},{"is_crossdock":false}]})
        )
        .is_err());
    }
    #[test]
    fn export_zip() {
        let p = std::env::temp_dir().join(uuid::Uuid::new_v4().to_string());
        fs::create_dir(&p).unwrap();
        fs::write(p.join("箱唛.pdf"), b"test").unwrap();
        bundle(&p).unwrap();
        let file = p.with_extension("zip");
        let mut z = zip::ZipArchive::new(fs::File::open(&file).unwrap()).unwrap();
        assert_eq!(z.by_name("箱唛.pdf").unwrap().size(), 4);
        drop(z);
        fs::remove_file(file).unwrap();
        fs::remove_file(p.join("箱唛.pdf")).unwrap();
        fs::remove_dir(p).unwrap();
    }
}
