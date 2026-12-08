import Link from "next/link";
import { addDays, etDate, etMinutes, type AgeClass, type Airing } from "@/lib/schedule-time";

// Week calendar (Eastern Time), like Frequency Studio's: a column per day, each airing as a block sized by its duration.
const HOUR = 56; // px per hour
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const AGE_STYLES: Record<AgeClass, { label: string; block: string; dot: string }> = {
  live: { label: "Live & premieres", block: "border-emerald-600 bg-emerald-500/20 hover:bg-emerald-500/30", dot: "bg-emerald-500" },
  "fresh-primary": { label: "Channel licensor, 0–3 days", block: "border-blue-600 bg-blue-500/20 hover:bg-blue-500/30", dot: "bg-blue-500" },
  "fresh-secondary": { label: "Other licensors, 0–3 days", block: "border-violet-600 bg-violet-500/20 hover:bg-violet-500/30", dot: "bg-violet-500" },
  week: { label: "4–7 days", block: "border-amber-500 bg-amber-400/25 hover:bg-amber-400/35", dot: "bg-amber-400" },
  old: { label: "Older than 7 days", block: "border-red-600 bg-red-500/20 hover:bg-red-500/30", dot: "bg-red-500" },
  unknown: { label: "No release date", block: "border-line bg-subtle hover:bg-subtle/70", dot: "bg-muted" },
};

type Segment = { airing: Airing; top: number; bottom: number; continued: boolean };

// Splits airings into per-day pieces (an airing that crosses midnight shows in both days).
function segmentsByDay(airings: Airing[], days: string[]): Map<string, Segment[]> {
  const out = new Map(days.map((d) => [d, [] as Segment[]]));
  for (const a of airings) {
    const startDay = etDate(a.start), endDay = etDate(a.end);
    const startMin = etMinutes(a.start), endMin = etMinutes(a.end);
    for (let day = startDay; day <= endDay; day = addDays(day, 1)) {
      const top = day === startDay ? startMin : 0;
      const bottom = day === endDay ? endMin : 1440;
      if (bottom > top) out.get(day)?.push({ airing: a, top, bottom, continued: day !== startDay });
    }
  }
  return out;
}

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

function describe(a: Airing): string {
  const lines = [
    `${time(a.start)} – ${time(a.end)} ET`,
    a.title,
    a.series && `${a.series}${a.season != null && a.episode != null ? ` · S${a.season}E${a.episode}` : ""}`,
    a.kind === "live" ? "Live" : a.kind === "premiere" ? "Premiere / live slot" : null,
    a.licensor && `Licensor: ${a.licensor}`,
    a.releaseDate && `Released ${a.releaseDate} (${a.releaseSource === "tracker" ? "Titles Tracker" : "Frequency publish date"})`,
    a.ageDays !== null && a.kind === "vod" && `${a.ageDays} day${a.ageDays === 1 ? "" : "s"} old when it airs`,
  ];
  return lines.filter(Boolean).join("\n");
}

