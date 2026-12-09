"use server";

import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { createLicensor, deleteLicensor, updateLicensor } from "@/lib/licensors";
import { createSeries, deleteSeries, updateSeries } from "@/lib/series";
import { createTitle, deleteTitle, updateTitle } from "@/lib/titles";
import { db } from "@/lib/db";

export type IngestState = { error?: string; fieldErrors?: Record<string, string> };

// The Ingest page's forms (Title, Series, Licensor). Same validation as the POST /api endpoints;
// on success they open what was created.
// The Ingest page's batch: licensors, series and titles (typed in, or imported from an .xlsx), saved in that order so
// titles can use a series or licensor added in the same batch. Each block's values arrive as a plain object (field →
// value, genres as a list). Saved blocks are kept in `done` across submissions so they're never sent twice; blocks with
// errors stay on the form with them. One title saved and nothing else: open it.
export type BlockKind = "licensors" | "series" | "titles";
export type TitleBlockValues = Record<string, string | string[]>;
export type BatchBlock = { key: string; kind: BlockKind; values: TitleBlockValues };
export type TitlesState = {
  done: { key: string; kind: BlockKind; id: string; label: string; href: string; note?: string }[];
  failed: Record<string, { error: string; fieldErrors?: Record<string, string> }>;
  error?: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER: BlockKind[] = ["licensors", "series", "titles"];

export async function ingestBatch(prev: TitlesState, blocks: BatchBlock[]): Promise<TitlesState> {
  const user = await getCurrentUser();
  if (!user) return { ...prev, error: "Your session has expired. Sign in again." };
  if (!hasRole(user, "editor")) return { ...prev, error: "Only editors and admins can add licensors, series or titles." };
  if (!Array.isArray(blocks) || !blocks.length) return { ...prev, error: "Nothing to save." };
  if (blocks.length > 200) return { ...prev, error: "At most 200 rows at a time." };

  const done = [...prev.done];
  const failed: TitlesState["failed"] = {};
  const sorted = [...blocks].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  for (const { key, kind, values } of sorted) {
    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(values ?? {})) {
      if (k.startsWith("$")) continue;
      body[k] = k === "genres" ? [v].flat().map(String) : String(Array.isArray(v) ? v[0] : v);
    }
    // A licensor or channel that isn't an id yet (new in this batch, or typed in a file) is sent by name.
    if (typeof body.licensor_id === "string" && body.licensor_id && !UUID_RE.test(body.licensor_id)) {
      body.licensor = body.licensor_id;
      delete body.licensor_id;
    }
    if (typeof body.primary_channel_id === "string" && body.primary_channel_id && !UUID_RE.test(body.primary_channel_id)) {
      body.primary_channel = body.primary_channel_id;
      delete body.primary_channel_id;
    }
    try {
      if (kind === "licensors") {
        const l = await createLicensor(body);
        done.push({ key, kind, id: l.id, label: `Licensor ${l.name}`, href: `/titles-tracker/licensors?q=${encodeURIComponent(l.name)}` });
      } else if (kind === "series") {
        const s = await createSeries(body);
        done.push({ key, kind, id: String(s.id), label: `Series ${String(s.name)}`, href: `/titles-tracker/series/${s.id}` });
      } else {
        body.send_to_frequency = values?.send_to_frequency === "on";
        const t = await createTitle(body, { by: user.email, source: "app" });
        const f = t.frequency as { published: boolean; error?: string } | undefined;
        done.push({
          key, kind, id: t.id, label: String(t.title), href: `/titles-tracker/titles/${t.id}`,
          note: f ? (f.published ? "sent to Frequency" : `not sent to Frequency: ${f.error}`) : undefined,
        });
      }
    } catch (e) {
      if (e instanceof ApiError) {
        const d = e.details;
        failed[key] = d && typeof d === "object"
          ? { error: e.message, fieldErrors: d as Record<string, string> }
          : { error: typeof d === "string" ? `${e.message} ${d}` : e.message };
      } else {
        console.error(e);
        failed[key] = { error: "Something went wrong saving. Try again." };
      }
    }
  }
  const failures = Object.keys(failed).length;
  if (done.length === 1 && done[0].kind === "titles" && !failures && !prev.done.length) redirect(done[0].href);
  return { done, failed, error: failures ? `${failures} ${failures === 1 ? "row wasn't" : "rows weren't"} added. See the highlighted fields.` : undefined };
}

