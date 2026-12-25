// Music from a link (fetch.ts): the names read off a video, the words handed to yt-dlp, and a fetch run through a
// stand-in for yt-dlp (a script that writes what yt-dlp would), from the link to the library.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { namesOf, linkOf, progressOf, findYtDlp, fetchArgs, artistOfChannel, Fetcher, FETCH_LONGEST, type FetchDeps, type FetchJob, type LinkNames } from "./fetch.ts";
import { metaOfProbe } from "./probe.ts";
import type { Track } from "./library.ts";

test("a song's names off a video: the site's own where it has them, else 'Artist - Title' with the upload's words taken off, else the channel", () => {
  // YouTube Music's upload: the song's own fields
  assert.deepEqual(namesOf({ title: "Sandstorm", track: "Sandstorm", artists: ["Darude"], album: "Before the Storm", channel: "Darude - Topic" }), { title: "Sandstorm", artist: "Darude", album: "Before the Storm" });
  // a music video's title
  assert.deepEqual(namesOf({ title: "Woodkid - Run Boy Run (Official Video)", channel: "WoodkidVEVO" }), { title: "Run Boy Run", artist: "Woodkid", album: "" });
  assert.deepEqual(namesOf({ title: "Avril Lavigne - Sk8er Boi [Official Music Video] (HD)", channel: "AvrilLavigneVEVO" }).title, "Sk8er Boi");
  assert.deepEqual(namesOf({ title: "Adele – Someone Like You | Official Lyric Video", channel: "Adele" }), { title: "Someone Like You", artist: "Adele", album: "" });
  // the song's own brackets stay
  assert.equal(namesOf({ title: "Daft Punk - Get Lucky (feat. Pharrell Williams) (Official Audio)" }).title, "Get Lucky (feat. Pharrell Williams)");
  assert.equal(namesOf({ title: "R.E.M. - Losing My Religion (Live at Glastonbury) [4K]" }).title, "Losing My Religion (Live at Glastonbury)");
  // no artist in the title: the channel's, a Topic channel's without its word
  assert.deepEqual(namesOf({ title: "Amaranth (Lyric Video)", channel: "Nightwish" }), { title: "Amaranth", artist: "Nightwish", album: "" });
  assert.equal(artistOfChannel("Robert Miles - Topic"), "Robert Miles");
  assert.equal(artistOfChannel("AdeleVEVO"), "Adele");
  assert.equal(artistOfChannel("VEVO"), "VEVO");
  // the title in quotes after the name
  assert.deepEqual(namesOf({ title: 'Infected Mushroom "Becoming Insane"', channel: "someone" }), { title: "Becoming Insane", artist: "Infected Mushroom", album: "" });
  // nothing to go on: the video's id
  assert.equal(namesOf({ id: "abc123" }).title, "abc123");
});

test("a link is http or https and nothing else; yt-dlp's progress line read as a share", () => {
  assert.equal(linkOf("  https://www.youtube.com/watch?v=abc123  "), "https://www.youtube.com/watch?v=abc123");
  assert.equal(linkOf("https://youtu.be/abc123?si=x"), "https://youtu.be/abc123?si=x");
  for (const bad of ["", "C:\\Music\\a.mp3", "--exec calc", "file:///etc/passwd", "javascript:alert(1)", "youtube.com/watch?v=x"]) assert.equal(linkOf(bad), null, bad);
  assert.equal(progressOf("@progress 512 1024 NA"), 0.5);
  assert.equal(progressOf("@progress 300 NA 1200.0"), 0.25, "the estimate where the total is not known");
  assert.equal(progressOf("@progress 10 NA NA"), null);
  assert.equal(progressOf("[download] Destination: x"), null);
});

