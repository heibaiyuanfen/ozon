import {useRef,useState} from "react";
import {Pencil} from "lucide-react";
import {campaignControl,campaignInventory} from "./bridge";

export function InlineBudget({id,name,budget,shopId,refresh}:{
  id:string; name:string; budget:number; shopId:string; refresh:()=>void
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [value,setValue]=useState(String(budget));
  const [busy,setBusy]=useState(false);
  const [message,show]=useState("");
  const amount=Number(value);
  const old="₽"+budget.toLocaleString();
  async function save(){
    if(busy || !window.confirm(`确认调整 ${name} 的周预算？\n${old} → ₽${amount.toLocaleString()}`)) return;
    setBusy(true);
    show("正在核对当前预算…");
    try {
      const rows=await campaignInventory(false,shopId);
      if(rows.find(r=>r.id===id)?.budget!==budget){
        show("预算已变化或无法核对，请刷新后重试。");
        refresh();
        return;
      }
      show("正在提交…");
      await campaignControl({campaignId:id,action:"budget",weeklyBudget:amount,expectedShopId:shopId,confirmation:"确认执行"});
      dialog.current?.close();
      refresh();
    } catch(e){
      show("请先核对平台预算 · "+String(e));
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button className="ozon-ad-link" title="调整周预算" disabled={!budget || !shopId} onClick={()=>{
      setValue(String(budget));
      show("");
      dialog.current?.showModal();
      dialog.current?.querySelector("input")?.select();
    }}>{old} <Pencil size={12}/></button>
    <dialog ref={dialog} onCancel={e=>{if(busy)e.preventDefault()}} style={{border:"1px solid #d8e3f4",borderRadius:16,padding:24,width:360,color:"#142946",whiteSpace:"normal"}}>
      <form onSubmit={e=>{e.preventDefault();void save()}} style={{display:"grid",gap:14}}>
        <strong>调整周预算 · {name}</strong>
        <label>当前 {old} · 新周预算（₽）
          <input type="number" min="0.01" max="1000000000" step="0.01" required disabled={busy} value={value} onChange={e=>setValue(e.target.value)} style={{width:"100%",marginTop:8}}/>
        </label>
        {message && <span role="status">{message}</span>}
        <div style={{display:"flex",justifyContent:"flex-end",gap:8}}>
          <button type="button" className="ozon-ad-button" disabled={busy} onClick={()=>dialog.current?.close()}>取消</button>
          <button className="ozon-ad-button" disabled={busy || amount===budget || amount<=0}>保存周预算</button>
        </div>
      </form>
    </dialog>
  </>;
}
