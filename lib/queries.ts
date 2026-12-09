import "server-only";
import { requireUser } from "./auth";
import { db as client } from "./db";
import type { DealSummary } from "./deals";

// Every read checks the signed-in user first (data access layer), and therefore
// always happens per request (live data), never at build time.
async function dbAtRequest() {
  await requireUser();
  return client();
}

export const PAGE_SIZE = 50;

export type TitleSource = "titles" | "archived_titles";

export type TitleRow = {
  id: string;
  title: string;
  type: string | null;
  season_number: number | null;
  episode_number: number | null;
  rating: string | null;
  release_date: string | null;
  duration_minutes: number | null;
  series_id: string | null;
  licensor: { id: string; name: string } | null;
  series_name: string | null;
};

export type TitleDetail = TitleRow & {
  synopsis: string | null;
  short_synopsis: string | null;
  country: { code: string; name: string } | null;
  tags: string[];
  main_cast: string | null;
  genres: string[];
  file_path: string | null;
  asset_filename: string | null;
  original_video_filename: string | null;
  original_captions_filename: string | null;
  original_art_filename: string | null;
  textless_art_filename: string | null;
  vertical_art_filename: string | null;
  tms_id: string | null;
  ad_break_frames: string[] | null;
  sling_id: string | null;
  sling_category: string | null;
  analytics_category: string | null;
  deal_id: string | null;
  deal: { counterparty: string | null; start_date: string | null; end_date: string | null } | null;
  created_at: string;
  updated_at: string;
  archived_at?: string | null;
  old_titles: string[];
};

function check<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// Escape LIKE wildcards in user input.
const likeTerm = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

async function seriesNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (!unique.length) return new Map();
  const rows = check(await (await dbAtRequest()).from("series").select("id, name").in("id", unique)) as { id: string; name: string }[];
  return new Map(rows.map((r) => [r.id, r.name]));
}

export type TitleFilters = {
  q?: string;
  licensor?: string;
  type?: string;
  rating?: string;
  series?: string;
  page?: number;
};

export async function listTitles(source: TitleSource, f: TitleFilters) {
  const page = Math.max(1, f.page ?? 1);
  let query = (await dbAtRequest())
    .from(source)
    .select(
      "id, title, type, season_number, episode_number, rating, release_date, duration_minutes, series_id, licensor:licensors(id, name)",
      { count: "exact" },
    );
  if (source === "titles") query = query.is("deleted_at", null); // soft-deleted titles are hidden
  if (f.q) query = query.ilike("title", likeTerm(f.q));
  if (f.licensor) query = query.eq("licensor_id", f.licensor);
  if (f.type) query = query.eq("type", f.type);
  if (f.rating) query = query.eq("rating", f.rating);
  if (f.series) query = query.eq("series_id", f.series);
  query = f.series
    ? query.order("season_number", { nullsFirst: false }).order("episode_number", { nullsFirst: false }).order("title")
    : query.order("title");
  const res = await query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const rows = check(res) as unknown as Omit<TitleRow, "series_name">[];
  const names = await seriesNames(rows.map((r) => r.series_id));
  return {
    rows: rows.map((r) => ({ ...r, series_name: r.series_id ? names.get(r.series_id) ?? null : null })),
    total: res.count ?? 0,
    page,
  };
}

export async function getTitle(source: TitleSource, id: string): Promise<TitleDetail | null> {
  const genreTable = source === "titles" ? "title_genres" : "archived_title_genres";
  let query = (await dbAtRequest())
    .from(source)
    .select(`*, licensor:licensors(id, name), country:countries(code, name), deal:deals(counterparty, start_date, end_date), genres:${genreTable}(position, genre:genres(name))`)
    .eq("id", id);
  if (source === "titles") query = query.is("deleted_at", null);
  const res = await query.maybeSingle();
  const row = check(res) as
    | (Omit<TitleDetail, "genres" | "series_name" | "old_titles"> & {
        genres: { position: number; genre: { name: string } | null }[];
      })
    | null;
  if (!row) return null;
  const [names, renamed] = await Promise.all([
    seriesNames([row.series_id]),
    (await dbAtRequest()).from("renamed_titles").select("old_title").eq("title_id", id),
  ]);
  return {
    ...row,
    genres: [...row.genres].sort((a, b) => a.position - b.position).map((g) => g.genre?.name ?? "").filter(Boolean),
    series_name: row.series_id ? names.get(row.series_id) ?? null : null,
    old_titles: (check(renamed) as { old_title: string }[]).map((r) => r.old_title),
  };
}

