// node --test lib/ingest-tracker/   (Node 22.18+ strips the TypeScript types in shared.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  episodeCode, evaluateWatch, feedColumns, frequencyLinks, hasAdBreaks, isBacklog, parseEpisodeRef, parseFailureRef,
  parseFrequencyVideoId, parseHit, parseMrss, reconcile,
} from "./shared.ts";

const NOW = "2026-12-17T12:00:00.000Z";
const base = {
  status: "New", task_type: "Ad Breaks", cuepoints: [], frequency_ad_breaks: 0, frequency_programs: 0,
  program_created: false, updated_in_mt: false, auto_complete_opt_out: false, ingested_at: "2026-12-16T00:00:00Z",
};

test("ids round-trip", () => {
  assert.equal(episodeCode(42), "ING-0042");
  for (const r of ["ING-0042", "ing42", "42", " 0042 "]) assert.equal(parseEpisodeRef(r), 42);
  for (const r of ["", "ING-", "abc", "FAIL-1", null]) assert.equal(parseEpisodeRef(r), null);
  assert.equal(parseFailureRef("FAIL-0007"), 7);
});

test("reconcile walks Ad Breaks → Program Setup → Update Master Tracker → Done", () => {
  assert.equal(reconcile(base, NOW), null); // already on Ad Breaks
  assert.deepEqual(reconcile({ ...base, cuepoints: [60] }, NOW), { task_type: "Program Setup" });
  assert.deepEqual(reconcile({ ...base, frequency_ad_breaks: 3, program_created: true }, NOW), { task_type: "Update Master Tracker" });
  const done = reconcile({ ...base, task_type: "Update Master Tracker", frequency_ad_breaks: 3, cuepoints: [1, 2], program_created: true, frequency_programs: 1, updated_in_mt: true }, NOW);
  assert.deepEqual(done, { status: "Done", auto_completed_at: NOW, auto_reason: "Studio shows 1 program; 3 ad breaks" });
  // A task moves back when a fact goes away.
  assert.deepEqual(reconcile({ ...base, task_type: "Program Setup" }, NOW), { task_type: "Ad Breaks" });
});

test("reconcile leaves people's choices alone", () => {
  const ready = { ...base, frequency_ad_breaks: 1, program_created: true, updated_in_mt: true };
  assert.equal(reconcile({ ...ready, auto_complete_opt_out: true }, NOW), null);
  assert.equal(reconcile({ ...ready, status: "Blocked" }, NOW), null);
  assert.equal(reconcile({ ...ready, task_type: "QC" }, NOW), null);
  assert.equal(reconcile({ ...ready, status: "Done" }, NOW), null);
});

test("ad breaks and backlog", () => {
  assert.equal(hasAdBreaks({ cuepoints: [], frequency_ad_breaks: null }), false);
  assert.equal(hasAdBreaks({ cuepoints: null, frequency_ad_breaks: 2 }), true);
  const now = Date.parse(NOW);
  assert.equal(isBacklog({ status: "New", ingested_at: "2026-12-01T00:00:00Z" }, now), true);
  assert.equal(isBacklog({ status: "Done", ingested_at: "2026-12-01T00:00:00Z" }, now), false);
  assert.equal(isBacklog({ status: "New", ingested_at: "2026-12-10T00:00:00Z" }, now), false);
});

test("ingest watch: warn at 3 h, alert at 12 h, final near link expiry, never for backfills", () => {
  const now = Date.parse(NOW);
  const h = (n) => new Date(now - n * 3_600_000).toISOString();
  const ep = { source: "feed", frequency_video_id: null, first_seen_at: h(4), pub_date: h(4), media_expires_at: null, watch_state: "ok", watch_since: null };
  assert.equal(evaluateWatch({ ...ep, first_seen_at: h(1) }, now), null);
  assert.equal(evaluateWatch(ep, now).watch_state, "warn");
  const alert = evaluateWatch({ ...ep, first_seen_at: h(13), watch_state: "warn", watch_since: h(10) }, now);
  assert.deepEqual([alert.watch_state, alert.watch_since], ["alert", h(10)]); // keeps the warn's start
  const exp = new Date(now + 24 * 3_600_000).toISOString();
  assert.equal(evaluateWatch({ ...ep, media_expires_at: exp }, now).watch_state, "final");
  assert.equal(evaluateWatch({ ...ep, pub_date: h(40) }, now), null); // first seen 36 h after pubDate: a backfill
  assert.equal(evaluateWatch({ ...ep, frequency_video_id: "123456789" }, now), null);
  assert.equal(evaluateWatch({ ...ep, frequency_video_id: "123456789", watch_state: "alert" }, now).watch_state, "ok");
});

test("Frequency links, video ids and search hits", () => {
  assert.equal(parseFrequencyVideoId("https://studio.frequency.com/manage/1/videos/9876543/general"), "9876543");
  assert.equal(parseFrequencyVideoId(""), "");
  assert.equal(parseFrequencyVideoId("abc"), null);
  assert.match(frequencyLinks({ frequency_video_id: null, guid: "a b" }).search, /search=a%20b$/);
  const hit = parseHit({ no_of_programs: 2, video: { video_source_id: "g1", video_id: 55, status: "ENABLED", ad_breaks_count: 4,
    video_metadata: { images: [{ width: 256, image_url: "https://images.frequency.com/a.jpg" }, { width: 640, image_url: "https://evil.example/b.jpg" }] } } });
  assert.deepEqual([hit.guid, hit.videoId, hit.programs, hit.adBreaks, hit.thumbUrl, hit.imageUrl],
    ["g1", "55", 2, 4, "https://images.frequency.com/a.jpg", "https://images.frequency.com/a.jpg"]);
});

test("MRSS parsing keeps the expiry, never the signed link", () => {
  const xml = `<rss><channel><item>
    <guid>4e876384-5b3e-4a3f-884e-99f229b04f53</guid><title><![CDATA[Week 6 &amp; Film]]></title>
    <pubDate>Tue, 16 Dec 2026 10:00:00 GMT</pubDate>
    <media:content url="https://s3.example/Take%20Command%20%5BabcDEF12345%5D.mp4?X-Amz-Date=20261216T100000Z&amp;X-Amz-Expires=604800&amp;X-Amz-Signature=secret" duration="2046"/>
    <frequency:seriesTitle>Take Command</frequency:seriesTitle><frequency:cuepoints>300, 900,x</frequency:cuepoints>
  </item><item><title>no guid</title></item></channel></rss>`;
  const [it, ...rest] = parseMrss(xml);
  assert.equal(rest.length, 0);
  assert.equal(it.title, "Week 6 & Film");
  assert.deepEqual(it.cuepoints, [300, 900]);
  assert.equal(it.youtubeId, "abcDEF12345");
  assert.equal(it.mediaExpiresAt, "2026-12-23T10:00:00.000Z");
  assert.equal(it.assetName, "Take Command [abcDEF12345].mp4");
  assert.ok(!JSON.stringify(it).includes("secret"));
  assert.equal(feedColumns(it).duration_min, 34.1);
});
