import { Suspense } from "react";
import { TitleDetailView } from "@/components/TitleDetailView";
import { TableSkeleton } from "@/components/ui";

export default function ArchivedTitlePage({ params }: PageProps<"/titles-tracker/archived/[id]">) {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <TitleDetailView source="archived_titles" params={params} />
    </Suspense>
  );
}
