import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  calculateNewProduct,
  type SavedCalculation,
} from "./NewProductProfitPage";
import { calc, quantities, ticket, type Item } from "./ogrBatch";
import "./selection-report.css";

type Block = {
  kind: "heading" | "text" | "bold" | "bullet" | "image";
  text: string;
};
type Draft = { id: string; title: string; blocks: Block[] };
const create = (): Draft => ({
  id: crypto.randomUUID(),
  title: "新品可行性分析",
  blocks: [
    { kind: "heading", text: "选品理由" },
    { kind: "text", text: "" },
    { kind: "heading", text: "竞争与需求" },
    { kind: "text", text: "" },
    { kind: "heading", text: "风险与试销计划" },
    { kind: "text", text: "" },
  ],
});
const money = (x: number | null) => (x == null ? "待补参数" : x.toFixed(2));
const percent = (x: number | null) =>
  x == null ? "—" : (x * 100).toFixed(2) + "%";
function products(shop: string) {
  const local: SavedCalculation[] = JSON.parse(
    localStorage.getItem("ozon:new-product-profit:" + shop) ?? "[]",
  );
  const ogr: { rows: Item[]; fees: Record<string, string> } = JSON.parse(
    localStorage.getItem("ogr.batch.1." + shop) ?? '{"rows":[],"fees":{}}',
  );
  const totals = quantities(ogr.rows);
  return [
    ...local.map((record) => {
      const { input, product } = record;
      const r = calculateNewProduct(input, record.autoDelivery);
      const blocks: Block[] = [
        { kind: "heading", text: product.name + " · 本土" },
      ];
      if (product.image) blocks.push({ kind: "image", text: product.image });
      blocks.push({
        kind: "text",
        text:
          "卖家售价 " +
          input.price +
          " ₽　采购成本 " +
          input.cost +
          " ¥　单件头程 " +
          money(r.shipping) +
          " ₽　配送费 " +
          money(r.delivery) +
          " ₽\n预计回款 " +
          money(r.payout) +
          " ₽　单件利润 " +
          money(r.profit) +
          " ₽　利润率 " +
          percent(r.margin) +
          "　ROI " +
          percent(r.roi) +
          "\n广告 " +
          input.ad +
          "%　佣金 " +
          input.commission +
          "%　货损 " +
          input.damage +
          "%　每箱 " +
          input.count +
          " 件",
      });
      if (product.competitor || product.supplier)
        blocks.push({
          kind: "text",
          text: [
            product.competitor && "竞品 " + product.competitor,
            product.supplier && "采购 " + product.supplier,
          ]
            .filter(Boolean)
            .join("\n"),
        });
      return {
        id: "local:" + record.id,
        name: "本土 · " + product.name,
        blocks,
      };
    }),
    ...ogr.rows.flatMap((item) => {
      const result = calc(item, totals, ogr.fees[ticket(item)] ?? "1600", null);
      if (!result) return [];
      const r = result.ogr;
      const blocks: Block[] = [
        { kind: "heading", text: item.name + " · " + item.sku + " · OGR" },
        {
          kind: "text",
          text:
            "售价 ¥" +
            item.price +
            "　采购 ¥" +
            item.buy +
            "　件数 " +
            result.qty +
            "　垫资 ¥" +
            money(result.capital) +
            "\n回款/件 ¥" +
            money(r.pay) +
            "　单件利润 ¥" +
            money(r.profit) +
            "　利润率 " +
            percent(r.margin) +
            "　ROI " +
            percent(r.roi) +
            "\n整批利润 ¥" +
            money(r.total),
        },
      ];
      return [
        {
          id: "ogr:" + item.id,
          name: "OGR · " + item.name + " " + item.sku,
          blocks,
        },
      ];
    }),
  ];
}
export function SelectionReport({ shop }: { shop: string }) {
  const key = "ozon:selection-report:" + shop;
  const [saved, setSaved] = useState<Draft[]>(() =>
    JSON.parse(localStorage.getItem(key) ?? "[]"),
  );
  const [doc, setDoc] = useState<Draft>(() => saved[0] ?? create());
  const [sources, setSources] = useState<ReturnType<typeof products>>([]);
  const [selected, choose] = useState("");
  const [active, focus] = useState(0);
  const [message, show] = useState("");
  const [busy, lock] = useState(false);

  function refresh() {
    try {
      setSources(products(shop));
    } catch {
      show("无法读取测算记录");
    }
  }
  useEffect(refresh, [shop]);
  function save() {
    const next = [doc, ...saved.filter((d) => d.id !== doc.id)];
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setSaved(next);
      show("文档已保存");
    } catch {
      show("保存失败，请检查本机存储空间");
    }
  }
  function open(d: Draft) {
    if (
      JSON.stringify(saved.find((x) => x.id === doc.id)) !==
        JSON.stringify(doc) &&
      doc.blocks.some(
        (b) => b.kind === "image" || (b.kind === "text" && b.text),
      ) &&
      !window.confirm("当前文档有未保存的修改，确定切换？")
    )
      return;
    setDoc(d);
    focus(0);
    show("");
  }
  function modify(blocks: Block[]) {
    setDoc({ ...doc, blocks });
    show("有未保存的修改");
  }
  function insert(blocks: Block[]) {
    const next = doc.blocks.slice();
    next.splice(active + 1, 0, ...blocks);
    modify(next);
    focus(active + 1);
  }
  async function exportDoc() {
    lock(true);
    try {
      show(
        "已导出至 " +
          (await invoke<string>("export_selection_report", {
            shopId: shop,
            title: doc.title,
            blocks: doc.blocks,
          })),
      );
    } catch (e) {
      show(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="new-product-profit selection-report">
      <header className="page-header compact">
        <h1>选品分析</h1>
        <div className="profit-actions">
          <button className="profit-button" onClick={() => open(create())}>
            新建文档
          </button>
          <button className="profit-button" onClick={save}>
            保存
          </button>
          <button
            className="profit-button profit-button-primary"
            disabled={busy || !doc.title.trim()}
            onClick={exportDoc}
          >
            导出 Word
          </button>
        </div>
      </header>
      <div className="card report-tools">
        <select
          aria-label="已保存文档"
          value={saved.some((x) => x.id === doc.id) ? doc.id : ""}
          onChange={(e) => {
            const item = saved.find((x) => x.id === e.target.value);
            if (item) open(item);
          }}
        >
          <option value="">新建文档</option>
          {saved.map((d) => (
            <option value={d.id} key={d.id}>
              {d.title}
            </option>
          ))}
        </select>
        <select
          aria-label="导入新品测算"
          onFocus={refresh}
          value={selected}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">选择已保存的新品测算</option>
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <button
          className="profit-button"
          disabled={!selected}
          onClick={() => {
            const source = sources.find((s) => s.id === selected);
            if (source) insert(source.blocks);
            choose("");
          }}
        >
          插入测算
        </button>
        <button
          className="profit-button"
          onClick={() => insert([{ kind: "text", text: "" }])}
        >
          新增段落
        </button>
        <button
          className="profit-button"
          disabled={doc.blocks.length <= 1}
          onClick={() => {
            modify(doc.blocks.filter((_, i) => i !== active));
            focus(Math.max(0, active - 1));
          }}
        >
          移除当前段落
        </button>
        <small>在选中段落后插入。测算数据可直接编辑。</small>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="card report-paper">
        <input
          aria-label="文档标题"
          className="report-title"
          value={doc.title}
          onChange={(e) => {
            setDoc({ ...doc, title: e.target.value });
            show("有未保存的修改");
          }}
        />
        {doc.blocks.map((block, i) => (
          <div
            key={i}
            className={
              "report-block " + block.kind + (i === active ? " current" : "")
            }
            onClick={() => focus(i)}
          >
            {block.kind === "image" ? (
              <img src={block.text} alt="产品图片" />
            ) : (
              <>
                <select
                  aria-label="段落格式"
                  value={block.kind}
                  onChange={(e) =>
                    modify(
                      doc.blocks.map((b, j) =>
                        j === i
                          ? { ...b, kind: e.target.value as Block["kind"] }
                          : b,
                      ),
                    )
                  }
                >
                  <option value="heading">标题</option>
                  <option value="text">正文</option>
                  <option value="bold">加粗</option>
                  <option value="bullet">列表</option>
                </select>
                <textarea
                  aria-label="编辑段落"
                  value={block.text}
                  onFocus={() => focus(i)}
                  placeholder="输入分析内容…"
                  rows={Math.max(1, block.text.split("\n").length)}
                  onChange={(e) =>
                    modify(
                      doc.blocks.map((b, j) =>
                        j === i ? { ...b, text: e.target.value } : b,
                      ),
                    )
                  }
                />
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
