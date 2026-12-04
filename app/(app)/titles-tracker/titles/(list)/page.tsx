import type { Metadata } from "next";
import { Suspense } from "react";
import { Results } from "@/components/FilterBar";
import { TitleResults } from "@/components/TitleBrowser";
import { TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Titles" };

export default function TitlesPage({ searchParams }: PageProps<"/titles-tracker/titles">) {
  return (
    <Results>
      <Suspense fallback={<TableSkeleton />}>
        <TitleResults source="titles" searchParams={searchParams} />
      </Suspense>
    </Results>
  );
}
