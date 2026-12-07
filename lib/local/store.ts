import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// File-backed stand-in for Supabase (Postgres + Storage + Auth) for local use.
// Server-only. Every operation re-reads the JSON file, so separate Next.js bundles stay consistent.

// LOCAL_DATA_DIR lets big uploads live outside synced folders (OneDrive, Dropbox).
const DIR = process.env.LOCAL_DATA_DIR ? path.resolve(process.env.LOCAL_DATA_DIR) : path.join(process.cwd(), ".local-data");
const DB_FILE = path.join(DIR, "db.json");
const USERS_FILE = path.join(DIR, "users.json");
const SECRET_FILE = path.join(DIR, "secret");
export const STORAGE_DIR = path.join(DIR, "storage");

export type Row = Record<string, any>;
type Db = Record<string, Row[]>;
export interface Ctx { userId: string | null; admin?: boolean }
interface DbError { message: string; code?: string }

const TABLES = ["projects", "scans", "project_files", "findings", "chat_messages", "cleanup_log"];

function ensureDir() {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
}
function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}
function readDb(): Db {
  const db = readJson<Db>(DB_FILE, {});
  for (const t of TABLES) db[t] ??= [];
  return db;
}
function writeDb(db: Db) {
  ensureDir();
  fs.writeFileSync(DB_FILE, JSON.stringify(db));
}

// ------------------------------------------------------------------ auth
interface User { id: string; email: string; salt: string; hash: string; created_at: string }
const readUsers = () => readJson<User[]>(USERS_FILE, []);
const scrypt = (pw: string, salt: string) => crypto.scryptSync(pw, salt, 64).toString("hex");

function secret(): string {
  ensureDir();
  if (!fs.existsSync(SECRET_FILE)) fs.writeFileSync(SECRET_FILE, crypto.randomBytes(32).toString("hex"));
  return fs.readFileSync(SECRET_FILE, "utf8").trim();
}
const mac = (payload: string) => crypto.createHmac("sha256", secret()).update(payload).digest("hex");

export const SESSION_SECONDS = 7 * 24 * 3600;
export function signSession(userId: string): string {
  const exp = Date.now() + SESSION_SECONDS * 1000;
  return `${userId}.${exp}.${mac(`${userId}.${exp}`)}`;
}
export function verifySession(token: string | undefined | null): { id: string; email: string } | null {
  if (!token) return null;
  const [id, exp, sig] = token.split(".");
  if (!id || !exp || !sig || Number(exp) < Date.now()) return null;
  const good = mac(`${id}.${exp}`);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const u = readUsers().find((x) => x.id === id);
  return u ? { id: u.id, email: u.email } : null;
}

export function localSignUp(email: string, password: string): { user?: { id: string; email: string }; error?: string } {
  email = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  const users = readUsers();
  if (users.some((u) => u.email === email)) return { error: "User already registered" };
  const salt = crypto.randomBytes(16).toString("hex");
  const u: User = { id: crypto.randomUUID(), email, salt, hash: scrypt(password, salt), created_at: new Date().toISOString() };
  ensureDir();
  fs.writeFileSync(USERS_FILE, JSON.stringify([...users, u]));
  return { user: { id: u.id, email } };
}
export function localSignIn(email: string, password: string): { user?: { id: string; email: string }; error?: string } {
  email = email.trim().toLowerCase();
  const u = readUsers().find((x) => x.email === email);
  const ok = u && crypto.timingSafeEqual(Buffer.from(scrypt(password, u.salt)), Buffer.from(u.hash));
  return ok ? { user: { id: u!.id, email } } : { error: "Invalid login credentials" };
}

// -------------------------------------------------------------- database
const ownsProject = (db: Db, pid: string, uid: string | null) => !!uid && db.projects.some((p) => p.id === pid && p.user_id === uid);

function visible(db: Db, table: string, row: Row, ctx: Ctx): boolean {
  if (ctx.admin) return true;
  const uid = ctx.userId;
  if (!uid) return false;
  switch (table) {
    case "projects": return row.user_id === uid;
    case "chat_messages": return row.user_id === uid && ownsProject(db, row.project_id, uid);
    case "scans": case "project_files": case "findings": return ownsProject(db, row.project_id, uid);
    default: return false; // cleanup_log: service only
  }
}

let lastStamp = 0;
const stamp = () => {
  lastStamp = Math.max(Date.now(), lastStamp + 1); // strictly increasing => stable ordering
  return new Date(lastStamp).toISOString();
};

