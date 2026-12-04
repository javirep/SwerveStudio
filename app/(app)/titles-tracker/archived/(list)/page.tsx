import type { Metadata } from "next";
import { Suspense } from "react";
import { Results } from "@/components/FilterBar";
import { TitleResults } from "@/components/TitleBrowser";
import { TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Archived titles" };

export default function ArchivedPage({ searchParams }: PageProps<"/titles-tracker/archived">) {
  return (
    <Results>
      <Suspense fallback={<TableSkeleton />}>
        <TitleResults source="archived_titles" searchParams={searchParams} />
      </Suspense>
    </Results>
  );
}
