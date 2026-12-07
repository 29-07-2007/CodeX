import type { Level } from "@/lib/scanner/types";
import type { ReactNode } from "react";

const tone: Record<Level, string> = {
  HIGH: "bg-high-bg text-high",
  MEDIUM: "bg-med-bg text-med",
  LOW: "bg-low-bg text-low",
};

export function LevelBadge({ level, prefix }: { level: Level; prefix?: string }) {
  return (
    <span className={`badge ${tone[level]}`}>
      {prefix ? `${prefix}: ` : ""}
      {level}
    </span>
  );
}

const statusLabel = { detected: "Detected", reviewed: "Reviewed", no_longer_detected: "No longer detected" } as const;
export function StatusBadge({ status }: { status: keyof typeof statusLabel }) {
  const cls = status === "detected" ? "bg-surface2 text-fg" : status === "reviewed" ? "bg-low-bg text-low" : "bg-surface2 text-muted";
  return <span className={`badge ${cls}`}>{statusLabel[status]}</span>;
}

export function Stat({ label, value, tone: t }: { label: string; value: ReactNode; tone?: "high" | "med" | "low" }) {
  const c = t === "high" ? "text-high" : t === "med" ? "text-med" : t === "low" ? "text-low" : "";
  return (
    <div className="card !p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className={`mt-1 text-3xl font-semibold tabular-nums ${c}`}>{value}</div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card text-center">
      <div className="font-medium">{title}</div>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Notice({ kind = "info", children }: { kind?: "info" | "error"; children: ReactNode }) {
  const cls = kind === "error" ? "border-high bg-high-bg text-high" : "border-line bg-surface2 text-fg";
  return <div role={kind === "error" ? "alert" : "status"} className={`rounded-lg border px-4 py-3 text-sm ${cls}`}>{children}</div>;
}

/** Horizontal distribution bars from real counts. */
export function Bars({ items }: { items: { label: string; value: number; color: string }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="space-y-2">
      {items.map((i) => (
        <div key={i.label} className="flex items-center gap-3 text-sm">
          <div className="w-28 shrink-0 text-muted">{i.label}</div>
          <div className="h-2.5 flex-1 rounded-full bg-surface2">
            <div className="h-2.5 rounded-full" style={{ width: `${(i.value / max) * 100}%`, background: i.color }} />
          </div>
          <div className="w-8 text-right tabular-nums">{i.value}</div>
        </div>
      ))}
    </div>
  );
}

export function LanguageList({ langs }: { langs: [string, number][] }) {
  if (!langs.length) return <p className="text-sm text-muted">No supported files detected.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {langs.map(([l, n]) => (
        <li key={l} className="flex justify-between gap-6">
          <span>{l}</span>
          <span className="tabular-nums text-muted">{n} file{n === 1 ? "" : "s"}</span>
        </li>
      ))}
    </ul>
  );
}
