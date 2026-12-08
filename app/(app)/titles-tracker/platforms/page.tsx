import type { Metadata } from "next";
import { Suspense } from "react";
import { PlatformSummary } from "@/components/PlatformSummary";
import { TableSkeleton } from "@/components/ui";
import { dbError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Platforms" };

// Platforms: how many active titles are at each status on each VOD platform. Counts open the VOD page filtered.
export default function PlatformsPage() {
  return (
    <>
      <p className="mb-4 text-sm text-muted">
        Active titles by status on each platform. Click a count to see those titles on the VOD page, where you can also
        change statuses in bulk. A title&apos;s own page shows its status on every platform and the history.
      </p>
      <Suspense fallback={<TableSkeleton rows={12} />}>
        <Overview />
      </Suspense>
    </>
  );
}

async function Overview() {
  await requireUser();
  const { count, error } = await db().from("titles").select("id", { head: true, count: "exact" }).is("deleted_at", null);
  if (error) dbError(error);
  return <PlatformSummary totalTitles={count ?? 0} />;
}
