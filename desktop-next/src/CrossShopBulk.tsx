import {priceIntelligence} from "./bridge";
import {RepriceDialog} from "./RepriceDialog";
import { useEffect,useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Package, RefreshCw, Tag } from "lucide-react";
import "./cross-shop-bulk.css";

type Mode = "stock" | "price";
type Warehouse = { id: number; name: string };
type Plan = { id: string; rows: { status: string;offer:string;before:number;after:number;message:string;currency:string }[] };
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
  const [tax,setTax]=useState<Awaited<ReturnType<typeof priceIntelligence>>>();
  const [preview,setPreview]=useState<string[]>();
  useEffect(()=>{
    let live=true;
    priceIntelligence().then(d=>{if(live&&d.isCrossBorder)setTax(d)}).catch(()=>{if(live)report("price","无法读取增值税参数")});
    return ()=>{live=false};
  },[shopId]);
  const share=tax?tax.vatRate/(1+tax.vatRate)/(1-tax.taxedReturnRate):0;

  const [factor, setFactor] = useState("");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [warehouseId, setWarehouseId] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<Mode | null>(null);
  const [exporting,setExporting]=useState(false);
  const [batch,setBatch]=useState<Plan>();
  const [clearOld,clear]=useState(false);
  const [excluded,exclude]=useState<string[]>([]);
  const [filter,select]=useState("全部");
  const [page,jump]=useState(0);
  const [running,track]=useState(false);
  useEffect(()=>{
    let active=true;
    const read=()=>invoke<Plan|null>("cross_shop_bulk_latest",{shopId}).then(data=>{
      if(active&&data)setBatch(data);
    }).catch(e=>{if(active)report("price",String(e))});
    void read();
    const timer=running?setInterval(read,1500):undefined;
    return()=>{active=false;clearInterval(timer)};
  },[shopId,running]);
  const retry=batch?.rows.filter(r=>["pending","rejected"].includes(r.status)&&!excluded.includes(r.offer))??[];
  const visible=batch?.rows.filter(r=>filter==="全部"||r.status===filter)??[];
  async function resume(){
    if(!batch||busy||!retry.length)return;
    if(!window.confirm("确认续改 "+shopName+" 的 "+retry.length+" 项？沿用原目标价，"+(clearOld?"同时清除划线价":"保留划线价")))return;
    setBusy("price");track(true);
    try{
      const result=await invoke<Plan>("cross_shop_bulk_execute",{shopId,planId:batch.id,confirmation,resume:true,excluded,clearOld});
      setBatch(result);report("price",summarize(result.rows));
    }catch(e){report("price",String(e))}
    finally{setBusy(null);track(false)}
  }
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
      if(mode==="price"){track(true);exclude([]);clear(false)}
      const result = await invoke<Plan>("cross_shop_bulk_execute", { shopId, planId: plan.id, confirmation });
      if(mode==="price")setBatch(result);
      report(mode, summarize(result.rows));
    } catch {
      report(mode, submitted ? "未取得完整提交结果，请核对 Ozon 后台。" : "未能提交，本次未发起平台修改。");
    } finally {
      setBusy(null);track(false);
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
      {tax&&<div style={{padding:"12px",background:"#eef5ff",color:"#245590",borderRadius:10,marginBottom:12}}>
        增值税 {+(tax.vatRate*100).toFixed(4)}% · 未退税退货率 {+(tax.taxedReturnRate*100).toFixed(4)}% · 综合税负 {(share*100).toFixed(2)}%
        {share>0?<button type="button" disabled={!!busy || !!preview} onClick={()=>setPreview(tax.rows.map(r=>r.sku))}>逐 SKU 保持原利润率 · 预览倍率</button>:" 请在价格与利润监控设置税率"}
        <div><small>按当前最终售价还原加税前利润率，重算佣金、广告、物流、货损和税费。已补税请勿重复操作。下方为独立手动调价。</small></div>
      </div>}
      <form onSubmit={event => { event.preventDefault(); void submit("price"); }}>
        <label>新批次倍率<input required type="number" min="0" step="any" placeholder="例如 1.4"
          value={factor} disabled={!!busy} onChange={event => setFactor(event.target.value)} /></label>
        <button className="dark-button" disabled={!!busy || !(Number(factor) > 0)}>
          {busy === "price" ? "正在提交…" : "提交售价"}
        </button>
      </form>
      {preview && <RepriceDialog preserve mode="target" shopId={shopId} shopName={shopName} skus={preview} warningMargin={tax?.warningMargin??15} onClose={()=>setPreview(undefined)} onChanged={()=>{}}/>}
      {batch&&<details className="price-batch" open>
        <summary>最近调价批次 <span>{batch.rows.filter(r=>r.status==="rejected").length} 项未成功</span></summary>
        <p>{summarize(batch.rows)}</p>
        <p>续改沿用下方目标价。上方倍率只用于新批次。</p>
        <button className="outline-button" disabled={exporting||!!busy||!batch.rows.some(r=>r.status!=="accepted")} onClick={async()=>{
          setExporting(true);
          try{report("price",await invoke<string>("export_bulk_issues",{shopId,planId:batch.id}))}
          catch(e){report("price",String(e))}
          finally{setExporting(false)}
        }}>{exporting?"正在读取商品资料…":"导出全部异常商品 ("+batch.rows.filter(r=>r.status!=="accepted").length+")"}</button>
        <div className="batch-tools"><label><input type="checkbox" disabled={!!busy} checked={clearOld} onChange={e=>clear(e.target.checked)}/>清除划线价（取消折扣展示）</label>
        <button disabled={!!busy||!retry.length} onClick={resume}>从断点继续 ({retry.length})</button>
        </div><div className="batch-tools"><select value={filter} onChange={e=>{select(e.target.value);jump(0)}}>
          {Object.entries({全部:"全部",accepted:"成功",rejected:"未成功",pending:"待提交",unknown:"待核对",skipped:"跳过"}).map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
        <button disabled={!page} onClick={()=>jump(page-1)}>上一页</button> {page+1}/{Math.max(1,Math.ceil(visible.length/20))} <button disabled={(page+1)*20>=visible.length} onClick={()=>jump(page+1)}>下一页</button></div>
        <div className="batch-list">
        {visible.slice(page*20,page*20+20).map(r=><div key={r.offer} className="batch-item">
          <b>{r.offer} · {r.before} → {r.after} {r.currency}</b>
          {["pending","rejected"].includes(r.status)&&<button disabled={!!busy} onClick={()=>exclude(old=>old.includes(r.offer)?old.filter(x=>x!==r.offer):[...old,r.offer])}>{excluded.includes(r.offer)?"恢复":"跳过"}</button>}
          <div className="batch-reason">{r.status==="rejected"?(r.message.includes("Old price is less")?"划线价低于售价":r.message.includes("discount_for_average")?"折扣须超过 5%":r.message.includes("discount_for_low")?"折扣须超过 2 元":r.message.includes("discount_for_top")?"折扣须超过 40 元": "平台拒绝"):r.status==="pending"?"待提交":r.status==="unknown"?(r.message.includes("10060")?"待核对 · 连接超时 10060":"待核对 · 未收到明确回执"):r.message}</div>
          {(r.status==="rejected"||r.status==="unknown")&&<details><summary>平台回执</summary><small style={{overflowWrap:"anywhere"}}>{r.message}</small></details>}
        </div>)}
        </div>
      </details>}
      {feedback.price && <p className="cross-shop-feedback" role="status">{feedback.price}</p>}
    </article>
  </section>;
}

