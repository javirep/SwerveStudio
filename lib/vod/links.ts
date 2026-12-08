import "server-only";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { BUCKET, list, s3, type WasabiObject } from "../wasabi";
import type { VideoModel } from "./model";

// Signed Wasabi download links for the XML feeds (Amazon PV, Xumo), replacing the old $placeholder$ + Python step.
// Files are found by filename in the licensor's folder (the first part of the file path), preferring the title's own
// folder. Links last 7 days, the most a SigV4 signature allows.

export const LINK_DAYS = 7;
const EXPIRES = LINK_DAYS * 24 * 3600 - 60;

type Index = Map<string, WasabiObject[]>;

export async function addLinks(videos: VideoModel[]): Promise<string[][]> {
  const errors: string[][] = [];
  const indexes = new Map<string, Promise<Index>>();
  const indexFor = (top: string) => {
    if (!indexes.has(top))
      indexes.set(top, list(top).then(({ objects }) => {
        const idx: Index = new Map();
        for (const o of objects) {
          const n = o.key.slice(o.key.lastIndexOf("/") + 1).toLowerCase();
          idx.set(n, [...(idx.get(n) ?? []), o]);
        }
        return idx;
      }));
    return indexes.get(top)!;
  };
  const today = new Date().toISOString().slice(0, 10);

  for (const v of videos) {
    const folder = v.filePath.replace(/^\/+/, "").replace(/\/*$/, "/");
    const top = folder.split("/")[0] + "/";
    const idx = await indexFor(top);
    const sign = async (name: string, field: string, required: boolean) => {
      if (!name) return "";
      const hits = idx.get(name.toLowerCase()) ?? [];
      const hit = hits.find((h) => h.key.replace(/\/{2,}/g, "/").startsWith(folder) && h.key.lastIndexOf("/") <= folder.length) ?? hits[0];
      if (!hit) {
        if (required) errors.push([v.title, field, `${name} not found in Wasabi under ${top}`, today]);
        return "";
      }
      return getSignedUrl(s3(), new GetObjectCommand({ Bucket: BUCKET, Key: hit.key }), { expiresIn: EXPIRES });
    };
    const se = v.series;
    const entries: [string, string, string, boolean][] = [
      ["titleVideo", v.videoFilename, "Video", true],
      ["titleCaptions", v.captionsFilename, "Captions", true],
      ["titleArt", v.artFilename, "Thumbnail", true],
      ["titleScreenshotArt", v.videoFilename.replace(/\.mp4$/, "_screenshot.jpg"), "Screenshot", false],
      ["seriesDefaultArt", se?.seriesArtFilename ?? "", "Series default art", !!se],
      ["seriesBackgroundArt", se?.seriesTextlessArtFilename ?? "", "Series background art", false],
      ["seriesPosterArt", se?.seriesVerticalArtFilename ?? "", "Series vertical art", false],
      ["seriesBoxArt", se?.seriesBoxArtFilename ?? "", "Series box art", false],
      ["seriesHeroArt", se?.seriesHeroArtFilename ?? "", "Series hero art", false],
    ];
    v.links = Object.fromEntries(await Promise.all(entries.map(async ([k, name, field, req]) => [k, await sign(name, field, req)] as const)));
  }
  return errors;
}
