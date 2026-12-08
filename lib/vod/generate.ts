import "server-only";
import moment from "moment";
import * as XLSX from "xlsx";
import { ApiError } from "../api";
import { generateArtworkTab } from "./artworkTab";
import { loadVideos } from "./data";
import { generateTab, generateXML } from "./engine";
import { addLinks } from "./links";
import { AmazonPVSeries } from "./masters/AmazonPVSeries";
import { FrequencyMasterXLSX } from "./masters/FrequencyMaster";
import { FutureTodayMovieMaster } from "./masters/FutureTodayMovieMaster";
import { FutureTodaySeriesMaster } from "./masters/FutureTodaySeriesMaster";
import { PlutoAvailsMaster } from "./masters/PlutoAvails";
import { PlutoMDUSeriesMaster } from "./masters/PlutoMDUSeries";
import rokuInstructions from "./masters/roku-instructions.json";
import { RokuAvailsMaster } from "./masters/RokuAvailsMaster";
import { RokuMDUEpisodesMaster } from "./masters/RokuMDUEpisodesMaster";
import { RokuMDUMoviesMaster } from "./masters/RokuMDUMoviesMaster";
import { TubiAvailsMaster } from "./masters/TubiAvails";
import { TubiMDUEpisodesMaster } from "./masters/TubiMDUEpisodes";
import { TubiMDUMoviesMaster } from "./masters/TubiMDUMovies";
import { TubiMDUSeriesMaster } from "./masters/TubiMDUSeries";
import type { TabularOutputDefinition, XmlOutputDefinition } from "./masters/types";
import { XumoEpisodes } from "./masters/XumoEpisodesRSS";
import { XumoMovies } from "./masters/XumoMoviesRSS";

// Avails and MDU (metadata update) files for VOD platforms, from titles in the database.
// Same templates as next_vod_master_sync, with its bugs fixed (see "Fix:" in lib/vod).

type Master = TabularOutputDefinition | XmlOutputDefinition;
export type VodKind = "avails" | "mdu";

export const VOD_TEMPLATES: { id: string; platform: string; kind: VodKind; label: string; master: Master }[] = [
  { id: "roku-avails", platform: "Roku", kind: "avails", label: "Roku avails", master: RokuAvailsMaster },
  { id: "pluto-avails", platform: "Pluto", kind: "avails", label: "Pluto avails", master: PlutoAvailsMaster },
  { id: "tubi-avails", platform: "Tubi", kind: "avails", label: "Tubi avails", master: TubiAvailsMaster },
  { id: "roku-mdu-movies", platform: "Roku", kind: "mdu", label: "Roku MDU – movies", master: RokuMDUMoviesMaster },
  { id: "roku-mdu-episodes", platform: "Roku", kind: "mdu", label: "Roku MDU – episodes", master: RokuMDUEpisodesMaster },
  { id: "tubi-mdu-movies", platform: "Tubi", kind: "mdu", label: "Tubi MDU – movies", master: TubiMDUMoviesMaster },
  { id: "tubi-mdu-series", platform: "Tubi", kind: "mdu", label: "Tubi MDU – series", master: TubiMDUSeriesMaster },
  { id: "tubi-mdu-episodes", platform: "Tubi", kind: "mdu", label: "Tubi MDU – episodes", master: TubiMDUEpisodesMaster },
  { id: "pluto-mdu-series", platform: "Pluto", kind: "mdu", label: "Pluto MDU – series", master: PlutoMDUSeriesMaster },
  { id: "future-today-mdu-movies", platform: "Future Today", kind: "mdu", label: "Future Today MDU – movies", master: FutureTodayMovieMaster },
  { id: "future-today-mdu-series", platform: "Future Today", kind: "mdu", label: "Future Today MDU – series", master: FutureTodaySeriesMaster },
  { id: "frequency-manifest", platform: "Frequency", kind: "mdu", label: "Frequency manifest", master: FrequencyMasterXLSX },
  { id: "amazon-pv-mrss", platform: "Amazon", kind: "mdu", label: "Amazon PV MRSS (series)", master: AmazonPVSeries },
  { id: "xumo-rss-episodes", platform: "Xumo", kind: "mdu", label: "Xumo RSS – episodes", master: XumoEpisodes },
  { id: "xumo-rss-movies", platform: "Xumo", kind: "mdu", label: "Xumo RSS – movies", master: XumoMovies },
];

// File names when the old template had none.
const OUTPUT_NAMES: Record<string, string> = { "future-today-mdu-movies": "FutureToday-MDU-Movies", "future-today-mdu-series": "FutureToday-MDU-Series" };

