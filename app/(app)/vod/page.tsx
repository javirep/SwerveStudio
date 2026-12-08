import type { Metadata } from "next";
import { Suspense } from "react";
import { VodGenerator } from "@/components/VodGenerator";
import { PageHeader, TableSkeleton } from "@/components/ui";
import { hasRole, requireUser } from "@/lib/auth";
import { str, type SearchParams } from "@/lib/params";
import { listPlatforms } from "@/lib/platforms";
import { TITLE_TYPES } from "@/lib/titles";
import { templateInfo } from "@/lib/vod/generate";
import { LINK_DAYS } from "@/lib/vod/links";
import { VOD_ROWS } from "@/lib/vod/rows";
import { searchVodTitles } from "@/lib/vod/search";

export const metadata: Metadata = { title: "VOD avails & MDUs" };

// VOD: avails and MDU (metadata update) files for VOD platforms, like next_vod_master_sync. Same as POST /api/vod/generate.
export const maxDuration = 120;

export default function VodPage({ searchParams }: PageProps<"/vod">) {
  return (
    <>
      <PageHeader
        title="VOD avails & MDUs"
        subtitle={<>Find titles, select them, pick a template and generate the file. Rights dates and territories come from each title&apos;s deal; XML feeds get Wasabi download links valid for {LINK_DAYS} days.</>}
      />
      <Suspense fallback={<TableSkeleton />}>
        <Generator searchParams={searchParams} />
      </Suspense>
    </>
  );
}

// ?platform=roku&status=on_platform (links from the platform overview) start the page filtered.
async function Generator({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [user, sp, platforms] = await Promise.all([requireUser(), searchParams, listPlatforms()]);
  const options = platforms.map((p) => ({ slug: p.slug, name: p.name, statuses: p.statuses.map((x) => ({ code: x.code, label: x.label })) }));
  const platform = options.some((p) => p.slug === str(sp, "platform")) ? str(sp, "platform")! : "";
  const asked = str(sp, "status") ?? "";
  const status = platform && (asked === "untracked" || options.find((p) => p.slug === platform)!.statuses.some((x) => x.code === asked)) ? asked : "";
  const filters = { licensor: "", series: "", title: "", type: "", ids: "", platform, status };
  const { rows, total } = await searchVodTitles({ limit: VOD_ROWS[0], platform: platform || undefined, status: status || undefined });
  return (
    <VodGenerator
      templates={templateInfo()} types={[...TITLE_TYPES]} initial={{ rows, total }} initialFilters={filters}
      platforms={options} canEdit={hasRole(user, "editor")}
    />
  );
}
