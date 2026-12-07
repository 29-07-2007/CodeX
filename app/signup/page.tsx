import { Suspense } from "react";
import Link from "next/link";
import AuthForm from "@/components/ui/AuthForm";

export default function Page() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4">
      <Link href="/" className="text-lg font-bold tracking-tight">CODEFORENSIC <span className="text-accent">AI</span></Link>
      <Suspense><AuthForm mode="signup" /></Suspense>
    </main>
  );
}
