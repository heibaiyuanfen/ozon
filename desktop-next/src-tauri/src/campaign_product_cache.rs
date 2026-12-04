use rusqlite::{params, Connection, OptionalExtension};
use serde_json::Value;

use super::{json_text, performance_get};

fn ensure(c: &Connection) -> Result<(), String> {
    c.execute_batch(
        "CREATE TABLE IF NOT EXISTS campaign_product_cache (
            campaign_id TEXT PRIMARY KEY,
            products TEXT NOT NULL,
            synced_at TEXT NOT NULL
        );",
    )
    .map_err(|error| error.to_string())
}

pub(super) fn read(c: &Connection, id: &str) -> Result<Option<(Vec<Value>, String)>, String> {
    ensure(c)?;
    c.query_row(
        "SELECT products,synced_at FROM campaign_product_cache WHERE campaign_id=?1",
        [id],
        |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
    )
    .optional()
    .map_err(|error| error.to_string())?
    .map(|(body, synced)| {
        serde_json::from_str(&body)
            .map(|rows| (rows, synced))
            .map_err(|e| e.to_string())
    })
    .transpose()
}

fn store(c: &Connection, id: &str, products: &[Value]) -> Result<(), String> {
    ensure(c)?;
    c.execute(
        "INSERT INTO campaign_product_cache VALUES (?1,?2,CURRENT_TIMESTAMP)
         ON CONFLICT(campaign_id) DO UPDATE SET products=excluded.products,synced_at=excluded.synced_at",
        params![id, serde_json::to_string(products).map_err(|e|e.to_string())?],
    ).map_err(|e|e.to_string())?;
    Ok(())
}

pub(super) fn sync(c: &Connection, id: &str, token: &str) -> Result<(), String> {
    if id.is_empty() || !id.bytes().all(|byte| byte.is_ascii_digit()) {
        return Err("活动编号无效".into());
    }
    let mut products = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for page in 1..=50 {
        let response = performance_get(
            &format!("/api/client/campaign/{id}/v2/products?page={page}&pageSize=100"),
            token,
        )?;
        let items = response["products"]
            .as_array()
            .ok_or("Performance API 未返回活动商品")?;
        for item in items {
            let sku = json_text(item.get("sku"));
            if sku.is_empty() || !seen.insert(sku.clone()) {
                return Err("活动商品分页包含重复或无效 SKU".into());
            }
            products.push(serde_json::json!({
                "sku": sku, "title": json_text(item.get("title").or_else(|| item.get("name")))
            }));
        }
        if items.len() < 100 {
            return store(c, id, &products);
        }
    }
    Err("活动商品超过读取上限".into())
}

pub(super) fn search(c: &Connection, query: &str) -> Result<Vec<String>, String> {
    ensure(c)?;
    let query = query.trim().to_lowercase();
    let mut statement = c
        .prepare(
            "SELECT DISTINCT m.campaign_id
         FROM campaign_product_cache m
         JOIN json_each(m.products) AS item
         LEFT JOIN products p ON p.sku=json_extract(item.value,'$.sku')
         WHERE instr(lower(json_extract(item.value,'$.sku')),?1)>0
            OR instr(lower(COALESCE(p.offer_id,'')),?1)>0
            OR instr(lower(COALESCE(p.name,'')),?1)>0
            OR instr(lower(COALESCE(json_extract(item.value,'$.title'),'')),?1)>0
         ORDER BY m.campaign_id",
        )
        .map_err(|error| error.to_string())?;
    let rows = statement
        .query_map([query], |row| row.get(0))
        .map_err(|e| e.to_string())?;
    rows.collect::<Result<_, _>>().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn membership_search_uses_sku_title_and_offer_and_replaces_old_membership() {
        let c = Connection::open_in_memory().unwrap();
        c.execute_batch(
            "CREATE TABLE products(sku TEXT,offer_id TEXT,name TEXT);
                         INSERT INTO products VALUES ('001','ABC-Blue','蓝色商品');",
        )
        .unwrap();
        let rows = [serde_json::json!({"sku":"001","title":"Campaign title"})];
        store(&c, "10", &rows).unwrap();
        store(&c, "20", &rows).unwrap();
        for query in ["001", "abc-blue", "蓝色", "CAMPAIGN TITLE"] {
            assert_eq!(search(&c, query).unwrap(), ["10", "20"]);
        }
        store(&c, "10", &[]).unwrap();
        assert_eq!(search(&c, "001").unwrap(), ["20"]);
        assert!(read(&c, "10").unwrap().unwrap().0.is_empty());
        assert!(read(&c, "30").unwrap().is_none());
    }
}
