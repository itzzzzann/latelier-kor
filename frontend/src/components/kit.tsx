import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

/* ---------------- іконки ---------------- */
const PATHS: Record<string, string> = {
  today: "M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 100 8 4 4 0 000-8z",
  plan: "M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 011 1v13a1 1 0 01-1 1H5a1 1 0 01-1-1V6a1 1 0 011-1zM8 12h3M8 16h6",
  progress: "M4 19c3-1 4-5 6-9s4-6 10-6M4 19h16M14 4h6v6",
  profile: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6",
  bell: "M6 16V11a6 6 0 1112 0v5l2 2H4l2-2zM10 20a2 2 0 004 0",
  close: "M6 6l12 12M18 6L6 18",
  check: "M5 12.5l4.5 4.5L19 7.5",
  camera: "M4 8h3l2-3h6l2 3h3a1 1 0 011 1v10a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1zM12 17a4 4 0 100-8 4 4 0 000 8z",
  scissors: "M6 8a3 3 0 100-6 3 3 0 000 6zM6 22a3 3 0 100-6 3 3 0 000 6zM8.5 6.5L20 18M8.5 17.5L20 6",
  admin: "M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6l8-3z",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
  strand: "M12 2c-4 4 4 8 0 12s4 8 0 8",
  WASH: "M12 3c3 4 5 6.5 5 9a5 5 0 01-10 0c0-2.5 2-5 5-9z",
  CONDITION: "M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7",
  MASK: "M6 9h12v10a1 1 0 01-1 1H7a1 1 0 01-1-1V9zM5 6h14v3H5z",
  OIL: "M12 4c2.5 3.5 4 5.5 4 7.5a4 4 0 01-8 0C8 9.5 9.5 7.5 12 4zM10 12a2 2 0 002 2",
  SCALP: "M4 14a8 8 0 0116 0M7 14v4M10 14v5M14 14v5M17 14v4",
  PROTECT: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z",
  TRIM: "M6 8a3 3 0 100-6 3 3 0 000 6zM6 22a3 3 0 100-6 3 3 0 000 6zM8.5 6.5L20 18M8.5 17.5L20 6",
};
export function Icon({ name, size = 22 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name] ?? PATHS.spark} />
    </svg>
  );
}

/** Лінійна іконка категорії процедури. */
export const catIcon = (c: string) => <Icon name={PATHS[c] ? c : "spark"} size={18} />;

/* ---------------- модальне вікно (на телефоні – шторка знизу) ---------------- */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("input, textarea, select, button:not(.modal__close)")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      prev?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`modal ${wide ? "modal--wide" : ""}`} role="dialog" aria-modal="true">
        <div className="modal__head">
          <h3 style={{ fontSize: 22 }}>{title}</h3>
          <button className="icon-btn modal__close" onClick={onClose} aria-label="Закрити" style={{ background: "var(--pearl)" }}>
            <Icon name="close" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------------- тости ---------------- */
