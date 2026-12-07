import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { get, openPdf } from "../api/client";
import type { CheckIn, Forecast, Profile, Recommendation } from "../api/types";
import AdviceCard from "../components/AdviceCard";
import AuthImage from "../components/AuthImage";
import ForecastChart from "../components/ForecastChart";
import { BeforeAfter, Empty, Icon, Modal, Strand } from "../components/kit";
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
  const [why, setWhy] = useState(false);
  const [even, setEven] = useState(true);
  const [chart, setChart] = useState(false);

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
        <Link to="/checkin" className="btn btn--primary"><Icon name="camera" size={18} /> Новий чекін</Link>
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
              <Empty icon="📏" title="Прогноз ще формується" text={`${d.message ?? ""} ${d.missing ? `Потрібно ще ${d.missing.check_ins > 0 ? `${d.missing.check_ins} чекін(и)` : ""}${d.missing.check_ins > 0 && d.missing.days > 0 ? " і " : ""}${d.missing.days > 0 ? `${d.missing.days} дн. спостережень` : ""}.` : ""}`}>
                <Link to="/checkin" className="btn btn--primary">Зробити чекін</Link>
              </Empty>
            </div>
          )}
          {d?.status === "READY" && (
            <>
              <section className="hero-today">
                <div className="panel" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 20 }}>
                  <div>
                    <p className="muted">{fmtNum(d.target_length_cm, 0)} см, найімовірніше,</p>
                    <div className="forecast-line" style={{ marginTop: 6 }}><b>{longDate(d.goal_date)}</b></div>
                    <p className="muted" style={{ marginTop: 12 }}>
                      Майже напевно – між {shortDate(d.goal_date_lo)} і {longDate(d.goal_date_hi)}
                    </p>
                  </div>
                  {d.deviation_flag && (
                    <div className="notice small">
                      Останній вимір {d.deviation_cm! > 0 ? "більший" : "менший"} за очікуваний на {fmtNum(Math.abs(d.deviation_cm ?? 0))} см.{" "}
                      {fresh.length > 0 && <button className="link" onClick={() => setSp({ tab: "advice" })}>Що можна змінити</button>}
                    </div>
                  )}
                  {d.is_stale && <p className="muted tiny">Показано останній збережений прогноз.</p>}
                  <div className="row">
                    <button className="btn btn--sm" onClick={() => setWhy(true)}>Чому саме ця дата?</button>
                    <button className="btn btn--sm btn--ghost" onClick={() => setChart(true)}>Графік</button>
                    <button className="btn btn--sm btn--ghost" onClick={() => openPdf("/reports/progress.pdf")}>Звіт у PDF</button>
                  </div>
                </div>
                <div className="panel"><Strand current={current} target={target} height={320} /></div>
              </section>
              <div className="grid grid-3">
                <div className="card"><div className="eyebrow">Остання довжина</div><div className="stat__value">{fmtNum(d.last_length_cm)} см</div><div className="muted tiny">{shortDate(d.last_date)}</div></div>
                <div className="card"><div className="eyebrow">Ріст за місяць</div><div className="stat__value">{fmtNum(d.velocity_cm_month)} см</div><div className="muted tiny">у середньому в людей близько 1,25 см</div></div>
                <div className="card"><div className="eyebrow">Чекінів зроблено</div><div className="stat__value">{done.length}</div><div className="muted tiny">кожен уточнює прогноз</div></div>
              </div>
            </>
          )}
        </>
      )}

      {tab === "advice" && (
        <div className="stack">
          {recs.loading && !recs.data && <Loading />}
          {recs.data && recs.data.length === 0 && (
            <div className="panel"><Empty icon="🌿" title="Порад поки немає" text="Вони з’являються після чекіну, якщо щось можна покращити. Це добрий знак." /></div>
          )}
          <div className="grid grid-2" style={{ alignItems: "start" }}>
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
            <div className="panel"><Empty icon="📸" title="Ще немає чекінів" text="Три фото і вимір займають кілька хвилин. Через два тижні можна буде порівняти «до» і «після»."><Link to="/checkin" className="btn btn--primary">Зробити перший чекін</Link></Empty></div>
          )}
          {withPhotos.length >= 2 && (
            <div className="panel">
              <h3 style={{ marginBottom: 12 }}>До і після</h3>
              {(() => {
                const first = withPhotos[withPhotos.length - 1];
                const last = withPhotos[0];
                // той самий ракурс на обох фото, якщо є
                const pa = last.photos.find((p) => first.photos.some((q) => q.angle === p.angle)) ?? last.photos[0];
                const pb = first.photos.find((q) => q.angle === pa.angle) ?? first.photos[0];
                return (
                  <div style={{ maxWidth: 420 }}>
                    <BeforeAfter
                      labels={[shortDate(first.completed_at), shortDate(last.completed_at)]}
                      before={<AuthImage path={`/checkins/${first.id}/photos/${pb.id}`} alt="Перший чекін" wb={even ? pb.meta?.wb : null} />}
                      after={<AuthImage path={`/checkins/${last.id}/photos/${pa.id}`} alt="Останній чекін" wb={even ? pa.meta?.wb : null} />}
                    />
                  </div>
                );
              })()}
              <label className="check small" style={{ marginTop: 12 }}>
                <input type="checkbox" checked={even} onChange={(e) => setEven(e.target.checked)} />
                Вирівняти кольори (баланс білого), щоб освітлення не заважало порівнянню
              </label>
              <p className="muted tiny" style={{ marginTop: 8 }}>Потягни повзунок, щоб порівняти перший і останній чекін.</p>
            </div>
          )}
          {done.length > 0 && (
            <div className="panel list">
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

      <Modal open={why} onClose={() => setWhy(false)} title="Чому саме ця дата?">{d && <Why f={d} />}</Modal>
      <Modal open={chart} onClose={() => setChart(false)} title="Виміри і прогноз" wide>
        {d && <ForecastChart f={d} />}
        <p className="muted tiny" style={{ marginTop: 8 }}>Точки – твої виміри. Пунктир – прогноз, заливка – діапазон, у якому довжина буде майже напевно.</p>
      </Modal>
    </div>
  );
}
