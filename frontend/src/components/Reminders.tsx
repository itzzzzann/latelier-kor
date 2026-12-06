import { useEffect, useState } from "react";
import { del, get, patch, post } from "../api/client";
import { currentSubscription, disablePush, enablePush, pushSupported } from "../api/push";
import { useAuth } from "../auth";
import { useToast } from "./kit";

/** Канали нагадувань: стрічка в застосунку, сповіщення пристрою (PWA), Telegram, пошта. */
export default function Reminders() {
  const { me, reload } = useAuth();
  const toast = useToast();
  const [device, setDevice] = useState<boolean | null>(null);
  const [tg, setTg] = useState<{ available: boolean; linked: boolean } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void currentSubscription().then((s) => setDevice(!!s)).catch(() => setDevice(false));
    void get<{ available: boolean; linked: boolean }>("/telegram/status").then(setTg).catch(() => setTg(null));
  }, []);

  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    const t = setInterval(async () => {
      n++;
      const s = await get<{ available: boolean; linked: boolean }>("/telegram/status").catch(() => null);
      if (s?.linked) {
        setTg(s);
        setWaiting(false);
        toast("Telegram під’єднано");
        void reload();
      } else if (n > 60) setWaiting(false);
    }, 3000);
    return () => clearInterval(t);
  }, [waiting, reload, toast]);

  if (!me) return null;
  const has = (c: string) => me.notify_channels.includes(c);
  async function setChannel(c: string, on: boolean) {
    try {
      await patch("/me", { notify_channels: on ? [...me!.notify_channels.filter((x) => x !== c), c] : me!.notify_channels.filter((x) => x !== c) });
      await reload();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <div className="stack">
      <label className="check">
        <input type="checkbox" checked={has("PUSH")} onChange={(e) => setChannel("PUSH", e.target.checked)} />
        <span>
          Нагадування про процедури й чекіни
          <span className="muted tiny" style={{ display: "block" }}>з’являються під дзвіночком у застосунку</span>
        </span>
      </label>

      <div className="spread">
        <span>
          На цьому пристрої
          <span className="muted tiny" style={{ display: "block" }}>
            {pushSupported() ? "як звичайне сповіщення телефону чи комп’ютера" : "браузер не підтримує; на iPhone спершу «На екран Додому»"}
          </span>
        </span>
        {pushSupported() && (
          device ? (
            <button className="btn btn--sm btn--ghost" disabled={busy} onClick={async () => { setBusy(true); await disablePush(); setDevice(false); setBusy(false); toast("Сповіщення на пристрої вимкнено"); }}>Вимкнути</button>
          ) : (
            <button
              className="btn btn--sm"
              disabled={busy || !has("PUSH")}
              title={has("PUSH") ? "" : "Спершу увімкни нагадування"}
              onClick={async () => {
                setBusy(true);
                try { await enablePush(); setDevice(true); toast("Сповіщення увімкнено"); } catch (e) { toast((e as Error).message, "error"); }
                setBusy(false);
              }}
            >
              Увімкнути
            </button>
          )
        )}
      </div>

      {tg?.available && (
        <div className="spread">
          <span>
            Telegram
            <span className="muted tiny" style={{ display: "block" }}>{tg.linked ? "нагадування приходять у чат з ботом" : waiting ? "відкрий бота і натисни «Почати»…" : "нагадування в месенджер"}</span>
          </span>
          {tg.linked ? (
            <button className="btn btn--sm btn--ghost" onClick={async () => { await del("/telegram/link"); setTg({ ...tg, linked: false }); void reload(); toast("Telegram від’єднано"); }}>Від’єднати</button>
          ) : (
            <button
              className="btn btn--sm"
              onClick={async () => {
                try {
                  const { url } = await post<{ url: string }>("/telegram/link");
                  window.open(url, "_blank", "noopener");
                  setWaiting(true);
                } catch (e) {
                  toast((e as Error).message, "error");
                }
              }}
            >
              Під’єднати
            </button>
          )}
        </div>
      )}

      <label className="check">
        <input type="checkbox" checked={has("EMAIL")} onChange={(e) => setChannel("EMAIL", e.target.checked)} />
        <span>
          На пошту
          <span className="muted tiny" style={{ display: "block" }}>підсумок тижня і важливі зміни прогнозу</span>
        </span>
      </label>
    </div>
  );
}
