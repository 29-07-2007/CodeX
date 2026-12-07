import { NextResponse } from "next/server";
import { requireUser } from "@/lib/supabase/server";
import { MAX_ZIP_BYTES } from "@/lib/storage";
import { runScan, ScanError } from "@/lib/scanner/persist";
import { readBodyLimited, UploadError } from "@/lib/upload";

export const runtime = "nodejs";
export const maxDuration = 300;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * POST with the raw ZIP as the request body (Content-Type: application/zip) uploads a new
 * version and scans it. A multipart `file` field is still accepted for small files.
 * POST without a body rescans the stored source.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ error: "Invalid project id." }, { status: 400 });

  const { supabase, user } = await requireUser();
  if (!user) return NextResponse.json({ error: "Your session has expired. Please sign in again." }, { status: 401 });

  let zip: Uint8Array | undefined;
  const type = req.headers.get("content-type") ?? "";
  try {
    if (type.includes("application/zip") || type.includes("application/octet-stream")) {
      const name = decodeURIComponent(req.headers.get("x-file-name") ?? "");
      if (name && !/\.zip$/i.test(name)) return NextResponse.json({ error: "Only .zip files are supported." }, { status: 400 });
      zip = await readBodyLimited(req, MAX_ZIP_BYTES);
    } else if (type.includes("multipart/form-data")) {
      const declared = Number(req.headers.get("content-length") ?? 0);
      if (declared > MAX_ZIP_BYTES + 1024 * 1024) throw new UploadError(413, "The file is larger than the allowed limit.");
      const file = (await req.formData()).get("file");
      if (file instanceof File) {
        if (!/\.zip$/i.test(file.name)) return NextResponse.json({ error: "Only .zip files are supported." }, { status: 400 });
        if (file.size === 0) return NextResponse.json({ error: "The uploaded file is empty." }, { status: 400 });
        if (file.size > MAX_ZIP_BYTES) throw new UploadError(413, "The file is larger than the allowed limit.");
        zip = new Uint8Array(await file.arrayBuffer());
      }
    }
  } catch (e) {
    if (e instanceof UploadError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "The upload could not be read. Please try again." }, { status: 400 });
  }

  try {
    const out = await runScan({ supabase, userId: user.id, projectId: id, zip });
    return NextResponse.json({ scanId: out.scanId, filesScanned: out.filesScanned, findingsCount: out.findingsCount });
  } catch (e) {
    if (e instanceof ScanError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Scan could not be completed. Your uploaded project was not deleted. You can retry the scan." }, { status: 500 });
  }
}
