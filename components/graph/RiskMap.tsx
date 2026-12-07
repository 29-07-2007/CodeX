import Link from "next/link";
import type { FindingRow } from "@/types/db";
import { LevelBadge } from "@/components/ui";

// Order in which categories plausibly chain: input handling -> processing -> exposed assets.
const STAGE: Record<string, number> = {
  "Dangerous Function Usage": 1,
  "SQL Injection Indicators": 1,
  "Authentication Weakness": 2,
  "Insecure Configuration": 2,
  "Hardcoded Secrets": 3,
  "Sensitive Information Exposure": 3,
  "Dependency Review": 4,
};

/** Potential Risk Path: findings co-located in one file, ordered by stage. Not a confirmed attack path. */
export default function RiskMap({ findings }: { findings: FindingRow[] }) {
  if (!findings.length) return <p className="text-sm text-muted">No findings, so no risk path can be drawn.</p>;
  const byFile = new Map<string, FindingRow[]>();
  for (const f of findings) byFile.set(f.file_path, [...(byFile.get(f.file_path) ?? []), f]);
  const groups = [...byFile.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 12);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">Potential Risk Path. Findings that share a file, ordered from input handling toward exposed assets. This is a review aid, not a confirmed attack path.</p>
      {groups.map(([file, list]) => {
        const sorted = [...list].sort((a, b) => (STAGE[a.category] ?? 9) - (STAGE[b.category] ?? 9) || a.line_start - b.line_start).slice(0, 6);
        return (
          <div key={file} className="card !p-4">
            <div className="mb-3 break-all font-mono text-xs text-muted">{file}</div>
            <div className="flex flex-wrap items-stretch gap-2">
              {sorted.map((f, i) => (
                <div key={f.id} className="flex items-center gap-2">
                  {i > 0 && <span aria-hidden className="text-muted">→</span>}
                  <Link href={`/projects/${f.project_id}/findings/${f.id}`} className="block rounded-lg border border-line bg-surface2 px-3 py-2 text-sm hover:border-accent">
                    <div className="font-medium">{f.title}</div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-muted">line {f.line_start} <LevelBadge level={f.severity} /></div>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
