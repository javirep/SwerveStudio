import type { Metadata } from "next";
import { Suspense } from "react";
import { TitleBrowser } from "@/components/TitleBrowser";
import { PageHeader, TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Archived titles" };

export default function ArchivedPage({ searchParams }: PageProps<"/archived">) {
  return (
    <>
      <PageHeader title="Archived titles" subtitle="Titles moved out of the active catalog (e.g. rights window ended)." />
      <Suspense fallback={<TableSkeleton />}>
        <TitleBrowser source="archived_titles" searchParams={searchParams} />
      </Suspense>
    </>
  );
}
