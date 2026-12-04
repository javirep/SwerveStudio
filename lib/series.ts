import "server-only";
import {
  checkCountry, COUNTRY, dbError, newSlingId, RATINGS, resolveGenres, resolveLicensor, saveGenres, SLING_ID,
  throwIfErrors, validate, type Spec,
} from "./api";
import { db } from "./db";

export const SERIES_SPEC: Spec = {
  id: { type: "uuid" }, // Series GUID; generated when not given
  name: { type: "text", required: true, max: 300 },
  licensor_id: { type: "uuid" },
  licensor: { type: "text" }, // or the licensor's name or code
  sling_id: { type: "text", pattern: SLING_ID },
  tms_id: { type: "text" },
  synopsis: { type: "text", max: 250 },
  short_synopsis: { type: "text", max: 110 },
  release_date: { type: "date" },
  rating: { type: "text", oneOf: RATINGS },
  main_cast: { type: "text" },
  tags: { type: "textList" },
  genres: { type: "textList" }, // Roku genre names, in order
  country: { type: "text", pattern: COUNTRY },
  default_art_filename: { type: "text" },
  background_art_filename: { type: "text" },
  vertical_art_filename: { type: "text" },
  box_art_filename: { type: "text" },
  hero_art_filename: { type: "text" },
};

// Validates and saves a new series (and its genres). Throws ApiError for anything the caller got wrong.
// Used by POST /api/series and the Ingest page's Series tab.
export async function createSeries(body: Record<string, unknown>) {
  const { values, errors } = validate(body, SERIES_SPEC);
  throwIfErrors(errors);

  const { licensor, genres: genreNames, ...row } = values;
  row.licensor_id = await resolveLicensor(values.licensor_id, licensor);
  if (row.country) row.country = await checkCountry(row.country, "country");
  const genres = await resolveGenres(genreNames);
  // Generated when not given: Series GUID and Sling ID.
  row.id ??= crypto.randomUUID();
  row.sling_id ??= await newSlingId();

  const { data, error } = await db().from("series").insert(row).select().single();
  if (error) dbError(error);
  await saveGenres("series_genres", "series_id", "series", data.id, genres);
  return { ...data, genres: genres.map((g) => g.name) } as Record<string, unknown> & { id: string };
}
