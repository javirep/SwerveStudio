import "server-only";
import { ApiError, dbError } from "@/lib/api";
import { db } from "@/lib/db";
import { isUuid } from "@/lib/params";
import {
  BACKLOG_DAYS, PRIORITIES, STATUSES, TASK_TYPES, episodeCode, evaluateWatch, failureCode, feedColumns, hasAdBreaks,
  isBacklog, parseEpisodeRef, parseFailureRef, parseFrequencyVideoId, reconcile, type FeedItem, type StudioHit,
} from "./shared";

// The Ingest Tracker's data: episodes, failures, activity and channels in Supabase (tables ingest_*).
// Pages, server actions, the API and the background syncs all go through here.

// ── Types ─────────────────────────────────────────────────────────────────
export type Channel = {
  key: string; channel_id: string | null; name: string; short: string; color: string; feed_url: string | null;
  position: number; last_sync_at: string | null; last_sync_count: number | null;
};

export type Episode = {
  id: number; guid: string | null; channel_key: string; source: string;
  title: string; series: string | null; season: string | null; episode: string | null; duration_min: number | null;
  cuepoints: number[]; description: string | null; category: string | null; keywords: string | null; rating: string | null;
  asset_name: string | null; youtube_url: string | null; pub_date: string | null; feed_modified_at: string | null;
  media_expires_at: string | null; first_seen_at: string | null; last_seen_at: string | null;
  ingested_at: string; status: string; priority: string; task_type: string; assignee_id: string | null;
  requestor: string | null; due_date: string | null; program_created: boolean; program_id: string | null;
  updated_in_mt: boolean; mt_opt_out: boolean; auto_complete_opt_out: boolean; auto_completed_at: string | null;
  auto_reason: string | null; notes: string | null; operator_notes: string | null; tags: string[];
  frequency_video_id: string | null; frequency_status: string | null; frequency_programs: number | null;
  frequency_ad_breaks: number | null; frequency_available_at: string | null; frequency_thumb_url: string | null;
  frequency_image_url: string | null; frequency_checked_at: string | null;
  watch_state: string; watch_since: string | null; created_at: string; updated_at: string; updated_by: string | null;
};

export type Failure = {
  id: number; channel_key: string | null; title: string | null; guid: string | null; stage: string; message: string;
  source: string; status: "open" | "resolved"; resolved_at: string | null; resolved_by: string | null; occurrences: number;
  last_seen_at: string; episode_id: number | null; created_at: string; updated_at: string;
};

export type Activity = { id: number; at: string; actor: string; action: string; episode_id: number | null; details: string };
export type Operator = { id: string; name: string; email: string; role: string };

// List columns: everything but the long feed text.
const LIST_COLUMNS =
  "id, guid, channel_key, source, title, series, season, episode, duration_min, cuepoints, asset_name, pub_date, ingested_at, " +
  "status, priority, task_type, assignee_id, due_date, program_created, program_id, updated_in_mt, auto_completed_at, auto_reason, " +
  "tags, frequency_video_id, frequency_status, frequency_programs, frequency_ad_breaks, frequency_thumb_url, frequency_checked_at, " +
  "watch_state, watch_since, updated_at";
export type EpisodeRow = Pick<Episode,
  "id" | "guid" | "channel_key" | "source" | "title" | "series" | "season" | "episode" | "duration_min" | "cuepoints" | "asset_name" |
  "pub_date" | "ingested_at" | "status" | "priority" | "task_type" | "assignee_id" | "due_date" | "program_created" | "program_id" |
  "updated_in_mt" | "auto_completed_at" | "auto_reason" | "tags" | "frequency_video_id" | "frequency_status" | "frequency_programs" |
  "frequency_ad_breaks" | "frequency_thumb_url" | "frequency_checked_at" | "watch_state" | "watch_since" | "updated_at">;

// The columns the workflow and watch rules read.
const RULE_COLUMNS =
  "id, status, task_type, cuepoints, frequency_ad_breaks, frequency_programs, program_created, updated_in_mt, auto_complete_opt_out, " +
  "ingested_at, source, frequency_video_id, first_seen_at, pub_date, media_expires_at, watch_state, watch_since";
type RuleRow = Pick<Episode,
  "id" | "status" | "task_type" | "cuepoints" | "frequency_ad_breaks" | "frequency_programs" | "program_created" | "updated_in_mt" |
  "auto_complete_opt_out" | "ingested_at" | "source" | "frequency_video_id" | "first_seen_at" | "pub_date" | "media_expires_at" |
  "watch_state" | "watch_since">;

// PostgREST returns at most 1,000 rows per request; read everything in pages.
async function selectAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error) dbError(error);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

// Runs fn over items, `limit` at a time (row-by-row updates would otherwise go one round trip at a time).
async function pool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  }));
}

const chunks = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

// ── Activity ──────────────────────────────────────────────────────────────
type NewActivity = { actor: string; action: string; episode_id?: number | null; details?: string };
export async function logActivity(rows: NewActivity | NewActivity[]) {
  const list = [rows].flat().map((r) => ({ actor: r.actor.slice(0, 80), action: r.action, episode_id: r.episode_id ?? null, details: r.details ?? "" }));
  if (!list.length) return;
  for (const part of chunks(list, 500)) {
    const { error } = await db().from("ingest_activity").insert(part);
    if (error) dbError(error);
  }
}

