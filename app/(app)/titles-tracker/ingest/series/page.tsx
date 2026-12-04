import type { Metadata } from "next";
import { Suspense } from "react";
import { EditorsOnly } from "@/components/ingest/EditorsOnly";
import { SeriesForm } from "@/components/ingest/SeriesForm";
import { TableSkeleton } from "@/components/ui";
import { ingestOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Ingest Series" };

export default function IngestSeriesPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <EditorsOnly>{async () => <SeriesForm options={await ingestOptions()} />}</EditorsOnly>
    </Suspense>
  );
}