interface ToastItem { id: number; text: ReactNode; kind: "ok" | "error" }
const ToastCtx = createContext<(text: ReactNode, kind?: "ok" | "error") => void>(() => undefined);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const show = useCallback((text: ReactNode, kind: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x.slice(-2), { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === "error" ? 5000 : 2800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind === "error" ? "toast--error" : ""}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------------- конфеті ---------------- */
const COLORS = ["#e5486f", "#f2a33a", "#3c8fd9", "#1d1d1b"];
export function Confetti({ run }: { run: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!run) return;
    setOn(true);
    const t = setTimeout(() => setOn(false), 3200);
    return () => clearTimeout(t);
  }, [run]);
  if (!on || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
  return (
    <div className="confetti" aria-hidden>
      {Array.from({ length: 70 }, (_, i) => (
        <i
          key={`${run}-${i}`}
          style={{
            left: `${(i * 37) % 100}%`,
            background: COLORS[i % COLORS.length],
            animationDuration: `${1.8 + ((i * 13) % 12) / 10}s`,
            animationDelay: `${((i * 7) % 10) / 20}s`,
            transform: `rotate(${i * 29}deg)`,
          }}
        />
      ))}
    </div>
  );
}

/* ---------------- пасмо: довжина як образ ---------------- */
export const ZONES: [number, string][] = [
  [30, "плечі"],
  [45, "лопатки"],
  [55, "середина спини"],
  [65, "талія"],
  [80, "стегна"],
];

const ZONE_TO: Record<string, string> = {
  "плечі": "до плечей", "лопатки": "до лопаток", "середина спини": "до середини спини", "талія": "до талії", "стегна": "до стегон",
};
/** «до лопаток» тощо. */
export const toZone = (z: string) => ZONE_TO[z] ?? z;

/** Найближча зона, якої довжина вже сягнула (для текстів «до лопаток»). */
export function zoneOf(cm: number | null | undefined): string | null {
  if (cm == null) return null;
  let z: string | null = null;
  for (const [v, n] of ZONES) if (cm >= v - 1) z = n;
  return z;
}
export function nextZone(cm: number | null | undefined): [number, string] | null {
  if (cm == null) return null;
  return ZONES.find(([v]) => v - 1 > cm) ?? null;
}

/** Лінійка довжини: заповнено до поточної довжини, далі – до цілі, збоку зони. */
export function Strand({ current, target, height = 340 }: { current: number | null; target: number | null; height?: number }) {
  const maxCm = Math.ceil((Math.max(target ?? 0, current ?? 0, 40) + 6) / 5) * 5;
  const W = 300;
  const top = 10;
  const s = (height - top - 14) / maxCm;
  const Y = (cm: number) => top + cm * s;
  const bx = 86; // вісь лінійки
  const cur = current ?? 0;
  const near = (v: number) => target != null && Math.abs(v - target) < 3.5;
  const nearCur = (v: number) => cur > 0 && Math.abs(v - cur) < 3.5;
  const f = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
  return (
    <svg className="ruler" viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`Довжина ${f(cur)} см${target ? `, ціль ${f(target)} см` : ""}`}>
      {Array.from({ length: maxCm + 1 }, (_, cm) => {
        const major = cm % 5 === 0;
        return (
          <g key={cm}>
            <line x1={bx - (major ? 14 : 7)} x2={bx - 2} y1={Y(cm)} y2={Y(cm)} stroke={major ? "#a29d95" : "#d5d1ca"} strokeWidth="1" />
            {major && cm % 10 === 0 && <text x={bx - 20} y={Y(cm) + 4} textAnchor="end">{cm}</text>}
          </g>
        );
      })}
      <rect x={bx} y={Y(0)} width="8" height={Y(maxCm) - Y(0)} rx="4" fill="#ecebe7" />
      {target != null && target > cur && (
        <rect x={bx} y={Y(cur)} width="8" height={Y(target) - Y(cur)} fill="none" stroke="#1d1d1b" strokeWidth="1" strokeDasharray="2 3" rx="4" />
      )}
      {cur > 0 && <rect className="ruler__fill" x={bx} y={Y(0)} width="8" height={Y(cur) - Y(0)} rx="4" fill="#1d1d1b" />}
      {ZONES.filter(([v]) => v <= maxCm).map(([v, n]) => {
        const passed = cur >= v - 1;
        if (near(v) || nearCur(v)) return null;
        return (
          <g key={v}>
            <line x1={bx + 14} x2={bx + 26} y1={Y(v)} y2={Y(v)} stroke={passed ? "#1d1d1b" : "#d5d1ca"} />
            <text x={bx + 32} y={Y(v) + 4} style={{ fill: passed ? "#1d1d1b" : undefined }}>{n}</text>
          </g>
        );
      })}
      {target != null && (
        <g>
          <line x1={bx - 2} x2={bx + 26} y1={Y(target)} y2={Y(target)} stroke="#1d1d1b" strokeWidth="1.5" />
          <text x={bx + 32} y={Y(target) + 4} style={{ fill: "#1d1d1b", fontWeight: 500 }}>ціль {f(target)} см</text>
        </g>
      )}
      {cur > 0 && (
        <g>
          <circle cx={bx + 4} cy={Y(cur)} r="7" fill="#fff" stroke="#1d1d1b" strokeWidth="2" />
          <text x={bx + 32} y={Y(cur) + 5} style={{ fill: "#1d1d1b", fontSize: 15, fontWeight: 500 }}>{f(cur)} см</text>
        </g>
      )}
    </svg>
  );
}

