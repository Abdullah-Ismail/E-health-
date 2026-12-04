import { redirect } from "next/navigation";
import { Pill, LogOut } from "lucide-react";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { getT } from "@/lib/i18n/server";
import LanguageSwitcher from "@/components/LanguageSwitcher";

export default async function PharmacyLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login?redirect=/pharmacy");
  if (session.user.role !== "pharmacist") redirect("/login?redirect=/pharmacy&error=forbidden");
  const f = await query<{ name: string }>(
    `SELECT f.name FROM facility_staff s JOIN facilities f ON f.id = s.facility_id WHERE s.user_id = $1 AND f.type = 'pharmacy'`, [session.user.id]);
  if (!f.rows[0]) redirect("/login?redirect=/pharmacy&error=no_profile");

  const t = getT();
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-500 text-white"><Pill className="w-5 h-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-slate-900">{f.rows[0].name}</div>
          <div className="truncate text-xs text-slate-500">{t("pharmacy.subtitle")} · {session.user.firstName} {session.user.lastName}</div>
        </div>
        <LanguageSwitcher compact />
        <form action="/api/auth/logout" method="POST">
          <button className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"><LogOut className="w-4 h-4" /> {t("common.signOut")}</button>
        </form>
      </header>
      <main>{children}</main>
    </div>
  );
}
