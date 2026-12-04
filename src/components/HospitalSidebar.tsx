"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Hospital, LayoutDashboard, ContactRound, CalendarDays, Users, Stethoscope, LogOut, Baby, Plug } from "lucide-react";

const nav = [
  { href: "/hospital",          icon: LayoutDashboard, label: "Overview" },
  { href: "/hospital/check-in", icon: ContactRound,    label: "Registration desk" },
  { href: "/hospital/visits",   icon: CalendarDays,    label: "Visits" },
  { href: "/hospital/patients", icon: Users,           label: "Patients & results" },
  { href: "/hospital/family",   icon: Baby,            label: "Family links" },
  { href: "/hospital/doctors",  icon: Stethoscope,     label: "Doctors" },
  { href: "/hospital/integrations", icon: Plug,         label: "Integrations" },
];

const TYPE_LABEL: Record<string, string> = { hospital: "Hospital", primary_care: "Primary health care", clinic: "Clinic", lab: "Laboratory" };

export default function HospitalSidebar({ name, jobTitle, facility, facilityType }: {
  name: string; jobTitle: string | null; facility: string; facilityType: string;
}) {
  const pathname = usePathname();
  return (
    <aside className="print:hidden w-64 shrink-0 bg-white border-r border-slate-200 flex flex-col">
      <div className="flex items-center gap-2 px-6 py-5 border-b border-slate-100">
        <Hospital className="text-indigo-600 w-5 h-5" />
        <div>
          <div className="font-semibold text-slate-900 text-sm leading-tight">eHealth</div>
          <div className="text-[11px] text-slate-400 leading-tight">{TYPE_LABEL[facilityType] || "Facility"} system</div>
        </div>
      </div>

      <div className="mx-3 mt-4 rounded-xl bg-indigo-50 px-3 py-2.5">
        <div className="text-[11px] uppercase tracking-wide text-indigo-400">Facility</div>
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
              <span className="flex-1">{n.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="px-3 py-4 border-t border-slate-100">
        <div className="px-3 py-2 mb-1">
          <div className="text-sm font-medium text-slate-900 truncate">{name}</div>
          {jobTitle && <div className="text-xs text-slate-400 truncate">{jobTitle}</div>}
        </div>
        <form action="/api/auth/logout" method="POST">
          <button type="submit"
            className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-600 hover:bg-red-50 hover:text-red-600 transition">
            <LogOut className="w-4 h-4" /> Sign out
          </button>
        </form>
      </div>
    </aside>
  );
}
