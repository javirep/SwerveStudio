import "server-only";
import { dbError, throwIfErrors, validate, type Spec } from "./api";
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