test("yt-dlp's words: the one video, the audio as the site keeps it, its picture and facts, live streams and long videos turned down, the link last", () => {
  const a = fetchArgs("https://youtu.be/x", "D:\\lib\\youtube\\.f1");
  for (const w of ["--no-playlist", "-x", "--write-thumbnail", "--write-info-json"]) assert.ok(a.includes(w), w);
  assert.equal(a[a.indexOf("-f") + 1], "bestaudio/best");
  assert.ok(!a.includes("--audio-format"), "no second encoding");
  assert.equal(a[a.indexOf("--match-filter") + 1], `!is_live & duration <=? ${FETCH_LONGEST}`);
  assert.equal(a[a.indexOf("-o") + 1], path.join("D:\\lib\\youtube\\.f1", "audio.%(ext)s"));
  assert.deepEqual(a.slice(-2), ["--", "https://youtu.be/x"], "the link after --, never read as an option");
});

test("finding yt-dlp: REFRACT_YTDLP, the PATH, winget's links; none at all", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "refract-ytdlp-"));
  const exe = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  const onPath = path.join(root, "bin"), winget = path.join(root, "local", "Microsoft", "WinGet", "Links");
  fs.mkdirSync(onPath, { recursive: true }); fs.mkdirSync(winget, { recursive: true });
  assert.equal(findYtDlp({ PATH: onPath, LOCALAPPDATA: path.join(root, "local") }), null);
  fs.writeFileSync(path.join(winget, exe), "");
  assert.equal(findYtDlp({ PATH: onPath, LOCALAPPDATA: path.join(root, "local") }), path.join(winget, exe));
  fs.writeFileSync(path.join(onPath, exe), "");
  assert.equal(findYtDlp({ PATH: onPath, LOCALAPPDATA: path.join(root, "local") }), path.join(onPath, exe));
  const named = path.join(root, "my-yt-dlp.exe"); fs.writeFileSync(named, "");
  assert.equal(findYtDlp({ REFRACT_YTDLP: named, PATH: onPath }), named);
});

test("an Ogg file's tags are on its stream: read there where the container has none; the container's first", () => {
  const fallback = { title: "audio", artist: "", album: "", durationS: 0 };
  assert.deepEqual(metaOfProbe({ format: { duration: "201.37" }, streams: [{ tags: { TITLE: "Run Boy Run", ARTIST: "Woodkid", encoder: "Lavc" } }] }, fallback), { title: "Run Boy Run", artist: "Woodkid", album: "", durationS: 201.4 });
  assert.deepEqual(metaOfProbe({ format: { tags: { title: "From the container" } }, streams: [{ tags: { title: "From the stream", artist: "Someone" } }] }, fallback), { title: "From the container", artist: "Someone", album: "", durationS: 0 });
  assert.deepEqual(metaOfProbe({}, { ...fallback, title: "From the path" }).title, "From the path");
});

// ---------------------------------------------------------------- a fetch, through a stand-in for yt-dlp

/** A script that answers yt-dlp's words as yt-dlp would: by the link, a song (its audio, picture and facts), an
 *  error, or nothing (the match filter turned it down). */
const FAKE = `
const fs = require("fs"), path = require("path");
const a = process.argv.slice(2), url = a[a.length - 1], out = a[a.indexOf("-o") + 1], dir = path.dirname(out);
if (url.includes("broken")) { console.error("ERROR: [youtube] broken1: Video unavailable. This video is private"); process.exit(1); }
if (url.includes("live")) { console.log("[download] live1: Live: does not pass filter (!is_live), skipping .."); process.exit(0); }
console.log("[youtube] Extracting URL: " + url);
console.log("@progress 0 2048 NA");
console.log("@progress 1024 2048 NA");
console.log("@progress 2048 2048 NA");
fs.writeFileSync(path.join(dir, "audio.opus"), "opus bytes");
fs.writeFileSync(path.join(dir, "audio.jpg"), "jpeg bytes");
fs.writeFileSync(path.join(dir, "audio.info.json"), JSON.stringify({ id: "abc123", title: "Woodkid - Run Boy Run (Official Video)", channel: "WoodkidVEVO", duration: 216, webpage_url: url }));
`;

