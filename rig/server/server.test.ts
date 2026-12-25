// The player's server side: the library, the import queue (against a stand-in for the analysis, so the queue's own
// behaviour is what is tested: order, progress, pause, stop, resume, failure, a restart), the playlists and the HTTP face.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { readJson, writeJson } from "./jsonfile.ts";
import { titleFromFile, metaFromPath, slugify, scan, browse, isAudio, isNetworkPath, NETWORK_PATH, stripArtist, fullTitle } from "./probe.ts";
import { Library, splitTitle, mapDuration } from "./library.ts";
import { Importer, STAGE_RATE, STAGE_OVERHEAD_S, MEDIUM_STAGES, LOAD_MIN, LOAD_MAX, LATE_LEFT, PIECE_HELD, PIECES_LEAN, stageShare, piecesShare, type Pieces, notStarted, type AnalyzerJob, type AnalyzerProcess, type StartAnalyzer } from "./importer.ts";
import { Playlists } from "./playlists.ts";
import { PlayerService } from "./service.ts";
import { playerMiddleware, safeName } from "./http.ts";
import type { PlayerPaths } from "./paths.ts";

// ---------------------------------------------------------------- a sandbox: a repo with two eval maps, a work dir, music

function sandbox(): { paths: PlayerPaths; music: string; file: (name: string) => string; root: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "refract-player-"));
  const repo = path.join(root, "repo"), work = path.join(root, "work"), music = path.join(root, "Music", "Some Band", "An Album");
  fs.mkdirSync(path.join(repo, "maps"), { recursive: true });
  fs.mkdirSync(music, { recursive: true });
  for (const [slug, dur] of [["one", 447.5], ["children", 403.2]] as const) {
    fs.writeFileSync(path.join(repo, "maps", `${slug}.json`), JSON.stringify({ schema_version: "1.1", track: { slug, title: slug, duration_s: dur } }));
    fs.mkdirSync(path.join(work, slug), { recursive: true });
    fs.writeFileSync(path.join(work, slug, "mix.wav"), Buffer.alloc(64, 1));
  }
  fs.writeFileSync(path.join(repo, "maps", "one.eval.json"), "{}");
  const paths: PlayerPaths = {
    repo, analysisDir: path.join(repo, "analysis"), repoMaps: path.join(repo, "maps"), workDir: work, libraryDir: path.join(work, "library"),
    libraryMaps: path.join(work, "library", "maps"), evalTracks: { one: { title: "Metallica - One", audio: path.join(root, "nowhere", "one.mp3") } },
  };
  const file = (name: string) => { const p = path.join(music, name); fs.writeFileSync(p, `audio:${name}`); return p; };
  return { paths, music, file, root };
}

/** A stand-in for `refract analyze`: the test plays its lines by hand. */
function fakeAnalyzer() {
  const jobs: (AnalyzerJob & { emit: (ev: object) => void; line: (l: string) => void; exit: (code: number) => void; killed: boolean })[] = [];
  const start: StartAnalyzer = (job) => {
    let onLine: (l: string) => void = () => {}, onExit: (c: number | null) => void = () => {};
    const j = { ...job, killed: false, line: (l: string) => onLine(l), emit: (ev: object) => onLine(`@event ${JSON.stringify(ev)}`), exit: (code: number) => onExit(code) };
    jobs.push(j);
    const proc: AnalyzerProcess = { pid: 4242, onLine: (cb) => { onLine = cb; }, onExit: (cb) => { onExit = cb; }, kill: () => { j.killed = true; onExit(1); } };
    return proc;
  };
  const STAGES = ["prepare", "separate4", "structure"];
  /** the run's first lines: the track and its plan */
  const begin = (j: (typeof jobs)[number], cached: string[] = []) => j.emit({ event: "track", slug: j.slug, work_dir: path.join(path.dirname(path.dirname(j.out)), "..", j.slug), plan: STAGES.map((stage) => ({ stage, action: cached.includes(stage) ? "cached" : "run" })) });
  const stage = (j: (typeof jobs)[number], s: string, status: string, runtime_s?: number) => j.emit({ event: "stage", stage: s, status, ...(runtime_s !== undefined ? { runtime_s } : {}) });
  /** run every stage and write the map */
  const finish = (j: (typeof jobs)[number]) => {
    for (const s of STAGES) { stage(j, s, "start"); stage(j, s, "ok", 10); }
    fs.mkdirSync(path.dirname(j.out), { recursive: true });
    fs.writeFileSync(j.out, JSON.stringify({ track: { slug: j.slug, duration_s: 200 } }));
    j.emit({ event: "done", slug: j.slug, map: j.out });
    j.exit(0);
  };
  return { jobs, start, begin, stage, finish, STAGES };
}

const meta = (title: string, durationS = 240) => ({ title, artist: "Some Band", album: "An Album", durationS });

// ---------------------------------------------------------------- small things

test("the JSON files: a missing file is the fallback, a written file reads back, a broken one is an error that names it", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refract-json-"));
  const f = path.join(dir, "deep", "x.json");
  assert.deepEqual(readJson(f, { a: 1 }), { a: 1 });
  writeJson(f, { tracks: ["a", "b"], n: 2 });
  assert.deepEqual(readJson(f, null), { tracks: ["a", "b"], n: 2 });
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ["x.json"], "no temporary file left behind");
  fs.writeFileSync(f, "{ not json");
  assert.throws(() => readJson(f, null), /x\.json does not parse/);
});

test("naming a file: the track number off the title, the artist and album from the folders, a loose 'Artist - Title', a slug", () => {
  assert.equal(titleFromFile("04 One.mp3"), "One");
  assert.equal(titleFromFile("1-07 - Becoming Insane.flac"), "Becoming Insane");
  assert.equal(titleFromFile("12. Sk8er_Boi.mp3"), "Sk8er Boi");
  assert.equal(titleFromFile("1979.mp3"), "1979", "a title that is a number stays");
  assert.equal(titleFromFile("99 Luftballons.mp3"), "Luftballons", "the known cost of reading a leading number as the track's: the tags say better");
  assert.deepEqual(metaFromPath("O:/Media/Music/Metallica/_..And Justice for All/04 One.mp3"), { title: "One", artist: "Metallica", album: "..And Justice for All", durationS: 0 });
  assert.deepEqual(metaFromPath("C:/Users/x/Downloads/Daft Punk - Get Lucky.mp3"), { title: "Get Lucky", artist: "Daft Punk", album: "", durationS: 0 });
  assert.equal(metaFromPath("D:/Music/song.mp3").artist, "", "a drive and a bucket folder are not an artist");
  // a file named for its artist under the artist's own folder (the owner, 2026-11-15: "the title seems to be doubled
  // (probably due to file name issues)")
  assert.deepEqual(metaFromPath("O:/Media/Music/Bon Jovi/Unknown Album/00 - Bon Jovi - Living On A Prayer.mp3"), { title: "Living On A Prayer", artist: "Bon Jovi", album: "Unknown Album", durationS: 0 });
  assert.equal(stripArtist("Bon Jovi - Living On A Prayer", "Bon Jovi"), "Living On A Prayer");
  assert.equal(stripArtist("BON JOVI \u2013 Living On A Prayer", "Bon Jovi"), "Living On A Prayer", "whatever the case and the dash");
  assert.equal(stripArtist("Living On A Prayer", "Bon Jovi"), "Living On A Prayer");
  assert.equal(stripArtist("Daft Punk - Get Lucky", "Pharrell"), "Daft Punk - Get Lucky", "another name in front stays");
  assert.equal(stripArtist("Bon Jovi", "Bon Jovi"), "Bon Jovi", "a song named for its band keeps its name");
  assert.equal(stripArtist("One - Remastered", ""), "One - Remastered", "no artist, nothing to take");
  assert.equal(fullTitle({ title: "Bon Jovi - Living On A Prayer", artist: "Bon Jovi" }), "Bon Jovi - Living On A Prayer", "the names as one, the artist said once (a track imported before this)");
  assert.equal(fullTitle({ title: "One", artist: "Metallica" }), "Metallica - One");
  assert.equal(fullTitle({ title: "Sandstorm", artist: "" }), "Sandstorm");
  assert.equal(slugify("Infected Mushroom Becoming Insane"), "infected-mushroom-becoming-insane");
  assert.equal(slugify("Björk — Jóga!"), "bjork-joga");
  assert.equal(slugify("***"), "track");
  assert.ok(isAudio("a.FLAC") && isAudio("b.m4a") && !isAudio("cover.jpg") && !isAudio("notes.txt"));
  assert.deepEqual(splitTitle("Metallica - One"), { artist: "Metallica", title: "One" });
  assert.deepEqual(splitTitle("Sandstorm"), { artist: "", title: "Sandstorm" });
  assert.equal(safeName("..\\..\\evil:name?.mp3"), "evil_name_.mp3");
});

