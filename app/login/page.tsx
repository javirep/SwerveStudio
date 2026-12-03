import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { str, type SearchParams } from "@/lib/params";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="text-2xl font-semibold tracking-tight">
            Swerve <span className="text-accent">Studio</span>
          </div>
          <p className="mt-1 text-sm text-muted">Sign in with your Swerve account.</p>
        </div>
        <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
          <Suspense fallback={<LoginForm />}>
            <LoginGate searchParams={searchParams} />
          </Suspense>
        </div>
        <p className="mt-4 text-center text-xs text-muted">No account? Ask a Swerve Studio admin.</p>
      </div>
    </main>
  );
}

// Already signed in (and active)? Go straight to the app.
async function LoginGate({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [sp, user] = await Promise.all([searchParams, getCurrentUser()]);
  const next = str(sp, "next");
  if (user) redirect(next?.startsWith("/") && !next.startsWith("//") ? next : "/");
  return <LoginForm next={next} />;
}
