// Ingest Tracker rules that need no database: workflow reconcile, ingest watch, MRSS parsing, Frequency
// search hits, ids and links. Safe in Client Components and in plain Node (lib/ingest-tracker/shared.test.mjs
// runs it with `node --test`), so: no imports, and only type annotations Node can strip.

export const STATUSES = ["New", "In Progress", "Review", "Blocked", "Done"] as const;
export const PRIORITIES = ["Urgent", "High", "Medium", "Low"] as const;
export const TASK_TYPES = ["Ad Breaks", "Video Edit", "Metadata", "QC", "Program Setup", "Update Master Tracker"] as const;
export type Status = (typeof STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type TaskType = (typeof TASK_TYPES)[number];
export type WatchState = "ok" | "warn" | "alert" | "final";

export const BACKLOG_DAYS = 14; // open episodes ingested longer ago are backlog: hidden from default views, never changed
const HOUR = 3_600_000;
export const WATCH = { warnMs: 3 * HOUR, alertMs: 12 * HOUR, expiryMs: 48 * HOUR, backfillGraceMs: 12 * HOUR };

// ── Ids ───────────────────────────────────────────────────────────────────
export const episodeCode = (id: number) => `ING-${String(id).padStart(4, "0")}`;
export const failureCode = (id: number) => `FAIL-${String(id).padStart(4, "0")}`;

// "ING-0042", "ING42", "42" → 42. Anything else → null.
export function parseEpisodeRef(ref: unknown): number | null {
  const m = String(ref ?? "").trim().toUpperCase().match(/^(?:ING-?)?0*(\d{1,9})$/);
  return m ? Number(m[1]) : null;
}
export function parseFailureRef(ref: unknown): number | null {
  const m = String(ref ?? "").trim().toUpperCase().match(/^(?:FAIL-?)?0*(\d{1,9})$/);
  return m ? Number(m[1]) : null;
}

// ── Workflow ──────────────────────────────────────────────────────────────
// The fields the rules read. Rows from the database satisfy it.
export type WorkflowFacts = {
  status: string;
  task_type: string;
  cuepoints: number[] | null;
  frequency_ad_breaks: number | null;
  frequency_programs: number | null;
  program_created: boolean;
  updated_in_mt: boolean;
  auto_complete_opt_out: boolean;
  ingested_at: string;
};

// Ad breaks exist if the feed carries cue points or Frequency Studio reports breaks on the video.
export const hasAdBreaks = (e: Pick<WorkflowFacts, "cuepoints" | "frequency_ad_breaks">) =>
  (e.cuepoints?.length ?? 0) > 0 || (e.frequency_ad_breaks ?? 0) > 0;

export function isBacklog(e: Pick<WorkflowFacts, "status" | "ingested_at">, now = Date.now()) {
  if (e.status === "Done") return false;
  const at = Date.parse(e.ingested_at);
  return Number.isFinite(at) && now - at > BACKLOG_DAYS * 86_400_000;
}

const SETUP_TASKS = ["Ad Breaks", "Program Setup", "Update Master Tracker"];

// Keep the task in step with the facts: Ad Breaks → Program Setup → Update Master Tracker → Done.
// Only New / In Progress episodes on one of those three tasks move, and a deliberate reopen of an
// auto-completed episode (auto_complete_opt_out) is left alone. Returns the change, or null.
export function reconcile(e: WorkflowFacts, now: string):
  | { task_type: TaskType }
  | { status: "Done"; auto_completed_at: string; auto_reason: string }
  | null {
  if (!["New", "In Progress"].includes(e.status) || !SETUP_TASKS.includes(e.task_type) || e.auto_complete_opt_out) return null;
  const want: TaskType | null = !hasAdBreaks(e) ? "Ad Breaks" : !e.program_created ? "Program Setup" : !e.updated_in_mt ? "Update Master Tracker" : null;
  if (want) return want === e.task_type ? null : { task_type: want };
  const ads = Math.max(e.frequency_ad_breaks ?? 0, e.cuepoints?.length ?? 0);
  const programs = e.frequency_programs ?? 0;
  const program = programs > 0 ? `Studio shows ${programs} program${programs === 1 ? "" : "s"}` : "program marked present";
  return { status: "Done", auto_completed_at: now, auto_reason: `${program}; ${ads} ad break${ads === 1 ? "" : "s"}` };
}

// ── Ingest watch ──────────────────────────────────────────────────────────
export type WatchFacts = {
  source: string;
  frequency_video_id: string | null;
  first_seen_at: string | null;
  pub_date: string | null;
  media_expires_at: string | null;
  watch_state: string;
  watch_since: string | null;
};

// A feed episode Frequency hasn't picked up yet (no video id): warn after 3 h, alert after 12 h, "final" when the
// signed media link expires within 48 h. Episodes first seen long after their pubDate are backfills and never alert.
// Returns the new state, or null when it's unchanged.
export function evaluateWatch(e: WatchFacts, nowMs: number): { watch_state: WatchState; watch_since: string | null; ageHours: number } | null {
  const first = Date.parse(e.first_seen_at ?? "");
  const pub = Date.parse(e.pub_date ?? "");
  const backfilled = Number.isFinite(pub) && Number.isFinite(first) && first - pub > WATCH.backfillGraceMs;
  const age = nowMs - first;
  let state: WatchState = "ok";
  if (e.source === "feed" && Number.isFinite(first) && age >= WATCH.warnMs && !backfilled && !e.frequency_video_id) {
    const expires = Date.parse(e.media_expires_at ?? "");
    if (Number.isFinite(expires) && expires - nowMs <= WATCH.expiryMs && expires > nowMs) state = "final";
    else if (age >= WATCH.alertMs) state = "alert";
    else state = "warn";
  }
  if (state === e.watch_state) return null;
  const now = new Date(nowMs).toISOString();
  const since = state === "ok" ? null : e.watch_state === "warn" && state === "alert" ? e.watch_since ?? now : now;
  return { watch_state: state, watch_since: since, ageHours: Number.isFinite(age) ? Math.floor(age / HOUR) : 0 };
}

// ── Frequency Studio ──────────────────────────────────────────────────────
export const FREQUENCY_ACCOUNT = "6835718968521935611";

// Links into Frequency Studio: the exact video page when its id is known, else the video list searched by GUID.
export function frequencyLinks(e: { frequency_video_id: string | null; guid: string | null }) {
  const base = `https://studio.frequency.com/manage/${FREQUENCY_ACCOUNT}/videos`;
  return {
    video: e.frequency_video_id ? `${base}/${e.frequency_video_id}/general` : null,
    search: e.guid ? `${base}?search=${encodeURIComponent(e.guid)}` : null,
  };
}

// A bare Frequency video id or any Studio link to the video (…/videos/<id>/…). "" clears it; null = not a video id.
export function parseFrequencyVideoId(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return "";
  const m = s.match(/\/videos\/(\d{6,})/) || s.match(/^(\d{6,})$/);
  return m ? m[1] : null;
}

export type StudioHit = {
  guid: string | null; videoId: string | null; status: string | null; adBreaks: number; programs: number;
  availableAt: string | null; thumbUrl: string | null; imageUrl: string | null;
};

function safeImageUrl(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === "https:" && u.host === "images.frequency.com" ? u.href : null;
  } catch {
    return null;
  }
}

