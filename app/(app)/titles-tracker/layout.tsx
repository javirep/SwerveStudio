import { Suspense } from "react";
import { TrackerTabs, TrackerTabsFallback } from "@/components/Nav";

// Titles Tracker: Titles, Series, Licensors and Archived share these tabs.
export default function TrackerLayout({ children }: LayoutProps<"/titles-tracker">) {
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Titles Tracker</h1>
        <Suspense fallback={<TrackerTabsFallback />}>
          <TrackerTabs />
        </Suspense>
      </div>
      {children}
    </>
  );
}
