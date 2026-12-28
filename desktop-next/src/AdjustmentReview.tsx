import { createContext, useContext, useMemo, useState } from "react";
import type { CampaignMonitorData } from "./types";
type Point = {
  day: string;
  spend: number;
  revenue: number;
  orders: number;
  clicks: number;
  units?: number;
  valid: boolean;
};
type Event = { id: string; day: string; label: string; price: boolean };
const shift = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const today = () => new Date(Date.now() + 10800000).toISOString().slice(0, 10);
export function recent(day: string) {
  const end = today();
  const start = new Date(end);
  const dayOfMonth = start.getUTCDate();
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - 1);
  const last = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  ).getUTCDate();
  start.setUTCDate(Math.min(dayOfMonth, last));
  return day >= start.toISOString().slice(0, 10) && day <= end;
}
const color = (e: Event) => (e.price ? "#8552ce" : "#1c69ce");
export function useReview(data: CampaignMonitorData | null, sku?: string) {
  const [picked, set] = useState<string[]>([]);
  const events = useMemo(() => {
    const list: Event[] = (data?.logs ?? [])
      .filter((x) => x.status === "success")
      .map((x) => ({
        id: "ad:" + x.id,
        day: new Date(
          Date.parse(x.createdAt.replace(" ", "T") + "Z") + 10800000,
        )
          .toISOString()
          .slice(0, 10),
        label:
          x.action === "budget"
            ? "周预算 " + x.beforeBudget + " → " + x.afterBudget
            : x.action === "activate"
              ? "开启投放"
              : "暂停投放",
        price: false,
      }));
    for (const x of data?.priceEvents ?? [])
      if (x.sku === sku)
        list.push({
          id: "price:" + x.id,
          day: x.day,
          label: "售价 " + x.before + " → " + x.after + " " + x.currency,
          price: true,
        });
    return list
      .filter((x) => recent(x.day))
      .sort((a, b) => b.day.localeCompare(a.day));
  }, [data, sku]);
  const active = events.filter((x) => picked.includes(x.id));
  const toggle = (id: string) =>
    set((values) =>
      values.includes(id) ? values.filter((v) => v !== id) : [...values, id],
    );
  return { events, active, toggle };
}
export const ReviewContext = createContext<ReturnType<typeof useReview> | null>(
  null,
);
export function useMarkers(
  rows: {
    day: string;
    revenue: number;
    spend: number;
    units?: number;
    orders?: number;
    clicks?: number;
    impressions?: number;
    hasAds?: boolean;
    hasSales?: boolean;
  }[],
) {
  const days = rows.map((x) => x.day);
  const review = useContext(ReviewContext);
  return useMemo(() => {
    const events = review?.events.filter((e) => days.includes(e.day)) ?? [];
    const marks = events.map((e) => ({
      name: e.id,
      xAxis: e.day,
      lineStyle: {
        color: color(e),
        width: review?.active.includes(e) ? 2 : 1,
        opacity: review?.active.includes(e) ? 0.95 : 0.55,
      },
      label: { show: false },
      symbol: ["none", "circle"],
      symbolSize: review?.active.includes(e) ? 10 : 7,
      itemStyle: { color: color(e) },
      tooltip: { formatter: e.day + " · " + e.label },
    }));
    const focus = review?.active
      .filter((e) => days.includes(e.day))
      .sort((a, b) => b.day.localeCompare(a.day));
    const summaries: { id: string; label: string; values: string[] }[] = [];
    const areas = (focus ?? []).flatMap((e) =>
      [
        [-7, -1],
        [1, 7],
      ].flatMap(([a, b], i) => {
        const range = days.filter(
          (d) => d >= shift(e.day, a) && d <= shift(e.day, b),
        );
        const filtered = rows.filter(
          (r) =>
            range.includes(r.day) &&
            r.day < today() &&
            r.hasAds !== false &&
            r.hasSales !== false,
        );
        const spend = filtered.reduce((sum, r) => sum + r.spend, 0);
        const revenue = filtered.reduce((sum, r) => sum + r.revenue, 0);
        const product = rows[0]?.units !== undefined;
        const qty = filtered.reduce(
          (sum, r) => sum + (product ? (r.units ?? 0) : (r.orders ?? 0)),
          0,
        );
        const tone = i ? "#087e62" : "#b54c24";
        const rate = product
          ? revenue
            ? ((100 * spend) / revenue).toFixed(2) + "%"
            : "—"
          : spend
            ? (revenue / spend).toFixed(2)
            : "—";
        const caption =
          (i ? "调整后" : "调整前") + " · " + filtered.length + "/7 天";
        const clicks = filtered.reduce((sum, r) => sum + (r.clicks ?? 0), 0);
        const impressions = filtered.reduce(
          (sum, r) => sum + (r.impressions ?? 0),
          0,
        );
        const orders = filtered.reduce((sum, r) => sum + (r.orders ?? 0), 0);
        const values = filtered.length
          ? [
              "CPC " + (clicks ? (spend / clicks).toFixed(2) : "—"),
              "曝光 " + impressions.toLocaleString(),
              "CTR " +
                (impressions
                  ? ((clicks / impressions) * 100).toFixed(2) + "%"
                  : "—"),
              "CVR " +
                (clicks ? ((orders / clicks) * 100).toFixed(2) + "%" : "—"),
              (product ? "销售额" : "归因销售额") +
                " " +
                revenue.toLocaleString("zh-CN", { maximumFractionDigits: 2 }),
              (product ? "销量" : "广告订单") + " " + qty.toLocaleString(),
              "广告费 " +
                spend.toLocaleString("zh-CN", { maximumFractionDigits: 2 }),
              (product ? "TACOS " : "ROAS ") + rate,
            ]
          : ["等待完整日数据"];
        summaries.push({ id: e.id + ":" + i, label: caption, values });
        return range.length
          ? [
              [
                {
                  xAxis: range[0],
                  label: { show: false },
                  itemStyle: {
                    borderColor: tone,
                    borderWidth: 1.5,
                    color: i ? "rgba(26,175,120,.16)" : "rgba(241,126,78,.15)",
                  },
                },
                { xAxis: range.at(-1) },
              ],
            ]
          : [];
      }),
    );
    return {
      summary: focus?.length ? (
        <div className="review-summary">
          {focus.map((e, index) => (
            <div className="review-pair" key={e.id}>
              <div className="review-pair-title">
                {e.day} · {e.label}
                <span className="review-change">
                  {efficiencyChange(rows, e.day)}
                </span>
              </div>
              {summaries.slice(index * 2, index * 2 + 2).map((part, i) => (
                <div
                  className={i ? "review-after" : "review-before"}
                  key={part.id}
                >
                  <strong>{part.label}</strong>
                  {part.values.map((v) => (
                    <span key={v}>{v}</span>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : null,
      options: {
        markLine: { label: { show: false }, data: marks, z: 10 },
        markArea: { label: { show: false }, silent: true, data: areas },
      },
      click: (p: { componentType: string; name: string }) => {
        if (p.componentType === "markLine") review?.toggle(p.name);
      },
    };
  }, [review, rows]);
}
export function Review({
  rows,
  product = false,
}: {
  rows: Point[];
  product?: boolean;
}) {
  const review = useContext(ReviewContext);
  if (!review?.events.length) return null;
  const map = new Map(rows.map((r) => [r.day, r]));
  const end = today();
  return (
    <div style={{ padding: "12px 0", fontSize: 13 }}>
      <div className="review-nodes">
        {review.events.map((e) => (
          <button
            key={e.id}
            aria-pressed={review.active.includes(e)}
            onClick={() => review.toggle(e.id)}
          >
            <span>{e.day.slice(5)}</span>
            {e.label}
          </button>
        ))}
      </div>
      {review.active.map((e) => {
        const pairs = Array.from({ length: 7 }, (_, i) => [
          map.get(shift(e.day, i - 7)),
          map.get(shift(e.day, i + 1)),
        ]).filter((pair) =>
          pair.every((x) => x && x.valid && x.day < end),
        ) as Point[][];
        const sum = (
          side: number,
          key: "spend" | "revenue" | "orders" | "clicks" | "units",
        ) => pairs.reduce((n, p) => n + (p[side][key] ?? 0), 0);
        const ratio = (a: number, b: number) => (b ? a / b : null);
        const metrics = (i: number) => [
          sum(i, "spend"),
          sum(i, "revenue"),
          sum(i, product ? "units" : "orders"),
          product
            ? ratio(100 * sum(i, "spend"), sum(i, "revenue"))
            : ratio(sum(i, "revenue"), sum(i, "spend")),
          ratio(sum(i, "spend"), sum(i, "clicks")),
          ratio(100 * sum(i, "orders"), sum(i, "clicks")),
        ];
        const before = metrics(0),
          after = metrics(1);
        const other = review.events.filter(
          (x) =>
            x.id !== e.id &&
            x.day >= shift(e.day, -7) &&
            x.day <= shift(e.day, 7),
        );
        return (
          <section
            key={e.id}
            style={{
              border: "1px solid #dce5f1",
              borderRadius: 12,
              padding: 14,
              marginTop: 10,
            }}
          >
            <b>
              {e.day} · {e.label}
            </b>
            　
            <span style={{ color: "#b64d22" }}>
              调整前 {shift(e.day, -7)} 至 {shift(e.day, -1)}
            </span>
            　
            <span style={{ color: "#087b54" }}>
              调整后 {shift(e.day, 1)} 至 {shift(e.day, 7)}
            </span>
            <p>
              配对完整日 {pairs.length}/7 · 排除调整日和今天 ·{" "}
              {other.length
                ? "同期还有 " +
                  other.map((x) => x.day.slice(5) + " " + x.label).join("、") +
                  "，效果可能叠加"
                : "按相同星期对比"}
            </p>
            {pairs.length ? (
              <table>
                <thead>
                  <tr>
                    <th>指标</th>
                    <th>调整前</th>
                    <th>调整后</th>
                    <th>变化</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    "广告费",
                    product ? "总销售额" : "归因销售额",
                    product ? "销量" : "广告订单",
                    product ? "TACOS" : "ROAS",
                    "平均 CPC",
                    "转化率",
                  ].map((k, i) => {
                    const a = before[i],
                      b = after[i],
                      percent = i === 5 || (i === 3 && product);
                    const show = (n: number | null) =>
                      n == null ? "—" : n.toFixed(2) + (percent ? "%" : "");
                    return (
                      <tr key={k}>
                        <td>{k}</td>
                        <td>{show(a)}</td>
                        <td>{show(b)}</td>
                        <td>
                          {a == null || b == null || (!percent && !a)
                            ? "—"
                            : (b > a ? "+" : "") +
                              (percent
                                ? (b - a).toFixed(2) + " 个百分点"
                                : ((b / a - 1) * 100).toFixed(1) + "%")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p>等待调整后的完整日数据，暂不评价效果。</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

function efficiencyChange(
  rows: {
    day: string;
    clicks?: number;
    impressions?: number;
    orders?: number;
    spend: number;
    hasAds?: boolean;
    hasSales?: boolean;
  }[],
  day: string,
) {
  const lookup = new Map(rows.map((r) => [r.day, r]));
  const totals = [0, 1].map(() => ({
    spend: 0,
    clicks: 0,
    impressions: 0,
    orders: 0,
  }));
  let count = 0;
  for (let offset = 1; offset <= 7; offset++) {
    const pair = [
      lookup.get(shift(day, offset - 8)),
      lookup.get(shift(day, offset)),
    ];
    if (
      pair.some(
        (r) =>
          !r || r.day >= today() || r.hasAds === false || r.hasSales === false,
      )
    )
      continue;
    count++;
    pair.forEach((r, i) => {
      if (!r) return;
      totals[i].spend += r.spend;
      totals[i].clicks += r.clicks ?? 0;
      totals[i].impressions += r.impressions ?? 0;
      totals[i].orders += r.orders ?? 0;
    });
  }
  if (!count) return "等待完整日对比";
  const [a, b] = totals;
  const change = (before: number, after: number) =>
    before ? ((after / before - 1) * 100).toFixed(1) + "%" : "—";
  const delta = (before: number, after: number) =>
    Number.isFinite(after - before)
      ? ((after - before) * 100).toFixed(2) + " 个百分点"
      : "—";
  return (
    "同星期配对 " +
    count +
    " 天 · CPC " +
    change(a.spend / a.clicks, b.spend / b.clicks) +
    " · 曝光 " +
    change(a.impressions, b.impressions) +
    " · CTR " +
    delta(a.clicks / a.impressions, b.clicks / b.impressions) +
    " · CVR " +
    delta(a.orders / a.clicks, b.orders / b.clicks)
  );
}
