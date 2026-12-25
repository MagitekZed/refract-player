// The viewer's track list and where it reads a track from (data.ts): the repo's eval set and the owner's own songs
// from the player's library (the owner, 2026-11-14: "Yes, add them"), against a made-up repo and work dir.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { library, folderOf, ownMix, listTracks, mixPath, type TracksConfig, type LibTrack } from "./data.ts";

interface Box { root: string; repoMaps: string; work: string; lib: string; libMaps: string; cfg: TracksConfig; map(dir: string, slug: string, title: string): void; mix(dir: string): string; tracks(ts: LibTrack[]): void }
function sandbox(): Box {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "refract-viewer-"));
  const repoMaps = path.join(root, "repo", "maps"), work = path.join(root, "work"), lib = path.join(work, "library"), libMaps = path.join(lib, "maps");
  fs.mkdirSync(repoMaps, { recursive: true }); fs.mkdirSync(libMaps, { recursive: true });
  return {
    root, repoMaps, work, lib, libMaps, cfg: { tracks: { one: { title: "Metallica - One", audio: "x" } }, work_dir: work },
    map: (dir, slug, title) => fs.writeFileSync(path.join(dir, `${slug}.json`), JSON.stringify({ schema_version: "1.1", track: { slug, title, analysis_profile: "medium" } })),
    mix: (dir) => { fs.mkdirSync(dir, { recursive: true }); const p = path.join(dir, "mix.wav"); fs.writeFileSync(p, "RIFF"); return p; },
    tracks: (ts) => fs.writeFileSync(path.join(lib, "library.json"), JSON.stringify({ version: 1, tracks: ts })),
  };
}

test("the picker's list: the eval set by title, then the owner's own songs that have a map, under the names the library gives them", () => {
  const b = sandbox();
  b.map(b.repoMaps, "one", "Metallica - One"); b.map(b.repoMaps, "amaranth", "Nightwish - Amaranth");
  for (const side of ["one.eval.json", "one.cues.json", "one.verdicts.json", "one.ref-lights.json"]) fs.writeFileSync(path.join(b.repoMaps, side), "{}");
  b.mix(path.join(b.work, "one"));
  // the library: two songs with maps, one still waiting for its analysis, one under a slug the repo has, one with a slug that is a path
  b.map(b.libMaps, "moby-extreme-ways", "09 Extreme Ways"); fs.writeFileSync(path.join(b.libMaps, "moby-extreme-ways.eval.json"), "{}");
  b.map(b.libMaps, "untitled-jam", "untitled jam");
  b.map(b.libMaps, "one", "a second One");
  fs.writeFileSync(path.join(b.lib, "evil.json"), JSON.stringify({ track: { title: "outside the maps folder" } }));
  b.tracks([
    { slug: "untitled-jam", title: "Untitled Jam", artist: "" },
    { slug: "moby-extreme-ways", title: "Extreme Ways", artist: "Moby", status: "ready", entryDir: path.join(b.work, "moby-extreme-ways") },
    { slug: "still-queued", title: "Still Queued", artist: "Someone", status: "queued" },
    { slug: "one", title: "One again", artist: "Me" },
    { slug: "../evil", title: "Evil" },
  ]);
  b.mix(path.join(b.work, "moby-extreme-ways"));
  const list = listTracks(b.repoMaps, b.cfg, {});
  assert.deepEqual(list.map((t) => [t.slug, t.title, !!t.library]), [
    ["one", "Metallica - One", false], ["amaranth", "Nightwish - Amaranth", false],
    ["moby-extreme-ways", "Moby - Extreme Ways", true], ["untitled-jam", "Untitled Jam", true],
  ], "the eval set by title, then the library by title; a slug in both is the repo's, once; a song still waiting for its analysis is not listed; a slug that is a path is no track");
  const at = (slug: string) => list.find((t) => t.slug === slug)!;
  assert.deepEqual([at("one").hasAudio, at("one").hasEval, at("one").hasCues, at("one").hasVerdicts, at("one").hasRef], [true, true, true, true, true], "an eval track's mix and sidecars");
  assert.deepEqual([at("amaranth").hasAudio, at("amaranth").hasEval], [false, false]);
  assert.deepEqual([at("moby-extreme-ways").hasAudio, at("moby-extreme-ways").hasEval, at("moby-extreme-ways").hasCues, at("moby-extreme-ways").profile, at("moby-extreme-ways").schema], [true, true, false, "medium", "1.1"], "a library track's mix, its eval sidecar beside its map, its map's own header");
  assert.equal(at("untitled-jam").hasAudio, false, "no decoded mix: listed, and said to have no audio");
  // no library at all: the eval set alone, as before
  fs.rmSync(b.lib, { recursive: true });
  assert.deepEqual(listTracks(b.repoMaps, b.cfg, {}).map((t) => [t.slug, t.library]), [["one", undefined], ["amaranth", undefined]]);
  assert.deepEqual(listTracks(b.repoMaps, null, {}).map((t) => t.slug), ["one", "amaranth"], "and with no tracks.local.json");
});

