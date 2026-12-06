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
  const incidents = useLoad(() => get<{ id: string; body: string; created_at: string }[]>("/admin/incidents"));
  const s = stats.data;
  return (
    <div className="stack">
      <PageHead eyebrow="Адміністрування" title="Панель" accent="ательє" />
      {s && (
        <div className="grid grid-4">
          <Stat dark label="Активні користувачі" value={s.users_active} hint={`очікують підтвердження: ${s.users_pending}`} />
          <Stat label="Активні плани" value={s.active_plans} />
          <Stat label="Чекіни" value={s.check_ins} hint={`прогнозів: ${s.forecasts}`} />
          <Stat label="Збої ШІ (N-08)" value={s.ai_failures} />
        </div>
      )}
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
