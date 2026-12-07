import { NO_EVIDENCE, type ChatProject, type FindingContext } from "./index";

// Deterministic answers built ONLY from analyzer findings. Used when no AI key is configured
// or the AI provider fails, so the assistant is never a single point of failure.

const NOTE = "\n\n(Answered directly from the analyzer's evidence. AI-written explanations are not available right now.)";
const REVIEW = "This is a potential issue and requires manual review.";

const W = { HIGH: 3, MEDIUM: 2, LOW: 1 } as Record<string, number>;
const score = (f: FindingContext) => W[f.severity] * 10 + W[f.confidence];
const loc = (f: FindingContext) => `${f.file_path}:${f.line_start}${f.line_end !== f.line_start ? `-${f.line_end}` : ""}`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
const line = (f: FindingContext) => `${f.title} (${cap(f.severity)} severity, ${cap(f.confidence)} confidence) at ${loc(f)}`;
const evidenceLine = (f: FindingContext) => {
  const rows = f.evidence.split("\n");
  const start = f.evidence_start_line ?? 1;
  return (rows[f.line_start - start] ?? rows[Math.min(2, rows.length - 1)] ?? "").trim();
};
const caution = (f: FindingContext) => (f.confidence === "HIGH" ? "" : `\n${REVIEW}`);

function pick(findings: FindingContext[], q: string): FindingContext | null {
  const ql = q.toLowerCase();
  const byName = findings.filter((f) => ql.includes(f.file_path.toLowerCase()) || ql.includes(f.file_path.split("/").pop()!.toLowerCase()));
  if (byName.length) return byName[0];
  const byCat = findings.find((f) => ql.includes(f.category.toLowerCase().split(" ")[0]) || ql.includes(f.title.toLowerCase()));
  return byCat ?? findings[0] ?? null;
}

const GREETING = /^(hi+|hello+|hey+|hii+|hola|yo|good (morning|afternoon|evening)|namaste|vanakkam|thanks?|thank you|ok(ay)?|help)[\s!.?]*$/i;

/** Questions that need no LLM: greetings, and projects with no findings (nothing to explain). */
export function shouldAnswerLocally(p: ChatProject, question: string): boolean {
  return GREETING.test(question.trim()) || (!!p.scan && p.findings.length === 0) || !p.scan;
}

