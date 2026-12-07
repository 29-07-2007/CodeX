import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { zipSync } from "fflate";

function walk(dir: string, base = dir, out: Record<string, Uint8Array> = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out[path.relative(base, p).replaceAll("\\", "/")] = fs.readFileSync(p);
  }
  return out;
}
const root = path.join(__dirname, "..");
const fx = (n: string) => zipSync(walk(path.join(root, "fixtures", n)));

let store: typeof import("@/lib/local/store");
let mk: typeof import("@/lib/local/client").makeLocalClient;
let runScan: typeof import("@/lib/scanner/persist").runScan;
let removeProjectObjects: typeof import("@/lib/storage").removeProjectObjects;
const as = (id: string | null) => mk({ userId: id }) as any;

beforeAll(async () => {
  process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), "cf-local-"))); // isolated .local-data
  store = await import("@/lib/local/store");
  mk = (await import("@/lib/local/client")).makeLocalClient;
  runScan = (await import("@/lib/scanner/persist")).runScan;
  removeProjectObjects = (await import("@/lib/storage")).removeProjectObjects;
});

describe("local auth", () => {
  it("signs up, rejects duplicates and bad passwords, verifies sessions", () => {
    expect(store.localSignUp("a@x.com", "short").error).toMatch(/8 characters/);
    const u = store.localSignUp("A@x.com", "password123").user!;
    expect(u.email).toBe("a@x.com");
    expect(store.localSignUp("a@x.com", "password123").error).toMatch(/already/);
    expect(store.localSignIn("a@x.com", "wrongpass1").error).toBe("Invalid login credentials");
    expect(store.localSignIn("a@x.com", "password123").user?.id).toBe(u.id);
    const tok = store.signSession(u.id);
    expect(store.verifySession(tok)?.id).toBe(u.id);
    expect(store.verifySession(tok.slice(0, -2) + "00")).toBeNull();
    expect(store.verifySession(undefined)).toBeNull();
  });
});

describe("local data layer (RLS-like isolation)", () => {
  it("users only see and change their own data", async () => {
    const a = store.localSignUp("iso-a@x.com", "password123").user!;
    const b = store.localSignUp("iso-b@x.com", "password123").user!;
    const { data: p, error } = await as(a.id).from("projects").insert({ name: "A project" }).select("id").single();
    expect(error).toBeNull();
    expect((await as(b.id).from("projects").select("*")).data).toHaveLength(0);
    expect((await as(null).from("projects").select("*")).data).toHaveLength(0);
    expect((await as(b.id).from("projects").select("*").eq("id", p.id).maybeSingle()).data).toBeNull();
    // cannot forge ownership, cannot write into someone else's project
    expect((await as(b.id).from("projects").insert({ name: "x", user_id: a.id })).error).toBeTruthy();
    expect((await as(b.id).from("scans").insert({ project_id: p.id })).error).toBeTruthy();
    // cannot update/delete another user's project
    await as(b.id).from("projects").update({ name: "hacked" }).eq("id", p.id);
    await as(b.id).from("projects").delete().eq("id", p.id);
    expect((await as(a.id).from("projects").select("name").eq("id", p.id).single()).data.name).toBe("A project");
    // storage folder isolation
    expect((await as(b.id).storage.from("projects").upload(`${a.id}/${p.id}/source.zip`, new Uint8Array([1]))).error).toBeTruthy();
    expect((await as(a.id).storage.from("projects").upload(`${a.id}/${p.id}/source.zip`, new Uint8Array([1, 2, 3]))).error).toBeNull();
    expect((await as(b.id).storage.from("projects").download(`${a.id}/${p.id}/source.zip`)).error).toBeTruthy();
  });
});

