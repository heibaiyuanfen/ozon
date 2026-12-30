use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;

use super::{
    active_shop_identity, active_shop_kind, background_state, db, json_text, seller_post,
    seller_post_once, warehouse_switch, AppState,
};

#[derive(Deserialize)]
pub struct Input {
    stock: Option<i64>,
    warehouse_id: Option<i64>,
    multiplier: Option<f64>,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Change {
    offer: String,
    warehouse: Option<i64>,
    warehouse_name: String,
    before: Option<f64>,
    after: Option<f64>,
    currency: String,
    status: String,
    message: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    id: String,
    shop_name: String,
    created_at: i64,
    status: String,
    products: usize,
    #[serde(default)]
    stock_warehouse_id: Option<i64>,
    rows: Vec<Change>,
}

fn connection(state: &AppState, shop_id: &str) -> Result<(Connection, String), String> {
    let (id, name) = active_shop_identity(state)?;
    if id != shop_id || active_shop_kind(state)? != "cross_border" {
        return Err("请切换至对应的跨境店铺".into());
    }
    let c = db(state)?;
    c.execute_batch(
        "CREATE TABLE IF NOT EXISTS cross_shop_bulk (
        id TEXT PRIMARY KEY, status TEXT NOT NULL, payload TEXT NOT NULL
    );",
    )
    .map_err(|e| e.to_string())?;
    Ok((c, name))
}

#[derive(Serialize)]
pub struct StockWarehouse {
    id: i64,
    name: String,
}

fn writable_warehouse(warehouse: &Value) -> Option<StockWarehouse> {
    let id = warehouse_switch::id(warehouse, "id");
    (id > 0 && warehouse_switch::editable(warehouse) && warehouse["status"] == "created").then(
        || StockWarehouse {
            id,
            name: json_text(warehouse.get("name")),
        },
    )
}

fn writable_warehouses(c: &Connection) -> Result<Vec<StockWarehouse>, String> {
    Ok(warehouse_switch::warehouses(c)?
        .iter()
        .filter_map(writable_warehouse)
        .collect())
}

