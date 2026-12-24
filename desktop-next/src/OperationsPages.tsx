import {LocalProfitDetail} from "./LocalProfitDetail";
import { invoke as invokeMonthlyCost } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import { FinanceSettlementView } from "./FinanceSettlementView";
import "./analytics.css";
import "./listing.css";
import { displayTime } from "./time";
import { ozonClusterZh, ozonClusterIdsLabel, ozonDraftErrorLabel } from "./ozon-clusters";
import {
  officialCrossdockEstimate,
  officialLogisticsTariff,
  OZON_LOGISTICS_TARIFF_META,
} from "./ozon-tariffs";
import * as echarts from "./charts";
import {
  AlertTriangle,
  CalendarDays,
  ClipboardList,
  CheckCircle2,
  Clock3,
  Database,
  FileDown,
  MapPin,
  Megaphone,
  PackageSearch,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  TrendingUp,
  Truck,
} from "lucide-react";
import {
  addCompetitor,
  aiAnalysis,
  analyticsDetail,
  bookSupplyTimeslot,
  supplyClusterPlans,
  saveSupplyClusterPlan,
  searchSupplyDropoffs,
  createSupplyWorkflowDrafts,
  supplyWorkflowDraftStatus,
  supplyWorkflowDraftTimeslots,
  createSupplyFromWorkflowDraft,
  businessReport,
  crossBorderReport,
  calculateListingPrice,
  createListingDraft,
  saveListingDraft,
  retryListingJob,
  collectListingReference,
  listingAttributeDefinitions,
  listingDictionaryValues,
  mapListingReferenceAttributes,
  setListingAttributeValue,
  clearListingAttributeValue,
  aiFillListingRequiredAttributes,
  validateListingJob,
  openListingBrowser,
  importListingHtml,
  refreshListingCategories,
  searchListingCategories,
  competitors,
  competitorAlertSettings,
  competitorLatestRun,
  competitorCollectionProgress,
  dataCoverage,
  deleteCompetitorDemoData,
  exportDataset,
  exportOzonMonthlyReport,
  exportOzonCrossBorderReport,
  exportApiBundle,
  exportWbApiBundle,
  exportWbMonthlyReport,
  fbsOrders,
  financeBreakdown,
  importProductCostsCsv,
  importApiBundle,
  importWbApiBundle,
  listingRows,
  listingJobs,
  listingSettings,
  openListingSupplierUrl,
  missingCostRows,
  notifyShipment,
  pruneCache,
  rerunCompetitorsCollection,
  retryFailedCompetitorsCollection,
  startCompetitorsCollection,
  startCompetitorCollectionTask,
  stopCompetitorsCollection,
  stopCompetitorCollectionTask,
  setCompetitorManualMetrics,
  seedCompetitorDemoData,
  removeCompetitor,
  saveFbsThreshold,
  saveListingSettings,
  saveProductCost,
  products as loadCostProducts,
  saveCompetitorAlertSettings,
  saveWarehouseMapping,
  saveWbCost,
  saveWbSettings,
  sendFeishuWeekly,
  sendFeishuCrossBorderWeekly,
  sendWbWeekly,
  shipmentTracking,
  shipmentSkuOptions,
  saveShipmentSkuAllocations,
  shipmentSettlement,
  settleShipment,
  supplyOrders,
  supplyCargoSupplies,
  createSupplyCargoBoxes,
  supplyCargoOperationStatus,
  supplyOrderItems,
  supplyOrderItemsProgress,
  exportSupplyCargoMarks,
  downloadSupplyCargoLabels,
  stampSupplyBoxLabels,
  supplyTimeslots,
  syncFbsOrders,
  syncFeishuProducts,
  syncFeishuShipments,
  syncFinance,
  syncAllData,
  getAutoSyncState,
  saveAutoSyncSettings,
  syncAllShops,
  syncListingCosts,
  syncLogs,
  syncPerformance,
  syncSeller,
  syncWb,
  testFeishu,
  testWbFeishu,
  warehouseMappings,
  wbCosts,
  wbDaily,
  wbOrders,
  wbAds,
  wbWarehouses,
  wbStocks,
  wbFinanceSummary,
  wbSettings,
} from "./bridge";
import type {
  AnalyticsDetail,
  BusinessReport,
  CrossBorderReport,
  CompetitorAlertSettings,
  CompetitorRow,
  CompetitorRunSummary,
  CompetitorCollectionProgress,
  DataCoverageRow,
  DateRange,
  FbsOrderRow,
  FinanceBreakdownRow,
  ListingRow,
  ListingJob,
  ListingCategory,
  ListingAttributeDefinition,
  ListingDictionaryValue,
  ListingDraftInput,
  ListingPriceBreakdown,
  ListingPriceInput,
  ListingSettings,
  MissingCostRow,
  ShipmentTracking,
  ShipmentSkuAllocation,
  ShipmentSkuOption,
  ShipmentSettlementItem,
  SupplyOrder,
  SupplyCargoSupply,
  SupplyCargoBox,
  SupplyOrderItem,
  SupplyOrderItemsProgress,
  SupplyClusterPlan,
  SupplyTimeslot,
  SupplyDropoffOption,
  SupplyDraftCreated,
  SupplyDraftStatus,
  SyncLog,
  AutoSyncState,
  WarehouseMapping,
  WbCost,
  WbDaily,
  WbOrderRow,
  WbAdRow,
  WbWarehouseRow,
  WbStockRow,
  WbFinanceSummary,
  WbSettings,
} from "./types";

