import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { PasswordForm } from "@/components/PasswordForm";
import { Field, PageHeader, Section } from "@/components/ui";

export const metadata: Metadata = { title: "Your account" };

export default function AccountPage() {
  return (
    <div className="max-w-xl">
      <PageHeader title="Your account" />
      <div className="space-y-4">
        <Suspense fallback={<div className="h-32 animate-pulse rounded-lg bg-subtle" />}>
          <AccountDetails />
        </Suspense>
        <section className="rounded-lg border border-line bg-surface p-4 sm:p-5">
          <h2 className="mb-4 text-sm font-semibold">Change password</h2>
          <PasswordForm />
        </section>
      </div>
    </div>
  );
}

async function AccountDetails() {
  const user = await requireUser();
  return (
    <Section title="Details">
      <Field label="Name">{user.fullName}</Field>
      <Field label="Email">{user.email}</Field>
      <Field label="Role"><span className="capitalize">{user.role}</span></Field>
    </Section>
  );
}
