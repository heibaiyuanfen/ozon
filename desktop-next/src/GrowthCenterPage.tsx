import { invoke } from "@tauri-apps/api/core";
import { useEffect, useMemo, useRef, useState } from "react";
import { GrowthTrafficPanel, loadProductTraffic, type TrafficReport } from "./GrowthTrafficPanel";
import { AlertTriangle, CheckCircle2, RefreshCw, Save, Target, TrendingUp } from "lucide-react";
import { advertising, businessReport, competitors, dashboard, inventory } from "./bridge";
import type { AdvertisingData, BusinessReport, CompetitorRow, DashboardData, DateRange, InventoryRow } from "./types";
import "./growth-center.css";

type GrowthDay = { day: string; views: number | null; orderedUnits: number | null; revenue: number | null };

type GrowthInputs = { targetRevenue: string; repeatRate: string; purchaseFrequency: string; customerLifespan: string; teamCapacity: string; growthPreference: string; notes: string };
const initialInputs: GrowthInputs = { targetRevenue: "", repeatRate: "", purchaseFrequency: "", customerLifespan: "", teamCapacity: "", growthPreference: "optimize", notes: "" };
const emptyDashboard: DashboardData = { revenue:0, orders:0, soldUnits:0, activeProducts:0, adSpend:0, adRevenue:0, adOrders:0, conversionRate:null, trend:[], lastSync:null, acos:null, tacos:null, ctr:null, returnUnits:0, returnRate:null, cancellationUnits:0, cancellationRate:null, views:0, orderConversion:null };
const emptyAds: AdvertisingData = { impressions:0, clicks:0, cartAdds:0, orders:0, revenue:0, spend:0, clickSpend:0, orderSpend:0, unclassifiedSpend:0, ctr:null, cpc:null, roas:null, conversionRate:null, cpa:null, acos:null, breakEvenRoas:null, targetRoas:null, maxCpa:null, knownCostMargin:null, marginCoveragePercent:0, campaigns:[], campaignTrend:{}, products:[], trend:[] };
const emptyReport: BusinessReport = { revenue:0,orders:0,adSpend:0,financeNet:0,salesReturns:0,partnerPrograms:0,accrualFees:0,otherAdjustments:0,commission:0,financeAdvertising:0,deliveryFees:0,returnFees:0,purchaseCost:0,firstMileCost:0,estimatedProfit:0,settledProfit:null,taxRate:0,taxAmount:0,payoutFeeRate:0,payoutFee:0,afterTaxProfit:null,acquiring:0,storagePackaging:0,penaltiesAdjustments:0, partnerServices: 0, serviceRecalculations: 0, compensation: 0,otherFinanceFees:0,unallocatedFinanceAmount:0,financeOperations:0,exactSkuOperations:0,unallocatedOperations:0,cashFlowReportedTotal:0,reconciliationDifference:null,missingCostSkus:0,costedUnits:0,missingCostUnits:0,daily:[] };
const percent = (value: number | null) => value == null || !Number.isFinite(value) ? "—" : `${value.toFixed(1)}%`;

