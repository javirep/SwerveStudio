import { authorize, handler, readJson } from "@/lib/api";
import { createSeries } from "@/lib/series";

// POST /api/series  { "name": "...", "licensor": "MEID", "genres": ["news"], ... }
// Fields and rules: lib/series.ts (SERIES_SPEC) and docs/API.md.
export const POST = handler(async (request) => {
  await authorize(request);
  const data = await createSeries(await readJson(request));
  return Response.json({ data }, { status: 201 });
});
