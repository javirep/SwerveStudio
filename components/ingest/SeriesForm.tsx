"use client";

import { useActionState, useMemo, useState } from "react";
import { editSeries, ingestSeries, removeSeries, type IngestState } from "@/app/actions/ingest";
import type { IngestOptions, SeriesDetail } from "@/lib/queries";
import {
  ActionForm, CountrySelect, DeleteButton, ErrorBox, GenrePicker, Hint, Input, inputCls, Label, Locked, RATINGS, Section, Select,
  SubmitRow, Text,
} from "./fields";

// Adds a series, or edits one when `series` is given. `locked` maps fields that can't change to the reason.
export function SeriesForm({ options, series, locked = {} }: {
  options: Pick<IngestOptions, "licensors" | "genres" | "countries">;
  series?: SeriesDetail;
  locked?: Record<string, string>;
}) {
  const id = series?.id;
  const save = useMemo(() => (id ? editSeries.bind(null, id) : ingestSeries), [id]);
  const [state, action, pending] = useActionState<IngestState, FormData>(save, {});
  const err = state.fieldErrors ?? {};
  const [rating, setRating] = useState(series ? series.rating ?? "" : "TV-G");
  const s = series;

  return (
    <div className="space-y-6">
      <ActionForm action={action}>
        {state.error && <ErrorBox>{state.error}{Object.keys(err).length > 0 && " See the highlighted fields."}</ErrorBox>}

        <Section title="Basics">
          {locked.name ? (
            <Locked label="Series name" value={s?.name} reason={locked.name} className="sm:col-span-2" />
          ) : (
            <Input name="name" label="Series name" required error={err.name} className="sm:col-span-2" defaultValue={s?.name} />
          )}
          {locked.licensor_id ? (
            <Locked label="Licensor" value={s?.licensor?.name} reason={locked.licensor_id} />
          ) : (
            <div>
              <Label htmlFor="licensor_id">Licensor</Label>
              <select id="licensor_id" name="licensor_id" defaultValue={s?.licensor_id ?? ""} aria-invalid={!!err.licensor_id} className={inputCls}>
                <option value="">—</option>
                {options.licensors.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <Hint error={err.licensor_id}>{s ? undefined : "Not listed? Add it in the Licensor tab first."}</Hint>
            </div>
          )}
          <Input name="release_date" label="Release date" type="date" error={err.release_date} defaultValue={s?.release_date ?? ""} />
        </Section>

        <Section title="Descriptions">
          <Text name="synopsis" label="Synopsis" max={250} error={err.synopsis} defaultValue={s?.synopsis ?? ""} />
          <Text name="short_synopsis" label="Short synopsis" max={110} error={err.short_synopsis} defaultValue={s?.short_synopsis ?? ""} />
          <Input name="main_cast" label="Main cast" error={err.main_cast} defaultValue={s?.main_cast ?? ""} />
          <Input name="tags" label="Tags" hint="Separate with commas." error={err.tags} defaultValue={s?.tags.join(", ") ?? ""} />
        </Section>

        <Section title="Classification">
          <Select name="rating" label="Rating" options={RATINGS} error={err.rating} value={rating} onChange={setRating} />
          <CountrySelect name="country" label="Country" countries={options.countries} error={err.country} defaultValue={s ? s.country?.code ?? "" : "US"} />
          <GenrePicker genres={options.genres} error={err.genres} initial={s?.genres} />
        </Section>

        <Section title="Art">
          <Input name="default_art_filename" label="Default art filename" error={err.default_art_filename} defaultValue={s?.default_art_filename ?? ""} />
          <Input name="background_art_filename" label="Background art filename" error={err.background_art_filename} defaultValue={s?.background_art_filename ?? ""} />
          <Input name="vertical_art_filename" label="Vertical art filename" error={err.vertical_art_filename} defaultValue={s?.vertical_art_filename ?? ""} />
          <Input name="box_art_filename" label="Box art filename" error={err.box_art_filename} defaultValue={s?.box_art_filename ?? ""} />
          <Input name="hero_art_filename" label="Hero art filename" error={err.hero_art_filename} defaultValue={s?.hero_art_filename ?? ""} />
        </Section>

        <Section title="Distribution">
          <Input name="tms_id" label="TMS ID (optional)" error={err.tms_id} defaultValue={s?.tms_id ?? ""} />
          {s ? (
            <Locked label="Sling ID" value={s.sling_id} mono />
          ) : (
            <p className="self-end pb-2 text-xs text-muted">Series GUID and Sling ID are generated when the series is saved.</p>
          )}
        </Section>

        {state.error && <ErrorBox>{state.error}</ErrorBox>}
        <SubmitRow pending={pending} label={s ? "Save changes" : "Add series"} note={s ? "Emptied fields are cleared." : "Only the name is required."} />
      </ActionForm>
      {s && <DeleteButton what="series" action={removeSeries.bind(null, s.id)} note="The series is hidden from the tracker. Only possible once it has no titles; it stays in the database." />}
    </div>
  );
}
