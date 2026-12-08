import { invoke } from "@tauri-apps/api/core";
import { useEffect, useId, useState, type FormEvent } from "react";

type Adjustment = {
  id: number | null;
  day: string;
  campaignId: string;
  changes: string;
  reason: string;
};

type JournalRow = Adjustment & {
  actionLogId: number | null;
  createdAt: string | null;
  status: string | null;
  campaignName: string | null;
};

const statusLabels: Record<string, string> = {
  success: "成功", failed: "失败", running: "执行中", pending: "待执行",
};

export function AdAdjustmentJournal({ shopId, range, today, campaigns, monitorId }: {
  shopId: string;
  range: { from: string; to: string };
  today: string;
  monitorId: string | null;
  campaigns: Array<{ id: string; name?: string }>;
}) {
  const { from, to } = range;
  const fieldId = useId();
  const emptyEntry = (): Adjustment => ({
    id: null, day: today >= from && today <= to ? today : to, campaignId: "", changes: "", reason: "",
  });
  const [entry, setEntry] = useState<Adjustment>(emptyEntry);
  const [report, setReport] = useState<{ key: string; rows?: JournalRow[]; error?: string }>();
  const [revision, setRevision] = useState(0);
  const [remark, setRemark] = useState<{ actionLogId: number; reason: string }>();
  const [logChoice, setLogChoice] = useState<number>();
  const [manual, setManual] = useState(false);
  const [formRemark, setFormRemark] = useState<{ actionLogId: number; reason: string }>();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");
  const key = JSON.stringify([from, to, revision, monitorId]);
  const current = report?.key === key ? report : null;
  const lookup = entry.id == null && !manual && Boolean(entry.campaignId.trim() && entry.day);
  const outsideRange = entry.day < from || entry.day > to;
  const lookupDay = lookup && outsideRange ? entry.day : "";
  const [extraReport, setExtraReport] = useState<{ key: string; rows?: JournalRow[]; error?: string }>();
  const extraKey = JSON.stringify([lookupDay, revision, monitorId]);
  const matchingReport = outsideRange ? (extraReport?.key === extraKey ? extraReport : null) : current;
  const matchingLogs = lookup ? matchingReport?.rows?.filter(row =>
    row.actionLogId != null && row.day === entry.day && row.campaignId === entry.campaignId.trim()) ?? [] : [];
  const selectedLog = matchingLogs.find(row => row.actionLogId === logChoice) ?? matchingLogs[0];
  const matchingPending = lookup && !matchingReport;
  const matchError = lookup ? matchingReport?.error : undefined;

  useEffect(() => {
    if (!lookupDay) return;
    let active = true;
    void invoke<JournalRow[]>("list_ad_adjustments", { shopId, range: { from: lookupDay, to: lookupDay } })
      .then(rows => { if (active) setExtraReport({ key: extraKey, rows }); })
      .catch(error => { if (active) setExtraReport({ key: extraKey, error: String(error) }); });
    return () => { active = false; };
  }, [shopId, lookupDay, extraKey]);

  function changeSelection(next: Adjustment) {
    setEntry(next);
    setManual(false);
    setLogChoice(undefined);
    setFormRemark(undefined);
    setMessage("");
    setSaveError("");
  }

  useEffect(() => {
    let active = true;
    void invoke<JournalRow[]>("list_ad_adjustments", { shopId, range: { from, to } })
      .then(rows => { if (active) setReport({ key, rows }); })
      .catch(error => { if (active) setReport({ key, error: String(error) }); });
    return () => { active = false; };
  }, [shopId, from, to, key]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || matchingPending || matchError) return;
    if (selectedLog?.actionLogId != null) {
      await persistRemark({
        actionLogId: selectedLog.actionLogId,
        reason: formRemark?.actionLogId === selectedLog.actionLogId ? formRemark.reason : selectedLog.reason,
      });
      return;
    }
    setSaving(true);
    setMessage("");
    setSaveError("");
    try {
      const saved = await invoke<Adjustment>("save_ad_adjustment", { shopId, entry });
      setEntry({ ...emptyEntry(), day: saved.day });
      setMessage(saved.day < from || saved.day > to
        ? "已保存。记录日期在当前筛选范围之外。"
        : "调整记录已保存。");
      setRevision(value => value + 1);
    } catch (error) {
      setSaveError(String(error));
    } finally {
      setSaving(false);
    }
  }

  async function persistRemark(draft: { actionLogId: number; reason: string }) {
    if (saving) return;
    setSaving(true);
    setSaveError("");
    setMessage("");
    try {
      await invoke("save_ad_adjustment_remark", { shopId, ...draft });
      setRemark(undefined);
      setFormRemark(undefined);
      setMessage("备注已保存。");
      setRevision(value => value + 1);
    } catch (error) {
      setSaveError(String(error));
    } finally {
      setSaving(false);
    }
  }

  const names = new Map(campaigns.map(campaign => [campaign.id, campaign.name]));
  return <section id="ad-adjustment-journal" className="card ad-adjustment-journal" aria-labelledby={fieldId + "-title"}>
    <div className="section-heading"><div>
      <h2 id={fieldId + "-title"}>广告调整日志</h2>
      <p>自动显示当前店铺活动的操作日志，可逐条补充调整原因。也可以手工补记，列表随上方日期筛选。</p>
    </div><button type="button" disabled={saving} onClick={() => setRevision(value => value + 1)}>刷新日志</button></div>
    <form onSubmit={save}>
      <fieldset disabled={saving}>
        <legend>{entry.id == null ? "新增记录" : "编辑记录"}</legend>
        <label>调整日期<input required type="date" value={entry.day} onChange={e => changeSelection({ ...entry, day: e.target.value })} /></label>
        <label>活动 ID（选填）<input list={fieldId + "-campaigns"} value={entry.campaignId}
          onChange={e => changeSelection({ ...entry, campaignId: e.target.value })} placeholder="选择活动或输入 ID" /></label>
        <datalist id={fieldId + "-campaigns"}>{campaigns.map(campaign =>
          <option key={campaign.id} value={campaign.id} label={campaign.name} />)}</datalist>
        {matchingLogs.length > 1 && <label>当天的操作记录
          <select value={selectedLog?.actionLogId ?? ""} onChange={event => {
            setLogChoice(Number(event.target.value));
            setFormRemark(undefined);
          }}>{matchingLogs.map(row => <option key={row.actionLogId} value={row.actionLogId ?? ""}>
            {row.createdAt} · {row.changes}
          </option>)}</select>
        </label>}
        <label>调整内容<textarea required={!selectedLog} rows={2} value={selectedLog?.changes ?? entry.changes}
          readOnly={Boolean(selectedLog) || matchingPending || Boolean(matchError)}
          onChange={e => setEntry({ ...entry, changes: e.target.value })}
          placeholder={matchingPending ? "正在查找当天的操作日志…" : "例如：周预算从 ₽20,000 调到 ₽25,000"} /></label>
        <label>调整原因<textarea required={!selectedLog} rows={2}
          value={selectedLog ? (formRemark?.actionLogId === selectedLog.actionLogId ? formRemark?.reason ?? "" : selectedLog.reason) : entry.reason}
          onChange={e => {
            if (selectedLog?.actionLogId != null) setFormRemark({ actionLogId: selectedLog.actionLogId, reason: e.target.value });
            else setEntry({ ...entry, reason: e.target.value });
          }} placeholder="填写本次调整的原因" /></label>
        <div className="ad-adjustment-actions">
          <button className="dark-button" type="submit" disabled={matchingPending || Boolean(matchError)}>
            {saving ? "保存中…" : selectedLog ? "保存备注" : "保存记录"}
          </button>
          {(selectedLog || matchError) && <button type="button" onClick={() => setManual(true)}>手工补记</button>}
          {manual && <button type="button" onClick={() => setManual(false)}>查找操作日志</button>}
          {lookup && !matchingPending && !selectedLog && !matchError && <span>当天没有找到该活动的操作日志，可手工补记。</span>}
          {matchError && <span role="alert">读取活动日志失败：{matchError}</span>}
          {entry.id != null && <button type="button" onClick={() => { setEntry(emptyEntry()); setSaveError(""); }}>取消编辑</button>}
        </div>
      </fieldset>
    </form>
    {message && <p role="status">{message}</p>}
    {saveError && !remark && <p className="error-banner" role="alert">保存失败：{saveError}</p>}
    <h3>历史记录 · {from} 至 {to}</h3>
    {current?.error ? <p className="error-banner" role="alert">读取失败：{current.error}</p>
      : !current ? <p role="status">正在读取记录…</p>
      : !current.rows?.length ? <p>所选日期内暂无调整记录。</p>
      : <div className="ozon-ad-table"><table>
        <thead><tr><th>日期 / 时间</th><th>活动</th><th>调整内容</th><th>来源 / 状态</th><th>调整原因</th><th>操作</th></tr></thead>
        <tbody>{current.rows.map(row => {
          const logId = row.actionLogId;
          const editing = remark && remark.actionLogId === logId ? remark : undefined;
          return <tr key={logId == null ? "manual-" + row.id : "log-" + logId}>
            <td>{row.createdAt ?? row.day}</td>
            <td>{row.campaignId ? row.campaignName || names.get(row.campaignId) || row.campaignId : "—"}</td>
            <td className="ad-adjustment-text">{row.changes}</td>
            <td>{logId == null ? "手工补记" : statusLabels[row.status ?? ""] || row.status || "操作日志"}</td>
            <td className="ad-adjustment-text">{editing ? <form onSubmit={event => { event.preventDefault(); void persistRemark(editing); }}>
              <label>调整原因<textarea value={editing.reason} rows={2} disabled={saving}
                onChange={event => setRemark({ ...editing, reason: event.target.value })} /></label>
              <button type="submit" disabled={saving}>保存备注</button>
              <button type="button" disabled={saving} onClick={() => { setRemark(undefined); setSaveError(""); }}>取消</button>
              {saveError && <p role="alert">{saveError}</p>}
            </form> : row.reason || "—"}</td>
            <td>{!editing && <button type="button" disabled={saving} onClick={() => {
              setMessage("");
              setSaveError("");
              if (logId == null) { setRemark(undefined); setEntry(row); }
              else setRemark({ actionLogId: logId, reason: row.reason });
            }}>{logId == null ? "编辑" : row.reason ? "编辑备注" : "添加备注"}</button>}</td>
          </tr>;
        })}</tbody>
      </table></div>}
  </section>;
}
