import { connection } from "next/server";
import { Suspense } from "react";
import { FilterArea, FilterBar, FilterBarSkeleton, type FilterField } from "@/components/FilterBar";
import { listChannels, listOperators } from "@/lib/ingest-tracker/store";
import { STATUSES, TASK_TYPES } from "@/lib/ingest-tracker/shared";

// The filter bar lives here so it stays put (and keeps focus) while the table reloads.
export default function EpisodesListLayout({ children }: LayoutProps<"/ingest-tracker/episodes">) {
  return (
    <FilterArea>
      <Suspense fallback={<FilterBarSkeleton fields={fields()} />}>
        <Filters />
      </Suspense>
      {children}
    </FilterArea>
  );
}

function fields(channels: [string, string][] = [], operators: [string, string][] = []): FilterField[] {
  return [
    { kind: "search", name: "q", label: "Search title, show, GUID, ING id, notes", placeholder: "e.g. Legal AF or ING-1287" },
    { kind: "select", name: "channel", label: "Channel", options: channels },
    { kind: "select", name: "status", label: "Status", options: [["open", "Open (not done)"], ...STATUSES.map((s): [string, string] => [s, s])] },
    { kind: "select", name: "task", label: "Task", options: TASK_TYPES.map((t): [string, string] => [t, t]) },
    { kind: "select", name: "assignee", label: "Assignee", options: [["unassigned", "Unassigned"], ...operators] },
    { kind: "select", name: "backlog", label: "Backlog", options: [["exclude", "Hide backlog"], ["only", "Backlog only"], ["include", "Include backlog"]] },
    { kind: "select", name: "watch", label: "Frequency pickup", options: [["any", "Not picked up (3h+)"], ["alert", "12h+"], ["final", "Media link expiring"]] },
  ];
}

async function Filters() {
  await connection(); // request time only: never read the database while prerendering at build
  const [channels, operators] = await Promise.all([listChannels(), listOperators()]);
  return <FilterBar fields={fields(channels.map((c) => [c.key, c.name]), operators.map((o) => [o.id, o.name]))} />;
}
