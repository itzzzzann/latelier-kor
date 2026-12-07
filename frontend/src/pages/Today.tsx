import { useState } from "react";
import { Link } from "react-router-dom";
import { get, post, put } from "../api/client";
import type { DiaryDay, Forecast, HealthIndex, PlanItem, Profile, Recommendation, Today as TodayT } from "../api/types";
import { useAuth } from "../auth";
import AdviceCard from "../components/AdviceCard";
import { Confetti, Icon, Modal, Rings, Strand, catIcon, nextZone, toZone, useToast } from "../components/kit";
import { Field, Loading, fmtNum, useLoad } from "../components/ui";

const MOOD_LABEL = ["погано", "так собі", "нормально", "добре", "чудово"];
const RC = { today: "var(--ring-today)", care: "var(--ring-care)", condition: "var(--ring-condition)" };

/** Останні 7 днів для міні-кілець: частка виконаних кроків за день. */
function lastWeek(diary: DiaryDay[]) {
  const by = new Map(diary.map((d) => [d.day.slice(0, 10), d]));
  return Array.from({ length: 7 }, (_, k) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - k));
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const day = by.get(key);
    const v = day && day.planned_count > 0 ? day.done_count / day.planned_count : null;
    return { key, label: d.toLocaleDateString("uk-UA", { weekday: "short" }).replace(".", ""), v, today: k === 6 };
  });
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Доброї ночі" : h < 12 ? "Доброго ранку" : h < 18 ? "Добрий день" : "Добрий вечір";
}

