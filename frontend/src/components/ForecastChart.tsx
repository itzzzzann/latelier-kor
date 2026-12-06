import type { Forecast } from "../api/types";

/** Графік фактичних вимірів, прогнозу і 95 % інтервалу (рис. 6.5, а; формули 2.9–2.10). */
export default function ForecastChart({ f, height = 280 }: { f: Forecast; height?: number }) {
  const W = 760;
  const H = height;
  const pad = { l: 40, r: 16, t: 16, b: 28 };
  const pts = [
    ...f.actual.map((a) => ({ d: +new Date(a.day), v: a.length_cm })),
    ...f.points.flatMap((p) => [
      { d: +new Date(p.day), v: p.lo_cm },
      { d: +new Date(p.day), v: p.hi_cm },
    ]),
  ];
  if (f.target_length_cm) pts.push({ d: pts[0]?.d ?? Date.now(), v: f.target_length_cm });
  if (pts.length < 2) return <p className="muted">Недостатньо даних для графіка.</p>;
  const d0 = Math.min(...pts.map((p) => p.d));
  const d1 = Math.max(...pts.map((p) => p.d));
  const v0 = Math.floor(Math.min(...pts.map((p) => p.v)) - 1);
  const v1 = Math.ceil(Math.max(...pts.map((p) => p.v)) + 1);
  const X = (d: number) => pad.l + ((W - pad.l - pad.r) * (d - d0)) / Math.max(d1 - d0, 1);
  const Y = (v: number) => H - pad.b - ((H - pad.t - pad.b) * (v - v0)) / Math.max(v1 - v0, 1);
  const band =
    f.points.length > 1
      ? f.points.map((p, i) => `${i ? "L" : "M"}${X(+new Date(p.day))},${Y(p.hi_cm)}`).join(" ") +
        [...f.points].reverse().map((p) => `L${X(+new Date(p.day))},${Y(p.lo_cm)}`).join(" ") +
        "Z"
      : "";
  const line = (arr: { d: number; v: number }[]) => arr.map((p, i) => `${i ? "L" : "M"}${X(p.d)},${Y(p.v)}`).join(" ");
  const ticks = Array.from({ length: 5 }, (_, i) => v0 + ((v1 - v0) * i) / 4);
  const months: number[] = [];
  const m = new Date(d0);
  m.setDate(1);
  while (+m <= d1) {
    if (+m >= d0) months.push(+m);
    m.setMonth(m.getMonth() + 2);
  }
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Графік прогнозу довжини">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={Y(t)} y2={Y(t)} stroke="#CBB8F2" strokeOpacity="0.35" />
          <text x={4} y={Y(t) + 4}>{Math.round(t)}</text>
        </g>
      ))}
      {months.map((d) => (
        <text key={d} x={X(d)} y={H - 8} textAnchor="middle">
          {new Date(d).toLocaleDateString("uk-UA", { month: "short", year: "2-digit" })}
        </text>
      ))}
      {band && <path d={band} fill="#CBB8F2" fillOpacity="0.45" />}
      {f.points.length > 1 && (
        <path d={line(f.points.map((p) => ({ d: +new Date(p.day), v: p.length_cm })))} fill="none" stroke="#8E2F5E" strokeDasharray="5 4" strokeWidth="1.5" />
      )}
      {f.target_length_cm && (
        <g>
          <line x1={pad.l} x2={W - pad.r} y1={Y(f.target_length_cm)} y2={Y(f.target_length_cm)} stroke="#8E2F5E" strokeOpacity="0.5" />
          <text x={W - pad.r} y={Y(f.target_length_cm) - 6} textAnchor="end">ціль {f.target_length_cm} см</text>
        </g>
      )}
      <path d={line(f.actual.map((a) => ({ d: +new Date(a.day), v: a.length_cm })))} fill="none" stroke="#261A33" strokeWidth="2" />
      {f.actual.map((a) => (
        <circle key={a.day} cx={X(+new Date(a.day))} cy={Y(a.length_cm)} r="4.5" fill="#261A33" />
      ))}
      {f.goal_date && f.target_length_cm && <circle cx={X(+new Date(f.goal_date))} cy={Y(f.target_length_cm)} r="6" fill="none" stroke="#261A33" strokeWidth="2" />}
    </svg>
  );
}
