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
};
export function Icon({ name, size = 22 }: { name: keyof typeof PATHS | string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={PATHS[name] ?? PATHS.spark} />
    </svg>
  );
}

const CAT_ICON: Record<string, string> = { WASH: "🫧", CONDITION: "🌿", MASK: "🍯", OIL: "💧", SCALP: "💆", PROTECT: "🛡️", TRIM: "✂️" };
export const catIcon = (c: string) => CAT_ICON[c] ?? "✨";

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
const COLORS = ["#8e2f5e", "#cbb8f2", "#f2c14e", "#4f8a62", "#9b82d9"];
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

export function Strand({ current, target, height = 340 }: { current: number | null; target: number | null; height?: number }) {
  const maxCm = Math.max(target ?? 0, current ?? 0, 40) + 8;
  const W = 420;
  const top = 14;
  const s = (height - top - 10) / maxCm;
  const Y = (cm: number) => top + cm * s;
  const cx = 130;
  const h = Math.min(s, 5.4); // горизонтальний масштаб силуету, щоб плечі вмістилися
  const wave = (from: number, to: number) => {
    let d = `M${cx},${Y(from)}`;
    let y = Y(from);
    let k = 0;
    const end = Y(to);
    while (y < end - 0.5) {
      const ny = Math.min(end, y + 34);
      const dx = k % 2 ? -9 : 9;
      d += ` C${cx + dx},${y + (ny - y) / 3} ${cx + dx},${y + (2 * (ny - y)) / 3} ${cx},${ny}`;
      y = ny;
      k++;
    }
    return d;
  };
  const side = (k: 1 | -1) => {
    const x = (cm: number) => cx + k * cm * h;
    return `M${x(4)},${Y(20)} L${x(4.5)},${Y(25)} Q${x(6)},${Y(28)} ${x(17)},${Y(29.5)} Q${x(20)},${Y(31)} ${x(19.5)},${Y(40)} L${x(14)},${Y(64)} Q${x(13)},${Y(70)} ${x(16)},${Y(80)} L${x(16)},${Y(maxCm + 4)}`;
  };
  const cur = current ?? 0;
  const near = (v: number) => target != null && Math.abs(v - target) < 3;
  const zones = ZONES.filter(([v]) => v <= maxCm - 2);
  const goalZone = target != null ? ZONES.find(([v]) => near(v)) : undefined;
  const lx = 268;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} role="img" aria-label={`Довжина ${cur} см${target ? `, ціль ${target} см` : ""}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <defs>
        <clipPath id="strand-clip"><rect x="0" y="0" width={W} height={height} rx="16" /></clipPath>
      </defs>
      <g clipPath="url(#strand-clip)">
        {/* силует зі спини */}
        <g fill="none" stroke="#ddd5ea" strokeWidth="2">
          <ellipse cx={cx} cy={Y(10)} rx={8.5 * h} ry={10.5 * s} fill="#f6f4fa" />
          <path d={side(-1)} />
          <path d={side(1)} />
        </g>
        {/* зони */}
        {zones.map(([v, n]) => {
          const passed = cur >= v - 1;
          return (
            <g key={v}>
              <line x1={cx + 12} x2={lx - 12} y1={Y(v)} y2={Y(v)} stroke={passed ? "#8e2f5e" : "#cbb8f2"} strokeOpacity={passed ? 0.5 : 0.8} strokeDasharray="3 5" />
              <circle cx={lx - 6} cy={Y(v)} r="5" fill={passed ? "#8e2f5e" : "#fff"} stroke={passed ? "#8e2f5e" : "#cbb8f2"} strokeWidth="2" />
              {!near(v) && (
                <text x={lx + 6} y={Y(v) + 5} fontSize="14" fontWeight={passed ? 700 : 500} fill={passed ? "#261a33" : "#5c4f6b"} fontFamily="Manrope, sans-serif">{n}</text>
              )}
            </g>
          );
        })}
        {target != null && (
          <g>
            <line x1={cx - 40} x2={W - 6} y1={Y(target)} y2={Y(target)} stroke="#8e2f5e" strokeWidth="1.5" />
            <text x={lx + 6} y={Y(target) - 8} fontSize="14" fontWeight="700" fill="#8e2f5e" fontFamily="Manrope, sans-serif">
              ціль · {String(target).replace(".", ",")} см
            </text>
            {goalZone && (
              <text x={lx + 6} y={Y(target) + 18} fontSize="13" fill="#5c4f6b" fontFamily="Manrope, sans-serif">{toZone(goalZone[1])}</text>
            )}
          </g>
        )}
        {/* пасмо: залишок до цілі пунктиром, наявна довжина – суцільно, з анімацією росту */}
        {target != null && target > cur && <path className="strand__ghost" d={wave(cur, target)} />}
        {cur > 0 && <path className="strand__hair strand__grow" pathLength={1} strokeDasharray="1" style={{ ["--len" as string]: 1 }} d={wave(0, cur)} />}
        {cur > 0 && (
          <g>
            <circle cx={cx} cy={Y(cur)} r="9" fill="#8e2f5e" />
            <text x={cx - 18} y={Y(cur) + 5} textAnchor="end" fontSize="15" fontWeight="700" fill="#261a33" fontFamily="Unbounded, sans-serif">
              {String(Math.round(cur * 10) / 10).replace(".", ",")}
            </text>
          </g>
        )}
      </g>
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
export function Empty({ icon, title, text, children }: { icon: string; title: string; text?: ReactNode; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="cat">{icon}</div>
      <h3>{title}</h3>
      {text && <p className="muted small" style={{ margin: "6px auto 16px", maxWidth: 42 + "ch" }}>{text}</p>}
      {children}
    </div>
  );
}