test("scanning: the audio files under a folder in order, other files left, a single file, a path that is not there", () => {
  const { music, file, root } = sandbox();
  file("02 Second.mp3"); file("01 First.flac"); file("10 Tenth.mp3"); fs.writeFileSync(path.join(music, "Folder.jpg"), "x");
  fs.mkdirSync(path.join(music, "Bonus")); fs.writeFileSync(path.join(music, "Bonus", "11 Extra.ogg"), "x");
  const r = scan(path.join(root, "Music"));
  assert.deepEqual(r.files.map((f) => f.title), ["First", "Second", "Tenth", "Extra"]);
  assert.equal(r.files[0].artist, "Some Band");
  assert.equal(scan(path.join(music, "02 Second.mp3")).files.length, 1);
  assert.match(scan(path.join(music, "Folder.jpg")).error ?? "", /not an audio file/);
  assert.match(scan(path.join(root, "nope")).error ?? "", /nothing at/);
  assert.equal(scan(path.join(root, "Music"), 2).truncated, true);
  // a walk out of time stops where it is and says so (a whole drive is not walked while the page waits)
  const late = scan(path.join(root, "Music"), 5000, 8, -1);
  assert.equal(late.truncated, true, "out of time: the walk stops and says so");
  assert.equal(late.files.length, 0);
});

// ---------------------------------------------------------------- the library

test("the library: the repo's eval tracks are listed as they are, the owner's are kept, the same file is the same track, a slug is never shared", () => {
  const { paths, file } = sandbox();
  const lib = new Library(paths);
  assert.deepEqual(lib.list().map((t) => t.id), ["children", "one"], "an eval sidecar is not a track");
  const one = lib.get("one")!;
  assert.equal(one.builtin, true); assert.equal(one.status, "ready"); assert.equal(one.artist, "Metallica"); assert.equal(one.title, "One");
  assert.equal(one.durationS, 447.5); assert.ok(lib.mixOf(one), "its decoded mix is in the work dir");
  assert.equal(mapDuration(path.join(paths.repoMaps, "nope.json")), 0);
  const a = lib.add(file("01 First.mp3"), meta("First"));
  assert.equal(a.added, true); assert.equal(a.track.id, "some-band-first"); assert.equal(a.track.status, "queued");
  assert.equal(lib.add(file("01 First.mp3"), meta("First")).added, false, "the same file again");
  assert.equal(lib.add(file("02 Other.mp3"), meta("First")).track.id, "some-band-first-2", "another file of the same name");
  assert.equal(lib.add(file("03 One.mp3"), { title: "One", artist: "", album: "", durationS: 100 }).track.id, "one-2", "an eval track's slug is taken too");
  assert.equal(lib.update("one", { title: "x" }), undefined, "an eval track is as the repo has it");
  lib.update("some-band-first", { status: "ready", map: "m.json" });
  const again = new Library(paths);
  assert.deepEqual(again.list().map((t) => t.id), ["some-band-first", "some-band-first-2", "one-2", "children", "one"], "the owner's own first, then the eval set");
  assert.equal(again.get("some-band-first")!.status, "ready");
  assert.equal(again.remove("some-band-first-2"), true); assert.equal(again.remove("one"), false);
  assert.equal(new Library(paths).list().length, 4);
});

// ---------------------------------------------------------------- the import queue

function queueFixture(n = 3) {
  const sb = sandbox();
  const lib = new Library(sb.paths);
  const ids = Array.from({ length: n }, (_, k) => lib.add(sb.file(`0${k + 1} Song ${k + 1}.mp3`), meta(`Song ${k + 1}`)).track.id);
  const fake = fakeAnalyzer();
  let clock = 1_000_000;
  const ready: string[] = [];
  const make = () => new Importer(lib, { start: fake.start, dir: sb.paths.libraryDir, now: () => clock, noOrphanCheck: true, onReady: (t) => ready.push(t.id) });
  return { ...sb, lib, ids, fake, make, ready, tick: (s: number) => { clock += s * 1000; } };
}

test("the queue analyses one track at a time, in order, and a finished track is ready with its map and leaves the queue", () => {
  const { lib, ids, fake, make, ready } = queueFixture();
  const q = make();
  q.enqueue(ids);
  assert.equal(fake.jobs.length, 1, "one at a time");
  assert.equal(fake.jobs[0].slug, ids[0]);
  assert.equal(fake.jobs[0].title, "Some Band - Song 1");
  assert.equal(fake.jobs[0].out, lib.mapPathFor(ids[0]), "the map goes to the library's own folder, not the repo's");
  assert.deepEqual(q.snapshot().items.map((x) => x.state), ["running", "queued", "queued"]);
  assert.equal(lib.get(ids[0])!.status, "analysing");
  fake.begin(fake.jobs[0]); fake.finish(fake.jobs[0]);
  assert.equal(lib.get(ids[0])!.status, "ready"); assert.equal(lib.get(ids[0])!.map, fake.jobs[0].out);
  assert.ok(lib.get(ids[0])!.entryDir, "the cache entry the analysis named");
  assert.deepEqual(ready, [ids[0]]);
  assert.equal(fake.jobs.length, 2, "the next starts by itself"); assert.equal(fake.jobs[1].slug, ids[1]);
  assert.deepEqual(q.snapshot().items.map((x) => x.id), [ids[1], ids[2]]);
  q.enqueue([ids[0], ids[1], "one", "nope"]);
  assert.equal(q.snapshot().items.length, 2, "a ready track, one already queued, an eval track and a stranger are not queued");
});

test("progress: the stage in hand by its clock, the finished stages by what they were expected to take, the cached ones not at all", () => {
  const { ids, fake, make, tick } = queueFixture(2);
  const q = make();
  q.enqueue(ids);
  const j = fake.jobs[0];
  // four minutes of music; by the queue's own rates, which it adjusts from every stage it sees end
  const exp = (s: string) => q.expected(s, 240);
  assert.equal(exp("separate4"), STAGE_RATE.separate4 * 4 + STAGE_OVERHEAD_S, "a stage's rate a minute of music, and its start-up");
  let v = q.snapshot().items[0];
  assert.equal(v.progress, 0); assert.equal(v.stage, null);
  assert.ok(v.etaS > 300, `before the plan is known the whole profile is ahead (${v.etaS} s)`);
  fake.begin(j, ["prepare"]);
  let total = exp("separate4") + exp("structure");
  assert.equal(q.snapshot().items[0].etaS, Math.round(total), "a cached stage is no work");
  fake.stage(j, "separate4", "start");
  tick(20);
  v = q.snapshot().items[0];
  assert.equal(v.stage, "separate4");
  assert.ok(Math.abs(v.progress - 20 / total) < 0.002, `twenty seconds in (${v.progress})`);
  tick(10_000);
  assert.ok(q.snapshot().items[0].progress < exp("separate4") / total, "a stage that runs long never counts as finished");
  fake.stage(j, "separate4", "ok", 60);
  total = exp("separate4") + exp("structure");
  assert.ok(Math.abs(q.snapshot().items[0].progress - exp("separate4") / total) < 0.002);
  // the queue's total counts the waiting track too
  assert.ok(q.snapshot().etaS > q.snapshot().items[0].etaS + 300);
  fake.stage(j, "structure", "start"); fake.stage(j, "structure", "ok", 100);
  assert.equal(q.snapshot().items[0].progress, 1);
});

test("pause stops before the next stage and loses nothing; resume starts where it stopped", () => {
  const { lib, ids, fake, make } = queueFixture(2);
  const q = make();
  q.enqueue(ids);
  const j = fake.jobs[0];
  fake.begin(j); fake.stage(j, "prepare", "start");
  q.pause();
  assert.ok(fs.existsSync(q.stopFile), "the stop file the analysis watches");
  assert.equal(fs.existsSync(j.stopFile), true); assert.equal(j.killed, false, "nothing is killed");
  let s = q.snapshot();
  assert.equal(s.pausing, true); assert.equal(s.paused, false, "not yet: the stage in hand is finishing");
  // the analysis ends its stage, sees the file and stops
  fake.stage(j, "prepare", "ok", 1); j.emit({ event: "paused", before: "separate4" }); j.exit(0);
  s = q.snapshot();
  assert.equal(s.paused, true); assert.equal(s.pausing, false); assert.equal(s.running, null);
  assert.deepEqual(s.items.map((x) => x.state), ["paused", "queued"]);
  assert.equal(lib.get(ids[0])!.status, "paused");
  assert.equal(fake.jobs.length, 1, "a paused queue starts nothing");
  assert.equal(fs.existsSync(q.stopFile), false, "the stop file is cleared");
  q.resume();
  assert.equal(fake.jobs.length, 2); assert.equal(fake.jobs[1].slug, ids[0], "the paused track first");
  fake.begin(fake.jobs[1], ["prepare"]); fake.finish(fake.jobs[1]);
  assert.equal(lib.get(ids[0])!.status, "ready");
  // a pause asked for during a track's last stage lands on the track's end: the next does not start
  fake.begin(fake.jobs[2]); q.pause(); fake.finish(fake.jobs[2]);
  assert.equal(lib.get(ids[1])!.status, "ready");
  assert.equal(q.snapshot().paused, true); assert.equal(fake.jobs.length, 3);
});

test("a pause with nothing running holds the queue: tracks added wait until resume", () => {
  const { ids, fake, make } = queueFixture(2);
  const q = make();
  q.pause();
  q.enqueue(ids);
  assert.equal(fake.jobs.length, 0);
  assert.equal(q.snapshot().paused, true);
  q.resume();
  assert.equal(fake.jobs.length, 1);
});

