import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./procurement-board.css";
import "./purchase-tracking.css";

const fields = [
  ["product", "商品名称"], ["url", "商品链接（如 1688）"],
  ["spec", "规格 / SKU"], ["quantity", "数量"],
  ["orderNo", "平台采购订单号"], ["carrier", "国内快递公司"],
  ["trackingNo", "国内运单号"], ["note", "采购备注"],
] as const;
type Field = typeof fields[number][0];
type Entry = Record<Field, string> & { id: string; revision: number };
const empty = (): Entry => ({
  id: crypto.randomUUID(), revision: 0, product: "", url: "", spec: "",
  quantity: "", orderNo: "", carrier: "", trackingNo: "", note: "",
});

export function PurchaseTrackingPage({ shopId, shopName, wb = false }: { shopId: string; shopName: string; wb?: boolean }) {
  const [rows, setRows] = useState<Entry[]>([]);
  const [draft, setDraft] = useState<Entry | null>(null);
  const [query, setQuery] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    let active = true;
    invoke<Entry[]>("purchase_tracking_list", { shopId, wb }).then(
      (entries) => { if (active) setRows(entries); },
      (error) => { if (active) setMessage(String(error)); },
    );
    return () => { active = false; };
  }, [shopId, wb]);

  function select(entry: Entry | null) {
    if (dirty && !confirm("放弃尚未保存的采购记录修改？")) return;
    setDraft(entry);
    setDirty(false);
    setMessage("");
  }

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const entry = await invoke<Entry>("purchase_tracking_save", { shopId, wb, entry: draft });
      setRows((current) => [entry, ...current.filter((row) => row.id !== entry.id)]);
      setDraft(null);
      setDirty(false);
      setMessage("采购记录已保存。");
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }

  const search = query.trim().toLowerCase();
  const shown = rows.filter((row) => (!missing || !row.trackingNo) &&
    fields.some(([field]) => row[field].toLowerCase().includes(search)));

  return <section className="pb purchase-tracking">
    <header>
      <div><h1>采购跟踪</h1><p>{shopName} · 逐条记录采购商品及对应的国内运单</p></div>
      <button disabled={busy} onClick={() => select(empty())}>＋ 新增采购记录</button>
    </header>
    {message && <div className="pb-message" role="status">{message}</div>}
    {draft && <form className="tracking-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <h2>{draft.revision ? "编辑采购记录" : "新增采购记录"}</h2>
      <div className="tracking-fields">
        {fields.map(([field, label]) => <label key={field}>{label}
          <input type={field === "url" ? "url" : "text"}
            inputMode={field === "quantity" ? "numeric" : undefined}
            value={draft[field]} disabled={busy}
            onChange={(event) => {
              setDraft({ ...draft, [field]: event.target.value });
              setDirty(true);
            }} />
        </label>)}
      </div>
      <p>商品名称和链接至少填写一项。发货后可补填国内运单号。</p>
      <button type="submit" disabled={busy}>{busy ? "保存中…" : "保存记录"}</button>
      <button type="button" disabled={busy} onClick={() => select(null)}>取消</button>
    </form>}
    <div className="pb-tools">
      <input aria-label="搜索采购记录" placeholder="搜索商品、规格、采购订单号或国内运单号"
        value={query} onChange={(event) => setQuery(event.target.value)} />
      <label><input type="checkbox" checked={missing} onChange={(event) => setMissing(event.target.checked)} /> 仅看待补运单</label>
    </div>
    <div className="tracking-table">
      <table>
        <thead><tr><th>商品</th><th>规格 / 数量</th><th>采购订单号</th><th>国内快递 / 运单号</th><th>备注</th><th>操作</th></tr></thead>
        <tbody>{shown.length ? shown.map((row) => <tr key={row.id}>
          <td>{row.product || "—"}{row.url && <div><a href={row.url} target="_blank" rel="noreferrer">商品链接</a></div>}</td>
          <td>{row.spec || "—"}{row.quantity && <div>{row.quantity} 件</div>}</td>
          <td>{row.orderNo || "—"}</td>
          <td>{row.carrier && <div>{row.carrier}</div>}{row.trackingNo || "待补运单"}</td>
          <td>{row.note || "—"}</td>
          <td><button disabled={busy} onClick={() => select(row)}>编辑</button></td>
        </tr>) : <tr><td colSpan={6}>暂无符合条件的采购记录。</td></tr>}</tbody>
      </table>
    </div>
  </section>;
}
