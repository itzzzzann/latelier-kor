import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { get, post } from "../api/client";
import type { CheckIn } from "../api/types";
import { useAuth } from "../auth";
import AuthImage from "../components/AuthImage";
import { Confetti, Empty, Icon, toZone, useToast, zoneOf } from "../components/kit";
import Camera from "../components/Camera";
import MeasureTool, { type Calibration } from "../components/MeasureTool";
import { Field, Loading, fmtNum, useLoad } from "../components/ui";

type Angle = CheckIn["photos"][number]["angle"];
const ANGLES: [Angle, string, string, string][] = [
  ["BACK", "Ззаду", "Волосся розчесане, лежить на спині. Для виміру за фото тримай картку біля волосся.", "M50 18a14 16 0 100 32 14 16 0 100-32M22 96c2-20 12-30 28-30s26 10 28 30M40 50c-4 20-2 34 0 44M60 50c4 20 2 34 0 44M50 50v46"],
  ["SIDE", "Збоку", "Профіль, волосся спадає на плече.", "M46 18a14 16 0 100 32 12 16 0 100-32M30 96c2-18 8-28 20-30M56 46c8 14 10 30 6 48"],
  ["ENDS", "Кінчики", "Крупним планом, на світлому тлі.", "M30 10c4 30-2 50 4 84M50 10c-4 30 4 50 0 84M70 10c4 30-6 50-2 84"],
];
const SCORES: [string, string][] = [
  ["density", "Густота"], ["split_ends", "Кінчики"], ["shine", "Блиск"], ["smoothness", "Гладкість"],
  ["frizz", "Без пушистості"], ["oiliness", "Свіжість коренів"],
];