test("where a track is read from and its verdicts are written: the repo's maps for an eval track, the library's for one of the owner's", () => {
  const b = sandbox();
  b.map(b.repoMaps, "one", "Metallica - One");
  b.map(b.libMaps, "moby-extreme-ways", "x"); b.map(b.libMaps, "one", "x"); b.map(b.libMaps, "not-in-the-library", "x");
  fs.writeFileSync(path.join(b.lib, "evil.json"), "{}");
  b.tracks([{ slug: "moby-extreme-ways" }, { slug: "one" }, { slug: "no-map-yet" }, { slug: "../evil" }]);
  assert.deepEqual(folderOf(b.repoMaps, b.cfg, "one", {}), { dir: b.repoMaps, own: false }, "a slug in both is the repo's");
  assert.deepEqual(folderOf(b.repoMaps, b.cfg, "moby-extreme-ways", {}), { dir: b.libMaps, own: true }, "one of the owner's: nothing of it is read from or written into the repo");
  assert.deepEqual(folderOf(b.repoMaps, b.cfg, "no-map-yet", {}), { dir: b.repoMaps, own: false }, "no map yet: not the library's to serve");
  assert.deepEqual(folderOf(b.repoMaps, b.cfg, "not-in-the-library", {}), { dir: b.repoMaps, own: false }, "a file in the library's folder that its list does not name");
  assert.deepEqual(folderOf(b.repoMaps, b.cfg, "../evil", {}), { dir: b.repoMaps, own: false }, "a slug that is a path names nothing");
  assert.deepEqual(folderOf(b.repoMaps, b.cfg, "nowhere", {}), { dir: b.repoMaps, own: false });
});

test("the library's folder: beside the analysis's cache, or where REFRACT_LIBRARY_DIR says; none, or one that will not read, is no library", () => {
  const b = sandbox();
  b.tracks([{ slug: "a-song", title: "A Song" }]);
  assert.deepEqual(library(b.cfg, {}), { maps: b.libMaps, tracks: [{ slug: "a-song", title: "A Song" }] });
  const other = path.join(b.root, "elsewhere");
  fs.mkdirSync(other, { recursive: true }); fs.writeFileSync(path.join(other, "library.json"), JSON.stringify({ version: 1, tracks: [{ slug: "b-song" }] }));
  assert.deepEqual(library(b.cfg, { REFRACT_LIBRARY_DIR: other }), { maps: path.join(other, "maps"), tracks: [{ slug: "b-song" }] }, "the player's own override");
  assert.deepEqual(library(null, {}), { maps: "", tracks: [] }, "no work dir known and no override");
  fs.writeFileSync(path.join(b.lib, "library.json"), "{ not json");
  assert.deepEqual(library(b.cfg, {}).tracks, [], "a library file that will not read: the eval set alone is listed");
  fs.rmSync(path.join(b.lib, "library.json"));
  assert.deepEqual(library(b.cfg, {}).tracks, [], "no library file yet");
});

test("a library track's decoded mix: in the cache entry the library names, else where an eval track's would be", () => {
  const b = sandbox();
  const named = b.mix(path.join(b.work, "cache-entry-7")), bySlug = b.mix(path.join(b.work, "a-song"));
  assert.equal(ownMix(b.cfg, { slug: "a-song", entryDir: path.join(b.work, "cache-entry-7") }), named, "the entry the library names, before the folder of the same name");
  assert.equal(ownMix(b.cfg, { slug: "a-song" }), bySlug, "no entry named: <work_dir>/<slug>");
  assert.equal(ownMix(b.cfg, { slug: "a-song", entryDir: path.join(b.work, "gone") }), bySlug, "an entry that is not there any more");
  assert.equal(ownMix(b.cfg, { slug: "b-song" }), null);
  // by the map's hash, as an eval track renamed after its analysis is found
  fs.writeFileSync(path.join(b.work, "cache-entry-7", "track.json"), JSON.stringify({ source_sha256: "abc" }));
  assert.equal(ownMix(b.cfg, { slug: "b-song" }, "abc"), named);
  assert.equal(mixPath(b.cfg, "b-song", "abc"), named);
  assert.equal(mixPath(null, "a-song", null), null);
});
