import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { del, get, openPdf, patch } from "../api/client";
import type { Me, Profile } from "../api/types";
import { useAuth } from "../auth";
import { Modal, toZone, useToast, zoneOf } from "../components/kit";
import { Field, fmtNum, useLoad } from "../components/ui";

const POROSITY: Record<string, string> = { LOW: "низька", MEDIUM: "середня", HIGH: "висока", UNKNOWN: "ще не визначена" };

/** Профіль: волосся і ціль, нагадування, приватність, документи, вихід. */
export default function Account() {
  const { me, reload, signOut } = useAuth();
  const toast = useToast();
  const profile = useLoad(() => get<Profile | null>("/profile"));
  const nav = useNavigate();
  const [name, setName] = useState(me?.display_name ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [typed, setTyped] = useState("");
  if (!me) return null;

  async function save(body: Partial<Me>, msg = "Збережено") {
    try {
      await patch("/me", body);
      await reload();
      toast(msg);
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  async function exportData() {
    const data = await get<unknown>("/me/export");
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "latelier-kor-data.json";
    a.click();
    URL.revokeObjectURL(url);
    toast("Файл з даними завантажено");
  }

  const p = profile.data;
  return (
    <div className="stack">
      <div className="page-head spread">
        <h2>Профіль</h2>
        <button className="btn btn--ghost btn--sm" onClick={async () => { await signOut(); nav("/"); }}>Вийти</button>
      </div>

      <div className="grid grid-2" style={{ alignItems: "start" }}>
        <div className="panel stack">
          <h3>Про тебе</h3>
          <Field label="Як до тебе звертатися">
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== (me.display_name ?? "") && save({ display_name: name }, "Ім’я збережено")} />
          </Field>
          <p className="muted small">{me.email}</p>
          {p && (
            <div className="card card--soft">
              <div className="spread">
                <b>Волосся і ціль</b>
                <Link to="/onboarding" className="small">Змінити</Link>
              </div>
              <p className="small" style={{ marginTop: 8 }}>
                Тип {p.hair_type}, пористість {POROSITY[p.porosity] ?? p.porosity}. На старті {fmtNum(p.base_length_cm)} см.
                Ціль – {fmtNum(p.goal?.target_length_cm)} см{zoneOf(p.goal?.target_length_cm) ? ` (${toZone(zoneOf(p.goal?.target_length_cm)!)})` : ""}
                {p.goal?.target_date ? ` до ${new Date(p.goal.target_date).toLocaleDateString("uk-UA", { day: "numeric", month: "long", year: "numeric" })}` : ""}.
              </p>
            </div>
          )}
        </div>

        <div className="panel stack">
          <h3>Нагадування</h3>
          {(["PUSH", "EMAIL"] as const).map((ch) => (
            <label key={ch} className="check">
              <input
                type="checkbox"
                checked={me.notify_channels.includes(ch)}
                onChange={(e) => save({ notify_channels: e.target.checked ? [...me.notify_channels, ch] : me.notify_channels.filter((c) => c !== ch) })}
              />
              <span>
                {ch === "PUSH" ? "У застосунку" : "На пошту"}
                <span className="muted tiny" style={{ display: "block" }}>{ch === "PUSH" ? "процедури, чекіни, нові поради" : "підсумок тижня і важливі зміни прогнозу"}</span>
              </span>
            </label>
          ))}
          <hr className="divider" />
          <h3>Приватність</h3>
          <label className="check">
            <input type="checkbox" checked={me.ai_consent} onChange={(e) => save({ ai_consent: e.target.checked }, e.target.checked ? "Оцінку фото увімкнено" : "Оцінку фото вимкнено")} />
            <span>
              Оцінювати фото моделлю
              <span className="muted tiny" style={{ display: "block" }}>Фото передаються сервісу оцінки лише на час аналізу. Без згоди вимір вводиться вручну.</span>
            </span>
          </label>
          <div className="row">
            <button className="btn btn--sm" onClick={exportData}>Завантажити мої дані</button>
          </div>
        </div>

        <div className="panel stack">
          <h3>Документи</h3>
          <p className="muted small">PDF для друку або щоб показати трихологу.</p>
          <div className="row">
            <button className="btn btn--sm" onClick={() => openPdf("/reports/progress.pdf")}>Звіт про прогрес</button>
            <button className="btn btn--sm" onClick={() => openPdf("/reports/weekly-plan.pdf")}>План на тиждень</button>
          </div>
          <hr className="divider" />
          <button
            className="link small"
            style={{ alignSelf: "flex-start" }}
            onClick={() => {
              try { localStorage.removeItem(`lk_tour_${me.user_id}`); } catch { /* ignore */ }
              nav("/today");
            }}
          >
            Показати підказки ще раз
          </button>
        </div>

        <div className="panel stack">
          <h3>Видалення акаунта</h3>
          <p className="muted small">Видалимо профіль, план, щоденник, фото, прогнози й поради. Відновити не вийде.</p>
          <button className="btn btn--danger btn--sm" style={{ alignSelf: "flex-start" }} onClick={() => setConfirmDelete(true)}>Видалити акаунт</button>
        </div>
      </div>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Видалити акаунт назавжди?">
        <p className="muted" style={{ marginBottom: 16 }}>Усі дані, зокрема фото чекінів, буде стерто. Щоб підтвердити, введи слово «видалити».</p>
        <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="видалити" />
        <div className="row" style={{ marginTop: 18 }}>
          <button
            className="btn btn--danger"
            disabled={typed.trim().toLowerCase() !== "видалити"}
            onClick={async () => { await del("/me"); await signOut(); nav("/"); }}
          >
            Видалити назавжди
          </button>
          <button className="btn btn--ghost" onClick={() => setConfirmDelete(false)}>Залишити акаунт</button>
        </div>
      </Modal>
    </div>
  );
}
