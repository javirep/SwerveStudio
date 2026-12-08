"use client";

import { useActionState, useEffect, useState } from "react";
import { bulkSetStatus, type StatusState } from "@/app/actions/platforms";

export type PlatformOption = { slug: string; name: string; statuses: { code: string; label: string }[] };
const field = "rounded-md border border-line bg-background px-2 py-1 text-sm outline-none focus:border-accent";

// "Set platform status" for titles ticked in a table. The table's checkboxes belong to this form through their
// form="<formId>" attribute (name="title_ids"), so the table itself can stay server-rendered.
// With titleIds, the selection is given directly (VOD page) instead.
export function BulkStatusBar({ formId, platforms, titleIds, source = "app", defaults, compact }: {
  formId: string; platforms: PlatformOption[]; titleIds?: string[]; source?: "app" | "vod";
  defaults?: { platform?: string; status?: string }; compact?: boolean;
}) {
  const [state, action, pending] = useActionState<StatusState, FormData>(bulkSetStatus, {});
  const [platform, setPlatform] = useState(defaults?.platform ?? platforms[0]?.slug ?? "");
  const [status, setStatus] = useState(defaults?.status ?? "");
  const [checked, setChecked] = useState(0);
  const options = platforms.find((p) => p.slug === platform)?.statuses ?? [];
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[form="${formId}"][name="title_ids"]`)];

  useEffect(() => {
    if (titleIds) return;
    const count = () => setChecked(boxes().filter((b) => b.checked).length);
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  });

  const count = titleIds ? titleIds.length : checked;
  const toggleAll = () => {
    const all = boxes();
    const on = all.some((b) => !b.checked);
    all.forEach((b) => (b.checked = on));
    setChecked(on ? all.length : 0);
  };

  return (
    <form id={formId} action={action} className={`flex flex-wrap items-center gap-2 ${compact ? "" : "rounded-lg border border-line bg-surface px-3 py-2"} text-sm`}>
      <input type="hidden" name="source" value={source} />
      {titleIds?.map((id) => <input key={id} type="hidden" name="title_ids" value={id} />)}
      {!titleIds && (
        <button type="button" onClick={toggleAll} className="rounded-md border border-line px-2.5 py-1 hover:border-accent hover:text-accent">Select page</button>
      )}
      <span className="text-muted"><strong className="text-foreground tabular-nums">{count}</strong> selected · set</span>
      <select name="platform" value={platform} onChange={(e) => { setPlatform(e.target.value); setStatus(""); }} className={field} aria-label="Platform">
        {platforms.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
      </select>
      <span className="text-muted">to</span>
      <select name="status" value={status} onChange={(e) => setStatus(e.target.value)} className={field} aria-label="Status" required>
        <option value="" disabled>Status…</option>
        {options.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
        <option value="__none">Not tracked (remove)</option>
      </select>
      <button type="submit" disabled={pending || !count || !status} className="rounded-md bg-accent px-3 py-1 font-medium text-white hover:opacity-90 disabled:opacity-50">
        {pending ? "Saving…" : "Apply"}
      </button>
      {state.ok && !pending && <span className="text-emerald-600">{state.ok}</span>}
      {state.error && !pending && <span role="alert" className="text-red-600">{state.error} {Object.values(state.fieldErrors ?? {}).join(" ")}</span>}
    </form>
  );
}
