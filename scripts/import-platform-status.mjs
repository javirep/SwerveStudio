#!/usr/bin/env node
// Import each title's platform status from the Master Tracker's Titles tab (Roku, Sling, Fubo, Pluto, Xumo,
// Amazon, Vizio, FSN, RSC, In Frequency columns) into public.title_platforms. The sheet is only read.
//
// - Columns are matched by header (platforms.mt_column). Empty cells are skipped (not tracked).
// - Values are matched to the platform's statuses by label, ignoring case. "TRUE"/"FALSE" (In Frequency) map to
//   In Frequency / Not in Frequency. Other values become new statuses at the end of that platform's list (reported).
// - Re-running is safe: a status changed since in the app or API is never overwritten, only earlier imports.
// - Titles not in the database (or deleted rows in the sheet) are skipped and counted.
//
// Usage:
//   set -a && . ./.env && node scripts/import-platform-status.mjs [--dry-run] [--from-file Titles.json|Titles.csv]
// Needs SUPABASE_DB_URL, and (unless --from-file) GOOGLE_SHEETS_API_KEY. The sheet id is in scripts/master-tracker.mjs.
// --from-file: the Sheets API JSON ({"values": [...]}) or a CSV export of the Titles tab.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MASTER_TRACKER_ID } from "./master-tracker.mjs";

const args = process.argv.slice(2);
const DRY = args.includes("--dry-run");
const file = args[args.indexOf("--from-file") + 1] && args.includes("--from-file") ? args[args.indexOf("--from-file") + 1] : null;
const { SUPABASE_DB_URL, GOOGLE_SHEETS_API_KEY } = process.env;
if (!SUPABASE_DB_URL || (!file && !GOOGLE_SHEETS_API_KEY)) {
  console.error("Needs SUPABASE_DB_URL and GOOGLE_SHEETS_API_KEY (or --from-file). See the header of this file.");
  process.exit(1);
}

