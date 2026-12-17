"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export const TABS = [
  { href: "/ingest-tracker", label: "Dashboard", exact: true },
  { href: "/ingest-tracker/episodes", label: "Episodes" },
  { href: "/ingest-tracker/board", label: "Board" },
  { href: "/ingest-tracker/failures", label: "Failures" },
  { href: "/ingest-tracker/activity", label: "Activity" },
  { href: "/ingest-tracker/settings", label: "Settings" },
];

export function IngestTabs() {
  const path = usePathname();
  return <Tabs active={(t) => (t.exact ? path === t.href : path === t.href || path.startsWith(`${t.href}/`))} />;
}

export function IngestTabsFallback() {
  return <Tabs active={() => false} />;
}

function Tabs({ active }: { active: (t: (typeof TABS)[number]) => boolean }) {
  return (
    <div role="tablist" aria-label="Ingest Tracker" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1">
      {TABS.map((t) => {
        const on = active(t);
        return (
          <Link key={t.href} href={t.href} role="tab" aria-selected={on}
            className={`rounded-md px-3.5 py-1.5 text-sm whitespace-nowrap transition-colors ${on ? "bg-accent font-medium text-white shadow-sm" : "text-muted hover:bg-subtle hover:text-foreground"}`}>
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
