export const BUCKET = "projects";

export const sourcePath = (userId: string, projectId: string) => `${userId}/${projectId}/source.zip`;
export const projectPrefix = (userId: string, projectId: string) => `${userId}/${projectId}`;

export const MAX_ZIP_BYTES = (Number(process.env.MAX_ZIP_MB) || 1024) * 1024 * 1024;

/** Structural subset of a Supabase client's storage API (works for session and admin clients). */
interface StorageClient {
  storage: {
    from(bucket: string): {
      list(path: string, opts?: { limit?: number }): Promise<{ data: { name: string }[] | null; error: { message: string } | null }>;
      remove(paths: string[]): Promise<{ error: { message: string } | null }>;
    };
  };
}

/** Delete every storage object under {user}/{project}/ (source.zip and processed/). */
export async function removeProjectObjects(client: StorageClient, userId: string, projectId: string) {
  const bucket = client.storage.from(BUCKET);
  const prefix = projectPrefix(userId, projectId);
  const paths: string[] = [];
  const walk = async (dir: string, depth: number) => {
    const { data, error } = await bucket.list(dir, { limit: 1000 });
    if (error) throw new Error(error.message);
    for (const o of data ?? []) {
      // Folders come back without metadata; recurse a bounded number of levels.
      if (depth < 3 && !o.name.includes(".")) await walk(`${dir}/${o.name}`, depth + 1);
      else paths.push(`${dir}/${o.name}`);
    }
  };
  await walk(prefix, 0);
  if (paths.length) {
    const { error } = await bucket.remove(paths);
    if (error) throw new Error(error.message);
  }
  return paths.length;
}
