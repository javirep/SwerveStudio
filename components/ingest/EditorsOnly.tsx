import type { ReactNode } from "react";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { Empty } from "@/components/ui";

// Renders the form only for editors and admins. Reads the session, so render it inside <Suspense>.
export async function EditorsOnly({ children }: { children: () => Promise<ReactNode> }) {
  const user = await getCurrentUser();
  if (!user) return null;
  if (!hasRole(user, "editor")) return <Empty>Only editors and admins can ingest.</Empty>;
  return children();
}
