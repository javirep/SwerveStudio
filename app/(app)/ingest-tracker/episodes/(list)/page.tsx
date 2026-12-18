import type { Metadata } from "next";
import { Suspense } from "react";
import { Results } from "@/components/FilterBar";
import { Pagination } from "@/components/Pagination";
import { BulkBar } from "@/components/ingest-tracker/Forms";
import { ChannelTag, Check, EpisodeLink, StatusBadge, WatchBadge, adBreakCount, day } from "@/components/ingest-tracker/bits";
import { Empty, TableSkeleton } from "@/components/ui";
import { hasRole, requireUser } from "@/lib/auth";
import { int, str, type SearchParams } from "@/lib/params";
import { PAGE_SIZE } from "@/lib/queries";
import { ApiError } from "@/lib/api";
import { episodeCode } from "@/lib/ingest-tracker/shared";
import { listChannels, listEpisodes, listOperators, type EpisodeFilters } from "@/lib/ingest-tracker/store";

export const metadata: Metadata = { title: "Episodes · Ingest Tracker" };

export default function EpisodesPage({ searchParams }: PageProps<"/ingest-tracker/episodes">) {
  return (
    <Results>
      <Suspense fallback={<TableSkeleton />}>
        <EpisodeTable searchParams={searchParams} />
      </Suspense>
    </Results>
  );
}

async function EpisodeTable({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const page = int(sp, "page") ?? 1;
  const backlog = str(sp, "backlog");
  const f: EpisodeFilters = {
    q: str(sp, "q"), channel: str(sp, "channel"), status: str(sp, "status"), task: str(sp, "task"), assignee: str(sp, "assignee"),
    backlog: backlog === "only" || backlog === "include" || backlog === "exclude" ? backlog : undefined,
    watch: str(sp, "watch"), sinceDays: int(sp, "since_days"), page, pageSize: PAGE_SIZE,
  };
  let result;
  try {
    result = await listEpisodes(f);
  } catch (e) {
    if (e instanceof ApiError) return <Empty>{e.message}</Empty>;
    throw e;
  }
  const [channels, operators] = await Promise.all([listChannels(), listOperators()]);
  const chan = new Map(channels.map((c) => [c.key, c]));
  const names = new Map(operators.map((o) => [o.id, o.name]));
  const editable = hasRole(user, "editor");
  const { rows, total } = result;
  const th = "px-3 py-2 text-left text-xs font-medium text-muted whitespace-nowrap";
  const td = "px-3 py-2 align-middle";

  return (
    <>
      {editable && <BulkBar formId="episodes-bulk" operators={operators.map((o) => ({ id: o.id, name: o.name }))} />}
      {!rows.length ? <Empty>No episodes match these filters.</Empty> : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[1000px] text-sm">
            <thead className="border-b border-line">
              <tr>
                {editable && <th className={th}><span className="sr-only">Select</span></th>}
                <th className={th}>ID</th><th className={th}>Episode</th><th className={th}>Ch.</th><th className={th}>Ingested</th>
                <th className={th}>Status</th><th className={th}>Task</th><th className={th}>Assignee</th>
                <th className={`${th} text-center`}>Ad breaks</th><th className={`${th} text-center`}>Program</th><th className={`${th} text-center`}>In MT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((e) => (
                <tr key={e.id} className="hover:bg-subtle/50">
                  {editable && <td className={td}><input type="checkbox" name="ids" value={episodeCode(e.id)} form="episodes-bulk" aria-label={`Select ${episodeCode(e.id)}`} /></td>}
                  <td className={`${td} font-mono text-xs whitespace-nowrap text-muted`}><EpisodeLink e={e} /></td>
                  <td className={`${td} max-w-[28rem]`}>
                    <div className="flex items-center gap-2">
                      {/* eslint-disable-next-line @next/next/no-img-element -- Frequency's own small, already-sized thumbnails */}
                      {e.frequency_thumb_url && <img src={e.frequency_thumb_url} alt="" width={48} height={27} className="h-[27px] w-12 shrink-0 rounded object-cover" loading="lazy" />}
                      <div className="min-w-0">
                        <EpisodeLink e={e}><span className="line-clamp-1 font-medium">{e.title}</span></EpisodeLink>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
                          {e.series && <span className="line-clamp-1">{e.series}</span>}
                          <WatchBadge state={e.watch_state} />
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className={td}><ChannelTag channel={chan.get(e.channel_key)} /></td>
                  <td className={`${td} whitespace-nowrap tabular-nums text-muted`}>{day(e.ingested_at)}</td>
                  <td className={td}><StatusBadge status={e.status} /></td>
                  <td className={`${td} whitespace-nowrap text-muted`}>{e.status === "Done" ? "—" : e.task_type}</td>
                  <td className={`${td} whitespace-nowrap`}>{e.assignee_id ? names.get(e.assignee_id) ?? "—" : <span className="text-muted">—</span>}</td>
                  <td className={`${td} text-center tabular-nums`}>{adBreakCount(e) || <span className="text-muted">0</span>}</td>
                  <td className={`${td} text-center`}><Check on={e.program_created} label="Program created" /></td>
                  <td className={`${td} text-center`}><Check on={e.updated_in_mt} label="Updated in MT" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination basePath="/ingest-tracker/episodes" sp={sp} page={page} total={total} />
    </>
  );
}
