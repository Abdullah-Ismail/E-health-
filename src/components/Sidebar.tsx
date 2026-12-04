"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Heart, Home, ClipboardList, Pill, FileBadge, HeartPulse, FlaskConical, ScanLine, Microscope, FileText, Syringe, ShieldCheck,
  Calendar, Stethoscope, Video, MessageSquare, MessageCircle, Map, CreditCard, Bell, Settings, LogOut, PanelLeftClose, PanelLeftOpen,
  Activity, X, Lock, History, Users, type LucideIcon,
} from "lucide-react";

interface NavItem { href: string; icon: LucideIcon; label: string; badge?: "messages" | "notifications" }

const sections: { title?: string; items: NavItem[] }[] = [
  { items: [{ href: "/dashboard", icon: Home, label: "Home" }] },
  {
    title: "My health record",
    items: [
      { href: "/dashboard/visits",        icon: ClipboardList, label: "My visits" },
      { href: "/dashboard/prescriptions", icon: Pill,          label: "My prescriptions" },
      { href: "/dashboard/reports",       icon: FileBadge,     label: "My reports" },
      { href: "/dashboard/diseases",      icon: HeartPulse,    label: "My diseases" },
      { href: "/dashboard/tests",         icon: FlaskConical,  label: "My tests" },
      { href: "/dashboard/radiology",     icon: ScanLine,      label: "Radiology" },
      { href: "/dashboard/pathology",     icon: Microscope,    label: "Pathology" },
      { href: "/dashboard/epicrisis",     icon: FileText,      label: "Discharge summaries" },
      { href: "/dashboard/vaccinations",  icon: Syringe,       label: "Vaccinations" },
      { href: "/dashboard/screening",     icon: ShieldCheck,   label: "Screening" },
      { href: "/dashboard/records",       icon: Activity,      label: "Vitals & allergies" },
    ],
  },
  {
    title: "Privacy & family",
    items: [
      { href: "/dashboard/privacy",       icon: Lock,          label: "Who can see my record" },
      { href: "/dashboard/access-log",    icon: History,       label: "Who opened my record" },
      { href: "/dashboard/family",        icon: Users,         label: "Family" },
    ],
  },
  {
    title: "Services",
    items: [
      { href: "/dashboard/appointments",  icon: Calendar,      label: "Appointments" },
      { href: "/dashboard/doctors",       icon: Stethoscope,   label: "Find a doctor" },
      { href: "/dashboard/video",         icon: Video,         label: "Video consult" },
      { href: "/dashboard/chat",          icon: MessageSquare, label: "Messages", badge: "messages" },
      { href: "/dashboard/assistant",     icon: MessageCircle, label: "Health assistant" },
      { href: "/dashboard/map",           icon: Map,           label: "Nearby care" },
      { href: "/dashboard/billing",       icon: CreditCard,    label: "Billing" },
      { href: "/dashboard/notifications", icon: Bell,          label: "Notifications", badge: "notifications" },
    ],
  },
];

const STORAGE_KEY = "ehealth.sidebar.collapsed";

