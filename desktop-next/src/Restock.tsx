import {useEffect,useState,useRef} from "react";
import {createPortal} from "react-dom";
import {invoke} from "@tauri-apps/api/core";
import {inventory,products} from "./bridge";
import type {InventoryRow} from "./types";
import type {PurchaseOrderItem as Item,PurchaseOrderForm,PurchaseOrderSummary} from "./PurchaseOrderPage";

type Product={stock:InventoryRow,item:Item,source:string};
type Edit={pack?:string,qty?:string,selected?:boolean};
const key=(v:string)=>v.trim();
const positive=(v:string)=>Number.isSafeInteger(+v)&&+v>0;
export function plan(r:InventoryRow,days:number,edit:Edit,pack:string){
 const daily=Math.max(r.dailySales,r.dailySales7d);
 const pending=r.transitStock+r.requestedStock+r.plannedQty+r.domesticProductionStock+r.domesticWarehouseStock+r.overseasTransitStock+r.overseasArrivedStock;
 const need=Math.max(0,Math.ceil(daily*days)-r.availableStock-pending);
 const qty=edit.qty??String(need);
 const boxes=positive(pack)&&positive(qty)?Math.ceil(+qty/+pack):0;
 return {daily,pending,need,qty,boxes,total:boxes*Number(pack)};
}
async function options(blank:Item){
 const today=new Date().toISOString().slice(0,10);
 const [stocks,details,history]=await Promise.all([inventory(""),products({from:today,to:today},"").catch(()=>[]),invoke<{orders:PurchaseOrderSummary[]}>("purchase_order_command",{command:"list"})]);
 const specs=new Map(details.map(p=>[p.sku,p] as const));
 const saved=new Map<string,{item:Item,source:string}>();
 const orders=history.orders.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||b.id-a.id);
 for(let i=0;i<orders.length;i+=8){
  const forms=await Promise.all(orders.slice(i,i+8).map(o=>invoke<PurchaseOrderForm>("purchase_order_command",{command:"detail",id:o.id})));
  for(const form of forms) for(const item of form.items) if(item.sku.trim()&&!saved.has(key(item.sku)))saved.set(key(item.sku),{item,source:form.orderNo});
 }
 const rows=stocks.map(stock=>{
  const sku=stock.offerId.trim()||stock.sku;
  const prev=saved.get(key(sku))??saved.get(key(stock.sku));
  const item={...blank,...prev?.item,sku,cartonCount:"",quantity:"",note:""};
  item.productName ||= stock.productName;
  const p=specs.get(stock.sku);
  if(p)for(const [k,v] of [["packageLengthCm",p.lengthCm],["packageWidthCm",p.widthCm],["packageHeightCm",p.heightCm],["unitWeightKg",p.weightKg]] as const)if(v&&v>0&&!item[k])item[k]=String(v);
  return {stock,item,source:prev?.source||""};
 });
 return rows.sort((a,b)=>b.stock.suggestedQty-a.stock.suggestedQty);
}
export function Restock({blank,current,close,add}:{blank:Item,current:Item[],close:()=>void,add:(items:Item[])=>void}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [rows,setRows]=useState<Product[]>([]),[status,setStatus]=useState("正在读取库存及历史采购单…"),[days,setDays]=useState("30"),[query,search]=useState(""),[edits,change]=useState<Record<string,Edit>>({}),[only,filter]=useState(false);
 useEffect(()=>{let active=true;dialog.current?.showModal();options(blank).then(r=>{if(active){setRows(r);setStatus(r.length?"":"暂无库存商品，请先同步库存。")}}).catch(e=>{if(active)setStatus(String(e))});return()=>{active=false;dialog.current?.close()}},[]);
 const update=(sku:string,d:Edit)=>change(old=>({...old,[sku]:{...old[sku],...d}}));
 const used=new Set(current.map(x=>key(x.sku)).filter(Boolean));
 const data=rows.map(({stock:r,item,source})=>{
  const e=edits[r.sku]||{},pack=e.pack??item.unitsPerCarton;
  const disabled=used.has(item.sku)||used.has(r.sku);
  return {r,item,source,pack,e,disabled,...plan(r,+days,e,pack)};
 });
 const visible=data.filter(x=>(!only||x.need>0)&&[x.item.sku,x.item.productName,x.r.productName,x.r.sku].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
 const selected=data.filter(x=>x.e.selected&&!x.disabled);
 const invalid=selected.some(x=>!x.boxes)||new Set(selected.map(x=>x.item.sku)).size!==selected.length;
 const all=visible.filter(x=>!x.disabled&&x.need>0);
 const checked=all.length>0&&all.every(x=>x.e.selected);
 return createPortal(<dialog ref={dialog} className="po-pick" onCancel={close}>
 <header><h2>智能补货</h2><button onClick={close}>取消</button></header>
 <section><input placeholder="搜索货号、SKU 或品名" value={query} onChange={e=>search(e.target.value)}/>
 <label>覆盖天数 <input type="number" min="1" value={days} onChange={e=>setDays(e.target.value)}/></label>
 <label><input type="checkbox" checked={only} onChange={e=>filter(e.target.checked)}/> 只看需补货</label>
 <button disabled={!all.length} onClick={()=>change(old=>{const next={...old};for(const x of all)next[x.r.sku]={...old[x.r.sku],selected:!checked};return next})}>{checked?"取消勾选":"全选"}筛选内需补商品</button></section>
 <p>取近 7 天与 30 天较高日均销量 × 覆盖天数，扣除可售、在途、申请、计划及供应链库存。手改件数优先，按整箱向上取整。保存草稿后，下次按货号或 SKU 读取最近保存的规格。</p>
 <div className="po-pick-scroll"><table><thead><tr>{["选择","货号 / 商品","可售","待入库等","日均","建议件数","采购件数","每箱件数","箱数","实采件数"].map(s=><th key={s}>{s}</th>)}</tr></thead>
 <tbody>{visible.map(({r,item,source,pack,e,disabled,daily,pending,need,qty,boxes,total})=><tr key={r.sku} className={e.selected?"picked":""}>
 <td><input type="checkbox" aria-label={item.sku} disabled={disabled} checked={!!e.selected} onChange={ev=>update(r.sku,{selected:ev.target.checked})}/></td>
 <td title={item.productName+" · "+r.sku+" · 库存更新 "+r.updatedAt}><strong>{item.sku}</strong> {item.productName}<small>{disabled?"已在采购单":source?"沿用 "+source:"首次采购 · 请核对规格"}</small></td>
 <td>{r.availableStock}</td><td title={"在途 "+r.transitStock+" · 申请 "+r.requestedStock+" · 计划 "+r.plannedQty+" · 生产 "+r.domesticProductionStock+" · 国内仓 "+r.domesticWarehouseStock+" · 海运在途 "+r.overseasTransitStock+" · 海外到货 "+r.overseasArrivedStock}>{pending}</td>
 <td title={"7天 "+r.dailySales7d.toFixed(2)+" · 30天 "+r.dailySales.toFixed(2)}>{daily.toFixed(2)}</td>
 <td><button disabled={disabled} title="恢复建议件数" onClick={()=>update(r.sku,{qty:undefined})}>{need}</button></td>
 <td><input type="number" min="0" disabled={disabled} value={qty} onChange={v=>update(r.sku,{qty:v.target.value,selected:true})}/></td>
 <td><input type="number" min="1" disabled={disabled} placeholder="待填" value={pack} onChange={v=>update(r.sku,{pack:v.target.value,selected:true})}/></td>
 <td>{boxes||"—"}</td><td><b>{total||"—"}</b></td></tr>)}</tbody></table>
 {!visible.length&&<p>{status||"无匹配商品"}</p>}</div>
 <footer><strong>已选 {selected.length} 项 · {selected.reduce((s,x)=>s+(x.total||0),0)} 件</strong>
 {invalid&&<span>请填写正整数件数及每箱件数，并检查货号是否重复</span>}
 <button onClick={()=>change(old=>Object.fromEntries(Object.entries(old).map(([k,e])=>[k,{...e,selected:false}])))}>清空选择</button>
 <button disabled={!positive(days)||invalid||!selected.length} onClick={()=>add(selected.map(x=>({...x.item,unitsPerCarton:x.pack,cartonCount:String(x.boxes),quantity:String(x.total)})))}>加入采购单</button></footer></dialog>,document.body)
}
