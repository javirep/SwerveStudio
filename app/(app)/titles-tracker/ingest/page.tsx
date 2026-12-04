import type { Metadata } from "next";
import { Suspense } from "react";
import { IngestForm } from "@/components/IngestForm";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { ingestOptions } from "@/lib/queries";
import { Empty, TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Ingest Titles" };

export default function IngestPage() {
  return (
    <div className="max-w-4xl">
      <div className="mb-5">
        <h2 className="text-lg font-semibold">Ingest Titles</h2>
        <p className="mt-1 text-sm text-muted">Add a new title to the tracker. It&apos;s checked with the same rules as the database before saving.</p>
      </div>
      <Suspense fallback={<TableSkeleton rows={6} />}>
        <IngestContent />
      </Suspense>
    </div>
  );
}

async function IngestContent() {
  const user = await getCurrentUser();
  if (!user) return null;
  if (!hasRole(user, "editor")) return <Empty>Only editors and admins can ingest titles.</Empty>;
  return <IngestForm options={await ingestOptions()} />;
}
