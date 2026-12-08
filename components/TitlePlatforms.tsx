import { getCurrentUser, hasRole } from "@/lib/auth";
import { getTitlePlatforms, listPlatforms } from "@/lib/platforms";
import { PlatformRow } from "./PlatformRow";

// "Platforms" section on a title's page: status on every platform (editable by editors) and the change history.
// Reads the session and data, so render it inside <Suspense>.
export async function TitlePlatforms({ titleId }: { titleId: string }) {
  const [user, data, platforms] = await Promise.all([getCurrentUser(), getTitlePlatforms(titleId), listPlatforms()]);
  const editable = !!user && hasRole(user, "editor");
  const statuses = new Map(platforms.map((p) => [p.slug, p.statuses.map((s) => ({ code: s.code, label: s.label }))]));
  return (
    <PlatformsBox>
      <div className="space-y-1.5">
        <div className="hidden grid-cols-[8rem_12rem_1fr_7.5rem_7.5rem_auto] gap-2 px-1 text-xs text-muted lg:grid">
          <span>Platform</span><span>Status</span><span>Platform ID · notes</span><span>Live on</span><span>Removed on</span><span />
        </div>
        {data.platforms.map((p) => (
          <PlatformRow
            key={p.platform.slug}
            titleId={titleId}
            row={{
              slug: p.platform.slug, name: p.platform.name, status: p.status?.code ?? "", statusLabel: p.status?.label ?? null,
              platform_ref: p.platform_ref ?? "", live_on: p.live_on ?? "", removed_on: p.removed_on ?? "", notes: p.notes ?? "",
              updated: p.updated_at ? `${p.updated_at.slice(0, 10)} · ${p.updated_by ?? "?"} (${p.updated_source})` : null,
            }}
            statuses={statuses.get(p.platform.slug) ?? []}
            editable={editable}
          />
        ))}
        {data.history.length > 0 && (
          <details className="pt-2 text-xs">
            <summary className="cursor-pointer text-muted hover:text-foreground">History ({data.history.length})</summary>
            <ul className="mt-2 space-y-0.5">
              {data.history.map((h, i) => (
                <li key={i} className="text-muted">
                  <span className="tabular-nums">{h.changed_at.slice(0, 16).replace("T", " ")}</span> · <span className="text-foreground">{h.platform}</span>:{" "}
                  {h.from ?? "not tracked"} → <span className="text-foreground">{h.to ?? "not tracked"}</span> · {h.changed_by ?? "?"} ({h.source})
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </PlatformsBox>
  );
}

export function PlatformsBox({ children }: { children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
      <h2 className="mb-3 text-sm font-semibold">Platforms</h2>
      {children}
    </section>
  );
}
