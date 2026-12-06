import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { Icon, Strand } from "../components/kit";

const HOW: [string, string, string][] = [
  ["🗓️", "План під твоє волосся", "Процедури за типом, пористістю і звичками. З нагадуваннями, без зайвого."],
  ["✅", "Відмітка в один дотик", "Зробила маску – торкнулася кружечка. Серія днів показує, як іде."],
  ["📸", "Чекін раз на два тижні", "Три фото і вимір. Довжину можна виміряти просто за фото з карткою."],
  ["📈", "Прогноз дати", "Коли буде до лопаток чи до талії – і що на це впливає."],
];

/** Лендинг: пасмо, що росте до цілі, – головний образ продукту. */
export default function Landing() {
  const { me } = useAuth();
  return (
    <div className="landing">
      <header>
        <span className="brand" style={{ padding: 0 }}><Icon name="strand" size={28} /> L’Atelier Kor</span>
        <div className="row">
          {me ? (
            <Link className="btn btn--primary btn--sm" to="/today">Відкрити застосунок</Link>
          ) : (
            <>
              <Link className="btn btn--ghost btn--sm" to="/login">Увійти</Link>
              <Link className="btn btn--sm" to="/register">Створити акаунт</Link>
            </>
          )}
        </div>
      </header>

      <section className="hero">
        <div>
          <h1>Знай, коли волосся відросте</h1>
          <p>
            Персональний план догляду, щоденник в один дотик і прогноз дати, коли буде потрібна довжина. З поясненням, що на неї
            впливає.
          </p>
          <div className="row" style={{ marginTop: 32 }}>
            <Link className="btn btn--primary" to={me ? "/today" : "/register"}>Скласти мій план</Link>
            <a className="btn btn--ghost" href="#how">Як це працює</a>
          </div>
        </div>
        <div className="hero__visual" style={{ position: "relative" }}>
          <Strand current={33} target={45} height={380} />
          <div className="card card--ink" style={{ position: "absolute", left: -20, bottom: 40, padding: "14px 18px", boxShadow: "var(--shadow-pop)" }}>
            <div className="tiny" style={{ color: "var(--lilac)" }}>до лопаток, найімовірніше</div>
            <div className="num" style={{ fontSize: 22 }}>30 квітня</div>
          </div>
        </div>
      </section>

      <section id="how" className="how">
        {HOW.map(([i, t, d]) => (
          <article key={t}>
            <div className="cat">{i}</div>
            <h3 style={{ marginBottom: 6 }}>{t}</h3>
            <p className="muted small">{d}</p>
          </article>
        ))}
      </section>

      <p className="muted tiny" style={{ marginTop: 40 }}>Прогнози й поради довідкові й не замінюють консультацію лікаря-трихолога.</p>
    </div>
  );
}
