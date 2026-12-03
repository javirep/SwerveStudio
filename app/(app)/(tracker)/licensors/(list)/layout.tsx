import { FilterArea } from "@/components/FilterBar";
import { ListFilters } from "@/components/ListFilters";

export default function LicensorsListLayout({ children }: LayoutProps<"/licensors">) {
  return (
    <FilterArea>
      <ListFilters kind="licensors" />
      {children}
    </FilterArea>
  );
}
