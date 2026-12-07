export class UploadError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const formatBytes = (n: number) => (n >= 1024 ** 3 ? `${+(n / 1024 ** 3).toFixed(1)} GB` : `${Math.round(n / 1024 ** 2)} MB`);

/**
 * Streams a request body into ONE pre-sized buffer (no formData() copy, no chunk array),
 * enforcing the size limit before and while reading. Suitable for ZIP uploads up to ~1 GB.
 */
export async function readBodyLimited(req: Request, maxBytes: number): Promise<Uint8Array> {
  const declared = Number(req.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new UploadError(413, `The file is larger than the ${formatBytes(maxBytes)} limit.`);
  }
  if (!req.body) throw new UploadError(400, "The uploaded file is empty.");

  let buf: Uint8Array = Number.isFinite(declared) && declared > 0 ? new Uint8Array(declared) : new Uint8Array(1 << 20);
  let len = 0;
  const reader = req.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (len + value.length > maxBytes) {
        await reader.cancel();
        throw new UploadError(413, `The file is larger than the ${formatBytes(maxBytes)} limit.`);
      }
      if (len + value.length > buf.length) {
        const grown = new Uint8Array(Math.min(maxBytes, Math.max(buf.length * 2, len + value.length)));
        grown.set(buf.subarray(0, len));
        buf = grown;
      }
      buf.set(value, len);
      len += value.length;
    }
  } catch (e) {
    if (e instanceof UploadError) throw e;
    throw new UploadError(400, "The upload was interrupted. Please try again.");
  }
  if (len === 0) throw new UploadError(400, "The uploaded file is empty.");
  return len === buf.length ? buf : buf.subarray(0, len);
}
