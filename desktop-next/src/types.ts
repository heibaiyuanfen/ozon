export type PageKey =
  | "dashboard"
  | "orders"
  | "products"
  | "product_journal"
  | "advertising"
  | "promotions"
  | "ad_experiments"
  | "daily_tasks"
  | "contracts"
  | "procurement_board"
  | "purchase_orders"
  | "freight_quotes"
  | "reports"
  | "monthly_profit"
  | "weekly_report"
  | "cross_profit"
  | "price_intelligence"
  | "purchase_tracking"
  | "cross_border_ops"
  | "growth_center"
  | "inventory"
  | "fbs"
  | "supply"
  | "packing"
  | "sync"
  | "feishu"
  | "wb"
  | "migration"
  | "listing"
  | "competitors"
  | "product_analysis"
  | "selection_library"
  | "local_selection"
  | "new_product_profit"
  | "ogr_profit"
  | "delivery_fee_query"
  | "product_transfer"
  | "competitor_shop"
  | "mind_map"
  | "shops"
  | "settings";

export interface Shop {
  id: string;
  name: string;
  kind: "local" | "cross_border";
  apiName: string;
  active: boolean;
  databaseSizeBytes: number;
}

export interface DateRange {
  from: string;
  to: string;
}
export interface CompetitorShopProduct { id:number;shopName:string;sku:string;title:string;imageUrl:string;listingUrl:string;brand:string;category:string;salesMethod:string;price:number;sales:number;revenue:number;salesGrowth:number;revenueGrowth:number;grossMargin:number;totalImpressions:number;impressions:number;productViews:number;viewToCart:number;searchToCart:number;averageDiscount:number;promoSalesShare:number;impressionToOrder:number;orderConversion:number;adCostShare:number;estimatedAdCost:number;returnCancelRate:number;lostRevenue:number;rating:number;ratingCount:number;sellerType:string;fulfillment:string;weightKg:number|null;launchAge:string;updatedAt:string }
export interface CompetitorSeerfarCapture { productId:number;sku:string;sellerPriceRub:number|null;weightG:number|null;dimensionsMm:string;category:string;stock:number|null;seller:string;listingDate:string;imageUrl:string;capturedAt:string }
export interface CompetitorShopImportResult { shopName:string;imported:number;updated:number;sourceFile:string }

export interface SelectionCategory { id:number; name:string; note:string; itemCount:number }
export interface SelectionItem { id:number; categoryId:number|null; categoryName:string; productName:string; imageUrl:string; targetMarket:string; competitorUrl:string; purchaseUrl:string; competitorPrice:number|null; purchasePrice:number|null; targetPrice:number|null; estimatedMonthlySales:number|null; weightKg:number|null; lengthCm:number|null; widthCm:number|null; heightCm:number|null; status:string; priority:string; tags:string; advantages:string; risks:string; notes:string; createdAt:string; updatedAt:string }
export type SelectionCategoryInput={id:number|null;name:string;note:string};
export type SelectionItemInput=Omit<SelectionItem,"id"|"categoryName"|"createdAt"|"updatedAt"> & {id:number|null};

export interface OzonPromotion {
  id: number;
  title: string;
  actionType: string;
  description: string;
  dateStart: string;
  dateEnd: string;
  freezeDate: string;
  potentialProductsCount: number;
  participatingProductsCount: number;
  bannedProductsCount: number;
  isParticipating: boolean;
  isVoucherAction: boolean;
  withTargeting: boolean;
  orderAmount: number;
  discountType: string;
  discountValue: number;
}

export interface OzonPromotionsData {
  promotions: OzonPromotion[];
  cachedAt: string;
  source: "api" | "cache";
}

export interface OzonPromotionProduct {
  id: number;
  sku: string;
  currencyCode: string;
  price: number;
  actionPrice: number;
  maxActionPrice: number;
  minActionPrice: number;
  stock: number;
  minStock: number;
  addMode: string;
}

export interface OzonPromotionProductsData {
  products: OzonPromotionProduct[];
  total: number;
}

export interface OzonPromotionActionResult {
  success: boolean;
  message: string;
  rejected: Array<{ product_id?: number; reason?: string }>;
}

export interface DashboardData {
  netDaily?: NetDashboardDay[];
  revenue: number;
  orders: number;
  soldUnits: number;
  activeProducts: number;
  adSpend: number;
  adRevenue: number;
  adOrders: number;
  conversionRate: number | null;
  trend: Array<{
    day: string; adMissing?:boolean; adEstimated?:boolean;
    revenue: number;
    units: number;
    adSpend: number;
  }>;
  lastSync: string | null;
  acos: number | null;
  tacos: number | null;
  ctr: number | null;
  returnUnits: number;
  returnRate: number | null;
  cancellationUnits: number;
  cancellationRate: number | null;
  views: number;
  orderConversion: number | null;
}

