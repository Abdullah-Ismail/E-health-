"use client";
import { useState } from "react";
import { Star } from "lucide-react";

/** Rate a finished visit 1 to 5 stars, with an optional comment (e-Nabız visit rating). Visible to the facility as an average. */
export default function VisitRating({ visitId, initial, recent }: { visitId: string; initial: { stars: number; comment: string | null } | null; recent: boolean }) {
  const [saved, setSaved] = useState(initial);
  const [stars, setStars] = useState(initial?.stars ?? 0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [msg, setMsg] = useState("");
  const locked = !!saved && !recent;

  async function save() {
    const d = await fetch(`/api/visits/${visitId}/rating`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stars, comment }) }).then((r) => r.json());
    if (d.success) { setSaved(d.data); setMsg("Thank you"); } else setMsg(d.error);
  }

  return (
    <div className="rounded-xl border border-slate-100 p-3" data-rating={saved?.stars ?? 0}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-slate-700">{saved ? "Your rating" : "How was this visit?"}</span>
        <div className="flex" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" disabled={locked} onClick={() => setStars(n)} onMouseEnter={() => !locked && setHover(n)} aria-label={`${n} star${n > 1 ? "s" : ""}`}
              className="p-0.5 disabled:cursor-default">
              <Star className={`h-5 w-5 ${(hover || stars) >= n ? "fill-amber-400 text-amber-400" : "text-slate-300"}`} />
            </button>
          ))}
        </div>
        {msg && <span className="text-xs text-slate-500">{msg}</span>}
      </div>
      {!locked && stars > 0 && (stars !== saved?.stars || comment !== (saved?.comment ?? "")) && (
        <div className="mt-2 flex flex-wrap gap-2">
          <input className="input flex-1 text-sm" placeholder="A comment for the facility (optional)" maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
          <button onClick={save} className="btn-primary text-sm">Save</button>
        </div>
      )}
      {locked && saved?.comment && <p className="mt-1 text-sm text-slate-500">{saved.comment}</p>}
    </div>
  );
}
