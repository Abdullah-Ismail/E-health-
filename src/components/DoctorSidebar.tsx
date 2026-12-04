"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import type { MessageKey } from "@/lib/i18n/messages";
import { Stethoscope, LayoutDashboard, Users, CalendarDays, MessageSquare, LogOut, Building2, ContactRound, Pill } from "lucide-react";

const nav = [
  { href: "/doctor",          icon: LayoutDashboard, label: "doctor.overview" as MessageKey },
  { href: "/doctor/check-in", icon: ContactRound,          label: "doctor.checkIn" as MessageKey },
  { href: "/doctor/schedule", icon: CalendarDays,    label: "doctor.schedule" as MessageKey },
  { href: "/doctor/patients", icon: Users,            label: "doctor.patients" as MessageKey },
  { href: "/doctor/refills",  icon: Pill,             label: "doctor.refills" as MessageKey, badge: "refills" },
  { href: "/doctor/messages", icon: MessageSquare,    label: "doctor.messages" as MessageKey, badge: "messages" },
  { href: "/doctor/town",     icon: Building2,        label: "doctor.town" as MessageKey },
];

export default function DoctorSidebar({ name, specialization, facility }: { name: string; specialization: string; facility?: string | null }) {
  const pathname = usePathname();
  const t = useT();
  const [unread, setUnread] = useState(0);
  const [pendingRefills, setPendingRefills] = useState(0);

  useEffect(() => {
    const load = () => {
      fetch("/api/messages/unread-count").then(r => r.json())
        .then(d => { if (d.success) setUnread(d.data.count); }).catch(() => {});
      fetch("/api/doctor/refills?status=pending").then(r => r.json())
        .then(d => { if (d.success) setPendingRefills(d.data.length); }).catch(() => {});
    };
    load();
    const t = setInterval(load, 30_000);
    window.addEventListener("refills-changed", load);
    return () => { clearInterval(t); window.removeEventListener("refills-changed", load); };
  }, []);

  return (
    <aside className="w-60 shrink-0 bg-white border-e border-slate-200 flex flex-col">
      <div className="flex items-center gap-2 px-6 py-5 border-b border-slate-100">
        <Stethoscope className="text-blue-600 w-5 h-5" />
        <div>
          <div className="font-semibold text-slate-900 text-sm leading-tight">{t("app.name")}</div>
          <div className="text-[11px] text-slate-400 leading-tight">{t("doctor.provider")}</div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {nav.map((n) => {
          const active = pathname === n.href || (n.href !== "/doctor" && pathname.startsWith(n.href));
          const count = n.badge === "messages" ? unread : n.badge === "refills" ? pendingRefills : 0;
          return (
            <Link key={n.href} href={n.href}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                active ? "bg-blue-50 text-blue-700 font-medium" : "text-slate-600 hover:bg-blue-50 hover:text-blue-700"}`}>
              <n.icon className="w-4 h-4" />
              <span className="flex-1">{t(n.label)}</span>
              {count > 0 && (
                <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-semibold text-white min-w-[18px] text-center">
                  {count > 99 ? "99+" : count}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-slate-100">
        <div className="px-3 pb-2"><LanguageSwitcher /></div>
        <div className="px-3 py-2 mb-1">
          <div className="text-sm font-medium text-slate-900 truncate">{t("doctor.dr", { name })}</div>
          <div className="text-xs text-slate-400 truncate">{specialization}</div>
          {facility && <div className="text-[11px] text-blue-600 truncate" title={facility}>{facility}</div>}
        </div>
        <form action="/api/auth/logout" method="POST">
          <button type="submit"
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-600 hover:bg-red-50 hover:text-red-600 transition">
            <LogOut className="w-4 h-4" /> {t("common.signOut")}
          </button>
        </form>
      </div>
    </aside>
  );
}
