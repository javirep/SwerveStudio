import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EpisodeForm } from "@/components/ingest-tracker/Forms";
import { ChannelTag, StatusBadge, WatchBadge, adBreakCount, when } from "@/components/ingest-tracker/bits";
import { FailureAction } from "@/components/ingest-tracker/Forms";
import { Field, PageHeader, Section } from "@/components/ui";
import { hasRole, requireUser } from "@/lib/auth";
import { episodeCode, failureCode, frequencyLinks, parseEpisodeRef } from "@/lib/ingest-tracker/shared";
import { getEpisode, listChannels, listFailures, listOperators, recentActivity, studioTitleFor } from "@/lib/ingest-tracker/store";

export const metadata: Metadata = { title: "Episode · Ingest Tracker" };

export default function EpisodePage({ params }: PageProps<"/ingest-tracker/episodes/[ref]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg border border-line bg-surface" />}>
      <Episode params={params} />
    </Suspense>
  );
}

async function Episode({ params }: { params: Promise<{ ref: string }> }) {
  const user = await requireUser();
  const { ref } = await params;
  if (!parseEpisodeRef(ref)) notFound();
  const e = await getEpisode(ref);
  if (!e) notFound();
  const [channels, operators, failures, activity, title] = await Promise.all([
    listChannels(), listOperators(), listFailures({ episodeId: e.id }), recentActivity({ episodeId: e.id, limit: 50 }), studioTitleFor(e.guid),
  ]);
  const channel = channels.find((c) => c.key === e.channel_key);
  const links = frequencyLinks(e);
  const ads = adBreakCount(e);
  const editable = hasRole(user, "editor");

  return (
    <>
      <PageHeader
        title={e.title}
        back={{ href: "/ingest-tracker/episodes", label: "Episodes" }}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs">{episodeCode(e.id)}</span>
            <StatusBadge status={e.status} />
            <ChannelTag channel={channel} />
            {e.series && <span>{e.series}{e.season || e.episode ? ` · S${e.season ?? "?"} E${e.episode ?? "?"}` : ""}</span>}
            <WatchBadge state={e.watch_state} />
          </span>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          {editable ? (
            <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
              <h2 className="mb-3 text-sm font-semibold">Workflow</h2>
              <EpisodeForm
                e={{ id: e.id, status: e.status, priority: e.priority, task_type: e.task_type, assignee_id: e.assignee_id, due_date: e.due_date,
                  program_created: e.program_created, program_id: e.program_id, updated_in_mt: e.updated_in_mt, requestor: e.requestor,
                  notes: e.notes, operator_notes: e.operator_notes, tags: e.tags, frequency_video_id: e.frequency_video_id }}
                operators={operators.map((o) => ({ id: o.id, name: o.name }))}
              />
              {e.auto_completed_at && <p className="mt-3 text-xs text-muted">Closed automatically {when(e.auto_completed_at)}: {e.auto_reason}.</p>}
            </section>
          ) : (
            <Section title="Workflow">
              <Field label="Task">{e.status === "Done" ? null : e.task_type}</Field>
              <Field label="Assignee">{operators.find((o) => o.id === e.assignee_id)?.name}</Field>
              <Field label="Priority">{e.priority}</Field>
              <Field label="Notes">{e.notes}</Field>
            </Section>
          )}

          <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
            <h2 className="mb-2 text-sm font-semibold">Failures</h2>
            {failures.length ? (
              <ul className="divide-y divide-line">
                {failures.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
                    <div className="min-w-0">
                      <div><span className="font-mono text-xs text-muted">{failureCode(f.id)}</span> <span className="font-medium">{f.stage || "—"}</span> {f.status === "resolved" && <span className="text-xs text-emerald-600">resolved</span>}</div>
                      <div className="break-words text-muted">{f.message}</div>
                      <div className="text-xs text-muted">{f.occurrences}× · last {when(f.last_seen_at)}</div>
                    </div>
                    {editable && <FailureAction id={f.id} status={f.status} />}
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">None reported.</p>}
          </section>

          <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
            <h2 className="mb-2 text-sm font-semibold">Activity</h2>
            {activity.length ? (
              <ul className="space-y-1.5 text-sm">
                {activity.map((a) => (
                  <li key={a.id}><span className="text-xs text-muted">{when(a.at)} · {a.actor}</span> <span className="font-medium">{a.action}</span>{a.details ? <span className="text-muted"> — {a.details}</span> : null}</li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted">No changes recorded.</p>}
          </section>
        </div>

        <div className="space-y-4">
          {/* eslint-disable-next-line @next/next/no-img-element -- Frequency's own small, already-sized thumbnails */}
          {e.frequency_image_url && <img src={e.frequency_image_url} alt="" className="w-full rounded-lg border border-line" />}
          <Section title="Pipeline facts">
            <Field label="Title">{title ? <Link href={`/titles-tracker/${title.archived ? "archived" : "titles"}/${title.id}`} className="hover:text-accent">{title.archived ? "Archived title" : "Open the title"} →</Link> : "Not in the Titles Tracker"}</Field>
            <Field label="Ad breaks">{ads ? `${ads}${e.cuepoints.length ? ` (feed: ${e.cuepoints.length})` : ""}` : "None yet"}</Field>
            <Field label="Frequency">{e.frequency_status ? <span>{e.frequency_status}{e.frequency_programs ? ` · ${e.frequency_programs} program${e.frequency_programs === 1 ? "" : "s"}` : ""}</span> : null}</Field>
            <Field label="In Frequency">
              {links.video ? <a href={links.video} target="_blank" rel="noreferrer" className="hover:text-accent">Video {e.frequency_video_id} ↗</a>
                : links.search ? <a href={links.search} target="_blank" rel="noreferrer" className="hover:text-accent">Search by GUID ↗</a> : null}
            </Field>
            <Field label="Checked">{e.frequency_checked_at ? when(e.frequency_checked_at) : null}</Field>
            <Field label="Duration">{e.duration_min ? `${e.duration_min} min` : null}</Field>
            <Field label="Ingested">{when(e.ingested_at)}</Field>
            <Field label="First seen in feed">{e.first_seen_at ? when(e.first_seen_at) : null}</Field>
            <Field label="Media link expires">{e.media_expires_at ? when(e.media_expires_at) : null}</Field>
            <Field label="YouTube">{e.youtube_url && <a href={e.youtube_url} target="_blank" rel="noreferrer" className="hover:text-accent">Watch ↗</a>}</Field>
            <Field label="Asset">{e.asset_name && <code className="text-xs break-all">{e.asset_name}</code>}</Field>
            <Field label="GUID">{e.guid && <span className="font-mono text-xs break-all">{e.guid}</span>}</Field>
            <Field label="Source">{e.source}</Field>
          </Section>
          {e.description && <Section title="Feed description"><p className="py-2 text-sm whitespace-pre-line text-muted">{e.description}</p></Section>}
        </div>
      </div>
    </>
  );
}