function rig(o: Partial<FetchDeps> = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "refract-fetch-"));
  const script = path.join(root, "fake-yt-dlp.cjs");
  fs.writeFileSync(script, FAKE);
  const tagged: { src: string; out: string; names: LinkNames; url: string }[] = [], added: string[][] = [];
  let changes = 0;
  const lib = path.join(root, "library");
  const deps: FetchDeps = {
    libraryDir: lib,
    ytdlp: () => [process.execPath, script],
    tag: async (src, out, names, url) => { tagged.push({ src, out, names, url }); fs.copyFileSync(src, out); },
    cover: async (src, out) => fs.copyFileSync(src, out),
    add: async (files) => { added.push(files); return { added: [{ id: "woodkid-run-boy-run", title: "Run Boy Run", artist: "Woodkid" } as Track], already: [], rejected: [] }; },
    changed: () => { changes++; },
    ...o,
  };
  return { f: new Fetcher(deps), lib, tagged, added, changes: () => changes };
}

async function until(f: Fetcher, id: string, states: FetchJob["state"][]): Promise<FetchJob> {
  for (let k = 0; k < 400; k++) {
    const j = f.list().find((x) => x.id === id);
    if (j && states.includes(j.state)) return j;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`job ${id} never reached ${states.join(" or ")}: ${JSON.stringify(f.list())}`);
}

test("a fetch: yt-dlp's audio named from the video, tagged, its picture beside it as the cover, in a folder of its own, then added to the library; the job says so and leaves", async () => {
  const r = rig();
  const s = r.f.start("https://www.youtube.com/watch?v=abc123");
  assert.ok("job" in s);
  assert.equal(s.job.state, "fetching");
  const j = await until(r.f, s.job.id, ["done", "failed"]);
  assert.equal(j.state, "done", j.error);
  assert.equal(j.track, "woodkid-run-boy-run");
  assert.equal(j.title, "Woodkid - Run Boy Run");
  const dir = path.join(r.lib, "youtube", "abc123"), out = path.join(dir, "Woodkid - Run Boy Run.opus");
  assert.deepEqual(r.added, [[out]]);
  assert.deepEqual(r.tagged.map((t) => [t.out, t.names, t.url]), [[out, { title: "Run Boy Run", artist: "Woodkid", album: "" }, "https://www.youtube.com/watch?v=abc123"]]);
  assert.ok(fs.existsSync(path.join(dir, "cover.jpg")), "the cover beside it (cover-source.ts finds cover.jpg)");
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "link.json"), "utf8")).url, "https://www.youtube.com/watch?v=abc123");
  assert.deepEqual(fs.readdirSync(path.join(r.lib, "youtube")), ["abc123"], "the fetch's own folder cleared");
  assert.ok(r.changes() >= 3, "the pages told as it went");
});

test("a fetch that cannot: not a link, yt-dlp not here, the site's error, a live stream or a long video turned down; a fetch stopped part-way", async () => {
  assert.deepEqual(rig().f.start("not a link"), { error: "That is not a link: paste a video's address (https://...)." });
  const none = rig({ ytdlp: () => null }).f.start("https://youtu.be/x");
  assert.ok("error" in none && /winget install yt-dlp/.test(none.error));
  const r = rig();
  const broken = r.f.start("https://youtu.be/broken1");
  assert.ok("job" in broken);
  const b = await until(r.f, broken.job.id, ["done", "failed"]);
  assert.equal(b.state, "failed");
  assert.equal(b.error, "Video unavailable. This video is private", "yt-dlp's own words, its prefix taken off");
  const live = r.f.start("https://youtu.be/live1");
  assert.ok("job" in live);
  const l = await until(r.f, live.job.id, ["done", "failed"]);
  assert.match(l.error ?? "", /live stream, or longer than 30 minutes/);
  assert.deepEqual(r.added, [], "nothing added");
  // the same link twice while it fetches: the one job
  const one = r.f.start("https://youtu.be/song"), two = r.f.start("https://youtu.be/song");
  assert.ok("job" in one && "job" in two && one.job.id === two.job.id);
  assert.ok(r.f.dismiss(one.job.id));
  assert.ok(!r.f.list().some((x) => x.id === one.job.id));
  assert.ok(r.f.dismiss(b.id) && r.f.dismiss(l.id));
  assert.deepEqual(r.f.list(), []);
});