test("stop ends the run now: the track waits as paused and the queue holds until resume", () => {
  const { lib, ids, fake, make } = queueFixture(2);
  const q = make();
  q.enqueue(ids);
  fake.begin(fake.jobs[0]); fake.stage(fake.jobs[0], "prepare", "start");
  q.stop();
  assert.equal(fake.jobs[0].killed, true);
  const s = q.snapshot();
  assert.equal(s.paused, true); assert.equal(s.running, null);
  assert.equal(s.items[0].state, "paused"); assert.equal(s.items[0].stages[0].status, "pending", "the stage in hand runs again");
  assert.equal(lib.get(ids[0])!.status, "paused");
  assert.equal(fake.jobs.length, 1);
  q.resume();
  assert.equal(fake.jobs.length, 2); assert.equal(fake.jobs[1].slug, ids[0]);
});

test("a failed track says why, is passed over, and can be tried again; a missing file fails at once", () => {
  const { lib, ids, fake, make, file } = queueFixture(2);
  const q = make();
  q.enqueue(ids);
  const j = fake.jobs[0];
  fake.begin(j); fake.stage(j, "prepare", "start"); fake.stage(j, "prepare", "ok", 1);
  fake.stage(j, "separate4", "start"); j.emit({ event: "stage", stage: "separate4", status: "failed", error: "CUDA out of memory" });
  fake.stage(j, "structure", "start"); fake.stage(j, "structure", "ok", 5);
  // (the run goes on and closes with its banner: the message is the stage's own error, not that; Stiff Kittens, 2026-11-17)
  j.line(`=== ${j.slug}: run finished in 362s wall clock`);
  j.emit({ event: "done", slug: j.slug, map: j.out }); j.exit(0);
  let s = q.snapshot();
  assert.equal(s.items[0].state, "failed"); assert.match(s.items[0].error ?? "", /separate4 failed/); assert.match(s.items[0].error ?? "", /out of memory/);
  assert.doesNotMatch(s.items[0].error ?? "", /run finished/, "the stage's own error, not the run's banner");
  assert.equal(lib.get(ids[0])!.status, "failed"); assert.equal(lib.get(ids[0])!.map, undefined, "a map with a failed stage is not a show");
  assert.equal(fake.jobs.length, 2, "the queue goes on to the next");
  // a run that dies without a word
  fake.jobs[1].line("Traceback (most recent call last):"); fake.jobs[1].line("RuntimeError: the card is gone"); fake.jobs[1].exit(3);
  s = q.snapshot();
  assert.equal(s.items[1].error, "RuntimeError: the card is gone", "its closing line, not the traceback's banner");
  assert.equal(s.etaS, 0, "failed tracks are not ahead");
  q.retry(ids[0]);
  assert.equal(fake.jobs.length, 3); assert.equal(fake.jobs[2].slug, ids[0]);
  fake.begin(fake.jobs[2]); fake.finish(fake.jobs[2]);
  assert.equal(lib.get(ids[0])!.status, "ready"); assert.equal(lib.get(ids[0])!.error, undefined);
  // a file that has gone
  const gone = lib.add(file("09 Gone.mp3"), meta("Gone")).track;
  fs.rmSync(gone.source);
  q.enqueue([gone.id]);
  assert.match(q.snapshot().items.find((x) => x.id === gone.id)!.error ?? "", /the file is gone/);
});

test("removing and reordering: a waiting track moves to the front or leaves; the one in hand is ended and the next starts", () => {
  const { lib, ids, fake, make } = queueFixture(3);
  const q = make();
  q.enqueue(ids);
  q.move(ids[2], 0);
  assert.deepEqual(q.snapshot().items.map((x) => x.id), [ids[0], ids[2], ids[1]], "next, behind the one in hand");
  q.remove(ids[1]);
  assert.equal(lib.get(ids[1])!.status, "idle", "in the library, not analysed, not queued");
  q.remove(ids[0]);
  assert.equal(fake.jobs[0].killed, true);
  assert.equal(fake.jobs.length, 2); assert.equal(fake.jobs[1].slug, ids[2]);
  assert.deepEqual(q.snapshot().items.map((x) => x.id), [ids[2]]);
  q.enqueue([ids[1]]);
  assert.equal(lib.get(ids[1])!.status, "queued", "and it can be queued again");
});

test("a restart: the queue comes back as it was, paused, with what was running marked interrupted, and resumes on the word", () => {
  const { lib, ids, fake, make } = queueFixture(3);
  const q = make();
  q.enqueue(ids);
  fake.begin(fake.jobs[0]); fake.stage(fake.jobs[0], "prepare", "start");
  // the server goes away with a run in hand: a new queue over the same folder
  const q2 = make();
  let s = q2.snapshot();
  assert.equal(s.paused, true, "the GPU is never taken unasked");
  assert.match(s.note ?? "", /interrupted by a restart/);
  assert.deepEqual(s.items.map((x) => [x.id, x.state]), [[ids[0], "paused"], [ids[1], "queued"], [ids[2], "queued"]]);
  assert.equal(lib.get(ids[0])!.status, "paused");
  assert.equal(fake.jobs.length, 1, "nothing started");
  q2.resume();
  assert.equal(fake.jobs.length, 2); assert.equal(fake.jobs[1].slug, ids[0]);
  assert.equal(q2.snapshot().note, undefined);
  // the process going away ends the child and leaves the saved queue saying it was running
  fake.begin(fake.jobs[1]);
  q2.dispose();
  assert.equal(fake.jobs[1].killed, true);
  const q3 = make();
  assert.equal(q3.snapshot().paused, true); assert.match(q3.snapshot().note ?? "", /interrupted/);
  assert.equal(q3.snapshot().items[0].state, "paused");
  q3.resume();
  fake.jobs.splice(1, 1);                       // (the run that was ended, out of the test's count)
  // a queue that was empty comes back running, not paused
  fake.begin(fake.jobs[1]); fake.finish(fake.jobs[1]); fake.begin(fake.jobs[2]); fake.finish(fake.jobs[2]); fake.begin(fake.jobs[3]); fake.finish(fake.jobs[3]);
  assert.equal(make().snapshot().paused, false);
  assert.ok(ids.every((id) => lib.get(id)!.status === "ready"));
});

test("the queue learns how long the stages take from the runs it sees, and keeps it over a restart", () => {
  const { ids, fake, make } = queueFixture(2);
  const q = make();
  const before = q.expected("structure", 240);
  q.enqueue(ids);
  const j = fake.jobs[0];
  fake.begin(j); fake.stage(j, "structure", "start"); fake.stage(j, "structure", "ok", 406);      // 100 s a minute where 29 was assumed
  assert.ok(q.expected("structure", 240) > before + 30, `${before} -> ${q.expected("structure", 240)}`);
  assert.equal(make().expected("structure", 240), q.expected("structure", 240));
});

// ---------------------------------------------------------------- two stages at a time

/** A plan as the worker sends it: every stage of the profile with its lane (the card's, or the CPU's). */
const CARD = new Set(["separate4", "beats", "drums_adtof", "notes_muscriptor_medium", "notes_muscriptor_vocals", "character"]);
const lanedPlan = (cached: string[] = []) => MEDIUM_STAGES.map((stage) => ({ stage, action: cached.includes(stage) ? "cached" : "run", lane: CARD.has(stage) ? "gpu" : "cpu" }));

test("two lanes: each stage in hand counts by its own clock, the wait is the longer lane's, and a waiting track is estimated on the lanes last seen", () => {
  const { ids, fake, make, tick } = queueFixture(2);
  const q = make();
  q.enqueue(ids);
  const j = fake.jobs[0];
  const exp = (s: string) => q.expected(s, 240);
  const sum = (lane: "gpu" | "cpu", but: string[] = []) => MEDIUM_STAGES.filter((s) => CARD.has(s) === (lane === "gpu") && !but.includes(s)).reduce((a, s) => a + exp(s), 0);
  // before any plan has been seen the stages are a chain
  assert.equal(q.snapshot().items[1].etaS, Math.round(sum("gpu") + sum("cpu")));
  j.emit({ event: "track", slug: j.slug, work_dir: path.join(path.dirname(path.dirname(j.out)), "..", j.slug), plan: lanedPlan(["prepare"]) });
  let v = q.snapshot().items[0];
  assert.deepEqual(v.stages.map((s) => s.lane), MEDIUM_STAGES.map((s) => (CARD.has(s) ? "gpu" : "cpu")));
  assert.ok(sum("gpu") > sum("cpu", ["prepare"]) + 35, "(the card's lane is the longer by the queue's own rates)");
  assert.equal(v.etaS, Math.round(sum("gpu")), "the wait is the longer lane, not the two added up");
  fake.stage(j, "separate4", "start");
  tick(10);
  fake.stage(j, "structure", "start");
  tick(20);
  v = q.snapshot().items[0];
  assert.equal(v.stage, "separate4"); assert.deepEqual(v.also, ["structure"], "two stages in hand");
  const total = sum("gpu") + sum("cpu", ["prepare"]);
  assert.ok(Math.abs(v.progress - (30 + 20) / total) < 0.002, `thirty seconds of one and twenty of the other (${v.progress})`);
  assert.equal(v.etaS, Math.round(sum("gpu") - 30));
  // the CPU's lane ends first; the card's stage is still the one in hand
  fake.stage(j, "structure", "ok", 60);
  v = q.snapshot().items[0];
  assert.equal(v.stage, "separate4"); assert.deepEqual(v.also, []);
  assert.equal(v.stages.find((s) => s.stage === "structure")!.startedAt, undefined);
  // the waiting track has no plan yet: its stages are taken to run on the lanes just seen
  assert.equal(q.snapshot().items[1].etaS, Math.round(Math.max(sum("gpu"), sum("cpu"))));
  // ... and a queue started again over the same folder still knows them
  assert.equal(make().snapshot().items[1].etaS, Math.round(Math.max(sum("gpu"), sum("cpu"))));
  // a stop puts both stages in hand back
  fake.stage(j, "notes_basicpitch", "start");
  q.stop();
  assert.deepEqual(q.snapshot().items[0].stages.filter((s) => s.status === "running"), []);
  assert.equal(q.snapshot().items[0].stage, null);
});

