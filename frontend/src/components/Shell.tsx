import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { get } from "../api/client";
import type { Notice } from "../api/types";
import { useAuth } from "../auth";

const NAV: [string, string][] = [
  ["/today", "Сьогодні"],
  ["/plan", "План догляду"],
  ["/diary", "Щоденник"],
  ["/checkin", "Чекін"],
  ["/forecast", "Прогноз"],
  ["/advice", "Поради"],
  ["/notifications", "Сповіщення"],
  ["/account", "Акаунт"],
];

export default function Shell() {
  const { me, signOut } = useAuth();
  const nav = useNavigate();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    get<Notice[]>("/notifications")
      .then((n) => setUnread(n.filter((x) => !x.read).length))
      .catch(() => undefined);
  }, []);

  return (
    <div className="shell">
      <aside className="side">
        <div className="side__brand">L’ATELIER KOR</div>
        <nav>
          {NAV.map(([to, label]) => (
            <NavLink key={to} to={to}>
              {label}
              {to === "/notifications" && unread > 0 && <span className="badge">{unread}</span>}
            </NavLink>
          ))}
          {me?.role === "ADMIN" && <NavLink to="/admin">Адмін-панель</NavLink>}
        </nav>
        <div className="side__foot">
          <div>{me?.display_name || me?.email}</div>
          <button
            className="link"
            style={{ color: "var(--sand)", marginTop: 8 }}
            onClick={async () => {
              await signOut();
              nav("/");
            }}
          >
            Вийти
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}
