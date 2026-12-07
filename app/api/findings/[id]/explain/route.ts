import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { explainFinding } from "@/lib/ai";
import { explainFromEvidence } from "@/lib/ai/fallback";

export const runtime = "nodejs";
export const maxDuration = 150;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns the cached AI explanation or generates one from the finding's redacted evidence. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid finding id." }, { status: 400 });
  const { supabase, user } = await requireUser();
  if (!user) return NextResponse.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });

  const { data: f, error } = await supabase.from("findings").select("*").eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: "Database error. Please retry." }, { status: 500 });
  if (!f) return NextResponse.json({ error: "Finding not found." }, { status: 404 });
  if (f.ai_explanation) return NextResponse.json({ explanation: f.ai_explanation, cached: true });

  try {
    const explanation = await explainFinding(f);
    await supabase.from("findings").update({ ai_explanation: explanation }).eq("id", id);
    return NextResponse.json({ explanation });
  } catch {
    // No AI key or provider failure: still explain from the analyzer's own evidence (not cached).
    return NextResponse.json({ explanation: explainFromEvidence(f), source: "analyzer" });
  }
}