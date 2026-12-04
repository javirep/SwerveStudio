import Link from "next/link";
import { Suspense } from "react";
import { overview } from "@/lib/queries";
import { fmtNumber, PageHeader } from "@/components/ui";

export default function Home() {
  return (
    <>
      <PageHeader title="Overview" subtitle="Everything currently in the Swerve Studio database." />
      <Suspense fallback={<Cards />}>
        <Counts />
      </Suspense>
    </>
  );
}

async function Counts() {
  const c = await overview();
  return <Cards counts={c} />;
}

function Cards({ counts }: { counts?: Awaited<ReturnType<typeof overview>> }) {
  const cards = [
    { href: "/titles-tracker/titles", label: "Titles", value: counts?.titles },
    { href: "/titles-tracker/series", label: "Series", value: counts?.series },
    { href: "/titles-tracker/licensors", label: "Licensors", value: counts?.licensors },
    { href: "/titles-tracker/archived", label: "Archived titles", value: counts?.archived },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((c) => (
        <Link key={c.href} href={c.href} className="rounded-lg border border-line bg-surface p-4 hover:border-accent/50">
          <div className="text-sm text-muted">{c.label}</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">
            {c.value === undefined ? <span className="inline-block h-7 w-16 animate-pulse rounded bg-subtle" /> : fmtNumber(c.value)}
          </div>
        </Link>
      ))}
    </div>
  );
}
