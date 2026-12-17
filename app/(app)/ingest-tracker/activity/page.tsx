import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { when } from "@/components/ingest-tracker/bits";
import { Empty, TableSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { int, type SearchParams } from "@/lib/params";
import { episodeCode } from "@/lib/ingest-tracker/shared";
import { recentActivity } from "@/lib/ingest-tracker/store";

export const metadata: Metadata = { title: "Activity · Ingest Tracker" };

const LIMIT = 200;

export default function ActivityPage({ searchParams }: PageProps<"/ingest-tracker/activity">) {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <ActivityList searchParams={searchParams} />
    </Suspense>
  );
}

async function ActivityList({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireUser();
  const before = int(await searchParams, "before");
  const rows = await recentActivity({ limit: LIMIT, before });
  if (!rows.length) return <Empty>No activity{before ? " before this point" : " yet"}.</Empty>;
  return (
    <>
      <ul className="divide-y divide-line rounded-lg border border-line bg-surface text-sm">
        {rows.map((a) => (
          <li key={a.id} className="flex flex-wrap gap-x-3 gap-y-0.5 px-3 py-2">
            <span className="w-36 shrink-0 text-xs text-muted tabular-nums">{when(a.at)}</span>
            <span className="w-40 shrink-0 truncate text-muted">{a.actor}</span>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{a.action}</span>
              {a.episode_id && <> · <Link href={`/ingest-tracker/episodes/${episodeCode(a.episode_id)}`} className="font-mono text-xs hover:text-accent">{episodeCode(a.episode_id)}</Link></>}
              {a.details && <span className="text-muted"> — {a.details}</span>}
            </span>
          </li>
        ))}
      </ul>
      {rows.length === LIMIT && (
        <div className="mt-4 flex justify-end">
          <Link href={`/ingest-tracker/activity?before=${rows[rows.length - 1].id}`} className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-subtle">Older →</Link>
        </div>
      )}
    </>
  );
}
