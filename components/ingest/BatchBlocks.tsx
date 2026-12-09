"use client";

// Blocks of the Ingest page's batch (see TitleForm): a licensor or a series to add along with titles, prefilled from an
// .xlsx upload. Each block is its own <form>; the page collects them all on save.
import { useState, type FormEvent, type ReactNode } from "react";
import type { RowValues } from "@/lib/ingest-sheet";
import type { IngestOptions } from "@/lib/queries";
import { CountrySelect, GenrePicker, Hint, Input, inputCls, Label, RATINGS, Section, Select, Text, useFieldId } from "./fields";

export type Failure = { error: string; fieldErrors?: Record<string, string> };

// Errors to show: the server's after a save, otherwise the file's, each hidden once its field is edited.
export function useBlockErrors(importErrors: Record<string, string> | undefined, failure: Failure | undefined) {
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const onChange = (e: FormEvent<HTMLFormElement>) => {
    const t = e.target as HTMLInputElement;
    const f = t.name || t.dataset.field;
    if (f && !touched.has(f)) setTouched(new Set(touched).add(f));
  };
  const fromFile = Object.fromEntries(Object.entries(importErrors ?? {}).filter(([k]) => !touched.has(k)));
  return { err: failure ? failure.fieldErrors ?? {} : fromFile, onChange };
}

// A select's options, plus the file's value when it isn't one of them, so it shows (highlighted) instead of vanishing.
export const withRaw = (options: string[], raw: string | undefined) => (raw && !options.includes(raw) ? [...options, raw] : options);
export const str = (v: RowValues | undefined, k: string) => (typeof v?.[k] === "string" ? (v[k] as string) : "");

export type BlockProps = {
  options: IngestOptions; values?: RowValues; importErrors?: Record<string, string>; failure?: Failure; number: number | null;
  pendingLicensors: string[]; formRef: (el: HTMLFormElement | null) => void; onRemove?: () => void; onSubmit: () => void;
};

function BlockForm({ title, formRef, onSubmit, onChange, failure, onRemove, children }: {
  title: string; formRef: BlockProps["formRef"]; onSubmit: () => void; onChange: (e: FormEvent<HTMLFormElement>) => void;
  failure?: Failure; onRemove?: () => void; children: ReactNode;
}) {
  return (
    <form ref={formRef} noValidate onChange={onChange} onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <Section title={title}>
        {failure && <p role="alert" className="text-sm text-red-600 sm:col-span-2">{failure.error}</p>}
        {children}
        {onRemove && (
          <div className="sm:col-span-2">
            <button type="button" onClick={onRemove} className="text-xs text-muted underline hover:text-red-600">Remove</button>
          </div>
        )}
      </Section>
    </form>
  );
}

// Licensor select for series and titles: existing licensors, licensors added in this batch (by name), and the file's
// value when it matches neither. Non-id values are sent as the licensor's name.
export function LicensorSelect({ options, pending, value, onChange, error, emptyLabel = "—" }: {
  options: IngestOptions["licensors"]; pending: string[]; value: string; onChange?: (v: string) => void; error?: string; emptyLabel?: string;
}) {
  const id = useFieldId("licensor_id");
  const known = options.some((l) => l.id === value) || pending.some((n) => n === value);
  return (
    <div>
      <Label htmlFor={id}>Licensor</Label>
      <select
        id={id} name="licensor_id" aria-invalid={!!error} className={inputCls}
        {...(onChange ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value) } : { defaultValue: value })}
      >
        <option value="">{emptyLabel}</option>
        {pending.length > 0 && (
          <optgroup label="Added in this batch">
            {pending.map((n) => <option key={n} value={n}>{n}</option>)}
          </optgroup>
        )}
        {value && !known && <option value={value}>{value}</option>}
        {options.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <Hint error={error} />
    </div>
  );
}