#[tauri::command]
pub async fn cross_shop_bulk_warehouses(
    shop_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<StockWarehouse>, String> {
    let snapshot = background_state(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (c, _) = connection(&snapshot, &shop_id)?;
        writable_warehouses(&c)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn stock_scope(plan: &Plan) -> Result<Option<i64>, String> {
    if plan.rows.iter().any(|row| {
        row.status == "pending"
            && row.warehouse.is_some()
            && row.warehouse != plan.stock_warehouse_id
    }) {
        return Err("库存预览未绑定同一个仓库，请重新选择仓库并预览".into());
    }
    Ok(plan.stock_warehouse_id)
}

fn items(value: &Value) -> Result<&Vec<Value>, String> {
    value
        .get("items")
        .or_else(|| value.pointer("/result/items"))
        .and_then(Value::as_array)
        .ok_or_else(|| "Ozon 未返回商品列表".into())
}

fn catalog(c: &Connection) -> Result<BTreeSet<String>, String> {
    let mut cursor = String::new();
    let mut offers = BTreeSet::new();
    loop {
        let response = seller_post(
            c,
            "/v3/product/list",
            &json!({"filter":{"visibility":"ALL"},"last_id":cursor,"limit":1000}),
        )?;
        let page = items(&response)?;
        for item in page {
            let offer = json_text(item.get("offer_id"));
            if offer.is_empty() || !offers.insert(offer) {
                return Err("整店目录含缺失或重复货号，请重新获取预览".into());
            }
        }
        let next = response
            .pointer("/result/last_id")
            .and_then(Value::as_str)
            .unwrap_or("");
        if page.is_empty() || next.is_empty() {
            break;
        }
        if next == cursor {
            return Err("商品目录分页未推进".into());
        }
        cursor = next.into();
    }
    Ok(offers)
}

fn prices(c: &Connection, offers: &[String]) -> Result<BTreeMap<String, Value>, String> {
    let response = seller_post(
        c,
        "/v5/product/info/prices",
        &json!({"filter":{"offer_id":offers},"cursor":"","limit":100}),
    )?;
    Ok(items(&response)?
        .iter()
        .map(|item| {
            (
                json_text(item.get("offer_id")),
                item.get("price").unwrap_or(item).clone(),
            )
        })
        .collect())
}

fn number(value: &Value) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_str()?.parse().ok())
        .filter(|n| n.is_finite())
}

fn multiplied(price: f64, factor: f64) -> Option<f64> {
    let result = (price * factor * 100.0).round() / 100.0;
    (price > 0.0 && result.is_finite() && result > 0.0).then_some(result)
}

fn row(offer: &str) -> Change {
    Change {
        offer: offer.into(),
        warehouse: None,
        warehouse_name: String::new(),
        before: None,
        after: None,
        currency: String::new(),
        status: "pending".into(),
        message: String::new(),
    }
}

fn stock_change(offer: &str, warehouse: &StockWarehouse, quantity: i64) -> Change {
    let mut change = row(offer);
    change.warehouse = Some(warehouse.id);
    change.warehouse_name = warehouse.name.clone();
    change.after = Some(quantity as f64);
    change
}

fn skip(mut change: Change, message: &str) -> Change {
    change.status = "skipped".into();
    change.message = message.into();
    change
}

fn sku_ids(item: &Value) -> BTreeSet<String> {
    item.get("sources")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter(|source| !json_text(source.get("source")).eq_ignore_ascii_case("fbo"))
        .filter_map(|source| source.get("sku"))
        .chain(item.get("sku"))
        .map(|sku| json_text(Some(sku)))
        .filter(|sku| sku.parse::<i64>().is_ok_and(|n| n > 0))
        .collect()
}

fn preview(c: &Connection, input: Input, shop_name: String) -> Result<Plan, String> {
    if input.stock.is_none() && input.multiplier.is_none() {
        return Err("请选择库存或价格操作".into());
    }
    if input.stock.is_some_and(|n| !(0..=1_000_000).contains(&n))
        || input.multiplier.is_some_and(|n| !n.is_finite() || n <= 0.0)
    {
        return Err("库存须为0至1000000的整数，倍率须大于0".into());
    }
    let warehouse = if input.stock.is_some() {
        let id = input.warehouse_id.ok_or("请先选择一个可写库存的仓库")?;
        Some(
            writable_warehouses(c)?
                .into_iter()
                .find(|warehouse| warehouse.id == id)
                .ok_or("所选仓库不可写或已停用，请重新选择")?,
        )
    } else {
        None
    };
    let offers: Vec<_> = catalog(c)?.into_iter().collect();

    let mut rows = Vec::new();
    for batch in offers.chunks(100) {
        let details = seller_post(c, "/v3/product/info/list", &json!({"offer_id":batch}))?;
        let details: BTreeMap<_, _> = items(&details)?
            .iter()
            .map(|item| (json_text(item.get("offer_id")), item))
            .collect();
        let eligible: Vec<_> = batch
            .iter()
            .filter(|offer| match details.get(*offer) {
                Some(item) if item["is_archived"] != true && item["is_autoarchived"] != true => {
                    true
                }
                _ => {
                    rows.push(skip(row(offer), "商品已归档或缺少平台商品详情"));
                    false
                }
            })
            .cloned()
            .collect();
        if eligible.is_empty() {
            continue;
        }
        if let Some(factor) = input.multiplier {
            let platform = prices(c, &eligible)?;
            for offer in &eligible {
                let mut change = row(offer);
                let Some(price) = platform.get(offer) else {
                    rows.push(skip(change, "平台没有返回当前价格"));
                    continue;
                };
                change.currency = json_text(price.get("currency_code"));
                change.before = number(&price["price"]);
                change.after = change.before.and_then(|value| multiplied(value, factor));
                if change.currency.is_empty() || change.after.is_none() {
                    rows.push(skip(change, "当前基础售价或币种无法确认"));
                } else if change.after == change.before {
                    rows.push(skip(change, "价格已等于目标值"));
                } else {
                    rows.push(change);
                }
            }
        }
        if let (Some(quantity), Some(warehouse)) = (input.stock, &warehouse) {
            if quantity == 0 {
                // A zero write is safe even when the stock-read endpoint omits the offer.
                rows.extend(
                    eligible
                        .iter()
                        .map(|offer| stock_change(offer, warehouse, 0)),
                );
                continue;
            }
            let by_offer: BTreeMap<_, _> = eligible
                .iter()
                .map(|offer| (offer, sku_ids(details[offer])))
                .collect();
            let skus: Vec<_> = by_offer
                .values()
                .flatten()
                .cloned()
                .collect::<BTreeSet<_>>()
                .into_iter()
                .collect();
            let mut stock = BTreeMap::<String, Vec<Value>>::new();
            for chunk in skus.chunks(100) {
                for entry in warehouse_switch::stocks_batch(c, chunk)? {
                    if warehouse_switch::id(&entry, "warehouse_id") == warehouse.id {
                        stock
                            .entry(json_text(entry.get("sku")))
                            .or_default()
                            .push(entry);
                    }
                }
            }
            for (offer, skus) in by_offer {
                let mut entries = skus.iter().filter_map(|sku| stock.get(sku)).flatten();
                let mut change = stock_change(offer, warehouse, quantity);
                let Some(entry) = entries.next() else {
                    rows.push(skip(change, "所选仓库没有该商品的库存记录"));
                    continue;
                };
                change.before = entry["free_stock"]
                    .as_i64()
                    .filter(|n| *n >= 0)
                    .map(|n| n as f64);
                if entries.next().is_some() || change.before.is_none() {
                    rows.push(skip(change, "平台仓库库存记录不明确"));
                } else if change.before == change.after {
                    rows.push(skip(change, "库存已等于目标值"));
                } else {
                    rows.push(change);
                }
            }
        }
    }
    Ok(Plan {
        id: uuid::Uuid::new_v4().to_string(),
        shop_name,
        created_at: chrono::Utc::now().timestamp(),
        status: "preview".into(),
        products: offers.len(),
        stock_warehouse_id: warehouse.map(|warehouse| warehouse.id),
        rows,
    })
}

fn save(c: &Connection, plan: &Plan) -> Result<(), String> {
    c.execute(
        "INSERT INTO cross_shop_bulk VALUES (?1,?2,?3)
        ON CONFLICT(id) DO UPDATE SET status=excluded.status,payload=excluded.payload",
        params![
            plan.id,
            plan.status,
            serde_json::to_string(plan).map_err(|e| e.to_string())?
        ],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn cross_shop_bulk_preview(
    shop_id: String,
    input: Input,
    state: State<'_, AppState>,
) -> Result<Plan, String> {
    let snapshot = background_state(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (c, name) = connection(&snapshot, &shop_id)?;
        let plan = preview(&c, input, name)?;
        save(&c, &plan)?;
        Ok(plan)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn submit(c: &Connection, rows: &mut [&mut Change], inventory: bool, clear_old: bool) {
    let mut payloads = Vec::new();
    for row in rows.iter() {
        let target = row.after.unwrap_or_default();
        payloads.push(if inventory {
            json!({"offer_id":row.offer,"warehouse_id":row.warehouse,"stock":target as i64})
        } else {
            json!({"offer_id":row.offer,"price":format!("{target:.2}"),"currency_code":row.currency,
                "auto_action_enabled":"UNKNOWN"})
        });
    }
    if clear_old && !inventory {
        for item in &mut payloads { item["old_price"] = json!("0"); }
    }
    let (path, body) = if inventory {
        ("/v2/products/stocks", json!({"stocks":payloads}))
    } else {
        ("/v1/product/import/prices", json!({"prices":payloads}))
    };
    let result = seller_post_once(c, path, &body);
    for row in rows {
        let receipt = result
            .as_ref()
            .ok()
            .and_then(|value| value["result"].as_array())
            .and_then(|list| {
                list.iter().find(|item| {
                    item["offer_id"] == row.offer
                        && (!inventory
                            || Some(warehouse_switch::id(item, "warehouse_id")) == row.warehouse)
                })
            });
        match receipt {
            Some(item)
                if item["updated"] == true
                    && !item["errors"].as_array().is_some_and(|e| !e.is_empty()) =>
            {
                row.status = "accepted".into();
                row.message = "平台已返回成功回执".into();
            }
            Some(item) => {
                row.status = "rejected".into();
                row.message = item.to_string();
            }
            None => {
                row.status = "unknown".into();
                row.message = result
                    .as_ref()
                    .err()
                    .cloned()
                    .unwrap_or_else(|| "平台缺少逐项回执，请核对".into());
            }
        }
    }
}

fn execute(c: &Connection, mut plan: Plan, clear_old: bool) -> Result<Plan, String> {
    if chrono::Utc::now().timestamp() - plan.created_at > 1800 {
        return Err("预览已超过30分钟，请重新生成".into());
    }
    if !plan.rows.iter().any(|row| row.status == "pending") {
        return Err("没有可提交的项目".into());
    }
    if let Some(id) = stock_scope(&plan)? {
        if !writable_warehouses(c)?
            .iter()
            .any(|warehouse| warehouse.id == id)
        {
            return Err("所选仓库已停用或不可写，请重新生成预览".into());
        }
    }

    c.execute(
        "UPDATE cross_shop_bulk SET status='interrupted' WHERE status='running'",
        [],
    )
    .map_err(|e| e.to_string())?;

    if c.execute(
        "UPDATE cross_shop_bulk SET status='running' WHERE id=?1 AND status='preview'
        AND NOT EXISTS (SELECT 1 FROM cross_shop_bulk WHERE status='running')",
        [&plan.id],
    )
    .map_err(|e| e.to_string())?
        != 1
    {
        return Err("预览已提交，或当前店铺有进行中或中断的批次，请核对历史".into());
    }
    plan.status = "running".into();
    for inventory in [true, false] {
        let indexes: Vec<_> = plan
            .rows
            .iter()
            .enumerate()
            .filter(|(_, row)| row.status == "pending" && row.warehouse.is_some() == inventory)
            .map(|(index, _)| index)
            .collect();
        for indexes in indexes.chunks(100) {
            let mut batch: Vec<_> = indexes
                .iter()
                .map(|&index| plan.rows[index].clone())
                .collect();
            if !inventory {
                let offers: Vec<_> = batch.iter().map(|row| row.offer.clone()).collect();
                match prices(c, &offers) {
                    Ok(current) => {
                        for row in &mut batch {
                            let same = current.get(&row.offer).is_some_and(|value| {
                                number(&value["price"]) == row.before
                                    && value["currency_code"] == row.currency
                            });
                            if current.get(&row.offer).is_some_and(|v|number(&v["price"])==row.after && v["currency_code"]==row.currency){
                                row.status="accepted".into();
                                row.message="已核对，当前价等于目标价".into();
                            } else if !same {
                                *row = skip(row.clone(), "售价或币种已变化，请重新预览");
                            }
                        }
                    }
                    Err(error) => {
                        for row in &mut batch {
                            *row = skip(row.clone(), &error);
                        }
                    }
                }
            }
            let mut pending: Vec<_> = batch
                .iter_mut()
                .filter(|row| row.status == "pending")
                .collect();
            if !pending.is_empty() {
                if !inventory {
                    for &index in indexes {
                        if plan.rows[index].status=="pending" {
                            plan.rows[index].status="unknown".into();
                            plan.rows[index].message="正在提交，需核对回执".into();
                        }
                    }
                    save(c,&plan)?;
                }
                submit(c, &mut pending, inventory, clear_old);
            }
            for (&index, row) in indexes.iter().zip(batch) {
                plan.rows[index] = row;
            }
            save(c, &plan)?;
        }
    }
    plan.status = "finished".into();
    save(c, &plan)?;
    Ok(plan)
}

#[tauri::command]
pub async fn cross_shop_bulk_execute(
    shop_id: String,
    plan_id: String,
    resume: Option<bool>,
    clear_old: Option<bool>,
    excluded: Option<Vec<String>>,
    confirmation: String,
    state: State<'_, AppState>,
) -> Result<Plan, String> {
    if confirmation != "确认整店修改" {
        return Err("请输入确认整店修改".into());
    }
    let snapshot = background_state(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (c, _) = connection(&snapshot, &shop_id)?;
        let database = c.path().ok_or("无法确定批次数据库路径")?;
        let lock = std::fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .write(true)
            .open(format!("{database}.bulk.lock"))
            .map_err(|e| e.to_string())?;
        lock.try_lock()
            .map_err(|_| "当前店铺已有整店批次正在执行")?;
        let payload: String = c
            .query_row(
                "SELECT payload FROM cross_shop_bulk WHERE id=?1 AND (status='preview' OR (?2 AND status IN ('finished','running','interrupted')))",
                params![plan_id,resume.unwrap_or(false)],
                |row| row.get(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .ok_or("预览不存在或已经提交")?;
        let mut plan: Plan = serde_json::from_str(&payload).map_err(|e| e.to_string())?;
        if resume.unwrap_or(false) {
            if plan.stock_warehouse_id.is_some() || plan.status=="preview" {return Err("只能续改已执行的售价批次".into());}
            let excluded=excluded.unwrap_or_default();
            for row in &mut plan.rows {
                if row.status=="rejected" || row.status=="pending" {
                    if excluded.contains(&row.offer) {
                        *row=skip(row.clone(),"手动跳过");
                    } else {
                        row.status="pending".into();
                    }
                }
            }
            plan.id=uuid::Uuid::new_v4().to_string();
            plan.created_at=chrono::Utc::now().timestamp();
            plan.status="preview".into();
            save(&c,&plan)?;
        }
        execute(&c, plan, clear_old.unwrap_or(false))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn cross_shop_bulk_latest(
    shop_id: String,
    state: State<'_, AppState>,
) -> Result<Option<Plan>, String> {
    let (c, _) = connection(&state, &shop_id)?;
    let saved = c
        .query_row(
            "SELECT status,payload FROM cross_shop_bulk WHERE status != 'preview' AND json_extract(payload,'$.stockWarehouseId') IS NULL ORDER BY rowid DESC LIMIT 1",
            [],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    saved
        .map(|(status, payload)| {
            let mut plan: Plan = serde_json::from_str(&payload).map_err(|e| e.to_string())?;
            plan.status = status;
            Ok(plan)
        })
        .transpose()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn multiplier_uses_base_price_and_rounds_to_cents() {
        assert_eq!(multiplied(100.0, 1.4), Some(140.0));
        assert_eq!(multiplied(12.99, 1.4), Some(18.19));
        assert_eq!(multiplied(0.0, 1.4), None);
    }

    #[test]
    fn stock_scope_rejects_previous_multi_warehouse_preview() {
        let mut stock = row("example");
        stock.warehouse = Some(7);
        let mut plan = Plan {
            id: "test".into(),
            shop_name: "test".into(),
            created_at: 0,
            status: "preview".into(),
            products: 1,
            stock_warehouse_id: None,
            rows: vec![stock, row("price")],
        };
        assert!(stock_scope(&plan).is_err());
        plan.stock_warehouse_id = Some(7);
        assert_eq!(stock_scope(&plan), Ok(Some(7)));
        plan.rows[0].warehouse = Some(8);
        assert!(stock_scope(&plan).is_err());
        assert!(writable_warehouse(&json!({"id":7,"kind":"ogl","status":"created"})).is_some());
        for kind in ["fbs", "rfbs", "ogl"] {
            assert!(writable_warehouse(&json!({"id":7,"kind":kind,"status":"created"})).is_some());
        }
        assert!(writable_warehouse(&json!({"id":7,"kind":"ogl","status":"disabled"})).is_none());
        assert!(writable_warehouse(&json!({"id":7,"kind":"fbp","status":"created"})).is_none());
    }

    #[test]
    fn zero_stock_write_is_bound_to_offer_and_warehouse_without_a_previous_quantity() {
        let warehouse = StockWarehouse {
            id: 1020005034968830,
            name: "ozon".into(),
        };
        let change = stock_change("ob-3281244431", &warehouse, 0);
        assert_eq!(change.offer, "ob-3281244431");
        assert_eq!(change.warehouse, Some(warehouse.id));
        assert_eq!(change.before, None);
        assert_eq!(change.after, Some(0.0));
        assert_eq!(change.status, "pending");
    }
}

fn csv_field(value: &str) -> String {
    let prefix = if value.trim_start().starts_with(['=', '+', '-', '@']) { "'" } else { "" };
    format!("\"{prefix}{}\"", value.replace('"', "\"\""))
}

#[tauri::command]
pub async fn export_bulk_issues(shop_id: String, plan_id: String, state: State<'_,AppState>) -> Result<String,String> {
    let snapshot = background_state(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let (c, name)=connection(&snapshot,&shop_id)?;
        let payload:String=c.query_row("SELECT payload FROM cross_shop_bulk WHERE id=?1",[&plan_id],|r|r.get(0)).map_err(|e|e.to_string())?;
        let plan:Plan=serde_json::from_str(&payload).map_err(|e|e.to_string())?;
        let rows:Vec<_>=plan.rows.iter().filter(|r|r.status!="accepted" && r.warehouse.is_none()).collect();
        if rows.is_empty(){return Err("没有异常商品".into())}
        let mut metadata=BTreeMap::new();
        let offers:Vec<_>=rows.iter().map(|r|&r.offer).collect();
        for group in offers.chunks(100){
            let Ok(result)=seller_post(&c,"/v3/product/info/list",&json!({"offer_id":group})) else {break};
            let Ok(list)=items(&result) else {break};
            for item in list{metadata.insert(json_text(item.get("offer_id")),item.clone());}
        }
        let mut csv=String::from("\u{feff}店铺,货号,SKU,商品ID,商品名称,原价,目标价,币种,状态,原因,原始回执,批次\r\n");
        let mut missing=0;
        for row in &rows{
            let item=metadata.get(&row.offer);
            let get=|key:&str|json_text(item.and_then(|v|v.get(key)));
            let mut sku=get("sku");
            if sku.is_empty(){sku=json_text(item.and_then(|v|v.pointer("/sources/0/sku")));}
            let mut product_id=get("id");
            let mut title=get("name");
            if sku.is_empty()||title.is_empty(){
                if let Ok((s,id,t))=c.query_row("SELECT sku,COALESCE(product_id,''),COALESCE(name,'') FROM products WHERE offer_id=?1 LIMIT 1",[&row.offer],|r|Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?))){
                    if sku.is_empty(){sku=s} if product_id.is_empty(){product_id=id} if title.is_empty(){title=t}
                }
            }
            if sku.is_empty()||title.is_empty(){missing+=1;}
            let status=match row.status.as_str(){"unknown"=>"待核对","rejected"=>"未成功","pending"=>"待提交",_=>"未修改"};
            let reason=if row.message.contains("10060"){"连接超时 10060"}else if row.message.contains("discount_for_"){"折扣幅度不足"}else if row.message.contains("Old price is less"){"划线价低于售价"}else{&row.message};
            let price=|x:Option<f64>|x.map(|v|format!("{v:.2}")).unwrap_or_default();
            let values=[name.clone(),row.offer.clone(),sku,product_id,title,price(row.before),price(row.after),row.currency.clone(),status.into(),reason.into(),row.message.clone(),plan.id.clone()];
            csv+=&values.iter().map(|v|csv_field(v)).collect::<Vec<_>>().join(",");
            csv+="\r\n";
        }
        let dir=super::shop_exports(&snapshot)?.join("调价异常");
        std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
        let path=dir.join(format!("调价异常_{}.csv",chrono::Local::now().format("%Y%m%d_%H%M%S_%f")));
        std::fs::write(&path,csv).map_err(|e|e.to_string())?;
        Ok(format!("已导出 {} 项，{} 项缺少 SKU 或名称。{}",rows.len(),missing,path.display()))
    }).await.map_err(|e|e.to_string())?
}
