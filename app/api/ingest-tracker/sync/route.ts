import { ApiError, authorize, handler } from "@/lib/api";
import { actorFor } from "@/lib/ingest-tracker/api";
import { jobStates, runDueSyncs, type Job } from "@/lib/ingest-tracker/sync";

// The Frequency sync alone may take ~45 s (Frequency's rate limit spaces its calls 3 s apart).
export const maxDuration = 300;

// GET /api/ingest-tracker/sync  Last run of each background sync.
export const GET = handler(async (request) => {
  await authorize(request, "viewer");
  return Response.json({ data: await jobStates() });
});

// POST /api/ingest-tracker/sync  {}  runs whichever syncs are due (feeds every 15 min, frequency and titles every 30).
//   { "jobs": ["feeds"] } runs those now even if not due. Meant for a scheduler (cron) with the API key; the tracker
//   pages also start due syncs on their own after they load.
export const POST = handler(async (request) => {
  const { by } = await authorize(request);
  let jobs: Job[] = [];
  if (request.headers.get("content-length") !== "0" && request.headers.get("content-type")?.startsWith("application/json")) {
    const body = (await request.json().catch(() => ({}))) as { jobs?: unknown };
    if (body.jobs !== undefined) {
      if (!Array.isArray(body.jobs) || body.jobs.some((j) => !["feeds", "frequency", "titles"].includes(j)))
        throw new ApiError(400, 'jobs must be a list of "feeds", "frequency", "titles".');
      jobs = body.jobs as Job[];
    }
  }
  return Response.json({ data: await runDueSyncs({ force: jobs, actor: by === "api-key" ? actorFor(request, by) : undefined }) });
});
