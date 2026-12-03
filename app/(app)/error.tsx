"use client";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-6">
      <h1 className="text-lg font-semibold">Couldn’t load this page</h1>
      <p className="mt-2 text-sm text-muted">
        {process.env.NODE_ENV === "development" ? error.message : "Something went wrong reading the database."}
      </p>
      <button onClick={reset} className="mt-4 rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white hover:opacity-90">
        Try again
      </button>
    </div>
  );
}
