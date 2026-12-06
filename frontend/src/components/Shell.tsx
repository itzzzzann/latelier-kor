import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { get, post } from "../api/client";
import type { Notice } from "../api/types";
import { useAuth } from "../auth";
import { Icon, Tour, type TourStep } from "./kit";

const NAV: [string, string][] = [
  ["/today", "Сьогодні"],
  ["/plan", "План"],
  ["/progress", "Прогрес"],
  ["/profile", "Профіль"],
];

const TOUR: TourStep[] = [
  { target: "[data-tour=hair]", title: "Твоє волосся як шкала", text: "Кінчики на фото – твоя ціль. Гребінець показує, де ти зараз, а притінене – те, що ще відросте." },
  { target: "[data-tour=steps]", title: "Кроки на сьогодні", text: "Торкнися пігулки, коли зробиш процедуру. Один дотик – і готово." },
  { target: "[data-tour=nav]", title: "Чотири розділи", text: "Сьогодні, план, прогрес із чекінами й прогнозом, профіль. Більше нічого шукати не треба." },
  { target: "[data-tour=bell]", title: "Нагадування", text: "Тут з’являються нагадування про процедури й чекіни." },
];

/** Старі посилання зі сповіщень ведуть на нові розділи. */
export function mapLink(link: string): string {
  if (link.startsWith("/forecast") || link.startsWith("/reports/progress")) return "/progress";
  if (link.startsWith("/advice")) return "/progress?tab=advice";
  if (link.startsWith("/diary")) return "/today";
  if (link.startsWith("/account")) return "/profile";
  return link;
}

function Bell() {
  const [list, setList] = useState<Notice[]>([]);
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  const loc = useLocation();
  const box = useRef<HTMLDivElement>(null);
  const load = useCallback(() => get<Notice[]>("/notifications").then(setList).catch(() => undefined), []);
  useEffect(() => { void load(); }, [load, loc.pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const unread = list.filter((n) => !n.read).length;
  return (
    <div ref={box} style={{ position: "relative" }}>
      <button className="icon-btn" data-tour="bell" aria-label={`Сповіщення${unread ? `, нових: ${unread}` : ""}`} onClick={() => setOpen((o) => !o)}>
        <Icon name="bell" size={19} />
        {unread > 0 && <span className="badge">{unread}</span>}
      </button>
      {open && (
        <div className="popover">
          <div className="spread" style={{ padding: "8px 12px" }}>
            <span>Сповіщення</span>
            {unread > 0 && (
              <button className="link small" onClick={async () => { await post("/notifications/read-all"); await load(); }}>Прочитати всі</button>
            )}
          </div>
          {list.length === 0 && <p className="muted small" style={{ padding: 12 }}>Поки тихо. Нагадування про процедури й чекіни з’являться тут.</p>}
          {list.slice(0, 30).map((n) => (
            <div
              key={n.id}
              className="popover__item"
              onClick={async () => {
                if (!n.read) await post(`/notifications/${n.id}/read`);
                setOpen(false);
                if (n.link) nav(mapLink(n.link));
                void load();
              }}
            >
              {n.read ? <span style={{ width: 7, flex: "none" }} /> : <span className="unread-dot" />}
              <div>
                <div style={{ fontWeight: n.read ? 400 : 500 }}>{n.title}</div>
                <div className="muted small">{n.body}</div>
                <div className="muted tiny">{new Date(n.created_at).toLocaleString("uk-UA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Shell() {
  const { me } = useAuth();
  const loc = useLocation();
  const admin = me?.role === "ADMIN";
  const items: [string, string][] = admin ? [["/admin", "Адміністрування"], ["/profile", "Профіль"]] : NAV;
  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to={admin ? "/admin" : "/today"} className="brand">L’Atelier Kor</NavLink>
        <nav className="nav" aria-label="Розділи" data-tour="nav">
          {items.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
        </nav>
        <div className="topbar__right"><Bell /></div>
      </header>
      <main className="main">
        <Outlet />
      </main>
      {!admin && loc.pathname === "/today" && <Tour steps={TOUR} storageKey={`lk_tour2_${me?.user_id}`} />}
    </div>
  );
}
