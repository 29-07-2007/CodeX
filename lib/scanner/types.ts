export type Level = "HIGH" | "MEDIUM" | "LOW";
export type Language = "Java" | "Python" | "JavaScript" | "TypeScript" | "SQL" | "Config";

export interface ScannedFile {
  path: string;
  name: string;
  language: Language;
  size: number;
  text: string;
}

export interface RuleMatch {
  line: number; // 1-based
  lineEnd?: number;
  confidence: Level;
  severity?: Level; // overrides rule default
  matched: string; // the offending text (will be masked/redacted before storage)
  note?: string;
}

export interface Rule {
  id: string;
  category: Category;
  title: string;
  severity: Level;
  description: string; // what the pattern is
  why: string; // why it matters
  recommendation: string;
  before?: string;
  after?: string;
  languages: Language[] | "*";
  /** Only run on files whose path passes this filter (e.g. manifests). */
  fileFilter?: (path: string) => boolean;
  /** Purely deterministic: examine a file, return matches. */
  check(file: ScannedFile): RuleMatch[];
}

export type Category =
  | "Hardcoded Secrets"
  | "SQL Injection Indicators"
  | "Dangerous Function Usage"
  | "Sensitive Information Exposure"
  | "Authentication Weakness"
  | "Insecure Configuration"
  | "Dependency Review";

export interface Finding {
  ruleId: string;
  category: Category;
  severity: Level;
  confidence: Level;
  title: string;
  description: string;
  why: string;
  recommendation: string;
  before?: string;
  after?: string;
  filePath: string;
  language: Language;
  lineStart: number;
  lineEnd: number;
  /** Redacted code snippet with a few lines of context. */
  evidence: string;
  /** Line number of first line in `evidence`. */
  evidenceStartLine: number;
  fingerprint: string;
}

export interface ArchitectureComponent {
  layer: "Frontend" | "API" | "Authentication" | "Database";
  label: string;
  evidence: string; // file path or manifest entry that supports it
}

export interface ScanResult {
  files: { path: string; name: string; language: Language; size: number }[];
  languages: Record<string, number>;
  findings: Finding[];
  skipped: { ignored: number; unsupported: number; tooLarge: number; binary: number; envFiles: number };
  architecture: ArchitectureComponent[];
  filesScanned: number;
  /** Languages seen that have no dedicated rules (honest reporting). */
  limitedAnalysis: string[];
}

export class ScanInputError extends Error {}
