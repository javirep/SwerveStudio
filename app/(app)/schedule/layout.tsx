import { Suspense } from "react";
import { ScheduleTabs, ScheduleTabsFallback } from "@/components/ScheduleTabs";

// Schedule: Frequency's linear channel schedules, color coded by how fresh each airing is.
export default function ScheduleLayout({ children }: LayoutProps<"/schedule">) {
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Schedule</h1>
        <Suspense fallback={<ScheduleTabsFallback />}>
          <ScheduleTabs />
        </Suspense>
      </div>
      {children}
    </>
  );
}
