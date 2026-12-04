import Link from "next/link";
import { getCurrentUser, hasRole } from "@/lib/auth";

// "+ Ingest Titles" next to the Titles Tracker tabs. Only editors and admins can create titles,
// so viewers don't see it. Reads the session, so it must be rendered inside <Suspense>.
export async function IngestButton() {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, "editor")) return null;
  return (
    <Link
      href="/titles-tracker/ingest"
      className="rounded-lg border border-accent px-3.5 py-2 text-sm font-medium whitespace-nowrap text-accent transition-colors hover:bg-accent hover:text-white"
    >
      + Ingest Titles
    </Link>
  );
}
