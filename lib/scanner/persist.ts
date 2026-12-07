import type { SupabaseClient } from "@supabase/supabase-js";
import { BUCKET, MAX_ZIP_BYTES, sourcePath } from "@/lib/storage";
import { scanProject, ScanInputError } from "./index";

export class ScanError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const chunk = <T,>(arr: T[], n: number) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

/**
 * Validate -> scan in memory -> store source (if retained) -> persist scan, files and findings.
 * Runs with the caller's session client, so Row Level Security applies to every query.
 * On failure after the scan row exists, the partial scan is removed and the project is left untouched.
 */
export async function runScan(opts: {
  supabase: SupabaseClient;
  userId: string;
  projectId: string;
  zip?: Uint8Array; // omitted => rescan the stored source
}) {
  const { supabase, userId, projectId } = opts;

  const { data: project, error: pErr } = await supabase.from("projects").select("*").eq("id", projectId).maybeSingle();
  if (pErr) throw new ScanError(500, "Database error while loading the project. Please retry.");
  if (!project) throw new ScanError(404, "Project not found.");

  let zip = opts.zip;
  const fromUpload = !!zip;
  if (zip) {
    if (zip.length === 0) throw new ScanError(400, "The uploaded file is empty.");
    if (zip.length > MAX_ZIP_BYTES) throw new ScanError(413, `The file is larger than the ${Math.round(MAX_ZIP_BYTES / 1048576)} MB limit.`);
  } else {
    if (!project.source_available) throw new ScanError(409, "No stored source is available for this project. Upload a ZIP to scan.");
    const { data, error } = await supabase.storage.from(BUCKET).download(sourcePath(userId, projectId));
    if (error || !data) throw new ScanError(502, "Stored source could not be read from storage. Your project was not deleted; you can retry or upload again.");
    zip = new Uint8Array(await data.arrayBuffer());
  }

  let result;
  try {
    result = scanProject(zip);
  } catch (e) {
    if (e instanceof ScanInputError) throw new ScanError(400, e.message);
    throw new ScanError(500, "Scan could not be completed. Your uploaded project was not deleted. You can retry the scan.");
  }

  // Source retention
  let sourceAvailable = project.source_available as boolean;
  let sourceSize = project.source_size as number;
  if (fromUpload) {
    if (project.delete_source_after_scan) {
      await supabase.storage.from(BUCKET).remove([sourcePath(userId, projectId)]);
      sourceAvailable = false;
      sourceSize = 0;
    } else {
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(sourcePath(userId, projectId), zip, { upsert: true, contentType: "application/zip" });
      if (error) throw new ScanError(502, "The project could not be saved to storage. Nothing was changed; please retry.");
      sourceAvailable = true;
      sourceSize = zip.length;
    }
  }

  const { data: prevScan } = await supabase
    .from("scans")
    .select("id")
    .eq("project_id", projectId)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: scan, error: sErr } = await supabase
    .from("scans")
    .insert({ project_id: projectId, status: "running" })
    .select("id")
    .single();
  if (sErr || !scan) throw new ScanError(500, "Database error while starting the scan. Please retry.");

  try {
    // files
    const fileRows = result.files.map((f) => ({
      project_id: projectId,
      scan_id: scan.id,
      file_name: f.name,
      relative_path: f.path,
      language: f.language,
      file_size: f.size,
    }));
    const pathToId = new Map<string, string>();
    for (const part of chunk(fileRows, 500)) {
      const { data, error } = await supabase.from("project_files").insert(part).select("id, relative_path");
      if (error) throw error;
      data!.forEach((r) => pathToId.set(r.relative_path, r.id));
    }

    // carry "reviewed" over from the previous scan for identical findings
    const reviewed = new Set<string>();
    const prevFp = new Map<string, string>(); // fingerprint -> ai_explanation
    if (prevScan) {
      const { data: prev } = await supabase
        .from("findings")
        .select("fingerprint, status, ai_explanation")
        .eq("scan_id", prevScan.id);
      for (const p of prev ?? []) {
        if (p.status === "reviewed") reviewed.add(p.fingerprint);
        if (p.ai_explanation) prevFp.set(p.fingerprint, p.ai_explanation);
      }
    }

    const findingRows = result.findings.map((f) => ({
      scan_id: scan.id,
      project_id: projectId,
      file_id: pathToId.get(f.filePath) ?? null,
      rule_id: f.ruleId,
      category: f.category,
      severity: f.severity,
      confidence: f.confidence,
      title: f.title,
      description: f.description,
      why_it_matters: f.why,
      file_path: f.filePath,
      language: f.language,
      line_start: f.lineStart,
      line_end: f.lineEnd,
      evidence: f.evidence,
      evidence_start_line: f.evidenceStartLine,
      recommendation: f.recommendation,
      fix_before: f.before ?? null,
      fix_after: f.after ?? null,
      fingerprint: f.fingerprint,
      status: reviewed.has(f.fingerprint) ? "reviewed" : "detected",
      ai_explanation: prevFp.get(f.fingerprint) ?? null,
    }));
    for (const part of chunk(findingRows, 300)) {
      const { error } = await supabase.from("findings").insert(part);
      if (error) throw error;
    }

    const count = (s: string) => result.findings.filter((f) => f.severity === s).length;
    const { error: uErr } = await supabase
      .from("scans")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        files_scanned: result.filesScanned,
        findings_count: result.findings.length,
        high_count: count("HIGH"),
        medium_count: count("MEDIUM"),
        low_count: count("LOW"),
        languages: result.languages,
        skipped: result.skipped,
        architecture: result.architecture,
        limited_analysis: result.limitedAnalysis,
      })
      .eq("id", scan.id);
    if (uErr) throw uErr;

    // Findings from the previous scan that this analyzer no longer detects
    if (prevScan) {
      const current = new Set(result.findings.map((f) => f.fingerprint));
      const { data: prev } = await supabase.from("findings").select("id, fingerprint").eq("scan_id", prevScan.id).neq("status", "no_longer_detected");
      const gone = (prev ?? []).filter((p) => !current.has(p.fingerprint)).map((p) => p.id);
      for (const part of chunk(gone, 100)) {
        await supabase.from("findings").update({ status: "no_longer_detected" }).in("id", part);
      }
    }

    const { error: projErr } = await supabase
      .from("projects")
      .update({
        status: "scanned",
        language_summary: result.languages,
        source_available: sourceAvailable,
        source_size: sourceSize,
      })
      .eq("id", projectId);
    if (projErr) throw projErr;

    // Rescan of stored source with "delete after analysis": remove it now.
    if (!fromUpload && project.delete_source_after_scan) {
      await supabase.storage.from(BUCKET).remove([sourcePath(userId, projectId)]);
      await supabase.from("projects").update({ source_available: false, source_size: 0 }).eq("id", projectId);
    }
    return { scanId: scan.id as string, filesScanned: result.filesScanned, findingsCount: result.findings.length };
  } catch {
    await supabase.from("scans").delete().eq("id", scan.id); // cascades partial files/findings
    await supabase.from("projects").update({ status: "failed" }).eq("id", projectId);
    throw new ScanError(500, "Scan could not be completed. Your uploaded project was not deleted. You can retry the scan.");
  }
}
