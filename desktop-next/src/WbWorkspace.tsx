import { WbAdOptimization } from "./WbAdOptimization";
import { WbReconciliation } from "./WbReconciliation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowDownLeft, BellRing, Boxes, CheckCheck, Download, RefreshCw, Search, Settings2, ShoppingBag, Truck, X } from "lucide-react";
import { wbShopCenter } from "./bridge";
import "./wb-workspace.css";
import { init as initChart } from "./charts";
import { WbPromotions } from "./WbPromotions";
import { WbProductEditor } from "./WbProductEditor";
import { WbWeeklyReport } from "./WbWeeklyReport";
import { WbInventory } from "./WbInventory";
import { WbPricing } from "./wb-pricing/WbPricing";

import { PurchaseOrderPage } from "./PurchaseOrderPage";
import { PurchaseContractPage } from "./PurchaseContractPage";
import { PurchaseTrackingPage } from "./PurchaseTrackingPage";

import { WbMonthlyProfit } from "./WbMonthlyProfit";
import { wbDateBatches, wbReturnOrderIds } from "./wbProfit";
import { readWbData, estimateWbShipping, wbWarehouseCostKey, type WbWarehouseCost, wbProductCostKey, type WbProductCost } from "./wbProductCosts";

export type WbSection = "purchase_orders" | "contracts" | "purchase_tracking" | "daily" | "orders" | "returns" | "pricing" | "promotions" | "products" | "weekly" | "monthly" | "monthly_actual" | "inventory" | "ad_optimization";
type Json = Record<string, any>;
type Row = { id: string; raw: Json; local: Json; updatedAt: string; status: string; day: string; warehouseId?: string | number | null };
type Snapshot = { warehouses: Row[]; orders: Row[]; returns: Row[]; sync: {message?: string; updatedAt?: string}; running: boolean };
type Shop = {id:string;name:string;sellerType:string};
const empty:Snapshot={warehouses:[],orders:[],returns:[],sync:{},running:false};
const stages:Record<string,string>={awaiting_preparation:"等待备货",prepared:"已经备货",delivering:"配送中",awaiting_receipt:"等待签收",received:"已签收",returning:"退货 / 拒收",cancelled:"已取消",unknown:"状态待核实"};
const returnStages:Record<string,string>={buyer_return:"买家退货",application:"退货申请",returning:"退回途中",pickup:"待取件",expired:"已超期 / 待核实",collected:"已取件 / 完成"};
const today=()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Moscow",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const before=(days:number)=>{const d=new Date(`${today()}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-days);return d.toISOString().slice(0,10)};
const stamp=(s?:string)=>s?new Date(s).toLocaleString("zh-CN"):"尚未同步";
const api=(action:string,payload:Json)=>invoke<Snapshot>("wb_operations",{action,payload});
const value=(x:unknown)=>x==null?"":String(x);
const sourceLabel=(s:unknown)=>s==="sales_return"?"买家退货":s==="item_return"?"退回卖家":s==="claim"?"退货申请":"其他来源";
type Currency = "CNY" | "RUB";
const currencySymbol = (currency: Currency) => currency === "CNY" ? "¥" : "₽";
const money = (n: number, currency: Currency) => `${currencySymbol(currency)}${n.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function WbWorkspace({section,onSection}:{section:WbSection;onSection:(s:WbSection)=>void}) {
  const [shops,setShops]=useState<Shop[]>([]),[shop,setShop]=useState(()=>localStorage.getItem("wb-ops-shop")||"");
  const [settings,setSettings]=useState(false),[error,setError]=useState("");
  const [form,setForm]=useState({name:"",token:""}),[saving,setSaving]=useState(false);
  async function loadShops(){try{const d=await wbShopCenter<{shops:Shop[]}>("dashboard");setShops(d.shops);setShop(s=>d.shops.some(x=>x.id===s)?s:d.shops[0]?.id||"")}catch(e){setError(String(e))}}
  useEffect(()=>{void loadShops()},[]);
  useEffect(()=>{localStorage.setItem("wb-ops-shop",shop)},[shop]);
  async function saveConnection(){setSaving(true);setError("");try{if(form.name.trim()){const result=await wbShopCenter<{shopId:string}>("create_shop",{name:form.name,sellerType:"cross_border",currency:"RUB",timezone:"Europe/Moscow",token:form.token});setShop(result.shopId)}else{if(!shop)throw new Error("请输入新店铺名称");await wbShopCenter("rotate_token",{shopId:shop,token:form.token})}setForm({name:"",token:""});await loadShops();setSettings(false)}catch(e){setError(String(e))}finally{setSaving(false)}}
  const currency: Currency = shops.find(item => item.id === shop)?.sellerType === "cross_border" ? "CNY" : "RUB";
  return <div className="wb-workspace">
    <header className="wbo-header"><div><span className="wbo-eyebrow">WILDBERRIES · 跨境经营工作台</span><h1>{section==="purchase_orders"?"采购单添加":section==="contracts"?"采购合同":section==="purchase_tracking"?"采购跟踪":section==="weekly"?"经营周报":section==="monthly"?"月报利润 · 预估":section==="monthly_actual"?"月报利润 · 实际":section==="products"?"商品中心":section==="promotions"?"促销活动":section==="ad_optimization"?"广告优化与评估":section==="inventory"?"库存管理":section==="pricing"?"价格与利润监控":section==="daily"?"经营总览":section==="orders"?"订单中心":"退货中心"}</h1><p>{section==="monthly_actual"?"按 WB 结算报告核算月度签收利润。":section==="weekly"||section==="monthly"?"按莫斯科日期汇总已同步的 WB 订单。":section==="products"?"查看当前店铺的商品与图片资料。":section==="promotions"?"查看当前店铺的 Wildberries 促销日历。":section==="ad_optimization"?"评估搜索词组的转化与成本，筛选放量和止损候选。":"每日经营、履约进度与海外仓协同"}</p></div><div className="wbo-actions"><select aria-label="WB 店铺" value={shop} onChange={e=>setShop(e.target.value)}>{!shops.length&&<option value="">请接入 WB 店铺</option>}{shops.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><button onClick={()=>setSettings(true)}><Settings2 size={16}/>店铺连接</button></div></header>
    {error&&<div role="alert" className="wbo-error">{error}</div>}
    {shop?section==="purchase_orders"?<PurchaseOrderPage key={shop} wbShopId={shop}/>:section==="contracts"?<PurchaseContractPage key={shop} wbShopId={shop}/>:section==="purchase_tracking"?<PurchaseTrackingPage key={shop} shopId={shop} shopName={shops.find(item=>item.id===shop)?.name||"WB 店铺"} wb/>:section==="ad_optimization"?<WbAdOptimization key={shop} shopId={shop} defaultFrom={before(7)} defaultTo={before(1)} maxDate={today()}/>:section==="inventory"?<WbInventory key={shop} shopId={shop}/>:section==="monthly_actual"?<WbMonthlyProfit key={shop} shopId={shop} currency={currency} today={today()}/>:section==="weekly"?<WbWeeklyReport key={shop} shopId={shop} currency={currency}/>:section==="products"?<WbProductEditor key={shop} shopId={shop}/>:section==="promotions"?<WbPromotions key={shop} shopId={shop}/>:section==="pricing"?<WbPricing key={shop} shopId={shop}/>:<Operations key={shop} shopId={shop} currency={currency} section={section} onSection={onSection}/>:<section className="wbo-panel wbo-empty"><Boxes size={40}/><h2>连接店铺，开始管理多个海外仓</h2><p>同步 FBS、DBS 订单和平台退货记录，按仓库安排备货与取件。</p><button className="primary" onClick={()=>setSettings(true)}>接入 WB 店铺</button></section>}
    {settings&&<div className="wbo-overlay"><form className="wbo-dialog" onSubmit={e=>{e.preventDefault();void saveConnection()}}><div className="wbo-heading"><h2>店铺连接</h2><button type="button" aria-label="关闭" onClick={()=>setSettings(false)}><X size={18}/></button></div><p>已有店铺选择后更新 Token；新增店铺填写名称。凭据沿用本机加密保存。</p><label>当前店铺<select value={shop} onChange={e=>setShop(e.target.value)}><option value="">新增店铺</option>{shops.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label>新增店铺名称（更新现有连接时留空）<input value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label><label>API Token<input required type="password" autoComplete="new-password" value={form.token} onChange={e=>setForm({...form,token:e.target.value})}/></label><p>订单与仓库需要 Marketplace 权限；退货件需要 Analytics 权限；退货申请需要 Buyers returns 权限。仅执行数据读取。</p>{error&&<p className="wbo-error">{error}</p>}<button className="primary" disabled={saving}>{saving?"保存中…":"保存连接"}</button></form></div>}
  </div>
}

const wbRubPerCny = 12.5;
const estimatedCommissionRate = 0.25;
function wbOrderAmount({ raw }: Pick<Row, "raw">) {
  const amounts = [
    { currency: value(raw.convertedCurrencyCode), amount: raw.convertedFinalPrice ?? raw.convertedPrice },
    { currency: value(raw.currencyCode), amount: raw.finalPrice ?? raw.price },
  ];
  for (const [currency, rate] of [["643", 1], ["156", wbRubPerCny]] as const) {
    const quote = amounts.find(item => item.currency === currency &&
      Number.isFinite(Number(item.amount)) && Number(item.amount) > 0);
    if (quote) return Number(quote.amount) / 100 * rate;
  }
  return 0;
}


type AdDay = {day:string; spend:number; attributedSales:number; detail?: {orders:number|null; products:Record<string,[number,number,number]>|null}|null};

type PriceCatalog = {
  updatedAt: string;
  goods: Array<{ nmID: number; currencyIsoCode4217: string;
    sizes: Array<{ sizeID: number; discountedPrice: number }> }>;
};

function ordinaryPriceRub(raw: Json, product: PriceCatalog["goods"][number] | undefined) {
  if (!product?.sizes?.length) return null;
  const sizeId = String(raw.chrtId ?? raw.chrtID ?? raw.chrt_id ?? "").trim();
  const matched = sizeId && product.sizes.find(size => String(size.sizeID) === sizeId);
  const common = product.sizes[0].discountedPrice;
  // A shared price is usable even when the order has no size identifier.
  const price = matched ? matched.discountedPrice :
    product.sizes.every(size => size.discountedPrice === common) ? common : null;
  if (price == null || !Number.isFinite(price) || price <= 0) return null;
  switch (product.currencyIsoCode4217?.toUpperCase()) {
    case "RUB": return price;
    case "CNY": return price * wbRubPerCny;
    default: return null;
  }
}

type DailyProfit = { total:number; cancelled:number; returned:number; amount:number; missing:number; sellerAmount:number; priceMissing:number; cost:number; costMissing:number; first:number; handling:number; last:number; direct:number; shippingMissing:number };
type WbDaily = [string, DailyProfit][];

function WbEstimatedProfit({shopId,currency,daily,revision,filtered,onRange,priceStatus,priceBusy,onPriceSync}: {
  shopId:string;currency:Currency;daily:WbDaily;revision:number;filtered:boolean;onRange:(days:number)=>void;priceStatus:string;priceBusy:boolean;onPriceSync:()=>void;
}) {
  const [ads,setAds] = useState<Record<string,number>>({});
  useEffect(() => {
    let active=true;
    void invoke<AdDay[]>("wb_operations",{action:"ads_list",payload:{shopId}})
      .then(rows=>{ if(active) setAds(Object.fromEntries(rows.map(row=>[row.day,row.spend]))); })
      .catch(()=>{ if(active) setAds({}); });
    return ()=>{active=false;};
  },[shopId,revision]);
  const divisor=currency==="CNY"?wbRubPerCny:1;
  const costMultiplier=currency==="CNY"?1:wbRubPerCny;
  const totals=daily.reduce((total,[day,row])=>({
    sold:total.sold+row.total-row.cancelled-row.returned,
    cancelled:total.cancelled+row.cancelled, returned:total.returned+row.returned,
    sales:total.sales+row.amount/divisor, cost:total.cost+row.cost*costMultiplier,
    sellerSales:total.sellerSales+row.sellerAmount/divisor, priceMissing:total.priceMissing+row.priceMissing,
    ad:total.ad+(ads[day]??0), missing:total.missing+row.costMissing, buyerMissing:total.buyerMissing+row.missing,
    adDays:total.adDays+Number(Object.hasOwn(ads,day)),
  }),{sold:0,cancelled:0,returned:0,sales:0,sellerSales:0,priceMissing:0,cost:0,ad:0,missing:0,buyerMissing:0,adDays:0});
  const commission = totals.sellerSales * estimatedCommissionRate;
  const adComplete=!filtered && daily.length>0 && totals.adDays===daily.length;
  const freightFields=[["first","头程运费"],["handling","海外仓操作费"],["last","预估尾程运费"],["direct","国内直发费用"]] as const;
  const freightTotal=daily.reduce((sum,[,d])=>sum+d.first+d.handling+d.last+d.direct,0)*costMultiplier;
  const incomplete=daily.reduce((sum,[,d])=>sum+d.shippingMissing,0);
  const available=adComplete && !totals.priceMissing && !totals.missing && !incomplete;
  return <section className="wbo-panel">
    <div className="wbo-heading"><h2>实时预估利润</h2><div className="wbo-actions">
      {[["今日",1],["最近7天",7],["最近30天",30]].map(([label,days])=>
        <button key={label} onClick={()=>onRange(Number(days))}>{label}</button>)}
      <button disabled={priceBusy} onClick={onPriceSync}>{priceBusy?"同步价格中…":"同步 WB 普通折后价"}</button>
    </div></div>
    <p role="status">{priceStatus}</p>
    <dl className="wb-finance-kpis">
      <div><dt>有效销量</dt><dd>{totals.sold}</dd></div><div><dt>取消</dt><dd>{totals.cancelled}</dd></div>
      <div><dt>退货 / 拒收</dt><dd>{totals.returned}</dd></div>
      <div><dt>买家订单金额</dt><dd>{totals.buyerMissing?"待确认":money(totals.sales,currency)}</dd></div>
      <div><dt>普通折后价销售额</dt><dd>{totals.priceMissing?"待确认":money(totals.sellerSales,currency)}</dd></div>
      <div><dt>预估 WB 佣金 · 25%</dt><dd>{totals.priceMissing?"待确认":money(commission,currency)}</dd></div>
      <div><dt>商品成本</dt><dd>{money(totals.cost,currency)+(daily.some(([,row])=>row.costMissing)?`（缺 ${daily.reduce((n,[,d])=>n+d.costMissing,0)} 件）`:"")}</dd></div>
      <div><dt>广告费 · {totals.adDays}/{daily.length} 天</dt><dd>{adComplete?money(totals.ad,currency):"待确认"}</dd></div>
      {freightFields.map(([field,label])=><div key={field}><dt>{label} · 已知小计</dt><dd>{money(daily.reduce((sum,[,d])=>sum+d[field],0)*costMultiplier,currency)}</dd></div>)}
      <div><dt>周期预估利润</dt><dd>{available?money(totals.sellerSales-commission-totals.cost-totals.ad-freightTotal,currency):"待确认"}</dd></div>
    </dl>
    <p>普通折后价销售额按当前 WB 后台卖家折后价逐件汇总，排除取消和退货。预估利润 = 普通折后价销售额 − WB 佣金（普通折后价销售额 × 25%）− 商品成本 − 仓配运费 − 广告费。海外仓尾程（元/件）=（长宽高分别四舍五入至整数厘米后相乘 ÷ 1000 − 1）× 2 + 8。国内直发读取价格与利润监控中的国内段、国际段和清关费用。{incomplete>0 && `有 ${incomplete} 件有效订单的仓库类型或费用资料待补齐。`}{filtered?"请清除商品、仓库和配送筛选后查看整店广告利润。":totals.missing?"有商品成本尚未补齐。":""}</p>
    {totals.priceMissing > 0 && <p>有 {totals.priceMissing} 件有效订单缺少可匹配的普通折后价，相关预估利润待确认。</p>}
    <div className="wbo-table-wrap"><table><thead><tr><th>日期</th><th>买家订单金额</th><th>普通折后价销售额</th><th>预估 WB 佣金</th><th>商品成本</th>{freightFields.map(([key,label])=><th key={key}>{label}小计</th>)}<th>广告费</th><th>当天预估利润</th></tr></thead>
      <tbody>{[...daily].reverse().map(([day,row])=>{
        const covered=!filtered && Object.hasOwn(ads,day);
        const cost=row.cost*costMultiplier;
        return <tr key={day}><td>{day}</td><td>{row.missing?"待确认":money(row.amount/divisor,currency)}</td>
          <td>{row.priceMissing?"待确认":money(row.sellerAmount/divisor,currency)}</td>
          <td>{row.priceMissing?"待确认":money(row.sellerAmount/divisor*estimatedCommissionRate,currency)}</td>
          <td>{money(cost,currency)+(row.costMissing?`（缺 ${row.costMissing} 件）`:"")}</td>{freightFields.map(([key])=><td key={key}>{money(row[key]*costMultiplier,currency)}</td>)}<td>{covered?money(ads[day],currency):"—"}</td>
          <td>{covered && !row.priceMissing && !row.costMissing && !row.shippingMissing?money(row.sellerAmount/divisor*(1-estimatedCommissionRate)-cost-ads[day]-(row.first+row.handling+row.last+row.direct)*costMultiplier,currency):"待确认"}</td></tr>;
      })}</tbody></table></div>
  </section>;
}



function WbAdvertising({revision,currency,shopId,from,to,orders,busy,salesKeys,daily,onDay,onRange,activeSeries}:{shopId:string;from:string;to:string;orders:Row[];busy:boolean;salesKeys:string[];daily:WbDaily;onDay:(day:string)=>void;onRange:(days:number)=>void;activeSeries:string;revision:number;currency:Currency}) {
  const [ads,setAds]=useState<AdDay[]>([]);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  useEffect(()=>{
    let active=true;
    invoke<AdDay[]>("wb_operations",{action:"ads_list",payload:{shopId}})
      .then(rows=>{if(active)setAds(rows)})
      .catch(e=>{if(active)setError(String(e))});
    return ()=>{active=false};
  },[shopId,revision]);
  async function sync(start:string,end:string) {
    setPending(true);
    setError("");
    try {
      setAds(await invoke<AdDay[]>("wb_operations",{action:"ads_sync",payload:{shopId,from:start,to:end}}));
    } catch(e) {
      setError(String(e));
    } finally {
      setPending(false);
    }
  }
  const now=today(), week=before(6);
  const selected = new Set(salesKeys);
  const productIds = salesKeys.filter(key => key.startsWith("id:")).map(key => key.slice(3));
  const valid=(start:string,end:string)=>!!start&&!!end&&start<=end&&end<=now&&(Date.parse(end)-Date.parse(start))/86400000<=29;
  const ratio=(spend:number|null,sales:number|null)=>spend!=null&&sales!=null&&sales>0
    ? (100*spend/sales).toFixed(2)+"%" : "—";
  const adsByDay = new Map(ads.map(row => [row.day, row]));
  function adValues(day: string): [number | null, number | null, number | null] {
    const row = adsByDay.get(day);
    if (!row) return [null, null, null];
    if (!selected.size) return [row.spend, row.attributedSales, row.detail?.orders ?? null];
    const products = row.detail?.products;
    if (!products || productIds.length !== salesKeys.length) return [null, null, null];
    return productIds.reduce<[number, number, number]>((sum, id) => {
      const values = products[id] ?? [0, 0, 0];
      return [sum[0] + values[0], sum[1] + values[1], sum[2] + values[2]];
    }, [0, 0, 0]);
  }
  const salesFactor = currency === "CNY" ? 1 / wbRubPerCny : 1;
  const displaySales = (value: number) => money(value * salesFactor, currency);
  const displayAd = (value: number | null) => value === null ? "—" : money(value, currency);
  const spendByDay = daily.map(([day]) => adValues(day)[0]);
  const adTotals = [0, 1, 2].map(index => {
    const values = daily.map(([day]) => adValues(day)[index]);
    return values.length && values.every(value => value !== null)
      ? values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
      : null;
  });
  const sales = daily.reduce((sum, [, day]) => sum + day.amount, 0);
  const hasMissingAmount = daily.some(([, day]) => day.missing > 0);
  const sold = daily.reduce((sum, [, day]) => sum + day.total - day.cancelled - day.returned, 0);
  const total = daily.reduce((sum, [, day]) => sum + day.total, 0);
  const tacos = ratio(adTotals[0], hasMissingAmount ? null : sales * salesFactor);
  return <>
    <div className="wbo-summary-grid">
      <WbDashboardMetrics title="实时销量" metrics={[
        ["销量", sold], ["销售额", hasMissingAmount ? "—" : displaySales(sales)], ["订单量", total], ["客单价", sold && !hasMissingAmount ? displaySales(sales / sold) : "—"],
      ]}/>
      <WbDashboardMetrics title="广告表现" metrics={[
        ["广告花费", displayAd(adTotals[0])], ["广告销售额", displayAd(adTotals[1])], ["广告订单量", adTotals[2] ?? "—"],
        ["TACOS", tacos],
      ]}/>
    </div>
    <section className="wbo-panel">
      <div className="wbo-heading">
        <div><h2>业绩趋势 · {activeSeries || (salesKeys.length ? "已选商品" : "整店")}</h2><span>{from} 至 {to}</span></div>
        <div className="wbo-actions">
          <button onClick={() => onRange(7)}>最近 7 天</button>
          <button onClick={() => onRange(30)}>最近 30 天</button>
          <a href="#wb-sales-filter">选择单品或系列</a>
        </div>
      </div>
      <WbDashboardMetrics metrics={[
        ["销售额", hasMissingAmount ? "—" : displaySales(sales)], ["销量", sold], ["订单量", total], ["取消",daily.reduce((sum,[,d])=>sum+d.cancelled,0)], ["退货 / 拒收",daily.reduce((sum,[,d])=>sum+d.returned,0)], ["广告花费", displayAd(adTotals[0])],
      ]}/>
      <WbOrderTrend currency={currency} daily={daily.map(([day, row]) => [day, { ...row, amount: row.amount * salesFactor }])} spend={spendByDay} onDay={onDay}/>
      <p className="wbo-muted">点击日期或数据点查看订单。金额以 {currency} 显示，换算按 ¥1 = ₽12.5 估算。广告缺失日期留空。</p>
    </section>
    <section className="wbo-panel">
    <div className="wbo-heading"><h2>广告明细</h2><div className="wbo-actions">
      <button disabled={pending||busy} onClick={()=>void sync(week,now)}>同步近 7 天广告</button>
      <button disabled={pending||busy||!valid(from,to)} onClick={()=>void sync(from,to)}>同步所选日期广告</button>
    </div></div>
    <p className="wbo-muted">莫斯科日期，近 7 天含今日。销售和广告随商品或系列筛选，按全仓 FBS + DBS 汇总。商品广告按 WB 商品 ID 归因，旧缓存需重新同步广告。</p>
    {pending&&<p role="status">正在同步广告统计…</p>}
    {error&&<p role="alert" className="wbo-error">{error}</p>}
    <div className="wbo-table-wrap"><table><thead><tr><th>期间</th><th>总销售额（{currency}）</th><th>总销量（件）</th><th>广告订单</th><th>广告订单占比</th><th>广告费（{currency}）</th><th>ACOS</th><th>TACOS</th><th>广告同步覆盖</th></tr></thead><tbody>
      {([["今日",now,now],["近 7 天",week,now],["所选日期",from,to]]).map(([label,start,end])=>{
        const days=Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;
        const rows=ads.filter(r=>r.day>=start&&r.day<=end);
        const complete=days>0&&rows.length===days;
        const productComplete = complete && productIds.length === salesKeys.length &&
          rows.every(row => row.detail?.products != null);
        const productStats = productComplete ? rows.flatMap(row => productIds.map(id =>
          row.detail?.products?.[id] ?? [0, 0, 0])) : [];
        const spend = selected.size
          ? productComplete ? productStats.reduce((sum, item) => sum + item[0], 0) : null
          : complete ? rows.reduce((sum, row) => sum + row.spend, 0) : null;
        const attributed = selected.size
          ? productStats.reduce((sum, item) => sum + item[1], 0)
          : rows.reduce((sum, row) => sum + row.attributedSales, 0);
        const adOrders = selected.size
          ? productComplete ? productStats.reduce((sum, item) => sum + item[2], 0) : null
          : complete && rows.every(row => row.detail?.orders != null)
            ? rows.reduce((sum, row) => sum + (row.detail?.orders ?? 0), 0) : null;
        const eligible = orders.filter(row => row.day >= start && row.day <= end &&
          !["cancelled", "returning"].includes(row.status) && (!selected.size || selected.has(salesProductKey(row))));
        const amounts=eligible.map(wbOrderAmount);
        const sales=amounts.every(n=>Number.isFinite(n)&&n>0)?amounts.reduce((a,b)=>a+b,0):null;
        return <tr key={label}><td><b>{label}</b><small>{start} 至 {end}</small></td>
          <td>{sales === null ? "—" : displaySales(sales)}</td><td>{eligible.length}</td>
          <td>{adOrders ?? "—"}</td><td>{ratio(adOrders, eligible.length)}</td>
          <td>{displayAd(spend)}</td><td>{ratio(spend,attributed)}</td><td>{ratio(spend,sales === null ? null : sales * salesFactor)}</td>
          <td>{days>0?`${rows.length} / ${days} 天`:"日期待选择"}</td></tr>;
      })}
    </tbody></table></div>
    <p className="wbo-muted">销量按有效订单件数，销售额扣除取消与拒收。广告订单占比 = WB 广告归因订单 ÷ 有效订单数，两者统计口径可能不同。ACOS = 广告费 ÷ 广告归因销售额。TACOS = 同币种广告费 ÷ 有效订单销售额。缺少卢布金额时，人民币订单额按 ¥1 = ₽12.5 估算。广告覆盖不足、金额仍缺失或分母为零时显示“—”。</p>
    </section>
  </>;
}

function WbDashboardMetrics({ title, metrics }: { title?: string; metrics: [string, string | number][] }) {
  return <section className={title ? "wbo-panel" : "wbo-trend-metrics"}>
    {title && <div className="wbo-heading"><h2>{title}</h2></div>}
    <dl className="wbo-metric-row">{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd title={String(value)}>{value}</dd></div>)}</dl>
  </section>;
}

type SalesSeries = { name: string; keys: string[] };

function salesProductKey(row: Row) {
  const id = value(row.raw.nmId || row.raw.nmID || row.raw.nm_id || row.raw.nmid).trim();
  if (id && id !== "0") return "id:" + id;
  const article = value(row.raw.article || row.raw.supplierArticle).trim();
  return article ? "article:" + article : "";
}

function Operations({shopId,currency,section,onSection}:{shopId:string;currency:Currency;section:WbSection;onSection:(s:WbSection)=>void}){
  const [data,setData]=useState<Snapshot>(empty),[error,setError]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
  const [from,setFrom]=useState(before(6)),[to,setTo]=useState(today()),[warehouse,setWarehouse]=useState(""),[model,setModel]=useState(""),[status,setStatus]=useState(""),[query,setQuery]=useState(""),[page,setPage]=useState(0);
  const [auto,setAuto]=useState(()=>localStorage.getItem(`wb-auto-${shopId}`)==="true"),[edit,setEdit]=useState<Row|null>(null),[draft,setDraft]=useState<Json>({}),[saving,setSaving]=useState(false),[allReturns,setAllReturns]=useState(true),[returnSource,setReturnSource]=useState("");
  const seriesStorage = "wb-sales-series:" + shopId;
  const [series, setSeries] = useState<SalesSeries[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(seriesStorage) ?? "[]");
      return Array.isArray(saved) ? saved.filter(item => typeof item?.name === "string" &&
        Array.isArray(item.keys) && item.keys.every((key: unknown) => typeof key === "string")) : [];
    } catch {
      return [];
    }
  });
  const [salesKeys, setSalesKeys] = useState<string[]>([]);
  const [salesQuery, setSalesQuery] = useState("");
  const [seriesName, setSeriesName] = useState("");
  const [activeSeries, setActiveSeries] = useState("");
  const [seriesMessage, setSeriesMessage] = useState("");
  const products = useMemo(() => {
    const options = new Map<string, string>();
    for (const row of data.orders) {
      const key = salesProductKey(row);
      if (!key || options.has(key)) continue;
      const article = value(row.raw.article || row.raw.supplierArticle);
      options.set(key, [article, key.startsWith("id:") ? "WB " + key.slice(3) : ""].filter(Boolean).join(" · "));
    }
    return [...options].sort((a, b) => a[1].localeCompare(b[1]));
  }, [data.orders]);

  function saveSalesSeries() {
    const name = seriesName.trim();
    if (!name || !salesKeys.length) return;
    if (series.some(item => item.name === name)) {
      setSeriesMessage("已有同名系列，请使用其他名称。");
      return;
    }
    const next = [...series, { name, keys: salesKeys }];
    try {
      localStorage.setItem(seriesStorage, JSON.stringify(next));
      setSeries(next);
      setActiveSeries(name);
      setSeriesName("");
      setSeriesMessage("系列已保存。");
    } catch {
      setSeriesMessage("无法保存系列，本机存储不可用。");
    }
  }

  const alive=useRef(true),syncing=useRef(false),version=useRef(0);
  const running=busy||data.running;
  async function refresh(){const v=++version.current;try{const d=await api("list",{shopId});if(alive.current&&v===version.current)setData(d)}catch(e){if(alive.current)setError(String(e))}finally{if(alive.current)setLoading(false)}}
  useEffect(()=>{alive.current=true;void refresh();return()=>{alive.current=false}},[shopId]);
  useEffect(()=>{if(!running)return;const timer=setInterval(()=>void refresh(),2500);return()=>clearInterval(timer)},[running,shopId]);
  const [adRevision, setAdRevision] = useState(0);
  async function sync(automatic = false) {
    if (syncing.current || data.running) return;
    syncing.current = true;
    setBusy(true);
    setError("");
    const ranges = wbDateBatches(automatic ? before(6) : from, automatic ? today() : to);
    const errors: string[] = [];
    try {
      for (const range of ranges) {
        try { await api("sync", {...range,shopId}); } catch (reason) { errors.push("订单与退货：" + String(reason)); }
        if (section !== "daily" && section !== "monthly" && !automatic) continue;
        try {
          await invoke("wb_operations", {action:"ads_sync", payload:{...range,shopId}});
          if (alive.current) setAdRevision(value => value + 1);
        } catch (reason) { errors.push("广告：" + String(reason)); }
      }
      if (!errors.length && ranges.length && (automatic || section==="daily")) localStorage.setItem("wb-daily-profit-sync:"+shopId,today());
      await refresh();
      if (alive.current && errors.length) setError(errors.join("；"));
    } finally {
      syncing.current = false;
      if (alive.current) setBusy(false);
    }
  }
  useEffect(()=>{localStorage.setItem(`wb-auto-${shopId}`,String(auto));if(!auto && section!=="daily")return;const tick=()=>{if(!loading && !document.hidden && (auto || localStorage.getItem("wb-daily-profit-sync:"+shopId)!==today()))void sync(true)};if(!auto)tick();const timer=setInterval(tick,60*60*1000);return()=>clearInterval(timer)},[auto,from,to,shopId,data.running,section,loading]);
  useEffect(()=>{setPage(0)},[warehouse,model,status,query,from,to,section,allReturns,returnSource,salesKeys]);
  useEffect(()=>{setStatus(s=>!s||(section==="returns"?returnStages:stages)[s]?s:"");setQuery("")},[section]);
  const whName=(id:unknown)=>{const s=value(id);return data.warehouses.find(w=>value(w.raw.id)===s)?.raw.name||(s?`仓库 ${s}`:"待关联仓库")};
  const byWh=(r:Row,returns=false)=>!warehouse||(warehouse==="unknown"?!value(returns?r.warehouseId:r.raw.warehouseId):value(returns?r.warehouseId:r.raw.warehouseId)===warehouse);
  const scopedOrders=useMemo(()=>data.orders.filter(r=>byWh(r)&&(!model||r.raw._model===model)&&r.day>=from&&r.day<=to),[data.orders,warehouse,model,from,to]);
  const orders = useMemo(() => {
    if (!salesKeys.length) return scopedOrders;
    const selected = new Set(salesKeys);
    return scopedOrders.filter(row => selected.has(salesProductKey(row)));
  }, [scopedOrders, salesKeys]);
  const returns=useMemo(()=>data.returns.filter(r=>byWh(r,true)&&(allReturns||r.day>=from&&r.day<=to)),[data.returns,warehouse,allReturns,from,to]);
  const reminders=data.returns.filter(r=>byWh(r,true)&&["pickup","expired"].includes(r.status));
  const {matched,unmatched}=useMemo(()=>wbReturnOrderIds(data.orders,data.returns),[data.orders,data.returns]);
  const returned=(row:Row)=>row.status==="returning" || matched.has(row.id);
  const activeOrders=orders.filter(row=>row.status!=="cancelled" && !returned(row));
  const amount=wbOrderAmount;
  const amountMissing=activeOrders.filter(r=>!Number.isFinite(amount(r))||amount(r)===0).length;
  const orderAmount=activeOrders.reduce((s,r)=>s+(Number.isFinite(amount(r))?amount(r):0),0);
  const list=(section==="returns"?returns:orders).filter(r=>(!status||r.status===status)&&(section!=="returns"||!returnSource||r.raw._source===returnSource)&&`${r.id} ${r.raw.id||r.raw.saleID||""} ${r.raw.orderId||""} ${r.raw.srid||""} ${r.raw.article||r.raw.supplierArticle||""} ${r.raw.nmId||r.raw.nm_id||""} ${r.raw.imt_name||r.raw.subjectName||r.raw.subject||""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const pages=Math.max(1,Math.ceil(list.length/50)),currentPage=Math.min(page,pages-1),shown=list.slice(currentPage*50,currentPage*50+50);
  const [costVersion,setCostVersion]=useState(0);
  const costs=useMemo(()=>readWbData<WbProductCost>(wbProductCostKey(shopId)),[shopId,costVersion]);
  const warehouseRules=useMemo(()=>readWbData<WbWarehouseCost>(wbWarehouseCostKey(shopId)),[shopId,costVersion]);
  const [directFees,setDirectFees]=useState<Record<string,Parameters<typeof estimateWbShipping>[2]>>({});
  useEffect(()=>{
    if(section!=="monthly")return;
    let active=true;
    invoke<{costs?:typeof directFees}>("wb_pricing",{action:"load",payload:{shopId}})
      .then(data=>{if(active)setDirectFees(data.costs??{});}).catch(e=>{if(active)setError(String(e));});
    const update=()=>setCostVersion(n=>n+1);
    window.addEventListener("wb-warehouse-cost-change",update);
    return ()=>{active=false;window.removeEventListener("wb-warehouse-cost-change",update);};
  },[section,shopId]);
  function orderWarehouse(row:Row){return value(row.raw.warehouseId||row.warehouseId);}
  function shipping(row:Row){
    const key=salesProductKey(row), id=key.startsWith("id:")?key.slice(3):"";
    return estimateWbShipping(warehouseRules["id:"+orderWarehouse(row)],costs[id],directFees["direct:"+id]);
  }
  const [costId,setCostId]=useState("");
  const [draftCost,setDraftCost]=useState("");
  function editCost(id:string){
    if(id){setDraftCost(String(costs[id]?.purchase??""));setCostId(id);}
  }
  const isEstimate = section === "monthly";
  const [priceCatalog, setPriceCatalog] = useState<PriceCatalog>();
  const [priceMessage, setPriceMessage] = useState("");
  const [priceBusy, setPriceBusy] = useState(false);
  const priceSyncVersion = useRef(0);
  useEffect(() => {
    if (!isEstimate) return;
    const version = ++priceSyncVersion.current;
    void invoke<{ catalog?: PriceCatalog }>("wb_pricing", {action:"load",payload:{shopId}})
      .then(result => { if (priceSyncVersion.current === version) setPriceCatalog(result.catalog); })
      .catch(error => { if (priceSyncVersion.current === version) setPriceMessage(String(error)); });
  }, [shopId,isEstimate]);
  async function syncPrices() {
    ++priceSyncVersion.current;
    setPriceBusy(true);
    setPriceMessage("");
    try {
      setPriceCatalog(await invoke<PriceCatalog>("wb_pricing", {action:"sync",payload:{shopId}}));
    } catch (error) {
      setPriceMessage("同步普通折后价失败：" + String(error));
    } finally {
      setPriceBusy(false);
    }
  }
  const prices = useMemo(() => new Map(priceCatalog?.goods.map(product => [String(product.nmID), product])), [priceCatalog]);

  const daily=useMemo<WbDaily>(() => {
    const days = new Map<string,DailyProfit>();

    for(let date=Date.parse(from);date<=Date.parse(to)&&days.size<366;date+=86400000) {
      days.set(new Date(date).toISOString().slice(0,10),{total:0,cancelled:0,returned:0,amount:0,missing:0,sellerAmount:0,priceMissing:0,cost:0,costMissing:0,first:0,handling:0,last:0,direct:0,shippingMissing:0});
    }
    for(const order of orders) {
      const day=days.get(order.day);
      if(!day)continue;
      day.total++;
      if(order.status==="returning" || matched.has(order.id)) {day.returned++;continue;}
      if(order.status==="cancelled") {day.cancelled++;continue;}
      const current=wbOrderAmount(order);
      if(current>0)day.amount+=current;
      else day.missing++;
      if (isEstimate) {
        const productKey = salesProductKey(order);
        const sellerPrice = ordinaryPriceRub(order.raw, productKey.startsWith("id:") ? prices.get(productKey.slice(3)) : undefined);
        if (sellerPrice === null) day.priceMissing++;
        else day.sellerAmount += sellerPrice;
      }
      const saved=String(costs[salesProductKey(order).replace(/^id:/,"")]?.purchase??"");
      if(saved?.trim() && Number.isFinite(Number(saved)) && Number(saved)>=0) day.cost+=Number(saved);
      else day.costMissing++;
      const freight=shipping(order);
      if(Object.values(freight).some(v=>v===null))day.shippingMissing++;
      for(const field of ["first","handling","last","direct"] as const)day[field]+=freight[field]??0;
    }
    return [...days];
  },[orders,matched,from,to,costs,warehouseRules,directFees,isEstimate,prices]);
  async function save(row:Row,local:Json,kind="return"){setSaving(true);setError("");try{await api("save_local",{shopId,id:row.id,kind,local});await refresh();setEdit(null)}catch(e){setError(String(e))}finally{setSaving(false)}}
  function exportRows(){const heading=section==="returns"?["退货编号","原订单号/SRID","来源","仓库","状态","日期","取件地址","取件截止日"]:["订单号","仓库","配送模式","状态","创建日期","货号","平台状态"];
    const rows=list.map(r=>section==="returns"?[r.raw.id||r.raw.saleID||r.raw.shkId,r.raw.orderId||r.raw.srid,sourceLabel(r.raw._source),whName(r.warehouseId),returnStages[r.status],r.day,r.local.address||r.raw.dstOfficeAddress,r.local.due]:[r.raw.id,whName(r.raw.warehouseId),r.raw._model,stages[r.status],r.day,r.raw.article,`${r.raw.supplierStatus||""}/${r.raw.wbStatus||""}`]);
    const escape=(v:unknown)=>`"${value(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')}"`;const blob=new Blob(["\ufeff"+[heading,...rows].map(r=>r.map(escape).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=`WB-${section}-${from}-${to}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
  const openOrderDay = useCallback((day: string) => {
    setFrom(day);
    setTo(day);
    onSection("orders");
  }, [onSection]);
  return <>
    <section className="wbo-toolbar wbo-panel"><label>开始日期<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label><label>结束日期<input type="date" value={to} min={from} max={today()} onChange={e=>setTo(e.target.value)}/></label><label>海外仓<select value={warehouse} onChange={e=>setWarehouse(e.target.value)}><option value="">全部仓库</option>{data.warehouses.map(w=><option key={w.id} value={value(w.raw.id)}>{w.raw.name} · {w.raw.id}</option>)}<option value="unknown">待关联仓库</option></select></label><label>配送模式<select value={model} disabled={section==="returns"} onChange={e=>setModel(e.target.value)}><option value="">FBS + DBS</option><option value="fbs">FBS</option><option value="dbs">DBS</option></select></label><button className="primary" disabled={running||!from||!to||to<from||(Date.parse(to)-Date.parse(from))/86400000>365} onClick={()=>void sync()}><RefreshCw size={16} className={running?"spin":""}/>{running?"正在同步…":(section==="daily"||section==="monthly")?"同步订单、退货与广告":"同步订单与退货"}</button><label className="wbo-check"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/>每小时自动同步（含广告）</label><small>莫斯科日期 · 长周期分批同步 · 退货独立回补近 90 天 · 总览打开时每日更新</small></section>
    {section==="monthly" && <section className="wbo-panel"><h2>发货仓与运费规则</h2><div className="wbo-table-wrap"><table><thead><tr><th>订单发货仓</th><th>发货类型</th><th>单件海外仓操作费（CNY）</th></tr></thead><tbody>{[...new Set(orders.map(orderWarehouse))].map(id=>{
      const key="id:"+id,rule=warehouseRules[key];
      function update(next:WbWarehouseCost){
        const storage=wbWarehouseCostKey(shopId);
        localStorage.setItem(storage,JSON.stringify({...readWbData(storage),[key]:next}));
        window.dispatchEvent(new Event("wb-warehouse-cost-change"));
      }
      return <tr key={id}><td>{whName(id)}<small>{id}</small></td><td><select disabled={!id} value={rule?.kind??""} onChange={e=>update({kind:e.target.value as WbWarehouseCost["kind"],handling:rule?.handling??""})}><option value="" disabled>待确认</option><option value="overseas">海外仓</option><option value="domestic">国内直发</option></select></td><td>{rule?.kind==="overseas"?<input aria-label="单件操作费" type="number" min="0" step="any" value={rule.handling} onChange={e=>update({...rule,handling:e.target.value})}/>:"—"}</td></tr>;
    })}</tbody></table></div></section>}
    {section === "monthly" && <WbEstimatedProfit shopId={shopId} currency={currency} daily={daily} revision={adRevision}
      priceBusy={priceBusy} onPriceSync={() => void syncPrices()}
      priceStatus={priceMessage || (priceCatalog?.updatedAt ? "后台价格快照：" + stamp(priceCatalog.updatedAt) : "暂无普通折后价快照，请同步 WB 价格。")}
      filtered={!!(warehouse || model || salesKeys.length)} onRange={days=>{setFrom(before(days-1));setTo(today());}} />}
    {section==="monthly" && <section className="wbo-panel"><div className="wbo-heading"><h2>商品与订单明细</h2><span>双击商品行可编辑单件商品成本</span></div>
    <div className="wbo-table-wrap" style={{maxHeight:480}}><table><thead><tr>{["下单日期","订单号","商品 / 货号","WB 商品 ID","发货仓 / 类型","头程 / 操作费（CNY）","预估尾程（CNY）","直发费用（CNY）","状态","订单金额","单件成本（CNY）","计入成本（CNY）"].map(label=><th key={label}>{label}</th>)}</tr></thead>
    <tbody>{orders.map(row=>{
      const key=salesProductKey(row), id=key.startsWith("id:")?key.slice(3):"";
      const unit=String(costs[id]?.purchase??"").trim(), excluded=returned(row)||row.status==="cancelled";
      const wh=orderWarehouse(row),kind=warehouseRules["id:"+wh]?.kind,fees=shipping(row);
      const show=(v:number|null)=>excluded?"0":v===null?"待补齐":money(v,"CNY");
      return <tr key={row.id} onDoubleClick={()=>editCost(id)}><td>{row.day}</td><td>{row.raw.id||row.id}</td><td>{row.raw.article||row.raw.supplierArticle}<small>{row.raw.imt_name||row.raw.subjectName||row.raw.subject}</small></td><td>{id||"缺少商品 ID"}</td><td>{whName(wh)}<small>{kind==="overseas"?"海外仓":kind==="domestic"?"国内直发":"类型待确认"}</small></td><td>{kind==="overseas"?show(fees.first)+" / "+show(fees.handling):"—"}</td><td>{kind==="overseas"?show(fees.last):"—"}</td><td>{kind==="domestic"?show(fees.direct):"—"}</td><td>{returned(row)?"退货 / 拒收":stages[row.status]||row.status}</td><td>{wbOrderAmount(row)>0?money(wbOrderAmount(row)/(currency==="CNY"?wbRubPerCny:1),currency):"—"}</td><td><button disabled={!id} onClick={()=>editCost(id)}>{unit||"补充成本"}</button></td><td>{excluded?"0":unit||"待补齐"}</td></tr>;
    })}</tbody></table></div>{!orders.length&&<p>所选日期暂无订单。</p>}</section>}
    {costId&&<div className="wbo-overlay"><form className="wbo-dialog" onSubmit={e=>{
      e.preventDefault();
      const key=wbProductCostKey(shopId), current=readWbData<WbProductCost>(key);
      try{localStorage.setItem(key,JSON.stringify({...current,[costId]:{...current[costId],purchase:draftCost}}));}
      catch(err){setError(String(err));return;}
      setCostVersion(n=>n+1);setCostId("");
    }}><h2>编辑商品成本</h2><p>WB 商品 {costId} · 与商品中心共用</p><label>单件商品成本（CNY）<input autoFocus required type="number" min="0" step="any" value={draftCost} onChange={e=>setDraftCost(e.target.value)}/></label><div className="wbo-actions"><button type="button" onClick={()=>setCostId("")}>取消</button><button className="primary">保存成本</button></div></form></div>}
    {section==="monthly"&&<WbMonthlyProfit shopId={shopId} currency={currency} today={today()}/>}
    {section === "daily" && <WbAdvertising revision={adRevision} currency={currency} shopId={shopId} from={from} to={to} orders={data.orders.map(row=>matched.has(row.id)?{...row,status:"returning"}:row)} busy={running} salesKeys={salesKeys} daily={daily} onDay={openOrderDay} onRange={days => { setFrom(before(days - 1)); setTo(today()); }} activeSeries={activeSeries}/>}
    {(section === "daily" || (section === "orders" && salesKeys.length > 0)) &&
      <section className="wbo-panel" id="wb-sales-filter">
        <div className="wbo-heading"><h2>商品销售筛选</h2><button disabled={!salesKeys.length}
          onClick={() => { setSalesKeys([]); setActiveSeries(""); setSeriesMessage(""); }}>恢复整店</button></div>
        {section === "daily" && <>
          <div className="wbo-toolbar">
            <label>系列<select value={activeSeries} onChange={event => {
              const name = event.target.value;
              setActiveSeries(name);
              setSalesKeys(series.find(item => item.name === name)?.keys ?? []);
              setSeriesMessage("");
            }}><option value="">选择已保存系列</option>
              {series.map(item => <option key={item.name} value={item.name}>{item.name} · {item.keys.length} 款</option>)}
            </select></label>
            <label>搜索商品<input placeholder="货号或 WB 商品 ID" value={salesQuery}
              onChange={event => setSalesQuery(event.target.value)} /></label>
            <label>新系列名称<input value={seriesName} maxLength={80} onChange={event => setSeriesName(event.target.value)} /></label>
            <button disabled={!salesKeys.length || !seriesName.trim()} onClick={saveSalesSeries}>保存为系列</button>
          </div>
          <details><summary>选择商品（可多选）</summary>
            <div style={{ maxHeight: 200, overflowY: "auto" }}>
              {products.filter(([, label]) => label.toLowerCase().includes(salesQuery.trim().toLowerCase())).map(([key, label]) =>
                <label className="wbo-check" key={key}><input type="checkbox" checked={salesKeys.includes(key)}
                  onChange={event => {
                    const checked = event.target.checked;
                    setSalesKeys(previous => checked ? [...previous, key] : previous.filter(item => item !== key));
                    setActiveSeries("");
                    setSeriesMessage("");
                  }} />{label}</label>)}
            </div>
            {!products.length && <p>同步订单后可选择商品。</p>}
          </details>
        </>}
        <p role="status">{activeSeries ? `系列「${activeSeries}」 · ` : ""}{salesKeys.length ? `已选 ${salesKeys.length} 款商品` : "全部商品"}{seriesMessage && ` · ${seriesMessage}`}</p>
      </section>}
    {error&&<div className="wbo-error" role="alert">{error}</div>}
    {section==="orders" && <WbReconciliation key={from+"/"+to} shopId={shopId} from={from} to={to} disabled={running}/>}
    {section!=="monthly"&&reminders.length>0&&<div className="wbo-reminder" role="status"><BellRing size={22}/><div><b>{reminders.length} 件退货需要安排取件或核实</b><p>{reminders.slice(0,3).map(r=>`${r.raw.orderId||r.raw.srid||r.raw.id||r.raw.shkId} · ${whName(r.warehouseId)}${(r.local.due||r.raw.expiredDt)?` · 截止 ${r.local.due||value(r.raw.expiredDt).slice(0,10)}`:""}`).join("；")}</p></div><button onClick={()=>{onSection("returns");setStatus("pickup");setAllReturns(true)}}>查看取件清单</button></div>}
    {section==="daily"?<> <section className="wbo-panel"><div className="wbo-heading"><h2>履约进度</h2><button onClick={()=>onSection("orders")}>进入订单中心 →</button></div><div className="wbo-stages">{Object.entries(stages).map(([s,label])=><button key={s} onClick={()=>{onSection("orders");setTimeout(()=>setStatus(s),0)}}><span className={`wbo-dot ${s}`}/><span>{label}</span><b>{orders.filter(r=>r.status===s).length}</b></button>)}</div></section>
      <div className="wbo-kpis">{[["周期订单量",orders.length,"平台订单明细",ShoppingBag],["扣除取消 / 拒收后订单额",money(orderAmount / (currency === "CNY" ? wbRubPerCny : 1), currency),amountMissing?`${amountMissing} 单金额或 RUB 币种缺失`:"订单额，非结算收入",Boxes],["待备货订单",orders.filter(r=>r.status==="awaiting_preparation").length,"按所选仓库安排备货",Truck],["取件 / 超期待核实",reminders.length,"跨日期待办，避免漏取",ArrowDownLeft]].map(([label,v,note,Icon])=>{const I=Icon as typeof Boxes;return <section className="wbo-panel wbo-kpi" key={String(label)}><span><I size={18}/>{String(label)}</span><strong>{String(v)}</strong><small>{String(note)}</small></section>})}</div>
      <section className="wbo-panel"><div className="wbo-heading"><h2>每日经营明细</h2><span>按订单创建日归属{unmatched>0 && ` · 店铺有 ${unmatched} 条退货未关联订单`}</span></div><div className="wbo-table-wrap"><table><thead><tr><th>日期</th><th>订单量</th><th>取消</th><th>退货 / 拒收</th><th>有效订单量</th><th>有效订单额</th><th>查看</th></tr></thead><tbody>{[...daily].reverse().map(([day,d])=><tr key={day}><td>{day}</td><td>{d.total}</td><td>{d.cancelled}</td><td>{d.returned}</td><td>{d.total-d.cancelled-d.returned}</td><td>{money(d.amount / (currency === "CNY" ? wbRubPerCny : 1), currency)}</td><td><button onClick={()=>{setFrom(day);setTo(day);onSection("orders")}}>订单明细</button></td></tr>)}</tbody></table></div></section>
      <section className="wbo-panel"><div className="wbo-heading"><h2>海外仓协同</h2><span>{data.warehouses.length} 个平台仓库</span></div><div className="wbo-table-wrap"><table><thead><tr><th>仓库</th><th>订单量</th><th>等待备货</th><th>已经备货</th><th>配送中</th><th>等待签收</th><th>待取退货</th></tr></thead><tbody>{[...data.warehouses.map(w=>({id:value(w.raw.id),name:w.raw.name})),{id:"",name:"待关联仓库"}].map(w=>{const os=orders.filter(r=>value(r.raw.warehouseId)===w.id);return <tr key={w.id}><td><button onClick={()=>{setWarehouse(w.id||"unknown");onSection("orders")}}>{w.name}</button><small>{w.id}</small></td><td>{os.length}</td>{["awaiting_preparation","prepared","delivering","awaiting_receipt"].map(s=><td key={s}>{os.filter(r=>r.status===s).length}</td>)}<td>{reminders.filter(r=>value(r.warehouseId)===w.id).length}</td></tr>})}</tbody></table></div></section>
    </>:section==="monthly"?null:<section className="wbo-panel">
      <div className="wbo-heading"><div><h2>{section==="orders"?"每日订单明细":"退货与取件清单"}</h2><p>{section==="orders"?"平台状态自动更新；备货标记仅用于本地协同，不会向 WB 提交发货。":"买家退货、退回卖家按近90天独立回补，退货申请读取近14天；买家退货不代表实物已到可取件。仓库仅精确关联，未匹配时可手动指定。"}</p></div><button onClick={exportRows}><Download size={16}/>导出筛选结果</button></div>
      {section==="returns"&&<div className="wbo-source-summary">{["sales_return","item_return","claim"].map(source=><button key={source} className={returnSource===source?"selected":""} onClick={()=>{setReturnSource(returnSource===source?"":source);setStatus("")}}>{sourceLabel(source)} · {returns.filter(r=>r.raw._source===source).length} 条</button>)}<small>不同来源为不同业务记录，不直接相加为实物退货件数。</small></div>}
      <div className="wbo-tabs"><button className={!status?"selected":""} onClick={()=>setStatus("")}>全部 {section==="orders"?orders.length:returns.length}</button>{Object.entries(section==="orders"?stages:returnStages).map(([s,label])=><button className={status===s?"selected":""} key={s} onClick={()=>setStatus(s)}>{label} {(section==="orders"?orders:returns).filter(r=>r.status===s).length}</button>)}</div>
      <div className="wbo-list-tools"><div className="wbo-search"><Search size={16}/><input aria-label="搜索订单" placeholder="搜索订单号、退货编号、SRID、货号或商品" value={query} onChange={e=>setQuery(e.target.value)}/></div>{section==="returns"&&<label className="wbo-check"><input type="checkbox" checked={allReturns} onChange={e=>setAllReturns(e.target.checked)}/>查看全部已缓存退货（不限制日期）</label>}<span>{list.length} 条</span></div>
      <div className="wbo-table-wrap"><table><thead><tr><th>{section==="orders"?"订单 / 商品":"退货编号 / 原订单"}</th><th>所属仓库</th><th>{section==="orders"?"配送模式":"取件地点 / 截止日"}</th><th>状态</th><th>日期</th><th>操作</th></tr></thead><tbody>{shown.map(r=><tr key={r.id}><td><b>{section==="orders"?r.raw.id:r.raw.id||r.raw.saleID||r.raw.shkId}</b><small>{section==="orders"?`${r.raw.article||r.raw.supplierArticle||""} · 商品 ${r.raw.nmId||"—"}`:`原订单 ${r.raw.orderId||"未提供"} · SRID ${r.raw.srid||"未提供"}`}</small><small>{section==="returns"?sourceLabel(r.raw._source):""}</small><small>{section==="orders"?r.raw.rid:r.raw.imt_name||r.raw.subjectName||r.raw.subject}</small></td><td>{section==="returns"&&!value(r.warehouseId)&&r.raw.warehouseName?`${r.raw.warehouseName}（店铺仓待关联）`:whName(section==="orders"?r.raw.warehouseId:r.warehouseId)}<small>{value(section==="orders"?r.raw.warehouseId:r.warehouseId)||"平台未提供，待关联"}</small></td><td>{section==="orders"?value(r.raw._model).toUpperCase():<>{r.local.address||r.raw.dstOfficeAddress||"平台未提供地址"}<small className={(r.local.due||value(r.raw.expiredDt).slice(0,10))&&(r.local.due||value(r.raw.expiredDt).slice(0,10))<today()&&r.status!=="collected"?"wbo-overdue":""}>{(r.local.due||r.raw.expiredDt)?`取件截止 ${r.local.due||value(r.raw.expiredDt).slice(0,10)}`:"未设置取件截止日"}</small></>}</td><td><span className={`wbo-status ${r.status}`}>{(section==="orders"?stages:returnStages)[r.status]}</span><small>{section==="orders"?`${r.raw.supplierStatus||"未返回"} / ${r.raw.wbStatus||"未返回"}`:r.raw.returnStatus||(r.raw._source==="sales_return"?"销售记录确认买家退货；取件物流待核实":`申请状态 ${r.raw.status??"—"} / ${r.raw.status_ex??"—"}`)}</small></td><td>{r.day||"平台未提供"}<small>同步 {stamp(r.updatedAt)}</small></td><td>{section==="orders"?(["awaiting_preparation","prepared"].includes(r.status)?<button disabled={saving} onClick={()=>void save(r,{...r.local,prepared:!r.local.prepared},"order")}><CheckCheck size={15}/>{r.local.prepared?"撤销备货":"标记已备货"}</button>:"—"):<button onClick={()=>{setEdit(r);setDraft({...r.local})}}>取件 / 关联仓库</button>}</td></tr>)}{!shown.length&&<tr><td className="wbo-empty" colSpan={6}>{loading?"正在读取缓存…":running?"数据正在同步，完成的记录会自动显示":"暂无匹配记录，请调整筛选或同步数据。"}</td></tr>}</tbody></table></div>
      <div className="wbo-pagination"><span>每页 50 条</span><button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>上一页</button>{currentPage+1} / {pages}<button disabled={currentPage>=pages-1} onClick={()=>setPage(currentPage+1)}>下一页</button></div>
    </section>}
    <details className="wbo-panel wbo-sync" open={running||undefined}><summary>同步状态 · {stamp(data.sync.updatedAt)}{running?" · 进行中":""}</summary><pre>{data.sync.message||"暂无同步记录。请选择日期后同步；每个数据源分别记录结果，失败时保留已有缓存。"}</pre><p>实物退货与买家退货回补近 90 天；退货申请接口仅提供近 14 天记录。接口返回0条只代表该来源当前查询无记录，不能代表店铺没有退货。取件提醒在本工作台内显示，需保持程序运行并及时同步。</p></details>
    {edit&&<div className="wbo-overlay"><form className="wbo-dialog" onSubmit={e=>{e.preventDefault();void save(edit,draft)}}><div className="wbo-heading"><h2>退货取件安排</h2><button aria-label="关闭" type="button" onClick={()=>setEdit(null)}><X size={18}/></button></div><b>退货 {edit.raw.id||edit.raw.shkId}</b><p>原订单 {edit.raw.orderId||edit.raw.srid||"平台未提供"}</p><label>关联海外仓<select value={value(draft.warehouseId??edit.warehouseId)} onChange={e=>setDraft({...draft,warehouseId:e.target.value})}><option value="">待关联仓库</option>{data.warehouses.map(w=><option key={w.id} value={value(w.raw.id)}>{w.raw.name} · {w.raw.id}</option>)}</select></label><label>取件地址<input value={draft.address??edit.raw.dstOfficeAddress??""} onChange={e=>setDraft({...draft,address:e.target.value})}/></label><label>取件截止日期<input type="date" value={draft.due??value(edit.raw.expiredDt).slice(0,10)} onChange={e=>setDraft({...draft,due:e.target.value})}/></label><label className="wbo-check"><input type="checkbox" checked={!!draft.ready} onChange={e=>setDraft({...draft,ready:e.target.checked})}/>已核实实物到达，加入取件提醒</label><label className="wbo-check"><input type="checkbox" checked={!!draft.collected} onChange={e=>setDraft({...draft,collected:e.target.checked,collectedAt:e.target.checked?new Date().toISOString():null})}/>我已取件</label><label>备注<textarea value={draft.note||""} onChange={e=>setDraft({...draft,note:e.target.value})}/></label><p>这些安排保存在本机，不会审批退款或改变 WB 平台订单状态。</p>{error&&<p className="wbo-error">{error}</p>}<button className="primary" disabled={saving}>{saving?"保存中…":"保存取件安排"}</button></form></div>}
  </>
}

function WbOrderTrend({ currency, daily, spend, onDay }: {
  currency: Currency;
  daily: WbDaily;
  spend: (number | null)[];
  onDay: (day: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const selected = useRef(0);
  const chart = useRef<ReturnType<typeof initChart> | null>(null);

  useEffect(() => {
    const element = container.current;
    if (!element || !daily.length) return;
    const instance = initChart(element);
    chart.current = instance;
    selected.current = 0;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    instance.setOption({
      animation: !reduceMotion,
      animationDuration: 1200,
      animationEasing: "cubicOut",
      grid: { left: 75, right: 135, top: 48, bottom: 36 },
      legend: { top: 5 },
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: daily.map(([day]) => day),
        triggerEvent: true,
        axisLabel: { formatter: (day: string) => day.slice(5), hideOverlap: true, color: "#64748b" },
      },
      yAxis: [
        { type: "value", name: `销售额 / ${currencySymbol(currency)}`, min: 0, splitLine: { lineStyle: { color: "#e7eef8" } } },
        { type: "value", name: `广告 / ${currencySymbol(currency)}`, min: 0, splitLine: { show: false } },
        { type: "value", name: "销量 / 件", min: 0, minInterval: 1, offset: 65, splitLine: { show: false } },
      ],
      series: [
        { name: "销售额", type: "line", smooth: true, smoothMonotone: "x",
          data: daily.map(([, day]) => day.missing ? null : day.amount), itemStyle: { color: "#2469ff" },
          tooltip: { valueFormatter: (value: unknown) => typeof value === "number" ? money(value, currency) : "—" },
          lineStyle: { width: 3 }, areaStyle: { opacity: 0.12 } },
        ...([["订单量","total"],["取消","cancelled"],["退货 / 拒收","returned"]] as const).map(([name,field])=>({name,type:"line",yAxisIndex:2,data:daily.map(([,day])=>day[field])})),
        { name: "销量", type: "line", smooth: true, smoothMonotone: "x", yAxisIndex: 2,
          data: daily.map(([, day]) => day.total - day.cancelled - day.returned), itemStyle: { color: "#269d68" } },
        { name: "广告花费", type: "line", smooth: true, smoothMonotone: "x", yAxisIndex: 1,
          data: spend, tooltip: { valueFormatter: (value: unknown) => typeof value === "number" ? money(value, currency) : "—" }, itemStyle: { color: "#e98925" } },
      ],
    });
    instance.on("click", ({ dataIndex, value, componentType }) => {
      const day = componentType === "xAxis" ? String(value) : daily[dataIndex]?.[0];
      if (day) onDay(day);
    });
    const observer = new ResizeObserver(() => instance.resize());
    observer.observe(element);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, [currency, daily, spend, onDay]);

  if (!daily.length) return <p className="wbo-muted">请选择有效的日期范围。</p>;

  return <div ref={container} className="wbo-order-curve" tabIndex={0}
    aria-label="业绩趋势，使用左右方向键选择日期，按 Enter 查看订单"
    onFocus={() => chart.current?.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: selected.current })}
    onBlur={() => chart.current?.dispatchAction({ type: "hideTip" })}
    onKeyDown={event => {
      if (event.key === "Enter") {
        onDay(daily[selected.current][0]);
      } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        selected.current = Math.min(daily.length - 1, Math.max(0, selected.current + (event.key === "ArrowLeft" ? -1 : 1)));
        chart.current?.dispatchAction({ type: "showTip", seriesIndex: 0, dataIndex: selected.current });
      }
    }}/>;
}