export function answerFromEvidence(p: ChatProject, question: string): string {
  const q = question.toLowerCase();
  if (!p.scan) return "This project has no completed scan yet. Upload a ZIP first, then I can answer from the analyzer's findings." + NOTE;
  const all = [...p.findings].sort((a, b) => score(b) - score(a));
  const langs = Object.entries(p.languages).map(([k, v]) => `${k} (${v})`).join(", ") || "none detected";
  if (GREETING.test(q.trim())) {
    return `Hello! I'm the Security Assistant for "${p.name}". The latest scan analysed ${p.scan.files_scanned} files (${langs}) and ${all.length ? `detected ${all.length} finding${all.length > 1 ? "s" : ""}` : "no supported security rules matched"}.\n\n${all.length ? "Try: \"Which file should I review first?\", \"Why is this issue risky?\", \"Explain the top finding like a beginner.\" or \"How can I improve these findings?\"" : "Ask me about the scan, the languages detected or what the analyzer checks."}`;
  }
  if (all.length === 0) {
    const checks = "hardcoded secrets, SQL injection patterns, dangerous function calls, sensitive data in logs, weak authentication patterns, insecure configuration and unpinned dependencies";
    if (/fix|solve|error|issue|problem|risk|risky|vulnerab|wrong|bug|improve|explain|why|how/.test(q)) {
      return `There is nothing to fix from the analyzer's results: it scanned ${p.scan.files_scanned} files (${langs}) and no supported security rules matched.\n\nThis does not prove the project is secure. The analyzer only checks ${checks}, and only in Java, Python, JavaScript and TypeScript (plus SQL and config files).\n\nIf you expected a finding: make sure the code is inside the ZIP in a supported file type, then upload the new version to rescan. If you have a runtime or build error, that is outside what this analyzer inspects, so I cannot diagnose it from this project's evidence.` + NOTE;
    }
    if (/language|tech|stack|architecture|framework|file/.test(q)) {
      const arch = p.architecture.length ? p.architecture.map((a) => `${a.layer}: ${a.label} (from ${a.evidence})`).join("; ") : "Architecture could not be reliably inferred from the available project files.";
      return `Languages detected: ${langs}. Files analysed: ${p.scan.files_scanned}.\n${arch}` + NOTE;
    }
    return `${NO_EVIDENCE}\n\nThe latest scan of this project (${p.scan.files_scanned} files: ${langs}) produced no findings, so there is nothing to explain. I can tell you what the analyzer checks (${checks}) or describe the languages detected.`;
  }
  const top = pick(all, q)!;

  // which file first / priority
  if (/(which|what).*(file|part)|review first|priority|start (with|where)|first/.test(q)) {
    const byFile = new Map<string, FindingContext[]>();
    for (const f of all) byFile.set(f.file_path, [...(byFile.get(f.file_path) ?? []), f]);
    const ranked = [...byFile.entries()].map(([file, fs]) => ({ file, fs, s: fs.reduce((a, f) => a + score(f), 0) })).sort((a, b) => b.s - a.s);
    const first = ranked[0];
    const rest = ranked.slice(1, 4).map((r) => `  - ${r.file} (${r.fs.length} finding${r.fs.length > 1 ? "s" : ""})`).join("\n");
    return `Review ${first.file} first. It has the most serious findings:\n${first.fs.slice(0, 4).map((f) => `  - ${line(f)}`).join("\n")}` + (rest ? `\n\nThen look at:\n${rest}` : "") + NOTE;
  }

  // how to improve / fix
  if (/improve|fix|solve|resolve|remediat|secure this|safer|how (can|do|should)/.test(q)) {
    const seen = new Set<string>();
    const items = all.filter((f) => (seen.has(f.category) ? false : (seen.add(f.category), true))).slice(0, 4);
    return `Suggested safer approach, starting with the most serious categories:\n\n${items.map((f, i) => `${i + 1}. ${f.category} (e.g. ${loc(f)})\n   ${f.recommendation}`).join("\n\n")}\n\nAfter changing the code, upload the improved version and compare scans. A finding that disappears is only "no longer detected by this analyzer", not proof it is fully resolved.` + NOTE;
  }

  // beginner explanation / what does
  if (/beginner|simple|explain|what (is|does|are)|meaning|understand/.test(q)) {
    return `Here is the ${all[0] === top ? "top" : "matching"} finding in simple terms.\n\nWhat was found: ${top.title} in ${loc(top)}.\nWhat the analyzer saw: ${top.description}\nThe line in question: ${evidenceLine(top)}\nWhy it matters: ${top.why_it_matters ?? "Code like this can be risky if the value can be controlled by, or seen by, someone who should not have that access."}\nSuggested safer approach: ${top.recommendation}${caution(top)}` + NOTE;
  }

  // why risky
  if (/why|risk|danger|matter|impact|harm/.test(q)) {
    return `${line(top)}\n\nEvidence:\n${evidenceLine(top)}\n\nWhy it matters: ${top.why_it_matters ?? top.description}\n\nSuggested safer approach: ${top.recommendation}${caution(top)}` + NOTE;
  }

  // summary / what issues
  if (/issue|problem|finding|vulnerab|summary|overview|what.*(wrong|found)|how many|list|show|scan|result/.test(q)) {
    const c = (s: string) => p.findings.filter((f) => f.severity === s).length;
    const cats = [...new Set(all.map((f) => f.category))].map((k) => `${k} (${all.filter((f) => f.category === k).length})`).join(", ");
    return `The latest scan analysed ${p.scan.files_scanned} files and detected ${all.length} finding${all.length > 1 ? "s" : ""}: ${c("HIGH")} high, ${c("MEDIUM")} medium, ${c("LOW")} low severity.\nCategories: ${cats}.\n\nMost serious:\n${all.slice(0, 5).map((f) => `  - ${line(f)}`).join("\n")}\n\nSeverity is the potential impact; confidence is how strongly the evidence supports the finding. Lower-confidence items need manual review.` + NOTE;
  }

  if (/language|tech|stack|architecture|framework/.test(q)) {
    const langs = Object.entries(p.languages).map(([k, v]) => `${k} (${v})`).join(", ") || "none detected";
    const arch = p.architecture.length ? p.architecture.map((a) => `${a.layer}: ${a.label} (from ${a.evidence})`).join("; ") : "Architecture could not be reliably inferred from the available project files.";
    return `Languages detected: ${langs}.\n${arch}` + NOTE;
  }

  return `${NO_EVIDENCE}\n\nI can answer from this project's ${all.length} verified finding${all.length > 1 ? "s" : ""}. Try: "Which file should I review first?", "Why is this issue risky?", "Explain the top finding like a beginner." or "How can I improve these findings?"`;
}

/** Plain-text explanation of one finding, built only from analyzer fields. */
export function explainFromEvidence(f: FindingContext): string {
  return [
    `What was found: ${f.title} at ${loc(f)}.`,
    `What the evidence shows: ${f.description}${evidenceLine(f) ? `\nThe line: ${evidenceLine(f)}` : ""}`,
    `Why it matters: ${f.why_it_matters ?? "This pattern can be risky if the value is controlled by, or visible to, someone who should not have that access."}`,
    `Suggested safer approach: ${f.recommendation}`,
    f.confidence === "HIGH" ? "" : REVIEW,
    "(Written from the analyzer's evidence; an AI-written explanation is not available right now.)",
  ].filter(Boolean).join("\n\n");
}
