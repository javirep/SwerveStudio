"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { ingestTitles, recordedEpisodes, type TitleBlockValues, type TitlesState } from "@/app/actions/ingest";
import { assetFilename, filePath } from "@/lib/naming";
import { dealLabel } from "@/lib/deals";
import type { IngestOptions } from "@/lib/queries";
import {
  CountrySelect, ErrorBox, GenrePicker, Hint, IdScope, Input, inputCls, Label, RATINGS, Section, Select, Text, useFieldId,
} from "./fields";

const TYPES = ["Movie", "Series", "Event", "Live Event"];
const SLING_CATEGORIES = ["MMA", "Bare Knuckle", "Boxing", "Movies / Documentries", "Pub Sports", "Other Sports", "Podcasts"];

// What a new block copies from the one above it, so a batch of episodes only needs titles and descriptions.
type Seed = { type: string; seriesText: string; licensorId: string; season: string; episode: string; rating: string | null };
const EMPTY: Seed = { type: "Series", seriesText: "", licensorId: "", season: "", episode: "", rating: null };

// The Add title form: one or more titles, each in its own block (its own <form>), saved together.
export function TitleForm({ options }: { options: IngestOptions }) {
  const [state, action, pending] = useActionState<TitlesState, { key: string; values: TitleBlockValues }[]>(ingestTitles, { done: [], failed: {} });
  const [blocks, setBlocks] = useState<{ key: string; seed: Seed }[]>([{ key: "1", seed: EMPTY }]);
  const nextKey = useRef(2);
  const forms = useRef(new Map<string, HTMLFormElement>());
  const seeds = useRef(new Map<string, Seed>());
  const doneKeys = new Set(state.done.map((d) => d.key));
  const open = blocks.filter((b) => !doneKeys.has(b.key));

  const addBlock = () => {
    const last = open.at(-1);
    const s = (last && seeds.current.get(last.key)) ?? EMPTY;
    const ep = /^\d+$/.test(s.episode) ? String(Number(s.episode) + 1) : "";
    setBlocks([...blocks, { key: String(nextKey.current++), seed: { ...s, episode: ep } }]);
  };
  const save = () => {
    const payload = open.map((b) => {
      const fd = new FormData(forms.current.get(b.key));
      const values: TitleBlockValues = {};
      for (const k of new Set(fd.keys())) values[k] = k === "genres" ? fd.getAll(k).map(String) : String(fd.get(k));
      return { key: b.key, values };
    });
    startTransition(() => action(payload));
  };

  return (
    <div className="space-y-6">
      {state.done.length > 0 && (
        <div className="rounded-md bg-green-500/10 px-3 py-2 text-sm">
          <p className="font-medium">Added {state.done.length} title{state.done.length === 1 ? "" : "s"}:</p>
          <ul className="mt-1 space-y-0.5">
            {state.done.map((d) => (
              <li key={d.id}>
                <Link href={`/titles-tracker/titles/${d.id}`} className="underline hover:text-accent">{d.title}</Link>
                {d.frequency && <span className="text-muted"> · {d.frequency}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {state.error && <ErrorBox>{state.error}</ErrorBox>}

      {open.map((b, i) => (
        <IdScope key={b.key} value={`t${b.key}-`}>
          <TitleBlock
            options={options} seed={b.seed} number={open.length > 1 ? i + 1 : null}
            failure={state.failed[b.key]}
            formRef={(el) => { if (el) forms.current.set(b.key, el); else forms.current.delete(b.key); }}
            report={(s) => seeds.current.set(b.key, s)}
            onRemove={open.length > 1 ? () => setBlocks(blocks.filter((x) => x.key !== b.key)) : undefined}
            onSubmit={save}
          />
        </IdScope>
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={pending || !open.length} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60">
          {pending ? "Saving…" : open.length > 1 ? `Add ${open.length} titles` : "Add title"}
        </button>
        <button type="button" onClick={addBlock} disabled={pending} className="rounded-md border border-line px-3 py-2 text-sm hover:bg-subtle disabled:opacity-60">
          + Add another title
        </button>
        <span className="text-xs text-muted">Only Title is required. A new title copies the series, season and licensor of the one above, with the next episode.</span>
      </div>
    </div>
  );
}

function TitleBlock({ options, seed, number, failure, formRef, report, onRemove, onSubmit }: {
  options: IngestOptions; seed: Seed; number: number | null;
  failure?: { error: string; fieldErrors?: Record<string, string> };
  formRef: (el: HTMLFormElement | null) => void; report: (s: Seed) => void; onRemove?: () => void; onSubmit: () => void;
}) {
  const err = failure?.fieldErrors ?? {};

  const [type, setType] = useState(seed.type);
  const isSeries = type === "Series";
  const [title, setTitle] = useState("");

  // Series: searchable by name; the matching id goes in a hidden field.
  const [seriesText, setSeriesText] = useState(seed.seriesText);
  const seriesByName = useMemo(() => new Map(options.series.map((s) => [s.name.toLowerCase(), s])), [options.series]);
  const series = isSeries ? seriesByName.get(seriesText.trim().toLowerCase()) : undefined;

  // Highest episode recorded per season for the chosen series, for the "Last one" checkboxes.
  const [recorded, setRecorded] = useState<{ seriesId: string; seasons: Record<number, number> } | null>(null);
  const loadRecorded = (id: string) => startTransition(async () => setRecorded({ seriesId: id, seasons: await recordedEpisodes(id) }));
  const onSeriesText = (text: string) => {
    setSeriesText(text);
    const match = seriesByName.get(text.trim().toLowerCase());
    if (match && match.id !== recorded?.seriesId) loadRecorded(match.id);
  };
  // A copied series loads its recorded episodes once.
  const seededSeries = useRef(seed.seriesText);
  useEffect(() => {
    const match = seriesByName.get(seededSeries.current.trim().toLowerCase());
    seededSeries.current = "";
    if (match) loadRecorded(match.id);
  }, [seriesByName]);
  const seasons = series && recorded?.seriesId === series.id ? recorded.seasons : null;
  const lastSeason = seasons ? Math.max(0, ...Object.keys(seasons).map(Number)) : 0;

  const [season, setSeason] = useState(seed.season);
  const [seasonLast, setSeasonLast] = useState(false);
  const [episode, setEpisode] = useState(seed.episode);
  const [episodeLast, setEpisodeLast] = useState(false);
  const seasonValue = seasonLast && seasons ? String(lastSeason + 1) : season;
  const lastEpisode = seasons?.[Number(seasonValue) || 0] ?? 0;
  const episodeValue = episodeLast && seasons ? String(lastEpisode + 1) : episode;

  // Licensor: chosen, or the series' licensor.
  const [licensorId, setLicensorId] = useState(seed.licensorId);
  const licensorById = useMemo(() => new Map(options.licensors.map((l) => [l.id, l])), [options.licensors]);
  const seriesLicensor = series?.licensor_id ? licensorById.get(series.licensor_id) : undefined;
  const licensor = licensorId ? licensorById.get(licensorId) : seriesLicensor;

  const licensorDeals = licensor ? options.deals.filter((d) => d.licensor_id === licensor.id) : [];

  // Rating follows the type (TV-G for series, G otherwise) until someone picks one.
  const [rating, setRating] = useState<string | null>(seed.rating);

  // For "+ Add another title".
  useEffect(() => {
    report({ type, seriesText, licensorId, season: seasonValue, episode: episodeValue, rating });
  });

  // Preview of what the server will save (Master Tracker formulas).
  const naming = {
    title, licensor: licensor ?? null, seriesName: series?.name,
    season: seasonValue ? Number(seasonValue) : null, episode: episodeValue ? Number(episodeValue) : null,
  };
  const asset = assetFilename(naming);
  const path = filePath(naming);
  const lastHint = seasons
    ? lastSeason > 0 || seasons[0] ? `Last recorded: S${lastSeason}E${seasons[lastSeason] ?? 0}` : "Nothing recorded yet."
    : series ? "Checking recorded episodes…" : "Pick a series first.";
  const id = { licensor: useFieldId("licensor_id"), deal: useFieldId("deal_id"), series: useFieldId("series-name"), seriesList: useFieldId("series-options") };

  return (
    <form ref={formRef} noValidate onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <Section title={number ? `Title ${number}` : "Title"} aside={<IngestInFrequency licensor={licensor} />}>
        {failure && <p role="alert" className="text-sm text-red-600 sm:col-span-2">{failure.error}</p>}
        {err.send_to_frequency && <p role="alert" className="text-xs text-red-600 sm:col-span-2">{err.send_to_frequency}</p>}
        <Input name="title" label="Title" required error={err.title} className="sm:col-span-2" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div>
          <Label htmlFor={id.licensor}>Licensor</Label>
          <select id={id.licensor} name="licensor_id" value={licensorId} onChange={(e) => setLicensorId(e.target.value)} aria-invalid={!!err.licensor_id} className={inputCls}>
            <option value="">{series ? `Same as series (${seriesLicensor?.name ?? "none"})` : "—"}</option>
            {options.licensors.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <Hint error={err.licensor_id} />
        </div>
        <div>
          <Label htmlFor={id.deal}>Deal</Label>
          <select id={id.deal} name="deal_id" defaultValue="" key={licensor?.id ?? "none"} disabled={!licensor} aria-invalid={!!err.deal_id} className={inputCls}>
            <option value="">{!licensor ? "Pick a licensor first" : licensorDeals.length ? "—" : "No deals for this licensor"}</option>
            {licensorDeals.map((d) => <option key={d.id} value={d.id}>{dealLabel(d)}</option>)}
          </select>
          <Hint error={err.deal_id}>Deals of the title&apos;s licensor.</Hint>
        </div>
        <Select name="type" label="Type" options={TYPES} error={err.type} value={type} onChange={setType} />
        {isSeries && (
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
            <div>
              <Label htmlFor={id.series}>Series</Label>
              <input
                id={id.series}
                list={id.seriesList}
                value={seriesText}
                onChange={(e) => onSeriesText(e.target.value)}
                placeholder="Type to search…"
                aria-invalid={!!err.series_id || (!!seriesText.trim() && !series)}
                className={inputCls}
              />
              <datalist id={id.seriesList}>
                {options.series.map((s) => <option key={s.id} value={s.name} />)}
              </datalist>
              <input type="hidden" name="series_id" value={series?.id ?? ""} />
              <Hint error={err.series_id ?? (seriesText.trim() && !series ? "No series with this name. Pick one from the list." : undefined)}>{lastHint}</Hint>
            </div>
            <NumberWithLast
              name="season_number" label="Season" value={seasonValue} onChange={setSeason}
              last={seasonLast} onLast={setSeasonLast} canLast={!!seasons} error={err.season_number}
            />
            <NumberWithLast
              name="episode_number" label="Episode" value={episodeValue} onChange={setEpisode}
              last={episodeLast} onLast={setEpisodeLast} canLast={!!seasons} error={err.episode_number}
              hint={seasons ? `Last in S${Number(seasonValue) || 0}: E${lastEpisode}` : undefined}
            />
          </div>
        )}
        <Text name="synopsis" label="Synopsis" max={250} error={err.synopsis} />
        <Text name="short_synopsis" label="Short synopsis" max={110} error={err.short_synopsis} />
        <Input name="main_cast" label="Main cast" error={err.main_cast} />
        <Input name="tags" label="Tags" hint="Separate with commas." error={err.tags} />
        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
          <Input name="release_date" label="Release date" type="date" error={err.release_date} />
          <Select name="rating" label="Rating" options={RATINGS} error={err.rating} value={rating ?? (isSeries ? "TV-G" : "G")} onChange={setRating} />
          <CountrySelect name="country_of_origin" label="Country of origin" countries={options.countries} error={err.country_of_origin} />
        </div>
        <GenrePicker genres={options.genres} error={err.genres} />
        <Select name="sling_category" label="Sling category" options={SLING_CATEGORIES} error={err.sling_category} />
        <Input name="analytics_category" label="Analytics category" error={err.analytics_category} />
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="women" className="size-4 accent-accent" />
          Women&apos;s content
        </label>
        <p className="text-xs text-muted sm:col-span-2">
          Before saving, the files are checked in Wasabi. The video, captions and thumbnail must be at the file path under the
          asset filename (.mp4, .srt, .jpg), or somewhere in the licensor&apos;s folder under the asset or original filename,
          in which case they&apos;re moved into place. Textless and vertical art must be in the licensor&apos;s folder.
        </p>
        <Generated label="Asset filename" value={asset} empty="Needs a licensor and a title (or series, season and episode)." />
        <Generated label="File path" value={path} empty="Needs a licensor." />
        <Input name="original_video_filename" label="Original video filename" error={err.original_video_filename} />
        <Input name="original_captions_filename" label="Original captions filename" error={err.original_captions_filename} />
        <Input name="original_art_filename" label="Original art filename" error={err.original_art_filename} />
        <Input name="textless_art_filename" label="Textless art filename" hint="Empty: the series' background art." error={err.textless_art_filename} />
        <Input name="vertical_art_filename" label="Vertical art filename" hint="Empty: the series' vertical art." error={err.vertical_art_filename} />
        <Input name="ad_break_frames" label="Ad breaks (optional)" placeholder="00:12:30;15, 00:25:10;00" hint="Timecodes HH:MM:SS;FF, separated by commas." error={err.ad_break_frames} className="sm:col-span-2" />
        <Input name="tms_id" label="TMS ID (optional)" error={err.tms_id} />
        <p className="self-end pb-2 text-xs text-muted">Title GUID and Sling ID are generated when the title is saved.</p>
        {onRemove && (
          <div className="sm:col-span-2">
            <button type="button" onClick={onRemove} className="text-xs text-muted underline hover:text-red-600">Remove this title</button>
          </div>
        )}
      </Section>
    </form>
  );
}

// "Ingest in Frequency": adds the title to its licensor's primary channel MRSS feed. The tooltip says why it's off.
function IngestInFrequency({ licensor }: { licensor?: IngestOptions["licensors"][number] }) {
  const ch = licensor?.channel;
  const why = !licensor ? "Pick a licensor first."
    : !ch ? `${licensor.name} has no primary channel.`
    : ch.feed_enabled ? `Adds it to ${ch.name}'s MRSS feed, which Frequency ingests from.`
    : `${ch.name}'s MRSS feed isn't run by Swerve Studio yet.`;
  return (
    <label title={why} className={`flex items-center gap-2 text-sm ${ch?.feed_enabled ? "" : "text-muted"}`}>
      {/* Ticked by default once it can be used; the key resets it when that changes. */}
      <input type="checkbox" name="send_to_frequency" key={ch?.feed_enabled ? "on" : "off"} defaultChecked={!!ch?.feed_enabled} disabled={!ch?.feed_enabled} className="size-4 accent-accent" />
      Ingest in Frequency
    </label>
  );
}

// Season / Episode: a number, or "Last one" = the last recorded + 1 (locked while checked).
function NumberWithLast({ name, label, value, onChange, last, onLast, canLast, hint, error }: {
  name: string; label: string; value: string; onChange: (v: string) => void;
  last: boolean; onLast: (v: boolean) => void; canLast: boolean; hint?: string; error?: string;
}) {
  const id = useFieldId(name);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <Label htmlFor={id}>{label}</Label>
        <label className={`flex items-center gap-1.5 text-xs ${canLast ? "text-muted" : "text-muted/50"}`}>
          <input type="checkbox" checked={last && canLast} disabled={!canLast} onChange={(e) => onLast(e.target.checked)} className="size-3.5 accent-accent" />
          Last one
        </label>
      </div>
      <input
        id={id} name={name} type="number" min={0} value={value}
        readOnly={last && canLast} onChange={(e) => onChange(e.target.value)}
        aria-invalid={!!error} className={`${inputCls} read-only:bg-subtle read-only:text-muted`}
      />
      <Hint error={error}>{hint}</Hint>
    </div>
  );
}

// Read-only field the server fills in.
function Generated({ label, value, empty }: { label: string; value: string | null; empty: string }) {
  return (
    <div>
      <span className="mb-1 block text-sm text-muted">{label}</span>
      <div aria-readonly className="min-h-[38px] rounded-md border border-line bg-subtle px-3 py-2 font-mono text-xs leading-5 break-all text-muted">
        {value ?? <span className="font-sans italic">{empty}</span>}
      </div>
      <span className="mt-1 block text-xs text-muted">Generated from licensor and series (Master Tracker formula).</span>
    </div>
  );
}

