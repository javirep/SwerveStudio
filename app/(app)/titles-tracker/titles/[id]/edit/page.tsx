import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EditorsOnly } from "@/components/ingest/EditorsOnly";
import { TitleEditForm } from "@/components/ingest/TitleEditForm";
import { PageHeader, TableSkeleton } from "@/components/ui";
import { isUuid } from "@/lib/params";
import { editOptions, getTitle } from "@/lib/queries";
import { lockedTitleFields } from "@/lib/titles";

export const metadata: Metadata = { title: "Edit title" };

export default function EditTitlePage({ params }: PageProps<"/titles-tracker/titles/[id]/edit">) {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<TableSkeleton rows={6} />}>
        <EditorsOnly>{() => <EditTitle params={params} />}</EditorsOnly>
      </Suspense>
    </div>
  );
}

async function EditTitle({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const [t, options] = await Promise.all([getTitle("titles", id), editOptions()]);
  if (!t) notFound();
  return (
    <>
      <PageHeader title={`Edit ${t.title}`} back={{ href: `/titles-tracker/titles/${id}`, label: t.title }} />
      <TitleEditForm title={t} options={options} locked={lockedTitleFields(t)} />
    </>
  );
}