function defaults(table: string, ctx: Ctx): Row {
  const now = stamp();
  const base: Row = { id: crypto.randomUUID(), created_at: now };
  switch (table) {
    case "projects":
      return { ...base, user_id: ctx.userId, description: null, language_summary: {}, status: "created", retention_policy: "keep", delete_source_after_scan: false, source_available: false, source_size: 0, delete_at: null, updated_at: now };
    case "scans":
      return { ...base, status: "running", started_at: now, completed_at: null, files_scanned: 0, findings_count: 0, high_count: 0, medium_count: 0, low_count: 0, languages: {}, skipped: {}, architecture: [], limited_analysis: [], error_message: null };
    case "project_files": return { ...base, file_size: 0, storage_path: null };
    case "findings": return { ...base, file_id: null, status: "detected", ai_explanation: null, why_it_matters: null, language: null, fix_before: null, fix_after: null, evidence_start_line: 1 };
    case "chat_messages": return { ...base, user_id: ctx.userId };
    default: return base;
  }
}

function cascadeDelete(db: Db, table: string, ids: Set<string>) {
  if (!ids.size) return;
  if (table === "projects") {
    for (const child of ["scans", "project_files", "findings", "chat_messages"]) {
      const gone = new Set(db[child].filter((r) => ids.has(r.project_id)).map((r) => r.id));
      cascadeDelete(db, child, gone);
      db[child] = db[child].filter((r) => !gone.has(r.id));
    }
  } else if (table === "scans") {
    db.project_files = db.project_files.filter((r) => !ids.has(r.scan_id));
    db.findings = db.findings.filter((r) => !ids.has(r.scan_id));
  }
}

type Filter = (r: Row) => boolean;
const cmp = (a: any, b: any) => (a < b ? -1 : a > b ? 1 : 0);

export class Query implements PromiseLike<{ data: any; error: DbError | null }> {
  private op: "select" | "insert" | "update" | "delete" = "select";
  private cols = "*";
  private payload: any;
  private filters: Filter[] = [];
  private ord: { col: string; asc: boolean }[] = [];
  private lim?: number;
  private returning = false;
  private mode: "many" | "single" | "maybe" = "many";
  constructor(private table: string, private ctx: Ctx) {}

  select(cols = "*") { this.cols = cols; if (this.op !== "select") this.returning = true; return this; }
  insert(p: Row | Row[]) { this.op = "insert"; this.payload = p; return this; }
  update(p: Row) { this.op = "update"; this.payload = p; return this; }
  delete() { this.op = "delete"; return this; }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this; }
  neq(c: string, v: any) { this.filters.push((r) => r[c] !== v); return this; }
  in(c: string, v: any[]) { this.filters.push((r) => v.includes(r[c])); return this; }
  lte(c: string, v: any) { this.filters.push((r) => r[c] != null && cmp(r[c], v) <= 0); return this; }
  gte(c: string, v: any) { this.filters.push((r) => r[c] != null && cmp(r[c], v) >= 0); return this; }
  lt(c: string, v: any) { this.filters.push((r) => r[c] != null && cmp(r[c], v) < 0); return this; }
  gt(c: string, v: any) { this.filters.push((r) => r[c] != null && cmp(r[c], v) > 0); return this; }
  is(c: string, v: any) { this.filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return this; }
  not(c: string, op: string, v: any) {
    if (op === "is") this.filters.push((r) => (v === null ? r[c] != null : r[c] !== v));
    else if (op === "eq") this.filters.push((r) => r[c] !== v);
    else throw new Error(`local db: unsupported not() operator ${op}`);
    return this;
  }
  order(col: string, o?: { ascending?: boolean }) { this.ord.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.mode = "single"; return this; }
  maybeSingle() { this.mode = "maybe"; return this; }

  then<A, B>(res?: ((v: { data: any; error: DbError | null }) => A | PromiseLike<A>) | null, rej?: ((e: any) => B | PromiseLike<B>) | null) {
    return Promise.resolve().then(() => this.exec()).then(res, rej);
  }

  private project(rows: Row[]): Row[] {
    const cols = this.cols.split(",").map((c) => c.trim()).filter(Boolean);
    return rows.map((r) => {
      if (cols.includes("*") || cols.length === 0) return structuredClone(r);
      const o: Row = {};
      for (const c of cols) o[c] = structuredClone(r[c]);
      return o;
    });
  }
  private finish(rows: Row[] | null): { data: any; error: DbError | null } {
    if (rows === null) return { data: null, error: null };
    if (this.mode === "single") {
      return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
    }
    if (this.mode === "maybe") {
      return rows.length > 1 ? { data: null, error: { message: "multiple rows returned", code: "PGRST116" } } : { data: rows[0] ?? null, error: null };
    }
    return { data: rows, error: null };
  }

  private exec(): { data: any; error: DbError | null } {
    const db = readDb();
    const t = db[this.table];
    if (!t) return { data: null, error: { message: `relation "${this.table}" does not exist`, code: "42P01" } };
    const match = () => t.filter((r) => visible(db, this.table, r, this.ctx) && this.filters.every((f) => f(r)));

    if (this.op === "select") {
      let rows = match();
      for (const { col, asc } of [...this.ord].reverse()) rows = [...rows].sort((a, b) => (asc ? 1 : -1) * cmp(a[col] ?? "", b[col] ?? ""));
      if (this.lim !== undefined) rows = rows.slice(0, this.lim);
      return this.finish(this.project(rows));
    }

    if (this.op === "insert") {
      const inserted: Row[] = [];
      for (const p of Array.isArray(this.payload) ? this.payload : [this.payload]) {
        const row = { ...defaults(this.table, this.ctx), ...p };
        if (this.table === "projects" && !String(row.name ?? "").trim()) return { data: null, error: { message: 'null value in column "name" violates not-null constraint', code: "23502" } };
        const allowed = this.ctx.admin || (this.table === "projects" ? row.user_id === this.ctx.userId && !!this.ctx.userId : this.table === "cleanup_log" ? false : ownsProject(db, row.project_id, this.ctx.userId) && (this.table !== "chat_messages" || row.user_id === this.ctx.userId));
        if (!allowed) return { data: null, error: { message: `new row violates row-level security policy for table "${this.table}"`, code: "42501" } };
        t.push(row);
        inserted.push(row);
      }
      writeDb(db);
      return this.returning ? this.finish(this.project(inserted)) : { data: null, error: null };
    }

    if (this.op === "update") {
      const rows = match();
      const now = stamp();
      for (const r of rows) {
        Object.assign(r, structuredClone(this.payload));
        if (this.table === "projects") r.updated_at = now;
      }
      if (rows.length) writeDb(db);
      return this.returning ? this.finish(this.project(rows)) : { data: null, error: null };
    }

    const rows = match();
    const ids = new Set(rows.map((r) => r.id as string));
    db[this.table] = t.filter((r) => !ids.has(r.id));
    cascadeDelete(db, this.table, ids);
    if (rows.length) writeDb(db);
    return this.returning ? this.finish(this.project(rows)) : { data: null, error: null };
  }
}

