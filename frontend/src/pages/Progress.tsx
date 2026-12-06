import { Link, useSearchParams } from "react-router-dom";
import { get, openPdf } from "../api/client";
import type { CheckIn, Forecast, Profile, Recommendation } from "../api/types";
import AdviceCard from "../components/AdviceCard";
import AuthImage from "../components/AuthImage";
import ForecastChart from "../components/ForecastChart";
import { BeforeAfter, Empty, HairPhoto } from "../components/kit";
import { Loading, Score, fmtNum, useLoad } from "../components/ui";

const longDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric" }) : "—");
const shortDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString("uk-UA", { day: "numeric", month: "long" }) : "—");

function Why({ f }: { f: Forecast }) {
  const fx = f.factors ?? {};
  const v = fx.velocity_cm_month ?? f.velocity_cm_month ?? null;
  const reg = fx.regularity ?? f.regularity ?? null;
  const rows: [string, string][] = [];
  if (v != null) rows.push(["Швидкість росту", `Твоє волосся росте приблизно на ${fmtNum(v)} см на місяць. ${v >= 1.25 ? "Це не менше за середнє (близько 1,25 см)." : "Це трохи повільніше за середнє (близько 1,25 см)."}`]);
  if (reg != null) rows.push(["Регулярність догляду", reg >= 0.6 ? `За два тижні виконано ${Math.round(reg * 100)} % кроків плану. Так тримати.` : `За два тижні виконано ${Math.round(reg * 100)} % кроків. Коли кроків більше, прогноз стає точнішим, а волосся менше ламається.`]);
  if (fx.haircuts_cm) rows.push(["Стрижки", `Зрізано ${fmtNum(fx.haircuts_cm)} см. Ці сантиметри враховано: стрижка не виглядає як втрата.`]);
  if (fx.heat_unprotected_share) rows.push(["Гаряче укладання", `${Math.round(fx.heat_unprotected_share * 100)} % укладань за місяць – без термозахисту. Це прискорює посічення кінчиків.`]);
  if (fx.split_ends) rows.push(["Кінчики", `Стан кінчиків на останньому фото: ${fx.split_ends} з 5.`]);
  rows.push(["Чому діапазон дат", "Кожен вимір трохи неточний, а ріст нерівномірний. Тому дата – це найімовірніший день, а діапазон – де вона опиниться майже напевно. Що більше чекінів, то він вужчий."]);
  return (
    <div className="list">
      {rows.map(([h, t]) => (
        <div key={h}>
          <b>{h}</b>
          <p className="muted small" style={{ marginTop: 2 }}>{t}</p>
        </div>
      ))}
    </div>
  );
}

