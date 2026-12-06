import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, post, put } from "../api/client";
import type { Plan } from "../api/types";
import { useAuth } from "../auth";
import { HairPhoto, Modal, catName, toZone, zoneOf } from "../components/kit";
import { Choice, ErrorText, Field, fmtNum } from "../components/ui";

const GROUPS: [string, string, string][] = [
  ["1", "Пряме", "Лежить рівно, без вигинів"],
  ["2", "Хвилясте", "Вигини у формі літери S"],
  ["3", "Кучеряве", "Чіткі локони-спіралі"],
  ["4", "Дуже кучеряве", "Дрібні тугі завитки"],
];
const CHEM: [string, string][] = [
  ["COLOR", "Фарбування"],
  ["BLEACH", "Освітлення"],
  ["PERM", "Хімічна завивка"],
  ["KERATIN", "Кератин чи ботокс"],
];

/** Знайомство в 4 кроки: волосся, звички, довжина й ціль, стартовий план. */
export default function Onboarding() {
  const { reload, me } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [suggest, setSuggest] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [porHelp, setPorHelp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [p, setP] = useState({
    group: "2",
    sub: "B",
    porosity: "UNKNOWN",
    thickness: "MEDIUM",
    scalp: "NORMAL",
    chemical_history: [] as string[],
    heat_styling_per_week: 0,
    base_length_cm: "",
    target_length_cm: "",
    target_date: "",
  });
  const base = Number(p.base_length_cm.replace(",", ".")) || null;
  const target = Number(p.target_length_cm.replace(",", ".")) || null;

  async function saveProfile() {
    setErr(null);
    setSuggest(null);
    setBusy(true);
    try {
      await put("/profile", {
        hair_type: `${p.group}${p.sub}`,
        porosity: p.porosity,
        thickness: p.thickness,
        scalp: p.scalp,
        chemical_history: p.chemical_history,
        heat_styling_per_week: p.heat_styling_per_week,
        base_length_cm: base,
        target_length_cm: target,
        target_date: p.target_date || null,
      });
      setPlan(await post<Plan>("/plan/generate"));
      setStep(3);
    } catch (e) {
      const d = e instanceof ApiError ? (e.detail as { suggested_date?: string }) : null;
      if (d && typeof d === "object" && d.suggested_date) setSuggest(d.suggested_date);
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function activate() {
    if (!plan) return;
    await post(`/plan/${plan.id}/activate`);
    await reload();
    nav("/today");
  }

  return (
    <div className="landing" style={{ maxWidth: 820 }}>
      <header>
        <span className="brand">L’Atelier Kor</span>
        <span className="muted small">Крок {step + 1} з 4</span>
      </header>
      <div className="steps">{[0, 1, 2, 3].map((i) => <span key={i} className={i <= step ? "on" : ""} />)}</div>

      {step === 0 && (
        <div className="stack" style={{ maxWidth: 720 }}>
          <h2>{me?.display_name ? `${me.display_name.split(" ")[0]}, яке в тебе волосся?` : "Яке в тебе волосся?"}</h2>
          <p className="muted">Від цього залежать процедури в плані. Якщо сумніваєшся – обери найближче, змінити можна будь-коли.</p>
          <div className="grid grid-4">
            {GROUPS.map(([g, n, d]) => (
              <button
                key={g}
                type="button"
                style={{ textAlign: "left", cursor: "pointer", font: "inherit", color: "inherit", padding: 18, borderRadius: 20, background: p.group === g ? "rgba(92,61,41,.08)" : "transparent", border: `1px solid ${p.group === g ? "var(--ink)" : "var(--line-strong)"}` }}
                onClick={() => setP({ ...p, group: g })}
              >
                <svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="var(--camel)" strokeWidth="2.5" strokeLinecap="round" aria-hidden>
                  <path d={g === "1" ? "M14 4v32M22 4v32M30 4v32" : g === "2" ? "M12 4c6 8-6 16 0 24s-6 8 0 8M24 4c6 8-6 16 0 24s-6 8 0 8" : g === "3" ? "M14 4c8 4-8 8 0 12s-8 8 0 12-8 8 0 8M28 4c8 4-8 8 0 12s-8 8 0 12-8 8 0 8" : "M12 4c5 2-5 4 0 6s-5 4 0 6-5 4 0 6-5 4 0 6-5 4 0 6M26 4c5 2-5 4 0 6s-5 4 0 6-5 4 0 6-5 4 0 6-5 4 0 6"} />
                </svg>
                <div style={{ marginTop: 8 }}>{n}</div>
                <div className="muted tiny">{d}</div>
              </button>
            ))}
          </div>
          <Field label="Наскільки виражено">
            <Choice value={p.sub} options={[["A", "Ледь помітно"], ["B", "Помірно"], ["C", "Дуже виражено"]]} onChange={(v) => setP({ ...p, sub: v })} />
          </Field>
          <Field label="Пористість">
            <Choice value={p.porosity} options={[["LOW", "Низька"], ["MEDIUM", "Середня"], ["HIGH", "Висока"], ["UNKNOWN", "Не знаю"]]} onChange={(v) => setP({ ...p, porosity: v })} />
            <button type="button" className="link tiny" style={{ alignSelf: "flex-start" }} onClick={() => setPorHelp(true)}>Як визначити за хвилину?</button>
          </Field>
          <Field label="Волосинки">
            <Choice value={p.thickness} options={[["FINE", "Тонкі"], ["MEDIUM", "Середні"], ["COARSE", "Товсті"]]} onChange={(v) => setP({ ...p, thickness: v })} />
          </Field>
          <button className="btn btn--primary" onClick={() => setStep(1)}>Далі</button>
        </div>
      )}

      {step === 1 && (
        <div className="stack" style={{ maxWidth: 720 }}>
          <h2>Трохи про звички</h2>
          <Field label="Шкіра голови">
            <Choice value={p.scalp} options={[["DRY", "Суха"], ["NORMAL", "Нормальна"], ["OILY", "Швидко жирніє"]]} onChange={(v) => setP({ ...p, scalp: v })} />
          </Field>
          <Field label="Що робила з волоссям за останній рік">
            <div className="choice">
              {CHEM.map(([v, l]) => (
                <button
                  type="button"
                  key={v}
                  className={p.chemical_history.includes(v) ? "on" : ""}
                  onClick={() => setP({ ...p, chemical_history: p.chemical_history.includes(v) ? p.chemical_history.filter((x) => x !== v) : [...p.chemical_history, v] })}
                >
                  {l}
                </button>
              ))}
            </div>
            <span className="hint">Можна нічого не обирати.</span>
          </Field>
          <Field label={`Фен, праска чи плойка: ${p.heat_styling_per_week === 0 ? "не користуюся" : `${p.heat_styling_per_week} раз(и) на тиждень`}`}>
            <input type="range" min={0} max={14} value={p.heat_styling_per_week} onChange={(e) => setP({ ...p, heat_styling_per_week: Number(e.target.value) })} style={{ accentColor: "var(--suede)" }} />
          </Field>
          <div className="row">
            <button className="btn" onClick={() => setStep(0)}>Назад</button>
            <button className="btn btn--primary" onClick={() => setStep(2)}>Далі</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="split">
          <div className="stack" style={{ maxWidth: 720 }}>
            <h2>Довжина і ціль</h2>
            <p className="muted small">
              Розчеши сухе волосся, нахили голову вперед і виміряй стрічкою від маківки до кінчиків найдовшого пасма.
            </p>
            <div className="grid grid-2">
              <Field label="Зараз, см">
                <input className="input" inputMode="decimal" value={p.base_length_cm} onChange={(e) => setP({ ...p, base_length_cm: e.target.value })} placeholder="напр., 32" />
              </Field>
              <Field label="Хочу, см">
                <input className="input" inputMode="decimal" value={p.target_length_cm} onChange={(e) => setP({ ...p, target_length_cm: e.target.value })} placeholder="напр., 45" />
              </Field>
            </div>
            {target && <p className="small">Це {toZone(zoneOf(target) ?? "плечі")}{base && target > base ? `, плюс ${fmtNum(target - base)} см` : ""}.</p>}
            <Field label="До якої дати (необов’язково)">
              <input className="input" type="date" value={p.target_date} onChange={(e) => setP({ ...p, target_date: e.target.value })} />
            </Field>
            <ErrorText>{err}</ErrorText>
            {suggest && (
              <button className="btn btn--sm" onClick={() => { setP({ ...p, target_date: suggest }); setErr(null); setSuggest(null); }}>
                Взяти реальну дату: {new Date(suggest).toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric" })}
              </button>
            )}
            <div className="row">
              <button className="btn" onClick={() => setStep(1)}>Назад</button>
              <button className="btn btn--primary" disabled={!base || !target || busy} onClick={saveProfile}>{busy ? "Складаємо план…" : "Скласти план"}</button>
            </div>
          </div>
          <div><HairPhoto current={base} target={target} caption={target ? `Ціль – ${fmtNum(target)} см` : "Вкажи довжину і ціль"} /></div>
        </div>
      )}

      {step === 3 && plan && (
        <div className="stack" style={{ maxWidth: 720 }}>
          <h2>Твій стартовий план</h2>
          <p className="muted">Підібрано під твоє волосся. Будь-який крок можна змінити чи прибрати в розділі «План».</p>
          <div className="list">
            {plan.items.map((i) => (
              <div key={i.id} className="row" style={{ flexWrap: "nowrap" }}>
                <div style={{ flex: 1 }}>
                  <div>{i.procedure_name} <span className="muted tiny">· {catName(i.category)}</span></div>
                  <div className="muted tiny">{i.recurrence_label}{i.preferred_time ? `, о ${i.preferred_time.slice(0, 5)}` : ""}</div>
                </div>
              </div>
            ))}
          </div>
          <div className="row">
            <button className="btn" onClick={() => setStep(2)}>Назад</button>
            <button className="btn btn--primary" onClick={activate}>Почати з цим планом</button>
          </div>
        </div>
      )}

      <Modal open={porHelp} onClose={() => setPorHelp(false)} title="Тест склянки води">
        <div className="stack">
          <p>Візьми чисту суху волосинку (без засобів) і поклади її в склянку води кімнатної температури. Зачекай 2–4 хвилини.</p>
          <div className="list">
            <div><b>Плаває зверху</b> <span className="muted">– низька пористість: волосся погано вбирає вологу, засоби «лежать» зверху.</span></div>
            <div><b>Повільно опускається</b> <span className="muted">– середня: найпростіше в догляді.</span></div>
            <div><b>Швидко тоне</b> <span className="muted">– висока: вбирає і швидко втрачає вологу, часто після фарбування.</span></div>
          </div>
          <p className="muted small">Тест приблизний. Якщо не хочеться заморочуватися, обери «Не знаю» – план буде як для середньої пористості.</p>
          <button className="btn btn--primary" onClick={() => setPorHelp(false)}>Зрозуміло</button>
        </div>
      </Modal>
    </div>
  );
}
