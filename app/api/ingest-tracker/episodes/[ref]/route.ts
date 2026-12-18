import { authorize, handler, readJson } from "@/lib/api";
import { actorFor, episodeFromRef, episodeJson, failureJson } from "@/lib/ingest-tracker/api";
import { deleteEpisode, listFailures, recentActivity, studioTitleFor, updateEpisodes } from "@/lib/ingest-tracker/store";

type Ctx = RouteContext<"/api/ingest-tracker/episodes/[ref]">;

// GET /api/ingest-tracker/episodes/:ref  ref = ING-0042, 42, or the episode's GUID.
//   The episode with its failures, its last 50 activity entries and its Titles Tracker title as studio_title (if any).
export const GET = handler(async (request, ctx: Ctx) => {
  await authorize(request, "viewer");
  const e = await episodeFromRef((await ctx.params).ref);
  const [failures, activity, title] = await Promise.all([listFailures({ episodeId: e.id }), recentActivity({ episodeId: e.id, limit: 50 }), studioTitleFor(e.guid)]);
  return Response.json({ data: { ...episodeJson(e), failures: failures.map(failureJson), activity, studio_title: title } });
});

// PATCH /api/ingest-tracker/episodes/:ref  { status?, priority?, task_type?, assignee?, program_id?, updated_in_mt?, notes?, … }
//   Setting program_id also sets program_created. Unticking updated_in_mt stops the titles check from ticking it again.
export const PATCH = handler(async (request, ctx: Ctx) => {
  const { by } = await authorize(request);
  const e = await episodeFromRef((await ctx.params).ref);
  const [data] = await updateEpisodes([e.id], await readJson(request), actorFor(request, by));
  return Response.json({ data: episodeJson(data) });
});

// DELETE /api/ingest-tracker/episodes/:ref  Removes the episode (its failures and activity stay, unlinked).
export const DELETE = handler(async (request, ctx: Ctx) => {
  const { by } = await authorize(request);
  const e = await episodeFromRef((await ctx.params).ref);
  return Response.json({ data: await deleteEpisode(e.id, actorFor(request, by)) });
});
