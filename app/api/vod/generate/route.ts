import { ApiError, authorize, handler, readJson } from "@/lib/api";
import { generateVodFile } from "@/lib/vod/generate";
import { resolveTitleIds } from "@/lib/vod/search";

// POST /api/vod/generate  { "template": "roku-avails", "title_ids": [...] }  (or "series_id" / "licensor" instead of ids)
// Returns JSON with the file (base64) and any problems found; ?download=1 returns the file itself. See docs/API.md.
export const maxDuration = 120; // XML feeds sign a Wasabi link per file

export const POST = handler(async (request) => {
  await authorize(request, "viewer");
  const body = await readJson(request);
  if (typeof body.template !== "string") throw new ApiError(400, "Some fields are invalid.", { template: "Required: a template id from GET /api/vod/templates." });
  const file = await generateVodFile(body.template, await resolveTitleIds(body));
  if (new URL(request.url).searchParams.get("download") === "1") {
    return new Response(new Uint8Array(file.body), {
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "X-Vod-Problems": String(file.errors.length),
        "Cache-Control": "no-store",
      },
    });
  }
  return Response.json(
    { data: { file_name: file.fileName, content_type: file.contentType, titles: file.titles, file_base64: file.body.toString("base64"), problems: file.errors } },
    { headers: { "Cache-Control": "no-store" } },
  );
});