export async function recentActivity({ limit = 100, episodeId, before }: { limit?: number; episodeId?: number; before?: number } = {}): Promise<Activity[]> {
  let q = db().from("ingest_activity").select("id, at, actor, action, episode_id, details").order("id", { ascending: false }).limit(Math.min(Math.max(limit, 1), 500));
  if (episodeId) q = q.eq("episode_id", episodeId);
  if (before) q = q.lt("id", before);
  const { data, error } = await q;
  if (error) dbError(error);
  return (data ?? []) as Activity[];
}

// ── Channels & operators ──────────────────────────────────────────────────
export async function listChannels(): Promise<Channel[]> {
  const { data, error } = await db().from("ingest_channels")
    .select("key, channel_id, name, short, color, feed_url, position, last_sync_at, last_sync_count").order("position");
  if (error) dbError(error);
  return (data ?? []) as Channel[];
}

export async function resolveChannel(ref: unknown): Promise<Channel> {
  const r = String(ref ?? "").trim().toLowerCase();
  const channels = await listChannels();
  const c = channels.find((ch) => ch.key === r || ch.name.toLowerCase() === r || ch.short.toLowerCase() === r)
    ?? (r ? channels.find((ch) => ch.name.toLowerCase().includes(r) || ch.key.includes(r)) : undefined);
  if (!c) throw new ApiError(400, `Unknown channel "${ref}". Channels: ${channels.map((ch) => ch.key).join(", ")}.`);
  return c;
}

export async function updateChannel(key: string, patch: { name?: string; short?: string; color?: string; feed_url?: string | null }, actor: string) {
  const clean: Record<string, unknown> = {};
  if (patch.name !== undefined) clean.name = String(patch.name).trim();
  if (patch.short !== undefined) clean.short = String(patch.short).trim();
  if (patch.color !== undefined) clean.color = String(patch.color).trim();
  if (patch.feed_url !== undefined) clean.feed_url = patch.feed_url ? String(patch.feed_url).trim() : null;
  const { data, error } = await db().from("ingest_channels").update(clean).eq("key", key).select("key, name").maybeSingle();
  if (error) dbError(error);
  if (!data) throw new ApiError(404, "No channel with this key.");
  await logActivity({ actor, action: "updated channel", details: data.name });
}

// Operators are Studio users who can edit (editor or admin) and are active.
export async function listOperators(): Promise<Operator[]> {
  const { data, error } = await db().from("users").select("id, email, full_name, role").eq("is_active", true).in("role", ["editor", "admin"]).order("full_name");
  if (error) dbError(error);
  return (data ?? []).map((u) => ({ id: u.id, email: u.email, role: u.role, name: u.full_name || u.email.split("@")[0] }));
}

// A user id, a name ("Duline", "dul") or an email. null/""/"unassigned" clears the assignee.
async function resolveOperator(ref: unknown): Promise<string | null> {
  if (ref === null || ref === undefined || ref === "" || String(ref).toLowerCase() === "unassigned") return null;
  const r = String(ref).trim().toLowerCase();
  const ops = await listOperators();
  const op = ops.find((o) => o.id === r || o.email === r || o.name.toLowerCase() === r) ?? ops.find((o) => o.name.toLowerCase().startsWith(r));
  if (!op) throw new ApiError(400, `Unknown operator "${ref}". Operators are Studio users with the editor role: ${ops.map((o) => o.name).join(", ") || "none"}.`);
  return op.id;
}

// ── Episodes: reading ─────────────────────────────────────────────────────
export type EpisodeFilters = {
  channel?: string; status?: string; assignee?: string; priority?: string; q?: string; guid?: string;
  backlog?: "include" | "exclude" | "only"; programCreated?: boolean; hasAdBreaks?: boolean; watch?: string; task?: string;
  sinceDays?: number; sort?: "newest" | "oldest" | "priority" | "due"; page?: number; pageSize?: number;
};

