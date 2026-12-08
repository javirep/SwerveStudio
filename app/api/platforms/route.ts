import { connection } from "next/server";
import { authorize, handler } from "@/lib/api";
import { listPlatforms } from "@/lib/platforms";

// GET /api/platforms: the VOD platforms and each one's statuses, in workflow order. See docs/API.md.
export const GET = handler(async (request) => {
  await connection();
  await authorize(request, "viewer");
  const platforms = await listPlatforms();
  return Response.json({
    data: platforms.map((p) => ({ slug: p.slug, name: p.name, statuses: p.statuses.map((s) => ({ code: s.code, label: s.label })) })),
  });
});
