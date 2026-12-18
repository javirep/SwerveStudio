import { authorize, handler, readJson } from "@/lib/api";
import { actorFor, failureJson } from "@/lib/ingest-tracker/api";
import { updateFailure } from "@/lib/ingest-tracker/store";

// PATCH /api/ingest-tracker/failures/:ref  { "status": "resolved" | "open", "note"?: "Retry succeeded" }  ref = FAIL-0007 or 7
export const PATCH = handler(async (request, ctx: RouteContext<"/api/ingest-tracker/failures/[ref]">) => {
  const { by } = await authorize(request);
  const body = await readJson(request);
  const data = await updateFailure((await ctx.params).ref, { status: body.status, note: body.note }, actorFor(request, by));
  return Response.json({ data: failureJson(data) });
});
