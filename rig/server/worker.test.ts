// The analysis as a worker kept from one track to the next (importer.ts: workerAnalyzer), against a stand-in process
// that speaks `refract worker`'s lines: what is tested is the keeping (one process for two tracks, let go once the
// queue is idle), the translation into the `@event` lines the queue reads, and what happens when it dies or is killed.
// And which way the service runs the analysis, with which Python environment.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { workerAnalyzer, uvAnalyzer, type AnalyzerJob, type StartAnalyzer } from "./importer.ts";
import { analyzerFor, analysisEnv } from "./service.ts";
import { configHomes, resolvePaths, type PlayerPaths } from "./paths.ts";

/** `refract worker`, as far as the queue's side can tell: ready, then one request per line. What it does with a
 *  track is in the track's slug. */
const STAND_IN = String.raw`
import fs from "node:fs";
import readline from "node:readline";
const say = (o) => process.stdout.write(JSON.stringify(o) + "\n");
let nth = 0;
say({ event: "ready", device: "auto" });
const rl = readline.createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const req = JSON.parse(line);
  if (req.cmd === "quit") { say({ id: req.id, event: "bye" }); process.exit(0); }
  nth++;
  say({ id: req.id, event: "accepted", cmd: req.cmd });
  say({ id: req.id, event: "track", slug: req.slug, pid: process.pid, nth, argv: process.argv.slice(2), venv: process.env.UV_PROJECT_ENVIRONMENT ?? null,
        stop_file: req.stop_file, plan: [{ stage: "beats", action: "run", lane: "gpu" }, { stage: "loudness", action: "run", lane: "cpu" }] });
  if (req.slug === "refuse") return say({ id: req.id, event: "error", error: "FileNotFoundError: audio file not found" });
  if (req.slug === "hang") return;
  if (req.slug === "crash-always") process.exit(3);
  if (req.slug === "crash-once" && !fs.existsSync(req.out + ".crashed")) { fs.writeFileSync(req.out + ".crashed", "x"); process.exit(3); }
  process.stderr.write("[beats] ok on cuda in 1.0s\n");
  say({ id: req.id, event: "stage", stage: "beats", status: "start" });
  say({ id: req.id, event: "stage", stage: "loudness", status: "start" });
  say({ id: req.id, event: "progress", stage: "beats", done: 3, of: 46 });
  say({ id: req.id, event: "stage", stage: "beats", status: "ok", runtime_s: 1 });
  say({ id: req.id, event: "stage", stage: "loudness", status: "ok", runtime_s: 2 });
  fs.writeFileSync(req.out, "{}");
  say({ id: req.id, event: "done", slug: req.slug, map: req.out });
  say({ id: req.id, event: "result", map: req.out });
});
rl.on("close", () => process.exit(0));
`;

/** Every worker a test started is ended with the test, passed or failed: a stand-in left alive holds the test run open. */
const started: StartAnalyzer[] = [];
afterEach(() => { for (const s of started.splice(0)) s.dispose?.(true); });

function fixture(opts: { lingerMs?: number; env?: Record<string, string> } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refract-worker-"));
  const script = path.join(dir, "stand-in.mjs");
  fs.writeFileSync(script, STAND_IN);
  const start = workerAnalyzer(path.join(dir, "analysis"), [process.execPath, script], opts);
  started.push(start);
  const job = (slug: string): AnalyzerJob => ({ file: path.join(dir, `${slug}.mp3`), slug, title: `Some Band - ${slug}`, out: path.join(dir, `${slug}.json`), stopFile: path.join(dir, "stop-analysis") });
  return { dir, start, job };
}

interface Ran { lines: string[]; events: Record<string, unknown>[]; code: number | null; track: Record<string, unknown> | undefined }
/** Start a job and wait for its exit. `during`: called at its first line (the job is in hand). */
function run(start: StartAnalyzer, job: AnalyzerJob, during?: (proc: ReturnType<StartAnalyzer>) => void): Promise<Ran> {
  return new Promise((resolve) => {
    const lines: string[] = [];
    const proc = start(job);
    let told = false;
    proc.onLine((l) => { lines.push(l); if (!told && during) { told = true; during(proc); } });
    const over = (code: number | null) => {
      clearTimeout(late);
      const events = lines.filter((l) => l.startsWith("@event ")).map((l) => JSON.parse(l.slice(7)) as Record<string, unknown>);
      resolve({ lines, events, code, track: events.find((e) => e.event === "track") });
    };
    // (a job that never ends is a test that fails on what it then finds, not one that hangs)
    const late = setTimeout(() => { start.dispose?.(true); over(NEVER); }, 6000);
    proc.onExit(over);
  });
}
/** The exit code of a job that did not end. */
const NEVER = -999;

