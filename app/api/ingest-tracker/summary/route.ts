import { authorize, handler } from "@/lib/api";
import { summary } from "@/lib/ingest-tracker/store";

// GET /api/ingest-tracker/summary  The dashboard's counts: open, backlog, missing program / ad breaks / title, failures, by channel and operator.
export const GET = handler(async (request) => {
  await authorize(request, "viewer");
  return Response.json({ data: await summary() });
});
