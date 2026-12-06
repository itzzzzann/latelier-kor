import { Link } from "react-router-dom";
import { get, openPdf, post } from "../api/client";
import type { Forecast } from "../api/types";
import ForecastChart from "../components/ForecastChart";
import { Loading, PageHead, Stat, fmtDate, fmtNum, pct, useLoad } from "../components/ui";

/** Ф6 «Прогноз» (процес 5, рис. 6.5, а): дата цілі з 95 % інтервалом, графік, «Чому так?». */
export default function ForecastPage() {
  const f = useLoad(() => get<Forecast>("/forecast"));
  if (f.loading && !f.data) return <Loading />;
  const d = f.data;
  if (!d) return <p className="error">{f.error}</p>;

  if (d.status === "DEFERRED") {
    return (
      <div>
        <PageHead eyebrow="Процес 5" title="Прогноз" accent="відрощування" />
        <div className="card card--cream">
          <h3>Прогноз з’явиться після ще кількох вимірів</h3>
          <p className="muted">{d.message}</p>
          {d.missing && (
            <p className="small">
              Бракує: {d.missing.check_ins > 0 && `${d.missing.check_ins} чекін(ів)`}
              {d.missing.check_ins > 0 && d.missing.days > 0 && " і "}
              {d.missing.days > 0 && `${d.missing.days} дн. спостережень`}
            </p>
          )}
          <Link to="/checkin" className="btn btn--dark">Пройти чекін</Link>
        </div>
      </div>
    );
  }
  const fx = d.factors ?? {};
  const factors: [string, string, string][] = [
    ["Регулярність догляду", pct(fx.regularity), (fx.regularity ?? 1) < 0.6 ? "нижче норми 60 %" : "у нормі"],
    ["Швидкість росту", `${fmtNum(fx.velocity_cm_month, 2)} см/міс`, "середня – 1,25 см/міс"],
    ["Зрізано стрижками", `${fmtNum(fx.haircuts_cm)} см`, "враховано у формулі (2.1)"],
    ["Гаряче укладання без захисту", pct(fx.heat_unprotected_share), "за 30 днів"],
    ["Стан кінчиків", fx.split_ends ? `${fx.split_ends} / 5` : "—", "за останнім чекіном"],
  ];

  return (
    <div className="stack">
      <PageHead eyebrow="Процес 5" title="Прогноз" accent="відрощування">
        <div className="row">
          <button className="btn btn--sm" onClick={async () => f.setData(await post<Forecast>("/forecast/recompute"))}>Перерахувати</button>
          <button className="btn btn--sm btn--dark" onClick={() => openPdf("/reports/progress.pdf")}>Звіт П1 (PDF)</button>
        </div>
      </PageHead>
      {d.is_stale && <div className="notice">Показано останній збережений прогноз – він може бути неактуальним.</div>}
      {d.deviation_flag && (
        <div className="notice">
          <b style={{ fontWeight: 500 }}>Відхилення від прогнозу: {d.deviation_cm! > 0 ? "+" : ""}{fmtNum(d.deviation_cm)} см.</b>{" "}
          <Link to="/advice">Подивитися поради</Link>
        </div>
      )}
      <div className="grid grid-4">
        <Stat dark label={`Дата ${fmtNum(d.target_length_cm, 0)} см`} value={fmtDate(d.goal_date)} hint={`95 %: ${fmtDate(d.goal_date_lo)} – ${fmtDate(d.goal_date_hi)}`} />
        <Stat label="Швидкість росту" value={`${fmtNum(d.velocity_cm_month, 2)}`} hint={`см/міс ± ${fmtNum(d.sigma_cm_month, 2)}`} />
        <Stat label="Остання довжина" value={`${fmtNum(d.last_length_cm)} см`} hint={fmtDate(d.last_date)} />
        <Stat label="Регулярність" value={pct(d.regularity)} hint="за 14 днів" />
      </div>
      <div className="card">
        <h3>Фактичні виміри і прогноз</h3>
        <ForecastChart f={d} />
        <p className="muted small">Суцільна лінія – виміри, пунктир – прогноз, заливка – 95 % інтервал, коло – момент досягнення цілі.</p>
      </div>
      <div className="card card--cream">
        <h3>Чому так?</h3>
        {factors.map(([n, v, h]) => (
          <div key={n} className="spread" style={{ padding: "10px 0", borderTop: "1px solid rgba(200,182,166,.5)" }}>
            <span>{n}</span>
            <span>
              <b style={{ fontWeight: 500 }}>{v}</b> <span className="muted small">· {h}</span>
            </span>
          </div>
        ))}
      </div>
      <p className="muted small">Прогноз має довідковий характер і не є медичним висновком.</p>
    </div>
  );
}
