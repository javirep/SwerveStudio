// Schedule channels, types and Eastern-time date helpers, shared by the server (lib/schedule.ts) and the browser.

export const CHANNELS = {
  // Listed alphabetically: this is the order of the channel dropdown. name = Frequency's channel name.
  "meidas-touch": { slug: "meidas-touch", name: "Meidas Touch Network", frequencyId: 1742, primaryLicensor: "Meidas Touch Network" },
  "swerve-sports-talk": { slug: "swerve-sports-talk", name: "Swerve Sports Talk", frequencyId: 1724, primaryLicensor: "Swerve" },
  bulwark: { slug: "bulwark", name: "The Bulwark", frequencyId: 1743, primaryLicensor: "Bulwark" },
  "don-lemon": { slug: "don-lemon", name: "The Don Lemon Channel", frequencyId: 1741, primaryLicensor: "Don Lemon" },
  "prof-g": { slug: "prof-g", name: "The Prof G Channel", frequencyId: 1562, primaryLicensor: "Prof G Media" },
} as const;
export type ChannelSlug = keyof typeof CHANNELS;
export const isChannel = (s: string): s is ChannelSlug => s in CHANNELS;

export const TIMEZONE = "America/New_York"; // the channels are scheduled in Eastern Time, like Frequency Studio

// live: live streams and premiere placeholders. fresh-primary / fresh-secondary: 0–3 days old, from the channel's
// own licensor or another one. week: 4–7 days. old: more than 7 days. unknown: no release date to compare.
export type AgeClass = "live" | "fresh-primary" | "fresh-secondary" | "week" | "old" | "unknown";

export type Airing = {
  start: string; // ISO, UTC
  end: string;
  title: string;
  series: string | null;
  season: number | null;
  episode: number | null;
  kind: "live" | "premiere" | "vod";
  releaseDate: string | null; // YYYY-MM-DD
  releaseSource: "tracker" | "frequency" | null;
  licensor: string | null;
  ageDays: number | null; // air date (ET) − release date
  ageClass: AgeClass;
  titleId: string | null; // tracker title, when the video is in the tracker
};

// ── Eastern-time dates ──────────────────────────────────────────────────────
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("en-US", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
export const etDate = (d: Date | string) => dayFmt.format(new Date(d)); // YYYY-MM-DD
export function etMinutes(d: Date | string): number {
  const p = Object.fromEntries(timeFmt.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  return Number(p.hour) * 60 + Number(p.minute) + Number(p.second) / 60;
}
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
