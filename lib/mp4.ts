import "server-only";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { BUCKET, s3 } from "./wasabi";

// An MP4's duration, read from its header (moov → mvhd) in Wasabi with a few small range requests, so the video
// is never downloaded. moov can be at the start (fast start) or the end of the file; top-level boxes are walked
// by their sizes to find it. Returns null when the file isn't an MP4 this can read.

async function range(key: string, start: number, length: number): Promise<Buffer> {
  const r = await s3().send(new GetObjectCommand({ Bucket: BUCKET, Key: key, Range: `bytes=${start}-${start + length - 1}` }));
  return Buffer.from(await r.Body!.transformToByteArray());
}

export async function mp4DurationSeconds(key: string, fileSize: number): Promise<number | null> {
  let offset = 0;
  for (let i = 0; i < 50 && offset + 8 <= fileSize; i++) {
    const h = await range(key, offset, 16);
    if (h.length < 8) return null;
    let size = h.readUInt32BE(0);
    const type = h.toString("latin1", 4, 8);
    let headerLen = 8;
    if (size === 1) {
      size = Number(h.readBigUInt64BE(8));
      headerLen = 16;
    } else if (size === 0) size = fileSize - offset; // box runs to the end of the file
    if (size < headerLen) return null;
    if (type === "moov") {
      // mvhd is normally the first child; read enough of moov to find it.
      const moov = await range(key, offset + headerLen, Math.min(size - headerLen, 64 * 1024));
      for (let p = 0; p + 8 <= moov.length; ) {
        const s = moov.readUInt32BE(p);
        if (moov.toString("latin1", p + 4, p + 8) === "mvhd") {
          const v = moov[p + 8];
          const timescale = v === 1 ? moov.readUInt32BE(p + 28) : moov.readUInt32BE(p + 20);
          const duration = v === 1 ? Number(moov.readBigUInt64BE(p + 32)) : moov.readUInt32BE(p + 24);
          return timescale ? duration / timescale : null;
        }
        if (s < 8) return null;
        p += s;
      }
      return null;
    }
    offset += size;
  }
  return null;
}
