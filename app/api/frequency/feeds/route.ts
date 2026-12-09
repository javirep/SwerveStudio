import { connection } from "next/server";
import { authorize, handler } from "@/lib/api";
import { listChannels } from "@/lib/frequency-feeds";

// GET /api/frequency/feeds: every Frequency channel, its MRSS feed and how many titles were sent to it.
export const GET = handler(async (request) => {
  await connection();
  await authorize(request, "viewer");
  return Response.json({ data: await listChannels() });
});
