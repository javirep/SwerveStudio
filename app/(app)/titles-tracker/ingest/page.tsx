import type { Metadata } from "next";
import { Suspense } from "react";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { Empty, TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Ingest Titles" };

// Placeholder: the ingest flow will be built here.
export default function IngestPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={3} />}>
      <IngestContent />
    </Suspense>
  );
}

async function IngestContent() {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, "editor")) return <Empty>Only editors and admins can ingest titles.</Empty>;
  return (
    <div className="rounded-lg border border-line bg-surface p-6">
      <h2 className="text-lg font-semibold">Ingest Titles</h2>
      <p className="mt-1 text-sm text-muted">The ingest flow will live here. It isn&apos;t built yet.</p>
    </div>
  );
}
