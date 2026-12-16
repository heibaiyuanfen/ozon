export const labels = {
  ticket: "票号",
  sku: "SKU",
  name: "商品名称",
  buy: "采购 ¥",
  price: "售价 ¥",
  units: "件/箱",
  boxes: "箱数",
  length: "长 cm",
  width: "宽 cm",
  height: "高 cm",
  kg: "单件 kg",
  cl: "箱长 cm",
  cw: "箱宽 cm",
  ch: "箱高 cm",
  freight: "国内运费 ¥/件",
  ads: "广告 %",
  errors: "取消退货 %",
  duty: "关税 %",
  warehouse: "仓库 ¥",
  payment: "收款 ¥",
  commission: "OGR 佣金 %",
  vat: "俄增值税 %",
  insurance: "保险 %",
  liter: "跨境 ¥/L",
  fx: "汇率 ₽/¥",
  localFee: "本土佣金 %",
  head: "本土头程 ¥/件",
  last: "本土配送 ₽/件",
  localTax: "本土税费 %",
  extra: "其他本土 ¥/件",
};
export type Key = keyof typeof labels;
export type Item = Record<Key, string> & { id: string };
export const keys = Object.keys(labels) as Key[];
export function item(row: string[] = []): Item {
  const [
    sku = "",
    name = "",
    buy = "",
    length = "",
    width = "",
    height = "",
    kg = "",
    cl = "",
    cw = "",
    ch = "",
    units = "1",
    boxes = "1",
    price = "",
    warehouse = "0.9",
    payment = "0.8",
    duty = "4",
    fx = "14",
    ,
    ins = "0.0009",
    liter = "1.47",
    comm = "0.08",
    tax = "0.22",
    ad = "0.1",
    err = "0.2",
  ] = row;
  const pct = (v: string) => String(Number((+v * 100).toFixed(6)));
  return {
    id: crypto.randomUUID(),
    ticket: "A",
    sku,
    name,
    buy,
    length,
    width,
    height,
    kg,
    cl,
    cw,
    ch,
    units,
    boxes,
    price,
    warehouse,
    payment,
    duty,
    fx,
    insurance: pct(ins),
    liter,
    commission: pct(comm),
    vat: pct(tax),
    ads: pct(ad),
    errors: pct(err),
    freight: "0",
    localFee: "",
    head: "",
    last: "",
    localTax: "0",
    extra: "0",
  };
}
export const ticket = (r: Item) => r.ticket.trim().toUpperCase();
export function quantities(rows: Item[]) {
  const totals = new Map<string, number>();
  for (const r of rows) {
    const k = ticket(r);
    const qty = [r.units, r.boxes].every(
      (x) => Number.isSafeInteger(+x) && +x > 0,
    )
      ? +r.units * +r.boxes
      : NaN;
    totals.set(k, (totals.get(k) ?? 0) + qty);
  }
  return totals;
}
export function calc(
  r: Item,
  totals: Map<string, number>,
  fee: string,
  delivery: number | null,
) {
  const n = Object.fromEntries(keys.map((k) => [k, +r[k]])) as Record<
    Key,
    number
  >;
  const valid = (k: Key) =>
    r[k].trim() !== "" &&
    Number.isFinite(n[k]) &&
    n[k] >= 0 &&
    (!labels[k].includes("%") || n[k] <= 100);
  const qty = n.units * n.boxes,
    all = totals.get(ticket(r));
  if (
    !ticket(r) ||
    !all ||
    !r.sku.trim() ||
    fee.trim() === "" ||
    !Number.isFinite(+fee) ||
    +fee < 0 ||
    !keys
      .filter(
        (k) =>
          ![
            "ticket",
            "name",
            "sku",
            "localFee",
            "head",
            "last",
            "localTax",
            "extra",
          ].includes(k),
      )
      .every(valid) ||
    Math.min(n.price, n.fx, n.length, n.width, n.height, n.cl, n.cw, n.ch) <= 0
  )
    return null;
  const vol = (n.length * n.width * n.height) / 1e6,
    box = (n.cl * n.cw * n.ch) / 1e6,
    totalVol = box * n.boxes,
    weight = n.kg * n.units + 1;
  const price = n.price,
    rub = price * n.fx,
    cost = n.buy + n.freight,
    capital = cost * qty,
    clearance = +fee / all,
    insurance = (price * n.insurance) / 100,
    transport = (n.liter * 1000 * totalVol) / qty,
    duty = (price * n.duty) / 100;
  const cross = clearance + insurance + transport + duty + n.warehouse;
  const base =
    20 +
    5 * [500, 1000, 1500, 5000, 20000].filter((x) => rub >= x).length +
    Math.ceil(vol * 100000 - 1e-8) / 10;
  const round = (x: number) => Math.round((x + 1e-9) * 100) / 100;
  const forward = round((base + Math.min(rub * 0.05, 250)) / n.fx),
    back = round((base * 2 + 15) / n.fx),
    ad = (price * n.ads) / 100,
    loss = (n.errors / 200) * (n.payment + back + ad + forward),
    vat = (price * n.vat) / (100 + n.vat),
    commission = (price * n.commission) / 100;
  const inside = commission + vat + forward + n.payment + ad + loss;
  function result(pay: number) {
    const profit = pay - cost;
    return {
      pay,
      profit,
      total: profit * qty,
      payout: pay * qty,
      margin: profit / price,
      roi: cost ? profit / cost : null,
    };
  }
  const ogr = result(price - cross - inside);
  const local =
    delivery !== null &&
    Number.isFinite(delivery) &&
    delivery >= 0 &&
    (["head", "localFee", "localTax", "extra"] as Key[]).every(valid)
      ? result(
          price * (1 - (n.localFee + n.localTax) / 100) -
            n.head -
            n.extra -
            delivery / n.fx -
            ad,
        )
      : null;
  return {
    qty,
    vol,
    box,
    totalVol,
    weight,
    rub,
    capital,
    clearance,
    insurance,
    transport,
    duty,
    cross,
    forward,
    back,
    ad,
    loss,
    vat,
    commission,
    inside,
    ogr,
    local,
  };
}
