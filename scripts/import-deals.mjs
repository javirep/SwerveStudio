#!/usr/bin/env node
// One-time import of the "Deal Database" Google Sheet into public.deals (already run, 2026-12-04).
// Written for the first deals structure: later migrations dropped several columns and replaced
// deal_territories with deals.territories, so it no longer runs as-is. Kept for reference.
// Reads exports of the sheet (it is never written to):
//   <dir>/deals.csv      the Deals tab as CSV
//   <dir>/podcast.txt    the Podcast Deals tab, one row per line, cells separated by " | "
// Usage: node scripts/import-deals.mjs <dir> [--dry-run]
// Licensors are matched by name (see ALIASES); names with no licensor yet are created without a code.
// The sheet's old deal ids are not kept. Refuses to run if public.deals already has rows.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const [dir] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const DRY = process.argv.includes("--dry-run");
const { SUPABASE_DB_URL } = process.env;
if (!dir || !SUPABASE_DB_URL) {
  console.error("Usage: set -a && . ./.env && node scripts/import-deals.mjs <dir> [--dry-run]");
  process.exit(1);
}

// Sheet name -> existing licensor name, where they differ beyond case/punctuation or a "(company)" suffix.
const ALIASES = {
  "Hexagone MMA": "Hexagone",
  "Golden Boy Promotions": "Golden Boy",
  "Rights Booster - Strongman": "Rights Booster",
  "Rights Booster - Tyson": "Rights Booster",
  "BKB Bare Knuckle Boxing": "BKB Bare Knuckle",
  "Airtox Dominance FC": "Airtox",
  "Muay Thai For Life": "MTFL",
  "Triton": "Triton Fights",
  "Muay Thai League PTY LTD": "MTL",
  "Stihl Timbersports": "TimberSports",
  "Athletes Unlimited": "AU",
  "Lights Out XF": "LXF",
  "Peak Fighting": "Peak",
  "Women's Ultimate League Frisbee": "WUL",
  "Outside Interactive Inc": "Outside",
  "Icarus Sport": "Icarus Sports",
  "Red Bull Media House GmBH": "Red Bull Media House",
  "Invicta": "Invicta FC",
  "Locked On Podcast": "Locked On Podcast Network",
  "1 Fall Wrestling": "One Fall Wrestling",
  "GLORY Kickboxing": "Glory",
  "The Bulwark (Center Enterprises)": "Bulwark",
  "MeidasTouch (Meidas Media Network)": "Meidas Touch Network",
};
// Names for licensors that don't exist yet, where the sheet's spelling needs tidying.
const NEW_NAMES = {
  "ATHLETIC SPORTS GROUP BV,": "Athletic Sports Group BV",
  "Poker Go": "PokerGO",
};

// ── helpers ─────────────────────────────────────────────────────────────────
function parseCsv(t) {
  const rows = []; let row = [], f = "", inQ = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inQ) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else inQ = false; } else f += c; }
    else if (c === '"') inQ = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const norm = (s) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
const txt = (v) => (v ? q(v) : "null");
function date(v, problems, label) {
  if (!v) return "null";
  // M/D/YYYY, M/D/YY (20YY) or YYYY-MM-DD
  const us = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const [y, mo, da] = us ? [us[3].length === 2 ? 2000 + +us[3] : +us[3], +us[1], +us[2]] : iso ? [+iso[1], +iso[2], +iso[3]] : [];
  const d = y && new Date(Date.UTC(y, mo - 1, da));
  if (!d || d.getUTCMonth() !== mo - 1) { problems.push(`${label}: bad date "${v}"`); return "null"; }
  return `'${d.toISOString().slice(0, 10)}'::date`;
}
const bool = (v) => (/^(true|yes)$/i.test(v) ? "true" : "false");
const money = (v) => (v ? v.replace(/[$,\s]/g, "") : "null");
const pct = (v) => (v ? v.replace("%", "") : "null");
const PAYMENT_TERMS = { "2 payments": "Two payments", "two payments": "Two payments", "no fee - only split": "No fee - only split" };
const paymentTerms = (v) => PAYMENT_TERMS[v.toLowerCase()] ?? v;
const ISO = { UK: "GB" };

function runSupabase(cliArgs) {
  try {
    return execFileSync("npx", ["supabase", ...cliArgs], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    const msg = String(e.stdout ?? "").match(/"message":"((?:[^"\\]|\\.)*)"/)?.[1] ?? "unknown error";
    throw new Error(`supabase ${cliArgs[0]} ${cliArgs[1] ?? ""} failed: ${msg.replace(/postgres(ql)?:\/\/\S+/g, "<db-url>")}`);
  }
}
const dbRows = (sql) => JSON.parse(runSupabase(["db", "query", `--remote=${SUPABASE_DB_URL}`, "--read-only", sql])).rows;

// ── read the sheet exports ──────────────────────────────────────────────────
const H = ["id", "licensor_ref", "vendor", "contract", "amendments", "invoice", "status", "titles", "signed", "amended",
  "start", "end", "territories", "deal_type", "cogs", "branded", "unbranded", "third_party", "terrestrial",
  "quarter", "payment_terms", "mg_fee", "contact", "for_terrestrial", "notes"];
