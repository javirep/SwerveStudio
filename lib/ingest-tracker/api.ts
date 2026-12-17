import "server-only";
import { ApiError } from "@/lib/api";
import { episodeCode, failureCode, frequencyLinks, parseEpisodeRef } from "./shared";
import { getEpisode, getEpisodeByGuid, type Episode, type EpisodeRow, type Failure } from "./store";

// Helpers for /api/ingest-tracker/*: request bodies that may be a list, who's acting, and the JSON shapes returned.

// A JSON body that is one object, a list of objects, or { items: [...] } → the list.
export async function readItems(request: Request): Promise<Record<string, unknown>[]> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    throw new ApiError(415, "Send the body as JSON (Content-Type: application/json).");
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new ApiError(400, "The body isn't valid JSON.");
  }
  const list = Array.isArray(body) ? body : body && typeof body === "object" && Array.isArray((body as { items?: unknown }).items) ? (body as { items: unknown[] }).items : [body];
  if (!list.length || list.some((x) => !x || typeof x !== "object" || Array.isArray(x))) throw new ApiError(400, "Send an object, a list of objects, or { \"items\": [...] }.");
  if (list.length > 500) throw new ApiError(400, "Send at most 500 items at a time.");
  return list as Record<string, unknown>[];
}

// Activity shows who made a change: the signed-in user's email, or for API-key calls the X-Actor header
// (e.g. "Ingest automation"), else "API".
export function actorFor(request: Request, by: string) {
  if (by !== "api-key") return by;
  const label = request.headers.get("x-actor")?.replace(/[^\w .@()/-]/g, "").trim().slice(0, 60);
  return label || "API";
}

// An episode by ING-0042 / 42, or by its GUID.
export async function episodeFromRef(ref: string): Promise<Episode> {
  const raw = decodeURIComponent(ref);
  const e = parseEpisodeRef(raw) ? await getEpisode(raw) : await getEpisodeByGuid(raw);
  if (!e) throw new ApiError(404, "No episode with this id or GUID.");
  return e;
}

export const episodeJson = <T extends EpisodeRow | Episode>(e: T) => ({
  code: episodeCode(e.id), ...e, frequency_links: frequencyLinks(e),
});
export const failureJson = (f: Failure) => ({ code: failureCode(f.id), ...f, episode_code: f.episode_id ? episodeCode(f.episode_id) : null });

export function boolParam(v: string | null): boolean | undefined {
  if (v === null || v === "") return undefined;
  if (["true", "1", "yes"].includes(v.toLowerCase())) return true;
  if (["false", "0", "no"].includes(v.toLowerCase())) return false;
  throw new ApiError(400, `"${v}" isn't true or false.`);
}

export function numParam(v: string | null, label: string): number | undefined {
  if (v === null || v === "") return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new ApiError(400, `${label} must be a non-negative number.`);
  return n;
}
