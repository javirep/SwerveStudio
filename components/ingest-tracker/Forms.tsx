"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import {
  addEpisode, bulkUpdate, saveChannel, saveEpisode, setFailureStatus, syncNow, type TrackerState,
} from "@/app/actions/ingest-tracker";
import { PRIORITIES, STATUSES, TASK_TYPES } from "@/lib/ingest-tracker/shared";

// The Ingest Tracker's client-side forms. Each posts to a server action in app/actions/ingest-tracker.ts.

const field = "w-full rounded-md border border-line bg-background px-2.5 py-1.5 text-sm outline-none focus:border-accent";
const small = "rounded-md border border-line bg-background px-2 py-1 text-sm outline-none focus:border-accent";
const primary = "rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50";
const secondary = "rounded-md border border-line px-3 py-1.5 text-sm hover:border-accent hover:text-accent disabled:opacity-50";

function Result({ state, pending }: { state: TrackerState; pending: boolean }) {
  if (pending) return null;
  if (state.error) return <span role="alert" className="text-sm text-red-600">{state.error}</span>;
  if (state.ok) return <span className="text-sm text-emerald-600">{state.ok}</span>;
  return null;
}

function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1 text-xs text-muted">{text}{children}</label>;
}

export type Option = { id: string; name: string };

// ── One episode ───────────────────────────────────────────────────────────
export type EpisodeFormValues = {
  id: number; status: string; priority: string; task_type: string; assignee_id: string | null; due_date: string | null;
  program_created: boolean; program_id: string | null; updated_in_mt: boolean; requestor: string | null; notes: string | null;
  operator_notes: string | null; tags: string[]; frequency_video_id: string | null;
};

