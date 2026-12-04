"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Send, Paperclip, FileText, MessageSquare, X } from "lucide-react";
import { format, isToday } from "date-fns";

interface ConversationRow {
  partner_id: string; first_name: string; last_name: string; role: string;
  last_message: string; last_message_at: string; attachment_url: string | null; unread_count: number;
}
interface ContactRow { partner_id: string; first_name: string; last_name: string; role: string; specialization: string | null; }
interface MessageRow {
  id: string; sender_id: string; receiver_id: string; content: string;
  attachment_url: string | null; read: boolean; created_at: string;
}

const timeLabel = (iso: string) => {
  const d = new Date(iso);
  return isToday(d) ? format(d, "HH:mm") : format(d, "d MMM");
};

export default function ChatPage() {
  const [conversations, setConversations] = useState<ConversationRow[]>([]);
  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [partner, setPartner] = useState<{ id: string; name: string; role: string } | null>(null);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [myId, setMyId] = useState("");
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState<{ url: string; type: string } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const partnerRef = useRef<string | null>(null);
  partnerRef.current = partner?.id ?? null;

  const loadConversations = useCallback(async () => {
    const res = await fetch("/api/messages/conversations");
    const data = await res.json();
    if (data.success) {
      setConversations(data.data.conversations);
      const inConvo = new Set(data.data.conversations.map((c: ConversationRow) => c.partner_id));
      setContacts(data.data.contacts.filter((c: ContactRow) => !inConvo.has(c.partner_id)));
    }
  }, []);

  useEffect(() => {
    fetch("/api/user/profile").then(r => r.json()).then(d => { if (d.success) setMyId(d.data.id); });
    loadConversations();
  }, [loadConversations]);

  // Real-time: listen for incoming messages over SSE
  useEffect(() => {
    const es = new EventSource("/api/messages/stream");
    es.addEventListener("message", (e) => {
      try {
        const msg = JSON.parse((e as MessageEvent).data) as MessageRow;
        if (partnerRef.current && msg.sender_id === partnerRef.current) {
          setMessages(m => [...m, msg]);
          fetch(`/api/messages/${msg.sender_id}`); // mark as read
        }
        loadConversations();
      } catch { /* malformed event */ }
    });
    return () => es.close();
  }, [loadConversations]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  async function openThread(id: string, name: string, role: string) {
    setPartner({ id, name, role });
    const res = await fetch(`/api/messages/${id}`);
    const data = await res.json();
    if (data.success) setMessages(data.data);
    loadConversations(); // refresh unread counts
  }

  async function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = await res.json();
    setUploading(false);
    if (data.success) setAttachment(data.data);
    else alert(data.error || "Upload failed");
    e.target.value = "";
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!partner || sending || (!input.trim() && !attachment)) return;
    setSending(true);
    const res = await fetch(`/api/messages/${partner.id}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: input.trim(), attachmentUrl: attachment?.url }),
    });
    const data = await res.json();
    setSending(false);
    if (data.success) {
      setMessages(m => [...m, data.data]);
      setInput(""); setAttachment(null);
      loadConversations();
    } else alert(data.error || "Failed to send");
  }

  return (
    <div className="flex h-screen">
      {/* Conversation list */}
      <div className="w-80 shrink-0 border-e border-slate-200 bg-white flex flex-col">
        <div className="px-5 py-5 border-b border-slate-100">
          <h1 className="font-bold text-slate-900">Messages</h1>
          <p className="text-xs text-slate-500 mt-0.5">Secure chat with your care team</p>
        </div>
        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 && contacts.length === 0 && (
            <p className="p-5 text-sm text-slate-400">No conversations yet. Book an appointment to connect with a doctor.</p>
          )}
          {conversations.map(c => (
            <button key={c.partner_id} onClick={() => openThread(c.partner_id, `${c.role === "doctor" ? "Dr. " : ""}${c.first_name} ${c.last_name}`, c.role)}
              className={`w-full flex items-center gap-3 px-5 py-3.5 text-start hover:bg-slate-50 transition border-b border-slate-50 ${partner?.id === c.partner_id ? "bg-health-50/60" : ""}`}>
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-health-100 text-health-800 text-sm font-semibold">
                {c.first_name[0]}{c.last_name[0]}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-900 truncate">{c.role === "doctor" ? "Dr. " : ""}{c.first_name} {c.last_name}</span>
                  <span className="text-[10px] text-slate-400 shrink-0">{timeLabel(c.last_message_at)}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 truncate">{c.last_message || (c.attachment_url ? "📎 Attachment" : "")}</span>
                  {c.unread_count > 0 && (
                    <span className="shrink-0 rounded-full bg-health-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">{c.unread_count}</span>
                  )}
                </div>
              </div>
            </button>
          ))}
          {contacts.length > 0 && (
            <div className="px-5 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Start a conversation</div>
          )}
          {contacts.map(c => (
            <button key={c.partner_id} onClick={() => openThread(c.partner_id, `${c.role === "doctor" ? "Dr. " : ""}${c.first_name} ${c.last_name}`, c.specialization || c.role)}
              className="w-full flex items-center gap-3 px-5 py-3 text-start hover:bg-slate-50 transition">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 text-xs font-semibold">
                {c.first_name[0]}{c.last_name[0]}
              </div>
              <div>
                <div className="text-sm text-slate-700">{c.role === "doctor" ? "Dr. " : ""}{c.first_name} {c.last_name}</div>
                <div className="text-xs text-slate-400">{c.specialization || c.role}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Thread */}
      <div className="flex-1 flex flex-col bg-slate-50">
        {!partner ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400">
            <MessageSquare className="w-10 h-10 mb-2 text-slate-300" />
            <p className="text-sm">Select a conversation to start messaging</p>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 border-b border-slate-200 bg-white px-6 py-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-health-100 text-health-800 text-xs font-semibold">
                {partner.name.replace("Dr. ", "").split(" ").map(w => w[0]).slice(0, 2).join("")}
              </div>
              <div>
                <div className="text-sm font-semibold text-slate-900">{partner.name}</div>
                <div className="text-xs text-slate-500">{partner.role}</div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-3">
              {messages.map(m => {
                const mine = m.sender_id === myId;
                return (
                  <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[70%] rounded-2xl px-4 py-2.5 text-sm ${mine ? "bg-health-600 text-white rounded-ee-md" : "bg-white border border-slate-200 text-slate-700 rounded-es-md"}`}>
                      {m.attachment_url && (
                        m.attachment_url.endsWith(".pdf") ? (
                          <a href={m.attachment_url} target="_blank" rel="noreferrer"
                            className={`flex items-center gap-2 mb-1.5 rounded-lg px-3 py-2 text-xs font-medium ${mine ? "bg-health-800/50 text-white" : "bg-slate-100 text-slate-700"}`}>
                            <FileText className="w-4 h-4" /> View PDF attachment
                          </a>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.attachment_url} alt="attachment" className="mb-1.5 max-h-56 rounded-lg" />
                        )
                      )}
                      {m.content && <span className="whitespace-pre-wrap">{m.content}</span>}
                      <div className={`mt-1 text-[10px] ${mine ? "text-health-100" : "text-slate-400"}`}>{format(new Date(m.created_at), "HH:mm")}</div>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <div className="border-t border-slate-200 bg-white px-6 py-4">
              {attachment && (
                <div className="mb-2 inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-600">
                  <Paperclip className="w-3.5 h-3.5" /> Attachment ready
                  <button onClick={() => setAttachment(null)}><X className="w-3.5 h-3.5" /></button>
                </div>
              )}
              <form onSubmit={send} className="flex items-center gap-3">
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp,application/pdf" className="hidden" onChange={pickFile} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading}
                  className="rounded-xl border border-slate-200 p-2.5 text-slate-500 hover:bg-slate-50" title="Attach image or PDF (max 5MB)">
                  <Paperclip className="w-4 h-4" />
                </button>
                <input value={input} onChange={e => setInput(e.target.value)} placeholder={uploading ? "Uploading…" : "Type a message…"}
                  className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-health-400 focus:ring-1 focus:ring-health-400" />
                <button type="submit" disabled={sending || uploading || (!input.trim() && !attachment)} className="btn-primary px-4" aria-label="Send">
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
