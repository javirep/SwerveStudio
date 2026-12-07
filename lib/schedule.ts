import "server-only";
import { requireUser } from "./auth";
import { db } from "./db";

// Linear channel schedules from Frequency, with each airing colored by how fresh it is.
//
// Source: Frequency's public EPG file per channel (no login): https://static.frequency.com/studio/epg/<id>.json.
// It holds about 15 days, starting shortly before now; Frequency caches it for up to 30 minutes.
// Release date and licensor come from the tracker (videoIdPartner = Title GUID); for videos not in the
// tracker yet, the release date is Frequency's publish date and the licensor comes from the series name.

export const CHANNELS = {
  "don-lemon": { slug: "don-lemon", name: "Don Lemon", frequencyId: 1741, primaryLicensor: "Don Lemon" },
  bulwark: { slug: "bulwark", name: "The Bulwark", frequencyId: 1743, primaryLicensor: "Bulwark" },
} as const;
export type ChannelSlug = keyof typeof CHANNELS;
export const isChannel = (s: string): s is ChannelSlug => s in CHANNELS;

export const TIMEZONE = "America/New_York"; // the channels are scheduled in Eastern Time, like Frequency Studio

// live: live streams and premiere placeholders. fresh-primary / fresh-secondary: 0–3 days old, from the channel's
// own licensor or another one. week: 4–7 days. old: more than 7 days. unknown: no release date to compare.
export type AgeClass = "live" | "fresh-primary" | "fresh-secondary" | "week" | "old" | "unknown";

export type Airing = {
  start: string; // ISO, UTC
  end: string;
  title: string;
  series: string | null;
  season: number | null;
  episode: number | null;
  kind: "live" | "premiere" | "vod";
  releaseDate: string | null; // YYYY-MM-DD
  releaseSource: "tracker" | "frequency" | null;
  licensor: string | null;
  ageDays: number | null; // air date (ET) − release date
  ageClass: AgeClass;
  titleId: string | null; // tracker title, when the video is in the tracker
};

