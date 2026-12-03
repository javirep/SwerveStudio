#!/usr/bin/env node
// Create a Swerve Studio user (sign-up in the app is closed).
//   npm run users:create
//   npm run users:create -- --email someone@swerve.tv --name "Some One" --role editor
// Asks for anything not given, and always for the password (typed hidden, never printed).
// Needs SUPABASE_URL and SUPABASE_SECRET_KEY in .env.

import { createClient } from "@supabase/supabase-js";
import readline from "node:readline";

const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SECRET_KEY in .env");
  process.exit(1);
}

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
const ask = (q) => new Promise((resolve) => rl.question(q, (a) => resolve(a.trim())));
function askHidden(q) {
  return new Promise((resolve) => {
    const write = rl._writeToOutput.bind(rl);
    rl._writeToOutput = (s) => write(s.startsWith(q) ? s : "*".repeat(s.length ? 1 : 0));
    rl.question(q, (a) => {
      rl._writeToOutput = write;
      process.stdout.write("\n");
      resolve(a);
    });
  });
}

const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };

const email = (arg("email") ?? (await ask("Email (@swerve.tv): "))).trim().toLowerCase();
if (!/^[^@\s]+@swerve\.tv$/.test(email)) { console.error("Must be an @swerve.tv email."); process.exit(1); }
const fullName = arg("name") ?? (await ask("Full name: "));
const role = (arg("role") ?? ((await ask("Role [viewer/editor/admin] (viewer): ")) || "viewer")).toLowerCase();
if (arg("email")) console.log(`Creating ${email} (${fullName || "no name"}) as ${role}.`);
if (!["viewer", "editor", "admin"].includes(role)) { console.error("Role must be viewer, editor or admin."); process.exit(1); }
const password = await askHidden("Password (12+ characters): ");
if (password.length < 12) { console.error("Password must be at least 12 characters."); process.exit(1); }
const again = await askHidden("Repeat password: ");
rl.close();
if (again !== password) { console.error("Passwords don't match."); process.exit(1); }

const admin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const { data, error } = await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true, // admin-created: no confirmation email needed
  user_metadata: { full_name: fullName || null },
});
if (error) { console.error("Could not create the user:", error.message); process.exit(1); }

// The database trigger already added the public.users row (as viewer); set the role.
const { error: roleError } = await admin.from("users").update({ role, full_name: fullName || null }).eq("id", data.user.id);
if (roleError) { console.error("User created, but setting the role failed:", roleError.message); process.exit(1); }

console.log(`✅ Created ${email} as ${role}. They can sign in at /login.`);
