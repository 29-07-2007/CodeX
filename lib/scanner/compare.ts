// Pure (browser-safe) rescan comparison.
export type Fp = { fingerprint: string; ruleId: string; filePath: string };
export function compareFindings<T extends Fp>(prev: T[], next: T[]): { added: T[]; still: T[]; resolved: T[]; changed: { before: T; after: T }[] } {
  const prevBy = new Map<string, T[]>();
  for (const p of prev) prevBy.set(p.fingerprint, [...(prevBy.get(p.fingerprint) ?? []), p]);
  const still: T[] = [];
  const added: T[] = [];
  for (const n of next) {
    const bucket = prevBy.get(n.fingerprint);
    if (bucket?.length) { bucket.shift(); still.push(n); } else added.push(n);
  }
  const resolvedAll = [...prevBy.values()].flat();
  const changed: { before: T; after: T }[] = [];
  const resolved: T[] = [];
  const addedLeft = [...added];
  for (const r of resolvedAll) {
    const i = addedLeft.findIndex((a) => a.ruleId === r.ruleId && a.filePath === r.filePath);
    if (i >= 0) changed.push({ before: r, after: addedLeft.splice(i, 1)[0] });
    else resolved.push(r);
  }
  return { added: addedLeft, still, resolved, changed };
}
