import { invoke } from "@tauri-apps/api/core";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { Layers3, Plus, RefreshCw, Search, Target, Trash2 } from "lucide-react";
import * as echarts from "./charts";
import {
  deleteProductSeries,
  productDetail,
  productInsights,
  refreshProductPrice,
  saveProductClusterWeights,
  saveProductSeries,
  seriesInsights,
  updateProductPrice,
} from "./bridge";
import type { DateRange, InsightRow, ProductDetail, ProductPrice } from "./types";
import "./product-insights.css";
import { openExperiment } from "./AdExperimentCenter";

const cash = (value: number, currency: string) =>
  `${currency === "CNY" ? "¥" : "₽"}${value.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`;

type ProductMetrics = { imageUrl?: string; dailyUnits: string; units: number; revenue: number; spend: number; returns: number | null; cancellations: number | null };

export function ProductInsights({
  to,
  currency,
  onOpenOverview,
  range,
  refreshing,
}: {
  range: DateRange;
  refreshing: boolean;
  onOpenOverview?: (kind: "products" | "series", row: InsightRow) => void;
  to: string;
  currency: string;
}) {
  const [tab, setTab] = useState<"products" | "series">("products"),
    [products, setProducts] = useState<InsightRow[]>([]),
    [series, setSeries] = useState<InsightRow[]>([]),
    [query, setQuery] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [page, setPage] = useState(0),
    [detail, setDetail] = useState<ProductDetail | null>(null);
  const [metrics, setMetrics] = useState<Record<string, ProductMetrics>>({});
  const [metricsError, setMetricsError] = useState("");
  useEffect(() => {
    setMetrics({});
    setMetricsError("");
    if (refreshing) return;
    let active = true;
    void invoke<Record<string, ProductMetrics>>("overview_product_metrics", { range })
      .then((result) => { if (active) setMetrics(result); })
      .catch((error) => { if (active) setMetricsError(String(error)); });
    return () => { active = false; };
  }, [range.from, range.to, refreshing]);

  const [dailySeries, setDailySeries] = useState<{id:string;name:string;rows:{day:string;revenue:number|null;spend:number|null;tacos:number|null}[]}|null>(null);
  const [dailyError,setDailyError] = useState("");
  const [dailyLoading,setDailyLoading] = useState(false);
  const loadSeriesDaily = async (row:InsightRow) => { setDailyLoading(true);setDailyError("");setDailySeries(null);try { const result=await invoke<{day:string;revenue:number|null;spend:number|null;tacos:number|null}[]>("series_daily_tacos",{seriesId:Number(row.id),to});setDailySeries({id:row.id,name:row.name,rows:result}); } catch(e) {setDailyError(String(e))} finally {setDailyLoading(false)} };
  useEffect(()=>{setDailySeries(null);setDailyError("")},[to]);
  const deferred = useDeferredValue(query);
  const requestId = useRef(0);
  const includeInactive = Boolean(onOpenOverview);
  const load = async () => {
    const id = ++requestId.current;
    try {
    const [p, s] = await Promise.all([
      productInsights(to, "", includeInactive),
      seriesInsights(to),
    ]);
    if (id !== requestId.current) return;
    setProducts(p);
    setSeries(s);
    } catch (e) { if (id === requestId.current) setMessage(String(e)); }
  };
  useEffect(() => {
    void load();
    return () => { requestId.current++; };
  }, [to, includeInactive]);
  const create = async () => {
    setBusy(true);
    setMessage("");
    try {
      await saveProductSeries(null, name, selected);
      setName("");
      setSelected([]);
      setMessage("产品系列已保存，销量、广告和集群会按成员统一汇总。");
      await load();
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  };
  const rows = (tab === "products" ? products : series).filter(row => `${row.name} ${row.skus.join(" ")} ${row.offerIds.join(" ")}`.toLowerCase().includes(deferred.trim().toLowerCase())),
    pages = Math.max(1, Math.ceil(rows.length / 20)),
    visible = rows.slice(Math.min(page,pages-1) * 20, Math.min(page,pages-1) * 20 + 20);
  useEffect(() => setPage(0), [tab, deferred]);
  return (
    <section className="card product-insights">
      <div className="section-heading">
        <div>
          <h2>单品与产品系列经营</h2>
          <p>{range.from} 至 {range.to} · 与经营总览使用同一日期范围</p>
        </div>
        <div className="tabs">
          <button
            className={tab === "products" ? "selected" : ""}
            onClick={() => setTab("products")}
          >
            单个产品
          </button>
          <button
            className={tab === "series" ? "selected" : ""}
            onClick={() => setTab("series")}
          >
            自定义系列
          </button>
        </div>
      </div>
      <div className="insight-tools">
        <label className="search">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索名称、货号或 SKU"
          />
        </label>
        <div className="series-builder">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="新系列名称"
          />
          <span>已选 {selected.length} 个产品</span>
          <button
            disabled={busy || !name.trim() || !selected.length}
            onClick={create}
          >
            <Plus size={14} />
            创建系列
          </button>
        </div>
      </div>
      {message && <div className="sync-message">{message}</div>}
      {metricsError && <div role="alert" className="sync-message">读取商品指标失败：{metricsError}</div>}
      <div className="insight-table-scroll">
        <table className="insight-table">
          <thead><tr>{["选择", "商品 / 系列", "平均售价", "销量", "销售额", "广告花费", "TACOS", "取消件数", "退货件数", "集群分布（近30天）", "操作"].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>
        {visible.map((row) => {
          const members = row.skus.flatMap((sku) => Object.hasOwn(metrics, sku) ? [metrics[sku]] : []);
          const sum = (key: keyof Omit<ProductMetrics, "imageUrl" | "dailyUnits">) => members.some((item) => item[key] != null) ? members.reduce((total, item) => total + (item[key] ?? 0), 0) : null;
          const units = sum("units"), revenue = sum("revenue"), spend = sum("spend");
          return <tr
            key={row.id}
            onDoubleClick={() =>
              tab === "products" && productDetail(row.id, to).then(setDetail)
            }
            title={tab === "products" ? "双击打开单品经营看板" : undefined}
          >
            <td>{tab === "products" ? (
              <label className="series-select">
                <input
                  type="checkbox"
                  aria-label={`选择 ${row.name || row.id}`}
                  checked={selected.includes(row.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, row.id]
                        : selected.filter((x) => x !== row.id),
                    )
                  }
                />
              </label>
            ) : (
              <button
                className="delete-series"
                title="删除系列"
                onClick={async () => {
                  await deleteProductSeries(Number(row.id));
                  await load();
                }}
              >
                <Trash2 size={14} />
              </button>
            )}</td>
            <td><div className="insight-name">
              {tab === "products" && members[0]?.imageUrl?.startsWith("https://") ? <img className="insight-photo" loading="lazy" src={members[0].imageUrl} alt="" onError={e=>e.currentTarget.style.visibility="hidden"}/> : <Layers3 size={17} />}
              <span>
                <b>{row.name || row.offerIds.filter(Boolean).join("、") || row.id}</b>
                <small>
                  {row.offerIds.filter(Boolean).join("、") ||
                    row.skus.join("、")}{" "}
                  · {row.skus.length} 个 SKU
                </small>
              </span>
            </div>
            </td>
            <td>{units && revenue != null ? cash(revenue / units, currency) : "—"}</td>
            <td><div className="insight-sales">{units ?? "—"}<SalesTrend members={members} from={range.from} to={to}/></div></td>
            <td>{revenue == null ? "—" : cash(revenue, currency)}</td>
            <td>{spend == null ? "—" : cash(spend, currency)}</td>
            <td>{revenue && revenue > 0 && spend != null ? `${(spend / revenue * 100).toFixed(2)}%` : "—"}</td>
            <td>{sum("cancellations") ?? "—"}</td>
            <td>{sum("returns") ?? "—"}</td>
            <td>            <div className="cluster-share">
              <b>集群分布</b>
              {row.clusters.slice(0, 4).map((cluster) => (
                <span key={cluster.cluster}>
                  <i style={{ width: `${Math.max(3, cluster.share)}%` }} />
                  <em>{cluster.cluster}</em>
                  <small>
                    {cluster.orders} 单 · {cluster.share.toFixed(1)}%
                  </small>
                </span>
              ))}
              {!row.clusters.length && <small>近 30 天无可识别订单集群</small>}
            </div>
            </td>
            <td><div className="insight-row-actions">
            {onOpenOverview && <button type="button" className="insight-experiment-button" onClick={() => onOpenOverview(tab, row)}>查看总览</button>}
            {tab === "series" && <button type="button" className="insight-experiment-button" onClick={()=>void loadSeriesDaily(row)}>每日 TACOS</button>}
            <button
              type="button"
              className="insight-experiment-button"
              onClick={() =>
                openExperiment({
                  skus: row.skus,
                  name: row.name,
                  seriesId: tab === "products" ? undefined : Number(row.id),
                })
              }
            >
              <Target size={15} />
              创建实验
            </button>
            </div></td>
          </tr>;
        })}
          </tbody>
        </table>
      </div>
      {rows.length > 20 && (
        <div className="table-pagination">
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>
            上一页
          </button>
          <span>
            第 {page + 1} / {pages} 页 · 共 {rows.length} 项
          </span>
          <button
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </button>
        </div>
      )}
      {!rows.length && (
        <div className="empty">
          当前没有可显示的数据；同步 Seller 销量与订单后会自动出现。
        </div>
      )}
      <p className="insight-source">
        广告按 SKU 归因。取消和退货优先使用 SKU 事件件数，缺少对应事件时使用销售统计；无可用记录显示「—」。
      </p>
      {dailyLoading && <p className="insight-source">正在读取系列每日数据…</p>}
      {dailyError && <p role="alert">{dailyError}</p>}
      {dailySeries && <section className="series-daily-tacos"><div><h3>{dailySeries.name} · 每日 TACOS</h3><button onClick={()=>setDailySeries(null)}>关闭</button></div><p>近 30 天 · 系列当天 SKU 广告费合计 ÷ 系列当天销售额合计。仅使用商品级广告，未归属店铺广告不分摊；缺少广告或销售数据、销售额不大于零时显示“—”。</p><div className="series-daily-scroll"><table><thead><tr><th>日期</th><th>销售额</th><th>广告费</th><th>TACOS</th></tr></thead><tbody>{dailySeries.rows.map(r=><tr key={r.day}><td>{r.day}</td><td>{r.revenue==null?"—":cash(r.revenue,currency)}</td><td>{r.spend==null?"—":cash(r.spend,currency)}</td><td>{r.tacos==null?"—":`${r.tacos.toFixed(2)}%`}</td></tr>)}</tbody></table></div></section>}
      {detail && (
        <ProductDetailModal
          data={detail}
          currency={currency}
          close={() => setDetail(null)}
        />
      )}
    </section>
  );
}
function ProductDetailModal({
  data,
  currency,
  close,
}: {
  data: ProductDetail;
  currency: string;
  close: () => void;
}) {
  const [weights, setWeights] = useState<Record<string, number>>(() =>
      Object.fromEntries(
        data.clusters.map((x) => [x.cluster, x.configuredWeight]),
      ),
    ),
    [message, setMessage] = useState(""),
    [price, setPrice] = useState<ProductPrice | null>(data.price),
    [priceLogs, setPriceLogs] = useState(data.priceLogs),
    [priceDraft, setPriceDraft] = useState(() => data.price?.price ?? 0),
    [oldPriceDraft, setOldPriceDraft] = useState(() => data.price?.oldPrice ?? 0),
    [minPriceDraft, setMinPriceDraft] = useState(() => data.price?.minPrice ?? 0),
    [priceConfirm, setPriceConfirm] = useState(""),
    [priceBusy, setPriceBusy] = useState(false);
  useEffect(() => {
    const line = echarts.init(document.getElementById("product-detail-trend")!);
    line.setOption({
      tooltip: {
        trigger: "axis",
        formatter: (params: { dataIndex: number; marker: string; seriesName: string; value: number }[]) => {
          const day = data.trend[params[0]?.dataIndex];
          if (!day) return "";
          const tacos = day.adMissing ? "待同步" : day.revenue > 0
            ? `${(day.adSpend / day.revenue * 100).toFixed(2)}%`
            : "—（当日无销售额）";
          return [day.day+(day.adEstimated?" · 单品活动估算":""), ...params.map((item) =>
            `${item.marker} ${item.seriesName}：${item.value==null?"待同步":Number(item.value).toLocaleString()}`),
            `每日 TACOS：<b>${tacos}</b>`].join("<br/>");
        },
      },
      legend: { top: 0 },
      grid: { left: 50, right: 55, top: 40, bottom: 28 },
      xAxis: { type: "category", data: data.trend.map((x) => x.day.slice(5)) },
      yAxis: [
        { type: "value", name: "销量" },
        { type: "value", name: "金额" },
      ],
      series: [
        {
          name: "销量",
          type: "line",
          smooth: true,
          data: data.trend.map((x) => x.units),
          areaStyle: {},
        },
        {
          name: "销售额",
          type: "line",
          smooth: true,
          yAxisIndex: 1,
          data: data.trend.map((x) => x.revenue),
        },
        {
          name: "广告花费",
          type: "bar",
          yAxisIndex: 1,
          data: data.trend.map((x) => x.adMissing?null:x.adSpend),
        },
      ],
    });
    const pie = echarts.init(document.getElementById("product-detail-pie")!);
    const topClusters = data.clusters.slice(0, 8);
    const otherOrders = data.clusters.slice(8).reduce((sum, x) => sum + x.orders, 0);
    pie.setOption({
      tooltip: { trigger: "item", formatter: "{b}: {c} 单 ({d}%)" },
      legend: { show: false },
      series: [
        {
          type: "pie",
          radius: ["42%", "70%"],
          data: [...topClusters, ...(otherOrders ? [{ cluster: "其他", orders: otherOrders }] : [])].map((x) => ({
            name: x.cluster,
            value: x.orders,
          })),
          label: { formatter: "{b}\\n{d}%" },
        },
      ],
    });
    return () => {
      line.dispose();
      pie.dispose();
    };
  }, [data]);
  const recent = data.trend.slice(-7).reduce((s, x) => s + x.units, 0),
    previous = data.trend.slice(-14, -7).reduce((s, x) => s + x.units, 0),
    change = previous ? ((recent - previous) / previous) * 100 : null;
  const periodTotals = (days: number) =>
    data.trend.slice(-days).reduce(
      (total, day) => ({
        revenue: total.revenue + day.revenue,
        adSpend: total.adSpend + day.adSpend,
      }),
      { revenue: 0, adSpend: 0 },
    );
  const monthTotals = periodTotals(30);
  const incomplete=data.trend.some(x=>x.adMissing&&x.revenue>0);
  const adShare = incomplete?"待同步":monthTotals.revenue > 0
    ? `${(monthTotals.adSpend / monthTotals.revenue * 100).toFixed(2)}%`
    : "—";
  const save = async () => {
    await saveProductClusterWeights(data.sku, weights);
    setMessage("权重已归一化保存，将用于该产品的集群配送费估算。");
  };
  const applyPrice = (next: ProductPrice) => {
    setPrice(next);
    setPriceDraft(next.price);
    setOldPriceDraft(next.oldPrice);
    setMinPriceDraft(next.minPrice);
  };
  const refreshPrice = async () => {
    setPriceBusy(true);
    setMessage("");
    try {
      applyPrice(await refreshProductPrice(data.sku));
      setMessage("已从 Ozon Seller API 读取最新价格。");
    } catch (e) {
      setMessage(String(e));
    } finally {
      setPriceBusy(false);
    }
  };
  useEffect(() => {
    if (!data.price) void refreshPrice();
    // 首次无缓存时读取一次；已有缓存立即展示，避免每次打开弹窗都阻塞等待 API。
  }, [data.sku]);
  const savePrice = async () => {
    if (priceConfirm.trim() !== "确认改价") {
      setMessage("请输入“确认改价”后再提交。");
      return;
    }
    if (!window.confirm(`确认把 ${data.offerId || data.sku} 的售价修改为 ₽${priceDraft}？`)) return;
    setPriceBusy(true);
    setMessage("");
    try {
      applyPrice(await updateProductPrice({
        sku: data.sku,
        price: priceDraft,
        oldPrice: oldPriceDraft,
        minPrice: minPriceDraft,
        currencyCode: price?.currencyCode || "RUB",
      }));
      const refreshed = await productDetail(data.sku, data.trend.at(-1)?.day || "");
      setPriceLogs(refreshed.priceLogs);
      setPriceConfirm("");
      setMessage("价格修改请求已提交，并完成 Ozon 回读检查。");
    } catch (e) {
      setMessage(String(e));
      const refreshed = await productDetail(data.sku, data.trend.at(-1)?.day || "").catch(() => null);
      if (refreshed) setPriceLogs(refreshed.priceLogs);
    } finally {
      setPriceBusy(false);
    }
  };
  return (
    <div className="modal-backdrop product-detail-backdrop">
      <div className="product-detail-modal">
        <button className="modal-close" onClick={close}>
          ×
        </button>
        <header>
          <div>
            <small>
              {data.offerId} · SKU {data.sku}
            </small>
            <h2>{data.offerId || `SKU ${data.sku}`}</h2>
            <button onClick={()=>{close();openExperiment({skus:[data.sku],name:data.offerId||data.sku});}}>创建广告实验</button>
          </div>
          <strong
            className={
              change == null
                ? ""
                : change > 0
                  ? "up"
                  : change < 0
                    ? "down"
                    : "flat"
            }
          >
            {change == null
              ? "趋势待积累"
              : change > 0
                ? `近7天增长 ${change.toFixed(1)}%`
                : change < 0
                  ? `近7天下降 ${Math.abs(change).toFixed(1)}%`
                  : "近7天保持稳定"}
          </strong>
        </header>
        <section className="product-price-panel">
          <div className="product-price-heading">
            <div>
              <h3>Ozon 商品价格</h3>
              <p>{price ? `上次读取：${price.syncedAt}` : "尚未读取官方价格"}</p>
            </div>
            <button disabled={priceBusy} onClick={refreshPrice}>
              <RefreshCw size={14} />{priceBusy ? "读取中" : "读取最新价格"}
            </button>
          </div>
          <div className="product-price-metrics">
            <span>当前售价<b>{price ? `${price.currencyCode} ${price.price.toLocaleString()}` : "—"}</b></span>
            <span>划线价<b>{price ? price.oldPrice.toLocaleString() : "—"}</b></span>
            <span>最低价<b>{price ? price.minPrice.toLocaleString() : "—"}</b></span>
            <span>结算净价<b>{price?.netPrice == null ? "—" : price.netPrice.toLocaleString()}</b></span>
          </div>
          <div className="product-price-editor">
            <label>新售价<input type="number" min="0.01" step="0.01" value={priceDraft || ""} onChange={(e)=>setPriceDraft(Number(e.target.value))}/></label>
            <label>划线价<input type="number" min="0" step="0.01" value={oldPriceDraft} onChange={(e)=>setOldPriceDraft(Number(e.target.value))}/></label>
            <label>最低价<input type="number" min="0" step="0.01" value={minPriceDraft} onChange={(e)=>setMinPriceDraft(Number(e.target.value))}/></label>
            <label>安全确认<input value={priceConfirm} onChange={(e)=>setPriceConfirm(e.target.value)} placeholder="输入：确认改价"/></label>
            <button className="dark-button" disabled={priceBusy || !priceDraft || priceConfirm!=="确认改价"} onClick={savePrice}>提交价格修改</button>
          </div>
          <div className="product-price-logs">
            <h4>最近改价记录</h4>
            {priceLogs.slice(0,5).map((log)=><div key={log.id}><time>{log.createdAt}</time><span>₽{log.beforePrice} → ₽{log.requestedPrice}</span><b className={log.status}>{log.status}</b><small>{log.message}</small></div>)}
            {!priceLogs.length && <p>暂无 ERP 改价记录。</p>}
          </div>
        </section>
        <section className="product-ad-share-panel">
          <div>
            <h3>单品广告占比 · 近 30 天</h3>
            <p>广告花费 ÷ 单品销售额；单品活动明细缺失时按活动总额估算。</p>
          </div>
          <strong>{adShare}</strong>
          <span>广告花费 {incomplete?"待同步":cash(monthTotals.adSpend, currency)} / 销售额 {cash(monthTotals.revenue, currency)}</span>
        </section>
        <div className="product-detail-charts">
          <section>
            <h3>30天销量、销售额与广告趋势</h3>
            <div id="product-detail-trend" />
          </section>
          <section>
            <h3>订单集群权重分布</h3>
            <div id="product-detail-pie" />
          </section>
        </div>
        <section className="weight-editor">
          <h3>产品配送集群权重</h3>
          <p>历史占比用于参考；保存后的自定义权重会自动归一化为 100%。</p>
          {data.clusters.map((x) => (
            <label key={x.cluster}>
              <span>
                {x.cluster}
                <small>
                  历史 {x.historicalShare.toFixed(1)}% · {x.orders} 单
                </small>
              </span>
              <input
                type="number"
                min="0"
                step="0.1"
                value={weights[x.cluster] ?? 0}
                onChange={(e) =>
                  setWeights({
                    ...weights,
                    [x.cluster]: Number(e.target.value),
                  })
                }
              />
              <b>%</b>
            </label>
          ))}
          <button className="dark-button" onClick={save}>
            保存配送权重
          </button>
          {message && <span className="saved-message">{message}</span>}
        </section>
      </div>
    </div>
  );
}

function SalesTrend({members,from,to}:{members:ProductMetrics[];from:string;to:string}) {
  const totals = new Map<string,number>();
  for (const member of members) {
    for (const entry of member.dailyUnits.split(",")) {
      if (!entry) continue;
      const [day,count] = entry.split(":");
      totals.set(day,(totals.get(day) ?? 0)+Number(count));
    }
  }
  const days = (Date.parse(to)-Date.parse(from))/86400000+1;
  if (!totals.size || days < 2 || !Number.isFinite(days)) return null;
  const values = Array.from({length:days},(_,i)=>{
    const day = new Date(Date.parse(from)+i*86400000).toISOString().slice(0,10);
    return totals.get(day) ?? 0;
  });
  const peak = Math.max(1,...values);
  const points = values.map((n,i)=>`${i*72/(days-1)},${23-n*21/peak}`).join(" ");
  return <svg width="74" height="26" viewBox="-1 0 74 26" role="img" aria-label="每日销量">
    <title>{`${from} 至 ${to} · 日销量（件）\n${values.join(" / ")}`}</title>
    <polygon points={`0,25 ${points} 72,25`} fill="#e1edff"/>
    <polyline points={points} stroke="#2875ee" strokeWidth="1.6" strokeLinejoin="round" fill="none"/>
  </svg>;
}

