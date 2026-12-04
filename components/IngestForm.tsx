"use client";

import { startTransition, useActionState, useId, useMemo, useState, type ReactNode } from "react";
import { ingestTitle, type IngestState } from "@/app/actions/titles";
import type { IngestOptions } from "@/lib/queries";

const TYPES = ["Movie", "Series", "Event", "Live Event"];
const RATINGS = ["G", "PG", "PG13", "TV-G", "TV-PG", "TV-14"];
const SLING_CATEGORIES = ["MMA", "Bare Knuckle", "Boxing", "Movies / Documentries", "Pub Sports", "Other Sports", "Podcasts"];

const inputCls =
  "w-full rounded-md border border-line bg-background px-3 py-2 text-sm outline-none focus:border-accent aria-[invalid=true]:border-red-500";

export function IngestForm({ options }: { options: IngestOptions }) {
  const [state, action, pending] = useActionState<IngestState, FormData>(ingestTitle, {});
  const err = state.fieldErrors ?? {};

  // Series: searchable by name; the matching id goes in a hidden field.
  const [seriesText, setSeriesText] = useState("");
  const seriesByName = useMemo(() => new Map(options.series.map((s) => [s.name.toLowerCase(), s])), [options.series]);
  const series = seriesByName.get(seriesText.trim().toLowerCase());
  const licensorName = (id: string | null) => options.licensors.find((l) => l.id === id)?.name;
  const [type, setType] = useState("");

  return (
    <form
      // Submit without React's automatic form reset, so typed values stay when there are errors.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-6"
      noValidate
    >
      {state.error && <ErrorBox>{state.error}{Object.keys(err).length > 0 && " See the highlighted fields."}</ErrorBox>}

      <Section title="Basics">
        <Input name="title" label="Title" required error={err.title} className="sm:col-span-2" />
        <Select name="type" label="Type" options={TYPES} error={err.type} value={type} onChange={setType} />
        <div>
          <Label htmlFor="series-name">Series</Label>
          <input
            id="series-name"
            list="series-options"
            value={seriesText}
            onChange={(e) => {
              setSeriesText(e.target.value);
              const match = seriesByName.get(e.target.value.trim().toLowerCase());
              if (match && !type) setType("Series");
            }}
            placeholder="Type to search…"
            aria-invalid={!!err.series_id || (!!seriesText.trim() && !series)}
            className={inputCls}
          />
          <datalist id="series-options">
            {options.series.map((s) => <option key={s.id} value={s.name} />)}
          </datalist>
          <input type="hidden" name="series_id" value={series?.id ?? ""} />
          <Hint error={err.series_id ?? (seriesText.trim() && !series ? "No series with this name. Pick one from the list." : undefined)}>
            Leave empty for a movie or one-off event.
          </Hint>
        </div>
        <Input name="season_number" label="Season" type="number" min={0} error={err.season_number} />
        <Input name="episode_number" label="Episode" type="number" min={0} error={err.episode_number} />
        <div>
          <Label htmlFor="licensor_id">Licensor</Label>
          <select id="licensor_id" name="licensor_id" defaultValue="" aria-invalid={!!err.licensor_id} className={inputCls}>
            <option value="">
              {series ? `Same as series${licensorName(series.licensor_id) ? ` (${licensorName(series.licensor_id)})` : " (none)"}` : "None"}
            </option>
            {options.licensors.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <Hint error={err.licensor_id} />
        </div>
        <Input name="release_date" label="Release date" type="date" error={err.release_date} />
        <Input name="duration_minutes" label="Duration (minutes)" type="number" min={0} step="any" error={err.duration_minutes} />
      </Section>

      <Section title="Descriptions">
        <Text name="synopsis" label="Synopsis" max={250} error={err.synopsis} />
        <Text name="short_synopsis" label="Short synopsis" max={110} error={err.short_synopsis} />
        <Input name="main_cast" label="Main cast" error={err.main_cast} />
        <Input name="tags" label="Tags" hint="Separate with commas." error={err.tags} />
      </Section>

      <Section title="Classification">
        <Select name="rating" label="Rating" options={RATINGS} error={err.rating} />
        <div>
          <Label htmlFor="country_of_origin">Country of origin</Label>
          <select id="country_of_origin" name="country_of_origin" defaultValue="" aria-invalid={!!err.country_of_origin} className={inputCls}>
            <option value="">—</option>
            {options.countries.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
          </select>
          <Hint error={err.country_of_origin} />
        </div>
        <GenrePicker genres={options.genres} error={err.genres} />
        <Select name="sling_category" label="Sling category" options={SLING_CATEGORIES} error={err.sling_category} />
        <Input name="analytics_category" label="Analytics category" error={err.analytics_category} />
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="women" className="size-4 accent-accent" />
          Women&apos;s content
        </label>
      </Section>

      <Section title="Files">
        <Input name="asset_filename" label="Asset filename" error={err.asset_filename} />
        <Input name="file_path" label="File path" error={err.file_path} />
        <Input name="original_video_filename" label="Original video filename" error={err.original_video_filename} />
        <Input name="original_captions_filename" label="Original captions filename" error={err.original_captions_filename} />
        <Input name="original_art_filename" label="Original art filename" error={err.original_art_filename} />
        <Input name="textless_art_filename" label="Textless art filename" error={err.textless_art_filename} />
        <Input name="vertical_art_filename" label="Vertical art filename" error={err.vertical_art_filename} />
      </Section>

      <Section title="Distribution">
        <Input name="ad_break_frames" label="Ad breaks" placeholder="00:12:30;15, 00:25:10;00" hint="Timecodes HH:MM:SS;FF, separated by commas." error={err.ad_break_frames} className="sm:col-span-2" />
        <Input name="sling_id" label="Sling ID" inputMode="numeric" hint="12 digits." error={err.sling_id} />
        <Input name="tms_id" label="TMS ID" error={err.tms_id} />
        <Input name="deal_id" label="Deal ID" error={err.deal_id} />
        <Input name="id" label="Title GUID" hint="Leave empty to generate one." error={err.id} />
      </Section>

      {state.error && <ErrorBox>{state.error}</ErrorBox>}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60">
          {pending ? "Saving…" : "Add title"}
        </button>
        <span className="text-xs text-muted">Only Title is required.</span>
      </div>
    </form>
  );
}

// ── Genres: pick from the Roku list; chips keep the order ─────────────────────
function GenrePicker({ genres, error }: { genres: string[]; error?: string }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [text, setText] = useState("");
  const byLower = useMemo(() => new Map(genres.map((g) => [g.toLowerCase(), g])), [genres]);
  const add = (value: string) => {
    const g = byLower.get(value.trim().toLowerCase());
    if (g && !picked.includes(g)) setPicked([...picked, g]);
    if (g) setText("");
  };
  return (
    <div className="sm:col-span-2">
      <Label htmlFor="genre-input">Genres</Label>
      <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-line bg-background px-2 py-1.5 focus-within:border-accent">
        {picked.map((g) => (
          <span key={g} className="inline-flex items-center gap-1 rounded bg-accent/15 px-2 py-0.5 text-xs font-medium text-accent">
            {g}
            <button type="button" aria-label={`Remove ${g}`} onClick={() => setPicked(picked.filter((x) => x !== g))} className="hover:text-foreground">×</button>
            <input type="hidden" name="genres" value={g} />
          </span>
        ))}
        <input
          id="genre-input"
          list="genre-options"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (byLower.has(e.target.value.trim().toLowerCase())) add(e.target.value); // picked from the list
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); add(text); }
            if (e.key === "Backspace" && !text && picked.length) setPicked(picked.slice(0, -1));
          }}
          placeholder={picked.length ? "" : "Type a Roku genre…"}
          className="min-w-32 flex-1 bg-transparent px-1 py-0.5 text-sm outline-none"
        />
        <datalist id="genre-options">
          {genres.filter((g) => !picked.includes(g)).map((g) => <option key={g} value={g} />)}
        </datalist>
      </div>
      <Hint error={error}>{text.trim() && !byLower.has(text.trim().toLowerCase()) ? "Not a Roku genre yet. Keep typing or pick from the list." : "The first genre is the main one."}</Hint>
    </div>
  );
}

