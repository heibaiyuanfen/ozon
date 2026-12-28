import { useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { SavedCalculation } from "./NewProductProfitPage";

const format = "ozon.local-profit.v1";
type RecordRow = SavedCalculation;
function parse(text: string, fields: string[]): RecordRow[] {
  const data = JSON.parse(text);
  if (
    data?.format !== format ||
    !Array.isArray(data.records) ||
    !data.records.length
  )
    throw Error("请选择本土新品测算数据包（JSON）");
  const ids = new Set<string>();
  return data.records.map((r: RecordRow) => {
    if (
      typeof r?.id !== "string" ||
      !r.id.trim() ||
      ids.has(r.id) ||
      typeof r.autoDelivery !== "boolean" ||
      !["name", "supplier", "competitor"].every(
        (k) => typeof r.product?.[k as keyof RecordRow["product"]] === "string",
      ) ||
      !r.product.name.trim() ||
      !fields.every(
        (k) => typeof r.input?.[k as keyof RecordRow["input"]] === "string",
      ) ||
      (r.input.planBoxes !== undefined &&
        typeof r.input.planBoxes !== "string") ||
      (r.product.image !== undefined &&
        !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(r.product.image))
    )
      throw Error("数据包含无效或重复记录，未导入");
    ids.add(r.id);
    const { name, competitor, supplier, image } = r.product;
    const input = Object.fromEntries(
      fields.map((k) => [k, r.input[k as keyof RecordRow["input"]]]),
    ) as RecordRow["input"];
    if (r.input.planBoxes) input.planBoxes = r.input.planBoxes;
    return {
      id: r.id,
      product: { name, competitor, supplier, ...(image ? { image } : {}) },
      input,
      autoDelivery: r.autoDelivery,
    };
  });
}
function signature(r: RecordRow) {
  return JSON.stringify([
    r.product.name,
    r.product.competitor,
    r.product.supplier,
    r.product.image ?? "",
    r.autoDelivery,
    Object.entries(r.input)
      .filter(([k, v]) => k !== "planBoxes" || v)
      .sort(([a], [b]) => a.localeCompare(b)),
  ]);
}
export function mergeRecords(existing: RecordRow[], incoming: RecordRow[]) {
  const ids = new Set(existing.map((r) => r.id)),
    seen = new Set(existing.map(signature));
  const added: RecordRow[] = [];
  for (const row of incoming) {
    const key = signature(row);
    if (seen.has(key)) continue;
    seen.add(key);
    const id = ids.has(row.id) ? crypto.randomUUID() : row.id;
    ids.add(id);
    added.push({ ...row, id });
  }
  return added;
}
export function ProfitTransfer({
  shopId,
  records,
  fields,
  save,
  close,
}: {
  shopId: string;
  records: RecordRow[];
  fields: string[];
  save: (next: RecordRow[]) => boolean;
  close: () => void;
}) {
  const [incoming, setIncoming] = useState<RecordRow[] | null>(null);
  const [selection, setSelection] = useState(
    () => new Set(records.map((r) => r.id)),
  );
  const [message, show] = useState("");
  const [busy, lock] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const rows = incoming ?? records;
  const chosen = rows.filter((r) => selection.has(r.id));
  const added = incoming ? mergeRecords(records, chosen) : [];
  async function read(input: File) {
    lock(true);
    try {
      const data = parse(await input.text(), fields);
      setIncoming(data);
      setSelection(new Set(data.map((r) => r.id)));
      show("已读取 " + input.name);
    } catch (e) {
      show(String(e));
    } finally {
      lock(false);
    }
  }
  async function exportData() {
    lock(true);
    try {
      const path = await invoke<string>("export_profit_transfer", {
        shopId,
        payload: JSON.stringify({ format, records: chosen }),
      });
      show("已导出 " + chosen.length + " 项至 " + path);
    } catch (e) {
      show(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <div
      className="profit-transfer-backdrop"
      onMouseDown={(e) => {
        if (!busy && e.target === e.currentTarget) close();
      }}
    >
      <section
        className="card profit-transfer"
        role="dialog"
        aria-label="本土新品测算数据迁移"
      >
        <header>
          <h2>本土新品测算 · 数据迁移</h2>
          <button className="profit-button" disabled={busy} onClick={close}>
            关闭
          </button>
        </header>
        <p>
          数据包包含已保存的测算参数、采购计划、图片和商品链接。导入到当前店铺，可继续编辑。
        </p>
        <div className="profit-transfer-actions">
          <button
            className="profit-button"
            disabled={busy}
            onClick={() => {
              setIncoming(null);
              setSelection(new Set(records.map((r) => r.id)));
              show("");
            }}
          >
            选择本机记录
          </button>
          <button
            className="profit-button"
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            读取数据包
          </button>
          <input
            hidden
            ref={file}
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void read(f);
            }}
          />
          <button
            className="profit-button"
            disabled={busy}
            onClick={() =>
              setSelection(
                new Set(
                  chosen.length === rows.length ? [] : rows.map((r) => r.id),
                ),
              )
            }
          >
            {chosen.length === rows.length ? "取消全选" : "全选"}
          </button>
        </div>
        <div className="profit-transfer-list">
          {rows.map((r) => (
            <label key={r.id}>
              <input
                type="checkbox"
                disabled={busy}
                checked={selection.has(r.id)}
                onChange={() =>
                  setSelection((old) => {
                    const next = new Set(old);
                    if (next.has(r.id)) next.delete(r.id);
                    else next.add(r.id);
                    return next;
                  })
                }
              />
              {r.product.image && <img src={r.product.image} alt="" />}
              <b>{r.product.name}</b>
              <span>
                {r.input.price || "—"} ₽ · {r.input.planBoxes || "—"} 箱
              </span>
            </label>
          ))}
          {!rows.length && (
            <p>当前店铺暂无已保存测算，可读取其他设备的数据包。</p>
          )}
        </div>
        <footer>
          <span>
            已选 {chosen.length} 项
            {incoming
              ? " · 新增 " +
                added.length +
                " · 重复 " +
                (chosen.length - added.length)
              : ""}
          </span>
          {incoming ? (
            <button
              className="profit-button profit-button-primary"
              disabled={busy || !added.length}
              onClick={() => {
                if (save([...added, ...records])) {
                  show("已导入 " + added.length + " 项，原记录已保留");
                  setIncoming(null);
                  setSelection(new Set(added.map((r) => r.id)));
                } else show("导入失败，请检查本机存储空间");
              }}
            >
              确认导入
            </button>
          ) : (
            <button
              className="profit-button profit-button-primary"
              disabled={busy || !chosen.length}
              onClick={exportData}
            >
              导出数据包
            </button>
          )}
        </footer>
        {message && <p role="status">{message}</p>}
      </section>
    </div>
  );
}
