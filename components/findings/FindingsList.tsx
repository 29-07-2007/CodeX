import Link from "next/link";
import type { FindingRow } from "@/types/db";
import type { FindingFilter } from "@/lib/format";
import { LevelBadge, StatusBadge } from "@/components/ui";

export function FindingFilters({ findings, filter, action }: { findings: FindingRow[]; filter: FindingFilter; action: string }) {
  const cats = [...new Set(findings.map((f) => f.category))].sort();
  const langs = [...new Set(findings.map((f) => f.language).filter(Boolean) as string[])].sort();
  const sel = (name: string, value: string | undefined, opts: string[], all: string) => (
    <div>
      <label className="label" htmlFor={`f-${name}`}>{name}</label>
      <select id={`f-${name}`} name={name} defaultValue={value ?? ""} className="input">
        <option value="">{all}</option>
        {opts.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
  return (
    <form method="get" action={action} className="card grid gap-3 !p-4 sm:grid-cols-2 lg:grid-cols-6">
      <input type="hidden" name="tab" value="findings" />
      <div className="lg:col-span-2">
        <label className="label" htmlFor="f-q">Search title or file</label>
        <input id="f-q" name="q" defaultValue={filter.q} className="input" placeholder="e.g. Database.java" />
      </div>
      {sel("severity", filter.severity, ["HIGH", "MEDIUM", "LOW"], "All")}
      {sel("confidence", filter.confidence, ["HIGH", "MEDIUM", "LOW"], "All")}
      {sel("category", filter.category, cats, "All")}
      {sel("language", filter.language, langs, "All")}
      <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
        <button className="btn btn-primary">Apply filters</button>
        <Link href={`${action}?tab=findings`} className="btn">Reset</Link>
      </div>
    </form>
  );
}

export function FindingsList({ findings, projectNames }: { findings: FindingRow[]; projectNames?: Record<string, string> }) {
  if (!findings.length) return <div className="card text-center text-sm text-muted">No findings match. If nothing was detected, that means no supported security rules matched. It does not prove the project is secure.</div>;
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
      {findings.map((f) => (
        <li key={f.id}>
          <Link href={`/projects/${f.project_id}/findings/${f.id}`} className="block px-4 py-3 hover:bg-surface2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{f.title}</span>
              <LevelBadge level={f.severity} prefix="Severity" />
              <LevelBadge level={f.confidence} prefix="Confidence" />
              <StatusBadge status={f.status} />
            </div>
            <div className="mt-1 break-all font-mono text-xs text-muted">
              {projectNames?.[f.project_id] ? `${projectNames[f.project_id]} · ` : ""}{f.file_path}:{f.line_start} · {f.category}
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