type Json = { [k: string]: unknown };
function pickImage(v: Json, width: number): string | null {
  const meta = (v.video_metadata ?? {}) as Json;
  const imgs = (Array.isArray(meta.images) ? (meta.images as Json[]) : [])
    .map((img) => ({ width: Number(img?.width), url: safeImageUrl(img?.image_url) }))
    .filter((img) => img.url);
  const exact = imgs.find((img) => img.width === width);
  if (exact) return exact.url;
  if (width === 256) {
    const fallback = safeImageUrl(meta.image_url);
    if (fallback) return fallback;
    const sized = imgs.filter((img) => Number.isFinite(img.width) && img.width > 0).sort((a, b) => a.width - b.width);
    return (sized[0] ?? imgs[0])?.url ?? null;
  }
  const under960 = imgs.filter((img) => Number.isFinite(img.width) && img.width > 0 && img.width <= 960).sort((a, b) => b.width - a.width);
  return under960.length ? under960[0].url : pickImage(v, 256);
}

// One hit from Studio's video search (POST /2.1/cms/videos/search).
export function parseHit(hit: unknown): StudioHit {
  const h = (hit ?? {}) as Json;
  const v = (h.video ?? {}) as Json;
  return {
    guid: typeof v.video_source_id === "string" ? v.video_source_id : null,
    videoId: v.video_id ? String(v.video_id) : null,
    status: typeof v.status === "string" ? v.status : null,
    adBreaks: typeof v.ad_breaks_count === "number" ? v.ad_breaks_count : typeof v.number_of_cue_points === "number" ? v.number_of_cue_points : 0,
    programs: typeof h.no_of_programs === "number" ? h.no_of_programs : 0,
    availableAt: typeof v.date_available === "string" ? v.date_available : null,
    thumbUrl: pickImage(v, 256),
    imageUrl: pickImage(v, 640),
  };
}