test("a plan without lanes is a chain again: the wait is every stage's, for the track in hand and the ones waiting", () => {
  const { ids, fake, make } = queueFixture(3);
  const q = make();
  q.enqueue(ids);
  fake.jobs[0].emit({ event: "track", slug: fake.jobs[0].slug, work_dir: "x", plan: lanedPlan() });
  fake.jobs[0].emit({ event: "done", slug: fake.jobs[0].slug, map: fake.jobs[0].out }); fake.jobs[0].exit(1);      // (it fails; the next starts)
  const exp = (s: string) => q.expected(s, 240);
  const chain = MEDIUM_STAGES.reduce((a, s) => a + exp(s), 0);
  assert.ok(q.snapshot().items[2].etaS < 0.8 * chain, "(the waiting track, on the lanes the first plan named)");
  fake.begin(fake.jobs[1]);                                                                                           // prepare, separate4, structure: no lanes
  assert.equal(q.snapshot().items.find((x) => x.state === "running")!.etaS, Math.round(exp("prepare") + exp("separate4") + exp("structure")));
  assert.equal(q.snapshot().items[2].etaS, Math.round(chain), "the analysis runs one stage after another now: so will the next track");
});

test("the queue tells the analysis when it has nothing for it, and takes it down with itself", () => {
  const { ids, fake, make } = queueFixture(2);
  let idle = 0;
  const disposed: boolean[] = [];
  fake.start.idle = () => { idle++; };
  fake.start.dispose = (sync) => { disposed.push(!!sync); };
  const q = make();
  q.enqueue(ids);
  fake.begin(fake.jobs[0]);
  assert.equal(idle, 0, "not with a track in hand");
  fake.finish(fake.jobs[0]);
  assert.equal(idle, 0, "nor between two tracks: the next has started");
  assert.equal(fake.jobs.length, 2);
  // a pause that lands: the queue holds, and the analysis is told
  fake.begin(fake.jobs[1]); fake.stage(fake.jobs[1], "prepare", "start");
  q.pause();
  fake.stage(fake.jobs[1], "prepare", "ok", 1); fake.jobs[1].emit({ event: "paused", before: "separate4" }); fake.jobs[1].exit(0);
  assert.equal(idle, 1, "paused: nothing for it");
  q.resume();
  assert.equal(fake.jobs.length, 3);
  fake.begin(fake.jobs[2], ["prepare"]); fake.finish(fake.jobs[2]);
  assert.equal(idle, 2, "the queue is empty");
  q.dispose(true);
  assert.deepEqual(disposed, [true], "a worker kept between tracks goes with the server");
});

// ---------------------------------------------------------------- a stage that runs long, and a card that is shared

test("a stage's share by its clock: the clock itself up to four fifths of what was expected, then a slowing approach that never arrives", () => {
  assert.equal(stageShare(0, 100), 0);
  assert.equal(stageShare(50, 100), 0.5);
  assert.equal(stageShare(80, 100), 0.8);
  let last = 0.8;
  for (const s of [90, 100, 150, 250, 500, 2000]) {
    const v = stageShare(s, 100);
    assert.ok(v > last, `${s} s: ${v} after ${last}`);
    assert.ok(v < 0.99, `${s} s: never the whole (${v})`);
    last = v;
  }
  assert.ok(stageShare(250, 100) > 0.93, "two and a half times what was expected is most of the way");
  assert.ok(stageShare(1e9, 100) <= 0.99, "however long");
  assert.equal(stageShare(-5, 100), 0);
});

test("a stage in hand past what was expected: the bar keeps moving, the stage is not finished before it says so, the item says it is late, and its wait does not stand still", () => {
  const { ids, fake, make, tick } = queueFixture(1);
  const q = make();
  q.enqueue(ids);
  const j = fake.jobs[0];
  // (the voice stage cached: the card's lane the longer, the one this is about)
  j.emit({ event: "track", slug: j.slug, work_dir: "x", plan: lanedPlan(["prepare", "voice"]) });
  const exp = (s: string) => q.expected(s, 240), e = exp("separate4");
  const total = MEDIUM_STAGES.filter((s) => s !== "prepare" && s !== "voice").reduce((a, s) => a + exp(s), 0);
  const cardAfter = ["beats", "drums_adtof", "notes_muscriptor_medium", "notes_muscriptor_vocals", "character"].reduce((a, s) => a + exp(s), 0);
  fake.stage(j, "separate4", "start");
  tick(e / 2);
  let v = q.snapshot().items[0];
  assert.equal(v.late, false);
  assert.ok(Math.abs(v.progress - e / 2 / total) < 0.002, "by its clock, while it is within what was expected");
  const seen = [v.progress], waits: number[] = [];
  let at = e / 2;
  for (const times of [1.2, 2, 3, 5]) {
    tick(times * e - at); at = times * e;
    v = q.snapshot().items[0];
    seen.push(v.progress); waits.push(v.etaS);
    assert.equal(v.late, true, `${times} times what was expected`);
    assert.equal(v.etaS, Math.round(LATE_LEFT * at + cardAfter), "the wait for the stage in hand grows with how long it has run");
  }
  assert.ok(seen.every((p, i) => i === 0 || p > seen[i - 1]), `the bar moves at every look: ${seen}`);
  assert.ok(seen.at(-1)! < e / total, "and never as far as the stage's end");
  assert.ok(waits.every((w, i) => i === 0 || w > waits[i - 1]), `no wait that stands still: ${waits}`);
  // when it does end, it is whole, and nothing is late
  fake.stage(j, "separate4", "ok", 5 * e);
  assert.equal(q.snapshot().items[0].late, false);
});

test("a card that is shared: once the separation has run slow, the card's stages after it are paced and waited for at that rate, the CPU's are not, and the next track is estimated at it", () => {
  const { ids, fake, make, tick } = queueFixture(2);
  const q = make();
  q.enqueue(ids);
  const j = fake.jobs[0];
  j.emit({ event: "track", slug: j.slug, work_dir: "x", plan: lanedPlan(["prepare"]) });
  const exp = (s: string) => q.expected(s, 240);
  const sum = (stages: string[]) => stages.reduce((a, s) => a + exp(s), 0);
  fake.stage(j, "separate4", "start");
  const took = 2.4 * exp("separate4");                                  // (a show is playing)
  tick(took);
  fake.stage(j, "separate4", "ok", took);
  // (the queue learns from the stage too: its load is against what it expects of the stage now)
  const load = Math.min(LOAD_MAX, Math.max(LOAD_MIN, took / exp("separate4")));
  assert.ok(load > 1.5 && load < 2.4, `the card is running at ${load} times what was expected`);
  fake.stage(j, "notes_muscriptor_medium", "start");
  const notes = exp("notes_muscriptor_medium");
  tick(notes);                                                          // what the notes take on a free card
  const v = q.snapshot().items[0];
  assert.equal(v.late, false, "at the card's pace the notes are not late");
  const total = sum(MEDIUM_STAGES.filter((s) => s !== "prepare"));
  assert.ok(Math.abs(v.progress - (exp("separate4") + notes / load) / total) < 0.003, `the bar goes at the card's pace (${v.progress})`);
  const card = notes * load - notes + sum(["beats", "drums_adtof", "notes_muscriptor_vocals", "character"]) * load;
  const cpu = sum(["structure", "notes_basicpitch", "loudness", "harmony"]);
  assert.ok(card > cpu + 5, `(the card's lane is the wait: ${card} against ${cpu})`);
  assert.equal(v.etaS, Math.round(card), "the wait: the card's stages at the card's rate");
  // the next track, which has no stage of its own to go by: the card's at that rate, the CPU's as they are
  assert.equal(q.snapshot().items[1].etaS, Math.round(Math.max(sum(MEDIUM_STAGES.filter((s) => CARD.has(s))) * load, sum(MEDIUM_STAGES.filter((s) => !CARD.has(s))))));
  // a stage of a few seconds says nothing of the card: beats ending at once does not make it a fast one; nor do
  // the notes, whose time is the song's notes and not the card's doing (the load is still the separation's)
  fake.stage(j, "notes_muscriptor_medium", "ok", notes * load);
  const steady = Math.min(LOAD_MAX, Math.max(LOAD_MIN, took / exp("separate4")));
  fake.stage(j, "beats", "start"); fake.stage(j, "beats", "ok", 0.4);
  const cardAll = sum(MEDIUM_STAGES.filter((s) => CARD.has(s))) * steady, cpuAll = sum(MEDIUM_STAGES.filter((s) => !CARD.has(s)));
  assert.ok(cardAll > cpuAll + 60, "(the card's lane is the next track's wait)");
  assert.equal(q.snapshot().items[1].etaS, Math.round(cardAll), "the next track is still estimated at the long stages' rate");
});

// ---------------------------------------------------------------- a stage that says how far it has come

