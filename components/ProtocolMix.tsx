"use client";

// The week's airings per series against the channel's programming protocol: what has aired, what is still
// scheduled, and the series' weekly target (airings per Mon–Sun week, fixed blocks and active boosts included).

import Link from "next/link";
import { useState } from "react";
import { programKey } from "@/components/ScheduleCalendar";
import { weekSummary, type Protocol, type ProtocolSeries } from "@/lib/protocol-shared";
import type { Airing } from "@/lib/schedule-time";

const STOP_WORDS = new Set(["the", "a", "an", "by", "with", "and", "of", "w"]);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !STOP_WORDS.has(w));

// True when all of `needle`'s meaningful words appear in `hay` in order ("Receipts by Catherine Rampell" matches
// "Receipts with Catherine Rampell").
function inOrder(needle: string[], hay: string[]) {
  if (!needle.length) return false;
  let i = 0;
  for (const w of hay) if (w === needle[i] && ++i === needle.length) return true;
  return false;
}

// The protocol series an airing belongs to: its Frequency series (or, without one, its title) against each protocol
// series' name and key, either way round. The most specific (most words) match wins.
export function seriesMatcher(series: ProtocolSeries[]) {
  const cands = series.map((s) => ({ s, names: [words(s.name), words(s.key.replace(/[-_]/g, " "))] }));
  return (a: Airing): ProtocolSeries | null => {
    const hay = words(a.series || a.title);
    let best: { s: ProtocolSeries; n: number } | null = null;
    for (const c of cands) for (const n of c.names) {
      if (inOrder(n, hay) || inOrder(hay, n)) {
        if (!best || n.length > best.n) best = { s: c.s, n: n.length };
      }
    }
    return best?.s ?? null;
  };
}

type Row = { key: string; name: string; aired: number; scheduled: number; target: number | null; boost: number; programs: Set<string> };

