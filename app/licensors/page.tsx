import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { listLicensors } from "@/lib/queries";
import { Dash, fmtNumber, PageHeader, TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Licensors" };

export default function LicensorsPage() {
  return (
    <>
      <PageHeader title="Licensors" />
      <Suspense fallback={<TableSkeleton />}>
        <LicensorsTable />
      </Suspense>
    </>
  );
}

async function LicensorsTable() {
  const rows = await listLicensors();
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Licensor</th>
            <th className="px-3 py-2 font-medium">Code</th>
            <th className="px-3 py-2 text-right font-medium">Series</th>
            <th className="px-3 py-2 text-right font-medium">Titles</th>
            <th className="px-3 py-2 text-right font-medium">Archived</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((l) => (
            <tr key={l.id} className="hover:bg-subtle/50">
              <td className="px-3 py-2 font-medium">{l.name}</td>
              <td className="px-3 py-2 font-mono text-xs">{l.code ?? <Dash />}</td>
              <td className="px-3 py-2 text-right tabular-nums">
                {l.series_count ? <Link className="hover:text-accent" href={`/series?licensor=${l.id}`}>{fmtNumber(l.series_count)}</Link> : <Dash />}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                {l.title_count ? <Link className="hover:text-accent" href={`/titles?licensor=${l.id}`}>{fmtNumber(l.title_count)}</Link> : <Dash />}
              </td>
              <td className="px-3 py-2 text-right tabular-nums text-muted">
                {l.archived_count ? <Link className="hover:text-accent" href={`/archived?licensor=${l.id}`}>{fmtNumber(l.archived_count)}</Link> : <Dash />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
