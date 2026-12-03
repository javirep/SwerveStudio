import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { licensorOptions, listSeries } from "@/lib/queries";
import { int, isUuid, str, type SearchParams } from "@/lib/params";
import { Pagination } from "@/components/Pagination";
import { Dash, Empty, fmtNumber, PageHeader, TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Series" };

export default function SeriesPage({ searchParams }: PageProps<"/series">) {
  return (
    <>
      <PageHeader title="Series" />
      <Suspense fallback={<TableSkeleton />}>
        <SeriesList searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function SeriesList({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = str(sp, "q");
  const licensor = isUuid(str(sp, "licensor")) ? str(sp, "licensor") : undefined;
  const [{ rows, total, page }, licensors] = await Promise.all([
    listSeries({ q, licensor, page: int(sp, "page") }),
    licensorOptions(),
  ]);

  return (
    <>
      <Form action="/series" className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-line bg-surface p-3">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted">
          Search series
          <input name="q" defaultValue={q} placeholder="e.g. Legal AF" className="rounded-md border border-line bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-accent" />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted">
          Licensor
          <select name="licensor" defaultValue={licensor ?? ""} className="max-w-56 rounded-md border border-line bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-accent">
            <option value="">All</option>
            {licensors.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90">Apply</button>
        {(q || licensor) && <Link href="/series" className="px-2 py-1.5 text-sm text-muted hover:text-foreground">Clear</Link>}
      </Form>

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
                    <Link href={`/series/${s.id}`} className="font-medium hover:text-accent">{s.name}</Link>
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
      <Pagination basePath="/series" sp={sp} page={page} total={total} />
    </>
  );
}
