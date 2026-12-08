"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CHANNELS } from "@/lib/schedule-time";

const OPTIONS = Object.values(CHANNELS);
const selectCls = "min-w-56 rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium";

// Channel switcher on the Schedule page. Keeps the week; the show filter is per channel, so it's dropped.
export function ScheduleTabs() {
  const router = useRouter();
  const current = usePathname().split("/")[2] ?? "";
  const week = useSearchParams().get("week");
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">Channel</span>
      <select
        value={current}
        onChange={(e) => router.push(`/schedule/${e.target.value}${week ? `?week=${week}` : ""}`)}
        className={selectCls}
      >
        {OPTIONS.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
      </select>
    </label>
  );
}

export function ScheduleTabsFallback() {
  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">Channel</span>
      <select disabled className={selectCls}><option>Loading…</option></select>
    </label>
  );
}
