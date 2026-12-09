"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useMemo, useRef, useState } from "react";
import { ingestBatch, recordedEpisodes, type BatchBlock, type BlockKind, type TitlesState } from "@/app/actions/ingest";
import { downloadTemplate, parseWorkbook, type RowValues } from "@/lib/ingest-sheet";
import { assetFilename, filePath } from "@/lib/naming";
import { dealLabel } from "@/lib/deals";
import type { IngestOptions } from "@/lib/queries";
import { LicensorBlock, LicensorSelect, SeriesBlock, str, useBlockErrors, withRaw, type Failure } from "./BatchBlocks";
import { CountrySelect, ErrorBox, GenrePicker, Hint, IdScope, Input, inputCls, Label, RATINGS, Section, Select, Text, useFieldId } from "./fields";

const TYPES = ["Movie", "Series", "Event", "Live Event"];
const SLING_CATEGORIES = ["MMA", "Bare Knuckle", "Boxing", "Movies / Documentries", "Pub Sports", "Other Sports", "Podcasts"];

// What a new title block copies from the one above it, so a batch of episodes only needs titles and descriptions.
type Seed = { type: string; seriesText: string; licensorId: string; season: string; episode: string; rating: string | null };
const EMPTY: Seed = { type: "Series", seriesText: "", licensorId: "", season: "", episode: "", rating: null };

type Block = { key: string; kind: BlockKind; seed?: Seed; values?: RowValues; errors?: Record<string, string> };
const KIND_ORDER: BlockKind[] = ["licensors", "series", "titles"];