/** The pace a stage's pieces are waited for at (a piece, in the unit given): what the ones timed took, with four
 *  more at what was expected (importer.ts PIECES_LEAN, written out here as the number it is). */
const pace = (timed: number, took: number, expected: number) => (4 * expected + took) / (4 + timed);

test("a stage's share by its pieces: the pieces finished, the one in hand for most of itself and no more, and the wait is the pieces left at a pace that leans on what was expected at first", () => {
  const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a}, not ${b}`);
  assert.equal(PIECES_LEAN, 4);
  const p: Pieces = { done: 0, of: 40, base: 0, from: 0, at: 0, lead: 0 };
  // none timed yet: what the stage was expected to take (100 s for 40: 2.5 s a piece)
  assert.equal(piecesShare(p, 0, 100).share, 0);
  near(piecesShare(p, 0, 100).leftS, 100, "forty pieces at the expected pace");
  near(piecesShare(p, 1250, 100).share, 0.99 * 0.5 / 40, "half the first piece");
  near(piecesShare(p, 1250, 100).leftS, 39.5 * 2.5, "and the wait with it");
  near(piecesShare(p, 600_000, 100).share, 0.99 * PIECE_HELD / 40, "a first piece that takes ten minutes is still not finished");
  near(piecesShare(p, 600_000, 100).leftS, (40 - PIECE_HELD) * 2.5, "and the wait holds at the pieces still to come");
  // pieces at just the pace expected: that pace
  const even: Pieces = { ...p, done: 10, at: 25_000 };
  near(piecesShare(even, 25_000, 100).share, 0.99 * 10 / 40, "ten of forty");
  near(piecesShare(even, 25_000, 100).leftS, 75, "thirty pieces at two and a half seconds");
  near(piecesShare(even, 26_250, 100).share, 0.99 * 10.5 / 40, "the bar moves between two pieces");
  near(piecesShare(even, 26_250, 100).leftS, 29.5 * 2.5, "and the wait with it");
  // pieces at twice the time expected (5 s each): between the two at first, their own in the end
  near(piecesShare({ ...p, done: 1, at: 5_000 }, 5_000, 100).leftS, 39 * pace(1, 5, 2.5), "one timed");
  near(pace(4, 20, 2.5), 3.75, "(four timed: halfway between 2.5 and 5)");
  near(piecesShare({ ...p, done: 4, at: 20_000 }, 20_000, 100).leftS, 36 * 3.75, "four timed");
  const far = piecesShare({ ...p, done: 36, at: 180_000 }, 180_000, 100).leftS;
  near(far, 4 * pace(36, 180, 2.5), "thirty-six timed");
  assert.ok(far > 4 * 4.7 && far < 4 * 5, `nearly their own pace by then (${far} s for four pieces)`);
  // ... counted from the first word of them, not from nothing
  near(piecesShare({ ...p, done: 13, base: 10, from: 100_000, at: 115_000 }, 115_000, 100).leftS, 27 * pace(3, 15, 2.5), "three timed after ten unseen");
  // with nothing expected the pace is the pieces' own
  near(piecesShare({ ...p, done: 3, at: 15_000 }, 15_000, 0).leftS, 37 * 5, "no expectation, three timed");
  assert.deepEqual(piecesShare(p, 5_000, 0), { share: 0, leftS: 0 }, "no expectation and none timed: nothing to go by");
  // the last piece finished is not the stage finished
  const all = piecesShare({ ...p, done: 40, at: 200_000 }, 260_000, 100);
  near(all.share, 0.99, "all of them"); assert.equal(all.leftS, 0);
  // the bar goes on from where the stage's clock had brought it before the pieces began
  near(piecesShare({ ...p, lead: 0.2 }, 0, 100).share, 0.2, "from the lead");
  near(piecesShare({ ...p, lead: 0.2, done: 20, at: 100_000 }, 100_000, 100).share, 0.2 + 0.79 / 2, "half of what was left");
});

/** A track on the card's lane alone (the CPU's stages cached), its separation over in just what was expected. */
function notesFixture() {
  const fx = queueFixture(2);
  const q = fx.make();
  q.enqueue(fx.ids);
  const j = fx.fake.jobs[0];
  j.emit({ event: "track", slug: j.slug, work_dir: "x", plan: lanedPlan(["prepare", "structure", "notes_basicpitch", "loudness", "harmony", "voice"]) });
  const exp = (s: string) => q.expected(s, 240);
  fx.fake.stage(j, "separate4", "start"); fx.tick(exp("separate4")); fx.fake.stage(j, "separate4", "ok", exp("separate4"));
  const NOTES = "notes_muscriptor_medium";
  const after = ["beats", "drums_adtof", "notes_muscriptor_vocals", "character"].reduce((a, s) => a + exp(s), 0);
  const total = exp("separate4") + exp(NOTES) + after;
  const say = (done: number, of: number, stage = NOTES) => j.emit({ event: "progress", stage, done, of });
  return { ...fx, q, j, exp, NOTES, after, total, say, view: () => q.snapshot().items[0] };
}

test("the notes stage by its pieces: a song with four times the notes is never late, its wait is the pieces left at their pace and closes on the truth, and the bar moves at every piece and between them", () => {
  const { fake, tick, j, exp, NOTES, after, total, say, view } = notesFixture();
  const e = exp(NOTES);
  fake.stage(j, NOTES, "start");
  tick(10);                                                            // the model loads
  const stood = view().progress;
  say(0, 48);
  assert.equal(view().progress, stood, "the bar goes on from where the stage's clock had brought it");
  assert.equal(view().etaS, Math.round(e + after), "no piece timed yet: its pieces at what a song of this length is expected to take");
  // ten seconds a piece: 480 s, four and a half times what a song of this length is expected to take
  assert.ok(480 > 4 * e);
  const seen = [stood], off: number[] = [];
  for (let k = 1; k <= 48; k++) {
    tick(5);
    const mid = view();
    assert.ok(mid.progress > seen.at(-1)!, `piece ${k}: the bar moves between two pieces (${mid.progress} after ${seen.at(-1)})`);
    tick(5);
    say(k, 48);
    const v = view();
    assert.ok(v.progress > mid.progress, `piece ${k}: and at each (${v.progress} after ${mid.progress})`);
    assert.equal(v.late, false, `piece ${k}: a stage that says how far it is is not late (${10 + 10 * k} s in, ${Math.round(e)} expected)`);
    assert.equal(v.etaS, Math.round((48 - k) * pace(k, 10 * k, e / 48) + after), `piece ${k}: the pieces left at the pace they have come at, and the card's stages after`);
    assert.ok(v.progress < (exp("separate4") + e) / total, `piece ${k}: never the stage's end before it says so`);
    seen.push(v.progress); off.push(Math.abs(v.etaS - after - (48 - k) * 10) / ((48 - k) * 10 || 1));
  }
  // what the wait is off by, as a share of the truth, falls as the pieces come: two fifths at the fourth, a fifth
  // at the twelfth, a tenth by the thirty-sixth
  const marks = [1, 4, 12, 24, 36].map((k) => off[k - 1]);
  assert.ok(marks.every((x, i) => i === 0 || x < marks[i - 1]), `the wait closes on the truth: ${marks.map((x) => x.toFixed(2))}`);
  assert.ok(marks[1] < 0.45 && marks[2] < 0.25 && marks[4] < 0.1, `${marks.map((x) => x.toFixed(2))}`);
  // the steps are even: a piece is a forty-eighth of what was left of the stage, the first as the last
  const steps = seen.slice(1).map((p, i) => p - seen[i]);
  assert.ok(Math.max(...steps) - Math.min(...steps) < 0.002, `even steps: ${Math.min(...steps)} to ${Math.max(...steps)}`);
  // a piece that runs long: the bar is held short of it and the wait does not run out
  const { fake: f2, tick: t2, j: j2, exp: exp2, NOTES: N2, after: a2, say: say2, view: view2 } = notesFixture();
  f2.stage(j2, N2, "start"); say2(0, 48);
  for (let k = 1; k <= 5; k++) { t2(10); say2(k, 48); }
  const at5 = view2();
  t2(300);
  const held = view2();
  say2(6, 48);
  assert.ok(held.progress > at5.progress && held.progress < view2().progress, "held between the fifth piece and the sixth");
  assert.equal(held.etaS, Math.round((43 - PIECE_HELD) * pace(5, 50, exp2(N2) / 48) + a2), "the wait holds at the pieces still to come");
  assert.equal(held.late, false);
  // the stage ends: whole, and its pieces are not kept
  fake.stage(j, NOTES, "ok", 490);
  const done = view();
  assert.equal(done.stages.find((s) => s.stage === NOTES)!.pieces, undefined);
  // (its whole weight, which is now what the queue has learned a notes stage takes: the weights move with that)
  assert.ok(Math.abs(done.progress - (exp("separate4") + exp(NOTES)) / (exp("separate4") + exp(NOTES) + after)) < 0.002, `the stage whole (${done.progress})`);
});

test("the card's load is not read from the notes: a dense song does not make the stages after it look slow", () => {
  const { fake, tick, j, exp, NOTES, say, view } = notesFixture();
  fake.stage(j, NOTES, "start"); say(0, 48);
  for (let k = 1; k <= 48; k++) { tick(10); say(k, 48); }
  fake.stage(j, NOTES, "ok", 480);                                     // four and a half times what was expected
  const after = ["beats", "drums_adtof", "notes_muscriptor_vocals", "character"].reduce((a, s) => a + exp(s), 0);
  assert.equal(view().etaS, Math.round(after), "the stages after it are waited for at the card's pace, which the separation gave: as expected");
  assert.equal(view().late, false);
});