const money = (v: number, currency: string) =>
  `${currency === "CNY" ? "¥" : "₽"}${v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const zonedDateTime = (value: string, timeZone: string) => {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  try {
    return new Intl.DateTimeFormat("zh-CN", {
      timeZone,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(date).replaceAll("/", "-");
  } catch { return value; }
};
const zonedRange = (from: string, to: string, timeZone: string) => {
  const start = zonedDateTime(from, timeZone), end = zonedDateTime(to, timeZone);
  if (start === "—" || end === "—") return start;
  const endTime = end.includes(" ") ? end.split(" ").at(-1) : end;
  return `${start} — ${endTime}`;
};
const reportCache = new Map<string, Promise<BusinessReport>>(),
  detailCache = new Map<string, Promise<AnalyticsDetail>>();
const cachedReport = (range: DateRange) => {
  const key = `${range.from}|${range.to}`;
  if (!reportCache.has(key)) reportCache.set(key, businessReport(range));
  return reportCache.get(key)!;
};
const cachedDetail = (range: DateRange) => {
  const key = `${range.from}|${range.to}`;
  if (!detailCache.has(key)) detailCache.set(key, analyticsDetail(range));
  return detailCache.get(key)!;
};

function MissingCostEditor({
  row,
  close,
  saved,
}: {
  row: MissingCostRow;
  close: () => void;
  saved: () => void;
}) {
  const value = (v: number | null) => (v == null ? "" : String(v));
  const [form, setForm] = useState({
    unitCost: value(row.unitCost),
    firstMileCost: value(row.firstMileCost),
    lengthCm: value(row.lengthCm),
    widthCm: value(row.widthCm),
    heightCm: value(row.heightCm),
    weightKg: value(row.weightKg),
    note: row.note || "",
  });
  const [busy, setBusy] = useState(false);
  const numeric = (v: string) => (v.trim() === "" ? null : Number(v));
  const field = (key: keyof typeof form, label: string, required = false) => (
    <label>
      {label}
      {required && <b className="missing-cost">（缺失）</b>}
      <input
        type={key === "note" ? "text" : "number"}
        min={key === "note" ? undefined : "0"}
        step="any"
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
      />
    </label>
  );
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="cost-modal">
        <button className="modal-close" onClick={close}>
          ×
        </button>
        <h2>
          {row.offerId || "未命名货号"} / {row.sku}
        </h2>
        <p>{row.productName || "补充成本后，月度盈亏将自动重新核算。"}</p>
        <div className="cost-fields">
          {field("unitCost", "采购成本（CNY/件）", row.missingPurchase)}
          {field("firstMileCost", "头程成本（RUB/件）", row.missingFirstMile)}
          {field("lengthCm", "长度（cm）", row.missingDimensions)}
          {field("widthCm", "宽度（cm）", row.missingDimensions)}
          {field("heightCm", "高度（cm）", row.missingDimensions)}
          {field("weightKg", "重量（kg）", row.missingWeight)}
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
            onClick={async () => {
              const numbers = [
                form.unitCost,
                form.firstMileCost,
                form.lengthCm,
                form.widthCm,
                form.heightCm,
                form.weightKg,
              ];
              if (
                numbers.some(
                  (v) =>
                    v.trim() !== "" &&
                    (!Number.isFinite(Number(v)) || Number(v) < 0),
                )
              ) {
                window.alert("成本、尺寸和重量必须是大于或等于 0 的数字。");
                return;
              }
              setBusy(true);
              try {
                await saveProductCost({
                  sku: row.sku,
                  unitCost: numeric(form.unitCost),
                  firstMileCost: numeric(form.firstMileCost),
                  lengthCm: numeric(form.lengthCm),
                  widthCm: numeric(form.widthCm),
                  heightCm: numeric(form.heightCm),
                  weightKg: numeric(form.weightKg),
                  note: form.note,
                });
                saved();
              } catch (e) {
                window.alert(`保存失败：${String(e)}`);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "保存中…" : "保存并重新核算"}
          </button>
          <button className="outline-button" onClick={close}>
            取消
          </button>
        </div>
      </div>
    </div>
  );
}

function WbCostEditor({
  row,
  close,
  saved,
}: {
  row: WbCost;
  close: () => void;
  saved: () => Promise<void>;
}) {
  const value = (v: number | null) => (v == null ? "" : String(v));
  const [form, setForm] = useState({
    article: row.article,
    purchaseCostCny: value(row.purchaseCostCny),
    lengthCm: value(row.lengthCm),
    widthCm: value(row.widthCm),
    heightCm: value(row.heightCm),
    weightKg: value(row.weightKg),
    warehouseMode: row.warehouseMode || "auto",
  });
  const [busy, setBusy] = useState(false);
  const numeric = (v: string) => (v.trim() === "" ? null : Number(v));
  const field = (key: "purchaseCostCny" | "lengthCm" | "widthCm" | "heightCm" | "weightKg", label: string) => (
    <label>
      {label}
      <input type="number" min="0" step="any" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
    </label>
  );
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
    <div className="cost-modal">
      <button className="modal-close" onClick={close}>×</button>
      <h2>{form.article || "未命名货号"} / {row.nmId}</h2>
      <p>这里与“商品与成本”使用同一条 WB 成本记录；保存后当前盈亏表会立即重新核算。</p>
      <div className="cost-fields">
        <label className="wide">货号<input value={form.article} onChange={(e) => setForm({ ...form, article: e.target.value })} /></label>
        {field("purchaseCostCny", "采购成本（CNY/件）")}
        {field("lengthCm", "长度（cm）")}
        {field("widthCm", "宽度（cm）")}
        {field("heightCm", "高度（cm）")}
        {field("weightKg", "重量（kg）")}
        <label>仓库模式<select value={form.warehouseMode} onChange={(e) => setForm({ ...form, warehouseMode: e.target.value })}>
          <option value="auto">自动识别</option><option value="dongguan">东莞跨境</option><option value="overseas">俄罗斯海外仓</option><option value="unknown">未知</option>
        </select></label>
      </div>
      <div className="modal-actions">
        <button className="dark-button" disabled={busy} onClick={async () => {
          const numbers = [form.purchaseCostCny, form.lengthCm, form.widthCm, form.heightCm, form.weightKg];
          if (numbers.some((v) => v.trim() !== "" && (!Number.isFinite(Number(v)) || Number(v) < 0))) {
            window.alert("成本、尺寸和重量必须是大于或等于 0 的数字。"); return;
          }
          setBusy(true);
          try {
            await saveWbCost({ nmId: row.nmId, article: form.article.trim(), purchaseCostCny: numeric(form.purchaseCostCny), lengthCm: numeric(form.lengthCm), widthCm: numeric(form.widthCm), heightCm: numeric(form.heightCm), weightKg: numeric(form.weightKg), warehouseMode: form.warehouseMode });
            await saved();
          } catch (e) { window.alert(`保存失败：${String(e)}`); } finally { setBusy(false); }
        }}>{busy ? "保存中…" : "保存并重新核算"}</button>
        <button className="outline-button" onClick={close}>取消</button>
      </div>
    </div>
  </div>;
}
export const clearReportCache = () => {
  reportCache.clear();
  detailCache.clear();
};
window.addEventListener("report-settings-changed", clearReportCache);

let listingLedgerSettingsCache: Promise<ListingSettings> | null = null;
const listingLedgerRowsCache = new Map<string, Promise<ListingRow[]>>();

export function ListingLedgerPage() {
  const [form, setForm] = useState<ListingSettings>({ ledgerPath: "", ledgerShopName: "", toolExecutable: "", toolDataDir: "" });
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<ListingRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const load = async (refresh = false) => {
    setBusy(true);
    try {
      if (refresh) {
        listingLedgerSettingsCache = null;
        listingLedgerRowsCache.clear();
      }
      listingLedgerSettingsCache ||= listingSettings();
      const settings = await listingLedgerSettingsCache;
      setForm(settings);
      if (!listingLedgerRowsCache.has(query)) listingLedgerRowsCache.set(query, listingRows(query));
      setRows(await listingLedgerRowsCache.get(query)!);
      setMessage("");
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => { void load(); }, [query]);
  const save = async () => {
    setBusy(true);
    try {
      await saveListingSettings(form);
      await load(true);
      setMessage("台账路径已保存；后续切换页面将使用缓存，文件修改后后端会自动失效缓存。");
    } catch (error) { setMessage(String(error)); setBusy(false); }
  };
  const sync = async () => {
    setBusy(true);
    try {
      const count = await syncListingCosts();
      listingLedgerRowsCache.clear();
      setRows(await listingRows(query));
      setMessage(`仅更新数据库中货号相同的现有 SKU：${count} 条。未匹配货号没有生成新数据。`);
    } catch (error) { setMessage(String(error)); } finally { setBusy(false); }
  };
  return <>
    <header className="page-header"><div><span className="eyebrow">PRODUCT LEDGER</span><h1>产品台账</h1><p>只读取产品资料、采购成本和 1688 采购链接；不再执行采集、AI 填写或自动上架。</p></div></header>
    <section className="card listing-settings">
      <label>产品台账文件<input value={form.ledgerPath} onChange={(e) => setForm({ ...form, ledgerPath: e.target.value })} placeholder="产品台账.xlsx 的完整路径" /></label>
      <label>台账店铺筛选（可留空）<input value={form.ledgerShopName} onChange={(e) => setForm({ ...form, ledgerShopName: e.target.value })} placeholder="留空读取全部店铺" /></label>
      <div className="button-row"><button onClick={() => void save()} disabled={busy}>保存并读取</button><button className="outline-button" onClick={() => void load(true)} disabled={busy}>重新读取台账</button><button className="outline-button" onClick={() => void sync()} disabled={busy}>同步已匹配成本</button></div>
      {message && <p className="message">{message}</p>}
    </section>
    <div className="orders-tools"><label className="search"><Search size={16}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索货号、标题、商品 ID 或店铺" /></label><span>{busy ? "读取中…" : `${rows.length} 条台账记录`}</span></div>
    <section className="card table-card"><table><thead><tr><th>店铺 / 货号</th><th>商品信息</th><th>采购成本</th><th>重量 / 尺寸</th><th>采购链接</th><th>状态</th></tr></thead><tbody>{rows.map((row, index) => <tr key={`${row.offerId}-${index}`}><td><b>{row.shopName || "—"}</b><small>{row.offerId || "—"}</small></td><td><b>{row.productTitle || "—"}</b><small>{row.productId || "—"}</small></td><td><b>{row.unitCostCny == null ? "—" : `¥${row.unitCostCny.toFixed(2)}`}</b><small>{row.currencyCode || "CNY"}</small></td><td><b>{row.weightKg == null ? "—" : `${row.weightKg} kg`}</b><small>{[row.lengthCm,row.widthCm,row.heightCm].every((v) => v != null) ? `${row.lengthCm} × ${row.widthCm} × ${row.heightCm} cm` : "—"}</small></td><td>{row.supplierUrl ? <button className="link-button" onClick={() => void openListingSupplierUrl(row.supplierUrl)}>打开 1688</button> : "—"}</td><td><b>{row.status || "台账记录"}</b><small>{row.platform || "Ozon（旧台账）"}</small></td></tr>)}</tbody></table>{!rows.length && !busy && <div className="empty">当前台账没有符合条件的记录</div>}</section>
  </>;
}

export function ListingPage() {
  const empty: ListingSettings = {
    ledgerPath: "",
    ledgerShopName: "",
    toolExecutable: "",
    toolDataDir: "",
  };
  const [form, setForm] = useState<ListingSettings>(empty),
    [priceForm, setPriceForm] = useState<ListingPriceInput>({
      purchaseCost: 0,
      labelFee: 0,
      targetRoiPercent: 30,
      weightKg: 0,
      salesCommissionPercent: 15,
      salesCommissionDiscountPercent: 0,
      advertisingPercent: 15,
      cargoLossPercent: 10,
      minimumSalePrice: 0,
    }),
    [priceResult, setPriceResult] = useState<ListingPriceBreakdown | null>(
      null,
    ),
    [rows, setRows] = useState<ListingRow[]>([]),
    [jobs, setJobs] = useState<ListingJob[]>([]),
    [draft, setDraft] = useState<ListingDraftInput | null>(null),
    [attributesText, setAttributesText] = useState("[]"),
    [complexAttributesText, setComplexAttributesText] = useState("[]"),
    [imagesText, setImagesText] = useState(""),
    [reference, setReference] = useState(""),
    [listingMode, setListingMode] = useState<"follow" | "local">("follow"),
    [listingHtmlPath, setListingHtmlPath] = useState(""),
    [categoryQuery, setCategoryQuery] = useState(""),
    [categoryRows, setCategoryRows] = useState<ListingCategory[]>([]),
    [attributeDefinitions, setAttributeDefinitions] = useState<ListingAttributeDefinition[]>([]),
    [attributeInputs, setAttributeInputs] = useState<Record<number, string>>({}),
    [dictionaryQueries, setDictionaryQueries] = useState<Record<number, string>>({}),
    [dictionaryOptions, setDictionaryOptions] = useState<Record<number, ListingDictionaryValue[]>>({}),
    [attributeBusyId, setAttributeBusyId] = useState<number | null>(null),
    [query, setQuery] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const applyAttributePayload = (payload: Record<string, unknown>) => {
    setAttributesText(JSON.stringify(Array.isArray(payload.attributes) ? payload.attributes : [], null, 2));
    setComplexAttributesText(JSON.stringify(Array.isArray(payload.complex_attributes) ? payload.complex_attributes : [], null, 2));
  };
  const currentAttributeValues = (attributeId: number): string[] => {
    try {
      const normal = JSON.parse(attributesText) as Array<Record<string, unknown>>;
      const complex = JSON.parse(complexAttributesText) as Array<Record<string, unknown>>;
      const all = [
        ...(Array.isArray(normal) ? normal : []),
        ...(Array.isArray(complex) ? complex.flatMap((group) => Array.isArray(group.attributes) ? group.attributes as Array<Record<string, unknown>> : []) : []),
      ];
      const item = all.find((entry) => Number(entry.id) === attributeId);
      return Array.isArray(item?.values)
        ? (item.values as Array<Record<string, unknown>>).map((value) => String(value.value || value.dictionary_value_id || "")).filter(Boolean)
        : [];
    } catch {
      return [];
    }
  };
  const normalizeDictionaryValues = (raw: unknown): ListingDictionaryValue[] => {
    const root = raw as { items?: unknown; result?: unknown } | null;
    const rows = Array.isArray(raw) ? raw : Array.isArray(root?.items) ? root.items : Array.isArray(root?.result) ? root.result : [];
    return (rows as Array<Record<string, unknown>>).map((item) => ({
      id: Number(item.id || item.value_id || item.dictionary_value_id || 0),
      value: String(item.value || item.name || ""),
      info: String(item.info || item.description || ""),
    })).filter((item) => item.id > 0 && item.value);
  };
  const editJob = (job: ListingJob) => {
    const p = job.payload || {};
    const numberValue = (key: string) => Number(p[key] || 0);
    setDraft({
      id: job.id,
      offerId: String(p.offer_id || job.offerId || ""),
      title: String(p.title || job.title || ""),
      categoryId: String(p.category_id || job.categoryId || ""),
      categoryDisplay: String(p.category_display || job.categoryDisplay || ""),
      typeId: String(p.type_id || ""),
      price: String(p.price || ""),
      weight: numberValue("weight"),
      depth: numberValue("depth"),
      width: numberValue("width"),
      height: numberValue("height"),
      description: String(p.description || ""),
      images: [],
      attributes: [],
      complexAttributes: [],
    });
    setImagesText(
      Array.isArray(p.images) ? p.images.map(String).join("\n") : "",
    );
    setAttributesText(
      JSON.stringify(Array.isArray(p.attributes) ? p.attributes : [], null, 2),
    );
    setComplexAttributesText(
      JSON.stringify(
        Array.isArray(p.complex_attributes) ? p.complex_attributes : [],
        null,
        2,
      ),
    );
    const categoryId = Number(p.category_id || job.categoryId || 0);
    const typeId = Number(p.type_id || 0);
    if (categoryId > 0 && typeId > 0) {
      void listingAttributeDefinitions(categoryId, typeId)
        .then(setAttributeDefinitions)
        .catch(() => setAttributeDefinitions([]));
    } else {
      setAttributeDefinitions([]);
    }
  };
  const load = async () => {
    setBusy(true);
    setMessage("");
    try {
      const settings = await listingSettings();
      setForm(settings);
      setRows(await listingRows(query));
      setJobs(await listingJobs());
    } catch (e) {
      setMessage(String(e));
      await load();
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    void load();
  }, [query]);
  const save = async () => {
    setBusy(true);
    try {
      await saveListingSettings(form);
      setMessage("上品工具与产品台账配置已保存。");
      setRows(await listingRows(query));
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  };
  const sync = async () => {
    setBusy(true);
    try {
      const count = await syncListingCosts();
      setMessage(`成本、长宽高和重量已统一匹配到 ${count} 个 SKU。`);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">CROSS-BORDER LISTING</span>
          <h1>跨境上品</h1>
          <p>
            RFBS 上品源码工作台：产品台账、原版 ROI 核价与后续上架任务均在 ERP
            内完成
          </p>
        </div>
        <div className="competitor-actions">
          <button className="outline-button" disabled={busy} onClick={sync}>
            <RefreshCw size={15} />
            立即同步成本
          </button>
        </div>
      </header>
      <section className="card listing-config">
        <div className="card-title">参考商品与上品草稿</div>
        <div className="listing-mode-switch">
          <label><input type="radio" checked={listingMode === "follow"} onChange={() => setListingMode("follow")} /> 跟卖模式</label>
          <label><input type="radio" checked={listingMode === "local"} onChange={() => setListingMode("local")} /> 本地新品模式</label>
          <span>{listingMode === "follow" ? "读取指定 Ozon 商品作为标题、参数和图片的可核验来源。" : "不采集其他商品，使用自己准备的标题、属性和图片地址。"}</span>
        </div>
        <div className="listing-fields">
          <label>
            {listingMode === "follow" ? "Ozon 商品链接或 Артикул" : "本地新品不需要来源链接"}
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              disabled={listingMode === "local"}
              placeholder="支持链接、纯数字或 Артикул: 2379505289"
            />
          </label>
        </div>
        <button
          className="dark-button"
          disabled={busy || (listingMode === "follow" && !reference.trim())}
          onClick={async () => {
            setBusy(true);
            try {
              const id = await createListingDraft(reference, listingMode);
              setMessage(
                listingMode === "follow"
                  ? `已创建跟卖草稿 #${id}，货号已自动生成，下一阶段将采集参考商品。`
                  : `已创建本地新品草稿 #${id}，货号已自动生成；请填写标题、图片、类目和属性。`,
              );
              setReference("");
              setJobs(await listingJobs());
            } catch (e) {
              setMessage(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Plus size={15} />
          创建本地草稿
        </button>
        {!!jobs.length && (
          <div className="table-card">
            <table>
              <thead>
                <tr>
                  <th>任务</th>
                  <th>Артикул / 货号</th>
                  <th>类目</th>
                  <th>阶段 / 状态</th>
                  <th>更新时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {jobs.slice(0, 10).map((job) => (
                  <tr key={job.id}>
                    <td>#{job.id}</td>
                    <td>
                      <b>{job.article || (job.payload?.listing_mode === "local" ? "本地新品" : "待采集")}</b>
                      <small>{job.offerId || job.sourceUrl}</small>
                    </td>
                    <td>
                      {job.categoryDisplay || "待匹配"}
                      <small>{job.categoryId}</small>
                    </td>
                    <td>
                      {
                        ["待采集", "参考信息", "类目完成", "属性完成"][
                          Math.min(job.stage, 3)
                        ]
                      }{" "}
                      / {job.status}
                      <small>{job.error}</small>
                    </td>
                    <td>{displayTime(job.updatedAt)}</td>
                    <td>
                      <button
                        className="outline-button"
                        onClick={() => editJob(job)}
                      >
                        编辑
                      </button>
                      <button
                        className="outline-button"
                        disabled={busy || job.status === "collecting" || job.payload?.listing_mode === "local"}
                        onClick={async () => {
                          setBusy(true);
                          setMessage(`正在后台采集任务 #${job.id}…`);
                          try {
                            await collectListingReference(job.id);
                            setMessage(
                              `任务 #${job.id} 已采集标题、描述、图片和页面属性。`,
                            );
                          } catch (e) {
                            setMessage(String(e));
                          } finally {
                            const next = await listingJobs();
                            setJobs(next);
                            const current = next.find((v) => v.id === job.id);
                            if (current && draft?.id === job.id)
                              editJob(current);
                            setBusy(false);
                          }
                        }}
                      >
                        采集
                      </button>
                      {job.error && (
                        <button
                          className="outline-button"
                          onClick={async () => {
                            await retryListingJob(job.id);
                            setJobs(await listingJobs());
                          }}
                        >
                          重试
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {draft && (
          <div className="listing-draft-editor">
            <div className="card-title">编辑草稿 #{draft.id}</div>
            <div className="migration-note" hidden={jobs.find((job) => job.id === draft.id)?.payload?.listing_mode === "local"}>
              <AlertTriangle />
              <div>
                <h3>浏览器验证采集</h3>
                <p>
                  直连遇到重定向或验证时，打开浏览器完成验证，等待标题和图库显示完整，然后按
                  Ctrl+S 保存“网页，仅 HTML”。应用只读取你选择的 HTML，不读取
                  Cookie 或浏览器登录信息。
                </p>
                <div className="listing-fields">
                  <label>
                    验证后 HTML 完整路径
                    <input
                      value={listingHtmlPath}
                      onChange={(e) => setListingHtmlPath(e.target.value)}
                      placeholder="例如 D:\\下载\\Ozon商品.html"
                    />
                  </label>
                </div>
                <div className="competitor-actions">
                  <button
                    className="outline-button"
                    onClick={async () => {
                      try {
                        await openListingBrowser(draft.id);
                        setMessage(
                          "已打开商品页；完成验证并等待图库加载后，请保存 HTML。",
                        );
                      } catch (e) {
                        setMessage(String(e));
                      }
                    }}
                  >
                    打开 Edge/浏览器
                  </button>
                  <button
                    className="dark-button"
                    disabled={busy || !listingHtmlPath.trim()}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const count = await importListingHtml(
                          draft.id,
                          listingHtmlPath,
                        );
                        const next = await listingJobs();
                        setJobs(next);
                        const current = next.find((v) => v.id === draft.id);
                        if (current) editJob(current);
                        setMessage(
                          `验证页采集成功：已保存标题、描述、参数和 ${count} 张商品图片。`,
                        );
                        setListingHtmlPath("");
                      } catch (e) {
                        setMessage(String(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    导入验证页并继续
                  </button>
                </div>
              </div>
            </div>
            <div className="listing-fields">
              <label>
                实时类目搜索
                <input
                  value={categoryQuery}
                  onChange={async (e) => {
                    const value = e.target.value;
                    setCategoryQuery(value);
                    try {
                      setCategoryRows(await searchListingCategories(value, 60));
                    } catch (error) {
                      setCategoryRows([]);
                      if (value.trim()) setMessage(String(error));
                    }
                  }}
                  placeholder="输入中文或俄文商品类型"
                />
              </label>
              <div className="competitor-actions">
                <button
                  className="outline-button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const count = await refreshListingCategories();
                      setCategoryRows(
                        await searchListingCategories(
                          categoryQuery || draft.title,
                          60,
                        ),
                      );
                      setMessage(`已缓存 ${count} 个 Ozon 实时末级类目。`);
                    } catch (e) {
                      setMessage(String(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <RefreshCw size={14} />
                  刷新 Ozon 类目
                </button>
              </div>
            </div>
            {!!categoryRows.length && (
              <div className="table-card">
                <table>
                  <thead>
                    <tr>
                      <th>候选类目</th>
                      <th>类目 ID</th>
                      <th>type ID</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {categoryRows.slice(0, 20).map((row) => (
                      <tr key={`${row.descriptionCategoryId}-${row.typeId}`}>
                        <td>{row.display}</td>
                        <td>{row.descriptionCategoryId}</td>
                        <td>{row.typeId}</td>
                        <td>
                          <button
                            className="outline-button"
                            onClick={() => {
                              setDraft({
                                ...draft,
                                categoryId: String(row.descriptionCategoryId),
                                categoryDisplay: row.display,
                                typeId: String(row.typeId),
                              });
                              setCategoryRows([]);
                              setMessage(`已选择实时类目：${row.display}`);
                              void listingAttributeDefinitions(
                                row.descriptionCategoryId,
                                row.typeId,
                              )
                                .then(setAttributeDefinitions)
                                .catch((error) => setMessage(String(error)));
                            }}
                          >
                            选择
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="listing-fields">
              {(
                [
                  ["offerId", "货号 offer_id"],
                  ["title", "俄文标题"],
                  ["categoryId", "description_category_id"],
                  ["categoryDisplay", "类目路径"],
                  ["typeId", "type_id"],
                  ["price", "跨境售价 CNY"],
                ] as Array<[keyof ListingDraftInput, string]>
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    value={String(draft[key])}
                    readOnly={key === "offerId"}
                    onChange={(e) =>
                      setDraft({ ...draft, [key]: e.target.value })
                    }
                  />
                </label>
              ))}
              {(
                [
                  ["weight", "重量 g"],
                  ["depth", "深度 mm"],
                  ["width", "宽度 mm"],
                  ["height", "高度 mm"],
                ] as Array<[keyof ListingDraftInput, string]>
              ).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <input
                    type="number"
                    min="0"
                    value={Number(draft[key])}
                    onChange={(e) =>
                      setDraft({ ...draft, [key]: Number(e.target.value) })
                    }
                  />
                </label>
              ))}
            </div>
            <div className="migration-note">
              <AlertTriangle />
              <div>
                <h3>Ozon 实时属性定义</h3>
                <p>
                  已加载 {attributeDefinitions.length} 项；其中必填 {attributeDefinitions.filter((v) => v.isRequired).length} 项、字典属性 {attributeDefinitions.filter((v) => v.dictionaryId > 0).length} 项。参考页只会自动映射标准化后完全同名的自由文本属性，字典值不会猜测。
                </p>
                <div className="competitor-actions">
                  <button
                    className="outline-button"
                    disabled={busy || !draft.categoryId || !draft.typeId}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const count = await mapListingReferenceAttributes(draft.id);
                        const next = await listingJobs();
                        setJobs(next);
                        const current = next.find((v) => v.id === draft.id);
                        if (current) editJob(current);
                        setMessage(`已从参考页保守匹配 ${count} 个同名自由文本属性。`);
                      } catch (e) {
                        setMessage(String(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    从参考页匹配属性
                  </button>
                  <button
                    className="dark-button"
                    disabled={busy || !draft.categoryId || !draft.typeId}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const result = await validateListingJob(draft.id);
                        setMessage(result.valid ? "提交前校验通过。" : `尚不能提交：${result.issues.join("；")}。缺少必填：${result.missingRequired.join("、") || "无"}`);
                      } catch (e) {
                        setMessage(String(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    提交前校验
                  </button>
                  <button
                    className="dark-button"
                    disabled={busy || !draft.categoryId || !draft.typeId}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await saveListingDraft({
                          ...draft,
                          images: imagesText.split(/\r?\n/).map((v) => v.trim()).filter(Boolean),
                          attributes: JSON.parse(attributesText),
                          complexAttributes: JSON.parse(complexAttributesText),
                        });
                        const result = await aiFillListingRequiredAttributes(draft.id);
                        const next = await listingJobs();
                        setJobs(next);
                        const current = next.find((v) => v.id === draft.id);
                        if (current) editJob(current);
                        setMessage(`AI 已填写 ${result.filled} 个有证据的必填属性（自由文本 ${result.freeTextFilled}、官方字典 ${result.dictionaryFilled}）；仍缺：${result.missingRequired.join("、") || "无"}。`);
                      } catch (e) {
                        setMessage(String(e));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    AI 填写必填属性
                  </button>
                </div>
              </div>
            </div>
            {!!attributeDefinitions.length && (
              <div className="table-card listing-attributes-table">
                <table>
                  <thead><tr><th>属性</th><th>要求</th><th>当前值</th><th>编辑属性值</th></tr></thead>
                  <tbody>{attributeDefinitions.map((row) => {
                    const currentValues = currentAttributeValues(row.id);
                    const missing = row.isRequired && !currentValues.length;
                    return (
                      <tr key={row.id} className={missing ? "listing-attribute-missing" : ""}>
                        <td>
                          <b>{row.name}</b><small>ID {row.id} · {row.groupName || (row.attributeComplexId > 0 ? `组合 ${row.attributeComplexId}` : "普通")}</small>
                          {!!row.description && <small>{row.description}</small>}
                        </td>
                        <td>{row.isRequired ? "必填" : "选填"}{row.isCollection ? " · 多值" : ""}</td>
                        <td>{currentValues.length ? currentValues.join("；") : <span className="missing-cost">未填写</span>}</td>
                        <td>
                          {row.dictionaryId > 0 ? (
                            <div className="listing-attribute-editor">
                              <div className="listing-attribute-search">
                                <input
                                  value={dictionaryQueries[row.id] || ""}
                                  onChange={(e) => setDictionaryQueries({ ...dictionaryQueries, [row.id]: e.target.value })}
                                  placeholder="搜索 Ozon 官方字典值"
                                />
                                <button className="outline-button" disabled={attributeBusyId === row.id} onClick={async () => {
                                  setAttributeBusyId(row.id);
                                  try {
                                    const raw = await listingDictionaryValues(Number(draft.categoryId), Number(draft.typeId), row.id, dictionaryQueries[row.id] || "");
                                    const values = normalizeDictionaryValues(raw);
                                    setDictionaryOptions({ ...dictionaryOptions, [row.id]: values });
                                    setMessage(values.length ? `属性“${row.name}”已加载 ${values.length} 个官方字典值。` : `属性“${row.name}”没有匹配的字典值。`);
                                  } catch (e) { setMessage(String(e)); }
                                  finally { setAttributeBusyId(null); }
                                }}>搜索</button>
                              </div>
                              {!!dictionaryOptions[row.id]?.length && (
                                <select value="" onChange={async (e) => {
                                  const option = dictionaryOptions[row.id].find((item) => item.id === Number(e.target.value));
                                  if (!option) return;
                                  setAttributeBusyId(row.id);
                                  try {
                                    const payload = await setListingAttributeValue({ id: draft.id, attributeId: row.id, attributeComplexId: row.attributeComplexId, attributeName: row.name, isCollection: row.isCollection, dictionaryValueId: option.id, value: option.value });
                                    applyAttributePayload(payload);
                                    setMessage(`已采用 Ozon 字典值：${row.name} = ${option.value}`);
                                  } catch (error) { setMessage(String(error)); }
                                  finally { setAttributeBusyId(null); }
                                }}>
                                  <option value="">选择并采用字典值…</option>
                                  {dictionaryOptions[row.id].map((item) => <option key={item.id} value={item.id}>{item.value}{item.info ? ` — ${item.info}` : ""}</option>)}
                                </select>
                              )}
                            </div>
                          ) : (
                            <div className="listing-attribute-editor">
                              <input value={attributeInputs[row.id] || ""} onChange={(e) => setAttributeInputs({ ...attributeInputs, [row.id]: e.target.value })} placeholder="填写俄文属性值" />
                              <button className="outline-button" disabled={attributeBusyId === row.id || !(attributeInputs[row.id] || "").trim()} onClick={async () => {
                                setAttributeBusyId(row.id);
                                try {
                                  const payload = await setListingAttributeValue({ id: draft.id, attributeId: row.id, attributeComplexId: row.attributeComplexId, attributeName: row.name, isCollection: row.isCollection, dictionaryValueId: 0, value: attributeInputs[row.id] || "" });
                                  applyAttributePayload(payload);
                                  setAttributeInputs({ ...attributeInputs, [row.id]: "" });
                                  setMessage(`已保存属性：${row.name}`);
                                } catch (e) { setMessage(String(e)); }
                                finally { setAttributeBusyId(null); }
                              }}>保存</button>
                            </div>
                          )}
                          {!!currentValues.length && <button className="listing-clear-attribute" disabled={attributeBusyId === row.id} onClick={async () => {
                            setAttributeBusyId(row.id);
                            try {
                              const payload = await clearListingAttributeValue(draft.id, row.id);
                              applyAttributePayload(payload);
                              setMessage(`已清除属性：${row.name}`);
                            } catch (e) { setMessage(String(e)); }
                            finally { setAttributeBusyId(null); }
                          }}>清除当前值</button>}
                        </td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )}
            <label>
              俄文描述
              <textarea
                value={draft.description}
                onChange={(e) =>
                  setDraft({ ...draft, description: e.target.value })
                }
              />
            </label>
            <label>
              图片地址（每行一个）
              <textarea
                value={imagesText}
                onChange={(e) => setImagesText(e.target.value)}
              />
            </label>
            <details className="listing-advanced-json">
              <summary>高级：查看/手动编辑 Ozon 属性 JSON</summary>
              <div className="listing-fields">
              <label>
                attributes JSON
                <textarea
                  value={attributesText}
                  onChange={(e) => setAttributesText(e.target.value)}
                />
              </label>
              <label>
                complex_attributes JSON
                <textarea
                  value={complexAttributesText}
                  onChange={(e) => setComplexAttributesText(e.target.value)}
                />
              </label>
              </div>
            </details>
            <div className="competitor-actions">
              <button
                className="dark-button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const attributes = JSON.parse(attributesText),
                      complexAttributes = JSON.parse(complexAttributesText);
                    const stage = await saveListingDraft({
                      ...draft,
                      images: imagesText
                        .split(/\r?\n/)
                        .map((v) => v.trim())
                        .filter(Boolean),
                      attributes,
                      complexAttributes,
                    });
                    setMessage(`草稿 #${draft.id} 已保存，当前阶段 ${stage}。`);
                    const next = await listingJobs();
                    setJobs(next);
                    const current = next.find((v) => v.id === draft.id);
                    if (current) editJob(current);
                  } catch (e) {
                    setMessage(`保存失败：${String(e)}`);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Save size={14} />
                保存并校验阶段
              </button>
              <button className="outline-button" onClick={() => setDraft(null)}>
                关闭
              </button>
            </div>
          </div>
        )}
      </section>
      <section className="card listing-config">
        <div className="card-title">台账配置</div>
        <div className="listing-fields">
          <label>
            产品台账.xlsx
            <input
              value={form.ledgerPath}
              onChange={(e) => setForm({ ...form, ledgerPath: e.target.value })}
              placeholder="完整文件路径"
            />
          </label>
          <label>
            台账内上品店铺
            <input
              value={form.ledgerShopName}
              onChange={(e) =>
                setForm({ ...form, ledgerShopName: e.target.value })
              }
              placeholder="必须指定，避免店铺成本混合"
            />
          </label>
        </div>
        <button className="outline-button" onClick={save} disabled={busy}>
          <Save size={14} />
          保存配置并读取
        </button>
        {message && <p className="listing-message">{message}</p>}
      </section>
      <section className="card listing-config">
        <div className="card-title">RFBS 原版 ROI 核价</div>
        <div className="listing-fields">
          {(
            [
              ["purchaseCost", "采购成本 CNY"],
              ["labelFee", "贴单费 CNY"],
              ["weightKg", "实际重量 kg"],
              ["targetRoiPercent", "目标 ROI %"],
              ["salesCommissionPercent", "销售佣金 %"],
              ["salesCommissionDiscountPercent", "佣金减免 %"],
              ["advertisingPercent", "广告费率 %"],
              ["cargoLossPercent", "货损率 %"],
              ["minimumSalePrice", "最低售价 CNY"],
            ] as Array<[keyof ListingPriceInput, string]>
          ).map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                step="0.01"
                value={priceForm[key]}
                onChange={(e) =>
                  setPriceForm({ ...priceForm, [key]: Number(e.target.value) })
                }
              />
            </label>
          ))}
        </div>
        <button
          className="dark-button"
          disabled={busy}
          onClick={async () => {
            try {
              setPriceResult(await calculateListingPrice(priceForm));
              setMessage(
                "已按 RFBS 源码中的分段运费、2% 物流佣金、广告费和货损公式完成核价。",
              );
            } catch (e) {
              setMessage(String(e));
            }
          }}
        >
          <PackageSearch size={15} />
          计算建议售价
        </button>
        {priceResult && (
          <div className="report-hero listing-price-result">
            <div>
              <span>建议售价</span>
              <strong>¥{priceResult.price.toFixed(2)}</strong>
            </div>
            <div>
              <span>分段运费</span>
              <strong>¥{priceResult.shipping.toFixed(2)}</strong>
            </div>
            <div>
              <span>预计利润</span>
              <strong>¥{priceResult.profit.toFixed(2)}</strong>
            </div>
            <div>
              <span>实际 ROI</span>
              <strong>{priceResult.roiPercent.toFixed(2)}%</strong>
            </div>
          </div>
        )}
      </section>
      <div className="orders-tools listing-tools">
        <label className="search">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索店铺、货号或商品 ID"
          />
        </label>
        <span>当前显示 {rows.length} 条</span>
      </div>
      <section className="card table-card">
        <table>
          <thead>
            <tr>
              <th>上品店铺 / 平台</th>
              <th>货号</th>
              <th>Ozon 商品 ID</th>
              <th>采购成本</th>
              <th>包装重量</th>
              <th>包装长×宽×高</th>
              <th>模式 / 核价</th>
              <th>售价 / 利润</th>
              <th>类目 / 导入任务</th>
              <th>状态 / 更新时间</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={`${row.offerId}-${i}`}>
                <td>
                  <b>{row.shopName}</b>
                  <small>{row.platform || "Ozon"}</small>
                </td>
                <td>
                  <b>{row.offerId}</b>
                </td>
                <td>{row.productId || "—"}</td>
                <td>
                  {row.unitCostCny == null
                    ? "—"
                    : `¥${row.unitCostCny.toFixed(2)}`}
                </td>
                <td>
                  {row.weightKg == null ? "—" : `${row.weightKg.toFixed(3)} kg`}
                </td>
                <td>
                  {[row.lengthCm, row.widthCm, row.heightCm].some(
                    (x) => x == null,
                  )
                    ? "—"
                    : `${row.lengthCm} × ${row.widthCm} × ${row.heightCm} cm`}
                </td>
                <td>
                  {row.listingMode || "—"}
                  <small>{row.pricingMode || "—"}</small>
                </td>
                <td>
                  {row.price == null ? "—" : row.price.toFixed(2)}
                  <small>
                    {row.profit == null
                      ? "—"
                      : `利润 ${row.profit.toFixed(2)} · ROI ${row.roiPercent?.toFixed(1) ?? "—"}%`}
                  </small>
                </td>
                <td>
                  {row.category || "—"}
                  <small>{row.importTaskId || "—"}</small>
                </td>
                <td>
                  <b>{row.status || "—"}</b>
                  <small>{displayTime(row.updatedAt)}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && !busy && (
          <div className="empty">
            配置产品台账路径和上品店铺后显示真实台账记录。
          </div>
        )}
      </section>
    </>
  );
}

export function FbsPage({ currency }: { currency: string }) {
  const [tab, setTab] = useState<"orders" | "mapping">("orders"),
    [rows, setRows] = useState<FbsOrderRow[]>([]),
    [mappings, setMappings] = useState<WarehouseMapping[]>([]),
    [query, setQuery] = useState(""),
    [hours, setHours] = useState(24),
    [warning, setWarning] = useState(4),
    [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true);
    try {
      setRows(await fbsOrders(query));
      setMappings(await warehouseMappings());
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, [query]);
  const overdue = rows.filter((x) => x.alertLevel === "overdue").length,
    due = rows.filter((x) => x.alertLevel === "warning").length,
    pending = rows.filter((x) => x.alertLevel === "pending").length;
  const saveThreshold = async () => {
    await saveFbsThreshold(hours, warning);
    await load();
  };
  const syncApi = async () => {
    setLoading(true);
    try {
      const to = new Date(),
        from = new Date();
      from.setDate(to.getDate() - 29);
      await syncFbsOrders({
        from: from.toISOString().slice(0, 10),
        to: to.toISOString().slice(0, 10),
      });
      await load();
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">FBS ORDER CONTROL</span>
          <h1>FBS 订单管理</h1>
          <p>独立获取和管理 FBS 订单、发货时效、超时预警与基础配送费估算</p>
        </div>
        <button className="dark-button" onClick={syncApi}>
          <Truck size={16} />
          {loading ? "同步中" : "从 Ozon 同步 FBS"}
        </button>
      </header>
      <div className="mini-stats">
        <div className={overdue ? "warn" : ""}>
          <AlertTriangle />
          <span>
            已经超时<strong>{overdue}</strong>
          </span>
        </div>
        <div className={due ? "warn" : ""}>
          <Clock3 />
          <span>
            即将到期<strong>{due}</strong>
          </span>
        </div>
        <div>
          <Truck />
          <span>
            待发货<strong>{pending}</strong>
          </span>
        </div>
        <div>
          <CheckCircle2 />
          <span>
            已进入发货<strong>{rows.length - overdue - due - pending}</strong>
          </span>
        </div>
      </div>
      <div className="fbs-controls">
        <div className="tabs">
          <button
            className={tab === "orders" ? "selected" : ""}
            onClick={() => setTab("orders")}
          >
            FBS 订单
          </button>
          <button
            className={tab === "mapping" ? "selected" : ""}
            onClick={() => setTab("mapping")}
          >
            仓库集群映射
          </button>
        </div>
        <div className="thresholds">
          <label>
            发货时效
            <input
              type="number"
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
            />
            小时
          </label>
          <label>
            提前预警
            <input
              type="number"
              value={warning}
              onChange={(e) => setWarning(Number(e.target.value))}
            />
            小时
          </label>
          <button className="outline-button" onClick={saveThreshold}>
            <Save size={14} />
            保存阈值
          </button>
        </div>
        <label className="search">
          <Search size={15} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="订单、货号或 SKU"
          />
        </label>
      </div>
      {tab === "orders" ? (
        <section className="card table-card">
          <table>
            <thead>
              <tr>
                <th>订单 / 货号</th>
                <th>货号 / SKU</th>
                <th>下单时间</th>
                <th>状态</th>
                <th>发货截止</th>
                <th>运输 / 配送</th>
                <th>预估基础配送</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={`${row.postingNumber}-${i}`}>
                  <td>
                    <b>{row.postingNumber}</b>
                    <small>{row.offerId || row.sku}</small>
                  </td>
                  <td>
                    <b className="product">{row.offerId || "—"}</b>
                    <small>{row.sku}</small>
                  </td>
                  <td>{row.orderedAt}</td>
                  <td>
                    <span className={`alert-tag ${row.alertLevel}`}>
                      {row.alertLevel === "overdue"
                        ? "已超时"
                        : row.alertLevel === "warning"
                          ? "即将到期"
                          : row.alertLevel === "pending"
                            ? "待发货"
                            : "已发货"}
                    </span>
                    <small>{row.status}</small>
                  </td>
                  <td>{row.deadline || "—"}</td>
                  <td>
                    <b>{row.origin || "—"}</b>
                    <small>{row.destination || "—"}</small>
                  </td>
                  <td>
                    <b>
                      {row.estimatedDelivery == null
                        ? "—"
                        : money(row.estimatedDelivery, currency)}
                    </b>
                    <small>{row.estimateBasis}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && (
            <div className="empty">
              当前店铺尚无 FBS 缓存订单；同步 FBS 后会自动显示。
            </div>
          )}
        </section>
      ) : (
        <MappingTable rows={mappings} reload={load} />
      )}
    </>
  );
}

function MappingTable({
  rows,
  reload,
}: {
  rows: WarehouseMapping[];
  reload: () => void;
}) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const save = async (row: WarehouseMapping) => {
    await saveWarehouseMapping(
      row.warehouseName,
      draft[row.warehouseName] ?? row.clusterName,
    );
    await reload();
  };
  return (
    <section className="card mapping-panel">
      <div className="mapping-intro">
        <MapPin />
        <div>
          <h3>仓库所属集群</h3>
          <p>
            把未标注集群的仓库映射到配送表集群。订单会优先精确计算；没有直接线路时按历史订单集群权重估算。
          </p>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>仓库 / 地址</th>
            <th>历史订单数</th>
            <th>所属配送集群</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.warehouseName}>
              <td>
                <b>{row.warehouseName}</b>
              </td>
              <td>{row.orderCount}</td>
              <td>
                <input
                  className="mapping-input"
                  value={draft[row.warehouseName] ?? row.clusterName}
                  onChange={(e) =>
                    setDraft({ ...draft, [row.warehouseName]: e.target.value })
                  }
                  placeholder="输入配送表中的集群名称"
                />
              </td>
              <td>
                <button className="outline-button" onClick={() => save(row)}>
                  <Save size={14} />
                  保存
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <div className="empty">订单缓存中没有可映射的仓库。</div>
      )}
    </section>
  );
}

export function CompetitorsPage() {
  const [rows, setRows] = useState<CompetitorRow[]>([]),
    [url, setUrl] = useState(""),
    [selected, setSelected] = useState<number[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [manualSales, setManualSales] = useState<
      Record<number, { daily: string; weekly: string; monthly: string }>
    >({}),
    [latestRun, setLatestRun] = useState<CompetitorRunSummary | null>(null),
    [alertSettings, setAlertSettings] =
      useState<CompetitorAlertSettings | null>(null),
    [savingAlerts, setSavingAlerts] = useState(false),
    [salesPeriod, setSalesPeriod] = useState<"daily" | "weekly" | "monthly">("daily"),
    [collection, setCollection] = useState<CompetitorCollectionProgress | null>(
      null,
    );
  const collectionWasRunning = useRef(false);
  const load = async () => {
    const [data, run, settings] = await Promise.all([
      competitors(),
      competitorLatestRun(),
      competitorAlertSettings(),
    ]);
    setRows(data);
    setLatestRun(run);
    setAlertSettings(settings);
    setSelected((old) => (old.length ? old : data.map((x) => x.id)));
  };
  useEffect(() => {
    void load().catch((e) => setError(`无法读取竞品任务：${String(e)}`));
  }, []);
  useEffect(() => {
    const poll = async () => {
      try {
        const next = await competitorCollectionProgress();
        setCollection(next);
        if (collectionWasRunning.current && !next.running) await load();
        collectionWasRunning.current = next.running;
      } catch (e) {
        setError(`无法读取采集进度：${String(e)}`);
      }
    };
    void poll();
    const timer = window.setInterval(poll, 700);
    return () => window.clearInterval(timer);
  }, []);
  const add = async () => {
    setBusy(true);
    setError("");
    try {
      await addCompetitor(url);
      setUrl("");
      await load();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const startOne = async (id: number) => {
    setError("");
    try {
      await startCompetitorCollectionTask(id);
      setCollection(await competitorCollectionProgress());
    } catch (e) {
      setError(String(e));
    }
  };
  const refreshAll = async () => {
    if (!rows.length) return;
    setError("");
    try {
      await startCompetitorsCollection();
      setCollection(await competitorCollectionProgress());
    } catch (e) {
      setError(String(e));
    }
  };
  const rerunBatch = async (failedOnly = false) => {
    setError("");
    try {
      if (failedOnly) await retryFailedCompetitorsCollection();
      else await rerunCompetitorsCollection();
      setCollection(await competitorCollectionProgress());
    } catch (e) {
      setError(String(e));
    }
  };
  useEffect(() => {
    const el = document.getElementById("competitor-chart");
    if (!el) return;
    const chart = echarts.init(el);
    const chosen = rows.filter((x) => selected.includes(x.id));
    const dates = [
      ...new Set(
        chosen.flatMap((x) =>
          x.snapshots.map((s) => s.capturedAt.slice(0, 10)),
        ),
      ),
    ].sort();
    const periodDays = salesPeriod === "daily" ? 1 : salesPeriod === "weekly" ? 7 : 30;
    const periodLabel = salesPeriod === "daily" ? "日销量" : salesPeriod === "weekly" ? "周销量" : "月销量";
    const periodSales = (row: CompetitorRow, date: string) => {
      const end = new Date(`${date}T23:59:59`);
      const cutoff = new Date(end);
      cutoff.setDate(cutoff.getDate() - periodDays);
      const points = row.snapshots
        .filter((snapshot) => snapshot.salesTotal != null)
        .map((snapshot) => ({ at: new Date(snapshot.capturedAt.replace(" ", "T")), value: snapshot.salesTotal! }))
        .sort((a, b) => a.at.getTime() - b.at.getTime());
      const current = points.filter((point) => point.at <= end).at(-1);
      const previous = points.filter((point) => point.at <= cutoff).at(-1);
      return current && previous ? Math.max(0, current.value - previous.value) : null;
    };
    chart.setOption({
      tooltip: { trigger: "axis" },
      legend: { top: 0 },
      grid: { left: 45, right: 25, top: 42, bottom: 35 },
      xAxis: { type: "category", data: dates },
      yAxis: [
        { type: "value", name: "价格 ₽" },
        { type: "value", name: periodLabel },
      ],
      series: chosen.flatMap((row) => [
        {
          name: `${row.name || row.productCode} 价格`,
          type: "line",
          smooth: true,
          data: dates.map(
            (d) =>
              row.snapshots.filter((s) => s.capturedAt.startsWith(d)).at(-1)
                ?.price ?? null,
          ),
        },
        {
          name: `${row.name || row.productCode} ${periodLabel}`,
          type: "line",
          smooth: true,
          yAxisIndex: 1,
          lineStyle: { type: "dashed" },
          data: dates.map((d) => periodSales(row, d)),
        },
      ]),
    });
    const resize = () => chart.resize();
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      chart.dispose();
    };
  }, [rows, selected, salesPeriod]);
  const pricedRows = rows
    .filter((row) => row.latestPrice != null)
    .sort((a, b) => (a.latestPrice ?? 0) - (b.latestPrice ?? 0));
  const priceTiers = pricedRows.map((row, index) => ({
    ...row,
    tier:
      index < pricedRows.length / 3
        ? "低价带"
        : index < (pricedRows.length * 2) / 3
          ? "中价带"
          : "高价带",
  }));
  const priceGaps = pricedRows.slice(1).map((row, index) => ({
    lower: pricedRows[index],
    upper: row,
    gap: (row.latestPrice ?? 0) - (pricedRows[index].latestPrice ?? 0),
  }));
  const largestPriceGap = priceGaps.sort((a, b) => b.gap - a.gap)[0];
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">COMPETITOR INTELLIGENCE</span>
          <h1>竞品跟踪</h1>
          <p>采集并展示竞品主图；售价和公开销量仅作为可选辅助信息</p>
        </div>
      </header>
      <div className="competitor-add">
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="粘贴 Ozon 竞品商品完整链接"
        />
        <button className="dark-button" disabled={busy || !url} onClick={add}>
          <Plus size={16} />
          添加采集任务
        </button>
      </div>
      {error && (
        <div className="error-banner">
          <AlertTriangle />
          {error}
        </div>
      )}
      <section className="card migration-note">
        <RefreshCw />
        <div>
          <h3>按任务手动采集</h3>
          <p>
            添加任务只保存竞品链接，不会立即采集。点击每张竞品卡片的“开始采集”后，软件采集商品身份和主图；直连缺少主图时才会打开专用
            Edge/Chrome。如页面要求验证，只需在弹出窗口完成验证，之后会自动校验商品、读取数据并入库，无需保存或导入
            HTML。
          </p>
        </div>
      </section>
      {latestRun && (
        <section className="card competitor-run-summary">
          <div>
            <b>最近采集批次</b>
            <small>
              {displayTime(latestRun.startedAt)} · {latestRun.runId}
            </small>
          </div>
          <span className="badge blue">
            完成 {latestRun.completed}/{latestRun.requested}
          </span>
          <span className="badge green">成功 {latestRun.ok}</span>
          <span className="badge orange">不完整 {latestRun.incomplete}</span>
          <span className="badge red">受阻 {latestRun.blocked}</span>
          <span>
            结构变化 {latestRun.changedLayout} · 不可访问{" "}
            {latestRun.inaccessible} · 待核验 {latestRun.ambiguousMatch}
          </span>
          <div className="competitor-rerun-actions">
            <button
              className="outline-button"
              disabled={collection?.running}
              onClick={() => void rerunBatch(false)}
            >
              <RefreshCw size={14} />
              重新运行本批次
            </button>
            <button
              className="outline-button"
              disabled={
                collection?.running ||
                latestRun.blocked +
                  latestRun.changedLayout +
                  latestRun.inaccessible +
                  latestRun.ambiguousMatch +
                  latestRun.incomplete ===
                  0
              }
              onClick={() => void rerunBatch(true)}
            >
              仅重试失败任务
            </button>
          </div>
        </section>
      )}
      {collection && (collection.running || collection.total > 0) && (
        <section className="card competitor-progress-card">
          <div className="competitor-progress-head">
            <div>
              <b>{collection.running ? "正在采集竞品" : "最近采集进度"}</b>
              <small>{collection.message}</small>
            </div>
            <div className="competitor-progress-counts">
              <span>
                任务 {collection.completed}/{collection.total}
              </span>
              <span className="badge green">成功 {collection.succeeded}</span>
              <span className="badge red">失败 {collection.failed}</span>
              {collection.currentCode && (
                <span>当前 {collection.currentCode}</span>
              )}
            </div>
          </div>
          <progress
            max={Math.max(1, collection.total)}
            value={collection.completed}
          />
          {collection.running && (
            <button
              className="stop-collection-button"
              disabled={collection.stopRequested}
              onClick={async () => {
                await stopCompetitorsCollection();
                setCollection(await competitorCollectionProgress());
              }}
            >
              {collection.stopRequested ? "正在停止" : "停止采集"}
            </button>
          )}
          <div className="competitor-task-board">
            <div className="competitor-task-board-title">
              <div>
                <b>采集任务明细</b>
                <small>
                  每个竞品独立排队、采集和停止；停止一个任务不会影响其他任务
                </small>
              </div>
              <span>{collection.tasks?.length ?? 0} 个任务</span>
            </div>
            <div className="competitor-task-list">
              {(collection.tasks ?? []).map((task, index) => {
                const canStop = ["queued", "running", "stopping"].includes(
                  task.status,
                );
                const statusText: Record<string, string> = {
                  queued: "等待中",
                  running: "采集中",
                  stopping: "停止中",
                  stopped: "已停止",
                  success: "成功",
                  incomplete: "不完整",
                  failed: "失败",
                };
                return (
                  <div
                    className={`competitor-task-row task-${task.status}`}
                    key={task.id}
                  >
                    <span className="competitor-task-index">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="competitor-task-identity">
                      <b>{task.productCode || `任务 ${task.id}`}</b>
                      <small title={task.productUrl}>{task.productUrl}</small>
                    </div>
                    <span
                      className={`competitor-task-status status-${task.status}`}
                    >
                      {statusText[task.status] ?? task.status}
                    </span>
                    <div className="competitor-task-message">
                      <b>{task.stage || "queued"}</b>
                      <small>{task.message || "等待采集"}</small>
                    </div>
                    <button
                      className="task-stop-button"
                      disabled={!canStop || task.stopRequested}
                      onClick={async () => {
                        await stopCompetitorCollectionTask(task.id);
                        setCollection(await competitorCollectionProgress());
                      }}
                    >
                      {task.stopRequested
                        ? "停止中"
                        : canStop
                          ? "停止此任务"
                          : "—"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}
      <section className="card competitor-chart-card">
        <div className="card-title">
          多竞品价格与周期销量趋势{" "}
          <span>
            <span className="sales-period-switch" role="group" aria-label="销量周期">
              {(["daily", "weekly", "monthly"] as const).map((period) => (
                <button className={salesPeriod === period ? "active" : ""} key={period} onClick={() => setSalesPeriod(period)}>
                  {period === "daily" ? "日销量" : period === "weekly" ? "周销量" : "月销量"}
                </button>
              ))}
            </span>{" "}
            <button className="outline-button demo-data-button" disabled={busy || collection?.running} onClick={async () => {
              setBusy(true);
              setError("");
              try { await seedCompetitorDemoData(); await load(); } catch (e) { setError(String(e)); } finally { setBusy(false); }
            }}>生成月度演示数据</button>{" "}
            <button className="outline-button demo-delete-button" disabled={busy || collection?.running || !rows.some((row) => row.isDemo)} onClick={async () => {
              if (!window.confirm("确定删除当前店铺的全部竞品演示数据吗？真实采集数据不会被删除。")) return;
              setBusy(true);
              setError("");
              try { await deleteCompetitorDemoData(); await load(); } catch (e) { setError(String(e)); } finally { setBusy(false); }
            }}>删除演示数据</button>{" "}
            <button
              className="outline-button"
              disabled={busy || collection?.running || !rows.length}
              onClick={refreshAll}
            >
              {collection?.running ? "采集中" : "运行全部采集"}
            </button>{" "}
            <span className="badge blue">{selected.length} 个已选择</span>
          </span>
        </div>
        <div id="competitor-chart" className="competitor-chart" />
      </section>
      {!!rows.length && (
        <section className="card competitor-intelligence-summary">
          <div className="competitor-alert-settings">
            <div>
              <div className="card-title">预警规则</div>
              <p>规则仅应用于当前店铺，保存后会立即重新计算预警。</p>
            </div>
            {alertSettings && (
              <div className="competitor-alert-fields">
                <label>
                  普通降价
                  <span><input type="number" min="0" max="100" step="0.5" value={alertSettings.warningDropPercent} onChange={(e) => setAlertSettings({ ...alertSettings, warningDropPercent: Number(e.target.value) })} />%</span>
                </label>
                <label>
                  严重降价
                  <span><input type="number" min="0" max="100" step="0.5" value={alertSettings.criticalDropPercent} onChange={(e) => setAlertSettings({ ...alertSettings, criticalDropPercent: Number(e.target.value) })} />%</span>
                </label>
                <label>
                  涨价机会
                  <span><input type="number" min="0" max="100" step="0.5" value={alertSettings.opportunityRisePercent} onChange={(e) => setAlertSettings({ ...alertSettings, opportunityRisePercent: Number(e.target.value) })} />%</span>
                </label>
                <button className="dark-button" disabled={savingAlerts} onClick={async () => {
                  setSavingAlerts(true);
                  setError("");
                  try {
                    await saveCompetitorAlertSettings(alertSettings);
                    await load();
                  } catch (e) {
                    setError(String(e));
                  } finally {
                    setSavingAlerts(false);
                  }
                }}><Save size={14} />{savingAlerts ? "保存中" : "保存规则"}</button>
              </div>
            )}
          </div>
          <div className="competitor-price-positioning">
            <div className="card-title">当前样本价格分层</div>
            {priceTiers.length ? (
              <div className="price-tier-list">
                {priceTiers.map((row) => <span className={`price-tier tier-${row.tier.slice(0, 1)}`} key={row.id}><b>{row.tier}</b>{row.productCode} · ₽{row.latestPrice}</span>)}
              </div>
            ) : <p>暂无可用价格。</p>}
            <small>
              {pricedRows.length < 3
                ? "价格空档分析样本不足，至少需要 3 个有价格的竞品。"
                : largestPriceGap
                  ? `最大价格空档：₽${largestPriceGap.gap.toFixed(0)}（${largestPriceGap.lower.productCode} → ${largestPriceGap.upper.productCode}）`
                  : "暂未发现价格空档。"}
              价格带仅基于当前监控样本三等分，不代表全市场分布。
            </small>
          </div>
        </section>
      )}
      {!!rows.length && (
        <section className="card competitor-alert-center">
          <div className="card-title">
            价格预警
            <span>
              {
                rows.filter((row) =>
                  ["critical", "warning"].includes(row.priceAlertLevel),
                ).length
              }{" "}
              个需要关注
            </span>
          </div>
          <div className="competitor-alert-list">
            {rows.map((row) => (
              <div
                className={`price-alert price-alert-${row.priceAlertLevel}`}
                key={row.id}
              >
                <b>{row.productCode || row.name}</b>
                <span>{row.priceAlertText}</span>
                <small>
                  当前 {row.latestPrice == null ? "—" : `₽${row.latestPrice}`} ·
                  30 日区间 {row.priceMin30d == null ? "—" : `₽${row.priceMin30d}`}–
                  {row.priceMax30d == null ? "—" : `₽${row.priceMax30d}`} · 30 日变价 {row.priceChanges30d} 次
                </small>
                {row.promotionSuspected && <em className="promotion-suspected">疑似促销（当前价低于 30 日均价 5% 以上）</em>}
              </div>
            ))}
          </div>
        </section>
      )}
      {selected.length > 0 && (
        <section className="card table-card competitor-compare-matrix">
          <div className="card-title">已选竞品对比矩阵</div>
          <table>
            <thead>
              <tr>
                <th>竞品</th>
                <th>当前价格</th>
                <th>最近变价</th>
                <th>30 日最低 / 均价 / 最高</th>
                <th>日 / 周 / 月销量</th>
                <th>预警</th>
                <th>市场信号</th>
              </tr>
            </thead>
            <tbody>
              {rows
                .filter((row) => selected.includes(row.id))
                .map((row) => (
                  <tr key={row.id}>
                    <td>
                      <b>{row.productCode || "—"}</b>
                      <small className="product">{row.name}</small>
                    </td>
                    <td>{row.latestPrice == null ? "—" : `₽${row.latestPrice}`}</td>
                    <td
                      className={
                        (row.priceChangePercent ?? 0) < 0
                          ? "price-down"
                          : (row.priceChangePercent ?? 0) > 0
                            ? "price-up"
                            : ""
                      }
                    >
                      {row.priceChangePercent == null
                        ? "—"
                        : `${row.priceChangePercent > 0 ? "+" : ""}${row.priceChangePercent.toFixed(1)}%`}
                      <small>
                        {row.priceChange == null
                          ? ""
                          : `${row.priceChange > 0 ? "+" : ""}₽${row.priceChange.toFixed(0)}`}
                      </small>
                    </td>
                    <td>
                      {row.priceMin30d == null ? "—" : `₽${row.priceMin30d}`}
                      {" / "}
                      {row.priceAvg30d == null ? "—" : `₽${row.priceAvg30d.toFixed(0)}`}
                      {" / "}
                      {row.priceMax30d == null ? "—" : `₽${row.priceMax30d}`}
                    </td>
                    <td>
                      {row.dailySales ?? "—"} / {row.weeklySales ?? "—"} /{" "}
                      {row.monthlySales ?? "—"}
                    </td>
                    <td>
                      <span className={`price-alert-tag ${row.priceAlertLevel}`}>
                        {row.priceAlertLevel === "critical"
                          ? "大幅降价"
                          : row.priceAlertLevel === "warning"
                            ? "降价关注"
                            : row.priceAlertLevel === "opportunity"
                              ? "涨价机会"
                              : row.priceAlertLevel === "stable"
                                ? "稳定"
                                : "数据不足"}
                      </span>
                    </td>
                    <td>
                      <span>30 日变价 {row.priceChanges30d} 次</span>
                      {row.promotionSuspected && <small className="promotion-suspected">疑似促销</small>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      )}
      <div className="competitor-grid">
        {rows.map((row) => {
          const activeTask = collection?.tasks?.find(
            (task) =>
              task.id === row.id &&
              ["queued", "running", "stopping"].includes(task.status),
          );
          return (
          <article
            className={`competitor-card ${selected.includes(row.id) ? "selected" : ""}`}
            key={row.id}
          >
            <label className="compare-check">
              <input
                type="checkbox"
                checked={selected.includes(row.id)}
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, row.id]
                      : selected.filter((id) => id !== row.id),
                  )
                }
              />
              加入对比
            </label>
            <div className="competitor-image">
              {row.imageUrl ? (
                <img src={row.imageUrl} alt={row.name} />
              ) : (
                <TrendingUp />
              )}
            </div>
            <h3>{row.name || `Ozon 商品 ${row.productCode}`}</h3>
            <small>{row.productCode || "等待识别商品编号"}{row.isDemo && <span className="demo-data-tag">演示数据</span>}</small>
            <div
              className={`competitor-status status-${row.latestStatus || "pending"}`}
            >
              {row.latestStatus === "ok"
                ? "采集正常"
                : row.latestStatus === "blocked"
                  ? "验证受阻"
                  : row.latestStatus === "changed_layout"
                    ? "页面结构变化"
                    : row.latestStatus === "inaccessible"
                      ? "不可访问"
                      : row.latestStatus === "ambiguous_match"
                        ? "商品标识待核验"
                        : row.latestStatus === "incomplete"
                          ? "数据不完整"
                          : "等待采集"}
              {row.latestObservedAt && (
                <small>
                  {row.latestObservedAt} · 重试 {row.latestRetryCount} 次
                </small>
              )}
            </div>
            <div className="competitor-metrics">
              <span>
                当前售价
                <b>
                  {row.latestPrice == null
                    ? "—"
                    : `₽${row.latestPrice.toLocaleString()}`}
                </b>
                <small
                  className={
                    (row.priceChangePercent ?? 0) < 0
                      ? "price-down"
                      : (row.priceChangePercent ?? 0) > 0
                        ? "price-up"
                        : ""
                  }
                >
                  {row.priceChangePercent == null
                    ? "等待变价"
                    : `${row.priceChangePercent > 0 ? "+" : ""}${row.priceChangePercent.toFixed(1)}%`}
                </small>
              </span>
              <span>
                日销量<b>{row.dailySales ?? "—"}</b>
              </span>
              <span>
                周销量<b>{row.weeklySales ?? "—"}</b>
              </span>
              <span>
                月销量<b>{row.monthlySales ?? "—"}</b>
              </span>
            </div>
            <div className={`card-price-alert ${row.priceAlertLevel}`}>
              {row.priceAlertText}
            </div>
            <div className="competitor-market-signals">
              <span>30 日变价 {row.priceChanges30d} 次</span>
              {row.promotionSuspected && <span className="promotion-suspected">疑似促销</span>}
            </div>
            <div className="competitor-manual-sales">
              {(["daily", "weekly", "monthly"] as const).map((period) => (
                <label key={period}>
                  <span>
                    {period === "daily"
                      ? "日销量"
                      : period === "weekly"
                        ? "周销量"
                        : "月销量"}
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={manualSales[row.id]?.[period] ?? ""}
                    placeholder={
                      period === "daily"
                        ? String(row.dailySales ?? "")
                        : period === "weekly"
                          ? String(row.weeklySales ?? "")
                          : String(row.monthlySales ?? "")
                    }
                    onChange={(e) =>
                      setManualSales((old) => ({
                        ...old,
                        [row.id]: {
                          daily: old[row.id]?.daily ?? "",
                          weekly: old[row.id]?.weekly ?? "",
                          monthly: old[row.id]?.monthly ?? "",
                          [period]: e.target.value,
                        },
                      }))
                    }
                  />
                </label>
              ))}
              <button
                disabled={
                  busy ||
                  !Object.values(manualSales[row.id] ?? {}).some((value) =>
                    value.trim(),
                  )
                }
                onClick={async () => {
                  const draft = manualSales[row.id];
                  const parse = (value: string | undefined, fallback: number | null) =>
                    value?.trim() ? Number(value) : fallback;
                  const daily = parse(draft?.daily, row.dailySales);
                  const weekly = parse(draft?.weekly, row.weeklySales);
                  const monthly = parse(draft?.monthly, row.monthlySales);
                  if (
                    [daily, weekly, monthly].some(
                      (value) =>
                        value != null &&
                        (!Number.isInteger(value) || value < 0),
                    )
                  ) {
                    setError("日、周、月销量必须是大于或等于 0 的整数");
                    return;
                  }
                  await setCompetitorManualMetrics(
                    row.id,
                    daily,
                    weekly,
                    monthly,
                  );
                  setManualSales((old) => {
                    const next = { ...old };
                    delete next[row.id];
                    return next;
                  });
                  await load();
                }}
              >
                保存销量
              </button>
            </div>
            {row.latestNotes && (
              <p className="competitor-notes">{row.latestNotes}</p>
            )}
            <div className="competitor-actions">
              <button
                onClick={async () => {
                  if (activeTask) {
                    await stopCompetitorCollectionTask(row.id);
                    setCollection(await competitorCollectionProgress());
                  } else {
                    await startOne(row.id);
                  }
                }}
                disabled={busy || (collection?.running && !activeTask) || activeTask?.status === "stopping"}
              >
                <RefreshCw size={14} />
                {activeTask?.status === "stopping"
                  ? "停止中"
                  : activeTask
                    ? "停止采集"
                    : "开始采集"}
              </button>
              <button
                className="remove"
                onClick={async () => {
                  await removeCompetitor(row.id);
                  await load();
                }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          </article>
          );
        })}
      </div>
      {!rows.length && (
        <div className="card empty">
          尚未添加竞品。添加 Ozon 商品链接后，请在任务卡片中手动开始采集。
        </div>
      )}
      <section className="card migration-note">
        <AlertTriangle />
        <div>
          <h3>销量来源说明</h3>
          <p>
            趋势图提供日销量、周销量和月销量切换，数值由相应周期内公开累计销量快照之差计算，但不会直接展示累计销量。
            若 Ozon 页面不公开累计销量，软件显示“—”，不会使用 AI 猜测。带“演示数据”标记的内容可以一键删除。
          </p>
        </div>
      </section>
    </>
  );
}

export function ReportsPage({
  range,
  currency,
  initialTab = "summary",
}: {
  range: DateRange;
  currency: string;
  initialTab?: "summary" | "daily" | "profit" | "series" | "weekly" | "cross";
}) {
  const calendarMonth = (offset: number) => {
      const today = new Date(),
        fromDate = new Date(today.getFullYear(), today.getMonth() - offset, 1),
        toDate = offset === 0
          ? today
          : new Date(today.getFullYear(), today.getMonth() - offset + 1, 0),
        format = (date: Date) =>
          `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      return {
        key: format(fromDate).slice(0, 7),
        label: `${fromDate.getFullYear()}年${fromDate.getMonth() + 1}月`,
        range: { from: format(fromDate), to: format(toDate) },
      };
    },
    recentMonths = [0, 1, 2].map(calendarMonth);
  const latestSunday = (() => {
      const d = new Date();
      d.setDate(d.getDate() - d.getDay());
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    })(),
    initialMonth = range.from.slice(0, 7),
    [month, setMonth] = useState(initialMonth),
    [weekEnd, setWeekEnd] = useState(latestSunday),
    [crossRange, setCrossRange] = useState<DateRange>(range),
    [data, setData] = useState<BusinessReport | null>(null),
    [detail, setDetail] = useState<AnalyticsDetail | null>(null),
    [crossData, setCrossData] = useState<CrossBorderReport | null>(null),
    [breakdown, setBreakdown] = useState<FinanceBreakdownRow[]>([]),
    [missingRows, setMissingRows] = useState<MissingCostRow[]>([]),
    [metricDetail, setMetricDetail] = useState<{
      title: string;
      source: string;
      rows: Array<{ label: string; value: string; note: string }>;
    } | null>(null),
    [editingMissingCost, setEditingMissingCost] =
      useState<MissingCostRow | null>(null),
    [detailFilter, setDetailFilter] = useState(""),
    [busy, setBusy] = useState(""),
    [message, setMessage] = useState(""),
    [tab, setTab] = useState<
      "summary" | "daily" | "profit" | "series" | "weekly" | "cross"
    >(initialTab);
  const monthRange = () => {
      const [y, m] = month.split("-").map(Number),
        from = `${month}-01`,
        last = new Date(y, m, 0),
        today = new Date(),
        end = last > today ? today : last;
      return {
        from,
        to: `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`,
      };
    },
    weekRange = () => {
      const end = new Date(`${weekEnd}T00:00:00`),
        start = new Date(end);
      start.setDate(end.getDate() - 13);
      const f = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      return { from: f(start), to: f(end) };
    },
    effectiveRange =
      initialTab === "summary"
        ? monthRange()
        : initialTab === "weekly"
          ? weekRange()
          : initialTab === "cross"
            ? crossRange
            : range;
  useEffect(() => {
    setMessage("");
    if (tab === "summary") {
      setData(null);
      cachedReport(effectiveRange).then(setData);
    } else if (tab === "cross") {
      setCrossData(null);
      crossBorderReport(effectiveRange)
        .then(setCrossData)
        .catch((e) => setMessage(String(e)));
    } else {
      setDetail(null);
      cachedDetail(effectiveRange).then(setDetail);
    }
  }, [tab, effectiveRange.from, effectiveRange.to]);
  const availableTabs =
    initialTab === "daily"
      ? [
          ["daily", "每日产品"],
          ["profit", "产品利润"],
          ["series", "产品系列"],
        ]
      : initialTab === "summary"
        ? [["summary", "月度盈亏"]]
        : initialTab === "weekly"
          ? [["weekly", "周报明细"]]
          : [["cross", "跨境利润"]];
  useEffect(() => {
    if (!data) return;
    const el = document.getElementById("report-chart");
    if (!el) return;
    const chart = echarts.init(el);
    chart.setOption({
      tooltip: { trigger: "axis" },
      legend: { top: 0 },
      grid: { left: 55, right: 25, top: 45, bottom: 30 },
      xAxis: { type: "category", data: data.daily.map((x) => x.day) },
      yAxis: [{ type: "value" }, { type: "value" }],
      series: [
        {
          name: "销售额",
          type: "bar",
          data: data.daily.map((x) => x.revenue),
          itemStyle: { color: "#4a82ef" },
        },
        {
          name: "广告花费",
          type: "line",
          yAxisIndex: 1,
          smooth: true,
          data: data.daily.map((x) => x.adSpend),
          lineStyle: { color: "#f29935" },
        },
      ],
    });
    const resize = () => chart.resize();
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      chart.dispose();
    };
  }, [data]);
  const [costOffer,setCostOffer]=useState("");
  const [costPreview,setCostPreview]=useState<{month:string;offer:string;cost:number}|null>(null);
  if (tab === "summary" && !data)
    return <div className="empty">正在读取月度缓存…</div>;
  const m = (v: number) => money(v, currency);
  const shiftMonth = (delta: number) => {
    const [y, mo] = month.split("-").map(Number),
      d = new Date(y, mo - 1 + delta, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  };
  const openBreakdown = async (filter = "") => {
    setMetricDetail(null);
    setDetailFilter(filter);
    setBreakdown([]);
    setBusy("detail");
    try {
      setBreakdown(filter === "reclassified"
        ? await invokeMonthlyCost<FinanceBreakdownRow[]>("finance_reclassified", { range: effectiveRange })
        : await financeBreakdown(effectiveRange));
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy("");
    }
  };
  const openMetric = (
    title: string,
    source: string,
    rows: Array<[string, string, string]>,
  ) => {
    setBreakdown([]);
    setDetailFilter("");
    setMetricDetail({
      title,
      source,
      rows: rows.map(([label, value, note]) => ({ label, value, note })),
    });
  };
  const openMissingCosts = async () => {
    setBusy("missing-cost");
    try {
      setMissingRows(await missingCostRows(effectiveRange));
    } finally {
      setBusy("");
    }
  };
  const syncMonth = async (kind: "seller" | "finance") => {
    setBusy(kind);
    setMessage("");
    try {
      const count =
        kind === "seller"
          ? await syncSeller(effectiveRange)
          : await syncFinance(effectiveRange, true);
      clearReportCache();
      if (tab === "cross") setCrossData(await crossBorderReport(effectiveRange));
      else setData(await businessReport(effectiveRange));
      setMessage(
        `${kind === "seller" ? "本月销量" : "本月应计费用"}已同步，写入 ${count} 行。`,
      );
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy("");
    }
  };
  const visibleBreakdown = breakdown.filter(
    (x) => !detailFilter || x.category === detailFilter || (detailFilter === "partner_services" && x.category === "acquiring"),
  );
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">BUSINESS REPORTS</span>
          <h1>
            {initialTab === "summary"
              ? "月度盈亏"
              : initialTab === "weekly"
                ? "经营周报"
                : initialTab === "cross"
                  ? "跨境店铺利润"
                  : "产品数据报告"}
          </h1>
          <p>{initialTab === "cross" ? "Finance 入账订单、实际扣费与对应采购成本；银行卡到账尚未核实" : "销售、广告、Finance 与成本缓存的经营预估"}</p>
        </div>
      </header>
      {initialTab === "summary" && <LocalProfitDetail from={effectiveRange.from} to={effectiveRange.to}/>}
      {initialTab === "weekly" && (
        <div className="month-toolbar">
          <b>本期结束日（周日）</b>
          <input
            type="date"
            value={weekEnd}
            max={latestSunday}
            onChange={(e) => {
              const d = new Date(`${e.target.value}T00:00:00`);
              d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
              setWeekEnd(d.toISOString().slice(0, 10));
            }}
          />
          <button
            onClick={() => {
              const d = new Date(`${weekEnd}T00:00:00`);
              d.setDate(d.getDate() - 7);
              setWeekEnd(d.toISOString().slice(0, 10));
            }}
          >
            上一周
          </button>
          <button
            disabled={weekEnd >= latestSunday}
            onClick={() => {
              const d = new Date(`${weekEnd}T00:00:00`);
              d.setDate(d.getDate() + 7);
              setWeekEnd(d.toISOString().slice(0, 10));
            }}
          >
            下一周
          </button>
          <button onClick={() => setWeekEnd(latestSunday)}>最新完整周</button>
          <span>
            对比范围：{effectiveRange.from} 至 {effectiveRange.to}
          </span>
        </div>
      )}
      {initialTab === "summary" && (
        <div className="month-toolbar">
          <b>核算月份</b>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
          <button onClick={() => shiftMonth(-1)}>上月</button>
          <button onClick={() => shiftMonth(1)}>下月</button>
          {recentMonths.map((choice) => (
            <button
              key={choice.key}
              className={month === choice.key ? "selected" : ""}
              onClick={() => setMonth(choice.key)}
            >
              {choice.label}
            </button>
          ))}
          <input aria-label="成本同步货号" placeholder="输入完整货号" value={costOffer} onChange={e=>{setCostOffer(e.target.value);setCostPreview(null);}} />
          <button disabled={!!busy || !costOffer.trim()} onClick={async()=>{
            const offer=costOffer.trim();
            const preview=costPreview?.month===month && costPreview.offer===offer ? costPreview : null;
            setBusy("cost");
            try {
              const cost=await invokeMonthlyCost<number>("sync_month_purchase_cost",{month,offer,expected:preview?.cost??null});
              if(preview){
                clearReportCache();
                setData(await businessReport(effectiveRange));
                setCostPreview(null);
                setMessage(month+" 的 "+offer+" 采购成本已更新为 ¥"+cost+"/件。");
              }else{
                setCostPreview({month,offer,cost});
                setMessage("商品中心采购成本 ¥"+cost+"/件。确认后仅用于 "+month+" 的 "+offer+"。");
              }
            }catch(e){setMessage(String(e));setCostPreview(null);}finally{setBusy("");}
          }}>{costPreview?.month===month && costPreview.offer===costOffer.trim()?"确认更新本月采购成本":"预览本月采购成本"}</button>
          <button disabled={!!busy} onClick={() => syncMonth("seller")}>
            同步本月销量
          </button>
          <button disabled={!!busy} onClick={() => syncMonth("finance")}>
            同步应计费用
          </button>
          <button
            className="dark-button"
            disabled={!!busy || !data}
            onClick={async () => {
              setBusy("monthly-export");
              setMessage("");
              try {
                const path = await exportOzonMonthlyReport(month);
                setMessage(`完整月报已导出：${path}`);
              } catch (error) {
                setMessage(`月报导出失败：${String(error)}`);
              } finally {
                setBusy("");
              }
            }}
          >
            <FileDown size={16} />
            {busy === "monthly-export" ? "导出中…" : "导出完整月报"}
          </button>
          <span>
            {effectiveRange.from} 至 {effectiveRange.to}
          </span>
        </div>
      )}
      {initialTab === "cross" && (
        <div className="month-toolbar sync-range-toolbar">
          <b>利润日期</b>
          <label>
            开始
            <input
              type="date"
              value={crossRange.from}
              max={crossRange.to}
              onChange={(e) =>
                setCrossRange((x) => ({ ...x, from: e.target.value }))
              }
            />
          </label>
          <em>至</em>
          <label>
            结束
            <input
              type="date"
              value={crossRange.to}
              min={crossRange.from}
              max={new Date().toISOString().slice(0, 10)}
              onChange={(e) =>
                setCrossRange((x) => ({ ...x, to: e.target.value }))
              }
            />
          </label>
          <button
            onClick={() => {
              const today = new Date().toISOString().slice(0, 10);
              setCrossRange({ from: today, to: today });
            }}
          >
            日利润
          </button>
          <button
            onClick={() => {
              const to = new Date(),
                from = new Date();
              from.setDate(to.getDate() - 6);
              setCrossRange({
                from: from.toISOString().slice(0, 10),
                to: to.toISOString().slice(0, 10),
              });
            }}
          >
            周利润
          </button>
          {recentMonths.map((choice) => (
            <button
              key={choice.key}
              className={crossRange.from === choice.range.from && crossRange.to === choice.range.to ? "selected" : ""}
              onClick={() => setCrossRange(choice.range)}
            >
              {choice.label}
            </button>
          ))}
          <button
            className="dark-button"
            disabled={!!busy || !crossData}
            onClick={async () => {
              setBusy("cross-feishu");
              setMessage("");
              try {
                setMessage(await sendFeishuCrossBorderWeekly(effectiveRange));
              } catch (e) {
                setMessage(`发送失败：${String(e)}`);
              } finally {
                setBusy("");
              }
            }}
          >
            {busy === "cross-feishu" ? "发送中…" : "发送周报到飞书群"}
          </button>
          <button
            className="dark-button"
            disabled={!!busy || !crossData}
            onClick={async () => {
              setBusy("cross-export");
              setMessage("");
              try {
                const path = await exportOzonCrossBorderReport(effectiveRange);
                setMessage(`跨境利润报表已导出：${path}`);
              } catch (error) {
                setMessage(`跨境利润报表导出失败：${String(error)}`);
              } finally {
                setBusy("");
              }
            }}
          >
            <FileDown size={16} />
            {busy === "cross-export" ? "导出中…" : "导出跨境利润报表"}
          </button>
        </div>
      )}
      {message && <div className="sync-message">{message}</div>}
      {availableTabs.length > 1 && (
        <div className="tabs report-tabs">
          {availableTabs.map(([key, label]) => (
            <button
              key={key}
              className={tab === key ? "selected" : ""}
              onClick={() => setTab(key as typeof tab)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === "summary" && data && (
        <>
          <div className="report-hero">
            <div
              role="button"
              tabIndex={0}
              onClick={() =>
                openMetric("税前利润", "Finance 结算与已交付成本", [
                  [
                    "Finance 已结算净额",
                    m(data.financeNet),
                    "Finance amount 汇总",
                  ],
                  [
                    "减：采购成本",
                    m(-data.purchaseCost),
                    `${data.costedUnits} 件已核算，${data.missingCostUnits} 件缺成本`,
                  ],
                  ["减：头程成本", m(-data.firstMileCost), "按已交付件数核算"],
                  [
                    "税前利润",
                    data.settledProfit == null
                      ? "成本未完整"
                      : m(data.settledProfit),
                    data.missingCostUnits
                      ? `仍有 ${data.missingCostUnits} 件、${data.missingCostSkus} 个 SKU 缺成本`
                      : "成本完整",
                  ],
                ])
              }
            >
              <span>税前利润</span>
              <strong
                className={
                  (data.settledProfit ?? data.estimatedProfit) < 0
                    ? "negative"
                    : ""
                }
              >
                {data.settledProfit == null
                  ? "成本未完整"
                  : m(data.settledProfit)}
              </strong>
              <small>Finance 净额 − 已交付商品采购成本 − 已交付商品头程</small>
            </div>
            <div
              role="button"
              tabIndex={0}
              onClick={() =>
                openMetric("Finance 已结算净额", "Ozon Finance API", [
                  ["销售/退货应计", m(data.salesReturns), "accruals_for_sale"],
                  [
                    "应计费用",
                    m(data.accrualFees),
                    "佣金、物流、广告及其他服务",
                  ],
                  [
                    "服务费用重算",
                    m(data.serviceRecalculations),
                    "Finance 应计明细",
                  ],
                  [
                    "合计",
                    m(data.financeNet),
                    `${data.financeOperations} 笔 Finance 记录`,
                  ],
                ])
              }
            >
              <span>Finance 已结算净额</span>
              <strong>{m(data.financeNet)}</strong>
              <small>用于与经营预估对账</small>
            </div>
            <div
              role="button"
              tabIndex={0}
              onClick={() =>
                openMetric("税后利润", "本地税费设置", [
                  [
                    "税前利润",
                    data.settledProfit == null
                      ? "成本未完整"
                      : m(data.settledProfit),
                    "成本完整后才计算",
                  ],
                  [
                    `税额（${data.taxRate}%）`,
                    m(data.taxAmount),
                    "按销售额计算",
                  ],
                  [
                    `提现手续费（${data.payoutFeeRate}%）`,
                    m(data.payoutFee),
                    "按 Finance 净额计算",
                  ],
                  [
                    "税后利润",
                    data.afterTaxProfit == null ? "—" : m(data.afterTaxProfit),
                    "税前利润 + 税额 + 提现费",
                  ],
                ])
              }
            >
              <span>税后利润</span>
              <strong>
                {data.afterTaxProfit == null ? "—" : m(data.afterTaxProfit)}
              </strong>
              <small>
                税率 {data.taxRate}% · 提现费 {data.payoutFeeRate}%
              </small>
            </div>
          </div>
          <section className="card report-chart-card">
            <div className="card-title">销售额与广告花费趋势</div>
            <div id="report-chart" className="report-chart" />
          </section>
          <section className="card report-breakdown">
            <h3>
              期间构成 <small>点击任意指标查看明细与数据口径</small>
            </h3>
            <div>
              <button
                onClick={() =>
                  openMetric(
                    "销售额（下单口径）",
                    "Seller Analytics",
                    data.daily.map(
                      (x) =>
                        [x.day, m(x.revenue), `${x.orders} 件`] as [
                          string,
                          string,
                          string,
                        ],
                    ),
                  )
                }
              >
                销售额（下单口径）<b>{m(data.revenue)}</b>
              </button>
              <button
                onClick={() =>
                  openMetric(
                    "订单量",
                    "Seller Analytics",
                    data.daily.map(
                      (x) =>
                        [x.day, `${x.orders} 件`, m(x.revenue)] as [
                          string,
                          string,
                          string,
                        ],
                    ),
                  )
                }
              >
                订单量<b>{data.orders}</b>
              </button>
              <button
                onClick={() =>
                  openMetric("销售和退货", "Ozon Finance API", [
                    ["销售金额", m(data.salesReturns - data.partnerPrograms), "已扣除单列的合作伙伴计划"],
                    ["合作伙伴计划", m(data.partnerPrograms), "commission.coinvestment"],
                    [
                      "销售和退货合计",
                      m(data.salesReturns),
                      "accruals_for_sale 汇总",
                    ],
                    [
                      "Finance 记录",
                      `${data.financeOperations} 笔`,
                      "当前报告期间",
                    ],
                  ])
                }
              >
                销售/退货应计<b>{m(data.salesReturns)}</b>
              </button>
              <button
                onClick={() =>
                  openMetric("应计费用", "Ozon Finance API", [
                    ["配送服务", m(data.deliveryFees + data.returnFees), "配送与退货物流"],
                    ["Ozon 代理佣金", m(data.commission), "销售与退款佣金"],
                    ["合作伙伴服务", m(data.partnerServices + data.acquiring), "含合作伙伴末端配送和星星商品"],
                    ["其他服务与罚款", m(data.penaltiesAdjustments), "其他服务及罚款"],
                    ["赔偿与赔偿返还", m(data.compensation), "按应计类型归类"],
                    ["推广和广告", m(data.financeAdvertising), "实际财务应计"],
                    ["FBO 服务", m(data.storagePackaging), "仓储、包装及履约服务"],
                    ["Ozon 配送服务", m(data.extraAccrualGroups?.ozon_delivery ?? 0), "已识别应计"],
                    ["其他应计项目", m(data.otherFinanceFees), "含待确认类型和未拆分差额"],
                    ["借贷和托收信贷", m(data.extraAccrualGroups?.financing ?? 0), "已识别应计"],
                    ["Ozon Technologies", m(data.extraAccrualGroups?.ozon_technologies ?? 0), "已识别应计"],
                    ["应计费用合计", m(data.accrualFees), "已排除单列的服务费用重算"],
                    ["服务费用重算", m(data.serviceRecalculations), "计入 Finance 净额"],
                  ])
                }
              >
                应计费用<b>{m(data.accrualFees)}</b>
              </button>
              <button
                onClick={() =>
                  openMetric("其他收入/调整", "Ozon Cash Flow API", [
                    [
                      "其他收入/调整",
                      m(data.otherAdjustments),
                      "others.total 或 others.items 汇总",
                    ],
                  ])
                }
              >
                其他收入/调整<b>{m(data.otherAdjustments)}</b>
              </button>
              <button
                onClick={() =>
                  openMetric(
                    "Performance 广告",
                    "Ozon Performance API",
                    data.daily.map(
                      (x) =>
                        [x.day, m(x.adSpend), "日广告花费"] as [
                          string,
                          string,
                          string,
                        ],
                    ),
                  )
                }
              >
                Performance 广告<b>{m(data.adSpend)}</b>
              </button>
              <button onClick={() => openBreakdown("advertising")}>
                Finance 广告应计<b>{m(data.financeAdvertising)}</b>
              </button>
              <button
                className={data.missingCostSkus ? "missing-cost" : ""}
                onClick={() =>
                  openMetric("采购成本", "已交付件数 × SKU 单位采购成本", [
                    [
                      "已核算件数",
                      `${data.costedUnits} 件`,
                      "Posting 交付事件优先，Finance 已交付记录兜底",
                    ],
                    [
                      "缺成本件数",
                      `${data.missingCostUnits} 件`,
                      `${data.missingCostSkus} 个 SKU`,
                    ],
                    [
                      "采购成本",
                      m(data.purchaseCost),
                      "仅汇总成本资料完整的已交付商品",
                    ],
                  ])
                }
              >
                采购成本
                <b>
                  {data.missingCostSkus
                    ? `缺 ${data.missingCostSkus} 个 SKU`
                    : m(data.purchaseCost)}
                </b>
              </button>
              <button
                className={data.missingCostSkus ? "missing-cost" : ""}
                onClick={() =>
                  openMetric("头程成本", "已交付件数 × SKU 单件头程", [
                    [
                      "已核算件数",
                      `${data.costedUnits} 件`,
                      "与采购成本使用相同交付口径",
                    ],
                    [
                      "缺成本件数",
                      `${data.missingCostUnits} 件`,
                      `${data.missingCostSkus} 个 SKU`,
                    ],
                    [
                      "头程成本",
                      m(data.firstMileCost),
                      "仅汇总成本资料完整的已交付商品",
                    ],
                  ])
                }
              >
                头程成本
                <b>
                  {data.missingCostSkus
                    ? "成本资料未完整"
                    : m(data.firstMileCost)}
                </b>
              </button>
              <button onClick={() => openBreakdown("commission")}>
                平台佣金<b>{m(data.commission)}</b>
              </button>
              <button onClick={() => openBreakdown("delivery")}>
                配送费用<b>{m(data.deliveryFees)}</b>
              </button>
              <button onClick={() => openBreakdown("return_logistics")}>
                退货物流<b>{m(data.returnFees)}</b>
              </button>
              <button onClick={() => openBreakdown("acquiring")}>
                收单支付<b>{m(data.acquiring)}</b>
              </button>
              <button disabled={busy === "detail"} onClick={() => openBreakdown("reclassified")}>
                费用精细分类<b>查看 Ozon Cash Flow</b>
              </button>
              <button onClick={() => openBreakdown("storage")}>
                仓储包装<b>{m(data.storagePackaging)}</b>
              </button>
              <button onClick={() => openBreakdown("penalties")}>
                罚款与调整<b>{m(data.penaltiesAdjustments)}</b>
              </button>
              <button onClick={() => openBreakdown("partner_services")}>
                合作伙伴服务<b>{m(data.partnerServices + data.acquiring)}</b>
              </button>
              <button onClick={() => openBreakdown("service_recalculations")}>
                服务费用重算<b>{m(data.serviceRecalculations)}</b>
              </button>
              <button onClick={() => openBreakdown("compensation")}>
                赔偿与赔偿返还<b>{m(data.compensation)}</b>
              </button>
              <button onClick={() => openBreakdown("other")}>
                其他 Finance 项目<b>{m(data.otherFinanceFees)}</b>
              </button>
              <button
                onClick={() =>
                  openMetric("税额", "本地税费设置", [
                    ["计税销售额", m(Math.max(0, data.salesReturns)), "Finance 销售和退货（净额为负时按零计）"],
                    ["税率", `${data.taxRate}%`, "连接设置中的本地税率"],
                    ["税额", m(data.taxAmount), "计税销售额 × 税率"],
                  ])
                }
              >
                税额<b>{m(data.taxAmount)}</b>
              </button>
              <button
                onClick={() =>
                  openMetric("提现手续费", "本地税费设置", [
                    ["Finance 净额", m(data.financeNet), "仅正数作为计费基数"],
                    ["费率", `${data.payoutFeeRate}%`, "连接设置中的提现费率"],
                    ["提现手续费", m(data.payoutFee), "Finance 净额 × 费率"],
                  ])
                }
              >
                提现手续费<b>{m(data.payoutFee)}</b>
              </button>
              <button onClick={() => openBreakdown()}>
                全部 Finance 明细<b>{data.financeOperations} 笔</b>
              </button>
              <button
                onClick={() =>
                  openMetric("精确归属 SKU", "Ozon Finance API items[]", [
                    [
                      "精确归属",
                      `${data.exactSkuOperations} 笔`,
                      "一笔 Finance 操作只包含一个 SKU",
                    ],
                    [
                      "全部 Finance",
                      `${data.financeOperations} 笔`,
                      "当前月份",
                    ],
                  ])
                }
              >
                精确归属 SKU<b>{data.exactSkuOperations} 笔</b>
              </button>
              <button
                onClick={() =>
                  openMetric("未分摊 Finance", "Ozon Finance API items[]", [
                    [
                      "未分摊记录",
                      `${data.unallocatedOperations} 笔`,
                      "无 SKU 或一笔包含多个 SKU",
                    ],
                    [
                      "未分摊金额",
                      m(data.unallocatedFinanceAmount),
                      "保留在店铺级损益，不猜测分摊",
                    ],
                  ])
                }
              >
                未分摊 Finance
                <b>
                  {data.unallocatedOperations} 笔 ·{" "}
                  {m(data.unallocatedFinanceAmount)}
                </b>
              </button>
              <button
                onClick={() =>
                  openMetric(
                    "Cash Flow 对账差额",
                    "Ozon Finance / Cash Flow API",
                    [
                      [
                        "Cash Flow 汇总",
                        m(data.cashFlowReportedTotal),
                        "orders + returns + commission + delivery/return + services",
                      ],
                      [
                        "Finance 净额",
                        m(data.financeNet),
                        "Finance amount 汇总",
                      ],
                      [
                        "对账差额",
                        data.reconciliationDifference == null
                          ? "无汇总缓存"
                          : m(data.reconciliationDifference),
                        "Cash Flow 汇总 − Finance 净额",
                      ],
                    ],
                  )
                }
              >
                Cash Flow 对账差额
                <b>
                  {data.reconciliationDifference == null
                    ? "无汇总缓存"
                    : m(data.reconciliationDifference)}
                </b>
              </button>
              <button
                onClick={() =>
                  openMetric("已核算销量", "Finance 已交付与 SKU 成本表", [
                    [
                      "成本完整",
                      `${data.costedUnits} 件`,
                      "采购成本与头程成本均存在",
                    ],
                    [
                      "成本缺失",
                      `${data.missingCostUnits} 件`,
                      `${data.missingCostSkus} 个 SKU`,
                    ],
                    [
                      "交付总量",
                      `${data.costedUnits + data.missingCostUnits} 件`,
                      "Finance 已交付优先；无记录时回退 Posting 妥投",
                    ],
                  ])
                }
              >
                已核算销量<b>{data.costedUnits} 件</b>
              </button>
              <button
                onClick={openMissingCosts}
                disabled={!data.missingCostSkus}
              >
                缺成本 SKU<b>{data.missingCostSkus}</b>
              </button>
            </div>
            <p>
              Finance 恒等式：已结算净额 = 销售和退货 + 应计费用 +
              服务费用重算。Cash Flow 其他收入/调整独立用于对账。Performance 广告仅用于经营趋势；Finance
              广告已包含在应计费用中，不会重复扣除。
            </p>
          </section>
          {metricDetail && (
            <section className="card table-card finance-detail">
              <div className="card-title">
                {metricDetail.title} 明细
                <button onClick={() => setMetricDetail(null)}>关闭</button>
              </div>
              <p className="metric-detail-source">
                数据来源：{metricDetail.source}
              </p>
              <table>
                <thead>
                  <tr>
                    <th>项目 / 日期</th>
                    <th>数值</th>
                    <th>口径说明</th>
                  </tr>
                </thead>
                <tbody>
                  {metricDetail.rows.map((row, index) => (
                    <tr key={`${row.label}-${index}`}>
                      <td>{row.label}</td>
                      <td>{row.value}</td>
                      <td>{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {(busy === "detail" || breakdown.length > 0) && (
            <section className="card table-card finance-detail">
              <div className="card-title">
                {detailFilter
                  ? visibleBreakdown[0]?.categoryLabel || "费用"
                  : "全部 Finance"}{" "}
                明细{" "}
                <button
                  onClick={() => {
                    setBreakdown([]);
                    setDetailFilter("");
                  }}
                >
                  关闭
                </button>
              </div>
              {detailFilter === "reclassified" && <p className="metric-detail-source">按 Cash Flow 服务代码分类。此表与盈亏汇总为不同视图，请勿重复加总。</p>}
              {busy === "detail" ? (
                <div className="empty">正在读取分类缓存…</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>费用大类</th>
                      <th>费用项目</th>
                      <th>API 字段/服务名</th>
                      <th>{detailFilter === "reclassified" ? "期间明细条数" : "记录数"}</th>
                      <th>金额</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleBreakdown.map((x) => (
                      <tr key={`${x.category}-${x.apiName}-${x.name}`}>
                        <td>{x.categoryLabel}</td>
                        <td>{x.name}</td>
                        <td>{x.apiName}</td>
                        <td>{x.rowsCount}</td>
                        <td>{detailFilter === "reclassified" && !x.rowsCount ? "未查到" : m(x.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
          {(busy === "missing-cost" || missingRows.length > 0) && (
            <section className="card table-card finance-detail">
              <div className="card-title">
                缺成本 SKU 明细（{missingRows.length} 个）
                <button onClick={() => setMissingRows([])}>关闭</button>
              </div>
              {busy === "missing-cost" ? (
                <div className="empty">正在读取当前月份缺成本 SKU…</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>货号 / Ozon SKU</th>
                      <th>期间销量</th>
                      <th>成本核算缺失项</th>
                      <th>物流资料提示</th>
                      <th>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {missingRows.map((row) => (
                      <tr
                        key={row.sku}
                        onDoubleClick={() => setEditingMissingCost(row)}
                        style={{ cursor: "pointer" }}
                        title="双击编辑该 SKU 成本"
                      >
                        <td>
                          <b>{row.offerId || "—"}</b>
                          <small>{row.sku}</small>
                        </td>
                        <td>{row.units} 件</td>
                        <td className="missing-cost">
                          {[
                            row.missingPurchase && "采购成本",
                            row.missingFirstMile && "头程成本",
                          ]
                            .filter(Boolean)
                            .join("、") || "—"}
                        </td>
                        <td>
                          {[
                            row.missingWeight && "重量",
                            row.missingDimensions && "尺寸",
                          ]
                            .filter(Boolean)
                            .join("、") || "完整"}
                        </td>
                        <td>
                          <button
                            className="outline-button"
                            onClick={() => setEditingMissingCost(row)}
                          >
                            编辑成本
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          )}
          {editingMissingCost && (
            <MissingCostEditor
              row={editingMissingCost}
              close={() => setEditingMissingCost(null)}
              saved={async () => {
                clearReportCache();
                setEditingMissingCost(null);
                setBusy("missing-cost");
                try {
                  const [nextRows, nextReport] = await Promise.all([
                    missingCostRows(effectiveRange),
                    businessReport(effectiveRange),
                  ]);
                  setMissingRows(nextRows);
                  setData(nextReport);
                  setMessage(
                    `SKU ${editingMissingCost.sku} 成本已保存，月度盈亏已重新核算。`,
                  );
                } finally {
                  setBusy("");
                }
              }}
            />
          )}{" "}
        </>
      )}
      {tab === "cross" && <><button disabled={!!busy} onClick={() => syncMonth("finance")}>{busy === "finance" ? "正在全量重读本期 Finance…" : "全量重读本期 Finance（更新入账对账）"}</button><CrossBorderView data={crossData} reload={async()=>{clearReportCache();setCrossData(await crossBorderReport(effectiveRange));}} /></>}
      {tab !== "summary" && tab !== "cross" && (
        <AnalysisDetailView tab={tab} detail={detail} money={m} />
      )}
    </>
  );
}

function CrossBorderView({ data, reload }: { data: CrossBorderReport | null; reload: () => Promise<void> }) {
  const [costEditor, setCostEditor] = useState<MissingCostRow | null>(null);
  const [costMessage, setCostMessage] = useState("");
  const editCost = async (sku: string) => {
    if (!data) return;
    setCostMessage("");
    try {
      const p = (await loadCostProducts({from:data.dateFrom,to:data.dateTo},sku)).find(p=>p.sku===sku);
      if (!p) {setCostMessage(`SKU ${sku} 尚未同步到商品库，请先同步商品；未打开其他商品。`);return;}
      setCostEditor({...p,productName:p.name,units:0,missingPurchase:p.unitCost==null,missingFirstMile:p.firstMileCost==null,missingWeight:p.weightKg==null,missingDimensions:[p.lengthCm,p.widthCm,p.heightCm].some(v=>v==null)});
    } catch(e) {setCostMessage(String(e));}
  };
  useEffect(() => {
    if (!data) return;
    const el = document.getElementById("cross-profit-trend");
    if (!el) return;
    const chart = echarts.init(el);
    chart.setOption({
      tooltip: { trigger: "axis" },
      legend: { top: 0 },
      grid: { left: 60, right: 45, top: 42, bottom: 30 },
      xAxis: { type: "category", data: data.daily.map((x) => x.day) },
      yAxis: { type: "value" },
      series: [
        {
          name: "销售额",
          type: "bar",
          data: data.daily.map((x) => x.revenueCny),
        },
        {
          name: "日利润",
          type: "line",
          smooth: true,
          data: data.daily.map((x) => x.profitCny),
        },
        {
          name: "广告费",
          type: "line",
          smooth: true,
          data: data.daily.map((x) => x.adSpendCny),
        },
      ],
    });
    const resize = () => chart.resize();
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      chart.dispose();
    };
  }, [data]);
  if (!data) return <div className="card empty">正在后台读取跨境利润缓存…</div>;
  const cny = (v: number) =>
    `¥${v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const rate = (v: number | null) =>
    v == null ? "历史样本不足" : `${(v * 100).toFixed(2)}%`;
  const incompleteRows = data.rows.filter((row) => !row.costComplete);
  const missingReasons = (row: CrossBorderReport["rows"][number]) => {
    const reasons: string[] = [];
    if (row.purchaseCostCny == null) reasons.push("采购成本未填写");
    if (row.weightKg == null) reasons.push("重量未填写");
    else if (row.freightUnitCny == null) reasons.push("RETS 货值/重量超范围（暂不校验尺寸）");
    if (row.estimatedPlatformFeesCny == null)
      reasons.push("历史佣金/收单费率不足");
    return reasons;
  };
  return (
    <>
      {costMessage && <p className="sync-message">{costMessage}</p>}
      {costEditor && <MissingCostEditor row={costEditor} close={()=>setCostEditor(null)} saved={async()=>{setCostEditor(null);try{await reload();setCostMessage("商品成本已保存，Finance 入账利润已重新核算。");}catch(e){setCostMessage(`成本已保存，重新核算失败：${String(e)}`);}}}/>}
      <FinanceSettlementView data={data.settlement} rate={data.rubPerCny} from={data.dateFrom} to={data.dateTo} onEditCost={sku=>void editCost(sku)}/>
      <h2>下单口径预估参考（未扣退货、取消，不代表入账利润）</h2>
      <div className="report-hero">
        <div>
          <span>销售额 CNY</span>
          <strong>{cny(data.revenueCny)}</strong>
          <small>{data.units} 件</small>
        </div>
        <div>
          <span>全店广告</span>
          <strong>{cny(data.adSpendCny)}</strong>
          <small>
            Performance {cny(data.performanceAdSpendCny)} · 星星商品 {cny(data.starsMembershipCny)}
          </small>
        </div>
        <div>
          <span>预估佣金 + 收单</span>
          <strong>{cny(data.estimatedPlatformFeesCny)}</strong>
          <small>
            佣金 {rate(data.commissionRate)} · 收单 {rate(data.acquiringRate)}
          </small>
        </div>
        <div>
          <span>采购 + 预估运费</span>
          <strong>{cny(data.purchaseAndFreightCny)}</strong>
          <small>缺 {data.missingCostSkus} 个 SKU</small>
        </div>
        <div>
          <span>实时预估利润</span>
          <strong>
            {data.profitCny == null
              ? "成本/历史费率未完整"
              : cny(data.profitCny)}
          </strong>
          <small>下单销售额口径</small>
        </div>
        <div>
          <span>Finance 平台入账净额</span>
          <strong>
            {data.financeAvailable ? cny(data.settledFinanceNetCny) : "—"}
          </strong>
          <small>含已入账费用及退款；银行卡到账未核实</small>
        </div>
      </div>
      <div className="sync-message">
        1 CNY = {Number(data.rubPerCny.toFixed(4))} RUB · 履约缓存 FBP{" "}
        {data.fbpOrders} / FBS {data.rfbsOrders} / WHD {data.whdOrders} ·{" "}
        {data.dateFrom} 至 {data.dateTo}
        <br />预估运费采用俄通收 RETS 2026.07.24 俄罗斯段，货值档位 ₽1500 / ₽7000 / ₽250000；对应 ¥{data.freightThresholdCny.toFixed(4)} / ¥{(7000/data.rubPerCny).toFixed(4)} / ¥{(250000/data.rubPerCny).toFixed(4)}。仅按实重计费，暂不校验尺寸，逐日 SKU 均价汇总；上方 Finance 实扣运费不套预估公式。
      </div>
      <section className="card report-chart-card">
        <div className="card-title">跨境销售额、广告与日利润趋势</div>
        <div id="cross-profit-trend" className="report-chart" />
      </section>
      {incompleteRows.length > 0 && (
        <section className="card table-card missing-cost-detail">
          <div className="section-heading">
            <div>
              <h2>未完整核算 SKU 明细</h2>
              <p>
                共 {incompleteRows.length} 个 SKU。点击“编辑成本”补录采购成本和重量，保存后自动重新核算。
                历史费率不足需要继续同步 Finance 结算样本。
              </p>
            </div>
            <span className="badge orange">利润暂不汇总这些商品</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>货号 / SKU</th>
                <th>图片</th>
                <th>商品</th>
                <th>销量</th>
                <th>当前成本</th>
                <th>重量 / 运费</th>
                <th>缺失原因</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {incompleteRows.map((row) => (
                <tr key={`missing-${row.sku}`}>
                  <td><b>{row.offerId || "—"}</b><small>{row.sku}</small></td>
                  <td>
                    <div className="cross-sku-photo">
                      暂无图片
                      {row.imageUrl && <img key={row.imageUrl} src={row.imageUrl} alt={row.productName || row.sku} loading="lazy" onError={e => { e.currentTarget.hidden = true; }} />}
                    </div>
                  </td>
                  <td style={{maxWidth: 340, overflowWrap: "anywhere"}}>{row.productName || "—"}</td>
                  <td>{row.units}</td>
                  <td>{row.purchaseCostCny == null ? "未填写" : cny(row.purchaseCostCny)}</td>
                  <td>
                    {row.weightKg == null ? "重量未填写" : `${row.weightKg} kg`}
                    <small>{row.freightUnitCny == null ? "运费未核算" : `${cny(row.freightUnitCny)} / 件`}</small>
                  </td>
                  <td>
                    <div className="missing-reasons">
                      {missingReasons(row).map((reason) => <span key={reason}>{reason}</span>)}
                    </div>
                  </td>
                  <td>
                    <button className="outline-button" disabled={!row.sku.trim()} onClick={() => {
                      setCostMessage("");
                      setCostEditor({
                        ...row, unitCost: row.purchaseCostCny,
                        missingPurchase: row.purchaseCostCny == null,
                        missingWeight: row.weightKg == null,
                        missingDimensions: false,
                        missingFirstMile: false,
                      });
                    }}>编辑成本</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <section className="card table-card report-detail">
        <table>
          <thead>
            <tr>
              <th>货号 / SKU</th>
              <th>销量 / 履约</th>
              <th>FBP / FBS / WHD</th>
              <th>销售额 CNY</th>
              <th>单件售价</th>
              <th>采购 / 重量</th>
              <th>加权件均跨境运费</th>
              <th>采购合计</th>
              <th>运费合计</th>
              <th>预估佣金+收单</th>
              <th>实时商品贡献</th>
              <th>Finance 对账</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((x) => (
              <tr key={x.sku}>
                <td>
                  <b>{x.offerId || "—"}</b>
                  <small>{x.sku}</small>
                </td>
                <td>
                  <b>{x.units}</b>
                  <small>履约单 {x.fulfillmentOrders}</small>
                </td>
                <td>
                  {x.fbpOrders} / {x.rfbsOrders} / {x.whdOrders}
                </td>
                <td>{cny(x.revenueCny)}</td>
                <td>{cny(x.sellingPriceCny)}</td>
                <td>
                  {x.purchaseCostCny == null ? "—" : cny(x.purchaseCostCny)}
                  <small>
                    {x.weightKg == null ? "重量未填" : `${x.weightKg} kg`}
                  </small>
                </td>
                <td>
                  {x.freightUnitCny == null
                    ? "超出区间/缺重量"
                    : cny(x.freightUnitCny)}
                </td>
                <td>
                  {x.purchaseTotalCny == null ? "—" : cny(x.purchaseTotalCny)}
                </td>
                <td>
                  {x.freightTotalCny == null ? "—" : cny(x.freightTotalCny)}
                </td>
                <td>
                  {x.estimatedPlatformFeesCny == null
                    ? "历史费率不足"
                    : cny(x.estimatedPlatformFeesCny)}
                </td>
                <td>
                  {x.contributionCny == null
                    ? "数据不足"
                    : cny(x.contributionCny)}
                </td>
                <td>
                  {x.financeSettledCny == null ? "—" : cny(x.financeSettledCny)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.rows.length && (
          <div className="empty">
            当前日期范围没有出单数据。请先同步 Seller 销量；Finance
            和广告分别用于费率、对账与全店广告。
          </div>
        )}
      </section>
    </>
  );
}

function AnalysisDetailView({
  tab,
  detail,
  money,
}: {
  tab: "daily" | "profit" | "series" | "weekly" | "cross";
  detail: AnalyticsDetail | null;
  money: (v: number) => string;
}) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [tab, detail]);
  const rows =
    tab === "daily"
      ? (detail?.dailyProducts ?? []).map((x) => [
          x.day,
          x.offerId || "—",
          x.sku,
          x.units,
          money(x.revenue),
          money(x.adSpend),
          x.adOrders,
          x.adCostPerOrder == null ? "—" : money(x.adCostPerOrder),
          x.tacos == null ? "—" : `${x.tacos.toFixed(2)}%`,
          x.costComplete && x.estimatedProfit != null
            ? money(x.estimatedProfit)
            : "缺少成本",
        ])
      : tab === "profit"
        ? (detail?.products ?? []).map((x) => [
            x.offerId || "—",
            x.sku,
            x.units,
            money(x.revenue),
            money(x.adSpend),
            x.costComplete ? money(x.estimatedProfit ?? 0) : "缺少成本",
          ])
        : tab === "series"
          ? (detail?.series ?? []).map((x) => [
              x.periodType,
              x.period,
              x.series,
              x.skuCount,
              x.units,
              money(x.revenue),
            ])
          : tab === "weekly"
            ? (detail?.weekly ?? []).map((x, i, all) => [
                x.period,
                x.units,
                money(x.revenue),
                money(x.adSpend),
                x.adOrders,
                `${x.adOrderShare.toFixed(2)}%`,
                `${x.acots.toFixed(2)}%`,
                x.returns,
                x.cancellations,
                all[i + 1]?.revenue
                  ? `${((x.revenue / all[i + 1].revenue - 1) * 100).toFixed(2)}%`
                  : "—",
                all[i + 1]?.units
                  ? `${((x.units / all[i + 1].units - 1) * 100).toFixed(2)}%`
                  : "—",
              ])
            : (detail?.products ?? []).map((x) => [
                x.offerId || "—",
                x.sku,
                x.units,
                money(x.revenue),
                x.crossBorderFreight == null
                  ? "缺少重量/不适用"
                  : money(x.crossBorderFreight),
                x.estimatedProfit == null || x.crossBorderFreight == null
                  ? "—"
                  : money(x.estimatedProfit - x.crossBorderFreight),
              ]);
  const headers =
    tab === "daily"
      ? [
          "日期",
          "货号",
          "Ozon SKU",
          "销量",
          "销售额",
          "广告费",
          "广告订单",
          "每单广告费",
          "TACOS",
          "当天预估利润",
        ]
      : tab === "profit"
        ? ["商品", "SKU / 货号", "销量", "销售额", "广告", "预估利润"]
        : tab === "series"
          ? ["粒度", "周期", "产品系列", "SKU 数", "销量", "销售额"]
          : tab === "weekly"
            ? [
                "周",
                "销量",
                "销售额",
                "广告花费",
                "广告订单",
                "广告单占比",
                "ACoTS",
                "退货",
                "取消",
                "销售额环比",
                "销量环比",
              ]
            : [
                "商品",
                "SKU / 货号",
                "销量",
                "销售额",
                "跨境运费",
                "扣运费后贡献",
              ];
  const pages = Math.max(1, Math.ceil(rows.length / 100)),
    visible = rows.slice(page * 100, page * 100 + 100);
  return (
    <>
      <section className="card table-card report-detail">
        <table>
          <thead>
            <tr>
              {headers.map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => (
              <tr key={i}>
                {row.map((value, j) => (
                  <td key={j}>
                    <b>{value}</b>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="empty">
            {detail
              ? "当前日期范围没有可汇总的真实数据。"
              : "正在从本地持久缓存读取明细…"}
          </div>
        )}
      </section>
      {tab === "weekly" && (detail?.weeklyDaily?.length ?? 0) > 0 && (
        <section className="card table-card report-detail">
          <div className="card-title">本周每日数据</div>
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>销量</th>
                <th>销售额</th>
                <th>广告花费</th>
                <th>广告订单</th>
                <th>广告单占比</th>
                <th>ACoTS</th>
                <th>退货</th>
                <th>取消</th>
              </tr>
            </thead>
            <tbody>
              {detail!.weeklyDaily.map((x) => (
                <tr key={x.day}>
                  <td>
                    <b>{x.day}</b>
                  </td>
                  <td>{x.units}</td>
                  <td>{money(x.revenue)}</td>
                  <td>{money(x.adSpend)}</td>
                  <td>{x.adOrders}</td>
                  <td>{x.adOrderShare.toFixed(2)}%</td>
                  <td>{x.acots.toFixed(2)}%</td>
                  <td>{x.returns}</td>
                  <td>{x.cancellations}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {rows.length > 100 && (
        <div className="table-pagination">
          <button disabled={page === 0} onClick={() => setPage(page - 1)}>
            上一页
          </button>
          <span>
            第 {page + 1} / {pages} 页 · 共 {rows.length} 条
          </span>
          <button
            disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </>
  );
}

export function AiPage({ range }: { range: DateRange }) {
  const [question, setQuestion] = useState(
      "请分析当前经营健康度、利润风险、广告效率，并给出按优先级排序的行动建议。",
    ),
    [answer, setAnswer] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const run = async () => {
    setBusy(true);
    setError("");
    try {
      setAnswer(await aiAnalysis(range, question));
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">LOCAL-FIRST AI ANALYST</span>
          <h1>AI 经营分析</h1>
          <p>基于当前店铺、日期范围和本地真实汇总生成经营建议</p>
        </div>
        <button
          className="dark-button"
          disabled={busy || !question.trim()}
          onClick={run}
        >
          <TrendingUp size={16} />
          {busy ? "分析中" : "开始分析"}
        </button>
      </header>
      <section className="card ai-panel">
        <div className="card-title">
          分析目标{" "}
          <span className="badge blue">
            {range.from} 至 {range.to}
          </span>
        </div>
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={5}
        />
        <p className="ai-privacy">
          仅发送经营汇总和销量前 20 的商品摘要，不发送 API
          密钥、订单号或买家信息。
        </p>
      </section>
      {error && (
        <div className="error-banner">
          <AlertTriangle />
          {error}
        </div>
      )}
      <section className="card ai-answer">
        <div className="card-title">分析结果</div>
        {answer ? (
          <div className="ai-copy">{answer}</div>
        ) : (
          <div className="empty">
            配置 OpenAI 兼容的 AI
            服务后，可在这里获得基于真实数据的诊断；系统不会用演示数据替代。
          </div>
        )}
      </section>
    </>
  );
}

export function SupplyPage() {
  const today = new Date().toISOString().slice(0, 10),
    later = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const [rows, setRows] = useState<SupplyOrder[]>([]),
    [plans, setPlans] = useState<SupplyClusterPlan[]>([]),
    [planQuery, setPlanQuery] = useState(""),
    [targetDays, setTargetDays] = useState(30),
    [planDrafts, setPlanDrafts] = useState<Record<string, string>>({}),
    [costSku, setCostSku] = useState(""),
    [sellingPriceRub, setSellingPriceRub] = useState(""),
    [showCostCalculator, setShowCostCalculator] = useState(false),
    [workflowMode, setWorkflowMode] = useState<"DIRECT" | "CROSSDOCK">("DIRECT"),
    [workflowCart, setWorkflowCart] = useState<Record<string, SupplyClusterPlan>>({}),
    [savedWorkflowDrafts, setSavedWorkflowDrafts] = useState<Array<{
      id: string;
      name: string;
      savedAt: string;
      mode: "DIRECT" | "CROSSDOCK";
      plans: SupplyClusterPlan[];
      quantities: Record<string, string>;
      crossdockAddress: string;
      selectedDropoffId: number | null;
    }>>([]),
    [directAddress] = useState("莫斯科（Ozon 系统分配目的仓）"),
    [crossdockAddress, setCrossdockAddress] = useState(""),
    [dropoffOptions, setDropoffOptions] = useState<SupplyDropoffOption[]>([]),
    [dropoffError, setDropoffError] = useState(""),
    [searchingDropoffs, setSearchingDropoffs] = useState(false),
    [selectedDropoffId, setSelectedDropoffId] = useState<number | null>(null),
    [createdDrafts, setCreatedDrafts] = useState<SupplyDraftCreated[]>([]),
    [existingDraftId, setExistingDraftId] = useState(""),
    [draftStatuses, setDraftStatuses] = useState<SupplyDraftStatus[]>([]),
    [draftSlots, setDraftSlots] = useState<Record<number, SupplyTimeslot[]>>({}),
    [clusterComparison, setClusterComparison] = useState<Record<string, { earliest?: string; draftId?: number; message: string }>>({}),
    [draftSlotMessages, setDraftSlotMessages] = useState<Record<number, string>>({}),
    [monitorEnabled, setMonitorEnabled] = useState(false),
    [monitorMinutes, setMonitorMinutes] = useState<30 | 60>(30),
    [monitorTarget, setMonitorTarget] = useState(""),
    [monitorStatus, setMonitorStatus] = useState("尚未开启时段监控"),
    [lastMonitorAt, setLastMonitorAt] = useState(""),
    [selected, setSelected] = useState<SupplyOrder | null>(null),
    [itemOrder, setItemOrder] = useState<SupplyOrder | null>(null),
    [cargoOrder, setCargoOrder] = useState<SupplyOrder | null>(null),
    [orderItems, setOrderItems] = useState<SupplyOrderItem[]>([]),
    [itemWarning, setItemWarning] = useState(""),
    [itemsCachedAt, setItemsCachedAt] = useState(""),
    [itemsFromCache, setItemsFromCache] = useState(false),
    [itemProgress, setItemProgress] = useState<SupplyOrderItemsProgress>({ status: "idle", total: 0, completed: 0, stage: "", message: "" }),
    [itemsBusy, setItemsBusy] = useState<number | null>(null),
    [cargoAction, setCargoAction] = useState<"" | "excel" | "labels">(""),
    [supplyView, setSupplyView] = useState<"plan" | "orders">("plan"),
    [slots, setSlots] = useState<SupplyTimeslot[]>([]),
    [from, setFrom] = useState(today),
    [to, setTo] = useState(later),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const mounted = useRef(true);
  const load = async () => {
    setBusy(true);
    setError("");
    try {
      const next = await supplyOrders();
      if (mounted.current) setRows(next);
    } catch (e) {
      if (mounted.current) setError(String(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const loadPlans = async () => {
    setError("");
    try {
      const next = await supplyClusterPlans(targetDays, planQuery);
      if (mounted.current) setPlans(next);
    } catch (e) {
      if (mounted.current) setError(String(e));
    }
  };
  useEffect(() => {
    mounted.current = true;
    void load();
    void loadPlans();
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem("ozon-supply-cost-calculator-v1") || "{}") as { sku?: string; price?: string };
      if (saved.sku) setCostSku(saved.sku);
      if (saved.price) setSellingPriceRub(saved.price);
    } catch { /* 损坏的本地测算配置不影响约仓 */ }
  }, []);
  useEffect(() => {
    try {
      const library = JSON.parse(window.localStorage.getItem("ozon-supply-workflow-drafts-v2") || "[]") as typeof savedWorkflowDrafts;
      if (Array.isArray(library)) setSavedWorkflowDrafts(library);
      const raw = window.localStorage.getItem("ozon-supply-workflow-draft-v1");
      if (!raw) return;
      const saved = JSON.parse(raw) as { mode?: "DIRECT" | "CROSSDOCK"; plans?: SupplyClusterPlan[]; quantities?: Record<string, string>; monitorMinutes?: 30 | 60; monitorTarget?: string; crossdockAddress?: string; selectedDropoffId?: number | null };
      if (saved.mode) setWorkflowMode(saved.mode);
      if (saved.plans) setWorkflowCart(Object.fromEntries(saved.plans.map((plan) => [planKey(plan), plan])));
      if (saved.quantities) setPlanDrafts(saved.quantities);
      if (saved.crossdockAddress) setCrossdockAddress(saved.crossdockAddress);
      if (saved.selectedDropoffId) setSelectedDropoffId(saved.selectedDropoffId);
      if (saved.monitorMinutes === 30 || saved.monitorMinutes === 60) setMonitorMinutes(saved.monitorMinutes);
      if (saved.monitorTarget) setMonitorTarget(saved.monitorTarget);
    } catch { /* 损坏的草稿不应阻塞约仓页面 */ }
  }, []);
  const planKey = (plan: SupplyClusterPlan) => `${plan.sku}|${plan.macrolocalClusterId}`;
  const draftClusterNames: Record<string, string> = {};
  for (const row of [...plans, ...Object.values(workflowCart)]) {
    if (row.clusterName) draftClusterNames[row.macrolocalClusterId] = row.clusterName;
  }
  for (const draft of draftStatuses) for (const row of draft.productChecks ?? []) {
    if (row.clusterName) draftClusterNames[row.clusterId] = row.clusterName;
  }
  const isMoscowPlan = (plan: SupplyClusterPlan) => /莫斯科|Москва/i.test(plan.clusterName);
  const visibleWorkflowPlans = plans.filter((plan) => workflowMode === "DIRECT" ? isMoscowPlan(plan) : true);
  const selectedWorkflowPlans = Object.values(workflowCart).filter((plan) => workflowMode === "DIRECT" ? isMoscowPlan(plan) : true);
  const selectedWorkflowQuantity = selectedWorkflowPlans.reduce((sum, plan) => sum + Math.max(0, Number(planDrafts[planKey(plan)] ?? plan.plannedQty) || 0), 0);
  const selectedWorkflowClusters = new Set(selectedWorkflowPlans.map((plan) => plan.clusterName)).size;
  const costProducts = [...new Map((selectedWorkflowPlans.length ? selectedWorkflowPlans : visibleWorkflowPlans).map((plan) => [plan.sku, plan])).values()];
  const effectiveCostSku = costProducts.some((plan) => plan.sku === costSku) ? costSku : (costProducts[0]?.sku ?? "");
  const costProduct = plans.find((plan) => plan.sku === effectiveCostSku) ?? null;
  const costClusterPlans = visibleWorkflowPlans.filter((plan) => plan.sku === effectiveCostSku);
  const priceValue = Math.max(0, Number(sellingPriceRub) || 0);
  const priceBand: "under300" | "over300" = priceValue > 300 ? "over300" : "under300";
  useEffect(() => {
    window.localStorage.setItem("ozon-supply-cost-calculator-v1", JSON.stringify({ sku: effectiveCostSku, price: sellingPriceRub, savedAt: new Date().toISOString() }));
  }, [effectiveCostSku, sellingPriceRub]);
  const selectedDropoff = dropoffOptions.find((option) => option.warehouseId === selectedDropoffId) ?? null;
  const persistMonitorChoice = (target: string, minutes: 30 | 60) => {
    try {
      const key = "ozon-supply-workflow-draft-v1";
      const saved = JSON.parse(window.localStorage.getItem(key) || "{}") as Record<string, unknown>;
      window.localStorage.setItem(key, JSON.stringify({ ...saved, monitorTarget: target, monitorMinutes: minutes }));
    } catch { /* 监控偏好保存失败不应阻塞查询 */ }
  };
  const draftWarehouseSelections = (draft: SupplyDraftStatus) => {
    const byCluster = new Map<string, { macrolocalClusterId: string; storageWarehouseId: number }>();
    draft.destinations.forEach((destination) => {
      if (!byCluster.has(destination.macrolocalClusterId)) {
        byCluster.set(destination.macrolocalClusterId, {
          macrolocalClusterId: destination.macrolocalClusterId,
          storageWarehouseId: destination.storageWarehouseId,
        });
      }
    });
    return [...byCluster.values()];
  };
  const saveWorkflowDraft = () => {
    if (!selectedWorkflowPlans.length) { setError("请先选择至少一个产品并填写数量"); return; }
    const invalid = selectedWorkflowPlans.some((plan) => !Number.isInteger(Number(planDrafts[planKey(plan)] ?? plan.plannedQty)) || Number(planDrafts[planKey(plan)] ?? plan.plannedQty) <= 0);
    if (invalid) { setError("已选产品的数量必须是大于 0 的整数"); return; }
    if (workflowMode === "CROSSDOCK" && !crossdockAddress.trim()) { setError("越库必须先选择或填写集中配送地址"); return; }
    const savedAt = new Date().toISOString();
    const draft = {
      id: `${Date.now()}`,
      name: `${workflowMode === "DIRECT" ? "直送" : "多集群越库"} · ${new Set(selectedWorkflowPlans.map((plan) => plan.sku)).size} 个 SKU · ${selectedWorkflowQuantity} 件`,
      savedAt,
      mode: workflowMode,
      plans: selectedWorkflowPlans,
      quantities: Object.fromEntries(selectedWorkflowPlans.map((plan) => [planKey(plan), String(planDrafts[planKey(plan)] ?? plan.plannedQty)])),
      crossdockAddress,
      selectedDropoffId,
    };
    const nextDrafts = [draft, ...savedWorkflowDrafts].slice(0, 20);
    setSavedWorkflowDrafts(nextDrafts);
    window.localStorage.setItem("ozon-supply-workflow-drafts-v2", JSON.stringify(nextDrafts));
    window.localStorage.setItem("ozon-supply-workflow-draft-v1", JSON.stringify({ ...draft, monitorMinutes, monitorTarget }));
    setMonitorStatus(`${draft.name}，已保存到草稿箱`);
    setError("");
  };
  const restoreWorkflowDraft = (draft: typeof savedWorkflowDrafts[number]) => {
    setWorkflowMode(draft.mode);
    setWorkflowCart(Object.fromEntries(draft.plans.map((plan) => [planKey(plan), plan])));
    setPlanDrafts((old) => ({ ...old, ...draft.quantities }));
    setCrossdockAddress(draft.crossdockAddress || "");
    setSelectedDropoffId(draft.selectedDropoffId ?? null);
    setMonitorStatus(`已恢复：${draft.name}`);
    setError("");
  };
  const removeWorkflowDraft = (draftId: string) => {
    const next = savedWorkflowDrafts.filter((draft) => draft.id !== draftId);
    setSavedWorkflowDrafts(next);
    window.localStorage.setItem("ozon-supply-workflow-drafts-v2", JSON.stringify(next));
  };
  const searchDropoffs = async () => {
    if (crossdockAddress.trim().length < 4) { setDropoffError("请输入至少 4 个字符搜索 Ozon 越库发货点"); return; }
    setBusy(true); setSearchingDropoffs(true); setDropoffError("");
    try {
      const options = await searchSupplyDropoffs(crossdockAddress);
      setDropoffOptions(options);
      if (!options.length) setDropoffError("Ozon 未返回匹配发货点，请缩短搜索词或使用城市、仓库名称重新搜索。");
    }
    catch (e) { setDropoffError(String(e)); }
    finally { setBusy(false); setSearchingDropoffs(false); }
  };
  const createRemoteDrafts = async () => {
    if (!selectedWorkflowPlans.length) { setError("请先选择产品和数量"); return; }
    if (workflowMode === "CROSSDOCK" && !selectedDropoffId) { setError("请先联网搜索并选择 Ozon 越库发货点"); return; }
    const grouped = new Map<string, Array<{ sku: string; quantity: number }>>();
    for (const plan of selectedWorkflowPlans) {
      const quantity = Number(planDrafts[planKey(plan)] ?? plan.plannedQty);
      if (!Number.isInteger(quantity) || quantity <= 0) { setError(`SKU ${plan.sku} 的数量必须是大于 0 的整数`); return; }
      const items = grouped.get(plan.macrolocalClusterId) ?? [];
      items.push({ sku: plan.sku, quantity }); grouped.set(plan.macrolocalClusterId, items);
    }
    const confirmation = window.prompt(workflowMode === "CROSSDOCK"
      ? `即将在 Ozon 创建 1 个多集群越库草稿，包含 ${grouped.size} 个集群、${selectedWorkflowPlans.length} 行商品、共 ${selectedWorkflowQuantity} 件。写请求不会自动重试。\n请输入“确认创建草稿”继续：`
      : `即将在 Ozon 创建 ${grouped.size} 个直送草稿。写请求不会自动重试。\n请输入“确认创建草稿”继续：`);
    if (confirmation !== "确认创建草稿") return;
    setBusy(true); setError("");
    try {
      const next = await createSupplyWorkflowDrafts(workflowMode, [...grouped].map(([macrolocalClusterId, items]) => ({ macrolocalClusterId, items })), selectedDropoffId, selectedDropoff?.warehouseType ?? null, confirmation);
      setCreatedDrafts(next); saveWorkflowDraft();
      if (workflowMode === "CROSSDOCK" && next.length === 1) { const target = `draft:${next[0].draftId}`; setMonitorTarget(target); persistMonitorChoice(target, monitorMinutes); }
      setMonitorStatus(workflowMode === "CROSSDOCK" ? `Ozon 已创建 1 个多集群越库草稿（${grouped.size} 个集群）。请等待平台校验并分配内部转运路由。` : `Ozon 已创建 ${next.length} 个直送草稿。请等待平台校验并分配接收仓。`);
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  };
  const refreshDraftStatuses = async (existingId?: number) => {
    if (!existingId && !createdDrafts.length) return;
    if (existingId !== undefined && (!Number.isSafeInteger(existingId) || existingId <= 0)) { setError("请输入有效的 Ozon 草稿 ID"); return; }
    setBusy(true); setError("");
    try {
      const groups = new Map<string, Array<{ sku: string; quantity: number }>>();
      for (const plan of selectedWorkflowPlans) {
        const items = groups.get(plan.macrolocalClusterId) ?? [];
        items.push({ sku: plan.sku, quantity: Number(planDrafts[planKey(plan)] ?? plan.plannedQty) }); groups.set(plan.macrolocalClusterId, items);
      }
      const results=await supplyWorkflowDraftStatus(existingId ? [existingId] : createdDrafts.map((draft) => draft.draftId), [...groups].map(([macrolocalClusterId, items]) => ({ macrolocalClusterId, items })));
      setDraftStatuses(results);
      if (existingId) setCreatedDrafts(results.map((draft)=>({draftId:draft.draftId,macrolocalClusterId:[...new Set(draft.productChecks.map((r)=>r.clusterId))].join(", "),status:draft.status,message:draft.message})));
    }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  };
  const queryDraftSlots = async (draft: SupplyDraftStatus) => {
    const destinations = draftWarehouseSelections(draft);
    if (destinations.length < draft.clusterCount) { setError(`草稿包含 ${draft.clusterCount} 个集群，仅 ${destinations.length} 个返回可用路线。请先核对商品数量校验与未返回路线的集群，不能漏传集群查询时段（INVALID_CLUSTERS_COUNT）`); return; }
    if (!destinations.length) { setError(`草稿 ${draft.draftId} 尚未返回可用配送路线，请稍后刷新校验结果`); return; }
    const supplyType = destinations.length > 1 ? "MULTI_CLUSTER" : workflowMode;
    setBusy(true); setError(""); setDraftSlotMessages((old) => ({ ...old, [draft.draftId]: `正在查询 ${destinations.length} 个集群的可预约时段…` }));
    try {
      const next = await supplyWorkflowDraftTimeslots(draft.draftId, supplyType, destinations, from, to);
      setDraftSlots((old) => ({ ...old, [draft.draftId]: next }));
      setDraftSlotMessages((old) => ({ ...old, [draft.draftId]: next.length ? `找到 ${next.length} 个可预约时段` : `${from} 至 ${to} 暂无可预约时段` }));
    }
    catch (e) { setError(String(e)); setDraftSlotMessages((old) => ({ ...old, [draft.draftId]: `查询失败：${String(e)}` })); }
    finally { setBusy(false); }
  };
  const comparisonKey = (draftId: number, scenario: string) =>
    JSON.stringify([draftId, selectedDropoffId, from, to, scenario]);
  const compareClusterSlots = async (draft: SupplyDraftStatus, scenarios: string[]) => {
    if (!selectedDropoffId || !from || !to || from > to) return;
    const groups = new Map<string, Map<string, number>>();
    for (const row of draft.productChecks) {
      if (!row.clusterId || !row.sku || !row.plannedQuantity || row.plannedQuantity <= 0) continue;
      const items = groups.get(row.clusterId) ?? new Map<string, number>();
      items.set(row.sku, (items.get(row.sku) ?? 0) + row.plannedQuantity);
      groups.set(row.clusterId, items);
    }
    if (groups.size !== draft.clusterCount || draft.planSource !== "创建草稿时的提交快照") {
      setError("对比需要完整的原始配货快照，请从当前配货篮重新创建越库草稿后查询。");
      return;
    }
    const pending = scenarios.filter(scenario => !clusterComparison[comparisonKey(draft.draftId, scenario)]?.draftId);
    if (pending.length && !window.confirm(`将在当前选择的越库发货点创建 ${pending.length} 个 Ozon 对比草稿。只查询时段，不提交预约。是否继续？`)) return;
    setBusy(true);
    setError("");
    try {
      for (const scenario of scenarios) {
        const key = comparisonKey(draft.draftId, scenario);
        let draftId = clusterComparison[key]?.draftId;
        const record = (message: string, earliest?: string) =>
          setClusterComparison(old => ({...old,[key]:{draftId,message,earliest}}));
        record("查询中…");
        try {
          if (!draftId) {
            const selection = [...groups].filter(([id]) => scenario === "all" || (scenario.startsWith("-") ? id !== scenario.slice(1) : id === scenario));
            const [created] = await createSupplyWorkflowDrafts("CROSSDOCK", selection.map(([macrolocalClusterId, items]) => ({
              macrolocalClusterId, items: [...items].map(([sku,quantity])=>({sku,quantity})),
            })), selectedDropoffId, selectedDropoff?.warehouseType ?? null, "确认创建草稿");
            if (!created?.draftId) throw new Error("平台未返回草稿 ID");
            draftId = created.draftId;
          }
          record("等待平台校验…");
          for (let attempt = 0; attempt < 5; attempt++) {
            const [status] = await supplyWorkflowDraftStatus([draftId], []);
            if (status?.status === "FAILED") throw new Error(status.message || status.errorReasons.join("、") || "平台校验失败");
            const destinations = status ? draftWarehouseSelections(status) : [];
            if (status?.clusterCount && destinations.length === status.clusterCount) {
              const slots = await supplyWorkflowDraftTimeslots(draftId, "MULTI_CLUSTER", destinations, from, to);
              const earliest = slots.map(slot=>slot.from).filter(Boolean).sort()[0];
              record(earliest ? "已查询" : "所选日期内无可约时段", earliest);
              break;
            }
            if (attempt === 4) record("路线尚未就绪，稍后可再次查询此草稿");
            else await new Promise(resolve=>setTimeout(resolve, 1500));
          }
        } catch (error) {
          record(String(error));
        }
      }
    } finally {setBusy(false);}
  };
  const finalizeDraft = async (draft: SupplyDraftStatus, slot: SupplyTimeslot) => {
    const destinations = draftWarehouseSelections(draft); if (!destinations.length) return;
    const supplyType = destinations.length > 1 ? "MULTI_CLUSTER" : workflowMode;
    const confirmation = window.prompt(`将草稿 ${draft.draftId} 的 ${destinations.length} 个集群统一预约到 ${slot.from}—${slot.to}。\n请输入“确认约仓”继续：`);
    if (confirmation !== "确认约仓") return;
    setBusy(true); setError("");
    try { window.alert(await createSupplyFromWorkflowDraft(draft.draftId, supplyType, destinations, slot.from, slot.to, confirmation)); await load(); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  };
  const queryWorkflowSlots = async (silent = false) => {
    const expected = workflowMode === "DIRECT" ? "直送" : "越库";
    if (silent && !monitorTarget) { setMonitorStatus("请选择一份草稿或供应单后再开启自动监控"); return false; }
    const readyDrafts = draftStatuses.filter((draft) => draft.destinations.length > 0 && (!silent || monitorTarget === `draft:${draft.draftId}`));
    if (readyDrafts.length) {
      try {
        const results = await Promise.all(readyDrafts.map(async (draft) => {
          const destinations = draftWarehouseSelections(draft);
          const supplyType = destinations.length > 1 ? "MULTI_CLUSTER" : workflowMode;
          return { draft, slots: await supplyWorkflowDraftTimeslots(draft.draftId, supplyType, destinations, from, to) };
        }));
        const nextSlots: Record<number, SupplyTimeslot[]> = {};
        results.forEach(({ draft, slots }) => { nextSlots[draft.draftId] = slots; });
        setDraftSlots(nextSlots); setLastMonitorAt(new Date().toLocaleString("zh-CN", { hour12: false }));
        const available = results.find((result) => result.slots.length > 0);
        if (available) {
          setMonitorStatus(`草稿 ${available.draft.draftId} 发现 ${available.slots.length} 个可预约时段`);
          if (silent && "Notification" in window && Notification.permission === "granted") new Notification("Ozon 越库草稿发现可用时段", { body: `草稿 ${available.draft.draftId} 有 ${available.slots.length} 个时段，请打开约仓计划确认。` });
          return true;
        }
        setMonitorStatus(`草稿 ${readyDrafts[0]?.draftId} 当前没有可预约时段`);
        return false;
      } catch (e) { setMonitorStatus(`草稿时段检查失败：${String(e)}`); return false; }
    }
    if (draftStatuses.length && (!silent || monitorTarget.startsWith("draft:"))) {
      const blocked = silent ? draftStatuses.find((draft) => monitorTarget === `draft:${draft.draftId}`) : draftStatuses[0];
      setMonitorStatus(blocked
        ? `草稿 ${blocked.draftId} 尚无内部转运路由，无法查询集中配送地址的时段：${blocked.message || "请重新读取草稿校验结果"}`
        : "所选草稿不存在，请重新选择监控对象");
      return false;
    }
    const targets = rows.filter((row) => row.supplyType === expected && (!silent || monitorTarget === `order:${row.orderId}`));
    if (!targets.length) {
      setMonitorStatus(silent ? "所选监控对象当前不存在或尚未完成校验，请重新选择" : `${expected}暂无已生成的活动供应单；请先完成 Ozon 草稿校验并生成供应单。`);
      return false;
    }
    try {
      const results = await Promise.all(targets.map(async (row) => ({ row, slots: await supplyTimeslots(row.orderId, from, to) })));
      const available = results.find((result) => result.slots.length > 0);
      setLastMonitorAt(new Date().toLocaleString("zh-CN", { hour12: false }));
      if (available) {
        setSelected(available.row); setSlots(available.slots); setSupplyView("orders");
        setMonitorStatus(`发现 ${available.slots.length} 个可预约时段：${available.row.orderNumber || available.row.orderId}`);
        if (silent && "Notification" in window && Notification.permission === "granted") new Notification("Ozon 约仓发现可用时段", { body: `${expected}供应单 ${available.row.orderNumber || available.row.orderId} 有 ${available.slots.length} 个时段可预约。` });
        return true;
      }
      setMonitorStatus(silent ? `供应单 ${targets[0].orderNumber || targets[0].orderId} 当前没有可预约时段` : `已检查 ${targets.length} 个${expected}供应单，当前没有可预约时段`);
      return false;
    } catch (e) { setMonitorStatus(`时段检查失败：${String(e)}`); return false; }
  };
  useEffect(() => {
    if (!monitorEnabled || workflowMode !== "CROSSDOCK") return;
    if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
    void queryWorkflowSlots(true);
    const timer = window.setInterval(() => void queryWorkflowSlots(true), monitorMinutes * 60000);
    return () => window.clearInterval(timer);
  }, [monitorEnabled, monitorMinutes, monitorTarget, workflowMode, rows.length, draftStatuses.length, from, to]);
  const findSlots = async (row: SupplyOrder) => {
    setSelected(row);
    setBusy(true);
    setError("");
    try {
      const next = await supplyTimeslots(row.orderId, from, to);
      if (mounted.current) setSlots(next);
    } catch (e) {
      if (mounted.current) setError(String(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const findItems = async (row: SupplyOrder, refresh = false) => {
    setItemOrder(row);
    setItemsBusy(row.orderId);
    setItemWarning("");
    setItemProgress({ status: "running", total: 1, completed: 0, stage: "queued", message: refresh ? "准备重新读取 Ozon" : "正在检查本地缓存" });
    setError("");
    try {
      const result = await supplyOrderItems(row.orderId, refresh);
      if (mounted.current) {
        setOrderItems(result.rows);
        setItemWarning(result.warning);
        setItemsCachedAt(result.cachedAt);
        setItemsFromCache(result.fromCache);
        setItemProgress(await supplyOrderItemsProgress(row.orderId));
      }
    } catch (e) {
      if (mounted.current) {
        setOrderItems([]);
        setError(String(e));
      }
    } finally {
      if (mounted.current) setItemsBusy(null);
    }
  };
  useEffect(() => {
    if (!itemOrder || itemsBusy === null) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const progress = await supplyOrderItemsProgress(itemOrder.orderId);
        if (!cancelled) setItemProgress(progress);
      } catch { /* 主请求负责展示错误 */ }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 350);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [itemOrder?.orderId, itemsBusy]);
  const book = async (slot: SupplyTimeslot) => {
    if (!selected) return;
    const warehouseZone = selected.timezoneName || "UTC";
    const prompt = `确认预约供应单 ${selected.orderNumber || selected.orderId}\n仓库当地时间：${zonedRange(slot.from, slot.to, warehouseZone)}（${warehouseZone}）\n中国时间：${zonedRange(slot.from, slot.to, "Asia/Shanghai")}\n\n该操作将使用 Ozon API 原始 UTC 时间提交，不会发生二次偏移，也不会自动重试。请输入“确认预约”继续：`;
    if (window.prompt(prompt) !== "确认预约") return;
    setBusy(true);
    try {
      const result = await bookSupplyTimeslot(
        selected.orderId,
        slot.from,
        slot.to,
        "确认预约",
      );
      if (mounted.current) {
        alert(result);
        await load();
      }
    } catch (e) {
      if (mounted.current) setError(String(e));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const [stampingBoxLabels, setStampingBoxLabels] = useState(false);
  const stampBoxLabels = async (file: File) => {
    setStampingBoxLabels(true);
    setError("");
    try {
      const message = await stampSupplyBoxLabels(file);
      if (mounted.current) window.alert(message);
    } catch (e) {
      if (mounted.current) setError(String(e));
    } finally {
      if (mounted.current) setStampingBoxLabels(false);
    }
  };
  const runCargoAction = async (kind: "excel" | "labels") => {
    if (!itemOrder) return;
    setCargoAction(kind);
    setError("");
    try {
      const message = kind === "excel"
        ? await exportSupplyCargoMarks(itemOrder.orderId)
        : await downloadSupplyCargoLabels(itemOrder.orderId);
      if (mounted.current) window.alert(message);
    } catch (e) {
      if (mounted.current) setError(String(e));
    } finally {
      if (mounted.current) setCargoAction("");
    }
  };
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">FBO SUPPLY APPOINTMENTS</span>
          <h1>约仓计划</h1>
          <p>箱唛按 越库或直送 → 当前店铺 → 供应单号 归档，PDF 同时生成 ZIP 压缩包</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <label className="outline-button" aria-busy={stampingBoxLabels}>
            <FileDown size={16} />{stampingBoxLabels ? "正在生成标签…" : "从 Excel 生成带箱号标签"}
            <input type="file" accept=".xlsx" disabled={stampingBoxLabels}
              style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
              aria-label="从 Excel 生成带箱号标签"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void stampBoxLabels(file);
              }} />
          </label>
          <button className="dark-button" onClick={load} disabled={busy}>
            <RefreshCw size={16} />
            {busy ? "请求中" : "读取供应单"}
          </button>
        </div>
      </header>
      {error && (
        <div className="error-banner">
          <AlertTriangle />
          {error}
        </div>
      )}
      <section className="supply-command-card">
        <div className="supply-command-summary">
          <span><small>库存计划</small><b>{plans.length}</b><em>条候选集群</em></span>
          <span><small>活动供应单</small><b>{rows.length}</b><em>可查询与预约</em></span>
          <span><small>当前选择</small><b>{selectedWorkflowClusters || "—"}</b><em>{selectedWorkflowPlans.length ? `${selectedWorkflowPlans.length} 行商品 · ${selectedWorkflowQuantity} 件` : "尚未选择计划"}</em></span>
        </div>
        <div className="supply-view-switch" role="tablist" aria-label="约仓工作区">
          <button className={supplyView === "plan" ? "active" : ""} onClick={() => setSupplyView("plan")}><PackageSearch size={16} /><span>计划生成<small>按库存集群确定数量</small></span></button>
          <button className={supplyView === "orders" ? "active" : ""} onClick={() => setSupplyView("orders")}><CalendarDays size={16} /><span>供应单预约<small>查时段、货品与箱唛</small></span></button>
        </div>
      </section>
      {supplyView === "plan" && <section className="card supply-workflow-hub">
        <div className="supply-mode-tabs" role="tablist" aria-label="约仓模式">
          <button className={workflowMode === "DIRECT" ? "active" : ""} onClick={() => { setWorkflowMode("DIRECT"); setMonitorEnabled(false); }}>
            <MapPin size={19}/><span><b>模块一 · 直送</b><small>仅莫斯科地址 · 选择产品数量 · 查询送仓时间</small></span>
          </button>
          <button className={workflowMode === "CROSSDOCK" ? "active" : ""} onClick={() => setWorkflowMode("CROSSDOCK")}>
            <Truck size={19}/><span><b>模块二 · 越库</b><small>按集群配货 · 集中配送 · 草稿与自动查时段</small></span>
          </button>
        </div>
        <div className="supply-workflow-summary">
          <span><small>配送模式</small><b>{workflowMode === "DIRECT" ? "莫斯科直送" : "多集群越库"}</b></span>
          <span><small>已选商品行</small><b>{selectedWorkflowPlans.length}</b></span>
          <span><small>配送集群</small><b>{selectedWorkflowClusters}</b></span>
          <span><small>合计数量</small><b>{selectedWorkflowQuantity}</b></span>
        </div>
        <div className="supply-address-row">
          {workflowMode === "DIRECT" ? <label>直送地址<select value={directAddress} disabled><option>{directAddress}</option></select><small>直送仅允许选择莫斯科，由 Ozon 草稿返回具体目的仓。</small></label>
            : <><label>集中配送地址（实际送货及预约地址）<div className="supply-dropoff-search"><input value={crossdockAddress} disabled={searchingDropoffs} onChange={(e) => { setCrossdockAddress(e.target.value); setSelectedDropoffId(null); setDropoffOptions([]); setDropoffError(""); }} placeholder="输入城市、街道或仓库名称"/><button className="outline-button" disabled={busy} onClick={() => void searchDropoffs()}>{searchingDropoffs ? "查询中，连接失败会重试…" : "联网搜索"}</button></div><small>必须从 Ozon 返回的越库配送点中选择；所有集群统一送到这里，预约时间也以这里为准。</small></label>
              {dropoffError && <div className="error-banner" role="alert">{dropoffError}</div>}
              {!!dropoffOptions.length && <div className="supply-dropoff-options">{dropoffOptions.map((option) => <button key={option.warehouseId} className={selectedDropoffId === option.warehouseId ? "active" : ""} onClick={() => { setSelectedDropoffId(option.warehouseId); setCrossdockAddress(`${option.name} · ${option.address}`); }}><b>{option.name || `发货点 ${option.warehouseId}`}</b><small>{option.address}</small></button>)}</div>}</>}
        </div>
        <div className="supply-workflow-actions">
          <button className="outline-button" onClick={saveWorkflowDraft}><Save size={15}/>保存草稿</button>
          <label>已有草稿 ID<input value={existingDraftId} onChange={(event)=>setExistingDraftId(event.target.value)} placeholder="例如 132147089" inputMode="numeric" style={{width:130,padding:8,border:"1px solid #dce4ef",borderRadius:8}}/></label><button className="outline-button" disabled={busy || !existingDraftId.trim()} onClick={()=>void refreshDraftStatuses(Number(existingDraftId))}><RefreshCw size={14}/>读取已有草稿</button>
          <button className="outline-button" disabled={busy || !selectedWorkflowPlans.length} onClick={() => void createRemoteDrafts()}><Plus size={15}/>{busy ? "提交中" : "创建 Ozon 草稿"}</button>
          <button className="dark-button" disabled={busy} onClick={() => void queryWorkflowSlots(false)}><Search size={15}/>统一查询配送时间</button>
          {workflowMode === "CROSSDOCK" && <>
            <label>监控对象<select value={monitorTarget} onChange={(e) => { const target = e.target.value; setMonitorTarget(target); persistMonitorChoice(target, monitorMinutes); setMonitorEnabled(false); setMonitorStatus(target ? "已选择监控对象，开启后仅检查这一份" : "请选择一份草稿或供应单"); }}><option value="">请选择一份</option>{draftStatuses.map((draft) => <option key={`draft-${draft.draftId}`} value={`draft:${draft.draftId}`}>草稿 {draft.draftId} · {draft.status || "校验中"}</option>)}{rows.filter((row) => row.supplyType === "越库").map((row) => <option key={`order-${row.orderId}`} value={`order:${row.orderId}`}>供应单 {row.orderNumber || row.orderId}</option>)}</select></label>
            <label>自动检查<select value={monitorMinutes} onChange={(e) => { const minutes = Number(e.target.value) as 30 | 60; setMonitorMinutes(minutes); persistMonitorChoice(monitorTarget, minutes); }}><option value={30}>每 30 分钟</option><option value={60}>每 1 小时</option></select></label>
            <label className="supply-monitor-check"><input type="checkbox" checked={monitorEnabled} onChange={(e) => { if (e.target.checked && !monitorTarget) { setError("请先选择要监控的草稿或供应单"); return; } setError(""); setMonitorEnabled(e.target.checked); }}/>仅监控所选对象并提醒</label>
          </>}
        </div>
        <div className={`supply-monitor-state ${monitorEnabled ? "active" : ""}`}><Clock3 size={16}/><span>{monitorStatus}{lastMonitorAt ? ` · 最近检查 ${lastMonitorAt}` : ""}</span></div>
        {!!createdDrafts.length && <><div className="supply-created-drafts">{createdDrafts.map((draft) => <span key={draft.draftId}><b>草稿 {draft.draftId}</b><small>包含集群 {ozonClusterIdsLabel(draft.macrolocalClusterId, draftClusterNames)}{draft.status ? ` · ${draft.status}` : ""}</small></span>)}</div><button className="outline-button supply-draft-refresh" disabled={busy} onClick={() => void refreshDraftStatuses()}><RefreshCw size={14}/>读取草稿校验与平台路由</button></>}
        {!!draftStatuses.length && <div className="supply-draft-statuses">{draftStatuses.map((draft) => <article key={draft.draftId}>
          <header><div><b>草稿 {draft.draftId}</b><small>{draft.status || "校验中"}{draft.message ? ` · ${ozonDraftErrorLabel(draft.message, draftClusterNames)}` : ""}</small></div><button className="outline-button" disabled={busy || !draft.destinations.length} title={!draft.destinations.length ? "Ozon 尚未返回可用配送路线" : ""} onClick={() => void queryDraftSlots(draft)}>{draft.destinations.length ? "查询集中配送时段" : draft.status === "FAILED" ? "草稿校验失败" : "等待配送路线"}</button></header>
          <div className="supply-draft-diagnostics"><span>集群 {draft.clusterCount}</span><span>可用路线 {draft.destinations.length}</span>{!!draft.clustersWithoutWarehouses.length && <span className="warning">未返回路线集群 {draft.clustersWithoutWarehouses.length}</span>}</div>
          {!!draft.clustersWithoutWarehouses.length && <div className="supply-monitor-state"><AlertTriangle size={14}/><span>以下集群尚未获得 Ozon 内部转运路由：{draft.clustersWithoutWarehouses.join("、")}</span></div>}
          {!!draft.errorReasons.length && <div className="error-banner"><AlertTriangle size={14}/><span>Ozon：{draft.errorReasons.map((reason) => ozonDraftErrorLabel(reason, draftClusterNames)).join("；")}</span></div>}
          <div className="supply-product-checks">
            <b>商品 × 集群配送数量校验</b><small>{draft.planSource}。可用路线不代表全部商品和数量可配送；“—”表示平台尚未确认。</small>
            <div className="supply-draft-diagnostics"><span>全部可送 {(draft.productChecks ?? []).filter((r) => r.status === "全部可配送").length} 行</span><span className="warning">部分/不可送 {(draft.productChecks ?? []).filter((r) => ["部分可配送", "不可配送"].includes(r.status)).length} 行</span><span>未确认 {(draft.productChecks ?? []).filter((r) => !["全部可配送", "部分可配送", "不可配送"].includes(r.status)).length} 行</span></div>
            <div className="supply-product-check-table"><table><thead><tr><th>商品 / SKU</th><th>集群</th><th>计划数量</th><th>确认可送</th><th>缺口</th><th>结果</th><th>原因</th></tr></thead><tbody>{(draft.productChecks ?? []).map((r, index) => <tr key={`${r.clusterId}-${r.sku}-${index}`} className={r.status === "全部可配送" ? "" : "warning-row"}><td><b>{r.offerId || r.sku || "商品计划缺失"}</b><small>{r.productName}{r.sku ? ` · SKU ${r.sku}` : ""}</small></td><td>{ozonClusterZh(r.clusterName || `集群 ${r.clusterId}`)}<small>ID {r.clusterId}</small></td><td>{r.plannedQuantity ?? "—"}</td><td>{r.acceptedQuantity ?? "—"}</td><td>{r.shortageQuantity ?? "—"}</td><td>{r.status}</td><td>{r.reason || "平台校验通过"}</td></tr>)}</tbody></table></div>
          </div>
          {draft.destinations.map((destination) => <p key={`${destination.macrolocalClusterId}-${destination.storageWarehouseId}`}><MapPin size={13}/><span>{destination.name || (destination.storageWarehouseId === 0 ? "统一发运（Ozon 自动分配）" : `平台分配仓 ${destination.storageWarehouseId}`)}<small>{destination.address ? `${destination.address} · ` : ""}{destination.storageWarehouseId === 0 ? "无需指定内部目的仓" : "Ozon 内部转运"} · 集群 {ozonClusterIdsLabel(destination.macrolocalClusterId, draftClusterNames)}</small></span></p>)}
          {workflowMode === "CROSSDOCK" && draft.clusterCount > 1 && <div className="supply-product-checks">
            <b>越库集群时段对比</b>
            <small>按当前选择的发货点、查询日期与原配货快照比较。移除单个集群后仍无提前时，可能有其他集群同时限制时段。</small>
            {(() => {
              const ids = [...new Set(draft.productChecks.map(row=>row.clusterId).filter(Boolean))];
              const result = (scenario: string) => clusterComparison[comparisonKey(draft.draftId, scenario)];
              const baseline = result("all");
              const cell = (scenario: string) => {
                const entry = result(scenario);
                return entry ? <>{entry.earliest ?? entry.message}{entry.draftId && <small>草稿 {entry.draftId}</small>}</> : "未查询";
              };
              const disabled = busy || !selectedDropoffId || !from || !to || from>to || ids.length !== draft.clusterCount || draft.planSource !== "创建草稿时的提交快照";
              return <>
                {!selectedDropoffId && <small>请先选择越库发货点。</small>}
                {draft.planSource !== "创建草稿时的提交快照" && <small>此草稿缺少提交快照，请用当前配货篮重新创建。</small>}
                <div className="campaign-batch-actions">
                  <button disabled={disabled} onClick={()=>void compareClusterSlots(draft,["all",...ids])}>查询各集群最早时段</button>
                  <button disabled={disabled} onClick={()=>void compareClusterSlots(draft,["all",...ids.map(id=>"-"+id)])}>逐一对比移除集群</button>
                </div>
                <small>全部集群最早时段　{cell("all")} · {from} 至 {to}</small>
                <div className="supply-product-check-table"><table><thead><tr><th>集群</th><th>仅该集群最早可约</th><th>移除后最早可约</th><th>预约影响</th><th>操作</th></tr></thead><tbody>
                  {ids.map(id=>{
                    const removed = result("-"+id)?.earliest;
                    const advance = removed && baseline?.earliest && removed < baseline.earliest;
                    return <tr key={id} className={advance?"warning-row":undefined}>
                      <td>{ozonClusterIdsLabel(id,draftClusterNames)}</td><td>{cell(id)}</td><td>{cell("-"+id)}</td>
                      <td>{advance?"移除后可提前":removed&&baseline?.earliest ? (removed===baseline.earliest?"最早时段不变":"移除后更晚") : removed&&baseline?.message==="所选日期内无可约时段"?"移除后出现可约时段":"待对比"}</td>
                      <td><button disabled={disabled} onClick={()=>void compareClusterSlots(draft,["all",id,"-"+id])}>查询此集群</button></td>
                    </tr>;
                  })}
                </tbody></table></div>
              </>;
            })()}
          </div>}
          {draftSlotMessages[draft.draftId] && <div className="supply-monitor-state"><Clock3 size={14}/><span>{draftSlotMessages[draft.draftId]}</span></div>}
          {(draftSlots[draft.draftId] ?? []).map((slot) => <button className="supply-draft-slot" key={slot.from} disabled={busy} onClick={() => void finalizeDraft(draft, slot)}><span>{slot.from}—{slot.to}</span><b>确认约仓</b></button>)}
        </article>)}</div>}
      </section>}
      <div className="supply-layout">
        {supplyView === "plan" && <section className="card table-card supply-plan-card">
          <div className="card-title">
            从库存集群生成约仓计划
            <span>库存管理中保存的配送量会在这里直接作为计划数量</span>
          </div>
          <div className="inventory-toolbar">
            <input value={planQuery} onChange={(e) => setPlanQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void loadPlans(); }} placeholder="搜索当前店铺全部产品：SKU、货号、商品名称" />
            <label>目标天数 <input type="number" min="1" max="365" value={targetDays} onChange={(e) => setTargetDays(Math.max(1, Number(e.target.value) || 1))} /></label>
            <button className="outline-button" onClick={() => void loadPlans()}>{planQuery.trim() ? "搜索产品并制定计划" : "读取库存建议计划"}</button>
          </div>
          <div className="supply-draft-shelf">
            <div><b>已保存草稿</b><small>{savedWorkflowDrafts.length ? "点击恢复选品、集群和数量" : "保存后会出现在这里"}</small></div>
            <div className="supply-draft-list">{savedWorkflowDrafts.map((draft) => <span key={draft.id}><button onClick={() => restoreWorkflowDraft(draft)} title={new Date(draft.savedAt).toLocaleString("zh-CN")}>{draft.name}</button><button className="supply-draft-remove" onClick={() => removeWorkflowDraft(draft.id)} aria-label={`删除${draft.name}`}>×</button></span>)}</div>
          </div>
          {!!costProduct && <button type="button" className="supply-cost-toggle" onClick={() => setShowCostCalculator((value) => !value)}><b>{showCostCalculator ? "收起" : "展开"}官方配送成本测算</b><small>{showCostCalculator ? "收起明细，保持计划列表紧凑" : "按产品体积、价格档查看各集群费用"}</small><span>{showCostCalculator ? "⌃" : "⌄"}</span></button>}
          {showCostCalculator && !!costProduct && <section className="supply-cost-calculator">
            <header>
              <div><b>莫斯科 → 各集群官方配送成本</b><small>基础配送自动读取 Ozon 官方费率表；无需手工录入。越库按官方体积规则估算，申请创建后以 Ozon 锁定金额为准。</small></div>
              <div className="supply-cost-controls">
                <label>测算产品<select value={effectiveCostSku} onChange={(e) => setCostSku(e.target.value)}>{costProducts.map((plan) => <option key={plan.sku} value={plan.sku}>{plan.offerId || plan.sku} · SKU {plan.sku}</option>)}</select></label>
                <label>售价 ₽<input type="number" min="0" step="0.01" value={sellingPriceRub} onChange={(e) => setSellingPriceRub(e.target.value)} placeholder="例如 299"/></label>
              </div>
            </header>
            <div className="supply-volume-summary">
              <span><small>包装尺寸</small><b>{costProduct.lengthCm && costProduct.widthCm && costProduct.heightCm ? `${costProduct.lengthCm} × ${costProduct.widthCm} × ${costProduct.heightCm} cm` : "商品成本中未填写"}</b></span>
              <span><small>单件体积</small><b>{costProduct.volumeLiters ? `${costProduct.volumeLiters.toFixed(3)} L` : "无法计算"}</b><em>长 × 宽 × 高 ÷ 1000</em></span>
              <span><small>当前价格档</small><b>{priceValue ? (priceBand === "under300" ? "≤ 300 ₽" : "＞ 300 ₽") : "请填写售价"}</b></span>
              <span><small>官方费率版本</small><b>{OZON_LOGISTICS_TARIFF_META.effectiveFrom}</b><em>起点：莫斯科、莫斯科州及远东地区</em></span>
            </div>
            <div className="supply-cost-table-wrap"><table className="supply-cost-table">
              <thead><tr><th>目的集群</th><th>约仓数量</th><th>本次总体积</th><th>基础配送 ≤300 ₽<small>每售出 1 件</small></th><th>基础配送 ＞300 ₽<small>每售出 1 件</small></th><th>当前基础配送</th><th>越库计费体积</th><th>越库费用预估</th><th>判断依据</th></tr></thead>
              <tbody>{costClusterPlans.map((plan) => {
                const key = planKey(plan);
                const qty = Math.max(0, Number(planDrafts[planKey(plan)] ?? plan.plannedQty) || 0);
                const volume = plan.volumeLiters ?? 0, totalLiters = volume * qty;
                const tariff = officialLogisticsTariff(plan.clusterName, volume);
                const base = tariff?.[priceBand] ?? null;
                const crossdock = volume > 0 && qty > 0 ? officialCrossdockEstimate(totalLiters, "warehouse") : null;
                return <tr key={key}>
                  <td><b>{ozonClusterZh(plan.clusterName)}</b><small>{plan.macrolocalClusterId}</small></td><td>{qty}</td><td>{volume > 0 ? `${totalLiters.toFixed(2)} L` : "缺尺寸"}</td>
                  <td>{tariff ? <b>{tariff.under300.toFixed(2)} ₽/件</b> : <span className="cost-missing">无匹配</span>}</td>
                  <td>{tariff ? <b>{tariff.over300.toFixed(2)} ₽/件</b> : <span className="cost-missing">无匹配</span>}</td>
                  <td>{priceValue && base !== null ? <b>{base.toFixed(2)} ₽/件</b> : <span className="cost-missing">填写售价</span>}</td>
                  <td>{crossdock ? <><b>{crossdock.billedLiters} L</b><small>{totalLiters.toFixed(2)} L 向上取整</small></> : "—"}</td>
                  <td>{crossdock ? <><b>约 {crossdock.total.toFixed(2)} ₽</b><small>仓/SC 处理 0 + 通用路线 1.5 ₽/L</small></> : <span className="cost-missing">先填写数量/尺寸</span>}</td>
                  <td>{tariff ? <><b>{tariff.isFallback ? "官方通用费率" : "官方路线精确值"}</b><small>{tariff.destination ?? "未识别目的集群"}</small></> : "—"}</td>
                </tr>;
              })}</tbody>
            </table></div>
            <p className="supply-tariff-note"><AlertTriangle size={14}/> 基础配送来自 Ozon 官方 2026-08-28 Excel，并按单件体积自动命中对应区间。越库费由“交货点处理 + 路线运输”组成：仓库/分拣中心处理费当前为 0 ₽/L；平台在创建申请时按实际路线锁价。表中 1.5 ₽/L 是 Ozon 对无法识别费率区域规定的官方通用路线价，因此只显示为预估，不冒充目的路线精确价。</p>
            <a className="supply-tariff-source" href={OZON_LOGISTICS_TARIFF_META.sourceUrl} target="_blank" rel="noreferrer">查看 Ozon 官方基础配送费 Excel</a>
          </section>}
          {!!selectedWorkflowPlans.length && <div className="supply-selection-bar">
            <div><b>配货篮 · {selectedWorkflowPlans.length} 行商品 / {selectedWorkflowClusters} 个集群</b><small>切换搜索不会清空已选商品；提交越库草稿时会合并为一个多商品请求。</small></div>
            <div className="supply-selection-chips">{selectedWorkflowPlans.map((plan) => <span key={planKey(plan)}>{plan.offerId || plan.sku} · {ozonClusterZh(plan.clusterName)} · {planDrafts[planKey(plan)] ?? plan.plannedQty} 件</span>)}</div>
          </div>}
          <table>
            <thead><tr><th>SKU / 商品</th><th>配送集群</th><th>可售 / 在途 / 已申请</th><th>日均销量</th><th>建议量</th><th>约仓数量</th><th>操作</th></tr></thead>
            <tbody>{visibleWorkflowPlans.map((plan) => {
              const key = `${plan.sku}|${plan.macrolocalClusterId}`;
              const draft = planDrafts[key] ?? String(plan.plannedQty);
              const selectedInCart = !!workflowCart[key];
              return <tr key={key} className={selectedInCart ? "row-selected" : ""}>
                <td><label className="supply-product-check"><input type="checkbox" checked={selectedInCart} onChange={(e) => setWorkflowCart((old) => { const next = { ...old }; if (e.target.checked) next[key] = plan; else delete next[key]; return next; })}/><span><b>{plan.offerId || plan.sku}{plan.manualPlan && <em className="manual-plan-badge">新品手工计划</em>}</b><small>{plan.productName} · SKU {plan.sku}</small></span></label></td>
                <td><b>{ozonClusterZh(plan.clusterName)}</b><small>{plan.macrolocalClusterId}</small></td>
                <td>{plan.availableStock} / {plan.transitStock} / {plan.requestedStock}</td>
                <td>{plan.dailySales.toFixed(1)}</td><td>{plan.recommendedQty}</td>
                <td><input type="number" min="0" value={draft} onChange={(e) => setPlanDrafts((old) => ({ ...old, [key]: e.target.value }))} /></td>
                <td><button className="outline-button" onClick={async () => {
                  const quantity = Number(draft);
                  if (!Number.isInteger(quantity) || quantity < 0) { setError("约仓数量必须是大于或等于 0 的整数"); return; }
                  await saveSupplyClusterPlan(plan.sku, plan.macrolocalClusterId, quantity, targetDays);
                  setWorkflowCart((old) => ({ ...old, [key]: plan })); await loadPlans();
                }}>{selectedInCart ? "保存数量" : "保存并加入"}</button></td>
              </tr>;
            })}</tbody>
          </table>
          {!visibleWorkflowPlans.length && <div className="empty">{workflowMode === "DIRECT" ? "没有可用于莫斯科直送的库存计划，请先同步库存或保存莫斯科集群配送量。" : "库存同步后，可按 SKU 与配送集群选择约仓数量。"}</div>}
          {!!selectedWorkflowPlans.length && <div className="migration-note">
            <Truck />
            <div><h3>已选 {selectedWorkflowClusters} 个集群、{selectedWorkflowPlans.length} 行商品，共 {selectedWorkflowQuantity} 件</h3>
              <p>{workflowMode === "CROSSDOCK" ? `这些集群将合并为同一个 Ozon 多集群越库草稿：${[...new Set(selectedWorkflowPlans.map((plan) => ozonClusterZh(plan.clusterName)))].join("、")}` : "直送 DIRECT：直接送达系统计算出的莫斯科目的仓。"}</p>
            </div>
            <button className="outline-button" onClick={() => setWorkflowCart({})}>清空选择</button>
          </div>}
        </section>}
        {supplyView === "orders" && <>
        <section className="card table-card supply-orders-card">
          <table>
            <thead>
              <tr>
                <th>供应单</th>
                <th>类型 / 状态</th>
                <th>发货点</th>
                <th>集群 / 目的仓</th>
                <th>当前时段</th>
                <th style={{ minWidth: 150 }}>越库费用</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.orderId}
                  className={
                    selected?.orderId === row.orderId ? "row-selected" : ""
                  }
                >
                  <td>
                    <b>{row.orderNumber || row.orderId}</b>
                    <small>{row.createdDate}</small>
                  </td>
                  <td>
                    <b>{row.supplyType}</b>
                    <small>
                      {row.state} · {row.supplyStates}
                    </small>
                  </td>
                  <td>
                    <b>{row.dropoffName || "—"}</b>
                    <small>{row.dropoffAddress}</small>
                  </td>
                  <td>
                    <b>{row.clusters || "—"}</b>
                    <small>
                      {row.storageWarehouses || `${row.suppliesCount} 个供应`}
                    </small>
                  </td>
                  <td>
                    <b>{row.timeslotFrom ? zonedRange(row.timeslotFrom, row.timeslotTo, row.timezoneName || "UTC") : "未预约"}</b>
                    {row.timeslotFrom && <small>仓库时间 · {row.timezoneName || "UTC"}<br />中国 {zonedRange(row.timeslotFrom, row.timeslotTo, "Asia/Shanghai")}</small>}
                  </td>
                  <td title="依据本店已同步的 Ozon 财务流水。待确认金额由平台后续入账确定。">
                    {row.supplyType === "越库" ? <>
                      <b>{row.crossdockCharge == null ? "未查到入账" : `已入账 ₽ ${row.crossdockCharge.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</b>
                      {row.crossdockLastChargeDate && <small>最近入账 {row.crossdockLastChargeDate.slice(0, 10)}</small>}
                      {row.crossdockUnmatchedSupplies ? <small>{row.crossdockUnmatchedSupplies} 个子供应待核对 · 金额待确认</small>
                        : row.crossdockUnmatchedSupplies == null && <small>子供应费用待核对</small>}
                    </> : "—"}
                  </td>
                  <td>
                    <div className="table-actions">
                      <button className="outline-button" onClick={() => findSlots(row)}>查询时段</button>
                      <button className="outline-button" onClick={() => findItems(row)} disabled={itemsBusy === row.orderId}>
                        {itemsBusy === row.orderId ? "读取中" : "货品 / 箱唛"}
                      </button>
                      <button className="outline-button" onClick={() => setCargoOrder(row)}>指定货位</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!rows.length && !busy && (
            <div className="empty">
              当前没有活动供应单，或尚未配置 Seller API 权限。
            </div>
          )}
        </section>
        <aside className="card supply-slots">
          <h3>可用预约时段</h3>
          <div className="supply-dates">
            <label>
              开始
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              结束
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
          </div>
          {selected && (
            <p>
              供应单：<b>{selected.orderNumber || selected.orderId}</b>
              <small className="supply-timezone-note">仓库时区：{selected.timezoneName || "未返回，暂按 UTC 显示"}<br />下方同时换算中国时间（Asia/Shanghai）</small>
            </p>
          )}
          {slots.map((slot) => (
            <button key={slot.from} onClick={() => book(slot)}>
              <span>{zonedRange(slot.from, slot.to, selected?.timezoneName || "UTC")}</span>
              <small>仓库当地 · {selected?.timezoneName || "UTC"}<br />中国 {zonedRange(slot.from, slot.to, "Asia/Shanghai")}</small>
              <b>预约</b>
            </button>
          ))}
          {!slots.length && (
            <div className="empty">选择供应单查询未来 60 天内的可用时段。</div>
          )}
          <p className="write-warning">
            预约是远程写操作，提交前必须手工输入“确认预约”；网络响应不明确时不会重复提交。
          </p>
        </aside>
        </>}
      </div>
      {itemOrder && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setItemOrder(null); }}>
        <section className="cost-modal supply-items-modal">
          <button className="modal-close" onClick={() => setItemOrder(null)} aria-label="关闭">×</button>
          <header className="supply-items-head">
            <div><span className="eyebrow">SUPPLY CONTENT</span><h2>货品与箱唛</h2>
              <p>供应单 {itemOrder.orderNumber || itemOrder.orderId} · {orderItems.length} 个商品</p></div>
            <div className="supply-cache-state">
              <b>{itemsFromCache ? "已读取缓存" : "Ozon 最新数据"}</b>
              <small>{itemsCachedAt ? `读取时间 ${itemsCachedAt}` : "尚未完成读取"}</small>
            </div>
          </header>
          {itemWarning && <div className="warning-banner"><AlertTriangle size={18} />{itemWarning}</div>}
          <div className={`supply-progress-board ${itemProgress.status}`}>
            <div className="supply-progress-copy">
              <span>{itemProgress.status === "cached" ? "缓存命中" : itemProgress.status === "success" ? "读取完成" : itemProgress.status === "failed" ? "读取失败" : "读取进度"}</span>
              <b>{itemProgress.message || "等待读取"}</b>
              <small>{itemProgress.total > 0 ? `${itemProgress.completed} / ${itemProgress.total} 步骤` : "正在初始化"}</small>
            </div>
            <div className="supply-progress-track"><i style={{ width: `${itemProgress.total > 0 ? Math.min(100, itemProgress.completed / itemProgress.total * 100) : 0}%` }} /></div>
          </div>
          {itemsBusy === null && orderItems.some((item) => item.cargoMarks.some((mark) => item.cargoDetails?.[mark]?.quantity == null)) && (
            <p className="supply-cargo-note">有箱唛未读取到件数。旧缓存可点击「重新读取 Ozon」补充逐箱明细。</p>
          )}
          <div className="supply-items-table">
            {itemsBusy !== null && <div className="empty"><RefreshCw className="spin" size={18} />正在读取供应单货品与箱唛…</div>}
            <table>
              <thead><tr><th>产品</th><th>SKU</th><th>货号</th><th>箱唛</th></tr></thead>
              <tbody>{orderItems.map((item, index) => <tr key={`${item.sku}|${item.offerId}|${index}`}>
                <td><b>{item.productName || "未命名产品"}</b>{item.quantity > 0 && <small>{item.quantity} 件</small>}</td>
                <td><code>{item.sku || "—"}</code></td>
                <td>{item.offerId || "—"}</td>
                <td>{item.cargoMarks.length ? item.cargoMarks.map((mark) => {
                  const detail = item.cargoDetails?.[mark];
                  return <span className={`cargo-mark${detail?.special ? " cargo-mark-special" : ""}`} key={mark}>
                    <span>{mark}</span>
                    <strong>{detail?.quantity == null ? "数量未读取" : `${detail.quantity} 件`}</strong>
                    {detail?.special && <em>特殊箱</em>}
                  </span>;
                }) : <span className="muted">未设置箱唛</span>}</td>
              </tr>)}</tbody>
            </table>
            {!orderItems.length && itemsBusy === null && <div className="empty">该供应单暂未返回货品明细。</div>}
          </div>
          <footer className="modal-actions">
            <button className="outline-button" disabled={itemsBusy !== null || cargoAction !== "" || !orderItems.length} onClick={() => void runCargoAction("excel")}><FileDown size={15} />{cargoAction === "excel" ? "导出中" : "导出箱唛 Excel"}</button>
            <button className="outline-button" disabled={itemsBusy !== null || cargoAction !== "" || !orderItems.some((item) => item.cargoMarks.length)} onClick={() => void runCargoAction("labels")}><PackageSearch size={15} />{cargoAction === "labels" ? "下载中" : "下载全部箱唛 PDF"}</button>
            <button className="outline-button" disabled={itemsBusy !== null} onClick={() => void findItems(itemOrder, true)}><RefreshCw size={15} />{itemsBusy !== null ? "重新读取中" : "重新读取 Ozon"}</button>
            <button className="dark-button" onClick={() => setItemOrder(null)}>完成</button>
          </footer>
        </section>
      </div>}
      {cargoOrder && <SupplyCargoPlanner order={cargoOrder} onClose={() => setCargoOrder(null)} />}
    </>
  );
}

function SupplyCargoPlanner({ order, onClose }: { order: SupplyOrder; onClose: () => void }) {
  const [supplies, setSupplies] = useState<SupplyCargoSupply[]>([]);
  const [activeId, setActiveId] = useState(0);
  const [selected, setSelected] = useState<Record<number, boolean>>({});
  const [packSizes, setPackSizes] = useState<Record<string, string>>({});
  const [boxesBySupply, setBoxesBySupply] = useState<Record<number, SupplyCargoBox[]>>({});
  const [progress, setProgress] = useState<Record<number, { phase: string; message: string; operationId?: string }>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const active = supplies.find((row) => row.supplyId === activeId);
  const uniqueProducts = [...new Map(supplies.flatMap((row) => row.items).map((item) => [item.sku, item])).values()];
  const available = (row: SupplyCargoSupply) => !row.readError && row.items.length > 0 && row.cargoCount !== null;
  const load = async (initial = false) => {
    setBusy(true); setError("");
    try {
      const next = await supplyCargoSupplies(order.orderId);
      setSupplies(next);
      setActiveId((old) => next.some((row) => row.supplyId === old) ? old : (next[0]?.supplyId ?? 0));
      if (initial) setSelected(Object.fromEntries(next.map((row) => [row.supplyId, available(row) && row.cargoCount === 0])));
      const pending = Object.entries(progress).filter(([, value]) => value.operationId && value.phase !== "完成" && value.phase !== "失败");
      await Promise.all(pending.map(async ([id, value]) => {
        try {
          const result = await supplyCargoOperationStatus(value.operationId!);
          const phase = result.status === "SUCCESS" ? "完成" : result.status === "FAILED" ? "失败" : "平台处理中";
          setProgress((old) => ({ ...old, [Number(id)]: { ...value, phase, message: result.message || phase } }));
        } catch (e) { setProgress((old) => ({ ...old, [Number(id)]: { ...value, message: `状态读取失败：${String(e)}` } })); }
      }));
    } catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(true); }, [order.orderId]);
  const chosen = supplies.filter((row) => selected[row.supplyId] && !["完成", "平台处理中", "提交中"].includes(progress[row.supplyId]?.phase || ""));
  const generateAll = () => {
    if (!chosen.length) { setError("请至少勾选一个未完成的集群供货"); return; }
    const next: Record<number, SupplyCargoBox[]> = { ...boxesBySupply };
    for (const supply of chosen) {
      if (!available(supply)) { setError(`供货 ${supply.supplyId} 的商品或货位状态尚未读取成功`); return; }
      const boxes: SupplyCargoBox[] = [];
      for (const item of supply.items) {
        const size = Number(packSizes[item.sku]);
        if (!Number.isInteger(size) || size <= 0) { setError(`请填写 ${item.offerId || item.sku} 的每货位件数`); return; }
        for (let remaining = item.quantity; remaining > 0; remaining -= size) {
          boxes.push({ items: [{ sku: item.sku, quantity: Math.min(size, remaining) }] });
        }
      }
      if (boxes.length > 30) { setError(`集群 ${supply.clusterId} 需要 ${boxes.length} 箱，超过 Ozon 单次最多 30 箱的限制`); return; }
      next[supply.supplyId] = boxes;
    }
    setBoxesBySupply(next); setError("");
    setMessage(`已为 ${chosen.length} 个集群供货生成 ${chosen.reduce((sum, row) => sum + next[row.supplyId].length, 0)} 个货位；可选择集群检查每箱商品`);
  };
  const allocated = (boxes: SupplyCargoBox[]) => boxes.reduce((map, box) => {
    box.items.forEach((item) => { map[item.sku] = (map[item.sku] || 0) + item.quantity; }); return map;
  }, {} as Record<string, number>);
  const balanced = (supply: SupplyCargoSupply) => {
    const boxes = boxesBySupply[supply.supplyId] || [];
    if (!boxes.length || boxes.length > 30 || boxes.some((box) => !box.items.length || box.items.some((item) => !Number.isInteger(item.quantity) || item.quantity <= 0))) return false;
    const counts = allocated(boxes);
    return supply.items.every((item) => counts[item.sku] === item.quantity)
      && Object.keys(counts).every((sku) => supply.items.some((item) => item.sku === sku));
  };
  const activeAllocation = active ? allocated(boxesBySupply[active.supplyId] ?? []) : {};
  const allReady = chosen.length > 0 && chosen.every((row) => available(row) && balanced(row) && !["完成", "平台处理中", "提交中", "失败或待核对"].includes(progress[row.supplyId]?.phase || ""));
  const submitAll = async () => {
    if (!allReady) { setError("请先为所有勾选的集群生成货位，并核对每个 SKU 的分配总数"); return; }
    const replacing = chosen.filter((row) => (row.cargoCount || 0) > 0).length;
    const totalBoxes = chosen.reduce((sum, row) => sum + boxesBySupply[row.supplyId].length, 0);
    const confirmation = window.prompt(`即将为 ${chosen.length} 个集群供货提交 ${totalBoxes} 个货位。${replacing ? `其中 ${replacing} 个供货已有货位，将被替换。` : ""}每个供货只提交一次，失败或响应不明时不会自动重试。\n请输入“确认提交货位”：`);
    if (confirmation !== "确认提交货位") return;
    setBusy(true); setError(""); setMessage(`正在提交 0 / ${chosen.length} 个集群供货，请保持窗口打开`);
    let cursor = 0, finished = 0;
    const worker = async () => {
      while (cursor < chosen.length) {
        const supply = chosen[cursor++];
        setProgress((old) => ({ ...old, [supply.supplyId]: { phase: "提交中", message: "正在写入 Ozon" } }));
        try {
          const result = await createSupplyCargoBoxes(order.orderId, supply.supplyId, boxesBySupply[supply.supplyId], confirmation);
          setProgress((old) => ({ ...old, [supply.supplyId]: { phase: "平台处理中", message: result.message, operationId: result.operationId } }));
          try {
            const status = await supplyCargoOperationStatus(result.operationId);
            const phase = status.status === "SUCCESS" ? "完成" : status.status === "FAILED" ? "失败" : "平台处理中";
            setProgress((old) => ({ ...old, [supply.supplyId]: { phase, message: status.message || result.message, operationId: result.operationId } }));
          } catch { /* 平台可能仍在处理，保留操作 ID 供手动刷新 */ }
        } catch (e) { setProgress((old) => ({ ...old, [supply.supplyId]: { phase: "失败或待核对", message: String(e) } })); }
        finished++;
        setMessage(`已处理 ${finished} / ${chosen.length} 个集群供货；请查看各行结果`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(2, chosen.length) }, () => worker()));
    setBusy(false);
  };
  return <div className="modal-backdrop" onMouseDown={(e) => { if (!busy && e.target === e.currentTarget) onClose(); }}>
    <section className="cost-modal supply-cargo-modal">
      <button className="modal-close" disabled={busy} onClick={onClose} aria-label="关闭">×</button>
      <header><span className="eyebrow">CARGO BOXES</span><h2>批量指定集群货位</h2><p>供应单 {order.orderNumber || order.orderId} · 一次读取、生成并提交所有勾选集群</p></header>
      {error && <div className="error-banner"><AlertTriangle size={17}/>{error}</div>}
      {message && <div className="supply-monitor-state"><CheckCircle2 size={17}/>{message}</div>}
      <div className="supply-cargo-actions"><span>共 {supplies.length} 个集群供货 · 待处理 {chosen.length} 个</span><button className="outline-button" disabled={busy} onClick={() => void load()}>刷新全部集群及已有货位</button></div>
      {busy && !supplies.length && <div className="empty">正在读取 Ozon 供应单商品…</div>}
      {!!supplies.length && <>
        <div className="supply-cargo-clusters">{supplies.map((row) => <label key={row.supplyId} className={`supply-cargo-cluster ${activeId === row.supplyId ? "active" : ""}`}>
          <input type="checkbox" disabled={busy || !available(row) || progress[row.supplyId]?.phase === "完成" || progress[row.supplyId]?.phase === "平台处理中"} checked={!!selected[row.supplyId]} onChange={(e) => setSelected((old) => ({ ...old, [row.supplyId]: e.target.checked }))}/>
          <button type="button" onClick={() => setActiveId(row.supplyId)}><b>集群 {row.clusterId || "未返回"}</b><small>供货 {row.supplyId} · {row.items.length} 个 SKU · {row.items.reduce((sum, item) => sum + item.quantity, 0)} 件</small></button>
          <em>{row.cargoCount === null ? "货位状态未知" : row.cargoCount > 0 ? `已提交 ${row.cargoCount} 个货位` : "未提交货位"}</em>
          {boxesBySupply[row.supplyId]?.length ? <span>{boxesBySupply[row.supplyId].length} 个待提交</span> : null}
          {progress[row.supplyId] && <small>{progress[row.supplyId].phase} · {progress[row.supplyId].message}</small>}
          {row.readError && <small className="cost-missing">商品读取失败：{row.readError}</small>}
          {row.cargoStatusError && <small className="cost-missing">货位状态读取失败：{row.cargoStatusError}</small>}
        </label>)}</div>
        <p className="supply-cargo-note">已有货位的集群默认跳过。勾选已有货位的集群会在提交时替换该供货的货位。先填写默认每箱件数并生成货位，再选择集群逐箱调整实际件数。每个 SKU 的分配总数须等于供应数量。</p>
        <div className="supply-cargo-table"><table><thead><tr><th>商品</th><th>默认每箱件数</th><th>涉及集群</th></tr></thead><tbody>{uniqueProducts.map((item) => <tr key={item.sku}>
          <td><b>{item.offerId || item.sku}</b><small>{item.name} · SKU {item.sku}</small></td>
          <td><input type="number" min="1" step="1" disabled={busy} value={packSizes[item.sku] ?? ""} onChange={(e) => setPackSizes((old) => ({ ...old, [item.sku]: e.target.value }))} placeholder="例如 20"/></td>
          <td>{supplies.filter((row) => row.items.some((product) => product.sku === item.sku)).length}</td>
        </tr>)}</tbody></table></div>
        <div className="supply-cargo-actions"><button className="outline-button" disabled={busy || !chosen.length} onClick={generateAll}>为勾选集群批量生成货位</button><strong>共 {chosen.reduce((sum, row) => sum + (boxesBySupply[row.supplyId]?.length || 0), 0)} 个待提交货位</strong></div>
        {active && <section className="supply-cargo-detail"><h3>集群 {active.clusterId} · 供货 {active.supplyId}</h3>
          <div className="supply-cargo-table"><table><thead><tr><th>商品</th><th>供应数量</th><th>已分配</th><th>分配差额</th></tr></thead><tbody>{active.items.map((item) => {
            const assigned = activeAllocation[item.sku] ?? 0;
            const remaining = item.quantity - assigned;
            return <tr key={item.sku}><td>{item.offerId || item.sku}</td><td>{item.quantity}</td><td>{assigned}</td>
              <td className={remaining ? "cost-missing" : ""}>{remaining > 0 ? `还差 ${remaining} 件` : remaining < 0 ? `多分 ${-remaining} 件` : "已平衡"}</td></tr>;
          })}</tbody></table></div>
          {!!boxesBySupply[active.supplyId]?.length && <><div className="supply-cargo-actions"><strong>{boxesBySupply[active.supplyId].length} 个货位</strong><button className="outline-button" disabled={busy || boxesBySupply[active.supplyId].length >= 30} onClick={() => setBoxesBySupply((old) => ({ ...old, [active.supplyId]: [...old[active.supplyId], { items: [{ sku: active.items[0].sku, quantity: 1 }] }] }))}>添加货位</button></div><div className="supply-cargo-boxes">{boxesBySupply[active.supplyId].map((box, index) => <div key={index} className="supply-cargo-box"><b>货位 {index + 1}</b>
            <select disabled={busy} value={box.items[0]?.sku || ""} onChange={(e) => setBoxesBySupply((old) => ({ ...old, [active.supplyId]: old[active.supplyId].map((value, i) => i === index ? { items: [{ sku: e.target.value, quantity: value.items[0]?.quantity || 1 }] } : value) }))}>{active.items.map((item) => <option key={item.sku} value={item.sku}>{item.offerId || item.sku}</option>)}</select>
            <input type="number" min="1" step="1" disabled={busy} aria-label={`货位 ${index + 1} 实际件数`} value={box.items[0]?.quantity ?? 1} onChange={(e) => setBoxesBySupply((old) => ({ ...old, [active.supplyId]: old[active.supplyId].map((value, i) => i === index ? { items: [{ sku: value.items[0]?.sku || "", quantity: Number(e.target.value) || 0 }] } : value) }))}/><span>件</span>
            <button type="button" disabled={busy} onClick={() => setBoxesBySupply((old) => ({ ...old, [active.supplyId]: old[active.supplyId].filter((_, i) => i !== index) }))}>×</button>
          </div>)}</div></>}
        </section>}
        <footer className="modal-actions"><button className="outline-button" disabled={busy} onClick={() => void load()}>刷新处理结果</button><button className="dark-button" disabled={busy || !allReady} onClick={() => void submitAll()}>{busy ? "处理中" : `批量提交 ${chosen.length} 个集群`}</button></footer>
      </>}
      {!supplies.length && !busy && <div className="empty">Ozon 尚未返回可配置的集群供货和商品。</div>}
    </section>
  </div>;
}

export function SyncPage({ range }: { range: DateRange }) {
  const [logs, setLogs] = useState<SyncLog[]>([]),
    [coverage, setCoverage] = useState<DataCoverageRow[]>([]),
    [autoSync, setAutoSync] = useState<AutoSyncState | null>(null),
    [syncRange, setSyncRange] = useState<DateRange>(range),
    [forceSync, setForceSync] = useState(false),
    [pruneBefore, setPruneBefore] = useState(() => {
      const d = new Date();
      d.setDate(d.getDate() - 90);
      return d.toISOString().slice(0, 10);
    }),
    [busy, setBusy] = useState(""),
    [message, setMessage] = useState("");
  const autoSyncDirty = useRef(false);
  const updateAutoSyncDraft = (patch: Partial<AutoSyncState>) => {
    autoSyncDirty.current = true;
    setAutoSync((current) => current ? { ...current, ...patch } : current);
  };
  const today = new Date().toISOString().slice(0, 10),
    recentFrom = (days: number) =>
      new Date(Date.parse(`${today}T00:00:00Z`) - days * 86400000)
        .toISOString()
        .slice(0, 10),
    rangeValid =
      !!syncRange.from &&
      !!syncRange.to &&
      syncRange.from <= syncRange.to &&
      syncRange.to <= today;
  const load = async () => {
    const [l, c, automatic] = await Promise.all([syncLogs(), dataCoverage(), getAutoSyncState()]);
    setLogs(l);
    setCoverage(c);
    autoSyncDirty.current = false;
    setAutoSync(automatic);
  };
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    let cancelled = false;
    let pending = false;
    const timer = window.setInterval(async () => {
      if (pending) return;
      pending = true;
      try {
        const [next, automatic] = await Promise.all([syncLogs(), getAutoSyncState()]);
        if (!cancelled) {
          setLogs(next);
          setAutoSync((current) => autoSyncDirty.current && current ? {
            ...automatic,
            syncOnStartup: current.syncOnStartup,
            scheduledEnabled: current.scheduledEnabled,
            intervalMinutes: current.intervalMinutes,
            startupShopIds: current.startupShopIds,
            manualShopIds: current.manualShopIds,
          } : automatic);
        }
      } catch (error) {
        if (!cancelled) setMessage(`同步进度读取失败：${String(error)}`);
      } finally { pending = false; }
    }, 3000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);
  const seller = async () => {
    setBusy("seller");
    setMessage("");
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    try {
      if (!rangeValid)
        throw new Error(
          "请选择有效的同步日期，结束日期不能早于开始日期或晚于今天。",
        );
      const count = await syncSeller(syncRange, forceSync);
      clearReportCache();
      setMessage(`Seller 销量同步完成，写入 ${count} 行真实数据。`);
      await load();
    } catch (e) {
      setMessage(String(e));
      await load();
    } finally {
      setBusy("");
    }
  };
  const run = async (kind: "performance" | "finance") => {
    setBusy(kind);
    setMessage("");
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
    try {
      const count =
        kind === "performance"
          ? await syncPerformance(syncRange, forceSync)
          : await syncFinance(syncRange, forceSync);
      clearReportCache();
      setMessage(
        `${kind === "performance" ? "Performance 广告" : "Finance 结算"}同步完成，写入 ${count} 行。`,
      );
      await load();
    } catch (e) {
      setMessage(String(e));
      await load();
    } finally {
      setBusy("");
    }
  };
  const syncAll = async () => {
    if (!rangeValid) {
      setMessage("请选择有效的同步日期，结束日期不能早于开始日期或晚于今天。");
      return;
    }
    setBusy("all");
    setMessage("Seller、Performance 和 Finance 已通过三个后台线程同时开始同步…");
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    try {
      const result = await syncAllData(syncRange, forceSync);
      clearReportCache();
      const items = [
        result.sellerError
          ? `Seller 失败：${result.sellerError}`
          : result.sellerRows === 0 ? "Seller 复用本地缓存" : `Seller ${result.sellerRows ?? 0} 行`,
        result.performanceError
          ? `Performance 失败：${result.performanceError}`
          : result.performanceRows === 0 ? "Performance 复用本地缓存" : `Performance ${result.performanceRows ?? 0} 行`,
        result.financeError
          ? `Finance 失败：${result.financeError}`
          : result.financeRows === 0 ? "Finance 复用本地缓存" : `Finance ${result.financeRows ?? 0} 行`,
      ];
      setMessage(`并行同步完成：${items.join("；")}`);
      await load();
    } catch (e) {
      setMessage(`并行同步启动失败：${String(e)}`);
      await load();
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">DATA SYNC CENTER</span>
          <h1>数据同步</h1>
          <p>API 数据写入当前店铺独立数据库，关闭软件后仍会保留</p>
        </div>
        <div className="sync-header-actions">
          <button
            className="sync-all-button"
            disabled={!!busy || !rangeValid}
            onClick={() => void syncAll()}
          >
            <RefreshCw className={busy === "all" ? "spin" : ""} size={16} />
            {busy === "all" ? "三线程同步中" : "同步所有数据"}
          </button>
          <button className="dark-button" disabled={!!busy} onClick={load}>
            <RefreshCw size={16} />
            刷新状态
          </button>
        </div>
      </header>
      {autoSync && <section className="card auto-sync-card">
        <div className="auto-sync-heading">
          <div>
            <span className="eyebrow">ALL SHOPS AUTO SYNC</span>
            <h3>全店自动同步</h3>
            <p>启动与定时任务均固定同步最近 7 天；每家店铺继续写入自己的独立数据库。</p>
          </div>
          <span className={`sync-status ${autoSync.lastStatus}`}>{autoSync.lastStatus === "running" ? "同步中" : autoSync.lastStatus === "success" ? "正常" : autoSync.lastStatus === "partial" ? "部分失败" : autoSync.lastStatus === "failed" ? "失败" : "未运行"}</span>
        </div>
        <div className="auto-sync-controls">
          <label className="auto-sync-check"><input type="checkbox" checked={autoSync.syncOnStartup} onChange={(e) => updateAutoSyncDraft({ syncOnStartup: e.target.checked })} /> 软件启动后同步已选店铺最近 7 天</label>
          <label className="auto-sync-check"><input type="checkbox" checked={autoSync.scheduledEnabled} onChange={(e) => updateAutoSyncDraft({ scheduledEnabled: e.target.checked })} /> 开启定时同步（最近 7 天）</label>
          <label>同步间隔<select value={autoSync.intervalMinutes} onChange={(e) => updateAutoSyncDraft({ intervalMinutes: Number(e.target.value) })}>
            <option value={30}>每 30 分钟</option><option value={60}>每 1 小时</option><option value={120}>每 2 小时</option><option value={240}>每 4 小时</option><option value={480}>每 8 小时</option><option value={720}>每 12 小时</option><option value={1440}>每天</option>
          </select></label>
          <label>自动同步范围<span className="auto-sync-fixed-range">最近 7 天（固定）</span></label>
          <button disabled={!!busy} onClick={async () => {
            setBusy("auto-save");
            try { const next = await saveAutoSyncSettings({ syncOnStartup: autoSync.syncOnStartup, scheduledEnabled: autoSync.scheduledEnabled, intervalMinutes: autoSync.intervalMinutes, startupShopIds: autoSync.startupShopIds, manualShopIds: autoSync.manualShopIds }); autoSyncDirty.current = false; setAutoSync(next); setMessage(next.syncOnStartup ? `设置已保存；下次启动同步 ${next.startupShopIds.length} 家，手动同步已选 ${next.manualShopIds.length} 家。` : `设置已保存；启动同步关闭，手动同步已选 ${next.manualShopIds.length} 家。`); }
            catch (e) { setMessage(`设置保存失败：${String(e)}`); } finally { setBusy(""); }
          }}><Save size={15}/>{busy === "auto-save" ? "保存中" : "保存设置"}</button>
          <button className="dark-button" disabled={!!busy || autoSync.lastStatus === "running"} onClick={async () => {
            setBusy("all-shops"); setMessage("所有 Ozon 店铺正在依次同步；每家店铺的数据仍保持隔离…");
            try { if (!autoSync.manualShopIds.length) throw new Error("请至少选择一家手动同步店铺"); const next = await syncAllShops(forceSync, autoSync.manualShopIds); setAutoSync(next); clearReportCache(); setMessage(next.lastMessage); await load(); }
            catch (e) { setMessage(`全店同步失败：${String(e)}`); await load(); } finally { setBusy(""); }
          }}><RefreshCw className={busy === "all-shops" ? "spin" : ""} size={15}/>{busy === "all-shops" ? "已选店铺同步中" : `立即同步已选店铺（${autoSync.manualShopIds.length}）`}</button>
        </div>
        <div className="auto-sync-shop-picker">
          <div><b>启动时同步店铺</b><span>已选 {autoSync.startupShopIds.length} / {autoSync.availableShops.length} 家</span></div>
          <div className="auto-sync-shop-options">{autoSync.availableShops.map((shop) => {
            const selected = autoSync.startupShopIds.includes(shop.shopId);
            return <label key={shop.shopId} className={selected ? "selected" : ""}>
              <input type="checkbox" checked={selected} onChange={(event) => updateAutoSyncDraft({ startupShopIds: event.target.checked ? [...autoSync.startupShopIds, shop.shopId] : autoSync.startupShopIds.filter((id) => id !== shop.shopId) })} />
              <span>{shop.shopName}</span>
            </label>;
          })}</div>
        </div>
        <div className="auto-sync-shop-picker">
          <div><b>手动一次性同步店铺</b><span>已选 {autoSync.manualShopIds.length} / {autoSync.availableShops.length} 家</span></div>
          <div className="auto-sync-shop-options">{autoSync.availableShops.map((shop) => {
            const selected = autoSync.manualShopIds.includes(shop.shopId);
            return <label key={shop.shopId} className={selected ? "selected" : ""}>
              <input type="checkbox" checked={selected} onChange={(event) => updateAutoSyncDraft({ manualShopIds: event.target.checked ? [...autoSync.manualShopIds, shop.shopId] : autoSync.manualShopIds.filter((id) => id !== shop.shopId) })} />
              <span>{shop.shopName}</span>
            </label>;
          })}</div>
        </div>
        <div className="auto-sync-summary">
          <span>{autoSync.lastMessage}</span>
          <small>开始：{autoSync.lastStartedAt || "—"}　完成：{autoSync.lastFinishedAt || "—"}</small>
        </div>
        {!!autoSync.shopResults.length && <div className="auto-sync-shops">{autoSync.shopResults.map((shop) => <div key={shop.shopId} className={shop.status}>
          <b>{shop.shopName}</b><span>{shop.status === "success" ? "同步成功" : "同步失败"}</span><small>{shop.message}</small>
        </div>)}</div>}
      </section>}
      <div className="month-toolbar sync-range-toolbar">
        <b>同步日期</b>
        <div className="sync-mode-tabs">
          <button className={!forceSync ? "selected" : ""} onClick={() => setForceSync(false)}>智能增量</button>
          <button className={forceSync ? "selected danger" : ""} onClick={() => setForceSync(true)}>强制覆盖</button>
        </div>
        <label>
          开始
          <input
            type="date"
            value={syncRange.from}
            max={syncRange.to || today}
            onChange={(e) =>
              setSyncRange((current) => ({ ...current, from: e.target.value }))
            }
          />
        </label>
        <em>至</em>
        <label>
          结束
          <input
            type="date"
            value={syncRange.to}
            min={syncRange.from}
            max={today}
            onChange={(e) =>
              setSyncRange((current) => ({ ...current, to: e.target.value }))
            }
          />
        </label>
        <button
          disabled={!!busy}
          onClick={() => setSyncRange({ from: recentFrom(6), to: today })}
        >
          最近 7 天
        </button>
        <button
          disabled={!!busy}
          onClick={() => setSyncRange({ from: recentFrom(29), to: today })}
        >
          最近 30 天
        </button>
        <button
          disabled={!!busy}
          onClick={() =>
            setSyncRange({ from: `${today.slice(0, 7)}-01`, to: today })
          }
        >
          本月
        </button>
      </div>
      {!rangeValid && (
        <div className="sync-message">
          请选择有效日期：结束日期不能早于开始日期，也不能晚于今天。
        </div>
      )}
      <div className="coverage-grid">
        {coverage.map((x) => (
          <section className="card" key={x.source}>
            <span>{x.source}</span>
            <b>{x.rowsCount.toLocaleString()} 行已缓存</b>
            <small>
              {x.dateFrom && x.dateTo
                ? `${x.dateFrom} 至 ${x.dateTo}`
                : "尚无本地数据"}
            </small>
            <small>
              {x.lastSuccess ? `最近成功：${displayTime(x.lastSuccess)}` : "尚无成功同步"}
            </small>
          </section>
        ))}
      </div>
      <div className="sync-actions">
        <section className="card">
          <Database />
          <div>
            <h3>Seller 销量分析</h3>
            <p>销售额、销量、妥投、退货、取消、浏览和加购</p>
            <small>
              本次请求：{syncRange.from} 至 {syncRange.to}
            </small>
          </div>
          <button
            className="dark-button"
            disabled={!!busy || !rangeValid}
            onClick={seller}
          >
            {busy === "seller" || busy === "all" ? "同步中" : "立即同步"}
          </button>
        </section>
        <section className="card">
          <Megaphone />
          <div>
            <h3>Performance 广告</h3>
            <p>活动日报、曝光、点击、订单和花费</p>
            <small>
              本次请求：{syncRange.from} 至 {syncRange.to}
            </small>
          </div>
          <button
            className="dark-button"
            disabled={!!busy || !rangeValid}
            onClick={() => run("performance")}
          >
            {busy === "performance" || busy === "all" ? "同步中" : "立即同步"}
          </button>
        </section>
        <section className="card">
          <TrendingUp />
          <div>
            <h3>Finance 结算</h3>
            <p>逐笔应计、佣金、配送和退货费用</p>
            <small>
              本次请求：{syncRange.from} 至 {syncRange.to}
            </small>
          </div>
          <button
            className="dark-button"
            disabled={!!busy || !rangeValid}
            onClick={() => run("finance")}
          >
            {busy === "finance" || busy === "all" ? "同步中" : "立即同步"}
          </button>
        </section>
      </div>
      {message && <div className="sync-message">{message}</div>}
      <div className="month-toolbar sync-range-toolbar">
        <b>历史缓存维护</b>
        <span>
          默认至少保留最近三个月；可删除此日期之前的销售、广告和 Finance 缓存
        </span>
        <input
          type="date"
          value={pruneBefore}
          max={new Date().toISOString().slice(0, 10)}
          onChange={(e) => setPruneBefore(e.target.value)}
        />
        <button
          disabled={!!busy}
          onClick={async () => {
            if (
              !window.confirm(
                `确认删除 ${pruneBefore} 之前的历史经营缓存？商品成本与配置不会删除。`,
              )
            )
              return;
            setBusy("prune");
            try {
              const count = await pruneCache(pruneBefore);
              clearReportCache();
              setMessage(
                `已清理 ${count.toLocaleString()} 条旧缓存，保留 ${pruneBefore} 及之后的数据。`,
              );
              await load();
            } catch (e) {
              setMessage(String(e));
            } finally {
              setBusy("");
            }
          }}
        >
          {busy === "prune" ? "清理中" : "清理所选日期前缓存"}
        </button>
      </div>
      <section className="card table-card">
        <div className="card-title">最近同步记录</div>
        <table>
          <thead>
            <tr>
              <th>开始时间</th>
              <th>来源</th>
              <th>状态</th>
              <th>行数</th>
              <th>完成时间</th>
              <th>消息</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id}>
                <td>{displayTime(log.startedAt)}</td>
                <td>
                  <b>{log.source}</b>
                </td>
                <td>
                  <span className={`sync-status ${log.status}`}>
                    {log.status}
                  </span>
                </td>
                <td>{log.rowsCount}</td>
                <td>{log.finishedAt ? displayTime(log.finishedAt) : "—"}</td>
                <td>{log.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

const matchesShipmentSettlement=(shipment:ShipmentTracking)=>["已送仓","已申请"].includes(shipment.cargoStatus.trim());

function ShipmentSkuEditor({ shipment, close, saved }: { shipment: ShipmentTracking; close: () => void; saved: () => void }) {
  const [options, setOptions] = useState<ShipmentSkuOption[]>([]);
  const [rows, setRows] = useState<ShipmentSkuAllocation[]>(shipment.skuAllocations.length ? shipment.skuAllocations : [{ sku: "", quantity: 1 }]);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { void shipmentSkuOptions(query).then(setOptions); }, [query]);
  const total = rows.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
    <div className="cost-modal shipment-sku-modal">
      <button className="modal-close" onClick={close}>×</button>
      <h2>配置批次 SKU</h2>
      <p><b>{shipment.trackingId}</b> · {shipment.productName || "未命名批次"} · 批次总数 {shipment.quantity} 件</p>
      <label>搜索 SKU / 货号 / 商品名<input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="例如 GJYB001" /></label>
      <div className="shipment-sku-rows">
        {rows.map((row, index) => <div className="shipment-sku-row" key={`${index}-${row.sku}`}>
          <select value={row.sku} onChange={(e) => setRows(rows.map((item, i) => i === index ? { ...item, sku: e.target.value } : item))}>
            <option value="">请选择产品 SKU</option>
            {options.map((option) => <option key={option.sku} value={option.sku}>{option.offerId || option.sku} · {option.sku} · {option.name}</option>)}
            {row.sku && !options.some((option) => option.sku === row.sku) && <option value={row.sku}>{row.sku}</option>}
          </select>
          <input type="number" min="1" step="1" value={row.quantity} onChange={(e) => setRows(rows.map((item, i) => i === index ? { ...item, quantity: Number(e.target.value) } : item))} />
          <button className="outline-button" onClick={() => setRows(rows.filter((_, i) => i !== index))}><Trash2 size={14} />删除</button>
        </div>)}
      </div>
      <button className="outline-button" onClick={() => setRows([...rows, { sku: "", quantity: 1 }])}><Plus size={14} />添加 SKU</button>
      <p className={total > shipment.quantity ? "missing-cost" : ""}>已分配 {total} / {shipment.quantity} 件；未分配 {Math.max(0, shipment.quantity - total)} 件</p>
      <div className="modal-actions">
        <button className="dark-button" disabled={busy || total > shipment.quantity || rows.some((row) => !row.sku || row.quantity <= 0)} onClick={async () => {
          setBusy(true);
          try { await saveShipmentSkuAllocations(shipment.trackingId, rows); saved(); }
          catch (e) { window.alert(`保存失败：${String(e)}`); }
          finally { setBusy(false); }
        }}>{busy ? "保存中…" : "保存 SKU 明细"}</button>
        <button className="outline-button" onClick={close}>取消</button>
      </div>
    </div>
  </div>;
}

function ShipmentSettlementEditor({ shipment, close, saved }: { shipment: ShipmentTracking; close: () => void; saved: () => void }) {
  const [items,setItems]=useState<ShipmentSettlementItem[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{void shipmentSettlement(shipment.trackingId).then(setItems).catch((e)=>setError(String(e)));},[shipment.trackingId]);
  const setValue=(index:number,key:keyof ShipmentSettlementItem,value:string)=>setItems(items.map((item,i)=>i===index?{...item,[key]:key==="note"?value:Math.max(0,Number(value)||0)}:item));
  return <div className="modal-backdrop"><div className="cost-modal shipment-sku-modal"><button className="modal-close" onClick={close}>×</button>
    <h2>审核批次交货并完结</h2><p><b>{shipment.trackingId}</b> · 飞书状态 {shipment.cargoStatus}。Ozon“已申请”为当前 SKU 汇总，仅供核对，请填写本批次实际去向。</p>
    {error&&<div className="sync-message">{error}</div>}
    <div className="settlement-grid settlement-head"><b>SKU / 批次数</b><b>当前已申请</b><b>本批次 FBO</b><b>转入 FBS</b><b>海外仓留存</b><b>短少/损耗</b><b>其他</b><b>备注</b></div>
    {items.map((item,index)=>{const total=item.fboQuantity+item.fbsQuantity+item.overseasRemainingQuantity+item.lossQuantity+item.otherQuantity;return <div className="settlement-grid" key={item.sku}>
      <span><b>{item.sku}</b><small>{item.batchQuantity} 件</small></span><span>{item.requestedStock}</span>
      {(["fboQuantity","fbsQuantity","overseasRemainingQuantity","lossQuantity","otherQuantity"] as const).map((key)=><input key={key} type="number" min="0" step="1" value={item[key]} onChange={(e)=>setValue(index,key,e.target.value)}/>)}
      <input value={item.note} onChange={(e)=>setValue(index,"note",e.target.value)} placeholder="差异原因"/>
      <small className={total===item.batchQuantity?"":"missing-cost"}>已处置 {total}/{item.batchQuantity}</small>
    </div>})}
    <div className="modal-actions"><button className="dark-button" disabled={busy||!items.length||items.some((x)=>x.fboQuantity+x.fbsQuantity+x.overseasRemainingQuantity+x.lossQuantity+x.otherQuantity!==x.batchQuantity)} onClick={async()=>{setBusy(true);try{await settleShipment(shipment.trackingId,items);saved();}catch(e){setError(String(e));}finally{setBusy(false);}}}>{busy?"确认中…":"确认平衡并完结批次"}</button><button className="outline-button" onClick={close}>取消</button></div>
  </div></div>;
}

export function FeishuPage({ range }: { range: DateRange }) {
  const [busy, setBusy] = useState(""),
    [result, setResult] = useState(""),
    [shipments, setShipments] = useState<ShipmentTracking[]>([]),
    [editingShipment, setEditingShipment] = useState<ShipmentTracking | null>(null),
    [settlingShipment, setSettlingShipment] = useState<ShipmentTracking | null>(null);
  const loadShipments = async () => setShipments(await shipmentTracking());
  useEffect(() => {
    void loadShipments();
  }, []);
  const run = async (kind: string, action: () => Promise<string>) => {
    setBusy(kind);
    setResult("");
    try {
      setResult(await action());
      await loadShipments();
    } catch (e) {
      setResult(String(e));
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">FEISHU COLLABORATION</span>
          <h1>飞书协作</h1>
          <p>商品成本双向同步、经营周报与发货跟踪，配置沿用旧版本地密钥</p>
        </div>
        <button
          className="dark-button"
          disabled={!!busy}
          onClick={() => run("test", testFeishu)}
        >
          <RefreshCw size={16} />
          {busy === "test" ? "测试中" : "测试连接"}
        </button>
      </header>
      <div className="feishu-grid">
        <section className="card">
          <Database />
          <h3>商品多维表格</h3>
          <p>
            以 SKU
            为唯一键同步货号、名称、采购成本、头程与备注。远程空值不会覆盖已有本地成本。
          </p>
          <div className="button-row">
            <button
              disabled={!!busy}
              onClick={() => run("pull", () => syncFeishuProducts("pull"))}
            >
              从飞书读取
            </button>
            <button
              disabled={!!busy}
              onClick={() => run("push", () => syncFeishuProducts("push"))}
            >
              推送到飞书
            </button>
            <button
              className="dark-button"
              disabled={!!busy}
              onClick={() => run("both", () => syncFeishuProducts("both"))}
            >
              双向同步
            </button>
          </div>
        </section>
        <section className="card">
          <TrendingUp />
          <h3>经营周报</h3>
          <p>
            使用当前店铺本地真实数据生成飞书互动卡片，包含销售、广告、退货取消与经营效率。
          </p>
          <small>
            {range.from} 至 {range.to}
          </small>
          <button
            className="dark-button"
            disabled={!!busy}
            onClick={() => run("weekly", () => sendFeishuWeekly(range))}
          >
            {busy === "weekly" ? "发送中" : "发送到群聊"}
          </button>
        </section>
      </div>
      {result && <div className="sync-message">{result}</div>}
      {editingShipment && <ShipmentSkuEditor shipment={editingShipment} close={() => setEditingShipment(null)} saved={() => { setEditingShipment(null); void loadShipments(); }} />}
      {settlingShipment && <ShipmentSettlementEditor shipment={settlingShipment} close={() => setSettlingShipment(null)} saved={() => { setSettlingShipment(null); void loadShipments(); }} />}
      <section className="card table-card shipment-card">
        <div className="card-title">
          发货跟踪{" "}
          <button
            className="outline-button"
            disabled={!!busy}
            onClick={() =>
              run(
                "shipments",
                async () =>
                  `发货跟踪同步完成，共读取 ${await syncFeishuShipments()} 条记录`,
              )
            }
          >
            <RefreshCw size={14} />
            从飞书同步
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th>跟踪单号</th>
              <th>品名 / 批次</th>
              <th>店铺 / 数量</th>
              <th>状态 / 渠道</th>
              <th>国内到库</th>
              <th>国外到库</th>
              <th>通知</th>
              <th>SKU 明细</th>
            </tr>
          </thead>
          <tbody>
            {shipments.map((row) => (
              <tr key={row.trackingId}>
                <td>
                  <b>{row.trackingId}</b>
                </td>
                <td>
                  {row.productName}
                  <small>{row.batchNo}</small>
                </td>
                <td>
                  {row.shopName}
                  <small>{row.quantity} 件</small>
                </td>
                <td>
                  {row.cargoStatus}
                  <small>{row.channel}</small>
                </td>
                <td>{row.domesticArrival || "—"}</td>
                <td>{row.foreignArrival || "—"}</td>
                <td>
                  {row.needsNotification ? (
                    <button
                      className="dark-button"
                      disabled={!!busy}
                      onClick={() =>
                        run(`notify-${row.trackingId}`, () =>
                          notifyShipment(row.trackingId),
                        )
                      }
                    >
                      发送到库通知
                    </button>
                  ) : (
                    <span className="badge green">
                      {row.notifiedForeignArrival ? "已通知" : "待到库"}
                    </span>
                  )}
                </td>
                <td>
                  <button className="outline-button" onClick={() => setEditingShipment(row)}>
                    <PackageSearch size={14} />{row.skuAllocations.length ? `${row.skuAllocations.length} 个 SKU` : "配置 SKU"}
                  </button>
                  {!!row.skuAllocations.length && <small>{row.skuAllocations.map((item) => `${item.sku} × ${item.quantity}`).join("；")}</small>}
                  {matchesShipmentSettlement(row) && <button className={row.settlementCompleted?"outline-button":"dark-button"} disabled={row.settlementCompleted} onClick={()=>setSettlingShipment(row)}>{row.settlementCompleted?"批次已完结":"审核差额并完结"}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shipments.length && (
          <div className="empty">
            尚无发货跟踪记录；配置跟踪表 Table ID 后点击“从飞书同步”。
          </div>
        )}
      </section>
      <section className="card migration-note">
        <AlertTriangle />
        <div>
          <h3>远程写入规则</h3>
          <p>
            以上按钮均由用户手动触发。商品同步按 SKU
            增量新增或更新；周报和到库通知不会在页面中自动发送。飞书 App Secret
            继续由 Windows DPAPI 加密保存。
          </p>
        </div>
      </section>
    </>
  );
}

export function WbPage({
  range,
  section,
  days,
  setDays,
}: {
  range: DateRange;
  section: "daily" | "reports" | "orders" | "ads" | "inventory" | "costs" | "domestic_profit" | "cross_profit" | "settings";
  days: number;
  setDays: (days: number) => void;
}) {
  const wbChartRef = useRef<HTMLDivElement | null>(null);
  const wbAdChartRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<
      "daily" | "reports" | "orders" | "ads" | "inventory" | "costs" | "domestic_profit" | "cross_profit" | "settings"
    >(section),
    [settings, setSettings] = useState<WbSettings | null>(null),
    [rows, setRows] = useState<WbDaily[]>([]),
    [orderRows, setOrderRows] = useState<WbOrderRow[]>([]),
    [adRows, setAdRows] = useState<WbAdRow[]>([]),
    [warehouseRows, setWarehouseRows] = useState<WbWarehouseRow[]>([]),
    [stockRows, setStockRows] = useState<WbStockRow[]>([]),
    [finance, setFinance] = useState<WbFinanceSummary | null>(null),
    [costs, setCosts] = useState<WbCost[]>([]),
    [editingWbCost, setEditingWbCost] = useState<WbCost | null>(null),
    [costQuery, setCostQuery] = useState(""),
    [dirtyWbCosts, setDirtyWbCosts] = useState<Set<number>>(new Set()),
    [savingWbCost, setSavingWbCost] = useState<number | null>(null),
    [savedWbCost, setSavedWbCost] = useState<number | null>(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [reportMonth, setReportMonth] = useState(range.to.slice(0, 7)),
    [exportingMonth, setExportingMonth] = useState(false),
    [wbApiPath, setWbApiPath] = useState("");
  const load = async () => {
    const [s, d, c, o, a, w, stocks, settled] = await Promise.all([
      wbSettings(),
      wbDaily(range),
      wbCosts(),
      wbOrders(range),
      wbAds(range),
      wbWarehouses(),
      wbStocks(),
      wbFinanceSummary(range),
    ]);
    setSettings(s);
    setRows(d);
    setCosts(c);
    setOrderRows(o);
    setAdRows(a);
    setWarehouseRows(w);
    setStockRows(stocks);
    setFinance(settled);
  };
  useEffect(() => {
    void load();
  }, [range.from, range.to]);
  useEffect(() => setTab(section), [section]);
  useEffect(() => setReportMonth(range.to.slice(0, 7)), [range.to]);
  useEffect(() => {
    if (tab !== "daily" || !wbChartRef.current) return;
    const daily = new Map<
      string,
      { revenue: number; ads: number; profit: number }
    >();
    rows.forEach((row) => {
      const item = daily.get(row.day) || { revenue: 0, ads: 0, profit: 0 };
      item.revenue += row.revenueCny;
      item.ads += row.adSpendCny;
      item.profit += row.profitCny || 0;
      daily.set(row.day, item);
    });
    const entries = [...daily.entries()].sort(([a], [b]) => a.localeCompare(b));
    const chart = echarts.init(wbChartRef.current);
    chart.setOption({
      tooltip: { trigger: "axis" },
      legend: { data: ["销售额", "广告费", "暂估利润"] },
      grid: { left: 20, right: 62, top: 52, bottom: 30, containLabel: true },
      xAxis: {
        type: "category",
        boundaryGap: false,
        data: entries.map(([day]) => day),
        axisTick: { show: false },
        axisLine: { show: false },
      },
      yAxis: [
        {
          type: "value",
          name: "销售 / 利润 CNY",
          splitLine: { lineStyle: { color: "#eef2f7" } },
        },
        { type: "value", name: "广告 CNY", splitLine: { show: false } },
      ],
      series: [
        {
          name: "销售额",
          type: "line",
          smooth: true,
          symbol: "none",
          data: entries.map(([, value]) => value.revenue),
          lineStyle: { color: "#3478f6", width: 3 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: "rgba(52,120,246,.22)" },
              { offset: 1, color: "rgba(52,120,246,0)" },
            ]),
          },
        },
        {
          name: "广告费",
          type: "line",
          smooth: true,
          symbol: "none",
          yAxisIndex: 1,
          data: entries.map(([, value]) => value.ads),
          lineStyle: { color: "#f39a32", width: 2 },
        },
        {
          name: "暂估利润",
          type: "line",
          smooth: true,
          symbol: "none",
          data: entries.map(([, value]) => value.profit),
          lineStyle: { color: "#84cc16", width: 2, type: "dashed" },
        },
      ],
    });
    const resize = () => chart.resize();
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      chart.dispose();
    };
  }, [rows, tab]);
  useEffect(() => {
    if (tab !== "ads" || !wbAdChartRef.current) return;
    const grouped = new Map<string, { spend: number; sales: number; orders: number }>();
    adRows.forEach((row) => {
      const value = grouped.get(row.day) || { spend: 0, sales: 0, orders: 0 };
      value.spend += row.spendCny; value.sales += row.salesCny; value.orders += row.orders;
      grouped.set(row.day, value);
    });
    const data = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b));
    const chart = echarts.init(wbAdChartRef.current);
    chart.setOption({
      tooltip: { trigger: "axis" }, legend: { data: ["广告花费", "归因销售额", "ROAS"] },
      grid: { left: 28, right: 62, top: 50, bottom: 30, containLabel: true },
      xAxis: { type: "category", boundaryGap: false, data: data.map(([day]) => day) },
      yAxis: [{ type: "value", name: "CNY" }, { type: "value", name: "ROAS", splitLine: { show: false } }],
      series: [
        { name: "广告花费", type: "line", smooth: true, data: data.map(([, v]) => v.spend), lineStyle: { color: "#3478f6", width: 3 }, areaStyle: { color: "rgba(52,120,246,.12)" } },
        { name: "归因销售额", type: "line", smooth: true, data: data.map(([, v]) => v.sales), lineStyle: { color: "#f39a32", width: 2 } },
        { name: "ROAS", type: "line", smooth: true, yAxisIndex: 1, data: data.map(([, v]) => v.spend > 0 ? Number((v.sales / v.spend).toFixed(2)) : null), lineStyle: { color: "#69b83e", width: 2, type: "dashed" } },
      ],
    });
    const resize = () => chart.resize(); window.addEventListener("resize", resize);
    return () => { window.removeEventListener("resize", resize); chart.dispose(); };
  }, [adRows, tab]);
  const total = (key: keyof WbDaily) =>
    rows.reduce(
      (n, r) => n + (typeof r[key] === "number" ? Number(r[key]) : 0),
      0,
    );
  const units = total("quantity"),
    revenue = total("revenueCny"),
    adSpend = total("adSpendCny"),
    adSales = adRows.reduce((n, row) => n + row.salesCny, 0),
    adOrders = adRows.reduce((n, row) => n + row.orders, 0),
    adViews = adRows.reduce((n, row) => n + row.views, 0),
    adClicks = adRows.reduce((n, row) => n + row.clicks, 0),
    activeProducts = new Set([
      ...rows.map((row) => row.nmId),
      ...stockRows.filter((row) => row.quantity > 0).map((row) => row.nmId),
    ]).size,
    avgOrder = units > 0 ? revenue / units : 0,
    acos = adSales > 0 ? (adSpend / adSales) * 100 : null,
    tacos = revenue > 0 ? (adSpend / revenue) * 100 : null,
    ctr = adViews > 0 ? (adClicks / adViews) * 100 : null,
    adConversion = adClicks > 0 ? (adOrders / adClicks) * 100 : null;
  const normalizedCostQuery = costQuery.trim().toLocaleLowerCase();
  const filteredCosts = normalizedCostQuery
    ? costs.filter((row) =>
        [row.nmId, row.article, row.warehouseMode]
          .some((value) => String(value ?? "").toLocaleLowerCase().includes(normalizedCostQuery)),
      )
    : costs;
  const changeWbCost = (nmId: number, change: Partial<WbCost>) => {
    setCosts((current) => current.map((item) => item.nmId === nmId ? { ...item, ...change } : item));
    setDirtyWbCosts((current) => new Set(current).add(nmId));
    setSavedWbCost((current) => current === nmId ? null : current);
  };
  const saveWbCostRow = async (row: WbCost) => {
    setSavingWbCost(row.nmId);
    try {
      await saveWbCost(row);
      setDirtyWbCosts((current) => { const next = new Set(current); next.delete(row.nmId); return next; });
      await load();
      setSavedWbCost(row.nmId);
      setMessage(`已保存 ${row.nmId}，盈亏表将使用最新成本重新核算。`);
      window.setTimeout(() => setSavedWbCost((current) => current === row.nmId ? null : current), 1800);
    } catch (error) {
      window.alert(`保存失败：${String(error)}`);
    } finally {
      setSavingWbCost(null);
    }
  };
  const sync = async () => {
    setBusy(true);
    setSettings((current) => current ? { ...current, lastSyncStatus: "running", lastSyncMessage: "正在连接 WB，各数据源会依次同步…" } : current);
    setMessage(
      "WB API 正在后台同步，当前页面仍可继续浏览；完成后会自动刷新缓存。",
    );
    try {
      setMessage(await syncWb(range));
      await load();
    } catch (e) {
      setMessage(String(e));
      await load();
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <header className="page-header wb-header">
        <div>
          <span className="eyebrow">WILDBERRIES WORKSPACE</span>
          <h1>WB {settings?.businessMode === "cross_border" ? "跨境" : "本土"}独立工作台</h1>
          <p>
            独立 Token、独立数据库、精确商品广告与暂估利润，不混入 Ozon 数据
          </p>
        </div>
        <button className="dark-button" disabled={busy} onClick={sync}>
          <RefreshCw size={16} />
          {busy ? "同步中" : "同步 WB API"}
        </button>
      </header>
      <section className={`wb-sync-diagnostic ${busy || settings?.lastSyncStatus === "running" ? "running" : settings?.lastSyncStatus || "never"}`}>
        <div className="wb-sync-dot" />
        <div>
          <b>{busy ? "WB 正在同步" : settings?.lastSyncStatus === "success" ? "WB 同步成功" : settings?.lastSyncStatus === "partial" ? "WB 部分数据同步失败" : settings?.lastSyncStatus === "failed" ? "WB 同步失败" : "当前店铺尚未完成同步"}</b>
          <p>{message || settings?.lastSyncMessage || "请点击右上角“同步 WB API”获取当前店铺数据。"}</p>
          {!!settings?.lastSyncAt && <small>最后尝试：{settings.lastSyncAt}</small>}
        </div>
      </section>
      {tab === "reports" && (() => {
        const validOrders = orderRows.filter((row) => !row.cancelled);
        const cancelledOrders = orderRows.filter((row) => row.cancelled);
        const stockUnits = stockRows.reduce((sum, row) => sum + row.quantity, 0);
        const returnTransit = stockRows.reduce((sum, row) => sum + row.inWayFromClient, 0);
        const financeSales = Math.abs(finance?.salesRub || 0);
        const feeShare = (value: number) => financeSales > 0 ? `${(Math.abs(value) / financeSales * 100).toFixed(2)}%` : "—";
        const financeFees = [
          ["平台佣金", finance?.commissionRub || 0, "结算明细"],
          ["物流费用", finance?.logisticsRub || 0, "直发及退货物流"],
          ["仓储费用", finance?.storageRub || 0, "付费仓储"],
          ["入库验收", finance?.acceptanceRub || 0, "付费入库"],
          ["支付手续费", finance?.acquiringRub || 0, "收款服务"],
          ["罚款", finance?.penaltyRub || 0, "平台罚款"],
          ["其他扣款", (finance?.deductionRub || 0) + (finance?.otherRub || 0), "扣款与调整"],
        ] as const;
        const reportCards = [
          { title: "每周销售趋势分析", text: `${validOrders.length} 条有效订单，销售额 ¥${revenue.toFixed(2)}`, state: "已接入", target: "daily" as const },
          { title: "销量 / 实时销售概览", text: `${units} 件 · ${activeProducts} 个活跃 nmId`, state: "已接入", target: "orders" as const },
          { title: "库存报告", text: `${stockUnits} 件可用 · ${returnTransit} 件退回途中`, state: "已接入", target: "inventory" as const },
          { title: "商品评分报告", text: "将结合商品卡片与隐藏商品原因展示评分风险", state: "待 Analytics 报告同步" },
          { title: "隐藏商品", text: "对应 blocked / shadowed 官方 Analytics 报告", state: "待 Analytics 报告同步" },
          { title: "扣款报告", text: "对应 deductions、反作弊与强制标识扣款", state: "待 Analytics 报告同步" },
          { title: "退货和货物移动", text: `${cancelledOrders.length} 条取消订单；正式退货需 goods-return 报告`, state: "部分接入" },
          { title: "品牌销售价格指数", text: "当前公开缓存不含市场基准价，不使用推测值", state: "需单独数据源" },
          { title: "错误标识符 / IMEI", text: "订单与商品缓存不含完整 IMEI 差异报告", state: "需退货申请明细" },
        ];
        return <>
          <section className="card trend-card wb-report-overview">
            <div className="section-heading">
              <div><h2>WB 报告中心</h2><p>把卖家后台报告映射到现有真实订单、库存、广告和利润缓存；未获得的数据明确标注，不生成模拟值。</p></div>
              <div className="wb-monthly-export">
                <label><span>导出月份</span><input type="month" value={reportMonth} onChange={(event) => setReportMonth(event.target.value)} /></label>
                <button className="dark-button" disabled={exportingMonth || !reportMonth} onClick={async () => {
                  setExportingMonth(true);
                  try { const path = await exportWbMonthlyReport(reportMonth); setMessage(`月报已导出：${path}`); }
                  catch (error) { setMessage(`月报导出失败：${String(error)}`); }
                  finally { setExportingMonth(false); }
                }}><FileDown size={16} />{exportingMonth ? "导出中" : "导出完整月报"}</button>
                <span className="date-pill"><CalendarDays size={16} />{range.from} — {range.to}</span>
              </div>
            </div>
            <div className="four-cols">
              <div className="stat blue"><span>有效订单</span><strong>{validOrders.length}</strong><small>按 srid 去重</small></div>
              <div className="stat green"><span>销量</span><strong>{units}</strong><small>当前筛选周期</small></div>
              <div className="stat purple"><span>库存</span><strong>{stockUnits}</strong><small>{stockRows.length} 条仓库快照</small></div>
              <div className="stat orange"><span>取消订单</span><strong>{cancelledOrders.length}</strong><small>不等同正式退货报告</small></div>
            </div>
          </section>
          <section className="wb-report-grid">
            {reportCards.map((item) => (
              <article className="card wb-report-card" key={item.title}>
                <div className="wb-report-icon"><ClipboardList size={20} /></div>
                <div><h3>{item.title}</h3><p>{item.text}</p></div>
                <span className={`badge ${item.state === "已接入" ? "green" : item.state === "部分接入" ? "orange" : "blue"}`}>{item.state}</span>
                {item.target && <button className="outline-button" onClick={() => setTab(item.target)}>查看现有数据</button>}
              </article>
            ))}
          </section>
          {settings?.businessMode !== "cross_border" && <section className="card wb-finance-breakdown">
            <div className="section-heading">
              <div><h2>本土店明确扣费与销售额占比</h2><p>来自 WB Finance 结算明细，不使用订单页预估值；占比统一按扣费绝对值 ÷ 结算销售额计算。</p></div>
              <span className={`badge ${finance?.rows ? "green" : "orange"}`}>{finance?.rows ? `${finance.rows} 条结算明细` : "等待 Finance 同步"}</span>
            </div>
            <div className="wb-finance-totals">
              <div><span>结算销售额</span><strong>₽{financeSales.toLocaleString("zh-CN",{maximumFractionDigits:2})}</strong><small>占比计算基数</small></div>
              <div><span>商品应付金额</span><strong>₽{(finance?.forPayRub || 0).toLocaleString("zh-CN",{maximumFractionDigits:2})}</strong><small>WB forPay 字段</small></div>
              <div><span>物流费占销售额</span><strong>{feeShare(finance?.logisticsRub || 0)}</strong><small>实际结算物流费用</small></div>
            </div>
            <div className="wb-fee-table">
              <div className="wb-fee-head"><span>扣费项目</span><span>实际金额</span><span>销售额占比</span><span>数据口径</span></div>
              {financeFees.map(([label,value,note])=><div className="wb-fee-row" key={label}><b>{label}</b><span>₽{Math.abs(value).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2})}</span><strong>{feeShare(value)}</strong><small>{note}</small></div>)}
            </div>
            <div className="wb-logistics-rule"><Truck size={20}/><div><b>野莓本土后段物流计算参考（WB 规则更新于 2026-08-11）</b><p>实际核算直接采用结算报告的 logistics 字段。预算参考：体积 0–0.2 / 0.4 / 0.6 / 0.8 / 1.0 升的基础费分别为 ₽23 / 26 / 29 / 30 / 32；超过 1 升按 ₽46 + ₽14 × 超出升数。正向物流再乘仓库物流系数与本地化指数；买家拒收/退货的反向物流只按基础体积费，不乘仓库系数和本地化指数。费率会由 WB 调整，因此预算值不能替代最终结算。</p></div></div>
          </section>}
          <section className="card migration-note">
            <AlertTriangle />
            <div><h3>报告口径与同步权限</h3><p>本土扣费来自新版 WB Finance 销售结算明细接口，需要个人或服务 Token 开通“财务”权限。销售和库存继续复用现有缓存；品牌价格指数与完整 IMEI 差异不在当前缓存内，界面不会把取消订单冒充正式退货。</p></div>
          </section>
        </>;
      })()}
      {tab === "daily" && (
        <>
          <div className="hero-grid">
            <section className="card summary">
              <div className="card-title">
                实时销量 <span className="badge green">WB 本地缓存</span>
              </div>
              <div className="four-cols">
                <div className="stat blue">
                  <span>销量</span>
                  <strong>{units}</strong>
                  <small>有效商品件数</small>
                </div>
                <div className="stat blue">
                  <span>销售额</span>
                  <strong>
                    ¥
                    {revenue.toLocaleString(undefined, {
                      maximumFractionDigits: 2,
                    })}
                  </strong>
                  <small>订单实收预估</small>
                </div>
                <div className="stat blue">
                  <span>订单商品行</span>
                  <strong>
                    {orderRows.filter((row) => !row.cancelled).length}
                  </strong>
                  <small>按 srid 去重</small>
                </div>
                <div className="stat blue">
                  <span>平均件单价</span>
                  <strong>¥{avgOrder.toFixed(2)}</strong>
                  <small>销售额 ÷ 件数</small>
                </div>
              </div>
            </section>
            <section className="card summary">
              <div className="card-title">
                广告表现 <span className="badge purple">商品级精确归因</span>
              </div>
              <div className="four-cols">
                <div className="stat purple">
                  <span>广告花费</span>
                  <strong>¥{adSpend.toFixed(2)}</strong>
                  <small>WB Promotion</small>
                </div>
                <div className="stat purple">
                  <span>广告销售额</span>
                  <strong>¥{adSales.toFixed(2)}</strong>
                  <small>归因销售</small>
                </div>
                <div className="stat purple">
                  <span>广告订单</span>
                  <strong>{adOrders}</strong>
                  <small>商品级缓存</small>
                </div>
                <div className="stat purple">
                  <span>点击转化率</span>
                  <strong>
                    {adConversion == null ? "—" : `${adConversion.toFixed(2)}%`}
                  </strong>
                  <small>广告订单 ÷ 点击</small>
                </div>
              </div>
            </section>
          </div>
          {!adRows.length && orderRows.length > 0 && (
            <div className="error-banner">
              <AlertTriangle />
              订单已有数据，但广告缓存是 0 行。WB 广告接口要求 Token
              开通“推广”权限；如果后台确有广告，请更新 Token
              权限后重新同步。系统不会用订单数据伪造广告。
            </div>
          )}
          <section className="card trend-card">
            <div className="section-heading">
              <div>
                <h2>业绩趋势</h2>
                <p>销售额、广告花费和暂估利润的日度变化</p>
              </div>
              <div className="trend-actions">
                <div className="tabs">
                  {(
                    [
                      [7, "最近7天"],
                      [30, "最近30天"],
                      [90, "本季度"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      className={days === value ? "selected" : ""}
                      onClick={() => setDays(value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="date-pill">
                  <CalendarDays size={16} />
                  {range.from} — {range.to}
                </div>
              </div>
            </div>
            <div className="metric-strip">
              <div className="stat blue selected-stat">
                <span>销售额</span>
                <strong>¥{revenue.toFixed(2)}</strong>
                <small>已汇总</small>
              </div>
              <div className="stat green">
                <span>销量</span>
                <strong>{units}</strong>
                <small>有效件数</small>
              </div>
              <div className="stat orange">
                <span>广告花费</span>
                <strong>¥{adSpend.toFixed(2)}</strong>
                <small>{adRows.length ? "商品级缓存" : "暂无缓存"}</small>
              </div>
              <div className="stat green">
                <span>在售商品</span>
                <strong>{activeProducts}</strong>
                <small>订单与库存快照</small>
              </div>
            </div>
            <div ref={wbChartRef} className="report-chart" />
          </section>
          <div className="health-grid">
            <section className="card health-card">
              <div className="card-title">
                经营健康度 <span className="badge blue">真实指标</span>
              </div>
              <div className="health-list">
                <span>
                  广告 ACOS<b>{acos == null ? "—" : `${acos.toFixed(2)}%`}</b>
                </span>
                <span>
                  整体 TACOS / DRR
                  <b>{tacos == null ? "—" : `${tacos.toFixed(2)}%`}</b>
                </span>
                <span>
                  广告 CTR<b>{ctr == null ? "—" : `${ctr.toFixed(2)}%`}</b>
                </span>
                <span>
                  点击－下单转化
                  <b>
                    {adConversion == null ? "—" : `${adConversion.toFixed(2)}%`}
                  </b>
                </span>
                <span>
                  取消商品行
                  <b>{orderRows.filter((row) => row.cancelled).length}</b>
                </span>
                <span>
                  缺成本 SKU<b>{rows.filter((row) => !row.complete).length}</b>
                </span>
              </div>
            </section>
            <section className="card sync">
              <div className="card-title">
                同步状态{" "}
                <span className={`badge ${busy ? "blue" : "green"}`}>
                  ● {busy ? "同步中" : "已连接"}
                </span>
              </div>
              <p>WB 数据按独立 Token 同步并保存至独立 SQLite。</p>
              <div>
                <span>
                  WB 连接<b>{settings?.token ? "已配置" : "未配置"}</b>
                </span>
                <span>
                  广告缓存<b>{adRows.length} 行</b>
                </span>
                <span>
                  数据来源<b>WB 本地快照</b>
                </span>
              </div>
            </section>
          </div>
          <div className="wb-weekly-action">
            <button
              className="outline-button"
              onClick={async () => {
                setBusy(true);
                try {
                  setMessage(await sendWbWeekly(range));
                } catch (e) {
                  setMessage(String(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              发送 WB 周利润到飞书
            </button>
          </div>
          <section className="card table-card">
            <table>
              <thead>
                <tr>
                  <th>日期 / nmId</th>
                  <th>货号 / 仓库</th>
                  <th>销量</th>
                  <th>销售额 CNY</th>
                  <th>广告</th>
                  <th>平台费</th>
                  <th>采购</th>
                  <th>物流</th>
                  <th>利润</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.day}-${row.nmId}`}>
                    <td>
                      {row.day}
                      <small>{row.nmId}</small>
                    </td>
                    <td>
                      <b>{row.article}</b>
                      <small>{row.warehouseName}</small>
                    </td>
                    <td>{row.quantity}</td>
                    <td>¥{row.revenueCny.toFixed(2)}</td>
                    <td>¥{row.adSpendCny.toFixed(2)}</td>
                    <td>¥{row.commissionCny.toFixed(2)}</td>
                    <td>
                      {row.purchaseTotalCny == null
                        ? "—"
                        : `¥${row.purchaseTotalCny.toFixed(2)}`}
                    </td>
                    <td>
                      {row.logisticsTotalCny == null
                        ? "—"
                        : `¥${row.logisticsTotalCny.toFixed(2)}`}
                    </td>
                    <td className={!row.complete ? "incomplete" : ""}>
                      {row.profitCny == null
                        ? "缺成本/物流"
                        : `¥${row.profitCny.toFixed(2)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
      {tab === "costs" && (
        <section className="card table-card">
          <div className="orders-tools wb-cost-tools">
            <div className="card-title">WB 商品成本</div>
            <label className="search">
              <Search size={16} />
              <input value={costQuery} onChange={(e) => setCostQuery(e.target.value)} placeholder="搜索 nmId、货号或仓库模式" />
            </label>
            <span>{filteredCosts.length} / {costs.length} 条</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>nmId</th>
                <th>货号</th>
                <th>采购 CNY</th>
                <th>长</th>
                <th>宽</th>
                <th>高</th>
                <th>重量 kg</th>
                <th>仓库模式</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filteredCosts.map((row) => (
                <tr key={row.nmId}>
                  <td>{row.nmId}</td>
                  <td>
                    <input
                      value={row.article}
                      onChange={(e) => changeWbCost(row.nmId, { article: e.target.value })}
                    />
                  </td>
                  {(
                    [
                      "purchaseCostCny",
                      "lengthCm",
                      "widthCm",
                      "heightCm",
                      "weightKg",
                    ] as const
                  ).map((key) => (
                    <td key={key}>
                      <input
                        type="number"
                        value={row[key] ?? ""}
                        onChange={(e) => changeWbCost(row.nmId, { [key]: e.target.value === "" ? null : Number(e.target.value) })}
                      />
                    </td>
                  ))}
                  <td>
                    <select
                      value={row.warehouseMode}
                      onChange={(e) => changeWbCost(row.nmId, { warehouseMode: e.target.value })}
                    >
                      <option value="auto">自动识别</option>
                      <option value="dongguan">东莞跨境</option>
                      <option value="overseas">俄罗斯海外仓</option>
                      <option value="unknown">未知</option>
                    </select>
                  </td>
                  <td>
                    <button
                      className={`wb-row-save ${dirtyWbCosts.has(row.nmId) ? "dirty" : ""} ${savedWbCost === row.nmId ? "saved" : ""}`}
                      disabled={!dirtyWbCosts.has(row.nmId) || savingWbCost === row.nmId}
                      onClick={() => void saveWbCostRow(row)}
                    >
                      {savedWbCost === row.nmId ? <CheckCircle2 size={15} /> : <Save size={15} />}
                      {savingWbCost === row.nmId ? "保存中" : savedWbCost === row.nmId ? "已保存" : dirtyWbCosts.has(row.nmId) ? "保存修改" : "未修改"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filteredCosts.length && <div className="empty">没有匹配“{costQuery}”的商品成本记录。</div>}
        </section>
      )}
      {tab === "orders" && (
        <section className="card table-card">
          <div className="card-title">
            WB 实时订单缓存 <span>{orderRows.length} 行</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>商品</th>
                <th>日期 / srid</th>
                <th>nmId / 货号</th>
                <th>仓库</th>
                <th>金额 CNY</th>
                <th>状态</th>
                <th>更新时间</th>
              </tr>
            </thead>
            <tbody>
              {orderRows.slice(0, 1000).map((row) => (
                <tr key={row.srid}>
                  <td>{row.imageUrl ? <img className="wb-order-image" src={row.imageUrl} alt={row.article || String(row.nmId)} loading="lazy" /> : <div className="wb-order-image placeholder">暂无图片</div>}</td>
                  <td>
                    {row.day}
                    <small>{row.srid}</small>
                  </td>
                  <td>
                    {row.nmId}
                    <small>{row.article}</small>
                  </td>
                  <td>{row.warehouseName || "—"}</td>
                  <td>¥{row.revenueCny.toFixed(2)}</td>
                  <td>{row.cancelled ? "已取消" : "有效订单"}</td>
                  <td>{row.changedAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!orderRows.length && (
            <div className="empty">当前日期范围尚无 WB 订单缓存。</div>
          )}
        </section>
      )}
      {tab === "ads" && (
        <>
        <section className="card trend-card">
          <div className="section-heading"><div><h2>广告效果看板</h2><p>复用 Ozon 广告监控的花费、归因销售与 ROAS 折线口径</p></div></div>
          <div className="four-cols">
            <div className="stat blue"><span>广告花费</span><strong>¥{adRows.reduce((n,r)=>n+r.spendCny,0).toFixed(2)}</strong></div>
            <div className="stat green"><span>归因销售</span><strong>¥{adRows.reduce((n,r)=>n+r.salesCny,0).toFixed(2)}</strong></div>
            <div className="stat purple"><span>广告订单</span><strong>{adRows.reduce((n,r)=>n+r.orders,0)}</strong></div>
            <div className="stat orange"><span>ROAS</span><strong>{adRows.reduce((n,r)=>n+r.spendCny,0)>0?(adRows.reduce((n,r)=>n+r.salesCny,0)/adRows.reduce((n,r)=>n+r.spendCny,0)).toFixed(2):"—"}</strong></div>
          </div>
          <div ref={wbAdChartRef} className="report-chart" />
        </section>
        <section className="card table-card">
          <div className="card-title">
            WB 商品级广告归因 <span>{adRows.length} 行</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>日期</th>
                <th>活动 / nmId</th>
                <th>曝光</th>
                <th>点击 / CTR</th>
                <th>广告订单</th>
                <th>花费 CNY</th>
                <th>广告销售 CNY</th>
              </tr>
            </thead>
            <tbody>
              {adRows.slice(0, 2000).map((row) => (
                <tr key={`${row.day}-${row.nmId}-${row.campaignId}`}>
                  <td>{row.day}</td>
                  <td>
                    {row.campaignId}
                    <small>{row.nmId}</small>
                  </td>
                  <td>{row.views}</td>
                  <td>
                    {row.clicks}
                    <small>
                      {row.ctr == null ? "—" : `${row.ctr.toFixed(2)}%`}
                    </small>
                  </td>
                  <td>{row.orders}</td>
                  <td>¥{row.spendCny.toFixed(2)}</td>
                  <td>¥{row.salesCny.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!adRows.length && (
            <div className="empty">当前日期范围尚无商品级广告缓存。</div>
          )}
        </section>
        </>
      )}
      {(tab === "domestic_profit" || tab === "cross_profit") && (() => {
        const isDomestic = settings?.businessMode !== "cross_border";
        const scoped = rows;
        const scopedRevenue = scoped.reduce((n, row) => n + row.revenueCny, 0);
        const scopedAds = scoped.reduce((n, row) => n + row.adSpendCny, 0);
        const scopedProfit = scoped.reduce((n, row) => n + (row.profitCny || 0), 0);
        const complete = scoped.filter((row) => row.complete).length;
        return <>
          <section className="card trend-card">
            <div className="section-heading"><div><h2>WB {isDomestic ? "本土" : "跨境"}月度利润</h2><p>{isDomestic ? "本土店只采用当前本土 Token 的结算与经营数据" : "跨境店采用当前跨境 Token 的采购、头程与经营数据"}；两种模式互斥，不再在同一店铺并列展示。</p></div>
              <div className="tabs">{([[1,"日利润"],[7,"周利润"],[30,"月利润"],[90,"季度利润"]] as const).map(([value,label])=><button key={value} className={days===value?"selected":""} onClick={()=>setDays(value)}>{label}</button>)}</div>
            </div>
            <div className="four-cols">
              <div className="stat blue"><span>销售额</span><strong>¥{scopedRevenue.toFixed(2)}</strong><small>{range.from} — {range.to}</small></div>
              <div className="stat orange"><span>广告费</span><strong>¥{scopedAds.toFixed(2)}</strong></div>
              <div className="stat green"><span>暂估利润</span><strong>¥{scopedProfit.toFixed(2)}</strong></div>
              <div className="stat purple"><span>已核算行</span><strong>{complete} / {scoped.length}</strong><small>缺成本或物流不计入利润</small></div>
            </div>
          </section>
          <section className="card table-card"><table><thead><tr><th>日期 / nmId</th><th>货号 / 仓库</th><th>销量</th><th>销售额</th><th>广告</th><th>平台费</th><th>采购</th><th>物流</th><th>利润 / 操作</th></tr></thead><tbody>{scoped.map(row=>{
            const cost = costs.find((item) => item.nmId === row.nmId) || { nmId: row.nmId, article: row.article, purchaseCostCny: null, lengthCm: null, widthCm: null, heightCm: null, weightKg: null, warehouseMode: row.warehouseMode || "auto" };
            return <tr key={`${row.day}-${row.nmId}`} onDoubleClick={() => !row.complete && setEditingWbCost(cost)} className={!row.complete ? "cost-editable-row" : ""} title={!row.complete ? "双击补充成本" : undefined}><td>{row.day}<small>{row.nmId}</small></td><td>{row.article}<small>{row.warehouseName}</small></td><td>{row.quantity}</td><td>¥{row.revenueCny.toFixed(2)}</td><td>¥{row.adSpendCny.toFixed(2)}</td><td>¥{row.commissionCny.toFixed(2)}</td><td>{row.purchaseTotalCny==null?"—":`¥${row.purchaseTotalCny.toFixed(2)}`}</td><td>{row.logisticsTotalCny==null?"—":`¥${row.logisticsTotalCny.toFixed(2)}`}</td><td>{row.profitCny==null?<button className="outline-button" onClick={() => setEditingWbCost(cost)}>补充成本</button>:`¥${row.profitCny.toFixed(2)}`}</td></tr>;
          })}</tbody></table>{!scoped.length&&<div className="empty">当前周期没有匹配仓库模式的商品；明确仓库名会自动归类，也可在“商品与成本”中人工设置。</div>}</section>
        </>;
      })()}
      {editingWbCost && <WbCostEditor row={editingWbCost} close={() => setEditingWbCost(null)} saved={async () => { const nmId = editingWbCost.nmId; setEditingWbCost(null); await load(); setMessage(`nmId ${nmId} 成本已保存，商品与成本及当前盈亏表已同步重新核算。`); }} />}
      {tab === "inventory" && (
        <section className="card table-card">
          <div className="card-title">
            WB 仓库库存{" "}
            <span>
              {stockRows.length} 条库存 · {warehouseRows.length} 个目录仓库
            </span>
          </div>
          <div className="mini-stats">
            <div>
              <span>
                可用库存
                <strong>
                  {stockRows.reduce((n, row) => n + row.quantity, 0)} 件
                </strong>
              </span>
            </div>
            <div>
              <span>
                去客户途中
                <strong>
                  {stockRows.reduce((n, row) => n + row.inWayToClient, 0)} 件
                </strong>
              </span>
            </div>
            <div>
              <span>
                客户退回途中
                <strong>
                  {stockRows.reduce((n, row) => n + row.inWayFromClient, 0)} 件
                </strong>
              </span>
            </div>
          </div>
          <div className="migration-note">
            <AlertTriangle />
            <div>
              <h3>库存口径</h3>
              <p>
                数量来自 2026 新 Analytics `stocks-report/wb-warehouses`
                只读接口；仓库目录来自 Marketplace API。Token 无 Analytics
                权限时保留上次成功缓存，不回退到已停用接口。
              </p>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th>nmId / chrtId</th>
                <th>仓库</th>
                <th>发货区域</th>
                <th>可用库存</th>
                <th>去客户途中</th>
                <th>退回途中</th>
                <th>更新时间</th>
              </tr>
            </thead>
            <tbody>
              {stockRows.slice(0, 5000).map((row) => (
                <tr key={`${row.nmId}-${row.chrtId}-${row.warehouseId}`}>
                  <td>
                    <b>{row.nmId}</b>
                    <small>{row.chrtId}</small>
                  </td>
                  <td>
                    {row.warehouseName}
                    <small>{row.warehouseId}</small>
                  </td>
                  <td>{row.regionName || "—"}</td>
                  <td>{row.quantity}</td>
                  <td>{row.inWayToClient}</td>
                  <td>{row.inWayFromClient}</td>
                  <td>{displayTime(row.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!stockRows.length && (
            <div className="empty">
              尚无 WB 库存缓存；请使用具备 Analytics 权限的 Token 同步。
            </div>
          )}
          <div className="card-title">仓库目录</div>
          <table>
            <thead>
              <tr>
                <th>仓库</th>
                <th>地址</th>
                <th>城市</th>
                <th>国家</th>
                <th>物流识别</th>
                <th>来源键</th>
              </tr>
            </thead>
            <tbody>
              {warehouseRows.map((row) => (
                <tr key={row.warehouseKey}>
                  <td>
                    <b>{row.name || "—"}</b>
                  </td>
                  <td>{row.address || "—"}</td>
                  <td>{row.city || "—"}</td>
                  <td>{row.country || "—"}</td>
                  <td>{row.mode}</td>
                  <td>{row.warehouseKey}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!warehouseRows.length && (
            <div className="empty">尚未同步 WB 仓库目录。</div>
          )}
        </section>
      )}
      {tab === "settings" && settings && (
        <section className="card wb-settings">
          <label>
            店铺业务类型
            <select value={settings.businessMode} onChange={(e) => setSettings({ ...settings, businessMode: e.target.value as "domestic" | "cross_border" })}>
              <option value="domestic">WB 本土店</option>
              <option value="cross_border">WB 跨境店</option>
            </select>
            <small>保存后整个 WB 工作区只使用这一种业务口径</small>
          </label>
          <label>
            店铺名称
            <input
              value={settings.storeName}
              onChange={(e) =>
                setSettings({ ...settings, storeName: e.target.value })
              }
            />
          </label>
          <label>
            WB API Token
            <input
              type="password"
              value={settings.token}
              onChange={(e) =>
                setSettings({ ...settings, token: e.target.value })
              }
            />
          </label>
          <label>
            1 CNY = RUB
            <input
              type="number"
              value={settings.rubPerCny}
              onChange={(e) =>
                setSettings({ ...settings, rubPerCny: Number(e.target.value) })
              }
            />
          </label>
          <label>
            暂估平台费率 %
            <input
              type="number"
              value={settings.commissionPercent}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  commissionPercent: Number(e.target.value),
                })
              }
            />
          </label>
          <label>
            飞书 App ID
            <input
              value={settings.feishuAppId}
              onChange={(e) =>
                setSettings({ ...settings, feishuAppId: e.target.value })
              }
            />
          </label>
          <label>
            飞书 App Secret
            <input
              type="password"
              value={settings.feishuAppSecret}
              onChange={(e) =>
                setSettings({ ...settings, feishuAppSecret: e.target.value })
              }
            />
          </label>
          <label>
            飞书群 Chat ID
            <input
              value={settings.feishuChatId}
              onChange={(e) =>
                setSettings({ ...settings, feishuChatId: e.target.value })
              }
            />
          </label>
          <div className="button-row">
            <input
              value={wbApiPath}
              onChange={(e) => setWbApiPath(e.target.value)}
              placeholder="粘贴 .wb-api.json 完整路径"
            />
            <button
              onClick={async () =>
                setMessage(`WB API 已导出：${await exportWbApiBundle()}`)
              }
            >
              导出 WB API
            </button>
            <button
              disabled={!wbApiPath}
              onClick={async () => {
                await importWbApiBundle(wbApiPath);
                setMessage("WB API 配置已导入并用本机 DPAPI 重新加密");
                await load();
              }}
            >
              导入 WB API
            </button>
            <button onClick={async () => setMessage(await testWbFeishu())}>
              测试飞书
            </button>
            <button
              className="dark-button"
              onClick={async () => {
                await saveWbSettings(settings);
                setMessage("WB 设置已加密保存到独立数据库");
                await load();
              }}
            >
              <Save size={15} />
              保存 WB 设置
            </button>
          </div>
        </section>
      )}
    </>
  );
}

export function MigrationPage({ range }: { range: DateRange }) {
  const [path, setPath] = useState(""),
    [apiPath, setApiPath] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState("");
  const exports = [
    ...["sales", "销售日报"],
    ["orders", "订单明细"],
    ["advertising", "广告明细"],
    ["inventory", "库存快照"],
    ["finance", "Finance 流水"],
    ["costs", "Ozon 成本全字段"],
    ["products", "Ozon 产品与成本迁移包"],
    ["warehouses", "仓库集群映射"],
    ["shipments", "发货跟踪"],
    ["competitors", "竞品快照"],
    ["wb_costs", "WB 成本全字段"],
  ] as Array<[string, string]>;
  const run = async (kind: string) => {
    setBusy(kind);
    try {
      setMessage(`已导出：${await exportDataset(kind, range)}`);
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <header className="page-header">
        <div>
          <span className="eyebrow">DATA PORTABILITY</span>
          <h1>数据迁移与导出</h1>
          <p>
            将本地真实数据导出为带 UTF-8 BOM 的 CSV，便于换机、审计与二次处理
          </p>
        </div>
      </header>
      {message && <div className="sync-message">{message}</div>}
      <section className="migration-grid">
        {exports.map(([kind, label]) => (
          <button
            className="card export-tile"
            disabled={!!busy}
            onClick={() => run(kind)}
            key={kind}
          >
            <Database />
            <span>
              {label}
              <small>
                {kind === "costs" || kind === "wb_costs"
                  ? "包含成本、长宽高和重量"
                  : `${range.from} 至 ${range.to}`}
              </small>
            </span>
            <b>{busy === kind ? "导出中" : "导出 CSV"}</b>
          </button>
        ))}
      </section>
      <section className="card import-panel">
        <h3>API 配置导入与导出</h3>
        <p>
          与 Python 旧版 .ozon-api.json 完全兼容。导入时会在本机重新 DPAPI
          加密；导出文件含明文密钥，请妥善保管并在迁移后删除。
        </p>
        <div>
          <input
            value={apiPath}
            onChange={(e) => setApiPath(e.target.value)}
            placeholder="粘贴 .ozon-api.json 完整路径"
          />
          <button
            className="outline-button"
            disabled={!!busy}
            onClick={async () => {
              setBusy("api-export");
              try {
                setMessage(`API 配置已导出：${await exportApiBundle()}`);
              } catch (e) {
                setMessage(String(e));
              } finally {
                setBusy("");
              }
            }}
          >
            导出当前 API
          </button>
          <button
            className="dark-button"
            disabled={!apiPath || !!busy}
            onClick={async () => {
              setBusy("api-import");
              try {
                setMessage(
                  `成功导入 ${await importApiBundle(apiPath)} 组 API 配置`,
                );
              } catch (e) {
                setMessage(String(e));
              } finally {
                setBusy("");
              }
            }}
          >
            导入 API
          </button>
        </div>
      </section>
      <section className="card import-panel">
        <h3>导入 Ozon 产品 / 成本 CSV</h3>
        <p>
          兼容“成本全字段”和“产品与成本迁移包”：SKU、货号、商品
          ID、名称、图片、采购成本、头程、尺寸、重量和备注。已有 SKU
          按非空字段更新。
        </p>
        <div>
          <input
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="粘贴 CSV 文件完整路径，例如 D:\\迁移\\product_costs.csv"
          />
          <button
            className="dark-button"
            disabled={!path || !!busy}
            onClick={async () => {
              setBusy("import");
              try {
                setMessage(
                  `成功导入 ${await importProductCostsCsv(path)} 条产品成本`,
                );
              } catch (e) {
                setMessage(String(e));
              } finally {
                setBusy("");
              }
            }}
          >
            导入成本
          </button>
        </div>
      </section>
    </>
  );
}