// --------------------------------------------------------------- storage
export class Bucket {
  constructor(private bucket: string, private ctx: Ctx) {}
  private abs(p: string): string | null {
    const parts = p.replace(/\\/g, "/").split("/").filter(Boolean);
    if (!parts.length || parts.includes("..") || /^[a-zA-Z]:/.test(p)) return null;
    if (!this.ctx.admin && parts[0] !== this.ctx.userId) return null; // folder = owner id, like the RLS policy
    return path.join(STORAGE_DIR, this.bucket, ...parts);
  }
  async upload(p: string, body: Uint8Array | Blob, opts?: { upsert?: boolean }) {
    const f = this.abs(p);
    if (!f) return { data: null, error: { message: "new row violates row-level security policy" } };
    if (fs.existsSync(f) && !opts?.upsert) return { data: null, error: { message: "The resource already exists" } };
    const buf = body instanceof Uint8Array ? body : new Uint8Array(await body.arrayBuffer()); // no extra copy for big ZIPs
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
    return { data: { path: p }, error: null };
  }
  async download(p: string) {
    const f = this.abs(p);
    if (!f || !fs.existsSync(f)) return { data: null, error: { message: "Object not found" } };
    // Blob-like without copying the (possibly ~1 GB) file a second time.
    const buf = fs.readFileSync(f);
    const exact = buf.byteOffset === 0 && buf.byteLength === buf.buffer.byteLength;
    const data = { size: buf.length, arrayBuffer: async () => (exact ? buf.buffer : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)) } as unknown as Blob;
    return { data, error: null };
  }
  async remove(paths: string[]) {
    for (const p of paths) {
      const f = this.abs(p);
      if (f && fs.existsSync(f)) fs.rmSync(f, { recursive: true, force: true });
    }
    return { data: [], error: null };
  }
  async list(dir: string, _opts?: { limit?: number }) {
    const f = this.abs(dir);
    if (!f) return { data: null, error: { message: "not allowed" } };
    if (!fs.existsSync(f)) return { data: [], error: null };
    return { data: fs.readdirSync(f, { withFileTypes: true }).map((e) => ({ name: e.name })), error: null };
  }
}

// ------------------------------------------------------- local retention
let lastPurge = 0;
/** Deletes projects whose delete_at has passed (rows + stored files). Throttled to once a minute. */
export function purgeExpired(force = false) {
  if (!force && Date.now() - lastPurge < 60_000) return 0;
  lastPurge = Date.now();
  const db = readDb();
  const now = new Date().toISOString();
  const expired = db.projects.filter((p) => p.delete_at && p.delete_at <= now);
  if (!expired.length) return 0;
  const ids = new Set(expired.map((p) => p.id as string));
  for (const p of expired) fs.rmSync(path.join(STORAGE_DIR, "projects", p.user_id, p.id), { recursive: true, force: true });
  db.projects = db.projects.filter((p) => !ids.has(p.id));
  cascadeDelete(db, "projects", ids);
  db.cleanup_log.push(...expired.map((p) => ({ id: crypto.randomUUID(), project_id: p.id, user_id: p.user_id, status: "deleted", detail: "local retention", created_at: now })));
  writeDb(db);
  return expired.length;
}
