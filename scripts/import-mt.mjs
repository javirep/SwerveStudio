#!/usr/bin/env node
// Import a Master Tracker tab into Supabase.
// Columns are matched by HEADER NAME, not position, because people add/remove
// columns in the sheet. Rows are upserted, so re-running is safe.
//
// Usage:
//   npm run import:mt -- <licensors|series|titles> [--limit N] [--dry-run] [--from-file values.json]
// Import order matters: licensors -> series -> titles (series link to licensors by name).
// Needs in .env: SUPABASE_DB_URL, and (unless --from-file) MASTER_TRACKER_ID, GOOGLE_SHEETS_API_KEY

import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// ── Tab configs: sheet header -> [db column, type] ─────────────────────────
const TABLES = {
  licensors: {
    tab: "Licensors",
    table: "public.licensors",
    conflict: "name",
    required: ["Licensor"],
    map: {
      "Licensor": ["name", "text"],
      "Licensor ID": ["code", "text"],
    },
  },
  series: {
    tab: "Series",
    table: "public.series",
    conflict: "id",
    required: ["GUID", "Series Name"],
    map: {
      "GUID": ["id", "uuid"],
      "Series Name": ["name", "text"],
      "Licensor": ["licensor_name", "text"],
      "Sling ID": ["sling_id", "text"],
      "TMS ID": ["tms_id", "text"],
      "Synopsis": ["synopsis", "text"],
      "Short Synopsis (<110 Char)": ["short_synopsis", "text"],
      "Release Date YYYY-MM-DD": ["release_date", "date"],
      "Rating": ["rating", "text"],
      "Genre": ["genres", "list"],
      "Main Cast": ["main_cast", "text"],
      "Tags": ["tags", "list"],
      "Default Art Filename": ["default_art_filename", "text"],
      "Background Art Filename": ["background_art_filename", "text"],
      "Vertical Art Filename": ["vertical_art_filename", "text"],
      "Box Art Filename": ["box_art_filename", "text"],
      "Hero Art Filename": ["hero_art_filename", "text"],
      "Country": ["country", "text"],
    },
    // Link to licensors by exact name; stays null when the licensor isn't in the Licensors tab.
    extra: { licensor_id: (get) => {
      const n = get("Licensor");
      return n ? `(select id from public.licensors where name = ${q(n)})` : "null";
    } },
  },
  titles: {
    tab: "Titles",
    table: "public.titles",
    conflict: "id",
    required: ["Title GUID", "Title"],
    map: {
      "Title GUID": ["id", "uuid"],
      "Title": ["title", "text"],
      "Distributor": ["distributor", "text"],
      "Type": ["type", "text"],
      "Synopsis": ["synopsis", "text"],
      "Short Synopsis (< 110 Char)": ["short_synopsis", "text"],
      "Series Title": ["series_title", "text"],
      "Series GUID": ["series_id", "uuid"],
      "S#": ["season_number", "int"],
      "E#": ["episode_number", "int"],
      "P#": ["part_number", "int"],
      "Rating": ["rating", "text"],
      "Duration": ["duration_minutes", "numeric"],
      "Release Date YYYY-MM-DD": ["release_date", "date"],
      "Country of Origin": ["country_of_origin", "text"],
      "Genre": ["genres", "list"],
      "Tags": ["tags", "list"],
      "Main Cast": ["main_cast", "text"],
      "File Path Formula": ["file_path", "text"],
      "Asset Filename Formula": ["asset_filename", "text"],
      "Original Video Filename": ["original_video_filename", "text"],
      "Original Captions Filename": ["original_captions_filename", "text"],
      "Original Art Filename": ["original_art_filename", "text"],
      "Textless Art Filename": ["textless_art_filename", "text"],
      "Vertical Art Filename": ["vertical_art_filename", "text"],
      "Women": ["women", "bool"],
      "TMS ID": ["tms_id", "text"],
      "Ad Breaks Frames": ["ad_break_frames", "text"],
      "Sling ID": ["sling_id", "text"],
      "Sling Category": ["sling_category", "text"],
      "Analytics Category": ["analytics_category", "text"],
      "Deal ID": ["deal_id", "text"],
      "Old Title": ["old_title", "text"],
      "Old Asset Filename": ["old_asset_filename", "text"],
    },
  },
};

