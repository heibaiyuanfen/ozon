import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Change = {
  offer: string; warehouse: number | null; warehouseName: string;
  before: number | null; after: number | null; currency: string; status: string; message: string;
};
type Warehouse = {id: number; name: string};
type Plan = { stockWarehouseId?: number | null; id: string; shopName: string; status: string; products: number; rows: Change[] };
const labels: Record<string,string> = {
  pending: "待提交", accepted: "平台已接收", skipped: "跳过", rejected: "平台拒绝", unknown: "待核对",
};
const confirmationPhrase = "确认整店修改";

export function CrossShopBulk({shopId, shopName}: {shopId: string; shopName: string}) {
  const [stock, setStock] = useState("");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [loadingWarehouses, setLoadingWarehouses] = useState(false);
  const [factor, setFactor] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    let active = true;
    invoke<Plan | null>("cross_shop_bulk_latest", {shopId}).then(
      saved => {
        if (!active) return;
        const legacyStockPreview = saved?.status === "preview" && !saved.stockWarehouseId
          && saved.rows.some(row => row.status === "pending" && row.warehouse !== null);
        if (!legacyStockPreview) setPlan(current => current ?? saved);
      },
      error => { if (active) setMessage(String(error)); },
    );
    return () => { active = false; };
  }, [shopId]);

  async function loadWarehouses() {
    setLoadingWarehouses(true);
    setMessage("");
    try {
      const rows = await invoke<Warehouse[]>("cross_shop_bulk_warehouses", {shopId});
      setWarehouses(rows);
      if (!rows.length) setMessage("当前店铺没有可写库存的仓库。");
    } catch (error) { setMessage(String(error)); }
    finally { setLoadingWarehouses(false); }
  }

  async function preview() {
    setBusy("正在读取平台目录和当前值…");
    setMessage("");
    setConfirmation("");
    setPlan(null);
    try {
      const next = await invoke<Plan>("cross_shop_bulk_preview", {
        shopId, input: {stock: stock.trim() ? Number(stock) : null,
          warehouse_id: warehouseId ? Number(warehouseId) : null,
          multiplier: factor.trim() ? Number(factor) : null},
      });
      setPage(0);
      setPlan(next);
    } catch (error) { setMessage(String(error)); }
    finally { setBusy(""); }
  }

  async function execute() {
    if (!plan || plan.status !== "preview" || !plan.rows.some(row => row.status === "pending")
      || busy || loadingWarehouses || confirmation !== confirmationPhrase) return;
    setBusy("正在分批提交，请保持程序开启…");
    setMessage("");
    try {
      setPlan(await invoke<Plan>("cross_shop_bulk_execute", {shopId, planId: plan.id, confirmation}));
      setPage(0);
    } catch (error) {
      setMessage(String(error));
      const latest = await invoke<Plan | null>("cross_shop_bulk_latest", {shopId}).catch(() => null);
      if (latest) setPlan(latest);
    } finally { setBusy(""); setConfirmation(""); }
  }

  function changed() { setPlan(null); setConfirmation(""); setMessage(""); }
  const rows = plan?.rows ?? [];
  const visibleRows = plan?.status === "preview" ? rows.filter(row =>
    row.warehouse === null || row.status !== "skipped"
      || row.message !== "所选仓库没有该商品的库存记录",
  ) : rows;
  const excludedCount = rows.length - visibleRows.length;
  const counts = visibleRows.reduce<Record<string, number>>((counts, row) => {
    counts[row.status] = (counts[row.status] ?? 0) + 1;
    return counts;
  }, {});
  const pendingCount = plan?.status === "preview" ? counts?.pending ?? 0 : 0;
  const submitHint = !plan ? "请先生成预览。"
    : plan.status !== "preview" ? "请生成新预览后再提交。"
    : !pendingCount ? (visibleRows.length ? "没有待提交项，请查看下方的跳过原因。" : "没有可预览或提交的项目。")
    : "核对预览后，输入「" + confirmationPhrase + "」即可提交 " + pendingCount + " 项。";
  const previewRows = plan?.status === "preview" ? [
    ...visibleRows.filter(row => row.status === "pending"),
    ...visibleRows.filter(row => row.status !== "pending" && row.warehouse !== null),
    ...visibleRows.filter(row => row.status !== "pending" && row.warehouse === null),
  ] : visibleRows;
  return <section className="card cross-shop-bulk">
    <div className="section-heading"><div><h2>指定仓库库存与整店改价</h2><p>当前店铺 {shopName} · 留空的项目不提交</p></div></div>
    <form className="campaign-batch-actions" onSubmit={event => { event.preventDefault(); void preview(); }}>
      <button type="button" disabled={!!busy || loadingWarehouses} onClick={() => void loadWarehouses()}>
        {loadingWarehouses ? "正在读取…" : "读取可写仓库"}
      </button>
      <label>库存仓库 <select value={warehouseId} disabled={!!busy || loadingWarehouses}
        onChange={event => {setWarehouseId(event.target.value); changed();}}>
        <option value="">请选择仓库</option>
        {warehouses.map(warehouse => <option key={warehouse.id} value={warehouse.id}>{warehouse.name || "仓库"}（{warehouse.id}）</option>)}
      </select></label>
      <label>可售库存 <input type="number" min="0" max="1000000" step="1" placeholder="例如 0"
        disabled={!!busy} value={stock} onChange={event => {setStock(event.target.value); changed();}} /></label>
      <label>当前基础售价 × <input type="number" min="0" step="any" placeholder="例如 1.4"
        disabled={!!busy} value={factor} onChange={event => {setFactor(event.target.value); changed();}} /></label>
      <button type="submit" disabled={!!busy || loadingWarehouses || (!stock.trim() && !factor.trim()) || (!!stock.trim() && !warehouseId)}>生成预览</button>
      <button type="button" className="primary" aria-describedby="cross-shop-submit-hint"
        disabled={!!busy || loadingWarehouses || !pendingCount || confirmation !== confirmationPhrase}
        onClick={() => void execute()}>提交到 Ozon{pendingCount > 0 && "（" + pendingCount + " 项）"}</button>
    </form>
    <div className="campaign-batch-actions">
      <span id="cross-shop-submit-hint" role="status">{submitHint}</span>
      {pendingCount > 0 && <input aria-label="提交确认" placeholder={confirmationPhrase}
        value={confirmation} disabled={!!busy} onChange={event => setConfirmation(event.target.value)} />}
    </div>
    <p>库存仅覆盖所选仓库已有库存记录的商品。倍率 1.4 表示涨价 40%，例如 100 → 140。</p>
    {(busy || message) && <p role="status">{busy || message}</p>}
    {plan && <>
      <p>{plan.shopName} · 已扫描 {plan.products} 件商品{excludedCount > 0 && " · 已排除 " + excludedCount + " 项无库存记录"}{visibleRows.length > 0 && " · " + Object.entries(counts).map(([status,count]) => `${labels[status] ?? status} ${count} 项`).join(" · ")}</p>
      {plan.status === "running" && <p role="status">该批次正在执行或曾中断。请先核对平台回执和当前库存、价格。</p>}
      {previewRows.length > 0 && <div className="ozon-ad-table"><table>
        <thead><tr><th>货号</th><th>项目</th><th>当前值</th><th>目标值</th><th>状态</th></tr></thead>
        <tbody>{previewRows.slice(page * 50, page * 50 + 50).map((row,index) =>
          <tr key={page*50+index}><td>{row.offer}</td><td>{row.warehouseName || "售价 / 商品"}</td>
            <td>{row.before ?? "—"} {row.currency}</td><td>{row.after ?? "—"} {row.currency}</td>
            <td>{labels[row.status]} {row.message}</td></tr>)}</tbody>
      </table></div>}
      {previewRows.length > 50 && <div className="campaign-batch-actions">
        <button onClick={() => setPage(page - 1)} disabled={page === 0}>上一页</button>
        <span>{page + 1} / {Math.ceil(previewRows.length / 50)}</span>
        <button onClick={() => setPage(page + 1)} disabled={(page + 1) * 50 >= previewRows.length}>下一页</button>
      </div>}
    </>}
  </section>;
}

