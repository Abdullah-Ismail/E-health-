"use client";
import { useEffect, useState } from "react";
import { FolderOpen, Upload, Trash2, FileText, Image as ImageIcon } from "lucide-react";
import { PageHeader, Pill, fmtDate, EmptyState } from "@/components/portal-ui";

interface Doc { id: string; title: string; kind: string; document_date: string | null; file_url: string; file_type: string; note: string | null; created_at: string }
const KINDS = [["lab", "Test result"], ["imaging", "X-ray or scan"], ["report", "Medical report"], ["prescription", "Prescription"], ["letter", "Doctor's letter"], ["other", "Other"]] as const;
const kindLabel = (k: string) => KINDS.find(([v]) => v === k)?.[1] ?? k;

/** My documents (e-Nabız "Dokümanlarım"): papers from outside the system, such as a private lab or a hospital abroad. */
export default function MyDocumentsPage() {
  const [items, setItems] = useState<Doc[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [f, setF] = useState({ title: "", kind: "lab", document_date: "", note: "" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/self/documents").then((r) => r.json()).then((d) => d.success && setItems(d.data)); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true); setMsg("");
    const fd = new FormData(); fd.append("file", file);
    const up = await fetch("/api/upload", { method: "POST", body: fd }).then((r) => r.json());
    if (!up.success) { setBusy(false); setMsg(up.error); return; }
    const d = await fetch("/api/self/documents", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...f, document_date: f.document_date || null, note: f.note || null, file_url: up.data.url, file_type: up.data.type }) }).then((r) => r.json());
    setBusy(false);
    if (d.success) { setItems(d.data.items); setFile(null); setF({ title: "", kind: "lab", document_date: "", note: "" }); (e.target as HTMLFormElement).reset(); }
    else setMsg(d.error);
  }
  async function remove(id: string) {
    const d = await fetch(`/api/self/documents/${id}`, { method: "DELETE" }).then((r) => r.json());
    if (d.success) setItems(d.data.items);
  }

  return (
    <div className="mx-auto max-w-4xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={FolderOpen} title="My documents" subtitle="Add papers from outside the system, such as a private lab or a hospital abroad, so your doctors can see them" />
      <form onSubmit={submit} className="card mb-5 space-y-3">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Upload className="w-4 h-4 text-health-600" /> Upload a document</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2"><label className="label" htmlFor="d-title">Title</label><input id="d-title" className="input" required maxLength={160} placeholder="e.g. Blood test, Al-Hayat lab" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div><label className="label" htmlFor="d-kind">Type</label><select id="d-kind" className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          <div><label className="label" htmlFor="d-date">Date on the document</label><input id="d-date" type="date" className="input" value={f.document_date} onChange={(e) => setF({ ...f, document_date: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="d-file">File (PDF or photo, up to 5 MB)</label><input id="d-file" type="file" required accept="application/pdf,image/png,image/jpeg,image/webp" className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
        </div>
        <div><label className="label" htmlFor="d-note">Note (optional)</label><input id="d-note" className="input" maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
        {msg && <p className="text-sm text-red-600">{msg}</p>}
        <button className="btn-primary" disabled={busy || !file}>{busy ? "Uploading…" : "Upload"}</button>
      </form>
      {!items ? <div className="card text-sm text-slate-500">Loading…</div> : items.length === 0 ? <EmptyState icon={FolderOpen} title="No documents yet" body="Results from hospitals and labs in eHealth are added for you. Use this for anything else." /> : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((d) => (
            <li key={d.id} className="card flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-500">{d.file_type === "application/pdf" ? <FileText className="w-5 h-5" /> : <ImageIcon className="w-5 h-5" />}</span>
              <div className="min-w-0 flex-1">
                <a href={d.file_url} target="_blank" rel="noopener noreferrer" className="font-medium text-slate-900 hover:underline">{d.title}</a>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500"><Pill>{kindLabel(d.kind)}</Pill>{d.document_date ? fmtDate(d.document_date) : `added ${fmtDate(d.created_at)}`}</div>
                {d.note && <p className="mt-1 text-sm text-slate-600">{d.note}</p>}
              </div>
              <button className="text-slate-400 hover:text-red-600" onClick={() => remove(d.id)} aria-label="Delete"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
