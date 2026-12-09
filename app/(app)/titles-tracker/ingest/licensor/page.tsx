import type { Metadata } from "next";
import { Suspense } from "react";
import { EditorsOnly } from "@/components/ingest/EditorsOnly";
import { LicensorForm } from "@/components/ingest/LicensorForm";
import { TableSkeleton } from "@/components/ui";
import { channelOptions } from "@/lib/queries";

export const metadata: Metadata = { title: "Ingest Licensor" };

export default function IngestLicensorPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={2} />}>
      <EditorsOnly>{async () => <LicensorForm channels={await channelOptions()} />}</EditorsOnly>
    </Suspense>
  );
}