test("words of progress that make no sense are passed over, a stage begun again does not take the bar back, and a stop forgets the pieces", () => {
  const { fake, tick, q, j, NOTES, say, view } = notesFixture();
  say(3, 48);
  assert.equal(view().stages.find((s) => s.stage === NOTES)!.pieces, undefined, "a stage that is not in hand");
  fake.stage(j, NOTES, "start");
  for (const [done, of] of [[1, 0], [-1, 48], [49, 48], [1.5, 48], [1, 48.5]] as const) { say(done, of); assert.equal(view().stages.find((s) => s.stage === NOTES)!.pieces, undefined, `${done} of ${of}`); }
  say(1, 48, "no_such_stage");
  j.emit({ event: "progress", stage: NOTES });
  assert.equal(view().stages.find((s) => s.stage === NOTES)!.pieces, undefined);
  say(0, 48);
  for (let k = 1; k <= 20; k++) { tick(10); say(k, 48); }
  const far = view();
  say(19, 48);
  assert.equal(view().stages.find((s) => s.stage === NOTES)!.pieces!.done, 20, "a word that comes late does not take a piece back");
  // the card failed and the stage runs again on the CPU: it says its pieces from none
  tick(30);
  say(0, 48);
  const again = view();
  assert.ok(again.progress >= far.progress, `the bar does not go back (${again.progress} after ${far.progress})`);
  assert.equal(again.stages.find((s) => s.stage === NOTES)!.pieces!.done, 0);
  tick(10); say(1, 48);
  assert.ok(view().progress > again.progress);
  q.stop();
  assert.equal(q.snapshot().items[0].stages.find((s) => s.stage === NOTES)!.pieces, undefined, "a stage put back has no pieces");
});

// ---------------------------------------------------------------- the playlists

test("playlists: made, renamed, added to, reordered, an entry taken off, a track that leaves the library leaves every list", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refract-pl-"));
  let t = Date.parse("2026-11-11T12:00:00Z");
  const pl = new Playlists(dir, () => new Date(t += 1000));
  const a = pl.create("Favourites", ["x", "y"]);
  assert.equal(pl.create("favourites").name, "favourites 2", "a name taken gets a number");
  assert.equal(pl.create("  ").name, "New playlist");
  assert.equal(new Set(pl.list().map((p) => p.id)).size, 3);
  pl.add(a.id, ["z", "x"]);
  assert.deepEqual(pl.get(a.id)!.tracks, ["x", "y", "z", "x"], "a list, not a set");
  pl.add(a.id, ["w"], 1);
  pl.move(a.id, 0, 3);
  assert.deepEqual(pl.get(a.id)!.tracks, ["w", "y", "z", "x", "x"]);
  pl.removeAt(a.id, 1);
  assert.deepEqual(pl.get(a.id)!.tracks, ["w", "z", "x", "x"]);
  pl.rename(a.id, "Late night"); pl.rename(a.id, "   ");
  pl.dropTrack("x");
  const again = new Playlists(dir);
  assert.equal(again.get(a.id)!.name, "Late night");
  assert.deepEqual(again.get(a.id)!.tracks, ["w", "z"]);
  assert.ok(again.get(a.id)!.updatedAt > again.get(a.id)!.createdAt);
  assert.equal(again.remove(a.id), true); assert.equal(new Playlists(dir).list().length, 2);
});

// ---------------------------------------------------------------- the service and its HTTP face

