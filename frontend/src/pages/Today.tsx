import { useState } from "react";
import { Link } from "react-router-dom";
import { get, post, put } from "../api/client";
import type { Forecast, Profile, Recommendation, Today as TodayT } from "../api/types";
import { useAuth } from "../auth";
import ForecastChart from "../components/ForecastChart";
import { ErrorText, Loading, Stat, fmtDate, fmtNum, pct, useLoad } from "../components/ui";

/** Ф4 «Сьогодні» – головна сторінка (рис. 6.3, б): де я зараз, що зробити сьогодні, чи все за планом. */
export default function Today() {
  const { me } = useAuth();
  const today = useLoad(() => get<TodayT>("/today"));
  const extra = useLoad(() =>
    Promise.all([get<Profile | null>("/profile"), get<Forecast>("/forecast"), get<Recommendation[]>("/recommendations")]),
  );
  const [note, setNote] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (today.loading && !today.data) return <Loading />;
  const t = today.data;
  const profile = extra.data?.[0] ?? null;
  const fc = extra.data?.[1] ?? null;
  const recs = extra.data?.[2] ?? [];
  const current = fc?.last_length_cm ?? profile?.base_length_cm ?? null;
  const target = profile?.goal?.target_length_cm ?? null;
  const left = current && target ? Math.max(0, target - current) : null;

  async function toggle(id: string, done: boolean, heat?: boolean | null) {
    try {
      today.setData(await post<TodayT>("/today/check", { plan_item_id: id, done, heat_protection_used: heat ?? null }));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div className="stack">
      <div className="spread">
        <div>
          <div className="eyebrow">{new Date().toLocaleDateString("uk-UA", { weekday: "long", day: "numeric", month: "long" })}</div>
          <h2 style={{ marginTop: 8 }}>
            Привіт, {me?.display_name || "красуне"}.{" "}
            {left !== null && (
              <span className="accent">{left > 0 ? `До цілі – ${fmtNum(left)} см` : "Ціль досягнута!"}</span>
            )}
          </h2>
        </div>
        <Link to="/checkin" className="btn btn--sm">Новий чекін</Link>
      </div>

      {current !== null && target !== null && profile && (
        <div className="card card--cream">
          <div className="spread small muted">
            <span>{fmtNum(profile.goal?.start_length_cm ?? profile.base_length_cm)} см</span>
            <span>{fmtNum(target)} см</span>
          </div>
          <div style={{ height: 6, background: "var(--white)", borderRadius: 3, marginTop: 8 }}>
            <div
              style={{
                height: 6,
                borderRadius: 3,
                background: "var(--chocolate-deep)",
                width: `${Math.min(100, Math.max(3, ((current - (profile.goal?.start_length_cm ?? profile.base_length_cm)) / (target - (profile.goal?.start_length_cm ?? profile.base_length_cm))) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}

      <div className="grid grid-2">
        <div className="card">
          <div className="spread">
            <h3>Кроки на сьогодні</h3>
            <span className="muted small">{t ? `${t.done_count} з ${t.planned_count}` : ""}</span>
          </div>
          <ErrorText>{err || today.error}</ErrorText>
          {t && t.items.length === 0 && <p className="muted">Сьогодні процедур немає – відпочинок для волосся.</p>}
          {t?.items.map(({ item, done, heat_protection_used }) => (
            <div key={item.id} className="row" style={{ padding: "12px 0", borderTop: "1px solid rgba(200,182,166,.35)" }}>
              <button className={`tick ${done ? "on" : ""}`} aria-label="Відмітити" onClick={() => toggle(item.id, !done, heat_protection_used)}>
                {done ? "✓" : ""}
              </button>
              <div style={{ flex: 1 }}>
                <div style={done ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{item.procedure_name}</div>
                <div className="muted small">
                  {item.preferred_time?.slice(0, 5) ?? "будь-коли"}
                  {item.product ? ` · ${item.product}` : ""}
                </div>
                {item.is_heat && done && (
                  <label className="check small" style={{ marginTop: 6 }}>
                    <input type="checkbox" checked={!!heat_protection_used} onChange={(e) => toggle(item.id, true, e.target.checked)} />
                    Використано термозахист
                  </label>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="stack" style={{ marginTop: 0 }}>
          <div className="grid grid-2">
            <Stat label="Регулярність, 14 днів" value={pct(t?.regularity_14d)} hint="частка виконаних кроків" />
            <Stat
              dark
              label="Дата цілі"
              value={fc?.goal_date ? fmtDate(fc.goal_date) : "—"}
              hint={fc?.status === "READY" ? `${fmtNum(fc.velocity_cm_month, 2)} см/міс` : "після 2 чекінів"}
            />
          </div>
          <div className="card">
            <h3>Як ви сьогодні?</h3>
            <div className="choice" style={{ margin: "12px 0" }}>
              {[1, 2, 3, 4, 5].map((r) => (
                <button
                  key={r}
                  className={t?.rating === r ? "on" : ""}
                  onClick={async () => today.setData(await put<TodayT>("/today/note", { note: note ?? t?.note ?? null, rating: r }))}
                >
                  {["😣", "😕", "🙂", "😊", "🤩"][r - 1]}
                </button>
              ))}
            </div>
            <textarea
              className="input"
              placeholder="Нотатка дня: засіб, відчуття, зміни…"
              value={note ?? t?.note ?? ""}
              onChange={(e) => setNote(e.target.value)}
              onBlur={async () => note !== null && today.setData(await put<TodayT>("/today/note", { note, rating: t?.rating ?? null }))}
            />
          </div>
        </div>
      </div>

      {fc?.status === "READY" && (
        <div className="card">
          <div className="spread">
            <h3>Прогноз довжини</h3>
            <Link to="/forecast" className="small">Детальніше</Link>
          </div>
          <ForecastChart f={fc} height={220} />
        </div>
      )}

      {recs.length > 0 && (
        <div className="card card--cream">
          <div className="eyebrow">Порада дня · {recs[0].rule_code}</div>
          <h3 style={{ margin: "8px 0" }}>{recs[0].title}</h3>
          <p className="muted small" style={{ margin: 0 }}>{recs[0].explanation}</p>
          <Link to="/advice" className="btn btn--sm" style={{ marginTop: 12 }}>Усі поради</Link>
        </div>
      )}
    </div>
  );
}
