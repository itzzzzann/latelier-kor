import { Link } from "react-router-dom";
import { useAuth } from "../auth";
import { Comb } from "../components/kit";

const HOW: [string, string][] = [
  ["План під твоє волосся", "Процедури за типом, пористістю і звичками, з нагадуваннями. Будь-який крок можна змінити."],
  ["Відмітка в один дотик", "Зробила маску – торкнулася. Щоденник, нотатки й стрижки збираються самі."],
  ["Вимір за фото", "Раз на два тижні: фото ззаду з карткою в руці, чотири дотики – і довжина в сантиметрах."],
  ["Дата, а не здогадки", "Модель вчиться на твоїх вимірах і каже, коли буде до лопаток чи до талії, і чому саме тоді."],
];

/** Лендинг: фото волосся на весь екран, контурні пігулки, коротко і по суті. */
export default function Landing() {
  const { me } = useAuth();
  return (
    <>
      <section className="landing-hero">
        <img src="/img/hair-back.jpg" alt="" />
        <div className="landing-hero__top">
          <span className="brand">L’Atelier Kor</span>
          {me ? <Link className="btn btn--sm" to="/today">Відкрити</Link> : <Link className="btn btn--sm" to="/login">Увійти</Link>}
        </div>
        <div className="landing-hero__inner">
          <span className="pill pill--photo">План догляду</span>
          <span className="pill pill--photo">Щоденник</span>
          <span className="pill pill--photo">Вимір за фото</span>
          <Comb style={{ width: "min(420px, 70vw)", margin: "18px 0", transform: "rotate(-6deg)", filter: "drop-shadow(0 10px 16px rgba(20,10,4,.45))" }} />
          <span className="pill pill--photo">Прогноз довжини</span>
          <p style={{ marginTop: 26 }}>
            Догляд за волоссям, що росте за планом.
            <br />
            Знай, коли буде потрібна довжина, і що на неї впливає.
          </p>
          <div className="row" style={{ justifyContent: "center", marginTop: 14 }}>
            <Link className="btn btn--primary" to={me ? "/today" : "/register"}>{me ? "До застосунку" : "Почати безкоштовно"}</Link>
            <a className="btn" href="#how">Як це працює</a>
          </div>
        </div>
      </section>

      <section className="landing" id="how">
        <h2 style={{ maxWidth: "18ch" }}>Відрощувати волосся простіше, коли видно шлях.</h2>
        <div className="how">
          {HOW.map(([t, d]) => (
            <article key={t}>
              <h3 style={{ marginBottom: 8 }}>{t}</h3>
              <p className="muted small">{d}</p>
            </article>
          ))}
        </div>
        <div className="spread" style={{ marginTop: 56, borderTop: "1px solid var(--line)", paddingTop: 24 }}>
          <p className="muted tiny" style={{ maxWidth: "60ch" }}>Прогнози й поради довідкові й не замінюють консультацію трихолога. Фото волосся на сторінці згенеровано програмно.</p>
          <Link className="btn btn--primary" to={me ? "/today" : "/register"}>Скласти мій план</Link>
        </div>
      </section>
    </>
  );
}
