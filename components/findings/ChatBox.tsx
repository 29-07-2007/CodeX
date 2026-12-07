"use client";
import { useRef, useState } from "react";
import type { ChatRow } from "@/types/db";
import { Notice } from "@/components/ui";

const SUGGESTIONS = [
  "Which file should I review first?",
  "Why is this issue risky?",
  "Explain the top finding like a beginner.",
  "How can I improve these findings?",
];

export default function ChatBox({ projectId, initial, prefill }: { projectId: string; initial: ChatRow[]; prefill?: string }) {
  const [messages, setMessages] = useState<Pick<ChatRow, "role" | "message">[]>(initial);
  const [input, setInput] = useState(prefill ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  async function send(text: string) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    setMessages((m) => [...m, { role: "user", message }]);
    setInput("");
    try {
      const res = await fetch(`/api/projects/${projectId}/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "The assistant is temporarily unavailable. Your findings are still available.");
      setMessages((m) => [...m, { role: "assistant", message: data.reply }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network interruption. Please retry.");
    } finally {
      setBusy(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }

  async function clear() {
    const res = await fetch(`/api/projects/${projectId}/chat`, { method: "DELETE" });
    if (res.ok) setMessages([]);
    else setError("Could not clear the conversation.");
  }

  return (
    <div className="card space-y-4">
      <div className="max-h-[28rem] space-y-3 overflow-y-auto" aria-live="polite">
        {messages.length === 0 && <p className="text-sm text-muted">Ask about this project's verified findings. The assistant answers only from project evidence.</p>}
        {messages.map((m, i) => (
          <div key={i} className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${m.role === "user" ? "ml-auto bg-accent text-accent-fg" : "bg-surface2"}`}>{m.message}</div>
        ))}
        {busy && <div className="text-sm text-muted">Thinking…</div>}
        <div ref={endRef} />
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => <button key={s} type="button" className="btn !py-1 !text-xs" onClick={() => send(s)} disabled={busy}>{s}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex gap-2">
        <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about a finding…" maxLength={1000} aria-label="Message" />
        <button className="btn btn-primary" disabled={busy || !input.trim()}>Send</button>
        {messages.length > 0 && <button type="button" className="btn" onClick={clear}>Clear</button>}
      </form>
    </div>
  );
}
