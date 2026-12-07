import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createProject } from "@/lib/actions";
import { RETENTION_OPTIONS, retentionLabel } from "@/lib/retention";
import { Empty, Notice } from "@/components/ui";
import { fmtDay, langList, latestCompletedByProject } from "@/lib/format";
import type { ProjectRow, ScanRow } from "@/types/db";

export default async function Projects({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: projects }, { data: scans }] = await Promise.all([
    supabase.from("projects").select("*").order("created_at", { ascending: false }),
    supabase.from("scans").select("*").order("created_at", { ascending: false }),
  ]);
  const latest = latestCompletedByProject((scans ?? []) as ScanRow[]);
  const ps = (projects ?? []) as ProjectRow[];
  return (
    <div className="space-y-6">
      <h1 className="h-page">Projects</h1>
      {sp.error && <Notice kind="error">{sp.error}</Notice>}
      {sp.deleted && <Notice>Project permanently deleted.</Notice>}
      <form action={createProject} className="card grid gap-3 md:grid-cols-2">
        <h2 className="font-semibold md:col-span-2">Create project</h2>
        <div><label className="label" htmlFor="name">Name</label><input id="name" name="name" required maxLength={120} className="input" placeholder="College Management System" /></div>
        <div><label className="label" htmlFor="description">Description (optional)</label><input id="description" name="description" maxLength={500} className="input" /></div>
        <div><label className="label" htmlFor="retention">Data retention</label>
          <select id="retention" name="retention" defaultValue="keep" className="input">{RETENTION_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
        <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="delete_source" /> Delete source ZIP after analysis</label>
        <div className="md:col-span-2"><button className="btn btn-primary">Create project</button></div>
      </form>
      {ps.length === 0 ? <Empty title="No projects yet">Create one above, then upload a ZIP.</Empty> : (
        <div className="grid gap-4 md:grid-cols-2">
          {ps.map((p) => {
            const s = latest.get(p.id);
            return (
              <Link key={p.id} href={`/projects/${p.id}`} className="card block hover:border-accent">
                <div className="font-semibold">{p.name}</div>
                <div className="mt-1 text-sm text-muted">{s ? `${s.files_scanned} files · ${s.findings_count} findings (${s.high_count} high) · ${langList(s.languages).map(([l]) => l).join(", ") || "no supported languages"}` : "Not scanned yet"}</div>
                <div className="mt-2 text-xs text-muted">{retentionLabel(p.retention_policy)}{p.delete_at ? ` · deletes ${fmtDay(p.delete_at)}` : ""}</div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