// The Ingest page: one or more titles (and licensors and series from an .xlsx upload), each block its own <form>,
// saved together in the order licensors → series → titles.
export function TitleForm({ options }: { options: IngestOptions }) {
  const [state, action, pending] = useActionState<TitlesState, BatchBlock[]>(ingestBatch, { done: [], failed: {} });
  const [blocks, setBlocks] = useState<Block[]>([{ key: "t1", kind: "titles", seed: EMPTY }]);
  const [importNote, setImportNote] = useState<{ text: string; warnings: string[]; problems: number } | null>(null);
  const [importing, setImporting] = useState(false);
  const nextKey = useRef(2);
  const forms = useRef(new Map<string, HTMLFormElement>());
  const seeds = useRef(new Map<string, Seed>());
  const fileInput = useRef<HTMLInputElement>(null);
  const doneKeys = new Set(state.done.map((d) => d.key));
  const open = blocks.filter((b) => !doneKeys.has(b.key)).sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
  const ofKind = (k: BlockKind) => open.filter((b) => b.kind === k);
  // Names added in this batch, so titles and series can use them before they exist.
  const pendingLicensors = ofKind("licensors").map((b) => str(b.values, "name")).filter(Boolean);
  const pendingSeries = ofKind("series").map((b) => str(b.values, "name")).filter(Boolean);

  const addTitle = () => {
    const last = ofKind("titles").at(-1);
    const s = (last && seeds.current.get(last.key)) ?? EMPTY;
    const ep = /^\d+$/.test(s.episode) ? String(Number(s.episode) + 1) : "";
    setBlocks([...blocks, { key: `t${nextKey.current++}`, kind: "titles", seed: { ...s, episode: ep } }]);
  };
  const remove = (key: string) => setBlocks(blocks.filter((x) => x.key !== key));

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setImporting(true);
    try {
      const parsed = await parseWorkbook(await file.arrayBuffer(), options);
      const made: Block[] = KIND_ORDER.flatMap((kind) =>
        parsed[kind].map((r) => ({ key: `${kind[0]}${nextKey.current++}`, kind, values: r.values, errors: r.errors })));
      const counts = KIND_ORDER.map((k) => [k, parsed[k].length] as const).filter(([, n]) => n);
      const problems = made.reduce((n, b) => n + Object.keys(b.errors ?? {}).length, 0);
      if (made.length) setBlocks([...blocks.filter((b) => doneKeys.has(b.key)), ...made]);
      setImportNote({
        text: made.length ? `Imported ${counts.map(([k, n]) => `${n} ${n === 1 ? k.replace(/s$/, "").replace(/^serie$/, "series") : k}`).join(", ")} from ${file.name}.` : `Nothing imported from ${file.name}.`,
        warnings: parsed.warnings, problems,
      });
    } catch (e) {
      console.error(e);
      setImportNote({ text: `Couldn't read ${file.name}. Is it an .xlsx file?`, warnings: [], problems: 0 });
    } finally {
      setImporting(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const save = () => {
    const payload: BatchBlock[] = open.map((b) => {
      const fd = new FormData(forms.current.get(b.key));
      const values: Record<string, string | string[]> = {};
      for (const k of new Set(fd.keys())) values[k] = k === "genres" ? fd.getAll(k).map(String) : String(fd.get(k));
      return { key: b.key, kind: b.kind, values };
    });
    startTransition(() => action(payload));
  };
  const nTitles = ofKind("titles").length, nOther = open.length - nTitles;
  const saveLabel = open.length === 1 && nTitles === 1 ? "Add title" : nOther ? `Add ${open.length} rows` : `Add ${nTitles} titles`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-line px-4 py-3 text-sm">
        <span className="text-muted">Several at once?</span>
        <button type="button" onClick={() => fileInput.current?.click()} disabled={importing || pending} className="rounded-md border border-line bg-surface px-3 py-1.5 hover:bg-subtle disabled:opacity-60">
          {importing ? "Reading…" : "Import .xlsx"}
        </button>
        <button type="button" onClick={() => void downloadTemplate()} className="rounded-md border border-line bg-surface px-3 py-1.5 hover:bg-subtle">
          Download template
        </button>
        <input ref={fileInput} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        <span className="text-xs text-muted">Sheets Titles, Series and Licensors (any can be left out). Importing replaces the blocks below.</span>
      </div>
      {importNote && (
        <div className="rounded-md bg-subtle px-3 py-2 text-sm">
          <p>
            {importNote.text}{" "}
            {importNote.problems > 0 && <span className="text-red-600">{importNote.problems} value{importNote.problems === 1 ? " needs" : "s need"} fixing (highlighted below).</span>}
          </p>
          {importNote.warnings.map((w) => <p key={w} className="text-xs text-muted">{w}</p>)}
        </div>
      )}

      {state.done.length > 0 && (
        <div className="rounded-md bg-green-500/10 px-3 py-2 text-sm">
          <p className="font-medium">Added {state.done.length}:</p>
          <ul className="mt-1 space-y-0.5">
            {state.done.map((d) => (
              <li key={d.key}>
                <Link href={d.href} className="underline hover:text-accent">{d.label}</Link>
                {d.note && <span className="text-muted"> · {d.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {state.error && <ErrorBox>{state.error}</ErrorBox>}

      {open.map((b) => {
        const same = ofKind(b.kind);
        const number = same.length > 1 ? same.indexOf(b) + 1 : null;
        const common = {
          options, values: b.values, importErrors: b.errors, failure: state.failed[b.key] as Failure | undefined, number, pendingLicensors,
          formRef: (el: HTMLFormElement | null) => { if (el) forms.current.set(b.key, el); else forms.current.delete(b.key); },
          onRemove: open.length > 1 ? () => remove(b.key) : undefined, onSubmit: save,
        };
        return (
          <IdScope key={b.key} value={`${b.key}-`}>
            {b.kind === "licensors" ? <LicensorBlock {...common} />
              : b.kind === "series" ? <SeriesBlock {...common} />
              : <TitleBlock {...common} seed={b.seed ?? EMPTY} pendingSeries={pendingSeries} report={(s) => seeds.current.set(b.key, s)} />}
          </IdScope>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={save} disabled={pending || !open.length} className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60">
          {pending ? "Saving…" : saveLabel}
        </button>
        <button type="button" onClick={addTitle} disabled={pending} className="rounded-md border border-line px-3 py-2 text-sm hover:bg-subtle disabled:opacity-60">
          + Add another title
        </button>
        <span className="text-xs text-muted">Only Title is required. A new title copies the series, season and licensor of the one above, with the next episode.</span>
      </div>
    </div>
  );
}

function TitleBlock({ options, seed, values, importErrors, failure, number, pendingLicensors, pendingSeries, formRef, report, onRemove, onSubmit }: {
  options: IngestOptions; seed: Seed; values?: RowValues; importErrors?: Record<string, string>; failure?: Failure; number: number | null;
  pendingLicensors: string[]; pendingSeries: string[];
  formRef: (el: HTMLFormElement | null) => void; report: (s: Seed) => void; onRemove?: () => void; onSubmit: () => void;
}) {
  const { err, onChange } = useBlockErrors(importErrors, failure);
  const v = (k: string) => str(values, k);

  const [type, setType] = useState(v("type") || seed.type);
  const isSeries = type === "Series";
  const [title, setTitle] = useState(v("title"));

  // Series: searchable by name; the matching id goes in a hidden field (or the name, for a series added in this batch).
  const [seriesText, setSeriesText] = useState(v("series") || seed.seriesText);
  const seriesByName = useMemo(() => new Map(options.series.map((s) => [s.name.toLowerCase(), s])), [options.series]);
  const series = isSeries ? seriesByName.get(seriesText.trim().toLowerCase()) : undefined;
  const seriesInBatch = !series && pendingSeries.some((n) => n.toLowerCase() === seriesText.trim().toLowerCase());

  // Highest episode recorded per season for the chosen series, for the "Last one" checkboxes.
  const [recorded, setRecorded] = useState<{ seriesId: string; seasons: Record<number, number> } | null>(null);
  const loadRecorded = (id: string) => startTransition(async () => setRecorded({ seriesId: id, seasons: await recordedEpisodes(id) }));
  const onSeriesText = (text: string) => {
    setSeriesText(text);
    const match = seriesByName.get(text.trim().toLowerCase());
    if (match && match.id !== recorded?.seriesId) loadRecorded(match.id);
  };
  // A copied or imported series loads its recorded episodes once.
  const seededSeries = useRef(v("series") || seed.seriesText);
  useEffect(() => {
    const match = seriesByName.get(seededSeries.current.trim().toLowerCase());
    seededSeries.current = "";
    if (match) loadRecorded(match.id);
  }, [seriesByName]);
  const seasons = series && recorded?.seriesId === series.id ? recorded.seasons : null;
  const lastSeason = seasons ? Math.max(0, ...Object.keys(seasons).map(Number)) : 0;

  const [season, setSeason] = useState(v("season_number") || seed.season);
  const [seasonLast, setSeasonLast] = useState(false);
  const [episode, setEpisode] = useState(v("episode_number") || seed.episode);
  const [episodeLast, setEpisodeLast] = useState(false);
  const seasonValue = seasonLast && seasons ? String(lastSeason + 1) : season;
  const lastEpisode = seasons?.[Number(seasonValue) || 0] ?? 0;
  const episodeValue = episodeLast && seasons ? String(lastEpisode + 1) : episode;

  // Licensor: chosen, or the series' licensor.
  const [licensorId, setLicensorId] = useState(v("licensor_id") || seed.licensorId);
  const licensorById = useMemo(() => new Map(options.licensors.map((l) => [l.id, l])), [options.licensors]);
  const seriesLicensor = series?.licensor_id ? licensorById.get(series.licensor_id) : undefined;
  const licensor = licensorId ? licensorById.get(licensorId) : seriesLicensor;

  const licensorDeals = licensor ? options.deals.filter((d) => d.licensor_id === licensor.id) : [];

  // Rating follows the type (TV-G for series, G otherwise) until someone picks one.
  const [rating, setRating] = useState<string | null>(v("rating") || seed.rating);

  // For "+ Add another title".
  useEffect(() => {
    report({ type, seriesText, licensorId, season: seasonValue, episode: episodeValue, rating });
  });

  // Preview of what the server will save (Master Tracker formulas).
  const naming = {
    title, licensor: licensor ?? null, seriesName: series?.name ?? (seriesInBatch ? seriesText.trim() : undefined),
    season: seasonValue ? Number(seasonValue) : null, episode: episodeValue ? Number(episodeValue) : null,
  };
  const asset = assetFilename(naming);
  const path = filePath(naming);
  const lastHint = seasons
    ? lastSeason > 0 || seasons[0] ? `Last recorded: S${lastSeason}E${seasons[lastSeason] ?? 0}` : "Nothing recorded yet."
    : series ? "Checking recorded episodes…" : seriesInBatch ? "Added in this batch." : "Pick a series first.";
  const seriesError = err.series_id ?? err.series ?? (seriesText.trim() && !series && !seriesInBatch ? `No series named "${seriesText.trim()}". Pick one from the list.` : undefined);
  const country = v("country_of_origin");
  const id = { deal: useFieldId("deal_id"), series: useFieldId("series-name"), seriesList: useFieldId("series-options") };

  return (
    <form ref={formRef} noValidate onChange={onChange} onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <Section title={number ? `Title ${number}` : "Title"} aside={<IngestInFrequency licensor={licensor} preset={values ? values.send_to_frequency !== "" : true} />}>
        {failure && <p role="alert" className="text-sm text-red-600 sm:col-span-2">{failure.error}</p>}
        {(err.send_to_frequency) && <p role="alert" className="text-xs text-red-600 sm:col-span-2">{err.send_to_frequency}</p>}
        <Input name="title" label="Title" required error={err.title} className="sm:col-span-2" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
          <LicensorSelect
            options={options.licensors} pending={pendingLicensors} value={licensorId} onChange={setLicensorId} error={err.licensor_id}
            emptyLabel={series ? `Same as series (${seriesLicensor?.name ?? "none"})` : "—"}
          />
          <div>
            <Label htmlFor={id.deal}>Deal</Label>
            <select id={id.deal} name="deal_id" defaultValue="" key={licensor?.id ?? "none"} disabled={!licensor} aria-invalid={!!err.deal_id} className={inputCls}>
              <option value="">{!licensor ? "Pick a licensor first" : licensorDeals.length ? "—" : "No deals for this licensor"}</option>
              {licensorDeals.map((d) => <option key={d.id} value={d.id}>{dealLabel(d)}</option>)}
            </select>
            <Hint error={err.deal_id}>Deals of the title&apos;s licensor.</Hint>
          </div>
          <Select name="type" label="Type" options={withRaw(TYPES, type)} error={err.type} value={type} onChange={setType} />
        </div>
        {isSeries && (
          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-[minmax(0,1fr)_9rem_9rem]">
            <div>
              <Label htmlFor={id.series}>Series</Label>
              <input
                id={id.series}
                data-field="series"
                list={id.seriesList}
                value={seriesText}
                onChange={(e) => onSeriesText(e.target.value)}
                placeholder="Type to search…"
                aria-invalid={!!seriesError}
                className={inputCls}
              />
              <datalist id={id.seriesList}>
                {pendingSeries.map((n) => <option key={`new-${n}`} value={n} />)}
                {options.series.map((s) => <option key={s.id} value={s.name} />)}
              </datalist>
              <input type="hidden" name="series_id" value={series?.id ?? ""} />
              {!series && seriesText.trim() && <input type="hidden" name="series" value={seriesText.trim()} />}
              <Hint error={seriesError}>{lastHint}</Hint>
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
        <Text name="synopsis" label="Synopsis" max={250} error={err.synopsis} defaultValue={v("synopsis")} />
        <Text name="short_synopsis" label="Short synopsis" max={110} error={err.short_synopsis} defaultValue={v("short_synopsis")} />
        <Input name="main_cast" label="Main cast" error={err.main_cast} defaultValue={v("main_cast")} />
        <Input name="tags" label="Tags" hint="Separate with commas." error={err.tags} defaultValue={v("tags")} />
        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
          <Input name="release_date" label="Release date" type={err.release_date ? "text" : "date"} error={err.release_date} defaultValue={v("release_date")} />
          <Select name="rating" label="Rating" options={withRaw(RATINGS, rating ?? undefined)} error={err.rating} value={rating ?? (isSeries ? "TV-G" : "G")} onChange={setRating} />
          <CountrySelect
            name="country_of_origin" label="Country of origin" error={err.country_of_origin} defaultValue={country || "US"}
            countries={country && !options.countries.some((c) => c.code === country) ? [...options.countries, { code: country, name: country }] : options.countries}
          />
        </div>
        <GenrePicker genres={options.genres} error={err.genres} initial={(values?.genres as string[] | undefined) ?? []} />
        <Select name="sling_category" label="Sling category" options={withRaw(SLING_CATEGORIES, v("sling_category") || undefined)} error={err.sling_category} defaultValue={v("sling_category")} />
        <Input name="analytics_category" label="Analytics category" error={err.analytics_category} defaultValue={v("analytics_category")} />
        <p className="text-xs text-muted sm:col-span-2">
          Before saving, the files are checked in Wasabi. The video, captions and thumbnail must be at the file path under the
          asset filename (.mp4, .srt, .jpg), or somewhere in the licensor&apos;s folder under the asset or original filename,
          in which case they&apos;re moved into place. Textless and vertical art must be in the licensor&apos;s folder.
        </p>
        <Generated label="Asset filename" value={asset} empty="Needs a licensor and a title (or series, season and episode)." />
        <Generated label="File path" value={path} empty="Needs a licensor." />
        <Input name="original_video_filename" label="Original video filename" error={err.original_video_filename} defaultValue={v("original_video_filename")} />
        <Input name="original_captions_filename" label="Original captions filename" error={err.original_captions_filename} defaultValue={v("original_captions_filename")} />
        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
          <Input name="original_art_filename" label="Original art filename" error={err.original_art_filename} defaultValue={v("original_art_filename")} />
          <Input name="textless_art_filename" label="Textless art filename" hint="Empty: the series' background art." error={err.textless_art_filename} defaultValue={v("textless_art_filename")} />
          <Input name="vertical_art_filename" label="Vertical art filename" hint="Empty: the series' vertical art." error={err.vertical_art_filename} defaultValue={v("vertical_art_filename")} />
        </div>
        <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
          <Input name="ad_break_frames" label="Ad breaks (optional)" placeholder="00:12:30;15, 00:25:10;00" hint="Timecodes HH:MM:SS;FF, separated by commas." error={err.ad_break_frames} className="sm:col-span-2" defaultValue={v("ad_break_frames")} />
          <Input name="tms_id" label="TMS ID (optional)" error={err.tms_id} defaultValue={v("tms_id")} />
        </div>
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
// preset: false when the uploaded file said not to.
function IngestInFrequency({ licensor, preset = true }: { licensor?: IngestOptions["licensors"][number]; preset?: boolean }) {
  const ch = licensor?.channel;
  const why = !licensor ? "Pick a licensor first."
    : !ch ? `${licensor.name} has no primary channel.`
    : ch.feed_enabled ? `Adds it to ${ch.name}'s MRSS feed, which Frequency ingests from.`
    : `${ch.name}'s MRSS feed isn't run by Swerve Studio yet.`;
  return (
    <label title={why} className={`flex items-center gap-2 text-sm ${ch?.feed_enabled ? "" : "text-muted"}`}>
      {/* Ticked by default once it can be used; the key resets it when that changes. */}
      <input type="checkbox" name="send_to_frequency" key={ch?.feed_enabled ? "on" : "off"} defaultChecked={!!ch?.feed_enabled && preset} disabled={!ch?.feed_enabled} className="size-4 accent-accent" />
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
        id={id} name={name} type={error ? "text" : "number"} min={0} value={value}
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

