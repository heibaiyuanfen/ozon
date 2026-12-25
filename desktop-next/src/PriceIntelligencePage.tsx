import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Calculator, RefreshCw, Search, Tags } from "lucide-react";
import { priceIntelligence, refreshPriceIntelligence, saveProfitMonitorSettings } from "./bridge";
import type { PriceIntelligenceData, ProfitMonitorSettings, Shop } from "./types";
import { RepriceDialog } from "./RepriceDialog";
import "./price-intelligence.css";

const moneyFormat = new Intl.NumberFormat("zh-CN", {maximumFractionDigits:2});
const rub = (value: number | null) => value == null ? "—" : `${moneyFormat.format(value)} ₽`;
const cny = (value: number | null) => value == null ? "—" : `¥${moneyFormat.format(value)}`;
const percent = (value: number | null) => value == null ? "—" : `${(value * 100).toFixed(1)}%`;

export function PriceIntelligencePage({ shops, activeShop, onSelectShop }: { shops: Shop[]; activeShop?: Shop; onSelectShop: (id: string) => Promise<void> }) {
  const [data, setData] = useState<PriceIntelligenceData | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; refreshed: number; failed: number } | null>(null);
  const stopRequested = useRef(false);
  const [message, setMessage] = useState("");
  const [settings, setSettings] = useState<ProfitMonitorSettings | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<Record<keyof ProfitMonitorSettings, string> | null>(null);
  const [repriceSkus, setRepriceSkus] = useState<string[] | null>(null);
  const [repriceMode, setRepriceMode] = useState<"manual" | "warning" | "target">("manual");
  const [preserve,setPreserve]=useState(false);
  const [targetMargin, setTargetMargin] = useState("15");
  const [repriceTarget, setRepriceTarget] = useState(15);
  const openTargetReprice = (all: boolean) => {
    const margin = Number(targetMargin);
    if (!preserve && (!targetMargin.trim() || !Number.isFinite(margin) || margin < 0 || margin >= 100)) { setMessage("目标利润率必须在 0% 到 100%（不含）之间"); return; }
    const skus = all ? data?.rows.map((row) => row.sku) ?? [] : [...selected];
    if (!skus.length) return;
    setRepriceTarget(preserve?0:margin); setRepriceMode("target"); setRepriceSkus(skus);
  };
  const currentKind = activeShop?.kind ?? "local";
  const currentShops = shops.filter((shop) => shop.kind === currentKind);
  const changeScope = async (kind: Shop["kind"]) => {
    if (busy || kind === currentKind) return;
    const target = shops.find((shop) => shop.kind === kind);
    if (!target) return;
    try { await onSelectShop(target.id); }
    catch (error) { setMessage(`切换店铺失败：${String(error)}`); }
  };
  const load = () => priceIntelligence().then((value) => { setData(value); setSettings({ vatRate:value.vatRate,taxedReturnRate:value.taxedReturnRate,rubPerCny: value.rubPerCny, warningMargin: value.warningMargin, advertisingRate: value.advertisingRate, damageRate: value.damageRate, labelFeeCny: value.labelFeeCny, lowCommissionRate: value.lowCommissionRate, highCommissionRate: value.highCommissionRate, logisticsCommissionRate: value.logisticsCommissionRate, commissionThresholdRub: value.commissionThresholdRub }); setSettingsDraft({ vatRate:String(+(value.vatRate*100).toFixed(8)),taxedReturnRate:String(+(value.taxedReturnRate*100).toFixed(8)),rubPerCny: String(value.rubPerCny), warningMargin: String(value.warningMargin), advertisingRate: String(value.advertisingRate * 100), damageRate: String(value.damageRate * 100), labelFeeCny: String(value.labelFeeCny), lowCommissionRate: String(value.lowCommissionRate * 100), highCommissionRate: String(value.highCommissionRate * 100), logisticsCommissionRate: String(value.logisticsCommissionRate * 100), commissionThresholdRub: String(value.commissionThresholdRub) }); }).catch((e) => setMessage(String(e)));
  useEffect(() => { void load(); }, []);
  const [page,setPage]=useState(0);
  const size=50;
  const index=useMemo(()=> (data?.rows??[]).map(row=>({row,key:[row.sku,row.offerId,row.productName].join(" ").toLowerCase()})),[data]);
  const rows=useMemo(()=>{
    const term=query.trim().toLowerCase();
    return term ? index.filter(entry=>entry.key.includes(term)).map(entry=>entry.row) : data?.rows??[];
  },[index,query,data]);
  const pages=Math.max(1,Math.ceil(rows.length/size));
  const current=Math.min(page,pages-1);
  const visible=useMemo(()=>rows.slice(current*size,(current+1)*size),[rows,current]);
  const refresh = async (chosen: string[]) => {
    if (busy || !data) return;
    const targets = chosen.length ? chosen : data.rows.filter((row) => !row.syncedAt).map((row) => row.sku);
    if (!targets.length) { setMessage(data.rows.length ? "所有商品已有本地缓存；重新打开软件会直接读取缓存。若需更新价格，请勾选商品后点击“更新所选”。" : "当前没有可扫描的商品，请先同步商品资料"); return; }
    stopRequested.current = false;
    setBusy(true); setMessage("");
    let refreshed = 0;
    let failed = 0;
    const errors: string[] = [];
    let done = 0;
    setProgress({ done, total: targets.length, refreshed, failed });
    try {
      // Paint the progress panel before dispatching the first native command.
      await new Promise((resolve) => window.setTimeout(resolve, 20));
      const batchSize = 25; // One cache rebuild per batch, including selected updates.
      for (let offset = 0; offset < targets.length; offset += batchSize) {
        if (stopRequested.current) break;
        const batch = targets.slice(offset, offset + batchSize);
        try {
          const result = await refreshPriceIntelligence(batch);
          refreshed += result.refreshed;
          failed += result.failed;
          errors.push(...result.errors);
          setData(result.data);
          if (result.errors.some((error) => /限频|HTTP 429|认证失败|HTTP 401|HTTP 403/.test(error))) {
            stopRequested.current = true;
          }
        } catch (e) {
          failed += batch.length;
          errors.push(String(e));
          stopRequested.current = true;
        }
        done += batch.length;
        setProgress({ done, total: targets.length, refreshed, failed });
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      setSelected(new Set());
      const stopped = done < targets.length;
      setMessage(`${stopped ? "扫描已停止；" : "扫描完成；"}已处理 ${done}/${targets.length}，成功 ${refreshed}，失败 ${failed}${errors.length ? `。${errors.slice(0, 2).join("；")}` : ""}`);
    } finally { setBusy(false); }
  };
  const saveLimit = async () => {
    if (!settingsDraft) return;
    const parsed = Object.fromEntries(Object.entries(settingsDraft).map(([key, raw]) => [key, Number(raw) / (["vatRate","taxedReturnRate","advertisingRate", "damageRate", "lowCommissionRate", "highCommissionRate", "logisticsCommissionRate"].includes(key) ? 100 : 1)])) as unknown as ProfitMonitorSettings;
    if (Object.values(settingsDraft).some((raw) => raw.trim() === "") || Object.values(parsed).some((value) => !Number.isFinite(value))) { setMessage("请填写有效的利润参数"); return; }
    try { const value = await saveProfitMonitorSettings(parsed); setData(value); setSettings({ ...parsed, commissionThresholdRub: value.commissionThresholdRub }); window.dispatchEvent(new Event("report-settings-changed")); setMessage("参数已保存；运费、佣金、商品利润和建议定价已重新计算，跨境月报预估运费同步使用 RETS 卢布档位；Finance 实扣运费不受影响"); }
    catch (e) { setMessage(String(e)); }
  };
  const settingField = (key: keyof ProfitMonitorSettings, label: string, rate = false) => <label key={key}>{label}<input type="number" step={rate ? "0.1" : "0.01"} value={settingsDraft?.[key] ?? ""} onChange={(event) => setSettingsDraft((old) => old && ({ ...old, [key]: event.target.value }))}/>{rate ? "%" : key === "commissionThresholdRub" ? "₽" : key === "rubPerCny" ? "RUB" : "¥"}</label>;
  const complete = data?.rows.filter((r) => r.profitMargin != null).length ?? 0;
  const warnings = data?.rows.filter((r) => r.warning).length ?? 0;
  const shownPrice = (value: number | null, currencyCode: string) => {
    if (!data?.isCrossBorder) return rub(value);
    if (value == null) return "—";
    return cny(currencyCode.toUpperCase() === "CNY" ? value : value / data.rubPerCny);
  };
  const productTable=useMemo(()=>(
    <section key={current} className="card pi-table-wrap"><table className="pi-table"><thead><tr>
      <th><input title="选择全部筛选结果（跨页）" type="checkbox" checked={!!rows.length && rows.every(r=>selected.has(r.sku))} onChange={(e)=>setSelected(e.target.checked?new Set(rows.map(r=>r.sku)):new Set())}/></th><th>商品</th><th>前台价<br/><small>补贴后</small></th><th>促销价</th><th>设置原价</th><th>最终定价</th><th>Ozon 补贴</th><th>成本资料</th>{data?.isCrossBorder && <><th>费用拆解</th><th>利润 / 利润率</th></>}<th>状态</th>
    </tr></thead><tbody>{visible.map((row)=><tr key={row.sku} className={row.warning?"warning-row":""}>
      <td><input type="checkbox" checked={selected.has(row.sku)} onChange={(e)=>setSelected(old=>{const next=new Set(old);e.target.checked?next.add(row.sku):next.delete(row.sku);return next;})}/></td>
      <td><b>{row.offerId || row.sku}</b><span>{row.productName || "未读取商品名"}</span><small>SKU {row.sku}</small>{data?.isCrossBorder && <button className="pi-row-reprice" disabled={busy} onClick={() => { setRepriceMode("manual"); setRepriceSkus([row.sku]); }}>手动调价</button>}</td>
      <td className="front-price">{shownPrice(row.frontendPrice, row.currencyCode)}</td><td>{shownPrice(row.promotionPrice, row.currencyCode)}</td><td>{shownPrice(row.originalPrice, row.currencyCode)}</td><td><b>{shownPrice(row.finalPricing, row.currencyCode)}</b></td>
      <td><b>{percent(row.subsidyRate)}</b><small>{shownPrice(row.subsidyAmount, row.currencyCode)}</small></td>
      <td><span>成本 {cny(row.purchaseCostCny)}</span><small>体积 {row.volumeL==null?"—":`${row.volumeL.toFixed(2)} L`} · {row.weightKg==null?"—":`${row.weightKg} kg`}</small>{data?.isCrossBorder ? <small>跨境运费（全部运费）{cny(row.freightCny)}</small> : <small>本土物流费按实际结算，不套用跨境阶梯</small>}</td>
      {data?.isCrossBorder && <><td><span>广告 {cny(row.advertisingCny)} · 货损 {cny(row.damageCny)}</span><small>平台佣金 {cny(row.commissionCny)} · 物流佣金 {cny(row.logisticsCommissionCny)}</small><small>增值税 {cny(row.vatCny)} · 退货税损 {cny(row.returnVatCny)}</small><small>贴单 {cny(row.labelFeeCny)}</small></td><td className={row.warning?"profit danger-text":"profit"}><b>{cny(row.profitCny)}</b><small>{percent(row.profitMargin)}</small></td></>}
      <td>{row.warning && <div className="warning-badge">需要改价</div>}{row.missingFields.length ? <div className="missing">缺：{row.missingFields.join("、")}</div> : !row.warning && <div className="ok-badge">正常</div>}<small>{row.syncedAt||"尚未读取"}</small></td>
    </tr>)}</tbody></table>{!rows.length&&<div className="empty">没有符合条件的商品</div>}</section>
  ),[current,visible,rows,selected,data]);
  return <main className="price-intelligence-page">
    <header className="pi-head">
      <div><span>OZON PRICE INTELLIGENCE</span><h1>价格与利润监控</h1><p>本土店与跨境店分区查看；每次只读取当前店铺的商品目录与价格缓存。</p></div>
      <button className="primary" disabled={busy} onClick={() => refresh([])}><RefreshCw size={16} className={busy ? "spin" : ""}/>{busy ? "正在分批扫描" : "扫描未缓存商品"}</button>
    </header>
    <section className="pi-shop-scope card" aria-label="店铺类型与店铺选择">
      <div className="pi-shop-tabs" role="group" aria-label="店铺类型">
        {(["local", "cross_border"] as const).map((kind) => <button key={kind} type="button" className={currentKind === kind ? "active" : ""} aria-pressed={currentKind === kind} disabled={busy || !shops.some((shop) => shop.kind === kind)} onClick={() => void changeScope(kind)}>{kind === "local" ? "本土店商品" : "跨境店商品"}<span>{shops.filter((shop) => shop.kind === kind).length} 家店</span></button>)}
      </div>
      <label>当前店铺 <select value={activeShop?.id ?? ""} disabled={busy || !currentShops.length} onChange={(event) => void onSelectShop(event.target.value).catch((error) => setMessage(`切换店铺失败：${String(error)}`))}>{currentShops.map((shop) => <option key={shop.id} value={shop.id}>{shop.name}</option>)}</select></label>
      <small>{currentKind === "local" ? "仅显示本土店商品，价格单位 RUB；不套用跨境利润公式。" : "仅显示跨境店商品，利润按 CNY 试算。"}</small>
    </section>
    <section className="pi-summary">
      <article><Tags/><span>已缓存商品</span><strong>{data?.rows.filter((r) => !!r.syncedAt).length ?? 0}</strong></article>
      <article><Calculator/><span>可完整核算</span><strong>{complete}</strong></article>
      <article className={warnings ? "danger" : ""}><AlertTriangle/><span>低利润预警</span><strong>{warnings}</strong></article>
      <article><span>当前汇率</span><strong>1 CNY = {data?.rubPerCny.toFixed(4) ?? "—"} RUB</strong><small>跨境利润统一换算成人民币</small></article>
    </section>
    {busy && progress && <section className="pi-progress" aria-live="polite"><div><strong>正在同步价格</strong><span>已处理 {progress.done}/{progress.total} · 成功 {progress.refreshed} · 失败 {progress.failed}</span><button onClick={() => { stopRequested.current = true; }}>完成当前批次后停止</button></div><progress max={progress.total} value={progress.done}/><small>更新所选每批最多 5 个商品，后台执行；已完成的结果会保留。遇到限频或权限错误会自动停止。</small></section>}
    <section className="pi-toolbar card">
      <label className="pi-search"><Search size={16}/><input value={query} onChange={(e)=>{setPage(0);setQuery(e.target.value)}} placeholder="搜索 SKU、货号或商品名"/></label>
      <button disabled={!selected.size || busy} onClick={()=>refresh([...selected])}>更新所选（{selected.size}）</button>
      {data?.isCrossBorder && <><button disabled={busy || !selected.size} onClick={() => { setRepriceMode("manual"); setRepriceSkus([...selected]); }}>手动调价所选（{selected.size}）</button><button disabled={busy || ![...selected].some((sku) => data.rows.some((row) => row.sku === sku && row.warning))} onClick={() => { setRepriceMode("warning"); setRepriceSkus([...selected].filter((sku) => data.rows.some((row) => row.sku === sku && row.warning))); }}>预警商品试算</button><button disabled={!warnings || busy} onClick={() => setSelected(new Set(data.rows.filter((row) => row.warning).map((row) => row.sku)))}>选择全部预警</button></>}
    </section>
    {message && <div className="sync-message">{message}</div>}
    {data?.isCrossBorder && <section className="card pi-target-toolbar">
      <div><b>按目标利润率批量调价</b><small>低于目标涨价，高于目标降价；全店范围不受搜索条件影响。先预览，再确认提交。</small></div>
      <label><input type="checkbox" style={{width:16}} checked={preserve} onChange={e=>setPreserve(e.target.checked)}/>保持各 SKU 加税前利润率</label>
      {preserve?<small>以当前价扣税前利润率为目标，重新核算广告、佣金、运费和退货税损。请勿重复补税。</small>:<label>目标利润率 <input type="number" min="0" max="99.99" step="0.1" value={targetMargin} disabled={busy || !!repriceSkus} onChange={(event) => setTargetMargin(event.target.value)}/> %</label>}
      <button disabled={busy || !selected.size || !!repriceSkus} onClick={() => openTargetReprice(false)}>试算所选（{selected.size}）</button>
      <button disabled={busy || !data.rows.length || !!repriceSkus} onClick={() => openTargetReprice(true)}>试算当前全店（{data.rows.length}）</button>
    </section>}
    <section className="pi-assumptions">
      {data?.isCrossBorder && <><span>俄通收 2026.07.24 俄罗斯段；实重计费，0.5 / 2 / 5 / 30 kg 含端点，暂不校验尺寸</span><span>运费档位 ₽1500 / ₽7000 / ₽250000；当前对应 ¥{(1500/data.rubPerCny).toFixed(4)} / ¥{(7000/data.rubPerCny).toFixed(4)} / ¥{(250000/data.rubPerCny).toFixed(4)}</span></>}
      {data?.isCrossBorder ? <><b>跨境预估规则</b><span>阶梯跨境运费已包含全部运费，不加头程</span><span>货损 (成本 + 贴单 + 跨境运费) × {((settings?.damageRate ?? data.damageRate) * 100).toFixed(1)}%</span><span>广告 {((settings?.advertisingRate ?? data.advertisingRate) * 100).toFixed(1)}%</span><span>贴单 ¥{settings?.labelFeeCny ?? data.labelFeeCny}</span><span>佣金 ≤¥{data.commissionThresholdCny.toFixed(4)}：{((settings?.lowCommissionRate ?? data.lowCommissionRate) * 100).toFixed(1)}%，&gt;：{((settings?.highCommissionRate ?? data.highCommissionRate) * 100).toFixed(1)}%</span><span>物流佣金 {((settings?.logisticsCommissionRate ?? data.logisticsCommissionRate) * 100).toFixed(1)}%</span></> : <><b>本土店</b><span>不使用跨境运费阶梯；物流费用以本土实际结算为准</span></>}
    </section>
    {data?.isCrossBorder && settings && <section className="card pi-settings"><h2>利润预估参数</h2><p>当前店铺单独保存；保存后会重新计算商品利润、预警和调价试算。</p><div className="pi-settings-grid">
      {settingField("warningMargin", "低利润预警线", true)}
      {settingField("advertisingRate", "广告费率", true)}
      {settingField("damageRate", "货损率（采购+贴单+跨境运费）", true)}
      {settingField("labelFeeCny", "贴单费")}
      {settingField("rubPerCny", "汇率：1 CNY = RUB")}
      {settingField("commissionThresholdRub", "佣金卢布分界价")}
      {settingField("lowCommissionRate", "低档平台佣金", true)}
      {settingField("highCommissionRate", "高档平台佣金", true)}
      {settingField("logisticsCommissionRate", "物流佣金", true)}
      {settingField("vatRate","增值税率",true)}
      {settingField("taxedReturnRate","未退税退货率",true)}
      <small style={{gridColumn:"1/-1"}}>售价含税。未退税退货率 = 未退税退货件数 ÷ 已计税件数，不含未计税取消。例：售价 ¥120、税率 20%、退货率 20%，每成交一件扣税 ¥20，另分摊 ¥5。</small>
    </div><button className="primary" onClick={() => void saveLimit()}>保存并重新计算</button></section>}
    <nav style={{display:"flex",alignItems:"center",gap:12,flexWrap:"wrap",padding:"10px 0"}} aria-label="商品分页">
      <span>共 {rows.length} 件 · 每页 {size} 件 · 已选 {selected.size} 件（表头全选跨页）</span>
      <button style={{marginLeft:"auto"}} disabled={!current} onClick={()=>setPage(current-1)}>上一页</button>
      <select aria-label="跳转页码" value={current} onChange={e=>setPage(Number(e.target.value))}>{Array.from({length:pages},(_,i)=><option key={i} value={i}>第 {i+1} / {pages} 页</option>)}</select>
      <button disabled={current+1>=pages} onClick={()=>setPage(current+1)}>下一页</button>
    </nav>
    {productTable}
    {repriceSkus && data && <RepriceDialog preserve={preserve && repriceMode==="target"} skus={repriceSkus} mode={repriceMode} targetMargin={repriceTarget} shopId={activeShop?.id ?? ""} shopName={activeShop?.name ?? "当前店铺"} warningMargin={data.warningMargin} onClose={() => setRepriceSkus(null)} onChanged={() => { void load(); }}/>}
  </main>;
}