const ROKU: Record<string, keyof typeof rokuInstructions> = {
  "roku-avails": "rokuAvails", "roku-mdu-movies": "rokuMDUMovies", "roku-mdu-episodes": "rokuMDUEpisodes",
};

// Our column names where Roku's current template spells them differently.
const ROKU_ALIASES: Record<string, string> = { tms_id: "tmsid", series_directors: "series_director", episode_runtime: "episode_run_time" };

// Fix: Roku files follow Roku's own template (lib/vod/masters/roku-instructions.json, from VOD MDUs/Roku/_Templates):
// its sheet name, its exact headers and column order, and its instructions row, so data starts on row 3 as Roku requires.
// Columns we don't fill (e.g. localized_*) stay empty.
function asRokuTemplate(content: unknown[][], tpl: { headers: string[]; instructions: Record<string, string> }): unknown[][] {
  const ours = (content[0] as string[]).map((h) => String(h).toLowerCase());
  const source = tpl.headers.map((h) => ours.indexOf(ROKU_ALIASES[h.toLowerCase()] ?? h.toLowerCase()));
  const instructions = tpl.headers.map((h) => tpl.instructions[h.toLowerCase()] ?? "");
  return [tpl.headers, instructions, ...content.slice(1).map((row) => source.map((i) => (i >= 0 ? row[i] : "")))];
}

export const templateInfo = () =>
  VOD_TEMPLATES.map((t) => ({ id: t.id, platform: t.platform, kind: t.kind, label: t.label, format: t.master.outputFormat }));

export type VodError = { title: string; field: string; message: string };
export type VodFile = { fileName: string; contentType: string; body: Buffer; errors: VodError[]; titles: number };

const CONTENT_TYPES: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv; charset=utf-8",
  xml: "application/xml; charset=utf-8",
};

const csvCell = (v: unknown) => {
  if (v == null) return "";
  const t = String(v);
  return /[",\n\r]/.test(t) || typeof v === "string" ? `"${t.replace(/"/g, '""')}"` : t;
};
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\n");

export async function generateVodFile(templateId: string, titleIds: string[]): Promise<VodFile> {
  const tpl = VOD_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) throw new ApiError(400, "Unknown template.", { template: `Use one of: ${VOD_TEMPLATES.map((t) => t.id).join(", ")}.` });
  if (!titleIds.length) throw new ApiError(400, "No titles selected.", { title_ids: "Select at least one title." });
  if (titleIds.length > 5000) throw new ApiError(400, "Too many titles.", { title_ids: "At most 5,000 titles per file." });

  const videos = await loadVideos(titleIds);
  const master = tpl.master;
  const errorRows: unknown[][] = [];
  const stamp = moment().format("YYYY-MM-DD-HH-mm-ss");
  const fileName = `${master.outputName || OUTPUT_NAMES[tpl.id] || tpl.id}-${stamp}.${master.outputFormat}`;
  let body: Buffer;

  if ("namespaces" in master) {
    errorRows.push(...(await addLinks(videos)));
    body = Buffer.from(generateXML(master, videos).content, "utf8");
  } else {
    const tabs: [string, unknown[][]][] = [];
    for (const tab of master.tabs) {
      const { content, errors } = generateTab(tab.content, videos);
      errorRows.push(...errors);
      const roku = ROKU[tpl.id] && rokuInstructions[ROKU[tpl.id]];
      if (roku) tabs.push([roku.sheet, asRokuTemplate(content, roku)]);
      else tabs.push([tab.tabName, content]);
    }
    if (tpl.id === "frequency-manifest") {
      const { content, errors } = generateArtworkTab(videos);
      errorRows.push(...errors);
      tabs.push(["Artwork", content]);
    }
    if (master.outputFormat === "xlsx") {
      const wb = XLSX.utils.book_new();
      for (const [name, rows] of tabs) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name.slice(0, 31));
      body = XLSX.write(wb, { type: "buffer", bookType: "xlsx", compression: true }) as Buffer;
    } else {
      body = Buffer.from(toCsv(tabs[0][1]), "utf8");
    }
  }

  // Same problem once per title and field.
  const seen = new Set<string>();
  const errors: VodError[] = [];
  for (const [title, field, message] of errorRows) {
    const e = { title: String(title ?? ""), field: String(field ?? ""), message: String(message ?? "").replace(/^"|"$/g, "") };
    const k = `${e.title}\u0000${e.field}\u0000${e.message}`;
    if (!seen.has(k)) { seen.add(k); errors.push(e); }
  }
  return { fileName, contentType: CONTENT_TYPES[master.outputFormat] ?? "application/octet-stream", body, errors, titles: videos.length };
}
