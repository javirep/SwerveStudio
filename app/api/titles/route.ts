import {
  ApiError, authorize, checkCountry, dbError, handler, RATINGS, readJson, resolveGenres, resolveLicensor, saveGenres,
  SLING_ID, COUNTRY, throwIfErrors, validate, type Spec,
} from "@/lib/api";
import { db } from "@/lib/db";

const SPEC: Spec = {
  id: { type: "uuid" }, // Title GUID; generated when not given
  title: { type: "text", required: true, max: 300 },
  type: { type: "text", oneOf: ["Movie", "Series", "Event", "Live Event"] },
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
  sling_category: {
    type: "text",
    oneOf: ["MMA", "Bare Knuckle", "Boxing", "Movies / Documentries", "Pub Sports", "Other Sports", "Podcasts"],
  },
  analytics_category: { type: "text" },
  deal_id: { type: "text" },
};

// POST /api/titles  { "title": "...", "type": "Series", "series_id": "...", "season_number": 1, ... }
export const POST = handler(async (request) => {
  await authorize(request);
  const { values, errors } = validate(await readJson(request), SPEC);
  throwIfErrors(errors);

  const { licensor, genres: genreNames, ...row } = values;
  let seriesLicensor: string | null = null;
  if (row.series_id) {
    const { data: series, error } = await db().from("series").select("id, licensor_id").eq("id", row.series_id as string).maybeSingle();
    if (error) dbError(error);
    if (!series) throw new ApiError(400, "Some fields are invalid.", { series_id: "No series with this id." });
    seriesLicensor = series.licensor_id;
  }
  row.licensor_id = (await resolveLicensor(values.licensor_id, licensor)) ?? seriesLicensor;
  if (row.country_of_origin) row.country_of_origin = await checkCountry(row.country_of_origin, "country_of_origin");
  const genres = await resolveGenres(genreNames);
  row.id ??= crypto.randomUUID();

  const { data, error } = await db().from("titles").insert(row).select().single();
  if (error) dbError(error);
  await saveGenres("title_genres", "title_id", "titles", data.id, genres);
  return Response.json({ data: { ...data, genres: genres.map((g) => g.name) } }, { status: 201 });
});
