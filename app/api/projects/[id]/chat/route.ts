import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { chatAboutProject } from "@/lib/ai";
import { answerFromEvidence, shouldAnswerLocally } from "@/lib/ai/fallback";

export const runtime = "nodejs";
export const maxDuration = 150;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid project id." }, { status: 400 });
  const { supabase, user } = await requireUser();
  if (!user) return NextResponse.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });

  let message = "";
  try {
    message = String((await req.json())?.message ?? "").trim();
  } catch {
    /* handled below */
  }
  if (!message) return NextResponse.json({ error: "Please enter a question." }, { status: 400 });
  if (message.length > 1000) return NextResponse.json({ error: "Please keep the question under 1000 characters." }, { status: 400 });

  const { data: project } = await supabase.from("projects").select("id, name, language_summary").eq("id", id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Project not found." }, { status: 404 });

  const { data: scan } = await supabase
    .from("scans")
    .select("id, files_scanned, findings_count, completed_at, architecture")
    .eq("project_id", id)
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data: findings } = scan
    ? await supabase.from("findings").select("*").eq("scan_id", scan.id).order("created_at", { ascending: true }).limit(60)
    : { data: [] };
  const { data: hist } = await supabase
    .from("chat_messages")
    .select("role, message")
    .eq("project_id", id)
    .order("created_at", { ascending: false })
    .limit(10);
  const history = (hist ?? []).reverse().map((m) => ({ role: m.role as "user" | "assistant", content: m.message as string }));

  const context = {
    name: project.name,
    languages: project.language_summary ?? {},
    scan: scan ?? null,
    architecture: scan?.architecture ?? [],
    findings: findings ?? [],
  };
  // AI is an enhancement: without a key (or if the provider fails) answer from analyzer evidence.
  let reply: string;
  let source: "ai" | "analyzer" = "ai";
  try {
    if (shouldAnswerLocally(context, message)) throw new Error("answer from evidence"); // greetings / nothing to explain: no AI call needed
    reply = await chatAboutProject(context, history, message);
  } catch {
    reply = answerFromEvidence(context, message);
    source = "analyzer";
  }
  const { error } = await supabase.from("chat_messages").insert([
    { project_id: id, user_id: user.id, role: "user", message },
    { project_id: id, user_id: user.id, role: "assistant", message: reply },
  ]);
  if (error) return NextResponse.json({ reply, source, warning: "The conversation could not be saved." });
  return NextResponse.json({ reply, source });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid project id." }, { status: 400 });
  const { supabase, user } = await requireUser();
  if (!user) return NextResponse.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });
  const { error } = await supabase.from("chat_messages").delete().eq("project_id", id);
  if (error) return NextResponse.json({ error: "Could not clear the conversation." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
