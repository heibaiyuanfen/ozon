import {Bulk} from "./Bulk";
import { useMemo, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
export type Cost = {
  mode: string;
  purchase: string;
  first: string;
  storage: string;
  last: string;
  domestic: string;
  international: string;
  customs: string;
  other: string;
  commission: string;
  advertising: string;
  loss: string;
  exchange: string;
  vat: string;
  returns: string;
  shippingRate: string;
  extra: string;
  target: string;
};
export type Goods = {
  nmID: number;
  vendorCode: string;
  currencyIsoCode4217: string;
  discount: number;
  clubDiscount?: number;
  editableSizePrice?: boolean;
  sizes: {
    sizeID: number;
    price: number;
    discountedPrice: number;
    clubDiscountedPrice?: number;
    techSizeName: string;
  }[];
};
const priceFields = {
  price: "原价",
  discount: "普通折扣",
  clubDiscount: "WB Club 会员折扣",
};
type PriceField = keyof typeof priceFields;
const historyFields: Record<string, string> = {
  ...priceFields,
  discountedPrice: "折后价",
  clubDiscountedPrice: "WB Club 会员价",
};
type PriceHistory = {
  rows: {
    id: number; observedAt: string; nmID: number; sizeID: number; vendorCode: string;
    sizeName: string; field: string; before: string; after: string; task: number | null;
  }[];
  more: boolean;
  todayStatus: string | null;
};
const defaults: Cost = {
  mode: "overseas",
  purchase: "",
  first: "0",
  storage: "0",
  last: "0",
  domestic: "0",
  international: "0",
  customs: "0",
  other: "0",
  commission: "",
  advertising: "0",
  loss: "0",
  exchange: "",
  vat: "0",
  returns: "0",
  shippingRate: "0",
  extra: "0",
  target: "15",
};
const labels: Record<string, string> = {
  purchase: "采购成本 CNY",
  first: "单件头程 CNY",
  storage: "单件仓储 CNY",
  last: "尾程配送 CNY",
  domestic: "国内段 CNY",
  international: "国际段 CNY",
  customs: "清关 CNY",
  other: "包装及其他 CNY",
  commission: "佣金 %",
  advertising: "广告 %",
  loss: "损耗预留 %",
  exchange: "1 CNY 对应 RUB",
  vat: "增值税率 %",
  returns: "未退税退货率 %",
  shippingRate: "随售价计提的物流费 %",
  extra: "调价后物流费增量 CNY/件",
  target: "目标利润率 %",
};
export function WbPricing({ shopId }: { shopId: string }) {
  const [goods, setGoods] = useState<Goods[]>([]),
    [costs, setCosts] = useState<Record<string, Cost>>({}),
    [mode, setMode] = useState("overseas"),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [ready, setReady] = useState(false),
    [updated, setUpdated] = useState("");
  const [repricing, setRepricing] = useState<{ goods: Goods; sizeID: number } | null>(null),
    [field, setField] = useState<PriceField>("price"),
    [newPrice, setNewPrice] = useState(""),
    [task, setTask] = useState<number | null>(null);
  const [edit, setEdit] = useState<number | null>(null),
    [draft, setDraft] = useState<Cost>(defaults);
  const [historyDay, setHistoryDay] = useState("");
  const [historyPage, setHistoryPage] = useState(0);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [history, setHistory] = useState<PriceHistory | null>(null);
  const [bulk,openBulk]=useState(false),[historyOpen,showHistory]=useState(false),[page,jump]=useState(0);
  const [historyError, setHistoryError] = useState("");
  useEffect(() => {
    if(!historyOpen)return;
    let alive = true;
    const load = () => {
      void invoke<PriceHistory>("wb_pricing", {
        action: "history", payload: { shopId, day: historyDay, page: historyPage, query },
      }).then((result) => {
        if (alive) { setHistory(result); setHistoryError(""); }
      }).catch((error) => {
        if (alive) setHistoryError(String(error));
      });
    };
    const initial=window.setTimeout(load,250);
    const timer = window.setInterval(load, 60_000);
    return () => { alive = false; window.clearTimeout(initial); window.clearInterval(timer); };
  }, [shopId, historyDay, historyPage, query, historyRefresh,historyOpen]);
  const api = <T,>(action: string, extra: Record<string, unknown> = {}) =>
    invoke<T>("wb_pricing", { action, payload: { shopId, ...extra } });
  useEffect(() => {
    let alive = true;
    api<{
      catalog?: { goods: Goods[]; updatedAt: string };
      costs?: Record<string, Cost>;
      lastTask?: { data?: { id?: number } };
    }>("load")
      .then((d) => {
        if (alive) {
          setGoods(d.catalog?.goods ?? []);
          setUpdated(d.catalog?.updatedAt ?? "");
          setCosts(d.costs ?? {});
          setTask(d.lastTask?.data?.id ?? null);
          setReady(true);
        }
      })
      .catch((e) => {
        if (alive) setMessage(String(e));
      });
    return () => {
      alive = false;
    };
  }, [shopId]);
  async function sync() {
    setBusy(true);
    try {
      const d = await api<{ goods: Goods[]; updatedAt: string }>("sync");
      setGoods(d.goods);
      setUpdated(d.updatedAt);
      setMessage("商品价格已同步");
      setHistoryPage(0);
      setHistoryRefresh((value) => value + 1);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (edit == null) return;
    const next = { ...costs, [`${mode}:${edit}`]: draft };
    setBusy(true);
    try {
      await api("save", { costs: next });
      setCosts(next);
      setEdit(null);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (!repricing || busy || newPrice === "") return;
    const { goods: product, sizeID } = repricing;
    setBusy(true);
    setMessage("");
    try {
      const r = await api<{ data?: { id?: number } }>("submit", {
        nmID: product.nmID,
        field,
        value: Number(newPrice),
        ...(field === "price" && product.editableSizePrice ? { sizeID } : {}),
      });
      const id = r.data?.id;
      if (id && id > 0) setTask(id);
      setMessage(
        id && id > 0
          ? `${priceFields[field]}已提交，等待 WB 处理。任务 #${id}，生效后可重新读取当前价格。`
          : "WB 已响应，但未返回有效任务编号。请重新读取当前价格或在 WB 后台核对。",
      );
      setRepricing(null);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function readCurrent(product: Goods, sizeID: number) {
    setBusy(true);
    setMessage("");
    try {
      const current = await api<Goods>("read", { nmID: product.nmID });
      setGoods(rows => rows.map(row => row.nmID === current.nmID ? current : row));
      setHistoryRefresh((value) => value + 1);
      const size = current.sizes.find(row => row.sizeID === sizeID);
      if (!size) {
        setMessage("当前规格已变更，请在更新后的列表中重新选择。");
        return;
      }
      setRepricing({ goods: current, sizeID });
      setField("price");
      setNewPrice(String(size.price));
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function status() {
    setBusy(true);
    try {
      const r = await api("status", { uploadID: task });
      setMessage(JSON.stringify(r));
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  function calculate(g: Goods, price: number, changed=false) {
    const c = costs[`${mode}:${g.nmID}`];
    if (!c || !["RUB","CNY"].includes(g.currencyIsoCode4217)) return null;
    const keys =
      mode === "overseas"
        ? ["purchase", "first", "storage", "last", "other"]
        : ["purchase", "domestic", "international", "customs", "other"];
    if (
      Object.entries(c).some(([k,v]) => v === "" && !(k==="exchange"&&g.currencyIsoCode4217==="CNY")) ||
      Object.entries(c).some(
        ([k, v]) =>
          k !== "mode" && (!Number.isFinite(Number(v)) || (k!=="extra"&&Number(v)<0)),
      )
    )
      return null;
    const exchange = g.currencyIsoCode4217==="CNY"?1:Number(c.exchange),
      baseRate =
        (Number(c.commission) + Number(c.advertising) + Number(c.loss)+Number(c.shippingRate??0)) / 100,
      vat=Number(c.vat??0)/100, returns=Number(c.returns??0)/100,
      tax=vat/(1+vat)/(1-returns),
      rate=baseRate+tax,
      target = Number(c.target) / 100;
    if (exchange <= 0 || returns>=1 || vat>1 || price<=0 || !Number.isFinite(price) || baseRate>=1)
      return null;
    const cost = keys.reduce((sum, k) => sum + Number(c[k as keyof Cost]), 0)+(changed?Number(c.extra??0):0),
      revenue = price / exchange,
      profit = revenue * (1 - rate) - cost;
    return {
      profit,
      margin: revenue > 0 ? profit / revenue : 0,
      tax, original:1-baseRate-cost/revenue,
      breakeven: rate<1?(cost * exchange) / (1 - rate):null,
      target: rate+target<1? ((cost+(changed?0:Number(c.extra??0))) * exchange) / (1 - rate - target):null,
      keep: cost>0 && cost+Number(c.extra??0)>0 && cost/revenue>tax ? (cost+Number(c.extra??0))*exchange/(cost/revenue-tax):null,
    };
  }
  const filtered=useMemo(()=>{const q=query.trim().toLowerCase();return goods.filter(g=>(g.nmID+" "+g.vendorCode).toLowerCase().includes(q)).flatMap(g=>g.sizes.map(s=>({g,s})))},[goods,query]);
  const pages=Math.max(1,Math.ceil(filtered.length/40)),currentPage=Math.min(page,pages-1);
  return (
    <section className="wbo-panel">
      {bulk&&<Bulk shopId={shopId} mode={mode} costs={costs} close={()=>{openBulk(false);setHistoryRefresh(n=>n+1)}} update={(g,d)=>{setGoods(g);setUpdated(d)}}/>}
      <h2>价格与利润监控</h2>
      <div className="wbo-actions">
        <select
          value={mode}
          onChange={(e) => {
            setMode(e.target.value);
            setEdit(null);
          }}
        >
          <option value="overseas">WB 跨境海外仓</option>
          <option value="direct">WB 跨境国内直发</option>
        </select>
        <input
          placeholder="搜索 WB 商品编号、货号"
          value={query}
          onChange={(e) => { jump(0);setQuery(e.target.value); setHistoryPage(0); }}
        />
        <button className="primary" disabled={busy||!ready} onClick={()=>openBulk(true)}>全店调价</button>
        <button disabled={busy || !ready} onClick={() => void sync()}>
          读取全店当前价格
        </button>
      </div>
      {task && (
        <button disabled={busy} onClick={() => void status()}>
          查询改价结果 #{task}
        </button>
      )}
      <p>
        成本按店铺、商品和配送模式分别保存。费用填写单件人民币金额，利润按卖家折后价扣除佣金、广告和损耗预留计算。
        {updated && ` 全店价格上次同步于 ${new Date(updated).toLocaleString("zh-CN")}`}
      </p>
      {message && <p role="status">{message}</p>}
      <details onToggle={e=>showHistory(e.currentTarget.open)}>
        <summary>每日价格变动记录</summary>
        <p>程序运行时每天自动读取一次全店价格（北京时间）。首次读取建立基线，后续记录检测到的变化。</p>
        <p>来源待核实表示未匹配近期 ERP 同字段改价任务，可能是平台活动、其他渠道改价或折扣联动。</p>
        <div className="wbo-actions">
          <label>检测日期 <input type="date" value={historyDay}
            onChange={(event) => { setHistoryDay(event.target.value); setHistoryPage(0); }} /></label>
          <button type="button" onClick={() => { setHistoryDay(""); setHistoryPage(0); }}>全部日期</button>
          {history && <span>{history.todayStatus === null ? "今日全店尚未同步"
            : history.todayStatus ? `今日同步失败：${history.todayStatus}` : "今日全店已同步"}</span>}
        </div>
        {historyError && <p role="alert">{historyError}</p>}
        {history && (history.rows.length ? (
          <>
            <div className="wbo-table-wrap">
              <table>
                <thead><tr><th>检测时间（北京时间）</th><th>商品 / 货号</th><th>规格</th><th>字段</th><th>变动前</th><th>变动后</th><th>来源线索</th></tr></thead>
                <tbody>{history.rows.map((row) => (
                  <tr key={row.id}>
                    <td>{new Date(row.observedAt).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}</td>
                    <td>{row.nmID} {row.vendorCode}</td>
                    <td>{row.sizeName || row.sizeID}</td>
                    <td>{historyFields[row.field] ?? row.field}</td>
                    <td>{row.before}</td><td>{row.after}</td>
                    <td>{row.task ? `匹配 ERP 改价任务 #${row.task}` : "来源待核实"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="wbo-actions">
              <button disabled={historyPage === 0} onClick={() => setHistoryPage(historyPage - 1)}>上一页</button>
              <span>第 {historyPage + 1} 页</span>
              <button disabled={!history.more} onClick={() => setHistoryPage(historyPage + 1)}>下一页</button>
            </div>
          </>
        ) : <p>当前筛选下暂无价格变动。</p>)}
      </details>
      <div className="wbo-actions">共 {filtered.length} 个规格 · 每页 40 个<button disabled={!currentPage} onClick={()=>jump(currentPage-1)}>上一页</button><select value={currentPage} onChange={e=>jump(+e.target.value)}>{Array.from({length:pages},(_,i)=><option key={i} value={i}>{i+1} / {pages}</option>)}</select><button disabled={currentPage+1>=pages} onClick={()=>jump(currentPage+1)}>下一页</button></div>
      <div className="wbo-table-wrap">
        <table>
          <thead>
            <tr>
              <th>商品 / 货号</th>
              <th>规格</th>
              <th>原价 / 折后价</th>
              <th>普通折扣</th>
              <th>WB Club 折扣 / 会员价</th>
              <th>单件利润 CNY</th>
              <th>利润率</th>
              <th>保本价（原币）</th>
              <th>目标售价（原币）</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(currentPage*40,currentPage*40+40).map(({g,s})=>{
                  const result = calculate(g, s.discountedPrice);
                  return (
                    <tr key={`${g.nmID}:${s.sizeID}`}>
                      <td>
                        {g.nmID}
                        <small>{g.vendorCode}</small>
                      </td>
                      <td>{s.techSizeName}</td>
                      <td>
                        {s.price} / {s.discountedPrice} {g.currencyIsoCode4217}
                      </td>
                      <td>{g.discount == null ? "—" : `${g.discount}%`}</td>
                      <td>
                        {g.clubDiscount == null ? "—" : `${g.clubDiscount}%`}
                        {" / "}
                        {s.clubDiscountedPrice == null ? "—" : `${s.clubDiscountedPrice} ${g.currencyIsoCode4217}`}
                      </td>
                      <td>{result?.profit.toFixed(2) ?? "待补成本或汇率"}</td>
                      <td>
                        {result ? `${(result.margin * 100).toFixed(1)}%` : "—"}
                      </td>
                      <td>{result?.breakeven?.toFixed(2) ?? "—"}</td>
                      <td>{result?.target?.toFixed(2) ?? "—"}</td>
                      <td>
                        <button
                          onClick={() => {
                            setEdit(g.nmID);
                            setDraft(
                              {...defaults,...costs[`${mode}:${g.nmID}`],mode},
                            );
                          }}
                        >
                          设置成本
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => void readCurrent(g, s.sizeID)}
                        >
                          读取现价 / 编辑
                        </button>
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>
      {!goods.length && <p>同步商品后开始核价，Token 需具备价格与折扣权限。</p>}
      {repricing && (() => {
        const product = repricing.goods;
        const size = product.sizes.find(row => row.sizeID === repricing.sizeID)!;
        const before=calculate(product,size.discountedPrice);
        const affected=product.editableSizePrice?[size]:product.sizes;
        const discountFactor=1-product.discount/100;
        function quote(kind:"keep"|"target"){
          if(product.discount==null||!(discountFactor>0 && discountFactor<=1))return null;
          let price=0;
          for(const spec of affected){
            const r=calculate(product,spec.discountedPrice);
            if(!r||r[kind]==null||r[kind]<=0||(kind==="keep"&&r.original<0))return null;
            price=Math.max(price,Math.ceil(r[kind]/discountFactor-1e-9));
          }
          return price>0&&price<=1e8?price:null;
        }
        const keep=quote("keep"),goal=quote("target");
        const current = field === "price" ? size.price : product[field];
        const estimated = field === "clubDiscount"
          ? size.discountedPrice * (1 - Number(newPrice) / 100)
          : (field === "price" ? Number(newPrice) : size.price)
            * (1 - Number(field === "discount" ? newPrice : product.discount) / 100);
        return (
        <div className="wbo-overlay">
          <form
            className="wbo-dialog"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <h2>{product.vendorCode || product.nmID} · 当前价格</h2>
            <p>WB 商品 {product.nmID} · 规格 {size.techSizeName || size.sizeID}</p>
            <p>原价 {size.price} · 普通折后价 {size.discountedPrice} · 会员价 {size.clubDiscountedPrice ?? "—"} {product.currencyIsoCode4217}</p>
            <p>普通折扣 {product.discount == null ? "—" : `${product.discount}%`} · WB Club 折扣 {product.clubDiscount == null ? "—" : `${product.clubDiscount}%`}</p>
            <label>
              修改项目
              <select value={field} disabled={busy} onChange={e => {
                const nextField = e.target.value as PriceField;
                const value = nextField === "price" ? size.price : product[nextField];
                setField(nextField);
                setNewPrice(value == null ? "" : String(value));
                setMessage("");
              }}>
                {Object.entries(priceFields).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            {field==="price"&&<section style={{background:"#eef5ff",padding:14,borderRadius:12,display:"grid",gap:9}}>
              <b>按普通折后价反推 WB 原价</b>
              {before?<span>加税前利润率 {(before.original*100).toFixed(2)}% · 当前 {(before.margin*100).toFixed(2)}% · 含退货税负 {(before.tax*100).toFixed(2)}%</span>:<small>请先设置采购、佣金、汇率等成本，仅支持 RUB。</small>}
              {affected.length>1&&<small>共用原价，按 {affected.length} 个规格中最高的所需原价计算。</small>}
              <button type="button" disabled={busy||keep==null} onClick={()=>setNewPrice(String(keep))}>保持加税前利润率 · {keep==null?"无法试算":keep+" ₽   ×"+(keep/size.price).toFixed(4)}</button>
              <button type="button" disabled={busy||goal==null} onClick={()=>setNewPrice(String(goal))}>按设置的目标利润率 · {goal==null?"无法试算":goal+" ₽"}</button>
              <small>仅填入建议，不自动提交。原有亏损、成本缺失或税负过高时跳过保利润试算。已补税勿重复使用。</small>
            </section>}
            <label>
              新{priceFields[field]}（{field === "price" ? product.currencyIsoCode4217 : "%"}）
              <input
                required
                type="number"
                disabled={busy}
                min={field === "price" ? 1 : 0}
                max={field === "price" ? 100000000 : 99}
                step="1"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
              />
            </label>
            {newPrice!==""&&(()=>{const after=calculate(product,estimated,Number(newPrice)!==current);return after?<b>预计单件利润 ¥{after.profit.toFixed(2)} · 利润率 {(after.margin*100).toFixed(2)}%</b>:null})()}
            <p>生效范围 · {field === "price" && product.editableSizePrice ? "当前规格" : "该商品全部规格"}</p>
            {newPrice !== "" && Number.isFinite(estimated) && (
              <p>当前规格预计{field === "clubDiscount" ? "会员价" : "普通折后价"} {estimated.toFixed(2)} {product.currencyIsoCode4217}</p>
            )}
            {message && <p role="status">{message}</p>}
            <button disabled={busy || newPrice === "" || Number(newPrice) === current}>确认提交至 WB</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setRepricing(null)}
            >
              取消
            </button>
          </form>
        </div>
        );
      })()}
      {edit != null && (
        <div className="wbo-overlay">
          <form
            className="wbo-dialog"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <h2>
              商品 {edit} · {mode === "overseas" ? "海外仓" : "国内直发"}
            </h2>
            <small>按普通折后价含税计算。未退税退货率按已计税件数计算，不含未计税取消。固定物流填原成本，增量只填预计涨价后每件新增的费用，降费填负数。已计入损耗的税费勿重复填写。</small>
            {Object.entries(labels)
              .filter(
                ([k]) =>
                  !(
                    mode === "overseas"
                      ? ["domestic", "international", "customs"]
                      : ["first", "storage", "last"]
                  ).includes(k),
              )
              .map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    required={key!=="exchange"||goods.find(g=>g.nmID===edit)?.currencyIsoCode4217!=="CNY"}
                    type="number"
                    min={key==="extra"?undefined:key === "exchange" ? "0.000001" : "0"}
                    max={key==="returns"?99.9999:key==="vat"?100:undefined}
                    step="any"
                    value={draft[key as keyof Cost]}
                    onChange={(e) =>
                      setDraft({ ...draft, [key]: e.target.value })
                    }
                  />
                </label>
              ))}
            <button disabled={busy}>保存成本</button>
            <button type="button" onClick={() => setEdit(null)}>
              关闭
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
