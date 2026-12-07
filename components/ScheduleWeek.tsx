"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";
import { ScheduleCalendar, ScheduleLegend } from "@/components/ScheduleCalendar";
import type { AgeClass, Airing } from "@/lib/schedule-time";

// The show filter lives in the URL (?show=...) so it survives week changes and reloads. It's applied here in the
// browser, so picking a show doesn't fetch the week from Frequency again.

const showOf = (a: Airing) => a.series || a.title;

function useShow() {
  return useSearchParams().get("show") ?? "";
}

export function ShowFilter({ airings }: { airings: Airing[] }) {
  const params = useSearchParams();
  const show = params.get("show") ?? "";
  const counts = new Map<string, number>();
  for (const a of airings) counts.set(showOf(a), (counts.get(showOf(a)) ?? 0) + 1);
  const shows = [...counts.keys()].sort((x, y) => x.localeCompare(y));

  function pick(value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set("show", value);
    else next.delete("show");
    const qs = next.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-muted">Show</span>
      <select
        value={show}
        onChange={(e) => pick(e.target.value)}
        className="max-w-64 rounded-md border border-line bg-surface px-2 py-1 text-sm"
      >
        <option value="">All shows ({airings.length})</option>
        {show && !counts.has(show) && <option value={show}>{show} (0)</option>}
        {shows.map((s) => (
          <option key={s} value={s}>{s} ({counts.get(s)})</option>
        ))}
      </select>
    </label>
  );
}

export function FilteredSchedule({ airings, ...calendar }: Omit<ComponentProps<typeof ScheduleCalendar>, "airings"> & { airings: Airing[] }) {
  const show = useShow();
  const shown = show ? airings.filter((a) => showOf(a) === show) : airings;
  const counts: Partial<Record<AgeClass, number>> = {};
  for (const a of shown) counts[a.ageClass] = (counts[a.ageClass] ?? 0) + 1;
  return (
    <>
      <ScheduleLegend counts={counts} />
      {show && shown.length === 0 && (
        <p className="rounded-md bg-subtle px-3 py-2 text-sm text-muted">&ldquo;{show}&rdquo; doesn&apos;t air this week.</p>
      )}
      <ScheduleCalendar airings={shown} {...calendar} />
    </>
  );
}

// A week link that keeps the chosen show.
export function WeekLink({ href, ...rest }: ComponentProps<typeof Link> & { href: string }) {
  const show = useShow();
  const sep = href.includes("?") ? "&" : "?";
  return <Link href={show ? `${href}${sep}show=${encodeURIComponent(show)}` : href} {...rest} />;
}
