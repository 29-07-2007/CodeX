import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Notice } from "@/components/ui";
import RetentionForm from "@/components/projects/RetentionForm";
import DeleteProjectButton from "@/components/projects/DeleteProjectButton";
import { retentionLabel } from "@/lib/retention";
import { fmtBytes, fmtDay } from "@/lib/format";
import type { ProjectRow } from "@/types/db";

export default async function Settings({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("projects").select("*").order("created_at", { ascending: false });
  const projects = (data ?? []) as ProjectRow[];
  const storage = projects.reduce((n, p) => n + (p.source_available ? p.source_size : 0), 0);
  return (
    <div className="space-y-6">
      <h1 className="h-page">Settings · Privacy &amp; Data</h1>
      {sp.error && <Notice kind="error">{sp.error}</Notice>}
      {sp.deleted && <Notice>Project permanently deleted.</Notice>}
      <div className="grid grid-cols-2 gap-3">
        <div className="card !p-4"><div className="label">Projects</div><div className="text-3xl font-semibold">{projects.length}</div></div>
        <div className="card !p-4"><div className="label">Storage used (source ZIPs)</div><div className="text-3xl font-semibold">{fmtBytes(storage)}</div></div>
      </div>
      <section className="card space-y-2 text-sm">
        <h2 className="font-semibold">How your data is handled</h2>
        <ul className="list-disc space-y-1 pl-5 text-muted">
          <li>Every project belongs to your account; database Row Level Security restricts access to your own rows.</li>
          <li>Data travels over encrypted connections. Source ZIPs are in a private bucket and are never served from public URLs.</li>
          <li>Uploaded code is treated as untrusted text and never executed.</li>
          <li>Likely secrets are masked in evidence and redacted before any AI request. `.env` files are skipped.</li>
          <li>You control retention and can delete a project permanently at any time. Expired projects are removed by a scheduled cleanup.</li>
        </ul>
        <p className="text-muted">Designed with privacy and data isolation as core requirements.</p>
      </section>
      <section className="space-y-4">
        <h2 className="font-semibold">Project retention</h2>
        {projects.length === 0 && <p className="text-sm text-muted">No projects yet. <Link className="text-accent underline" href="/projects">Create one</Link>.</p>}
        {projects.map((p) => (
          <div key={p.id} className="card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/projects/${p.id}`} className="font-medium hover:underline">{p.name}</Link>
              <DeleteProjectButton projectId={p.id} back="settings" label="Delete Now" />
            </div>
            <p className="text-sm text-muted">Retention: {retentionLabel(p.retention_policy)} · Automatic deletion: {p.delete_at ? fmtDay(p.delete_at) : "none"}</p>
            <RetentionForm project={p} back="settings" />
          </div>
        ))}
      </section>
    </div>
  );
}
