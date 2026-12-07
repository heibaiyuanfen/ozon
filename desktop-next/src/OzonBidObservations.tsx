import { refreshProductPrice, updateProductPrice } from "./bridge";
import type { ProductPrice } from "./types";
import { useEffect, useRef, useState } from "react";
import { init } from "./charts";

type Observation = { sku: string; price: number; bid: number; at: string; cpcDay?: string };

export function OzonBidObservations({shopId,campaignId,cpcDay,skuCpc,products}: {shopId:string;campaignId:string;cpcDay?:string;skuCpc?:Record<string,number>;products?:{sku:string;offerId?:string;name?:string}[]}) {
  const key = `ozon-bid-observations:${shopId}:${campaignId}`;
  const [rows,setRows]=useState<Observation[]>(()=>{
    try { const saved=JSON.parse(localStorage.getItem(key) ?? "[]"); return Array.isArray(saved) ? saved : []; }
    catch { return []; }
  });
  const [sku,setSku]=useState("");
  const [manualBid,setManualBid]=useState<string | null>(null);
  const observedCpc = Object.hasOwn(skuCpc ?? {}, sku.trim()) ? skuCpc?.[sku.trim()] : undefined;
  const bidValue = manualBid ?? (observedCpc === undefined ? "" : observedCpc.toFixed(4));
  const [quote,setQuote]=useState<ProductPrice|null>(null);
  const [draft,setDraft]=useState("");
  const [reading,setReading]=useState(false);
  const [submitting,setSubmitting]=useState(false);
  const [revision,reload]=useState(0);
  const [priceStatus,setPriceStatus]=useState("");
  useEffect(()=>{
    if(!sku)return;
    let active=true;
    setReading(true);
    setPriceStatus("正在读取 Ozon 当前售价…");
    void refreshProductPrice(sku,shopId).then(price=>{
      if(!active)return;
      setQuote(price);
      setDraft(String(price.price));
      setPriceStatus("");
    }).catch(error=>{
      if(active)setPriceStatus("读取失败："+String(error));
    }).finally(()=>{if(active)setReading(false);});
    return ()=>{active=false;};
  },[sku,shopId,revision]);

  async function submitPrice(){
    if(!quote||quote.sku!==sku||reading||submitting)return;
    const price=Number(draft);
    if(!Number.isFinite(price)||price<=0||price===quote.price)return;
    if(!window.confirm(`确认将 SKU ${sku} 的 Ozon 售价由 ${quote.price} 调整为 ${price} ${quote.currencyCode}？`))return;
    setSubmitting(true);
    try{
      const result=await updateProductPrice({sku,price,oldPrice:quote.oldPrice,minPrice:quote.minPrice,currencyCode:quote.currencyCode},shopId);
      setQuote(result);
      setPriceStatus(Math.abs(result.price-price)<0.01?"Ozon 已回读确认新售价。":"Ozon 已受理，请稍后重新读取核对售价。");
    }catch(error){setPriceStatus(String(error));}
    finally{setSubmitting(false);}
  }
  const currency=quote?.currencyCode||"RUB";
  const [shownSku,setShownSku]=useState("");
  const [error,setError]=useState("");
  const host=useRef<HTMLDivElement>(null);
  const activeSku=shownSku || rows.at(-1)?.sku;
  const points=rows.filter(row=>row.sku===activeSku);
  const current=points.at(-1), prior=points.at(-2);
  useEffect(()=>{
    if (!host.current || !points.length) return;
    const element=host.current;
    const chart=init(element);
    chart.setOption({
      animation:false,
      grid:{left:65,right:58,top:45,bottom:52},
      tooltip:{trigger:"axis"},
      legend:{top:0},
      xAxis:{type:"category", data:points.map(row=>new Date(row.at).toLocaleString("zh-CN",{timeZone:"Asia/Shanghai"})),axisLabel:{hideOverlap:true}},
      yAxis:[{type:"value",name:"售价 ₽",scale:true},{type:"value",name:"出价 ₽",scale:true,splitLine:{show:false}}],
      series:[
        {name:"商品售价",type:"line",data:points.map(row=>row.price)},
        {name:"观察值（CPC / 手填）",type:"line",yAxisIndex:1,data:points.map(row=>row.bid)},
      ],
    });
    const observer=new ResizeObserver(()=>chart.resize());
    observer.observe(element);
    return ()=>{observer.disconnect();chart.dispose();};
  },[rows,activeSku]);
  return <section className="ozon-campaign-products ozon-bid-card">
    <h3>SKU 售价与出价记录</h3>
    <p>输入 SKU 后自动带入该活动昨天的实际平均 CPC（花费 ÷ 点击），也可手填覆盖。观察记录以卢布保存在本机，平台改价使用商品报价币种。</p>
    <form className="campaign-batch-actions" onSubmit={event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      const price=Number(data.get("price")),bid=Number(data.get("bid")),code=sku.trim();
      if(!code||!Number.isFinite(price)||!Number.isFinite(bid)||price<=0||bid<0) return;
      const next=[...rows,{sku:code,price,bid,at:new Date().toISOString(),cpcDay:manualBid===null&&observedCpc!==undefined?cpcDay:undefined}];
      try {localStorage.setItem(key,JSON.stringify(next));setRows(next);setShownSku(code);setError("");}
      catch {setError("无法保存本机记录");}
    }}>
      <select required disabled={submitting} aria-label="商品 SKU" value={sku} onChange={e=>{setSku(e.target.value);setManualBid(null);setDraft("");setQuote(null);setPriceStatus("");setReading(false);}}><option value="">选择活动商品 SKU</option>{products?.map(item=><option key={item.sku} value={item.sku}>{[item.sku,item.offerId,item.name].filter(Boolean).join(" · ")}</option>)}</select>
      <input required name="price" type="number" step="0.01" min="0.01" aria-label="商品售价" placeholder={`售价 ${currency}`} value={draft} disabled={reading||submitting} onChange={e=>setDraft(e.target.value)} />
      <input required name="bid" type="number" step="any" min="0" aria-label="昨日平均 CPC 或手填出价" placeholder="CPC / 出价 ₽" value={bidValue} onChange={e=>setManualBid(e.target.value)} />
      <button disabled={reading||submitting||currency!=="RUB"}>保存观察</button>
      <button type="button" disabled={!sku||reading||submitting} onClick={()=>{setQuote(null);reload(n=>n+1);}}>读取售价</button>
      <button type="button" className="primary" disabled={!quote||reading||submitting||!(Number(draft)>0)||Number(draft)===quote.price} onClick={()=>void submitPrice()}>{submitting?"正在提交…":"提交售价到 Ozon"}</button>
    </form>
    {(quote||priceStatus) && <p role="status">{quote&&`Ozon 当前售价 ${quote.price} ${currency}。`}{priceStatus}</p>}
    {currency!=="RUB" && <p>该商品使用 {currency}，可提交平台售价。卢布观察图仅记录 RUB 报价。</p>}
    {sku.trim() && <p role="status">{manualBid!==null ? "当前为手填值" : observedCpc!==undefined ? ("已带入 " + cpcDay + " 平均 CPC") : "昨日暂无该 SKU 的点击计费数据，可手填或同步广告后重新打开活动。"}</p>}
    {error && <p role="alert">{error}</p>}
    {activeSku && <>
      <label>对比商品<select value={activeSku} onChange={e=>setShownSku(e.target.value)}>
        {[...new Set(rows.map(row=>row.sku))].map(item=><option key={item}>{item}</option>)}
      </select></label>
      {current&&prior&&<p>最近两次：售价 ₽{prior.price} → ₽{current.price}，观察值 ₽{prior.bid}（{prior.cpcDay ? prior.cpcDay + " CPC" : "手填"}） → ₽{current.bid}（{current.cpcDay ? current.cpcDay + " CPC" : "手填"}）
        {prior.bid>0 && `（${((current.bid/prior.bid-1)*100).toFixed(2)}%）`}。</p>}
      <div ref={host} style={{height:240}} aria-label="SKU 售价与观察出价趋势"/>
    </>}
  </section>;
}