async function withServer(run: (ctx: { svc: PlayerService; fake: ReturnType<typeof fakeAnalyzer>; sb: ReturnType<typeof sandbox>; call: (method: string, url: string, body?: unknown, headers?: Record<string, string>) => Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string; json: () => Record<string, any> }> }) => Promise<void>): Promise<void> {
  const sb = sandbox();
  const fake = fakeAnalyzer();
  const svc = new PlayerService({ paths: sb.paths, start: fake.start, noOrphanCheck: true, probe: async (f) => ({ ...metaFromPath(f), durationS: 180 }) });
  const mw = playerMiddleware(svc);
  const server = http.createServer((req, res) => mw(req, res, () => { res.statusCode = 404; res.end("next"); }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const call = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => new Promise<{ status: number; headers: http.IncomingHttpHeaders; text: string; json: () => Record<string, any> }>((resolve, reject) => {
    const data = body === undefined ? undefined : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    const req = http.request({ host: "127.0.0.1", port, path: url, method, headers: { ...(data ? { "content-length": String(data.length) } : {}), ...(data && !Buffer.isBuffer(body) ? { "content-type": "application/json" } : {}), ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => { const text = Buffer.concat(chunks).toString("utf-8"); resolve({ status: res.statusCode ?? 0, headers: res.headers, text, json: () => JSON.parse(text) }); });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
  try { await run({ svc, fake, sb, call }); } finally { svc.dispose(); await new Promise<void>((r) => server.close(() => r())); }
}

test("over HTTP: scan a folder, add its files, follow the queue, play a track's audio with Range, keep a playlist, remove a track", async () => {
  await withServer(async ({ svc, fake, sb, call }) => {
    assert.deepEqual((await call("GET", "/api/player/here")).json(), { root: sb.paths.repo });
    sb.file("01 First.mp3"); sb.file("02 Second.mp3"); fs.writeFileSync(path.join(sb.music, "notes.txt"), "x");
    let r = await call("GET", "/api/player/state");
    assert.deepEqual(r.json().tracks.map((t: { id: string }) => t.id), ["children", "one"]);
    r = await call("POST", "/api/player/scan", { path: path.join(sb.root, "Music") });
    const found = r.json().files as { path: string; title: string; inLibrary: boolean }[];
    assert.deepEqual(found.map((f) => [f.title, f.inLibrary]), [["First", false], ["Second", false]]);
    r = await call("POST", "/api/player/add", { paths: [...found.map((f) => f.path), path.join(sb.music, "notes.txt"), path.join(sb.music, "nope.mp3")] });
    assert.equal(r.json().added.length, 2); assert.equal(r.json().rejected.length, 2);
    const [a, b] = r.json().added.map((t: { id: string }) => t.id) as string[];
    assert.equal((await call("POST", "/api/player/scan", { path: sb.music })).json().files.every((f: { inLibrary: boolean }) => f.inLibrary), true);
    assert.equal((await call("POST", "/api/player/add", { paths: [found[0].path] })).json().already.length, 1, "the same file again is the same track");
    // the queue runs the first; the page plays it as plain audio meanwhile, from the file itself
    let s = (await call("GET", "/api/player/state")).json();
    assert.deepEqual(s.queue.items.map((x: { id: string; state: string }) => [x.id, x.state]), [[a, "running"], [b, "queued"]]);
    let au = await call("GET", `/api/player/audio/${a}`);
    assert.equal(au.headers["x-refract-clock"], "source"); assert.equal(au.headers["content-type"], "audio/mpeg"); assert.equal(au.text, "audio:01 First.mp3");
    au = await call("GET", `/api/player/audio/${a}`, undefined, { range: "bytes=6-9" });
    assert.equal(au.status, 206); assert.equal(au.text, "01 F"); assert.equal(au.headers["content-range"], "bytes 6-17/18".replace("6-17", "6-9"));
    assert.equal((await call("GET", `/api/player/audio/${a}`, undefined, { range: "bytes=-5" })).text, "t.mp3");
    assert.equal((await call("GET", `/api/player/audio/${a}`, undefined, { range: "bytes=999-" })).status, 416);
    assert.equal((await call("GET", "/api/player/audio/nope")).status, 404);
    // the rig page's own requests are passed on while the track has no map
    assert.equal((await call("GET", `/maps/${a}.json`)).text, "next");
    // pause, then the stage ends and the run stops
    await call("POST", "/api/player/queue", { action: "pause" });
    fake.begin(fake.jobs[0]); fake.jobs[0].emit({ event: "paused" }); fake.jobs[0].exit(0);
    s = (await call("GET", "/api/player/state")).json();
    assert.equal(s.queue.paused, true); assert.equal(s.tracks.find((t: { id: string }) => t.id === a).status, "paused");
    await call("POST", "/api/player/queue", { action: "resume" });
    const j = fake.jobs[1];
    fake.begin(j);
    const entry = path.join(sb.paths.workDir!, a);
    fs.mkdirSync(entry, { recursive: true }); fs.writeFileSync(path.join(entry, "mix.wav"), "MIXED");
    svc.library.update(a, { entryDir: entry });
    fake.finish(j);
    s = (await call("GET", "/api/player/state")).json();
    assert.equal(s.tracks.find((t: { id: string }) => t.id === a).status, "ready");
    // once analysed it plays from its decoded mix (the clock its map is on), and the rig page's requests are answered
    au = await call("GET", `/api/player/audio/${a}`);
    assert.equal(au.headers["x-refract-clock"], "mix"); assert.equal(au.text, "MIXED");
    assert.equal((await call("GET", `/maps/${a}.json`)).json().track.slug, a);
    assert.equal((await call("GET", `/audio/${a}.wav`)).text, "MIXED");
    assert.deepEqual((await call("GET", `/api/audio?track=${a}`)).json(), { available: true });
    assert.deepEqual((await call("GET", `/api/track?track=${a}`)).json(), { title: "Some Band - First" });
    assert.equal((await call("GET", `/cover/${a}.png`)).status, 404);
    // the eval tracks' requests are the dev server's
    assert.equal((await call("GET", "/maps/one.json")).text, "next");
    assert.equal((await call("GET", "/api/audio?track=one")).text, "next");
    // the palettes page's request: an eval track's is the dev server's, a library track's goes to the planner with the
    // library's own map (this one is no song map: the planner says so, and nothing is passed on)
    assert.equal((await call("GET", "/api/palettes?track=one")).text, "next");
    const pal = await call("GET", `/api/palettes?track=${a}&n=2`);
    assert.equal(pal.status, 500); assert.match(pal.text, new RegExp(`^the planner failed for ${a}: `));
    assert.equal((await call("GET", "/api/player/audio/one")).headers["x-refract-clock"], "mix", "the player plays an eval track from its mix");
    // a playlist
    r = await call("POST", "/api/player/playlist", { action: "create", name: "Evening", tracks: [a, "one", "stranger"] });
    const pid = r.json().created.id as string;
    assert.deepEqual(r.json().created.tracks, [a, "one"], "only the library's tracks");
    await call("POST", "/api/player/playlist", { action: "add", id: pid, tracks: [b] });
    await call("POST", "/api/player/playlist", { action: "move", id: pid, from: 2, to: 0 });
    s = (await call("GET", "/api/player/state")).json();
    assert.deepEqual(s.playlists[0].tracks, [b, a, "one"]);
    // remove a track: off the queue, off the list, out of the library; its file stays
    r = await call("POST", "/api/player/track", { action: "remove", id: b });
    assert.equal(fake.jobs[2].killed, true, "it was the one in hand");
    assert.deepEqual(r.json().playlists[0].tracks, [a, "one"]);
    assert.equal(r.json().tracks.some((t: { id: string }) => t.id === b), false);
    assert.ok(fs.existsSync(found[1].path));
    assert.equal((await call("POST", "/api/player/track", { action: "remove", id: "one" })).status, 400, "an eval track stays");
    await call("POST", "/api/player/track", { action: "rename", id: a, title: "First (live)", artist: "" });
    assert.deepEqual((await call("GET", `/api/track?track=${a}`)).json(), { title: "First (live)" });
    // a file dropped on the page: its bytes go to the inbox and the track is queued
    r = await call("POST", `/api/player/upload?name=${encodeURIComponent("../Dropped Song.mp3")}`, Buffer.from("BYTES"));
    assert.equal(r.json().added[0].title, "Dropped Song");
    assert.equal(fs.readFileSync(path.join(sb.paths.libraryDir, "inbox", "Dropped Song.mp3"), "utf-8"), "BYTES");
    assert.equal((await call("POST", "/api/player/queue", { action: "dance" })).status, 400);
    assert.equal((await call("GET", "/api/player/nope")).status, 405);
    assert.equal((await call("GET", "/somewhere/else")).text, "next");
  });
});

test("a body that is not sent as JSON, a file that is no audio, one too large and one cut short are turned down, and leave nothing", async () => {
  await withServer(async ({ svc, sb, call }) => {
    const inbox = path.join(sb.paths.libraryDir, "inbox"), left = () => (fs.existsSync(inbox) ? fs.readdirSync(inbox) : []);
    // (what a page of another site can send without being asked first)
    assert.equal((await call("POST", "/api/player/browse", { path: sb.music }, { "content-type": "text/plain" })).status, 500);
    assert.equal((await call("POST", "/api/player/queue", Buffer.from('{"action":"pause"}'))).status, 500);
    assert.equal(svc.importer.snapshot().paused, false);
    assert.equal((await call("POST", "/api/player/upload?name=run.exe", Buffer.from("x"))).status, 415);
    assert.deepEqual(left(), []);
    const mw = playerMiddleware(svc, 1000);
    const server = http.createServer((req, res) => mw(req, res, () => res.end()));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    const send = (size: number, said: number | null, cut = false) => new Promise<number>((resolve) => {
      const req = http.request({ host: "127.0.0.1", port, method: "POST", path: "/api/player/upload?name=a.mp3", headers: said === null ? {} : { "content-length": String(said) } }, (res) => { res.resume(); resolve(res.statusCode ?? 0); });
      req.on("error", () => resolve(-1));
      req.write(Buffer.alloc(size, 1), () => { if (cut) req.destroy(); });
      if (!cut) req.end();
    });
    assert.equal(await send(2000, 2000), 413);
    // (one that does not say how large it is)
    assert.ok([500, -1].includes(await send(2000, null)));
    assert.equal(await send(100, 900, true), -1);
    for (let k = 0; k < 50 && left().length; k++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(left(), []);
    assert.equal(await send(900, 900), 200);
    assert.deepEqual(left(), ["a.mp3"]);
    await new Promise<void>((r) => server.close(() => r()));
  });
});

test("what a person has to do is shown whole, and once, where a stage could not run for it; a program that is not there is named", async () => {
  await withServer(async ({ svc, fake, sb }) => {
    const help = `the notes model needs a free account. ${"Open its page and accept its licence. ".repeat(8)}Then try the song again.`;
    assert.ok(help.length > 300);
    await svc.add([sb.file("01 First.mp3")]);
    const j = fake.jobs[0];
    fake.begin(j);
    for (const stage of ["separate4", "structure"]) j.emit({ event: "stage", stage, status: "failed", error: help });
    j.emit({ event: "done", slug: j.slug, map: j.out }); j.exit(0);
    const said = svc.library.get(j.slug)!.error!;
    assert.equal(said.split(help).length, 2, said);
    assert.match(said, /separate4, structure failed/);
  });
  const gone = Object.assign(new Error("spawn uv ENOENT"), { code: "ENOENT" });
  assert.match(notStarted(gone, "uv"), /^uv is not installed.*setup\.cmd/);
  assert.match(notStarted(new Error("EPERM"), "uv"), /could not start the analysis: EPERM/);
});

test("a folder of another computer is never opened: Windows would sign in to it", async () => {
  for (const p of ["\\\\host\\share", "//host/share", "\\/host/share", '"\\\\host\\share\\a.mp3"', "  \\\\?\\C:\\Music"]) assert.equal(isNetworkPath(p, "win32"), true, p);
  for (const p of ["C:\\Music", "D:/Music/a.mp3", "/music", "", "music\\\\a"]) assert.equal(isNetworkPath(p, "win32"), false, p);
  assert.equal(isNetworkPath("//host/share", "linux"), false);
  if (process.platform !== "win32") return;
  assert.equal(browse("//host.invalid/share").error, NETWORK_PATH);
  assert.equal(scan("\\\\host.invalid\\share").error, NETWORK_PATH);
  await withServer(async ({ svc }) => { assert.deepEqual((await svc.add(["//host.invalid/share/a.mp3"])).rejected, ["//host.invalid/share/a.mp3"]); });
});

test("the events stream sends the state at once and again on a change", async () => {
  await withServer(async ({ svc, sb }) => {
    const mw = playerMiddleware(svc);
    const server = http.createServer((req, res) => mw(req, res, () => res.end()));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    const got: string[] = [];
    const req = http.get({ host: "127.0.0.1", port, path: "/api/player/events" }, (res) => { res.on("data", (c: Buffer) => got.push(c.toString("utf-8"))); });
    const until = async (ok: () => boolean) => { for (let k = 0; k < 100 && !ok(); k++) await new Promise((r) => setTimeout(r, 20)); assert.ok(ok(), "the stream said nothing"); };
    await until(() => got.join("").includes('"tracks"'));
    const before = got.join("").split("data: ").length;
    await svc.add([sb.file("05 Late.mp3")]);
    await until(() => got.join("").split("data: ").length > before && got.join("").includes("some-band-late"));
    req.destroy();
    await new Promise<void>((r) => server.close(() => r()));
  });
});

test("browsing for music: a folder's folders and its own audio files in one listing, a file's own path, the way up, a folder that cannot be opened", async () => {
  const { browse } = await import("./probe.ts");
  const { music, file, root } = sandbox();
  file("01 A.mp3"); file("02 B.flac"); fs.writeFileSync(path.join(music, "Folder.jpg"), "x");
  fs.mkdirSync(path.join(music, "Disc 2")); fs.mkdirSync(path.join(music, "Disc 10")); fs.mkdirSync(path.join(music, ".hidden"));
  const b = browse(music);
  assert.deepEqual(b.dirs, ["Disc 2", "Disc 10"], "in a listener's order, the hidden ones left out");
  assert.equal(b.audio, 2);
  assert.deepEqual(b.files.map((f) => path.basename(f.path)), ["01 A.mp3", "02 B.flac"], "its own audio files by name: the cover is not one");
  assert.deepEqual(b.files.map((f) => f.title), ["A", "B"], "titled as a scan titles them");
  assert.equal(b.parent, path.dirname(music));
  const named = browse(path.join(music, "02 B.flac"));
  assert.equal(named.path, music, "an audio file's own path lists its folder");
  assert.equal(named.focus, path.join(music, "02 B.flac"), "and says which file was meant");
  assert.equal(named.files.length, 2);
  assert.match(browse(path.join(music, "Folder.jpg")).error ?? "", /cannot open/, "a file that is not audio is not a place");
  assert.equal(browse(`"${music}"`).audio, 2, "a path pasted with its quotes");
  assert.match(browse(path.join(root, "nope")).error ?? "", /cannot open/);
  const top = browse("");
  assert.equal(top.parent, null);
  assert.ok(top.dirs.length >= 1, "the drives, or the root's folders");
});

// ---------------------------------------------------------------- notes while watching (notes.ts)

test("notes: kept with their screenshot, the newest first, marked done and open again, thrown away with the screenshot; a page's fields checked, the switches the planner's words alone, a screenshot a JPEG within the limit", async () => {
  const { Notes, noteInput, jpegOf, NOTE_IMAGE_MAX } = await import("./notes.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refract-notes-"));
  let clock = Date.parse("2026-12-04T10:00:00Z");
  const notes = new Notes(dir, () => new Date((clock += 1000)));
  const track = { id: "woodkid-run-boy-run", slug: "woodkid-run-boy-run", title: "Run Boy Run" };
  const input = noteInput({ t: 104.25, bar: 53, beat: 2, seed: 789752000, switches: ["held", "nonsense", "held"], planner: "refract-planner 0.3", shot: { preset: "band-right", note: "the band without the voice", held: false }, verdict: "down", text: "  the burst is too dark  " }, track, ["held", "drums"]);
  assert.deepEqual(input, { track: track.id, slug: track.slug, title: track.title, t: 104.25, bar: 53, beat: 2, seed: 789752000, switches: ["held"], planner: "refract-planner 0.3", shot: { preset: "band-right", note: "the band without the voice", held: false }, verdict: "down", text: "the burst is too dark" });
  // (what the song was shown as: kept for the night drive, the concert's note as it always was)
  assert.equal(noteInput({ t: 1, view: "drive" }, track, []).view, "drive");
  assert.ok(!("view" in noteInput({ t: 1, view: "concert" }, track, [])) && !("view" in noteInput({ t: 1, view: "cinema" }, track, [])));
  // (the game's with its level, which nothing else has)
  assert.deepEqual([noteInput({ t: 1, view: "game", level: "expert" }, track, [])].map((n) => [n.view, n.level]), [["game", "expert"]]);
  assert.ok(!("level" in noteInput({ t: 1, view: "game", level: "nightmare" }, track, [])) && !("level" in noteInput({ t: 1, view: "drive", level: "hard" }, track, [])));
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const a = notes.add(input, jpeg), b = notes.add({ ...input, text: "later", verdict: null });
  assert.ok(a.image && !b.image);
  assert.deepEqual(fs.readFileSync(notes.imageOf(a.id)!), jpeg);
  assert.equal(notes.imageOf(b.id), null);
  assert.deepEqual(notes.list().map((n) => n.text), ["later", "the burst is too dark"], "the newest first");
  // kept over a restart
  assert.deepEqual(new Notes(dir).list().map((n) => n.id), [b.id, a.id]);
  notes.setDone(a.id, true); assert.equal(notes.get(a.id)!.done, true);
  notes.setDone(a.id, false); assert.equal(notes.get(a.id)!.done, undefined);
  const img = notes.imageOf(a.id)!;
  assert.ok(notes.remove(a.id) && !fs.existsSync(img) && !notes.remove(a.id));
  // what a screenshot must be
  assert.deepEqual(jpegOf(`data:image/jpeg;base64,${jpeg.toString("base64")}`), jpeg);
  assert.equal(jpegOf(`data:image/png;base64,${jpeg.toString("base64")}`), null, "not a JPEG's data URL");
  assert.equal(jpegOf(`data:image/jpeg;base64,${Buffer.from("not a jpeg").toString("base64")}`), null, "not a JPEG's bytes");
  assert.equal(jpegOf(`data:image/jpeg;base64,${Buffer.concat([jpeg, Buffer.alloc(NOTE_IMAGE_MAX)]).toString("base64")}`), null, "too large");
  assert.equal(jpegOf(undefined), null);
});

test("over HTTP: a note on a moment of a library track, its screenshot served, in the state with the newest first; marked done, removed; a note on no track refused", async () => {
  await withServer(async ({ call }) => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 9, 9]);
    let r = await call("POST", "/api/player/note", { track: "one", t: 61.5, bar: 30, beat: 1, seed: 7, switches: ["held", "carry"], shot: { preset: "wide", note: null, held: false }, verdict: "up", text: "the solo looks right", image: `data:image/jpeg;base64,${jpeg.toString("base64")}` });
    assert.equal(r.status, 200, r.text);
    const note = r.json().note;
    assert.equal(note.title, "Metallica - One");
    assert.deepEqual(note.switches, ["held", "carry"]);
    assert.deepEqual(r.json().notes.map((n: { id: string }) => n.id), [note.id]);
    r = await call("GET", `/api/player/note-image/${note.id}`);
    assert.equal(r.status, 200);
    assert.equal(r.headers["content-type"], "image/jpeg");
    r = await call("GET", "/api/player/state");
    assert.equal(r.json().notes[0].text, "the solo looks right");
    r = await call("POST", "/api/player/notes", { action: "done", id: note.id });
    assert.equal(r.json().notes[0].done, true);
    r = await call("POST", "/api/player/notes", { action: "remove", id: note.id });
    assert.deepEqual(r.json().notes, []);
    assert.equal((await call("GET", `/api/player/note-image/${note.id}`)).status, 404);
    assert.equal((await call("POST", "/api/player/note", { track: "nowhere", t: 1 })).status, 400);
    assert.equal((await call("POST", "/api/player/notes", { action: "remove", id: "n-none" })).status, 400);
  });
});

test("the game's best runs: the best of a song and level by its points, kept over a restart; a run's fields checked, a file with junk in it read for what is good", async () => {
  const { Scores, runOf } = await import("./scores.ts");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refract-scores-")), file = path.join(dir, "scores.json");
  const scores = new Scores(dir, () => new Date("2026-12-23T20:00:00Z"));
  const run = runOf({ score: 48000, timing: 0.77, crashes: 13, longest: 60, razor: 5, close: 80, clean: 200, stars: 9.04, seed: 12, track: "one", level: "expert" })!;
  assert.deepEqual(run, { score: 48000, timing: 0.77, crashes: 13, longest: 60, razor: 5, close: 80, clean: 200, stars: 9.04, seed: 12 });
  assert.equal(scores.keep("one", "expert", run), true);
  assert.equal(scores.keep("one", "expert", { ...run, crashes: 0 }), false, "no more points, no better");
  assert.equal(scores.keep("one", "hard", { ...run, score: 10 }), true, "each level its own");
  assert.equal(scores.keep("one", "expert", { ...run, score: 48001 }), true);
  assert.deepEqual(new Scores(dir).all(), { "one/expert": { ...run, score: 48001, at: "2026-12-23T20:00:00.000Z" }, "one/hard": { ...run, score: 10, at: "2026-12-23T20:00:00.000Z" } });
  // what is no run
  for (const bad of [{}, { ...run, score: "48000" }, { ...run, score: -1 }, { ...run, timing: 1.2 }, { ...run, crashes: Infinity }, { ...run, longest: undefined }, { ...run, clean: 1e12 }]) assert.equal(runOf(bad as Record<string, unknown>), null, JSON.stringify(bad));
  assert.ok(!("stars" in runOf({ ...run, stars: 40, seed: 0.5 })!) && !("seed" in runOf({ ...run, stars: 40, seed: 0.5 })!));
  fs.writeFileSync(file, JSON.stringify({ version: 1, scores: { "one/hard": { ...run, at: "x" }, "one/easy": 7, "two/hard": { score: 1 }, "two/nightmare": { ...run, at: "x" } } }));
  assert.deepEqual(Object.keys(new Scores(dir).all()), ["one/hard"]);
  // a file cut short, or of nothing: none, and it can be kept in again; the one that could not be read is put aside
  for (const [text, aside] of [['{"version":1,"scores":{"one/ha', 1], ["null", 0]] as const) {
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
    fs.writeFileSync(file, text);
    const again = new Scores(dir);
    assert.deepEqual(again.all(), {});
    assert.equal(fs.readdirSync(dir).filter((f) => f.includes(".bad-")).length, aside);
    assert.ok(again.keep("one", "hard", run) && new Scores(dir).of("one", "hard"));
  }
});

test("over HTTP: a run sent up is kept where it is the best and is in the state; one of no track, of no level or that is no run is refused", async () => {
  await withServer(async ({ call }) => {
    const run = { score: 1200, timing: 0.6, crashes: 1, longest: 20, razor: 0, close: 4, clean: 16 };
    let r = await call("POST", "/api/player/score", { ...run, track: "one", level: "hard" });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.json().kept, r.json().best.score], [true, 1200]);
    r = await call("POST", "/api/player/score", { ...run, score: 900, track: "one", level: "hard" });
    assert.deepEqual([r.json().kept, r.json().best.score], [false, 1200]);
    assert.equal((await call("GET", "/api/player/scores")).json().scores["one/hard"].score, 1200);
    assert.equal((await call("GET", "/api/player/state")).json().scores["one/hard"].crashes, 1);
    for (const bad of [{ ...run, track: "nowhere", level: "hard" }, { ...run, track: "one", level: "nightmare" }, { track: "one", level: "hard" }]) assert.equal((await call("POST", "/api/player/score", bad)).status, 400);
  });
});