export async function listEpisodes(f: EpisodeFilters = {}): Promise<{ rows: EpisodeRow[]; total: number }> {
  const pageSize = Math.min(Math.max(f.pageSize ?? 50, 1), 500);
  const page = Math.max(f.page ?? 1, 1);
  const cutoff = new Date(Date.now() - BACKLOG_DAYS * 86_400_000).toISOString();
  let q = db().from("ingest_episodes").select(LIST_COLUMNS, { count: "exact" });

  const status = f.status?.trim();
  const open = status?.toLowerCase() === "open";
  if (status && !open) {
    const list = status.split(",").map((s) => pick(STATUSES, s, "status"));
    q = q.in("status", list);
  } else if (open) q = q.neq("status", "Done");
  // Open views hide backlog unless asked; "all" views include it.
  const backlog = f.backlog ?? (open || (status && !status.split(",").some((s) => s.trim().toLowerCase() === "done")) ? "exclude" : "include");
  if (backlog === "exclude") q = q.or(`status.eq.Done,ingested_at.gte.${cutoff}`);
  else if (backlog === "only") q = q.neq("status", "Done").lt("ingested_at", cutoff);

  if (f.channel) q = q.eq("channel_key", (await resolveChannel(f.channel)).key);
  if (f.priority) q = q.eq("priority", pick(PRIORITIES, f.priority, "priority"));
  if (f.task) q = q.eq("task_type", pick(TASK_TYPES, f.task, "task"));
  if (f.assignee) {
    const a = await resolveOperator(f.assignee);
    q = a ? q.eq("assignee_id", a) : q.is("assignee_id", null);
  }
  if (f.programCreated !== undefined) q = q.eq("program_created", f.programCreated);
  if (f.hasAdBreaks === true) q = q.or("cuepoints.neq.{},frequency_ad_breaks.gt.0");
  if (f.hasAdBreaks === false) q = q.eq("cuepoints", "{}").or("frequency_ad_breaks.is.null,frequency_ad_breaks.eq.0");
  if (f.watch) q = f.watch.toLowerCase() === "any" ? q.neq("watch_state", "ok") : q.eq("watch_state", f.watch.toLowerCase());
  if (f.guid) q = q.eq("guid", f.guid);
  if (f.sinceDays) q = q.gte("ingested_at", new Date(Date.now() - f.sinceDays * 86_400_000).toISOString());
  const text = f.q?.replace(/[,()"\\%*]/g, " ").trim();
  if (text) {
    const id = parseEpisodeRef(text);
    const like = `%${text}%`;
    const cols = ["title", "series", "asset_name", "guid", "frequency_video_id", "notes", "operator_notes"].map((c) => `${c}.ilike.${like}`);
    q = q.or([...cols, ...(id ? [`id.eq.${id}`] : [])].join(","));
  }

  const sort = f.sort ?? "newest";
  if (sort === "oldest") q = q.order("ingested_at", { ascending: true });
  else if (sort === "due") q = q.order("due_date", { ascending: true, nullsFirst: false }).order("ingested_at", { ascending: false });
  else if (sort === "priority") q = q.order("priority_rank").order("ingested_at", { ascending: false });
  else q = q.order("ingested_at", { ascending: false });
  q = q.order("id", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1);

  const { data, error, count } = await q;
  if (error) dbError(error);
  return { rows: (data ?? []) as unknown as EpisodeRow[], total: count ?? 0 };
}

export async function getEpisode(ref: unknown): Promise<Episode | null> {
  const id = parseEpisodeRef(ref);
  if (!id) return null;
  const { data, error } = await db().from("ingest_episodes").select("*").eq("id", id).maybeSingle();
  if (error) dbError(error);
  return data as Episode | null;
}

export async function getEpisodeByGuid(guid: string): Promise<Episode | null> {
  const { data, error } = await db().from("ingest_episodes").select("*").ilike("guid", guid.replace(/[%_\\]/g, "\\$&")).limit(1);
  if (error) dbError(error);
  return ((data ?? [])[0] as Episode | undefined) ?? null;
}

// The title in the Titles Tracker with this episode's GUID (the pipeline uses the title's id as the feed GUID).
export async function studioTitleFor(guid: string | null): Promise<{ id: string; title: string; archived: boolean } | null> {
  const id = guid?.toLowerCase();
  if (!isUuid(id)) return null;
  const { data: t } = await db().from("titles").select("id, title").eq("id", id).is("deleted_at", null).maybeSingle();
  if (t) return { id: t.id, title: t.title, archived: false };
  const { data: a } = await db().from("archived_titles").select("id, title").eq("id", id).maybeSingle();
  return a ? { id: a.id, title: a.title, archived: true } : null;
}

// ── Episodes: changing ────────────────────────────────────────────────────
function pick<T extends string>(list: readonly T[], value: unknown, label: string): T {
  const v = String(value ?? "").toLowerCase().trim();
  const hit = list.find((x) => x.toLowerCase() === v) ?? (v ? list.find((x) => x.toLowerCase().startsWith(v)) : undefined);
  if (!hit) throw new ApiError(400, `Invalid ${label} "${value}". Use one of: ${list.join(", ")}.`);
  return hit;
}

const bool = (v: unknown) => v === true || v === "true" || v === 1 || v === "1" || v === "on";

// Fields people (and the API) may change. Feed and Frequency fields belong to the syncs.
export const EDITABLE = [
  "title", "channel", "youtube_url", "ingested_at", "duration_min", "priority", "status", "task_type", "assignee", "requestor",
  "due_date", "program_created", "program_id", "updated_in_mt", "notes", "operator_notes", "tags", "series", "season", "episode",
  "frequency_video_id",
] as const;

async function cleanPatch(patch: Record<string, unknown>): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  const unknown = Object.keys(patch).filter((k) => !(EDITABLE as readonly string[]).includes(k) && k !== "assignee_id" && k !== "channel_key");
  if (unknown.length) throw new ApiError(400, `Unknown or read-only field${unknown.length === 1 ? "" : "s"}: ${unknown.join(", ")}.`);
  for (const [k, v] of Object.entries(patch)) {
    switch (k) {
      case "channel": case "channel_key": out.channel_key = (await resolveChannel(v)).key; break;
      case "assignee": case "assignee_id": out.assignee_id = await resolveOperator(v); break;
      case "priority": out.priority = pick(PRIORITIES, v, "priority"); break;
      case "status": out.status = pick(STATUSES, v, "status"); break;
      case "task_type": out.task_type = pick(TASK_TYPES, v, "task type"); break;
      case "program_created": case "updated_in_mt": out[k] = bool(v); break;
      case "duration_min": {
        if (v === "" || v === null) { out[k] = null; break; }
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0) throw new ApiError(400, "duration_min must be a number of minutes.");
        out[k] = n; break;
      }
      case "due_date": {
        const s = v ? String(v).slice(0, 10) : null;
        if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new ApiError(400, "due_date must be YYYY-MM-DD.");
        out[k] = s; break;
      }
      case "ingested_at": {
        const t = Date.parse(String(v));
        if (!Number.isFinite(t)) throw new ApiError(400, "ingested_at must be a date.");
        out[k] = new Date(t).toISOString(); break;
      }
      case "frequency_video_id": {
        const id = parseFrequencyVideoId(v);
        if (id === null) throw new ApiError(400, `"${v}" is not a Frequency video id or Studio video link.`);
        out[k] = id || null; break;
      }
      case "tags": out[k] = (Array.isArray(v) ? v.map(String) : String(v ?? "").split(",")).map((t) => t.trim()).filter(Boolean); break;
      case "title": {
        const t = String(v ?? "").trim();
        if (!t) throw new ApiError(400, "title can't be empty.");
        out[k] = t; break;
      }
      default: out[k] = v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim();
    }
  }
  return out;
}

