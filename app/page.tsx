import Link from "next/link";
import ThemeToggle from "@/components/ui/ThemeToggle";

const steps = [
  ["Upload", "Drop your project as a ZIP. It is validated and read as text only. Your code is never executed."],
  ["Analyze", "Deterministic rules look for supported security patterns in Java, Python, JavaScript and TypeScript."],
  ["Evidence", "Every finding carries its file, line, redacted code snippet, severity and confidence."],
  ["Explain", "AI turns verified evidence into a beginner-friendly explanation. It never invents findings."],
  ["Improve", "Apply the suggested safer approach, upload a new version and compare the results."],
];

const features = [
  ["Evidence First", "Every finding is connected to actual project evidence: exact file, line and code."],
  ["AI Explained", "Security findings are translated into understandable explanations and remediation guidance."],
  ["Developer Controlled", "You choose how long your project is kept and can delete it at any time."],
];

const privacy = [
  "Your projects belong to your account. Database Row Level Security keeps each user's data isolated.",
  "Traffic is encrypted in transit. Source archives live in a private storage bucket, never behind public URLs.",
  "Likely secrets are masked before anything is stored for display or sent to an AI model.",
  "Choose retention: keep, or delete after 24 hours, 7 days or 30 days. Delete a project manually whenever you want.",
];

export default function Landing() {
  return (
    <div>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <span className="text-lg font-bold tracking-tight">CODEFORENSIC <span className="text-accent">AI</span></span>
        <nav className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/demo" className="btn">Try the demo</Link>
          <Link href="/login" className="btn">Log in</Link>
          <Link href="/signup" className="btn btn-primary">Sign up</Link>
        </nav>
      </header>

      <section className="mx-auto max-w-4xl px-4 py-20 text-center">
        <p className="text-sm font-semibold uppercase tracking-widest text-accent">AI-powered project security investigator</p>
        <h1 className="mt-4 text-4xl font-bold tracking-tight md:text-6xl">Understand the security of your code before someone else does.</h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted">Upload your project. Find evidence-backed risks. Understand them with AI. Improve and rescan.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/signup" className="btn btn-primary !px-6 !py-3 !text-base">Analyze My Project</Link>
          <Link href="/demo" className="btn !px-6 !py-3 !text-base">Try the demo (no login)</Link>
          <a href="#how" className="btn !px-6 !py-3 !text-base">How It Works</a>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-4 px-4 md:grid-cols-3">
        {features.map(([t, d]) => (
          <div key={t} className="card"><h2 className="font-semibold">{t}</h2><p className="mt-2 text-sm text-muted">{d}</p></div>
        ))}
      </section>

      <section className="mx-auto grid max-w-6xl gap-8 px-4 py-20 md:grid-cols-2">
        <div>
          <h2 className="text-2xl font-semibold">The problem</h2>
          <p className="mt-3 text-muted">Security tools produce cryptic output. Beginners cannot tell what matters, why it matters, or how to fix it, and student and hackathon projects often ship with hardcoded secrets or string-built SQL.</p>
        </div>
        <div>
          <h2 className="text-2xl font-semibold">The solution</h2>
          <p className="mt-3 text-muted">An evidence-first, project-aware security investigation workflow that combines deterministic static analysis, AI explanation, remediation guidance, risk visualization and user-controlled project retention in one beginner-friendly platform.</p>
        </div>
      </section>

      <section id="how" className="mx-auto max-w-6xl px-4 pb-20">
        <h2 className="text-2xl font-semibold">How it works: the security workflow</h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-5">
          {steps.map(([t, d], i) => (
            <li key={t} className="card">
              <div className="text-xs font-semibold text-accent">STEP {i + 1}</div>
              <div className="mt-1 font-semibold">{t}</div>
              <p className="mt-2 text-sm text-muted">{d}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-muted">The analyzer reports what its rules can support. It cannot prove a project is secure, and results marked as potential issues need manual review.</p>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-2xl font-semibold">Privacy</h2>
          <p className="mt-2 text-muted">Designed with privacy and data isolation as core requirements.</p>
          <ul className="mt-6 grid gap-3 md:grid-cols-2">
            {privacy.map((p) => <li key={p} className="rounded-lg border border-line p-4 text-sm">{p}</li>)}
          </ul>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-20">
        <h2 className="text-2xl font-semibold">What you get</h2>
        <ul className="mt-4 grid gap-2 text-sm text-muted md:grid-cols-2">
          <li>Severity and confidence reported separately</li>
          <li>Exact file and line with masked, escaped code evidence</li>
          <li>Potential Risk Path visualization built from real findings</li>
          <li>Rescan and comparison: new, still detected, no longer detected</li>
          <li>Project-aware Security Assistant grounded in verified findings</li>
          <li>Retention controls and permanent project deletion</li>
        </ul>
      </section>

      <section className="mx-auto max-w-3xl px-4 pb-24 text-center">
        <h2 className="text-3xl font-semibold">Ready to look at your own project?</h2>
        <Link href="/signup" className="btn btn-primary mt-6 !px-6 !py-3 !text-base">Analyze My Project</Link>
      </section>

      <footer className="border-t border-line py-6 text-center text-xs text-muted">
        CODEFORENSIC AI reports what its current rules detect. It never guarantees that software is secure.
      </footer>
    </div>
  );
}
