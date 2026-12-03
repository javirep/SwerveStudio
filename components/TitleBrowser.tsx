import Form from "next/form";
import Link from "next/link";
import { licensorOptions, listTitles, type TitleSource } from "@/lib/queries";
import { int, isUuid, str, type SearchParams } from "@/lib/params";
import { Pagination } from "./Pagination";
import { Badge, Dash, Empty, seasonEpisode } from "./ui";

const TYPES = ["Movie", "Series", "Event", "Live Event"];
const RATINGS = ["G", "PG", "PG13", "TV-G", "TV-PG", "TV-14"];

// Awaits searchParams, so it must be rendered inside <Suspense>.
export async function TitleBrowser({ source, searchParams }: { source: TitleSource; searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const basePath = source === "titles" ? "/titles" : "/archived";
  const filters = {
    q: str(sp, "q"),
    licensor: isUuid(str(sp, "licensor")) ? str(sp, "licensor") : undefined,
    type: TYPES.includes(str(sp, "type") ?? "") ? str(sp, "type") : undefined,
    rating: RATINGS.includes(str(sp, "rating") ?? "") ? str(sp, "rating") : undefined,
    page: int(sp, "page"),
  };
  const [{ rows, total, page }, licensors] = await Promise.all([listTitles(source, filters), licensorOptions()]);
  const filtered = !!(filters.q || filters.licensor || filters.type || filters.rating);

  return (
    <>
      <Form action={basePath} className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-line bg-surface p-3">
        <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted">
          Search title
          <input
            name="q"
            defaultValue={filters.q}
            placeholder="e.g. Legal AF"
            className="rounded-md border border-line bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-accent"
          />
        </label>
        <Select name="licensor" label="Licensor" value={filters.licensor} options={licensors.map((l) => [l.id, l.name])} />
        <Select name="type" label="Type" value={filters.type} options={TYPES.map((t) => [t, t])} />
        <Select name="rating" label="Rating" value={filters.rating} options={RATINGS.map((r) => [r, r])} />
        <button type="submit" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90">
          Apply
        </button>
        {filtered && (
          <Link href={basePath} className="px-2 py-1.5 text-sm text-muted hover:text-foreground">
            Clear
          </Link>
        )}
      </Form>

      {rows.length === 0 ? (
        <Empty>No titles match these filters.</Empty>
      ) : (
        <TitlesTable rows={rows} basePath={basePath} />
      )}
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
                    <Link href={`/series/${t.series_id}`} className="hover:text-accent">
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

function Select({ name, label, value, options }: { name: string; label: string; value?: string; options: [string, string][] }) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">
      {label}
      <select
        name={name}
        defaultValue={value ?? ""}
        className="max-w-56 rounded-md border border-line bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-accent"
      >
        <option value="">All</option>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}