export type SeriesRow = {
  id: string;
  name: string;
  rating: string | null;
  release_date: string | null;
  country: string | null;
  licensor: { id: string; name: string } | null;
  title_count: number;
  archived_count: number;
};

export async function listSeries(f: { q?: string; licensor?: string; page?: number }) {
  const page = Math.max(1, f.page ?? 1);
  let query = (await dbAtRequest())
    .from("series")
    .select("id, name, rating, release_date, country, licensor:licensors(id, name)", { count: "exact" })
    .is("deleted_at", null);
  if (f.q) query = query.ilike("name", likeTerm(f.q));
  if (f.licensor) query = query.eq("licensor_id", f.licensor);
  const res = await query.order("name").range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const rows = check(res) as unknown as Omit<SeriesRow, "title_count" | "archived_count">[];
  const stats = rows.length
    ? (check(
        await (await dbAtRequest())
          .from("series_stats")
          .select("series_id, title_count, archived_count")
          .in("series_id", rows.map((r) => r.id)),
      ) as { series_id: string; title_count: number; archived_count: number }[])
    : [];
  const byId = new Map(stats.map((s) => [s.series_id, s]));
  return {
    rows: rows.map((r) => ({
      ...r,
      title_count: byId.get(r.id)?.title_count ?? 0,
      archived_count: byId.get(r.id)?.archived_count ?? 0,
    })),
    total: res.count ?? 0,
    page,
  };
}

export type SeriesDetail = {
  id: string;
  name: string;
  licensor_id: string | null;
  synopsis: string | null;
  short_synopsis: string | null;
  rating: string | null;
  release_date: string | null;
  sling_id: string | null;
  tms_id: string | null;
  main_cast: string | null;
  tags: string[];
  default_art_filename: string | null;
  background_art_filename: string | null;
  vertical_art_filename: string | null;
  box_art_filename: string | null;
  hero_art_filename: string | null;
  licensor: { id: string; name: string } | null;
  country: { code: string; name: string } | null;
  genres: string[];
  title_count: number;
  archived_count: number;
};

export async function getSeries(id: string): Promise<SeriesDetail | null> {
  const [res, stats] = await Promise.all([
    (await dbAtRequest())
      .from("series")
      .select("*, licensor:licensors(id, name), country:countries(code, name), genres:series_genres(position, genre:genres(name))")
      .eq("id", id)
      .is("deleted_at", null)
      .maybeSingle(),
    (await dbAtRequest()).from("series_stats").select("title_count, archived_count").eq("series_id", id).maybeSingle(),
  ]);
  const row = check(res) as
    | (Omit<SeriesDetail, "genres" | "title_count" | "archived_count"> & {
        genres: { position: number; genre: { name: string } | null }[];
      })
    | null;
  if (!row) return null;
  const s = check(stats) as { title_count: number; archived_count: number } | null;
  return {
    ...row,
    genres: [...row.genres].sort((a, b) => a.position - b.position).map((g) => g.genre?.name ?? "").filter(Boolean),
    title_count: s?.title_count ?? 0,
    archived_count: s?.archived_count ?? 0,
  };
}

export type LicensorRow = {
  id: string;
  name: string;
  code: string | null;
  channel: { name: string } | null; // primary channel
  series_count: number;
  title_count: number;
  archived_count: number;
};

export async function listLicensors(): Promise<LicensorRow[]> {
  const [lic, stats] = await Promise.all([
    (await dbAtRequest()).from("licensors").select("id, name, code, channel:channels(name)").is("deleted_at", null).order("name"),
    (await dbAtRequest()).from("licensor_stats").select("licensor_id, series_count, title_count, archived_count"),
  ]);
  const byId = new Map(
    (check(stats) as { licensor_id: string; series_count: number; title_count: number; archived_count: number }[]).map(
      (s) => [s.licensor_id, s],
    ),
  );
  return (check(lic) as unknown as { id: string; name: string; code: string | null; channel: { name: string } | null }[]).map((l) => ({
    ...l,
    series_count: byId.get(l.id)?.series_count ?? 0,
    title_count: byId.get(l.id)?.title_count ?? 0,
    archived_count: byId.get(l.id)?.archived_count ?? 0,
  }));
}

export async function licensorOptions() {
  return check(await (await dbAtRequest()).from("licensors").select("id, name").is("deleted_at", null).order("name")) as { id: string; name: string }[];
}

