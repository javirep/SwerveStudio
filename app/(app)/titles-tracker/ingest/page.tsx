import type { Metadata } from "next";
import { Suspense } from "react";
import { EditorsOnly } from "@/components/ingest/EditorsOnly";
import { TitleForm } from "@/components/ingest/TitleForm";
import { TableSkeleton } from "@/components/ui";
import { ingestOptions } from "@/lib/queries";

// The Ingest title action checks and moves the title's files in Wasabi, which can take a while for big videos.
export const maxDuration = 300;

export const metadata: Metadata = { title: "Ingest Title" };

export default function IngestTitlePage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <EditorsOnly>{async () => <TitleForm options={await ingestOptions()} />}</EditorsOnly>
    </Suspense>
  );
}
