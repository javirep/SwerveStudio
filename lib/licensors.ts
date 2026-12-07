import "server-only";
import {
  ApiError, countActive, dbError, hasAnyTitles, LOCKED_ID, lockErrors, notFound, softDelete, throwIfErrors, validate,
  validateUpdate, type Spec,
} from "./api";
import { db } from "./db";

export const LICENSOR_SPEC: Spec = {
  name: { type: "text", required: true, max: 200 },
  code: { type: "text", max: 10, pattern: [/^[A-Za-z0-9]{2,10}$/, "2–10 letters or digits (e.g. MEID)"] },
};

// Validates and saves a new licensor. Throws ApiError for anything the caller got wrong.
// Used by POST /api/licensors and the Ingest page's Licensor tab.
export async function createLicensor(body: Record<string, unknown>) {
  const { values, errors } = validate(body, LICENSOR_SPEC);
  throwIfErrors(errors);
  if (values.code) values.code = String(values.code).toUpperCase();

  const { data, error } = await db().from("licensors").insert(values).select().single();
  if (error) dbError(error);
  return data as Record<string, unknown> & { id: string; name: string };
}

const LICENSOR_HAS_TITLES = "Can't be changed once the licensor has titles: it's part of their file paths and asset filenames.";

// Name and code are free until the licensor has titles (no files yet).
export async function lockedLicensorFields(id: string): Promise<Record<string, string>> {
  const naming: Record<string, string> = (await hasAnyTitles("licensor_id", id)) ? { name: LICENSOR_HAS_TITLES, code: LICENSOR_HAS_TITLES } : {};
  return { id: LOCKED_ID, ...naming };
}

// Changes the given fields of an active licensor. Used by PATCH /api/licensors/:id and the Edit licensor page.
export async function updateLicensor(id: string, body: Record<string, unknown>) {
  const cur = await db().from("licensors").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (cur.error) dbError(cur.error);
  if (!cur.data) throw notFound("licensor");
  const current = cur.data as Record<string, unknown>;

  const { values, errors } = validateUpdate(body, LICENSOR_SPEC, ["id"]);
  throwIfErrors(errors);
  if (values.code) values.code = String(values.code).toUpperCase();
  if ("id" in body) values.id = body.id;
  const locked = await lockedLicensorFields(id);
  throwIfErrors(lockErrors(values, current, locked));
  for (const key of Object.keys(locked)) delete values[key];
  if (!Object.keys(values).length) return current;

  const { data, error } = await db().from("licensors").update(values).eq("id", id).select().single();
  if (error) dbError(error);
  return data as Record<string, unknown>;
}

// Refused while the licensor has active series or titles.
export async function deleteLicensor(id: string, by: string) {
  const [series, titles] = await Promise.all([countActive("series", "licensor_id", id), countActive("titles", "licensor_id", id)]);
  if (series || titles) {
    const parts = [series && `${series} series`, titles && `${titles} title${titles === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
    throw new ApiError(409, `This licensor still has ${parts}. Delete them first.`);
  }
  return softDelete("licensors", "licensor", id, by);
}
