const ORDER = ["Frontend", "API", "Authentication", "Database"];

export default function Architecture({ components }: { components: { layer: string; label: string; evidence: string }[] }) {
  const items = ORDER.flatMap((l) => components.filter((c) => c.layer === l));
  if (!items.length) return <p className="text-sm text-muted">Architecture could not be reliably inferred from the available project files.</p>;
  return (
    <div className="space-y-2">
      {items.map((c, i) => (
        <div key={i}>
          {i > 0 && <div aria-hidden className="pl-4 text-muted">↓</div>}
          <div className="rounded-lg border border-line bg-surface2 px-3 py-2 text-sm">
            <span className="font-medium">{c.layer}</span>: {c.label}
            <div className="break-all font-mono text-xs text-muted">Evidence: {c.evidence}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
