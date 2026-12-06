import { useState } from "react";
import { del, get, openPdf, patch, post } from "../api/client";
import type { Plan, PlanItem, Procedure } from "../api/types";
import { ErrorText, Field, Loading, PageHead, useLoad } from "../components/ui";

const DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const DAYS_UA = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Нд"];

function occurs(rec: string, weekday: number): boolean | "~" {
  if (rec === "DAILY") return true;
  if (rec.startsWith("WEEKLY:")) return rec.slice(7).split(",").includes(DAYS[weekday]);
  return "~";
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

/** Ф3 «План догляду» (процес 2): тижнева таблиця, редагування в бічній панелі, BR-02, BR-04. */
export default function PlanPage() {
  const plan = useLoad(() => get<Plan | null>("/plan"));
  const procs = useLoad(() => get<Procedure[]>("/procedures"));
  const [edit, setEdit] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);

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
      setEdit(null);
      await plan.reload();
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div>
      <PageHead eyebrow="Процес 2" title="План" accent="догляду">
        <div className="row">
          {p && <button className="btn btn--sm" onClick={() => openPdf("/reports/weekly-plan.pdf")}>Друк тижня (П2)</button>}
          {p && (
            <button className="btn btn--sm btn--dark" onClick={() => setEdit({ procedure_type_id: procs.data?.[0]?.id ?? "", mode: "WEEKLY", days: ["MO"], every: 3, preferred_time: "20:00", product: "", reminder_enabled: true })}>
              Додати крок
            </button>
          )}
        </div>
      </PageHead>
      {!p && (
        <div className="card">
          <p>Плану ще немає.</p>
          <button className="btn btn--dark" onClick={async () => { await post("/plan/generate"); await plan.reload(); }}>Сформувати план</button>
        </div>
      )}
      {p && (
        <div className="card" style={{ overflowX: "auto" }}>
          {p.status === "DRAFT" && (
            <div className="notice spread" style={{ marginBottom: 16 }}>
              <span>Це чернетка плану. Після активації попередній план буде архівовано (BR-02).</span>
              <button className="btn btn--sm btn--dark" onClick={async () => { await post(`/plan/${p.id}/activate`); await plan.reload(); }}>Активувати</button>
            </div>
          )}
          <table className="week">
            <thead>
              <tr>
                <th>Крок</th>
                <th>Час</th>
                {DAYS_UA.map((d) => <th key={d}>{d}</th>)}
                <th />
              </tr>
            </thead>
            <tbody>
              {p.items.map((i) => (
                <tr key={i.id}>
                  <td>
                    <div>{i.procedure_name} {i.source_rule && <span className="tag">{i.source_rule}</span>}</div>
                    <div className="muted small">{i.recurrence_label}{i.product ? ` · ${i.product}` : ""}</div>
                  </td>
                  <td className="small">{i.preferred_time?.slice(0, 5) ?? "—"}</td>
                  {DAYS.map((_, wd) => {
                    const o = occurs(i.recurrence, wd);
                    return <td key={wd}>{o === true ? <span className="dot" /> : o === "~" ? <span className="muted small">·</span> : ""}</td>;
                  })}
                  <td>
                    <button className="link small" onClick={() => setEdit(toDraft(i))}>Змінити</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">● – крок у цей день; · – повторюється кожні N днів від дати активації.</p>
        </div>
      )}

      {edit && (
        <>
          <div className="drawer-bg" onClick={() => setEdit(null)} />
          <div className="drawer stack">
            <h3>{edit.id ? "Редагувати крок" : "Новий крок"}</h3>
            <Field label="Процедура">
              <select className="input" value={edit.procedure_type_id} onChange={(e) => setEdit({ ...edit, procedure_type_id: e.target.value })}>
                {procs.data?.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
              </select>
            </Field>
            <p className="muted small">{procs.data?.find((x) => x.id === edit.procedure_type_id)?.description}</p>
            <Field label="Періодичність">
              <div className="choice">
                {(["DAILY", "WEEKLY", "EVERY"] as const).map((m) => (
                  <button key={m} className={edit.mode === m ? "on" : ""} onClick={() => setEdit({ ...edit, mode: m })}>
                    {{ DAILY: "Щодня", WEEKLY: "Дні тижня", EVERY: "Кожні N днів" }[m]}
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
              <Field label="Кожні … днів">
                <input className="input" type="number" min={1} max={365} value={edit.every} onChange={(e) => setEdit({ ...edit, every: Number(e.target.value) })} />
              </Field>
            )}
            <Field label="Час">
              <input className="input" type="time" value={edit.preferred_time} onChange={(e) => setEdit({ ...edit, preferred_time: e.target.value })} />
            </Field>
            <Field label="Засіб">
              <input className="input" value={edit.product} onChange={(e) => setEdit({ ...edit, product: e.target.value })} />
            </Field>
            <label className="check">
              <input type="checkbox" checked={edit.reminder_enabled} onChange={(e) => setEdit({ ...edit, reminder_enabled: e.target.checked })} />
              Нагадувати за 15 хвилин
            </label>
            <ErrorText>{err}</ErrorText>
            <div className="row">
              <button className="btn btn--dark" onClick={save}>Зберегти</button>
              {edit.id && (
                <button className="btn btn--danger" onClick={async () => { await del(`/plan/items/${edit.id}`); setEdit(null); await plan.reload(); }}>
                  Видалити
                </button>
              )}
              <button className="btn btn--ghost" onClick={() => setEdit(null)}>Скасувати</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
