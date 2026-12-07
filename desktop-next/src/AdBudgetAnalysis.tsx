import { useEffect, useRef } from "react";
import * as echarts from "./charts";

const fields = [
  ["weeklyBudget", "每周广告预算", 10000, 100000, 1000, " ₽"],
  ["cpc", "点击成本 CPC", 0.5, 30, 0.01, " ₽"],
  ["cvrPercent", "点击转化率 CVR", 0.1, 10, 0.01, "%"],
  ["orderValue", "平均广告订单金额", 100, 30000, 0.01, " ₽"],
  ["targetAcosPercent", "目标 ACOS", 1, 50, 1, "%"],
] as const;

export type BudgetInputs = Record<typeof fields[number][0], number>;

export function budgetDefaults(weeklyBudget: number | null, product: {
  clicks?: number | null; orders?: number | null; spend?: number | null; revenue?: number | null;
}): BudgetInputs {
  const positive = (value: number, fallback: number) => Number.isFinite(value) && value > 0 ? value : fallback;
  return {
    weeklyBudget: positive(weeklyBudget ?? 0, 30000),
    cpc: positive((product.spend ?? 0) / (product.clicks ?? 0), 4),
    cvrPercent: positive((product.orders ?? 0) / (product.clicks ?? 0) * 100, 1.1),
    orderValue: positive((product.revenue ?? 0) / (product.orders ?? 0), 3000),
    targetAcosPercent: 15,
  };
}

export function budgetAnalysis(inputs: BudgetInputs) {
  const { weeklyBudget, cpc, cvrPercent, orderValue, targetAcosPercent } = inputs;
  const cvr = cvrPercent / 100;
  const costPerOrder = cpc / cvr;
  const weeklyOrders = weeklyBudget / costPerOrder;
  const estimatedAcosPercent = costPerOrder / orderValue * 100;
  const scenarios = [
    { label: "低效状态", cvrMultiplier: 0.65 },
    { label: "正常状态", cvrMultiplier: 1 },
    { label: "优质状态", cvrMultiplier: 1.35 },
  ];
  return {
    currency: "RUB",
    inputs,
    assumptions: "按每周 7 天、预算全额消耗测算。同一情景下 CPC、转化率和广告客单价保持固定。仅包含广告归因订单。",
    calculator: {
      dailyOrders: weeklyOrders / 7, estimatedAcosPercent, weeklyOrders,
      weeklyRevenue: weeklyOrders * orderValue, costPerOrder,
      maxCpc: orderValue * cvr * targetAcosPercent / 100,
      dailyClicks: weeklyBudget / cpc / 7, weeklyBudgetFor20DailyOrders: 20 * 7 * costPerOrder,
      meetsTarget: estimatedAcosPercent <= targetAcosPercent,
    },
    forecast: {
      scenarios,
      rows: [25000, 30000, 35000, 40000, 45000, 50000].map(budget => ({
        weeklyBudget: budget,
        dailyOrders: scenarios.map(scenario => budget / costPerOrder / 7 * scenario.cvrMultiplier),
      })),
    },
    bidReference: {
      targetAcosPercents: [10, 15, 20],
      rows: [0.6, 0.8, 1, 1.1, 1.2, 1.5].map(rate => ({
        cvrPercent: rate,
        maxCpc: [10, 15, 20].map(target => orderValue * rate / 100 * target / 100),
      })),
    },
  };
}

const rub = (value: number) => value.toLocaleString("zh-CN", { maximumFractionDigits: 2 }) + " ₽";

export function AdBudgetAnalysis({ analysis, onChange, onReset }: {
  analysis: ReturnType<typeof budgetAnalysis>;
  onChange: (inputs: BudgetInputs) => void;
  onReset: () => void;
}) {
  const chartRef = useRef<HTMLDivElement>(null);
  const { inputs, calculator, forecast, bidReference } = analysis;
  useEffect(() => {
    const element = chartRef.current;
    if (!element) return;
    const chart = echarts.init(element);
    chart.setOption({
      color: ["#4589ed", "#31a466", "#f28954"],
      tooltip: { trigger: "axis", valueFormatter: (value: number) => value.toFixed(1) + " 单" },
      legend: { bottom: 0 },
      grid: { containLabel: true, left: 16, right: 24, top: 18, bottom: 34 },
      xAxis: { type: "category", data: forecast.rows.map(row => rub(row.weeklyBudget)) },
      yAxis: { type: "value", axisLabel: { formatter: "{value} 单" } },
      series: forecast.scenarios.map((scenario, index) => ({
        name: scenario.label, type: "line", data: forecast.rows.map(row => row.dailyOrders[index]),
      })),
    });
    const observer = new ResizeObserver(() => chart.resize());
    observer.observe(element);
    return () => { observer.disconnect(); chart.dispose(); };
  }, [forecast]);

  return <div className="ad-budget-analysis">
    <h3>不同周预算下的日均广告订单预测</h3>
    <p>按广告客单价 {rub(inputs.orderValue)} 测算。低效、正常、优质状态分别使用当前 CVR 的 65%、100%、135%。</p>
    <div ref={chartRef} role="img" aria-label="不同周预算下三种效率情景的日均广告订单折线图" style={{height: 280}} />
    <h3>广告预算模拟计算器</h3>
    <p>初始值取当前周预算及活动商品统计。缺少可用数据时使用 30,000 ₽、4 ₽、1.1% 和 3,000 ₽，目标 ACOS 默认为 15%。</p>
    <div className="ad-budget-inputs">{fields.map(([key, label, min, max, step, unit]) =>
      <label key={key}>{label} <strong>{Number(inputs[key].toFixed(2))}{unit}</strong>
        <input type="range" min={Math.min(min, inputs[key])} max={Math.max(max, inputs[key])}
          step={step} value={inputs[key]} onChange={event => onChange({...inputs, [key]: Number(event.target.value)})} />
      </label>)}</div>
    <button type="button" onClick={onReset}>重置模拟参数</button>
    <dl className="ad-budget-results">
      {[
        ["预计日均广告订单", calculator.dailyOrders.toFixed(1) + " 单"],
        ["预计 ACOS", calculator.estimatedAcosPercent.toFixed(2) + "%"],
        ["预计周广告订单", calculator.weeklyOrders.toFixed(1) + " 单"],
        ["预计周广告销售额", rub(calculator.weeklyRevenue)],
        ["单笔广告获客成本", rub(calculator.costPerOrder)],
        ["目标 ACOS 下最高 CPC", rub(calculator.maxCpc)],
        ["预计日均点击量", calculator.dailyClicks.toFixed(0)],
        ["日均 20 个广告订单所需周预算", rub(calculator.weeklyBudgetFor20DailyOrders)],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <p aria-live="polite">{calculator.meetsTarget ? "当前模拟参数符合目标 ACOS" : "当前模拟 ACOS 高于目标"}</p>
    <p>{analysis.assumptions}</p>
    <h3>广告竞价参考</h3>
    <p>按当前广告客单价测算各转化率与目标 ACOS 下可接受的最高 CPC。</p>
    <div className="ozon-ad-table"><table><thead><tr><th>当前 CVR</th>
      {bidReference.targetAcosPercents.map(target => <th key={target}>ACOS {target}% 允许的 CPC</th>)}
    </tr></thead><tbody>{bidReference.rows.map(row => <tr key={row.cvrPercent}><td>{row.cvrPercent}%</td>
      {row.maxCpc.map((value, index) => <td key={bidReference.targetAcosPercents[index]}>{rub(value)}</td>)}
    </tr>)}</tbody></table></div>
  </div>;
}