const fmt = (v: unknown) => {
  if (v === null || v === undefined || v === "") return "∅";
  if (Array.isArray(v)) return v.join(",") || "∅";
  const s = String(v);
  return s.length > 40 ? `${s.slice(0, 40)}…` : s;
};
function describeChange(before: Record<string, unknown>, patch: Record<string, unknown>, names: Map<string, string>) {
  const show = (k: string, v: unknown) => (k === "assignee_id" ? (v ? names.get(String(v)) ?? "someone" : "∅") : fmt(v));
  return Object.entries(patch)
    .filter(([k, v]) => JSON.stringify(before[k] ?? null) !== JSON.stringify(v ?? null))
    .map(([k, v]) => `${(k === "assignee_id" ? "assignee" : k)}: ${show(k, before[k])} → ${show(k, v)}`)
    .join("; ");
}

const RULE_FIELDS = ["program_created", "program_id", "updated_in_mt", "status", "task_type"];

// Change one or more episodes the same way. Returns the updated rows.
export async function updateEpisodes(refs: unknown[], patch: Record<string, unknown>, actor: string): Promise<Episode[]> {
  const ids = [...new Set(refs.map((r) => parseEpisodeRef(r)))];
  if (!ids.length || ids.some((i) => !i)) throw new ApiError(400, "Give episode ids like ING-0042.");
  const clean = await cleanPatch(patch);
  if (!Object.keys(clean).length) throw new ApiError(400, "Nothing to change.");
  if (clean.program_id && clean.program_created === undefined) clean.program_created = true;

  const { data: before, error } = await db().from("ingest_episodes").select("*").in("id", ids as number[]);
  if (error) dbError(error);
  if ((before ?? []).length !== ids.length) {
    const found = new Set((before ?? []).map((b) => b.id));
    throw new ApiError(404, `No episode ${ids.filter((i) => !found.has(i)).map((i) => episodeCode(i!)).join(", ")}.`);
  }
  const names = new Map((await listOperators()).map((o) => [o.id, o.name]));
  const now = new Date().toISOString();
  const out: Episode[] = [];
  const log: NewActivity[] = [];
  for (const b of before as Episode[]) {
    const row: Record<string, unknown> = { ...clean, updated_by: actor };
    // Reopening an auto-completed episode keeps the auto-reconcile from closing it again.
    if (b.status === "Done" && clean.status && clean.status !== "Done" && b.auto_completed_at) row.auto_complete_opt_out = true;
    // Unticking "updated in MT" keeps the titles check from ticking it again; ticking it clears that.
    if (clean.updated_in_mt === false && b.updated_in_mt) row.mt_opt_out = true;
    else if (clean.updated_in_mt === true) row.mt_opt_out = false;
    const change = describeChange(b as unknown as Record<string, unknown>, clean, names);
    const { data, error: e } = await db().from("ingest_episodes").update(row).eq("id", b.id).select("*").single();
    if (e) dbError(e);
    out.push(data as Episode);
    if (change) log.push({ actor, action: "updated", episode_id: b.id, details: change });
  }
  await logActivity(log);
  if (RULE_FIELDS.some((k) => k in clean)) await reconcileEpisodes(ids as number[], now);
  return out;
}

export type NewEpisode = Record<string, unknown> & { title?: unknown; guid?: unknown; channel?: unknown; source?: unknown };

const youtubeId = (url: unknown) => String(url ?? "").match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/)?.[1] ?? null;

// Add episodes by hand or from automation. A GUID (or YouTube video) already tracked is skipped, not duplicated.
export async function addEpisodes(items: NewEpisode[], actor: string) {
  const created: Episode[] = [];
  const skipped: { title: string; reason: string; id?: string }[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") throw new ApiError(400, "Each episode must be an object.");
    const { guid, source, ...rest } = raw;
    if (!String(rest.title ?? "").trim()) throw new ApiError(400, "Each episode needs a title.");
    if (!rest.channel && !rest.channel_key) throw new ApiError(400, `"${rest.title}" needs a channel.`);
    const g = guid ? String(guid).trim() : null;
    if (g) {
      const dupe = await getEpisodeByGuid(g);
      if (dupe) { skipped.push({ title: String(rest.title), reason: "guid already tracked", id: episodeCode(dupe.id) }); continue; }
    }
    const yt = youtubeId(rest.youtube_url);
    if (yt) {
      const { data } = await db().from("ingest_episodes").select("id").ilike("youtube_url", `%${yt}%`).limit(1);
      if (data?.length) { skipped.push({ title: String(rest.title), reason: "duplicate YouTube video", id: episodeCode(data[0].id) }); continue; }
    }
    const clean = await cleanPatch(rest);
    if (clean.program_id && clean.program_created === undefined) clean.program_created = true;
    const now = new Date().toISOString();
    const { data, error } = await db().from("ingest_episodes")
      .insert({ ...clean, guid: g, source: source ? String(source).slice(0, 40) : "manual", ingested_at: clean.ingested_at ?? now, updated_by: actor })
      .select("*").single();
    if (error) dbError(error);
    created.push(data as Episode);
    await logActivity({ actor, action: "created", episode_id: data.id, details: `${data.title} (${data.channel_key})` });
  }
  if (created.length) await reconcileEpisodes(created.map((c) => c.id));
  return { created, skipped };
}

