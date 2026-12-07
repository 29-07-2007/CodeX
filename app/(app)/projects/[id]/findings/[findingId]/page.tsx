import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { toggleReviewed } from "@/lib/actions";
import { LevelBadge, StatusBadge } from "@/components/ui";
import ExplainPanel from "@/components/findings/ExplainPanel";
import type { FindingRow } from "@/types/db";

export default async function FindingPage({ params }: { params: Promise<{ id: string; findingId: string }> }) {
  const { id, findingId } = await params;
  const supabase = await createClient();
  const { data } = await supabase.from("findings").select("*").eq("id", findingId).eq("project_id", id).maybeSingle();
  if (!data) notFound();
  const f = data as FindingRow;
  const lines = f.evidence.split("\n");
  const weak = f.confidence !== "HIGH";

  return (
    <div className="space-y-6">
      <Link href={`/projects/${id}?tab=findings`} className="text-sm text-accent underline">← Back to findings</Link>
      <div>
        <h1 className="h-page">{f.title}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <LevelBadge level={f.severity} prefix="Severity" />
          <LevelBadge level={f.confidence} prefix="Confidence" />
          <span className="badge bg-surface2">{f.category}</span>
          <StatusBadge status={f.status} />
        </div>
        <p className="mt-3 break-all font-mono text-sm">{f.file_path} <span className="text-muted">· line {f.line_start}{f.line_end !== f.line_start ? `–${f.line_end}` : ""}</span></p>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold">Evidence</h2>
        <pre className="code" aria-label="Code evidence">
          {lines.map((l, i) => {
            const n = f.evidence_start_line + i;
            const hit = n >= f.line_start && n <= f.line_end;
            return (
              <div key={i} className={hit ? "bg-high-bg" : ""}>
                <span className="mr-3 inline-block w-8 select-none text-right text-muted">{n}</span>
                {l}
              </div>
            );
          })}
        </pre>
        <p className="text-sm text-muted">{f.description}</p>
        {weak && <p className="text-sm text-med">This is a potential issue and requires manual review.</p>}
        <p className="text-xs text-muted">Sensitive values are masked. Rule: {f.rule_id}</p>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Why this matters</h2>
        <p className="text-sm">{f.why_it_matters}</p>
        <h3 className="pt-2 text-sm font-semibold">AI explanation</h3>
        <ExplainPanel findingId={f.id} initial={f.ai_explanation} />
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">Recommended improvement</h2>
        <p className="text-sm">{f.recommendation}</p>
        {(f.fix_before || f.fix_after) && (
          <div className="grid gap-3 md:grid-cols-2">
            {f.fix_before && <div><div className="label">Before (concept)</div><pre className="code">{f.fix_before}</pre></div>}
            {f.fix_after && <div><div className="label">Suggested safer approach</div><pre className="code">{f.fix_after}</pre></div>}
          </div>
        )}
        <p className="text-xs text-muted">This is a suggested safer approach, not a guarantee. Review it in the context of your project.</p>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link className="btn" href={`/assistant?project=${id}&ask=${encodeURIComponent(`Explain the finding "${f.title}" in ${f.file_path} line ${f.line_start} like a beginner.`)}`}>Ask AI</Link>
        <form action={toggleReviewed}>
          <input type="hidden" name="finding_id" value={f.id} />
          <input type="hidden" name="project_id" value={id} />
          <input type="hidden" name="current" value={f.status} />
          <button className="btn btn-primary" disabled={f.status === "no_longer_detected"}>{f.status === "reviewed" ? "Mark as Detected" : "Mark Reviewed"}</button>
        </form>
      </div>
    </div>
  );
}
