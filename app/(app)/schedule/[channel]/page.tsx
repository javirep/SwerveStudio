import type { Metadata } from "next";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ScheduleSkeleton } from "@/components/ScheduleCalendar";
import { FilteredSchedule, RefreshSchedule, ShowFilter, WeekLink } from "@/components/ScheduleWeek";
import { str, type SearchParams } from "@/lib/params";
import { getProtocol } from "@/lib/protocols";
import { addDays, CHANNELS, etDate, getWeekSchedule, isChannel, recentChannelTitles, mondayOf, WEEKS_BACK, type ChannelSlug } from "@/lib/schedule";

export async function generateMetadata({ params }: PageProps<"/schedule/[channel]">): Promise<Metadata> {
  const { channel } = await params;
  return { title: isChannel(channel) ? `${CHANNELS[channel].name} schedule` : "Schedule" };
}

export default function ChannelSchedulePage({ params, searchParams }: PageProps<"/schedule/[channel]">) {
  return (
    <Suspense fallback={<ScheduleSkeleton />}>
      <KeyedWeek params={params} searchParams={searchParams} />
    </Suspense>
  );
}

// A new Suspense boundary per channel + week, so switching weeks shows the loading state
// instead of leaving the previous week on screen until the new one arrives.
async function KeyedWeek({ params, searchParams }: { params: Promise<{ channel: string }>; searchParams: Promise<SearchParams> }) {
  const [{ channel }, sp] = await Promise.all([params, searchParams]);
  return (
    <Suspense key={`${channel}:${str(sp, "week") ?? ""}`} fallback={<ScheduleSkeleton />}>
      <ChannelWeek params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ChannelWeek({ params, searchParams }: { params: Promise<{ channel: string }>; searchParams: Promise<SearchParams> }) {
  const [{ channel }, sp] = await Promise.all([params, searchParams]);
  if (!isChannel(channel)) notFound();
  const slug: ChannelSlug = channel;
  await io(); // "this week" and the now-line use the current time, so read it per request, not at prerender
  const now = new Date().toISOString();
  const thisWeek = mondayOf(etDate(now));
  const earliest = addDays(thisWeek, -7 * WEEKS_BACK);
  const asked = str(sp, "week");
  const valid = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) && !Number.isNaN(Date.parse(asked));
  const monday = valid ? [mondayOf(asked)].map((m) => (m < earliest ? earliest : m))[0] : thisWeek;
  const sunday = addDays(monday, 6);

  const schedule = await getWeekSchedule(slug, monday);
  // Days with schedule data: up to the last program scheduled (none when Studio's API didn't answer).
  const lastDay = schedule.scheduledTo ? etDate(schedule.scheduledTo) : null;
  const available = schedule.status === "ok" ? { from: monday, to: lastDay && lastDay < sunday ? lastDay : sunday } : { from: monday, to: addDays(monday, -1) };
  const week = schedule.airings;
  const [recent, protocol] = await Promise.all([
    recentChannelTitles(slug, week, sunday),
    getProtocol(slug).then((r) => r.protocol, () => null), // no protocol (or no channel row): no comparison
  ]);

  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const base = `/schedule/${slug}`;
  const prev = addDays(monday, -7), next = addDays(monday, 7);
  const navCls = "rounded-md border border-line px-2.5 py-1 text-sm hover:border-accent hover:text-accent";
  const offCls = "rounded-md border border-line px-2.5 py-1 text-sm text-muted/50";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {prev >= earliest ? <WeekLink href={`${base}?week=${prev}`} className={navCls} aria-label="Previous week">←</WeekLink> : <span className={offCls}>←</span>}
          <h2 className="min-w-44 text-center text-sm font-semibold">{fmt(monday)} – {fmt(sunday)}</h2>
          {(lastDay && next <= lastDay) || next <= thisWeek ? <WeekLink href={`${base}?week=${next}`} className={navCls} aria-label="Next week">→</WeekLink> : <span className={offCls}>→</span>}
          {monday !== thisWeek && <WeekLink href={base} className="text-sm text-muted hover:text-accent">This week</WeekLink>}
          <ShowFilter airings={week} />
        </div>
        <div className="flex items-center gap-3">
          <p className="text-xs text-muted">
            Eastern Time · Frequency Studio schedule as of {new Date(schedule.fetchedAt).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" })} ET
          </p>
          <RefreshSchedule />
        </div>
      </div>
      {schedule.status === "not-configured" && (
        <p className="rounded-md bg-amber-400/15 px-3 py-2 text-sm">The schedule needs the Frequency login (FREQUENCY_* environment variables), which isn&apos;t set here.</p>
      )}
      {schedule.status === "error" && (
        <p role="alert" className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">Couldn&apos;t load the schedule from Frequency Studio: {schedule.error}</p>
      )}
      {schedule.status === "ok" && week.length === 0 && (
        <p className="rounded-md bg-subtle px-3 py-2 text-sm text-muted">Frequency has nothing scheduled on this channel this week.</p>
      )}
      <p className="text-xs text-muted">
        Age = air date − release date (Titles Tracker, or Frequency&apos;s publish date for videos not in the tracker yet).
        The schedule comes live from Frequency Studio, so changes made there show on reload.
        &ldquo;Channel licensor&rdquo; is {CHANNELS[slug].primaryLicensor}. Hover a program for details; programs in the tracker open their title.
      </p>
      <FilteredSchedule airings={week} recent={recent} monday={monday} available={available} now={now} protocol={protocol} today={etDate(now)} slug={slug} />
    </div>
  );
}
