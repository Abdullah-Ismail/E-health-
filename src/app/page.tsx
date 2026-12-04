import Link from "next/link";
import { Heart, Calendar, FileText, Shield, Pill, Syringe, Users } from "lucide-react";
import { getT } from "@/lib/i18n/server";
import LanguageSwitcher from "@/components/LanguageSwitcher";

const features = [
  { icon: FileText, n: 1 },
  { icon: Calendar, n: 2 },
  { icon: Pill,     n: 3 },
  { icon: Users,    n: 4 },
  { icon: Syringe,  n: 5 },
  { icon: Shield,   n: 6 },
] as const;

export default function HomePage() {
  const t = getT();
  return (
    <main className="min-h-screen">
      {/* Nav */}
      <nav className="flex items-center justify-between gap-3 px-8 py-4 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-2">
          <Heart className="text-health-600 w-6 h-6" />
          <span className="font-semibold text-lg text-slate-900">{t("app.name")}</span>
        </div>
        <div className="flex items-center gap-3">
          <LanguageSwitcher />
          <Link href="/login"  className="btn-secondary text-sm">{t("common.signIn")}</Link>
          <Link href="/register" className="btn-primary text-sm hidden sm:inline-flex">{t("common.getStarted")}</Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="px-8 py-24 text-center max-w-3xl mx-auto">
        <span className="inline-block mb-4 rounded-full bg-health-50 px-3 py-1 text-xs font-medium text-health-600 border border-health-200">
          {t("app.tagline")}
        </span>
        <h1 className="text-5xl font-bold text-slate-900 leading-tight mb-6">
          {t("landing.title1")}<br />
          <span className="text-health-600">{t("landing.title2")}</span>
        </h1>
        <p className="text-lg text-slate-500 mb-10 max-w-xl mx-auto">{t("landing.lead")}</p>
        <div className="flex gap-3 justify-center">
          <Link href="/register" className="btn-primary px-8 py-3 text-base">{t("landing.create")}</Link>
          <Link href="/login" className="btn-secondary px-8 py-3 text-base">{t("common.signIn")}</Link>
        </div>
      </section>

      {/* Features */}
      <section className="px-8 py-16 bg-white border-t border-slate-100">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-2xl font-semibold text-slate-900 mb-2 text-center">{t("landing.everything")}</h2>
          <p className="text-slate-500 text-center mb-12">{t("landing.everythingSub")}</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {features.map((f) => (
              <div key={f.n} className="card hover:shadow-md transition">
                <f.icon className="w-8 h-8 text-health-600 mb-4" />
                <h3 className="font-semibold text-slate-900 mb-1">{t(`landing.f${f.n}.t`)}</h3>
                <p className="text-sm text-slate-500">{t(`landing.f${f.n}.d`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="px-8 py-8 border-t border-slate-200 text-center text-sm text-slate-400">
        © {new Date().getFullYear()} {t("landing.footer")}
      </footer>
    </main>
  );
}
