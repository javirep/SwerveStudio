import { Suspense } from "react";
import { licensorOptions } from "@/lib/queries";
import { FilterBar, FilterBarSkeleton, type FilterField } from "./FilterBar";

export const TYPES = ["Movie", "Series", "Event", "Live Event"];
export const RATINGS = ["G", "PG", "PG13", "TV-G", "TV-PG", "TV-14"];

type Kind = "titles" | "series" | "licensors";

// Field layout without data, used for the skeleton.
function baseFields(kind: Kind): FilterField[] {
  const search: FilterField = {
    kind: "search",
    name: "q",
    label: { titles: "Search title", series: "Search series", licensors: "Search licensor name or code" }[kind],
    placeholder: kind === "licensors" ? "e.g. Meidas or MEID" : "e.g. Legal AF",
  };
  if (kind === "licensors") return [search];
  const licensor: FilterField = { kind: "select", name: "licensor", label: "Licensor", options: [] };
  if (kind === "series") return [search, licensor];
  return [
    search,
    licensor,
    { kind: "select", name: "type", label: "Type", options: TYPES.map((t) => [t, t]) },
    { kind: "select", name: "rating", label: "Rating", options: RATINGS.map((r) => [r, r]) },
  ];
}

// For layouts: stays mounted while the page's results reload.
export function ListFilters({ kind }: { kind: Kind }) {
  const fields = baseFields(kind);
  return (
    <Suspense fallback={<FilterBarSkeleton fields={fields} />}>
      <LoadedFilters fields={fields} />
    </Suspense>
  );
}

async function LoadedFilters({ fields }: { fields: FilterField[] }) {
  if (!fields.some((f) => f.name === "licensor")) return <FilterBar fields={fields} />;
  const licensors = await licensorOptions();
  return (
    <FilterBar
      fields={fields.map((f) =>
        f.name === "licensor" && f.kind === "select" ? { ...f, options: licensors.map((l) => [l.id, l.name]) } : f,
      )}
    />
  );
}
