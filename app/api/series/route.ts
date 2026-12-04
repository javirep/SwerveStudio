import {
  authorize, checkCountry, dbError, handler, RATINGS, readJson, resolveGenres, resolveLicensor, saveGenres,
  SLING_ID, COUNTRY, throwIfErrors, validate, type Spec,
} from "@/lib/api";
import { db } from "@/lib/db";

const SPEC: Spec = {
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

// POST /api/series  { "name": "...", "licensor": "MEID", "genres": ["news"], ... }
export const POST = handler(async (request) => {
  await authorize(request);
  const { values, errors } = validate(await readJson(request), SPEC);
  throwIfErrors(errors);

  const { licensor, genres: genreNames, ...row } = values;
  row.licensor_id = await resolveLicensor(values.licensor_id, licensor);
  if (row.country) row.country = await checkCountry(row.country, "country");
  const genres = await resolveGenres(genreNames);
  row.id ??= crypto.randomUUID();

  const { data, error } = await db().from("series").insert(row).select().single();
  if (error) dbError(error);
  await saveGenres("series_genres", "series_id", "series", data.id, genres);
  return Response.json({ data: { ...data, genres: genres.map((g) => g.name) } }, { status: 201 });
});