export function LicensorBlock({ options, values, importErrors, failure, number, formRef, onRemove, onSubmit }: BlockProps) {
  const { err, onChange } = useBlockErrors(importErrors, failure);
  const channelId = useFieldId("primary_channel_id");
  const rawChannel = str(values, "primary_channel_id");
  const knownChannel = options.channels.some((c) => c.id === rawChannel);
  return (
    <BlockForm title={number ? `Licensor ${number}` : "Licensor"} {...{ formRef, onSubmit, onChange, failure, onRemove }}>
      <Input name="name" label="Name" required error={err.name} defaultValue={str(values, "name")} />
      <Input name="code" label="Code (optional)" maxLength={10} placeholder="e.g. MEID" error={err.code} defaultValue={str(values, "code")} hint="2–10 letters or digits. Starts the asset filenames." />
      <div>
        <Label htmlFor={channelId}>Primary channel</Label>
        <select id={channelId} name="primary_channel_id" defaultValue={rawChannel} aria-invalid={!!err.primary_channel_id} className={inputCls}>
          <option value="">None</option>
          {rawChannel && !knownChannel && <option value={rawChannel}>{rawChannel}</option>}
          {options.channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Hint error={err.primary_channel_id}>The Frequency channel its titles are ingested into.</Hint>
      </div>
    </BlockForm>
  );
}

export function SeriesBlock({ options, values, importErrors, failure, number, pendingLicensors, formRef, onRemove, onSubmit }: BlockProps) {
  const { err, onChange } = useBlockErrors(importErrors, failure);
  const [rating, setRating] = useState(str(values, "rating") || "TV-G");
  const country = str(values, "country");
  const date = str(values, "release_date");
  return (
    <BlockForm title={number ? `Series ${number}` : "Series"} {...{ formRef, onSubmit, onChange, failure, onRemove }}>
      <Input name="name" label="Series name" required error={err.name} className="sm:col-span-2" defaultValue={str(values, "name")} />
      <LicensorSelect options={options.licensors} pending={pendingLicensors} value={str(values, "licensor_id")} error={err.licensor_id} />
      <Input name="release_date" label="Release date" type={err.release_date ? "text" : "date"} error={err.release_date} defaultValue={date} />
      <Text name="synopsis" label="Synopsis" max={250} error={err.synopsis} defaultValue={str(values, "synopsis")} />
      <Text name="short_synopsis" label="Short synopsis" max={110} error={err.short_synopsis} defaultValue={str(values, "short_synopsis")} />
      <Input name="main_cast" label="Main cast" error={err.main_cast} defaultValue={str(values, "main_cast")} />
      <Input name="tags" label="Tags" hint="Separate with commas." error={err.tags} defaultValue={str(values, "tags")} />
      <Select name="rating" label="Rating" options={withRaw(RATINGS, rating)} error={err.rating} value={rating} onChange={setRating} />
      <CountrySelect
        name="country" label="Country" error={err.country} defaultValue={country || "US"}
        countries={country && !options.countries.some((c) => c.code === country) ? [...options.countries, { code: country, name: country }] : options.countries}
      />
      <GenrePicker genres={options.genres} error={err.genres} initial={(values?.genres as string[] | undefined) ?? []} />
      <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
        <Input name="default_art_filename" label="Default art filename" error={err.default_art_filename} defaultValue={str(values, "default_art_filename")} />
        <Input name="background_art_filename" label="Background art filename" error={err.background_art_filename} defaultValue={str(values, "background_art_filename")} />
        <Input name="vertical_art_filename" label="Vertical art filename" error={err.vertical_art_filename} defaultValue={str(values, "vertical_art_filename")} />
      </div>
      <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
        <Input name="box_art_filename" label="Box art filename" error={err.box_art_filename} defaultValue={str(values, "box_art_filename")} />
        <Input name="hero_art_filename" label="Hero art filename" error={err.hero_art_filename} defaultValue={str(values, "hero_art_filename")} />
        <Input name="tms_id" label="TMS ID (optional)" error={err.tms_id} defaultValue={str(values, "tms_id")} />
      </div>
    </BlockForm>
  );
}
