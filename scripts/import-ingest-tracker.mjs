// One-time move of the Ingest Tracker's data from the Mac mini app into Swerve Studio (tables ingest_*).
//
// 1. On the Mac mini, export the tracker (read-only):
//      curl -s http://127.0.0.1:4321/api/state > tracker-state.json
//      curl -s "http://127.0.0.1:4321/api/activity?limit=1000" > tracker-activity.json
// 2. Here, with the target project's SUPABASE_URL / SUPABASE_SECRET_KEY in .env:
//      node --env-file=.env scripts/import-ingest-tracker.mjs --project <ref> tracker-state.json [tracker-activity.json]
//    --project must name the Supabase project ref in SUPABASE_URL (a guard against importing into the wrong one).
// 3. Run the two setval statements it prints (SQL editor or `supabase db query`), so new rows number after the imported ones.
//
// Safe to run again: episodes and failures are upserted by their tracker ids (ING-0042 → 42, FAIL-0007 → 7).
// Activity is only imported into an empty activity table. Assignees are matched to Studio users by name or email;
// unmatched ones are listed and left unassigned. Not imported: the per-day mock schedules (Studio's Schedule replaces
// them) and each episode's description/keywords (the tracker's export leaves them out; the next feed sync refills them).

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const args = process.argv.slice(2);
const projectAt = args.indexOf("--project");
const project = projectAt >= 0 ? args.splice(projectAt, 2)[1] : null;
const [statePath, activityPath] = args;
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SECRET_KEY;
if (!statePath || !url || !key) {
  console.error("Usage: node --env-file=.env scripts/import-ingest-tracker.mjs --project <ref> tracker-state.json [tracker-activity.json]");
  process.exit(1);
}
const ref = new URL(url).hostname.split(".")[0];
if (project !== ref) {
  console.error(`Refusing: SUPABASE_URL is project "${ref}", but --project is "${project ?? "(missing)"}".`);
  process.exit(1);
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const state = JSON.parse(readFileSync(statePath, "utf8"));
const activity = activityPath ? JSON.parse(readFileSync(activityPath, "utf8")) : [];
const num = (id, prefix) => Number(String(id).replace(prefix, ""));
const orNull = (v) => (v === undefined || v === null || v === "" ? null : v);
const chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const must = ({ error }, what) => {
  if (error) { console.error(`${what}: ${error.message}`); process.exit(1); }
};

// Channels the tracker knows must exist here (the migration seeds swerve, meidas, huberman, combat).
const { data: channels, error: chErr } = await db.from("ingest_channels").select("key");
must({ error: chErr }, "channels");
const known = new Set(channels.map((c) => c.key));
const missing = state.channels.map((c) => c.id).filter((k) => !known.has(k));
if (missing.length) { console.error(`Channels missing in Studio: ${missing.join(", ")}. Add them to ingest_channels first.`); process.exit(1); }

// Assignees → Studio users.
const { data: users, error: uErr } = await db.from("users").select("id, email, full_name").eq("is_active", true);
must({ error: uErr }, "users");
const userFor = (name) => {
  if (!name) return null;
  const n = name.toLowerCase();
  const u = users.find((x) => (x.full_name ?? "").toLowerCase() === n || x.email.toLowerCase() === n)
    ?? users.find((x) => (x.full_name ?? "").toLowerCase().startsWith(n) || x.email.toLowerCase().startsWith(`${n}@`) || x.email.toLowerCase().startsWith(`${n}.`));
  return u?.id ?? null;
};
const unmatched = new Map();

const episodes = state.ingests.map((i) => {
  const assignee = userFor(i.assignee);
  if (i.assignee && !assignee) unmatched.set(i.assignee, (unmatched.get(i.assignee) ?? 0) + 1);
  const w = i.ingestWatch ?? {};
  return {
    id: num(i.id, "ING-"), guid: orNull(i.guid), channel_key: i.channelId, source: i.source || "manual",
    title: i.title || "(untitled)", series: orNull(i.series), season: orNull(i.season), episode: orNull(i.episode),
    duration_min: i.durationMin ?? null, cuepoints: Array.isArray(i.cuepoints) ? i.cuepoints : [],
    description: orNull(i.description), category: orNull(i.category), keywords: orNull(i.keywords), rating: orNull(i.rating),
    asset_name: orNull(i.assetName), youtube_url: orNull(i.youtubeUrl), pub_date: orNull(i.pubDate),
    feed_modified_at: orNull(i.feedModifiedAt), media_expires_at: orNull(i.mediaExpiresAt),
    first_seen_at: orNull(i.firstSeenAt), last_seen_at: orNull(i.lastSeenAt),
    ingested_at: i.ingestedAt || i.createdAt, status: i.status, priority: i.priority, task_type: i.taskType,
    assignee_id: assignee, requestor: orNull(i.requestor), due_date: orNull(i.dueDate),
    program_created: !!i.programCreated, program_id: orNull(i.programId), updated_in_mt: !!i.updatedInMT,
    mt_opt_out: !!i.masterTrackerOptOut, auto_complete_opt_out: !!i.autoCompleteOptOut,
    auto_completed_at: orNull(i.autoCompletedAt), auto_reason: orNull(i.autoReason),
    notes: orNull(i.notes), operator_notes: orNull(i.operatorNotes), tags: Array.isArray(i.tags) ? i.tags : [],
    frequency_video_id: orNull(i.frequencyVideoId), frequency_status: orNull(i.frequencyStatus),
    frequency_programs: i.frequencyPrograms ?? null, frequency_ad_breaks: i.frequencyAdBreaks ?? null,
    frequency_available_at: orNull(i.frequencyAvailableAt), frequency_thumb_url: orNull(i.frequencyThumbUrl),
    frequency_image_url: orNull(i.frequencyImageUrl), frequency_checked_at: orNull(i.frequencyCheckedAt),
    watch_state: w.state || "ok", watch_since: orNull(w.since),
    created_at: i.createdAt, updated_at: i.updatedAt || i.createdAt, updated_by: "Import from the Mac mini tracker",
  };
});
const episodeIds = new Set(episodes.map((e) => e.id));

const failures = state.failures.map((f) => ({
  id: num(f.id, "FAIL-"), channel_key: orNull(f.channel), title: orNull(f.title), guid: orNull(f.guid), stage: f.stage || "",
  message: String(f.message).slice(0, 2000), source: f.source || "automation", status: f.status,
  resolved_at: orNull(f.resolvedAt), resolved_by: orNull(f.resolvedBy), occurrences: f.occurrences || 1,
  last_seen_at: f.lastSeenAt || f.updatedAt || f.createdAt,
  episode_id: f.ingestId && episodeIds.has(num(f.ingestId, "ING-")) ? num(f.ingestId, "ING-") : null,
  created_at: f.createdAt, updated_at: f.updatedAt || f.createdAt,
}));

for (const part of chunks(episodes, 500)) must(await db.from("ingest_episodes").upsert(part, { onConflict: "id" }), "episodes");
console.log(`Episodes: ${episodes.length} upserted.`);
for (const part of chunks(failures, 500)) must(await db.from("ingest_failures").upsert(part, { onConflict: "id" }), "failures");
console.log(`Failures: ${failures.length} upserted (${failures.filter((f) => f.status === "open").length} open).`);

const { count } = await db.from("ingest_activity").select("id", { count: "exact", head: true });
if (activity.length && !count) {
  const rows = activity.slice().reverse().map((a) => ({
    at: a.ts, actor: a.actor || "User", action: a.action,
    episode_id: a.ingestId && episodeIds.has(num(a.ingestId, "ING-")) ? num(a.ingestId, "ING-") : null, details: a.details || "",
  }));
  for (const part of chunks(rows, 500)) must(await db.from("ingest_activity").insert(part), "activity");
  console.log(`Activity: ${rows.length} entries imported.`);
} else if (activity.length) console.log(`Activity: skipped (the table already has ${count} entries).`);

const slots = Object.values(state.schedules ?? {}).flatMap((days) => Object.values(days).flat()).length;
if (slots) console.log(`Not imported: ${slots} mock schedule slot(s).`);
if (unmatched.size) console.log(`Left unassigned (no Studio user with that name): ${[...unmatched].map(([n, c]) => `${n} (${c})`).join(", ")}`);

console.log("\nNow run, so new episodes and failures number after the imported ones:");
console.log("  select setval(pg_get_serial_sequence('public.ingest_episodes', 'id'), (select max(id) from public.ingest_episodes));");
console.log("  select setval(pg_get_serial_sequence('public.ingest_failures', 'id'), (select max(id) from public.ingest_failures));");
