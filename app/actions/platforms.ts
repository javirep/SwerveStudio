"use server";

import { revalidatePath } from "next/cache";
import { ApiError } from "@/lib/api";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { sendToFrequency } from "@/lib/frequency-feeds";
import { getTitlePlatforms, setPlatformStatus, type StatusDetails, type UpdateSource } from "@/lib/platforms";

export type StatusState = { ok?: string; error?: string; fieldErrors?: Record<string, string> };

async function run(fn: (by: string) => Promise<string>): Promise<StatusState> {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, "editor")) return { error: "Changing platform statuses needs the editor role." };
  try {
    return { ok: await fn(user.email) };
  } catch (e) {
    if (e instanceof ApiError) {
      if (e.details && typeof e.details === "object") return { error: e.message, fieldErrors: e.details as Record<string, string> };
      return { error: e.message };
    }
    console.error(e);
    return { error: "Something went wrong saving. Try again." };
  }
}

// One platform row on a title's page: status (empty = stop tracking) and details.
export async function saveTitlePlatform(titleId: string, platform: string, _prev: StatusState, formData: FormData): Promise<StatusState> {
  return run(async (by) => {
    const details: StatusDetails = {};
    for (const k of ["platform_ref", "live_on", "removed_on", "notes"] as const) details[k] = String(formData.get(k) ?? "");
    const status = String(formData.get("status") ?? "");
    await setPlatformStatus({ titleIds: [titleId], platform, status: status || null, details: status ? details : undefined, by, source: "app" });
    revalidatePath(`/titles-tracker/titles/${titleId}`);
    return "Saved.";
  });
}

// Bulk: one platform's status for the selected titles (Titles list, VOD page).
export async function bulkSetStatus(_prev: StatusState, formData: FormData): Promise<StatusState> {
  return run(async (by) => {
    const ids = formData.getAll("title_ids").map(String);
    const status = String(formData.get("status") ?? "");
    const source: UpdateSource = formData.get("source") === "vod" ? "vod" : "app";
    const r = await setPlatformStatus({ titleIds: ids, platform: formData.get("platform"), status: status === "__none" ? null : status, by, source });
    return `${r.status ? "Updated" : "Stopped tracking"} ${r.updated} title${r.updated === 1 ? "" : "s"}.`;
  });
}

// Title page: add the title to its licensor's primary channel MRSS feed.
export async function sendTitleToFrequency(titleId: string): Promise<StatusState> {
  return run(async (by) => {
    const [r] = await sendToFrequency([titleId], by, "app");
    revalidatePath(`/titles-tracker/titles/${titleId}`);
    if (r.problems.some((p) => p.title_id === titleId.toLowerCase())) return `Added, but it can't be listed yet: ${r.problems.find((p) => p.title_id === titleId.toLowerCase())!.error}`;
    return r.published ? "Sent. Frequency picks it up on its next check of the feed." : `Added to the feed, but it wasn't uploaded: ${r.error}`;
  });
}

// An operator checked the title's Frequency program: Program created → Program validated.
export async function validateFrequencyProgram(titleId: string): Promise<StatusState> {
  return run(async (by) => {
    const { platforms } = await getTitlePlatforms(titleId);
    const current = platforms.find((p) => p.platform.slug === "frequency")?.status?.code;
    if (current !== "program_created")
      throw new ApiError(409, current === "program_validated" ? "This program is already validated." : "Only a created program can be validated.");
    await setPlatformStatus({ titleIds: [titleId], platform: "frequency", status: "program_validated", by, source: "app" });
    revalidatePath(`/titles-tracker/titles/${titleId}`);
    revalidatePath("/titles-tracker", "layout"); // the QC programs list and its count
    return "Program validated.";
  });
}