export async function deleteEpisode(ref: unknown, actor: string) {
  const e = await getEpisode(ref);
  if (!e) throw new ApiError(404, "No episode with this id.");
  const { error } = await db().from("ingest_episodes").delete().eq("id", e.id);
  if (error) dbError(error);
  await logActivity({ actor, action: "deleted", details: `${episodeCode(e.id)} ${e.title}` });
  return { deleted: episodeCode(e.id) };
}

// ── Rules: reconcile and ingest watch ─────────────────────────────────────
// Moves tasks along and closes finished episodes. ids: only these episodes; omitted: every candidate.
export async function reconcileEpisodes(ids?: number[], now = new Date().toISOString()) {
  const rows = await selectAll<RuleRow>((from, to) => {
    let q = db().from("ingest_episodes").select(RULE_COLUMNS)
      .in("status", ["New", "In Progress"]).in("task_type", ["Ad Breaks", "Program Setup", "Update Master Tracker"]).eq("auto_complete_opt_out", false);
    if (ids) q = q.in("id", ids);
    return q.order("id").range(from, to);
  });
  const byTask = new Map<string, number[]>();
  const done: { id: number; change: Record<string, unknown> }[] = [];
  for (const r of rows) {
    const c = reconcile(r, now);
    if (!c) continue;
    if ("task_type" in c) byTask.set(c.task_type, [...(byTask.get(c.task_type) ?? []), r.id]);
    else done.push({ id: r.id, change: c });
  }
  for (const [task, list] of byTask)
    for (const part of chunks(list, 200)) {
      const { error } = await db().from("ingest_episodes").update({ task_type: task, updated_by: "Auto" }).in("id", part);
      if (error) dbError(error);
    }
  await pool(done, 10, async (d) => {
    const { error } = await db().from("ingest_episodes").update({ ...d.change, updated_by: "Auto" }).eq("id", d.id);
    if (error) dbError(error);
  });
  const taskUpdated = [...byTask.values()].reduce((n, l) => n + l.length, 0);
  if (done.length || taskUpdated) await logActivity({ actor: "Auto", action: "auto reconcile", details: `Auto: ${done.length} done, ${taskUpdated} task updated` });
  return { done: done.length, taskUpdated };
}

// Re-evaluates the ingest watch on feed episodes Frequency hasn't picked up (and on any still flagged).
export async function evaluateWatches(nowMs = Date.now()) {
  const rows = await selectAll<RuleRow>((from, to) =>
    db().from("ingest_episodes").select(RULE_COLUMNS).or("frequency_video_id.is.null,watch_state.neq.ok").order("id").range(from, to));
  const log: NewActivity[] = [];
  const updates: { id: number; row: Record<string, unknown> }[] = [];
  let changed = 0;
  for (const r of rows) {
    const w = evaluateWatch(r, nowMs);
    if (!w) continue;
    updates.push({ id: r.id, row: { watch_state: w.watch_state, watch_since: w.watch_since } });
    changed++;
    log.push(w.watch_state === "ok"
      ? { actor: "Ingest watch", action: "MRSS ingest cleared", episode_id: r.id, details: "Frequency Studio video ID found or item became ineligible" }
      : { actor: "Ingest watch", action: `MRSS ingest ${w.watch_state}`, episode_id: r.id, details: `No Frequency Studio video ID after ${w.ageHours}h${w.watch_state === "final" ? "; media link expires within 48h" : ""}` });
  }
  await pool(updates, 10, async ({ id, row }) => {
    const { error } = await db().from("ingest_episodes").update(row).eq("id", id);
    if (error) dbError(error);
  });
  await logActivity(log);
  return { changed };
}

