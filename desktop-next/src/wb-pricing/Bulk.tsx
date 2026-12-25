import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { Goods, Cost } from "./WbPricing";
const labels = {
  commission: "佣金 %",
  advertising: "广告 %",
  shipping: "物流抽成 %",
  loss: "其他损耗 %",
  vat: "增值税 %",
  returns: "未退税退货率 %",
  extra: "每件新增运费 ¥",
  exchange: "卢布 / 人民币",
  margin: "缺成本时原利润率 %",
};
type Inputs = Record<keyof typeof labels, string>;
const defaults: Inputs = {
  commission: "",
  advertising: "",
  shipping: "0",
  loss: "0",
  vat: "",
  returns: "",
  extra: "0",
  exchange: "",
  margin: "",
};
export function planPrices(
  goods: Goods[],
  costs: Record<string, Cost>,
  mode: string,
  p: Inputs,
  direct = false,
) {
  const rate = (+p.commission + +p.advertising + +p.shipping + +p.loss) / 100;
  const tax = +p.vat / (100 + +p.vat) / (1 - +p.returns / 100);
  const multiplier = (1 - rate) / (1 - rate - tax);
  const ok =
    Object.entries(p).every(
      ([k, v]) =>
        (direct && k === "margin") ||
        ((k === "margin" || k === "exchange") && !v) ||
        (v.trim() !== "" && Number.isFinite(+v) && (+v >= 0 || k === "extra")),
    ) &&
    +p.vat <= 100 &&
    +p.returns < 100 &&
    rate + tax < 1;
  const seen = new Set<string>();
  const rows = goods.flatMap((g) => {
    const c = costs[mode + ":" + g.nmID],
      fx =
        g.currencyIsoCode4217 === "CNY"
          ? 1
          : g.currencyIsoCode4217 === "RUB"
            ? direct && +p.extra === 0
              ? 1
              : +p.exchange
            : 0;
    const fixed =
      c && Number(c.purchase) > 0
        ? +c.purchase +
          +c.other +
          (mode === "overseas"
            ? +c.first + +c.storage + +c.last
            : +c.domestic + +c.international + +c.customs)
        : null;
    const groups = g.editableSizePrice ? g.sizes.map((s) => [s]) : [g.sizes];
    return groups.map((group) => {
      const s = group[0],
        d = 1 - g.discount / 100,
        id = g.nmID + ":" + (g.editableSizePrice ? s?.sizeID : "all");
      let reason = "",
        price = 0;
      const specs = group.map((x) => {
        const sale = (direct ? x.price * d : x.discountedPrice) / fx;
        const cost = fixed ?? sale * (1 - rate - Number(p.margin) / 100);
        const m = 1 - rate - cost / sale,
          remain = 1 - rate - tax - m;
        if (
          !fx ||
          !x.price ||
          !(sale > 0) ||
          g.discount == null ||
          !(d > 0 && d <= 1) ||
          !g.nmID ||
          (g.editableSizePrice && !(x.sizeID > 0))
        )
          reason = "核对币种、汇率或规格";
        else if (direct) {
          // Preserve cash after proportional fees, grossing up only the incremental charge.
          const gross =
            x.price * multiplier + (+p.extra * fx) / (d * (1 - rate - tax));
          price = Math.max(price, x.price, Math.ceil(gross - 1e-8));
        } else if (fixed == null && !p.margin.trim())
          reason = "缺原利润率或成本";
        else if (m < -1e-9 || !(remain > 0) || !(cost + +p.extra > 0))
          reason = "原亏损或无解";
        else
          price = Math.max(
            price,
            Math.ceil(((cost + +p.extra) * fx) / remain / d - 1e-8),
          );
        return { m, cost };
      });
      if (!s || !Number.isSafeInteger(price) || price < 1 || price > 100000000)
        reason ||= "无有效报价";
      if (direct && !reason && group.some((x) => price <= x.price))
        reason = "无需涨价";
      if (!reason && group.every((x) => x.price === price)) reason = "无需修改";
      const after = specs.map(
        (x) => 1 - rate - tax - ((x.cost + +p.extra) * fx) / (price * d),
      );
      return {
        id,
        nmID: g.nmID,
        sizeID: g.editableSizePrice ? s?.sizeID : undefined,
        name: g.vendorCode || g.nmID,
        unit: g.currencyIsoCode4217,
        baseline: group.map((x) => [x.sizeID, x.discountedPrice, x.price]),
        old: group.map((x) => x.price).join("/"),
        discount: g.discount,
        price,
        sale: price * d,
        source: direct ? "原价" : fixed == null ? "假设" : "成本",
        multiple: price / (s?.price || 1),
        before: direct ? 0 : Math.min(...specs.map((x) => x.m)),
        after: direct ? 0 : Math.min(...after),
        reason,
      };
    });
  });
  for (const r of rows) {
    if (seen.has(r.id)) return null;
    seen.add(r.id);
  }
  return ok
    ? { rows: rows.sort((a, b) => a.id.localeCompare(b.id)), tax, multiplier }
    : null;
}
export function Bulk({
  shopId,
  mode,
  costs,
  close,
  update,
}: {
  shopId: string;
  mode: string;
  costs: Record<string, Cost>;
  close: () => void;
  update: (g: Goods[], date: string) => void;
}) {
  const key = "wb-bulk:" + shopId + ":" + mode;
  type Batch = {
    goods: Goods[];
    p: Inputs;
    direct: boolean;
    items: Record<string, string>;
  };
  const [items, record] = useState<Record<string, string>>({});
  const [filter, choose] = useState("全部");
  const [ready, enable] = useState(false);
  const [direct, changeMode] = useState(true);
  const [p, set] = useState(defaults),
    [goods, put] = useState<Goods[]>([]),
    [page, jump] = useState(0),
    [msg, say] = useState(""),
    [busy, lock] = useState(false),
    [confirm, ask] = useState(false),
    [done, end] = useState(false);
  const stop = useRef(false),
    alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const restore = async () => {
      const saved = localStorage.getItem(key);
      const data: Batch | null = saved
        ? JSON.parse(saved)
        : mode === "overseas"
          ? await call<Batch | null>("recover_bulk")
          : null;
      if (!alive.current) return;
      if (data) {
        put(data.goods);
        set(data.p);
        changeMode(data.direct);
        record(data.items);
        end(true);
        say("已恢复原始报价，继续前请核对最新价格");
      }
      enable(true);
    };
    restore().catch((e) => say(String(e)));
    return () => {
      alive.current = false;
      stop.current = true;
    };
  }, []);
  const plan = useMemo(
    () => planPrices(goods, costs, mode, p, direct),
    [goods, costs, mode, p, direct],
  );
  const list = useMemo(
    () => plan?.rows.filter((r) => !r.reason && !items[r.id]) ?? [],
    [plan, items],
  );
  const status = (id: string) => items[id]?.split(" ")[0] || "待提交";
  const visible =
    plan?.rows.filter(
      (r) =>
        filter === "全部" ||
        (!r.reason &&
          (filter === "异常"
            ? ["待核实", "已跳过", "价格变化"].includes(status(r.id))
            : status(r.id) === filter)),
    ) ?? [];
  function save(next: Record<string, string>) {
    localStorage.setItem(
      key,
      JSON.stringify({ goods, p, direct, items: next }),
    );
    record(next);
  }
  const call = <T,>(action: string, params = {}) =>
    invoke<T>("wb_pricing", { action, payload: { shopId, ...params } });
  async function run(send: boolean) {
    if (busy || !ready) return;
    lock(true);
    ask(false);
    stop.current = false;
    say("正在读取 WB 全店最新价格…");
    let count = 0;
    try {
      const d = await call<{ goods: Goods[]; updatedAt: string }>("sync");
      if (!alive.current || stop.current) {
        say("已停止");
        return;
      }
      update(d.goods, d.updatedAt);
      if (!done) put(d.goods);
      jump(0);
      if (!done && !send) {
        say("已读取 " + d.goods.length + " 个商品");
        return;
      }
      if (!plan) return;
      const fresh = planPrices(d.goods, costs, mode, p, direct);
      if (!fresh) throw Error("无法核对最新价格");
      const latest = new Map(fresh.rows.map((r) => [r.id, r]));
      let next = { ...items };
      for (const row of plan.rows) {
        if (row.reason) continue;
        const now = latest.get(row.id);
        const previous = next[row.id] || "";
        if (
          now &&
          now.unit === row.unit &&
          now.baseline.length === row.baseline.length &&
          now.baseline.every(
            ([id, , price]) =>
              price === row.price && row.baseline.some((x) => x[0] === id),
          )
        ) {
          next[row.id] = "已生效 " + previous.replace(/^已生效 /, "");
        } else if (
          !now ||
          now.unit !== row.unit ||
          now.discount !== row.discount ||
          JSON.stringify(now.baseline) !== JSON.stringify(row.baseline)
        ) {
          if (!previous.startsWith("已受理"))
            next[row.id] = "价格变化 " + previous;
        }
      }
      end(true);
      save(next);
      if (!send) {
        say("已核对最新原价，已受理项目保留任务号");
        return;
      }
      for (const row of list) {
        if (stop.current || !alive.current) break;
        if (next[row.id]) continue;
        say("正在提交 " + row.name + " · " + row.id + " · 本次已受理 " + count);
        next = { ...next, [row.id]: "待核实 · 提交中" };
        save(next);
        let result = "";
        try {
          const response = await call<{ data?: { id: number } }>("submit", {
            nmID: row.nmID,
            ...(row.sizeID ? { sizeID: row.sizeID } : {}),
            field: "price",
            value: row.price,
          });
          if (!(Number(response.data?.id) > 0)) throw Error("缺少任务号");
          result = "已受理 #" + response.data?.id;
          count++;
        } catch (e) {
          const error = String(e);
          result = "待核实 · " + error;
          if (/429|401|403|限频|10060|Connection Failed|timeout/i.test(error))
            stop.current = true;
        }
        next = { ...next, [row.id]: result };
        save(next);
        if (stop.current) break;
        await new Promise((resolve) => setTimeout(resolve, 750));
      }
      say(
        "本次已受理 " +
          count +
          " 项，" +
          (stop.current ? "已暂停" : "已处理完待提交项") +
          "。请核对价格生效状态。",
      );
    } catch (e) {
      say(
        "已受理 " +
          count +
          " 项，已停止。请先核对后台，勿重复提交。" +
          String(e),
      );
    } finally {
      lock(false);
    }
  }
  return (
    <div className="wbo-overlay">
      <div className="wbo-dialog" style={{ width: "min(1060px,95vw)" }}>
        <h2>全店调价</h2>
        <div className="wbo-actions">
          {[true, false].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={value === direct}
              className={value === direct ? "primary" : ""}
              disabled={busy || done || !ready}
              onClick={() => {
                changeMode(value);
                ask(false);
                jump(0);
              }}
            >
              {value ? "按原价补税涨价" : "保持加税前利润率"}
            </button>
          ))}
        </div>
        {direct && (
          <div
            style={{
              background: "#eff5ff",
              padding: 14,
              borderRadius: 12,
              color: "#234780",
            }}
          >
            <b>基础倍率 {plan ? "×" + plan.multiplier.toFixed(4) : "待填写"}</b>{" "}
            · 无需成本或原利润率，仅涨价。按原价乘倍率，另补新增运费，向上取整。
            <br />
            倍率 = (1 − 原比例费率) ÷ (1 − 原比例费率 −
            综合税负)。原比例费率含佣金、广告、物流抽成和损耗。已补税商品勿重复提交。
          </div>
        )}
        <p>
          {mode === "overseas" ? "海外仓" : "国内直发"} ·
          {direct
            ? "以当前 WB 原价为基准，保持普通折扣不变，补足税费及涨价新增扣费。"
            : "全店使用下列费率，按当前普通折后价计算。已存采购及固定物流按商品读取，缺成本可填统一原利润率估算，留空跳过。原运费已包含在原利润率中，仅填运费差额。"}
        </p>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(165px,1fr))",
            gap: 12,
          }}
        >
          {(Object.keys(labels) as (keyof Inputs)[])
            .filter((k) => !direct || k !== "margin")
            .map((k) => (
              <label key={k}>
                {labels[k]}
                <input
                  style={{ width: "100%" }}
                  disabled={busy || done || !ready}
                  type="number"
                  step="any"
                  value={p[k]}
                  onChange={(e) => {
                    set({ ...p, [k]: e.target.value });
                    ask(false);
                    jump(0);
                  }}
                />
              </label>
            ))}
        </div>
        <small>
          退货率按未退税件数 ÷
          已计税件数填写。普通折扣和会员折扣不改，会员额外折扣不参与核价。共用原价取各规格最高需求。已补税请勿重复操作。
        </small>
        <div className="wbo-actions">
          <button disabled={busy || !ready} onClick={() => run(false)}>
            {done ? "核对生效状态" : "读取全店并预览"}
          </button>
          <b>
            {plan
              ? "综合税负 " +
                (plan.tax * 100).toFixed(2) +
                "% · 可改 " +
                list.length +
                " · 跳过 " +
                plan.rows.filter((r) => r.reason).length
              : "请补全费率，合计税费须低于 100% 或检查重复规格"}
          </b>
          <button
            disabled={busy || !ready || !list.length}
            onClick={() => ask(true)}
          >
            {done ? "从断点继续" : "全店改价"}
          </button>
          {busy && (
            <button onClick={() => (stop.current = true)}>停止后续提交</button>
          )}
          <button disabled={busy} onClick={close}>
            关闭
          </button>
        </div>
        {done && (
          <div className="wbo-actions">
            {["全部", "待提交", "已受理", "已生效", "异常"].map((label) => (
              <button
                key={label}
                onClick={() => {
                  choose(label);
                  jump(0);
                }}
                aria-pressed={filter === label}
              >
                {label}{" "}
                {label === "全部"
                  ? plan?.rows.length
                  : plan?.rows.filter(
                      (r) =>
                        !r.reason &&
                        (label === "异常"
                          ? ["待核实", "已跳过", "价格变化"].includes(
                              status(r.id),
                            )
                          : status(r.id) === label),
                    ).length}
              </button>
            ))}
            <button
              disabled={busy}
              onClick={() => {
                if (
                  window.confirm(
                    "结束当前批次并重新读取报价？已提交的价格可能再次涨价。",
                  )
                ) {
                  localStorage.setItem(key, "null");
                  record({});
                  put([]);
                  end(false);
                  ask(false);
                  choose("全部");
                  jump(0);
                  say("");
                }
              }}
            >
              结束批次
            </button>
          </div>
        )}
        {msg && <b role="status">{msg}</b>}
        {confirm && (
          <div style={{ background: "#fff4df", padding: 12 }}>
            确定向 WB 提交全部 {list.length} 项原价？
            {direct ? (
              "仅涨价，已提交无法撤销。"
            ) : (
              <>
                含 {list.filter((r) => r.source === "假设").length}{" "}
                项估算，可能涨价或降价，已提交无法撤销。
              </>
            )}
            <button onClick={() => run(true)}>确认提交至 WB</button>
            <button onClick={() => ask(false)}>取消</button>
          </div>
        )}
        {plan && goods.length > 0 && (
          <>
            <div className="wbo-actions">
              <button disabled={!page} onClick={() => jump(page - 1)}>
                上一页
              </button>
              {page + 1} / {Math.ceil(visible.length / 30)}
              <button
                disabled={(page + 1) * 30 >= visible.length}
                onClick={() => jump(page + 1)}
              >
                下一页
              </button>
            </div>
            <div className="wbo-table-wrap">
              <table>
                <thead>
                  <tr>
                    {[
                      "货号 / 规格",
                      "依据",
                      "当前原价",
                      "建议原价",
                      "折后价",
                      direct ? "实际倍率 / 涨幅" : "原 → 新利润率",
                    ].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.slice(page * 30, page * 30 + 30).map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.name}
                        <small>
                          {items[r.id] || (!r.reason ? "待提交" : "")}
                        </small>
                        {!busy &&
                          !r.reason &&
                          (!items[r.id] ||
                            status(r.id) === "已跳过" ||
                            status(r.id) === "待核实") && (
                            <button
                              onClick={() => {
                                const next = { ...items };
                                if (next[r.id]) {
                                  if (
                                    status(r.id) === "待核实" &&
                                    !window.confirm(
                                      "请先确认 WB 后台没有已受理或待生效任务。重新加入待提交？",
                                    )
                                  )
                                    return;
                                  delete next[r.id];
                                } else next[r.id] = "已跳过";
                                save(next);
                                ask(false);
                                jump(0);
                                end(true);
                              }}
                            >
                              {items[r.id] ? "重新加入" : "跳过"}
                            </button>
                          )}
                        <small>{r.id}</small>
                      </td>
                      <td>{r.source}</td>
                      <td>
                        {r.old} {r.unit}
                      </td>
                      {r.reason ? (
                        <td colSpan={3}>{r.reason}</td>
                      ) : (
                        <>
                          <td>{r.price}</td>
                          <td>{r.sale.toFixed(2)}</td>
                          <td>
                            {direct ? (
                              <b>
                                ×{r.multiple.toFixed(4)} / +
                                {((r.multiple - 1) * 100).toFixed(2)}%
                              </b>
                            ) : (
                              <>
                                {(r.before * 100).toFixed(2)}% →{" "}
                                {(r.after * 100).toFixed(2)}%
                              </>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
