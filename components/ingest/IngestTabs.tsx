"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/titles-tracker/ingest", label: "Title" },
  { href: "/titles-tracker/ingest/series", label: "Series" },
  { href: "/titles-tracker/ingest/licensor", label: "Licensor" },
];

// Title / Series / Licensor switcher on the Ingest page. Title is the default (/titles-tracker/ingest).
export function IngestTabs() {
  const path = usePathname();
  return <Tabs active={(href) => path === href} />;
}

// Rendered while the current path isn't known yet (prerendered shell).
export function IngestTabsFallback() {
  return <Tabs active={() => false} />;
}

function Tabs({ active }: { active: (href: string) => boolean }) {
  return (
    <div role="tablist" aria-label="What to add" className="inline-flex gap-1 rounded-lg border border-line bg-surface p-1">
      {TABS.map((t) => {
        const on = active(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={on}
            className={`rounded-md px-3.5 py-1.5 text-sm whitespace-nowrap transition-colors ${
              on ? "bg-subtle font-medium text-foreground shadow-sm" : "text-muted hover:bg-subtle hover:text-foreground"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