const toObj = (category) => (r) => Object.fromEntries([["category", category], ...H.map((h, i) => [h, (r[i] ?? "").trim()])]);
const content = parseCsv(fs.readFileSync(path.join(dir, "deals.csv"), "utf8")).slice(1).map(toObj("content"));
const podcast = fs.readFileSync(path.join(dir, "podcast.txt"), "utf8").trim().split("\n")
  .map((l) => l.split(" | ")).map(toObj("podcast"));
// Rows with no vendor and no contract are the sheet's empty checkbox rows.
const deals = [...content, ...podcast].filter((d) => d.vendor || d.contract);

// Advances tab (one row in the sheet), keyed by the sheet's deal id.
const ADVANCES = [{ dealRef: "0004-01-23", paidOn: "7/26/2025", amount: "2000.00" }];

// ── licensors ───────────────────────────────────────────────────────────────
const licensors = dbRows("select name from public.licensors");
const byNorm = new Map(licensors.map((l) => [norm(l.name), l.name]));
function licensorFor(vendor) {
  const alias = ALIASES[vendor];
  if (alias) return { name: alias, isNew: false };
  const base = vendor.replace(/\s*\(.*\)\s*$/, "");
  const hit = byNorm.get(norm(vendor)) ?? byNorm.get(norm(base));
  if (hit) return { name: hit, isNew: false };
  return { name: NEW_NAMES[vendor] ?? base, isNew: true };
}

// ── build SQL ───────────────────────────────────────────────────────────────
const problems = [];
const newLicensors = new Set();
const stmts = [];
for (const d of deals) {
  const label = `${d.id} ${d.vendor}`;
  const lic = licensorFor(d.vendor);
  if (lic.isNew) newLicensors.add(lic.name);
  const terr = d.territories.split(",").map((t) => t.trim().toUpperCase()).filter(Boolean);
  const countries = terr.filter((t) => t !== "WW").map((t) => ISO[t] ?? t);
  if (d.quarter && !/^Q[1-4] \d{4}$/.test(d.quarter)) problems.push(`${label}: bad quarter "${d.quarter}"`);
  const start = date(d.start, problems, label), end = date(d.end, problems, label);
  if (d.start && d.end && start > end) problems.push(`${label}: end ${d.end} is before start ${d.start}`);

  stmts.push(`
  insert into public.deals (licensor_id, counterparty, category, status, titles, contract_url, amendments, invoice_url,
    amended, date_signed, start_date, end_date, worldwide, deal_type, cogs_allowance_pct, branded_rights, unbranded_rights,
    third_party_linear_rights, terrestrial_rights, for_terrestrial, quarter_applied, payment_terms, mg_fee_amount, contact, notes)
  values ((select id from public.licensors where name = ${q(lic.name)}), ${txt(d.vendor)}, ${q(d.category)}, ${txt(d.status)},
    ${txt(d.titles)}, ${txt(d.contract)}, ${txt(d.amendments)}, ${txt(d.invoice)}, ${bool(d.amended)},
    ${date(d.signed, problems, label)}, ${start}, ${end}, ${terr.includes("WW")}, ${txt(d.deal_type)}, ${pct(d.cogs)},
    ${bool(d.branded)}, ${bool(d.unbranded)}, ${bool(d.third_party)}, ${bool(d.terrestrial)}, ${bool(d.for_terrestrial)},
    ${txt(d.quarter)}, ${txt(paymentTerms(d.payment_terms))}, ${money(d.mg_fee)}, ${txt(d.contact)}, ${txt(d.notes)})
  returning id into v_id;`);
  if (countries.length)
    stmts.push(`  insert into public.deal_territories (deal_id, country_code) values ${[...new Set(countries)].map((c) => `(v_id, ${q(c)})`).join(", ")};`);
  for (const a of ADVANCES.filter((a) => a.dealRef === d.id))
    stmts.push(`  insert into public.deal_advances (deal_id, paid_on, amount) values (v_id, ${date(a.paidOn, problems, label)}, ${a.amount});`);
}
const missingAdvances = ADVANCES.filter((a) => !deals.some((d) => d.id === a.dealRef));
for (const a of missingAdvances) problems.push(`advance for ${a.dealRef}: no such deal`);

const sql = `do $import$
declare v_id uuid;
begin
  if exists (select 1 from public.deals) then
    raise exception 'public.deals already has rows; this import only runs once';
  end if;
  insert into public.licensors (name) values ${[...newLicensors].map((n) => `(${q(n)})`).join(", ")}
    on conflict (name) do nothing;
${stmts.join("\n")}
end
$import$;`;

console.log(`Deals: ${deals.length} (${content.filter((d) => d.vendor || d.contract).length} content, ${podcast.length} podcast)`);
console.log(`New licensors (${newLicensors.size}): ${[...newLicensors].join(", ")}`);
if (problems.length) {
  console.log(`\nProblems (${problems.length}):\n  ${problems.join("\n  ")}`);
  process.exitCode = 1;
} else if (DRY) {
  console.log("\nDry run: nothing written.");
} else {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "deals-")), "import.sql");
  fs.writeFileSync(file, sql);
  runSupabase(["db", "query", `--remote=${SUPABASE_DB_URL}`, "-f", file, "--yes"]);
  console.log("\n✅ Imported.");
}
