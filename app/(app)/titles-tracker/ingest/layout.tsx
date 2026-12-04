import { Suspense } from "react";
import { IngestTabs, IngestTabsFallback } from "@/components/ingest/IngestTabs";

// Ingest: add a title (default), a series or a licensor.
export default function IngestLayout({ children }: LayoutProps<"/titles-tracker/ingest">) {
  return (
    <div className="max-w-4xl">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Ingest</h2>
          <p className="mt-1 text-sm text-muted">Add to the tracker. Everything is checked with the same rules as the database before saving.</p>
        </div>
        <Suspense fallback={<IngestTabsFallback />}>
          <IngestTabs />
        </Suspense>
      </div>
      {children}
    </div>
  );
}
