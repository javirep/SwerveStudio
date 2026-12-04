import type { Metadata } from "next";
import { Suspense } from "react";
import { EditorsOnly } from "@/components/ingest/EditorsOnly";
import { TitleForm } from "@/components/ingest/TitleForm";
import { TableSkeleton } from "@/components/ui";
import { ingestOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Ingest Title" };

export default function IngestTitlePage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <EditorsOnly>{async () => <TitleForm options={await ingestOptions()} />}</EditorsOnly>
    </Suspense>
  );
}
