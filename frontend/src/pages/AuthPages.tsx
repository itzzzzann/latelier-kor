import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { post } from "../api/client";
import { useAuth } from "../auth";
import { Rings } from "../components/kit";
import { ErrorText, Field } from "../components/ui";

function AuthLayout({ title, accent, children }: { title: string; accent: string; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth__art">
        <Link to="/" className="brand">L’Atelier Kor</Link>
        <div style={{ maxWidth: 300, width: "100%", margin: "0 auto" }}>
          <Rings
            size={300}
            rings={[
              { key: "today", label: "Кроки сьогодні", value: 0.75, color: "var(--ring-today)" },
              { key: "care", label: "Регулярність", value: 0.86, color: "var(--ring-care)" },
              { key: "condition", label: "Стан волосся", value: 0.64, color: "var(--ring-condition)" },
            ]}
          />
        </div>
        <p className="muted" style={{ maxWidth: 340 }}>План догляду, щоденник і прогноз: коли волосся досягне потрібної довжини.</p>
      </div>
      <div className="auth__form">
        <h2 style={{ marginBottom: 28 }}>{title} {accent}</h2>
        {children}
      </div>
    </div>
  );
}

function strength(p: string): number {
  return [p.length >= 8, /\d/.test(p), /[a-zа-яіїєґ]/i.test(p), /[A-ZА-ЯІЇЄҐ]/.test(p) || /[^\w]/.test(p)].filter(Boolean).length;
}

/** Ф1 «Реєстрація» (процес 1, BR-15). */
export function Register() {
  const [f, setF] = useState({ display_name: "", email: "", password: "", consent_personal: false, consent_ai: false });
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<{ email: string; dev_token: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await post<{ email: string; dev_token: string | null }>("/auth/register", f);
      setSent(r);
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <AuthLayout title="Перевір" accent="пошту">
        <p>Ми надіслали лист на <b>{sent.email}</b>. Посилання в ньому діє 24 години.</p>
        {sent.dev_token && (
          <p className="notice">
            Пошту на сервері ще не налаштовано, тож можна <Link to={`/verify?token=${sent.dev_token}`}>підтвердити адресу одразу</Link>.
          </p>
        )}
      </AuthLayout>
    );
  }
  const s = strength(f.password);
  return (
    <AuthLayout title="Створи" accent="акаунт">
      <form className="stack" onSubmit={submit}>
        <Field label="Як до тебе звертатися">
          <input className="input" value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} />
        </Field>
        <Field label="E-mail">
          <input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="Пароль (від 8 символів, літери й цифри)">
          <input className="input" type="password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <div className="score">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= s ? "on" : ""} />)}</div>
        </Field>
        <label className="check">
          <input type="checkbox" checked={f.consent_personal} onChange={(e) => setF({ ...f, consent_personal: e.target.checked })} />
          Погоджуюся на обробку персональних даних
        </label>
        <label className="check">
          <input type="checkbox" checked={f.consent_ai} onChange={(e) => setF({ ...f, consent_ai: e.target.checked })} />
          Дозволяю оцінювати фото волосся моделлю. Можна змінити будь-коли в профілі.
        </label>
        <ErrorText>{err}</ErrorText>
        <div className="row">
          <button className="btn btn--dark" disabled={busy || !f.consent_personal}>Створити акаунт</button>
          <Link to="/login" className="muted small">Уже маю акаунт</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export function Login() {
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ email: "", password: "" });
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      const r = await post<{ access_token: string }>("/auth/login", f);
      const me = await signIn(r.access_token);
      nav(me.role === "ADMIN" ? "/admin" : me.has_active_plan ? "/today" : "/onboarding");
    } catch (x) {
      setErr((x as Error).message);
    }
  }
  return (
    <AuthLayout title="З поверненням" accent="">
      <form className="stack" onSubmit={submit}>
        <Field label="E-mail">
          <input className="input" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        </Field>
        <Field label="Пароль">
          <input className="input" type="password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        </Field>
        <ErrorText>{err}</ErrorText>
        <div className="row">
          <button className="btn btn--dark">Увійти</button>
          <Link to="/forgot" className="muted small">Забула пароль?</Link>
          <Link to="/register" className="muted small">Реєстрація</Link>
        </div>
      </form>
    </AuthLayout>
  );
}

export function Verify() {
  const [params] = useSearchParams();
  const { signIn } = useAuth();
  const nav = useNavigate();
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    const token = params.get("token");
    if (!token) return setErr("Немає токена в посиланні");
    post<{ access_token: string }>("/auth/verify", { token })
      .then((r) => signIn(r.access_token))
      .then(() => nav("/onboarding"))
      .catch((x) => setErr((x as Error).message));
  }, [params, signIn, nav]);
  return (
    <AuthLayout title="Підтвердження" accent="пошти">
      {err ? <ErrorText>{err}</ErrorText> : <p className="muted">Перевіряємо посилання…</p>}
    </AuthLayout>
  );
}

export function Forgot() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  return (
    <AuthLayout title="Новий пароль" accent="">
      {done ? (
        <p>Якщо акаунт існує, ми надіслали лист із посиланням (дійсне 1 годину).</p>
      ) : (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            await post("/auth/forgot", { email }).catch(() => undefined);
            setDone(true);
          }}
        >
          <Field label="E-mail">
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <button className="btn btn--dark">Надіслати посилання</button>
        </form>
      )}
    </AuthLayout>
  );
}

export function Reset() {
  const [params] = useSearchParams();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  return (
    <AuthLayout title="Новий пароль" accent="">
      {ok ? (
        <p>
          Пароль змінено. <Link to="/login">Увійти</Link>
        </p>
      ) : (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await post("/auth/reset", { token: params.get("token"), new_password: pw });
              setOk(true);
            } catch (x) {
              setErr((x as Error).message);
            }
          }}
        >
          <Field label="Новий пароль">
            <input className="input" type="password" required value={pw} onChange={(e) => setPw(e.target.value)} />
          </Field>
          <ErrorText>{err}</ErrorText>
          <button className="btn btn--dark">Зберегти</button>
        </form>
      )}
    </AuthLayout>
  );
}
