import { useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../api/client";
import type { CheckIn } from "../api/types";
import { useAuth } from "../auth";
import AuthImage from "../components/AuthImage";
import { ErrorText, Field, Loading, PageHead, Score, fmtDate, fmtNum, useLoad } from "../components/ui";

const ANGLES: [CheckIn["photos"][number]["angle"], string, string][] = [
  ["BACK", "Ззаду", "Волосся розчесане, спина рівна"],
  ["SIDE", "Збоку", "Профіль, волосся на плечі"],
  ["ENDS", "Кінчики", "Крупний план кінців"],
];
const SCORE_NAMES: [string, string][] = [
  ["density", "Густота"],
  ["split_ends", "Кінчики"],
  ["shine", "Блиск"],
  ["smoothness", "Гладкість"],
];

/** Ф5 «Чекін» (процес 4, рис. 6.4): фото трьох ракурсів, оцінка ШІ, ручний вимір, «до / після». */
export default function CheckInPage() {
  const { me } = useAuth();
  const list = useLoad(() => get<CheckIn[]>("/checkins"));
  const [ci, setCi] = useState<CheckIn | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [length, setLength] = useState("");

  const open = ci ?? list.data?.find((c) => c.status !== "DONE") ?? null;
  const done = list.data?.filter((c) => c.status === "DONE") ?? [];
  const prev = done[0];

  async function run<T>(label: string, fn: () => Promise<T>) {
    setBusy(label);
    setErr(null);
    try {
      return await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function upload(angle: string, file: File) {
    if (!open) return;
    const fd = new FormData();
    fd.append("angle", angle);
    fd.append("file", file);
    const r = await run("upload", () => post<CheckIn>(`/checkins/${open.id}/photos`, fd));
    if (r) setCi(r);
  }

  if (list.loading && !list.data) return <Loading />;

  return (
    <div>
      <PageHead eyebrow="Процес 4" title="Чекін" accent="прогресу" />
      {!open && (
        <div className="card card--cream spread">
          <div>
            <h3>Новий чекін</h3>
            <p className="muted small" style={{ margin: "6px 0 0" }}>
              Три фото і вимір довжини оновлять прогноз. Рекомендовано кожні 14 днів
              {prev ? `; останній – ${fmtDate(prev.completed_at)}` : ""}.
            </p>
          </div>
          <button className="btn btn--dark" onClick={async () => { const r = await run("start", () => post<CheckIn>("/checkins")); if (r) setCi(r); }}>
            Почати
          </button>
        </div>
      )}

      {open && (
        <div className="stack">
          <div className="card">
            <div className="eyebrow">Крок 1 · Фото ракурсів</div>
            <p className="muted small">Денне світло, без спалаху, однакова відстань. Розмите або темне фото система попросить перезняти.</p>
            <div className="grid grid-3">
              {ANGLES.map(([a, label, hint]) => {
                const ph = open.photos.find((p) => p.angle === a);
                return (
                  <label key={a} className="stack" style={{ cursor: "pointer" }}>
                    <div className="photo-slot">
                      {ph ? <AuthImage path={`/checkins/${open.id}/photos/${ph.id}`} alt={label} /> : <span className="muted small">+ {label}</span>}
                    </div>
                    <div className="small">
                      <b style={{ fontWeight: 500 }}>{label}</b> <span className="muted">· {hint}</span>
                    </div>
                    <input type="file" accept="image/jpeg,image/png" capture="environment" hidden onChange={(e) => e.target.files?.[0] && upload(a, e.target.files[0])} />
                  </label>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="eyebrow">Крок 2 · Оцінка стану волосся</div>
            {!me?.ai_consent ? (
              <p className="muted small">
                Оцінка ШІ вимкнена. Увімкнути можна в <Link to="/account">налаштуваннях акаунта</Link>, або введіть дані вручну нижче.
              </p>
            ) : open.ai_result ? (
              <div className="grid grid-4" style={{ marginTop: 12 }}>
                {SCORE_NAMES.map(([k, l]) => (
                  <div key={k}>
                    <div className="small muted">{l}</div>
                    <Score value={(open.ai_result as unknown as Record<string, number>)[k]} />
                  </div>
                ))}
                {open.ai_result.comment && <p className="small muted" style={{ gridColumn: "1 / -1" }}>{open.ai_result.comment}</p>}
              </div>
            ) : (
              <div className="row" style={{ marginTop: 12 }}>
                <button className="btn" disabled={!open.photos.length || busy === "ai"} onClick={async () => { const r = await run("ai", () => post<CheckIn>(`/checkins/${open.id}/analyze`)); if (r) setCi(r); }}>
                  {busy === "ai" ? "Аналізуємо…" : open.ai_attempts ? `Повторити (спроба ${open.ai_attempts + 1} з 3)` : "Оцінити фото"}
                </button>
                {open.status === "AWAITING_MANUAL" && <span className="tag tag--warn">ШІ недоступний – введіть вимір вручну</span>}
              </div>
            )}
          </div>

          <div className="card card--cream">
            <div className="eyebrow">Крок 3 · Вимір довжини</div>
            <div className="row" style={{ alignItems: "flex-end", marginTop: 12 }}>
              <Field label="Довжина, см (від маківки до кінчиків)">
                <input className="input" type="number" step="0.1" value={length} onChange={(e) => setLength(e.target.value)} />
              </Field>
              <button
                className="btn btn--dark"
                disabled={!length || busy === "save"}
                onClick={async () => {
                  const r = await run("save", () => post<CheckIn>(`/checkins/${open.id}/measurement`, { length_cm: Number(length) }));
                  if (r) {
                    setCi(null);
                    setLength("");
                    await list.reload();
                  }
                }}
              >
                Зберегти чекін
              </button>
            </div>
            {prev?.measurement && <p className="muted small">Попередній вимір: {fmtNum(prev.measurement.length_cm)} см ({fmtDate(prev.measurement.measured_on)})</p>}
          </div>
          <ErrorText>{err}</ErrorText>
        </div>
      )}

      {done.length > 0 && (
        <div className="card" style={{ marginTop: 24 }}>
          <div className="spread">
            <h3>Історія чекінів</h3>
            <Link to="/forecast" className="small">Прогноз</Link>
          </div>
          {done.length >= 2 && done[0].photos[0] && done[1].photos[0] && (
            <div className="grid grid-2" style={{ margin: "16px 0" }}>
              {[done[1], done[0]].map((c, k) => (
                <div key={c.id}>
                  <div className="photo-slot" style={{ aspectRatio: "4 / 3" }}>
                    <AuthImage path={`/checkins/${c.id}/photos/${c.photos[0].id}`} alt={k ? "після" : "до"} />
                  </div>
                  <div className="small muted">{k ? "Після" : "До"} · {fmtDate(c.completed_at)} · {fmtNum(c.measurement?.length_cm)} см</div>
                </div>
              ))}
            </div>
          )}
          {done.map((c) => (
            <div key={c.id} className="spread small" style={{ padding: "10px 0", borderTop: "1px solid rgba(200,182,166,.35)" }}>
              <span>{fmtDate(c.measurement?.measured_on ?? c.completed_at)}</span>
              <span>{fmtNum(c.measurement?.length_cm)} см</span>
              <span className="row">
                <Score value={c.measurement?.split_ends_score} />
                <span className="muted">{c.measurement?.source === "AI_ASSISTED" ? "з оцінкою ШІ" : "вручну"}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
