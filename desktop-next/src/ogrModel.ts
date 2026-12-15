export const groups = [
  [
    "售价与成本",
    {
      price: "含税售价",
      qty: "最终成交件数",
      buy: "含税采购价",
      pack: "包装",
      local: "国内送仓",
      misc: "其他单件成本",
      ads: "广告占销售额 %",
      adOverride: "单件广告费（可空）",
      target: "目标利润率 %",
    },
  ],
  [
    "OGR 费用",
    {
      warehouse: "仓库操作",
      customs: "报关",
      insurance: "货物保险",
      freight: "送至俄罗斯仓库",
      duty: "关税报价",
      dealer: "经销商 %",
      vat: "俄罗斯增值税 %",
      delivery: "配送给买家",
      payment: "收款费率 %",
      handling: "平台退货预算 / 成交件",
      gap: "报价尾差",
    },
  ],
  [
    "异常订单",
    {
      loss: "总异常率 %",
      cancel: "取消占异常 %",
      returned: "可售退货占异常 %",
      cancelCost: "每件取消净费",
      out: "退货未退配送费",
      back: "逐笔逆向运费",
      extraReturn: "预算外额外费用 / 可售退货件",
      cross: "损坏跨境费（可空）",
      scrap: "损坏处置及物流",
      refund: "每件损坏赔偿",
    },
  ],
  [
    "中国增值税与采购发票",
    {
      quarter: "公司季销售额（不含税）",
      threshold: "季度起征点",
      taxBase: "每件含税计税价",
      rate: "小规模征收率 %",
      general: "一般税率 %",
      credit: "可抵扣进项",
      rebate: "退免税收益",
      transfer: "额外进项转出",
      normal: "普票报价（可空）",
      special: "专票报价（可空）",
    },
  ],
  [
    "企业所得税与采购扣除",
    {
      incomeRate: "所得税有效税率 %",
      deductible: "采购可扣除比例 %",
      adjustment: "其他纳税调增（元/批）",
      reduction: "其他纳税调减（元/批）",
    },
  ],
] as const;
export const incomeDefaults = {
  extraReturn: 0,
  incomeRate: 5,
  deductible: 100,
  adjustment: 0,
  reduction: 0,
};
export const sample = {
  price: 72,
  qty: 4000,
  buy: 6.75,
  pack: 0,
  local: 0,
  misc: 0,
  ads: 10,
  adOverride: null,
  target: 20,
  warehouse: 0.9,
  customs: 0.8,
  insurance: 0.03,
  freight: 2.91,
  duty: 5.63,
  dealer: 8,
  vat: 22,
  delivery: 7.19,
  payment: 1,
  handling: 0.44,
  gap: 0.01,
  loss: 20,
  cancel: 60,
  returned: 30,
  cancelCost: 0,
  out: 7.19,
  back: 7.19,
  cross: null,
  scrap: 7.19,
  refund: 0,
  quarter: 300000,
  threshold: 300000,
  taxBase: null,
  rate: 1,
  general: 13,
  credit: 0,
  rebate: 0,
  transfer: 0,
  normal: null,
  special: null,
};
export type Plan = {
  manualReturns?: boolean;
  id: string;
  sku: string;
  tax: string;
  note: string;
  fields: Record<string, number | null>;
};
export const modes = [
  "出口免税假设",
  "小规模按季模拟",
  "一般计税",
  "出口退免税",
  "暂不计国内税",
];
export function calculate(plan: Plan) {
  const f: Plan["fields"] = { ...incomeDefaults, ...plan.fields };
  for (const [, fields] of groups)
    for (const [k, label] of Object.entries(fields)) {
      const n = f[k];
      if (
        n === null &&
        ["normal", "special", "cross", "adOverride"].includes(k)
      )
        continue;
      if (
        n === null &&
        k === "taxBase" &&
        ![modes[1], modes[2]].includes(plan.tax)
      )
        continue;
      if (
        typeof n !== "number" ||
        !Number.isFinite(n) ||
        n > 1e10 ||
        (k !== "gap" && n < 0) ||
        (label.includes("%") && n > 100)
      )
        return { error: "请检查" + label };
    }
  const v = f as Record<string, number>;
  if (!plan.sku.trim() || !modes.includes(plan.tax))
    return { error: "请填写货号并选择税务情形" };
  if (
    v.price <= 0 ||
    v.qty <= 0 ||
    !Number.isInteger(v.qty) ||
    v.threshold <= 0
  )
    return { error: "售价、成交件数和起征点须大于零，件数须为整数" };
  if (v.loss >= 100 || v.cancel + v.returned > 100)
    return { error: "异常率须低于 100%，取消与可售退货占比之和不能超过 100%" };
  if ([modes[1], modes[2]].includes(plan.tax) && !(v.taxBase > 0))
    return { error: "请填写实际含税计税价" };
  const round = (a: number) => Math.round((a + Number.EPSILON) * 100) / 100;
  const cross = v.warehouse + v.customs + v.insurance + v.freight + v.duty;
  const fees = round(
    cross +
      round((v.price * v.dealer) / 100) +
      round((v.price * v.vat) / (100 + v.vat)) +
      v.delivery +
      round((v.price * v.payment) / 100) +
      v.handling +
      v.gap,
  );
  const payout = round(v.price - fees),
    ad = v.adOverride ?? round((v.price * v.ads) / 100);
  const ratio = v.loss / (100 - v.loss),
    damaged = (ratio * (100 - v.cancel - v.returned)) / 100;
  const frequency = (ratio * v.returned) / 100;
  const manual = plan.manualReturns ?? v.handling === 0;
  const logistics = manual ? frequency * (v.out + v.back) : v.handling;
  const cancel = ((ratio * v.cancel) / 100) * v.cancelCost,
    returned = logistics - v.handling + frequency * v.extraReturn;
  const base = v.buy + v.pack + v.local,
    damage = damaged * (base + (v.cross ?? cross) + v.scrap - v.refund);
  const loss = cancel + returned + damage,
    cost = base + v.misc + ad + loss,
    pre = payout - cost;
  const small =
    v.taxBase > 0
      ? round(((v.taxBase * v.rate) / (100 + v.rate)) * v.qty) / v.qty
      : null;
  const tax =
    (plan.tax === modes[1] && v.quarter >= v.threshold
      ? small!
      : plan.tax === modes[2]
        ? round((v.taxBase * v.general) / (100 + v.general)) - v.credit
        : plan.tax === modes[3]
          ? -v.rebate
          : 0) + (plan.tax === modes[4] ? 0 : v.transfer);
  const beforeIncome = pre - tax,
    // Resellable returns and cancellations reuse inventory. Write-offs need replacement stock.
    stockAdvance = v.buy + v.local,
    damageAdvance = stockAdvance * damaged,
    invest = stockAdvance + damageAdvance;
  // Allocate an estimated batch tax, never subtract procurement twice.
  function scenario(quote: number, deductible: number) {
    const before = round(
      (beforeIncome + (v.buy - quote) * (1 + damaged)) * v.qty,
    );
    const addBack = round(
      quote * (1 + damaged) * v.qty * (1 - deductible / 100),
    );
    const taxable = Math.max(
      0,
      round(before + addBack + v.adjustment - v.reduction),
    );
    const income = round((taxable * v.incomeRate) / 100);
    const profit = round(before - income);
    return {
      quote,
      before,
      addBack,
      taxable,
      income,
      profit,
      unit: profit / v.qty,
    };
  }
  const current = scenario(v.buy, v.deductible);
  const net = current.unit;
  const fixed =
    cross + v.delivery + v.handling + v.gap + cost - ad + (v.adOverride ?? 0);
  const share =
    1 -
    (v.dealer + v.payment + (v.adOverride == null ? v.ads : 0)) / 100 -
    v.vat / (100 + v.vat);
  const priceAt = (target: number) =>
    share > target ? Math.ceil((100 * fixed) / (share - target)) / 100 : null;
  return {
    error: null,
    fees,
    payout,
    ad,
    cancel,
    returned,
    manual,
    logistics,
    damage,
    loss,
    cost,
    pre,
    tax,
    beforeIncome,
    current,
    cases: [
      scenario(v.buy, 0),
      scenario(v.normal ?? v.buy, 100),
      scenario(v.special ?? v.buy, 100),
    ],
    net,
    stockAdvance,
    damageAdvance,
    invest,
    margin: net / v.price,
    roi: invest > 0 ? net / invest : null,
    output: ad > 0 ? v.price / ad : null,
    total: current.profit,
    sales: v.price * v.qty,
    qty: v.qty,
    small,
    breakEven: priceAt(0),
    target: priceAt(v.target / 100),
    maxBuy: v.buy + (pre - (v.price * v.target) / 100) / (1 + damaged),
    maxAd: (pre + ad) / v.price,
    orders: v.qty * (1 + ratio),
    damaged: damaged * v.qty,
  };
}
