import { ApiError, authorize, handler, readJson } from "@/lib/api";
import { updateTitle, deleteTitle } from "@/lib/titles";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
async function idFrom(ctx: RouteContext<"/api/titles/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) throw new ApiError(404, "No title with this id.");
  return id.toLowerCase();
}

// PATCH /api/titles/:id  { ...only the fields to change }  Empty values clear a field.
// Fields used in file paths / asset filenames can't change (see docs/API.md).
export const PATCH = handler(async (request, ctx: RouteContext<"/api/titles/[id]">) => {
  await authorize(request);
  const id = await idFrom(ctx);
  const data = await updateTitle(id, await readJson(request));
  return Response.json({ data });
});

// DELETE /api/titles/:id  Soft delete: the title is hidden, not removed.
export const DELETE = handler(async (request, ctx: RouteContext<"/api/titles/[id]">) => {
  const { by } = await authorize(request);
  const data = await deleteTitle(await idFrom(ctx), by);
  return Response.json({ data });
});
