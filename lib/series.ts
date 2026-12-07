import "server-only";
import {
  ApiError, checkCountry, countActive, COUNTRY, dbError, genreNames, hasAnyTitles, LOCKED_ID, lockErrors, newSlingId, notFound,
  RATINGS, replaceGenres, resolveGenres, resolveLicensor, saveGenres, SLING_ID, softDelete, throwIfErrors, validate,
  validateUpdate, type Spec,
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
  tags: { type: "textList", clearAs: "emptyList" }, // not null in the database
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

const SERIES_HAS_TITLES = "Can't be changed once the series has titles: it's part of their file paths and asset filenames.";

// Fields an update can't change. Name and licensor are free until the series has titles (no files yet).
export async function lockedSeriesFields(id: string): Promise<Record<string, string>> {
  const naming: Record<string, string> = (await hasAnyTitles("series_id", id)) ? { name: SERIES_HAS_TITLES, licensor_id: SERIES_HAS_TITLES } : {};
  return { id: LOCKED_ID, sling_id: LOCKED_ID, ...naming };
}

// Changes the given fields of an active series. Used by PATCH /api/series/:id and the Edit series page.
export async function updateSeries(id: string, body: Record<string, unknown>) {
  const cur = await db().from("series").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (cur.error) dbError(cur.error);
  if (!cur.data) throw notFound("series");
  const current = cur.data as Record<string, unknown>;

  const { values, errors } = validateUpdate(body, SERIES_SPEC);
  throwIfErrors(errors);
  if ("licensor" in values) {
    values.licensor_id = values.licensor ? await resolveLicensor(undefined, values.licensor) : null;
    delete values.licensor;
  } else if (values.licensor_id) {
    values.licensor_id = await resolveLicensor(values.licensor_id, undefined);
  }
  const locked = await lockedSeriesFields(id);
  throwIfErrors(lockErrors(values, current, locked));
  for (const key of Object.keys(locked)) delete values[key];

  const { genres: names, ...row } = values;
  if (row.country) row.country = await checkCountry(row.country, "country");
  const genres = names === undefined ? undefined : await resolveGenres(names);

  let data = current;
  if (Object.keys(row).length) {
    const res = await db().from("series").update(row).eq("id", id).select().single();
    if (res.error) dbError(res.error);
    data = res.data;
  }
  if (genres) await replaceGenres("series_genres", "series_id", id, genres);
  return { ...data, genres: genres ? genres.map((g) => g.name) : await genreNames("series_genres", "series_id", id) };
}

// Refused while the series has active titles, so no title points at a hidden series.
export async function deleteSeries(id: string, by: string) {
  const titles = await countActive("titles", "series_id", id);
  if (titles) throw new ApiError(409, `This series still has ${titles} title${titles === 1 ? "" : "s"}. Delete them first.`);
  return softDelete("series", "series", id, by);
}
