// Reading the Ingest page's .xlsx upload (sheets Licensors, Series, Titles) into form values, with the problems found,
// and writing the blank template. Runs in the browser. Columns are matched by the Master Tracker's headers, the form's
// labels or the API's field names, ignoring case, spaces and "(...)" notes. Values that don't fit are kept as they are
// and reported, so the form can show them highlighted.

import type { WorkBook } from "xlsx";

export type Kind = "licensors" | "series" | "titles";
export type RowValues = Record<string, string | string[]>;
export type SheetRow = { row: number; values: RowValues; errors: Record<string, string> };
export type ParsedSheet = Record<Kind, SheetRow[]> & { warnings: string[] };

export type SheetContext = {
  licensors: { id: string; name: string; code: string | null }[];
  series: { id: string; name: string }[];
  channels: { id: string; name: string; frequency_channel_id?: number }[];
  countries: { code: string; name: string }[];
  genres: string[];
};

export const TITLE_TYPES = ["Movie", "Series", "Event", "Live Event"];
export const SLING_CATEGORIES = ["MMA", "Bare Knuckle", "Boxing", "Movies / Documentries", "Pub Sports", "Other Sports", "Podcasts"];
export const RATING_VALUES = ["G", "PG", "PG13", "TV-G", "TV-PG", "TV-14"];
const TIMECODE = /^\d{2}:[0-5]\d:[0-5]\d;[0-2]\d$/;

// Template columns, in order, then extra header spellings accepted on upload.
const COLUMNS: Record<Kind, { field: string; header: string; aliases?: string[] }[]> = {
  licensors: [
    { field: "name", header: "Licensor", aliases: ["name", "licensor name"] },
    { field: "code", header: "Code", aliases: ["licensor id", "licensor code"] },
    { field: "primary_channel_id", header: "Primary Channel", aliases: ["primary_channel", "channel"] },
  ],
  series: [
    { field: "name", header: "Series", aliases: ["name", "series name"] },
    { field: "licensor_id", header: "Licensor", aliases: ["licensor", "distributor"] },
    { field: "release_date", header: "Release Date YYYY-MM-DD", aliases: ["release date"] },
    { field: "synopsis", header: "Synopsis" },
    { field: "short_synopsis", header: "Short Synopsis (<110 Char)", aliases: ["short synopsis"] },
    { field: "main_cast", header: "Main Cast" },
    { field: "tags", header: "Tags" },
    { field: "rating", header: "Rating" },
    { field: "country", header: "Country" },
    { field: "genres", header: "Genres", aliases: ["genre", "roku genres"] },
    { field: "default_art_filename", header: "Default Art Filename" },
    { field: "background_art_filename", header: "Background Art Filename" },
    { field: "vertical_art_filename", header: "Vertical Art Filename" },
    { field: "box_art_filename", header: "Box Art Filename" },
    { field: "hero_art_filename", header: "Hero Art Filename" },
    { field: "tms_id", header: "TMS ID" },
  ],
  titles: [
    { field: "title", header: "Title" },
    { field: "licensor_id", header: "Licensor", aliases: ["licensor", "distributor"] },
    { field: "type", header: "Type" },
    { field: "series", header: "Series", aliases: ["series name"] },
    { field: "season_number", header: "S#", aliases: ["season", "season number", "season_number"] },
    { field: "episode_number", header: "E#", aliases: ["episode", "episode number", "episode_number"] },
    { field: "synopsis", header: "Synopsis" },
    { field: "short_synopsis", header: "Short Synopsis (< 110 Char)", aliases: ["short synopsis"] },
    { field: "main_cast", header: "Main Cast" },
    { field: "tags", header: "Tags" },
    { field: "release_date", header: "Release Date YYYY-MM-DD", aliases: ["release date"] },
    { field: "rating", header: "Rating" },
    { field: "country_of_origin", header: "Country of Origin", aliases: ["country"] },
    { field: "genres", header: "Genres", aliases: ["genre", "roku genres"] },
    { field: "sling_category", header: "Sling Category" },
    { field: "analytics_category", header: "Analytics Category" },
    { field: "original_video_filename", header: "Original Video Filename" },
    { field: "original_captions_filename", header: "Original Captions Filename" },
    { field: "original_art_filename", header: "Original Art Filename" },
    { field: "textless_art_filename", header: "Textless Art Filename" },
    { field: "vertical_art_filename", header: "Vertical Art Filename" },
    { field: "ad_break_frames", header: "Ad Breaks Frames", aliases: ["ad breaks"] },
    { field: "tms_id", header: "TMS ID" },
    { field: "send_to_frequency", header: "Ingest in Frequency", aliases: ["send to frequency", "frequency"] },
  ],
};
const SHEET_NAMES: Record<Kind, string> = { licensors: "Licensors", series: "Series", titles: "Titles" };

