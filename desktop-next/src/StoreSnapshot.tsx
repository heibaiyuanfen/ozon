import {useRef} from "react";
import {Wallet,CalendarDays,BadgeCheck,Settings2} from "lucide-react";
import "./snapshot.css";
import {useEffect,useState} from "react";
import {invoke} from "@tauri-apps/api/core";
type Week={start:string,days:Record<string,number>};
type Cash={balance:number|null,currency:string,updated:string,from:string,to:string,payments?:{payment:number,currency_code:string}[]};
const fmt=(n:number)=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const date=(ms:number)=>new Date(ms).toISOString().slice(0,10);
export function useSnapshot<T>(shopId:string,ads:boolean,revision:unknown,extra?:unknown){
 const [result,set]=useState<{shopId:string,data?:T,error?:string}>();
 useEffect(()=>{if(!shopId)return;let live=true;const read=()=>invoke<T>('store_snapshot',{shopId,ads}).then(data=>{if(live)set({shopId,data})},()=>{if(live)set({shopId,error:'读取失败'})});
 void read();const timer=setInterval(read,120000);return()=>{live=false;clearInterval(timer)}},[shopId,ads,revision,extra]);
 return result?.shopId===shopId?result:undefined
}
export function Weekly({week,id,shop,budget}:{week?:Week,id:string,shop:string,budget?:number|null}){
 const key='cycle:'+shop+':'+id;
 const [manual,set]=useState(()=>localStorage.getItem(key)||'');
 const today=Date.parse(date(Date.now()+10800000)),day=86400000;
 const anchor=Date.parse(manual||week?.start||'');
 const valid=Number.isFinite(anchor)&&anchor<=today;
 const start=valid?today-(today-anchor)%(7*day):today-6*day;
 const days=Object.entries(week?.days||{}).filter(([d])=>d>=date(start)&&d<=date(today));
 const spent=days.reduce((s,[,v])=>s+v,0);
 const partial=days.length<(today-start)/day+1;
 const ratio=days.length&&budget&&budget>0?spent/budget*100:null;
 const modal=useRef<HTMLDialogElement>(null);
 const range=date(start).slice(5)+" – "+date(start+6*day).slice(5);
 const mode=manual?"手动校准":valid?"按创建日":"近7天参考";
 return <td onDoubleClick={e=>e.stopPropagation()}>
 <button type="button" className="week-meter" title={mode+" · 点击校准周期"} onClick={()=>modal.current?.showModal()}>
 <span><b>{days.length?"₽"+fmt(spent):"待同步"}</b><em style={{color:ratio!=null&&ratio>=100?"#bc3543":ratio!=null&&ratio>=80?"#b56509":"#2760cc"}}>{ratio==null?"—":ratio.toFixed(1)+"%"}</em></span>
 <progress value={Math.min(100,Math.max(0,ratio??0))} max="100" aria-label="周预算已用" className={ratio==null?"":ratio>=100?"over":ratio>=80?"warn":""}/>
 <span>{valid?range:"近7天参考"}{partial&&days.length>0?" · 不完整":""}<Settings2 size={12}/></span>
 </button>
 <dialog className="cycle-edit" ref={modal}><b>预算周期 · {id}</b><p>{range}　{mode}（莫斯科时间）</p>
 <label>后台任一周预算起始日 <input type="date" max={date(today)} value={manual} onChange={e=>{localStorage.setItem(key,e.target.value);set(e.target.value)}}/></label>
 <p>清空日期恢复自动计算。缺少创建日时请刷新活动清单。</p>
 <button onClick={()=>modal.current?.close()}>完成</button></dialog></td>
}
export function Balance({shop,revision}:{shop:string,revision:unknown}){
 const result=useSnapshot<Cash>(shop,false,revision),d=result?.data;
 const key="ozon:payment:"+shop;
 const [plan,set]=useState<{date:string,amount:string}>(()=>JSON.parse(localStorage.getItem(key)||'{"date":"","amount":""}'));
 const change=(p:typeof plan)=>{set(p);localStorage.setItem(key,JSON.stringify(p))};
 const [edit,toggle]=useState(false);
 const amount=(value:number,code:string)=>code==="RUB"?"₽"+fmt(value):fmt(value)+" "+(code||"");
 return <section className="card cash-strip">
 <div className="cash-grid">
 <article><i><Wallet/></i><div>店铺余额<strong>{d?.balance!=null?amount(Number(d.balance),d.currency):result?.error||"待同步"}</strong><small>{d?"现金流快照 · "+d.updated.slice(5,16)+" UTC":"等待财务数据"}</small></div></article>
 <article><i><BadgeCheck/></i><div>本账期已付款<strong>{d?.payments?.map(p=>amount(-p.payment,p.currency_code)).join(" / ")||"—"}</strong><small>{d?d.from+" 至 "+d.to:"账期待同步"}</small></div></article>
 <article><i><CalendarDays/></i><div>下次付款 · 手录<strong>{plan.amount?amount(+plan.amount,d?.currency||""):"待录入"}</strong><small>{plan.date?plan.date+(plan.date<date(Date.now()+10800000)?" · 已过期":""):"后台尚未同步排款"}</small></div>
 <button type="button" onClick={()=>toggle(!edit)}>{edit?"收起":plan.date?"编辑":"录入计划"}</button></article>
 </div>
 {edit&&<div className="cash-edit"><label>付款日 <input type="date" value={plan.date} onChange={e=>change({...plan,date:e.target.value})}/></label>
 <label>计划金额 <input type="number" min="0" step="0.01" value={plan.amount} onChange={e=>change({...plan,amount:e.target.value})}/></label>
 <button onClick={()=>change({date:"",amount:""})}>清空</button><span>按 Ozon 后台填写，自动保存至本机当前店铺。</span></div>}</section>
}
