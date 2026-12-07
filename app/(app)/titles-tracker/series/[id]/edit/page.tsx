import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditorsOnly } from "@/components/ingest/EditorsOnly";
import { SeriesForm } from "@/components/ingest/SeriesForm";
import { PageHeader, TableSkeleton } from "@/components/ui";
import { isUuid } from "@/lib/params";
import { editOptions, getSeries } from "@/lib/queries";
import { lockedSeriesFields } from "@/lib/series";

export const metadata: Metadata = { title: "Edit series" };

export default function EditSeriesPage({ params }: PageProps<"/titles-tracker/series/[id]/edit">) {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<TableSkeleton rows={6} />}>
        <EditorsOnly>{() => <EditSeries params={params} />}</EditorsOnly>
      </Suspense>
    </div>
  );
}

async function EditSeries({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [s, options, locked] = await Promise.all([getSeries(id), editOptions(), lockedSeriesFields(id)]);
  if (!s) notFound();
  return (
    <>
      <PageHeader title={`Edit ${s.name}`} back={{ href: `/titles-tracker/series/${id}`, label: s.name }} />
      <SeriesForm series={s} options={options} locked={locked} />
    </>
  );
}
