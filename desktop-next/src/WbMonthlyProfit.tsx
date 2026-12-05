import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { WbWeeklyFinance } from "./WbWeeklyFinance";

type Workbook = { sheets: { rows: string[][] }[] };
type Week = { from: string; to: string };
const day = (date: Date) => date.toISOString().slice(0, 10);
const add = (date: Date, days: number) => new Date(date.getTime() + days * 86400000);
function weeksInMonth(month: string) {
  const start = new Date(month + "-01T00:00:00Z");
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  const weeks: Week[] = [];
  for (let monday = add(start, -((start.getUTCDay() + 6) % 7)); monday < end; monday = add(monday, 7)) {
    weeks.push({ from: day(monday), to: day(add(monday, 6)) });
  }
  return { weeks, from: day(start), to: day(add(end, -1)) };
}

export function WbMonthlyProfit({ shopId, currency, today }: {shopId:string; currency:"CNY"|"RUB"; today:string}) {
  const [month, setMonth] = useState(today.slice(0, 7));
  return <>
    <section className="wbo-panel wbo-toolbar"><label>核算月份<input type="month" value={month}
      max={today.slice(0, 7)} onChange={event => { if (event.target.value) setMonth(event.target.value); }} /></label></section>
    <MonthDetails key={month} shopId={shopId} currency={currency} today={today} month={month} />
  </>;
}

function MonthDetails({shopId,currency,today,month}: {shopId:string;currency:"CNY"|"RUB";today:string;month:string}) {
  const {weeks,from,to} = weeksInMonth(month);
  const [reports,setReports] = useState<Record<string,Workbook>>({});
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState("");
  const [error,setError] = useState("");
  const fetchWeek = (from:string, cacheOnly:boolean) => invoke<Workbook|null>("wb_operations", {
    action:"weekly_report_api", payload:{shopId,from,cacheOnly},
  });
  useEffect(() => {
    let active = true;
    Promise.allSettled(weeks.filter(week => week.to < today).map(async week => [week.from, await fetchWeek(week.from,true)] as const))
      .then(results => {
        if (!active) return;
        setReports(Object.fromEntries(results.flatMap(result => result.status === "fulfilled" && result.value[1]
          ? [[result.value[0],result.value[1]]] : [])));
        if (results.some(result => result.status === "rejected")) setError("部分周报缓存读取失败。");
      }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [shopId,month,today]);
  async function syncWeek(week:Week) {
    setBusy(week.from); setError("");
    try {
      const report = await fetchWeek(week.from,false);
      if (report?.sheets[0]?.rows[0]?.length) setReports(previous => ({...previous,[week.from]:report}));
      else setError("WB 尚未返回该周的报告明细。");
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(""); }
  }

  const headers = new Set<string>();
  const details = new Map<string,Record<string,string>>();
  let undated = 0;
  for (const week of weeks) {
    const [fields,...items] = reports[week.from]?.sheets[0]?.rows ?? [];
    if (!fields) continue;
    fields.forEach(field => headers.add(field));
    items.forEach((values,index) => {
      const row = Object.fromEntries(fields.map((field,i) => [field,values[i]]));
      const operation = row.sellerOperName || row.docTypeName || "";
      const transaction = /^(Продажа|Возврат|销售|退货|退款|sale|return)$/i.test(operation);
      const date = (transaction ? row.saleDt : row.rrDt || row.saleDt)?.slice(0,10);
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) { undated++; return; }
      if (date < from || date > to) return;
      const key = row.rrdId && row.rrdId !== "0" ? row.reportId + ":" + row.rrdId : week.from + ":" + index;
      details.set(key,row);
    });
  }
  const fields = [...headers];
  const covered = weeks.filter(week => reports[week.from]).length;
  const complete = covered === weeks.length && !undated;
  const rows = [...details.values()].map(row => fields.map(field => row[field] ?? ""));
  return <>
    <section className="wbo-panel">
      <div className="wbo-heading"><h2>签收利润 · 周报联动</h2><span>{covered}/{weeks.length} 周已读取</span></div>
      <p>按销售或退货发生日筛选本月商品行，跨月周报只取本月明细。仓配、商品成本和广告分摊沿用经营周报。</p>
      <div className="wbo-table-wrap"><table><thead><tr><th>周报区间</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>{weeks.map(week => <tr key={week.from}><td>{week.from} 至 {week.to}</td>
        <td>{week.to >= today ? "本周未结束" : reports[week.from] ? "已读取" : loading ? "读取缓存中…" : "待同步"}</td>
        <td>{!reports[week.from] && week.to < today && <button disabled={loading || !!busy}
          onClick={() => void syncWeek(week)}>{busy === week.from ? "同步中…" : "同步本周"}</button>}</td></tr>)}</tbody></table></div>
      {undated > 0 && <p>{undated} 条周报明细缺少有效日期，暂无法归入月份。</p>}
      {!complete && <p role="status">月度覆盖尚未完整，当前仅展示已读取的签收明细。</p>}
      {error && <p className="wbo-error" role="alert">{error}</p>}
    </section>
    {fields.length > 0 && <WbWeeklyFinance shopId={shopId} adCurrency={currency} from={from} to={to}
      headers={fields} rows={rows} monthly={{complete}} />}
  </>;
}

