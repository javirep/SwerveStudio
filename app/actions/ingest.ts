"use server";

import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { createLicensor } from "@/lib/licensors";
import { createSeries } from "@/lib/series";
import { createTitle } from "@/lib/titles";
import { db } from "@/lib/db";

export type IngestState = { error?: string; fieldErrors?: Record<string, string> };

// The Ingest page's forms (Title, Series, Licensor). Same validation as the POST /api endpoints;
// on success they open what was created.
export async function ingestTitle(_prev: IngestState, formData: FormData): Promise<IngestState> {
  return save(formData, "titles", { women: formData.get("women") === "on" }, createTitle, (t) => `/titles-tracker/titles/${t.id}`);
}

export async function ingestSeries(_prev: IngestState, formData: FormData): Promise<IngestState> {
  return save(formData, "series", {}, createSeries, (s) => `/titles-tracker/series/${s.id}`);
}

export async function ingestLicensor(_prev: IngestState, formData: FormData): Promise<IngestState> {
  // There's no licensor page: open the Licensors list filtered to the new one.
  return save(formData, "licensors", {}, createLicensor, (l) => `/titles-tracker/licensors?q=${encodeURIComponent(String(l.name))}`);
}

async function save<T>(
  formData: FormData, what: string, extra: Record<string, unknown>,
  create: (body: Record<string, unknown>) => Promise<T>, href: (created: T) => string,
): Promise<IngestState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  if (!hasRole(user, "editor")) return { error: `Only editors and admins can add ${what}.` };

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
