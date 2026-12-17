import Link from "next/link";
import type { ReactNode } from "react";
import { episodeCode, hasAdBreaks } from "@/lib/ingest-tracker/shared";
import type { Channel, EpisodeRow } from "@/lib/ingest-tracker/store";

// Small display pieces shared by the Ingest Tracker pages (server-safe: no hooks).

const STATUS_TONE: Record<string, string> = {
  New: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "In Progress": "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  Review: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  Blocked: "bg-red-500/15 text-red-700 dark:text-red-300",
  Done: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
};
export function StatusBadge({ status }: { status: string }) {
  return <span className={`inline-flex rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_TONE[status] ?? "bg-subtle"}`}>{status}</span>;
}

const WATCH: Record<string, [string, string]> = {
  warn: ["Not in Frequency 3h+", "bg-amber-500/15 text-amber-700 dark:text-amber-300"],
  alert: ["Not in Frequency 12h+", "bg-red-500/15 text-red-700 dark:text-red-300"],
  final: ["Media link expiring", "bg-red-600 text-white"],
};
export function WatchBadge({ state }: { state: string }) {
  const w = WATCH[state];
  return w ? <span className={`inline-flex rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${w[1]}`}>{w[0]}</span> : null;
}

export function ChannelTag({ channel }: { channel?: Pick<Channel, "short" | "name" | "color"> }) {
  if (!channel) return null;
  return (
    <span title={channel.name} className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
      <span aria-hidden className="size-2 rounded-full" style={{ background: channel.color }} />
      {channel.short}
    </span>
  );
}

// ✓ / – for a yes-no fact, with a title for screen readers and hover.
export function Check({ on, label }: { on: boolean; label: string }) {
  return on
    ? <span title={`${label}: yes`} className="text-emerald-600 dark:text-emerald-400">✓<span className="sr-only">{label}: yes</span></span>
    : <span title={`${label}: no`} className="text-muted">–<span className="sr-only">{label}: no</span></span>;
}

export function EpisodeLink({ e, children }: { e: Pick<EpisodeRow, "id">; children?: ReactNode }) {
  return <Link href={`/ingest-tracker/episodes/${episodeCode(e.id)}`} className="hover:text-accent">{children ?? episodeCode(e.id)}</Link>;
}

export const adBreakCount = (e: Pick<EpisodeRow, "cuepoints" | "frequency_ad_breaks">) =>
  hasAdBreaks(e) ? Math.max(e.cuepoints?.length ?? 0, e.frequency_ad_breaks ?? 0) : 0;

export const when = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET" : "—");
export const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" }) : "—");

export function ago(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return "never";
  const m = Math.round((now - Date.parse(iso)) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export function Stat({ label, value, href, tone }: { label: string; value: number | string; href?: string; tone?: "warn" | "bad" }) {
  const body = (
    <>
      <div className="text-sm text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${tone === "bad" && value ? "text-red-600 dark:text-red-400" : tone === "warn" && value ? "text-amber-600 dark:text-amber-400" : ""}`}>{value}</div>
    </>
  );
  return href
    ? <Link href={href} className="rounded-lg border border-line bg-surface p-4 hover:border-accent/50">{body}</Link>
    : <div className="rounded-lg border border-line bg-surface p-4">{body}</div>;
}
