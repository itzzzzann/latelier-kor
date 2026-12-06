import { useState } from "react";
import { del, get, openPdf, patch, post } from "../api/client";
import type { Plan, PlanItem, Procedure } from "../api/types";
import { Empty, Icon, Modal, catIcon, useToast } from "../components/kit";
import { ErrorText, Field, Loading, useLoad } from "../components/ui";

const DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const DAYS_UA = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];

const dayKey = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;

/** Те саме правило, що й на сервері (recurrence.occurs_on): «кожні N днів» рахуються від дня активації. */
function occurs(rec: string, day: Date, anchor: Date): boolean {
  if (dayKey(day) < dayKey(anchor)) return false;
  if (rec === "DAILY") return true;
  if (rec.startsWith("WEEKLY:")) return rec.slice(7).split(",").includes(DAYS[(day.getDay() + 6) % 7]);
  const n = Number(rec.slice(6)) || 1;
  return (dayKey(day) - dayKey(anchor)) % n === 0;
}

interface Draft {
  id?: string;
  procedure_type_id: string;
  mode: "DAILY" | "WEEKLY" | "EVERY";
  days: string[];
  every: number;
  preferred_time: string;
  product: string;
  reminder_enabled: boolean;
}

function toDraft(i: PlanItem): Draft {
  const r = i.recurrence;
  return {
    id: i.id,
    procedure_type_id: i.procedure_type_id,
    mode: r === "DAILY" ? "DAILY" : r.startsWith("WEEKLY") ? "WEEKLY" : "EVERY",
    days: r.startsWith("WEEKLY:") ? r.slice(7).split(",") : [],
    every: r.startsWith("EVERY:") ? Number(r.slice(6)) : 3,
    preferred_time: i.preferred_time?.slice(0, 5) ?? "",
    product: i.product ?? "",
    reminder_enabled: i.reminder_enabled,
  };
}

function recurrence(d: Draft): string {
  if (d.mode === "DAILY") return "DAILY";
  if (d.mode === "WEEKLY") return `WEEKLY:${d.days.join(",") || "MO"}`;
  return `EVERY:${d.every}`;
}

