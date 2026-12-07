import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import { FindingFilters, FindingsList } from "@/components/findings/FindingsList";
import { filterFindings, latestCompletedByProject, parseFilter } from "@/lib/format";
import type { FindingRow, ProjectRow, ScanRow } from "@/types/db";

export default async function AllFindings({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: scans }, { data: projects }] = await Promise.all([
    supabase.from("scans").select("*").order("created_at", { ascending: false }),
    supabase.from("projects").select("id,name"),
  ]);
  const ids = [...latestCompletedByProject((scans ?? []) as ScanRow[]).values()].map((s) => s.id);
  const all = (ids.length ? (await supabase.from("findings").select("*").in("scan_id", ids).limit(1000)).data ?? [] : []) as FindingRow[];
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
  all.sort((a, b) => rank[a.severity] - rank[b.severity] || rank[a.confidence] - rank[b.confidence]);
  const names = Object.fromEntries(((projects ?? []) as Pick<ProjectRow, "id" | "name">[]).map((p) => [p.id, p.name]));
  const filter = parseFilter(sp);
  return (
    <div className="space-y-4">
      <h1 className="h-page">Findings</h1>
      <p className="text-sm text-muted">From the latest completed scan of each project.</p>
      {all.length === 0 ? <Empty title="No findings">No supported security rules matched, or no scans have completed yet. This does not prove your projects are secure.</Empty> : (
        <>
          <FindingFilters findings={all} filter={filter} action="/findings" />
          <FindingsList findings={filterFindings(all, filter)} projectNames={names} />
        </>
      )}
    </div>
  );
}
