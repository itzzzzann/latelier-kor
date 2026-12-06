import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { get, post } from "../api/client";
import type { Notice } from "../api/types";
import { useAuth } from "../auth";
import { Icon, Tour, type TourStep } from "./kit";

const NAV: [string, string, string][] = [
  ["/today", "Сьогодні", "today"],
  ["/plan", "План", "plan"],
  ["/progress", "Прогрес", "progress"],
  ["/profile", "Профіль", "profile"],
];

const TOUR: TourStep[] = [
  { target: "[data-tour=strand]", title: "Твоя довжина", text: "Пасмо показує, скільки вже відросло і скільки лишилося до цілі. Після кожного виміру воно оновлюється." },
  { target: "[data-tour=steps]", title: "Кроки на сьогодні", text: "Торкнися кружечка, коли зробиш процедуру. Один дотик, без зайвих полів." },
  { target: "[data-tour=nav-progress]", title: "Прогрес", text: "Раз на два тижні – фото й вимір. Тут же прогноз дати і поради." },
  { target: "[data-tour=bell]", title: "Нагадування", text: "Сюди приходять нагадування про процедури й чекіни." },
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
        <Icon name="bell" />
        {unread > 0 && <span className="badge badge--pulse">{unread}</span>}
      </button>
      {open && (
        <div className="popover">
          <div className="spread" style={{ padding: "8px 12px" }}>
            <b>Сповіщення</b>
            {unread > 0 && (
              <button className="link small" onClick={async () => { await post("/notifications/read-all"); await load(); }}>
                Прочитати всі
              </button>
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
              {n.read ? <span style={{ width: 8, flex: "none" }} /> : <span className="unread-dot" />}
              <div>
                <div style={{ fontWeight: n.read ? 500 : 700 }}>{n.title}</div>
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
  return (
    <div className="shell">
      <aside className="side">
        <NavLink to="/today" className="brand"><Icon name="strand" size={26} /> L’Atelier Kor</NavLink>
        <nav aria-label="Розділи">
          {NAV.filter(([to]) => me?.role !== "ADMIN" || to === "/profile").map(([to, label, icon]) => (
            <NavLink key={to} to={to} data-tour={`nav-${icon}`}>
              <Icon name={icon} /> {label}
            </NavLink>
          ))}
          {me?.role === "ADMIN" && (
            <NavLink to="/admin"><Icon name="admin" /> Адмін</NavLink>
          )}
        </nav>
        <div className="side__foot muted small">{me?.display_name || me?.email}</div>
      </aside>
      <main className="main">
        <div className="topbar"><Bell /></div>
        <Outlet />
      </main>
      {me?.role !== "ADMIN" && loc.pathname === "/today" && <Tour steps={TOUR} storageKey={`lk_tour_${me?.user_id}`} />}
    </div>
  );
}
