import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getDoctorProfile } from "@/lib/doctor";
import DoctorSidebar from "@/components/DoctorSidebar";

export default async function DoctorLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  if (!session) {
    redirect("/login?redirect=/doctor");
  }
  if (session.user.role !== "doctor") {
    redirect("/login?redirect=/doctor&error=forbidden");
  }

  const profile = await getDoctorProfile(session.user.id);
  if (!profile) {
    redirect("/login?redirect=/doctor&error=no_profile");
  }

  return (
    <div className="flex min-h-screen">
      <DoctorSidebar name={`${session.user.firstName} ${session.user.lastName}`} specialization={profile.specialization} facility={profile.facilityName} />
      <main className="flex-1 overflow-y-auto bg-slate-50">{children}</main>
    </div>
  );
}
