import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";
import { scanProject, ScanInputError } from "@/lib/scanner";
import { MAX_ZIP_BYTES } from "@/lib/storage";
import { readBodyLimited, UploadError } from "@/lib/upload";

export const runtime = "nodejs";
export const maxDuration = 300;

const SAMPLES: Record<string, string> = {
  vulnerable: "College Management System (synthetic, vulnerable)",
  "vulnerable-v2": "College Management System (improved version)",
  clean: "Clean sample project",
};

function walk(dir: string, base = dir, out: Record<string, Uint8Array> = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out[path.relative(base, p).replaceAll("\\", "/")] = fs.readFileSync(p);
  }
  return out;
}

/**
 * Demo scan: no authentication, no database, no storage. The ZIP is analysed in memory and
 * the result is returned to the browser; nothing is written anywhere.
 * Upload: raw ZIP body (Content-Type: application/zip, header x-file-name). Samples: JSON {sample}.
 */
export async function POST(req: Request) {
  let zip: Uint8Array;
  let name: string;
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/json")) {
      const key = String((await req.json())?.sample ?? "");
      if (!(key in SAMPLES)) return NextResponse.json({ error: "Unknown sample project." }, { status: 400 });
      const dir = path.join(process.cwd(), "fixtures", key);
      if (!fs.existsSync(dir)) return NextResponse.json({ error: "Sample project files are missing." }, { status: 500 });
      zip = zipSync(walk(dir));
      name = SAMPLES[key];
    } else if (type.includes("application/zip") || type.includes("application/octet-stream")) {
      name = decodeURIComponent(req.headers.get("x-file-name") ?? "") || "uploaded.zip";
      if (!/\.zip$/i.test(name)) return NextResponse.json({ error: "Only .zip files are supported." }, { status: 400 });
      zip = await readBodyLimited(req, MAX_ZIP_BYTES);
    } else {
      return NextResponse.json({ error: "Unsupported request." }, { status: 400 });
    }
    const result = scanProject(zip);
    return NextResponse.json({ name, result, scannedAt: new Date().toISOString() });
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof ScanInputError) return NextResponse.json({ error: e.message }, { status: 400 });
    return NextResponse.json({ error: "Scan could not be completed. Please try again." }, { status: 500 });
  }
}