/** «Сьогодні»: де я зараз, що зробити сьогодні, як почуваюся. */
export default function Today() {
  const { me } = useAuth();
  const toast = useToast();
  const today = useLoad(() => get<TodayT>("/today"));
  const extra = useLoad(() =>
    Promise.all([get<Profile | null>("/profile"), get<Forecast>("/forecast"), get<Recommendation[]>("/recommendations"), get<DiaryDay[]>("/diary"), get<HealthIndex>("/health-index").catch(() => null)]),
  );
  const [heatAsk, setHeatAsk] = useState<PlanItem | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [cutOpen, setCutOpen] = useState(false);
  const [cut, setCut] = useState({ cm: "", note: "" });
  const [party, setParty] = useState(0);
  const [hiOpen, setHiOpen] = useState(false);

  if (today.loading && !today.data) return <Loading />;
  const t = today.data;
  const profile = extra.data?.[0] ?? null;
  const fc = extra.data?.[1] ?? null;
  const recs = extra.data?.[2] ?? [];
  const diary = extra.data?.[3] ?? [];
  const hi = extra.data?.[4] ?? null;
  const current = fc?.last_length_cm ?? profile?.base_length_cm ?? null;
  const target = profile?.goal?.target_length_cm ?? null;
  const left = current != null && target != null ? Math.max(0, target - current) : null;
  const nz = nextZone(current);
  const name = me?.display_name?.split(" ")[0];

  async function toggle(item: PlanItem, done: boolean, heat: boolean | null = null) {
    try {
      const before = t?.done_count ?? 0;
      const r = await post<TodayT>("/today/check", { plan_item_id: item.id, done, heat_protection_used: heat });
      today.setData(r);
      if (done && r.planned_count > 0 && r.done_count === r.planned_count && before < r.planned_count) {
        setParty((p) => p + 1);
        toast(r.streak_days > 1 ? `Синє кільце замкнуто. Серія: ${r.streak_days} дн.` : "Синє кільце замкнуто");
      }
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function saveNote(rating: number | null, text: string | null) {
    try {
      today.setData(await put<TodayT>("/today/note", { note: text, rating }));
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const ringP = t && t.planned_count ? Math.round((t.done_count / t.planned_count) * 100) : 0;
  const care = hi?.parts.care ?? null;
  const cond = hi?.parts.condition ?? null;
  const week = lastWeek(diary);
  const recent = diary.flatMap((d) => d.entries.map((e) => ({ ...e, day: d.day }))).slice(0, 5);

  return (
    <div className="stack">
      <Confetti run={party} />

      <section className="hero-today">
        <div className="panel hero-today__text" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 28 }}>
          <div>
            <p className="muted small">
              {(() => {
                const d = new Date();
                const wd = d.toLocaleDateString("uk-UA", { weekday: "long" });
                return `${wd}, ${d.toLocaleDateString("uk-UA", { day: "numeric", month: "long" })}`;
              })()}
            </p>
            <h1 style={{ marginTop: 8 }}>{greeting()}{name ? `, ${name}` : ""}</h1>
          </div>
          {left != null && left > 0 ? (
            <div>
              <div className="big-left">{fmtNum(left)}<span style={{ fontSize: "0.3em", marginLeft: 6, letterSpacing: 0 }}>см</span></div>
              <p className="muted" style={{ marginTop: 10, maxWidth: "38ch" }}>
                до цілі в {fmtNum(target, 0)} см.
                {nz && current != null && nz[0] - current < left ? ` Ще ${fmtNum(Math.max(0.1, nz[0] - current))} см – і буде ${toZone(nz[1])}.` : ""}
              </p>
            </div>
          ) : left === 0 ? (
            <div>
              <div className="big-left">ціль</div>
              <p style={{ marginTop: 10 }}>Досягнута. Нову можна поставити в профілі.</p>
            </div>
          ) : null}
          <div className="row">
            {t && t.streak_days > 0 && <span className="chip-streak">{t.streak_days} {t.streak_days === 1 ? "день" : t.streak_days < 5 ? "дні" : "днів"} поспіль</span>}
            {fc?.goal_date && <span className="tag">прогноз: {new Date(fc.goal_date).toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric" })}</span>}
          </div>
        </div>
        <div className="panel" data-tour="rings" style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div className="rings-panel">
            <div style={{ width: "100%", maxWidth: 200 }}>
              <Rings
                rings={[
                  { key: "today", label: "Кроки сьогодні", value: t && t.planned_count ? t.done_count / t.planned_count : null, color: RC.today },
                  { key: "care", label: "Регулярність", value: care != null ? care / 100 : null, color: RC.care },
                  { key: "condition", label: "Стан волосся", value: cond != null ? cond / 100 : null, color: RC.condition },
                ]}
              />
            </div>
            <div className="ring-legend">
              <div className="ring-legend__row">
                <i style={{ background: RC.today }} />
                <div><div className="small">Кроки сьогодні</div></div>
                <div className="ring-legend__value">{t?.planned_count ? <>{t.done_count}<small>/{t.planned_count}</small></> : <small>вихідний</small>}</div>
              </div>
              <div className="ring-legend__row">
                <i style={{ background: RC.care }} />
                <div><div className="small">Регулярність</div><div className="muted tiny">за 14 днів</div></div>
                <div className="ring-legend__value">{care ?? "—"}<small>%</small></div>
              </div>
              <div className="ring-legend__row">
                <i style={{ background: RC.condition }} />
                <div><div className="small">Стан волосся</div><div className="muted tiny">за останнім фото</div></div>
                <div className="ring-legend__value">{cond ?? "—"}<small>/100</small></div>
              </div>
              {hi?.score != null && (
                <p className="muted small">Індекс стану {hi.score}, {hi.label}. <button className="link small" onClick={() => setHiOpen(true)}>З чого складається</button></p>
              )}
            </div>
          </div>
          <div className="week-rings" aria-label="Кроки за останні 7 днів">
            {week.map((d) => (
              <div key={d.key} className={d.today ? "is-today" : ""}>
                <Rings size={40} stroke={6} rings={[{ key: "d", label: d.label, value: d.v, color: RC.today }]} animate={false} />
                <span>{d.label}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="grid grid-2" style={{ alignItems: "start" }}>
        <div className="panel" data-tour="steps">
          <div className="spread" style={{ marginBottom: 8 }}>
            <div>
              <h3>Кроки на сьогодні</h3>
              <p className="muted small">{t?.planned_count ? `${t.done_count} з ${t.planned_count} зроблено` : "Сьогодні вихідний для волосся"}</p>
            </div>
            {t && t.planned_count > 0 && (
              <div style={{ width: 52 }} title={`${ringP}%`}>
                <Rings size={52} stroke={7} rings={[{ key: "today", label: "Кроки сьогодні", value: t.done_count / t.planned_count, color: RC.today }]} animate={false} />
              </div>
            )}
          </div>
          {t && t.items.length === 0 && <p className="muted small">Жодних процедур за планом. Відпочинок теж частина догляду.</p>}
          {t?.items.map(({ item, done, heat_protection_used }) => (
            <div key={item.id} className={`step ${done ? "done" : ""}`}>
              <button
                className={`tick ${done ? "on" : ""}`}
                aria-label={done ? `Скасувати: ${item.procedure_name}` : `Зроблено: ${item.procedure_name}`}
                onClick={() => (!done && item.is_heat ? setHeatAsk(item) : toggle(item, !done, heat_protection_used))}
              >
                {done && <Icon name="check" size={18} />}
              </button>
              <span className="cat" aria-hidden>{catIcon(item.category)}</span>
              <div className="step__body">
                <div className="step__name">{item.procedure_name}</div>
                <div className="muted tiny">
                  {item.preferred_time ? `о ${item.preferred_time.slice(0, 5)}` : "будь-коли"}
                  {item.product ? `, ${item.product}` : ""}
                  {done && item.is_heat ? (heat_protection_used ? ", з термозахистом" : ", без термозахисту") : ""}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="stack">
          {current != null && (
            <div className="panel">
              <div className="spread" style={{ marginBottom: 12 }}>
                <h3>Довжина</h3>
                <Link to="/progress" className="link small">прогноз</Link>
              </div>
              <div style={{ maxWidth: 320 }}><Strand current={current} target={target} height={260} /></div>
            </div>
          )}
          <div className="panel">
            <h3>Як волосся сьогодні?</h3>
            <div className="moods" style={{ margin: "14px 0 10px" }}>
              {MOOD_LABEL.map((m, k) => (
                <button key={m} className={t?.rating === k + 1 ? "on" : ""} aria-pressed={t?.rating === k + 1} onClick={() => saveNote(k + 1, t?.note ?? null)}>
                  {m}
                </button>
              ))}
            </div>
            {t?.note ? (
              <p className="small" style={{ cursor: "pointer" }} onClick={() => { setNote(t.note ?? ""); setNoteOpen(true); }}>«{t.note}»</p>
            ) : (
              <button className="link small" onClick={() => { setNote(""); setNoteOpen(true); }}>Додати нотатку</button>
            )}
          </div>

          {recs[0] && <AdviceCard r={recs[0]} compact onChange={() => void extra.reload()} />}

          <div className="panel">
            <div className="spread">
              <h3>Нещодавно</h3>
              <button className="btn btn--sm" onClick={() => setCutOpen(true)}><Icon name="scissors" size={16} /> Була стрижка</button>
            </div>
            {recent.length === 0 && <p className="muted small" style={{ marginTop: 10 }}>Тут з’являтимуться відмічені кроки, нотатки й стрижки.</p>}
            <div className="list" style={{ marginTop: 6 }}>
              {recent.map((e) => (
                <div key={e.id} className="small">
                  <span className="muted tiny">{new Date(e.day).toLocaleDateString("uk-UA", { day: "numeric", month: "short" })} </span>
                  {e.type === "PROCEDURE" && <>{e.procedure_name ?? "Процедура"}</>}
                  {e.type === "NOTE" && <>{e.rating ? `${MOOD_LABEL[e.rating - 1]}. ` : ""}{e.note ?? ""}</>}
                  {e.type === "HAIRCUT" && <>Стрижка, мінус {fmtNum(e.cut_length_cm)} см</>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {fc?.status === "DEFERRED" && (
        <div className="card card--soft spread">
          <p className="small" style={{ maxWidth: "60ch" }}>{fc.message ?? "Прогноз з’явиться після двох вимірів."} Перший крок – фото й вимір довжини.</p>
          <Link to="/checkin" className="btn btn--primary btn--sm"><Icon name="camera" size={18} /> Зробити чекін</Link>
        </div>
      )}

      <Modal open={hiOpen} onClose={() => setHiOpen(false)} title={`Індекс стану: ${hi?.score ?? "—"} зі 100`}>
        <p className="muted small" style={{ marginBottom: 16 }}>Одне число з трьох складових. Якщо якоїсь даних ще немає, вона не враховується, а ваги інших перераховуються.</p>
        <div className="list">
          {([["condition", "Стан за останньою оцінкою фото", "густота, кінчики, блиск, гладкість, пушистість, жирність"], ["care", "Регулярність догляду", "частка виконаних кроків плану за 14 днів"], ["protection", "Захист від нагрівання", "гарячі укладання з термозахистом"]] as const).map(([k, l, d]) => (
            <div key={k}>
              <div className="spread"><b>{l}</b><span className="num">{hi?.parts[k] ?? "—"}</span></div>
              <div style={{ height: 4, borderRadius: 2, background: "var(--mist)", margin: "8px 0 6px" }}>
                <div style={{ width: `${hi?.parts[k] ?? 0}%`, height: 4, borderRadius: 2, background: k === "condition" ? RC.condition : k === "care" ? RC.care : "var(--ink)" }} />
              </div>
              <div className="muted tiny">{d}{hi?.weights?.[k] ? ` · вага ${Math.round((hi.weights[k] ?? 0) * 100)} %` : " · ще немає даних"}</div>
            </div>
          ))}
        </div>
      </Modal>

      <Modal open={!!heatAsk} onClose={() => setHeatAsk(null)} title="Термозахист був?">
        <p className="muted" style={{ marginBottom: 18 }}>Гаряче укладання без захисту – найчастіша причина посічених кінчиків. Це впливає на поради.</p>
        <div className="row">
          <button className="btn btn--primary" onClick={() => { void toggle(heatAsk!, true, true); setHeatAsk(null); }}>Так, з термозахистом</button>
          <button className="btn" onClick={() => { void toggle(heatAsk!, true, false); setHeatAsk(null); }}>Ні</button>
        </div>
      </Modal>

      <Modal open={noteOpen} onClose={() => setNoteOpen(false)} title="Нотатка дня">
        <textarea className="input" placeholder="Новий засіб, відчуття, що змінилося…" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn btn--primary" onClick={async () => { await saveNote(t?.rating ?? null, note || null); setNoteOpen(false); toast("Нотатку збережено"); }}>Зберегти нотатку</button>
        </div>
      </Modal>

      <Modal open={cutOpen} onClose={() => setCutOpen(false)} title="Записати стрижку">
        <p className="muted small" style={{ marginBottom: 16 }}>Зрізані сантиметри не рахуються як втрата: прогноз їх врахує.</p>
        <div className="grid grid-2">
          <Field label="Скільки зрізали, см">
            <input className="input" type="number" inputMode="decimal" step="0.5" min="0.1" value={cut.cm} onChange={(e) => setCut({ ...cut, cm: e.target.value })} />
          </Field>
          <Field label="Коментар">
            <input className="input" placeholder="Напр., підрівняли кінчики" value={cut.note} onChange={(e) => setCut({ ...cut, note: e.target.value })} />
          </Field>
        </div>
        <button
          className="btn btn--primary"
          style={{ marginTop: 18 }}
          disabled={!cut.cm}
          onClick={async () => {
            try {
              await post("/diary/haircut", { cut_length_cm: Number(cut.cm), note: cut.note || null });
              setCutOpen(false);
              setCut({ cm: "", note: "" });
              toast("Стрижку записано");
              void extra.reload();
            } catch (e) {
              toast((e as Error).message, "error");
            }
          }}
        >
          Записати стрижку
        </button>
      </Modal>
    </div>
  );
}
