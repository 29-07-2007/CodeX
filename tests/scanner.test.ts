import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { zipSync, strToU8 } from "fflate";
import { scanProject, compareFindings, ScanInputError } from "@/lib/scanner";
import { redactText, redactForAI } from "@/lib/scanner/redact";

function walk(dir: string, base = dir, out: Record<string, Uint8Array> = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out[path.relative(base, p).replaceAll("\\", "/")] = fs.readFileSync(p);
  }
  return out;
}
const fx = (n: string) => zipSync(walk(path.join(__dirname, "..", "fixtures", n)));

describe("scanner", () => {
  it("clean project has no findings", () => {
    const r = scanProject(fx("clean"));
    expect(r.findings).toHaveLength(0);
    expect(r.filesScanned).toBe(2);
  });

  it("vulnerable project yields evidence with file and line", () => {
    const r = scanProject(fx("vulnerable"));
    const cats = new Set(r.findings.map((f) => f.category));
    for (const c of ["Hardcoded Secrets", "SQL Injection Indicators", "Dangerous Function Usage", "Sensitive Information Exposure", "Authentication Weakness", "Insecure Configuration", "Dependency Review"])
      expect(cats, c).toContain(c);
    const sqli = r.findings.find((f) => f.ruleId === "SQL-001" && f.filePath.endsWith("Database.java"))!;
    expect(sqli.confidence).toBe("HIGH");
    expect(sqli.evidence).toContain("SELECT * FROM students");
    expect(sqli.lineStart).toBeGreaterThan(0);
    expect(r.languages.Java).toBe(1);
  });

  it("rates dynamic vs constant dangerous calls correctly", () => {
    const z = zipSync({
      "a.py": strToU8('import os\nos.system("ping " + request.args.get("host"))\nos.system("ls")\n'),
      "b.js": strToU8('eval(req.query.expr);\neval("1+1");\n'),
    });
    const d = scanProject(z).findings.filter((f) => f.ruleId === "DNG-001");
    const at = (file: string, line: number) => d.find((f) => f.filePath === file && f.lineStart === line)!;
    expect(at("a.py", 2).confidence).toBe("MEDIUM");
    expect(at("a.py", 3).confidence).toBe("LOW");
    expect(at("b.js", 1).confidence).toBe("HIGH");
    expect(at("b.js", 2).confidence).toBe("LOW");
  });

  it("masks secrets in evidence", () => {
    const r = scanProject(fx("vulnerable"));
    const all = r.findings.map((f) => f.evidence).join("\n");
    expect(all).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(all).not.toContain("fixturekey_9fA3kQ7zX2mL8vB1");
  });

  it("secrets fixture: detects, redacts, skips .env and placeholders", () => {
    const r = scanProject(fx("secrets"));
    expect(r.skipped.envFiles).toBe(1);
    const secrets = r.findings.filter((f) => f.ruleId === "SEC-001");
    expect(secrets).toHaveLength(2);
    expect(secrets.map((s) => s.evidence).join()).not.toContain("Sup3rS3cretFixture");
  });

  it("unsupported project is rejected with a clear message", () => {
    expect(() => scanProject(fx("unsupported"))).toThrow(/No supported/);
  });

  it("rejects corrupted, empty and non-zip input", () => {
    expect(() => scanProject(new Uint8Array([1, 2, 3]))).toThrow(ScanInputError);
    expect(() => scanProject(new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array(60).fill(7)]))).toThrow(ScanInputError);
    expect(() => scanProject(new Uint8Array([0x50, 0x4b, 0x05, 0x06, ...new Array(18).fill(0)]))).toThrow(/empty/i);
  });

  it("rejects path traversal (Zip Slip)", () => {
    const z = zipSync({ "../../evil.js": strToU8("eval(x)") });
    expect(() => scanProject(z)).toThrow(/Unsafe path/);
    expect(() => scanProject(zipSync({ "/abs/evil.js": strToU8("x") }))).toThrow(/Unsafe path/);
  });

  it("ignores generated folders", () => {
    const z = zipSync({ "node_modules/a/index.js": strToU8("eval(x)"), "src/a.js": strToU8("const a = 1;") });
    const r = scanProject(z);
    expect(r.filesScanned).toBe(1);
    expect(r.skipped.ignored).toBe(1);
  });

  it("rescan comparison classifies findings", () => {
    const a = scanProject(fx("vulnerable")).findings;
    const b = scanProject(fx("vulnerable-v2")).findings;
    const c = compareFindings(a, b);
    expect(c.resolved.length).toBeGreaterThan(0);
    expect(c.resolved.some((f) => f.ruleId === "SQL-001")).toBe(true);
    expect(c.still.some((f) => f.ruleId === "CFG-001")).toBe(true);
    expect(c.still.length + c.changed.length + c.resolved.length).toBe(a.length);
  });
});

