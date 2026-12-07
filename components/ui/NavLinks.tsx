"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  ["/dashboard", "Dashboard"],
  ["/projects", "Projects"],
  ["/scans", "Scans"],
  ["/findings", "Findings"],
  ["/assistant", "Security Assistant"],
  ["/settings", "Settings"],
] as const;

export default function NavLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
      {ITEMS.map(([href, label]) => {
        const active = path === href || path.startsWith(href + "/");
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${active ? "bg-accent text-accent-fg" : "text-muted hover:bg-surface2 hover:text-fg"}`}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
