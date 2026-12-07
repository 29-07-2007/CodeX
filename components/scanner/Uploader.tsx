"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Notice } from "@/components/ui";

const sizeLabel = (mb: number) => (mb >= 1024 ? `${+(mb / 1024).toFixed(1)} GB` : `${mb} MB`);
type Phase = "idle" | "uploading" | "analyzing" | "error";

export default function Uploader({ projectId, maxMb, label = "Choose ZIP File" }: { projectId: string; maxMb: number; label?: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const [fileName, setFileName] = useState("");

  function start(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!file.name.toLowerCase().endsWith(".zip")) return fail("Only .zip files are supported.");
    if (file.size === 0) return fail("That file is empty.");
    if (file.size > maxMb * 1024 * 1024) return fail(`That file is larger than the ${sizeLabel(maxMb)} limit.`);

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;
    setFileName(file.name);
    setPhase("uploading");
    setProgress(0);
    xhr.open("POST", `/api/projects/${projectId}/scan`);
    xhr.setRequestHeader("content-type", "application/zip"); // raw streaming upload (no multipart buffering)
    xhr.setRequestHeader("x-file-name", encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => e.lengthComputable && setProgress(Math.round((e.loaded / e.total) * 100));
    xhr.upload.onload = () => setPhase("analyzing");
    xhr.onerror = () => fail("Network interruption. Your project was not deleted; please try again.");
    xhr.onabort = () => { setPhase("idle"); setProgress(0); };
    xhr.ontimeout = () => fail("The scan timed out. Please retry.");
    xhr.onload = () => {
      let data: { error?: string } = {};
      try { data = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 401) return fail("Your session expired. Please log in again.");
      if (xhr.status >= 200 && xhr.status < 300) {
        setPhase("idle");
        router.push(`/projects/${projectId}?tab=findings`);
        router.refresh();
      } else fail(data.error ?? "Scan could not be completed. You can retry the scan.");
    };
    xhr.send(file);
  }

  function fail(msg: string) {
    setError(msg);
    setPhase("error");
    if (inputRef.current) inputRef.current.value = "";
  }

  const busy = phase === "uploading" || phase === "analyzing";
  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) start(e.dataTransfer.files[0]); }}
        className={`rounded-xl border-2 border-dashed p-8 text-center ${drag ? "border-accent bg-surface2" : "border-line"}`}
      >
        {busy ? (
          <div className="mx-auto max-w-sm space-y-3" aria-live="polite">
            <div className="text-sm font-medium">{phase === "uploading" ? `Uploading ${fileName}… ${progress}%` : "Validating and analyzing your project…"}</div>
            <div className="h-2 rounded-full bg-surface2"><div className="h-2 rounded-full bg-accent transition-all" style={{ width: phase === "analyzing" ? "100%" : `${progress}%` }} /></div>
            <button type="button" className="btn" onClick={() => xhrRef.current?.abort()}>Cancel</button>
          </div>
        ) : (
          <>
            <p className="font-medium">Drag &amp; Drop Project ZIP</p>
            <p className="my-2 text-sm text-muted">OR</p>
            <input ref={inputRef} type="file" accept=".zip,application/zip" className="sr-only" id={`zip-${projectId}`} onChange={(e) => start(e.target.files?.[0])} />
            <label htmlFor={`zip-${projectId}`} className="btn btn-primary cursor-pointer">{label}</label>
            <p className="mt-4 text-xs text-muted">Supported: ZIP · Maximum size: {sizeLabel(maxMb)} · Your code is analyzed as text and never executed.</p>
          </>
        )}
      </div>
      {error && <div className="mt-3"><Notice kind="error">{error}</Notice></div>}
    </div>
  );
}
