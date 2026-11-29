import Link from "next/link";
import { Heart, Calendar, FileText, Shield, Activity, Video } from "lucide-react";

const features = [
  { icon: FileText,  title: "Full Health Records",  desc: "All your diagnoses, lab results, and medications in one secure place." },
  { icon: Calendar,  title: "Book Appointments",    desc: "Find the right specialist and book in seconds, online or in-person." },
  { icon: Video,     title: "Telemedicine",          desc: "Consult a doctor via video from anywhere, any time." },
  { icon: Activity,  title: "Track Your Vitals",    desc: "Monitor blood pressure, glucose, and more with wearable sync." },
  { icon: Heart,     title: "Vaccination Cards",    desc: "Your immunization history and upcoming doses in a digital card." },
  { icon: Shield,    title: "Your Data, Your Control", desc: "GDPR-compliant consent management — you decide who sees what." },
];

export default function HomePage() {
  return (
    <main className="min-h-screen">
      {/* Nav */}
      <nav className="flex items-center justify-between px-8 py-4 border-b border-slate-200 bg-white">
        <div className="flex items-center gap-2">
          <Heart className="text-health-600 w-6 h-6" />
          <span className="font-semibold text-lg text-slate-900">eHealth</span>
        </div>
        <div className="flex gap-3">
          <Link href="/login"  className="btn-secondary text-sm">Sign in</Link>
          <Link href="/register" className="btn-primary text-sm">Get started</Link>
        </div>
      </nav>

      {/* Hero */}
      <section className="px-8 py-24 text-center max-w-3xl mx-auto">
        <span className="inline-block mb-4 rounded-full bg-health-50 px-3 py-1 text-xs font-medium text-health-600 border border-health-200">
          Your national health portal
        </span>
        <h1 className="text-5xl font-bold text-slate-900 leading-tight mb-6">
          Your health records,<br />
          <span className="text-health-600">always with you</span>
        </h1>
        <p className="text-lg text-slate-500 mb-10 max-w-xl mx-auto">
          Access your complete medical history, book appointments, and talk to a doctor — all from one secure, private platform.
        </p>
        <div className="flex gap-3 justify-center">
          <Link href="/register" className="btn-primary px-8 py-3 text-base">Create your account</Link>
          <Link href="/login" className="btn-secondary px-8 py-3 text-base">Sign in</Link>
        </div>
      </section>

      {/* Features */}
      <section className="px-8 py-16 bg-white border-t border-slate-100">
        <div className="max-w-5xl mx-auto">
          <h2 className="text-2xl font-semibold text-slate-900 mb-2 text-center">Everything in one place</h2>
          <p className="text-slate-500 text-center mb-12">Built for patients, trusted by care teams.</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {features.map((f) => (
              <div key={f.title} className="card hover:shadow-md transition">
                <f.icon className="w-8 h-8 text-health-600 mb-4" />
                <h3 className="font-semibold text-slate-900 mb-1">{f.title}</h3>
                <p className="text-sm text-slate-500">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="px-8 py-8 border-t border-slate-200 text-center text-sm text-slate-400">
        © {new Date().getFullYear()} eHealth Platform. All rights reserved. · Privacy · Terms
      </footer>
    </main>
  );
}
