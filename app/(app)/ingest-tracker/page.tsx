import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChannelTag, Stat, ago } from "@/components/ingest-tracker/bits";
import { Section } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { summary } from "@/lib/ingest-tracker/store";
import { jobStates } from "@/lib/ingest-tracker/sync";

export const metadata: Metadata = { title: "Ingest Tracker" };

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="h-[86px] animate-pulse rounded-lg border border-line bg-surface" />)}</div>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  await requireUser();
  const [s, jobs] = await Promise.all([summary(), jobStates()]);
  const ep = (q: string) => `/ingest-tracker/episodes?${q}`;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Open" value={s.open} href={ep("status=open")} />
        <Stat label="Need ad breaks" value={s.missingAdBreaks} href={ep("status=open&task=Ad+Breaks")} tone="warn" />
        <Stat label="Need a program" value={s.missingProgram} href={ep("status=open&task=Program+Setup")} tone="warn" />
        <Stat label="Title not recorded" value={s.notUpdatedInMT} href={ep("status=open&task=Update+Master+Tracker")} tone="warn" />
        <Stat label="Open failures" value={s.openFailures} href="/ingest-tracker/failures" tone="bad" />
        <Stat label="Not in Frequency yet" value={s.watching} href={ep("watch=any")} tone="bad" />
        <Stat label="New in 7 days" value={s.newLast7Days} href={ep("since_days=7")} />
        <Stat label={`Backlog (open > ${s.backlogDays} days)`} value={s.backlog} href={ep("backlog=only")} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <h2 className="mb-3 text-sm font-semibold">By channel</h2>
          <table className="w-full text-sm">
            <thead className="text-xs text-muted">
              <tr><th className="pb-2 text-left font-medium">Channel</th><th className="pb-2 text-right font-medium">Open</th><th className="pb-2 text-right font-medium">No program</th><th className="pb-2 text-right font-medium">Backlog</th><th className="pb-2 text-right font-medium">Feed read</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {s.byChannel.map((c) => (
                <tr key={c.key}>
                  <td className="py-2"><Link href={ep(`channel=${c.key}&status=open`)} className="hover:text-accent"><ChannelTag channel={c} /> <span className="ml-1">{c.name}</span></Link></td>
                  <td className="py-2 text-right tabular-nums">{c.open}</td>
                  <td className="py-2 text-right tabular-nums">{c.missingProgram}</td>
                  <td className="py-2 text-right tabular-nums text-muted">{c.backlog}</td>
                  <td className="py-2 text-right text-xs whitespace-nowrap text-muted">{ago(c.lastSyncAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <h2 className="mb-3 text-sm font-semibold">By status <span className="font-normal text-muted">(not counting backlog)</span></h2>
          <div className="flex flex-wrap gap-2">
            {Object.entries(s.byStatus).map(([k, v]) => (
              <Link key={k} href={ep(`status=${encodeURIComponent(k)}`)} className="rounded-md border border-line px-3 py-2 text-sm hover:border-accent/50">
                <span className="text-muted">{k}</span> <span className="ml-1 font-semibold tabular-nums">{v}</span>
              </Link>
            ))}
          </div>
          <h2 className="mt-5 mb-3 text-sm font-semibold">By operator</h2>
          {s.byOperator.length ? (
            <ul className="divide-y divide-line text-sm">
              {s.byOperator.map((o) => (
                <li key={o.id} className="flex justify-between py-1.5">
                  <Link href={ep(`assignee=${o.id}&status=open`)} className="hover:text-accent">{o.name}</Link>
                  <span className="text-muted tabular-nums">{o.open} open · {o.done} done</span>
                </li>
              ))}
              <li className="flex justify-between py-1.5"><Link href={ep("assignee=unassigned&status=open")} className="hover:text-accent">Unassigned</Link><span className="text-muted tabular-nums">{s.unassigned} open</span></li>
            </ul>
          ) : <p className="text-sm text-muted">No operators yet: Studio users with the editor role appear here.</p>}
        </section>
      </div>

      <Section title="Background syncs">
        {jobs.map((j) => (
          <div key={j.job} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
            <span className="capitalize">{j.job}</span>
            <span className={j.ok === false ? "text-red-600" : "text-muted"}>
              {j.ok === false ? `Failed ${ago(j.finished_at)}: ${j.error}` : skipped(j.result) ? `Not running: ${skipped(j.result)}` : j.finished_at ? `Last ran ${ago(j.finished_at)}` : "Hasn't run yet"}
            </span>
          </div>
        ))}
        <p className="pt-2 text-xs text-muted">Due syncs start when someone opens the tracker. <Link href="/ingest-tracker/settings" className="hover:text-accent">Settings</Link> has Sync now.</p>
      </Section>
    </div>
  );
}

// A job that ran but did nothing on purpose (e.g. Frequency credentials not set) says why.
function skipped(result: unknown): string | null {
  return result && typeof result === "object" && "skipped" in result ? String((result as { skipped: unknown }).skipped) : null;
}
