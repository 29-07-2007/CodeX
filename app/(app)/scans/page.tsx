import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { ProjectRow, ScanRow } from "@/types/db";

export default async function ScansPage() {
  const supabase = await createClient();
  const [{ data: scans }, { data: projects }] = await Promise.all([
    supabase.from("scans").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("projects").select("id,name"),
  ]);
  const names = Object.fromEntries(((projects ?? []) as Pick<ProjectRow, "id" | "name">[]).map((p) => [p.id, p.name]));
  const list = (scans ?? []) as ScanRow[];
  return (
    <div className="space-y-4">
      <h1 className="h-page">Scans</h1>
      {list.length === 0 ? <Empty title="No scans yet">Upload a project ZIP to create your first scan.</Empty> : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {list.map((s) => (
            <li key={s.id}>
              <Link href={`/projects/${s.project_id}?tab=scans`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-surface2">
                <span><span className="font-medium">{names[s.project_id] ?? "Project"}</span> · {fmtDate(s.created_at)} · <span className="capitalize">{s.status}</span></span>
                <span className="text-muted">{s.status === "completed" ? `${s.files_scanned} files · ${s.findings_count} findings` : s.error_message ?? ""}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
