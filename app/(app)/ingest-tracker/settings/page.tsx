import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChannelForm, SyncButton } from "@/components/ingest-tracker/Forms";
import { ChannelTag, ago } from "@/components/ingest-tracker/bits";
import { TableSkeleton } from "@/components/ui";
import { hasRole, requireUser } from "@/lib/auth";
import { frequencyConfigured } from "@/lib/frequency";
import { listChannels, listOperators } from "@/lib/ingest-tracker/store";
import { EVERY_MIN, jobStates } from "@/lib/ingest-tracker/sync";

export const metadata: Metadata = { title: "Settings · Ingest Tracker" };

const JOBS = {
  feeds: "Reads each channel's MRSS feed: new episodes, titles, cue points, signed-link expiry.",
  frequency: "Frequency Studio: video id, status, programs and ad breaks, matched by GUID. A program there marks the program created.",
  titles: "Ticks “Updated in MT” when the episode's GUID is a title in the Titles Tracker.",
} as const;

export default function SettingsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const user = await requireUser();
  const [channels, jobs, operators] = await Promise.all([listChannels(), jobStates(), listOperators()]);
  const editor = hasRole(user, "editor");
  const admin = hasRole(user, "admin");
  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Background syncs</h2>
          {editor && <SyncButton jobs={["feeds", "titles", "frequency"]} label="Sync everything now" />}
        </div>
        <ul className="divide-y divide-line text-sm">
          {jobs.map((j) => (
            <li key={j.job} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0 max-w-xl">
                <div className="font-medium"><span className="capitalize">{j.job}</span> <span className="font-normal text-muted">· every {EVERY_MIN[j.job]} min</span></div>
                <div className="text-muted">{JOBS[j.job]}</div>
                <div className={`mt-1 text-xs ${j.ok === false ? "text-red-600" : "text-muted"}`}>
                  {j.ok === false ? `Failed ${ago(j.finished_at)}: ${j.error}` : j.finished_at ? `Last ran ${ago(j.finished_at)}: ${summarize(j.result)}` : "Hasn't run yet."}
                  {j.job === "frequency" && !frequencyConfigured() && " Not set up here: FREQUENCY_ACCOUNT_NAME, FREQUENCY_EMAIL and FREQUENCY_PASSWORD aren't set."}
                </div>
              </div>
              {editor && <SyncButton jobs={[j.job]} label="Sync now" />}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">
          Due syncs start whenever someone opens the tracker. A scheduler can also run them: <code>POST /api/ingest-tracker/sync</code> with the API key (docs/API.md).
        </p>
      </section>

      <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-semibold">Channels</h2>
        <ul className="space-y-4">
          {channels.map((c) => (
            <li key={c.key}>
              <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm">
                <ChannelTag channel={c} /> <span className="font-medium">{c.name}</span>
                <span className="font-mono text-xs text-muted">{c.key}</span>
                <span className="text-xs text-muted">· feed read {ago(c.last_sync_at)}{c.last_sync_count != null ? ` (${c.last_sync_count} items)` : ""}</span>
              </div>
              {admin ? <ChannelForm c={c} /> : <p className="text-xs break-all text-muted">{c.feed_url ?? "No feed"}</p>}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
        <h2 className="mb-1 text-sm font-semibold">Operators</h2>
        <p className="mb-3 text-sm text-muted">Anyone with the editor or admin role can be assigned episodes. Add people on <Link href="/users" className="hover:text-accent">Users</Link>.</p>
        <ul className="flex flex-wrap gap-2 text-sm">
          {operators.map((o) => <li key={o.id} className="rounded-md border border-line px-2.5 py-1">{o.name} <span className="text-xs text-muted">{o.role}</span></li>)}
        </ul>
      </section>
    </div>
  );
}

function summarize(result: unknown): string {
  if (!result || typeof result !== "object") return "done.";
  if (Array.isArray(result)) {
    return result.map((r) => ("error" in r ? `${r.channel}: ${r.error}` : `${r.channel} ${r.created} new`)).join(", ") + ".";
  }
  const r = result as Record<string, unknown>;
  if ("skipped" in r) return String(r.skipped);
  if ("ticked" in r) return `${r.ticked} ticked of ${r.checked} checked.`;
  if ("matched" in r) return `${r.matched} matched, ${r.changed} updated, ${r.programsDetected} new program(s), ${r.calls} calls.`;
  return "done.";
}
