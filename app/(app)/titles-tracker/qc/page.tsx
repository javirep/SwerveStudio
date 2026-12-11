import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ValidateProgram } from "@/components/ValidateProgram";
import { Empty, TableSkeleton, fmtDuration, seasonEpisode } from "@/components/ui";
import { hasRole, requireUser } from "@/lib/auth";
import { listQcPrograms } from "@/lib/qc-programs";

export const metadata: Metadata = { title: "QC programs" };

// QC programs: every title whose Frequency program was created ("Program created") and still needs an operator to
// check it. Validating sets "Program validated" and takes it off this list.
export default function QcProgramsPage() {
  return (
    <>
      <div className="mb-4">
        <h2 className="text-lg font-semibold">QC programs</h2>
        <p className="text-sm text-muted">
          Frequency programs created and waiting for QC, oldest first. Check each program in Frequency, then validate it here.
        </p>
      </div>
      <Suspense fallback={<TableSkeleton rows={8} />}>
        <QcList />
      </Suspense>
    </>
  );
}

async function QcList() {
  const user = await requireUser();
  const editable = hasRole(user, "editor");
  const rows = await listQcPrograms();
  if (!rows.length) return <Empty>No programs waiting for QC.</Empty>;
  const th = "px-3 py-2 text-left text-xs font-medium text-muted";
  const td = "px-3 py-2 align-middle";
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <p className="border-b border-line px-3 py-2 text-xs text-muted">{rows.length} program{rows.length === 1 ? "" : "s"} waiting for QC</p>
      <table className="w-full min-w-[820px] text-sm">
        <thead className="border-b border-line">
          <tr>
            <th className={th}>Title</th><th className={th}>Series</th><th className={th}>Licensor</th><th className={th}>Length</th>
            <th className={th}>Frequency program</th><th className={th}>Created</th><th className={th} />
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={td}>
                <Link href={`/titles-tracker/titles/${r.id}`} className="font-medium hover:text-accent">{r.title}</Link>
              </td>
              <td className={`${td} text-muted`}>
                {r.series ?? "—"}{r.series && (r.season != null || r.episode != null) ? ` · ${seasonEpisode(r.season, r.episode)}` : ""}
              </td>
              <td className={`${td} text-muted`}>{r.licensor ?? "—"}</td>
              <td className={`${td} tabular-nums text-muted`}>{fmtDuration(r.duration_minutes) ?? "—"}</td>
              <td className={`${td} tabular-nums`}>{r.program_id ?? <span className="text-muted">—</span>}</td>
              <td className={`${td} text-xs text-muted`}>{r.created_at.slice(0, 16).replace("T", " ")} UTC</td>
              <td className={`${td} text-right`}>{editable ? <ValidateProgram titleId={r.id} /> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
