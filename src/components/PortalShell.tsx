"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import { Menu, Bell, Siren } from "lucide-react";
import Sidebar from "@/components/Sidebar";

export default function PortalShell({ user, children }: {
  user: { name: string; initials: string; nationalId: string; district: string | null };
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const close = useCallback(() => setMobileOpen(false), []);

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar mobileOpen={mobileOpen} onClose={close} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button onClick={() => setMobileOpen(true)} className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Open menu">
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-900">{user.name}</div>
            <div className="truncate text-xs text-slate-500">
              National ID •••• {user.nationalId.slice(-4)}{user.district ? ` · ${user.district}` : ""}
            </div>
          </div>
          <Link href="/dashboard/emergency"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100">
            <Siren className="w-3.5 h-3.5" /> Emergency
          </Link>
          <Link href="/dashboard/notifications" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Notifications">
            <Bell className="w-5 h-5" />
          </Link>
          <Link href="/dashboard/settings" className="grid h-9 w-9 place-items-center rounded-full bg-health-100 text-sm font-semibold text-health-800" aria-label="Profile settings">
            {user.initials}
          </Link>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
