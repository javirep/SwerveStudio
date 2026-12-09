import { ApiError, authorize, handler } from "@/lib/api";
import { createTitle } from "@/lib/titles";

// POST /api/titles  { "title": "...", "type": "Series", "series_id": "...", "season_number": 1, ... }
//               or  [ { ...title 1 }, { ...title 2 } ]   (up to 50, saved one after the other)
// Fields and rules: lib/titles.ts (TITLE_SPEC) and docs/API.md.
// Checking and moving the title's files in Wasabi can take a while for big videos.
export const maxDuration = 300;
export const POST = handler(async (request) => {
  const { by } = await authorize(request);
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    throw new ApiError(415, "Send the body as JSON (Content-Type: application/json).");
  const body: unknown = await request.json().catch(() => {
    throw new ApiError(400, "The body isn't valid JSON.");
  });
  const isObject = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);

  if (!Array.isArray(body)) {
    if (!isObject(body)) throw new ApiError(400, "The body must be a JSON object, or a list of them.");
    return Response.json({ data: await createTitle(body, { by, source: "api" }) }, { status: 201 });
  }
  if (!body.length || body.length > 50) throw new ApiError(400, "Send between 1 and 50 titles.");
  // Each title is saved or refused on its own; the response lists them in order.
  const results = [];
  for (const [index, item] of body.entries()) {
    try {
      if (!isObject(item)) throw new ApiError(400, "Each title must be a JSON object.");
      results.push({ index, status: 201, data: await createTitle(item, { by, source: "api" }) });
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      results.push({ index, status: e.status, error: e.message, ...(e.details === undefined ? {} : { details: e.details }) });
    }
  }
  const created = results.filter((r) => r.status === 201).length;
  return Response.json({ data: results, created, failed: results.length - created }, { status: created === results.length ? 201 : 207 });
});