export function EpisodeForm({ e, operators }: { e: EpisodeFormValues; operators: Option[] }) {
  const [state, action, pending] = useActionState<TrackerState, FormData>(saveEpisode.bind(null, e.id), {});
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <Label text="Status">
        <select name="status" defaultValue={e.status} className={field}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
      </Label>
      <Label text="Task">
        <select name="task_type" defaultValue={e.task_type} className={field}>{TASK_TYPES.map((s) => <option key={s}>{s}</option>)}</select>
      </Label>
      <Label text="Assignee">
        <select name="assignee" defaultValue={e.assignee_id ?? ""} className={field}>
          <option value="">Unassigned</option>
          {operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </Label>
      <Label text="Priority">
        <select name="priority" defaultValue={e.priority} className={field}>{PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select>
      </Label>
      <Label text="Due date"><input type="date" name="due_date" defaultValue={e.due_date ?? ""} className={field} /></Label>
      <Label text="Requestor"><input name="requestor" defaultValue={e.requestor ?? ""} className={field} /></Label>
      <Label text="Frequency program id"><input name="program_id" defaultValue={e.program_id ?? ""} className={field} placeholder="Setting it marks the program created" /></Label>
      <Label text="Frequency video (id or Studio link)"><input name="frequency_video_id" defaultValue={e.frequency_video_id ?? ""} className={field} /></Label>
      <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
        <label className="flex items-center gap-2"><input type="checkbox" name="program_created" defaultChecked={e.program_created} /> Program created</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="updated_in_mt" defaultChecked={e.updated_in_mt} /> Updated in MT (title recorded)</label>
      </div>
      <Label text="Tags (comma separated)"><input name="tags" defaultValue={e.tags.join(", ")} className={field} /></Label>
      <div />
      <Label text="Notes"><textarea name="notes" rows={3} defaultValue={e.notes ?? ""} className={field} /></Label>
      <Label text="Operator notes"><textarea name="operator_notes" rows={3} defaultValue={e.operator_notes ?? ""} className={field} /></Label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={primary}>{pending ? "Saving…" : "Save"}</button>
        <Result state={state} pending={pending} />
      </div>
    </form>
  );
}

// ── Bulk changes on the Episodes list ─────────────────────────────────────
// The table's checkboxes (name="ids") belong to this form through form="<formId>", so the table stays server-rendered.
export function BulkBar({ formId, operators }: { formId: string; operators: Option[] }) {
  const [state, action, pending] = useActionState<TrackerState, FormData>(bulkUpdate, {});
  const [checked, setChecked] = useState(0);
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[form="${formId}"][name="ids"]`)];
  useEffect(() => {
    const count = () => setChecked(boxes().filter((b) => b.checked).length);
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  });
  const toggleAll = () => {
    const all = boxes();
    const on = all.some((b) => !b.checked);
    all.forEach((b) => (b.checked = on));
    setChecked(on ? all.length : 0);
  };
  return (
    <form id={formId} action={action} className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
      <button type="button" onClick={toggleAll} className="rounded-md border border-line px-2.5 py-1 hover:border-accent hover:text-accent">Select page</button>
      <span className="text-muted"><strong className="text-foreground tabular-nums">{checked}</strong> selected · set</span>
      <select name="status" defaultValue="" className={small} aria-label="Status"><option value="">Status…</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
      <select name="priority" defaultValue="" className={small} aria-label="Priority"><option value="">Priority…</option>{PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select>
      <select name="assignee" defaultValue="" className={small} aria-label="Assignee">
        <option value="">Assignee…</option><option value="__none">Unassigned</option>
        {operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <button type="submit" disabled={pending || !checked} className="rounded-md bg-accent px-3 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50">{pending ? "Saving…" : "Apply"}</button>
      <Result state={state} pending={pending} />
    </form>
  );
}

// ── New episode ───────────────────────────────────────────────────────────
export function NewEpisodeForm({ channels, operators }: { channels: { key: string; name: string }[]; operators: Option[] }) {
  const [state, action, pending] = useActionState<TrackerState, FormData>(addEpisode, {});
  return (
    <form action={action} className="grid max-w-3xl gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2"><Label text="Title (required)"><input name="title" required className={field} /></Label></div>
      <Label text="Channel (required)">
        <select name="channel" required defaultValue="" className={field}>
          <option value="" disabled>Choose…</option>
          {channels.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
        </select>
      </Label>
      <Label text="Feed GUID (if known)"><input name="guid" className={field} placeholder="Links it to the feed and the title" /></Label>
      <Label text="Show / series"><input name="series" className={field} /></Label>
      <div className="grid grid-cols-2 gap-3">
        <Label text="Season"><input name="season" className={field} /></Label>
        <Label text="Episode"><input name="episode" className={field} /></Label>
      </div>
      <Label text="YouTube link"><input name="youtube_url" className={field} /></Label>
      <Label text="Priority">
        <select name="priority" defaultValue="Medium" className={field}>{PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select>
      </Label>
      <Label text="Assignee">
        <select name="assignee" defaultValue="" className={field}>
          <option value="">Unassigned</option>
          {operators.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </Label>
      <Label text="Due date"><input type="date" name="due_date" className={field} /></Label>
      <div className="sm:col-span-2"><Label text="Notes"><textarea name="notes" rows={3} className={field} /></Label></div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={primary}>{pending ? "Adding…" : "Add episode"}</button>
        <Result state={state} pending={pending} />
      </div>
    </form>
  );
}

// ── Failures ──────────────────────────────────────────────────────────────
export function FailureAction({ id, status }: { id: number; status: "open" | "resolved" }) {
  const next = status === "open" ? "resolved" : "open";
  const [state, action, pending] = useActionState<TrackerState, FormData>(setFailureStatus.bind(null, id, next), {});
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-2">
      {next === "resolved" && <input name="note" placeholder="Note (optional)" aria-label="Note" className={`${small} w-40`} />}
      <button type="submit" disabled={pending} className={next === "resolved" ? "rounded-md bg-accent px-3 py-1 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50" : secondary}>
        {pending ? "…" : next === "resolved" ? "Resolve" : "Reopen"}
      </button>
      {state.error && <span role="alert" className="text-xs text-red-600">{state.error}</span>}
    </form>
  );
}

// ── Syncs ─────────────────────────────────────────────────────────────────
export function SyncButton({ jobs, label }: { jobs: ("feeds" | "frequency" | "titles")[]; label: string }) {
  const [pending, start] = useTransition();
  const [state, setState] = useState<TrackerState>({});
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button type="button" disabled={pending} onClick={() => start(async () => setState(await syncNow(jobs)))} className={secondary}>
        {pending ? "Syncing…" : label}
      </button>
      <Result state={state} pending={pending} />
    </span>
  );
}

// ── Channel settings (admins) ─────────────────────────────────────────────
export function ChannelForm({ c }: { c: { key: string; name: string; short: string; color: string; feed_url: string | null } }) {
  const [state, action, pending] = useActionState<TrackerState, FormData>(saveChannel.bind(null, c.key), {});
  return (
    <form action={action} className="grid gap-2 sm:grid-cols-[1fr_5rem_6rem_2fr_auto] sm:items-end">
      <Label text="Name"><input name="name" defaultValue={c.name} className={field} /></Label>
      <Label text="Short"><input name="short" defaultValue={c.short} className={field} /></Label>
      <Label text="Color"><input type="color" name="color" defaultValue={c.color} className="h-[34px] w-full rounded-md border border-line bg-background" /></Label>
      <Label text="MRSS feed URL"><input name="feed_url" defaultValue={c.feed_url ?? ""} className={field} /></Label>
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className={secondary}>{pending ? "Saving…" : "Save"}</button>
        <Result state={state} pending={pending} />
      </div>
    </form>
  );
}