// ── Syncs write through these ─────────────────────────────────────────────
// Merge one channel's MRSS items: new GUIDs become episodes; known ones get their feed fields refreshed.
// Workflow fields are never touched here.
export async function applyFeedItems(channelKey: string, items: FeedItem[], actor: string) {
  const now = new Date().toISOString();
  const guids = [...new Set(items.map((i) => i.guid))];
  const existing = new Map<string, Episode>();
  for (const part of chunks(guids, 200)) {
    const { data, error } = await db().from("ingest_episodes").select("*").in("guid", part);
    if (error) dbError(error);
    for (const e of (data ?? []) as Episode[]) existing.set(e.guid!, e);
  }
  const inserts: Record<string, unknown>[] = [];
  const unchanged: number[] = [];
  const rowUpdates: { id: number; row: Record<string, unknown> }[] = [];
  const log: NewActivity[] = [];
  let updated = 0;
  for (const it of items) {
    const cols = feedColumns(it);
    const e = existing.get(it.guid);
    if (!e) {
      if (inserts.some((x) => x.guid === it.guid)) continue;
      inserts.push({
        ...cols, guid: it.guid, channel_key: channelKey, source: "feed", ingested_at: it.pubDate ?? now,
        task_type: cols.cuepoints.length ? "Program Setup" : "Ad Breaks",
        youtube_url: it.youtubeId ? `https://www.youtube.com/watch?v=${it.youtubeId}` : null,
        first_seen_at: now, last_seen_at: now, updated_by: actor,
      });
      continue;
    }
    const changed = (Object.keys(cols) as (keyof typeof cols)[]).some((k) => JSON.stringify(normalize(e[k as keyof Episode])) !== JSON.stringify(normalize(cols[k])));
    const needsYoutube = !e.youtube_url && !!it.youtubeId;
    if (!changed && !needsYoutube && e.source === "feed") { unchanged.push(e.id); continue; }
    const row: Record<string, unknown> = { last_seen_at: now, source: "feed" };
    if (changed) Object.assign(row, cols, { updated_by: actor });
    if (needsYoutube) row.youtube_url = `https://www.youtube.com/watch?v=${it.youtubeId}`;
    rowUpdates.push({ id: e.id, row });
    if (changed) updated++;
    if (!hasAdBreaks(e) && cols.cuepoints.length)
      log.push({ actor, action: "ad breaks detected", episode_id: e.id, details: `${cols.cuepoints.length} cue point(s) now in feed` });
  }
  await pool(rowUpdates, 10, async ({ id, row }) => {
    const { error } = await db().from("ingest_episodes").update(row).eq("id", id);
    if (error) dbError(error);
  });
  // Unchanged items only get "last seen" moved, in bulk (the table's trigger leaves updated_at alone for that).
  for (const part of chunks(unchanged, 300)) {
    const { error } = await db().from("ingest_episodes").update({ last_seen_at: now }).in("id", part);
    if (error) dbError(error);
  }
  let created = 0;
  for (const part of chunks(inserts, 200)) {
    // ignoreDuplicates: an episode added by the API between our read and this insert is kept as it is.
    const { data, error } = await db().from("ingest_episodes").upsert(part, { onConflict: "guid", ignoreDuplicates: true }).select("id");
    if (error) dbError(error);
    created += data?.length ?? 0;
  }
  await db().from("ingest_channels").update({ last_sync_at: now, last_sync_count: items.length }).eq("key", channelKey);
  const cueAdded = log.length;
  if (created || cueAdded) {
    const { data: ch } = await db().from("ingest_channels").select("name").eq("key", channelKey).maybeSingle();
    log.push({ actor, action: "feed sync", details: `${ch?.name ?? channelKey}: ${created} new episode(s)${cueAdded ? `, ad breaks added on ${cueAdded}` : ""} (${items.length} in feed)` });
  }
  await logActivity(log);
  return { channel: channelKey, inFeed: items.length, created, updated, adBreaksAdded: cueAdded };
}

// Numbers and timestamps come back from Postgres in other shapes than the feed's (numeric strings, +00:00).
function normalize(v: unknown): unknown {
  if (Array.isArray(v)) return v.map((x) => Number(x));
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) { const t = Date.parse(v); return Number.isFinite(t) ? t : v; }
  if (typeof v === "string" && v !== "" && Number.isFinite(Number(v)) && !/^0\d/.test(v)) return Number(v);
  return v ?? null;
}

// What Frequency Studio reports for each video (matched by GUID). Studio is the source of truth for programs:
// program_created is switched on when it has ≥ 1 program, never off.
export async function applyStudioData(hits: StudioHit[], notFound: string[], actor: string) {
  const now = new Date().toISOString();
  const guids = [...new Set([...hits.map((h) => h.guid!), ...notFound])];
  const byGuid = new Map<string, Episode>();
  for (const part of chunks(guids, 200)) {
    const { data, error } = await db().from("ingest_episodes").select("*").in("guid", part);
    if (error) dbError(error);
    for (const e of (data ?? []) as Episode[]) byGuid.set(e.guid!, e);
  }
  const log: NewActivity[] = [];
  const rowUpdates: { id: number; row: Record<string, unknown> }[] = [];
  let matched = 0, changed = 0, programsDetected = 0;
  for (const h of hits) {
    const e = byGuid.get(h.guid!);
    if (!e) continue;
    matched++;
    const row = {
      frequency_video_id: h.videoId || e.frequency_video_id, frequency_status: h.status, frequency_programs: h.programs,
      frequency_ad_breaks: h.adBreaks, frequency_available_at: h.availableAt || e.frequency_available_at,
      frequency_thumb_url: h.thumbUrl || e.frequency_thumb_url, frequency_image_url: h.imageUrl || e.frequency_image_url,
      frequency_checked_at: now,
    } as Record<string, unknown>;
    const keys = ["frequency_video_id", "frequency_status", "frequency_programs", "frequency_ad_breaks", "frequency_thumb_url", "frequency_image_url"];
    if (keys.some((k) => (e as unknown as Record<string, unknown>)[k] !== row[k])) changed++;
    if (h.programs > 0 && !e.program_created) {
      row.program_created = true;
      programsDetected++;
      log.push({ actor, action: "program detected", episode_id: e.id, details: `Frequency Studio shows ${h.programs} program(s)` });
    }
    rowUpdates.push({ id: e.id, row });
  }
  await pool(rowUpdates, 10, async ({ id, row }) => {
    const { error } = await db().from("ingest_episodes").update(row).eq("id", id);
    if (error) dbError(error);
  });
  for (const part of chunks(notFound.filter((g) => byGuid.has(g)), 200)) {
    const { error } = await db().from("ingest_episodes").update({ frequency_status: "NOT_IN_STUDIO", frequency_checked_at: now }).in("guid", part);
    if (error) dbError(error);
  }
  if (programsDetected || changed) log.push({ actor, action: "studio sync", details: `${matched} matched, ${changed} updated, ${programsDetected} program(s) detected` });
  await logActivity(log);
  return { matched, changed, programsDetected, notFound: notFound.length };
}

