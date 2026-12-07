import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { Rings } from "../components/kit";

const HOW: [string, string][] = [
  ["План під твоє волосся", "Процедури за типом, пористістю і звичками. З нагадуваннями, без зайвого."],
  ["Відмітка в один дотик", "Зробила маску – торкнулася кружечка, і синє кільце дня заповнюється."],
  ["Чекін раз на два тижні", "Три фото і вимір. Довжину можна виміряти просто за фото з банківською карткою."],
  ["Прогноз дати", "Коли буде до лопаток чи до талії, і що на це впливає."],
];

const DEMO = [
  { key: "today", label: "Кроки сьогодні", value: 0.75, color: "var(--ring-today)", text: "3 з 4 кроків" },
  { key: "care", label: "Регулярність", value: 0.86, color: "var(--ring-care)", text: "86 % за два тижні" },
  { key: "condition", label: "Стан волосся", value: 0.64, color: "var(--ring-condition)", text: "64 зі 100 за фото" },
];

/** Лендинг: три кільця стану – головний образ продукту. */
export default function Landing() {
  const { me } = useAuth();
  return (
    <>
      <div className="announce">Прогнози й поради довідкові й не замінюють консультацію лікаря-трихолога</div>
      <div className="landing">
        <header>
          <span className="brand">L’Atelier Kor</span>
          <div className="row">
            {me ? (
              <Link className="btn btn--primary btn--sm" to="/today">Відкрити застосунок</Link>
            ) : (
              <>
                <Link className="btn btn--ghost btn--sm" to="/login">Увійти</Link>
                <Link className="btn btn--primary btn--sm" to="/register">Створити акаунт</Link>
              </>
            )}
          </div>
        </header>

        <section className="hero">
          <div className="hero__copy">
            <h1>Знай, коли волосся відросте</h1>
            <p>
              Персональний план догляду, щоденник в один дотик і прогноз дати, коли буде потрібна довжина. Щодня – три кільця,
              які показують, як іде догляд.
            </p>
            <div className="row" style={{ marginTop: 32 }}>
              <Link className="btn btn--primary" to={me ? "/today" : "/register"}>Скласти мій план</Link>
              <a className="btn btn--ghost" href="#how">Як це працює</a>
            </div>
          </div>
          <div className="hero__visual">
            <div style={{ width: "min(100%, 340px)", margin: "0 auto" }}>
              <Rings rings={DEMO} size={300} />
            </div>
            <div className="ring-legend" style={{ maxWidth: 340, margin: "0 auto", width: "100%" }}>
              {DEMO.map((r) => (
                <div key={r.key} className="ring-legend__row" style={{ alignItems: "center" }}>
                  <i style={{ background: r.color }} />
                  <span className="small">{r.label}</span>
                  <span className="small muted">{r.text}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how" className="how">
          {HOW.map(([t, d], i) => (
            <article key={t}>
              <span className="how__n">крок {i + 1} з 4</span>
              <h3>{t}</h3>
              <p className="muted small">{d}</p>
            </article>
          ))}
        </section>
      </div>
    </>
  );
}