export interface NetDashboardDay {
  day: string;
  cancellationComplete: boolean;
  cancellationSyncedAt: string | null; revenue: number; units: number; cancellationUnits: number;
  cancellationAmount: number; netRevenue: number; netUnits: number;
  adSpend: number; adRevenue: number; estimatedNetAdRevenue: number;
  estimatedAcos: number | null; tacos: number | null;
  estimatedProducts: number; unmatchedUnits: number;
  products: Array<{ sku: string; offerId: string; name: string; revenue: number;
    units: number; cancellationUnits: number; cancellationAmount: number;
    netRevenue: number; netUnits: number; amountBasis: string }>;
}

export interface OrderRow {
  storageType?: string | null;
  eventId: string;
  postingNumber: string;
  sku: string;
  offerId: string;
  productName: string;
  quantity: number;
  scheme: string;
  status: string;
  amount: number;
  createdAt: string;
  updatedAt: string;
  origin: string;
  destination: string;
  estimatedDelivery: number | null;
  estimateBasis: string;
  imageUrl: string;
  supplierUrl: string;
}

export interface AdvertisingData {
  campaignTrend: Record<string, Array<AdvertisingData["trend"][number] & { tacosPercent?: number }>>;
  impressions: number;
  clicks: number;
  cartAdds: number;
  orders: number;
  revenue: number;
  spend: number;
  clickSpend: number;
  orderSpend: number;
  unclassifiedSpend: number;
  ctr: number | null;
  cpc: number | null;
  roas: number | null;
  conversionRate: number | null;
  cpa: number | null;
  acos: number | null;
  breakEvenRoas: number | null;
  targetRoas: number | null;
  maxCpa: number | null;
  knownCostMargin: number | null;
  marginCoveragePercent: number;
  campaigns: Array<{
    id: string;
    name: string;
    state: string;
    paymentType: string;
    impressions: number;
    clicks: number;
    orders: number;
    spend: number;
    revenue: number;
    roas: number | null;
    ctr: number | null;
    cpc: number | null;
    conversionRate: number | null;
    cpa: number | null;
    acos: number | null;
    diagnosisLevel: string;
    diagnosisText: string;
    recommendedAction: string;
    budget: number;
  }>;
  products: Array<{
    sku: string; offerId: string; name: string;
    impressions: number; clicks: number; orders: number;
    spend: number; clickSpend: number; orderSpend: number; unclassifiedSpend: number; billingTypes: string; adRevenue: number; totalRevenue: number;
    acos: number | null; tacos: number | null; roas: number | null;
  }>;
  trend: Array<{
    day: string;
    impressions: number;
    clicks: number;
    orders: number;
    spend: number;
    revenue: number;
  }>;
}

export interface AdvertisingSeriesReport {
  dateFrom: string;
  dateTo: string;
  skuCount: number;
  impressions: number;
  clicks: number;
  adOrders: number;
  totalUnits: number;
  spend: number;
  adRevenue: number;
  totalRevenue: number;
  ctr: number | null;
  conversionRate: number | null;
  cpc: number | null;
  cpa: number | null;
  acos: number | null;
  tacos: number | null;
  roas: number | null;
  members: Array<{
    sku: string;
    offerId: string;
    name: string;
    impressions: number;
    clicks: number;
    adOrders: number;
    totalUnits: number;
    spend: number;
    adRevenue: number;
    totalRevenue: number;
    acos: number | null;
    tacos: number | null;
    roas: number | null;
  }>;
}

export interface CampaignActionLog {
  id: number;
  action: string;
  requestedValue: string;
  beforeState: string;
  beforeBudget: number;
  afterState: string;
  afterBudget: number;
  status: string;
  message: string;
  createdAt: string;
  beforeSpend: number;
  beforeRevenue: number;
  afterSpend: number;
  afterRevenue: number;
}

export interface CampaignPreviewProduct { sku: string; offerId?: string; name?: string; imageUrl?: string; impressions?: number; clicks?: number; orders?: number; spend?: number; revenue?: number; }

export interface CampaignMonitorData {
  priceEvents?:Array<{id:number;sku:string;day:string;before:number;after:number;currency:string}>;
  id: string;
  name: string;
  state: string;
  budget: number;
  budgetSource: string;
  budgetKnown: boolean;
  cpcDay: string;
  skuCpc: Record<string, number>;
  products: CampaignPreviewProduct[];
  productSource: string;
  productFrom: string;
  productTo: string;
  daily: AdvertisingData["trend"];
  logs: CampaignActionLog[];
}

export interface CampaignControlInput {
  campaignId: string;
  action: "activate" | "deactivate" | "budget";
  weeklyBudget?: number;
  confirmation: string;
  expectedShopId?: string;
}
export interface CampaignInventoryRow { id: string; name: string; state: string; budget?: number | null; }

