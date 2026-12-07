import Link from "next/link";
import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, back, action }: {
  title: string; subtitle?: ReactNode; back?: { href: string; label: string }; action?: ReactNode;
}) {
  return (
    <div className="mb-6">
      {back && (
        <Link href={back.href} className="text-sm text-muted hover:text-foreground">
          ← {back.label}
        </Link>
      )}
      <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {action}
      </div>
      {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
    </div>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "warn" }) {
  const tones = {
    neutral: "bg-subtle text-foreground/80",
    accent: "bg-accent/15 text-accent",
    warn: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  };
  return <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-line px-4 py-10 text-center text-sm text-muted">{children}</div>;
}

export function Dash() {
  return <span className="text-muted">—</span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || children === "" || (Array.isArray(children) && children.length === 0);
  return (
    <div className="py-2.5 sm:grid sm:grid-cols-3 sm:gap-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm break-words sm:col-span-2 sm:mt-0">{empty ? <Dash /> : children}</dd>
    </div>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      <dl className="divide-y divide-line">{children}</dl>
    </section>
  );
}

export function TableSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <div className="animate-pulse space-y-2" aria-label="Loading">
      <div className="h-9 rounded bg-subtle" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-8 rounded bg-subtle/60" />
      ))}
    </div>
  );
}

export function seasonEpisode(s: number | null, e: number | null) {
  if (s == null && e == null) return null;
  return `S${String(s ?? 0).padStart(2, "0")}E${String(e ?? 0).padStart(2, "0")}`;
}

// 99.18 -> "1h 39m", 45 -> "45m"
export function fmtDuration(minutes: number | null) {
  if (minutes == null) return null;
  const total = Math.round(Number(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

export function fmtNumber(n: number) {
  return n.toLocaleString("en-US");
}
