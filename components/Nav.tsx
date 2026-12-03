"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const NAV = [
  { href: "/titles", label: "Titles" },
  { href: "/series", label: "Series" },
  { href: "/licensors", label: "Licensors" },
  { href: "/archived", label: "Archived" },
];

export function NavLinks() {
  const path = usePathname();
  return <Links active={(href) => path === href || path.startsWith(`${href}/`)} />;
}

// Rendered while the current path isn't known yet (prerendered shell).
export function NavLinksFallback() {
  return <Links active={() => false} />;
}

function Links({ active }: { active: (href: string) => boolean }) {
  return (
    <nav className="flex gap-1 overflow-x-auto text-sm">
      {NAV.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          className={`rounded-md px-3 py-1.5 whitespace-nowrap ${
            active(n.href) ? "bg-subtle font-medium text-foreground" : "text-muted hover:text-foreground"
          }`}
        >
          {n.label}
        </Link>
      ))}
    </nav>
  );
}
