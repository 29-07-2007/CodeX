import Link from "next/link";
import DemoApp from "@/components/demo/DemoApp";

export const metadata = { title: "Live demo · CODEFORENSIC AI" };

export default function DemoPage() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link href="/" className="font-semibold tracking-tight">CODEFORENSIC <span className="text-accent">AI</span></Link>
          <span className="badge bg-surface2 text-muted">Demo · no login</span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <div>
          <h1 className="h-page">Analyze a project</h1>
          <p className="mt-1 text-sm text-muted">Evidence-backed findings from deterministic static analysis. No claim is made that a project is secure.</p>
        </div>
        <DemoApp />
      </main>
    </div>
  );
}