export async function overview() {
  const count = async (table: string) => {
    let query = (await dbAtRequest()).from(table).select("*", { count: "exact", head: true });
    if (table !== "archived_titles") query = query.is("deleted_at", null);
    const res = await query;
    if (res.error) throw new Error(res.error.message);
    return res.count ?? 0;
  };
  const [titles, archived, series, licensors] = await Promise.all([
    count("titles"),
    count("archived_titles"),
    count("series"),
    count("licensors"),
  ]);
  return { titles, archived, series, licensors };
}

export type UserRow = {
  id: string;
  email: string;
  full_name: string | null;
  role: "admin" | "editor" | "viewer";
  is_active: boolean;
  created_at: string;
  last_sign_in_at: string | null;
};

// Admins only.
export async function listUsers(): Promise<UserRow[]> {
  await requireUser("admin");
  const [rows, auth] = await Promise.all([
    client().from("users").select("id, email, full_name, role, is_active, created_at").order("email"),
    client().auth.admin.listUsers({ perPage: 1000 }),
  ]);
  const lastSignIn = new Map((auth.data?.users ?? []).map((u) => [u.id, u.last_sign_in_at ?? null]));
  return (check(rows) as Omit<UserRow, "last_sign_in_at">[]).map((u) => ({ ...u, last_sign_in_at: lastSignIn.get(u.id) ?? null }));
}

// ── Ingest form ──────────────────────────────────────────────────────────────
export type IngestOptions = {
  series: { id: string; name: string; licensor_id: string | null }[];
  licensors: { id: string; name: string; code: string | null; channel: { name: string; feed_enabled: boolean } | null }[];
  deals: (DealSummary & { licensor_id: string })[];
  genres: string[];
  countries: { code: string; name: string }[];
  channels: { id: string; name: string; feed_enabled: boolean; frequency_channel_id: number }[];
};

// Choices for the Ingest Titles form.
export async function ingestOptions(): Promise<IngestOptions> {
  const db = await dbAtRequest();
  const [series, licensors, genres, countries, deals, channels] = await Promise.all([
    db.from("series").select("id, name, licensor_id").is("deleted_at", null).order("name").limit(5000),
    db.from("licensors").select("id, name, code, channel:channels(name, feed_enabled)").is("deleted_at", null).order("name"),
    db.from("genres").select("name").order("name"),
    db.from("countries").select("code, name").order("name"),
    db.from("deals").select("id, licensor_id, counterparty, start_date, end_date").order("start_date", { ascending: false }),
    db.from("channels").select("id, name, feed_enabled, frequency_channel_id").order("name"),
  ]);
  return {
    channels: check(channels) as IngestOptions["channels"],
    series: check(series) as IngestOptions["series"],
    licensors: check(licensors) as unknown as IngestOptions["licensors"],
    deals: check(deals) as IngestOptions["deals"],
    genres: (check(genres) as { name: string }[]).map((g) => g.name),
    countries: (check(countries) as { code: string; name: string }[]).map((c) => ({ code: c.code.trim(), name: c.name })),
  };
}

// ── Edit pages ───────────────────────────────────────────────────────────────
export type LicensorDetail = { id: string; name: string; code: string | null; primary_channel_id: string | null };
export type ChannelOption = { id: string; name: string; feed_enabled: boolean };

// Frequency channels, for the licensor form's Primary channel.
export async function channelOptions(): Promise<ChannelOption[]> {
  return check(await (await dbAtRequest()).from("channels").select("id, name, feed_enabled").order("name")) as ChannelOption[];
}

export async function getLicensor(id: string): Promise<LicensorDetail | null> {
  return check(
    await (await dbAtRequest()).from("licensors").select("id, name, code, primary_channel_id").eq("id", id).is("deleted_at", null).maybeSingle(),
  ) as LicensorDetail | null;
}

// Choices for the Edit title / series forms.
export type EditOptions = Pick<IngestOptions, "licensors" | "deals" | "genres" | "countries">;

export async function editOptions(): Promise<EditOptions> {
  const db = await dbAtRequest();
  const [licensors, genres, countries, deals] = await Promise.all([
    db.from("licensors").select("id, name, code, channel:channels(name, feed_enabled)").is("deleted_at", null).order("name"),
    db.from("genres").select("name").order("name"),
    db.from("countries").select("code, name").order("name"),
    db.from("deals").select("id, licensor_id, counterparty, start_date, end_date").order("start_date", { ascending: false }),
  ]);
  return {
    licensors: check(licensors) as unknown as EditOptions["licensors"],
    deals: check(deals) as EditOptions["deals"],
    genres: (check(genres) as { name: string }[]).map((g) => g.name),
    countries: (check(countries) as { code: string; name: string }[]).map((c) => ({ code: c.code.trim(), name: c.name })),
  };
}
