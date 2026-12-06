import { useState } from "react";
import { get, post } from "../api/client";
import type { Recommendation } from "../api/types";
import { ErrorText, Loading, PageHead, fmtDate, useLoad } from "../components/ui";

/** Рекомендації з поясненнями (рис. 6.5, б): «Додати в план», «Нагадати пізніше», «Відхилити»; BR-11. */
export default function Advice() {
  const [all, setAll] = useState(false);
  const recs = useLoad(() => get<Recommendation[]>(`/recommendations${all ? "?include_closed=true" : ""}`), [all]);
  const [err, setErr] = useState<string | null>(null);

  async function act(r: Recommendation, action: "accept" | "snooze" | "reject") {
    setErr(null);
    try {
      const reason = action === "reject" ? window.prompt("Чому ця порада не підходить? (необов’язково)") ?? null : undefined;
      await post(`/recommendations/${r.id}/${action}`, action === "reject" ? { reason } : undefined);
      await recs.reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div>
      <PageHead eyebrow="Процес 5" title="Персональні" accent="поради">
        <label className="check small">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Показати всі
        </label>
      </PageHead>
      <ErrorText>{err}</ErrorText>
      {recs.loading && <Loading />}
      {recs.data?.length === 0 && (
        <div className="card card--cream">
          <p>Нових порад немає. Вони з’являються після чекіну, якщо щось відхиляється від плану.</p>
        </div>
      )}
      <div className="grid grid-2">
        {recs.data?.map((r) => (
          <div key={r.id} className={`card ${r.medical ? "card--cream" : ""}`}>
            <div className="spread">
              <span className="tag">{r.rule_code}</span>
              {r.medical && <span className="tag tag--warn">медична ознака</span>}
              {r.status !== "NEW" && <span className="muted small">{{ ACCEPTED: "прийнято", REJECTED: "відхилено", SNOOZED: "відкладено" }[r.status] ?? r.status}</span>}
            </div>
            <h3 style={{ margin: "12px 0 8px" }}>{r.title}</h3>
            <p className="muted small">{r.explanation}</p>
            {r.action_label && <p className="small">Дія: додати «{r.action_label}» до плану</p>}
            {r.medical && <p className="small">Ця порада не змінює план автоматично – зверніться до трихолога.</p>}
            <div className="muted small">{fmtDate(r.created_at)}</div>
            {r.status === "NEW" && (
              <div className="row" style={{ marginTop: 12 }}>
                {!r.medical && <button className="btn btn--sm btn--dark" onClick={() => act(r, "accept")}>{r.action ? "Додати в план" : "Зрозуміло"}</button>}
                <button className="btn btn--sm" onClick={() => act(r, "snooze")}>Нагадати пізніше</button>
                <button className="btn btn--sm btn--ghost" onClick={() => act(r, "reject")}>Відхилити</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
