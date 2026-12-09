"use client";

import { useActionState, useMemo, useState } from "react";
import { editLicensor, ingestLicensor, removeLicensor, type IngestState } from "@/app/actions/ingest";
import type { ChannelOption, LicensorDetail } from "@/lib/queries";
import { ActionForm, DeleteButton, ErrorBox, Hint, Input, inputCls, Label, Locked, Section, SubmitRow } from "./fields";

// Adds a licensor, or edits one when `licensor` is given. `locked` maps fields that can't change to the reason
// (name and code, once it has titles); the primary channel can always change.
export function LicensorForm({ licensor, locked = {}, channels }: { licensor?: LicensorDetail; locked?: Record<string, string>; channels: ChannelOption[] }) {
  const id = licensor?.id;
  const save = useMemo(() => (id ? editLicensor.bind(null, id) : ingestLicensor), [id]);
  const [state, action, pending] = useActionState<IngestState, FormData>(save, {});
  const err = state.fieldErrors ?? {};
  const [name, setName] = useState(licensor?.name ?? "");
  const [code, setCode] = useState(licensor?.code ?? "");
  const [channelId, setChannelId] = useState(licensor?.primary_channel_id ?? "");
  // Asset filenames start with the code, or the first 4 letters of the name without one.
  const prefix = (code || name.slice(0, 4)).toUpperCase();
  const channel = channels.find((c) => c.id === channelId);

  return (
    <div className="space-y-6">
      <ActionForm action={action}>
        {state.error && <ErrorBox>{state.error}{Object.keys(err).length > 0 && " See the highlighted fields."}</ErrorBox>}
        <Section title="Licensor">
          {locked.name ? <Locked label="Name" value={name} /> : (
            <Input name="name" label="Name" required error={err.name} value={name} onChange={(e) => setName(e.target.value)} />
          )}
          {locked.code ? <Locked label="Code" value={code} mono /> : (
            <Input
              name="code" label="Code (optional)" maxLength={10} placeholder="e.g. MEID" error={err.code}
              value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9A-Za-z]/g, "").toUpperCase())}
              hint={prefix ? `Asset filenames will start with ${prefix}_` : "2–10 letters or digits. Starts the asset filenames."}
            />
          )}
          <div>
            <Label htmlFor="primary_channel_id">Primary channel</Label>
            <select id="primary_channel_id" name="primary_channel_id" value={channelId} onChange={(e) => setChannelId(e.target.value)} aria-invalid={!!err.primary_channel_id} className={inputCls}>
              <option value="">None</option>
              {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <Hint error={err.primary_channel_id}>
              {!channel ? "The Frequency channel its titles are ingested into."
                : channel.feed_enabled ? `Ingest in Frequency adds its titles to ${channel.name}'s MRSS feed.`
                : `${channel.name}'s MRSS feed isn't run by Swerve Studio yet, so titles can't be sent from here.`}
            </Hint>
          </div>
          {(locked.name || locked.code) && <p className="self-end pb-2 text-xs text-muted">{locked.name ?? locked.code}</p>}
        </Section>
        {state.error && <ErrorBox>{state.error}</ErrorBox>}
        <SubmitRow pending={pending} label={licensor ? "Save changes" : "Add licensor"} note="Name and code must be unique." />
      </ActionForm>
      {licensor && <DeleteButton what="licensor" action={removeLicensor.bind(null, licensor.id)} note="The licensor is hidden from the tracker. Only possible once it has no series or titles; it stays in the database." />}
    </div>
  );
}