const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function until(what: () => boolean, ms = 8000): Promise<boolean> {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (what()) return true; await new Promise((r) => setTimeout(r, 25)); }
  return what();
}

test("the worker is kept from one track to the next, and its answers reach the queue as the lines it already reads", async () => {
  const { start, job } = fixture({ env: { UV_PROJECT_ENVIRONMENT: "G:/somewhere/venv" } });
  assert.equal(start.kind, "worker");
  const a = await run(start, job("first"));
  assert.equal(a.code, 0);
  assert.deepEqual(a.events.map((e) => e.event), ["track", "stage", "stage", "progress", "stage", "stage", "done"], "the worker's own bookkeeping (accepted, result) is not the queue's");
  assert.deepEqual(a.events[3], { event: "progress", stage: "beats", done: 3, of: 46 }, "how far a stage has come reaches the queue as it was said");
  assert.ok(a.events.every((e) => !("id" in e)), "nor is the request's number");
  assert.deepEqual(a.track!.argv, ["worker"]);
  assert.equal(a.track!.venv, "G:/somewhere/venv", "the Python environment it was given");
  assert.equal(a.track!.stop_file, job("first").stopFile, "the file a pause is asked with");
  assert.deepEqual((a.track!.plan as { lane: string }[]).map((p) => p.lane), ["gpu", "cpu"]);
  assert.ok(a.lines.includes("[beats] ok on cuda in 1.0s"), "what it prints is passed on");
  assert.equal(a.events.at(-1)!.map, job("first").out);
  const b = await run(start, job("second"));
  assert.equal(b.code, 0);
  assert.equal(b.track!.pid, a.track!.pid, "the same process: its models are loaded once");
  assert.equal(b.track!.nth, 2);
  start.dispose!(true);
  assert.ok(await until(() => !alive(a.track!.pid as number)));
});

test("a job the worker refuses fails with what it said, and the worker stays", async () => {
  const { start, job } = fixture();
  const a = await run(start, job("first"));
  const r = await run(start, job("refuse"));
  assert.notEqual(r.code, 0);
  assert.ok(r.lines.includes("FileNotFoundError: audio file not found"), r.lines.join(" | "));
  const b = await run(start, job("second"));
  assert.equal(b.code, 0); assert.equal(b.track!.pid, a.track!.pid);
  start.dispose!(true);
});

test("a worker that dies in the middle of a track is started again once and given the track again", async () => {
  const { start, job } = fixture();
  const a = await run(start, job("first"));
  const c = await run(start, job("crash-once"));
  assert.equal(c.code, 0, "the second go finished it");
  assert.ok(c.lines.some((l) => /starting it again/.test(l)), c.lines.join(" | "));
  const tracks = c.events.filter((e) => e.event === "track");
  assert.equal(tracks.length, 2, "the job was given twice");
  assert.equal(tracks[0].pid, a.track!.pid); assert.notEqual(tracks[1].pid, a.track!.pid, "to a new process");
  // one that dies every time is not started for ever
  const d = await run(start, job("crash-always"));
  assert.equal(d.code, 3);
  assert.equal(d.events.filter((e) => e.event === "track").length, 2, "twice, no more");
  // and the queue's next track gets a worker all the same
  const b = await run(start, job("second"));
  assert.equal(b.code, 0);
  start.dispose!(true);
});

test("killing a job ends the worker with it, without a second go; the next job starts another", async () => {
  const { start, job } = fixture();
  let pid = 0;
  const h = await run(start, job("hang"), (proc) => { pid = proc.pid!; proc.kill(); });
  assert.notEqual(h.code, 0);
  assert.ok(pid > 0);
  assert.equal(h.events.filter((e) => e.event === "track").length, 1, "a stop is not a crash: nothing is started again");
  assert.ok(await until(() => !alive(pid)), "the process is gone");
  const b = await run(start, job("second"));
  assert.equal(b.code, 0); assert.notEqual(b.track!.pid, pid);
  // the server going away takes a job in hand with it
  const gone = run(start, job("hang"), () => start.dispose!(true));
  assert.notEqual((await gone).code, 0);
  assert.ok(await until(() => !alive(b.track!.pid as number)));
});