/* ---------------- кільця стану (як «Активність» у годиннику) ---------------- */
export interface RingValue { key: string; label: string; value: number | null; color: string }
/** Концентричні кільця, value – частка 0..1 (null – ще немає даних, лише доріжка). */
export function Rings({ rings, size = 220, stroke, gap, animate = true }: { rings: RingValue[]; size?: number; stroke?: number; gap?: number; animate?: boolean }) {
  const w = stroke ?? size * 0.1;
  const g = gap ?? Math.max(1.5, w * 0.16);
  const c = size / 2;
  return (
    <svg className="rings" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={rings.map((r) => `${r.label}: ${r.value == null ? "немає даних" : Math.round(r.value * 100) + "%"}`).join(", ")}>
      {rings.map((r, i) => {
        const rad = c - w / 2 - i * (w + g);
        if (rad <= w / 2) return null;
        const full = 2 * Math.PI * rad;
        const v = Math.max(0, Math.min(1, r.value ?? 0));
        return (
          <g key={r.key} transform={`rotate(-90 ${c} ${c})`}>
            <circle className="rings__track" cx={c} cy={c} r={rad} stroke={r.color} strokeWidth={w} />
            {v > 0 && (
              <circle
                className={`rings__arc ${animate ? "rings__arc--grow" : ""}`}
                cx={c} cy={c} r={rad} stroke={r.color} strokeWidth={w}
                strokeDasharray={full} strokeDashoffset={full * (1 - Math.max(v, 0.005))}
                style={{ ["--full" as string]: full, animationDelay: `${0.15 + i * 0.12}s` }}
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}

/* ---------------- знайомство з застосунком: підсвітка елементів ---------------- */
export interface TourStep { target: string; title: string; text: string }

export function Tour({ steps, storageKey, startSignal }: { steps: TourStep[]; storageKey: string; startSignal?: number }) {
  const [i, setI] = useState<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    let seen = false;
    try { seen = localStorage.getItem(storageKey) === "1"; } catch { /* приватний режим */ }
    if (!seen || startSignal) {
      const t = setTimeout(() => setI(0), 900);
      return () => clearTimeout(t);
    }
  }, [storageKey, startSignal]);

  const visible = steps.filter((s) => document.querySelector(s.target));
  const step = i !== null ? visible[i] : null;

  useLayoutEffect(() => {
    if (!step) return;
    const el = document.querySelector(step.target);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    const upd = () => setRect(el.getBoundingClientRect());
    const t = setTimeout(upd, 350);
    window.addEventListener("resize", upd);
    window.addEventListener("scroll", upd, true);
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", upd);
      window.removeEventListener("scroll", upd, true);
    };
  }, [step]);

  function finish() {
    try { localStorage.setItem(storageKey, "1"); } catch { /* ignore */ }
    setI(null);
    setRect(null);
  }
  if (!step || !rect || i === null) return null;
  const pad = 8;
  const below = rect.bottom + 200 < window.innerHeight;
  const left = Math.min(Math.max(16, rect.left), window.innerWidth - 336);
  return (
    <>
      <div className="tour-hole" style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
      <div className="tour-tip" role="dialog" aria-live="polite" style={below ? { top: rect.bottom + 16, left } : { bottom: window.innerHeight - rect.top + 16, left }}>
        <h3>{step.title}</h3>
        <p className="muted small">{step.text}</p>
        <div className="spread" style={{ marginTop: 14 }}>
          <div className="tour-dots">{visible.map((_, k) => <i key={k} className={k === i ? "on" : ""} />)}</div>
          <div className="row">
            <button className="btn btn--ghost btn--sm" onClick={finish}>Пропустити</button>
            <button className="btn btn--primary btn--sm" onClick={() => (i + 1 < visible.length ? setI(i + 1) : finish())}>
              {i + 1 < visible.length ? "Далі" : "Почати"}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

/* ---------------- порівняння «до / після» ---------------- */
export function BeforeAfter({ before, after, labels }: { before: ReactNode; after: ReactNode; labels: [string, string] }) {
  const [x, setX] = useState(50);
  const ref = useRef<HTMLDivElement>(null);
  const move = (clientX: number) => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setX(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  };
  return (
    <div
      ref={ref}
      className="ba"
      onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture?.(e.pointerId); move(e.clientX); }}
      onPointerMove={(e) => e.buttons && move(e.clientX)}
      role="slider"
      aria-label="Порівняння до і після"
      aria-valuenow={Math.round(x)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") setX((v) => Math.max(0, v - 5));
        if (e.key === "ArrowRight") setX((v) => Math.min(100, v + 5));
      }}
    >
      {before}
      <div className="ba__after" style={{ clipPath: `inset(0 0 0 ${x}%)` }}>{after}</div>
      <div className="ba__handle" style={{ left: `${x}%` }} />
      <span className="ba__label" style={{ left: 12 }}>{labels[0]}</span>
      <span className="ba__label" style={{ right: 12 }}>{labels[1]}</span>
    </div>
  );
}

/* ---------------- порожній стан ---------------- */
export function Empty({ title, text, children }: { icon?: string; title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {text && <p className="muted small" style={{ margin: "6px auto 16px", maxWidth: 42 + "ch" }}>{text}</p>}
      {children}
    </div>
  );
}
