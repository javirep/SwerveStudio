import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getSeries, listTitles } from "@/lib/queries";
import { int, isUuid, type SearchParams } from "@/lib/params";
import { Pagination } from "@/components/Pagination";
import { bulkPlatforms, TitlesTable } from "@/components/TitleBrowser";
import { BulkStatusBar } from "@/components/BulkStatusBar";
import { PlatformSummary } from "@/components/PlatformSummary";
import { EditLink } from "@/components/ingest/EditorsOnly";
import { Badge, Empty, Field, fmtNumber, PageHeader, Section, TableSkeleton } from "@/components/ui";

export default function SeriesDetailPage({ params, searchParams }: PageProps<"/titles-tracker/series/[id]">) {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <SeriesDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SeriesDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const [s, titles, platforms] = await Promise.all([getSeries(id), listTitles("titles", { series: id, page: int(sp, "page") }), bulkPlatforms()]);
  if (!s) notFound();

  return (
    <>
      <PageHeader
        title={s.name}
        back={{ href: "/titles-tracker/series", label: "Series" }}
        action={<Suspense fallback={null}><EditLink href={`/titles-tracker/series/${id}/edit`} /></Suspense>}
        subtitle={`${s.licensor?.name ?? "No licensor"} · ${fmtNumber(s.title_count)} titles${s.archived_count ? ` · ${fmtNumber(s.archived_count)} archived` : ""}`}
      />
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Description">
          <Field label="Synopsis">{s.synopsis}</Field>
          <Field label="Short synopsis">{s.short_synopsis}</Field>
          <Field label="Genres">{s.genres.length ? <span className="flex flex-wrap gap-1">{s.genres.map((g) => <Badge key={g} tone="accent">{g}</Badge>)}</span> : null}</Field>
          <Field label="Tags">{s.tags.length ? s.tags.join(", ") : null}</Field>
          <Field label="Main cast">{s.main_cast}</Field>
        </Section>
        <Section title="Details">
          <Field label="Licensor">{s.licensor?.name}</Field>
          <Field label="Rating">{s.rating}</Field>
          <Field label="Release date">{s.release_date}</Field>
          <Field label="Country">{s.country ? `${s.country.name} (${s.country.code})` : null}</Field>
          <Field label="Sling ID">{s.sling_id && <span className="font-mono">{s.sling_id}</span>}</Field>
          <Field label="TMS ID">{s.tms_id}</Field>
          <Field label="Art">
            {[
              ["Default", s.default_art_filename],
              ["Background", s.background_art_filename],
              ["Vertical", s.vertical_art_filename],
              ["Box", s.box_art_filename],
              ["Hero", s.hero_art_filename],
            ].filter(([, f]) => f).map(([k, f]) => (
              <div key={k}><span className="text-muted">{k}:</span> {f}</div>
            ))}
          </Field>
          <Field label="Series GUID"><span className="font-mono text-xs">{s.id}</span></Field>
        </Section>
      </div>

      <h2 className="mb-2 text-sm font-semibold">Platforms</h2>
      <div className="mb-6">
        <Suspense fallback={<TableSkeleton rows={4} />}>
          <PlatformSummary seriesId={id} totalTitles={s.title_count} />
        </Suspense>
      </div>

      <h2 className="mb-2 text-sm font-semibold">Titles</h2>
      {platforms && titles.rows.length > 0 && <div className="mb-3"><BulkStatusBar formId="bulk-status" platforms={platforms} /></div>}
      {titles.rows.length === 0 ? <Empty>No active titles in this series.</Empty> : <TitlesTable rows={titles.rows} basePath="/titles-tracker/titles" hideSeries selectForm={platforms ? "bulk-status" : undefined} />}
      <Pagination basePath={`/titles-tracker/series/${id}`} sp={sp} page={titles.page} total={titles.total} />
    </>
  );
}