export interface ProductRow {
  sku: string;
  offerId: string;
  productId: string;
  barcodes: string[];
  name: string;
  revenue: number;
  orderedUnits: number;
  deliveredUnits: number;
  returns: number;
  cancellations: number;
  unitCost: number | null;
  firstMileCost: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  weightKg: number | null;
  note: string;
  updatedAt: string;
}

export interface ProductBarcodeSyncResult {
  requested: number;
  productsFound: number;
  productsWithBarcodes: number;
  barcodesSaved: number;
  productsMissingBarcodes: number;
}

export interface ProductCostInput {
  sku: string;
  unitCost: number | null;
  firstMileCost: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  weightKg: number | null;
  note: string;
}

export interface InventoryRow {
  sku: string;
  offerId: string;
  productName: string;
  availableStock: number;
  portalStock: number | null;
  reservedStock: number | null;
  transitStock: number;
  requestedStock: number;
  procurementLinked: boolean;
  domesticProductionStock: number;
  domesticWarehouseStock: number;
  overseasTransitStock: number;
  overseasArrivedStock: number;
  warehouseCount: number;
  dailySales: number;
  dailySales7d: number;
  demandTrendPercent: number | null;
  estimatedDays: number | null;
  healthStatus: "stockout" | "critical" | "warning" | "overstock" | "healthy" | "slow" | "empty";
  healthText: string;
  suggestedQty: number;
  plannedQty: number;
  returnUnits30d: number;
  returnRate30d: number | null;
  returnLogisticsCost30d: number;
  updatedAt: string;
}
export interface InventoryAlertProduct {
  shopId: string;
  shopName: string;
  sku: string;
  offerId: string;
  productName: string;
  threshold: number;
  lastStock: number | null;
  lastDailySales: number;
  lastSellableDays: number | null;
  lastCheckedAt: string;
}
export interface InventoryAlertState {
  enabled: boolean;
  dailyTime: string;
  lastRunDay: string;
  lastStartedAt: string;
  lastFinishedAt: string;
  lastStatus: string;
  lastMessage: string;
  pendingNotification: boolean;
  selectedShopIds: string[];
  availableShops: AutoSyncShopOption[];
  products: InventoryAlertProduct[];
}
export interface InventoryAlertSettingsInput {
  enabled: boolean;
  dailyTime: string;
  selectedShopIds: string[];
}
export interface InventoryAlertProductInput {
  sku: string;
  offerId: string;
  productName: string;
  threshold: number;
}

export interface ConnectionStatus {
  sellerClientId: string;
  sellerApiConfigured: boolean;
  performanceClientId: string;
  performanceApiConfigured: boolean;
  aiBaseUrl: string;
  aiModel: string;
  aiConfigured: boolean;
  feishuConfigured: boolean;
  lastSuccessfulSync: string | null;
}
export interface CredentialsForm {
  sellerClientId: string;
  sellerApiKey: string;
  performanceClientId: string;
  performanceClientSecret: string;
  aiBaseUrl: string;
  aiApiKey: string;
  aiModel: string;
  feishuBaseUrl: string;
  feishuAppId: string;
  feishuAppSecret: string;
  feishuAppToken: string;
  feishuProductTableId: string;
  feishuWeeklyTableId: string;
  feishuTrackingTableId: string;
  feishuSeriesTableId: string;
  feishuChatId: string;
  feishuPackingFolderToken: string;
  localTaxRate: string;
  localPayoutFeeRate: string;
  localRubPerCny: string;
  crossBorderRubPerCny: string;
}
export interface WarehouseMapping {
  warehouseName: string;
  warehouseMode: string;
  clusterName: string;
  orderCount: number;
}
export interface FbsOrderRow {
  postingNumber: string;
  offerId: string;
  sku: string;
  productName: string;
  orderedAt: string;
  status: string;
  origin: string;
  destination: string;
  deadline: string;
  alertLevel: "overdue" | "warning" | "pending" | "shipped";
  estimatedDelivery: number | null;
  estimateBasis: string;
}
export interface CompetitorSnapshot {
  capturedAt: string;
  price: number | null;
  salesTotal: number | null;
}
export interface CompetitorRow {
  id: number;
  isDemo: boolean;
  productUrl: string;
  productCode: string;
  name: string;
  imageUrl: string;
  latestPrice: number | null;
  previousPrice: number | null;
  priceChange: number | null;
  priceChangePercent: number | null;
  priceMin30d: number | null;
  priceMax30d: number | null;
  priceAvg30d: number | null;
  priceAlertLevel: "critical" | "warning" | "opportunity" | "stable" | "pending";
  priceAlertText: string;
  priceChanges30d: number;
  promotionSuspected: boolean;
  dailySales: number | null;
  weeklySales: number | null;
  monthlySales: number | null;
  latestStatus: string;
  latestObservedAt: string;
  latestRetryCount: number;
  latestNotes: string;
  snapshots: CompetitorSnapshot[];
}
export interface CompetitorRunSummary {
  runId: string;
  startedAt: string;
  finishedAt: string;
  requested: number;
  completed: number;
  ok: number;
  blocked: number;
  changedLayout: number;
  inaccessible: number;
  ambiguousMatch: number;
  incomplete: number;
  status: string;
  notes: string;
}