/** «Прогрес»: прогноз простими словами, поради та історія чекінів з порівнянням «до / після». */
export default function Progress() {
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get("tab") as "forecast" | "advice" | "history") ?? "forecast";
  const f = useLoad(() => get<Forecast>("/forecast"));
  const profile = useLoad(() => get<Profile | null>("/profile"));
  const recs = useLoad(() => get<Recommendation[]>("/recommendations?include_closed=true"));
  const checkins = useLoad(() => get<CheckIn[]>("/checkins"));

  const d = f.data;
  const done = (checkins.data ?? []).filter((c) => c.status === "DONE");
  const withPhotos = done.filter((c) => c.photos.length);
  const fresh = (recs.data ?? []).filter((r) => r.status === "NEW");
  const target = profile.data?.goal?.target_length_cm ?? d?.target_length_cm ?? null;
  const current = d?.last_length_cm ?? profile.data?.base_length_cm ?? null;
  const daysSince = done[0]?.completed_at ? Math.floor((Date.now() - +new Date(done[0].completed_at)) / 864e5) : null;

  return (
    <div className="stack">
      <div className="page-head spread">
        <h2>Прогрес</h2>
        <Link to="/checkin" className="btn btn--primary">Новий чекін</Link>
      </div>
      {daysSince != null && daysSince >= 14 && (
        <div className="notice">Минуло {daysSince} днів від останнього виміру – саме час для нового чекіну.</div>
      )}

      <div className="tabs" role="tablist">
        {([["forecast", "Прогноз"], ["advice", `Поради${fresh.length ? ` · ${fresh.length}` : ""}`], ["history", "Історія"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setSp(k === "forecast" ? {} : { tab: k })}>{l}</button>
        ))}
      </div>

      {tab === "forecast" && (
        <>
          {f.loading && !d && <Loading />}
          {d?.status === "DEFERRED" && (
            <div className="panel">
              <Empty title="Прогноз ще формується" text={`${d.message ?? ""} ${d.missing ? `Потрібно ще ${d.missing.check_ins > 0 ? `${d.missing.check_ins} чекін(и)` : ""}${d.missing.check_ins > 0 && d.missing.days > 0 ? " і " : ""}${d.missing.days > 0 ? `${d.missing.days} дн. спостережень` : ""}.` : ""}`}>
                <Link to="/checkin" className="btn btn--primary">Зробити чекін</Link>
              </Empty>
            </div>
          )}
          {d?.status === "READY" && (
            <div className="split">
              <div className="split__sticky">
                <HairPhoto current={current} target={target} caption={`${fmtNum(current)} см зараз`} />
              </div>
              <div>
                <p className="muted">{fmtNum(d.target_length_cm, 0)} см, найімовірніше,</p>
                <div className="big" style={{ margin: "8px 0 14px" }}>{longDate(d.goal_date)}</div>
                <p className="lead">Майже напевно – між {shortDate(d.goal_date_lo)} і {longDate(d.goal_date_hi)}</p>
                {d.deviation_flag && (
                  <p className="notice" style={{ marginTop: 20 }}>
                    Останній вимір {d.deviation_cm! > 0 ? "більший" : "менший"} за очікуваний на {fmtNum(Math.abs(d.deviation_cm ?? 0))} см.{" "}
                    {fresh.length > 0 && <button className="link" onClick={() => setSp({ tab: "advice" })}>Що можна змінити</button>}
                  </p>
                )}
                {d.is_stale && <p className="muted tiny" style={{ marginTop: 10 }}>Показано останній збережений прогноз.</p>}
                <div className="kpis" style={{ marginTop: 32 }}>
                  <div><span className="muted tiny">Остання довжина</span><b className="num">{fmtNum(d.last_length_cm)} см</b><span className="muted tiny">{shortDate(d.last_date)}</span></div>
                  <div><span className="muted tiny">Ріст за місяць</span><b className="num">{fmtNum(d.velocity_cm_month)} см</b><span className="muted tiny">у середньому ~1,25</span></div>
                  <div><span className="muted tiny">Чекінів</span><b className="num">{done.length}</b><span className="muted tiny">кожен уточнює прогноз</span></div>
                </div>
                <div style={{ marginTop: 28 }}>
                  <ForecastChart f={d} height={240} />
                  <p className="muted tiny" style={{ marginTop: 6 }}>Точки – твої виміри, пунктир – прогноз, заливка – де довжина буде майже напевно.</p>
                </div>
                <details className="more" style={{ marginTop: 20 }}>
                  <summary>Чому саме ця дата?</summary>
                  <div><Why f={d} /></div>
                </details>
                <details className="more">
                  <summary>Звіт для друку</summary>
                  <div><button className="btn btn--sm" onClick={() => openPdf("/reports/progress.pdf")}>Завантажити PDF</button></div>
                </details>
              </div>
            </div>
          )}
        </>
      )}

      {tab === "advice" && (
        <div className="stack">
          {recs.loading && !recs.data && <Loading />}
          {recs.data && recs.data.length === 0 && (
            <div className="panel"><Empty title="Порад поки немає" text="Вони з’являються після чекіну, якщо щось можна покращити. Це добрий знак." /></div>
          )}
          <div style={{ maxWidth: 720 }}>
            {[...fresh, ...(recs.data ?? []).filter((r) => r.status !== "NEW")].map((r) => (
              <AdviceCard key={r.id} r={r} onChange={() => { void recs.reload(); }} />
            ))}
          </div>
        </div>
      )}

      {tab === "history" && (
        <div className="stack">
          {checkins.loading && !checkins.data && <Loading />}
          {done.length === 0 && checkins.data && (
            <div className="panel"><Empty title="Ще немає чекінів" text="Три фото і вимір займають кілька хвилин. Через два тижні можна буде порівняти «до» і «після»."><Link to="/checkin" className="btn btn--primary">Зробити перший чекін</Link></Empty></div>
          )}
          {withPhotos.length >= 2 && (
            <div className="panel" style={{ marginBottom: 24 }}>
              <h3 style={{ marginBottom: 12 }}>До і після</h3>
              <div style={{ maxWidth: 420 }}>
                <BeforeAfter
                  labels={[shortDate(withPhotos[withPhotos.length - 1].completed_at), shortDate(withPhotos[0].completed_at)]}
                  before={<AuthImage path={`/checkins/${withPhotos[withPhotos.length - 1].id}/photos/${withPhotos[withPhotos.length - 1].photos[0].id}`} alt="Перший чекін" />}
                  after={<AuthImage path={`/checkins/${withPhotos[0].id}/photos/${withPhotos[0].photos[0].id}`} alt="Останній чекін" />}
                />
              </div>
              <p className="muted tiny" style={{ marginTop: 8 }}>Потягни повзунок, щоб порівняти перший і останній чекін.</p>
            </div>
          )}
          {done.length > 0 && (
            <div className="list" style={{ maxWidth: 720 }}>
              {done.map((c, k) => {
                const prev = done[k + 1]?.measurement?.length_cm;
                const diff = prev != null && c.measurement ? c.measurement.length_cm - prev : null;
                return (
                  <div key={c.id} className="spread">
                    <div>
                      <b>{shortDate(c.measurement?.measured_on ?? c.completed_at)}</b>
                      <div className="muted tiny">{c.measurement?.source === "AI_ASSISTED" ? "з оцінкою фото" : c.measurement?.source === "PHOTO_CALIBRATED" ? "виміряно за фото" : "вимір вручну"}</div>
                    </div>
                    <div className="row">
                      <Score value={c.measurement?.split_ends_score} />
                      <span className="num">{fmtNum(c.measurement?.length_cm)} см</span>
                      {diff != null && <span className={`tag ${diff >= 0 ? "tag--ok" : ""}`}>{diff >= 0 ? "+" : "−"}{fmtNum(Math.abs(diff))}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

    </div>
  );
}
