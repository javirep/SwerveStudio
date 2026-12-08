import Link from "next/link";
import { listPlatforms, platformCounts } from "@/lib/platforms";
import { fmtNumber } from "./ui";

// Titles per status on each platform, for all active titles or one series. "Not tracked" = titles with no status.
// Counts link to the VOD page filtered by that platform and status (all titles only).
export async function PlatformSummary({ seriesId, totalTitles }: { seriesId?: string; totalTitles: number }) {
  const [platforms, counts] = await Promise.all([listPlatforms(), platformCounts(seriesId)]);
  const n = (p: string, s: string) => counts.find((c) => c.platform_id === p && c.status_id === s)?.titles ?? 0;
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr><th className="px-3 py-2 font-medium">Platform</th><th className="px-3 py-2 font-medium">Titles by status</th><th className="px-3 py-2 text-right font-medium">Not tracked</th></tr>
        </thead>
        <tbody className="divide-y divide-line">
          {platforms.map((p) => {
            const tracked = p.statuses.reduce((sum, s) => sum + n(p.id, s.id), 0);
            return (
              <tr key={p.id}>
                <td className="px-3 py-2 font-medium whitespace-nowrap">{p.name}</td>
                <td className="px-3 py-2">
                  <span className="flex flex-wrap gap-1.5">
                    {p.statuses.filter((s) => n(p.id, s.id) > 0).map((s) => {
                      const chip = <><span className="text-muted">{s.label}</span> <strong className="tabular-nums">{fmtNumber(n(p.id, s.id))}</strong></>;
                      return seriesId ? (
                        <span key={s.id} className="rounded-md border border-line px-2 py-0.5 text-xs">{chip}</span>
                      ) : (
                        <Link key={s.id} href={`/vod?platform=${p.slug}&status=${s.code}`} className="rounded-md border border-line px-2 py-0.5 text-xs hover:border-accent">{chip}</Link>
                      );
                    })}
                    {tracked === 0 && <span className="text-xs text-muted">—</span>}
                  </span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">{fmtNumber(Math.max(totalTitles - tracked, 0))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