describe("redaction", () => {
  it("masks quoted secret assignments and provider keys", () => {
    expect(redactText('API_KEY = "abcdef1234567890xyz"')).not.toContain("abcdef1234567890xyz");
    expect(redactForAI('password = "hunter2hunter2"')).toContain("[REDACTED]");
    expect(redactForAI("k=AKIAIOSFODNN7EXAMPLE")).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(redactForAI("postgres://user:pw123@host/db")).not.toContain("pw123");
  });
});

describe("large projects", () => {
  it("keeps the most severe findings when the limit is hit, and says so", async () => {
    const { MAX_STORED_FINDINGS } = await import("@/lib/scanner");
    const files: Record<string, Uint8Array> = {};
    for (let i = 0; i < 1200; i++) files[`a/f${i}.js`] = strToU8(`console.log("password " + password${i});\n`); // MEDIUM x1200
    files["z/last.js"] = strToU8('eval(req.query.x);\n'); // HIGH, sorts last by path
    const r = scanProject(zipSync(files));
    expect(r.findings).toHaveLength(MAX_STORED_FINDINGS);
    expect(r.findings[0].severity).toBe("HIGH");
    expect(r.limitedAnalysis.join()).toMatch(/Finding limit reached/);
  });

  it("ignored bulk does not count toward the analysis size limit", () => {
    const big = new Uint8Array(20 * 1024 * 1024).fill(1);
    const z = zipSync({ "node_modules/x/a.bin": [big, { level: 0 }], "node_modules/x/b.bin": [big, { level: 0 }], "src/a.js": strToU8("const a = 1;") }, { level: 0 });
    const r = scanProject(z);
    expect(r.filesScanned).toBe(1);
    expect(r.skipped.ignored).toBe(2);
  });
});