describe("full pipeline on the local store", () => {
  it("scan -> findings -> rescan -> comparison state -> retention -> delete", async () => {
    const u = store.localSignUp("flow@x.com", "password123").user!;
    const db = as(u.id);
    const { data: proj } = await db.from("projects").insert({ name: "College", retention_policy: "24h", delete_at: new Date(Date.now() + 86400000).toISOString() }).select("id").single();

    const first = await runScan({ supabase: db, userId: u.id, projectId: proj.id, zip: fx("vulnerable") });
    expect(first.findingsCount).toBeGreaterThan(5);
    const { data: p1 } = await db.from("projects").select("*").eq("id", proj.id).single();
    expect(p1.status).toBe("scanned");
    expect(p1.source_available).toBe(true);
    expect(p1.language_summary.Java).toBe(1);
    const { data: f1 } = await db.from("findings").select("*").eq("scan_id", first.scanId);
    expect(f1.length).toBe(first.findingsCount);
    expect(f1.every((f: any) => f.evidence && f.line_start > 0 && f.file_id)).toBe(true);
    expect(f1.map((f: any) => f.evidence).join()).not.toContain("AKIAIOSFODNN7EXAMPLE");

    // mark one reviewed, then rescan the STORED source: reviewed carries over
    const sqli = f1.find((f: any) => f.rule_id === "SQL-001");
    await db.from("findings").update({ status: "reviewed" }).eq("id", sqli.id);
    const re = await runScan({ supabase: db, userId: u.id, projectId: proj.id });
    const { data: f2 } = await db.from("findings").select("*").eq("scan_id", re.scanId);
    expect(f2.find((f: any) => f.fingerprint === sqli.fingerprint).status).toBe("reviewed");

    // upload the improved version: old findings become "no_longer_detected"
    const v2 = await runScan({ supabase: db, userId: u.id, projectId: proj.id, zip: fx("vulnerable-v2") });
    expect(v2.findingsCount).toBeLessThan(first.findingsCount);
    const { data: old } = await db.from("findings").select("*").eq("scan_id", re.scanId);
    expect(old.some((f: any) => f.status === "no_longer_detected")).toBe(true);
    expect(old.some((f: any) => f.status === "detected" || f.status === "reviewed")).toBe(true); // CFG-001 still matches
    const { data: scans } = await db.from("scans").select("*").eq("project_id", proj.id).order("created_at", { ascending: false });
    expect(scans).toHaveLength(3);
    expect(scans[0].id).toBe(v2.scanId);

    // invalid input is rejected without creating a scan
    await expect(runScan({ supabase: db, userId: u.id, projectId: proj.id, zip: fx("unsupported") })).rejects.toThrow(/No supported/);
    expect((await db.from("scans").select("id").eq("project_id", proj.id)).data).toHaveLength(3);

    // delete-source-after-scan
    await db.from("projects").update({ delete_source_after_scan: true }).eq("id", proj.id);
    await runScan({ supabase: db, userId: u.id, projectId: proj.id, zip: fx("clean") });
    expect((await db.from("projects").select("source_available").eq("id", proj.id).single()).data.source_available).toBe(false);
    await expect(runScan({ supabase: db, userId: u.id, projectId: proj.id })).rejects.toThrow(/No stored source/);

    // chat is private to the owner and ordered
    await db.from("chat_messages").insert([{ project_id: proj.id, user_id: u.id, role: "user", message: "q" }, { project_id: proj.id, user_id: u.id, role: "assistant", message: "a" }]);
    const { data: chat } = await db.from("chat_messages").select("role").eq("project_id", proj.id).order("created_at", { ascending: false }).limit(10);
    expect(chat.reverse().map((m: any) => m.role)).toEqual(["user", "assistant"]);

    // storage cleanup helper + cascading project delete
    await db.storage.from("projects").upload(`${u.id}/${proj.id}/source.zip`, new Uint8Array([9]), { upsert: true });
    expect(await removeProjectObjects(db, u.id, proj.id)).toBe(1);
    await db.from("projects").delete().eq("id", proj.id);
    const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), ".local-data", "db.json"), "utf8"));
    for (const t of ["scans", "project_files", "findings", "chat_messages"]) expect(raw[t].filter((r: any) => r.project_id === proj.id)).toHaveLength(0);
  });

  it("automatic deletion removes only expired projects", async () => {
    const u = store.localSignUp("ret@x.com", "password123").user!;
    const db = as(u.id);
    const past = new Date(Date.now() - 1000).toISOString();
    const future = new Date(Date.now() + 86400000).toISOString();
    const { data: old } = await db.from("projects").insert({ name: "expired", delete_at: past }).select("id").single();
    const { data: live } = await db.from("projects").insert({ name: "future", delete_at: future }).select("id").single();
    const { data: keep } = await db.from("projects").insert({ name: "keep" }).select("id").single();
    await db.storage.from("projects").upload(`${u.id}/${old.id}/source.zip`, new Uint8Array([1]));
    expect(store.purgeExpired(true)).toBe(1);
    const ids = (await db.from("projects").select("id")).data.map((p: any) => p.id);
    expect(ids).not.toContain(old.id);
    expect(ids).toEqual(expect.arrayContaining([live.id, keep.id]));
    expect((await db.storage.from("projects").download(`${u.id}/${old.id}/source.zip`)).error).toBeTruthy();
  });
});
