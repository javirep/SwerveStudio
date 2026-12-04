"use client";

import { useActionState, useState } from "react";
import { ingestLicensor, type IngestState } from "@/app/actions/ingest";
import { ActionForm, ErrorBox, Input, Section, SubmitRow } from "./fields";

export function LicensorForm() {
  const [state, action, pending] = useActionState<IngestState, FormData>(ingestLicensor, {});
  const err = state.fieldErrors ?? {};
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  // Asset filenames start with the code, or the first 4 letters of the name without one.
  const prefix = (code || name.slice(0, 4)).toUpperCase();

  return (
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
      <SubmitRow pending={pending} label="Add licensor" note="Name and code must be unique." />
    </ActionForm>
  );
}
