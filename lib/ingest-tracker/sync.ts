import "server-only";
import { db } from "@/lib/db";
import { dbError } from "@/lib/api";
import { frequencyConfigured, frequencyPost } from "@/lib/frequency";
import { FREQUENCY_ACCOUNT, parseHit, parseMrss, type StudioHit } from "./shared";
import {
  applyFeedItems, applyStudioData, applyTitlesCheck, evaluateWatches, frequencyCandidates, isTrackedGuid, listChannels,
  reconcileEpisodes, trackedGuidCount,
} from "./store";

// The Ingest Tracker's background syncs, which ran on timers in the Mac mini app:
//   feeds      read each channel's MRSS feed: new episodes, feed fields, cue points        every 15 min
//   frequency  Frequency Studio: video id, status, programs, ad breaks, thumbnails        every 30 min
//   titles     "Updated in MT": the episode's title is in the Titles Tracker               every 30 min
// Studio has no timer of its own, so runDueSyncs() is called (a) after a tracker page is served, (b) by
// POST /api/ingest-tracker/sync, which any scheduler can call with the API key, and (c) by "Sync now".
// Each job claims its row in ingest_sync_jobs first, so two calls never run the same job at once.

export type Job = "feeds" | "frequency" | "titles";
export const EVERY_MIN: Record<Job, number> = { feeds: 15, frequency: 30, titles: 30 };

export type JobState = { job: Job; started_at: string | null; finished_at: string | null; ok: boolean | null; result: unknown; error: string | null };

export async function jobStates(): Promise<JobState[]> {
  const { data, error } = await db().from("ingest_sync_jobs").select("*").order("job");
  if (error) dbError(error);
  return (data ?? []) as JobState[];
}

// Claims a job when it's due (or forced) and not already running. True when this call owns the run.
// (A run that never finished, e.g. its instance stopped, counts as lost after 10 minutes: see ingest_claim_sync.)
async function claim(job: Job, force: boolean): Promise<boolean> {
  const { data, error } = await db().rpc("ingest_claim_sync", { p_job: job, p_every_min: EVERY_MIN[job], p_force: force });
  if (error) dbError(error);
  return data === true;
}

async function finish(job: Job, ok: boolean, result: unknown, error: string | null) {
  const { error: e } = await db().from("ingest_sync_jobs").update({ finished_at: new Date().toISOString(), ok, result, error }).eq("job", job);
  if (e) dbError(e);
}

async function run(job: Job, force: boolean, fn: () => Promise<unknown>) {
  if (!(await claim(job, force))) return { job, skipped: force ? "already running" : "not due" };
  try {
    const result = await fn();
    await finish(job, true, result, null);
    return { job, result };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await finish(job, false, null, message.slice(0, 500));
    return { job, error: message };
  }
}

// ── feeds ─────────────────────────────────────────────────────────────────
export async function syncFeeds(actor = "Feed sync") {
  const results = [];
  for (const c of await listChannels()) {
    if (!c.feed_url) continue;
    try {
      const res = await fetch(c.feed_url, { headers: { "User-Agent": "swerve-studio-ingest-tracker/1.0" }, signal: AbortSignal.timeout(30_000), cache: "no-store" });
      if (!res.ok) throw new Error(`Feed returned HTTP ${res.status}`);
      results.push(await applyFeedItems(c.key, parseMrss(await res.text()), actor));
    } catch (e) {
      results.push({ channel: c.key, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return results;
}

// ── frequency ─────────────────────────────────────────────────────────────
// Frequency allows 100 API calls per 5 minutes per account (Studio's Schedule pages share it): calls go out at
// least 3.1 s apart, and a run stops starting new calls after its time budget.
type SearchPage = { hits?: unknown[]; total?: number };
let lastCallAt = 0;
async function search(text: string, pageSize: number, page: number): Promise<SearchPage> {
  const wait = lastCallAt + 3100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCallAt = Date.now();
  const qs = `format=cms&sort=last_updated.DESC&page_size=${pageSize}&page_offset=${page}&image_size=144`;
  return frequencyPost<SearchPage>(`/2.1/cms/videos/search?${qs}`, { account_id: FREQUENCY_ACCOUNT, ...(text ? { search: text } : {}) }, { "X-Frequency-View": "ORIGINATION" });
}

// 1. Walk Studio's video list newest-updated first (50 a page, `pages` pages) and match tracked GUIDs.
// 2. Look up, one by one, open episodes still missing a video or a program, longest-unchecked first,
//    so programs added after ingest are noticed. Both stop at the time budget.
export async function syncFrequency({ actor = "Studio sync", pages = 6, budgetMs = 45_000 } = {}) {
  if (!frequencyConfigured()) return { skipped: "Frequency credentials aren't set (FREQUENCY_ACCOUNT_NAME, FREQUENCY_EMAIL, FREQUENCY_PASSWORD)." };
  const started = Date.now();
  const left = () => budgetMs - (Date.now() - started);
  const tracked = await trackedGuidCount();
  const seen = new Map<string, StudioHit>();
  let calls = 0, scanned = 0;
  for (let p = 0; p < pages && left() > 5_000 && seen.size < tracked; p++) {
    const res = await search("", 50, p); calls++;
    if (!Array.isArray(res?.hits)) throw new Error(`Frequency video search returned a malformed page ${p}.`);
    const hits = res.hits.map(parseHit).filter((h) => h.guid);
    scanned += res.hits.length;
    const mine = await isTrackedGuid(hits.map((h) => h.guid!));
    for (const h of hits) if (mine.has(h.guid!)) seen.set(h.guid!, h);
    if (!res.hits.length || (typeof res.total === "number" && scanned >= res.total)) break;
  }
  const notFound: string[] = [];
  const candidates = await frequencyCandidates(new Set(seen.keys()), 40);
  let checked = 0;
  for (const guid of candidates) {
    if (left() < 5_000) break;
    const res = await search(guid, 5, 0); calls++; checked++;
    if (!Array.isArray(res?.hits)) throw new Error("Frequency video search returned a malformed response.");
    const hit = res.hits.map(parseHit).find((h) => h.guid === guid);
    if (hit) seen.set(guid, hit); else notFound.push(guid);
  }
  const applied = await applyStudioData([...seen.values()], notFound, actor);
  return { ...applied, calls, videosScanned: scanned, checkedOneByOne: checked, candidatesLeft: candidates.length - checked };
}

// ── all ───────────────────────────────────────────────────────────────────
// Runs every job that's due (or the ones named, forced), then the ingest watch and the workflow reconcile.
export async function runDueSyncs({ force = [] as Job[], actor }: { force?: Job[]; actor?: string } = {}) {
  const results = [
    await run("feeds", force.includes("feeds"), () => syncFeeds(actor)),
    await run("titles", force.includes("titles"), () => applyTitlesCheck(actor ?? "Titles check")),
    await run("frequency", force.includes("frequency"), () => syncFrequency({ actor })),
  ];
  if (results.some((r) => "result" in r)) {
    const watch = await evaluateWatches();
    const auto = await reconcileEpisodes();
    return { results, watch, auto };
  }
  return { results };
}
