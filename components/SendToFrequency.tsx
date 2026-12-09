"use client";

import { useActionState } from "react";
import { sendTitleToFrequency, type StatusState } from "@/app/actions/platforms";

export function SendToFrequency({ titleId }: { titleId: string }) {
  const [state, action, pending] = useActionState<StatusState>(() => sendTitleToFrequency(titleId), {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <button type="submit" disabled={pending} className="rounded-md bg-accent px-3 py-1 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60">
        {pending ? "Sending…" : "Send to Frequency"}
      </button>
      {state.error && <span className="text-xs text-red-600">{state.error}</span>}
      {state.ok && <span className="text-xs text-muted">{state.ok}</span>}
    </form>
  );
}
