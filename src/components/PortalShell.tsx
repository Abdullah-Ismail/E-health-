"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Bell, Siren, Users, Star } from "lucide-react";
import Sidebar, { ALL_NAV_ITEMS } from "@/components/Sidebar";
import PageSearch from "@/components/PageSearch";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useT } from "@/lib/i18n/client";

export default function PortalShell({ user, actingAs, children }: {
  user: { name: string; initials: string; nationalId: string; district: string | null };
  actingAs?: { guardianName: string; childFirstName: string } | null;
  children: React.ReactNode;
}) {
  const t = useT();
  const [switching, setSwitching] = useState(false);
  async function backToMine() {
    setSwitching(true);
    await fetch("/api/family/switch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ childId: null }) }).catch(() => {});
    window.location.href = "/dashboard/family";
  }
  const [mobileOpen, setMobileOpen] = useState(false);
  const close = useCallback(() => setMobileOpen(false), []);
  const pathname = usePathname();
  const [favorites, setFavorites] = useState<string[]>([]);
  useEffect(() => { fetch("/api/user/favorites").then((r) => r.json()).then((d) => d.success && setFavorites(d.data)).catch(() => {}); }, []);
  const pinnable = pathname !== "/dashboard" && ALL_NAV_ITEMS.some((n) => n.href === pathname);
  const isFav = favorites.includes(pathname);
  async function toggleFavorite() {
    const d = await fetch("/api/user/favorites", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ href: pathname, favorite: !isFav }) }).then((r) => r.json());
    if (d.success) setFavorites(d.data);
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      <Sidebar mobileOpen={mobileOpen} onClose={close} favorites={favorites} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button onClick={() => setMobileOpen(true)} className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="Open menu">
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-slate-900">{user.name}</div>
            <div className="truncate text-xs text-slate-500">
              {t("portal.nationalId")} •••• {user.nationalId.slice(-4)}{user.district ? ` · ${user.district}` : ""}
            </div>
          </div>
          <PageSearch />
          {pinnable && (
            <button onClick={toggleFavorite} aria-pressed={isFav} title={t(isFav ? "portal.unfavorite" : "portal.favorite")} aria-label={t(isFav ? "portal.unfavorite" : "portal.favorite")}
              className={`rounded-xl p-2 hover:bg-slate-100 ${isFav ? "text-amber-500" : "text-slate-400"}`}>
              <Star className="w-5 h-5" fill={isFav ? "currentColor" : "none"} />
            </button>
          )}
          <Link href="/dashboard/emergency"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100">
            <Siren className="w-3.5 h-3.5" /> {t("portal.emergency")}
          </Link>
          <span className="hidden md:inline-flex"><LanguageSwitcher compact /></span>
          <Link href="/dashboard/notifications" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100" aria-label="Notifications">
            <Bell className="w-5 h-5" />
          </Link>
          <Link href="/dashboard/settings" className="grid h-9 w-9 place-items-center rounded-full bg-health-100 text-sm font-semibold text-health-800" aria-label="Profile settings">
            {user.initials}
          </Link>
        </header>
        {actingAs && (
          <div className="flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">
            <Users className="w-4 h-4 shrink-0" />
            <span className="flex-1">{t("portal.acting", { child: actingAs.childFirstName, guardian: actingAs.guardianName })}</span>
            <button onClick={backToMine} disabled={switching} className="rounded-lg border border-amber-300 bg-white px-3 py-1 text-xs font-medium hover:bg-amber-100">
              {switching ? t("portal.switching") : t("portal.backToMine")}
            </button>
          </div>
        )}
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