export async function ingestSeries(_prev: IngestState, formData: FormData): Promise<IngestState> {
  return save(formData, "series", {}, createSeries, (s) => `/titles-tracker/series/${s.id}`);
}

export async function ingestLicensor(_prev: IngestState, formData: FormData): Promise<IngestState> {
  // There's no licensor page: open the Licensors list filtered to the new one.
  return save(formData, "licensors", {}, createLicensor, (l) => `/titles-tracker/licensors?q=${encodeURIComponent(String(l.name))}`);
}

// The Edit pages. Every field on the form is sent, so emptying one clears it; locked fields aren't on the form.
export async function editTitle(id: string, _prev: IngestState, formData: FormData): Promise<IngestState> {
  const extra = { genres: formData.getAll("genres").map(String) };
  return save(formData, "titles", extra, (body) => updateTitle(id, body), () => `/titles-tracker/titles/${id}`);
}

export async function editSeries(id: string, _prev: IngestState, formData: FormData): Promise<IngestState> {
  return save(formData, "series", { genres: formData.getAll("genres").map(String) }, (body) => updateSeries(id, body), () => `/titles-tracker/series/${id}`);
}

export async function editLicensor(id: string, _prev: IngestState, formData: FormData): Promise<IngestState> {
  return save(formData, "licensors", {}, (body) => updateLicensor(id, body), (l) => `/titles-tracker/licensors?q=${encodeURIComponent(String(l.name))}`);
}

// Soft deletes, from the Edit pages. On success they open the list.
export async function removeTitle(id: string) {
  return remove((by) => deleteTitle(id, by), "/titles-tracker/titles");
}
export async function removeSeries(id: string) {
  return remove((by) => deleteSeries(id, by), "/titles-tracker/series");
}
export async function removeLicensor(id: string) {
  return remove((by) => deleteLicensor(id, by), "/titles-tracker/licensors");
}

async function remove(del: (by: string) => Promise<unknown>, href: string): Promise<{ error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  if (!hasRole(user, "editor")) return { error: "Only editors and admins can delete." };
  try {
    await del(user.email);
  } catch (e) {
    if (e instanceof ApiError) return { error: e.message };
    console.error(e);
    return { error: "Something went wrong deleting. Try again." };
  }
  redirect(href);
}

async function save<T>(
  formData: FormData, what: string, extra: Record<string, unknown>,
  create: (body: Record<string, unknown>) => Promise<T>, href: (created: T) => string,
): Promise<IngestState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  if (!hasRole(user, "editor")) return { error: `Only editors and admins can add or change ${what}.` };

  const body: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$")) continue; // React's internal action fields
    body[key] = key === "genres" ? formData.getAll(key).map(String) : String(formData.get(key));
  }
  Object.assign(body, extra);

  let created: T;
  try {
    created = await create(body);
  } catch (e) {
    if (e instanceof ApiError) {
      const details = e.details;
      if (details && typeof details === "object") return { error: e.message, fieldErrors: details as Record<string, string> };
      return { error: typeof details === "string" ? `${e.message} ${details}` : e.message };
    }
    console.error(e);
    return { error: "Something went wrong saving. Try again." };
  }
  redirect(href(created));
}

// For the "Last one" checkboxes: the highest episode recorded in each season of a series
// (active and archived titles). Keys are season numbers; titles without a season use 0.
export async function recordedEpisodes(seriesId: string): Promise<Record<number, number>> {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, "editor") || !/^[0-9a-f-]{36}$/i.test(seriesId)) return {};
  const out: Record<number, number> = {};
  for (const table of ["titles", "archived_titles"]) {
    const { data, error } = await db().from(table).select("season_number, episode_number").eq("series_id", seriesId).limit(10000);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const s = r.season_number ?? 0;
      out[s] = Math.max(out[s] ?? 0, r.episode_number ?? 0);
    }
  }
  return out;
}
