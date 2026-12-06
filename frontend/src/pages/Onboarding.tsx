import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, post, put } from "../api/client";
import type { Plan } from "../api/types";
import { useAuth } from "../auth";
import { Choice, ErrorText, Field } from "../components/ui";

const TYPES = ["1A", "1B", "1C", "2A", "2B", "2C", "3A", "3B", "3C", "4A", "4B", "4C"] as const;
const CHEM: [string, string][] = [
  ["COLOR", "Фарбування"],
  ["BLEACH", "Освітлення"],
  ["PERM", "Хімічна завивка"],
  ["KERATIN", "Кератин / ботокс"],
];

/** Онбординг у 4 кроки (Ф2 «Профіль волосся і ціль», процес 1; далі процес 2 – план, Ф3). */
export default function Onboarding() {
  const { reload } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [suggest, setSuggest] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [p, setP] = useState({
    hair_type: "2B",
    porosity: "MEDIUM",
    thickness: "MEDIUM",
    scalp: "NORMAL",
    chemical_history: [] as string[],
    heat_styling_per_week: 0,
    base_length_cm: "",
    target_length_cm: "",
    target_date: "",
  });

  async function saveProfile() {
    setErr(null);
    setSuggest(null);
    try {
      await put("/profile", {
        ...p,
        base_length_cm: Number(p.base_length_cm),
        target_length_cm: Number(p.target_length_cm),
        target_date: p.target_date || null,
      });
      setPlan(await post<Plan>("/plan/generate"));
      setStep(3);
    } catch (e) {
      const d = e instanceof ApiError ? (e.detail as { suggested_date?: string }) : null;
      if (d && typeof d === "object" && d.suggested_date) setSuggest(d.suggested_date);
      setErr((e as Error).message);
    }
  }

  async function activate() {
    if (!plan) return;
    await post(`/plan/${plan.id}/activate`);
    await reload();
    nav("/today");
  }

  return (
    <div className="landing" style={{ maxWidth: 760 }}>
      <div className="eyebrow">Крок {step + 1} з 4</div>
      <div className="steps">{[0, 1, 2, 3].map((i) => <span key={i} className={i <= step ? "on" : ""} />)}</div>

      {step === 0 && (
        <div className="stack">
          <h2>Який у вас <span className="accent">тип волосся?</span></h2>
          <Field label="Тип за класифікацією Андре Вокера">
            <Choice value={p.hair_type} options={TYPES.map((t) => [t, t] as [string, string])} onChange={(v) => setP({ ...p, hair_type: v })} />
          </Field>
          <Field label="Пористість">
            <Choice value={p.porosity} options={[["LOW", "Низька"], ["MEDIUM", "Середня"], ["HIGH", "Висока"]]} onChange={(v) => setP({ ...p, porosity: v })} />
          </Field>
          <Field label="Товщина волосини">
            <Choice value={p.thickness} options={[["FINE", "Тонке"], ["MEDIUM", "Середнє"], ["COARSE", "Товсте"]]} onChange={(v) => setP({ ...p, thickness: v })} />
          </Field>
          <button className="btn btn--dark" onClick={() => setStep(1)}>Далі</button>
        </div>
      )}

      {step === 1 && (
        <div className="stack">
          <h2>Стан і <span className="accent">історія</span></h2>
          <Field label="Шкіра голови">
            <Choice value={p.scalp} options={[["DRY", "Суха"], ["NORMAL", "Нормальна"], ["OILY", "Жирна"]]} onChange={(v) => setP({ ...p, scalp: v })} />
          </Field>
          <Field label="Хімічні процедури за останній рік">
            <div className="choice">
              {CHEM.map(([v, l]) => (
                <button
                  type="button"
                  key={v}
                  className={p.chemical_history.includes(v) ? "on" : ""}
                  onClick={() =>
                    setP({
                      ...p,
                      chemical_history: p.chemical_history.includes(v) ? p.chemical_history.filter((x) => x !== v) : [...p.chemical_history, v],
                    })
                  }
                >
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Гаряче укладання (фен, праска) – разів на тиждень">
            <input className="input" type="number" min={0} max={14} value={p.heat_styling_per_week} onChange={(e) => setP({ ...p, heat_styling_per_week: Number(e.target.value) })} />
          </Field>
          <div className="row">
            <button className="btn" onClick={() => setStep(0)}>Назад</button>
            <button className="btn btn--dark" onClick={() => setStep(2)}>Далі</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="stack">
          <h2>Довжина і <span className="accent">ціль</span></h2>
          <div className="notice">
            Як виміряти: розчешіть сухе волосся, нахиліть голову вперед і виміряйте сантиметровою стрічкою від лінії росту на маківці до кінчиків
            найдовшого пасма на спині. Вимірюйте щоразу однаково.
          </div>
          <div className="grid grid-3">
            <Field label="Поточна довжина, см">
              <input className="input" type="number" step="0.1" value={p.base_length_cm} onChange={(e) => setP({ ...p, base_length_cm: e.target.value })} />
            </Field>
            <Field label="Бажана довжина, см">
              <input className="input" type="number" step="0.1" value={p.target_length_cm} onChange={(e) => setP({ ...p, target_length_cm: e.target.value })} />
            </Field>
            <Field label="Бажана дата (необов’язково)">
              <input className="input" type="date" value={p.target_date} onChange={(e) => setP({ ...p, target_date: e.target.value })} />
            </Field>
          </div>
          <ErrorText>{err}</ErrorText>
          {suggest && (
            <button className="btn btn--sm" onClick={() => setP({ ...p, target_date: suggest })}>
              Використати реалістичну дату {new Date(suggest).toLocaleDateString("uk-UA")}
            </button>
          )}
          <div className="row">
            <button className="btn" onClick={() => setStep(1)}>Назад</button>
            <button className="btn btn--dark" disabled={!p.base_length_cm || !p.target_length_cm} onClick={saveProfile}>
              Сформувати план
            </button>
          </div>
        </div>
      )}

      {step === 3 && plan && (
        <div className="stack">
          <h2>Ваш стартовий <span className="accent">план</span></h2>
          <p className="muted">Процедури підібрано за типом і пористістю волосся. Змінити кроки можна будь-коли в розділі «План догляду».</p>
          <div className="card">
            {plan.items.map((i) => (
              <div key={i.id} className="spread" style={{ padding: "10px 0", borderBottom: "1px solid rgba(200,182,166,.35)" }}>
                <span>{i.procedure_name}</span>
                <span className="muted small">
                  {i.recurrence_label}
                  {i.preferred_time ? ` · ${i.preferred_time.slice(0, 5)}` : ""}
                </span>
              </div>
            ))}
          </div>
          <button className="btn btn--dark" onClick={activate}>Активувати план</button>
        </div>
      )}
    </div>
  );
}
