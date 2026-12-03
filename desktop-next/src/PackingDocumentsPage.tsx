import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { CloudUpload, FileSpreadsheet, FileText, PackagePlus, Plus, Save, Trash2 } from "lucide-react";
import { deletePackingDraft, exportPackingDocuments, packingDrafts, savePackingDraft, uploadPackingDocumentsToFeishu, type PackingDraft, type PackingExportInput, type PackingExportResult, type PackingItemInput } from "./bridge";
import type { InventoryRow } from "./types";
import type { PurchaseOrderForm, PurchaseOrderSummary } from "./PurchaseOrderPage";
import "./packing-documents.css";

const day = () => new Date().toISOString().slice(0, 10);
const blankItem = (): PackingItemInput => ({ sku: "", productName: "", barcodeLabel: "", battery: "否", cartons: 1, quantityPerCarton: 1, weightKg: 1, lengthCm: 40, widthCm: 30, heightCm: 30, remark: "" });
const savedExport = () => { try { return JSON.parse(localStorage.getItem("packing-last-export") || "null") as { batchCode: string; result: PackingExportResult } | null; } catch { return null; } };
const positiveNumber = (value: string, fallback: number) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : fallback;
};

export function PackingDocumentsPage({ inventory, shopName }: { inventory: InventoryRow[]; shopName: string }) {
  const [batchCode, setBatchCode] = useState(`CZ-OZON-${day().slice(5).replace("-", "")}`);
  const [title, setTitle] = useState("补货产品发货装箱单");
  const [platform, setPlatform] = useState("Ozon");
  const [shipDate, setShipDate] = useState(day());
  const [notice, setNotice] = useState("");
  const [items, setItems] = useState<PackingItemInput[]>([blankItem()]);
  const [drafts, setDrafts] = useState<PackingDraft[]>([]), [draftId, setDraftId] = useState<number | null>(null), [draftName, setDraftName] = useState("新补货装箱单");
  const [lastExport, setLastExport] = useState<PackingExportResult | null>(null), [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [error, setError] = useState("");
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderSummary[]>([]);
  const [purchaseOrderId, setPurchaseOrderId] = useState("");
  const [loadingOrder, setLoadingOrder] = useState(false);
  const autosaveReady = useRef(false);
  const products = useMemo(() => Array.from(new Map(inventory.map((x) => [x.sku, x])).values()), [inventory]);
  useEffect(() => {
    void invoke<{ orders: PurchaseOrderSummary[] }>("purchase_order_command", { command: "list", id: null, payload: null })
      .then(({ orders }) => setPurchaseOrders(orders))
      .catch((e) => setError(`读取采购单列表失败：${String(e)}`));
  }, []);
  const loadPurchaseOrder = async () => {
    setLoadingOrder(true);
    setError("");
    setMessage("");
    try {
      const order = await invoke<PurchaseOrderForm>("purchase_order_command", {
        command: "detail", id: Number(purchaseOrderId), payload: null,
      });
      const imported = order.items.filter((item) => item.productName?.trim() || item.sku?.trim()).map((item) => {
        const sku = item.sku?.trim() || "";
        const product = sku ? products.find((row) => row.sku === sku || row.offerId === sku) : undefined;
        const cartons = Number(item.cartonCount);
        const quantityPerCarton = Number(item.unitsPerCarton);
        if (!Number.isSafeInteger(cartons) || cartons < 1 || !Number.isSafeInteger(quantityPerCarton) || quantityPerCarton < 1) {
          throw new Error(`请在采购单中补全「${item.productName || sku}」的箱数和装箱率，两项均须为正整数。`);
        }
        const defaults = blankItem();
        return {
          ...defaults,
          sku: product?.sku || sku,
          productName: item.productName?.trim() || product?.productName || sku,
          barcodeLabel: product?.offerId || sku,
          cartons,
          quantityPerCarton,
          weightKg: positiveNumber(item.cartonWeightKg, defaults.weightKg),
          lengthCm: positiveNumber(item.cartonLengthCm, defaults.lengthCm),
          widthCm: positiveNumber(item.cartonWidthCm, defaults.widthCm),
          heightCm: positiveNumber(item.cartonHeightCm, defaults.heightCm),
          remark: item.note || "",
        };
      });
      if (!imported.length) throw new Error("该采购单没有可载入的商品。");
      if (!confirm(`载入采购单 ${order.orderNo} 的 ${imported.length} 个商品并替换当前装箱商品？`)) return;
      autosaveReady.current = true;
      setItems(imported);
      if (order.expectedShipAt) setShipDate(order.expectedShipAt);
      setLastExport(null);
      if (savedExport()?.batchCode === batchCode) localStorage.removeItem("packing-last-export");
      setMessage(`已载入采购单 ${order.orderNo} 的 ${imported.length} 个商品。缺失的外箱重量和尺寸采用装箱默认值，请核对后生成。`);
    } catch (e) {
      setError(`载入采购单失败：${String(e)}`);
    } finally {
      setLoadingOrder(false);
    }
  };
  const cartons = items.reduce((sum, x) => sum + Math.max(0, Number(x.cartons) || 0), 0);
  const quantity = items.reduce((sum, item) => {
    const standard = Math.max(0, item.quantityPerCarton);
    const adjustment = Object.entries(item.cartonQuantities ?? {}).reduce(
      (total, [number, count]) => Number(number) <= item.cartons ? total + count - standard : total, 0,
    );
    return sum + Math.max(0, item.cartons) * standard + adjustment;
  }, 0);
  const update = (index: number, patch: Partial<PackingItemInput>) => setItems((old) => old.map((x, i) => i === index ? { ...x, ...patch } : x));
  const payload = useMemo<PackingExportInput>(() => ({ batchCode, title, platform, shopName, shippingDate: shipDate, notice, items }), [batchCode, title, platform, shopName, shipDate, notice, items]);
  const refreshDrafts = () => void packingDrafts().then(setDrafts).catch((e) => setError(String(e)));
  useEffect(() => { refreshDrafts(); const recent=savedExport(); if (recent) setLastExport(recent.result); const timer = window.setTimeout(() => { autosaveReady.current = true; }, 500); return () => window.clearTimeout(timer); }, []);
  useEffect(() => { if (!autosaveReady.current) return; const timer = window.setTimeout(async () => { try { const id = await savePackingDraft(draftId, draftName, payload); if (draftId == null) setDraftId(id); refreshDrafts(); } catch (e) { setError(`自动保存失败：${String(e)}`); } }, 900); return () => window.clearTimeout(timer); }, [payload, draftName, draftId]);
  const loadDraft = (draft: PackingDraft) => { autosaveReady.current = false; setDraftId(draft.id); setDraftName(draft.name); setBatchCode(draft.payload.batchCode); setTitle(draft.payload.title); setPlatform(draft.payload.platform); setShipDate(draft.payload.shippingDate); setNotice(draft.payload.notice); setItems(draft.payload.items.length ? draft.payload.items : [blankItem()]); const recent=savedExport(); setLastExport(recent?.batchCode===draft.payload.batchCode ? recent.result : null); setMessage(`已载入草稿：${draft.name}`); window.setTimeout(() => { autosaveReady.current = true; }, 500); };
  const newDraft = () => { autosaveReady.current = false; setDraftId(null); setDraftName("新补货装箱单"); setBatchCode(`CZ-OZON-${day().slice(5).replace("-", "")}`); setTitle("补货产品发货装箱单"); setPlatform("Ozon"); setShipDate(day()); setNotice(""); setItems([blankItem()]); setLastExport(null); setMessage("已新建草稿"); window.setTimeout(() => { autosaveReady.current = true; }, 500); };
  return <>
    <header className="page-header"><div><span className="eyebrow">REPLENISHMENT PACKING</span><h1>补货装箱与箱唛</h1><p>设置补货产品和每箱参数，一次生成发货装箱单与逐箱箱唛</p></div></header>
    {error && <div className="error-banner">{error}</div>}{message && <div className="packing-success">{message}</div>}
    <section className="card packing-drafts"><div className="card-title">草稿缓存<span>修改后约 1 秒自动保存到本机</span></div><div className="packing-draft-toolbar"><label>草稿名称<input value={draftName} onChange={(e) => setDraftName(e.target.value)} /></label><label>载入历史草稿<select value={draftId ?? ""} onChange={(e) => { const draft = drafts.find((x) => x.id === Number(e.target.value)); if (draft) loadDraft(draft); }}><option value="">当前新草稿</option>{drafts.map((draft) => <option key={draft.id} value={draft.id}>{draft.name} · {draft.updatedAt}</option>)}</select></label><button className="outline-button" onClick={newDraft}><Plus size={15}/>新建</button><button className="outline-button" onClick={async () => { const id = await savePackingDraft(draftId, draftName, payload); setDraftId(id); refreshDrafts(); setMessage("草稿已保存"); }}><Save size={15}/>立即保存</button><button className="draft-delete" disabled={draftId == null} onClick={async () => { if (draftId == null || !confirm(`删除草稿“${draftName}”？`)) return; await deletePackingDraft(draftId); newDraft(); refreshDrafts(); }}><Trash2 size={15}/>删除</button></div></section>
    <section className="card packing-settings">
      <fieldset disabled={loadingOrder || busy || uploading} className="packing-purchase-order packing-form-grid">
        <label className="wide">采购单
          <select value={purchaseOrderId} onChange={(e) => setPurchaseOrderId(e.target.value)}>
            <option value="">{purchaseOrders.length ? "请选择采购单" : "暂无可选采购单"}</option>
            {purchaseOrders.map((order) => (
              <option key={order.id} value={order.id}>{order.orderNo} · {order.title} · {order.orderDate}</option>
            ))}
          </select>
        </label>
        <button type="button" className="outline-button" disabled={!purchaseOrderId} onClick={() => void loadPurchaseOrder()}>
          {loadingOrder ? "正在载入…" : "载入采购单"}
        </button>
      </fieldset>
      <div className="card-title">批次信息<span>箱唛格式参考 CZ7046-OZON-0909-01</span></div>
      <div className="packing-form-grid">
        <label>批次号<input value={batchCode} onChange={(e) => setBatchCode(e.target.value.toUpperCase())} placeholder="CZ7046-OZON-0909" /></label>
        <label>装箱单标题<input value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label>平台<input value={platform} onChange={(e) => setPlatform(e.target.value)} /></label>
        <label>店名<input value={shopName} readOnly /></label>
        <label>出货日期<input type="date" value={shipDate} onChange={(e) => setShipDate(e.target.value)} /></label>
        <label className="wide">注意事项<input value={notice} onChange={(e) => setNotice(e.target.value)} placeholder="可留空" /></label>
      </div>
    </section>
    <section className="card packing-products">
      <div className="card-title">补货产品<span>同一产品的箱数会自动展开为逐箱明细</span><button className="outline-button" onClick={() => setItems((old) => [...old, blankItem()])}><Plus size={15}/>添加产品</button></div>
      <div className="packing-product-list">{items.map((item, index) => {
        const offset = items.slice(0, index).reduce((sum, product) => sum + Math.max(0, product.cartons), 0);
        const overrides = item.cartonQuantities ?? {};
        const availableBoxes = Array.from({ length: Math.min(999, Math.max(0, item.cartons)) }, (_, i) => i + 1)
          .filter((number) => overrides[number] === undefined);
        return <article className="packing-product" key={index}>
        <div className="packing-product-head"><b>产品 {index + 1}</b>{items.length > 1 && <button title="删除" onClick={() => setItems((old) => old.filter((_, i) => i !== index))}><Trash2 size={16}/></button>}</div>
        <div className="packing-form-grid product-fields">
          <label className="wide">库存商品<select value={item.sku} onChange={(e) => { const p = products.find((x) => x.sku === e.target.value); update(index, { sku: e.target.value, productName: p?.productName || "", barcodeLabel: p?.offerId || e.target.value }); }}><option value="">手动填写 / 请选择</option>{item.sku && !products.some((p) => p.sku === item.sku) && <option value={item.sku}>{item.sku} · 未匹配库存商品</option>}{products.map((p) => <option key={p.sku} value={p.sku}>{p.offerId || p.sku} · {p.productName}</option>)}</select></label>
          <label>商品名称<input value={item.productName} onChange={(e) => update(index, { productName: e.target.value })}/></label>
          <label>条码标签<input value={item.barcodeLabel} onChange={(e) => update(index, { barcodeLabel: e.target.value })}/></label>
          <label>箱数<input type="number" min="1" value={item.cartons} onChange={(e) => update(index, { cartons: Number(e.target.value) })}/></label>
          <label>默认单箱数量<input type="number" min="1" value={item.quantityPerCarton} onChange={(e) => update(index, { quantityPerCarton: Number(e.target.value) })}/></label>
          <label>单箱重量 KG<input type="number" min="0.01" step="0.01" value={item.weightKg} onChange={(e) => update(index, { weightKg: Number(e.target.value) })}/></label>
          <label>长 CM<input type="number" min="0.1" step="0.1" value={item.lengthCm} onChange={(e) => update(index, { lengthCm: Number(e.target.value) })}/></label>
          <label>宽 CM<input type="number" min="0.1" step="0.1" value={item.widthCm} onChange={(e) => update(index, { widthCm: Number(e.target.value) })}/></label>
          <label>高 CM<input type="number" min="0.1" step="0.1" value={item.heightCm} onChange={(e) => update(index, { heightCm: Number(e.target.value) })}/></label>
          <label>是否带电<select value={item.battery} onChange={(e) => update(index, { battery: e.target.value })}><option>否</option><option>是</option></select></label>
          <label className="wide">备注<input value={item.remark} onChange={(e) => update(index, { remark: e.target.value })} placeholder="颜色、款式等"/></label>
        </div>
        <div className="packing-carton-overrides">
          <button type="button" className="outline-button" disabled={!availableBoxes.length} onClick={() => {
            const number = availableBoxes[availableBoxes.length - 1];
            update(index, { cartonQuantities: { ...overrides, [number]: item.quantityPerCarton } });
          }}><Plus size={15}/>调整个别箱件数</button>
          {Object.entries(overrides).map(([number, count]) => (
            <div key={number} className="packing-carton-override">
              <label>箱号<select value={number} onChange={(event) => {
                const next = { ...overrides };
                delete next[number];
                next[event.target.value] = count;
                update(index, { cartonQuantities: next });
              }}>
                <option value={number}>第 {offset + Number(number)} 箱{Number(number) > item.cartons ? "（超出当前箱数）" : ""}</option>
                {availableBoxes.map((box) => <option key={box} value={box}>第 {offset + box} 箱</option>)}
              </select></label>
              <label>实际件数<input type="number" min="1" step="1" value={count} onChange={(event) => update(index, {
                cartonQuantities: { ...overrides, [number]: Number(event.target.value) },
              })} /></label>
              <button type="button" className="outline-button" onClick={() => {
                const next = { ...overrides };
                delete next[number];
                update(index, { cartonQuantities: next });
              }}>恢复默认</button>
            </div>
          ))}
        </div>
      </article>;
      })}</div>
    </section>
    <section className="card packing-export"><div><PackagePlus size={22}/><p><b>{items.length} 个产品 · {cartons} 箱 · {quantity} 件</b><span>{lastExport ? "已记住最近生成的文件，可直接上传飞书" : "装箱单为 Excel，箱唛为 7×5 英寸横向 PDF，每箱一页"}</span></p></div><div className="packing-export-actions"><button className="dark-button" disabled={busy || !cartons} onClick={async () => { setBusy(true); setError(""); setMessage(""); try { const savedId = await savePackingDraft(draftId, draftName, payload); setDraftId(savedId); const result = await exportPackingDocuments(payload); setLastExport(result); localStorage.setItem("packing-last-export", JSON.stringify({ batchCode, result })); refreshDrafts(); setMessage(`已生成 ${result.cartonCount} 页箱唛和装箱单，共 ${result.totalQuantity} 件。文件夹已打开。`); } catch (e) { setError(String(e)); } finally { setBusy(false); } }}><FileSpreadsheet size={16}/><FileText size={16}/>{busy ? "正在生成…" : "生成装箱单和箱唛"}</button><button className="feishu-upload" disabled={uploading} onClick={async () => { if (!lastExport) { setError("尚未找到可上传的文件，请先点击“生成装箱单和箱唛”"); return; } setUploading(true); setError(""); setMessage("正在连接飞书并上传 Excel 与 PDF，请稍候…"); try { const uploaded = await uploadPackingDocumentsToFeishu(lastExport.xlsxPath, lastExport.pdfPath); setMessage(`Excel 装箱单和 PDF 箱唛已上传到飞书“发货装箱单 / ${uploaded.folderName}”文件夹`); } catch (e) { setMessage(""); setError(`飞书上传失败：${String(e)}`); } finally { setUploading(false); } }}><CloudUpload size={16}/>{uploading ? "上传中…" : "上传到飞书"}</button></div></section>
  </>;
}