// "Updated in MT": the episode's title is recorded in the Titles Tracker (a title or archived title whose id is the GUID).
// Ticks only; a human untick (mt_opt_out) is respected, and a missing title never unticks.
export async function applyTitlesCheck(actor: string) {
  const rows = await selectAll<{ id: number; guid: string }>((from, to) =>
    db().from("ingest_episodes").select("id, guid").eq("updated_in_mt", false).eq("mt_opt_out", false).not("guid", "is", null).order("id").range(from, to));
  const byId = new Map<string, number[]>();
  for (const r of rows) {
    const g = r.guid.toLowerCase();
    if (isUuid(g)) byId.set(g, [...(byId.get(g) ?? []), r.id]);
  }
  const found = new Set<string>();
  for (const part of chunks([...byId.keys()], 200))
    for (const table of ["titles", "archived_titles"]) {
      let q = db().from(table).select("id").in("id", part);
      if (table === "titles") q = q.is("deleted_at", null);
      const { data, error } = await q;
      if (error) dbError(error);
      for (const t of data ?? []) found.add(String(t.id).toLowerCase());
    }
  const tick = [...found].flatMap((g) => byId.get(g) ?? []);
  for (const part of chunks(tick, 200)) {
    const { error } = await db().from("ingest_episodes").update({ updated_in_mt: true, updated_by: actor }).in("id", part);
    if (error) dbError(error);
  }
  if (tick.length) await logActivity({ actor, action: "titles check", details: `${tick.length} episode(s) now have a title in the Titles Tracker` });
  return { checked: rows.length, ticked: tick.length };
}

// Episodes the Frequency sync should look up one by one: open, not seen in the recent pages, missing a video or a program.
export async function frequencyCandidates(exclude: Set<string>, limit: number) {
  const { data, error } = await db().from("ingest_episodes").select("guid, frequency_checked_at")
    .neq("status", "Done").not("guid", "is", null).or("frequency_video_id.is.null,frequency_programs.is.null,frequency_programs.eq.0")
    .order("frequency_checked_at", { ascending: true, nullsFirst: true }).limit(limit + exclude.size);
  if (error) dbError(error);
  return (data ?? []).map((r) => r.guid as string).filter((g) => !exclude.has(g)).slice(0, limit);
}

export async function trackedGuidCount() {
  const { count, error } = await db().from("ingest_episodes").select("id", { count: "exact", head: true }).not("guid", "is", null);
  if (error) dbError(error);
  return count ?? 0;
}

export async function isTrackedGuid(guids: string[]) {
  const found = new Set<string>();
  for (const part of chunks(guids, 200)) {
    const { data, error } = await db().from("ingest_episodes").select("guid").in("guid", part);
    if (error) dbError(error);
    for (const r of data ?? []) found.add(r.guid);
  }
  return found;
}

// ── Failures ──────────────────────────────────────────────────────────────
export async function listFailures(f: { status?: string; channel?: string; sinceDays?: number; episodeId?: number; limit?: number } = {}): Promise<Failure[]> {
  let q = db().from("ingest_failures").select("*").order("last_seen_at", { ascending: false }).limit(Math.min(f.limit ?? 500, 2000));
  if (f.status) {
    if (!["open", "resolved"].includes(f.status)) throw new ApiError(400, "status must be open or resolved.");
    q = q.eq("status", f.status);
  }
  if (f.channel) q = q.eq("channel_key", (await resolveChannel(f.channel)).key);
  if (f.sinceDays !== undefined) q = q.gte("last_seen_at", new Date(Date.now() - f.sinceDays * 86_400_000).toISOString());
  if (f.episodeId) q = q.eq("episode_id", f.episodeId);
  const { data, error } = await q;
  if (error) dbError(error);
  return (data ?? []) as Failure[];
}

type FailureInput = { channel_key: string | null; title: string | null; guid: string | null; stage: string; message: string; source: string };

async function cleanFailure(raw: unknown): Promise<FailureInput> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ApiError(400, "Each failure must be an object.");
  const r = raw as Record<string, unknown>;
  if (typeof r.message !== "string" || !r.message.trim()) throw new ApiError(400, "Failure message is required.");
  const message = r.message.trim();
  if (message.length > 2000) throw new ApiError(400, "Failure message must be 2000 characters or fewer.");
  for (const k of ["channel", "title", "guid", "stage", "source"])
    if (r[k] !== undefined && r[k] !== null && typeof r[k] !== "string") throw new ApiError(400, `Failure ${k} must be a string.`);
  const opt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const channel = opt(r.channel);
  return {
    channel_key: channel ? (await resolveChannel(channel)).key : null,
    title: opt(r.title), guid: opt(r.guid), stage: opt(r.stage) ?? "", message, source: opt(r.source) ?? "automation",
  };
}

