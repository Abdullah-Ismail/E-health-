"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n/messages";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { Hospital, LayoutDashboard, ContactRound, CalendarDays, Users, Stethoscope, LogOut, Baby, Plug, MonitorPlay, FileSignature } from "lucide-react";

const nav = [
  { href: "/hospital",          icon: LayoutDashboard, label: "hospital.overview" as MessageKey },
  { href: "/hospital/check-in", icon: ContactRound,    label: "hospital.desk" as MessageKey },
  { href: "/hospital/visits",   icon: CalendarDays,    label: "hospital.visits" as MessageKey },
  { href: "/hospital/screen",   icon: MonitorPlay,     label: "hospital.screen" as MessageKey },
  { href: "/hospital/patients", icon: Users,           label: "hospital.patients" as MessageKey },
  { href: "/hospital/family",   icon: Baby,            label: "hospital.family" as MessageKey },
  { href: "/hospital/report-requests", icon: FileSignature, label: "hospital.reportRequests" as MessageKey },
  { href: "/hospital/doctors",  icon: Stethoscope,     label: "hospital.doctors" as MessageKey },
  { href: "/hospital/integrations", icon: Plug,         label: "hospital.integrations" as MessageKey },
];


export default function HospitalSidebar({ name, jobTitle, facility, facilityType }: {
  name: string; jobTitle: string | null; facility: string; facilityType: string;
}) {
  const pathname = usePathname();
  const t = useT();
  const typeKey = (["hospital", "primary_care", "clinic", "lab"].includes(facilityType) ? `hospital.type.${facilityType}` : "hospital.type.facility") as MessageKey;
  return (
    <aside className="print:hidden w-64 shrink-0 bg-white border-e border-slate-200 flex flex-col">
      <div className="flex items-center gap-2 px-6 py-5 border-b border-slate-100">
        <Hospital className="text-indigo-600 w-5 h-5" />
        <div>
          <div className="font-semibold text-slate-900 text-sm leading-tight">{t("app.name")}</div>
          <div className="text-[11px] text-slate-400 leading-tight">{t("hospital.system", { type: t(typeKey) })}</div>
        </div>
      </div>

      <div className="mx-3 mt-4 rounded-xl bg-indigo-50 px-3 py-2.5">
        <div className="text-[11px] uppercase tracking-wide text-indigo-400">{t("hospital.facility")}</div>
        <div className="text-sm font-medium text-indigo-900 leading-snug">{facility}</div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5">
        {nav.map((n) => {
          const active = pathname === n.href || (n.href !== "/hospital" && pathname.startsWith(n.href));
          return (
            <Link key={n.href} href={n.href}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                active ? "bg-indigo-50 text-indigo-700 font-medium" : "text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"}`}>
              <n.icon className="w-4 h-4" />
              <span className="flex-1">{t(n.label)}</span>
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-slate-100">
        <div className="px-3 pb-2"><LanguageSwitcher /></div>
        <div className="px-3 py-2 mb-1">
          <div className="text-sm font-medium text-slate-900 truncate">{name}</div>
          {jobTitle && <div className="text-xs text-slate-400 truncate">{jobTitle}</div>}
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
