import { ApiError, authorize, handler } from "@/lib/api";
import { actorFor, boolParam, episodeJson, numParam, readItems } from "@/lib/ingest-tracker/api";
import { addEpisodes, listEpisodes, type EpisodeFilters } from "@/lib/ingest-tracker/store";

// GET /api/ingest-tracker/episodes?channel=meidas&status=open&has_ad_breaks=false&since_days=1
//   Filters: channel, status (open | New,In Progress,…), assignee (name, email or "unassigned"), priority, task,
//   q (search), guid, backlog (include | exclude | only), program_created, has_ad_breaks, watch (ok|warn|alert|final),
//   since_days, sort (newest | oldest | priority | due), page, page_size (≤ 500).
export const GET = handler(async (request) => {
  await authorize(request, "viewer");
  const p = new URL(request.url).searchParams;
  const backlog = p.get("backlog") || undefined;
  if (backlog && !["include", "exclude", "only"].includes(backlog)) throw new ApiError(400, "backlog must be include, exclude or only.");
  const sort = p.get("sort") || undefined;
  if (sort && !["newest", "oldest", "priority", "due"].includes(sort)) throw new ApiError(400, "sort must be newest, oldest, priority or due.");
  const f: EpisodeFilters = {
    channel: p.get("channel") || undefined, status: p.get("status") || undefined, assignee: p.get("assignee") || undefined,
    priority: p.get("priority") || undefined, task: p.get("task") || undefined, q: p.get("q") || undefined, guid: p.get("guid") || undefined,
    backlog: backlog as EpisodeFilters["backlog"], programCreated: boolParam(p.get("program_created")),
    hasAdBreaks: boolParam(p.get("has_ad_breaks")), watch: p.get("watch") || undefined,
    sinceDays: numParam(p.get("since_days"), "since_days"), sort: sort as EpisodeFilters["sort"],
    page: numParam(p.get("page"), "page"), pageSize: numParam(p.get("page_size"), "page_size"),
  };
  const { rows, total } = await listEpisodes(f);
  return Response.json({ data: rows.map(episodeJson), total });
});

// POST /api/ingest-tracker/episodes  { guid?, title, channel, series?, season?, episode?, duration_min?, priority?, … }
//   One episode, a list, or { items: [...] }. A GUID already tracked is skipped and named in "skipped".
//   The feed sync fills in the rest when the episode shows up in its channel's MRSS feed.
export const POST = handler(async (request) => {
  const { by } = await authorize(request);
  const items = await readItems(request);
  const { created, skipped } = await addEpisodes(items, actorFor(request, by));
  return Response.json({ data: { created: created.map(episodeJson), skipped } }, { status: created.length ? 201 : 200 });
});
