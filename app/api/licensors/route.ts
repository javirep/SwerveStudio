import { authorize, dbError, handler, readJson, throwIfErrors, validate, type Spec } from "@/lib/api";
import { db } from "@/lib/db";

const SPEC: Spec = {
  name: { type: "text", required: true, max: 200 },
  code: { type: "text", max: 10, pattern: [/^[A-Za-z0-9]{2,10}$/, "2–10 letters or digits (e.g. MEID)"] },
};

// POST /api/licensors  { "name": "Meidas Touch Network", "code": "MEID" }
export const POST = handler(async (request) => {
  await authorize(request);
  const { values, errors } = validate(await readJson(request), SPEC);
  throwIfErrors(errors);
  if (values.code) values.code = String(values.code).toUpperCase();

  const { data, error } = await db().from("licensors").insert(values).select().single();
  if (error) dbError(error);
  return Response.json({ data }, { status: 201 });
});
