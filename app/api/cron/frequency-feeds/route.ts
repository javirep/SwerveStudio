import { createHash, timingSafeEqual } from "node:crypto";
import { connection } from "next/server";
import { fail, handler } from "@/lib/api";
import { publishAllFeeds } from "@/lib/frequency-feeds";

// Daily (vercel.json): republishes every Swerve Studio MRSS feed so its signed Wasabi links (7 days) stay valid.
// Vercel Cron sends "Authorization: Bearer <CRON_SECRET>".
export const maxDuration = 300;
const digest = (s: string) => createHash("sha256").update(s).digest();

export const GET = handler(async (request) => {
  await connection();
  const secret = process.env.CRON_SECRET;
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!secret || !token || !timingSafeEqual(digest(token), digest(secret))) return fail(401, "Unauthorized.");
  const results = await publishAllFeeds();
  return Response.json({ data: results.map(({ problems, ...r }) => ({ ...r, problems: problems.length })) });
});
