import Link from "next/link";
import { episodeCode, frequencyLinks } from "@/lib/ingest-tracker/shared";
import { getEpisodeByGuid, listFailures, listOperators } from "@/lib/ingest-tracker/store";
import { Check, StatusBadge, WatchBadge, adBreakCount, when } from "./bits";

// On a title's page: the Ingest Tracker episode for this title (the pipeline uses the title's id as the feed GUID),
// if it came through the ingest pipeline. Renders nothing for other titles, and never breaks the title page.
export async function IngestTrackerPanel({ titleId }: { titleId: string }) {
  let e: Awaited<ReturnType<typeof getEpisodeByGuid>>;
  try {
    e = await getEpisodeByGuid(titleId);
  } catch (err) {
    console.error("Ingest Tracker panel:", err);
    return null;
  }
  if (!e) return null;
  const [failures, operators] = await Promise.all([listFailures({ episodeId: e.id, status: "open" }).catch(() => []), listOperators().catch(() => [])]);
  const links = frequencyLinks(e);
  const assignee = operators.find((o) => o.id === e.assignee_id)?.name;
  const item = "flex flex-col gap-0.5";
  const label = "text-xs text-muted";
  return (
    <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">Ingest <StatusBadge status={e.status} /> <WatchBadge state={e.watch_state} /></h2>
        <Link href={`/ingest-tracker/episodes/${episodeCode(e.id)}`} className="text-xs text-muted hover:text-accent">{episodeCode(e.id)} in the Ingest Tracker →</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 lg:grid-cols-7">
        <div className={item}><span className={label}>Task</span>{e.status === "Done" ? "—" : e.task_type}</div>
        <div className={item}><span className={label}>Assignee</span>{assignee ?? "—"}</div>
        <div className={item}><span className={label}>Ad breaks</span>{adBreakCount(e) || "None yet"}</div>
        <div className={item}><span className={label}>Program</span><Check on={e.program_created} label="Program created" /></div>
        <div className={item}><span className={label}>Updated in MT</span><Check on={e.updated_in_mt} label="Updated in MT" /></div>
        <div className={item}>
          <span className={label}>Frequency</span>
          {links.video ? <a href={links.video} target="_blank" rel="noreferrer" className="hover:text-accent">{e.frequency_status ?? "Video"} ↗</a> : (e.frequency_status ?? "Not found yet")}
        </div>
        <div className={item}><span className={label}>Ingested</span>{when(e.ingested_at)}</div>
      </div>
      {failures.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
          {failures.map((f) => (
            <li key={f.id} className="text-red-700 dark:text-red-400"><span className="font-medium">{f.stage || "Failure"}</span>: {f.message} <span className="text-xs text-muted">({f.occurrences}×, {when(f.last_seen_at)})</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}
