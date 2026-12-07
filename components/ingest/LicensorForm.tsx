"use client";

import { useActionState, useMemo, useState } from "react";
import { editLicensor, ingestLicensor, removeLicensor, type IngestState } from "@/app/actions/ingest";
import type { LicensorDetail } from "@/lib/queries";
import { ActionForm, DeleteButton, ErrorBox, Input, Locked, Section, SubmitRow } from "./fields";

// Adds a licensor, or edits one when `licensor` is given. `locked` maps fields that can't change to the reason.
export function LicensorForm({ licensor, locked = {} }: { licensor?: LicensorDetail; locked?: Record<string, string> }) {
  const id = licensor?.id;
  const save = useMemo(() => (id ? editLicensor.bind(null, id) : ingestLicensor), [id]);
  const [state, action, pending] = useActionState<IngestState, FormData>(save, {});
  const err = state.fieldErrors ?? {};
  const [name, setName] = useState(licensor?.name ?? "");
  const [code, setCode] = useState(licensor?.code ?? "");
  // Asset filenames start with the code, or the first 4 letters of the name without one.
  const prefix = (code || name.slice(0, 4)).toUpperCase();
  const allLocked = !!locked.name && !!locked.code;

  return (
    <div className="space-y-6">
      {allLocked ? (
        <Section title="Licensor">
          <Locked label="Name" value={name} />
          <Locked label="Code" value={code} mono />
          <p className="text-xs text-muted sm:col-span-2">{locked.name}</p>
        </Section>
      ) : (
        <ActionForm action={action}>
          {state.error && <ErrorBox>{state.error}{Object.keys(err).length > 0 && " See the highlighted fields."}</ErrorBox>}
          <Section title="Licensor">
            <Input name="name" label="Name" required error={err.name} value={name} onChange={(e) => setName(e.target.value)} />
            <Input
              name="code" label="Code (optional)" maxLength={10} placeholder="e.g. MEID" error={err.code}
              value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9A-Za-z]/g, "").toUpperCase())}
              hint={prefix ? `Asset filenames will start with ${prefix}_` : "2–10 letters or digits. Starts the asset filenames."}
            />
          </Section>
          {state.error && <ErrorBox>{state.error}</ErrorBox>}
          <SubmitRow pending={pending} label={licensor ? "Save changes" : "Add licensor"} note="Name and code must be unique." />
        </ActionForm>
      )}
      {licensor && <DeleteButton what="licensor" action={removeLicensor.bind(null, licensor.id)} note="The licensor is hidden from the tracker. Only possible once it has no series or titles; it stays in the database." />}
    </div>
  );
}
