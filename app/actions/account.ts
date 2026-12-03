"use server";

import { createClient } from "@supabase/supabase-js";
import { getCurrentUser } from "@/lib/auth";
import { authClient } from "@/lib/supabase-server";

export type PasswordState = { error?: string; ok?: boolean };

const MIN_LENGTH = 12;

export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Your session has expired. Sign in again." };

  const current = String(formData.get("current") ?? "");
  const next = String(formData.get("new") ?? "");
  const confirm = String(formData.get("confirm") ?? "");

  if (!current || !next || !confirm) return { error: "Fill in all three fields." };
  if (next.length < MIN_LENGTH) return { error: `The new password must be at least ${MIN_LENGTH} characters.` };
  if (next !== confirm) return { error: "The new passwords don't match." };
  if (next === current) return { error: "The new password must be different from the current one." };

  // Check the current password with a throwaway client, so the browser's session cookies aren't touched.
  const check = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: wrong } = await check.auth.signInWithPassword({ email: user.email, password: current });
  if (wrong) return { error: "Your current password is incorrect." };
  await check.auth.signOut({ scope: "local" });

  const supabase = await authClient();
  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: error.message };

  // Sign out every other device; this one stays signed in.
  await supabase.auth.signOut({ scope: "others" });
  return { ok: true };
}