/** Чекін у 4 кроки: фото, оцінка, довжина, результат. */
export default function CheckInPage() {
  const { me } = useAuth();
  const { id } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const list = useLoad(() => get<CheckIn[]>("/checkins"));
  const [ci, setCi] = useState<CheckIn | null>(null);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<"tape" | "photo">("tape");
  const [length, setLength] = useState("");
  const [calib, setCalib] = useState<{ c: Calibration | null; cm: number | null }>({ c: null, cm: null });
  const [result, setResult] = useState<{ cur: CheckIn; prev: number | null } | null>(null);
  const [party, setParty] = useState(0);
  const [cam, setCam] = useState<Angle | null>(null);

  const done = list.data?.filter((c) => c.status === "DONE") ?? [];
  const draft = list.data?.find((c) => (id ? c.id === id : c.status !== "DONE")) ?? null;
  const open = ci ?? (draft && draft.status !== "DONE" ? draft : null);
  const prevLen = done[0]?.measurement?.length_cm ?? null;

  useEffect(() => {
    if (open && step === 0 && open.photos.length && open.ai_result) setStep(2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id]);

  async function run<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(label);
    try {
      return await fn();
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function upload(angle: Angle, file: File) {
    if (!open) return;
    const fd = new FormData();
    fd.append("angle", angle);
    fd.append("file", file);
    const r = await run(`up-${angle}`, () => post<CheckIn>(`/checkins/${open.id}/photos`, fd));
    if (r) {
      setCi(r);
      const faces = r.photos.find((p) => p.angle === angle)?.meta?.faces ?? 0;
      toast(faces > 0 ? "Фото підходить. Обличчя розмито для приватності" : "Фото підходить");
    }
  }

  async function save() {
    if (!open) return;
    const body = mode === "photo" && calib.c ? { calibration: calib.c } : { length_cm: Number(length.replace(",", ".")) };
    const r = await run("save", () => post<CheckIn>(`/checkins/${open.id}/measurement`, body));
    if (r) {
      setResult({ cur: r, prev: prevLen });
      setStep(3);
      setParty((p) => p + 1);
      setCi(null);
      void list.reload();
    }
  }

  if (list.loading && !list.data) return <Loading />;

  if (step === 3 && result) {
    const cur = result.cur.measurement?.length_cm ?? null;
    const diff = cur != null && result.prev != null ? cur - result.prev : null;
    const z = zoneOf(cur);
    const crossed = z && result.prev != null && zoneOf(result.prev) !== z;
    return (
      <div className="panel celebrate" style={{ maxWidth: 560, margin: "24px auto" }}>
        <Confetti run={party} />
        <div className="cat" style={{ margin: "0 auto 16px", width: 64, height: 64, fontSize: 32 }}>{crossed ? "🎉" : "🌱"}</div>
        <h2>{crossed ? `Тепер ${toZone(z!)}!` : "Чекін збережено"}</h2>
        <div className="big-left" style={{ margin: "18px 0 6px" }}>{fmtNum(cur)}<span style={{ fontSize: "0.4em" }}> см</span></div>
        {diff != null && (
          <p className="muted">
            {diff > 0 ? `Плюс ${fmtNum(diff)} см від минулого виміру.` : diff === 0 ? "Як і минулого разу. Ріст помітний на дистанції в кілька тижнів." : `На ${fmtNum(-diff)} см менше, ніж минулого разу. Якщо була стрижка – запиши її, прогноз це врахує.`}
          </p>
        )}
        {diff == null && <p className="muted">Перший вимір є. Ще один через два тижні – і з’явиться прогноз.</p>}
        <div className="row" style={{ justifyContent: "center", marginTop: 24 }}>
          <Link to="/progress" className="btn btn--primary">Подивитися прогрес</Link>
          <Link to="/today" className="btn btn--ghost">На головну</Link>
        </div>
      </div>
    );
  }

  if (!open) {
    const last = done[0]?.completed_at ? Math.floor((Date.now() - +new Date(done[0].completed_at)) / 864e5) : null;
    return (
      <div className="panel" style={{ maxWidth: 620, margin: "24px auto" }}>
        <Empty
          icon="📸"
          title="Новий чекін"
          text={`Три фото і вимір довжини, кілька хвилин. Найкраще – раз на два тижні${last != null ? `; останній був ${last === 0 ? "сьогодні" : `${last} дн. тому`}` : ""}.`}
        >
          <button className="btn btn--primary" disabled={busy === "start"} onClick={async () => { const r = await run("start", () => post<CheckIn>("/checkins")); if (r) { setCi(r); setStep(0); } }}>
            <Icon name="camera" size={18} /> Почати
          </button>
        </Empty>
      </div>
    );
  }

  const back = open.photos.find((p) => p.angle === "BACK") ?? open.photos[0];
  const lengthOk = mode === "tape" ? Number(length.replace(",", ".")) > 0 : calib.cm != null;

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <div className="spread">
        <h2>{["Фото", "Оцінка фото", "Довжина"][step]}</h2>
        <button className="btn btn--ghost btn--sm" onClick={() => nav("/progress")}>Продовжити пізніше</button>
      </div>
      <div className="wizard-steps" aria-label={`Крок ${step + 1} з 3`}>{[0, 1, 2].map((i) => <i key={i} className={i <= step ? "on" : ""} />)}</div>

      {step === 0 && (
        <div className="stack">
          <p className="muted">Денне світло біля вікна, без спалаху, щоразу з тієї ж відстані. Розмите чи темне фото система попросить перезняти.</p>
          <div className="grid grid-3">
            {ANGLES.map(([a, label, hint, guide]) => {
              const ph = open.photos.find((p) => p.angle === a);
              return (
                <div key={a}>
                  <div className="photo-slot" role="button" tabIndex={0} onClick={() => setCam(a)} onKeyDown={(e) => e.key === "Enter" && setCam(a)}>
                    {ph ? <AuthImage path={`/checkins/${open.id}/photos/${ph.id}`} alt={label} /> : (
                      <svg className="photo-slot__guide" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d={guide} /></svg>
                    )}
                    {ph && <span className="photo-slot__ok"><Icon name="check" size={16} /></span>}
                    {busy === `up-${a}` && <span className="tag" style={{ position: "absolute", bottom: 12 }}>Перевіряємо…</span>}
                  </div>
                  <div style={{ marginTop: 8 }}><b>{label}</b></div>
                  <div className="muted tiny">{hint}</div>
                  <div className="row" style={{ marginTop: 8 }}>
                    <button className="btn btn--sm" onClick={() => setCam(a)}><Icon name="camera" size={16} /> Зняти</button>
                    <label className="btn btn--sm btn--ghost">
                      З галереї
                      <input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => e.target.files?.[0] && upload(a, e.target.files[0])} />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="row">
            <button className="btn btn--primary" disabled={!open.photos.length} onClick={() => setStep(me?.ai_consent ? 1 : 2)}>Далі</button>
            {!open.photos.length && <button className="btn btn--ghost" onClick={() => setStep(2)}>Без фото, лише вимір</button>}
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="stack">
          {open.ai_result ? (
            <div className="panel">
              <div className="grid grid-3">
                {SCORES.filter(([k]) => (open.ai_result as unknown as Record<string, number>)[k] != null).map(([k, l]) => {
                  const v = (open.ai_result as unknown as Record<string, number>)[k];
                  return (
                    <div key={k}>
                      <div className="muted small">{l}</div>
                      <div className="num" style={{ fontSize: 26 }}>{v}<span className="muted" style={{ fontSize: 14 }}> / 5</span></div>
                      <div style={{ height: 6, borderRadius: 3, background: "var(--mist)", marginTop: 6 }}>
                        <div style={{ width: `${v * 20}%`, height: 6, borderRadius: 3, background: "var(--berry)", transition: "width .6s" }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              {open.ai_result.comment && <p className="small" style={{ marginTop: 16 }}>{open.ai_result.comment}</p>}
            </div>
          ) : (
            <div className="panel">
              <p className="muted" style={{ marginBottom: 16 }}>Модель оцінить густоту, кінчики, блиск, гладкість, пушистість і жирність та порівняє з минулим чекіном. Довжину вона не міряє і діагнозів не ставить.</p>
              <div className="row">
                <button className="btn btn--primary" disabled={busy === "ai"} onClick={async () => { const r = await run("ai", () => post<CheckIn>(`/checkins/${open.id}/analyze`)); if (r) setCi(r); }}>
                  <Icon name="spark" size={18} /> {busy === "ai" ? "Дивимося на фото…" : open.ai_attempts ? `Спробувати ще раз (${open.ai_attempts + 1} з 3)` : "Оцінити фото"}
                </button>
                {open.status === "AWAITING_MANUAL" && <span className="tag tag--warn">Сервіс оцінки зараз недоступний</span>}
              </div>
            </div>
          )}
          <div className="row">
            <button className="btn" onClick={() => setStep(0)}>Назад</button>
            <button className="btn btn--primary" onClick={() => setStep(2)}>{open.ai_result ? "Далі" : "Пропустити"}</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="stack">
          <div className="tabs" role="tablist">
            <button className={mode === "tape" ? "on" : ""} onClick={() => setMode("tape")}>Сантиметровою стрічкою</button>
            <button className={mode === "photo" ? "on" : ""} disabled={!back} onClick={() => setMode("photo")} title={back ? "" : "Потрібне фото ззаду"}>За фото з карткою</button>
          </div>
          {mode === "tape" ? (
            <div className="panel stack">
              <p className="muted small">Розчеши сухе волосся, нахили голову вперед і виміряй від маківки до кінчиків найдовшого пасма. Щоразу однаково.</p>
              <Field label="Довжина, см">
                <input className="input" inputMode="decimal" style={{ maxWidth: 200, fontSize: 22 }} value={length} onChange={(e) => setLength(e.target.value)} placeholder={prevLen ? fmtNum(prevLen) : "напр., 38,5"} />
              </Field>
              {prevLen != null && <p className="muted tiny">Минулого разу: {fmtNum(prevLen)} см</p>}
            </div>
          ) : (
            back && (
              <div className="panel">
                <p className="muted small" style={{ marginBottom: 12 }}>
                  На фото ззаду має бути видно банківську картку (або будь-яку картку стандартного розміру) поруч із волоссям. Її ширина 8,56 см – за нею рахуємо масштаб.
                </p>
                <MeasureTool path={`/checkins/${open.id}/photos/${back.id}`} photoId={back.id} onChange={(c, cm) => setCalib({ c, cm })} />
              </div>
            )
          )}
          <div className="row">
            <button className="btn" onClick={() => setStep(me?.ai_consent && open.photos.length ? 1 : 0)}>Назад</button>
            <button className="btn btn--primary" disabled={!lengthOk || busy === "save"} onClick={save}>Зберегти чекін</button>
          </div>
        </div>
      )}
      {cam && (
        <Camera
          angle={cam}
          open={!!cam}
          onClose={() => setCam(null)}
          onShot={(f) => { const a = cam; setCam(null); void upload(a, f); }}
        />
      )}
    </div>
  );
}
