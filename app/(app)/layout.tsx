import Link from "next/link";
import { Suspense } from "react";
import { NavLinks, NavLinksFallback } from "@/components/Nav";
import { UserMenu } from "@/components/UserMenu";

// Shell for every signed-in page. The user menu reads the session, so it streams in behind <Suspense>.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="shrink-0 font-semibold tracking-tight">
            Swerve <span className="text-accent">Studio</span>
          </Link>
          <Suspense fallback={<NavLinksFallback />}>
            <NavLinks />
          </Suspense>
          <div className="ml-auto shrink-0">
            <Suspense fallback={<span className="inline-block h-7 w-24 animate-pulse rounded bg-subtle" />}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </>
  );
}
