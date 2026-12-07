"use client";
import { useState } from "react";
import { Notice } from "@/components/ui";

export default function ExplainPanel({ findingId, initial }: { findingId: string; initial: string | null }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/findings/${findingId}/explain`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "AI explanation is temporarily unavailable. The evidence-based finding is still available.");
      setText(data.explanation);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network interruption. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {text ? <p className="whitespace-pre-wrap text-sm leading-6">{text}</p> : <p className="text-sm text-muted">No AI explanation generated yet. The finding above is evidence-based and stands without it.</p>}
      {error && <Notice kind="error">{error}</Notice>}
      <button type="button" className="btn" onClick={generate} disabled={busy}>{busy ? "Generating…" : text ? "Regenerate explanation" : "Generate AI explanation"}</button>
    </div>
  );
}