// The pipeline reports a failed step. An open failure with the same GUID (or, without a GUID, the same channel, title
// and stage) is counted again with the new message instead of being duplicated.
export async function reportFailures(items: unknown[], actor: string) {
  const created: Failure[] = [];
  const updated: Failure[] = [];
  for (const raw of items) {
    const input = await cleanFailure(raw);
    let dq = db().from("ingest_failures").select("*").eq("status", "open").limit(1);
    if (input.guid) dq = dq.eq("guid", input.guid);
    else {
      dq = dq.is("guid", null).eq("stage", input.stage);
      dq = input.title ? dq.eq("title", input.title) : dq.is("title", null);
      dq = input.channel_key ? dq.eq("channel_key", input.channel_key) : dq.is("channel_key", null);
    }
    const { data: dupes, error } = await dq;
    if (error) dbError(error);
    const episode = input.guid ? await getEpisodeByGuid(input.guid) : null;
    const now = new Date().toISOString();
    const dupe = (dupes ?? [])[0] as Failure | undefined;
    if (dupe) {
      const { data, error: e } = await db().from("ingest_failures")
        .update({ occurrences: dupe.occurrences + 1, message: input.message, last_seen_at: now, ...(episode ? { episode_id: episode.id } : {}) })
        .eq("id", dupe.id).select("*").single();
      if (e) dbError(e);
      updated.push(data as Failure);
      await logActivity({ actor, action: "failure repeated", episode_id: data.episode_id, details: `${failureCode(dupe.id)}: ${dupe.title || dupe.guid || dupe.stage} (${data.occurrences} occurrences)` });
    } else {
      const { data, error: e } = await db().from("ingest_failures")
        .insert({ ...input, last_seen_at: now, episode_id: episode?.id ?? null }).select("*").single();
      if (e) dbError(e);
      created.push(data as Failure);
      await logActivity({ actor, action: "failure reported", episode_id: data.episode_id, details: `${failureCode(data.id)}: ${data.title || data.guid || data.stage}` });
    }
  }
  return { created, updated };
}

export async function updateFailure(ref: unknown, patch: { status?: unknown; note?: unknown }, actor: string): Promise<Failure> {
  const id = parseFailureRef(ref);
  if (!id) throw new ApiError(404, "No failure with this id.");
  if (patch.status !== "open" && patch.status !== "resolved") throw new ApiError(400, "status must be open or resolved.");
  const { data: f, error } = await db().from("ingest_failures").select("*").eq("id", id).maybeSingle();
  if (error) dbError(error);
  if (!f) throw new ApiError(404, "No failure with this id.");
  const note = patch.note == null ? "" : String(patch.note).trim().slice(0, 500);
  if (f.status === patch.status && !note) return f as Failure;
  const resolved = patch.status === "resolved";
  const { data, error: e } = await db().from("ingest_failures")
    .update({ status: patch.status, resolved_at: resolved ? new Date().toISOString() : null, resolved_by: resolved ? actor : null })
    .eq("id", id).select("*").single();
  if (e) dbError(e);
  await logActivity({ actor, action: resolved ? "failure resolved" : "failure reopened", episode_id: f.episode_id, details: `${failureCode(id)}: ${patch.status}${note ? ` — ${note}` : ""}` });
  return data as Failure;
}

// ── Summary ───────────────────────────────────────────────────────────────
type SummaryRow = Pick<Episode, "id" | "status" | "priority" | "channel_key" | "ingested_at" | "program_created" | "updated_in_mt" | "cuepoints" | "frequency_ad_breaks" | "assignee_id" | "due_date" | "watch_state">;

export async function summary() {
  const [rows, channels, operators, openFailures] = await Promise.all([
    selectAll<SummaryRow>((from, to) => db().from("ingest_episodes")
      .select("id, status, priority, channel_key, ingested_at, program_created, updated_in_mt, cuepoints, frequency_ad_breaks, assignee_id, due_date, watch_state")
      .order("id").range(from, to)),
    listChannels(),
    listOperators(),
    db().from("ingest_failures").select("id", { count: "exact", head: true }).eq("status", "open"),
  ]);
  const now = Date.now();
  const today = new Date().toISOString().slice(0, 10);
  const backlog = rows.filter((r) => isBacklog(r, now));
  const current = rows.filter((r) => !isBacklog(r, now));
  const open = current.filter((r) => r.status !== "Done");
  const count = <K extends keyof SummaryRow>(list: SummaryRow[], key: K, keys: readonly string[]) =>
    Object.fromEntries(keys.map((k) => [k, list.filter((r) => r[key] === k).length]));
  return {
    total: rows.length,
    open: open.length,
    backlog: backlog.length,
    backlogDays: BACKLOG_DAYS,
    openFailures: openFailures.count ?? 0,
    newLast7Days: current.filter((r) => Date.parse(r.ingested_at) >= now - 7 * 86_400_000).length,
    unassigned: open.filter((r) => !r.assignee_id).length,
    missingProgram: open.filter((r) => !r.program_created).length,
    missingAdBreaks: open.filter((r) => !hasAdBreaks(r)).length,
    notUpdatedInMT: open.filter((r) => !r.updated_in_mt).length,
    urgentOpen: open.filter((r) => r.priority === "Urgent").length,
    overdue: open.filter((r) => r.due_date && r.due_date < today).length,
    watching: rows.filter((r) => r.watch_state !== "ok").length,
    byStatus: count(current, "status", STATUSES),
    byPriority: count(open, "priority", PRIORITIES),
    byChannel: channels.map((c) => {
      const mine = current.filter((r) => r.channel_key === c.key);
      return { key: c.key, name: c.name, short: c.short, color: c.color, total: mine.length, open: mine.filter((r) => r.status !== "Done").length,
        backlog: backlog.filter((r) => r.channel_key === c.key).length, missingProgram: mine.filter((r) => r.status !== "Done" && !r.program_created).length,
        lastSyncAt: c.last_sync_at };
    }),
    byOperator: operators.map((o) => ({
      id: o.id, name: o.name,
      open: open.filter((r) => r.assignee_id === o.id).length,
      backlog: backlog.filter((r) => r.assignee_id === o.id).length,
      done: rows.filter((r) => r.assignee_id === o.id && r.status === "Done").length,
    })),
  };
}
