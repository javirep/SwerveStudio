import type { Metadata } from "next";
import { Suspense } from "react";
import { VodGenerator } from "@/components/VodGenerator";
import { PageHeader, TableSkeleton } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { TITLE_TYPES } from "@/lib/titles";
import { templateInfo } from "@/lib/vod/generate";
import { LINK_DAYS } from "@/lib/vod/links";
import { VOD_ROWS } from "@/lib/vod/rows";
import { searchVodTitles } from "@/lib/vod/search";

export const metadata: Metadata = { title: "VOD avails & MDUs" };

// VOD: avails and MDU (metadata update) files for VOD platforms, like next_vod_master_sync. Same as POST /api/vod/generate.
export const maxDuration = 120;

export default function VodPage() {
  return (
    <>
      <PageHeader
        title="VOD avails & MDUs"
        subtitle={<>Find titles, select them, pick a template and generate the file. Rights dates and territories come from each title&apos;s deal; XML feeds get Wasabi download links valid for {LINK_DAYS} days.</>}
      />
      <Suspense fallback={<TableSkeleton />}>
        <Generator />
      </Suspense>
    </>
  );
}

async function Generator() {
  await requireUser();
  const { rows, total } = await searchVodTitles({ limit: VOD_ROWS[0] });
  return <VodGenerator templates={templateInfo()} types={[...TITLE_TYPES]} initial={{ rows, total }} />;
}
