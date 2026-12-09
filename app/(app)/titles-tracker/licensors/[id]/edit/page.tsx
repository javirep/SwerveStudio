import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditorsOnly } from "@/components/ingest/EditorsOnly";
import { LicensorForm } from "@/components/ingest/LicensorForm";
import { PageHeader, TableSkeleton } from "@/components/ui";
import { lockedLicensorFields } from "@/lib/licensors";
import { isUuid } from "@/lib/params";
import { channelOptions, getLicensor } from "@/lib/queries";

export const metadata: Metadata = { title: "Edit licensor" };

export default function EditLicensorPage({ params }: PageProps<"/titles-tracker/licensors/[id]/edit">) {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<TableSkeleton rows={2} />}>
        <EditorsOnly>{() => <EditLicensor params={params} />}</EditorsOnly>
      </Suspense>
    </div>
  );
}

async function EditLicensor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [l, locked, channels] = await Promise.all([getLicensor(id), lockedLicensorFields(id), channelOptions()]);
  if (!l) notFound();
  return (
    <>
      <PageHeader title={`Edit ${l.name}`} back={{ href: `/titles-tracker/licensors?q=${encodeURIComponent(l.name)}`, label: "Licensors" }} />
      <LicensorForm licensor={l} locked={locked} channels={channels} />
    </>
  );
}
