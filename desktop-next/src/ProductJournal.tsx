import { RefreshCw, Download, Upload, Plus, Pencil, Search, ArrowRight } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import "./product-journal.css";

type Row = {
  id: string;
  time: string;
  category: string;
  target: string;
  changes: string;
  status: string;
  reason: string;
  revision: number;
};

const categories = ["商品", "价格", "广告", "成本", "库存", "促销", "条码", "其他"];
const statusLabels: Record<string, string> = {
  verified: "已核实", success: "成功", failed: "失败", accepted: "已受理", rejected: "拒绝",
  unknown: "待核实", pending: "待执行", running: "执行中", pending_verification: "待核实",
};

function blank(): Row {
  return {
    id: "", time: new Date().toLocaleDateString("sv-SE"), category: "广告",
    target: "", changes: "", status: "手工补记", reason: "", revision: 0,
  };
}

export function ProductJournal({ shop }: { shop: { id: string; name: string } }) {
  const shopId = shop.id;
  const [rows, setRows] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Row>();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(0);

  async function refresh() {
    const archive = await invoke<{ rows: Row[] }>("product_journal", { shopId });
    setRows(archive.rows);
  }

  async function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await task());
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void run(async () => { await refresh(); return ""; });
  }, [shopId]);

  const filtered = rows.filter(row =>
    (!category || row.category === category) &&
    (!from || row.time.slice(0, 10) >= from) &&
    (!to || row.time.slice(0, 10) <= to) &&
    [row.target, row.changes, row.reason].some(value => value.toLowerCase().includes(query.trim().toLowerCase()))
  );
  const last = Math.max(0, Math.ceil(filtered.length / 50) - 1);
  const current = Math.min(page, last);

  return <section className="card product-journal">
    <header>
      <div><h2>产品调整日志</h2><small>{shop.name} · 共 {rows.length} 条</small></div>
      <button disabled={busy} onClick={() => void run(async () => { await refresh(); return "已刷新"; })}><RefreshCw/>刷新</button>
      <button disabled={busy} onClick={() => void run(async () =>
        "已导出当前店铺全部日志至 " + await invoke<string>("export_product_journal", { shopId })
      )}><Download/>导出全部 JSON</button>
      <label className="outline-button"><Upload/>导入 JSON<input type="file" accept=".json" hidden disabled={busy}
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          void run(async () => {
            const archive = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
            const count = await invoke<number>("import_product_journal", { shopId, archive });
            await refresh();
            return "新增或更新 " + count + " 条记录";
          });
        }} /></label>
      <button className="dark-button" disabled={busy} onClick={() => setDraft(blank())}><Plus/>手工补记</button>
    </header>
    {message && <p role="status">{message}</p>}
    {draft && <form onSubmit={event => {
      event.preventDefault();
      void run(async () => {
        await invoke("edit_product_journal", { shopId, row: draft });
        setDraft(undefined);
        await refresh();
        return "已保存";
      });
    }}>
      <fieldset disabled={busy}>
        <legend>{draft.id ? "编辑记录" : "新增记录"}</legend>
        {draft.status === "手工补记" && <>
          <label>日期<input type="date" required value={draft.time} onChange={e => setDraft({...draft,time:e.target.value})} /></label>
          <label>类型<select value={draft.category} onChange={e => setDraft({...draft,category:e.target.value})}>
            {categories.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <label>SKU / 活动 ID<input value={draft.target} onChange={e => setDraft({...draft,target:e.target.value})} /></label>
          <label>调整内容<textarea required value={draft.changes} onChange={e => setDraft({...draft,changes:e.target.value})} /></label>
        </>}
        <label>调整原因<textarea value={draft.reason} onChange={e => setDraft({...draft,reason:e.target.value})} /></label>
        <button type="submit">保存</button><button type="button" onClick={() => setDraft(undefined)}>取消</button>
      </fieldset>
    </form>}
    <div className="journal-filters">
      <div className="journal-search"><Search/><input type="search" placeholder="搜索 SKU、活动、调整内容或原因" value={query} onChange={e => {setQuery(e.target.value);setPage(0);}} /></div>
      <select aria-label="调整类型" value={category} onChange={e => {setCategory(e.target.value);setPage(0);}}>
        <option value="">全部类型</option>{categories.map(value => <option key={value}>{value}</option>)}
      </select>
      <label>开始 <input type="date" value={from} onChange={e => {setFrom(e.target.value);setPage(0);}} /></label>
      <label>结束 <input type="date" value={to} onChange={e => {setTo(e.target.value);setPage(0);}} /></label>
      {filtered.length !== rows.length && <span>匹配 {filtered.length} 条</span>}
    </div>
    <table><thead><tr><th>时间</th><th>类型</th><th>商品 / 活动</th><th>调整内容</th><th>状态</th><th>调整原因</th><th>操作</th></tr></thead>
      <tbody>{filtered.slice(current * 50, current * 50 + 50).map(row => <tr key={row.id}>
        <td><strong>{row.time.slice(0,10)}</strong><small>{row.time.slice(11,19)}</small></td>
        <td><span className="journal-type" data-type={row.category}>{row.category}</span></td>
        <td><Target value={row.target}/></td><td><Change row={row}/></td>
        <td><span className="journal-status" data-status={row.status}>{statusLabels[row.status] || row.status}</span></td><td>{row.reason || "—"}</td>
        <td><button disabled={busy} onClick={event => {setDraft(row); event.currentTarget.closest("section")?.scrollIntoView({block:"start"});}}>
          <Pencil/>{row.status === "手工补记" ? "编辑" : "备注"}</button></td>
      </tr>)}</tbody>
    </table>
    {!filtered.length && <p>{busy ? "正在读取…" : "暂无匹配记录"}</p>}
    {last > 0 && <footer><button disabled={!current} onClick={() => setPage(current-1)}>上一页</button>
      {current+1} / {last+1}<button disabled={current===last} onClick={() => setPage(current+1)}>下一页</button></footer>}
  </section>;
}

function Target({ value }: { value: string }) {
  const parts = value.match(/^(\d+)\s+(.+)$/);
  return parts ? <><strong>{parts[2]}</strong><small>{parts[1]}</small></> : <strong>{value || "—"}</strong>;
}

function Change({ row }: { row: Row }) {
  const match = row.changes.match(/^(周预算 )?₽?([\d.]+) → ₽?([\d.]+)(?: (RUB|CNY))?(.*)$/);
  if (!match || row.status === "手工补记") return <>{row.changes}</>;
  const currency = match[1] || match[4] === "RUB" ? "₽" : match[4] === "CNY" ? "¥" : "";
  const format = (value: string) => currency + Number(value).toLocaleString("zh-CN", {maximumFractionDigits: 4});
  return <>
    <div className="journal-change">{match[1]}<span>{format(match[2])}</span><ArrowRight/><strong>{format(match[3])}</strong></div>
    {match[5] && <small>{match[5].replace(/^，/, "").replace(/\.0(?!\d)/g, "")}</small>}
  </>;
}
