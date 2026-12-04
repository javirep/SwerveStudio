"use server";

import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { createTitle } from "@/lib/titles";
import { db } from "@/lib/db";

export type IngestState = { error?: string; fieldErrors?: Record<string, string> };

// The Ingest Titles form. Same validation as POST /api/titles; on success opens the new title.
export async function ingestTitle(_prev: IngestState, formData: FormData): Promise<IngestState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Your session has expired. Sign in again." };
  if (!hasRole(user, "editor")) return { error: "Only editors and admins can ingest titles." };

  const body: Record<string, unknown> = {};
  for (const key of new Set(formData.keys())) {
    if (key.startsWith("$")) continue; // React's internal action fields
    body[key] = key === "genres" ? formData.getAll(key).map(String) : String(formData.get(key));
  }
  body.women = formData.get("women") === "on";

  let id: string;
  try {
    id = (await createTitle(body)).id;
  } catch (e) {
    if (e instanceof ApiError) {
      const details = e.details;
      if (details && typeof details === "object") return { error: e.message, fieldErrors: details as Record<string, string> };
      return { error: typeof details === "string" ? `${e.message} ${details}` : e.message };
    }
    console.error(e);
    return { error: "Something went wrong saving the title. Try again." };
  }
  redirect(`/titles-tracker/titles/${id}`);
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
