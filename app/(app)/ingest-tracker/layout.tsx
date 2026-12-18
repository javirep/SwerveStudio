import Link from "next/link";
import { Suspense } from "react";
import { after, connection } from "next/server";
import { IngestTabs, IngestTabsFallback } from "@/components/ingest-tracker/Tabs";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { runDueSyncs } from "@/lib/ingest-tracker/sync";

// The syncs started after a page is served may run this long (see lib/ingest-tracker/sync.ts).
export const maxDuration = 300;

// Ingest Tracker: new episodes on the pipeline's FAST channels, from MRSS feed to finished Frequency program.
export default function IngestTrackerLayout({ children }: LayoutProps<"/ingest-tracker">) {
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Ingest Tracker</h1>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <Suspense fallback={<IngestTabsFallback />}>
            <IngestTabs />
          </Suspense>
          <Suspense fallback={null}>
            <NewEpisodeButton />
          </Suspense>
        </div>
      </div>
      {children}
      <Suspense fallback={null}>
        <StartDueSyncs />
      </Suspense>
    </>
  );
}

async function NewEpisodeButton() {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, "editor")) return null;
  return (
    <Link href="/ingest-tracker/episodes/new" className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium whitespace-nowrap text-white hover:opacity-90">
      + New episode
    </Link>
  );
}

// Studio has no timers: a signed-in visit starts whichever syncs are due once the page has been sent.
async function StartDueSyncs() {
  await connection();
  if (!(await getCurrentUser())) return null;
  after(() => runDueSyncs().catch((e) => console.error("Ingest Tracker sync failed:", e)));
  return null;
}
