import Link from "next/link";
import { listTitles, type TitleSource } from "@/lib/queries";
import { int, isUuid, str, type SearchParams } from "@/lib/params";
import { RATINGS, TYPES } from "./ListFilters";
import { Pagination } from "./Pagination";
import { Badge, Dash, Empty, seasonEpisode } from "./ui";

// Table + pagination for /titles-tracker/titles and /titles-tracker/archived. The filter bar lives in the layout.
// Awaits searchParams, so it must be rendered inside <Suspense>.
export async function TitleResults({ source, searchParams }: { source: TitleSource; searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const basePath = source === "titles" ? "/titles-tracker/titles" : "/titles-tracker/archived";
  const { rows, total, page } = await listTitles(source, {
    q: str(sp, "q"),
    licensor: isUuid(str(sp, "licensor")) ? str(sp, "licensor") : undefined,
    type: TYPES.includes(str(sp, "type") ?? "") ? str(sp, "type") : undefined,
    rating: RATINGS.includes(str(sp, "rating") ?? "") ? str(sp, "rating") : undefined,
    page: int(sp, "page"),
  });
  return (
    <>
      {rows.length === 0 ? <Empty>No titles match these filters.</Empty> : <TitlesTable rows={rows} basePath={basePath} />}
      <Pagination basePath={basePath} sp={sp} page={page} total={total} />
    </>
  );
}

export function TitlesTable({
  rows,
  basePath,
  hideSeries = false,
}: {
  rows: Awaited<ReturnType<typeof listTitles>>["rows"];
  basePath: string;
  hideSeries?: boolean;
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Title</th>
            {!hideSeries && <th className="px-3 py-2 font-medium">Series</th>}
            <th className="px-3 py-2 font-medium">Licensor</th>
            <th className="px-3 py-2 font-medium">Type</th>
            <th className="px-3 py-2 font-medium">Episode</th>
            <th className="px-3 py-2 font-medium">Release</th>
            <th className="px-3 py-2 font-medium">Rating</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((t) => (
            <tr key={t.id} className="hover:bg-subtle/50">
              <td className="min-w-64 max-w-md px-3 py-2">
                <Link href={`${basePath}/${t.id}`} className="font-medium hover:text-accent">
                  {t.title}
                </Link>
              </td>
              {!hideSeries && (
                <td className="px-3 py-2 text-muted">
                  {t.series_id && t.series_name ? (
                    <Link href={`/titles-tracker/series/${t.series_id}`} className="hover:text-accent">
                      {t.series_name}
                    </Link>
                  ) : (
                    <Dash />
                  )}
                </td>
              )}
              <td className="px-3 py-2 whitespace-nowrap text-muted">{t.licensor?.name ?? <Dash />}</td>
              <td className="px-3 py-2 whitespace-nowrap">{t.type ? <Badge>{t.type}</Badge> : <Dash />}</td>
              <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">{seasonEpisode(t.season_number, t.episode_number) ?? <Dash />}</td>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">{t.release_date ?? <Dash />}</td>
              <td className="px-3 py-2 whitespace-nowrap">{t.rating ?? <Dash />}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
