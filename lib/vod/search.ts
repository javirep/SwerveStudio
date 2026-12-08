import "server-only";
import { ApiError, dbError } from "../api";
import { db } from "../db";
import { listPlatforms, resolvePlatformStatus } from "../platforms";

// Title search for the VOD page and API: which titles can go into an avails/MDU file.

export type VodTitleRow = {
  id: string; title: string; type: string | null; licensor: string | null; series: string | null; series_id: string | null;
  season: number | null; episode: number | null; release_date: string | null;
  rights_start: string | null; rights_end: string | null; territories: string[];
  platform_status: string | null; // label on the filtered platform, when filtering by platform
};

export type VodSearch = {
  licensor?: string; series?: string; series_id?: string; title?: string; type?: string; ids?: string[]; limit?: number; offset?: number;
  platform?: string; // slug or name
  status?: string;   // code or label on that platform, or "untracked"
};

const like = (v: string) => `%${v.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
export const MAX_SEARCH = 2000;

export type VodSearchResult = { rows: VodTitleRow[]; truncated: boolean; total: number; offset: number };

export async function searchVodTitles(q: VodSearch): Promise<VodSearchResult> {
  const limit = Math.min(Math.max(q.limit ?? 500, 1), MAX_SEARCH);
  const offset = Math.max(Math.floor(q.offset ?? 0), 0);
  // Platform status filter: titles with that status, or with no status ("untracked"), on the platform.
  let platform: Awaited<ReturnType<typeof listPlatforms>>[number] | null = null;
  let statusId: string | null = null;
  if (q.platform) {
    const untracked = q.status?.toLowerCase() === "untracked";
    const r = resolvePlatformStatus(await listPlatforms(), q.platform, untracked ? null : q.status || null);
    platform = r.platform;
    statusId = r.status?.id ?? null;
    if (untracked) statusId = "untracked";
  }
  const tpEmbed = platform ? `, tp:title_platforms${statusId && statusId !== "untracked" ? "!inner" : ""}(platform_id, status_id)` : "";
  let query = db()
    .from("titles")
    // Titles without a licensor are only left out when filtering by licensor.
    .select(`id, title, type, series_id, season_number, episode_number, release_date, licensor:licensors${q.licensor ? "!inner" : ""}(name), deal:deals(start_date, end_date, territories)${tpEmbed}`, { count: "exact" })
    .is("deleted_at", null);
  if (platform) {
    query = query.eq("tp.platform_id", platform.id);
    if (statusId === "untracked") query = query.is("tp", null);
    else if (statusId) query = query.eq("tp.status_id", statusId);
  }
  if (q.ids?.length) query = query.in("id", q.ids.slice(0, MAX_SEARCH));
  if (q.licensor) query = query.ilike("licensors.name", like(q.licensor));
  if (q.series_id) query = query.eq("series_id", q.series_id);
  if (q.series) {
    const { data, error } = await db().from("series").select("id").ilike("name", like(q.series)).is("deleted_at", null).limit(500);
    if (error) dbError(error);
    const ids = (data ?? []).map((r) => r.id as string);
    if (!ids.length) return { rows: [], truncated: false, total: 0, offset };
    query = query.in("series_id", ids);
  }
  if (q.title) query = query.ilike("title", like(q.title));
  if (q.type) query = query.eq("type", q.type);
  const { data, error, count } = await query
    .order("release_date", { ascending: false, nullsFirst: false })
    .order("episode_number", { ascending: true, nullsFirst: true })
    .order("id")
    .range(offset, offset + limit - 1);
  if (error?.code === "PGRST103") throw new ApiError(400, "Some fields are invalid.", { offset: "Past the last matching title." });
  if (error) dbError(error);
  type Raw = {
    id: string; title: string; type: string | null; series_id: string | null; season_number: number | null; episode_number: number | null;
    release_date: string | null; licensor: { name: string } | null;
    deal: { start_date: string | null; end_date: string | null; territories: string[] | null } | null;
    tp?: { platform_id: string; status_id: string }[] | null;
  };
  const statusLabel = new Map(platform?.statuses.map((x) => [x.id, x.label]) ?? []);
  const raw = (data ?? []) as unknown as Raw[];
  // titles.series_id has no foreign key, so series names are looked up separately.
  const seriesIds = [...new Set(raw.map((r) => r.series_id).filter((v): v is string => !!v))];
  const names = new Map<string, string>();
  for (let i = 0; i < seriesIds.length; i += 200) {
    const res = await db().from("series").select("id, name").in("id", seriesIds.slice(i, i + 200));
    if (res.error) dbError(res.error);
    for (const r of res.data ?? []) names.set(r.id as string, r.name as string);
  }
  const rows = raw.map((r) => ({
    id: r.id, title: r.title, type: r.type, licensor: r.licensor?.name ?? null, series: r.series_id ? names.get(r.series_id) ?? null : null, series_id: r.series_id,
    season: r.season_number, episode: r.episode_number, release_date: r.release_date?.slice(0, 10) ?? null,
    rights_start: r.deal?.start_date?.slice(0, 10) ?? null, rights_end: r.deal?.end_date?.slice(0, 10) ?? null, territories: r.deal?.territories ?? [],
    platform_status: platform ? (r.tp?.[0] ? statusLabel.get(r.tp[0].status_id) ?? null : null) : null,
  }));
  const total = count ?? offset + rows.length;
  return { rows, truncated: offset + rows.length < total, total, offset };
}

// Title ids for a generate request: explicit ids, or every active title of a series / licensor.
export async function resolveTitleIds(body: Record<string, unknown>): Promise<string[]> {
  const ids = body.title_ids;
  if (ids !== undefined) {
    if (!Array.isArray(ids) || !ids.every((x) => typeof x === "string")) throw new ApiError(400, "Some fields are invalid.", { title_ids: "A list of Title GUIDs." });
    return ids as string[];
  }
  const series_id = typeof body.series_id === "string" ? body.series_id : undefined;
  const licensor = typeof body.licensor === "string" ? body.licensor : undefined;
  if (!series_id && !licensor) throw new ApiError(400, "Say which titles.", { title_ids: "Send title_ids, series_id or licensor." });
  const { rows, truncated } = await searchVodTitles({ series_id, licensor, limit: MAX_SEARCH });
  if (truncated) throw new ApiError(400, "Too many titles.", { title_ids: `More than ${MAX_SEARCH} titles match; send title_ids instead.` });
  return rows.map((r) => r.id);
}
