import { authorize, handler } from "@/lib/api";
import { numParam } from "@/lib/ingest-tracker/api";
import { recentActivity } from "@/lib/ingest-tracker/store";
import { parseEpisodeRef } from "@/lib/ingest-tracker/shared";

// GET /api/ingest-tracker/activity?limit=100&episode=ING-0042  Newest first (limit ≤ 500).
export const GET = handler(async (request) => {
  await authorize(request, "viewer");
  const p = new URL(request.url).searchParams;
  const episodeId = p.get("episode") ? parseEpisodeRef(p.get("episode")) ?? -1 : undefined;
  return Response.json({ data: await recentActivity({ limit: numParam(p.get("limit"), "limit"), episodeId }) });
});
