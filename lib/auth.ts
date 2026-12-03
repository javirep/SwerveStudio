import "server-only";
import { io } from "next/cache";
import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "./db";
import { authClient } from "./supabase-server";

export type Role = "admin" | "editor" | "viewer";
export type CurrentUser = { id: string; email: string; fullName: string | null; role: Role };

const RANK: Record<Role, number> = { viewer: 1, editor: 2, admin: 3 };

// The signed-in, active Swerve Studio user, or null. Verified on the server:
// the session token is checked by Supabase, then the user must exist in public.users and be active.
// cache(): read once per request, however many components ask.
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // The session check compares token expiry with the current time (Date.now()),
  // so it must run at request time, never while prerendering.
  await io();
  const supabase = await authClient();
  const { data, error } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (error || !id) return null;

  const { data: row } = await db()
    .from("users")
    .select("id, email, full_name, role, is_active")
    .eq("id", id)
    .maybeSingle();
  if (!row || !row.is_active) return null;
  return { id: row.id, email: row.email, fullName: row.full_name, role: row.role as Role };
});

// Use before reading any data. Sends signed-out (or deactivated) users to the login page.
export async function requireUser(minRole: Role = "viewer"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (RANK[user.role] < RANK[minRole]) throw new Error(`This needs the ${minRole} role.`);
  return user;
}

export const hasRole = (user: CurrentUser, role: Role) => RANK[user.role] >= RANK[role];
