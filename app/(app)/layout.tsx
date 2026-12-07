import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { signOut } from "@/lib/actions";
import ThemeToggle from "@/components/ui/ThemeToggle";
import NavLinks from "@/components/ui/NavLinks";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireUser();
  if (!user) redirect("/login");
  return (
    <div className="min-h-screen md:flex">
      <aside className="border-b border-line bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center justify-between px-5 py-4 md:block">
          <Link href="/dashboard" className="text-base font-bold tracking-tight">CODEFORENSIC <span className="text-accent">AI</span></Link>
        </div>
        <NavLinks />
        <div className="hidden space-y-3 border-t border-line p-4 md:absolute md:bottom-0 md:block md:w-60">
          <div className="truncate text-xs text-muted" title={user.email}>{user.email}</div>
          <div className="flex gap-2">
            <ThemeToggle />
            <form action={signOut}><button className="btn">Log out</button></form>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8">
        <div className="mx-auto max-w-6xl">{children}</div>
        <div className="mt-8 flex items-center gap-2 border-t border-line pt-4 md:hidden">
          <ThemeToggle />
          <form action={signOut}><button className="btn">Log out</button></form>
        </div>
      </main>
    </div>
  );
}
