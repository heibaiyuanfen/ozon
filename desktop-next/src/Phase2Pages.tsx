import { downloadProductBarcodeLabels } from "./product-barcode-label";
import { useEffect, useState, useRef, type ReactNode } from "react";
import {
  ChevronDown, Check, ListFilter,
  Boxes,
  Barcode,
  CheckCircle2,
  CircleAlert,
  Database,
  Download,
  Upload,
  KeyRound,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Store,
  Trash2,
  Warehouse,
  X,
} from "lucide-react";
import {
  createShop,
  deleteShop,
  exportApiBundle,
  exportProductCosts,
  exportProductBarcodes,
  loadCredentialsForm,
  getInventoryAlertState,
  importApiBundle,
  connectionStatus,
  matchProductCosts,
  removeInventoryAlertProduct,
  saveCredentialsForm,
  saveProductCost,
  saveProductBarcodes,
  saveInventoryAlertProduct,
  saveInventoryAlertSettings,
  sendFeishuInventory,
  seriesInsights,
  syncInventory,
  runInventoryAlertNow,
  syncProductBarcodes,
  updateShop,
  saveInventoryChainQuantity,
  type InventoryChainStage,
} from "./bridge";
import type {
  ConnectionStatus,
  CredentialsForm,
  InventoryRow,
  InventoryAlertState,
  InsightRow,
  ProductCostInput,
  ProductRow,
  Shop,
} from "./types";

const money = (value: number, currency: string) =>
  `${currency === "CNY" ? "¥" : "₽"}${value.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`;

function PageTitle({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return (
    <header className="page-header compact">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
    </header>
  );
}

function SearchBox({
  value,
  setValue,
  placeholder,
}: {
  value: string;
  setValue: (value: string) => void;
  placeholder: string;
}) {
  return (
    <label className="search">
      <Search size={16} />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  );
}

export function ProductsPage({
  rows,
  currency,
  query,
  setQuery,
  reload,
}: {
  rows: ProductRow[];
  currency: string;
  query: string;
  setQuery: (value: string) => void;
  reload: () => void;
}) {
  const [editing, setEditing] = useState<ProductRow | null>(null),
    [barcodeEditing, setBarcodeEditing] = useState<ProductRow | null>(null),
    [barcodeBusy, setBarcodeBusy] = useState(false),
    [barcodeExportBusy, setBarcodeExportBusy] = useState(false),
    [selectedSkus, setSelectedSkus] = useState<Set<string>>(new Set()),
    [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / 50)),
    visible = rows.slice(page * 50, page * 50 + 50);
  useEffect(() => setPage(0), [rows]);
  useEffect(() => {
    const available = new Set(rows.map((row) => row.sku));
    setSelectedSkus((current) => new Set([...current].filter((sku) => available.has(sku))));
  }, [rows]);
  const revenue = rows.reduce((sum, row) => sum + row.revenue, 0),
    units = rows.reduce((sum, row) => sum + row.orderedUnits, 0),
    missing = rows.filter((row) => row.unitCost == null).length;
  const exportCosts = async () => {
    const path = await exportProductCosts();
    window.alert(`成本数据已导出：\n${path}`);
  };
  const fetchBarcodes = async () => {
    setBarcodeBusy(true);
    try {
      const result = await syncProductBarcodes();
      window.alert(
        `条形码获取完成：请求 ${result.requested} 个商品，命中 ${result.productsFound} 个，` +
          `其中 ${result.productsWithBarcodes} 个商品共保存 ${result.barcodesSaved} 个条码；` +
          `${result.productsMissingBarcodes} 个商品由 Ozon 返回无条码。`,
      );
      reload();
    } catch (error) {
      window.alert(`条形码获取失败：${String(error)}`);
    } finally {
      setBarcodeBusy(false);
    }
  };
  const downloadBarcodeLabels = (products: ProductRow[]) => {
    try {
      const result = downloadProductBarcodeLabels(products);
      if (result.skipped) window.alert(`已生成 ${result.count} 个条码标签；跳过 ${result.skipped} 项缺少条码或含不支持字符的记录。`);
    } catch (error) {
      window.alert(String(error));
    }
  };
  const exportBarcodes = async () => {
    setBarcodeExportBusy(true);
    try {
      const path = await exportProductBarcodes([...selectedSkus]);
      window.alert(`已导出 ${selectedSkus.size} 个商品的条形码：\n${path}`);
    } catch (error) {
      window.alert(`条形码导出失败：${String(error)}`);
    } finally {
      setBarcodeExportBusy(false);
    }
  };
  const visibleSelected = visible.length > 0 && visible.every((row) => selectedSkus.has(row.sku));
  const toggleVisible = () => {
    setSelectedSkus((current) => {
      const next = new Set(current);
      visible.forEach((row) => visibleSelected ? next.delete(row.sku) : next.add(row.sku));
      return next;
    });
  };
  return (
    <>
      <PageTitle
        eyebrow="PRODUCT OPERATIONS"
        title="商品中心"
        subtitle="商品目录、销售表现与成本完整度"
      />
      <div className="mini-stats">
        <div>
          <Boxes />
          <span>
            商品数量<strong>{rows.length}</strong>
          </span>
        </div>
        <div>
          <PackageCheck />
          <span>
            周期销量<strong>{units} 件</strong>
          </span>
        </div>
        <div>
          <Database />
          <span>
            周期销售额<strong>{money(revenue, currency)}</strong>
          </span>
        </div>
        <div className={missing ? "warn" : ""}>
          <CircleAlert />
          <span>
            缺失成本<strong>{missing}</strong>
          </span>
        </div>
      </div>
      <div className="list-toolbar">
        <div>
          <b>商品表现</b>
          <small>按销售额降序，最多展示 2000 个商品</small>
        </div>
        <div className="toolbar-actions">
          <button
            className="outline-button"
            disabled={barcodeBusy}
            onClick={() => void fetchBarcodes()}
          >
            <RefreshCw size={15} className={barcodeBusy ? "spinning" : ""} />
            {barcodeBusy ? "正在获取条码" : "获取产品条形码"}
          </button>
          <button
            className="outline-button"
            disabled={!selectedSkus.size || barcodeExportBusy}
            onClick={() => void exportBarcodes()}
          >
            <Download size={15} />
            {barcodeExportBusy ? "正在导出" : `导出所选条码${selectedSkus.size ? `（${selectedSkus.size}）` : ""}`}
          </button>
          <button className="outline-button" disabled={!selectedSkus.size} onClick={() => downloadBarcodeLabels(rows.filter(row => selectedSkus.has(row.sku)))}>
            <Download size={15} /> 下载所选条码标签
          </button>
          <button className="outline-button" onClick={exportCosts}>
            <Download size={15} />
            导出成本
          </button>
          <SearchBox
            value={query}
            setValue={setQuery}
            placeholder="搜索货号或 SKU"
          />
        </div>
      </div>
      <section className="card table-card">
        <table>
          <thead>
            <tr>
              <th className="selection-cell">
                <input
                  type="checkbox"
                  aria-label="选择当前页全部商品"
                  checked={visibleSelected}
                  onChange={toggleVisible}
                />
              </th>
              <th>货号 / Ozon SKU</th>
              <th>产品条形码</th>
              <th>下单</th>
              <th>妥投</th>
              <th>退货</th>
              <th>取消</th>
              <th>销售额</th>
              <th>采购 CNY / 头程 RUB</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.sku}>
                <td className="selection-cell">
                  <input
                    type="checkbox"
                    aria-label={`选择 ${row.offerId || row.sku}`}
                    checked={selectedSkus.has(row.sku)}
                    onChange={() => setSelectedSkus((current) => {
                      const next = new Set(current);
                      next.has(row.sku) ? next.delete(row.sku) : next.add(row.sku);
                      return next;
                    })}
                  />
                </td>
                <td>
                  <b>{row.offerId || "—"}</b>
                  <small>{row.sku}</small>
                </td>
                <td>
                  <div className="barcode-cell">
                    <span>
                    {row.barcodes.length ? (
                      <>
                      <b>{row.barcodes[0]}</b>
                      {row.barcodes.length > 1 && (
                        <small>另有 {row.barcodes.length - 1} 个条码</small>
                      )}
                      </>
                    ) : (
                      <span className="missing">条码缺失</span>
                    )}
                    </span>
                    <button className="icon-button" title="设置条形码" onClick={() => setBarcodeEditing(row)}>
                      <Barcode size={15} />
                    </button>
                    <button className="icon-button" title="下载条码标签（SVG）" aria-label="下载条码标签" disabled={!row.barcodes.length} onClick={() => downloadBarcodeLabels([row])}>
                      <Download size={15} />
                    </button>
                  </div>
                </td>
                <td>
                  <b>{row.orderedUnits}</b>
                </td>
                <td>{row.deliveredUnits}</td>
                <td>{row.returns}</td>
                <td>{row.cancellations}</td>
                <td>
                  <b>{money(row.revenue, currency)}</b>
                </td>
                <td>
                  {row.unitCost == null ? (
                    <span className="missing">待维护</span>
                  ) : (
                    <>
                      <b>
                        ¥
                        {row.unitCost.toLocaleString("zh-CN", {
                          maximumFractionDigits: 2,
                        })}
                      </b>
                      <small>
                        {row.firstMileCost == null
                          ? "头程未维护"
                          : `头程 ₽${row.firstMileCost.toLocaleString("zh-CN", { maximumFractionDigits: 2 })}`}
                      </small>
                    </>
                  )}
                </td>
                <td>
                  <button
                    className="icon-button"
                    onClick={() => setEditing(row)}
                  >
                    <Pencil size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <div className="empty">当前条件下没有商品</div>}
      </section>
      <div className="table-pagination">
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>
          上一页
        </button>
        <span>
          第 {page + 1} / {pages} 页 · 每页 50 条
        </span>
        <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
          下一页
        </button>
      </div>
      {editing && (
        <CostEditor
          row={editing}
          close={() => setEditing(null)}
          saved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
      {barcodeEditing && (
        <BarcodeEditor
          row={barcodeEditing}
          close={() => setBarcodeEditing(null)}
          saved={() => {
            setBarcodeEditing(null);
            reload();
          }}
        />
      )}
    </>
  );
}

