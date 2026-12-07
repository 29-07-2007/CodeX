import { createHash } from "node:crypto";
import { rulesFor } from "@/lib/security-rules";
import { inferArchitecture } from "./architecture";
import { redactText } from "./redact";
import type { Finding, Language, ScannedFile, ScanResult } from "./types";
import { extractProject } from "./zip";

export * from "./types";

const CODE_LANGS: Language[] = ["Java", "Python", "JavaScript", "TypeScript"];
const MAX_FINDINGS_PER_RULE_FILE = 25;
const MAX_COLLECTED = 50_000; // safety bound while scanning
export const MAX_STORED_FINDINGS = 1000; // most severe findings kept per scan

function snippet(file: ScannedFile, start: number, end: number) {
  const lines = file.text.split(/\r?\n/);
  const from = Math.max(1, start - 2);
  const to = Math.min(lines.length, end + 2);
  const text = lines
    .slice(from - 1, to)
    .map((l) => (l.length > 240 ? l.slice(0, 240) + " …" : l))
    .join("\n");
  return { text: redactText(text), from };
}

export function analyzeFiles(files: ScannedFile[]): Finding[] {
  const findings: Finding[] = [];
  for (const file of files) {
    if (findings.length >= MAX_COLLECTED) break;
    for (const rule of rulesFor(file)) {
      if (findings.length >= MAX_COLLECTED) break;
      let matches;
      try {
        matches = rule.check(file);
      } catch {
        continue; // a broken rule must never abort the whole scan
      }
      for (const m of matches.slice(0, MAX_FINDINGS_PER_RULE_FILE)) {
        const lineEnd = m.lineEnd ?? m.line;
        const sn = snippet(file, m.line, lineEnd);
        const norm = redactText(m.matched).replace(/\s+/g, " ").trim();
        // fingerprint ignores line numbers so a rescan can match moved code
        const fingerprint = createHash("sha256").update(`${rule.id}|${file.path}|${norm}`).digest("hex").slice(0, 32);
        findings.push({
          ruleId: rule.id,
          category: rule.category,
          severity: m.severity ?? rule.severity,
          confidence: m.confidence,
          title: rule.title,
          description: m.note ? `${rule.description} ${m.note}` : rule.description,
          why: rule.why,
          recommendation: rule.recommendation,
          before: rule.before,
          after: rule.after,
          filePath: file.path,
          language: file.language,
          lineStart: m.line,
          lineEnd,
          evidence: sn.text,
          evidenceStartLine: sn.from,
          fingerprint,
        });
        if (findings.length >= MAX_COLLECTED) break;
      }
    }
  }
  const rank = { HIGH: 0, MEDIUM: 1, LOW: 2 } as const;
  findings.sort((a, b) => rank[a.severity] - rank[b.severity] || rank[a.confidence] - rank[b.confidence] || a.filePath.localeCompare(b.filePath) || a.lineStart - b.lineStart);
  return findings;
}

/** Pure, side-effect-free scan of a ZIP buffer. Never executes uploaded content. */
export function scanProject(zip: Uint8Array): ScanResult {
  const { files, skipped } = extractProject(zip);
  const languages: Record<string, number> = {};
  for (const f of files) languages[f.language] = (languages[f.language] ?? 0) + 1;
  const all = analyzeFiles(files); // sorted: severity, then confidence
  const findings = all.slice(0, MAX_STORED_FINDINGS);
  const limitedAnalysis = Object.keys(languages).filter((l) => !CODE_LANGS.includes(l as Language) && l !== "Config");
  if (all.length > findings.length) {
    limitedAnalysis.push(`Finding limit reached: showing the ${findings.length} highest-severity findings out of ${all.length >= MAX_COLLECTED ? `${MAX_COLLECTED}+` : all.length} detected`);
  }
  if (!Object.keys(languages).some((l) => CODE_LANGS.includes(l as Language))) limitedAnalysis.push("No Java/Python/JavaScript/TypeScript source found");
  return {
    files: files.map(({ path, name, language, size }) => ({ path, name, language, size })),
    languages,
    findings,
    skipped,
    architecture: inferArchitecture(files),
    filesScanned: files.length,
    limitedAnalysis,
  };
}

export { compareFindings } from "./compare";
