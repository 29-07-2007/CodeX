import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Bars, Empty, LanguageList, Stat } from "@/components/ui";
import { FindingsList } from "@/components/findings/FindingsList";
import { fmtDate, langList, latestCompletedByProject } from "@/lib/format";
import type { FindingRow, ProjectRow, ScanRow } from "@/types/db";

export default async function Dashboard() {
  const supabase = await createClient();
  const [{ data: projects }, { data: scans }] = await Promise.all([
    supabase.from("projects").select("*").order("created_at", { ascending: false }),
    supabase.from("scans").select("*").order("created_at", { ascending: false }),
  ]);
  const ps = (projects ?? []) as ProjectRow[];
  const latest = latestCompletedByProject((scans ?? []) as ScanRow[]);
  const scanIds = [...latest.values()].map((s) => s.id);
  const { data: recent } = scanIds.length
    ? await supabase.from("findings").select("*").in("scan_id", scanIds).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  const findings = ((recent ?? []) as FindingRow[]).sort((a, b) => ({ HIGH: 0, MEDIUM: 1, LOW: 2 })[a.severity] - ({ HIGH: 0, MEDIUM: 1, LOW: 2 })[b.severity]);

  const sum = (k: "files_scanned" | "findings_count" | "high_count" | "medium_count" | "low_count") => [...latest.values()].reduce((n, s) => n + s[k], 0);
  const langs: Record<string, number> = {};
  for (const s of latest.values()) for (const [l, n] of Object.entries(s.languages ?? {})) langs[l] = (langs[l] ?? 0) + n;
  const names = Object.fromEntries(ps.map((p) => [p.id, p.name]));
  const lastScan = [...latest.values()].map((s) => s.completed_at ?? s.created_at).sort().pop();

  if (!ps.length)
    return (
      <div className="space-y-4">
        <h1 className="h-page">Dashboard</h1>
        <Empty title="No projects yet"><Link href="/projects" className="btn btn-primary mt-2">Create your first project</Link></Empty>
      </div>
    );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="h-page">Security Analysis</h1>
          <p className="text-sm text-muted">Latest completed scan per project · {ps.length} project{ps.length === 1 ? "" : "s"} · last scan {fmtDate(lastScan)}</p>
        </div>
        <Link href="/projects" className="btn btn-primary">Projects</Link>
      </div>
      {latest.size === 0 ? (
        <Empty title="No completed scans yet">Open a project and upload a ZIP to run your first scan.</Empty>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Stat label="Files scanned" value={sum("files_scanned")} />
            <Stat label="Findings" value={sum("findings_count")} />
            <Stat label="High" value={sum("high_count")} tone="high" />
            <Stat label="Medium" value={sum("medium_count")} tone="med" />
            <Stat label="Low" value={sum("low_count")} tone="low" />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="card"><h2 className="mb-3 font-semibold">Finding distribution</h2>
              <Bars items={[{ label: "High", value: sum("high_count"), color: "var(--high)" }, { label: "Medium", value: sum("medium_count"), color: "var(--med)" }, { label: "Low", value: sum("low_count"), color: "var(--low)" }]} />
            </div>
            <div className="card"><h2 className="mb-3 font-semibold">Languages detected</h2><LanguageList langs={langList(langs)} /></div>
          </div>
          <div>
            <h2 className="mb-2 font-semibold">Top findings</h2>
            <FindingsList findings={findings.slice(0, 6)} projectNames={names} />
          </div>
        </>
      )}
    </div>
  );
}
