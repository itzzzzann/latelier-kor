import { useState } from "react";
import { get, post } from "../api/client";
import type { DiaryDay } from "../api/types";
import { ErrorText, Field, Loading, PageHead, fmtNum, useLoad } from "../components/ui";

/** Щоденник: стрічка подій, стрижки враховуються формулою (2.1). */
export default function Diary() {
  const days = useLoad(() => get<DiaryDay[]>("/diary"));
  const [cut, setCut] = useState({ cut_length_cm: "", note: "" });
  const [err, setErr] = useState<string | null>(null);

  return (
    <div>
      <PageHead eyebrow="Процес 3" title="Щоденник" accent="догляду" />
      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <div className="card">
          <h3>Стрічка подій</h3>
          {days.loading && <Loading />}
          {days.data?.length === 0 && <p className="muted">Записів поки немає.</p>}
          {days.data?.map((d) => (
            <div key={d.day} style={{ borderTop: "1px solid rgba(200,182,166,.35)", padding: "14px 0" }}>
              <div className="spread">
                <b style={{ fontWeight: 500 }}>{new Date(d.day).toLocaleDateString("uk-UA", { weekday: "short", day: "numeric", month: "long" })}</b>
                {d.planned_count > 0 && <span className="muted small">{d.done_count}/{d.planned_count} кроків</span>}
              </div>
              {d.entries.map((e) => (
                <div key={e.id} className="small" style={{ marginTop: 6 }}>
                  {e.type === "PROCEDURE" && <>✓ {e.procedure_name ?? "Процедура"}{e.heat_protection_used ? " · з термозахистом" : ""}</>}
                  {e.type === "NOTE" && <>✎ {e.note}{e.rating ? ` · самопочуття ${e.rating}/5` : ""}</>}
                  {e.type === "HAIRCUT" && <span className="tag tag--dark">✂ Стрижка −{fmtNum(e.cut_length_cm)} см{e.note ? ` · ${e.note}` : ""}</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="card card--cream stack">
          <h3>Записати стрижку</h3>
          <p className="muted small" style={{ margin: 0 }}>
            Зрізану довжину модель додає до наступних вимірів, тому стрижка не виглядатиме як «втрата» прогресу.
          </p>
          <Field label="Зрізано, см">
            <input className="input" type="number" step="0.1" value={cut.cut_length_cm} onChange={(e) => setCut({ ...cut, cut_length_cm: e.target.value })} />
          </Field>
          <Field label="Коментар">
            <input className="input" value={cut.note} onChange={(e) => setCut({ ...cut, note: e.target.value })} />
          </Field>
          <ErrorText>{err}</ErrorText>
          <button
            className="btn btn--dark"
            disabled={!cut.cut_length_cm}
            onClick={async () => {
              try {
                await post("/diary/haircut", { cut_length_cm: Number(cut.cut_length_cm), note: cut.note || null });
                setCut({ cut_length_cm: "", note: "" });
                await days.reload();
              } catch (e) {
                setErr((e as Error).message);
              }
            }}
          >
            Зберегти
          </button>
        </div>
      </div>
    </div>
  );
}
