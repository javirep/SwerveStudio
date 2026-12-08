import Link from "next/link";
import { listTitles, type TitleSource } from "@/lib/queries";
import { int, isUuid, str, type SearchParams } from "@/lib/params";
import { RATINGS, TYPES } from "./ListFilters";
import { Pagination } from "./Pagination";
import { Badge, Dash, Empty, seasonEpisode } from "./ui";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { listPlatforms } from "@/lib/platforms";
import { BulkStatusBar, type PlatformOption } from "./BulkStatusBar";

// Platforms for the bulk status bar, or null when the user can't edit.
export async function bulkPlatforms(): Promise<PlatformOption[] | null> {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, "editor")) return null;
  return (await listPlatforms()).map((p) => ({ slug: p.slug, name: p.name, statuses: p.statuses.map((x) => ({ code: x.code, label: x.label })) }));
}

// Table + pagination for /titles-tracker/titles and /titles-tracker/archived. The filter bar lives in the layout.
// Awaits searchParams, so it must be rendered inside <Suspense>.
export async function TitleResults({ source, searchParams }: { source: TitleSource; searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const basePath = source === "titles" ? "/titles-tracker/titles" : "/titles-tracker/archived";
  const platforms = source === "titles" ? await bulkPlatforms() : null;
  const { rows, total, page } = await listTitles(source, {
    q: str(sp, "q"),
    licensor: isUuid(str(sp, "licensor")) ? str(sp, "licensor") : undefined,
    type: TYPES.includes(str(sp, "type") ?? "") ? str(sp, "type") : undefined,
    rating: RATINGS.includes(str(sp, "rating") ?? "") ? str(sp, "rating") : undefined,
    page: int(sp, "page"),
  });
  return (
    <>
      {platforms && rows.length > 0 && <div className="mb-3"><BulkStatusBar formId="bulk-status" platforms={platforms} /></div>}
      {rows.length === 0 ? <Empty>No titles match these filters.</Empty> : <TitlesTable rows={rows} basePath={basePath} selectForm={platforms ? "bulk-status" : undefined} />}
      <Pagination basePath={basePath} sp={sp} page={page} total={total} />
    </>
  );
}

export function TitlesTable({
  rows,
  basePath,
  hideSeries = false,
  selectForm,
}: {
  rows: Awaited<ReturnType<typeof listTitles>>["rows"];
  basePath: string;
  hideSeries?: boolean;
  selectForm?: string; // id of a BulkStatusBar form: adds a checkbox per row
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            {selectForm && <th className="w-8 px-3 py-2"><span className="sr-only">Select</span></th>}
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
              {selectForm && (
                <td className="px-3 py-2">
                  <input type="checkbox" name="title_ids" value={t.id} form={selectForm} aria-label={`Select ${t.title}`} className="size-4 accent-accent" />
                </td>
              )}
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
