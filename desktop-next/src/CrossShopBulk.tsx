import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Package, RefreshCw, Tag } from "lucide-react";
import "./cross-shop-bulk.css";

type Mode = "stock" | "price";
type Warehouse = { id: number; name: string };
type Plan = { id: string; rows: { status: string }[] };
const confirmation = "确认整店修改";

function summarize(rows: Plan["rows"]) {
  const count = (status: string) => rows.filter(row => row.status === status).length;
  const accepted = count("accepted");
  const skipped = count("skipped");
  const rejected = count("rejected");
  const unknown = count("unknown") + count("pending");
  if (!accepted && !rejected && !unknown) return `无须提交 · 未修改 ${skipped} 项`;
  return `平台确认成功 ${accepted} 项 · 未修改 ${skipped} 项 · 未成功 ${rejected} 项 · 待核对 ${unknown} 项`;
}

export function CrossShopBulk({ shopId, shopName }: { shopId: string; shopName: string }) {
  const [stock, setStock] = useState("");
  const [factor, setFactor] = useState("");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<Mode | null>(null);
  const [feedback, setFeedback] = useState({ stock: "", price: "" });
  const warehouse = warehouses.find(row => String(row.id) === warehouseId);

  function report(mode: Mode, message: string) {
    setFeedback(current => ({ ...current, [mode]: message }));
  }

  async function loadWarehouses() {
    setLoading(true);
    report("stock", "");
    try {
      const rows = await invoke<Warehouse[]>("cross_shop_bulk_warehouses", { shopId });
      setWarehouses(rows);
      setWarehouseId(current => rows.some(row => String(row.id) === current) ? current : "");
      if (!rows.length) report("stock", "当前店铺没有可选仓库。");
    } catch {
      report("stock", "暂未取得仓库列表，可重新读取。");
    } finally {
      setLoading(false);
    }
  }

  async function submit(mode: Mode) {
    if (busy || (mode === "stock" && (loading || !warehouse || !stock.trim()))
      || (mode === "price" && !(Number(factor) > 0))) return;
    const target = mode === "stock"
      ? `${warehouse?.name || warehouseId}仓的可售库存统一设为 ${stock}`
      : `店铺商品的基础售价乘以 ${factor}`;
    if (!window.confirm(`确认提交到 Ozon？\n店铺：${shopName}\n操作：${target}`)) return;
    setBusy(mode);
    report(mode, "正在读取商品并提交，请保持程序开启…");
    let submitted = false;
    try {
      const plan = await invoke<Plan>("cross_shop_bulk_preview", {
        shopId,
        input: mode === "stock"
          ? { stock: Number(stock), warehouse_id: Number(warehouseId), multiplier: null }
          : { stock: null, warehouse_id: null, multiplier: Number(factor) },
      });
      if (!plan.rows.some(row => row.status === "pending")) {
        report(mode, summarize(plan.rows));
        return;
      }
      submitted = true;
      const result = await invoke<Plan>("cross_shop_bulk_execute", { shopId, planId: plan.id, confirmation });
      report(mode, summarize(result.rows));
    } catch {
      report(mode, submitted ? "未取得完整提交结果，请核对 Ozon 后台。" : "未能提交，本次未发起平台修改。");
    } finally {
      setBusy(null);
    }
  }

  return <section className="cross-shop-actions" aria-label="商品批量设置">
    <article className="card cross-shop-panel">
      <header className="section-heading">
        <div className="cross-shop-heading"><span><Package size={18} /></span>
          <div><h2>设置库存</h2><p>{shopName} · 按所选仓库设置可售库存</p></div>
        </div>
        <button type="button" className="ozon-ad-button" disabled={loading || !!busy} onClick={() => void loadWarehouses()}>
          <RefreshCw size={14} className={loading ? "spin" : ""} />{loading ? "读取中" : "读取仓库"}
        </button>
      </header>
      <form onSubmit={event => { event.preventDefault(); void submit("stock"); }}>
        <label>库存仓库<select required value={warehouseId} disabled={!!busy || loading}
          onChange={event => setWarehouseId(event.target.value)}>
          <option value="">请选择仓库</option>
          {warehouses.map(row => <option key={row.id} value={row.id}>{row.name || row.id}</option>)}
        </select></label>
        <label>可售库存<input required type="number" min="0" max="1000000" step="1" placeholder="例如 0"
          value={stock} disabled={!!busy} onChange={event => setStock(event.target.value)} /></label>
        <button className="dark-button" disabled={!!busy || loading || !warehouse || !stock.trim()}>
          {busy === "stock" ? "正在提交…" : "提交库存"}
        </button>
      </form>
      {feedback.stock && <p className="cross-shop-feedback" role="status">{feedback.stock}</p>}
    </article>
    <article className="card cross-shop-panel">
      <header className="section-heading">
        <div className="cross-shop-heading"><span><Tag size={18} /></span>
          <div><h2>更改售价</h2><p>{shopName} · 按倍率调整商品基础售价</p></div>
        </div>
      </header>
      <form onSubmit={event => { event.preventDefault(); void submit("price"); }}>
        <label>价格倍率<input required type="number" min="0" step="any" placeholder="例如 1.4"
          value={factor} disabled={!!busy} onChange={event => setFactor(event.target.value)} /></label>
        <button className="dark-button" disabled={!!busy || !(Number(factor) > 0)}>
          {busy === "price" ? "正在提交…" : "提交售价"}
        </button>
      </form>
      {feedback.price && <p className="cross-shop-feedback" role="status">{feedback.price}</p>}
    </article>
  </section>;
}

