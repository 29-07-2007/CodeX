import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Bars, Empty, LanguageList, Notice, Stat } from "@/components/ui";
import Uploader from "@/components/scanner/Uploader";
import RescanButton from "@/components/scanner/RescanButton";
import DeleteProjectButton from "@/components/projects/DeleteProjectButton";
import RetentionForm from "@/components/projects/RetentionForm";
import { FindingFilters, FindingsList } from "@/components/findings/FindingsList";
import ChatBox from "@/components/findings/ChatBox";
import RiskMap from "@/components/graph/RiskMap";
import Architecture from "@/components/graph/Architecture";
import { filterFindings, fmtBytes, fmtDate, langList, parseFilter } from "@/lib/format";
import { MAX_ZIP_BYTES } from "@/lib/storage";
import type { ChatRow, FindingRow, ProjectRow, ScanRow } from "@/types/db";

const TABS = [
  ["overview", "Overview"],
  ["findings", "Security Findings"],
  ["files", "Files"],
  ["scans", "Scan History"],
  ["risk", "Risk Map"],
  ["assistant", "AI Assistant"],
  ["privacy", "Privacy"],
] as const;

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tab = TABS.some(([t]) => t === sp.tab) ? (sp.tab as string) : "overview";
  const supabase = await createClient();

  const { data: project } = await supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (!project) notFound();
  const p = project as ProjectRow;

  const { data: scanRows } = await supabase.from("scans").select("*").eq("project_id", id).order("created_at", { ascending: false });
  const scans = (scanRows ?? []) as ScanRow[];
  const latest = scans.find((s) => s.status === "completed");
  const failed = scans[0]?.status === "failed" ? scans[0] : null;

  const needsFindings = ["overview", "findings", "risk"].includes(tab);
  const findings = (needsFindings && latest
    ? (await supabase.from("findings").select("*").eq("scan_id", latest.id).order("line_start")).data ?? []
    : []) as FindingRow[];
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
  findings.sort((a, b) => rank[a.severity] - rank[b.severity] || rank[a.confidence] - rank[b.confidence]);

  const maxMb = Math.round(MAX_ZIP_BYTES / 1024 / 1024);
  const errorMsg = typeof sp.error === "string" ? sp.error : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="h-page">{p.name}</h1>
          {p.description && <p className="text-sm text-muted">{p.description}</p>}
          <p className="mt-1 text-sm text-muted">
            Last scan: {fmtDate(latest?.completed_at)} · Files: {latest?.files_scanned ?? 0} · Languages: {langList(latest?.languages).map(([l]) => l).join(", ") || "none detected"} · Findings: {latest?.findings_count ?? 0}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <RescanButton projectId={p.id} disabled={!p.source_available} />
          <Link href={`/projects/${p.id}?tab=overview#upload`} className="btn">Upload New Version</Link>
          <DeleteProjectButton projectId={p.id} />
        </div>
      </div>

      {errorMsg && <Notice kind="error">{errorMsg}</Notice>}
      {failed && (
        <Notice kind="error">
          Scan could not be completed{failed.error_message ? `: ${failed.error_message}` : "."} Your uploaded project was not deleted. You can retry the scan.
        </Notice>
      )}

      <nav aria-label="Project sections" className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([t, label]) => (
          <Link key={t} href={`/projects/${p.id}?tab=${t}`} aria-current={t === tab ? "page" : undefined}
            className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${t === tab ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"}`}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <div className="space-y-6">
          {latest ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <Stat label="Files scanned" value={latest.files_scanned} />
                <Stat label="Findings" value={latest.findings_count} />
                <Stat label="High" value={latest.high_count} tone="high" />
                <Stat label="Medium" value={latest.medium_count} tone="med" />
                <Stat label="Low" value={latest.low_count} tone="low" />
              </div>
              {latest.findings_count === 0 && <Notice>No supported security rules matched this project. This does not mean the project is secure.</Notice>}
              {latest.limited_analysis?.length > 0 && <Notice>Limited analysis: {latest.limited_analysis.join("; ")}. The analyzer has no dedicated rules for these.</Notice>}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="card"><h2 className="mb-3 font-semibold">Languages detected</h2><LanguageList langs={langList(latest.languages)} /></div>
                <div className="card"><h2 className="mb-3 font-semibold">Finding distribution</h2>
                  <Bars items={[{ label: "High", value: latest.high_count, color: "var(--high)" }, { label: "Medium", value: latest.medium_count, color: "var(--med)" }, { label: "Low", value: latest.low_count, color: "var(--low)" }]} />
                </div>
              </div>
              <div className="card"><h2 className="mb-3 font-semibold">Project architecture</h2><Architecture components={latest.architecture ?? []} /></div>
              <div><h2 className="mb-2 font-semibold">Recent findings</h2><FindingsList findings={findings.slice(0, 5)} /></div>
            </>
          ) : (
            <Empty title="No completed scan yet">Upload a ZIP below to analyze this project.</Empty>
          )}
          <div id="upload" className="card space-y-3">
            <h2 className="font-semibold">{latest ? "Upload improved version" : "Upload project"}</h2>
            <Uploader projectId={p.id} maxMb={maxMb} label={latest ? "Choose new version" : "Choose ZIP File"} />
            {scans.length > 1 && <Link href={`/projects/${p.id}/compare`} className="btn">Compare latest scans</Link>}
          </div>
        </div>
      )}

      {tab === "findings" && (
        <div className="space-y-4">
          {!latest ? <Empty title="No completed scan yet" /> : (
            <>
              <FindingFilters findings={findings} filter={parseFilter(sp)} action={`/projects/${p.id}`} />
              <FindingsList findings={filterFindings(findings, parseFilter(sp))} />
            </>
          )}
        </div>
      )}

      {tab === "files" && <FilesTab projectId={p.id} scanId={latest?.id} />}

      {tab === "scans" && (
        <div className="space-y-3">
          {scans.length === 0 && <Empty title="No scans yet" />}
          {scans.length > 1 && <Link href={`/projects/${p.id}/compare`} className="btn">Compare latest scans</Link>}
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {scans.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <span>{fmtDate(s.created_at)} · <span className="capitalize">{s.status}</span></span>
                <span className="text-muted">{s.status === "completed" ? `${s.files_scanned} files · ${s.findings_count} findings (H ${s.high_count} / M ${s.medium_count} / L ${s.low_count})` : s.error_message ?? ""}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {tab === "risk" && (
        <div className="space-y-6">
          <RiskMap findings={findings} />
        </div>
      )}

      {tab === "assistant" && <AssistantTab projectId={p.id} />}

      {tab === "privacy" && (
        <div className="card space-y-3">
          <h2 className="font-semibold">Retention for this project</h2>
          <RetentionForm project={p} />
          <p className="text-xs text-muted">Stored source: {p.source_available ? `available (${fmtBytes(p.source_size)})` : "not stored"}. Likely secrets are masked in evidence and redacted before any AI request.</p>
        </div>
      )}
    </div>
  );
}

async function FilesTab({ projectId, scanId }: { projectId: string; scanId?: string }) {
  if (!scanId) return <Empty title="No completed scan yet" />;
  const supabase = await createClient();
  const { data } = await supabase.from("project_files").select("relative_path,language,file_size").eq("scan_id", scanId).order("relative_path").limit(1000);
  const files = data ?? [];
  if (!files.length) return <Empty title="No supported files were scanned" />;
  return (
    <div key={projectId} className="overflow-x-auto rounded-xl border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs uppercase text-muted"><tr><th className="px-4 py-2">Path</th><th className="px-4 py-2">Language</th><th className="px-4 py-2 text-right">Size</th></tr></thead>
        <tbody>
          {files.map((f) => (
            <tr key={f.relative_path} className="border-b border-line last:border-0">
              <td className="break-all px-4 py-2 font-mono text-xs">{f.relative_path}</td>
              <td className="px-4 py-2">{f.language}</td>
              <td className="px-4 py-2 text-right tabular-nums">{fmtBytes(f.file_size)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

async function AssistantTab({ projectId }: { projectId: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("chat_messages").select("id,role,message,created_at").eq("project_id", projectId).order("created_at");
  return <ChatBox projectId={projectId} initial={(data ?? []) as ChatRow[]} />;
}
