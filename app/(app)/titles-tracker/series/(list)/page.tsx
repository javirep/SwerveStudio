import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Results } from "@/components/FilterBar";
import { listSeries } from "@/lib/queries";
import { int, isUuid, str, type SearchParams } from "@/lib/params";
import { Pagination } from "@/components/Pagination";
import { Dash, Empty, fmtNumber, TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Series" };

export default function SeriesPage({ searchParams }: PageProps<"/titles-tracker/series">) {
  return (
    <Results>
      <Suspense fallback={<TableSkeleton />}>
        <SeriesList searchParams={searchParams} />
      </Suspense>
    </Results>
  );
}

async function SeriesList({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = str(sp, "q");
  const licensor = isUuid(str(sp, "licensor")) ? str(sp, "licensor") : undefined;
  const { rows, total, page } = await listSeries({ q, licensor, page: int(sp, "page") });

  return (
    <>
      {rows.length === 0 ? (
        <Empty>No series match these filters.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Series</th>
                <th className="px-3 py-2 font-medium">Licensor</th>
                <th className="px-3 py-2 text-right font-medium">Titles</th>
                <th className="px-3 py-2 text-right font-medium">Archived</th>
                <th className="px-3 py-2 font-medium">Rating</th>
                <th className="px-3 py-2 font-medium">Release</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((s) => (
                <tr key={s.id} className="hover:bg-subtle/50">
                  <td className="px-3 py-2">
                    <Link href={`/titles-tracker/series/${s.id}`} className="font-medium hover:text-accent">{s.name}</Link>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted">{s.licensor?.name ?? <Dash />}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmtNumber(s.title_count)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted">{s.archived_count ? fmtNumber(s.archived_count) : <Dash />}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{s.rating ?? <Dash />}</td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">{s.release_date ?? <Dash />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination basePath="/titles-tracker/series" sp={sp} page={page} total={total} />
    </>
  );
}
