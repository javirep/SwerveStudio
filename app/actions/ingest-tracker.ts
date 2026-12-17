"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ApiError } from "@/lib/api";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { episodeCode } from "@/lib/ingest-tracker/shared";
import { addEpisodes, updateChannel, updateEpisodes, updateFailure } from "@/lib/ingest-tracker/store";
import { runDueSyncs, type Job } from "@/lib/ingest-tracker/sync";

export type TrackerState = { ok?: string; error?: string };

async function run(fn: (by: string) => Promise<string>, role: "editor" | "admin" = "editor"): Promise<TrackerState> {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, role)) return { error: `This needs the ${role} role.` };
  try {
    return { ok: await fn(user.email) };
  } catch (e) {
    if (e instanceof ApiError) return { error: e.message };
    console.error(e);
    return { error: "Something went wrong saving. Try again." };
  }
}

const done = () => revalidatePath("/ingest-tracker", "layout");

// Fields the episode form sends. Checkboxes send "on" only when ticked, so they're always included.
const FORM_FIELDS = ["status", "priority", "task_type", "assignee", "due_date", "program_id", "requestor", "notes", "operator_notes", "tags", "frequency_video_id"];

export async function saveEpisode(id: number, _prev: TrackerState, form: FormData): Promise<TrackerState> {
  return run(async (by) => {
    const patch: Record<string, unknown> = {};
    for (const k of FORM_FIELDS) if (form.has(k)) patch[k] = String(form.get(k) ?? "");
    patch.program_created = form.get("program_created") === "on";
    patch.updated_in_mt = form.get("updated_in_mt") === "on";
    await updateEpisodes([id], patch, by);
    done();
    revalidatePath("/titles-tracker/titles/[id]", "page");
    return "Saved.";
  });
}

// Bulk bar on the Episodes list: the ticked rows (name="ids", via form=) get the chosen field values.
export async function bulkUpdate(_prev: TrackerState, form: FormData): Promise<TrackerState> {
  return run(async (by) => {
    const ids = form.getAll("ids").map(String);
    if (!ids.length) throw new ApiError(400, "Tick some episodes first.");
    const patch: Record<string, unknown> = {};
    for (const k of ["status", "priority", "assignee"]) {
      const v = String(form.get(k) ?? "");
      if (v) patch[k] = v === "__none" ? null : v;
    }
    if (!Object.keys(patch).length) throw new ApiError(400, "Choose what to change.");
    await updateEpisodes(ids, patch, by);
    done();
    return `Updated ${ids.length} episode${ids.length === 1 ? "" : "s"}.`;
  });
}

export async function addEpisode(_prev: TrackerState, form: FormData): Promise<TrackerState> {
  const state = await run(async (by) => {
    const item: Record<string, unknown> = {};
    for (const k of ["title", "channel", "guid", "series", "season", "episode", "youtube_url", "priority", "assignee", "due_date", "notes"]) {
      const v = String(form.get(k) ?? "").trim();
      if (v) item[k] = v;
    }
    const { created, skipped } = await addEpisodes([item], by);
    if (!created.length) throw new ApiError(409, `Not added: ${skipped[0]?.reason}${skipped[0]?.id ? ` (${skipped[0].id})` : ""}.`);
    done();
    return String(created[0].id);
  });
  if (state.ok) redirect(`/ingest-tracker/episodes/${episodeCode(Number(state.ok))}`);
  return state;
}

export async function setFailureStatus(id: number, status: "open" | "resolved", _prev: TrackerState, form: FormData): Promise<TrackerState> {
  return run(async (by) => {
    await updateFailure(id, { status, note: form.get("note") }, by);
    done();
    return status === "resolved" ? "Resolved." : "Reopened.";
  });
}

export async function syncNow(jobs: Job[]): Promise<TrackerState> {
  return run(async (by) => {
    const r = await runDueSyncs({ force: jobs, actor: by });
    done();
    const parts = r.results.map((x) => ("error" in x ? `${x.job}: failed (${x.error})` : "skipped" in x ? `${x.job}: ${x.skipped}` : `${x.job}: done`));
    return parts.join(" · ");
  });
}

export async function saveChannel(key: string, _prev: TrackerState, form: FormData): Promise<TrackerState> {
  return run(async (by) => {
    await updateChannel(key, {
      name: String(form.get("name") ?? ""), short: String(form.get("short") ?? ""), color: String(form.get("color") ?? ""),
      feed_url: String(form.get("feed_url") ?? ""),
    }, by);
    done();
    return "Saved.";
  }, "admin");
}
