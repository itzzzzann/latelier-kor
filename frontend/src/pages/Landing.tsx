import { Link } from "react-router-dom";
import { useAuth } from "../auth";

/** Лендинг (рис. 6.3, а): журнальний розворот, фото в арці, бейдж «45 см». */
export default function Landing() {
  const { me } = useAuth();
  return (
    <div className="landing">
      <header className="spread">
        <div className="eyebrow" style={{ color: "var(--charcoal)" }}>L’ATELIER KOR</div>
        <div className="row">
          {me ? (
            <Link className="btn btn--dark btn--sm" to="/today">До застосунку</Link>
          ) : (
            <>
              <Link className="btn btn--ghost btn--sm" to="/login">Увійти</Link>
              <Link className="btn btn--sm" to="/register">Реєстрація</Link>
            </>
          )}
        </div>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">Догляд · трекінг · прогноз</div>
          <h1 style={{ margin: "20px 0 24px" }}>
            Волосся, що росте <span className="accent">за планом</span>, не навмання
          </h1>
          <p className="muted" style={{ maxWidth: 480, fontSize: 17 }}>
            Персональний план догляду, щоденник у один дотик, фото-чекіни і прогноз дати, коли ви досягнете бажаної довжини –
            з поясненням, що на неї впливає.
          </p>
          <div className="row" style={{ marginTop: 32 }}>
            <Link className="btn btn--dark" to={me ? "/today" : "/register"}>Створити план догляду</Link>
            <a className="btn" href="#how">Як це працює</a>
          </div>
        </div>
        <div style={{ position: "relative" }}>
          <div className="arch" style={{ minHeight: 460 }} />
          <div className="hero__badge">
            <div>
              <div style={{ fontSize: 30, fontWeight: 300 }}>45 см</div>
              <div className="muted small">до 30.04</div>
            </div>
          </div>
        </div>
      </section>

      <section id="how" className="grid grid-3" style={{ marginTop: 40 }}>
        {[
          ["01", "План", "Процедури, підібрані за типом і пористістю волосся, з нагадуваннями."],
          ["02", "Щоденник", "Відмітка кроку в один дотик, нотатки й самопочуття, облік стрижок."],
          ["03", "Чекін", "Раз на два тижні – три фото і вимір довжини, оцінка стану волосся."],
          ["04", "Прогноз", "Дата досягнення цілі з 95 % інтервалом і поради, коли щось іде не так."],
        ].map(([n, t, d]) => (
          <div key={n} className="card card--cream">
            <div className="accent" style={{ fontSize: 28 }}>{n}</div>
            <h3 style={{ margin: "8px 0" }}>{t}</h3>
            <p className="muted small" style={{ margin: 0 }}>{d}</p>
          </div>
        ))}
      </section>

      <p className="muted small" style={{ marginTop: 48 }}>
        Прогнози й поради мають довідковий характер і не є медичною консультацією.
      </p>
    </div>
  );
}