export function ScheduleCalendar({ airings, monday, available, now }: {
  airings: Airing[]; monday: string; available: { from: string; to: string }; now: string;
}) {
  const days = DAY_NAMES.map((_, i) => addDays(monday, i));
  const byDay = segmentsByDay(airings, days);
  const today = etDate(now);
  const nowTop = (etMinutes(now) / 60) * HOUR;

  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <div className="grid min-w-[920px] grid-cols-[52px_repeat(7,minmax(0,1fr))]">
        {/* Day headers */}
        <div className="sticky top-0 border-b border-line" />
        {days.map((d, i) => (
          <div key={d} className={`border-b border-l border-line px-2 py-2 text-center text-xs ${d === today ? "font-semibold text-accent" : "text-muted"}`}>
            {DAY_NAMES[i]} {Number(d.slice(5, 7))}/{Number(d.slice(8))}
          </div>
        ))}

        {/* Hour gutter */}
        <div className="relative" style={{ height: 24 * HOUR }}>
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] text-muted" style={{ top: h * HOUR }}>
              {h ? hourLabel(h) : ""}
            </span>
          ))}
        </div>

        {/* Day columns */}
        {days.map((d) => {
          const segs = byDay.get(d) ?? [];
          const outside = d < available.from || d > available.to;
          return (
            <div key={d} className="relative border-l border-line" style={{ height: 24 * HOUR }}>
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="absolute inset-x-0 border-t border-line/60" style={{ top: h * HOUR }} />
              ))}
              {outside && segs.length === 0 && (
                <p className="absolute inset-x-2 top-4 text-center text-xs text-muted">Not in Frequency&apos;s schedule data</p>
              )}
              {segs.map((s) => <Block key={`${s.airing.start}-${s.top}`} seg={s} />)}
              {d === today && (
                <div className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-red-500" style={{ top: nowTop }}>
                  <span className="absolute -top-1 -left-1 size-2 rounded-full bg-red-500" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Block({ seg }: { seg: Segment }) {
  const { airing: a } = seg;
  const top = (seg.top / 60) * HOUR;
  const height = Math.max(((seg.bottom - seg.top) / 60) * HOUR, 2);
  const style = AGE_STYLES[a.ageClass];
  const age = a.kind === "vod" && a.ageDays !== null ? `${a.ageDays}d` : a.kind === "live" ? "LIVE" : a.kind === "premiere" ? "NEW" : null;
  const cls = `absolute inset-x-0.5 overflow-hidden rounded-sm border-l-[3px] px-1.5 text-[11px] leading-tight text-foreground transition-colors ${style.block}`;
  const content = height >= 16 && (
    <>
      <div className="flex items-baseline gap-1 pt-0.5">
        <span className="shrink-0 text-[10px] text-muted">{seg.continued ? "cont." : time(a.start)}</span>
        {age && <span className="ml-auto shrink-0 text-[10px] font-semibold">{age}</span>}
      </div>
      {height >= 28 && <div className="truncate font-medium text-foreground">{a.series || a.title}</div>}
      {height >= 42 && a.series && a.title !== a.series && <div className="truncate text-[10px] text-muted">{a.title}</div>}
    </>
  );
  const props = { className: cls, style: { top, height }, title: describe(a) };
  return a.titleId ? (
    <Link href={`/titles-tracker/titles/${a.titleId}`} {...props}>{content}</Link>
  ) : (
    <div {...props}>{content}</div>
  );
}

export function ScheduleLegend({ counts }: { counts: Partial<Record<AgeClass, number>> }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted">
      {(Object.keys(AGE_STYLES) as AgeClass[]).map((k) => (
        <li key={k} className="flex items-center gap-1.5">
          <span className={`size-2.5 rounded-full ${AGE_STYLES[k].dot}`} />
          {AGE_STYLES[k].label}
          {counts[k] ? <span className="tabular-nums text-foreground/70">({counts[k]})</span> : null}
        </li>
      ))}
    </ul>
  );
}

// Shown while a week loads (Frequency can take a few seconds, more for past weeks from Studio).
export function ScheduleSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="h-7 w-8 animate-pulse rounded-md bg-subtle" />
          <span className="h-5 w-44 animate-pulse rounded bg-subtle" />
          <span className="h-7 w-8 animate-pulse rounded-md bg-subtle" />
        </div>
        <span className="h-4 w-64 animate-pulse rounded bg-subtle" />
      </div>
      <div className="flex flex-wrap gap-4">
        {Object.values(AGE_STYLES).map((s) => (
          <span key={s.label} className="flex items-center gap-1.5 text-xs text-muted/60">
            <span className={`size-2.5 rounded-full opacity-40 ${s.dot}`} />
            {s.label}
          </span>
        ))}
      </div>
      <div className="relative overflow-hidden rounded-lg border border-line bg-surface">
        <div className="grid grid-cols-[52px_repeat(7,minmax(0,1fr))]">
          <div className="border-b border-line" />
          {DAY_NAMES.map((d) => (
            <div key={d} className="border-b border-l border-line px-2 py-2 text-center text-xs text-muted/60">{d}</div>
          ))}
          <div style={{ height: 9 * HOUR }} />
          {DAY_NAMES.map((d, i) => (
            <div key={d} className="relative border-l border-line" style={{ height: 9 * HOUR }}>
              {Array.from({ length: 9 }, (_, h) => (
                <div key={h} className="absolute inset-x-0 border-t border-line/60" style={{ top: h * HOUR }} />
              ))}
              {/* a few placeholder blocks so it reads as a schedule */}
              {[0.3, 1.6, 2.4, 4.1, 5.5, 7.2].map((top, j) => (
                <div
                  key={j}
                  className="absolute inset-x-0.5 animate-pulse rounded-sm bg-subtle"
                  style={{ top: (top + ((i * 0.37) % 0.8)) * HOUR, height: (0.5 + ((i + j) % 3) * 0.35) * HOUR, animationDelay: `${(i + j) * 90}ms` }}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="absolute inset-x-0 top-20 flex justify-center">
          <div className="flex items-center gap-3 rounded-full border border-line bg-surface/95 px-5 py-2.5 text-sm shadow-sm">
            <span className="size-4 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-hidden />
            Loading schedule from Frequency…
          </div>
        </div>
      </div>
    </div>
  );
}