/** План догляду: тиждень одним поглядом, кроки й редагування у спливаючому вікні. */
export default function PlanPage() {
  const plan = useLoad(() => get<Plan | null>("/plan"));
  const procs = useLoad(() => get<Procedure[]>("/procedures"));
  const toast = useToast();
  const [edit, setEdit] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const todayWd = (new Date().getDay() + 6) % 7;
  const [wd, setWd] = useState(todayWd);

  if (plan.loading && !plan.data) return <Loading />;
  const p = plan.data;

  async function save() {
    if (!edit || !p) return;
    setErr(null);
    const body = {
      procedure_type_id: edit.procedure_type_id,
      recurrence: recurrence(edit),
      preferred_time: edit.preferred_time || null,
      product: edit.product || null,
      reminder_enabled: edit.reminder_enabled,
    };
    try {
      if (edit.id) await patch(`/plan/items/${edit.id}`, body);
      else await post(`/plan/${p.id}/items`, body);
      toast(edit.id ? "Крок оновлено" : "Крок додано");
      setEdit(null);
      await plan.reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  const monday = new Date();
  monday.setDate(monday.getDate() - todayWd);
  const dateOf = (k: number) => { const d = new Date(monday); d.setDate(monday.getDate() + k); return d; };
  const anchor = p ? new Date(p.activated_at ?? p.created_at) : new Date();
  const dayItems = p?.items.filter((i) => occurs(i.recurrence, dateOf(wd), anchor)) ?? [];
  const proc = procs.data?.find((x) => x.id === edit?.procedure_type_id);

  return (
    <div className="stack">
      <div className="page-head spread">
        <h2>План догляду</h2>
        {p && (
          <div className="row">
            <button className="btn btn--ghost btn--sm" onClick={() => openPdf("/reports/weekly-plan.pdf")}>Роздрукувати тиждень</button>
            <button className="btn btn--primary btn--sm" onClick={() => setEdit({ procedure_type_id: procs.data?.[0]?.id ?? "", mode: "WEEKLY", days: [DAYS[wd]], every: 3, preferred_time: "20:00", product: "", reminder_enabled: true })}>
              Додати крок
            </button>
          </div>
        )}
      </div>

      {!p && (
        <div className="panel">
          <Empty icon="🗓️" title="Плану ще немає" text="Складемо його за типом і станом волосся. Потім будь-який крок можна змінити.">
            <button className="btn btn--primary" onClick={async () => { await post("/plan/generate"); await plan.reload(); }}>Скласти план</button>
          </Empty>
        </div>
      )}

      {p && p.status === "DRAFT" && (
        <div className="notice spread">
          <span>Це чернетка. Після активації вона замінить поточний план.</span>
          <button className="btn btn--sm btn--primary" onClick={async () => { await post(`/plan/${p.id}/activate`); toast("План активовано"); await plan.reload(); }}>Активувати</button>
        </div>
      )}

      {p && (
        <>
          <div className="week-strip" role="tablist" aria-label="Дні тижня">
            {DAYS_UA.map((d, k) => {
              const n = p.items.filter((i) => occurs(i.recurrence, dateOf(k), anchor)).length;
              return (
                <button key={d} role="tab" aria-selected={wd === k} className={wd === k ? "on" : ""} onClick={() => setWd(k)}>
                  <span className="tiny" style={{ opacity: 0.7 }}>{k === todayWd ? "сьогодні" : dateOf(k).getDate()}</span>
                  <b>{d}</b>
                  <span className="dots">{Array.from({ length: Math.min(n, 4) }, (_, i) => <i key={i} />)}</span>
                </button>
              );
            })}
          </div>

          <div className="panel">
            <h3 style={{ marginBottom: 6 }}>{["Понеділок", "Вівторок", "Середа", "Четвер", "П’ятниця", "Субота", "Неділя"][wd]}, {dateOf(wd).toLocaleDateString("uk-UA", { day: "numeric", month: "long" })}</h3>
            {dayItems.length === 0 && <p className="muted small">У цей день процедур немає.</p>}
            <div className="list">
              {dayItems.map((i) => (
                <div key={i.id} className="row" style={{ cursor: "pointer", flexWrap: "nowrap" }} onClick={() => setEdit(toDraft(i))}>
                  <span className="cat">{catIcon(i.category)}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{i.procedure_name}</div>
                    <div className="muted tiny">
                      {i.recurrence_label}{i.preferred_time ? `, о ${i.preferred_time.slice(0, 5)}` : ""}{i.product ? `, ${i.product}` : ""}
                    </div>
                  </div>
                  {i.reminder_enabled && <span title="Нагадування увімкнено" style={{ color: "var(--ink-2)" }}><Icon name="bell" size={18} /></span>}
                </div>
              ))}
            </div>
          </div>
          <p className="muted tiny">Торкнися кроку, щоб змінити час, засіб чи періодичність.</p>
        </>
      )}

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Змінити крок" : "Новий крок"}>
        {edit && (
          <div className="stack">
            <Field label="Процедура">
              <select className="input" value={edit.procedure_type_id} onChange={(e) => setEdit({ ...edit, procedure_type_id: e.target.value })}>
                {procs.data?.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
              </select>
            </Field>
            {proc?.description && <p className="muted small">{proc.description}</p>}
            <Field label="Як часто">
              <div className="choice">
                {(["DAILY", "WEEKLY", "EVERY"] as const).map((m) => (
                  <button key={m} className={edit.mode === m ? "on" : ""} onClick={() => setEdit({ ...edit, mode: m })}>
                    {{ DAILY: "Щодня", WEEKLY: "У певні дні", EVERY: "Кожні кілька днів" }[m]}
                  </button>
                ))}
              </div>
            </Field>
            {edit.mode === "WEEKLY" && (
              <div className="choice">
                {DAYS.map((d, k) => (
                  <button key={d} className={edit.days.includes(d) ? "on" : ""} onClick={() => setEdit({ ...edit, days: edit.days.includes(d) ? edit.days.filter((x) => x !== d) : DAYS.filter((x) => x === d || edit.days.includes(x)) })}>
                    {DAYS_UA[k]}
                  </button>
                ))}
              </div>
            )}
            {edit.mode === "EVERY" && (
              <Field label="Раз на скільки днів">
                <input className="input" type="number" min={1} max={365} value={edit.every} onChange={(e) => setEdit({ ...edit, every: Number(e.target.value) })} style={{ maxWidth: 120 }} />
              </Field>
            )}
            <div className="grid grid-2">
              <Field label="Час">
                <input className="input" type="time" value={edit.preferred_time} onChange={(e) => setEdit({ ...edit, preferred_time: e.target.value })} />
              </Field>
              <Field label="Засіб (необов’язково)">
                <input className="input" placeholder="Напр., маска з кератином" value={edit.product} onChange={(e) => setEdit({ ...edit, product: e.target.value })} />
              </Field>
            </div>
            <label className="check">
              <input type="checkbox" checked={edit.reminder_enabled} onChange={(e) => setEdit({ ...edit, reminder_enabled: e.target.checked })} />
              Нагадати за 15 хвилин
            </label>
            <ErrorText>{err}</ErrorText>
            <div className="row">
              <button className="btn btn--primary" onClick={save}>{edit.id ? "Зберегти зміни" : "Додати крок"}</button>
              {edit.id && (
                <button className="btn btn--danger" onClick={async () => { await del(`/plan/items/${edit.id}`); setEdit(null); toast("Крок видалено"); await plan.reload(); }}>
                  Видалити
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
