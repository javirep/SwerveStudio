import { authorize, handler, readJson } from "@/lib/api";
import { createLicensor } from "@/lib/licensors";

// POST /api/licensors  { "name": "Meidas Touch Network", "code": "MEID" }
// Fields and rules: lib/licensors.ts (LICENSOR_SPEC) and docs/API.md.
export const POST = handler(async (request) => {
  await authorize(request);
  const data = await createLicensor(await readJson(request));
  return Response.json({ data }, { status: 201 });
});
