import { useState } from "react";
import { Link } from "react-router-dom";
import { get, post, put } from "../api/client";
import type { DiaryDay, Forecast, PlanItem, Profile, Recommendation, Today as TodayT } from "../api/types";
import { useAuth } from "../auth";
import AdviceCard from "../components/AdviceCard";
import { HairPhoto, Modal, nextZone, toZone, useToast } from "../components/kit";
import { Field, Loading, fmtNum, useLoad } from "../components/ui";

const MOODS = ["Погано", "Так собі", "Нормально", "Добре", "Чудово"];

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Доброї ночі" : h < 12 ? "Доброго ранку" : h < 18 ? "Добрий день" : "Добрий вечір";
}
const dayLine = () => {
  const d = new Date();
  const wd = d.toLocaleDateString("uk-UA", { weekday: "long" });
  return `${wd[0].toUpperCase()}${wd.slice(1)}, ${d.toLocaleDateString("uk-UA", { day: "numeric", month: "long" })}`;
};
const days = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "день" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "дні" : "днів");

/** «Сьогодні»: фото-шкала з кроками дня і коротка розмова про стан. */
export default function Today() {
  const { me } = useAuth();
  const toast = useToast();
  const today = useLoad(() => get<TodayT>("/today"));
  const extra = useLoad(() =>
    Promise.all([get<Profile | null>("/profile"), get<Forecast>("/forecast"), get<Recommendation[]>("/recommendations"), get<DiaryDay[]>("/diary")]),
  );
  const [heatAsk, setHeatAsk] = useState<PlanItem | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [cutOpen, setCutOpen] = useState(false);
  const [cut, setCut] = useState({ cm: "", note: "" });

  if (today.loading && !today.data) return <Loading />;
  const t = today.data;
  const profile = extra.data?.[0] ?? null;
  const fc = extra.data?.[1] ?? null;
  const recs = extra.data?.[2] ?? [];
  const diary = extra.data?.[3] ?? [];
  const current = fc?.last_length_cm ?? profile?.base_length_cm ?? null;
  const target = profile?.goal?.target_length_cm ?? null;
  const left = current != null && target != null ? Math.max(0, target - current) : null;
  const nz = nextZone(current);
  const name = me?.display_name?.split(" ")[0];
  const items = t?.items ?? [];

  async function toggle(item: PlanItem, done: boolean, heat: boolean | null = null) {
    try {
      const before = t?.done_count ?? 0;
      const r = await post<TodayT>("/today/check", { plan_item_id: item.id, done, heat_protection_used: heat });
      today.setData(r);
      if (done && r.planned_count > 0 && r.done_count === r.planned_count && before < r.planned_count) {
        toast(r.streak_days > 1 ? `Усе на сьогодні. ${r.streak_days} ${days(r.streak_days)} поспіль` : "Усе на сьогодні зроблено");
      }
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }
  const tap = (item: PlanItem, done: boolean, heat: boolean | null) => (!done && item.is_heat ? setHeatAsk(item) : toggle(item, !done, heat));

  async function saveNote(rating: number | null, text: string | null) {
    try {
      today.setData(await put<TodayT>("/today/note", { note: text, rating }));
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const recent = diary.flatMap((d) => d.entries.map((e) => ({ ...e, day: d.day }))).slice(0, 4);
  const shown = items.slice(0, 6);

  return (
    <div className="split">
      <div className="split__sticky" data-tour="hair">
        <HairPhoto
          current={current}
          target={target}
          caption={items.length ? `${t?.done_count} з ${t?.planned_count} кроків зроблено` : "Сьогодні день без процедур"}
        >
          {shown.map(({ item, done, heat_protection_used }) => (
            <button key={item.id} className={`pill pill--photo ${done ? "on" : ""}`} onClick={() => tap(item, done, heat_protection_used)}>
              {item.procedure_name.split(" ").slice(0, 2).join(" ")}
            </button>
          ))}
        </HairPhoto>
      </div>

      <div>
        <p className="muted">{dayLine()}</p>
        <h1 style={{ margin: "10px 0 28px" }}>{greeting()}{name ? `, ${name}` : ""}.</h1>

        {left != null && left > 0 && (
          <p className="lead">
            До цілі лишилося <span className="num">{fmtNum(left)}</span> см
            {nz && current != null && nz[0] - current < left ? `, а ${toZone(nz[1])} – ${fmtNum(Math.max(0.1, nz[0] - current))} см` : ""}.
            {fc?.goal_date ? ` Найімовірніше, ${new Date(fc.goal_date).toLocaleDateString("uk-UA", { day: "numeric", month: "long" })} ${new Date(fc.goal_date).getFullYear()} року.` : ""}
          </p>
        )}
        {left === 0 && <p className="lead">Ціль досягнута. Нову можна поставити в профілі.</p>}
        {t && t.streak_days > 1 && <p className="muted small" style={{ marginTop: 12 }}>{t.streak_days} {days(t.streak_days)} поспіль усе за планом.</p>}

        <div className="section" style={{ marginTop: 36 }} data-tour="steps">
          <h3>Кроки на сьогодні</h3>
          {items.length === 0 && <p className="muted">За планом нічого. Відпочинок теж частина догляду.</p>}
          {items.map(({ item, done, heat_protection_used }) => (
            <div key={item.id} className={`step ${done ? "done" : ""}`}>
              <button
                className={`tick ${done ? "on" : ""}`}
                aria-label={done ? `Скасувати: ${item.procedure_name}` : `Зроблено: ${item.procedure_name}`}
                onClick={() => tap(item, done, heat_protection_used)}
              >
                {done && "✓"}
              </button>
              <div className="step__body">
                <div className="step__name">{item.procedure_name}</div>
                <div className="muted tiny">
                  {item.preferred_time ? item.preferred_time.slice(0, 5) : "будь-коли"}
                  {item.product ? `, ${item.product}` : ""}
                  {done && item.is_heat ? (heat_protection_used ? ", з термозахистом" : ", без термозахисту") : ""}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="section">
          <h3>Як волосся сьогодні?</h3>
          <div className="choice">
            {MOODS.map((m, k) => (
              <button key={m} className={t?.rating === k + 1 ? "on" : ""} onClick={() => saveNote(k + 1, t?.note ?? null)}>{m}</button>
            ))}
          </div>
          <p style={{ marginTop: 14 }}>
            {t?.note ? <button className="link" onClick={() => { setNote(t.note ?? ""); setNoteOpen(true); }}>«{t.note}»</button> : <button className="link link--quiet muted" onClick={() => { setNote(""); setNoteOpen(true); }}>Додати нотатку</button>}
          </p>
        </div>

        {recs[0] && (
          <div className="section">
            <h3>Порада</h3>
            <AdviceCard r={recs[0]} compact onChange={() => void extra.reload()} />
          </div>
        )}

        {fc?.status === "DEFERRED" && (
          <div className="section">
            <h3>Прогноз</h3>
            <p className="muted" style={{ marginBottom: 14 }}>{fc.message ?? "З’явиться після двох вимірів."}</p>
            <Link to="/checkin" className="btn btn--primary">Зробити чекін</Link>
          </div>
        )}

        <div className="section">
          <div className="spread" style={{ marginBottom: 6 }}>
            <h3 style={{ margin: 0 }}>Нещодавно</h3>
            <button className="link link--quiet small" onClick={() => setCutOpen(true)}>Була стрижка?</button>
          </div>
          {recent.length === 0 && <p className="muted small">Тут з’являтимуться відмічені кроки, нотатки й стрижки.</p>}
          <div className="list">
            {recent.map((e) => (
              <div key={e.id} className="spread small" style={{ flexWrap: "nowrap" }}>
                <span>
                  {e.type === "PROCEDURE" && (e.procedure_name ?? "Процедура")}
                  {e.type === "NOTE" && `${e.rating ? MOODS[e.rating - 1] : "Нотатка"}${e.note ? `: ${e.note}` : ""}`}
                  {e.type === "HAIRCUT" && `Стрижка, мінус ${fmtNum(e.cut_length_cm)} см`}
                </span>
                <span className="muted tiny">{new Date(e.day).toLocaleDateString("uk-UA", { day: "numeric", month: "short" })}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Modal open={!!heatAsk} onClose={() => setHeatAsk(null)} title="Термозахист був?">
        <p className="muted" style={{ marginBottom: 20 }}>Гаряче укладання без захисту найчастіше січе кінчики. Відповідь впливає на поради.</p>
        <div className="row">
          <button className="btn btn--primary" onClick={() => { void toggle(heatAsk!, true, true); setHeatAsk(null); }}>Так, був</button>
          <button className="btn" onClick={() => { void toggle(heatAsk!, true, false); setHeatAsk(null); }}>Ні</button>
        </div>
      </Modal>

      <Modal open={noteOpen} onClose={() => setNoteOpen(false)} title="Нотатка дня">
        <textarea className="input" placeholder="Новий засіб, відчуття, що змінилося" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn btn--primary" style={{ marginTop: 18 }} onClick={async () => { await saveNote(t?.rating ?? null, note || null); setNoteOpen(false); toast("Нотатку збережено"); }}>
          Зберегти нотатку
        </button>
      </Modal>

      <Modal open={cutOpen} onClose={() => setCutOpen(false)} title="Записати стрижку">
        <p className="muted small" style={{ marginBottom: 18 }}>Зрізані сантиметри не рахуються як втрата: прогноз їх врахує.</p>
        <div className="grid grid-2" style={{ gap: 20 }}>
          <Field label="Скільки зрізали, см">
            <input className="input" type="number" inputMode="decimal" step="0.5" min="0.1" value={cut.cm} onChange={(e) => setCut({ ...cut, cm: e.target.value })} />
          </Field>
          <Field label="Коментар">
            <input className="input" placeholder="Підрівняли кінчики" value={cut.note} onChange={(e) => setCut({ ...cut, note: e.target.value })} />
          </Field>
        </div>
        <button
          className="btn btn--primary"
          style={{ marginTop: 22 }}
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
