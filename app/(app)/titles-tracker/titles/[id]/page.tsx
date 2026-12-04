import { Suspense } from "react";
import { TitleDetailView } from "@/components/TitleDetailView";
import { TableSkeleton } from "@/components/ui";

export default function TitlePage({ params }: PageProps<"/titles-tracker/titles/[id]">) {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <TitleDetailView source="titles" params={params} />
    </Suspense>
  );
}
