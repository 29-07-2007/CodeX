import type { Level } from "@/lib/scanner/types";

export interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  language_summary: Record<string, number>;
  status: "created" | "scanning" | "scanned" | "failed";
  retention_policy: "keep" | "24h" | "7d" | "30d";
  delete_source_after_scan: boolean;
  source_available: boolean;
  source_size: number;
  delete_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ScanRow {
  id: string;
  project_id: string;
  status: "running" | "completed" | "failed";
  started_at: string;
  completed_at: string | null;
  files_scanned: number;
  findings_count: number;
  high_count: number;
  medium_count: number;
  low_count: number;
  languages: Record<string, number>;
  skipped: Record<string, number>;
  architecture: { layer: string; label: string; evidence: string }[];
  limited_analysis: string[];
  error_message: string | null;
  created_at: string;
}

export interface FindingRow {
  id: string;
  scan_id: string;
  project_id: string;
  rule_id: string;
  category: string;
  severity: Level;
  confidence: Level;
  title: string;
  description: string;
  why_it_matters: string | null;
  file_path: string;
  language: string | null;
  line_start: number;
  line_end: number;
  evidence: string;
  evidence_start_line: number;
  recommendation: string;
  fix_before: string | null;
  fix_after: string | null;
  fingerprint: string;
  status: "detected" | "reviewed" | "no_longer_detected";
  ai_explanation: string | null;
  created_at: string;
}

export interface ChatRow {
  id: string;
  role: "user" | "assistant";
  message: string;
  created_at: string;
}
