import type { Metadata } from "next";
import { Suspense } from "react";
import { ChannelTag, EpisodeLink, StatusBadge, WatchBadge } from "@/components/ingest-tracker/bits";
import { requireUser } from "@/lib/auth";
import { STATUSES, episodeCode } from "@/lib/ingest-tracker/shared";
import { listChannels, listEpisodes, listOperators } from "@/lib/ingest-tracker/store";

export const metadata: Metadata = { title: "Board · Ingest Tracker" };

const PER_COLUMN = 60;

// Open episodes (not backlog) by status, plus what was finished in the last 7 days.
export default function BoardPage() {
  return (
    <Suspense fallback={<div className="grid gap-3 lg:grid-cols-5">{STATUSES.map((s) => <div key={s} className="h-96 animate-pulse rounded-lg border border-line bg-surface" />)}</div>}>
      <Board />
    </Suspense>
  );
}

async function Board() {
  await requireUser();
  const [columns, channels, operators] = await Promise.all([
    Promise.all(STATUSES.map((s) => listEpisodes(s === "Done" ? { status: "Done", sinceDays: 7, pageSize: PER_COLUMN } : { status: s, backlog: "exclude", sort: "priority", pageSize: PER_COLUMN }))),
    listChannels(),
    listOperators(),
  ]);
  const chan = new Map(channels.map((c) => [c.key, c]));
  const names = new Map(operators.map((o) => [o.id, o.name]));
  return (
    <div className="grid gap-3 lg:grid-cols-5">
      {STATUSES.map((s, i) => {
        const { rows, total } = columns[i];
        return (
          <section key={s} className="flex min-h-40 flex-col rounded-lg border border-line bg-surface">
            <h2 className="flex items-center justify-between border-b border-line px-3 py-2 text-sm font-semibold">
              <StatusBadge status={s} />
              <span className="text-xs font-normal text-muted tabular-nums">{total}{s === "Done" ? " this week" : ""}</span>
            </h2>
            <ul className="flex-1 space-y-2 overflow-y-auto p-2 lg:max-h-[70vh]">
              {rows.map((e) => (
                <li key={e.id} className="rounded-md border border-line bg-background p-2 text-sm">
                  <EpisodeLink e={e}><span className="line-clamp-2 font-medium">{e.title}</span></EpisodeLink>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span className="font-mono">{episodeCode(e.id)}</span>
                    <ChannelTag channel={chan.get(e.channel_key)} />
                    {s !== "Done" && <span>{e.task_type}</span>}
                    {e.priority !== "Medium" && <span className={e.priority === "Urgent" ? "font-medium text-red-600" : ""}>{e.priority}</span>}
                    {e.assignee_id && <span>· {names.get(e.assignee_id)}</span>}
                    <WatchBadge state={e.watch_state} />
                  </div>
                </li>
              ))}
              {total > rows.length && <li className="px-1 text-xs text-muted">+{total - rows.length} more in Episodes</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
