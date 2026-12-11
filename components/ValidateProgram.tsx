"use client";

import { useActionState } from "react";
import { validateFrequencyProgram, type StatusState } from "@/app/actions/platforms";

// "Validate program" on a title whose Frequency program was created: an operator confirms it after checking it.
export function ValidateProgram({ titleId }: { titleId: string }) {
  const [state, action, pending] = useActionState<StatusState>(() => validateFrequencyProgram(titleId), {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <button type="submit" disabled={pending} className="rounded-md bg-accent px-3 py-1 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60">
        {pending ? "Validating…" : "Validate program"}
      </button>
      {state.error && <span className="text-xs text-red-600">{state.error}</span>}
      {state.ok && <span className="text-xs text-muted">{state.ok}</span>}
    </form>
  );
}
