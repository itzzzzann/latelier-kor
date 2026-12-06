import { useNavigate } from "react-router-dom";
import { get, post } from "../api/client";
import type { Notice } from "../api/types";
import { Loading, PageHead, useLoad } from "../components/ui";

/** Центр сповіщень (N-02…N-09). */
export default function Notifications() {
  const list = useLoad(() => get<Notice[]>("/notifications"));
  const nav = useNavigate();
  const unread = list.data?.filter((n) => !n.read).length ?? 0;
  return (
    <div>
      <PageHead eyebrow="Центр" title="Сповіщення">
        {unread > 0 && (
          <button className="btn btn--sm" onClick={async () => { await post("/notifications/read-all"); await list.reload(); }}>
            Позначити всі прочитаними
          </button>
        )}
      </PageHead>
      {list.loading && <Loading />}
      {list.data?.length === 0 && <p className="muted">Сповіщень поки немає.</p>}
      <div className="card">
        {list.data?.map((n) => (
          <div
            key={n.id}
            className="row"
            style={{ padding: "14px 0", borderTop: "1px solid rgba(200,182,166,.35)", cursor: n.link ? "pointer" : "default", alignItems: "flex-start" }}
            onClick={async () => {
              if (!n.read) await post(`/notifications/${n.id}/read`);
              if (n.link) nav(n.link.replace("/reports/progress", "/forecast"));
              else await list.reload();
            }}
          >
            <span className={`tick ${n.read ? "" : "on"}`} style={{ width: 10, height: 10, marginTop: 7 }} />
            <div style={{ flex: 1 }}>
              <div className="spread">
                <b style={{ fontWeight: n.read ? 300 : 500 }}>{n.title}</b>
                <span className="muted small">{new Date(n.created_at).toLocaleString("uk-UA", { dateStyle: "short", timeStyle: "short" })}</span>
              </div>
              <div className="muted small">{n.body}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
