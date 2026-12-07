"use client";

import { useMemo, useRef, useState } from "react";
import { compareFindings } from "@/lib/scanner/compare";
import type { Finding, Level, ScanResult } from "@/lib/scanner/types";
import { Bars, LevelBadge, Notice, Stat } from "@/components/ui";

interface Scan { name: string; result: ScanResult; scannedAt: string }

const STAGE: Record<string, number> = {
  "SQL Injection Indicators": 1,
  "Dangerous Function Usage": 1,
  "Authentication Weakness": 2,
  "Insecure Configuration": 2,
  "Sensitive Information Exposure": 3,
  "Hardcoded Secrets": 3,
  "Dependency Review": 4,
};
const keyOf = (f: Finding) => `${f.ruleId}:${f.filePath}:${f.lineStart}`;
const LEVELS: Level[] = ["HIGH", "MEDIUM", "LOW"];

export default function DemoApp() {
  const [scan, setScan] = useState<Scan | null>(null);
  const [prev, setPrev] = useState<Scan | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [sev, setSev] = useState<"ALL" | Level>("ALL");
  const [conf, setConf] = useState<"ALL" | Level>("ALL");
  const [cat, setCat] = useState("ALL");
  const [lang, setLang] = useState("ALL");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  const [ai, setAi] = useState<Record<string, { loading?: boolean; text?: string; error?: string }>>({});

  async function run(label: string, init: RequestInit) {
    setBusy(label);
    setError(null);
    try {
      const res = await fetch("/api/demo/scan", init);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Scan could not be completed. Please try again.");
      setPrev(scan);
      setScan(json as Scan);
      setOpen(null);
      setSev("ALL"); setConf("ALL"); setCat("ALL"); setLang("ALL"); setQ("");
      setTimeout(() => document.getElementById("results")?.scrollIntoView({ behavior: "smooth" }), 50);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network problem. Please check your connection and retry.");
    } finally {
      setBusy(null);
    }
  }
  const scanSample = (s: string, label: string) =>
    run(label, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sample: s }) });
  function upload(file: File | undefined) {
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) return setError("Only .zip files are supported.");
    if (file.size > 1024 ** 3) return setError("The maximum upload size is 1 GB.");
    run("upload", { method: "POST", headers: { "content-type": "application/zip", "x-file-name": encodeURIComponent(file.name) }, body: file });
  }

  async function explain(f: Finding) {
    const k = keyOf(f);
    setAi((s) => ({ ...s, [k]: { loading: true } }));
    try {
      const res = await fetch("/api/demo/explain", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(f) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.notConfigured ? "AI is not configured on this demo server (no AI_API_KEY). The evidence-based finding below is still available." : json.error ?? "AI explanation is temporarily unavailable.");
      setAi((s) => ({ ...s, [k]: { text: json.explanation } }));
    } catch (e) {
      setAi((s) => ({ ...s, [k]: { error: e instanceof Error ? e.message : "AI explanation is temporarily unavailable." } }));
    }
  }

  const findings = scan?.result.findings ?? [];
  const cats = useMemo(() => [...new Set(findings.map((f) => f.category))], [findings]);
  const langs = useMemo(() => [...new Set(findings.map((f) => f.language))], [findings]);
  const shown = useMemo(
    () =>
      findings.filter(
        (f) =>
          (sev === "ALL" || f.severity === sev) &&
          (conf === "ALL" || f.confidence === conf) &&
          (cat === "ALL" || f.category === cat) &&
          (lang === "ALL" || f.language === lang) &&
          (!q || `${f.title} ${f.filePath} ${f.category}`.toLowerCase().includes(q.toLowerCase())),
      ),
    [findings, sev, conf, cat, lang, q],
  );
  const cmp = useMemo(() => (scan && prev ? compareFindings(prev.result.findings, scan.result.findings) : null), [scan, prev]);
  const count = (s: Level) => findings.filter((f) => f.severity === s).length;

  const paths = useMemo(() => {
    const byFile = new Map<string, Finding[]>();
    for (const f of findings) byFile.set(f.filePath, [...(byFile.get(f.filePath) ?? []), f]);
    return [...byFile.entries()]
      .map(([file, fs]) => ({ file, chain: [...fs].sort((a, b) => (STAGE[a.category] ?? 9) - (STAGE[b.category] ?? 9) || a.lineStart - b.lineStart).slice(0, 6) }))
      .filter((p) => new Set(p.chain.map((f) => f.category)).size >= 2);
  }, [findings]);

  function jump(f: Finding) {
    setSev("ALL"); setConf("ALL"); setCat("ALL"); setLang("ALL"); setQ("");
    setOpen(keyOf(f));
    setTimeout(() => document.getElementById(`f-${keyOf(f)}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
  }

  return (
    <div className="space-y-8">
      <Notice>
        <b>Demo mode.</b> No account is needed. Your ZIP is analysed in memory and the results are shown only in this browser tab. Nothing is saved to a database or storage, and uploaded code is never executed.
      </Notice>

      <section className="card space-y-4">
        <h2 className="text-lg font-semibold">1. Choose a project to analyze</h2>
        <div className="flex flex-wrap gap-3">
          <button className="btn btn-primary" disabled={!!busy} onClick={() => scanSample("vulnerable", "s1")}>
            {busy === "s1" ? "Scanning…" : "Scan sample: College Management (vulnerable)"}
          </button>
          <button className="btn" disabled={!!busy} onClick={() => scanSample("vulnerable-v2", "s2")}>
            {busy === "s2" ? "Scanning…" : "Scan improved version & compare"}
          </button>
          <button className="btn" disabled={!!busy} onClick={() => scanSample("clean", "s3")}>
            {busy === "s3" ? "Scanning…" : "Scan clean sample"}
          </button>
        </div>
        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}
          className={`rounded-xl border-2 border-dashed p-8 text-center transition ${drag ? "border-accent bg-surface2" : "border-line"}`}
        >
          <div className="font-medium">{busy === "upload" ? "Scanning your project…" : "Drag & drop your project ZIP here"}</div>
          <div className="my-2 text-sm text-muted">or</div>
          <button className="btn" disabled={!!busy} onClick={() => fileRef.current?.click()}>Choose ZIP file</button>
          <input ref={fileRef} type="file" accept=".zip,application/zip" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
          <div className="mt-3 text-xs text-muted">Supported: ZIP · Maximum size: 1 GB · Languages: Java, Python, JavaScript, TypeScript (+ SQL and config files)</div>
        </div>
        {error && <Notice kind="error">{error} <span className="opacity-80">Nothing was stored; you can retry.</span></Notice>}
      </section>

      {scan && (
        <div id="results" className="space-y-8">
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <h2 className="text-lg font-semibold">2. Security analysis: {scan.name}</h2>
              <div className="text-xs text-muted">Scanned {new Date(scan.scannedAt).toLocaleString()}</div>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Stat label="Files scanned" value={scan.result.filesScanned} />
              <Stat label="Findings" value={findings.length} />
              <Stat label="High" value={count("HIGH")} tone="high" />
              <Stat label="Medium" value={count("MEDIUM")} tone="med" />
              <Stat label="Low" value={count("LOW")} tone="low" />
            </div>
            {findings.length === 0 && <Notice>No supported security rules matched this project. That does not prove the project is secure; the analyzer only covers a limited set of patterns.</Notice>}
            {scan.result.limitedAnalysis.length > 0 && <Notice>Limited analysis: {scan.result.limitedAnalysis.join("; ")}. These have no dedicated rules.</Notice>}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="card">
                <div className="label">Languages detected</div>
                <ul className="text-sm">
                  {Object.entries(scan.result.languages).map(([l, n]) => (
                    <li key={l} className="flex justify-between border-b border-line py-1 last:border-0"><span>{l}</span><span className="tabular-nums text-muted">{n} files</span></li>
                  ))}
                </ul>
                <div className="mt-3 text-xs text-muted">
                  Skipped: {scan.result.skipped.ignored} in ignored folders, {scan.result.skipped.unsupported} unsupported, {scan.result.skipped.binary} binary, {scan.result.skipped.tooLarge} too large, {scan.result.skipped.envFiles} .env files (never read).
                </div>
              </div>
              <div className="card">
                <div className="label">Finding distribution</div>
                <Bars items={LEVELS.map((l) => ({ label: `${l[0]}${l.slice(1).toLowerCase()} severity`, value: count(l), color: l === "HIGH" ? "var(--high)" : l === "MEDIUM" ? "var(--med)" : "var(--low)" }))} />
                <div className="mt-4"><Bars items={cats.map((c) => ({ label: c.split(" ")[0], value: findings.filter((f) => f.category === c).length, color: "var(--accent)" }))} /></div>
              </div>
            </div>
            <div className="card">
              <div className="label">Project architecture</div>
              {scan.result.architecture.length === 0 ? (
                <p className="text-sm text-muted">Architecture could not be reliably inferred from the available project files.</p>
              ) : (
                <div className="flex flex-wrap items-stretch gap-2 text-sm">
                  {(["Frontend", "API", "Authentication", "Database"] as const)
                    .filter((l) => scan.result.architecture.some((a) => a.layer === l))
                    .map((l, i, arr) => (
                      <div key={l} className="flex items-center gap-2">
                        <div className="rounded-lg border border-line bg-surface2 px-3 py-2">
                          <div className="font-medium">{l}</div>
                          {scan.result.architecture.filter((a) => a.layer === l).map((a) => (
                            <div key={a.label} className="text-xs text-muted">{a.label} <span className="opacity-70">({a.evidence})</span></div>
                          ))}
                        </div>
                        {i < arr.length - 1 && <span aria-hidden className="text-muted">→</span>}
                      </div>
                    ))}
                </div>
              )}
              <p className="mt-2 text-xs text-muted">Inferred only from files and manifests listed above; layer order is a convention, not a verified data flow.</p>
            </div>
          </section>

          {cmp && prev && (
            <section className="card space-y-3">
              <h2 className="text-lg font-semibold">Comparison with previous scan</h2>
              <p className="text-sm text-muted">Previous: {prev.name}, {prev.result.findings.length} findings → Current: {scan.name}, {findings.length} findings</p>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <Stat label="New findings" value={cmp.added.length} tone={cmp.added.length ? "high" : undefined} />
                <Stat label="No longer detected" value={cmp.resolved.length} tone="low" />
                <Stat label="Still detected" value={cmp.still.length} />
                <Stat label="Changed" value={cmp.changed.length} />
              </div>
              {cmp.resolved.length > 0 && (
                <div>
                  <div className="label">No longer detected by this analyzer</div>
                  <ul className="space-y-1 text-sm">
                    {cmp.resolved.map((f) => <li key={keyOf(f)}>{f.title} <span className="text-muted">— {f.filePath}:{f.lineStart}</span></li>)}
                  </ul>
                </div>
              )}
              <p className="text-xs text-muted">This does not mean the project is now secure. It only means these patterns no longer match the analyzer’s rules.</p>
            </section>
          )}

          {paths.length > 0 && (
            <section className="card space-y-3">
              <h2 className="text-lg font-semibold">Potential Risk Path</h2>
              <p className="text-sm text-muted">Findings located in the same file, ordered from input handling to exposure. This is context for review, not a confirmed attack path.</p>
              {paths.map((p) => (
                <div key={p.file}>
                  <div className="mb-1 font-mono text-xs text-muted">{p.file}</div>
                  <div className="flex flex-wrap items-center gap-2">
                    {p.chain.map((f, i) => (
                      <div key={keyOf(f)} className="flex items-center gap-2">
                        <button onClick={() => jump(f)} className="rounded-lg border border-line bg-surface2 px-3 py-2 text-left text-sm hover:border-accent">
                          <div className="font-medium">{f.category}</div>
                          <div className="text-xs text-muted">line {f.lineStart} · {f.severity}</div>
                        </button>
                        {i < p.chain.length - 1 && <span aria-hidden className="text-muted">→</span>}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          <section className="space-y-4">
            <h2 className="text-lg font-semibold">3. Findings ({shown.length}{shown.length !== findings.length ? ` of ${findings.length}` : ""})</h2>
            <div className="card grid gap-3 md:grid-cols-5">
              <div className="md:col-span-2">
                <label className="label" htmlFor="q">Search</label>
                <input id="q" className="input" placeholder="title, file or path" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              {[
                ["Severity", sev, (v: string) => setSev(v as "ALL" | Level), ["ALL", ...LEVELS]],
                ["Confidence", conf, (v: string) => setConf(v as "ALL" | Level), ["ALL", ...LEVELS]],
                ["Category", cat, setCat, ["ALL", ...cats]],
              ].map(([label, val, set, opts]) => (
                <div key={label as string}>
                  <label className="label">{label as string}</label>
                  <select className="input" value={val as string} onChange={(e) => (set as (v: string) => void)(e.target.value)}>
                    {(opts as string[]).map((o) => <option key={o} value={o}>{o === "ALL" ? "All" : o}</option>)}
                  </select>
                </div>
              ))}
              {langs.length > 1 && (
                <div>
                  <label className="label">Language</label>
                  <select className="input" value={lang} onChange={(e) => setLang(e.target.value)}>
                    {["ALL", ...langs].map((o) => <option key={o} value={o}>{o === "ALL" ? "All" : o}</option>)}
                  </select>
                </div>
              )}
            </div>

            {shown.length === 0 && findings.length > 0 && <Notice>No findings match the current filters.</Notice>}
            <ul className="space-y-3">
              {shown.map((f) => {
                const k = keyOf(f);
                const isOpen = open === k;
                const a = ai[k];
                const isRev = reviewed.has(k);
                return (
                  <li key={k} id={`f-${k}`} className="card !p-0">
                    <button className="flex w-full flex-wrap items-center gap-2 p-4 text-left" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : k)}>
                      <LevelBadge level={f.severity} prefix="Severity" />
                      <LevelBadge level={f.confidence} prefix="Confidence" />
                      <span className="font-medium">{f.title}</span>
                      <span className="font-mono text-xs text-muted">{f.filePath}:{f.lineStart}</span>
                      <span className="ml-auto text-xs text-muted">{isRev ? "Reviewed" : "Detected"}</span>
                    </button>
                    {isOpen && (
                      <div className="space-y-4 border-t border-line p-4 text-sm">
                        <div className="grid gap-2 md:grid-cols-3">
                          <div><div className="label">Category</div>{f.category}</div>
                          <div><div className="label">File</div><span className="font-mono text-xs">{f.filePath}</span></div>
                          <div><div className="label">Line</div>{f.lineStart}{f.lineEnd !== f.lineStart ? `–${f.lineEnd}` : ""}</div>
                        </div>
                        <div>
                          <div className="label">Evidence</div>
                          <pre className="code">
                            {f.evidence.split("\n").map((l, i) => {
                              const n = f.evidenceStartLine + i;
                              const hit = n >= f.lineStart && n <= f.lineEnd;
                              return (
                                <div key={i} className={hit ? "bg-high-bg" : undefined}>
                                  <span className="mr-3 inline-block w-8 select-none text-right text-muted">{n}</span>
                                  {l}
                                </div>
                              );
                            })}
                          </pre>
                          <p className="mt-1 text-xs text-muted">Secret-like values are masked before display. {f.confidence !== "HIGH" && "This is a potential issue and requires manual review."}</p>
                        </div>
                        <div><div className="label">What the analyzer saw</div>{f.description}</div>
                        <div><div className="label">Why this matters</div>{f.why}</div>
                        <div>
                          <div className="label">Suggested safer approach</div>
                          {f.recommendation}
                          {f.before && f.after && (
                            <div className="mt-2 grid gap-2 md:grid-cols-2">
                              <div><div className="mb-1 text-xs text-muted">Before (concept)</div><pre className="code">{f.before}</pre></div>
                              <div><div className="mb-1 text-xs text-muted">After (concept)</div><pre className="code">{f.after}</pre></div>
                            </div>
                          )}
                        </div>
                        <div>
                          <div className="label">AI explanation</div>
                          {a?.text ? <div className="whitespace-pre-wrap">{a.text}</div> : a?.error ? <Notice>{a.error}</Notice> : <span className="text-muted">Optional. Only this finding’s redacted snippet is sent to the AI.</span>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button className="btn btn-primary" disabled={a?.loading || !!a?.text} onClick={() => explain(f)}>{a?.loading ? "Asking AI…" : a?.text ? "Explained" : "Ask AI"}</button>
                          <button
                            className="btn"
                            onClick={() => setReviewed((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; })}
                          >
                            {isRev ? "Mark as detected" : "Mark Reviewed"}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
