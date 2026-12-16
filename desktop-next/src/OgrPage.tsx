import { useState } from "react";
import {
  calculate,
  groups,
  modes,
  sample,
  incomeDefaults,
  type Plan,
} from "./ogrModel";
import "./ogr.css";
const num = (x: number) =>
  x.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const yuan = (x: number | null) => (x == null ? "—" : "¥" + num(x));
const pct = (x: number | null) => (x == null ? "—" : num(x * 100) + "%");
const id = () => crypto.randomUUID();
const example = (): Plan => ({
  id: id(),
  sku: "WZW01-WHITE-3",
  note: "截图示例，费用及税务假设请按实际核对",
  tax: modes[0],
  fields: { ...sample },
});
import { Batch } from "./OgrBatchPage";
export function OgrPage({ shop }: { shop: string }) {
  const [batch, toggle] = useState(true);
  return (
    <div className="ogr">
      <div>
        <button onClick={() => toggle(true)}>OGR 分票测算</button>{" "}
        <button onClick={() => toggle(false)}>单品方案与税费</button>
      </div>
      {batch ? <Batch shop={shop} /> : <Plans shop={shop} />}
    </div>
  );
}
function Plans({ shop }: { shop: string }) {
  const key = "ogr.plans.v1." + shop;
  const [saved, setSaved] = useState<{
    plans: Plan[];
    active: string;
    fail?: boolean;
  }>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        const d = JSON.parse(raw);
        if (
          !Array.isArray(d.plans) ||
          !d.plans.every(
            (p: Plan) => typeof p.sku === "string" && p.fields && p.id,
          )
        )
          throw Error();
        return d;
      }
    } catch {
      return { plans: [], active: "", fail: true };
    }
    const p = example();
    return { plans: [p], active: p.id };
  });
  const [err, setErr] = useState(""),
    [query, search] = useState(""),
    [edit, show] = useState(false),
    [remove, ask] = useState("");
  const { plans, active } = saved;
  const plan = plans.find((p) => p.id === active) ?? plans[0];
  function save(rows: Plan[], active: string) {
    const data = { plans: rows, active };
    try {
      localStorage.setItem(key, JSON.stringify(data));
      setErr("");
      setSaved(data);
      ask("");
    } catch {
      setErr("本机保存失败，请检查存储空间。");
    }
  }
  function change(diff: Partial<Plan>) {
    save(
      plans.map((p) => (p.id === plan.id ? { ...p, ...diff } : p)),
      plan.id,
    );
  }
  function create(copy: boolean) {
    const p: Plan = copy
      ? {
          ...plan,
          id: id(),
          sku: plan.sku + " 副本",
          fields: { ...plan.fields },
        }
      : {
          ...example(),
          sku: "",
          tax: modes[4],
          note: "请核对示例费率与异常成本",
          fields: { ...sample, qty: 1, price: null, buy: null, gap: 0 },
        };
    save([p, ...plans], p.id);
    search("");
    show(true);
  }
  if (saved.fail) return <p>本机测算记录无法读取，已停止写入以保护数据。</p>;
  const result = plan ? calculate(plan) : null;
  const rows = plans
    .filter((p) =>
      (p.sku + " " + p.note).toLowerCase().includes(query.trim().toLowerCase()),
    )
    .map((p) => ({ p, r: calculate(p) }));
  let sales = 0,
    income = 0,
    advance = 0,
    profit = 0,
    valid = 0;
  for (const { r } of rows)
    if (r.error === null) {
      sales += r.sales;
      income += r.current.income;
      advance += r.invest * r.qty;
      profit += r.total;
      valid++;
    }
  const r = result?.error === null ? result : null;
  return (
    <div className="ogr">
      <header>
        <div>
          <span className="eyebrow">OZON GLOBAL</span>
          <h1>OGR 利润测算</h1>
          <small>
            人民币 · 当前店铺本机自动保存 · 仅供测算，不修改平台数据
          </small>
        </div>
        <button className="primary" onClick={() => create(false)}>
          ＋ 新增商品
        </button>
      </header>
      {err && <strong role="alert">{err}</strong>}
      <section>
        <header>
          <b>
            商品对比　{valid} / {rows.length} 项有效
          </b>
          <input
            type="search"
            placeholder="搜索货号或备注"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </header>
        <div className="ogrTotals">
          {[
            ["筛选销售额", yuan(sales)],
            ["预计企业所得税", yuan(income)],
            ["税后批量利润", yuan(profit)],
            ["税后利润率", pct(sales ? profit / sales : null)],
            ["采购与国内运费垫资", yuan(advance)],
            ["税后垫资 ROI", pct(advance > 0 ? profit / advance : null)],
          ].map(([k, v]) => (
            <div key={k}>
              {k}
              <b>{v}</b>
            </div>
          ))}
        </div>
        <div className="ogrList">
          <table>
            <thead>
              <tr>
                {[
                  "货号 / 方案",
                  "成交件数",
                  "售价",
                  "单件广告",
                  "异常损失",
                  "税后单件利润",
                  "税后利润率",
                  "税后垫资 ROI",
                  "销售额 / 广告费",
                  "批量所得税",
                  "税后批量利润",
                  "操作",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ p, r }) => (
                <tr
                  key={p.id}
                  className={p === plan ? "selected" : ""}
                  onClick={() => {
                    save(plans, p.id);
                    show(false);
                  }}
                >
                  <td>
                    {p.sku || "待填货号"}
                    <small>{p.tax}</small>
                  </td>
                  {r.error === null ? (
                    <>
                      {[
                        r.qty,
                        yuan(p.fields.price),
                        yuan(r.ad),
                        yuan(r.loss),
                        yuan(r.net),
                        pct(r.margin),
                        pct(r.roi),
                        r.output == null ? "—" : num(r.output) + "×",
                        yuan(r.current.income),
                        yuan(r.total),
                      ].map((v, i) => (
                        <td
                          key={i}
                          className={i === 4 && r.net < 0 ? "loss" : ""}
                        >
                          {v}
                        </td>
                      ))}
                    </>
                  ) : (
                    <td colSpan={10}>{r.error}</td>
                  )}
                  <td>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        save(plans, p.id);
                        show(true);
                      }}
                    >
                      编辑
                    </button>{" "}
                    预览
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <small>
          点击商品行预览。合计含筛选内有效副本。企业所得税按各批次独立估算，不跨方案抵亏。默认有效税率
          5%，采购可扣除 100%，请按公司实际情况修改。
        </small>
      </section>
      {plan && (
        <section>
          <header>
            <b>
              {plan.sku || "新商品"}　/　{edit ? "编辑与实时预览" : "方案预览"}
            </b>
            <div>
              <button onClick={() => show(!edit)}>
                {edit ? "收起编辑" : "编辑参数"}
              </button>{" "}
              <button onClick={() => create(true)}>复制方案</button>{" "}
              <button onClick={() => ask(plan.id)}>删除</button>
            </div>
          </header>
          {remove === plan.id && (
            <p>
              确定删除当前方案？{" "}
              <button
                onClick={() => {
                  const rest = plans.filter((p) => p !== plan);
                  save(rest, rest[0]?.id ?? "");
                  show(false);
                }}
              >
                确认删除
              </button>{" "}
              <button onClick={() => ask("")}>取消</button>
            </p>
          )}
          <p>
            退货物流　
            <select
              aria-label="退货物流核算"
              value={
                (plan.manualReturns ?? plan.fields.handling === 0)
                  ? "manual"
                  : "budget"
              }
              onChange={(e) =>
                change({ manualReturns: e.target.value === "manual" })
              }
            >
              <option value="budget">平台预算</option>
              <option value="manual">逐笔替换预算</option>
            </select>
            {r && (
              <>
                　已含预算 {yuan(plan.fields.handling)}，采用物流费{" "}
                {yuan(r.logistics)} / 成交件，另计差额及额外费用{" "}
                {yuan(r.returned)}
              </>
            )}
          </p>
          <small>
            平台预算模式不再叠加正逆向运费。逐笔模式先冲回预算，再按可售退货件数计算双程净运费。额外费用仅填未覆盖的整备等支出。损坏处置和取消费用也请剔除重复部分。旧方案预算为零时默认逐笔。
          </small>
          <div className={edit ? "ogrSplit" : ""}>
            {edit && (
              <div className="ogrEdit">
                <div>
                  <label>
                    货号 / 方案名
                    <input
                      value={plan.sku}
                      onChange={(e) => change({ sku: e.target.value })}
                    />
                  </label>
                  <label>
                    税务情形
                    <select
                      value={plan.tax}
                      onChange={(e) => change({ tax: e.target.value })}
                    >
                      {modes.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    备注
                    <input
                      value={plan.note}
                      onChange={(e) => change({ note: e.target.value })}
                    />
                  </label>
                </div>
                {groups.map(([title, fields], i) => (
                  <details key={title} open={i === 0}>
                    <summary>{title}</summary>
                    <small>
                      {
                        [
                          "单件广告费留空按比例计算，填 0 则不扣广告费。",
                          "预填截图样例。更换商品请更新报价，避免重复扣退货费。",
                          "取消和可售退货按异常件占比填写，余下为损坏。损坏跨境费留空沿用送仓报价。",
                          "季度销售额按公司不含税口径。计税价按销售凭证填写。普票和专票按含税采购价对比，未自动抵扣。",
                          "符合小型微利企业条件时可用 5% 测算，填 0 暂不计税。采购可扣除比例含报废货值，全部符合填 100，最终无法扣除填 0。其他调增、调减只填本批分摊额。",
                        ][i]
                      }
                    </small>
                    <div>
                      {Object.entries(fields).map(([k, label]) => (
                        <label key={k}>
                          {label}
                          <input
                            type="number"
                            disabled={
                              ["out", "back"].includes(k) &&
                              !(
                                plan.manualReturns ?? plan.fields.handling === 0
                              )
                            }
                            step="any"
                            value={
                              (
                                {
                                  ...incomeDefaults,
                                  ...plan.fields,
                                } as Plan["fields"]
                              )[k] ?? ""
                            }
                            onChange={(e) =>
                              change({
                                fields: {
                                  ...plan.fields,
                                  [k]:
                                    e.target.value === ""
                                      ? null
                                      : Number(e.target.value),
                                },
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            )}
            <div>
              <small>
                {plan.tax}　{plan.note}
              </small>
              {r ? (
                <>
                  <div className="ogrTotals">
                    {[
                      ["税后单件利润", yuan(r.net)],
                      ["税后利润率", pct(r.margin)],
                      ["税后垫资 ROI", pct(r.roi)],
                      [
                        "销售额 / 广告费",
                        r.output == null ? "—" : num(r.output) + "×",
                      ],
                    ].map(([k, v]) => (
                      <div key={k}>
                        {k}
                        <b>{v}</b>
                      </div>
                    ))}
                  </div>
                  <small>
                    税后垫资 ROI = 税后利润 ÷
                    预计垫资。垫资只含成交与损坏件的采购及国内送仓费。垫资为零时显示
                    —。所得税前垫资 ROI{" "}
                    {pct(r.invest > 0 ? r.beforeIncome / r.invest : null)}。
                  </small>
                  <table>
                    <thead>
                      <tr>
                        <th>利润明细</th>
                        <th>单件</th>
                        <th>整批</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(
                        [
                          ["销售额", plan.fields.price!],
                          ["平台扣费", r.fees],
                          ["预计回款", r.payout],
                          [
                            "采购及其他成本",
                            plan.fields.buy! +
                              plan.fields.pack! +
                              plan.fields.local! +
                              plan.fields.misc!,
                          ],
                          ["广告", r.ad],
                          ["取消损失", r.cancel],
                          ["退货物流差额及额外费", r.returned],
                          ["损坏净损失", r.damage],
                          ["异常净调整（已计入）", r.loss],
                          ["国内增值税前利润", r.pre],
                          ["国内增值税影响", r.tax],
                          ["企业所得税前利润", r.beforeIncome],
                          ["企业所得税（估算）", r.current.income / r.qty],
                          ["税后利润", r.net],
                          ["成交件采购及国内运费", r.stockAdvance],
                          ["损坏件采购及国内运费", r.damageAdvance],
                          ["预计垫资合计（不重复扣费）", r.invest],
                        ] as [string, number][]
                      ).map(([k, v]) => (
                        <tr key={k}>
                          <td>{k}</td>
                          <td>{yuan(v)}</td>
                          <td>{yuan(v * r.qty)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p>
                    预计下单 {num(r.orders)} 件，损坏 {num(r.damaged)}{" "}
                    件。国内增值税前保本价约 {yuan(r.breakEven)}，目标售价约{" "}
                    {yuan(r.target)}，目标采购上限 {yuan(r.maxBuy)}
                    ，保本广告占比 {pct(r.maxAd)}。
                  </p>
                  <h3>采购凭证与企业所得税</h3>
                  <small>
                    本批应税所得估算 {yuan(r.current.taxable)}，有效税率{" "}
                    {plan.fields.incomeRate ?? 5}
                    %。企业所得税按正的应税所得估算，独立于季度增值税起征点。实际以公司年度汇算为准。
                  </small>
                  <div className="ogrList">
                    <table>
                      <thead>
                        <tr>
                          {[
                            "采购情形",
                            "含税价",
                            "采购调增",
                            "所得税",
                            "税后单件",
                            "税后整批",
                          ].map((a) => (
                            <th key={a}>{a}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[...r.cases, r.current].map((c, i) => (
                          <tr key={i}>
                            <td>
                              {
                                [
                                  "采购不可扣",
                                  "普票可扣",
                                  "专票可扣",
                                  "当前方案",
                                ][i]
                              }
                            </td>
                            {[
                              c.quote,
                              c.addBack,
                              c.income,
                              c.unit,
                              c.profit,
                            ].map((n, j) => (
                              <td key={j}>{yuan(n)}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <small>
                    普票和专票按采购成本均可税前扣除模拟，空报价沿用采购价。小规模简易计税不抵扣采购进项。对比不改变当前方案，采用报价时请同步修改采购价及可扣除比例。
                  </small>
                  <p>
                    季度增值税模拟（未扣企业所得税）　未达门槛每件{" "}
                    {yuan(r.pre - plan.fields.transfer!)}　达到门槛每件{" "}
                    {r.small == null
                      ? "待填含税计税价"
                      : yuan(r.pre - r.small - plan.fields.transfer!)}
                    。出口免税资格另行核实。
                  </p>
                </>
              ) : (
                <p role="alert">{result?.error}</p>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
