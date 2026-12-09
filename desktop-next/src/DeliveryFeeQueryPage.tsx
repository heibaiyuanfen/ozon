import { useMemo, useState } from "react";
import { BadgeRussianRuble, Box, ExternalLink, Search } from "lucide-react";
import { supplyClusterPlans } from "./bridge";
import type { SupplyClusterPlan } from "./types";
import { officialLocalLogisticsTariff, officialLogisticsTariff, type OzonLogisticsTariff, OZON_LOGISTICS_DESTINATIONS, OZON_LOGISTICS_TARIFF_META } from "./ozon-tariffs";
import { ozonClusterZh } from "./ozon-clusters";
import "./delivery-fee-query.css";

type Dimensions = { length: string; width: string; height: string };

export function DeliveryFeeQueryPage() {
  const [query, setQuery] = useState("");
  const [products, setProducts] = useState<SupplyClusterPlan[]>([]);
  const [selected, setSelected] = useState<SupplyClusterPlan | null>(null);
  const [dimensions, setDimensions] = useState<Dimensions>({ length: "", width: "", height: "" });
  const [price, setPrice] = useState("300");
  const [destinationQuery, setDestinationQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const search = async () => {
    if (!query.trim()) return;
    setBusy(true); setError("");
    try {
      const rows = await supplyClusterPlans(30, query.trim());
      const unique = new Map<string, SupplyClusterPlan>();
      rows.forEach((row) => { if (!unique.has(row.sku)) unique.set(row.sku, row); });
      setProducts([...unique.values()]);
      if (!unique.size) setError("没有找到商品，请检查 SKU、货号或商品名称。商品需先同步到当前店铺。");
    } catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  };

  const choose = (row: SupplyClusterPlan) => {
    setSelected(row);
    setDimensions({
      length: row.lengthCm ? String(row.lengthCm) : "",
      width: row.widthCm ? String(row.widthCm) : "",
      height: row.heightCm ? String(row.heightCm) : "",
    });
  };
  const volume = useMemo(() => {
    const l = Number(dimensions.length), w = Number(dimensions.width), h = Number(dimensions.height);
    return l > 0 && w > 0 && h > 0 ? l * w * h / 1000 : 0;
  }, [dimensions]);
  const numericPrice = Number(price) || 0;
  const destinations = useMemo(() => OZON_LOGISTICS_DESTINATIONS.filter((name) => {
    const needle = destinationQuery.trim().toLocaleLowerCase();
    return !needle || name.toLocaleLowerCase().includes(needle) || ozonClusterZh(name).includes(needle);
  }).map((name) => ({ name, tariff: officialLogisticsTariff(name, volume), local: officialLocalLogisticsTariff(name, volume) })), [destinationQuery, volume]);

  return <div className="delivery-fee-page">
    <header className="page-header">
      <div><span className="eyebrow">OZON OFFICIAL LOGISTICS TARIFF</span><h1>基础配送费查询</h1><p>按商品体积和售价，对比莫斯科发货与同集群本地发货的基础配送费</p></div>
      <a className="delivery-source" href={OZON_LOGISTICS_TARIFF_META.sourceUrl} target="_blank" rel="noreferrer"><ExternalLink size={15}/>查看官方费率表</a>
    </header>

    <section className="card delivery-query-panel">
      <div className="delivery-product-search">
        <label><span>搜索当前店铺商品</span><div><Search size={17}/><input value={query} onChange={(e)=>setQuery(e.target.value)} onKeyDown={(e)=>e.key === "Enter" && search()} placeholder="输入 SKU、货号或商品名称"/><button onClick={search} disabled={busy}>{busy ? "查询中" : "查询商品"}</button></div></label>
        {!!products.length && <div className="delivery-search-results">{products.map((row)=><button key={row.sku} className={selected?.sku === row.sku ? "active" : ""} onClick={()=>choose(row)}><Box size={16}/><span><b>{row.offerId || row.sku}</b><small>SKU {row.sku} · {row.productName || "未命名商品"}</small></span></button>)}</div>}
        {error && <p className="delivery-error">{error}</p>}
      </div>
      <div className="delivery-inputs">
        <label><span>长 cm</span><input type="number" min="0" value={dimensions.length} onChange={(e)=>setDimensions({...dimensions,length:e.target.value})}/></label>
        <label><span>宽 cm</span><input type="number" min="0" value={dimensions.width} onChange={(e)=>setDimensions({...dimensions,width:e.target.value})}/></label>
        <label><span>高 cm</span><input type="number" min="0" value={dimensions.height} onChange={(e)=>setDimensions({...dimensions,height:e.target.value})}/></label>
        <label><span>商品售价 ₽</span><input type="number" min="0" value={price} onChange={(e)=>setPrice(e.target.value)}/></label>
      </div>
    </section>

    <section className="delivery-summary">
      <article><Box/><span>当前商品<b>{selected ? selected.offerId || selected.sku : "手动查询"}</b></span></article>
      <article><BadgeRussianRuble/><span>计费档位<b>{numericPrice <= 300 ? "售价 ≤ 300 ₽" : "售价 > 300 ₽"}</b></span></article>
      <article><span>包装体积<b>{volume ? `${volume.toFixed(3)} L` : "请填写完整尺寸"}</b><small>长 × 宽 × 高 ÷ 1000</small></span></article>
      <article><span>官方费率生效日<b>{OZON_LOGISTICS_TARIFF_META.effectiveFrom}</b><small>莫斯科发货与本地发货</small></span></article>
    </section>

    <section className="card delivery-table-card">
      <header><div><h2>各区域基础配送费</h2><p>按目的地区并排比较两条路线的单件基础配送费。蓝色标出当前售价档。费率表未列出的路线显示「—」。费用范围为基础配送，不含末端附加费、佣金或越库费用。</p></div><label><Search size={15}/><input value={destinationQuery} onChange={(e)=>setDestinationQuery(e.target.value)} placeholder="筛选配送区域"/></label></header>
      <div className="delivery-route-comparison"><table><thead><tr>
        <th rowSpan={2}>配送区域</th><th rowSpan={2}>匹配体积档</th>
        <th colSpan={2} scope="colgroup">莫斯科 → 该地区</th>
        <th colSpan={2} scope="colgroup">该地区 → 本地</th>
      </tr><tr><th>≤ 300 ₽</th><th>&gt; 300 ₽</th><th>≤ 300 ₽</th><th>&gt; 300 ₽</th></tr></thead>
      <tbody>{destinations.map(({name, tariff, local}) => <tr key={name}>
        <td><b>{ozonClusterZh(name)}</b><small>{name}</small></td>
        <td>{tariff ? `≤ ${tariff.maxLiters} L` : "—"}
          {local && local.maxLiters !== tariff?.maxLiters && <small>本地 ≤ {local.maxLiters} L</small>}</td>
        <TariffCells tariff={tariff?.isFallback ? null : tariff} under300={numericPrice <= 300} />
        <TariffCells tariff={local} under300={numericPrice <= 300} />
      </tr>)}</tbody></table></div>
    </section>
  </div>;
}

function TariffCells({tariff, under300}: {tariff: OzonLogisticsTariff | null; under300: boolean}) {
  return <>{(["under300", "over300"] as const).map((band) => <td key={band}>
    {tariff ? <span className={(band === "under300") === under300 ? "delivery-current" : undefined}>
      {tariff[band].toFixed(2)} ₽
    </span> : "—"}
  </td>)}</>;
}
