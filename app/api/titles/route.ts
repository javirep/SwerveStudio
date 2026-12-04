import { authorize, handler, readJson } from "@/lib/api";
import { createTitle } from "@/lib/titles";

// POST /api/titles  { "title": "...", "type": "Series", "series_id": "...", "season_number": 1, ... }
// Fields and rules: lib/titles.ts (TITLE_SPEC) and docs/API.md.
export const POST = handler(async (request) => {
  await authorize(request);
  const data = await createTitle(await readJson(request));
  return Response.json({ data }, { status: 201 });
});
