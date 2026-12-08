import { connection } from "next/server";
import { authorize, handler } from "@/lib/api";
import { searchVodTitles } from "@/lib/vod/search";

// GET /api/vod/titles?licensor=&series=&series_id=&title=&type=&ids=a,b&limit=&offset=&platform=roku&status=avails_sent|untracked: titles to put in an avails / MDU file.
export const GET = handler(async (request) => {
  await connection(); // per request (auth), never prerendered
  await authorize(request, "viewer");
  const p = new URL(request.url).searchParams;
  const get = (k: string) => p.get(k)?.trim() || undefined;
  const ids = get("ids")?.split(/[\s,]+/).filter(Boolean);
  const { rows, truncated, total, offset } = await searchVodTitles({
    licensor: get("licensor"), series: get("series"), series_id: get("series_id"), title: get("title"), type: get("type"), ids,
    limit: Number(get("limit")) || undefined, offset: Number(get("offset")) || undefined,
    platform: get("platform"), status: get("status"),
  });
  return Response.json({ data: rows, truncated, total, offset });
});