// ── helpers ─────────────────────────────────────────────────────────────────
function runSupabase(cliArgs) {
  try {
    return execFileSync("npx", ["supabase", ...cliArgs], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 1 << 28 });
  } catch (e) {
    const msg = String(e.stdout ?? "").match(/"message":"((?:[^"\\]|\\.)*)"/)?.[1] ?? String(e.stderr ?? "unknown error").slice(0, 400);
    throw new Error(`supabase ${cliArgs.slice(0, 2).join(" ")} failed: ${msg.replace(/postgres(ql)?:\/\/\S+/g, "<db-url>")}`);
  }
}
const query = (sql) => JSON.parse(runSupabase(["db", "query", `--remote=${SUPABASE_DB_URL}`, "--read-only", sql])).rows;
const runFile = (sql) => {
  const dir = mkdtempSync(join(tmpdir(), "platform-status-"));
  try {
    writeFileSync(join(dir, "import.sql"), sql);
    runSupabase(["db", "query", `--remote=${SUPABASE_DB_URL}`, "-f", join(dir, "import.sql"), "--yes"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
const q = (s) => (s == null ? "null" : `'${String(s).replace(/'/g, "''")}'`);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || "status";

function parseCsv(t) {
  const rows = []; let row = [], f = "", inQ = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inQ) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else inQ = false; } else f += c; }
    else if (c === '"') inQ = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f.replace(/\r$/, "")); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

async function readTitlesTab() {
  if (file) {
    const text = readFileSync(file, "utf8");
    return file.endsWith(".json") ? JSON.parse(text).values : parseCsv(text);
  }
  const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${MASTER_TRACKER_ID}/values/${encodeURIComponent("Titles")}`);
  url.searchParams.set("key", GOOGLE_SHEETS_API_KEY);
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) { console.error("Sheets API error:", body.error?.message?.replace(/AIza\S+/g, "<key>")); process.exit(1); }
  return body.values;
}

// ── read ────────────────────────────────────────────────────────────────────
const values = await readTitlesTab();
const header = values[0].map((h) => String(h).trim());
const guidCol = header.indexOf("Title GUID");
if (guidCol < 0) { console.error('No "Title GUID" column in the Titles tab.'); process.exit(1); }

const platforms = query("select id, name, mt_column from public.platforms where mt_column is not null order by position");
const statuses = query("select id, platform_id, code, label, position from public.platform_statuses");
const titleIds = new Set(query("select id from public.titles").map((r) => r.id));

const newStatuses = []; // { platform, code, label, position }
const rows = [];        // { title_id, platform, label }
const report = {};
let unknownTitles = 0;

for (const p of platforms) {
  const col = header.indexOf(p.mt_column);
  if (col < 0) { console.log(`- ${p.name}: no "${p.mt_column}" column in the sheet, skipped`); continue; }
  const mine = statuses.filter((s) => s.platform_id === p.id);
  const byLabel = new Map(mine.map((s) => [s.label.toLowerCase(), s.label]));
  let next = Math.max(0, ...mine.map((s) => s.position)) + 1;
  const counts = (report[p.name] = {});
  for (const r of values.slice(1)) {
    const guid = String(r[guidCol] ?? "").trim().toLowerCase();
    let v = String(r[col] ?? "").trim();
    if (!guid || !v) continue;
    if (!titleIds.has(guid)) { unknownTitles++; continue; }
    if (p.mt_column === "In Frequency") v = /^(true|yes|x)$/i.test(v) ? "In Frequency" : /^(false|no)$/i.test(v) ? "Not in Frequency" : v;
    let label = byLabel.get(v.toLowerCase());
    if (!label) {
      label = v;
      byLabel.set(v.toLowerCase(), v);
      newStatuses.push({ platform: p, code: slug(v), label: v, position: next++ });
    }
    rows.push({ title_id: guid, platform: p, label });
    counts[label] = (counts[label] ?? 0) + 1;
  }
}

// ── report ──────────────────────────────────────────────────────────────────
for (const [name, counts] of Object.entries(report))
  console.log(`- ${name}: ${Object.entries(counts).map(([k, n]) => `${k} ${n}`).join(", ") || "nothing"}`);
if (newStatuses.length) console.log(`New statuses (added at the end of each list): ${newStatuses.map((s) => `${s.platform.name} "${s.label}"`).join(", ")}`);
if (unknownTitles) console.log(`Skipped ${unknownTitles} cells of titles that aren't in the database.`);
console.log(`${rows.length} title/platform statuses to import.`);
if (DRY) { console.log("Dry run: nothing written."); process.exit(0); }
if (!rows.length) process.exit(0);

// ── write ───────────────────────────────────────────────────────────────────
// One statement (the CLI runs a single statement per call), so everything is one transaction.
const sql = `do $import$
begin
${newStatuses.map((s) => `  insert into public.platform_statuses (platform_id, code, label, position) values (${q(s.platform.id)}, ${q(s.code)}, ${q(s.label)}, ${s.position}) on conflict do nothing;`).join("\n")}
  insert into public.title_platforms (title_id, platform_id, status_id, updated_by, updated_source)
  select i.title_id::uuid, i.platform_id::uuid, s.id, 'import', 'import'
  from (values ${rows.map((r) => `(${q(r.title_id)}, ${q(r.platform.id)}, ${q(r.label)})`).join(", ")}) as i (title_id, platform_id, label)
  join public.platform_statuses s on s.platform_id = i.platform_id::uuid and lower(s.label) = lower(i.label)
  on conflict (title_id, platform_id) do update
    set status_id = excluded.status_id, updated_by = 'import', updated_source = 'import'
    where public.title_platforms.updated_source = 'import' and public.title_platforms.status_id is distinct from excluded.status_id;
end
$import$;`;
runFile(sql);
console.log("✅ Imported.");