type EpgItem = {
  start: string; end: string; programType: string; title: string; titleInternal?: string | null;
  videoIdPartner?: string | null; series?: string | null; season?: number | null; episode?: number | null;
  videoPublishDate?: string | null; more?: { qualifiers?: string[] } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── Eastern-time dates ──────────────────────────────────────────────────────
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
export const etDate = (d: Date | string) => dayFmt.format(new Date(d)); // YYYY-MM-DD
export function etMinutes(d: Date | string): number {
  const p = Object.fromEntries(timeFmt.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60;
}
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function mondayOf(day: string): string {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((dow + 6) % 7));
}

// ── Classification ──────────────────────────────────────────────────────────
function kindOf(x: EpgItem): Airing["kind"] {
  if (x.programType === "LIVE_STREAM" || x.more?.qualifiers?.includes("Live")) return "live";
  // Slots that a live show or a new episode fills: "Premiere Placeholder", "Hot Topics - LIVE backup", ...
  if (/placeholder|backup/i.test(x.titleInternal ?? "")) return "premiere";
  return "vod";
}

export function ageClass(kind: Airing["kind"], ageDays: number | null, primary: boolean): AgeClass {
  if (kind !== "vod") return "live";
  if (ageDays === null) return "unknown";
  if (ageDays <= 3) return primary ? "fresh-primary" : "fresh-secondary";
  if (ageDays <= 7) return "week";
  return "old";
}

// ── Data ────────────────────────────────────────────────────────────────────
export type ChannelSchedule = { airings: Airing[]; from: string; to: string; fetchedAt: string };

export async function getChannelSchedule(slug: ChannelSlug): Promise<ChannelSchedule> {
  await requireUser();
  const channel = CHANNELS[slug];
  const res = await fetch(`https://static.frequency.com/studio/epg/${channel.frequencyId}.json`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Frequency's schedule for ${channel.name} didn't load (HTTP ${res.status}).`);
  const body = (await res.json()) as { schedule?: EpgItem[]; output?: { start?: string; end?: string; query?: string } };
  const items = (body.schedule ?? []).filter((x) => x.start && x.end).sort((a, b) => a.start.localeCompare(b.start));

  const tracker = await trackerInfo(items);
  const trackerTitle = (x: EpgItem) => {
    const guid = x.videoIdPartner && UUID.test(x.videoIdPartner) ? x.videoIdPartner.toLowerCase() : null;
    return guid ? { guid, t: tracker.titles.get(guid) } : { guid, t: undefined };
  };
  // Licensor of each Frequency series, from its episodes that are in the tracker (for episodes that aren't yet).
  const seriesFromEpisodes = new Map<string, string>();
  for (const x of items) {
    const lic = trackerTitle(x).t?.licensor;
    if (lic && x.series?.trim()) seriesFromEpisodes.set(x.series.trim().toLowerCase(), lic);
  }

  const airings = items.map((x): Airing => {
    const kind = kindOf(x);
    const { guid, t } = trackerTitle(x);
    const series = x.series?.trim() || null;
    const key = series?.toLowerCase();
    const licensor = t?.licensor ?? (key ? seriesFromEpisodes.get(key) ?? tracker.seriesLicensor.get(key) ?? null : null);
    const releaseDate = t?.releaseDate ?? (kind === "vod" ? x.videoPublishDate?.slice(0, 10) ?? null : null);
    const ageDays = releaseDate ? Math.max(0, daysBetween(releaseDate, etDate(x.start))) : null;
    const primary = licensor?.toLowerCase() === channel.primaryLicensor.toLowerCase();
    return {
      start: x.start, end: x.end, title: x.title, series, season: x.season ?? null, episode: x.episode ?? null, kind,
      releaseDate, releaseSource: t?.releaseDate ? "tracker" : releaseDate ? "frequency" : null,
      licensor, ageDays, ageClass: ageClass(kind, ageDays, primary), titleId: t ? guid : null,
    };
  });
  return {
    airings,
    from: items[0]?.start ?? body.output?.start ?? new Date().toISOString(),
    to: items.at(-1)?.end ?? body.output?.end ?? new Date().toISOString(),
    fetchedAt: body.output?.query ?? new Date().toISOString(),
  };
}

// Series names differ a little between Frequency and the tracker ("Receipts by Catherine Rampell" vs
// "Receipts with Catherine Rampell"): match the meaningful words in order, any case.
const STOP_WORDS = new Set(["the", "a", "an", "by", "with", "and", "of", "w"]);
export function seriesPattern(name: string): string {
  const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !STOP_WORDS.has(w));
  return `%${(words.length ? words : [name.toLowerCase()]).join("%")}%`;
}

// Release date and licensor of the scheduled videos that are in the tracker, and licensors by series name.
async function trackerInfo(items: EpgItem[]) {
  const guids = [...new Set(items.map((x) => x.videoIdPartner?.toLowerCase()).filter((g): g is string => !!g && UUID.test(g)))];
  const seriesNames = [...new Set(items.map((x) => x.series?.trim()).filter((s): s is string => !!s))];

  const [titles, licensors, series] = await Promise.all([
    guids.length ? db().from("titles").select("id, release_date, licensor_id, series_id").in("id", guids) : { data: [], error: null },
    db().from("licensors").select("id, name"),
    Promise.all(seriesNames.map((n) =>
      db().from("series").select("id, name, licensor_id").ilike("name", seriesPattern(n)).is("deleted_at", null).not("licensor_id", "is", null).limit(1),
    )),
  ]);
  for (const r of [titles, licensors, ...series]) if (r.error) throw new Error(r.error.message);

  const licensorName = new Map((licensors.data ?? []).map((l) => [l.id as string, l.name as string]));
  type SeriesRow = { id: string; name: string; licensor_id: string | null };
  const seriesRows = series.map((r) => (r.data?.[0] ?? null) as SeriesRow | null);
  // Titles' own series, for titles without a licensor of their own.
  const titleRows = (titles.data ?? []) as { id: string; release_date: string | null; licensor_id: string | null; series_id: string | null }[];
  const missingSeries = [...new Set(titleRows.filter((t) => !t.licensor_id && t.series_id).map((t) => t.series_id!))];
  const extra = missingSeries.length ? await db().from("series").select("id, name, licensor_id").in("id", missingSeries) : { data: [], error: null };
  if (extra.error) throw new Error(extra.error.message);
  const seriesById = new Map([...seriesRows.filter((s) => s !== null), ...((extra.data ?? []) as SeriesRow[])].map((s) => [s.id, s]));

  const lic = (id: string | null | undefined) => (id ? licensorName.get(id) ?? null : null);
  return {
    titles: new Map(titleRows.map((t) => [t.id, {
      releaseDate: t.release_date,
      licensor: lic(t.licensor_id) ?? lic(t.series_id ? seriesById.get(t.series_id)?.licensor_id : null),
    }])),
    // Keyed by Frequency's series name (the tracker's may be spelled a little differently).
    seriesLicensor: new Map(seriesNames.flatMap((n, i) => (seriesRows[i] ? [[n.toLowerCase(), lic(seriesRows[i]!.licensor_id)] as const] : []))),
  };
}
