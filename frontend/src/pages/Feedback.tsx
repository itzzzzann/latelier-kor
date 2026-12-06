import { useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../api/client";
import { useToast } from "../components/kit";
import { Loading, useLoad } from "../components/ui";

const SCALE = ["Зовсім не згодна", "Радше ні", "Важко сказати", "Радше так", "Повністю згодна"];

function verdict(score: number): string {
  if (score >= 85) return "Відмінно";
  if (score >= 80) return "Добре";
  if (score >= 68) return "Вище середнього";
  if (score >= 50) return "Прийнятно, але є що покращити";
  return "Незручно – це важливий сигнал для нас";
}

/** Анкета зручності System Usability Scale: 10 тверджень, шкала 1–5. */
export default function Feedback() {
  const form = useLoad(() => get<{ items: string[]; last_score: number | null }>("/feedback/sus"));
  const toast = useToast();
  const [answers, setAnswers] = useState<(number | null)[]>(Array(10).fill(null));
  const [comment, setComment] = useState("");
  const [score, setScore] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  if (form.loading && !form.data) return <Loading />;
  const items = form.data?.items ?? [];
  const done = answers.filter((a) => a !== null).length;

  if (score !== null) {
    return (
      <div className="panel celebrate" style={{ maxWidth: 560, margin: "24px auto" }}>
        <h2>Дякуємо!</h2>
        <div className="big-left" style={{ margin: "18px 0 6px" }}>{Math.round(score)}</div>
        <p className="muted">з 100 за шкалою SUS. {verdict(score)}.</p>
        <Link to="/profile" className="btn btn--primary" style={{ marginTop: 24 }}>Повернутися до профілю</Link>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }} className="stack">
      <div className="page-head">
        <h2>Наскільки зручно?</h2>
        <p className="muted">
          10 коротких тверджень, близько двох хвилин. Відповідай першим враженням – правильних відповідей немає.
          {form.data?.last_score != null ? ` Минулого разу: ${Math.round(form.data.last_score)} з 100.` : ""}
        </p>
      </div>
      <div className="steps">{answers.map((a, i) => <span key={i} className={a !== null ? "on" : ""} />)}</div>
      {items.map((text, i) => (
        <div key={i} className="section" style={{ opacity: answers[i] === null && i !== answers.findIndex((a) => a === null) ? 0.55 : 1, transition: "opacity .3s" }}>
          <p style={{ marginBottom: 14, fontSize: 18, fontWeight: 300 }}><span className="muted tiny num" style={{ marginRight: 10 }}>{i + 1}/10</span>{text}</p>
          <div className="choice" role="radiogroup" aria-label={text}>
            {SCALE.map((l, k) => (
              <button
                key={l}
                role="radio"
                aria-checked={answers[i] === k + 1}
                className={answers[i] === k + 1 ? "on" : ""}
                onClick={() => setAnswers(answers.map((a, j) => (j === i ? k + 1 : a)))}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="panel">
        <label className="field">
          <span>Що найбільше заважало або сподобалося? (необов’язково)</span>
          <textarea className="input" value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
      </div>
      <div className="row">
        <button
          className="btn btn--primary"
          disabled={done < 10 || busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await post<{ score: number }>("/feedback/sus", { answers, comment: comment || null });
              setScore(r.score);
              window.scrollTo({ top: 0 });
            } catch (e) {
              toast((e as Error).message, "error");
            } finally {
              setBusy(false);
            }
          }}
        >
          {done < 10 ? `Відповідей: ${done} з 10` : "Надіслати"}
        </button>
      </div>
    </div>
  );
}