function BarcodeEditor({
  row,
  close,
  saved,
}: {
  row: ProductRow;
  close: () => void;
  saved: () => void;
}) {
  const [value, setValue] = useState(row.barcodes.join("\n"));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const barcodes = value.split(/[\n,，;；]+/).map((item) => item.trim()).filter(Boolean);
      const count = await saveProductBarcodes(row.sku, barcodes);
      window.alert(count ? `已保存 ${count} 个条形码` : "已清空此商品的条形码");
      saved();
    } catch (error) {
      window.alert(`条形码保存失败：${String(error)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="modal-backdrop">
      <div className="cost-modal barcode-modal">
        <button className="modal-close" onClick={close}><X /></button>
        <h2>{row.offerId || row.sku}</h2>
        <p>设置产品条形码</p>
        <label className="barcode-editor-field">
          每行填写一个条形码，也支持使用逗号或分号分隔
          <textarea value={value} onChange={(event) => setValue(event.target.value)} autoFocus />
        </label>
        <small className="barcode-editor-note">保存时会自动去除空值、排序并去重；清空后保存可删除全部条码。</small>
        <div className="modal-actions">
          <button className="outline-button" disabled={busy} onClick={close}>取消</button>
          <button className="dark-button" disabled={busy} onClick={() => void save()}>{busy ? "正在保存" : "保存条形码"}</button>
        </div>
      </div>
    </div>
  );
}

function numberValue(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}
function CostEditor({
  row,
  close,
  saved,
}: {
  row: ProductRow;
  close: () => void;
  saved: () => void;
}) {
  const [form, setForm] = useState({
    unitCost: row.unitCost?.toString() ?? "",
    firstMileCost: row.firstMileCost?.toString() ?? "",
    lengthCm: row.lengthCm?.toString() ?? "",
    widthCm: row.widthCm?.toString() ?? "",
    heightCm: row.heightCm?.toString() ?? "",
    weightKg: row.weightKg?.toString() ?? "",
    note: row.note,
    pattern: row.offerId.replace(/[-_].*$/, "") || row.offerId,
  });
  const [busy, setBusy] = useState(false);
  const input: ProductCostInput = {
    sku: row.sku,
    unitCost: numberValue(form.unitCost),
    firstMileCost: numberValue(form.firstMileCost),
    lengthCm: numberValue(form.lengthCm),
    widthCm: numberValue(form.widthCm),
    heightCm: numberValue(form.heightCm),
    weightKg: numberValue(form.weightKg),
    note: form.note,
  };
  const save = async (match: boolean) => {
    setBusy(true);
    try {
      if (match) {
        const count = await matchProductCosts(input, form.pattern);
        window.alert(`已统一匹配 ${count} 个 SKU 的成本、长宽高和重量`);
      } else await saveProductCost(input);
      saved();
    } finally {
      setBusy(false);
    }
  };
  const field = (key: keyof typeof form, label: string) => (
    <label>
      {label}
      <input
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <div className="modal-backdrop">
      <div className="cost-modal">
        <button className="modal-close" onClick={close}>
          <X />
        </button>
        <h2>
          {row.offerId} / {row.sku}
        </h2>
        <p>采购成本、头程与产品参数</p>
        <div className="cost-fields">
          {field("unitCost", "采购成本（CNY）")}
          {field("firstMileCost", "头程（RUB）")}
          {field("lengthCm", "长度（cm）")}
          {field("widthCm", "宽度（cm）")}
          {field("heightCm", "高度（cm）")}
          {field("weightKg", "重量（kg）")}
          <label className="wide">
            备注
            <input
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </label>
        </div>
        <div className="modal-actions">
          <button
            className="dark-button"
            disabled={busy}
            onClick={() => save(false)}
          >
            保存此 SKU
          </button>
          <label>
            系列匹配
            <input
              value={form.pattern}
              onChange={(e) => setForm({ ...form, pattern: e.target.value })}
            />
          </label>
          <button
            className="outline-button"
            disabled={busy || !form.pattern}
            onClick={() => save(true)}
          >
            统一匹配全部参数
          </button>
        </div>
      </div>
    </div>
  );
}

function HealthFilter({rows,counts,value,onChange}:{rows:InventoryRow[];counts:Map<string,number>;value:string;onChange:(value:string)=>void}){
  const trigger=useRef<HTMLButtonElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const [opened,setOpened]=useState(false);
  const order=["已断货","7 天内断货","库存偏低","库存健康","库存超过 60 天","库存超过 90 天","暂无销量/可能滞销","无库存且暂无销量"];
  const items=Array.from(new Set(["",...order.filter(name=>counts.has(name)),...counts.keys(),value]));
  const colors=new Map(rows.map(r=>[r.healthText,r.healthStatus]));
  function toggle(){
    const box=panel.current,button=trigger.current;
    if(!box||!button)return;
    if(box.matches(":popover-open")){box.hidePopover();return}
    const rect=button.getBoundingClientRect();
    const below=window.innerHeight-rect.bottom;
    const above=rect.top;
    const flip=below<380&&above>below;
    box.style.maxHeight=Math.max(100,(flip?above:below)-16)+"px";
    box.style.left=Math.max(8,Math.min(rect.right-260,window.innerWidth-270))+"px";
    box.style.top=flip?"auto":rect.bottom+6+"px";
    box.style.bottom=flip?window.innerHeight-rect.top+6+"px":"auto";
    box.showPopover();
    box.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({preventScroll:true});
  }
  useEffect(()=>{
    if(!opened)return;
    const close=(event:Event)=>{if(event.target!==panel.current&&panel.current?.matches(":popover-open"))panel.current.hidePopover()};
    window.addEventListener("resize",close);
    window.addEventListener("scroll",close,true);
    return ()=>{window.removeEventListener("resize",close);window.removeEventListener("scroll",close,true)};
  },[opened]);
  return <>
    <button ref={trigger} type="button" className="inventory-health-filter" aria-haspopup="menu" aria-expanded={opened} aria-label={"按健康状态筛选 "+(value||"全部")} onClick={toggle}>
      <span>{value||"健康状态"}</span><ChevronDown size={14}/>
    </button>
    <div ref={panel} popover="auto" className="inventory-health-menu" role="menu" aria-label="健康状态" onToggle={e=>setOpened(e.currentTarget.matches(":popover-open"))}
      onKeyDown={e=>{
        if(!["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;
        e.preventDefault();
        const buttons=Array.from(e.currentTarget.querySelectorAll("button"));
        const index=buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next=e.key==="Home"?0:e.key==="End"?buttons.length-1:(index+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;
        buttons[next]?.focus();
      }}>
      <div className="inventory-health-title"><ListFilter size={15}/>健康状态</div>
      {items.map(name=><button key={name} type="button" role="menuitemradio" aria-checked={name===value} onClick={()=>{panel.current?.hidePopover();onChange(name);trigger.current?.focus({preventScroll:true})}}>
        <i className={colors.get(name)||"all"}/><span>{name||"全部状态"}</span><small>{name?counts.get(name)??0:rows.length}</small>{name===value&&<Check size={16}/>}
      </button>)}
    </div>
  </>;
}

export function InventoryPage({
  shopId,
  rows,
  query,
  setQuery,
  targetDays,
  setTargetDays,
  leadTimeDays,
  setLeadTimeDays,
  safetyDays,
  setSafetyDays,
  reload,
}: {
  shopId: string;
  rows: InventoryRow[];
  query: string;
  setQuery: (value: string) => void;
  targetDays: number;
  setTargetDays: (value: number) => void;
  leadTimeDays: number;
  setLeadTimeDays: (value: number) => void;
  safetyDays: number;
  setSafetyDays: (value: number) => void;
  reload: () => Promise<void>;
}) {
  const [syncing, setSyncing] = useState(false),
    [sending, setSending] = useState(false),
    [message, setMessage] = useState(""),
    [riskFilter, setRiskFilter] = useState("all"),
    [healthFilter,setHealthFilter]=useState(""),
    [selectedSkus, setSelectedSkus] = useState<Set<string>>(new Set()),
    [series, setSeries] = useState<InsightRow[]>([]),
    [selectedSeriesId, setSelectedSeriesId] = useState(""),
    [page, setPage] = useState(0);
  const [alertState, setAlertState] = useState<InventoryAlertState | null>(null);
  const [alertSku, setAlertSku] = useState("");
  const [alertThreshold, setAlertThreshold] = useState(30);
  const [alertBusy, setAlertBusy] = useState(false);
  const loadAlertState = () => getInventoryAlertState().then(setAlertState).catch((error) => setMessage(String(error)));
  useEffect(() => { void loadAlertState(); }, [shopId]);
  const monitoredProducts = alertState?.products.filter((item) => item.shopId === shopId) ?? [];
  const unmonitoredRows = rows.filter((row) => !monitoredProducts.some((item) => item.sku === row.sku));
  const healthCounts=new Map<string,number>();
  for(const row of rows)healthCounts.set(row.healthText,(healthCounts.get(row.healthText)??0)+1);
  const filteredRows = rows.filter(row=>healthFilter ? row.healthText===healthFilter :
    riskFilter==="all" ? true :
    riskFilter === "replenishment" ? row.suggestedQty > 0 :
    riskFilter === "returns" ? (row.returnRate30d ?? 0) >= 5 :
    riskFilter === "stockout" ? ["stockout", "critical", "warning"].includes(row.healthStatus) :
    riskFilter === "overstock" ? ["overstock", "slow"].includes(row.healthStatus) :
    row.healthStatus === riskFilter),
    pages = Math.max(1, Math.ceil(filteredRows.length / 50)),
    visible = filteredRows.slice(page * 50, page * 50 + 50);
  useEffect(() => setPage(0), [rows, riskFilter,healthFilter]);
  useEffect(() => {
    seriesInsights(new Date().toISOString().slice(0, 10))
      .then(setSeries)
      .catch(() => setSeries([]));
  }, []);
  useEffect(() => {
    const availableSkus = new Set(rows.map((row) => row.sku));
    setSelectedSkus((current) => {
      const next = new Set([...current].filter((sku) => availableSkus.has(sku)));
      return next.size === current.size ? current : next;
    });
  }, [rows]);
  const setSkuSelected = (sku: string, checked: boolean) => {
    setSelectedSkus((current) => {
      const next = new Set(current);
      if (checked) next.add(sku);
      else next.delete(sku);
      return next;
    });
  };
  const selectSeries = () => {
    const item = series.find((entry) => entry.id === selectedSeriesId);
    if (!item) return;
    const availableSkus = new Set(rows.map((row) => row.sku));
    const matched = item.skus.filter((sku) => availableSkus.has(sku));
    setSelectedSkus((current) => new Set([...current, ...matched]));
    setMessage(matched.length
      ? `已从系列“${item.name}”加入 ${matched.length} 个库存商品。`
      : `系列“${item.name}”没有匹配当前库存中的 SKU。`);
  };
  const sync = async () => {
    setSyncing(true);
    setMessage("");
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    try {
      const count = await syncInventory();
      setMessage(`库存同步完成，写入 ${count} 条仓库库存记录。`);
      await reload();
    } catch (e) {
      setMessage(String(e));
    } finally {
      setSyncing(false);
    }
  };
  const available = rows.reduce((s, x) => s + x.availableStock, 0),
    portal = rows.reduce((s, x) => s + (x.portalStock ?? x.availableStock), 0),
    transit = rows.reduce((s, x) => s + x.transitStock, 0),
    suggested = rows.reduce((s, x) => s + x.suggestedQty, 0),
    productionTotal = rows.reduce((s, x) => s + x.domesticProductionStock, 0),
    domesticTotal = rows.reduce((s, x) => s + x.domesticWarehouseStock, 0),
    overseasTransitTotal = rows.reduce((s, x) => s + x.overseasTransitStock, 0),
    overseasArrivedTotal = rows.reduce((s, x) => s + x.overseasArrivedStock, 0),
    requestedTotal = rows.reduce((s, x) => s + x.requestedStock, 0),
    stockoutCount = rows.filter((x) => x.healthStatus === "stockout").length,
    riskCount = rows.filter((x) => ["critical", "warning"].includes(x.healthStatus)).length,
    overstockCount = rows.filter((x) => ["overstock", "slow"].includes(x.healthStatus)).length,
    highReturnRows = rows.filter((x) => (x.returnRate30d ?? 0) >= 5).sort((a, b) => (b.returnRate30d ?? 0) - (a.returnRate30d ?? 0));
  return (
    <>
      <PageTitle
        eyebrow="INVENTORY CONTROL"
        title="库存管理"
        subtitle="可售、在途、已申请与建议补货的本地快照"
      />
      <div className="inventory-sync-bar">
        <span>
          {message || "库存同步在后台执行，期间可以继续浏览其他页面。"}
        </span>
        <div className="inventory-sync-actions">
          <button
            className="outline-button"
            disabled={syncing || sending || !selectedSkus.size}
            onClick={async () => {
              setSending(true);
              setMessage("");
              try {
                setMessage(await sendFeishuInventory(targetDays, leadTimeDays, safetyDays, [...selectedSkus]));
              } catch (e) {
                setMessage(`发送失败：${String(e)}`);
              } finally {
                setSending(false);
              }
            }}
          >
            {sending ? "正在发送…" : `发送已选 ${selectedSkus.size} 项到飞书群`}
          </button>
          <button className="dark-button" disabled={syncing || sending} onClick={sync}>
            <RefreshCw size={15} className={syncing ? "spin" : ""} />
            {syncing ? "正在同步库存" : "同步全部库存"}
          </button>
        </div>
      </div>
      <section className="card inventory-alert-panel">
        <div className="inventory-alert-heading">
          <div>
            <b>每日库存更新与预警</b>
            <small>软件运行时在固定时间更新；当天错过时间后首次启动会自动补跑一次。</small>
          </div>
          <label className="inventory-alert-switch">
            <input
              type="checkbox"
              checked={alertState?.enabled ?? false}
              onChange={(event) => alertState && setAlertState({ ...alertState, enabled: event.target.checked })}
            />
            启用每日任务
          </label>
          <label>更新时间
            <input type="time" value={alertState?.dailyTime ?? "10:00"} onChange={(event) => alertState && setAlertState({ ...alertState, dailyTime: event.target.value })} />
          </label>
          <div className="inventory-alert-shops">
            <span>每日自动更新店铺</span>
            <div>{alertState?.availableShops.map((shop) => <label key={shop.shopId}><input type="checkbox" checked={alertState.selectedShopIds.includes(shop.shopId)} onChange={(event) => setAlertState({ ...alertState, selectedShopIds: event.target.checked ? [...alertState.selectedShopIds, shop.shopId] : alertState.selectedShopIds.filter((id) => id !== shop.shopId) })} />{shop.shopName}</label>)}</div>
          </div>
          <button className="outline-button" disabled={!alertState || alertBusy} onClick={async () => {
            if (!alertState) return;
            setAlertBusy(true);
            try { setAlertState(await saveInventoryAlertSettings({ enabled: alertState.enabled, dailyTime: alertState.dailyTime, selectedShopIds: alertState.selectedShopIds })); setMessage("每日库存设置已保存。"); }
            catch (error) { setMessage(String(error)); }
            finally { setAlertBusy(false); }
          }}>保存设置</button>
          <button className="dark-button" disabled={alertBusy || !(alertState?.selectedShopIds.length)} onClick={async () => {
            setAlertBusy(true);
            try { setAlertState(await runInventoryAlertNow()); setMessage("库存更新与预警检查已完成。"); await reload(); }
            catch (error) { setMessage(String(error)); }
            finally { setAlertBusy(false); }
          }}>{alertBusy ? "正在执行…" : "立即更新并检查"}</button>
        </div>
        <div className="inventory-alert-add">
          <select value={alertSku} onChange={(event) => setAlertSku(event.target.value)}>
            <option value="">选择当前店铺商品</option>
            {unmonitoredRows.map((row) => <option value={row.sku} key={row.sku}>{row.offerId || row.sku} · {row.productName || "未命名商品"} · 当前 {row.availableStock}</option>)}
          </select>
          <label>可售天数低于 <input type="number" min="0.1" step="0.5" value={alertThreshold} onChange={(event) => setAlertThreshold(Math.max(0.1, Number(event.target.value) || 0.1))} /></label>
          <button className="outline-button" disabled={!alertSku || alertBusy} onClick={async () => {
            const row = rows.find((item) => item.sku === alertSku);
            if (!row) return;
            setAlertBusy(true);
            try {
              setAlertState(await saveInventoryAlertProduct({ sku: row.sku, offerId: row.offerId, productName: row.productName, threshold: alertThreshold }));
              setAlertSku("");
              setMessage(`已将 ${row.offerId || row.sku} 加入库存预警。`);
            } catch (error) { setMessage(String(error)); }
            finally { setAlertBusy(false); }
          }}>加入预警</button>
        </div>
        <div className="inventory-alert-list">
          {monitoredProducts.length ? monitoredProducts.map((item) => (
            <div className={item.lastSellableDays !== null && item.lastSellableDays < item.threshold ? "inventory-alert-item low" : "inventory-alert-item"} key={`${item.shopId}-${item.sku}`}>
              <span><b>{item.offerId || item.sku}</b><small>{item.productName || `SKU ${item.sku}`}</small></span>
              <span>当前库存<strong>{item.lastStock ?? "待检查"}</strong></span>
              <span>近 7 天日均<strong>{item.lastCheckedAt ? item.lastDailySales.toFixed(1) : "—"}</strong></span>
              <span>预计可售<strong>{item.lastSellableDays === null ? "无法估算" : `${item.lastSellableDays.toFixed(1)} 天`}</strong></span>
              <label>预警天数<input type="number" min="0.1" step="0.5" value={item.threshold} onChange={(event) => setAlertState(alertState ? { ...alertState, products: alertState.products.map((entry) => entry.shopId === item.shopId && entry.sku === item.sku ? { ...entry, threshold: Math.max(0.1, Number(event.target.value) || 0.1) } : entry) } : alertState)} /></label>
              <button className="outline-button" disabled={alertBusy} onClick={async () => { setAlertBusy(true); try { setAlertState(await saveInventoryAlertProduct({ sku: item.sku, offerId: item.offerId, productName: item.productName, threshold: item.threshold })); } finally { setAlertBusy(false); } }}>保存</button>
              <button className="icon-button danger" title="取消预警" disabled={alertBusy} onClick={async () => { setAlertBusy(true); try { setAlertState(await removeInventoryAlertProduct(item.sku)); } finally { setAlertBusy(false); } }}><Trash2 size={15} /></button>
            </div>
          )) : <div className="empty-note">尚未选择预警商品。可从上方选择当前店铺商品并设置预警线。</div>}
        </div>
        {alertState && <div className="inventory-alert-status">{alertState.lastMessage}{alertState.lastFinishedAt ? ` · 最近完成 ${new Date(alertState.lastFinishedAt).toLocaleString("zh-CN")}` : ""}</div>}
      </section>
      <div className="mini-stats">
        <div>
          <Warehouse />
          <span>
            后台总库存<strong>{portal} 件</strong>
          </span>
        </div>
        <div>
          <PackageCheck />
          <span>
            在途库存<strong>{transit} 件</strong>
          </span>
        </div>
        <div>
            <Boxes />
          <span>
            可售库存<strong>{available} 件</strong>
          </span>
        </div>
        <div className={suggested ? "warn" : ""}>
          <CircleAlert />
          <span>
            建议补货<strong>{suggested} 件</strong>
          </span>
        </div>
      </div>
      <section className="card inventory-supply-chain">
        <div className="inventory-chain-title"><b>采购履约 + Ozon 全链路库存</b><small>采购履约按采购单 SKU 和整件数量同步，每批货只计入当前阶段。</small></div>
        <div className="inventory-chain-flow">
          {[
            ["国内在生产", productionTotal, "feishu"],
            ["国内仓库", domesticTotal, "feishu"],
            ["发海外仓在途", overseasTransitTotal, "feishu"],
            ["到达海外仓", overseasArrivedTotal, "feishu"],
            ["Ozon 已申请", requestedTotal, "ozon"],
            ["Ozon 在途", transit, "ozon"],
            ["Ozon 可售", available, "ozon"],
          ].map(([label, value, source], index) => <div className="inventory-chain-step" key={String(label)}><span>{label}</span><strong>{value} 件</strong><small>{source === "feishu" ? "供应链" : "Ozon"}</small>{index < 6 && <i>→</i>}</div>)}
        </div>
      </section>
      <section className="inventory-health-dashboard">
        <button className={`inventory-health-card danger ${riskFilter === "stockout" ? "active" : ""}`} onClick={() => {setHealthFilter("");setRiskFilter(riskFilter === "stockout" ? "all" : "stockout");}}>
          <span>断货风险</span><strong>{stockoutCount + riskCount} 个 SKU</strong><small>已断货 {stockoutCount} · 14 天内风险 {riskCount}</small>
        </button>
        <button className={`inventory-health-card warning ${riskFilter === "replenishment" ? "active" : ""}`} onClick={() => {setHealthFilter("");setRiskFilter(riskFilter === "replenishment" ? "all" : "replenishment");}}>
          <span>补货任务</span><strong>{rows.filter((x) => x.suggestedQty > 0).length} 个 SKU</strong><small>建议补货合计 {suggested} 件，已扣除在途、申请及计划</small>
        </button>
        <button className={`inventory-health-card overstock ${riskFilter === "overstock" ? "active" : ""}`} onClick={() => {setHealthFilter("");setRiskFilter(riskFilter === "overstock" ? "all" : "overstock");}}>
          <span>积压与滞销</span><strong>{overstockCount} 个 SKU</strong><small>覆盖超过 60 天或近 30 天无销量；90 天以上重点处理</small>
        </button>
        <button className={`inventory-health-card returns ${riskFilter === "returns" ? "active" : ""}`} onClick={() => {setHealthFilter("");setRiskFilter(riskFilter === "returns" ? "all" : "returns");}}>
          <span>高退货关注</span><strong>{highReturnRows.length} 个 SKU</strong><small>近 30 天退货率达到 5% 及以上</small>
        </button>
      </section>
      {!!highReturnRows.length && (
        <section className="card inventory-return-panel">
          <div><b>退货分析重点</b><small>按近 30 天 SKU 退货率排序；当前接口未提供可靠退货原因，因此不推测原因。</small></div>
          <div className="inventory-return-list">
            {highReturnRows.slice(0, 5).map((row) => <button key={row.sku} onClick={() => { setQuery(row.sku); setRiskFilter("all");setHealthFilter(""); }}><b>{row.offerId || row.sku}</b><span>{row.returnUnits30d} 件 · {row.returnRate30d?.toFixed(1)}%</span><small>退货物流 ₽{row.returnLogisticsCost30d.toFixed(0)}</small></button>)}
          </div>
        </section>
      )}
      <div className="list-toolbar">
        <div>
          <b>库存明细</b>
          <small>已联动的数量由采购履约更新。其他数量可双击编辑，Enter 保存，Esc 取消。</small>
          <small>
            补货采用 7 日与 30 日日均销量中的较高值，并扣除可售、在途、已申请和已有计划。
          </small>
        </div>
        <div className="toolbar-actions">
          <label className="inventory-series-select">
            产品系列
            <select value={selectedSeriesId} onChange={(e) => setSelectedSeriesId(e.target.value)}>
              <option value="">选择已有系列</option>
              {series.map((item) => <option key={item.id} value={item.id}>{item.name}（{item.skus.length}）</option>)}
            </select>
          </label>
          <button className="outline-button" disabled={!selectedSeriesId} onClick={selectSeries}>加入系列商品</button>
          <button className="outline-button" disabled={!filteredRows.length} onClick={() => setSelectedSkus((current) => new Set([...current, ...filteredRows.map((row) => row.sku)]))}>选择当前筛选</button>
          <button className="outline-button" disabled={!selectedSkus.size} onClick={() => setSelectedSkus(new Set())}>清空选择</button>
          <label className="days-input">
            目标库存{" "}
            <input
              type="number"
              min="1"
              max="365"
              value={targetDays}
              onChange={(e) =>
                setTargetDays(Math.max(1, Number(e.target.value) || 30))
              }
            />
          </label>
          <label className="days-input">采购+运输 <input type="number" min="0" max="365" value={leadTimeDays} onChange={(e) => setLeadTimeDays(Math.max(0, Number(e.target.value) || 0))} /> 天</label>
          <label className="days-input">安全库存 <input type="number" min="0" max="90" value={safetyDays} onChange={(e) => setSafetyDays(Math.max(0, Number(e.target.value) || 0))} /> 天</label>
          <SearchBox
            value={query}
            setValue={setQuery}
            placeholder="搜索货号或 SKU"
          />
        </div>
      </div>
      <section className="card table-card">
        <table>
          <thead>
            <tr>
              <th className="inventory-select-cell">
                <input
                  type="checkbox"
                  aria-label="选择当前页商品"
                  checked={visible.length > 0 && visible.every((row) => selectedSkus.has(row.sku))}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSelectedSkus((current) => {
                      const next = new Set(current);
                      visible.forEach((row) => checked ? next.add(row.sku) : next.delete(row.sku));
                      return next;
                    });
                  }}
                />
              </th>
              <th>货号 / SKU</th>
              <th>后台总库存</th>
              <th>可售</th>
              <th>预留</th>
              <th>在途</th>
              <th>已申请</th>
              <th>供应链库存</th>
              <th>仓库</th>
              <th>日均销量</th>
              <th>需求趋势</th>
              <th>预计可售</th>
              <th><HealthFilter rows={rows} counts={healthCounts} value={healthFilter} onChange={value=>{setHealthFilter(value);setRiskFilter("all");setPage(0)}}/></th>
              <th>建议 / 计划</th>
              <th>30 日退货 / 成本</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.sku}>
                <td className="inventory-select-cell"><input type="checkbox" aria-label={`选择 ${row.offerId || row.sku}`} checked={selectedSkus.has(row.sku)} onChange={(e) => setSkuSelected(row.sku, e.target.checked)} /></td>
                <td>
                  <b>{row.offerId || "—"}</b>
                  <small>{row.sku}</small>
                </td>
                <td><b>{row.portalStock ?? "—"}</b></td>
                <td>
                  <b>{row.availableStock}</b>
                </td>
                <td>{row.reservedStock ?? "—"}</td>
                <td>{row.transitStock}</td>
                <td>{row.requestedStock}</td>
                <td><div className="sku-chain" key={shopId}>
                  <InventoryChainQuantity label="生产" stage="domesticProductionStock" row={row} reload={reload} />
                  <InventoryChainQuantity label="国内仓" stage="domesticWarehouseStock" row={row} reload={reload} />
                  <InventoryChainQuantity label="海外在途" stage="overseasTransitStock" row={row} reload={reload} />
                  <InventoryChainQuantity label="海外到仓" stage="overseasArrivedStock" row={row} reload={reload} />
                </div></td>
                <td>{row.warehouseCount}</td>
                <td><b>{row.dailySales7d.toFixed(1)}</b><small>30日 {row.dailySales.toFixed(1)}</small></td>
                <td className={(row.demandTrendPercent ?? 0) > 0 ? "demand-up" : (row.demandTrendPercent ?? 0) < 0 ? "demand-down" : ""}>{row.demandTrendPercent == null ? "—" : `${row.demandTrendPercent > 0 ? "+" : ""}${row.demandTrendPercent.toFixed(0)}%`}</td>
                <td>
                  {row.estimatedDays == null
                    ? "—"
                    : `${row.estimatedDays.toFixed(1)} 天`}
                </td>
                <td><span className={`inventory-health-tag ${row.healthStatus}`}>{row.healthText}</span></td>
                <td>
                  <b className={row.suggestedQty > 0 ? "danger-text" : ""}>
                    {row.suggestedQty}
                  </b>
                  <small>计划 {row.plannedQty}</small>
                </td>
                <td><b className={(row.returnRate30d ?? 0) >= 5 ? "danger-text" : ""}>{row.returnUnits30d} 件</b><small>{row.returnRate30d == null ? "无订单" : `${row.returnRate30d.toFixed(1)}%`} · ₽{row.returnLogisticsCost30d.toFixed(0)}</small></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filteredRows.length && <div className="empty">{rows.length ? "当前筛选下没有商品" : "尚未同步库存快照"}</div>}
      </section>
      <div className="table-pagination">
        <button disabled={page === 0} onClick={() => setPage(page - 1)}>
          上一页
        </button>
        <span>
          第 {page + 1} / {pages} 页 · {filteredRows.length} 条 · 每页 50 条
        </span>
        <button disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
          下一页
        </button>
      </div>
    </>
  );
}

export function ShopsPage({
  shops,
  activeShop,
  select,
  reload,
}: {
  shops: Shop[];
  activeShop?: Shop;
  select: (id: string) => void;
  reload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState<Shop | null>(null),
    [creating, setCreating] = useState(false),
    [form, setForm] = useState({
      name: "",
      kind: "local" as "local" | "cross_border",
      apiName: "",
    }),
    [message, setMessage] = useState("");
  const openEdit = (shop: Shop) => {
    setEditing(shop);
    setCreating(false);
    setForm({ name: shop.name, kind: shop.kind, apiName: shop.apiName });
  };
  const save = async () => {
    if (creating) await createShop(form.name, form.kind, form.apiName);
    else if (editing)
      await updateShop(editing.id, form.name, form.kind, form.apiName);
    setEditing(null);
    setCreating(false);
    setMessage(
      creating
        ? "店铺已创建并分配不可变专属 ID。"
        : `店铺名称已更新；专属 ID ${editing?.id} 和原数据库均未改变。`,
    );
    await reload();
  };
  return (
    <>
      <PageTitle
        eyebrow="STORE MANAGEMENT"
        title="店铺管理"
        subtitle="店铺切换、新增、重命名、类型与独立数据库"
      />
      <div className="shop-toolbar">
        <button
          className="dark-button"
          onClick={() => {
            setCreating(true);
            setEditing(null);
            setForm({ name: "", kind: "local", apiName: "" });
          }}
        >
          <Plus size={15} />
          新增店铺
        </button>
      </div>
      <div className="shop-grid">
        {shops.map((shop) => (
          <article
            key={shop.id}
            className={`shop-card ${shop.id === activeShop?.id ? "active" : ""}`}
          >
            <button className="shop-main" onClick={() => select(shop.id)}>
              <div className="shop-icon">
                <Store />
              </div>
              <span className={`kind ${shop.kind}`}>
                {shop.kind === "cross_border" ? "跨境店" : "本土店"}
              </span>
              <h3>{shop.name}</h3>
              <p>{shop.apiName || "未命名 API 配置"}</p>
              <small>
                <Database size={13} /> 独立 SQLite 数据库
              </small>
              <small className="shop-identity">
                专属 ID：<code>{shop.id}</code>
              </small>
              <small className="shop-database-size">
                本地数据库：{shop.databaseSizeBytes >= 1048576
                  ? `${(shop.databaseSizeBytes / 1048576).toFixed(1)} MB`
                  : `${Math.max(1, Math.round(shop.databaseSizeBytes / 1024))} KB`}
              </small>
              {shop.id === activeShop?.id && (
                <b className="current">
                  <CheckCircle2 size={14} /> 当前店铺
                </b>
              )}
            </button>
            <div className="shop-actions">
              <button onClick={() => openEdit(shop)}>
                <Pencil size={14} />
                编辑
              </button>
              <button
                disabled={shop.id === activeShop?.id || shops.length <= 1}
                onClick={async () => {
                  const confirmation = window.prompt(
                    `删除后数据库会移动到 data/trash，可恢复。\n请输入店铺名称“${shop.name}”确认：`,
                  );
                  if (confirmation == null) return;
                  try {
                    setMessage(await deleteShop(shop.id, confirmation));
                    await reload();
                  } catch (e) {
                    setMessage(String(e));
                  }
                }}
              >
                <Trash2 size={14} />
                删除
              </button>
            </div>
          </article>
        ))}
      </div>
      {(editing || creating) && (
        <div className="modal-backdrop">
          <div className="cost-modal shop-modal">
            <button
              className="modal-close"
              onClick={() => {
                setEditing(null);
                setCreating(false);
              }}
            >
              <X />
            </button>
            <h2>{creating ? "新增店铺" : "编辑店铺"}</h2>
            {editing && (
              <p className="shop-edit-identity">
                专属 ID：<code>{editing.id}</code>（不可修改，重命名不会更换数据库）
              </p>
            )}
            <div className="cost-fields">
              <label>
                店铺名称
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label>
                店铺类型
                <select
                  value={form.kind}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      kind: e.target.value as "local" | "cross_border",
                    })
                  }
                >
                  <option value="local">本土店</option>
                  <option value="cross_border">跨境店</option>
                </select>
              </label>
              <label className="wide">
                API 配置名称
                <input
                  value={form.apiName}
                  onChange={(e) =>
                    setForm({ ...form, apiName: e.target.value })
                  }
                />
              </label>
            </div>
            <button
              className="dark-button"
              disabled={!form.name.trim()}
              onClick={save}
            >
              保存店铺
            </button>
          </div>
        </div>
      )}
      {message && <div className="sync-message">{message}</div>}
      <section className="card migration-note">
        <ShieldCheck />
        <div>
          <h3>数据隔离与安全删除</h3>
          <p>
            每个店铺继续使用独立 SQLite
            数据库，并绑定不可变专属 ID。重命名只修改显示名称，不会更换或新建数据库；新增店铺只复制数据库结构，不复制业务数据；删除时数据库移动到
            data/trash，不会永久擦除。
          </p>
        </div>
      </section>
    </>
  );
}

function ConnectionCard({
  icon,
  title,
  configured,
  lines,
}: {
  icon: ReactNode;
  title: string;
  configured: boolean;
  lines: string[];
}) {
  return (
    <div className="connection-card">
      <div className="connection-head">
        <span>{icon}</span>
        <div>
          <h3>{title}</h3>
          <small className={configured ? "ok" : "pending"}>
            {configured ? "● 已配置" : "○ 待配置"}
          </small>
        </div>
      </div>
      {lines.map((line, i) => (
        <p key={i}>{line || "—"}</p>
      ))}
      <div className="secret-note">
        <KeyRound size={13} /> 密钥仅保存在 Windows 加密存储中
      </div>
    </div>
  );
}
export function SettingsPage({ status }: { status: ConnectionStatus | null }) {
  const [form, setForm] = useState<CredentialsForm | null>(null),
    [message, setMessage] = useState(""),
    [transferMessage, setTransferMessage] = useState(""),
    [apiPath, setApiPath] = useState(""),
    [transferBusy, setTransferBusy] = useState(false),
    [currentStatus, setCurrentStatus] = useState<ConnectionStatus | null>(status);
  useEffect(() => setCurrentStatus(status), [status]);
  useEffect(() => {
    loadCredentialsForm().then(setForm);
  }, []);
  if (!currentStatus) return <div className="empty">正在读取连接状态…</div>;
  const field = (key: keyof CredentialsForm, label: string, secret = false) => (
    <label>
      {label}
      <input
        type={secret ? "password" : "text"}
        value={form?.[key] ?? ""}
        placeholder={secret ? "留空则保留现有密钥" : ""}
        onChange={(e) => form && setForm({ ...form, [key]: e.target.value })}
      />
    </label>
  );
  const save = async () => {
    if (!form) return;
    try {
      await saveCredentialsForm(form);
      setCurrentStatus(await connectionStatus());
      window.dispatchEvent(new Event("report-settings-changed"));
      setMessage(
        "配置已保存；汇率、税率和回款手续费已清除旧报表缓存并将按新参数计算。",
      );
    } catch (error) {
      setMessage(String(error));
    }
  };
  const exportConfig = async () => {
    setTransferBusy(true);
    try {
      setTransferMessage(`配置已导出：${await exportApiBundle()}`);
    } catch (error) {
      setTransferMessage(`导出失败：${String(error)}`);
    } finally {
      setTransferBusy(false);
    }
  };
  const importConfig = async () => {
    if (!apiPath.trim()) return;
    if (!window.confirm("导入将覆盖当前店铺配置包中对应的连接设置和财务参数。确定继续吗？")) return;
    setTransferBusy(true);
    try {
      await importApiBundle(apiPath.trim());
      const [nextForm, nextStatus] = await Promise.all([loadCredentialsForm(), connectionStatus()]);
      setForm(nextForm);
      setCurrentStatus(nextStatus);
      window.dispatchEvent(new Event("report-settings-changed"));
      setTransferMessage("配置导入成功，当前店铺设置已刷新。密钥已在本机重新加密。");
    } catch (error) {
      setTransferMessage(`导入失败：${String(error)}`);
    } finally {
      setTransferBusy(false);
    }
  };
  return (
    <>
      <PageTitle
        eyebrow="CONNECTION SETTINGS"
        title="连接设置"
        subtitle="兼容旧版 DPAPI 密文，密钥不会回显到界面"
      />
      <div className="connection-grid">
        <ConnectionCard
          icon={<Server />}
          title="Ozon Seller API"
          configured={currentStatus.sellerApiConfigured}
          lines={[
            `Client ID：${currentStatus.sellerClientId || "未填写"}`,
            `最近同步：${currentStatus.lastSuccessfulSync || "尚未同步"}`,
          ]}
        />
        <ConnectionCard
          icon={<Database />}
          title="Performance API"
          configured={currentStatus.performanceApiConfigured}
          lines={[
            `Client ID：${currentStatus.performanceClientId || "未填写"}`,
            "用于广告活动与日报同步",
          ]}
        />
        <ConnectionCard
          icon={<ShieldCheck />}
          title="AI 分析"
          configured={currentStatus.aiConfigured}
          lines={[
            `服务地址：${currentStatus.aiBaseUrl || "未填写"}`,
            `模型：${currentStatus.aiModel || "未填写"}`,
          ]}
        />
        <ConnectionCard
          icon={<CheckCircle2 />}
          title="飞书同步"
          configured={currentStatus.feishuConfigured}
          lines={[
            "多维表格与机器人状态",
            currentStatus.feishuConfigured ? "应用凭证已保存" : "尚未保存完整凭证",
          ]}
        />
      </div>
      <section className="card connection-transfer">
        <h2>配置导出与导入</h2>
        <p>导出当前店铺的 API、飞书、AI 连接与汇率等参数。配置包包含明文密钥，请妥善保管；导入时密钥会在本机重新加密。</p>
        <div>
          <input value={apiPath} onChange={(event) => setApiPath(event.target.value)} placeholder="粘贴 .ozon-api.json 文件的完整路径" aria-label="配置包文件路径" />
          <button className="outline-button" disabled={transferBusy} onClick={exportConfig}><Download size={15} />导出当前配置</button>
          <button className="dark-button" disabled={transferBusy || !apiPath.trim()} onClick={importConfig}><Upload size={15} />导入配置</button>
        </div>
        {transferMessage && <p role="status" className="connection-transfer-message">{transferMessage}</p>}
      </section>
      {form && (
        <section className="card credentials-editor">
          <h2>编辑连接凭证</h2>
          <p>密钥输入框为空时保留数据库内的原 DPAPI 密文。</p>
          <div className="credentials-section">
            <h3>Ozon API</h3>
            {field("sellerClientId", "Seller Client ID")}
            {field("sellerApiKey", "Seller API Key", true)}
            {field("performanceClientId", "Performance Client ID")}
            {field(
              "performanceClientSecret",
              "Performance Client Secret",
              true,
            )}
          </div>
          <div className="credentials-section">
            <h3>汇率与月度盈亏参数</h3>
            <p>
              Seller 销售、广告与 Finance 原始金额均为卢布。跨境页面按“卢布 ÷
              RUB/CNY”显示人民币；本土店采购成本按“人民币 ×
              RUB/CNY”计入卢布成本。
            </p>
            {field("localRubPerCny", "本土店汇率：1 CNY = RUB")}
            {field("crossBorderRubPerCny", "跨境店汇率：1 CNY = RUB")}
            {field("localTaxRate", "税率 %")}
            {field("localPayoutFeeRate", "回款手续费 %")}
          </div>
          <div className="credentials-section">
            <h3>AI</h3>
            {field("aiBaseUrl", "API Base URL")}
            {field("aiModel", "模型")}
            {field("aiApiKey", "API Key", true)}
          </div>
          <div className="credentials-section">
            <h3>飞书</h3>
            {field("feishuBaseUrl", "开放平台地址")}
            {field("feishuAppId", "App ID")}
            {field("feishuAppSecret", "App Secret", true)}
            {field("feishuAppToken", "App Token")}
            {field("feishuProductTableId", "商品表 Table ID")}
            {field("feishuWeeklyTableId", "周报表 Table ID")}
            {field("feishuTrackingTableId", "物流表 Table ID")}
            {field("feishuSeriesTableId", "系列表 Table ID")}
            {field("feishuChatId", "群 Chat ID")}
            {field("feishuPackingFolderToken", "发货装箱单文件夹链接或 Token")}
          </div>
          <div className="credentials-save">
            <button className="dark-button" onClick={save}>
              <KeyRound size={15} />
              安全保存
            </button>
            <span>{message}</span>
          </div>
        </section>
      )}
    </>
  );
}

function InventoryChainQuantity({ label, stage, row, reload }: {
  label: string;
  stage: InventoryChainStage;
  row: InventoryRow;
  reload: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const start = () => {
    setError("");
    setDraft(String(row[stage]));
  };
  const save = async () => {
    if (saving || draft === null) return;
    const quantity = Number(draft);
    if (!/^\d+$/.test(draft) || quantity > 2147483647) {
      setError("请输入有效的非负整数。");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await saveInventoryChainQuantity(row.sku, stage, quantity);
      await reload();
      setDraft(null);
    } catch (error) {
      setError(String(error));
    } finally {
      setSaving(false);
    }
  };
  if (row.procurementLinked) {
    return <span title="由采购履约看板更新">{label} <b>{row[stage]}</b></span>;
  }
  if (draft === null) {
    return (
      <button type="button" title="双击编辑" onDoubleClick={start} onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          start();
        }
      }}>{label} <b>{row[stage]}</b></button>
    );
  }
  return (
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <input aria-label={label} autoFocus inputMode="numeric" value={draft}
        readOnly={saving} onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !saving) setDraft(null);
        }} />
      {error && <small role="alert">{error}</small>}
    </form>
  );
}
