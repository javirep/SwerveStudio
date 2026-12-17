import { ApiError, authorize, handler, readJson } from "@/lib/api";
import { actorFor, episodeJson } from "@/lib/ingest-tracker/api";
import { updateEpisodes } from "@/lib/ingest-tracker/store";

// POST /api/ingest-tracker/episodes/bulk  { "ids": ["ING-0042", 43], "patch": { "assignee": "Duline", "priority": "High" } }
export const POST = handler(async (request) => {
  const { by } = await authorize(request);
  const body = await readJson(request);
  if (!Array.isArray(body.ids) || !body.ids.length) throw new ApiError(400, "ids must be a non-empty list of episode ids.");
  if (body.ids.length > 500) throw new ApiError(400, "Change at most 500 episodes at a time.");
  if (!body.patch || typeof body.patch !== "object" || Array.isArray(body.patch)) throw new ApiError(400, "patch must be an object of fields to change.");
  const rows = await updateEpisodes(body.ids, body.patch as Record<string, unknown>, actorFor(request, by));
  return Response.json({ data: rows.map(episodeJson) });
});
