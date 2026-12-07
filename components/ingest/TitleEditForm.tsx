"use client";

import { useActionState, useMemo, useState } from "react";
import { editTitle, removeTitle, type IngestState } from "@/app/actions/ingest";
import { dealLabel } from "@/lib/deals";
import type { EditOptions, TitleDetail } from "@/lib/queries";
import {
  ActionForm, CountrySelect, DeleteButton, ErrorBox, GenrePicker, Hint, Input, inputCls, Label, Locked, RATINGS, Section, Select,
  SubmitRow, Text,
} from "./fields";

const TYPES = ["Movie", "Series", "Event", "Live Event"];
const SLING_CATEGORIES = ["MMA", "Bare Knuckle", "Boxing", "Movies / Documentries", "Pub Sports", "Other Sports", "Podcasts"];

// Edit an active title. Fields in the asset filename / file path are shown locked (`locked` maps them to the reason).
export function TitleEditForm({ title: t, options, locked }: { title: TitleDetail; options: EditOptions; locked: Record<string, string> }) {
  const save = useMemo(() => editTitle.bind(null, t.id), [t.id]);
  const [state, action, pending] = useActionState<IngestState, FormData>(save, {});
  const err = state.fieldErrors ?? {};
  const [rating, setRating] = useState(t.rating ?? "");
  // The licensor's deals, plus the current one in case it belongs elsewhere (so saving doesn't drop it).
  const deals = options.deals.filter((d) => d.licensor_id === t.licensor?.id || d.id === t.deal_id);
  const naming = locked.series_id;

  return (
    <div className="space-y-6">
      <ActionForm action={action}>
        {state.error && <ErrorBox>{state.error}{Object.keys(err).length > 0 && " See the highlighted fields."}</ErrorBox>}

        <Section title="Basics">
          {locked.title ? (
            <Locked label="Title" value={t.title} reason={locked.title} className="sm:col-span-2" />
          ) : (
            <Input name="title" label="Title" required error={err.title} className="sm:col-span-2" defaultValue={t.title}
              hint="Renaming keeps the old name under Previous names." />
          )}
          <Select name="type" label="Type" options={TYPES} error={err.type} defaultValue={t.type ?? ""} />
          <Locked label="Licensor" value={t.licensor?.name} />
          {t.series_id && (
            <>
              <Locked label="Series" value={t.series_name} />
              <div className="grid grid-cols-2 gap-4">
                <Locked label="Season" value={t.season_number ?? undefined} />
                <Locked label="Episode" value={t.episode_number ?? undefined} />
              </div>
            </>
          )}
          <p className="text-xs text-muted sm:col-span-2">🔒 {naming}</p>
          <Input name="release_date" label="Release date" type="date" error={err.release_date} defaultValue={t.release_date ?? ""} />
          <Input name="duration_minutes" label="Duration (minutes)" type="number" min={0} step="any" error={err.duration_minutes} defaultValue={t.duration_minutes ?? ""} />
        </Section>

        <Section title="Descriptions">
          <Text name="synopsis" label="Synopsis" max={250} error={err.synopsis} defaultValue={t.synopsis ?? ""} />
          <Text name="short_synopsis" label="Short synopsis" max={110} error={err.short_synopsis} defaultValue={t.short_synopsis ?? ""} />
          <Input name="main_cast" label="Main cast" error={err.main_cast} defaultValue={t.main_cast ?? ""} />
          <Input name="tags" label="Tags" hint="Separate with commas." error={err.tags} defaultValue={t.tags.join(", ")} />
        </Section>

        <Section title="Classification">
          <Select name="rating" label="Rating" options={RATINGS} error={err.rating} value={rating} onChange={setRating} />
          <CountrySelect name="country_of_origin" label="Country of origin" countries={options.countries} error={err.country_of_origin} defaultValue={t.country?.code ?? ""} />
          <GenrePicker genres={options.genres} error={err.genres} initial={t.genres} />
          <Select name="sling_category" label="Sling category" options={SLING_CATEGORIES} error={err.sling_category} defaultValue={t.sling_category ?? ""} />
          <Input name="analytics_category" label="Analytics category" error={err.analytics_category} defaultValue={t.analytics_category ?? ""} />
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="women" defaultChecked={t.women} className="size-4 accent-accent" />
            Women&apos;s content
          </label>
        </Section>

        <Section title="Files">
          <Locked label="Asset filename" value={t.asset_filename} mono />
          <Locked label="File path" value={t.file_path} mono />
          <Input name="original_video_filename" label="Original video filename" error={err.original_video_filename} defaultValue={t.original_video_filename ?? ""} />
          <Input name="original_captions_filename" label="Original captions filename" error={err.original_captions_filename} defaultValue={t.original_captions_filename ?? ""} />
          <Input name="original_art_filename" label="Original art filename" error={err.original_art_filename} defaultValue={t.original_art_filename ?? ""} />
          <Input name="textless_art_filename" label="Textless art filename" error={err.textless_art_filename} defaultValue={t.textless_art_filename ?? ""} />
          <Input name="vertical_art_filename" label="Vertical art filename" error={err.vertical_art_filename} defaultValue={t.vertical_art_filename ?? ""} />
        </Section>

        <Section title="Distribution">
          <Input name="ad_break_frames" label="Ad breaks (optional)" placeholder="00:12:30;15, 00:25:10;00" hint="Timecodes HH:MM:SS;FF, separated by commas."
            error={err.ad_break_frames} className="sm:col-span-2" defaultValue={t.ad_break_frames?.join(", ") ?? ""} />
          <Input name="tms_id" label="TMS ID (optional)" error={err.tms_id} defaultValue={t.tms_id ?? ""} />
          <div>
            <Label htmlFor="deal_id">Deal</Label>
            <select id="deal_id" name="deal_id" defaultValue={t.deal_id ?? ""} aria-invalid={!!err.deal_id} className={inputCls}>
              <option value="">{deals.length ? "—" : "No deals for this licensor"}</option>
              {deals.map((d) => <option key={d.id} value={d.id}>{dealLabel(d)}</option>)}
            </select>
            <Hint error={err.deal_id}>Deals of the title&apos;s licensor.</Hint>
          </div>
          <Locked label="Sling ID" value={t.sling_id} mono />
          <Locked label="Title GUID" value={t.id} mono />
        </Section>

        {state.error && <ErrorBox>{state.error}</ErrorBox>}
        <SubmitRow pending={pending} label="Save changes" note="Emptied fields are cleared." />
      </ActionForm>
      <DeleteButton what="title" action={removeTitle.bind(null, t.id)} />
    </div>
  );
}
