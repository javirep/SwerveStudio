import Link from "next/link";
import type { ReactNode } from "react";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { Empty } from "@/components/ui";

// Renders the form only for editors and admins. Reads the session, so render it inside <Suspense>.
export async function EditorsOnly({ children }: { children: () => ReactNode | Promise<ReactNode> }) {
  const user = await getCurrentUser();
  if (!user) return null;
  if (!hasRole(user, "editor")) return <Empty>Only editors and admins can add or edit.</Empty>;
  return children();
}

// "Edit" link for detail pages and lists; shown to editors and admins only. Render inside <Suspense>.
export async function EditLink({ href, className }: { href: string; className?: string }) {
  const user = await getCurrentUser();
  if (!user || !hasRole(user, "editor")) return null;
  return (
    <Link href={href} className={className ?? "rounded-lg border border-line px-3 py-1.5 text-sm font-medium hover:border-accent hover:text-accent"}>
      Edit
    </Link>
  );
}
