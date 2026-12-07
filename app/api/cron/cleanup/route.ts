import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { removeProjectObjects } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false; // never run unauthenticated
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Deletes projects whose delete_at has passed: storage objects first, then the rows (cascade). */
export async function GET(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return NextResponse.json({ error: "Cleanup is not configured." }, { status: 500 });
  }

  const now = new Date().toISOString();
  const { data: expired, error } = await admin
    .from("projects")
    .select("id, user_id")
    .not("delete_at", "is", null)
    .lte("delete_at", now)
    .limit(100);
  if (error) return NextResponse.json({ error: "Could not list expired projects." }, { status: 500 });

  let deleted = 0;
  let failed = 0;
  for (const p of expired ?? []) {
    try {
      await removeProjectObjects(admin, p.user_id, p.id);
      // re-assert expiry in the delete itself so a project whose policy just changed is never removed
      const { data, error: dErr } = await admin.from("projects").delete().eq("id", p.id).lte("delete_at", now).select("id");
      if (dErr) throw new Error(dErr.message);
      if (data?.length) {
        deleted++;
        await admin.from("cleanup_log").insert({ project_id: p.id, user_id: p.user_id, status: "deleted" });
      }
    } catch (e) {
      failed++;
      await admin
        .from("cleanup_log")
        .insert({ project_id: p.id, user_id: p.user_id, status: "failed", detail: e instanceof Error ? e.message.slice(0, 300) : "error" });
    }
  }
  return NextResponse.json({ checked: expired?.length ?? 0, deleted, failed });
}

export const POST = GET;
