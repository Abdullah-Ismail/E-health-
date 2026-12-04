import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getFacilityStaff } from "@/lib/facility";
import HospitalSidebar from "@/components/HospitalSidebar";

export default async function HospitalLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login?redirect=/hospital");
  if (session.user.role !== "facility_admin") redirect("/login?redirect=/hospital&error=forbidden");

  const staff = await getFacilityStaff(session.user.id);
  if (!staff) redirect("/login?redirect=/hospital&error=no_profile");

  return (
    <div className="flex min-h-screen">
      <HospitalSidebar
        name={`${session.user.firstName} ${session.user.lastName}`}
        jobTitle={staff.jobTitle}
        facility={staff.facilityName}
        facilityType={staff.facilityType}
      />
      <main className="flex-1 overflow-y-auto bg-slate-50">{children}</main>
    </div>
  );
}
