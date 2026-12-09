import { ApiError, authorize, handler } from "@/lib/api";
import { sendToFrequency } from "@/lib/frequency-feeds";
import { isUuid } from "@/lib/params";

// POST /api/titles/:id/frequency: add the title to its licensor's primary channel MRSS feed and republish the feed.
// Sending a title that's already in the feed just republishes it.
export const maxDuration = 300;
export const POST = handler<RouteContext<"/api/titles/[id]/frequency">>(async (request, ctx) => {
  const { by } = await authorize(request);
  const { id } = await ctx.params;
  if (!isUuid(id)) throw new ApiError(404, "No title with this id.");
  const [data] = await sendToFrequency([id], by, "api");
  return Response.json({ data });
});
