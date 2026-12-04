import { FilterArea } from "@/components/FilterBar";
import { ListFilters } from "@/components/ListFilters";

export default function ArchivedListLayout({ children }: LayoutProps<"/titles-tracker/archived">) {
  return (
    <FilterArea>
      <ListFilters kind="titles" />
      {children}
    </FilterArea>
  );
}
