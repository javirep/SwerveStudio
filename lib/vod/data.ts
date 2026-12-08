import "server-only";
import { ApiError, dbError } from "../api";
import { db } from "../db";
import type { SeriesModel, VideoModel } from "./model";

// Loads titles (with their series, licensor, deal and genres) from the database into the shape the templates read.

const s = (v: unknown) => (v == null ? "" : String(v));
const day = (v: unknown) => (v ? String(v).slice(0, 10) : "");
const list = (v: unknown) => (Array.isArray(v) ? v.filter(Boolean).join(", ") : s(v));
const genres = (rows: { position: number; genre: { name: string } | null }[] | null) =>
  [...(rows ?? [])].sort((a, b) => a.position - b.position).map((g) => g.genre?.name).filter(Boolean).join(", ");
// Same order as the Master Tracker used: "US, CA, GB".
const ORDER = ["WW", "US", "CA", "GB", "MX", "BR"];
const territories = (v: string[] | null | undefined) =>
  [...(v ?? [])].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99)).join(", ");
const flag = (v: unknown) => (v == null ? "" : v ? "TRUE" : "FALSE");

type TitleRow = Record<string, unknown> & {
  id: string; series_id: string | null;
  licensor: { name: string } | null;
  deal: { start_date: string | null; end_date: string | null; territories: string[] | null; branded_rights: boolean | null; unbranded_rights: boolean | null; third_party_linear_rights: boolean | null } | null;
  genres: { position: number; genre: { name: string } | null }[] | null;
};
type SeriesRow = Record<string, unknown> & {
  id: string; licensor: { name: string } | null; genres: { position: number; genre: { name: string } | null }[] | null;
};

async function inChunks<T>(ids: string[], fetch: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 200) out.push(...(await fetch(ids.slice(i, i + 200))));
  return out;
}

function toSeries(r: SeriesRow): SeriesModel {
  return {
    id: r.id,
    seriesName: s(r.name),
    seriesLicensor: s(r.licensor?.name),
    seriesSlingId: s(r.sling_id),
    seriesSynopsis: s(r.synopsis),
    seriesShortSynopsis: s(r.short_synopsis),
    seriesReleaseDate: day(r.release_date),
    seriesRating: s(r.rating),
    seriesGenre: genres(r.genres),
    seriesTags: list(r.tags),
    seriesArtFilename: s(r.default_art_filename),
    seriesVerticalArtFilename: s(r.vertical_art_filename),
    seriesTextlessArtFilename: s(r.background_art_filename),
    seriesBoxArtFilename: s(r.box_art_filename),
    seriesHeroArtFilename: s(r.hero_art_filename),
    seriesTMSID: s(r.tms_id),
  };
}

function toVideo(r: TitleRow, series?: SeriesModel): VideoModel {
  const asset = s(r.asset_filename);
  return {
    id: r.id,
    guid: r.id,
    title: s(r.title),
    licensor: s(r.licensor?.name),
    type: s(r.type),
    synopsis: s(r.synopsis),
    shortSynopsis: s(r.short_synopsis),
    seriesTitle: series?.seriesName ?? "",
    series,
    season: s(r.season_number),
    episode: s(r.episode_number),
    rating: s(r.rating),
    duration: r.duration_minutes == null ? "" : String(Math.round(Number(r.duration_minutes))),
    releaseDate: day(r.release_date),
    countryOfOrigin: s(r.country_of_origin),
    genre: genres(r.genres),
    tags: list(r.tags),
    mainCast: s(r.main_cast),
    filePath: s(r.file_path),
    videoFilename: asset && `${asset}.mp4`,
    originalVideoFilename: s(r.original_video_filename),
    captionsFilename: asset && `${asset}.srt`,
    originalCaptionsFilename: s(r.original_captions_filename),
    artFilename: asset && `${asset}.jpg`,
    originalArtFilename: s(r.original_art_filename),
    textlessArtFilename: s(r.textless_art_filename),
    verticalArtFilename: s(r.vertical_art_filename),
    women: r.women ? "TRUE" : "FALSE",
    TMSID: s(r.tms_id),
    adBreaks: list(r.ad_break_frames),
    slingCategory: s(r.sling_category),
    slingId: s(r.sling_id),
    dealId: s(r.deal_id),
    rightsStart: day(r.deal?.start_date),
    rightsEnd: day(r.deal?.end_date),
    rightsTerritory: territories(r.deal?.territories),
    brandedVOD: flag(r.deal?.branded_rights),
    unbrandedVOD: flag(r.deal?.unbranded_rights),
    thirdPartyLinear: flag(r.deal?.third_party_linear_rights),
  };
}

// The given active titles, in the given order. Unknown or deleted ids are a 400 naming them.
export async function loadVideos(ids: string[]): Promise<VideoModel[]> {
  const unique = [...new Set(ids)];
  const rows = await inChunks(unique, async (chunk) => {
    const { data, error } = await db()
      .from("titles")
      .select("*, licensor:licensors(name), deal:deals(start_date, end_date, territories, branded_rights, unbranded_rights, third_party_linear_rights), genres:title_genres(position, genre:genres(name))")
      .in("id", chunk)
      .is("deleted_at", null);
    if (error) dbError(error);
    return data as TitleRow[];
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const missing = unique.filter((id) => !byId.has(id));
  if (missing.length) throw new ApiError(400, "Some titles weren't found.", { title_ids: `No active title with id ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` and ${missing.length - 5} more` : ""}.` });

  const seriesIds = [...new Set(rows.map((r) => r.series_id).filter((v): v is string => !!v))];
  const series = await inChunks(seriesIds, async (chunk) => {
    const { data, error } = await db()
      .from("series")
      .select("*, licensor:licensors(name), genres:series_genres(position, genre:genres(name))")
      .in("id", chunk);
    if (error) dbError(error);
    return data as SeriesRow[];
  });
  const seriesById = new Map(series.map((r) => [r.id, toSeries(r)]));
  return unique.map((id) => {
    const r = byId.get(id)!;
    return toVideo(r, r.series_id ? seriesById.get(r.series_id) : undefined);
  });
}