// ── MRSS ──────────────────────────────────────────────────────────────────
export type FeedItem = {
  guid: string; title: string; description: string; pubDate: string | null; durationSec: number | null;
  series: string; season: string; episode: string; cuepoints: number[]; category: string; keywords: string; rating: string;
  lastModified: string | null; mediaExpiresAt: string | null; youtubeId: string | null; assetName: string;
};

function decode(s: string) {
  return String(s || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .trim();
}

// The signed media link's expiry, read in memory. The link itself (query string, signature) is never kept.
function signedExpiry(mediaUrl: string): string | null {
  try {
    const u = new URL(mediaUrl);
    const date = u.searchParams.get("X-Amz-Date");
    const seconds = Number(u.searchParams.get("X-Amz-Expires"));
    const m = date?.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
    if (!m || !Number.isFinite(seconds) || seconds < 0) return null;
    const at = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + seconds * 1000;
    return Number.isFinite(at) ? new Date(at).toISOString() : null;
  } catch {
    return null;
  }
}

export function parseMrss(xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const x = m[1];
    const tag = (t: string) => { const r = x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`)); return r ? decode(r[1]) : ""; };
    const attr = (t: string, a: string) => { const r = x.match(new RegExp(`<${t}\\s[^>]*\\b${a}="([^"]*)"`)); return r ? decode(r[1]) : ""; };
    const guid = tag("guid");
    if (!guid) continue;
    const mediaUrl = attr("media:content", "url");
    // Swerve/Meidas files are named "... [YouTubeID].mp4"
    const yt = (mediaUrl.match(/%5B([A-Za-z0-9_-]{11})%5D/) || mediaUrl.match(/\[([A-Za-z0-9_-]{11})\]/) || [])[1] || null;
    const pub = tag("pubDate");
    const cues = tag("frequency:cuepoints");
    let assetName = "";
    try { assetName = decodeURIComponent(mediaUrl.split("?")[0].split("/").pop() || ""); } catch { /* keep "" */ }
    items.push({
      guid,
      title: tag("title"),
      description: tag("description"),
      pubDate: pub && !isNaN(Date.parse(pub)) ? new Date(pub).toISOString() : null,
      durationSec: Number(attr("media:content", "duration")) || null,
      series: tag("frequency:seriesTitle"),
      season: tag("frequency:season"),
      episode: tag("frequency:episode"),
      cuepoints: cues ? cues.split(",").map((n) => Number(n.trim())).filter((n) => Number.isFinite(n)) : [],
      category: tag("media:category"),
      keywords: tag("media:keywords"),
      rating: tag("media:rating"),
      lastModified: tag("frequency:lastModified") || null,
      mediaExpiresAt: signedExpiry(mediaUrl),
      youtubeId: yt,
      assetName,
    });
  }
  return items;
}

// The feed-owned columns of an episode, from one feed item. A feed sync refreshes only these.
export function feedColumns(it: FeedItem) {
  return {
    title: it.title, series: it.series || null, season: it.season || null, episode: it.episode || null,
    duration_min: it.durationSec ? Math.round(it.durationSec / 6) / 10 : null,
    cuepoints: it.cuepoints, description: it.description || null, category: it.category || null,
    keywords: it.keywords || null, rating: it.rating || null, feed_modified_at: it.lastModified,
    asset_name: it.assetName || null, media_expires_at: it.mediaExpiresAt, pub_date: it.pubDate,
  };
}
