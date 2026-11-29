"use client";
import { useCallback, useEffect, useState } from "react";
import { Bell, Calendar, Pill, FlaskConical, MessageSquare, CreditCard, CheckCheck, Trash2, Settings } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface NotificationRow {
  id: string; type: string; title: string; body: string | null;
  read: boolean; created_at: string;
}
interface Pref { type: string; enabled: boolean; }

const typeMeta = (t: string): { icon: React.ElementType; color: string } => {
  if (t.startsWith("appointment")) return { icon: Calendar, color: "bg-health-100 text-health-700" };
  if (t === "prescription" || t === "refill_request") return { icon: Pill, color: "bg-blue-100 text-blue-700" };
  if (t === "lab_result") return { icon: FlaskConical, color: "bg-purple-100 text-purple-700" };
  if (t === "message") return { icon: MessageSquare, color: "bg-amber-100 text-amber-700" };
  if (t === "billing") return { icon: CreditCard, color: "bg-slate-100 text-slate-600" };
  return { icon: Bell, color: "bg-slate-100 text-slate-600" };
};

const prefLabel = (t: string) =>
  t.split("_").map(w => w[0].toUpperCase() + w.slice(1)).join(" ").replace("Booked", "bookings").replace("Confirmed", "confirmations").replace("Cancelled", "cancellations");

export default function NotificationsPage() {
  const [rows, setRows] = useState<NotificationRow[]>([]);
  const [prefs, setPrefs] = useState<Pref[]>([]);
  const [showPrefs, setShowPrefs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState("");

  const showToast = (m: string) => { setToast(m); setTimeout(() => setToast(""), 3000); };

  const load = useCallback(async () => {
    const [nRes, pRes] = await Promise.all([
      fetch("/api/notifications").then(r => r.json()),
      fetch("/api/notifications/preferences").then(r => r.json()),
    ]);
    if (nRes.success) setRows(nRes.data);
    if (pRes.success) setPrefs(pRes.data);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function markRead(id: string) {
    await fetch(`/api/notifications/${id}/read`, { method: "PATCH" });
    setRows(r => r.map(n => (n.id === id ? { ...n, read: true } : n)));
  }
  async function markAllRead() {
    await fetch("/api/notifications/read-all", { method: "PATCH" });
    setRows(r => r.map(n => ({ ...n, read: true })));
  }
  async function remove(id: string) {
    await fetch(`/api/notifications/${id}`, { method: "DELETE" });
    setRows(r => r.filter(n => n.id !== id));
  }
  async function togglePref(type: string) {
    const next = prefs.map(p => (p.type === type ? { ...p, enabled: !p.enabled } : p));
    setPrefs(next);
    const res = await fetch("/api/notifications/preferences", {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences: next }),
    });
    const data = await res.json();
    if (data.success) showToast("Preferences saved");
  }

  const unread = rows.filter(n => !n.read).length;

  if (loading) return <div className="p-8 text-slate-500 text-sm">Loading notifications…</div>;

  return (
    <div className="p-8 max-w-3xl">
      {toast && <div className="fixed top-4 right-4 z-50 rounded-xl bg-slate-900 text-white text-sm px-4 py-3 shadow-lg">{toast}</div>}

      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Notifications</h1>
          <p className="text-slate-500 text-sm mt-1">{unread > 0 ? `${unread} unread` : "You're all caught up"}</p>
        </div>
        <div className="flex gap-2">
          <button onClick={markAllRead} disabled={unread === 0} className="btn-secondary text-xs">
            <CheckCheck className="w-4 h-4" /> Mark all read
          </button>
          <button onClick={() => setShowPrefs(s => !s)} className="btn-secondary text-xs">
            <Settings className="w-4 h-4" /> Preferences
          </button>
        </div>
      </div>

      {showPrefs && (
        <div className="card mb-6">
          <h2 className="font-semibold text-slate-900 mb-3">Notification preferences</h2>
          <div className="space-y-2">
            {prefs.map(p => (
              <label key={p.type} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 cursor-pointer">
                <span className="text-sm text-slate-700">{prefLabel(p.type)}</span>
                <button type="button" onClick={() => togglePref(p.type)}
                  className={`relative h-6 w-11 rounded-full transition ${p.enabled ? "bg-health-600" : "bg-slate-300"}`}
                  aria-checked={p.enabled} role="switch">
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${p.enabled ? "left-[22px]" : "left-0.5"}`} />
                </button>
              </label>
            ))}
          </div>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="card text-center py-16">
          <Bell className="w-10 h-10 text-slate-200 mx-auto mb-3" />
          <p className="text-sm text-slate-500">No notifications yet.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map(n => {
            const { icon: Icon, color } = typeMeta(n.type);
            return (
              <div key={n.id}
                className={`card flex items-start gap-4 !p-4 cursor-pointer transition ${n.read ? "opacity-70" : "border-health-200"}`}
                onClick={() => !n.read && markRead(n.id)}>
                <div className={`rounded-xl p-2.5 shrink-0 ${color}`}><Icon className="w-4 h-4" /></div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{n.title}</span>
                    {!n.read && <span className="h-2 w-2 rounded-full bg-health-600 shrink-0" />}
                  </div>
                  {n.body && <p className="text-sm text-slate-600 mt-0.5">{n.body}</p>}
                  <p className="text-xs text-slate-400 mt-1">{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</p>
                </div>
                <button onClick={e => { e.stopPropagation(); remove(n.id); }}
                  className="rounded-lg p-1.5 text-slate-300 hover:bg-red-50 hover:text-red-500 shrink-0" title="Delete">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