// ── Args / env ─────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const NAME = args[0];
const cfg = TABLES[NAME];
if (!cfg) { console.error(`Usage: import:mt -- <${Object.keys(TABLES).join("|")}> [--limit N] [--dry-run] [--from-file f.json]`); process.exit(1); }
const LIMIT = flag("--limit") ? Number(flag("--limit")) : Infinity;
const DRY_RUN = args.includes("--dry-run");
const FROM_FILE = flag("--from-file");

const { MASTER_TRACKER_ID, GOOGLE_SHEETS_API_KEY, SUPABASE_DB_URL } = process.env;
const needed = { ...(DRY_RUN ? {} : { SUPABASE_DB_URL }), ...(FROM_FILE ? {} : { MASTER_TRACKER_ID, GOOGLE_SHEETS_API_KEY }) };
for (const [k, v] of Object.entries(needed)) if (!v) { console.error(`Missing ${k} in .env`); process.exit(1); }

// ── SQL helpers ────────────────────────────────────────────────────────────
function q(s) { return `'${String(s).replace(/'/g, "''")}'`; }
function toSql(raw, type) {
  const v = (raw ?? "").trim();
  if (v === "" || v === "?") return type === "list" ? "'{}'::text[]" : type === "bool" ? "false" : "null";
  switch (type) {
    case "int": return /^-?\d+$/.test(v) ? v : "null";
    case "numeric": return /^-?\d+(\.\d+)?$/.test(v) ? v : "null";
    case "bool": return v.toUpperCase() === "TRUE" ? "true" : "false";
    case "date": return /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${q(v)}::date` : "null";
    case "uuid": return `${q(v)}::uuid`;
    case "list": {
      const items = v.split(",").map((x) => x.trim()).filter(Boolean);
      return items.length ? `array[${items.map(q).join(",")}]::text[]` : "'{}'::text[]";
    }
    default: return q(v);
  }
}

// ── Read the sheet ─────────────────────────────────────────────────────────
let body;
if (FROM_FILE) {
  body = JSON.parse(readFileSync(FROM_FILE, "utf8"));
} else {
  const url = new URL(`https://sheets.googleapis.com/v4/spreadsheets/${MASTER_TRACKER_ID}/values/${encodeURIComponent(cfg.tab)}`);
  url.searchParams.set("key", GOOGLE_SHEETS_API_KEY);
  const res = await fetch(url);
  body = await res.json();
  if (!res.ok) { console.error("Sheets API error:", body.error?.message); process.exit(1); }
}

const [header, ...rows] = body.values;
const missing = Object.keys(cfg.map).filter((h) => !header.includes(h));
if (missing.length) console.warn(`⚠️  Headers not found in ${cfg.tab} (left empty):`, missing.join(", "));

const getter = (r) => (h) => { const i = header.indexOf(h); return i >= 0 ? (r[i] ?? "").trim() : ""; };
const picked = rows.filter((r) => cfg.required.every((h) => getter(r)(h))).slice(0, LIMIT);

// ── Build the upsert ───────────────────────────────────────────────────────
const extra = cfg.extra ?? {};
const cols = [...Object.values(cfg.map).map(([c]) => c), ...Object.keys(extra)];
const values = picked.map((r) => {
  const get = getter(r);
  const v = Object.entries(cfg.map).map(([h, [, t]]) => toSql(get(h), t));
  for (const fn of Object.values(extra)) v.push(fn(get));
  return `(${v.join(", ")})`;
});
const updates = cols.filter((c) => c !== cfg.conflict && c !== "id").map((c) => `${c} = excluded.${c}`).join(",\n  ");
const sql = `insert into ${cfg.table} (${cols.join(", ")}) values\n${values.join(",\n")}\n` +
            `on conflict (${cfg.conflict}) do update set\n  ${updates};\n`;

const label = cfg.required[cfg.required.length - 1];
console.log(`Prepared ${picked.length} ${NAME} row(s):`);
for (const r of picked) console.log(`  - ${getter(r)(label) || getter(r)(cfg.required[0])}`);
if (!picked.length) process.exit(0);
if (DRY_RUN) { console.log("\n" + sql); process.exit(0); }

const dir = mkdtempSync(join(tmpdir(), "mt-import-"));
const file = join(dir, "import.sql");
writeFileSync(file, sql);
try {
  execFileSync("npx", ["supabase", "db", "query", `--remote=${SUPABASE_DB_URL}`, "-f", file, "--yes"], { stdio: ["ignore", "ignore", "inherit"] });
  console.log(`✅ Upserted into ${cfg.table}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
