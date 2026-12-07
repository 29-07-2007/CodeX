import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { compareFindings } from "@/lib/scanner";
import { Empty, LevelBadge } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { FindingRow, ScanRow } from "@/types/db";

type F = FindingRow & { ruleId: string; filePath: string };
const norm = (r: FindingRow): F => ({ ...r, ruleId: r.rule_id, filePath: r.file_path });

export default async function Compare({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: project } = await supabase.from("projects").select("id,name").eq("id", id).maybeSingle();
  if (!project) notFound();
  const { data } = await supabase.from("scans").select("*").eq("project_id", id).eq("status", "completed").order("created_at", { ascending: false });
  const scans = (data ?? []) as ScanRow[];
  const back = <Link href={`/projects/${id}?tab=scans`} className="text-sm text-accent underline">← Back to project</Link>;
  if (scans.length < 2) return <div className="space-y-4">{back}<Empty title="Two completed scans are needed to compare">Upload an improved version to create a second scan.</Empty></div>;

  const next = scans.find((s) => s.id === sp.b) ?? scans[0];
  const prev = scans.find((s) => s.id === sp.a) ?? scans.find((s) => s.created_at < next.created_at) ?? scans[1];
  const load = async (sid: string) => ((await supabase.from("findings").select("*").eq("scan_id", sid)).data ?? []) as FindingRow[];
  const [pf, nf] = await Promise.all([load(prev.id), load(next.id)]);
  const diff = compareFindings(pf.map(norm), nf.map(norm));

  const Section = ({ title, items }: { title: string; items: FindingRow[] }) => (
    <section className="space-y-2">
      <h2 className="font-semibold">{title} <span className="text-muted">({items.length})</span></h2>
      {items.length === 0 ? <p className="text-sm text-muted">None.</p> : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
          {items.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm">
              <span className="font-medium">{f.title}</span><LevelBadge level={f.severity} />
              <span className="break-all font-mono text-xs text-muted">{f.file_path}:{f.line_start}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <div className="space-y-6">
      {back}
      <h1 className="h-page">Scan comparison: {project.name}</h1>
      <form method="get" className="card grid gap-3 !p-4 md:grid-cols-3">
        {(["a", "b"] as const).map((k) => (
          <div key={k}>
            <label className="label" htmlFor={k}>{k === "a" ? "Previous scan" : "New scan"}</label>
            <select id={k} name={k} defaultValue={k === "a" ? prev.id : next.id} className="input">
              {scans.map((s) => <option key={s.id} value={s.id}>{fmtDate(s.created_at)} · {s.findings_count} findings</option>)}
            </select>
          </div>
        ))}
        <div className="self-end"><button className="btn btn-primary">Compare</button></div>
      </form>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card"><div className="label">Previous scan</div><div className="text-3xl font-semibold">{prev.findings_count} findings</div></div>
        <div className="card"><div className="label">New scan</div><div className="text-3xl font-semibold">{next.findings_count} findings</div></div>
      </div>
      <Section title="New findings" items={diff.added} />
      <Section title="No longer detected by this analyzer" items={diff.resolved} />
      <Section title="Still detected" items={diff.still} />
      <section className="space-y-2">
        <h2 className="font-semibold">Changed findings <span className="text-muted">({diff.changed.length})</span></h2>
        {diff.changed.length === 0 ? <p className="text-sm text-muted">None.</p> : (
          <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
            {diff.changed.map(({ before, after }) => (
              <li key={after.id} className="px-4 py-2 text-sm">
                <span className="font-medium">{after.title}</span> <span className="break-all font-mono text-xs text-muted">{after.file_path}: line {before.line_start} → {after.line_start}, evidence changed</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-xs text-muted">“No longer detected” means the current rules no longer match. It does not mean the project is secure.</p>
    </div>
  );
}
