import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { post } from "../api/client";
import { useAuth } from "../auth";
import { ErrorText, Field } from "../components/ui";

function AuthLayout({ title, accent, children }: { title: string; accent: string; children: ReactNode }) {
  return (
    <div className="auth">
      <div className="auth__art">
        <Link to="/" className="eyebrow" style={{ color: "var(--sand)", textDecoration: "none" }}>L’ATELIER KOR</Link>
        <div>
          <div className="arch" style={{ width: 220, minHeight: 300, marginBottom: 24 }} />
          <p style={{ maxWidth: 320, color: "rgba(245,242,236,.7)" }}>Відрощуйте волосся з планом, щоденником і прогнозом.</p>
        </div>
      </div>
      <div className="auth__form">
        <h2 style={{ fontSize: 36, marginBottom: 28 }}>
          {title} <span className="accent">{accent}</span>
        </h2>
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
      <AuthLayout title="Перевірте" accent="пошту">
        <p>Ми надіслали лист на <b>{sent.email}</b>. Посилання для підтвердження дійсне 24 години.</p>
        {sent.dev_token && (
          <p className="notice">
            Режим розробки: <Link to={`/verify?token=${sent.dev_token}`}>підтвердити e-mail зараз</Link>
          </p>
        )}
      </AuthLayout>
    );
  }
  const s = strength(f.password);
  return (
    <AuthLayout title="Створіть" accent="акаунт">
      <form className="stack" onSubmit={submit}>
        <Field label="Ім’я">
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
          Погоджуюся на обробку персональних даних (обов’язково)
        </label>
        <label className="check">
          <input type="checkbox" checked={f.consent_ai} onChange={(e) => setF({ ...f, consent_ai: e.target.checked })} />
          Дозволяю оцінювати фото волосся ШІ-сервісом (можна змінити в налаштуваннях)
        </label>
        <ErrorText>{err}</ErrorText>
        <div className="row">
          <button className="btn btn--dark" disabled={busy || !f.consent_personal}>Зареєструватися</button>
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
    <AuthLayout title="З поверненням" accent="до ательє">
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
          <Link to="/forgot" className="muted small">Забули пароль?</Link>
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
    <AuthLayout title="Підтвердження" accent="e-mail">
      {err ? <ErrorText>{err}</ErrorText> : <p className="muted">Перевіряємо посилання…</p>}
    </AuthLayout>
  );
}

export function Forgot() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  return (
    <AuthLayout title="Відновлення" accent="пароля">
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
    <AuthLayout title="Новий" accent="пароль">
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
