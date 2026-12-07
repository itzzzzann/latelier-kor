import { useEffect, useRef, useState } from "react";
import { Modal } from "./kit";

type Angle = "BACK" | "SIDE" | "ENDS";

/** Підказки для кожного ракурсу: однакові умови зйомки роблять чекіни порівнянними
    (WO 2023/019150 A1: знімок пасма з фіксованої відстані). */
const GUIDE: Record<Angle, { title: string; tips: string[] }> = {
  BACK: { title: "Фото ззаду", tips: ["Голова в овалі, плечі на лінії", "Картка біля волосся – для виміру", "1–1,5 м, денне світло"] },
  SIDE: { title: "Фото збоку", tips: ["Профіль у рамці, волосся на плечі", "Обличчя система розмиє сама"] },
  ENDS: { title: "Кінчики крупним планом", tips: ["Кінчики в рамці, на світлому тлі", "Телефон за 5–7 см", "Без спалаху"] },
};

/** Камера з рамкою-підказкою поверх відео. Без доступу до камери – звичайний вибір файлу. */
export default function Camera({ angle, open, onClose, onShot }: { angle: Angle; open: boolean; onClose: () => void; onShot: (f: File) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    setErr(null);
    setReady(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErr("Камера в цьому браузері недоступна. Обери фото з галереї.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: angle === "SIDE" ? "user" : "environment", width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().then(() => setReady(true));
        }
      })
      .catch(() => setErr("Немає дозволу на камеру. Дозволь доступ у браузері або обери фото з галереї."));
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [open, angle]);

  function shoot() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")?.drawImage(v, 0, 0);
    c.toBlob((b) => b && onShot(new File([b], `${angle.toLowerCase()}.jpg`, { type: "image/jpeg" })), "image/jpeg", 0.92);
  }

  const g = GUIDE[angle];
  return (
    <Modal open={open} onClose={onClose} title={g.title} wide>
      {err ? (
        <p className="notice">{err}</p>
      ) : (
        <div className="cam">
          <video ref={video} playsInline muted />
          <svg className="cam__guide" viewBox="0 0 300 400" preserveAspectRatio="xMidYMid meet" aria-hidden>
            {angle === "ENDS" ? (
              <>
                <rect x="50" y="110" width="200" height="180" rx="14" />
                <text x="150" y="100" textAnchor="middle">кінчики в рамці</text>
              </>
            ) : angle === "BACK" ? (
              <>
                <ellipse cx="150" cy="110" rx="52" ry="64" />
                <path d="M40 300c10-70 50-100 110-100s100 30 110 100" />
                <rect x="186" y="236" width="56" height="35" rx="4" strokeDasharray="5 5" />
                <text x="214" y="290" textAnchor="middle">картка</text>
              </>
            ) : (
              <>
                <path d="M120 60c40 0 64 30 64 70 0 25-10 40-6 55l14 22-20 6c0 22-12 32-40 30M110 230c-20 30-30 60-30 100" />
              </>
            )}
          </svg>
        </div>
      )}
      <ul className="muted small" style={{ margin: "12px 0", paddingLeft: 18 }}>
        {g.tips.map((t) => <li key={t}>{t}</li>)}
      </ul>
      <div className="row">
        {!err && <button className="btn btn--primary" disabled={!ready} onClick={shoot}>Зняти</button>}
        <label className="btn">
          З галереї
          <input type="file" accept="image/jpeg,image/png" hidden onChange={(e) => e.target.files?.[0] && onShot(e.target.files[0])} />
        </label>
      </div>
    </Modal>
  );
}
