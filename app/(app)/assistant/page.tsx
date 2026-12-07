import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import ChatBox from "@/components/findings/ChatBox";
import type { ChatRow, ProjectRow } from "@/types/db";

export default async function Assistant({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("projects").select("id,name").order("created_at", { ascending: false });
  const projects = (data ?? []) as Pick<ProjectRow, "id" | "name">[];
  const current = projects.find((p) => p.id === sp.project) ?? projects[0];
  const { data: msgs } = current ? await supabase.from("chat_messages").select("id,role,message,created_at").eq("project_id", current.id).order("created_at") : { data: [] };
  return (
    <div className="space-y-4">
      <h1 className="h-page">Security Assistant</h1>
      <p className="text-sm text-muted">Answers use only your project's verified findings. If the evidence is missing, it will say so.</p>
      {!current ? <Empty title="Create a project first" /> : (
        <>
          <div className="flex flex-wrap gap-2">
            {projects.map((p) => <Link key={p.id} href={`/assistant?project=${p.id}`} className={`btn ${p.id === current.id ? "btn-primary" : ""}`}>{p.name}</Link>)}
          </div>
          <ChatBox key={current.id + (sp.ask ?? "")} projectId={current.id} initial={(msgs ?? []) as ChatRow[]} prefill={sp.ask?.slice(0, 500)} />
        </>
      )}
    </div>
  );
}
