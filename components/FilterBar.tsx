"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";

// Lives in a layout, so it stays mounted (and keeps focus) while the results below reload.
// Filters update the URL as soon as they change (search text after a short pause).
// Must be rendered inside <Suspense> (it reads the URL with useSearchParams).

const MIN_LOADING_MS = 1000; // keep the loading sign up at least this long so it's noticeable
const SEARCH_DEBOUNCE_MS = 300;

type LoadingCtx = { loading: boolean; setLoading: (v: boolean) => void };
const Loading = createContext<LoadingCtx>({ loading: false, setLoading: () => {} });

// Wraps the filter bar and the results (in the layout) so both share the loading state.
export function FilterArea({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(false);
  return <Loading.Provider value={{ loading, setLoading }}>{children}</Loading.Provider>;
}

// Wraps the results table: dims it and shows a spinner while new results load.
export function Results({ children }: { children: ReactNode }) {
  const { loading } = useContext(Loading);
  return (
    <div className="relative" aria-busy={loading}>
      <div className={`transition-opacity duration-150 ${loading ? "pointer-events-none opacity-35" : ""}`}>{children}</div>
      {loading && (
        <div className="pointer-events-none absolute inset-x-0 top-10 flex justify-center">
          <span className="flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm shadow-sm">
            <Spinner /> Loading results…
          </span>
        </div>
      )}
    </div>
  );
}

export type FilterField =
  | { kind: "search"; name: string; label: string; placeholder?: string }
  | { kind: "select"; name: string; label: string; options: [string, string][] };

export function FilterBar({ fields }: { fields: FilterField[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fromUrl = () => Object.fromEntries(fields.map((f) => [f.name, searchParams.get(f.name) ?? ""]));
  const [current, setCurrent] = useState<Record<string, string>>(fromUrl);
  const [editing, setEditing] = useState<string | null>(null);

  // URL changed from outside (back/forward, a link): show its filters,
  // but don't overwrite the search box while the user is typing in it.
  const urlKey = searchParams.toString();
  const [seenKey, setSeenKey] = useState(urlKey);
  if (urlKey !== seenKey) {
    setSeenKey(urlKey);
    const next = fromUrl();
    setCurrent((prev) => (editing ? { ...next, [editing]: prev[editing] } : next));
  }

  useEffect(
    () => () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      if (debounce.current) clearTimeout(debounce.current);
    },
    [],
  );

  const go = (next: Record<string, string>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v); // page resets to 1
    const q = qs.toString();
    if (holdTimer.current) clearTimeout(holdTimer.current);
    setHolding(true);
    holdTimer.current = setTimeout(() => setHolding(false), MIN_LOADING_MS);
    startTransition(() => router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false }));
  };

  const change = (name: string, value: string, delay = 0) => {
    const next = { ...current, [name]: value };
    setCurrent(next);
    if (debounce.current) clearTimeout(debounce.current);
    if (delay) debounce.current = setTimeout(() => go(next), delay);
    else go(next);
  };

  const { setLoading } = useContext(Loading);
  const loading = pending || holding;
  useEffect(() => setLoading(loading), [loading, setLoading]);
  const active = Object.values(current).some(Boolean);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (debounce.current) clearTimeout(debounce.current);
        go(current);
      }}
      className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-line bg-surface p-3"
    >
      {fields.map((f) =>
        f.kind === "search" ? (
          <label key={f.name} className="flex min-w-48 flex-1 flex-col gap-1 text-xs text-muted">
            {f.label}
            <input
              type="search"
              name={f.name}
              value={current[f.name] ?? ""}
              placeholder={f.placeholder}
              onChange={(e) => change(f.name, e.target.value, SEARCH_DEBOUNCE_MS)}
              onFocus={() => setEditing(f.name)}
              onBlur={() => setEditing(null)}
              className={inputClass}
            />
          </label>
        ) : (
          <label key={f.name} className="flex flex-col gap-1 text-xs text-muted">
            {f.label}
            <select name={f.name} value={current[f.name] ?? ""} onChange={(e) => change(f.name, e.target.value)} className={selectClass}>
              <option value="">All</option>
              {f.options.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        ),
      )}
      {active && (
        <button
          type="button"
          onClick={() => {
            if (debounce.current) clearTimeout(debounce.current);
            const cleared = Object.fromEntries(fields.map((f) => [f.name, ""]));
            setCurrent(cleared);
            go(cleared);
          }}
          className="px-2 py-1.5 text-sm text-muted hover:text-foreground"
        >
          Clear
        </button>
      )}
    </form>
  );
}

// Static stand-in shown while the filter bar itself loads (first visit only).
export function FilterBarSkeleton({ fields }: { fields: FilterField[] }) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border border-line bg-surface p-3">
      {fields.map((f) => (
        <label key={f.name} className={`flex flex-col gap-1 text-xs text-muted ${f.kind === "search" ? "min-w-48 flex-1" : ""}`}>
          {f.label}
          <span className={`${f.kind === "search" ? inputClass : selectClass} h-[34px] w-full min-w-24 animate-pulse`} />
        </label>
      ))}
    </div>
  );
}

function Spinner() {
  return <span className="inline-block size-3.5 animate-spin rounded-full border-2 border-accent border-t-transparent" aria-hidden />;
}

const inputClass =
  "rounded-md border border-line bg-background px-2.5 py-1.5 text-sm text-foreground outline-none focus:border-accent";
const selectClass =
  "max-w-56 rounded-md border border-line bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:border-accent";
