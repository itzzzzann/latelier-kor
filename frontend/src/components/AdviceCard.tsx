import { useState } from "react";
import { post } from "../api/client";
import type { Recommendation } from "../api/types";
import { Modal, useToast } from "./kit";

const REASONS = ["Вже так роблю", "Немає потрібного засобу", "Не вистачає часу", "Не підходить моєму волоссю"];

/** Порада простими словами: без кодів правил, з трьома зрозумілими діями. */
export default function AdviceCard({ r, onChange, compact }: { r: Recommendation; onChange: () => void; compact?: boolean }) {
  const toast = useToast();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(action: "accept" | "snooze" | "reject", body?: unknown) {
    setBusy(true);
    try {
      await post(`/recommendations/${r.id}/${action}`, body);
      toast(
        action === "accept"
          ? r.action ? `Додано в план: ${r.action_label ?? "новий крок"}` : "Збережено"
          : action === "snooze" ? "Нагадаємо через тиждень" : "Порада прихована",
      );
      setRejecting(false);
      onChange();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  const closed = r.status !== "NEW";
  return (
    <div className={`card advice ${r.medical ? "advice--medical" : ""}`}>
      {r.medical && <span className="tag tag--warn" style={{ marginBottom: 10 }}>Варто порадитися з трихологом</span>}
      <h3 style={{ marginBottom: 6 }}>{r.title}</h3>
      <p className="muted small">{r.explanation}</p>
      {r.action_label && !closed && <p className="small" style={{ marginTop: 8 }}>Що зміниться: у плані з’явиться «{r.action_label}».</p>}
      {closed && (
        <p className="tiny muted" style={{ marginTop: 8 }}>
          {{ ACCEPTED: "Пораду прийнято", REJECTED: "Пораду приховано", SNOOZED: "Відкладено" }[r.status] ?? ""}
        </p>
      )}
      {!closed && (
        <div className="row" style={{ marginTop: 14 }}>
          {!r.medical && (
            <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => act("accept")}>
              {r.action ? "Додати в план" : "Зрозуміло"}
            </button>
          )}
          {!compact && <button className="btn btn--sm" disabled={busy} onClick={() => act("snooze")}>Пізніше</button>}
          <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => setRejecting(true)}>Не підходить</button>
        </div>
      )}
      <Modal open={rejecting} onClose={() => setRejecting(false)} title="Чому порада не підходить?">
        <p className="muted small" style={{ marginBottom: 14 }}>Відповідь допоможе не показувати схожі поради. Можна пропустити.</p>
        <div className="choice">
          {REASONS.map((x) => (
            <button key={x} className={reason === x ? "on" : ""} onClick={() => setReason(reason === x ? null : x)}>{x}</button>
          ))}
        </div>
        <div className="row" style={{ marginTop: 20 }}>
          <button className="btn btn--primary" disabled={busy} onClick={() => act("reject", { reason })}>Приховати пораду</button>
          <button className="btn btn--ghost" onClick={() => setRejecting(false)}>Скасувати</button>
        </div>
      </Modal>
    </div>
  );
}