test("an idle worker is let go after a while; a track that comes first keeps it", async () => {
  const { start, job } = fixture({ lingerMs: 150 });
  const a = await run(start, job("first"));
  const pid = a.track!.pid as number;
  start.idle!();
  const b = await run(start, job("second"));        // inside the wait
  assert.equal(b.track!.pid, pid, "it was still there");
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(alive(pid), true, "and the wait that was running is off: it is not let go under a queue that has work");
  start.idle!();
  assert.ok(await until(() => !alive(pid)), "let go: the card and the RAM are back");
  const c = await run(start, job("third"));
  assert.equal(c.code, 0); assert.notEqual(c.track!.pid, pid, "the next track starts a new one");
  // idle with a job in hand does nothing
  let during = 0;
  const h = run(start, job("hang"), (proc) => { start.idle!(); during = proc.pid!; setTimeout(() => proc.kill(), 500); });
  await new Promise((r) => setTimeout(r, 380));
  assert.equal(alive(during), true, "a worker with a track in hand is never let go");
  await h;
});

test("where songs are kept: as the environment says, else the local configuration, else a folder of the user's own; a configuration that does not read is told of", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refract-home-")), repo = path.join(dir, "repo"), file = path.join(repo, "analysis", "tracks.local.json");
  fs.mkdirSync(path.join(repo, "analysis"), { recursive: true });
  const usual = path.join(os.homedir(), "RefractSongs");
  const none = resolvePaths({}, repo);
  assert.deepEqual([none.workDir, none.libraryDir, none.trouble, none.evalTracks], [usual, path.join(usual, "library"), undefined, {}]);
  // (with the mark Notepad may put at its head)
  fs.writeFileSync(file, "\uFEFF" + JSON.stringify({ tracks: {}, work_dir: "D:/Songs" }));
  assert.equal(resolvePaths({}, repo).workDir, "D:/Songs");
  assert.equal(resolvePaths({ REFRACT_WORK_DIR: "E:/Else" }, repo).workDir, "E:/Else");
  fs.writeFileSync(file, '{ "work_dir": "D:\\Songs" }'.replace("\\\\", "\\"));
  const bad = resolvePaths({}, repo);
  assert.equal(bad.workDir, usual); assert.match(bad.trouble ?? "", /forward slashes/);
  // (the folder three above is asked only for a git worktree of this checkout)
  assert.deepEqual(configHomes("C:/a/b/c/Refract"), ["C:/a/b/c/Refract"]);
  const tree = path.join(dir, ".claude", "worktrees", "x");
  assert.deepEqual(configHomes(tree), [tree, dir]);
});

test("which way the analysis runs, and with which Python environment", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "refract-way-"));
  const repo = path.join(dir, "repo"), venv = path.join(dir, "ssd", "venv");
  fs.mkdirSync(path.join(repo, "analysis"), { recursive: true });
  fs.writeFileSync(path.join(repo, "analysis", "tracks.local.json"), JSON.stringify({ tracks: {}, work_dir: path.join(dir, "work"), venv }));
  const paths: PlayerPaths = resolvePaths({}, repo);
  assert.equal(paths.venv, venv, "the folder the local configuration names");
  assert.deepEqual(analysisEnv(paths, {}), {}, "a folder that is not there is not handed to uv, which would build an environment in it");
  fs.mkdirSync(venv, { recursive: true });
  assert.deepEqual(analysisEnv(paths, {}), { UV_PROJECT_ENVIRONMENT: venv });
  assert.deepEqual(analysisEnv(paths, { UV_PROJECT_ENVIRONMENT: "elsewhere" }), {}, "the process's own setting stands");
  assert.deepEqual(analysisEnv({ ...paths, venv: null }, {}), {});
  assert.equal(analyzerFor(paths, {}).kind, "worker", "kept between tracks, unless asked otherwise");
  assert.equal(analyzerFor(paths, { REFRACT_ANALYSIS_WORKER: "0" }).kind, "process", "the switch: a process per track and per stage, as it was");
  assert.equal(analyzerFor(paths, { REFRACT_ANALYZE: "node|stand-in.mjs" }).kind, "process", "a stand-in for refract analyze is run as refract analyze");
  assert.equal(uvAnalyzer(paths.analysisDir).kind, "process");
});