export interface CompetitorCollectionProgress {
  running: boolean;
  runId: string;
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  currentId: number | null;
  currentCode: string;
  stage: string;
  message: string;
  stopRequested: boolean;
  tasks: CompetitorCollectionTask[];
}
export interface CompetitorCollectionTask {
  id: number;
  productCode: string;
  productUrl: string;
  status: string;
  stage: string;
  message: string;
  retryCount: number;
  startedAt: string;
  finishedAt: string;
  stopRequested: boolean;
}
export interface CompetitorAlertSettings {
  warningDropPercent: number;
  criticalDropPercent: number;
  opportunityRisePercent: number;
}
export interface SyncAllResult {
  sellerRows: number | null;
  performanceRows: number | null;
  financeRows: number | null;
  sellerError: string;
  performanceError: string;
  financeError: string;
}
export interface AutoSyncShopResult {
  shopId: string;
  shopName: string;
  status: string;
  message: string;
  sellerRows: number | null;
  performanceRows: number | null;
  financeRows: number | null;
}
export interface AutoSyncShopOption {
  shopId: string;
  shopName: string;
}
export interface AutoSyncState {
  syncOnStartup: boolean;
  scheduledEnabled: boolean;
  intervalMinutes: number;
  lookbackDays: number;
  startupShopIds: string[];
  manualShopIds: string[];
  availableShops: AutoSyncShopOption[];
  lastStartedAt: string;
  lastFinishedAt: string;
  lastStatus: string;
  lastMessage: string;
  shopResults: AutoSyncShopResult[];
}
export interface AutoSyncSettingsInput {
  syncOnStartup: boolean;
  scheduledEnabled: boolean;
  intervalMinutes: number;
  startupShopIds: string[];
  manualShopIds: string[];
}
export interface BusinessReport {
  revenue: number;
  orders: number;
  adSpend: number;
  financeNet: number;
  salesReturns: number;
  partnerPrograms: number;
  accrualFees: number;
  otherAdjustments: number;
  commission: number;
  financeAdvertising: number;
  deliveryFees: number;
  returnFees: number;
  purchaseCost: number;
  firstMileCost: number;
  estimatedProfit: number;
  settledProfit: number | null;
  taxRate: number;
  taxAmount: number;
  payoutFeeRate: number;
  payoutFee: number;
  afterTaxProfit: number | null;
  acquiring: number;
  storagePackaging: number;
  penaltiesAdjustments: number;
  partnerServices: number;
  serviceRecalculations: number;
  compensation: number;
  extraAccrualGroups?: Record<string, number>;
  otherFinanceFees: number;
  unallocatedFinanceAmount: number;
  financeOperations: number;
  exactSkuOperations: number;
  unallocatedOperations: number;
  cashFlowReportedTotal: number;
  reconciliationDifference: number | null;
  missingCostSkus: number;
  costedUnits: number;
  missingCostUnits: number;
  daily: Array<{
    day: string;
    revenue: number;
    orders: number;
    adSpend: number;
  }>;
}
export interface LocalWeeklyReport {
  financeSales: number;
  from: string; to: string;
  revenue: number; adRevenue: number; units: number; adUnits: number;
  acos: number | null; tacos: number | null; profit: number | null;
  profitNote: string; salesDays: number; adDays: number;
  daily: Array<{ day: string; revenue: number; adRevenue: number; units: number; adUnits: number; adSpend: number; acos: number | null; tacos: number | null }>;
  products: Array<{ sku: string; offerId: string; name: string; revenue: number; units: number; adRevenue: number | null; adUnits: number | null; adSpend: number | null; acos: number | null; tacos: number | null }>;
  orderPostings: Array<[string, string]> | null;
  previousProducts: LocalWeeklyReport["products"];
  previousSalesDays: number;
  profitBreakdown: Array<{ label: string; amount: number; note: string }>;
  profitLog: Array<{ id: number; recordedAt: string; snapshot: { profit: number | null; items: Record<string, number> } }>;
}
export interface MissingCostRow {
  sku: string;
  offerId: string;
  productName: string;
  units: number;
  missingPurchase: boolean;
  missingFirstMile: boolean;
  missingWeight: boolean;
  missingDimensions: boolean;
  unitCost: number | null;
  firstMileCost: number | null;
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  note: string;
}
export interface AnalyticsDetail {
  products: Array<{
    sku: string;
    offerId: string;
    productName: string;
    units: number;
    revenue: number;
    adSpend: number;
    purchaseCost: number | null;
    firstMileCost: number | null;
    platformFees: number;
    estimatedProfit: number | null;
    profitRate: number | null;
    crossBorderFreight: number | null;
    costComplete: boolean;
  }>;
  dailyProducts: Array<{
    day: string;
    sku: string;
    offerId: string;
    productName: string;
    units: number;
    revenue: number;
    returns: number;
    cancellations: number;
    views: number;
    adSpend: number;
    adOrders: number;
    tacos: number | null;
    adCostPerOrder: number | null;
    estimatedProfit: number | null;
    costComplete: boolean;
  }>;
  series: Array<{
    periodType: string;
    period: string;
    series: string;
    skuCount: number;
    units: number;
    revenue: number;
  }>;
  weekly: Array<{
    period: string;
    revenue: number;
    units: number;
    adSpend: number;
    adOrders: number;
    adOrderShare: number;
    acots: number;
    returns: number;
    cancellations: number;
    estimatedProfit: number;
  }>;
  weeklyDaily: Array<{
    day: string;
    revenue: number;
    units: number;
    adSpend: number;
    adOrders: number;
    adOrderShare: number;
    acots: number;
    returns: number;
    cancellations: number;
  }>;
}
export interface CrossBorderReport {
  settlement: FinanceSettlementReport;
  freightThresholdCny: number;
  dateFrom: string;
  dateTo: string;
  rubPerCny: number;
  revenueCny: number;
  units: number;
  adSpendCny: number;
  performanceAdSpendCny: number;
  starsMembershipCny: number;
  estimatedPlatformFeesCny: number;
  purchaseAndFreightCny: number;
  profitCny: number | null;
  settledFinanceNetCny: number;
  financeAvailable: boolean;
  commissionRate: number | null;
  acquiringRate: number | null;
  missingCostSkus: number;
  fbpOrders: number;
  rfbsOrders: number;
  whdOrders: number;
  daily: Array<{
    day: string;
    units: number;
    revenueCny: number;
    adSpendCny: number;
    purchaseAndFreightCny: number;
    profitCny: number | null;
  }>;
  rows: Array<{
    sku: string;
    offerId: string;
    productName: string;
    units: number;
    imageUrl: string;
    firstMileCost: number | null;
    lengthCm: number | null;
    widthCm: number | null;
    heightCm: number | null;
    note: string;
    fulfillmentOrders: number;
    fbpOrders: number;
    rfbsOrders: number;
    whdOrders: number;
    revenueCny: number;
    sellingPriceCny: number;
    purchaseCostCny: number | null;
    weightKg: number | null;
    freightUnitCny: number | null;
    purchaseTotalCny: number | null;
    freightTotalCny: number | null;
    estimatedPlatformFeesCny: number | null;
    contributionCny: number | null;
    financeSettledCny: number | null;
    commissionRate: number | null;
    acquiringRate: number | null;
    costComplete: boolean;
  }>;
}
export interface FinanceSettlementEntry {
  operationId: string; day: string; operationType: string;
  netCny: number; saleCny: number; commissionCny: number; deliveryCny: number;
  returnDeliveryCny: number; advertisingCny: number; otherCny: number;
}
export interface FinanceSettlementOrder {
  key: string; postingNumber: string; firstDay: string; lastDay: string;
  netCny: number; saleCny: number; refundsCny: number; commissionCny: number;
  deliveryCny: number; returnDeliveryCny: number; advertisingCny: number; otherCny: number;
  knownPurchaseCny: number; purchaseCny: number | null;
  profitBeforeReturnRecoveryCny: number | null; profitCny: number | null;
  returnReview: boolean; issues: string[];
  relatedProducts: Array<{sku: string; offerId: string; productName: string}>;
  products: Array<{sku: string; offerId: string; quantity: number | null; unitCostCny: number | null; purchaseCny: number | null; quantitySource: string}>;
  entries: FinanceSettlementEntry[];
}
export interface FinanceSettlementReport {
  netCny: number; saleCny: number; refundsCny: number; commissionCny: number;
  deliveryCny: number; returnDeliveryCny: number; advertisingCny: number; otherCny: number;
  knownPurchaseCny: number; purchaseCny: number | null;
  profitBeforeReturnRecoveryCny: number | null; profitCny: number | null;
  operationCount: number; missingCostOrders: number; returnReviewOrders: number;
  rows: FinanceSettlementOrder[];
}
export interface FinanceBreakdownRow {
  category: string;
  categoryLabel: string;
  name: string;
  apiName: string;
  rowsCount: number;
  amount: number;
}
export interface DataCoverageRow {
  source: string;
  rowsCount: number;
  dateFrom: string;
  dateTo: string;
  lastSuccess: string;
}
export interface ListingSettings {
  ledgerPath: string;
  ledgerShopName: string;
  toolExecutable: string;
  toolDataDir: string;
}
export interface ListingRow {
  shopName: string;
  platform: string;
  offerId: string;
  productId: string;
  productTitle: string;
  supplierUrl: string;
  currencyCode: string;
  unitCostCny: number | null;
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  status: string;
  listingMode: string;
  pricingMode: string;
  price: number | null;
  profit: number | null;
  roiPercent: number | null;
  category: string;
  importTaskId: string;
  updatedAt: string;
}
export interface ListingJob {
  id: number;
  sourceUrl: string;
  article: string;
  offerId: string;
  title: string;
  categoryId: string;
  categoryDisplay: string;
  status: string;
  stage: number;
  error: string;
  payload: Record<string, unknown>;
  updatedAt: string;
}
export interface ListingCategory {
  descriptionCategoryId: number;
  typeId: number;
  name: string;
  display: string;
  score: number;
}
export interface ListingDraftInput {
  id: number;
  offerId: string;
  title: string;
  categoryId: string;
  categoryDisplay: string;
  typeId: string;
  price: string;
  weight: number;
  depth: number;
  width: number;
  height: number;
  description: string;
  images: string[];
  attributes: unknown[];
  complexAttributes: unknown[];
}
export interface ListingPriceInput {
  purchaseCost: number;
  labelFee: number;
  targetRoiPercent: number;
  weightKg: number;
  salesCommissionPercent: number;
  salesCommissionDiscountPercent: number;
  advertisingPercent: number;
  cargoLossPercent: number;
  minimumSalePrice: number;
}
export interface ListingPriceBreakdown {
  price: number;
  shipping: number;
  salesCommission: number;
  logisticsCommission: number;
  advertising: number;
  cargoLoss: number;
  invested: number;
  profit: number;
  roiPercent: number;
}
export interface InsightRow {
  id: string;
  name: string;
  skus: string[];
  offerIds: string[];
  dayUnits: number;
  weekUnits: number;
  monthUnits: number;
  dayRevenue: number;
  weekRevenue: number;
  monthRevenue: number;
  dayAdSpend: number;
  weekAdSpend: number;
  monthAdSpend: number;
  dayAdOrders: number;
  weekAdOrders: number;
  monthAdOrders: number;
  clusters: Array<{ cluster: string; orders: number; share: number }>;
  adSource: string;
}
export interface ProductDetail {
  sku: string;
  offerId: string;
  name: string;
  trend: Array<{
    day: string; adMissing?:boolean; adEstimated?:boolean;
    units: number;
    revenue: number;
    adSpend: number;
  }>;
  clusters: Array<{
    cluster: string;
    historicalShare: number;
    configuredWeight: number;
    orders: number;
  }>;
  price: ProductPrice | null;
  priceLogs: ProductPriceLog[];
}
export interface ProductAnalysisRow {
  sku: string; offerId: string; name: string; day: string;
  impressions: number; clicks: number; adOrders: number;
  adRevenue: number; adSpend: number; totalUnits: number; totalRevenue: number;
  price: number | null; stock: number;
  ctr: number | null; cpc: number | null; cvr: number | null;
  cpa: number | null; roas: number | null; cpaLimit: number | null;
  breakEvenRoas: number | null; inventoryDays: number | null;
  purchaseCost: number | null; firstMileCost: number | null;
  platformUnitCost: number | null;
  incrementalRoas: number | null; clicks3d: number; sampleReady: boolean;
  units7d: number; previousUnits7d: number;
  revenue7d: number; previousRevenue7d: number;
  adSpend7d: number; previousAdSpend7d: number;
  adOrders7d: number; previousAdOrders7d: number;
  adRevenue7d: number; previousAdRevenue7d: number;
  overallScore: number; trafficScore: number; conversionScore: number;
  profitScore: number; inventoryScore: number; scaleScore: number;
  grade: string; confidence: string;
  adSource: string; ruleVersion: string;
  diagnosis: string; action: string;
}
export interface ListingAttributeDefinition {
  id: number;
  name: string;
  description: string;
  attributeComplexId: number;
  isRequired: boolean;
  isCollection: boolean;
  dictionaryId: number;
  maxValueCount: number;
  groupName: string;
}
export interface ListingValidation {
  valid: boolean;
  issues: string[];
  missingRequired: string[];
}
export interface ListingAiFillResult {
  filled: number;
  freeTextFilled: number;
  dictionaryFilled: number;
  missingRequired: string[];
}
export interface ListingAttributeValueInput {
  id: number;
  attributeId: number;
  attributeComplexId: number;
  attributeName: string;
  isCollection: boolean;
  dictionaryValueId: number;
  value: string;
}
export interface ListingDictionaryValue {
  id: number;
  value: string;
  info: string;
}
export interface ProductPrice {
  sku: string;
  offerId: string;
  productId: string;
  currencyCode: string;
  price: number;
  oldPrice: number;
  minPrice: number;
  marketingSellerPrice: number | null;
  retailPrice: number | null;
  netPrice: number | null;
  syncedAt: string;
}
export interface ProductPriceLog {
  id: number;
  beforePrice: number;
  requestedPrice: number;
  verifiedPrice: number | null;
  status: string;
  message: string;
  createdAt: string;
}
export interface ProductPriceUpdate {
  sku: string;
  price: number;
  oldPrice: number;
  minPrice: number;
  currencyCode: string;
}
export interface SupplyOrder {
  crossdockCharge?: number | null;
  crossdockUnmatchedSupplies?: number | null;
  crossdockLastChargeDate?: string | null;
  orderId: number;
  orderNumber: string;
  state: string;
  createdDate: string;
  dataFillingDeadline: string;
  dropoffName: string;
  dropoffAddress: string;
  timeslotFrom: string;
  timeslotTo: string;
  timezoneName: string;
  supplyType: string;
  clusters: string;
  storageWarehouses: string;
  supplyStates: string;
  suppliesCount: number;
}
export interface SupplyOrderItem {
  productName: string;
  sku: string;
  offerId: string;
  cargoMarks: string[];
  cargoDetails?: Record<string, { quantity: number | null; special: boolean }>;
  quantity: number;
}
export interface SupplyCargoSupply {
  supplyId: number;
  clusterId: string;
  items: Array<{ sku: string; offerId: string; name: string; quantity: number; barcode: string }>;
  cargoCount: number | null;
  cargoStatusError: string;
  readError: string;
}
export interface SupplyCargoBox {
  items: Array<{ sku: string; quantity: number }>;
}
export interface SupplyCargoSubmitResult {
  operationId: string;
  message: string;
}
export interface SupplyCargoOperationStatus {
  status: string;
  message: string;
}
export interface SupplyOrderItemsResult {
  rows: SupplyOrderItem[];
  warning: string;
  fromCache: boolean;
  cachedAt: string;
}
export interface SupplyOrderItemsProgress {
  status: string;
  total: number;
  completed: number;
  stage: string;
  message: string;
}
export interface SupplyTimeslot {
  from: string;
  to: string;
}
export interface SupplyDropoffOption {
  warehouseId: number;
  warehouseType: string;
  name: string;
  address: string;
}
export interface SupplyDraftGroupInput {
  macrolocalClusterId: string;
  items: Array<{ sku: string; quantity: number }>;
}
export interface SupplyClusterWarehouseInput {
  macrolocalClusterId: string;
  storageWarehouseId: number;
}
export interface SupplyDraftCreated {
  draftId: number;
  macrolocalClusterId: string;
  status: string;
  message: string;
}
export interface SupplyDraftDestination {
  macrolocalClusterId: string;
  storageWarehouseId: number;
  name: string;
  address: string;
}
export interface SupplyDraftStatus {
  draftId: number;
  status: string;
  message: string;
  destinations: SupplyDraftDestination[];
  clusterCount: number;
  clustersWithoutWarehouses: string[];
  errorReasons: string[];
  planSource: string;
  productChecks: Array<{ sku: string; offerId: string; productName: string; clusterId: string; clusterName: string; plannedQuantity: number | null; acceptedQuantity: number | null; shortageQuantity: number | null; status: string; reason: string }>;
}
export interface SupplyClusterPlan {
  sku: string;
  offerId: string;
  productName: string;
  macrolocalClusterId: string;
  clusterName: string;
  availableStock: number;
  transitStock: number;
  requestedStock: number;
  dailySales: number;
  recommendedQty: number;
  plannedQty: number;
  targetDays: number;
  planSaved: boolean;
  manualPlan: boolean;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  volumeLiters?: number | null;
}
export interface SyncLog {
  id: number;
  startedAt: string;
  finishedAt: string;
  source: string;
  status: string;
  rowsCount: number;
  message: string;
}
export interface ShipmentTracking {
  trackingId: string;
  productName: string;
  batchNo: string;
  shopName: string;
  quantity: number;
  cargoStatus: string;
  channel: string;
  domesticArrival: string;
  foreignArrival: string;
  notifiedForeignArrival: string;
  source: string;
  updatedAt: string;
  needsNotification: boolean;
  skuAllocations: ShipmentSkuAllocation[];
  settlementCompleted: boolean;
}
export interface ShipmentSkuAllocation { sku: string; quantity: number }
export interface ShipmentSkuOption { sku: string; offerId: string; name: string }
export interface ShipmentSettlementItem {
  sku: string; batchQuantity: number; requestedStock: number;
  fboQuantity: number; fbsQuantity: number; overseasRemainingQuantity: number;
  lossQuantity: number; otherQuantity: number; note: string;
}
export interface WbSettings {
  storeName: string;
  businessMode: "domestic" | "cross_border";
  token: string;
  rubPerCny: number;
  commissionPercent: number;
  feishuAppId: string;
  feishuAppSecret: string;
  feishuChatId: string;
  lastSyncStatus: "never" | "running" | "success" | "partial" | "failed";
  lastSyncMessage: string;
  lastSyncAt: string;
}
export interface WbCost {
  nmId: number;
  article: string;
  purchaseCostCny: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  weightKg: number | null;
  warehouseMode: string;
}
export interface WbDaily {
  day: string;
  nmId: number;
  article: string;
  warehouseName: string;
  warehouseMode: string;
  quantity: number;
  revenueCny: number;
  adSpendCny: number;
  commissionCny: number;
  purchaseTotalCny: number | null;
  logisticsTotalCny: number | null;
  profitCny: number | null;
  complete: boolean;
}
export interface WbOrderRow {
  srid: string;
  day: string;
  changedAt: string;
  nmId: number;
  article: string;
  warehouseName: string;
  revenueCny: number;
  cancelled: boolean;
  imageUrl: string;
}
export interface WbAdRow {
  day: string;
  nmId: number;
  campaignId: number;
  spendCny: number;
  orders: number;
  salesCny: number;
  views: number;
  clicks: number;
  ctr: number | null;
}
export interface WbWarehouseRow {
  warehouseKey: string;
  name: string;
  address: string;
  city: string;
  country: string;
  mode: string;
}
export interface WbStockRow {
  nmId: number;
  chrtId: number;
  warehouseId: number;
  warehouseName: string;
  regionName: string;
  quantity: number;
  inWayToClient: number;
  inWayFromClient: number;
  updatedAt: string;
}
export interface WbFinanceSummary {
  rows: number;
  salesRub: number;
  forPayRub: number;
  commissionRub: number;
  logisticsRub: number;
  storageRub: number;
  acceptanceRub: number;
  acquiringRub: number;
  penaltyRub: number;
  deductionRub: number;
  otherRub: number;
  lastSync: string;
}

