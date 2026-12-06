import { useEffect, useRef, useState, type MouseEvent } from "react";
import { blobUrl } from "../api/client";
import { fmtNum } from "./ui";

export const CARD_CM = 8.56;
type P = [number, number];
export interface Calibration { photo_id: string; ref: [P, P]; hair: [P, P]; ref_cm: number }

const STEPS = [
  { label: "лівий край картки", color: "#f2c14e" },
  { label: "правий край картки", color: "#f2c14e" },
  { label: "маківку", color: "#cbb8f2" },
  { label: "кінчики найдовшого пасма", color: "#cbb8f2" },
];
const d = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Вимір за фото: чотири дотики – два краї банківської картки і дві точки на волоссі. */
export default function MeasureTool({ path, photoId, onChange }: { path: string; photoId: string; onChange: (c: Calibration | null, cm: number | null) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [pts, setPts] = useState<P[]>([]);
  const img = useRef<HTMLImageElement>(null);

  useEffect(() => {
    let url: string | null = null;
    blobUrl(path).then((u) => { url = u; setSrc(u); }).catch(() => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [path]);

  useEffect(() => {
    if (pts.length === 4) {
      const ref: [P, P] = [pts[0], pts[1]];
      const hair: [P, P] = [pts[2], pts[3]];
      const rp = d(...ref);
      onChange({ photo_id: photoId, ref, hair, ref_cm: CARD_CM }, rp > 0 ? Math.round((d(...hair) * CARD_CM * 10) / rp) / 10 : null);
    } else onChange(null, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pts]);

  function click(e: MouseEvent<HTMLDivElement>) {
    if (!img.current || pts.length >= 4) return;
    const r = img.current.getBoundingClientRect();
    const k = img.current.naturalWidth / r.width;
    setPts([...pts, [Math.round((e.clientX - r.left) * k), Math.round((e.clientY - r.top) * k)]]);
  }

  const nw = img.current?.naturalWidth || 1;
  const nh = img.current?.naturalHeight || 1;
  const cm = pts.length === 4 ? (d(pts[2], pts[3]) * CARD_CM) / d(pts[0], pts[1]) : null;

  return (
    <div className="stack">
      <p className="small">
        {pts.length < 4 ? (
          <>Торкнися: <b style={{ color: "var(--berry)" }}>{STEPS[pts.length].label}</b> ({pts.length + 1} з 4)</>
        ) : (
          <>Вийшло <b className="num" style={{ color: "var(--berry)" }}>{fmtNum(cm)} см</b>. Якщо схоже на правду – зберігай.</>
        )}
      </p>
      <div className="measure" onClick={click} style={{ maxWidth: 440 }}>
        {src ? <img ref={img} src={src} alt="Фото для виміру" draggable={false} onLoad={() => setPts([...pts])} /> : <div className="skeleton" style={{ aspectRatio: "3 / 4" }} />}
        {src && (
          <svg viewBox={`0 0 ${nw} ${nh}`} preserveAspectRatio="none">
            {pts.length >= 2 && <line x1={pts[0][0]} y1={pts[0][1]} x2={pts[1][0]} y2={pts[1][1]} stroke="#f2c14e" strokeWidth={nw / 150} />}
            {pts.length >= 4 && <line x1={pts[2][0]} y1={pts[2][1]} x2={pts[3][0]} y2={pts[3][1]} stroke="#cbb8f2" strokeWidth={nw / 150} strokeDasharray={`${nw / 60} ${nw / 90}`} />}
            {pts.map((p, i) => (
              <circle key={i} cx={p[0]} cy={p[1]} r={nw / 55} fill={STEPS[i].color} stroke="#261a33" strokeWidth={nw / 300} />
            ))}
          </svg>
        )}
      </div>
      <div className="row">
        {pts.length > 0 && <button className="btn btn--sm" onClick={() => setPts(pts.slice(0, -1))}>Скасувати точку</button>}
        {pts.length > 0 && <button className="btn btn--sm btn--ghost" onClick={() => setPts([])}>Почати заново</button>}
      </div>
    </div>
  );
}