// Hovering a series highlights its airings in the calendar (onHover gets their program keys); clicking it keeps them
// highlighted until it is clicked again (or another series is clicked).
export function ProtocolMix({ protocol, airings, monday, now, today, slug, onHover }: {
  protocol: Protocol; airings: Airing[]; monday: string; now: string; today: string; slug: string;
  onHover?: (programs: ReadonlySet<string> | null) => void;
}) {
  const sum = weekSummary(protocol, today);
  const match = seriesMatcher(protocol.series);
  const rows = new Map<string, Row>(sum.series.map((r) => [r.series.id, {
    key: r.series.id, name: r.series.name, aired: 0, scheduled: 0, target: r.effective, boost: r.boost, programs: new Set<string>(),
  }]));
  const other: Row = { key: "other", name: protocol.fallback ? `Other (${protocol.fallback})` : "Other", aired: 0, scheduled: 0, target: null, boost: 0, programs: new Set<string>() };
  const otherNames = new Map<string, number>();

  // Count each airing in the week it starts in (one that runs past Sunday midnight counts for this week).
  const weekStart = `${monday}`;
  for (const a of airings) {
    const startEt = new Date(a.start).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    if (startEt < weekStart) continue;
    const s = match(a);
    const row = s ? rows.get(s.id)! : other;
    row.programs.add(programKey(a));
    if (a.start < now) row.aired++;
    else row.scheduled++;
    if (!s) otherNames.set(a.series || a.title, (otherNames.get(a.series || a.title) ?? 0) + 1);
  }

  const list = [...rows.values()];
  const total = list.reduce((n, r) => n + r.aired + r.scheduled, 0) + other.aired + other.scheduled;
  const targetTotal = list.reduce((n, r) => n + (r.target ?? 0), 0);
  const scale = Math.max(1, ...list.map((r) => Math.max(r.aired + r.scheduled, r.target ?? 0)));
  const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "–");
  const otherList = [...otherNames.entries()].sort((a, b) => b[1] - a[1]);

  const [pinned, setPinned] = useState<string | null>(null);
  const programsOf = (key: string | null) => (key === null ? null : key === other.key ? other.programs : rows.get(key)?.programs ?? null);
  const rowProps = (key: string) => ({
    onMouseEnter: () => onHover?.(programsOf(key)),
    onClick: () => setPinned((p) => (p === key ? null : key)), // the hovered row stays highlighted either way
    "aria-pressed": pinned === key,
    title: pinned === key ? "Click to stop highlighting" : "Click to keep its airings highlighted",
    className: `cursor-pointer ${pinned === key ? "bg-accent/10 shadow-[inset_3px_0_0_var(--color-accent)]" : "hover:bg-subtle/60"}`,
  });

  return (
    <details open className="group rounded-lg border border-line bg-surface" onMouseLeave={() => onHover?.(programsOf(pinned))}>
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
        <span className="font-semibold">Week vs programming protocol</span>
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <Key cls="bg-accent" label="Aired" />
          <Key cls="bg-accent/35" label="Scheduled" />
          <span className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-foreground" />Target</span>
          <Link href={`/schedule/${slug}/protocol`} className="hover:text-accent">Edit protocol →</Link>
        </span>
      </summary>
      <div className="overflow-x-auto border-t border-line">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="px-3 py-1.5 font-medium">Series</th>
              <th className="px-2 py-1.5 text-right font-medium" title="Airings that started before now">Aired</th>
              <th className="px-2 py-1.5 text-right font-medium" title="Airings still to come this week">Sched.</th>
              <th className="px-2 py-1.5 text-right font-medium" title="Weekly target, fixed blocks and active boost included">Target</th>
              <th className="px-2 py-1.5 text-right font-medium" title="Aired + scheduled as a share of the target">% of target</th>
              <th className="px-2 py-1.5 text-right font-medium" title="Share of the week's airings: actual (aired + scheduled) vs. the protocol's targets">Share · plan</th>
              <th className="w-[38%] px-3 py-1.5 font-medium"><span className="sr-only">Chart</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((r) => {
              const n = r.aired + r.scheduled;
              const t = r.target ?? 0;
              const tone = !t ? "text-muted" : Math.abs(n - t) <= t * 0.1 ? "text-green-700 dark:text-green-400"
                : n < t ? "text-amber-700 dark:text-amber-400" : "text-sky-700 dark:text-sky-400";
              return (
                <tr key={r.key} {...rowProps(r.key)}>
                  <td className="px-3 py-1.5">{r.name}{r.boost ? <span className="ml-1.5 text-[11px] text-muted" title="Active boost">+{r.boost} boost</span> : null}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{r.aired}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted">{r.scheduled}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{t}</td>
                  <td className={`px-2 py-1.5 text-right font-semibold tabular-nums ${tone}`}>{pct(n, t)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums text-muted">{pct(n, total)} · {pct(t, Math.max(total, targetTotal))}</td>
                  <td className="px-3 py-1.5"><Bar aired={r.aired} scheduled={r.scheduled} target={t} scale={scale} label={r.name} /></td>
                </tr>
              );
            })}
            <tr {...rowProps(other.key)}>
              <td className="px-3 py-1.5 text-muted">
                {otherList.length ? (
                  <details>
                    <summary className="cursor-pointer" onClick={(e) => e.stopPropagation()}>{other.name}</summary>
                    <ul className="mt-1 space-y-0.5 text-[11px]">
                      {otherList.slice(0, 15).map(([name, c]) => <li key={name}>{name} <span className="tabular-nums">({c})</span></li>)}
                    </ul>
                  </details>
                ) : other.name}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">{other.aired}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{other.scheduled}</td>
              <td className="px-2 py-1.5 text-right">–</td>
              <td className="px-2 py-1.5 text-right">–</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{pct(other.aired + other.scheduled, total)} · {pct(Math.max(0, total - targetTotal), Math.max(total, targetTotal))}</td>
              <td className="px-3 py-1.5"><Bar aired={other.aired} scheduled={other.scheduled} target={0} scale={scale} label={other.name} muted /></td>
            </tr>
          </tbody>
          <tfoot className="border-t border-line text-xs">
            <tr>
              <td className="px-3 py-1.5 font-medium">All airings</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{list.reduce((n, r) => n + r.aired, 0) + other.aired}</td>
              <td className="px-2 py-1.5 text-right tabular-nums text-muted">{list.reduce((n, r) => n + r.scheduled, 0) + other.scheduled}</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{targetTotal}</td>
              <td colSpan={3} className="px-3 py-1.5 text-muted">
                Airings count in the week they start. &ldquo;Plan&rdquo; is each series&apos; target as a share of the week&apos;s airings; what&apos;s left goes to the fallback.
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </details>
  );
}

function Key({ cls, label }: { cls: string; label: string }) {
  return <span className="flex items-center gap-1.5"><span className={`size-2.5 rounded-sm ${cls}`} />{label}</span>;
}

function Bar({ aired, scheduled, target, scale, label, muted }: {
  aired: number; scheduled: number; target: number; scale: number; label: string; muted?: boolean;
}) {
  const w = (n: number) => `${(n / scale) * 100}%`;
  return (
    <div role="img" aria-label={`${label}: ${aired} aired, ${scheduled} scheduled${target ? `, target ${target}` : ""}`} className="relative h-3.5">
      <div className="absolute inset-y-0 left-0 flex w-full overflow-hidden rounded-sm bg-subtle/60">
        <span className={muted ? "bg-muted/60" : "bg-accent"} style={{ width: w(aired) }} />
        <span className={muted ? "bg-muted/25" : "bg-accent/35"} style={{ width: w(scheduled) }} />
      </div>
      {target > 0 && <span className="absolute -inset-y-0.5 w-0.5 bg-foreground" style={{ left: `calc(${w(target)} - 1px)` }} title={`Target ${target}`} />}
    </div>
  );
}