export interface MlSettings {
  siteId: string;
  sellerId: string;
  currencyId: string;
  tokenConfigured: boolean;
}
export interface MlSettingsInput {
  siteId: string;
  sellerId: string;
  currencyId: string;
  accessToken: string;
}
export interface MlDraft {
  id: number | null;
  title: string;
  categoryId: string;
  price: number;
  currencyId: string;
  availableQuantity: number;
  conditionCode: "new" | "used" | "not_specified";
  listingTypeId: string;
  pictures: string[];
  attributes: unknown[];
  status: string;
  remoteItemId: string;
  error: string;
}
export interface MlAnalyticsDay { day: string; orders: number; units: number; revenue: number }
export interface MlAnalytics {
  dateFrom: string;
  dateTo: string;
  orders: number;
  units: number;
  revenue: number;
  averageOrderValue: number | null;
  currencyId: string;
  daily: MlAnalyticsDay[];
}

export interface PriceProfitRow {
  sku: string; offerId: string; productId: string; productName: string; currencyCode: string;
  frontendPrice: number | null; promotionPrice: number | null; originalPrice: number | null;
  finalPricing: number | null; subsidyAmount: number | null; subsidyRate: number | null;
  purchaseCostCny: number | null; firstMileCny: number | null; crossBorderFreightCny: number | null; freightCny: number | null;
  volumeL: number | null; weightKg: number | null; finalPricingCny: number | null;
  commissionRate: number | null; advertisingCny: number | null; damageCny: number | null;
  commissionCny: number | null; vatCny:number|null; returnVatCny:number|null; logisticsCommissionCny: number | null; labelFeeCny: number | null;
  profitCny: number | null; profitMargin: number | null; warning: boolean;
  missingFields: string[]; syncedAt: string;
}
export interface RepriceSuggestion {
  sku: string; offerId: string; productId: string;
  currentPriceCny: number | null; suggestedPriceCny: number | null;
  originalMargin: number | null;
  currentMargin: number | null;
  projectedMargin: number | null; reason: string;
}
export interface PriceIntelligenceData {
  vatRate:number; taxedReturnRate:number;
  rows: PriceProfitRow[]; isCrossBorder: boolean; rubPerCny: number; warningMargin: number;
  advertisingRate: number; damageRate: number; labelFeeCny: number;
  lowCommissionRate: number; highCommissionRate: number; logisticsCommissionRate: number;
  commissionThresholdCny: number; commissionThresholdRub: number;
}
export type ProfitMonitorSettings = Pick<PriceIntelligenceData, "vatRate" | "taxedReturnRate" |
  "rubPerCny" | "warningMargin" | "advertisingRate" | "damageRate" | "labelFeeCny" |
  "lowCommissionRate" | "highCommissionRate" | "logisticsCommissionRate" | "commissionThresholdRub">;
export interface PriceIntelligenceRefreshResult {
  requested: number; refreshed: number; failed: number; errors: string[]; data: PriceIntelligenceData;
}
