import { ApiError, authorize, handler, readJson } from "@/lib/api";
import { updateSeries, deleteSeries } from "@/lib/series";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function idFrom(ctx: RouteContext<"/api/series/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new ApiError(404, "No series with this id.");
  return id.toLowerCase();
}

// PATCH /api/series/:id  { ...only the fields to change }  Empty values clear a field.
// Fields used in file paths / asset filenames can't change (see docs/API.md).
export const PATCH = handler(async (request, ctx: RouteContext<"/api/series/[id]">) => {
  await authorize(request);
  const id = await idFrom(ctx);
  const data = await updateSeries(id, await readJson(request));
  return Response.json({ data });
});

// DELETE /api/series/:id  Soft delete: the series is hidden, not removed.
export const DELETE = handler(async (request, ctx: RouteContext<"/api/series/[id]">) => {
  const { by } = await authorize(request);
  const data = await deleteSeries(await idFrom(ctx), by);
  return Response.json({ data });
});
