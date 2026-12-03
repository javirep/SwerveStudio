"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { authClient } from "@/lib/supabase-server";

export type SignInState = { error?: string; email?: string };

// Only same-site paths, never "//other-site.com" or full URLs.
function safeNext(next: FormDataEntryValue | null): string {
  const s = typeof next === "string" ? next : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/login") ? s : "/";
}

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "Enter your email and password.", email };
  if (!email.endsWith("@swerve.tv")) return { error: "Use your @swerve.tv email.", email };

  const supabase = await authClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    // Same message for unknown email and wrong password.
    return { error: "Email or password is incorrect.", email };
  }

  const { data: row } = await db().from("users").select("is_active").eq("id", data.user.id).maybeSingle();
  if (!row?.is_active) {
    await supabase.auth.signOut();
    return { error: "This account doesn't have access to Swerve Studio. Ask an admin.", email };
  }

  redirect(safeNext(formData.get("next")));
}

export async function signOut() {
  const supabase = await authClient();
  await supabase.auth.signOut();
  redirect("/login");
}