export function GrowthCenterPage({ range: initialRange, currency, shopName, crossBorder, shopId }: { range: DateRange; currency: string; shopName: string; crossBorder: boolean; shopId: string }) {
  const [range,setRange]=useState(initialRange),[dateDraft,setDateDraft]=useState(initialRange);
  const [traffic,setTraffic]=useState<TrafficReport|null>(null),[error,setError]=useState("");
  const dates=useMemo(()=>{const start=new Date(`${range.from}T00:00:00Z`),end=new Date(`${range.to}T00:00:00Z`),out:string[]=[];if(isNaN(start.getTime())||isNaN(end.getTime()))return out;for(let d=new Date(start);d<=end && out.length<3660;d.setUTCDate(d.getUTCDate()+1))out.push(d.toISOString().slice(0,10));return out.reverse();},[range.from,range.to]);
  const request=useRef(0);
  const [daily,setDaily]=useState<GrowthDay[]>([]);
  const [created,setCreated]=useState<Record<string,number>|null>(null);
  const [listingNote,setListingNote]=useState("尚未读取商品创建时间");
  const [listingBusy,setListingBusy]=useState(false);
  const readListings=async()=>{setListingBusy(true);setCreated(null);try{let cursor="",seen=new Set<string>(),count=0,dated=0,totals:Record<string,number>={};do{const page=await invoke<{items:Array<{created_at?:string}>;lastId:string;total:number}>("transfer_source_page",{source:shopId,lastId:cursor});for(const p of page.items){count++;if(p.created_at){const date=new Date(p.created_at);if(!isNaN(date.getTime())){const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);totals[day]=(totals[day]||0)+1;dated++;}}}if(page.total>0 && count>=page.total)break;if(!page.lastId){if(page.total>count)throw Error("商品列表不完整，请重试");break;}if(page.lastId===cursor||seen.has(page.lastId))throw Error("商品分页未完成，请重试");seen.add(page.lastId);cursor=page.lastId;}while(true);if(dated!==count){setListingNote(`读取 ${count} 件商品，${count-dated} 件缺少创建时间，无法可靠统计每日新增。`);return;}setCreated(totals);setListingNote(`已读取当前商品 ${count} 件的创建时间；归档或已删除商品可能不在结果中，创建时间不一定等于实际上架时间。`);}catch(e){setListingNote(`读取商品创建时间失败：${String(e)}`)}finally{setListingBusy(false)}};
  const [dash,setDash]=useState(emptyDashboard),[ads,setAds]=useState(emptyAds),[report,setReport]=useState(emptyReport),[stocks,setStocks]=useState<InventoryRow[]>([]),[rivals,setRivals]=useState<CompetitorRow[]>([]),[loading,setLoading]=useState(false),[saved,setSaved]=useState(false);
  const [inputs,setInputs]=useState<GrowthInputs>(()=>{try{return JSON.parse(localStorage.getItem("ozon-growth-center-inputs")||"null")||initialInputs}catch{return initialInputs}});
  const load=async()=>{
    const version=++request.current;setLoading(true);setError("");setTraffic(null);setDash(emptyDashboard);setAds(emptyAds);setReport(emptyReport);setStocks([]);setRivals([]);setDaily([]);
    const [d,a,b,i,c,t,days]=await Promise.allSettled([dashboard(range),advertising(range),businessReport(range),inventory("",45,21,7),competitors(),loadProductTraffic(range),crossBorder?invoke<GrowthDay[]>("cross_growth_daily",{range}):Promise.resolve([])]);
    if(version!==request.current)return;
    if(d.status==="fulfilled")setDash(d.value);if(a.status==="fulfilled")setAds(a.value);if(b.status==="fulfilled")setReport(b.value);if(i.status==="fulfilled")setStocks(i.value);if(c.status==="fulfilled")setRivals(c.value);if(t.status==="fulfilled")setTraffic(t.value);
    if(days.status==="fulfilled")setDaily(days.value);
    const names=["经营汇总","广告","利润","库存","竞品","商品流量","跨境店每日数据"];
    setError([d,a,b,i,c,t,days].flatMap((v,index)=>v.status==="rejected"?[`${names[index]}：${String(v.reason)}`]:[]).join("；"));setLoading(false);
  };
  useEffect(()=>{void load();return()=>{request.current++}},[range.from,range.to]);
  const chooseRecent=(days:number)=>{const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());const from=new Date(`${today}T00:00:00Z`);from.setUTCDate(from.getUTCDate()-days+1);const next={from:from.toISOString().slice(0,10),to:today};setDateDraft(next);setRange(next)};
  const data=useMemo(()=>{
    const aov=dash.orders?dash.revenue/dash.orders:null;
    const contribution=report.revenue>0&&report.missingCostUnits===0?report.estimatedProfit/report.revenue*100:null;
    const adOrderProxy=ads.orders>0?ads.spend/ads.orders:null;
    const repeat=Number(inputs.repeatRate)>0?Number(inputs.repeatRate):null, frequency=Number(inputs.purchaseFrequency)>0?Number(inputs.purchaseFrequency):null, lifespan=Number(inputs.customerLifespan)>0?Number(inputs.customerLifespan):null;
    const ltv=aov!=null&&repeat!=null&&frequency!=null&&lifespan!=null&&contribution!=null?aov*frequency*lifespan*(contribution/100):null;
    const stockRisk=stocks.filter(x=>["stockout","critical","warning"].includes(x.healthStatus)).length;
    const competitorAlerts=rivals.filter(x=>["critical","warning"].includes(x.priceAlertLevel)).length;
    const levers=[
      {id:"traffic",name:"流量",metric:dash.views?`${dash.views.toLocaleString()} 浏览`:"浏览量缺失",score:dash.views&&dash.orderConversion!=null?(dash.orderConversion>=2?62:75):45,reason:ads.impressions?`广告曝光 ${ads.impressions.toLocaleString()}，CTR ${percent(ads.ctr)}`:"广告曝光数据不足"},
      {id:"conversion",name:"转化",metric:percent(dash.orderConversion),score:dash.orderConversion==null?48:dash.orderConversion<1.5?92:dash.orderConversion<2.5?72:48,reason:`退货 ${percent(dash.returnRate)} · 取消 ${percent(dash.cancellationRate)}`},
      {id:"aov",name:"客单价",metric:aov==null?"—":money(aov,currency),score:aov==null?45:60,reason:"当前 API 无类目客单价基准，需结合商品组合判断"},
      {id:"retention",name:"留存",metric:repeat==null?"待填写":`${repeat}%`,score:repeat==null?68:repeat<15?88:repeat<28?70:45,reason:repeat==null?"Ozon 当前缓存无法可靠识别复购客户":"使用人工录入复购率"},
      {id:"expansion",name:"扩张",metric:`${dash.activeProducts} 活跃商品`,score:contribution!=null&&contribution>0&&stockRisk===0?58:35,reason:`库存风险 ${stockRisk} · 竞品预警 ${competitorAlerts}`},
    ];
    const opportunities=[
      {name:"修复商品页转化漏斗",lever:"转化",impact:dash.orderConversion!=null&&dash.orderConversion<2?5:3,effort:2,why:`浏览下单转化 ${percent(dash.orderConversion)}`},
      {name:"降低低效广告并放大达标计划",lever:"流量",impact:ads.roas!=null&&ads.targetRoas!=null&&ads.roas<ads.targetRoas?5:3,effort:2,why:`ROAS ${ads.roas?.toFixed(2)??"—"} / 目标 ${ads.targetRoas?.toFixed(2)??"—"}`},
      {name:"处理断货与低库存 SKU",lever:"扩张",impact:stockRisk?5:2,effort:3,why:`${stockRisk} 个库存风险 SKU`},
      {name:"建立复购与老客运营基线",lever:"留存",impact:repeat==null||repeat<20?4:2,effort:3,why:repeat==null?"复购率尚未录入":`当前复购率 ${repeat}%`},
      {name:"组合装与关联销售测试",lever:"客单价",impact:4,effort:2,why:aov==null?"客单价缺失":`当前客单价 ${money(aov,currency)}`},
      {name:"根据竞品预警调整价格价值表达",lever:"转化",impact:competitorAlerts?4:2,effort:2,why:`${competitorAlerts} 个竞品价格预警`},
    ].map(x=>({...x,priority:x.impact*2-x.effort})).sort((a,b)=>b.priority-a.priority);
    return{aov,contribution,adOrderProxy,ltv,repeat,stockRisk,competitorAlerts,levers,opportunities};
  },[dash,ads,report,stocks,rivals,inputs,currency]);
  const top=data.opportunities.slice(0,3);
  const save=()=>{localStorage.setItem("ozon-growth-center-inputs",JSON.stringify(inputs));setSaved(true);window.setTimeout(()=>setSaved(false),1600)};
  return <div className="growth-center-page">
    <header className="page-header"><div><span className="eyebrow">GROWTH STRATEGY</span><h1>电商增长中心</h1><p>{shopName} · 从真实经营数据识别优先增长杠杆，并形成 30/60/90 天路线图</p></div><div className="growth-actions"><button onClick={save}>{saved?<CheckCircle2 size={16}/>:<Save size={16}/>} {saved?"已保存":"保存增长目标"}</button><button className="dark-button" disabled={loading} onClick={()=>void load()}><RefreshCw size={16} className={loading?"spin":""}/>{loading?"诊断中":"刷新诊断"}</button></div></header>
    <section className="card growth-date-range"><div><b>统计日期范围：{range.from} 至 {range.to}</b><small>含首尾日期 · 本页销售、浏览、转化和流量排行使用同一范围；刷新读取本地缓存，不自动同步平台。</small></div><div className="growth-date-controls"><label>开始日期<input aria-label="增长中心开始日期" type="date" value={dateDraft.from} onChange={e=>setDateDraft({...dateDraft,from:e.target.value})}/></label><label>结束日期<input aria-label="增长中心结束日期" type="date" min={dateDraft.from} value={dateDraft.to} onChange={e=>setDateDraft({...dateDraft,to:e.target.value})}/></label><button disabled={!dateDraft.from||!dateDraft.to||dateDraft.from>dateDraft.to} onClick={()=>setRange({...dateDraft})}>应用日期</button>{[7,30,90].map(d=><button key={d} onClick={()=>chooseRecent(d)}>近 {d} 天</button>)}</div></section>
    {error&&<div className="growth-load-error" role="alert">数据读取失败：{error}。请检查店铺连接后刷新。</div>}
    {crossBorder && <section className="card growth-cross-daily"><div className="growth-traffic-heading"><div><h2>跨境店每日增长看板</h2><p>新建商品按平台商品创建时间统计；销售总额和出单件数采用下单口径，人民币金额沿用经营总览的换算汇率，流量为商品浏览次数，使用本地已同步数据。创建时间不等同于实际上架时间。</p><p aria-live="polite">{listingNote}</p></div><div className="growth-actions"><button type="button" disabled={listingBusy} onClick={()=>void readListings()}><RefreshCw size={15} className={listingBusy?"spin":""}/>{listingBusy?"正在读取商品…":"读取商品创建时间"}</button></div></div><div className="growth-traffic-table"><table><thead><tr><th>日期</th><th>新建商品</th><th>出单件数</th><th>销售总额</th><th>总浏览次数</th></tr></thead><tbody>{dates.map(day=>{const d=daily.find(row=>row.day===day);return <tr key={day}><td>{day}</td><td>{created==null?"—":created[day]??0}</td><td>{d?.orderedUnits??"—"}</td><td>{d?.revenue == null ? "—" : money(d.revenue, currency)}</td><td>{d?.views??"—"}</td></tr>})}</tbody></table>{!daily.length&&<p>当前日期范围没有已同步的每日数据，请先同步 Seller Analytics。</p>}</div></section>}
    <section className="growth-truth"><AlertTriangle size={16}/><span>CAC 需要“获客花费 ÷ 新客户数”，当前 Ozon 缓存没有可靠新客标识，因此只显示广告归因订单成本代理值；LTV 仅在你补充复购参数且成本完整时计算。</span></section>
    <div className="growth-kpis"><div><span>区间销售额</span><strong>{money(dash.revenue,currency)}</strong><small>{dash.orders} 单 · {dash.soldUnits} 件</small></div><div><span>平均订单金额 AOV</span><strong>{data.aov==null?"—":money(data.aov,currency)}</strong><small>销售额 ÷ 订单数</small></div><div><span>贡献利润率</span><strong>{percent(data.contribution)}</strong><small>{data.contribution==null?`缺 ${report.missingCostUnits} 件成本或口径不完整`:"经营预估口径"}</small></div><div><span>广告订单成本代理值</span><strong>{data.adOrderProxy==null?"—":money(data.adOrderProxy,currency)}</strong><small>不是严格 CAC</small></div><div><span>估算 LTV</span><strong>{data.ltv==null?"—":money(data.ltv,currency)}</strong><small>依赖人工复购参数</small></div><div><span>目标销售额差距</span><strong>{Number(inputs.targetRevenue)>0?money(Math.max(0,Number(inputs.targetRevenue)-dash.revenue),currency):"待填写"}</strong><small>以当前筛选周期为口径</small></div></div>
    <section className="card growth-inputs"><div className="card-title">增长目标与经营假设 <span className="badge blue">人工输入</span></div><label>周期目标销售额<input type="number" min="0" value={inputs.targetRevenue} onChange={e=>setInputs({...inputs,targetRevenue:e.target.value})}/></label><label>复购客户占比 %<input type="number" min="0" max="100" value={inputs.repeatRate} onChange={e=>setInputs({...inputs,repeatRate:e.target.value})}/></label><label>年购买频次<input type="number" min="0" step="0.1" value={inputs.purchaseFrequency} onChange={e=>setInputs({...inputs,purchaseFrequency:e.target.value})}/></label><label>客户生命周期（年）<input type="number" min="0" step="0.5" value={inputs.customerLifespan} onChange={e=>setInputs({...inputs,customerLifespan:e.target.value})}/></label><label>增长方向<select value={inputs.growthPreference} onChange={e=>setInputs({...inputs,growthPreference:e.target.value})}><option value="optimize">优化现有经营</option><option value="products">扩展产品</option><option value="channels">扩展平台</option><option value="markets">扩展市场</option></select></label><label>团队与资源<input value={inputs.teamCapacity} onChange={e=>setInputs({...inputs,teamCapacity:e.target.value})} placeholder="负责人、预算、供应链能力"/></label></section>
    <section className="growth-levers"><div className="growth-section-title"><div><h2>五个增长杠杆</h2><p>优先度越高，越值得先投入验证</p></div></div><div className="lever-grid">{data.levers.map(x=><div className="card lever-card" key={x.id}><div><span>{x.name}</span><b>{x.score}</b></div><strong>{x.metric}</strong><i><em style={{width:`${x.score}%`}}/></i><small>{x.reason}</small></div>)}</div></section>
    <GrowthTrafficPanel data={traffic} range={range} loading={loading}/>
    <div className="growth-two-cols"><section className="card opportunity-card"><div className="card-title">增长机会矩阵 <span>影响 × 工作量</span></div><table><thead><tr><th>机会</th><th>杠杆</th><th>影响</th><th>工作量</th><th>优先级</th></tr></thead><tbody>{data.opportunities.map(x=><tr key={x.name}><td><b>{x.name}</b><small>{x.why}</small></td><td>{x.lever}</td><td>{x.impact}/5</td><td>{x.effort}/5</td><td><span className={x.priority>=7?"priority-high":x.priority>=4?"priority-mid":"priority-low"}>{x.priority>=7?"立即":x.priority>=4?"随后":"观察"}</span></td></tr>)}</tbody></table></section>
      <section className="card ansoff-card"><div className="card-title">增长路径判断</div><div className="ansoff-grid"><div className="recommended"><b>市场渗透</b><span>现有产品 × 现有 Ozon 市场</span><p>先处理转化、广告、库存和客单价，风险最低。</p></div><div><b>产品扩展</b><span>新产品 × 现有市场</span><p>用竞品痛点和现有商品表现选择相邻产品。</p></div><div><b>渠道/市场扩展</b><span>现有产品 × 新平台或地区</span><p>仅在贡献利润为正、库存同步稳定后启动。</p></div><div><b>多元化</b><span>新产品 × 新市场</span><p>风险最高，当前不应作为默认优先项。</p></div></div></section></div>
    <section className="card growth-roadmap"><div className="card-title">30 / 60 / 90 天增长路线图</div><div className="growth-phases">{[{period:"1–30 天",title:"基础修复",item:top[0],milestone:"完成数据口径、成本和关键漏斗修复"},{period:"31–60 天",title:"构建实验",item:top[1],milestone:"运行至少一个可对照的增长实验"},{period:"61–90 天",title:"放大有效动作",item:top[2],milestone:"只扩大已证明改善利润或转化的动作"}].map((phase,i)=><div key={phase.period}><i>{i+1}</i><span>{phase.period}</span><h3>{phase.title}</h3><b>{phase.item?.name??"继续观察数据"}</b><p>{phase.item?.why??"当前样本不足"}</p><small>里程碑：{phase.milestone}</small></div>)}</div></section>
  </div>;
}
function money(value:number,currency:string){return `${currency==="CNY"?"¥":"₽"}${value.toLocaleString("zh-CN",{maximumFractionDigits:2})}`}