describe("upload streaming", () => {
  it("reads a streamed body and enforces the limit", async () => {
    const { readBodyLimited, UploadError } = await import("@/lib/upload");
    const mk = (n: number, headers: Record<string, string> = {}) =>
      new Request("http://x/", { method: "POST", body: new Uint8Array(n).fill(5), headers, duplex: "half" } as RequestInit);
    const ok = await readBodyLimited(mk(3_000_000), 5_000_000);
    expect(ok.length).toBe(3_000_000);
    expect(ok[2_999_999]).toBe(5);
    await expect(readBodyLimited(mk(6_000_000), 5_000_000)).rejects.toBeInstanceOf(UploadError);
    await expect(readBodyLimited(new Request("http://x/", { method: "POST" }), 100)).rejects.toThrow(/empty/);
  });
});
describe("assistant without AI (evidence-only answers)", () => {
  it("answers the suggested questions from findings and never invents", async () => {
    const { answerFromEvidence, explainFromEvidence } = await import("@/lib/ai/fallback");
    const r = scanProject(fx("vulnerable"));
    const findings = r.findings.map((f) => ({
      title: f.title, category: f.category, severity: f.severity, confidence: f.confidence, file_path: f.filePath,
      line_start: f.lineStart, line_end: f.lineEnd, description: f.description, evidence: f.evidence,
      evidence_start_line: f.evidenceStartLine, why_it_matters: f.why, recommendation: f.recommendation,
    }));
    const project = { name: "P", languages: r.languages, scan: { files_scanned: r.filesScanned, findings_count: findings.length, completed_at: null }, architecture: r.architecture, findings };
    const files = new Set(findings.map((f) => f.file_path));
    for (const q of ["Which file should I review first?", "Why is this issue risky?", "Explain the top finding like a beginner.", "How can I improve these findings?", "what issue in my project"]) {
      const a = answerFromEvidence(project, q);
      expect(a.length, q).toBeGreaterThan(80);
      expect([...files].some((f) => a.includes(f)), q).toBe(true); // grounded in real files
      expect(a).not.toMatch(/100% secure|completely safe|guaranteed/i);
    }
    expect(answerFromEvidence(project, "what's the weather like")).toContain("I don't have enough evidence from this project");
    expect(answerFromEvidence({ ...project, findings: [] }, "why risky")).toMatch(/does not prove/);
    expect(answerFromEvidence({ ...project, scan: null }, "anything")).toMatch(/no completed scan/);
    const e = explainFromEvidence(findings[0]);
    expect(e).toContain(findings[0].file_path);
    expect(e).not.toMatch(/\*\*[A-Za-z]/); // plain text, no markdown headings
  });
});
describe("AI providers (mock servers, no network)", () => {
  async function withServer(handler: (req: any, body: any) => any, run: (base: string) => Promise<void>) {
    const http = await import("node:http");
    const seen: any[] = [];
    const srv = http.createServer((req, res) => {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const body = raw ? JSON.parse(raw) : {};
        seen.push({ url: req.url, auth: req.headers.authorization, xkey: req.headers["x-api-key"], body });
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(handler(req, body)));
      });
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const base = `http://127.0.0.1:${(srv.address() as any).port}`;
    try { await run(base); } finally { srv.close(); }
    return seen;
  }
  const finding = { title: "Possible hardcoded secret", category: "Hardcoded Secrets", severity: "HIGH", confidence: "HIGH", file_path: "a.js", line_start: 2, line_end: 2, description: "d", evidence: 'const api_key = "abcdefgh12345678";', recommendation: "r" };
  const keys = ["AI_PROVIDER", "AI_API_KEY", "AI_MODEL", "AI_BASE_URL"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const reset = () => keys.forEach((k) => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });

  it("resolves presets and requires keys only where needed", async () => {
    const { resolveProvider } = await import("@/lib/ai");
    expect(resolveProvider({})).toBeNull();
    expect(resolveProvider({ AI_PROVIDER: "ollama" } as any)?.base).toBe("http://localhost:11434/v1");
    expect(resolveProvider({ AI_PROVIDER: "ollama" } as any)?.key).toBeUndefined();
    expect(resolveProvider({ AI_PROVIDER: "gemini" } as any)).toBeNull();
    expect(resolveProvider({ AI_PROVIDER: "gemini", AI_API_KEY: "k" } as any)?.base).toContain("generativelanguage");
    expect(resolveProvider({ AI_PROVIDER: "groq", AI_API_KEY: "k" } as any)?.model).toBe("llama-3.3-70b-versatile");
    expect(resolveProvider({ AI_API_KEY: "k" } as any)?.kind).toBe("anthropic");
    expect(resolveProvider({ AI_PROVIDER: "openai" } as any)).toBeNull();
  });

  it("talks to an OpenAI-compatible server (Ollama/Gemini/Groq) with redaction and no <think> text", async () => {
    const { explainFinding } = await import("@/lib/ai");
    let out = "";
    const seen = await withServer(
      () => ({ choices: [{ message: { content: "<think>hidden</think>What was found: a secret." } }] }),
      async (base) => {
        process.env.AI_PROVIDER = "ollama"; process.env.AI_BASE_URL = base + "/v1"; process.env.AI_MODEL = "llama3.2"; delete process.env.AI_API_KEY;
        out = await explainFinding(finding);
      },
    );
    reset();
    expect(out).toBe("What was found: a secret.");
    expect(seen[0].url).toBe("/v1/chat/completions");
    expect(seen[0].auth).toBeUndefined();
    expect(seen[0].body.model).toBe("llama3.2");
    expect(seen[0].body.messages[0].role).toBe("system");
    expect(JSON.stringify(seen[0].body)).not.toContain("abcdefgh12345678"); // secret never leaves the machine
    expect(JSON.stringify(seen[0].body)).toContain("[REDACTED]");
  });

  it("sends the bearer key for hosted free tiers and the x-api-key for Claude", async () => {
    const { explainFinding } = await import("@/lib/ai");
    const seenO = await withServer(() => ({ choices: [{ message: { content: "ok" } }] }), async (base) => {
      process.env.AI_PROVIDER = "groq"; process.env.AI_API_KEY = "gsk_test"; process.env.AI_BASE_URL = base;
      await explainFinding(finding);
    });
    reset();
    expect(seenO[0].auth).toBe("Bearer gsk_test");
    const seenA = await withServer(() => ({ content: [{ type: "text", text: "claude ok" }] }), async (base) => {
      process.env.AI_PROVIDER = "anthropic"; process.env.AI_API_KEY = "sk-ant-test"; process.env.AI_BASE_URL = base;
      expect(await explainFinding(finding)).toBe("claude ok");
    });
    reset();
    expect(seenA[0].url).toBe("/v1/messages");
    expect(seenA[0].xkey).toBe("sk-ant-test");
  });

  it("unreachable provider throws AiUnavailableError (callers fall back to evidence answers)", async () => {
    const { explainFinding, AiUnavailableError } = await import("@/lib/ai");
    process.env.AI_PROVIDER = "ollama"; process.env.AI_BASE_URL = "http://127.0.0.1:9/v1";
    await expect(explainFinding(finding)).rejects.toBeInstanceOf(AiUnavailableError);
    reset();
  });
});
describe("Gemini model chain", () => {
  it("moves to the next model when one is retired/overloaded, but stops on a bad key", async () => {
    const http = await import("node:http");
    const { explainFinding, AiUnavailableError } = await import("@/lib/ai");
    const tried: string[] = [];
    let mode: "retired" | "badkey" = "retired";
    const srv = http.createServer((req, res) => {
      let raw = ""; req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const model = JSON.parse(raw).model; tried.push(model);
        res.setHeader("content-type", "application/json");
        if (mode === "badkey") { res.statusCode = 401; return res.end("{}"); }
        if (model === "gemini-3.5-flash-lite" || model === "gemini-3.1-flash-lite") { res.statusCode = model.includes("3.5") ? 404 : 503; return res.end("{}"); }
        res.end(JSON.stringify({ choices: [{ message: { content: `answered by ${model}` } }] }));
      });
    });
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
    const env = { p: process.env.AI_PROVIDER, k: process.env.AI_API_KEY, b: process.env.AI_BASE_URL, m: process.env.AI_MODEL };
    process.env.AI_PROVIDER = "gemini"; process.env.AI_API_KEY = "k"; delete process.env.AI_MODEL;
    process.env.AI_BASE_URL = `http://127.0.0.1:${(srv.address() as any).port}`;
    const f = { title: "t", category: "c", severity: "HIGH", confidence: "HIGH", file_path: "a.js", line_start: 1, line_end: 1, description: "d", evidence: "x", recommendation: "r" };
    try {
      expect(await explainFinding(f)).toBe("answered by gemini-flash-latest");
      expect(tried).toEqual(["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-latest"]);
      tried.length = 0; mode = "badkey";
      await expect(explainFinding(f)).rejects.toBeInstanceOf(AiUnavailableError);
      expect(tried).toHaveLength(1); // 401 is not retried on other models
    } finally {
      srv.close();
      for (const [k, v] of [["AI_PROVIDER", env.p], ["AI_API_KEY", env.k], ["AI_BASE_URL", env.b], ["AI_MODEL", env.m]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
  });
});
describe("plain-text output", () => {
  it("strips markdown the UI cannot render", async () => {
    const { toPlainText } = await import("@/lib/ai");
    expect(toPlainText("Review **config/config.js** first.\n* item `x`\n## Title\n```js\ncode\n```")).toBe("Review config/config.js first.\n- item x\nTitle\ncode");
  });
});
describe("assistant on projects with no findings / greetings", () => {
  it("gives question-specific answers instead of one repeated reply", async () => {
    const { answerFromEvidence, shouldAnswerLocally } = await import("@/lib/ai/fallback");
    const p = { name: "new", languages: { Python: 12 }, scan: { files_scanned: 12, findings_count: 0, completed_at: null }, architecture: [], findings: [] };
    const hi = answerFromEvidence(p, "hii");
    const fix = answerFromEvidence(p, "how to solve the error");
    const risky = answerFromEvidence(p, "Why is this issue risky?");
    const weather = answerFromEvidence(p, "weather today?");
    expect(hi).toMatch(/^Hello!/);
    expect(hi).toContain("12 files");
    expect(fix).toMatch(/nothing to fix/);
    expect(fix).toMatch(/does not prove/);
    expect(new Set([hi, fix, weather]).size).toBe(3);
    expect(weather).toContain("I don't have enough evidence");
    expect(risky).not.toBe(weather);
    expect(shouldAnswerLocally(p, "anything")).toBe(true);
    expect(shouldAnswerLocally({ ...p, scan: { ...p.scan, findings_count: 1 }, findings: [{} as any] }, "hello")).toBe(true);
    expect(shouldAnswerLocally({ ...p, findings: [{} as any] }, "Why is this risky?")).toBe(false);
  });
});