import { useEffect, useState } from "react";
import { apiGet } from "../api/client";

/** Тимчасовий лендинг каркаса: перевіряє зв’язок із API. Повний лендинг – етап 8. */
export default function Landing() {
  const [api, setApi] = useState<"…" | "ok" | "недоступний">("…");

  useEffect(() => {
    apiGet<{ status: string }>("/health")
      .then((r) => setApi(r.status === "ok" ? "ok" : "недоступний"))
      .catch(() => setApi("недоступний"));
  }, []);

  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "64px 32px" }}>
      <p style={{ letterSpacing: "0.2em", fontSize: 12 }}>L’ATELIER KOR</p>
      <h1 style={{ fontSize: 64, fontWeight: 300, lineHeight: 1.05, margin: "24px 0" }}>
        Волосся, що росте <span className="accent">за планом</span>,<br />не навмання
      </h1>
      <p style={{ maxWidth: 520, lineHeight: 1.6 }}>
        План догляду, щоденник, фото-чекіни та прогноз дати досягнення бажаної довжини.
      </p>
      <button className="btn btn--dark">Створити план догляду</button>
      <p style={{ marginTop: 48, fontSize: 13, opacity: 0.6 }}>API: {api}</p>
    </main>
  );
}
