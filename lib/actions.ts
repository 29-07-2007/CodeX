"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";
import { computeDeleteAt, isRetentionPolicy } from "@/lib/retention";
import { removeProjectObjects } from "@/lib/storage";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const enc = encodeURIComponent;

async function authed() {
  const { supabase, user } = await requireUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export async function signOut() {
  const { supabase } = await requireUser();
  await supabase.auth.signOut();
  redirect("/");
}

export async function createProject(form: FormData) {
  const { supabase } = await authed();
  const name = str(form, "name").slice(0, 120);
  const description = str(form, "description").slice(0, 500) || null;
  const policy = str(form, "retention");
  if (!name) redirect("/projects?error=" + enc("Project name is required."));
  if (!isRetentionPolicy(policy)) redirect("/projects?error=" + enc("Invalid retention option."));
  const { data, error } = await supabase
    .from("projects")
    .insert({
      name,
      description,
      retention_policy: policy,
      delete_at: computeDeleteAt(policy),
      delete_source_after_scan: form.get("delete_source") === "on",
    })
    .select("id")
    .single();
  if (error || !data) redirect("/projects?error=" + enc("Could not create the project. Please try again."));
  redirect(`/projects/${data.id}`);
}

export async function updateRetention(form: FormData) {
  const { supabase } = await authed();
  const id = str(form, "project_id");
  const policy = str(form, "retention");
  const back = str(form, "back") === "settings" ? "/settings" : `/projects/${id}?tab=privacy`;
  if (!isRetentionPolicy(policy)) redirect(back);
  const { error } = await supabase
    .from("projects")
    .update({
      retention_policy: policy,
      delete_at: computeDeleteAt(policy), // countdown restarts from now; "keep" clears it
      delete_source_after_scan: form.get("delete_source") === "on",
    })
    .eq("id", id);
  if (error) redirect(back + (back.includes("?") ? "&" : "?") + "error=" + enc("Could not update retention."));
  revalidatePath("/settings");
  revalidatePath(`/projects/${id}`);
  redirect(back);
}

export async function deleteProject(form: FormData) {
  const { supabase, user } = await authed();
  const id = str(form, "project_id");
  const back = str(form, "back") === "settings" ? "/settings" : "/projects";
  // Storage first: if it fails we keep the row so nothing is orphaned and the user can retry.
  try {
    await removeProjectObjects(supabase, user.id, id);
  } catch {
    redirect(`${back}?error=` + enc("Could not delete the stored files. The project was not deleted; please retry."));
  }
  const { error } = await supabase.from("projects").delete().eq("id", id);
  if (error) redirect(`${back}?error=` + enc("Could not delete the project. Please retry."));
  revalidatePath("/projects");
  revalidatePath("/dashboard");
  redirect(`${back}?deleted=1`);
}

export async function toggleReviewed(form: FormData) {
  const { supabase } = await authed();
  const id = str(form, "finding_id");
  const project = str(form, "project_id");
  const current = str(form, "current");
  if (current === "no_longer_detected") redirect(`/projects/${project}/findings/${id}`);
  const next = current === "reviewed" ? "detected" : "reviewed";
  await supabase.from("findings").update({ status: next }).eq("id", id);
  revalidatePath(`/projects/${project}/findings/${id}`);
  redirect(`/projects/${project}/findings/${id}`);
}
