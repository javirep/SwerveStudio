import Link from "next/link";
import { signOut } from "@/app/actions/auth";
import { getCurrentUser, hasRole } from "@/lib/auth";

// Reads the session, so it must be rendered inside <Suspense>.
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) return null;
  return (
    <div className="flex items-center gap-3 text-sm">
      {hasRole(user, "admin") && (
        <Link href="/users" className="text-muted hover:text-foreground">
          Users
        </Link>
      )}
      <Link href="/account" title="Your account and password" className="hidden rounded-md px-1.5 py-0.5 text-right leading-tight hover:bg-subtle sm:block">
        <span className="block">{user.fullName ?? user.email}</span>
        <span className="block text-xs text-muted capitalize">{user.role}</span>
      </Link>
      <Link href="/account" className="text-muted hover:text-foreground sm:hidden">
        Account
      </Link>
      <form action={signOut}>
        <button type="submit" className="rounded-md border border-line px-2.5 py-1 text-muted hover:bg-subtle hover:text-foreground">
          Sign out
        </button>
      </form>
    </div>
  );
}
