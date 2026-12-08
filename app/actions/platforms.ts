"use server";

import { revalidatePath } from "next/cache";
import { ApiError } from "@/lib/api";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { setPlatformStatus, type StatusDetails, type UpdateSource } from "@/lib/platforms";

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
