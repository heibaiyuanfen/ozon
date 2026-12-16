import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  calc,
  keys,
  labels,
  item,
  quantities,
  ticket,
  type Item,
  type Key,
} from "./ogrBatch";
import {
  OZON_LOGISTICS_DESTINATIONS,
} from "./ozon-tariffs";
type Book = { rows: Item[]; fees: Record<string, string>; dest: string };
const fmt = (v?: number | null, d = 2) =>
  v == null
    ? "—"
    : v.toLocaleString("zh-CN", {
        minimumFractionDigits: d,
        maximumFractionDigits: d,
      });
const pct = (n?: number | null) => (n == null ? "—" : fmt(n * 100) + "%");
export async function readOgrBook(key:string):Promise<Book>{
  const raw=localStorage.getItem(key);
  if(raw) return JSON.parse(raw);
  const rows=await invoke<string[][]>("ogr_sheet");
  return {rows:rows.map(item), fees:{A:rows[0]?.[17]??"1600"},dest:OZON_LOGISTICS_DESTINATIONS[0]};
}
export function Batch({ shop }: { shop: string }) {
  const key = "ogr.batch.1." + shop;
  const [book, set] = useState<Book | null>(null),
    [error, err] = useState(""),
    [active, select] = useState(""),
    [tab, show] = useState(0);
  useEffect(() => {
    let live = true;
    readOgrBook(key).then(b=>{if(live)set(b)}).catch(() => err("读取失败，已停止写入"));
    return () => {
      live = false;
    };
  }, [key]);
  if (!book) return <p>{error || "正在读取商品…"}</p>;
  const { rows, fees, dest } = book;
  function save(diff: Partial<Book>) {
    const next = { rows, fees, dest, ...diff };
    set(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      err("");
    } catch {
      err("本机保存失败，请勿离开页面");
    }
  }
  const totals = quantities(rows);
  const fee = (k: string) => (Object.hasOwn(fees, k) ? fees[k] : "1600");
  const data = rows.map((r) => {
    return { r, x: calc(r, totals, fee(ticket(r)), null) };
  });
  const current = data.find((d) => d.r.id === active) ?? data[0];
  const r = current?.r,
    x = current?.x;
  function add(copy: boolean) {
    const p = copy
      ? { ...r, id: crypto.randomUUID(), sku: r.sku + "-副本" }
      : item();
    save({ rows: [...rows, p] });
    select(p.id);
    show(0);
  }
  function edit(k: Key, val: string) {
    save({ rows: rows.map((o) => (o === r ? { ...o, [k]: val } : o)) });
  }
  const ready = data.every((d) => d.x);
  const sum = (fn: (x: NonNullable<ReturnType<typeof calc>>) => number) =>
    data.reduce((a, d) => a + (d.x ? fn(d.x) : 0), 0);
  const sales = data.reduce((a, d) => a + (d.x ? +d.r.price * d.x.qty : 0), 0);
  const capital = sum((x) => x.capital),
    profit = sum((x) => x.ogr.total);
  return (
    <div className="ogr ob">
      <header>
        <div>
          <h1>OGR 分票测算</h1>
          同一票号共用一次报关费，按件数分摊。修改自动保存在当前店铺。
        </div>
        <button onClick={() => add(false)}>＋ 新增商品</button>
      </header>
      {error && <strong>{error}</strong>}
      <section className="obstats">
        {Object.entries({
          采购及国内运费: fmt(capital),
          "OGR 总回款": fmt(sum((x) => x.ogr.payout)),
          "OGR 总利润": fmt(profit),
          "垫资 ROI": capital ? pct(profit / capital) : "—",
          "OGR 利润率": sales ? pct(profit / sales) : "—",
        }).map(([k, v]) => (
          <div key={k}>
            {k}
            <b>{ready ? v : "待补参数"}</b>
          </div>
        ))}
      </section>
      <div className="obfees">
        {Array.from(totals, ([k, q]) => (
          <label key={k}>
            票 {k || "未填写"}　{q || "—"} 件　报关 ¥{" "}
            <input
              type="number"
              min="0"
              value={fee(k)}
              onChange={(e) => save({ fees: { ...fees, [k]: e.target.value } })}
            />
            　{q && fee(k) ? fmt(+fee(k) / q, 4) : "—"} 元/件
          </label>
        ))}
      </div>
      <div style={{ overflow: "auto", maxHeight: 365 }}>
        <table>
          <thead>
            <tr>
              {"票号 SKU 商品 件数 售价¥ 售价₽ 报关/件 OGR单利 OGR利润率 OGR总利润"
                .split(" ")
                .map((k) => (
                  <th key={k}>{k}</th>
                ))}
            </tr>
          </thead>
          <tbody>
            {data.map(({ r: o, x: y }) => (
              <tr
                key={o.id}
                onClick={() => select(o.id)}
                style={{
                  cursor: "pointer",
                  background: r === o ? "#e6f1ff" : "",
                }}
              >
                {[
                  ticket(o),
                  o.sku || "待填",
                  o.name,
                  y?.qty ?? "检查输入",
                  o.price,
                  fmt(y?.rub),
                  fmt(y?.clearance, 4),
                  fmt(y?.ogr.profit),
                  pct(y?.ogr.margin),
                  fmt(y?.ogr.total),
                ].map((v, i) => (
                  <td
                    key={i}
                    style={{
                      color: String(v).startsWith("-") ? "#b93429" : undefined,
                    }}
                  >
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {r && (
        <section>
          <header>
            <h3>
              {r.sku}　{r.name}
            </h3>
            <div>
              {["商品与票号", "装箱规格", "OGR 费用"].map(
                (k, i) => (
                  <button
                    key={k}
                    style={{ background: i === tab ? "#dfecff" : "" }}
                    onClick={() => show(i)}
                  >
                    {k}
                  </button>
                ),
              )}{" "}
              <button onClick={() => add(true)}>复制</button>
              <button
                onClick={() => {
                  if (window.confirm("删除此商品并重算同票分摊？"))
                    save({ rows: rows.filter((p) => p !== r) });
                }}
              >
                删除
              </button>
            </div>
          </header>
          <div className="obfields">
            {keys
              .filter(
                (_, i) =>
                  [
                    i < 7 || i === 14 || i === 15 || i === 24,
                    i >= 7 && i < 14,
                    i >= 16 && i < 24,
                  ][tab],
              )
              .map((k) => (
                <label key={k}>
                  {labels[k]}
                  <input
                    type={
                      ["ticket", "sku", "name"].includes(k) ? "text" : "number"
                    }
                    step="any"
                    value={r[k]}
                    onChange={(e) => edit(k, e.target.value)}
                  />
                </label>
              ))}
          </div>
          {!x ? (
            <p>
              请检查 SKU、票号、每票费用、规格及数量。件数与箱数须为正整数。
            </p>
          ) : (
            <>
              <p>
                单品 {fmt(x.vol, 8)} m³　箱体积 {fmt(x.box, 6)} m³　箱重{" "}
                {fmt(x.weight)} kg（含箱 1 kg）　总体积 {fmt(x.totalVol, 6)}{" "}
                m³　垫资 ¥{fmt(x.capital)}
              </p>
              <div className="obfields">
                {Object.entries({
                  仓库: +r.warehouse,
                  报关: x.clearance,
                  保险: x.insurance,
                  跨境配送: x.transport,
                  关税: x.duty,
                  跨境合计: x.cross,
                  佣金: x.commission,
                  增值税: x.vat,
                  买家配送: x.forward,
                  收款: +r.payment,
                  广告: x.ad,
                  取消退货分摊: x.loss,
                  单次逆向参考: x.back,
                  境内合计: x.inside,
                  "OGR 回款/件": x.ogr.pay,
                  "OGR 总回款": x.ogr.payout,
                }).map(([k, v]) => (
                  <span key={k}>
                    {k}　¥{fmt(v, 4)}
                  </span>
                ))}
              </div>
              <p>
                OGR
                沿用表内取消与退货各半的估算。切换到「本土新品利润测算」，点击「从 OGR 导入」即可复用商品资料。
              </p>
            </>
          )}
        </section>
      )}
    </div>
  );
}
