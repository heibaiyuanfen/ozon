import { useEffect, useRef, useState } from "react";
import { campaignControl, campaignInventory } from "./bridge";
import type { CampaignInventoryRow } from "./types";
import "./batch-budget.css";

type Row = CampaignInventoryRow & { value: string; result?: string };
export function BatchBudget({
  shopId,
  ids,
  close,
  refresh,
}: {
  shopId: string;
  ids: Set<string>;
  close: () => void;
  refresh: () => void;
}) {
  const [rows, set] = useState<Row[]>([]);
  const [mode, change] = useState("fixed");
  const [amount, fill] = useState("");
  const [message, show] = useState("");
  const [busy, lock] = useState(true);
  const [submitted, finish] = useState(false);
  const [confirmation, confirm] = useState("");
  const stop = useRef(false);
  const modal = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let alive = true;
    modal.current?.showModal();
    campaignInventory(false, shopId)
      .then((data) => {
        if (!alive) return;
        const map = new Map(data.map((r) => [r.id, r]));
        set(
          Array.from(ids, (id) => {
            const row = map.get(id);
            return row
              ? { ...row, value: "" }
              : { id, name: "活动未找到", state: "", value: "" };
          }),
        );
      })
      .catch((e) => {
        if (alive) show(String(e));
      })
      .finally(() => {
        if (alive) lock(false);
      });
    return () => {
      alive = false;
      stop.current = true;
      modal.current?.close();
    };
  }, [shopId]);
  function apply() {
    const n = Number(amount);
    if (
      !amount.trim() ||
      !Number.isFinite(n) ||
      (mode === "fixed" ? n <= 0 : n <= -100)
    ) {
      show("请填写有效金额或调整比例");
      return;
    }
    set(
      rows.map((r) => ({
        ...r,
        value: !r.budget
          ? ""
          : String(
              mode === "fixed"
                ? n
                : Math.round(r.budget * (1 + n / 100) * 100) / 100,
            ),
      })),
    );
    show("");
    confirm("");
  }
  const changes = rows.filter(
    (r) => r.budget && Number(r.value) > 0 && Number(r.value) !== r.budget,
  );
  const invalid = rows.some(
    (r) =>
      r.value !== "" &&
      (!Number.isFinite(+r.value) || +r.value <= 0 || +r.value > 1e9),
  );
  const sum = (next: boolean) =>
    changes
      .reduce((total, r) => total + (next ? +r.value : (r.budget ?? 0)), 0)
      .toLocaleString("zh-CN", { maximumFractionDigits: 2 });
  async function submit() {
    if (
      busy ||
      submitted ||
      invalid ||
      !changes.length ||
      confirmation !== "确认执行"
    )
      return;
    lock(true);
    show("");
    stop.current = false;
    let count = 0;
    try {
      const latest = new Map(
        (await campaignInventory(false, shopId)).map((r) => [r.id, r]),
      );
      if (stop.current) return;
      if (changes.some((r) => latest.get(r.id)?.budget !== r.budget)) {
        show("活动预算已变化，请关闭后重新读取并核对");
        confirm("");
        return;
      }
      finish(true);
      for (const r of changes) {
        if (stop.current) break;
        show("正在提交 " + r.name + " · " + (count + 1) + "/" + changes.length);
        let result = "已提交";
        try {
          await campaignControl({
            campaignId: r.id,
            weeklyBudget: +r.value,
            action: "budget",
            expectedShopId: shopId,
            confirmation,
          });
          count++;
        } catch (e) {
          result = "待核对 · " + String(e);
          stop.current = true;
        }
        set((old) => old.map((x) => (x.id === r.id ? { ...x, result } : x)));
      }
      show(
        "已提交 " +
          count +
          " / " +
          changes.length +
          " 项" +
          (stop.current ? " · 已停止，请核对结果" : ""),
      );
      refresh();
    } catch (e) {
      show(String(e));
    } finally {
      lock(false);
    }
  }
  return (
    <dialog
      ref={modal}
      className="batch-budget"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <header>
        <h2>批量调整周预算</h2>
        <button disabled={busy} onClick={close}>
          关闭
        </button>
      </header>
      <div className="budget-controls">
        <select
          disabled={busy || submitted}
          value={mode}
          onChange={(e) => {
            change(e.target.value);
            fill("");
          }}
        >
          <option value="fixed">统一金额 ₽</option>
          <option value="rate">增减比例 %</option>
        </select>
        <input
          disabled={busy || submitted}
          type="number"
          step="any"
          placeholder={mode === "fixed" ? "例如 10000" : "例如 -20"}
          value={amount}
          onChange={(e) => fill(e.target.value)}
        />
        <button disabled={busy || submitted} onClick={apply}>
          填入所选活动
        </button>
      </div>
      <p>可逐项修改，留空跳过。只处理已有正数周预算的活动。</p>
      <div className="budget-table">
        <table>
          <thead>
            <tr>
              <th>活动 / ID</th>
              <th>原周预算 ₽</th>
              <th>新周预算 ₽</th>
              <th>状态</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>
                  {r.name}
                  <small>{r.id}</small>
                </td>
                <td>{r.budget?.toLocaleString() ?? "—"}</td>
                <td>
                  <input
                    aria-label={r.name + " 新预算"}
                    type="number"
                    min="0.01"
                    step="0.01"
                    disabled={!r.budget || busy || submitted}
                    value={r.value}
                    onChange={(e) => {
                      const value = e.target.value;
                      set(
                        rows.map((x) => (x.id === r.id ? { ...x, value } : x)),
                      );
                      confirm("");
                    }}
                  />
                </td>
                <td>
                  {r.result ??
                    (!r.budget
                      ? "跳过"
                      : changes.includes(r)
                        ? submitted
                          ? "未提交"
                          : "待提交"
                        : "未调整")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p role="status">
        {message ||
          (busy ? "正在读取活动…" : invalid ? "请检查新预算金额" : "")}
      </p>
      <footer>
        <b>
          调整 {changes.length} 项 · ₽{sum(false)} → ₽{sum(true)}
        </b>
        {!submitted && (
          <input
            placeholder="输入：确认执行"
            value={confirmation}
            disabled={busy}
            onChange={(e) => confirm(e.target.value)}
          />
        )}
        {busy && submitted ? (
          <button onClick={() => (stop.current = true)}>停止后续提交</button>
        ) : (
          <button
            className="primary"
            disabled={
              busy ||
              submitted ||
              invalid ||
              !changes.length ||
              confirmation !== "确认执行"
            }
            onClick={submit}
          >
            提交周预算
          </button>
        )}
      </footer>
    </dialog>
  );
}
