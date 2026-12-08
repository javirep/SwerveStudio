import { connection } from "next/server";
import { authorize, handler } from "@/lib/api";
import { templateInfo } from "@/lib/vod/generate";

// GET /api/vod/templates: the avails / MDU templates POST /api/vod/generate accepts. See docs/API.md.
export const GET = handler(async (request) => {
  await connection(); // per request (auth), never prerendered
  await authorize(request, "viewer");
  return Response.json({ data: templateInfo() });
});
