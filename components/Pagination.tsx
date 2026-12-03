import Link from "next/link";
import { PAGE_SIZE } from "@/lib/queries";
import { withParams, type SearchParams } from "@/lib/params";
import { fmtNumber } from "./ui";

export function Pagination({ basePath, sp, page, total }: { basePath: string; sp: SearchParams; page: number; total: number }) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const link = (p: number, label: string, disabled: boolean) =>
    disabled ? (
      <span className="rounded-md border border-line px-3 py-1.5 text-muted/60">{label}</span>
    ) : (
      <Link href={`${basePath}${withParams(sp, { page: p === 1 ? undefined : p })}`} className="rounded-md border border-line px-3 py-1.5 hover:bg-subtle">
        {label}
      </Link>
    );
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <span className="text-muted">
        {fmtNumber(from)}–{fmtNumber(to)} of {fmtNumber(total)}
      </span>
      <div className="flex items-center gap-2">
        {link(page - 1, "Previous", page <= 1)}
        <span className="text-muted">
          Page {page} of {fmtNumber(pages)}
        </span>
        {link(page + 1, "Next", page >= pages)}
      </div>
    </div>
  );
}
