import { useState } from "react";
import { get, post } from "../api/client";
import type { Procedure } from "../api/types";
import { Loading, PageHead, Stat, fmtDate, useLoad } from "../components/ui";

interface AdminUser {
  account_id: string;
  email: string;
  display_name: string | null;
  role: string;
  status: string;
  created_at: string;
  last_login_at: string | null;
  has_active_plan: boolean;
  check_ins: number;
}

/** Адмін-панель (FR-24–FR-26). */
export default function Admin() {
  const [q, setQ] = useState("");
  const stats = useLoad(() => get<Record<string, number>>("/admin/stats"));
  const users = useLoad(() => get<AdminUser[]>(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ""}`), [q]);
  const procs = useLoad(() => get<Procedure[]>("/admin/procedures"));
  const sus = useLoad(() => get<{ n: number; mean: number | null; ci95: number | null; items: string[]; per_item: number[]; comments: { score: number; comment: string; created_at: string }[] }>("/admin/sus"));
  const rules = useLoad(() => get<{ code: string; accepted: number; rejected: number; acceptance: number; penalty: number }[]>("/admin/rules"));
  const incidents = useLoad(() => get<{ id: string; body: string; created_at: string }[]>("/admin/incidents"));
  const s = stats.data;
  return (
    <div className="stack">
      <PageHead title="Адміністрування" />
      {s && (
        <div className="grid grid-4">
          <Stat dark label="Активні користувачі" value={s.users_active} hint={`очікують підтвердження: ${s.users_pending}`} />
          <Stat label="Активні плани" value={s.active_plans} />
          <Stat label="Чекіни" value={s.check_ins} hint={`прогнозів: ${s.forecasts}`} />
          <Stat label="Збої оцінки фото" value={s.ai_failures} />
        </div>
      )}
      <div className="card">
        <div className="spread">
          <h3>Зручність (SUS)</h3>
          {sus.data?.mean != null && (
            <span className="num" style={{ fontSize: 26 }}>
              {sus.data.mean}
              <span className="muted small"> / 100{sus.data.ci95 ? ` ± ${sus.data.ci95}` : ""}, відповідей: {sus.data.n}</span>
            </span>
          )}
        </div>
        {sus.data && sus.data.n === 0 && <p className="muted small">Відповідей ще немає. Користувачі проходять анкету в профілі.</p>}
        {sus.data && sus.data.n > 0 && (
          <div className="list" style={{ marginTop: 8 }}>
            {sus.data.items.map((t, i) => (
              <div key={i} className="spread small" style={{ flexWrap: "nowrap" }}>
                <span style={{ flex: 1 }}>{t}</span>
                <span style={{ width: 120, height: 8, borderRadius: 4, background: "var(--mist)", flex: "none" }}>
                  <span style={{ display: "block", height: 8, borderRadius: 4, width: `${((sus.data!.per_item[i] - 1) / 4) * 100}%`, background: i % 2 ? "var(--lilac-deep)" : "var(--berry)" }} />
                </span>
                <span className="num" style={{ width: 36, textAlign: "right" }}>{sus.data!.per_item[i]}</span>
              </div>
            ))}
            {sus.data.comments.slice(0, 8).map((c, i) => (
              <div key={`c${i}`} className="small"><span className="tag">{c.score}</span> {c.comment}</div>
            ))}
          </div>
        )}
        <p className="muted tiny" style={{ marginTop: 8 }}>Непарні твердження позитивні (вище – краще), парні негативні (нижче – краще).</p>
      </div>
      <div className="card">
        <div className="spread">
          <h3>Користувачі</h3>
          <input className="input" placeholder="Пошук за e-mail" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 260 }} />
        </div>
        {users.loading && <Loading />}
        <table className="week">
          <thead>
            <tr><th>E-mail</th><th>Статус</th><th>План</th><th>Чекіни</th><th>Останній вхід</th><th /></tr>
          </thead>
          <tbody>
            {users.data?.map((u) => (
              <tr key={u.account_id}>
                <td>{u.email}{u.role === "ADMIN" && <span className="tag" style={{ marginLeft: 6 }}>admin</span>}</td>
                <td className="small">{u.status}</td>
                <td>{u.has_active_plan ? <span className="dot" /> : ""}</td>
                <td>{u.check_ins}</td>
                <td className="small">{fmtDate(u.last_login_at)}</td>
                <td>
                  {u.role !== "ADMIN" && u.status !== "PENDING" && (
                    <button className="link small" onClick={async () => { await post(`/admin/users/${u.account_id}/status`, { blocked: u.status !== "BLOCKED" }); await users.reload(); }}>
                      {u.status === "BLOCKED" ? "Розблокувати" : "Заблокувати"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h3>Як користувачі реагують на поради</h3>
        <p className="muted small" style={{ margin: "4px 0 10px" }}>
          Частка прийнятих оцінюється з апріорі Beta(1, 1). Що частіше пораду відхиляють, то нижче вона в черзі (штраф до +2 до пріоритету); медичні поради не штрафуються.
        </p>
        {rules.data?.length === 0 && <p className="muted small">Відгуків ще немає.</p>}
        {rules.data && rules.data.length > 0 && (
          <table className="week">
            <thead><tr><th>Правило</th><th>Прийнято</th><th>Відхилено</th><th>Частка прийнятих</th><th>Штраф</th></tr></thead>
            <tbody>
              {rules.data.map((r) => (
                <tr key={r.code}><td>{r.code}</td><td>{r.accepted}</td><td>{r.rejected}</td><td>{Math.round(r.acceptance * 100)} %</td><td>+{r.penalty}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <div className="card">
          <h3>Довідник процедур</h3>
          {procs.data?.map((p) => (
            <div key={p.id} className="spread small" style={{ padding: "8px 0", borderTop: "1px solid rgba(200,182,166,.35)" }}>
              <span>{p.name}</span>
              <span className="muted">{p.code} · {p.default_recurrence}{p.min_interval_days ? ` · ≥${p.min_interval_days} дн.` : ""}</span>
            </div>
          ))}
        </div>
        <div className="card">
          <h3>Журнал збоїв ШІ-сервісу</h3>
          {incidents.data?.length === 0 && <p className="muted small">Збоїв не зафіксовано.</p>}
          {incidents.data?.map((i) => (
            <div key={i.id} className="small" style={{ padding: "8px 0", borderTop: "1px solid rgba(200,182,166,.35)" }}>
              <span className="muted">{fmtDate(i.created_at)}</span> · {i.body}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
