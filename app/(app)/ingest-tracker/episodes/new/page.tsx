import type { Metadata } from "next";
import { Suspense } from "react";
import { NewEpisodeForm } from "@/components/ingest-tracker/Forms";
import { PageHeader } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { listChannels, listOperators } from "@/lib/ingest-tracker/store";

export const metadata: Metadata = { title: "New episode · Ingest Tracker" };

export default function NewEpisodePage() {
  return (
    <>
      <PageHeader title="New episode" back={{ href: "/ingest-tracker/episodes", label: "Episodes" }}
        subtitle="Episodes normally arrive from the channels' MRSS feeds on their own. Add one here to track it before it reaches the feed." />
      <Suspense fallback={<div className="h-96 max-w-3xl animate-pulse rounded-lg border border-line bg-surface" />}>
        <Form />
      </Suspense>
    </>
  );
}

async function Form() {
  await requireUser("editor");
  const [channels, operators] = await Promise.all([listChannels(), listOperators()]);
  return <NewEpisodeForm channels={channels.map((c) => ({ key: c.key, name: c.name }))} operators={operators.map((o) => ({ id: o.id, name: o.name }))} />;
}
