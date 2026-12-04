import "server-only";
import {
  ApiError, checkCountry, dbError, RATINGS, resolveGenres, resolveLicensor, saveGenres, SLING_ID, COUNTRY,
  throwIfErrors, validate, type Spec,
} from "./api";
import { db } from "./db";
import { assetFilename, filePath } from "./naming";
import { randomInt } from "node:crypto";

export const TITLE_TYPES = ["Movie", "Series", "Event", "Live Event"] as const;
export const SLING_CATEGORIES = ["MMA", "Bare Knuckle", "Boxing", "Movies / Documentries", "Pub Sports", "Other Sports", "Podcasts"] as const;

export const TITLE_SPEC: Spec = {
  id: { type: "uuid" }, // Title GUID; generated when not given
  title: { type: "text", required: true, max: 300 },
  type: { type: "text", oneOf: TITLE_TYPES },
  series_id: { type: "uuid" },
  season_number: { type: "int", min: 0 },
  episode_number: { type: "int", min: 0 },
  licensor_id: { type: "uuid" },
  licensor: { type: "text" }, // or the licensor's name or code; defaults to the series' licensor
  synopsis: { type: "text", max: 250 },
  short_synopsis: { type: "text", max: 110 },
  rating: { type: "text", oneOf: RATINGS },
  duration_minutes: { type: "number", min: 0 },
  release_date: { type: "date" },
  country_of_origin: { type: "text", pattern: COUNTRY },
  tags: { type: "textList" },
  genres: { type: "textList" }, // Roku genre names, in order
  main_cast: { type: "text" },
  file_path: { type: "text" },
  asset_filename: { type: "text" },
  original_video_filename: { type: "text" },
  original_captions_filename: { type: "text" },
  original_art_filename: { type: "text" },
  textless_art_filename: { type: "text" },
  vertical_art_filename: { type: "text" },
  women: { type: "bool" },
  tms_id: { type: "text" },
  ad_break_frames: { type: "textList", pattern: [/^\d{2}:[0-5]\d:[0-5]\d;[0-2]\d$/, "a timecode HH:MM:SS;FF"] },
  sling_id: { type: "text", pattern: SLING_ID },
  sling_category: { type: "text", oneOf: SLING_CATEGORIES },
  analytics_category: { type: "text" },
  deal_id: { type: "uuid" }, // deals.id
};

// Validates and saves a new title (and its genres). Throws ApiError for anything the caller got wrong.
// Used by POST /api/titles and the Ingest Titles form.
export async function createTitle(body: Record<string, unknown>) {
  const { values, errors } = validate(body, TITLE_SPEC);
  throwIfErrors(errors);

  const { licensor, genres: genreNames, ...row } = values;
  let series: { id: string; name: string; licensor_id: string | null } | null = null;
  if (row.series_id) {
    const res = await db().from("series").select("id, name, licensor_id").eq("id", row.series_id as string).maybeSingle();
    if (res.error) dbError(res.error);
    if (!res.data) throw new ApiError(400, "Some fields are invalid.", { series_id: "No series with this id." });
    series = res.data;
  }
  if (row.deal_id) {
    const res = await db().from("deals").select("id").eq("id", row.deal_id as string).maybeSingle();
    if (res.error) dbError(res.error);
    if (!res.data) throw new ApiError(400, "Some fields are invalid.", { deal_id: "No deal with this id." });
  }
  row.licensor_id = (await resolveLicensor(values.licensor_id, licensor)) ?? series?.licensor_id ?? null;
  if (row.country_of_origin) row.country_of_origin = await checkCountry(row.country_of_origin, "country_of_origin");
  const genres = await resolveGenres(genreNames);

  // Generated when not given: Title GUID, Sling ID, and the Master Tracker's asset filename / file path.
  row.id ??= crypto.randomUUID();
  row.sling_id ??= await newSlingId();
  if (!row.asset_filename || !row.file_path) {
    let lic: { name: string; code: string | null } | null = null;
    if (row.licensor_id) {
      const res = await db().from("licensors").select("name, code").eq("id", row.licensor_id as string).single();
      if (res.error) dbError(res.error);
      lic = res.data;
    }
    const naming = {
      title: String(row.title), licensor: lic, seriesName: series?.name,
      season: row.season_number as number | undefined, episode: row.episode_number as number | undefined,
    };
    row.asset_filename ??= assetFilename(naming);
    row.file_path ??= filePath(naming);
  }

  const { data, error } = await db().from("titles").insert(row).select().single();
  if (error) dbError(error);
  await saveGenres("title_genres", "title_id", "titles", data.id, genres);
  return { ...data, genres: genres.map((g) => g.name) } as Record<string, unknown> & { id: string };
}

// A random 12-digit Sling ID not used by any title, archived title or series.
async function newSlingId(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const id = String(randomInt(100_000, 1_000_000)) + String(randomInt(0, 1_000_000)).padStart(6, "0");
    const taken = await Promise.all(
      ["titles", "archived_titles", "series"].map((t) => db().from(t).select("sling_id", { head: true, count: "exact" }).eq("sling_id", id)),
    );
    for (const r of taken) if (r.error) dbError(r.error);
    if (taken.every((r) => !r.count)) return id;
  }
  throw new Error("Couldn't find an unused Sling ID.");
}
