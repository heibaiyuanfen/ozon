use super::*;
use serde_json::{json, Value};

pub(super) fn remember(c: &Connection, id: &str, item: &Value) -> Result<(), String> {
    let raw = json_text(item.get("createdAt").or_else(|| item.get("created_at")));
    let day = chrono::DateTime::parse_from_rfc3339(&raw)
        .map(|v| (v.to_utc() + chrono::Duration::hours(3)).date_naive())
        .or_else(|_| chrono::NaiveDate::parse_from_str(&raw, "%Y-%m-%d"));
    if let Ok(day) = day {
        save_setting(c, &format!("ad_start_{id}"), &day.to_string())?
    }
    Ok(())
}

#[tauri::command]
pub fn store_snapshot(shop_id: String, ads: bool, state: State<AppState>) -> Result<Value, String> {
    let owned = background_state(&state)?;
    if active_shop_identity(&owned)?.0 != shop_id {
        return Err("店铺已切换".into());
    }
    let c = db(&owned)?;
    if ads {
        let mut q=c.prepare("SELECT campaign_id,day,SUM(spend) FROM ad_daily WHERE sku='' AND day BETWEEN date('now','+3 hours','-6 days') AND date('now','+3 hours') GROUP BY campaign_id,day").map_err(|e|e.to_string())?;
        let mut map = json!({});
        for row in q
            .query_map([], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, f64>(2)?,
                ))
            })
            .map_err(|e| e.to_string())?
        {
            let (id, day, amount) = row.map_err(|e| e.to_string())?;
            if map.get(&id).is_none() {
                map[&id] = json!({"start":setting(&c,&format!("ad_start_{id}")),"days":{}})
            }
            map[&id]["days"][day] = json!(amount);
        }
        return Ok(map);
    }
    c.query_row("SELECT period_from,period_to,updated_at,raw_json,(SELECT currency_code FROM finance_cash_flows f WHERE f.period_from=d.period_from AND f.period_to=d.period_to LIMIT 1) FROM finance_cash_flow_details d WHERE period_from<=date('now','+3 hours') ORDER BY period_to DESC,updated_at DESC LIMIT 1",[],|r|{
        let v:Value=serde_json::from_str(&r.get::<_,String>(3)?).unwrap_or_default();
        Ok(json!({"balance":v["end_balance_amount"],"payments":v["payments"],"from":r.get::<_,String>(0)?,"to":r.get::<_,String>(1)?,"updated":r.get::<_,String>(2)?,"currency":r.get::<_,Option<String>>(4)?}))
    }).optional().map(|v|v.unwrap_or(Value::Null)).map_err(|e|e.to_string())
}
