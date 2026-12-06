import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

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

const CAT_NAME: Record<string, string> = { WASH: "миття", CONDITION: "догляд", MASK: "маска", OIL: "олія", SCALP: "шкіра голови", PROTECT: "захист", TRIM: "стрижка" };
export const catName = (c: string) => CAT_NAME[c] ?? "";

const SHORT: Record<string, string> = {
  WASH: "Миття", CONDITIONER: "Кондиціонер", MASK_REPAIR: "Маска", MASK_MOIST: "Зволоження", OIL_ENDS: "Олія на кінчики",
  OIL_PREWASH: "Олійне обгортання", SCALP_MASSAGE: "Масаж голови", SCALP_SERUM: "Сироватка", HEAT_PROTECT: "Термозахист",
  SILK_SLEEP: "Шовк на ніч", CURL_CREAM: "Крем для кучерів", CLARIFY: "Очищення", TRIM: "Підрізання",
};
/** Коротка назва процедури для пігулки на фото. */
export const shortName = (code: string, full: string) => SHORT[code] ?? (full.length > 18 ? full.split(" ")[0] : full);

/** «2 травня 2027» без «р.» – щоб дата не розривалася. */
export const longDate = (s?: string | null) => {
  if (!s) return "—";
  const d = new Date(s);
  return `${d.toLocaleDateString("uk-UA", { day: "numeric", month: "long" })}\u00a0${d.getFullYear()}`;
};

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
          <button className="icon-btn modal__close" onClick={onClose} aria-label="Закрити" >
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

/* ---------------- зони довжини ---------------- */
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

/** Гребінець – позначка «ти тут» на фото волосся. */
export function Comb({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <svg className={className} style={style} viewBox="0 0 400 74" aria-hidden>
      <defs>
        <linearGradient id="comb-g" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#3a2418" />
          <stop offset="1" stopColor="#1e120b" />
        </linearGradient>
      </defs>
      <path d="M8 6 H392 a6 6 0 0 1 6 6 V30 H2 V12 a6 6 0 0 1 6 -6 Z" fill="url(#comb-g)" />
      {Array.from({ length: 38 }, (_, i) => {
        const x = 8 + i * 10.2;
        const long = i > 4 && i < 33;
        return <rect key={i} x={x} y={29} width={6.2} height={long ? 42 : 30} rx={2.5} fill="url(#comb-g)" />;
      })}
      <text x="200" y="23" textAnchor="middle" fontSize="12" fill="#c9ab83" fontFamily="Onest, sans-serif" letterSpacing="1.5">l’atelier kor</text>
    </svg>
  );
}

const HAIR_END = 0.8; // частка висоти фото, де закінчуються кінчики

/** Фото волосся як шкала довжини: кінчики на фото = ціль, гребінець = поточна довжина,
    нижче гребінця – притінена частина, яка ще відросте. */
export function HairPhoto({
  current, target, children, caption, src = "/img/hair-back.jpg", style,
}: { current: number | null; target: number | null; children?: ReactNode; caption?: ReactNode; src?: string; style?: CSSProperties }) {
  const goal = target ?? (current != null ? current + 10 : 45);
  const frac = current != null ? Math.min(1, Math.max(0.05, current / goal)) * HAIR_END : null;
  const z = ZONES.filter(([v]) => v < goal - 2 && v > (current ?? 0) + 1).slice(-1)[0];
  return (
    <div className="hair" style={style} role="img" aria-label={current != null ? `Зараз ${current} см, ціль ${goal} см` : "Фото волосся"}>
      <img src={src} alt="" />
      {frac != null && <div className="hair__veil" style={{ top: `${frac * 100}%` }} />}
      {z && (
        <>
          <div className="hair__line" style={{ top: `${(z[0] / goal) * HAIR_END * 100}%` }} />
          <span className="hair__label" style={{ top: `${(z[0] / goal) * HAIR_END * 100}%` }}>{toZone(z[1])}</span>
        </>
      )}
      <div className="hair__line" style={{ top: `${HAIR_END * 100}%`, borderTopStyle: "solid" }} />
      <span className="hair__label" style={{ top: `${HAIR_END * 100}%` }}>ціль · {String(goal).replace(".", ",")} см</span>
      {frac != null && <Comb className="hair__comb" style={{ top: `${frac * 100}%` }} />}
      {children && <div className="hair__pills">{children}</div>}
      {caption && <div className="hair__caption">{caption}</div>}
    </div>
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
      {text && <p className="muted" style={{ marginBottom: 20 }}>{text}</p>}
      {children}
    </div>
  );
}
