import { FilterArea } from "@/components/FilterBar";
import { ListFilters } from "@/components/ListFilters";

export default function SeriesListLayout({ children }: LayoutProps<"/titles-tracker/series">) {
  return (
    <FilterArea>
      <ListFilters kind="series" />
      {children}
    </FilterArea>
  );
}
