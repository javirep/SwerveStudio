import type { Metadata } from "next";
import { Suspense } from "react";
import { TitleBrowser } from "@/components/TitleBrowser";
import { PageHeader, TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Titles" };

export default function TitlesPage({ searchParams }: PageProps<"/titles">) {
  return (
    <>
      <PageHeader title="Titles" subtitle="Active titles: episodes, events and movies." />
      <Suspense fallback={<TableSkeleton />}>
        <TitleBrowser source="titles" searchParams={searchParams} />
      </Suspense>
    </>
  );
}
