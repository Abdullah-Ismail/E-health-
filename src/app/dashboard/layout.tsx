import { redirect } from "next/navigation";
import PortalShell from "@/components/PortalShell";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const u = session.user;
  // Hospital accounts have no personal health record; send them to their facility view.
  if (u.role === "facility_admin") redirect("/hospital");
  if (u.role === "pharmacist") redirect("/pharmacy");
  const extra = await query<{ district: string | null }>("SELECT district FROM users WHERE id = $1", [u.id]);

  return (
    <PortalShell user={{
      name: `${u.firstName} ${u.lastName}`,
      initials: `${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase(),
      nationalId: u.nationalId,
      district: extra.rows[0]?.district ?? null,
    }} actingAs={session.actingAs ? { guardianName: session.actingAs.guardianName, childFirstName: u.firstName } : null}>
      {children}
    </PortalShell>
  );
}
