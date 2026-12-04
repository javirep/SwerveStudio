// Asset filename and file path, same formulas as the Master Tracker's
// "Asset Filename Formula" and "File Path Formula" columns. Used by the server (to save) and the
// Ingest form (to preview), so it must stay free of server-only imports.

export type NamingInput = {
  title: string;
  licensor: { name: string; code: string | null } | null;
  seriesName?: string | null;
  season?: number | null;
  episode?: number | null;
};

const alnum = (s: string) => s.replace(/[^0-9A-Za-z]/g, "");

// e.g. "MEID_TheMeidasTouchPodcast_S01E12", or "MEID_SomeMovie" for non-episodes.
export function assetFilename({ title, licensor, seriesName, season, episode }: NamingInput): string | null {
  if (!licensor) return null;
  const code = (licensor.code || licensor.name.slice(0, 4)).toUpperCase();
  const isEpisode = !!seriesName && Number.isInteger(season) && Number.isInteger(episode);
  if (!isEpisode) return title ? `${code}_${alnum(title)}` : null;
  // A series named like its licensor isn't repeated: "BKFC_S01E03", not "BKFC_BKFC_S01E03".
  const sameAsLicensor = alnum(seriesName!).toUpperCase() === alnum(licensor.name).toUpperCase();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${code}_${sameAsLicensor ? "" : `${alnum(seriesName!)}_`}S${pad(season!)}E${pad(episode!)}`;
}

// e.g. "MeidasTouchNetwork/TheMeidasTouchPodcast/", or "MeidasTouchNetwork/" without a series.
export function filePath({ licensor, seriesName }: Pick<NamingInput, "licensor" | "seriesName">): string | null {
  if (!licensor) return null;
  const base = `${licensor.name.replace(/\s/g, "")}/`;
  return seriesName ? `${base}${seriesName.replace(/[^0-9A-Za-z ]/g, "").replace(/\s/g, "")}/` : base;
}