// ── Small building blocks ───────────────────────────────────────────────────
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-line bg-surface p-5">
      <legend className="px-1 text-sm font-semibold">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function Label({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return <label htmlFor={htmlFor} className="mb-1 block text-sm text-muted">{children}</label>;
}

function Hint({ error, children }: { error?: string; children?: ReactNode }) {
  if (error) return <span role="alert" className="mt-1 block text-xs text-red-600 dark:text-red-400">{error}</span>;
  return children ? <span className="mt-1 block text-xs text-muted">{children}</span> : null;
}

function ErrorBox({ children }: { children: ReactNode }) {
  return <p role="alert" className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-400">{children}</p>;
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { name: string; label: string; hint?: string; error?: string };
function Input({ name, label, hint, error, className, required, ...rest }: InputProps) {
  return (
    <div className={className}>
      <Label htmlFor={name}>{label}{required && <span className="text-red-500"> *</span>}</Label>
      <input id={name} name={name} required={required} aria-invalid={!!error} className={inputCls} {...rest} />
      <Hint error={error}>{hint}</Hint>
    </div>
  );
}

function Select({ name, label, options, error, value, onChange }: {
  name: string; label: string; options: string[]; error?: string; value?: string; onChange?: (v: string) => void;
}) {
  const controlled = value !== undefined ? { value, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange?.(e.target.value) } : { defaultValue: "" };
  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} aria-invalid={!!error} className={inputCls} {...controlled}>
        <option value="">—</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
      <Hint error={error} />
    </div>
  );
}

function Text({ name, label, max, error }: { name: string; label: string; max: number; error?: string }) {
  const [length, setLength] = useState(0);
  const id = useId();
  return (
    <div className="sm:col-span-2">
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id}>{label}</Label>
        <span className={`text-xs ${length > max ? "text-red-600 dark:text-red-400" : "text-muted"}`}>{length}/{max}</span>
      </div>
      <textarea id={id} name={name} rows={name === "synopsis" ? 3 : 2} onChange={(e) => setLength(e.target.value.length)} aria-invalid={!!error || length > max} className={inputCls} />
      <Hint error={error} />
    </div>
  );
}
