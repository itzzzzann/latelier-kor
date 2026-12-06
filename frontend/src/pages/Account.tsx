import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { del, get, openPdf, patch } from "../api/client";
import type { Me, Profile } from "../api/types";
import { useAuth } from "../auth";
import { ErrorText, Field, PageHead, fmtDate, fmtNum, useLoad } from "../components/ui";

/** Акаунт: налаштування сповіщень і приватності (FR-23, NFR-13), друковані форми, видалення (BR-13). */
export default function Account() {
  const { me, reload, signOut } = useAuth();
  const profile = useLoad(() => get<Profile | null>("/profile"));
  const nav = useNavigate();
  const [name, setName] = useState(me?.display_name ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!me) return null;

  async function save(body: Partial<Me> & { ai_consent?: boolean }) {
    setErr(null);
    try {
      await patch("/me", body);
      await reload();
      setMsg("Збережено");
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  async function exportData() {
    const data = await get<unknown>("/me/export");
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "latelier-kor-data.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  const p = profile.data;
  return (
    <div className="stack">
      <PageHead eyebrow="Налаштування" title="Акаунт" accent="і приватність" />
      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <div className="card stack">
          <h3>Профіль</h3>
          <Field label="Ім’я">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== me.display_name && save({ display_name: name })} />
          </Field>
          <div className="small muted">E-mail: {me.email} · з {fmtDate(me.created_at)}</div>
          {p && (
            <div className="small">
              Волосся {p.hair_type}, пористість {({ LOW: "низька", MEDIUM: "середня", HIGH: "висока" } as Record<string, string>)[p.porosity]}; довжина на старті {fmtNum(p.base_length_cm)} см;
              ціль {fmtNum(p.goal?.target_length_cm)} см{p.goal?.target_date ? ` до ${fmtDate(p.goal.target_date)}` : ""}.{" "}
              <Link to="/onboarding">Змінити профіль і ціль</Link>
            </div>
          )}
        </div>

        <div className="card stack">
          <h3>Сповіщення</h3>
          {(["PUSH", "EMAIL"] as const).map((ch) => (
            <label key={ch} className="check">
              <input
                type="checkbox"
                checked={me.notify_channels.includes(ch)}
                onChange={(e) => save({ notify_channels: e.target.checked ? [...me.notify_channels, ch] : me.notify_channels.filter((c) => c !== ch) })}
              />
              {ch === "PUSH" ? "Push і стрічка в застосунку (нагадування, чекіни)" : "E-mail (план, відхилення, тижневий підсумок)"}
            </label>
          ))}
          <h3>Приватність</h3>
          <label className="check">
            <input type="checkbox" checked={me.ai_consent} onChange={(e) => save({ ai_consent: e.target.checked })} />
            Дозволити оцінку фото ШІ-сервісом
          </label>
          <button className="btn btn--sm" onClick={exportData}>Експортувати мої дані (JSON)</button>
        </div>

        <div className="card card--cream stack">
          <h3>Друковані форми</h3>
          <div className="row">
            <button className="btn btn--sm" onClick={() => openPdf("/reports/progress.pdf")}>П1 · Звіт про прогрес</button>
            <button className="btn btn--sm" onClick={() => openPdf("/reports/weekly-plan.pdf")}>П2 · Тижневий план</button>
          </div>
        </div>

        <div className="card stack">
          <h3>Видалення акаунта</h3>
          <p className="muted small" style={{ margin: 0 }}>Буде видалено профіль, план, щоденник, чекіни з фото, прогнози й поради. Дію не можна скасувати.</p>
          <button
            className="btn btn--danger btn--sm"
            onClick={async () => {
              if (!window.confirm("Видалити акаунт і всі дані назавжди?")) return;
              await del("/me");
              await signOut();
              nav("/");
            }}
          >
            Видалити акаунт
          </button>
        </div>
      </div>
      {msg && <p className="muted small">{msg}</p>}
      <ErrorText>{err}</ErrorText>
    </div>
  );
}
