export type RetentionPolicy = "keep" | "24h" | "7d" | "30d";

export const RETENTION_OPTIONS: { value: RetentionPolicy; label: string }[] = [
  { value: "keep", label: "Keep until I delete it" },
  { value: "24h", label: "Delete after 24 hours" },
  { value: "7d", label: "Delete after 7 days" },
  { value: "30d", label: "Delete after 30 days" },
];

const HOURS: Record<Exclude<RetentionPolicy, "keep">, number> = { "24h": 24, "7d": 168, "30d": 720 };

export function isRetentionPolicy(v: unknown): v is RetentionPolicy {
  return v === "keep" || v === "24h" || v === "7d" || v === "30d";
}

/** Expiry counted from `from` (project creation, or the moment the policy was set). */
export function computeDeleteAt(policy: RetentionPolicy, from = new Date()): string | null {
  if (policy === "keep") return null;
  return new Date(from.getTime() + HOURS[policy] * 3600_000).toISOString();
}

export function retentionLabel(policy: string): string {
  return RETENTION_OPTIONS.find((o) => o.value === policy)?.label ?? policy;
}
