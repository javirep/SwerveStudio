import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ScheduleCalendar, ScheduleLegend } from "@/components/ScheduleCalendar";
import { TableSkeleton } from "@/components/ui";
import { str, type SearchParams } from "@/lib/params";
import { addDays, CHANNELS, etDate, getChannelSchedule, isChannel, mondayOf, type AgeClass, type ChannelSlug } from "@/lib/schedule";

export async function generateMetadata({ params }: PageProps<"/schedule/[channel]">): Promise<Metadata> {
  const { channel } = await params;
  return { title: isChannel(channel) ? `${CHANNELS[channel].name} schedule` : "Schedule" };
}

export default function ChannelSchedulePage({ params, searchParams }: PageProps<"/schedule/[channel]">) {
  return (
    <Suspense fallback={<TableSkeleton rows={10} />}>
      <ChannelWeek params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ChannelWeek({ params, searchParams }: { params: Promise<{ channel: string }>; searchParams: Promise<SearchParams> }) {
  const [{ channel }, sp] = await Promise.all([params, searchParams]);
  if (!isChannel(channel)) notFound();
  const slug: ChannelSlug = channel;
  const schedule = await getChannelSchedule(slug);

  const now = new Date().toISOString();
  const thisWeek = mondayOf(etDate(now));
  const asked = str(sp, "week");
  const monday = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked)) ? mondayOf(asked) : thisWeek;
  const sunday = addDays(monday, 6);
  const available = { from: etDate(schedule.from), to: etDate(schedule.to) };

  const week = schedule.airings.filter((a) => etDate(a.end) >= monday && etDate(a.start) <= sunday);
  const counts: Partial<Record<AgeClass, number>> = {};
  for (const a of week) counts[a.ageClass] = (counts[a.ageClass] ?? 0) + 1;

  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const base = `/schedule/${slug}`;
  const prev = addDays(monday, -7), next = addDays(monday, 7);
  const navCls = "rounded-md border border-line px-2.5 py-1 text-sm hover:border-accent hover:text-accent";
  const offCls = "rounded-md border border-line px-2.5 py-1 text-sm text-muted/50";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          {addDays(prev, 6) >= available.from ? <Link href={`${base}?week=${prev}`} className={navCls} aria-label="Previous week">←</Link> : <span className={offCls}>←</span>}
          <h2 className="min-w-44 text-center text-sm font-semibold">{fmt(monday)} – {fmt(sunday)}</h2>
          {next <= available.to ? <Link href={`${base}?week=${next}`} className={navCls} aria-label="Next week">→</Link> : <span className={offCls}>→</span>}
          {monday !== thisWeek && <Link href={base} className="text-sm text-muted hover:text-accent">This week</Link>}
        </div>
        <p className="text-xs text-muted">
          Eastern Time · Frequency schedule as of {new Date(schedule.fetchedAt).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" })} ET
        </p>
      </div>
      <ScheduleLegend counts={counts} />
      <p className="text-xs text-muted">
        Age = air date − release date (Titles Tracker, or Frequency&apos;s publish date for videos not in the tracker yet).
        &ldquo;Channel licensor&rdquo; is {CHANNELS[slug].primaryLicensor}. Hover a program for details; programs in the tracker open their title.
      </p>
      <ScheduleCalendar airings={week} monday={monday} available={available} now={now} />
    </div>
  );
}
