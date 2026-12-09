import { authorize, handler, readJson } from "@/lib/api";
import { createTitle } from "@/lib/titles";

// POST /api/titles  { "title": "...", "type": "Series", "series_id": "...", "season_number": 1, ... }
// Fields and rules: lib/titles.ts (TITLE_SPEC) and docs/API.md.
// Checking and moving the title's files in Wasabi can take a while for big videos.
export const maxDuration = 300;
export const POST = handler(async (request) => {
  const { by } = await authorize(request);
  const data = await createTitle(await readJson(request), { by, source: "api" });
  return Response.json({ data }, { status: 201 });
});
