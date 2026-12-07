import { NextResponse } from "next/server";
import { explainFinding, type FindingContext } from "@/lib/ai";
import { explainFromEvidence } from "@/lib/ai/fallback";

export const runtime = "nodejs";
export const maxDuration = 150;

/** Demo explanation. Stateless; only the (already redacted) evidence of one finding is sent to the AI. */
export async function POST(req: Request) {
  let f;
  try {
    f = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const ok = f && typeof f.title === "string" && typeof f.evidence === "string" && typeof f.filePath === "string";
  if (!ok || f.evidence.length > 4000) return NextResponse.json({ error: "Invalid finding." }, { status: 400 });
  const ctx: FindingContext = {
    title: String(f.title).slice(0, 200),
    category: String(f.category ?? "").slice(0, 100),
    severity: String(f.severity ?? ""),
    confidence: String(f.confidence ?? ""),
    file_path: String(f.filePath).slice(0, 300),
    line_start: Number(f.lineStart) || 0,
    line_end: Number(f.lineEnd) || 0,
    description: String(f.description ?? "").slice(0, 1000),
    evidence: f.evidence,
    evidence_start_line: Number(f.evidenceStartLine) || 1,
    why_it_matters: typeof f.why === "string" ? f.why.slice(0, 1000) : null,
    recommendation: String(f.recommendation ?? "").slice(0, 1000),
  };
  try {
    return NextResponse.json({ explanation: await explainFinding(ctx) });
  } catch {
    // No AI key or provider failure: explain from the analyzer's own evidence.
    return NextResponse.json({ explanation: explainFromEvidence(ctx), source: "analyzer" });
  }
}