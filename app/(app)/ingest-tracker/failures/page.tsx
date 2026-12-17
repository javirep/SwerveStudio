import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FailureAction } from "@/components/ingest-tracker/Forms";
import { ChannelTag, when } from "@/components/ingest-tracker/bits";
import { Empty, TableSkeleton } from "@/components/ui";
import { hasRole, requireUser } from "@/lib/auth";
import { str, withParams, type SearchParams } from "@/lib/params";
import { episodeCode, failureCode } from "@/lib/ingest-tracker/shared";
import { listChannels, listFailures } from "@/lib/ingest-tracker/store";

export const metadata: Metadata = { title: "Failures · Ingest Tracker" };

// Processing failures the ingest pipeline reports (download, metadata, package, captions…). Repeats of an open
// failure are counted on it. Resolve one once it's handled; the pipeline also resolves its own when a retry succeeds.
export default function FailuresPage({ searchParams }: PageProps<"/ingest-tracker/failures">) {
  return (
    <Suspense fallback={<TableSkeleton rows={8} />}>
      <Failures searchParams={searchParams} />
    </Suspense>
  );
}

async function Failures({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const status = str(sp, "status") === "resolved" ? "resolved" : "open";
  const [channels, rows] = await Promise.all([listChannels(), listFailures({ status, channel: str(sp, "channel"), limit: 500 })]);
  const chan = new Map(channels.map((c) => [c.key, c]));
  const editable = hasRole(user, "editor");
  const pill = (on: boolean) => `rounded-md px-3 py-1.5 text-sm ${on ? "bg-subtle font-medium" : "text-muted hover:text-foreground"}`;
  const th = "px-3 py-2 text-left text-xs font-medium text-muted";
  const td = "px-3 py-2 align-top";
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-1">
        <Link href={`/ingest-tracker/failures${withParams(sp, { status: undefined })}`} className={pill(status === "open")}>Open</Link>
        <Link href={`/ingest-tracker/failures${withParams(sp, { status: "resolved" })}`} className={pill(status === "resolved")}>Resolved</Link>
        <span className="mx-2 h-5 w-px bg-line" />
        <Link href={`/ingest-tracker/failures${withParams(sp, { channel: undefined })}`} className={pill(!str(sp, "channel"))}>All channels</Link>
        {channels.map((c) => <Link key={c.key} href={`/ingest-tracker/failures${withParams(sp, { channel: c.key })}`} className={pill(str(sp, "channel") === c.key)}>{c.short}</Link>)}
      </div>
      {!rows.length ? <Empty>No {status} failures.</Empty> : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <p className="border-b border-line px-3 py-2 text-xs text-muted">{rows.length}{rows.length === 500 ? "+" : ""} {status} failure{rows.length === 1 ? "" : "s"}, most recent first</p>
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-b border-line">
              <tr><th className={th}>ID</th><th className={th}>Episode</th><th className={th}>Stage</th><th className={th}>Message</th><th className={th}>Seen</th><th className={th} /></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((f) => (
                <tr key={f.id}>
                  <td className={`${td} font-mono text-xs whitespace-nowrap text-muted`}>{failureCode(f.id)}</td>
                  <td className={`${td} max-w-72`}>
                    <div className="flex items-center gap-2"><ChannelTag channel={f.channel_key ? chan.get(f.channel_key) : undefined} /></div>
                    {f.episode_id
                      ? <Link href={`/ingest-tracker/episodes/${episodeCode(f.episode_id)}`} className="line-clamp-2 hover:text-accent">{f.title || episodeCode(f.episode_id)}</Link>
                      : <span className="line-clamp-2">{f.title || f.guid || "—"}</span>}
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{f.stage || "—"}</td>
                  <td className={`${td} max-w-md break-words text-muted`}>{f.message}</td>
                  <td className={`${td} text-xs whitespace-nowrap text-muted`}>
                    {when(f.last_seen_at)}{f.occurrences > 1 ? <div>{f.occurrences}×</div> : null}
                    {f.status === "resolved" && <div>Resolved by {f.resolved_by}</div>}
                  </td>
                  <td className={`${td} text-right`}>{editable && <FailureAction id={f.id} status={f.status} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
