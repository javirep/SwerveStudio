import { authorize, handler } from "@/lib/api";
import { actorFor, failureJson, numParam, readItems } from "@/lib/ingest-tracker/api";
import { listFailures, reportFailures } from "@/lib/ingest-tracker/store";

// GET /api/ingest-tracker/failures?status=open&channel=swerve&since_days=7
export const GET = handler(async (request) => {
  await authorize(request, "viewer");
  const p = new URL(request.url).searchParams;
  const rows = await listFailures({ status: p.get("status") || undefined, channel: p.get("channel") || undefined, sinceDays: numParam(p.get("since_days"), "since_days") });
  return Response.json({ data: rows.map(failureJson) });
});

// POST /api/ingest-tracker/failures  { channel?, title?, guid?, stage, message, source? }  (one, a list, or { items })
//   Reported by the ingest pipeline. An open failure with the same GUID (or, without one, the same channel, title and
//   stage) is counted again with the new message instead of duplicated. A GUID that matches an episode links it.
export const POST = handler(async (request) => {
  const { by } = await authorize(request);
  const { created, updated } = await reportFailures(await readItems(request), actorFor(request, by));
  return Response.json({ data: { created: created.map(failureJson), updated: updated.map(failureJson) } }, { status: created.length ? 201 : 200 });
});
