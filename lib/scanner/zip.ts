import { unzipSync } from "fflate";
import type { Language, ScannedFile, ScanResult } from "./types";
import { ScanInputError } from "./types";

export const LIMITS = {
  maxEntries: 250_000, // central-directory entries (large projects contain many ignored files)
  maxFiles: 20_000, // analysed source/config files
  maxTotalBytes: 300 * 1024 * 1024, // uncompressed size of the files we actually analyse
  maxFileBytes: 1024 * 1024, // per analysed text file
};

const IGNORED_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "target", "coverage", ".next", "venv", ".venv", "__pycache__", ".idea", ".vscode", "out", "vendor", ".gradle",
]);

const EXT_LANG: Record<string, Language> = {
  ".java": "Java",
  ".py": "Python",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".sql": "SQL",
  ".json": "Config",
  ".xml": "Config",
  ".yml": "Config",
  ".yaml": "Config",
  ".properties": "Config",
};

export function normalizeEntryPath(raw: string): string | null {
  if (raw.includes("\0")) return null;
  const p = raw.replace(/\\/g, "/");
  if (p.startsWith("/") || /^[a-zA-Z]:/.test(p)) return null; // absolute
  const parts: string[] = [];
  for (const seg of p.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") return null; // traversal / Zip Slip
    parts.push(seg);
  }
  return parts.length ? parts.join("/") : null;
}

export function languageOf(path: string): Language | null {
  const name = path.split("/").pop()!.toLowerCase();
  if (name === ".env" || (name.startsWith(".env.") && name !== ".env.example")) return null; // handled as env file
  if (name === ".env.example") return "Config";
  const dot = name.lastIndexOf(".");
  if (dot < 0) return null;
  return EXT_LANG[name.slice(dot)] ?? null;
}

const isEnvFile = (path: string) => {
  const n = path.split("/").pop()!.toLowerCase();
  return n === ".env" || (n.startsWith(".env.") && n !== ".env.example");
};

function looksBinary(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 4096);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true;
  return false;
}

export interface Extracted {
  files: ScannedFile[];
  skipped: ScanResult["skipped"];
}

/**
 * Extracts supported text files IN MEMORY. Nothing is written to disk and nothing is executed.
 * Any suspicious path rejects the entire archive.
 */
export function extractProject(zip: Uint8Array): Extracted {
  if (zip.length < 22 || !(zip[0] === 0x50 && zip[1] === 0x4b)) {
    throw new ScanInputError("This file is not a valid ZIP archive.");
  }
  const skipped = { ignored: 0, unsupported: 0, tooLarge: 0, binary: 0, envFiles: 0 };
  const wanted = new Map<string, Language>();
  let entries = 0;
  let declaredTotal = 0; // only counts entries we will really decompress

  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(zip, {
      filter(f) {
        entries++;
        if (entries > LIMITS.maxEntries) throw new ScanInputError(`The archive has more than ${LIMITS.maxEntries} entries.`);
        if (f.name.endsWith("/")) return false; // directory
        const norm = normalizeEntryPath(f.name);
        if (norm === null) throw new ScanInputError(`Unsafe path in archive: "${f.name.slice(0, 80)}". The archive was rejected.`);
        const segs = norm.split("/");
        if (segs.slice(0, -1).some((s) => IGNORED_DIRS.has(s))) { skipped.ignored++; return false; }
        if (isEnvFile(norm)) { skipped.envFiles++; return false; }
        const lang = languageOf(norm);
        if (!lang) { skipped.unsupported++; return false; }
        if (f.originalSize > LIMITS.maxFileBytes) { skipped.tooLarge++; return false; }
        declaredTotal += f.originalSize; // ignored / unsupported / oversized entries are never inflated
        if (declaredTotal > LIMITS.maxTotalBytes) throw new ScanInputError("The supported source files in this archive add up to more than the allowed analysis size (300 MB).");
        if (wanted.size >= LIMITS.maxFiles) throw new ScanInputError(`The archive has more than ${LIMITS.maxFiles} source/config files to analyse.`);
        wanted.set(f.name, lang);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ScanInputError) throw e;
    throw new ScanInputError("The ZIP archive is corrupted or uses an unsupported format.");
  }

  const files: ScannedFile[] = [];
  const dec = new TextDecoder("utf-8", { fatal: false });
  let actualTotal = 0;
  for (const [name, bytes] of Object.entries(raw)) {
    const lang = wanted.get(name);
    const norm = normalizeEntryPath(name);
    if (!lang || !norm) continue;
    actualTotal += bytes.length;
    if (actualTotal > LIMITS.maxTotalBytes) throw new ScanInputError("The supported source files in this archive add up to more than the allowed analysis size (300 MB).");
    if (bytes.length > LIMITS.maxFileBytes) { skipped.tooLarge++; continue; }
    if (looksBinary(bytes)) { skipped.binary++; continue; }
    files.push({ path: norm, name: norm.split("/").pop()!, language: lang, size: bytes.length, text: dec.decode(bytes) });
  }
  files.sort((a, b) => a.path.localeCompare(b.path));
  if (files.length === 0) {
    throw new ScanInputError(
      entries === 0
        ? "The ZIP archive is empty."
        : "No supported source or configuration files were found (supported: Java, Python, JavaScript, TypeScript, SQL and common config files).",
    );
  }
  return { files, skipped };
}
