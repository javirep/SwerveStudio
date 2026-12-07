"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/schedule/don-lemon", label: "Don Lemon" },
  { href: "/schedule/bulwark", label: "The Bulwark" },
];

// Channel switcher on the Schedule page.
export function ScheduleTabs() {
  const path = usePathname();
  return <Tabs active={(href) => path === href} />;
}

export function ScheduleTabsFallback() {
  return <Tabs active={() => false} />;
}

function Tabs({ active }: { active: (href: string) => boolean }) {
  return (
    <div role="tablist" aria-label="Channel" className="inline-flex max-w-full gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1">
      {TABS.map((t) => {
        const on = active(t.href);
        return (
          <Link
            key={t.href} href={t.href} role="tab" aria-selected={on}
            className={`rounded-md px-3.5 py-1.5 text-sm whitespace-nowrap transition-colors ${
              on ? "bg-accent font-medium text-white shadow-sm" : "text-muted hover:bg-subtle hover:text-foreground"
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </div>
  );
}
