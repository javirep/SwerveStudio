import { FilterArea } from "@/components/FilterBar";
import { ListFilters } from "@/components/ListFilters";

// The filter bar lives here so it stays put (and keeps focus) while the table reloads.
export default function TitlesListLayout({ children }: LayoutProps<"/titles-tracker/titles">) {
  return (
    <FilterArea>
      <ListFilters kind="titles" />
      {children}
    </FilterArea>
  );
}
