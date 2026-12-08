"use client";

import { useActionState } from "react";
import { saveTitlePlatform, type StatusState } from "@/app/actions/platforms";

type Row = {
  slug: string; name: string; status: string; statusLabel: string | null;
  platform_ref: string; live_on: string; removed_on: string; notes: string; updated: string | null;
};
const cell = "w-full rounded-md border border-line bg-background px-2 py-1 text-sm outline-none focus:border-accent disabled:opacity-70";

// One platform on a title's page. Editors change it in place; viewers see it read-only.
export function PlatformRow({ titleId, row, statuses, editable }: {
  titleId: string; row: Row; statuses: { code: string; label: string }[]; editable: boolean;
}) {
  const [state, action, pending] = useActionState<StatusState, FormData>(saveTitlePlatform.bind(null, titleId, row.slug), {});
  const err = state.fieldErrors ?? {};
  if (!editable) {
    return (
      <div className="grid grid-cols-[8rem_1fr] gap-2 rounded-md px-1 py-1 text-sm">
        <span className="font-medium">{row.name}</span>
        <span className={row.statusLabel ? "" : "text-muted"}>
          {row.statusLabel ?? "Not tracked"}
          {row.platform_ref && <span className="ml-2 font-mono text-xs text-muted">{row.platform_ref}</span>}
          {row.live_on && <span className="ml-2 text-xs text-muted">live {row.live_on}</span>}
          {row.notes && <span className="ml-2 text-xs text-muted">· {row.notes}</span>}
        </span>
      </div>
    );
  }
  return (
    <form action={action} className="grid items-start gap-2 rounded-md px-1 py-1 lg:grid-cols-[8rem_12rem_1fr_7.5rem_7.5rem_auto]" title={row.updated ? `Last change ${row.updated}` : undefined}>
      <span className="pt-1 text-sm font-medium">{row.name}</span>
      <select name="status" defaultValue={row.status} className={cell} aria-label={`${row.name} status`}>
        <option value="">Not tracked</option>
        {statuses.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
      </select>
      <div className="flex gap-2">
        <input name="platform_ref" defaultValue={row.platform_ref} placeholder="Platform ID" aria-label={`${row.name} platform ID`} className={`${cell} w-36 shrink-0 font-mono`} aria-invalid={!!err.platform_ref} />
        <input name="notes" defaultValue={row.notes} placeholder="Notes" aria-label={`${row.name} notes`} className={cell} aria-invalid={!!err.notes} />
      </div>
      <input type="date" name="live_on" defaultValue={row.live_on} aria-label={`${row.name} live on`} className={cell} aria-invalid={!!err.live_on} />
      <input type="date" name="removed_on" defaultValue={row.removed_on} aria-label={`${row.name} removed on`} className={cell} aria-invalid={!!err.removed_on} />
      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className="rounded-md border border-line px-2.5 py-1 text-sm hover:border-accent hover:text-accent disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        {state.ok && !pending && <span className="text-xs text-emerald-600">✓</span>}
      </div>
      {state.error && (
        <p role="alert" className="text-xs text-red-600 lg:col-span-6">
          {state.error} {Object.values(err).join(" ")}
        </p>
      )}
    </form>
  );
}
