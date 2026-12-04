"use client";

import { useActionState, useState } from "react";
import { ingestSeries, type IngestState } from "@/app/actions/ingest";
import type { IngestOptions } from "@/lib/queries";
import {
  ActionForm, CountrySelect, ErrorBox, GenrePicker, Hint, Input, inputCls, Label, RATINGS, Section, Select, SubmitRow, Text,
} from "./fields";

export function SeriesForm({ options }: { options: Pick<IngestOptions, "licensors" | "genres" | "countries"> }) {
  const [state, action, pending] = useActionState<IngestState, FormData>(ingestSeries, {});
  const err = state.fieldErrors ?? {};
  const [rating, setRating] = useState("TV-G");

  return (
    <ActionForm action={action}>
      {state.error && <ErrorBox>{state.error}{Object.keys(err).length > 0 && " See the highlighted fields."}</ErrorBox>}

      <Section title="Basics">
        <Input name="name" label="Series name" required error={err.name} className="sm:col-span-2" />
        <div>
          <Label htmlFor="licensor_id">Licensor</Label>
          <select id="licensor_id" name="licensor_id" defaultValue="" aria-invalid={!!err.licensor_id} className={inputCls}>
            <option value="">—</option>
            {options.licensors.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <Hint error={err.licensor_id}>Not listed? Add it in the Licensor tab first.</Hint>
        </div>
        <Input name="release_date" label="Release date" type="date" error={err.release_date} />
      </Section>

      <Section title="Descriptions">
        <Text name="synopsis" label="Synopsis" max={250} error={err.synopsis} />
        <Text name="short_synopsis" label="Short synopsis" max={110} error={err.short_synopsis} />
        <Input name="main_cast" label="Main cast" error={err.main_cast} />
        <Input name="tags" label="Tags" hint="Separate with commas." error={err.tags} />
      </Section>

      <Section title="Classification">
        <Select name="rating" label="Rating" options={RATINGS} error={err.rating} value={rating} onChange={setRating} />
        <CountrySelect name="country" label="Country" countries={options.countries} error={err.country} />
        <GenrePicker genres={options.genres} error={err.genres} />
      </Section>

      <Section title="Art">
        <Input name="default_art_filename" label="Default art filename" error={err.default_art_filename} />
        <Input name="background_art_filename" label="Background art filename" error={err.background_art_filename} />
        <Input name="vertical_art_filename" label="Vertical art filename" error={err.vertical_art_filename} />
        <Input name="box_art_filename" label="Box art filename" error={err.box_art_filename} />
        <Input name="hero_art_filename" label="Hero art filename" error={err.hero_art_filename} />
      </Section>

      <Section title="Distribution">
        <Input name="tms_id" label="TMS ID (optional)" error={err.tms_id} />
        <p className="self-end pb-2 text-xs text-muted">Series GUID and Sling ID are generated when the series is saved.</p>
      </Section>

      {state.error && <ErrorBox>{state.error}</ErrorBox>}
      <SubmitRow pending={pending} label="Add series" note="Only the name is required." />
    </ActionForm>
  );
}
