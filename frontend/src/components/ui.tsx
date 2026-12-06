import { useCallback, useEffect, useState, type ReactNode } from "react";

export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fn());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, error, loading, reload: load, setData };
}

export function PageHead({ eyebrow, title, accent, children }: { eyebrow?: string; title: string; accent?: string; children?: ReactNode }) {
  return (
    <div className="page-head spread">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h2 style={{ marginTop: 8 }}>
          {title} {accent && <span className="accent">{accent}</span>}
        </h2>
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint, dark }: { label: string; value: ReactNode; hint?: ReactNode; dark?: boolean }) {
  return (
    <div className={`card stat ${dark ? "card--dark" : ""}`}>
      <div className="eyebrow" style={dark ? { color: "var(--sand)" } : undefined}>{label}</div>
      <div className="stat__value">{value}</div>
      {hint && <div className="muted small">{hint}</div>}
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
    </div>
  );
}

export function Choice<T extends string>({ value, options, onChange }: { value: T | null; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="choice">
      {options.map(([v, l]) => (
        <button type="button" key={v} className={v === value ? "on" : ""} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export function Score({ value }: { value: number | null | undefined }) {
  return (
    <span className="score" title={value ? `${value} з 5` : "немає оцінки"}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={value && i <= value ? "on" : ""} />
      ))}
    </span>
  );
}

export function Loading() {
  return <p className="muted">Завантаження…</p>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? <p className="error">{children}</p> : null;
}

export const fmtDate = (s?: string | null) => (s ? new Date(s).toLocaleDateString("uk-UA") : "—");
export const fmtNum = (n?: number | null, d = 1) => (n === null || n === undefined ? "—" : n.toFixed(d).replace(".", ","));
export const pct = (n?: number | null) => (n === null || n === undefined ? "—" : `${Math.round(n * 100)} %`);
