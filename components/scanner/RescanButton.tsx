"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Notice } from "@/components/ui";

export default function RescanButton({ projectId, disabled }: { projectId: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/scan`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(res.status === 401 ? "Your session expired. Please log in again." : data.error ?? "Scan could not be completed. You can retry the scan.");
      router.push(`/projects/${projectId}?tab=findings`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network interruption. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className="btn" onClick={run} disabled={busy || disabled} title={disabled ? "Stored source is not available. Upload a new version." : undefined}>
        {busy ? "Scanning…" : "Run New Scan"}
      </button>
      {error && <div className="mt-2"><Notice kind="error">{error}</Notice></div>}
    </div>
  );
}
