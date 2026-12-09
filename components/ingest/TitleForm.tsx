"use client";

import { startTransition, useActionState, useMemo, useState } from "react";
import { ingestTitle, recordedEpisodes, type IngestState } from "@/app/actions/ingest";
import { assetFilename, filePath } from "@/lib/naming";
import { dealLabel } from "@/lib/deals";
import type { IngestOptions } from "@/lib/queries";
import {
  ActionForm, CountrySelect, ErrorBox, GenrePicker, Hint, Input, inputCls, Label, RATINGS, Section, Select, SubmitRow, Text,
} from "./fields";

const TYPES = ["Movie", "Series", "Event", "Live Event"];
const SLING_CATEGORIES = ["MMA", "Bare Knuckle", "Boxing", "Movies / Documentries", "Pub Sports", "Other Sports", "Podcasts"];

export function TitleForm({ options }: { options: IngestOptions }) {
  const [state, action, pending] = useActionState<IngestState, FormData>(ingestTitle, {});
  const err = state.fieldErrors ?? {};

  const [type, setType] = useState("Series");
  const isSeries = type === "Series";
  const [title, setTitle] = useState("");

  // Series: searchable by name; the matching id goes in a hidden field.
  const [seriesText, setSeriesText] = useState("");
  const seriesByName = useMemo(() => new Map(options.series.map((s) => [s.name.toLowerCase(), s])), [options.series]);
  const series = isSeries ? seriesByName.get(seriesText.trim().toLowerCase()) : undefined;

  // Highest episode recorded per season for the chosen series, for the "Last one" checkboxes.
  const [recorded, setRecorded] = useState<{ seriesId: string; seasons: Record<number, number> } | null>(null);
  const onSeriesText = (text: string) => {
    setSeriesText(text);
    const match = seriesByName.get(text.trim().toLowerCase());
    if (match && match.id !== recorded?.seriesId) {
      startTransition(async () => setRecorded({ seriesId: match.id, seasons: await recordedEpisodes(match.id) }));
    }
  };
  const seasons = series && recorded?.seriesId === series.id ? recorded.seasons : null;
  const lastSeason = seasons ? Math.max(0, ...Object.keys(seasons).map(Number)) : 0;

  const [season, setSeason] = useState("");
  const [seasonLast, setSeasonLast] = useState(false);
  const [episode, setEpisode] = useState("");
  const [episodeLast, setEpisodeLast] = useState(false);
  const seasonValue = seasonLast && seasons ? String(lastSeason + 1) : season;
  const lastEpisode = seasons?.[Number(seasonValue) || 0] ?? 0;
  const episodeValue = episodeLast && seasons ? String(lastEpisode + 1) : episode;

  // Licensor: chosen, or the series' licensor.
  const [licensorId, setLicensorId] = useState("");
  const licensorById = useMemo(() => new Map(options.licensors.map((l) => [l.id, l])), [options.licensors]);
  const seriesLicensor = series?.licensor_id ? licensorById.get(series.licensor_id) : undefined;
  const licensor = licensorId ? licensorById.get(licensorId) : seriesLicensor;

  const licensorDeals = licensor ? options.deals.filter((d) => d.licensor_id === licensor.id) : [];

  // Rating follows the type (TV-G for series, G otherwise) until someone picks one.
  const [rating, setRating] = useState<string | null>(null);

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

  return (
    <ActionForm action={action}>
      {state.error && <ErrorBox>{state.error}{Object.keys(err).length > 0 && " See the highlighted fields."}</ErrorBox>}

      <Section title="Basics" aside={<IngestInFrequency licensor={licensor} />}>
        {err.send_to_frequency && <p role="alert" className="text-xs text-red-600 sm:col-span-2">{err.send_to_frequency}</p>}
        <Input name="title" label="Title" required error={err.title} className="sm:col-span-2" value={title} onChange={(e) => setTitle(e.target.value)} />
        <Select name="type" label="Type" options={TYPES} error={err.type} value={type} onChange={setType} />
        {isSeries && (
          <>
            <div>
              <Label htmlFor="series-name">Series</Label>
              <input
                id="series-name"
                list="series-options"
                value={seriesText}
                onChange={(e) => onSeriesText(e.target.value)}
                placeholder="Type to search…"
                aria-invalid={!!err.series_id || (!!seriesText.trim() && !series)}
                className={inputCls}
              />
              <datalist id="series-options">
                {options.series.map((s) => <option key={s.id} value={s.name} />)}
              </datalist>
              <input type="hidden" name="series_id" value={series?.id ?? ""} />
              <Hint error={err.series_id ?? (seriesText.trim() && !series ? "No series with this name. Pick one from the list." : undefined)} />
            </div>
            <NumberWithLast
              name="season_number" label="Season" value={seasonValue} onChange={setSeason}
              last={seasonLast} onLast={setSeasonLast} canLast={!!seasons} hint={lastHint} error={err.season_number}
            />
            <NumberWithLast
              name="episode_number" label="Episode" value={episodeValue} onChange={setEpisode}
              last={episodeLast} onLast={setEpisodeLast} canLast={!!seasons} error={err.episode_number}
              hint={seasons ? `Last in season ${Number(seasonValue) || 0}: E${lastEpisode}` : undefined}
            />
          </>
        )}
        <div>
          <Label htmlFor="licensor_id">Licensor</Label>
          <select id="licensor_id" name="licensor_id" value={licensorId} onChange={(e) => setLicensorId(e.target.value)} aria-invalid={!!err.licensor_id} className={inputCls}>
            <option value="">{series ? `Same as series (${seriesLicensor?.name ?? "none"})` : "—"}</option>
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
        <Select name="rating" label="Rating" options={RATINGS} error={err.rating} value={rating ?? (isSeries ? "TV-G" : "G")} onChange={setRating} />
        <CountrySelect name="country_of_origin" label="Country of origin" countries={options.countries} error={err.country_of_origin} />
        <GenrePicker genres={options.genres} error={err.genres} />
        <Select name="sling_category" label="Sling category" options={SLING_CATEGORIES} error={err.sling_category} />
        <Input name="analytics_category" label="Analytics category" error={err.analytics_category} />
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" name="women" className="size-4 accent-accent" />
          Women&apos;s content
        </label>
      </Section>

      <Section title="Files">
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
      </Section>

      <Section title="Distribution">
        <Input name="ad_break_frames" label="Ad breaks (optional)" placeholder="00:12:30;15, 00:25:10;00" hint="Timecodes HH:MM:SS;FF, separated by commas." error={err.ad_break_frames} className="sm:col-span-2" />
        <Input name="tms_id" label="TMS ID (optional)" error={err.tms_id} />
        <div>
          <Label htmlFor="deal_id">Deal</Label>
          <select id="deal_id" name="deal_id" defaultValue="" key={licensor?.id ?? "none"} disabled={!licensor} aria-invalid={!!err.deal_id} className={inputCls}>
            <option value="">{!licensor ? "Pick a licensor first" : licensorDeals.length ? "—" : "No deals for this licensor"}</option>
            {licensorDeals.map((d) => <option key={d.id} value={d.id}>{dealLabel(d)}</option>)}
          </select>
          <Hint error={err.deal_id}>Deals of the title&apos;s licensor.</Hint>
        </div>
        <p className="text-xs text-muted sm:col-span-2">Title GUID and Sling ID are generated when the title is saved.</p>
      </Section>


      {state.error && <ErrorBox>{state.error}</ErrorBox>}
      <SubmitRow pending={pending} label="Add title" note="Only Title is required." />
    </ActionForm>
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
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <Label htmlFor={name}>{label}</Label>
        <label className={`flex items-center gap-1.5 text-xs ${canLast ? "text-muted" : "text-muted/50"}`}>
          <input type="checkbox" checked={last && canLast} disabled={!canLast} onChange={(e) => onLast(e.target.checked)} className="size-3.5 accent-accent" />
          Last one
        </label>
      </div>
      <input
        id={name} name={name} type="number" min={0} value={value}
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

