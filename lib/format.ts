import type { FindingRow, ScanRow } from "@/types/db";

export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "—";
export const fmtDay = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleDateString("en-US", { dateStyle: "long" }) : "—";

export function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const langList = (m: Record<string, number> | null | undefined) =>
  Object.entries(m ?? {}).sort((a, b) => b[1] - a[1]);

/** First (= newest) completed scan per project, given scans sorted newest-first. */
export function latestCompletedByProject(scans: ScanRow[]) {
  const map = new Map<string, ScanRow>();
  for (const s of scans) if (s.status === "completed" && !map.has(s.project_id)) map.set(s.project_id, s);
  return map;
}

export interface FindingFilter {
  severity?: string;
  confidence?: string;
  category?: string;
  language?: string;
  q?: string;
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
export function parseFilter(sp: Record<string, string | string[] | undefined>): FindingFilter {
  return {
    severity: one(sp.severity),
    confidence: one(sp.confidence),
    category: one(sp.category),
    language: one(sp.language),
    q: one(sp.q).trim().slice(0, 100),
  };
}

export function filterFindings(list: FindingRow[], f: FindingFilter) {
  const q = f.q?.toLowerCase();
  return list.filter(
    (x) =>
      (!f.severity || x.severity === f.severity) &&
      (!f.confidence || x.confidence === f.confidence) &&
      (!f.category || x.category === f.category) &&
      (!f.language || x.language === f.language) &&
      (!q || x.title.toLowerCase().includes(q) || x.file_path.toLowerCase().includes(q)),
  );
}