const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)/g, "").replace(/yyyy-mm-dd/g, "").replace(/[^a-z0-9#]/g, "");
const fieldFor = (kind: Kind) => {
  const m = new Map<string, string>();
  for (const c of COLUMNS[kind]) for (const h of [c.header, c.field, ...(c.aliases ?? [])]) m.set(norm(h), c.field);
  return m;
};

const pad = (n: number) => String(n).padStart(2, "0");
function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
  return String(v).trim();
}
// YYYY-MM-DD, or M/D/YYYY (US, like the Master Tracker). null when it isn't a real date.
function toDate(s: string): string | null {
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  else if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [y, mo, d] = [Number(m[3]), Number(m[1]), Number(m[2])];
  else return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
}
const list = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
const oneOf = (v: string, options: string[]) => options.find((o) => o.toLowerCase() === v.toLowerCase().replace(/\s+/g, " "));

// Checks and normalizes one row's values. Unknown names stay as typed, with an error, unless the file adds them.
function checkRow(kind: Kind, values: RowValues, ctx: SheetContext, fileNames: { licensors: Set<string>; series: Set<string> }) {
  const errors: Record<string, string> = {};
  const v = (k: string) => (typeof values[k] === "string" ? (values[k] as string) : "");
  const required = kind === "titles" ? "title" : "name";
  if (!v(required)) errors[required] = "Required.";

  const licensorRef = (field: string) => {
    const raw = v(field);
    if (!raw) return;
    const l = ctx.licensors.find((x) => x.name.toLowerCase() === raw.toLowerCase() || x.code?.toLowerCase() === raw.toLowerCase());
    if (l) values[field] = l.id;
    else if (!fileNames.licensors.has(raw.toLowerCase())) errors[field] = `No licensor named "${raw}". Add it in the Licensors sheet or pick one.`;
  };
  const date = (field: string) => {
    const raw = v(field);
    if (!raw) return;
    const d = toDate(raw);
    if (d) values[field] = d;
    else errors[field] = "Use a real date as YYYY-MM-DD.";
  };
  const pick = (field: string, options: string[]) => {
    const raw = v(field);
    if (!raw) return;
    const o = oneOf(raw, options);
    if (o) values[field] = o;
    else errors[field] = `Must be one of: ${options.join(", ")}.`;
  };
  const country = (field: string) => {
    const raw = v(field);
    if (!raw) return;
    const c = ctx.countries.find((x) => x.code.toLowerCase() === raw.toLowerCase() || x.name.toLowerCase() === raw.toLowerCase());
    if (c) values[field] = c.code;
    else errors[field] = `"${raw}" isn't a country. Use a 2-letter code (e.g. US).`;
  };
  const genres = () => {
    const names = values.genres as string[] | undefined;
    if (!names?.length) return;
    const byLower = new Map(ctx.genres.map((g) => [g.toLowerCase(), g]));
    const unknown = names.filter((g) => !byLower.has(g.toLowerCase()));
    values.genres = names.map((g) => byLower.get(g.toLowerCase())).filter((g): g is string => !!g);
    if (unknown.length) errors.genres = `Not Roku genres: ${unknown.join(", ")}.`;
  };
  const maxLen = (field: string, max: number) => {
    if (v(field).length > max) errors[field] = `At most ${max} characters (got ${v(field).length}).`;
  };

  if (kind === "licensors") {
    if (v("code") && !/^[A-Za-z0-9]{2,10}$/.test(v("code"))) errors.code = "2–10 letters or digits (e.g. MEID).";
    else if (v("code")) values.code = v("code").toUpperCase();
    const raw = v("primary_channel_id");
    if (raw) {
      const ch = ctx.channels.find((c) => c.name.toLowerCase() === raw.toLowerCase() || String(c.frequency_channel_id) === raw);
      if (ch) values.primary_channel_id = ch.id;
      else errors.primary_channel_id = `No channel "${raw}". Use one of: ${ctx.channels.map((c) => c.name).join(", ")}.`;
    }
  }
  if (kind === "series") {
    licensorRef("licensor_id");
    date("release_date");
    pick("rating", RATING_VALUES);
    country("country");
    genres();
    maxLen("synopsis", 250);
    maxLen("short_synopsis", 110);
  }
  if (kind === "titles") {
    licensorRef("licensor_id");
    pick("type", TITLE_TYPES);
    const s = v("series");
    if (s && !ctx.series.some((x) => x.name.toLowerCase() === s.toLowerCase()) && !fileNames.series.has(s.toLowerCase()))
      errors.series = `No series named "${s}". Add it in the Series sheet or pick one.`;
    if (s && !v("type")) values.type = "Series";
    for (const f of ["season_number", "episode_number"]) if (v(f) && !/^\d+$/.test(v(f))) errors[f] = "Must be a whole number.";
    date("release_date");
    pick("rating", RATING_VALUES);
    country("country_of_origin");
    genres();
    pick("sling_category", SLING_CATEGORIES);
    maxLen("synopsis", 250);
    maxLen("short_synopsis", 110);
    // Timecodes contain ";", so only commas and new lines separate them.
    const bad = v("ad_break_frames").split(/[,\n]/).map((t) => t.trim()).filter((t) => t && !TIMECODE.test(t));
    if (bad.length) errors.ad_break_frames = `Not timecodes HH:MM:SS;FF: ${bad.slice(0, 3).join(", ")}.`;
    const f = v("send_to_frequency");
    if (f) values.send_to_frequency = /^(true|yes|y|x|1)$/i.test(f) ? "on" : /^(false|no|n|0)$/i.test(f) ? "" : f;
  }
  return errors;
}

export async function parseWorkbook(data: ArrayBuffer, ctx: SheetContext): Promise<ParsedSheet> {
  const XLSX = await import("xlsx");
  const wb: WorkBook = XLSX.read(data, { type: "array", cellDates: true });
  const out: ParsedSheet = { licensors: [], series: [], titles: [], warnings: [] };

  // Which sheet is which: by name, or a single unnamed sheet with a Title column is the titles.
  const sheetFor = (kind: Kind) =>
    wb.SheetNames.find((n) => norm(n) === norm(SHEET_NAMES[kind]) || norm(n).startsWith(norm(SHEET_NAMES[kind]).replace(/s$/, ""))) ??
    (kind === "titles" && wb.SheetNames.length === 1 ? wb.SheetNames[0] : undefined);

  const raw: Partial<Record<Kind, SheetRow[]>> = {};
  for (const kind of ["licensors", "series", "titles"] as Kind[]) {
    const name = sheetFor(kind);
    if (!name) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, raw: true, defval: "" });
    if (!rows.length) continue;
    const fields = fieldFor(kind);
    const header = (rows[0] as unknown[]).map((h) => fields.get(norm(cellText(h))) ?? null);
    const ignored = (rows[0] as unknown[]).map(cellText).filter((h, i) => h && !header[i]);
    if (ignored.length) out.warnings.push(`${name}: columns not used: ${ignored.join(", ")}.`);
    raw[kind] = rows.slice(1).flatMap((r, i) => {
      const values: RowValues = {};
      (r as unknown[]).forEach((cell, c) => {
        const f = header[c];
        const t = cellText(cell);
        if (f && t) values[f] = f === "genres" ? list(t) : t;
      });
      return Object.keys(values).length ? [{ row: i + 2, values, errors: {} }] : [];
    });
  }
  const fileNames = {
    licensors: new Set((raw.licensors ?? []).map((r) => String(r.values.name ?? "").toLowerCase()).filter(Boolean)),
    series: new Set((raw.series ?? []).map((r) => String(r.values.name ?? "").toLowerCase()).filter(Boolean)),
  };
  for (const kind of ["licensors", "series", "titles"] as Kind[])
    out[kind] = (raw[kind] ?? []).map((r) => ({ ...r, errors: checkRow(kind, r.values, ctx, fileNames) }));
  if (!out.licensors.length && !out.series.length && !out.titles.length)
    out.warnings.push("No rows found. Use sheets named Licensors, Series and Titles (see the template).");
  return out;
}

// The blank template: one sheet per kind with the column headers.
export async function downloadTemplate() {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const kind of ["titles", "series", "licensors"] as Kind[]) {
    const ws = XLSX.utils.aoa_to_sheet([COLUMNS[kind].map((c) => c.header)]);
    ws["!cols"] = COLUMNS[kind].map((c) => ({ wch: Math.max(12, c.header.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, SHEET_NAMES[kind]);
  }
  XLSX.writeFile(wb, "Swerve Studio ingest template.xlsx");
}