export default function Sidebar({ mobileOpen, onClose }: { mobileOpen: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  useEffect(() => {
    try { setCollapsed(localStorage.getItem(STORAGE_KEY) === "1"); } catch { /* private mode */ }
  }, []);
  const toggle = () => setCollapsed((c) => {
    try { localStorage.setItem(STORAGE_KEY, c ? "0" : "1"); } catch { /* ignore */ }
    return !c;
  });

  // Close the mobile drawer on navigation
  useEffect(() => { onClose(); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Unread message badge — refresh every 30s
  useEffect(() => {
    const load = () => fetch("/api/messages/unread-count").then(r => r.json())
      .then(d => { if (d.success) setUnreadMessages(d.data.count); }).catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, []);

  // Unread notification badge — refresh every 60s
  useEffect(() => {
    const load = () => fetch("/api/notifications/unread-count").then(r => r.json())
      .then(d => { if (d.success) setUnreadNotifications(d.data.count); }).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);

  const badgeCount = (key?: string) =>
    key === "messages" ? unreadMessages : key === "notifications" ? unreadNotifications : 0;

  // On mobile the drawer is always expanded
  const narrow = collapsed && !mobileOpen;

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden" onClick={onClose} aria-hidden />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-slate-200 bg-white transition-all duration-200
          lg:sticky lg:top-0 lg:h-screen lg:translate-x-0
          ${mobileOpen ? "translate-x-0" : "-translate-x-full"} ${narrow ? "w-[72px]" : "w-64"}`}
        aria-label="Main navigation"
      >
        <div className={`flex items-center border-b border-slate-100 h-16 ${narrow ? "justify-center px-2" : "justify-between px-5"}`}>
          <Link href="/dashboard" className="flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-health-600 text-white"><Heart className="w-4 h-4" /></span>
            {!narrow && <span className="font-semibold text-slate-900">eHealth</span>}
          </Link>
          <button onClick={onClose} className="lg:hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100" aria-label="Close menu">
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3">
          {sections.map((s, i) => (
            <div key={i} className={i > 0 ? "mt-4" : ""}>
              {s.title && (narrow
                ? <div className="mx-auto mb-2 h-px w-8 bg-slate-200" />
                : <div className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{s.title}</div>)}
              <div className="space-y-0.5">
                {s.items.map((n) => {
                  const active = n.href === "/dashboard" ? pathname === n.href : pathname.startsWith(n.href);
                  const count = badgeCount(n.badge);
                  return (
                    <Link key={n.href} href={n.href} title={narrow ? n.label : undefined}
                      className={`relative flex items-center rounded-xl text-sm transition ${narrow ? "justify-center px-0 py-2.5" : "gap-3 px-3 py-2"} ${
                        active ? "bg-health-50 text-health-800 font-medium" : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"}`}>
                      {active && !narrow && <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-health-600" />}
                      <n.icon className={`w-[18px] h-[18px] shrink-0 ${active ? "text-health-600" : ""}`} />
                      {!narrow && <span className="flex-1 truncate">{n.label}</span>}
                      {count > 0 && (
                        <span className={`rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold text-white min-w-[18px] text-center ${narrow ? "absolute -top-0.5 right-1.5" : ""}`}>
                          {count > 99 ? "99+" : count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-slate-100 px-3 py-3 space-y-0.5">
          <Link href="/dashboard/settings" title={narrow ? "Settings" : undefined}
            className={`flex items-center rounded-xl py-2 text-sm text-slate-600 hover:bg-slate-50 transition ${narrow ? "justify-center" : "gap-3 px-3"} ${pathname.startsWith("/dashboard/settings") ? "bg-health-50 text-health-800" : ""}`}>
            <Settings className="w-[18px] h-[18px]" /> {!narrow && "Settings"}
          </Link>
          <form action="/api/auth/logout" method="POST">
            <button type="submit" title={narrow ? "Sign out" : undefined}
              className={`w-full flex items-center rounded-xl py-2 text-sm text-slate-600 hover:bg-red-50 hover:text-red-600 transition ${narrow ? "justify-center" : "gap-3 px-3"}`}>
              <LogOut className="w-[18px] h-[18px]" /> {!narrow && "Sign out"}
            </button>
          </form>
          <button onClick={toggle}
            className={`hidden lg:flex w-full items-center rounded-xl py-2 text-sm text-slate-400 hover:bg-slate-50 hover:text-slate-700 transition ${narrow ? "justify-center" : "gap-3 px-3"}`}
            aria-label={narrow ? "Expand sidebar" : "Collapse sidebar"}>
            {narrow ? <PanelLeftOpen className="w-[18px] h-[18px]" /> : <><PanelLeftClose className="w-[18px] h-[18px]" /> Collapse</>}
          </button>
        </div>
      </aside>
    </>
  );
}
