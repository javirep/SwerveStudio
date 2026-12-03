import type { Metadata } from "next";
import { Suspense } from "react";
import { getCurrentUser, hasRole } from "@/lib/auth";
import { listUsers } from "@/lib/queries";
import { Badge, Dash, Empty, PageHeader, TableSkeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Users" };

export default function UsersPage() {
  return (
    <>
      <PageHeader title="Users" subtitle="People who can sign in to Swerve Studio." />
      <Suspense fallback={<TableSkeleton rows={4} />}>
        <UsersTable />
      </Suspense>
    </>
  );
}

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : null);

async function UsersTable() {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, "admin")) return <Empty>Only admins can see the user list.</Empty>;
  const users = await listUsers();
  if (!users.length) return <Empty>No users yet.</Empty>;
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Email</th>
            <th className="px-3 py-2 font-medium">Role</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Last sign-in</th>
            <th className="px-3 py-2 font-medium">Added</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {users.map((u) => (
            <tr key={u.id}>
              <td className="px-3 py-2 font-medium">
                {u.full_name ?? <Dash />} {u.id === me.id && <span className="text-xs text-muted">(you)</span>}
              </td>
              <td className="px-3 py-2">{u.email}</td>
              <td className="px-3 py-2">
                <Badge tone={u.role === "admin" ? "accent" : "neutral"}>
                  <span className="capitalize">{u.role}</span>
                </Badge>
              </td>
              <td className="px-3 py-2">{u.is_active ? "Active" : <Badge tone="warn">Deactivated</Badge>}</td>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">{fmt(u.last_sign_in_at) ?? <span className="text-muted">Never</span>}</td>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">{fmt(u.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
