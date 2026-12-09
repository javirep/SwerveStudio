import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listLicensors } from "@/lib/queries";
import { Results } from "@/components/FilterBar";
import { Dash, Empty, fmtNumber, TableSkeleton } from "@/components/ui";
import { str, type SearchParams } from "@/lib/params";
import { getCurrentUser, hasRole } from "@/lib/auth";

export const metadata: Metadata = { title: "Licensors" };

export default function LicensorsPage({ searchParams }: PageProps<"/titles-tracker/licensors">) {
  return (
    <Results>
      <Suspense fallback={<TableSkeleton />}>
        <LicensorsTable searchParams={searchParams} />
      </Suspense>
    </Results>
  );
}

async function LicensorsTable({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const q = str(await searchParams, "q")?.toLowerCase();
  const [all, user] = await Promise.all([listLicensors(), getCurrentUser()]);
  const canEdit = !!user && hasRole(user, "editor");
  const rows = q ? all.filter((l) => l.name.toLowerCase().includes(q) || (l.code ?? "").toLowerCase().includes(q)) : all;
  if (!rows.length) return <Empty>No licensors match “{q}”.</Empty>;
  return (
    <>
    <p className="mb-2 text-sm text-muted">
      {q ? `${fmtNumber(rows.length)} of ${fmtNumber(all.length)} licensors` : `${fmtNumber(all.length)} licensors`}
    </p>
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Licensor</th>
            <th className="px-3 py-2 font-medium">Code</th>
            <th className="px-3 py-2 text-right font-medium">Series</th>
            <th className="px-3 py-2 text-right font-medium">Titles</th>
            <th className="px-3 py-2 text-right font-medium">Archived</th>
            {canEdit && <th className="px-3 py-2"><span className="sr-only">Edit</span></th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((l) => (
            <tr key={l.id} className="hover:bg-subtle/50">
              <td className="px-3 py-2 font-medium">{l.name}</td>
              <td className="px-3 py-2 font-mono text-xs">{l.code ?? <Dash />}</td>
              <td className="px-3 py-2">{l.channel?.name ?? <Dash />}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {l.series_count ? <Link className="hover:text-accent" href={`/titles-tracker/series?licensor=${l.id}`}>{fmtNumber(l.series_count)}</Link> : <Dash />}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {l.title_count ? <Link className="hover:text-accent" href={`/titles-tracker/titles?licensor=${l.id}`}>{fmtNumber(l.title_count)}</Link> : <Dash />}
              </td>
              <td className="px-3 py-2 text-right tabular-nums text-muted">
                {l.archived_count ? <Link className="hover:text-accent" href={`/titles-tracker/archived?licensor=${l.id}`}>{fmtNumber(l.archived_count)}</Link> : <Dash />}
              </td>
              {canEdit && (
                <td className="px-3 py-2 text-right">
                  <Link className="text-xs text-muted hover:text-accent" href={`/titles-tracker/licensors/${l.id}/edit`}>Edit</Link>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}
