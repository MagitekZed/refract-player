// The import queue: the tracks waiting for their song map, analysed one at a time (the analysis takes the whole GPU
// for minutes). It follows the analysis's `@event` lines, so the player can show which stages a track is in and how
// far along the whole queue is.
//
// Two ways to run the analysis (service.ts picks):
//   - `workerAnalyzer`: one `refract worker` kept from one track to the next, its models loaded once, two stages at
//     a time (the stages that use the card, and the ones that run on the CPU). Measured on the owner's machine
//     (2026-11-14): of the 452 s one four-minute track took the old way, about 180 were Python starting eleven times
//     and the models loading again, and the card sat idle for 62% of the run;
//   - `uvAnalyzer`: `refract analyze` as a process per track, a process per stage, one stage after another: how it
//     was, kept behind REFRACT_ANALYSIS_WORKER=0.
//
// Pausing, as well as it can be done. The analysis keeps every finished stage in its cache, and its longest stages
// run two to four minutes:
//   - `pause()` asks the run to stop before its next stage (the stop file): nothing is lost, and it takes effect when
//     the stage in hand ends;
//   - `stop()` ends it now: the stage in hand is lost and runs again on resume, the stages before it are cached;
//   - `resume()` starts where it stopped: the cached stages answer at once.
// The queue is saved on every change. After a restart it comes back paused with whatever was running marked as
// interrupted: the GPU is never taken unasked.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { spawn, execFile, execFileSync, type ChildProcess } from "node:child_process";
import { readJson, writeJson } from "./jsonfile.ts";
import type { Library, Track } from "./library.ts";
import { fullTitle } from "./probe.ts";

/** Seconds of each stage per minute of audio (the medians over the eval tracks' stage records, 2026-11-11), a stage's
 *  own start-up beside it, and the rate assumed for a stage not listed. The queue learns from the runs it sees. */
export const STAGE_RATE: Record<string, number> = {
  prepare: 0.2, separate4: 12, beats: 0.9, structure: 29.1, drums_adtof: 2.8, notes_muscriptor_medium: 24.3,
  notes_muscriptor_vocals: 4.2, notes_basicpitch: 3.5, loudness: 2.4, harmony: 1.1, character: 0.6, voice: 0.7,
};
export const STAGE_OVERHEAD_S = 6, DEFAULT_RATE = 3, DEFAULT_MINUTES = 4;

/** How far through a stage in hand is, as a share of it, by its clock and what it is expected to take: its clock up
 *  to four fifths of the expectation, and from there a slowing approach to the whole that never arrives (a stage is
 *  finished when it says so). The bar used to stop at the expectation: with a show playing the notes ran two and a
 *  half times as long, and the owner watched it "stuck at 90% for almost 2 minutes" (2026-11-14). */
export function stageShare(elapsedS: number, expectedS: number): number {
  const x = expectedS > 0 ? Math.max(0, elapsedS) / expectedS : 1;
  return x <= SHARE_KNEE ? x : SHARE_KNEE + (SHARE_TOP - SHARE_KNEE) * (1 - Math.exp(-(x - SHARE_KNEE) / SHARE_EASE));
}
const SHARE_KNEE = 0.8, SHARE_TOP = 0.99, SHARE_EASE = 1;
/** The card's load: how many times what was expected its stages are taking, from the ones of a track that have
 *  finished (only stages expected to take this long say anything; held between these bounds). A show playing takes
 *  the card too: measured, the separation and the notes then run about 2.4 times as long. */
export const LOAD_MIN_STAGE_S = 20, LOAD_MIN = 0.5, LOAD_MAX = 4;
/** The wait given for a stage that has run past what was expected, as a share of how long it has run: a guess that
 *  grows with the wait and not a number that stands still. */
export const LATE_LEFT = 0.15;
/** The medium profile's stages, for a track's estimate before its own plan is known. */
export const MEDIUM_STAGES = Object.keys(STAGE_RATE);

/** The stages whose time goes with the notes they write and not with the song's length (MuScriptor, on the mix
 *  and on the vocal stem: 18 to 22 s per thousand notes on a free card, and a song holds between 570 and 3,100
 *  notes a minute; analysis/README.md). What they took says how many notes the song has, not how the card is
 *  doing, so the card's load is not read from them; and they are the ones that say how far they have come. */
export const BY_NOTES = new Set(["notes_muscriptor_medium", "notes_muscriptor_vocals"]);

/** How far a stage in hand says it has come: the five-second pieces of the song it has finished, of how many (the
 *  analysis's `progress` events; analysis/refract_analysis/progress.py). The owner's imports of 2026-11-15, watched:
 *  the wait shown was off by up to 249 s on a long, sparse song and a dense one was "late" for five minutes,
 *  because the notes stage was guessed from the song's length. Its bar and its wait go by its pieces instead. */
export interface Pieces {
  done: number; of: number;
  /** the pieces that were finished when the first word of them came, and when that was (ms): the pace is counted
   *  from there */
  base: number; from: number;
  /** when the last piece finished (ms) */
  at: number;
  /** the share of the stage its clock had reached when the pieces began (a model loading): the bar goes on from it */
  lead: number;
}
/** A piece in hand counts for at most this much of itself until the analysis says it is finished; the pace leans
 *  on what was expected as if this many pieces had been timed at it; the bar's start under the pieces is at most
 *  this. */
export const PIECE_HELD = 0.9, PIECES_LEAN = 4, LEAD_TOP = 0.9;

/** A stage with pieces at `nowMs`: its share of itself (never whole before it says so), and the seconds it has
 *  left: the pieces still to come at the pace they have come at. `expectedS` is what the stage was expected to
 *  take, and the pace leans on it at first: a song's opening is often its sparsest part, and its first pieces
 *  come quicker than the rest will. Played back over the four notes stages recorded a second at a time
 *  (2026-11-15), the wait was off by 38 s on average told from the song's length, 16 s from the pieces alone (80 s
 *  at worst, early in two songs) and 14 s leaning so. Without an expectation the pace is the pieces' own. */
export function piecesShare(p: Pieces, nowMs: number, expectedS: number): { share: number; leftS: number } {
  const timed = p.done - p.base, took = p.at - p.from;
  const expected = expectedS > 0 ? (expectedS * 1000) / p.of : 0;
  const per = expected > 0 ? (PIECES_LEAN * expected + took) / (PIECES_LEAN + timed) : timed > 0 ? took / timed : 0;
  const inHand = p.done >= p.of ? 0 : per > 0 ? Math.min(PIECE_HELD, Math.max(0, nowMs - p.at) / per) : 0;
  const f = Math.min(1, (p.done + inHand) / p.of);
  return { share: p.lead + (SHARE_TOP - p.lead) * f, leftS: Math.max(0, p.of - p.done - inHand) * per / 1000 };
}

export type ItemState = "queued" | "running" | "paused" | "failed";
export type StageStatus = "pending" | "cached" | "running" | "ok" | "failed" | "skipped";
export interface StageProgress {
  stage: string; status: StageStatus; runtimeS?: number;
  /** when it started, while it runs (ms) */
  startedAt?: number;
  /** the lane it runs on, where the analysis runs two stages at a time ("gpu" | "cpu") */
  lane?: string;
  /** how far it says it has come, while it runs (a stage that says) */
  pieces?: Pieces;
}
export interface QueueItem {
  id: string;
  state: ItemState;
  stages: StageProgress[];
  error?: string;
}
export interface ItemView extends QueueItem {
  progress: number; etaS: number;
  /** the stage in hand, and the others running beside it (two lanes) */
  stage: string | null; also: string[];
  /** a stage in hand has run past what it was expected to take */
  late: boolean;
  title: string; artist: string;
}
export interface QueueSnapshot {
  /** the queue starts nothing new */
  paused: boolean;
  /** a pause was asked for and takes effect when the stage in hand ends */
  pausing: boolean;
  /** why it is paused, where the queue paused itself */
  note?: string;
  running: string | null;
  items: ItemView[];
  /** the seconds left for everything on the queue that is not failed */
  etaS: number;
}

export interface AnalyzerJob { file: string; slug: string; title: string; out: string; stopFile: string }
export interface AnalyzerProcess { pid?: number; onLine(cb: (line: string) => void): void; onExit(cb: (code: number | null) => void): void; kill(): void }
/** Starts a track's analysis. `idle`: the queue has nothing for it now (a kept worker lets go after a while);
 *  `dispose`: the process is going away; `kind`: which of the two ways it is. */
export type StartAnalyzer = ((job: AnalyzerJob) => AnalyzerProcess) & { idle?: () => void; dispose?: (sync?: boolean) => void; kind?: "worker" | "process" };

/** Why the analysis did not start, for the person at the player. */
export const notStarted = (e: Error, program: string): string => (e as NodeJS.ErrnoException).code === "ENOENT"
  ? `${program} is not installed, or was after Refract was started: close its black window, run setup.cmd, then start Refract again`
  : `could not start the analysis: ${e.message}`;
/** How much of a failed stage's own words is shown: a whole instruction must fit (analysis: cli.py's ERROR_LENGTH). */
const WHY_LENGTH = 600;

/** `uv run refract analyze` in analysis/, its output line by line; killed with its whole tree (each stage is a child).
 *  `command`: another program to run in its place with the same arguments (REFRACT_ANALYZE: a stand-in that speaks the
 *  same `@event` lines, for working on the player without the GPU). */
export function uvAnalyzer(analysisDir: string, command: string[] = ["uv", "run", "refract"], env: Record<string, string> = {}): StartAnalyzer {
  const start: StartAnalyzer = (job) => {
    const [exe, ...pre] = command;
    const child = spawn(exe, [...pre, "analyze", job.file, "--slug", job.slug, "--title", job.title, "--out", job.out, "--events", "--stop-file", job.stopFile],
      { cwd: fs.existsSync(analysisDir) ? analysisDir : undefined, windowsHide: true, env: { ...process.env, ...env, PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" } });
    const lines: ((l: string) => void)[] = [], exits: ((c: number | null) => void)[] = [];
    let buf = "", done = false;
    const feed = (chunk: Buffer) => {
      buf += chunk.toString("utf-8");
      let i: number;
      while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1); for (const cb of lines) cb(line); }
    };
    child.stdout.on("data", feed);
    child.stderr.on("data", feed);
    const finish = (code: number | null) => { if (done) return; done = true; if (buf) { for (const cb of lines) cb(buf); buf = ""; } for (const cb of exits) cb(code); };
    child.on("error", (e) => { for (const cb of lines) cb(notStarted(e, exe)); finish(-1); });
    child.on("close", finish);
    return {
      pid: child.pid,
      onLine: (cb) => { lines.push(cb); },
      onExit: (cb) => { exits.push(cb); },
      kill: () => killTree(child.pid, () => child.kill()),
    };
  };
  start.kind = "process";
  return start;
}

export interface WorkerOptions {
  /** how long the worker is kept, its models loaded, once the queue has nothing for it (ms) */
  lingerMs?: number;
  /** more environment for it (UV_PROJECT_ENVIRONMENT: where its Python packages are) */
  env?: Record<string, string>;
}
/** Half a minute: long enough for the next album to be added, short enough that the card and the RAM the models
 *  hold (several GB of each) are back with the show soon after the last track. */
export const WORKER_LINGER_MS = 30_000;

/** `uv run refract worker` in analysis/, kept from one track to the next: each job is one `analyze` request on its
 *  stdin, and what it answers is passed on as the `@event` lines `refract analyze --events` prints, so the queue
 *  reads both the same way. What it prints on stderr (the `[stage] ...` lines) is passed on as it is.
 *
 *  A job "exits" 0 when the worker answers with its result (a pause included), and not 0 when it refuses the job, is
 *  killed, or dies twice: a worker that ends by itself in the middle of a job (a crash inside a model takes the whole
 *  process) is started again once and given the job again, since what had finished is cached. */
export function workerAnalyzer(analysisDir: string, command: string[] = ["uv", "run", "refract"], opts: WorkerOptions = {}): StartAnalyzer {
  const linger = opts.lingerMs ?? WORKER_LINGER_MS;
  interface Job { id: number; req: string; lines: ((l: string) => void)[]; exits: ((c: number | null) => void)[]; done: boolean; killed: boolean; retried: boolean }
  let child: ChildProcess | null = null, job: Job | null = null, nextId = 0, timer: ReturnType<typeof setTimeout> | null = null;

  const say = (l: string) => { if (job) for (const cb of job.lines) cb(l); };
  const finish = (code: number | null) => { const j = job; if (!j || j.done) return; j.done = true; job = null; for (const cb of j.exits) cb(code); };
  const onProto = (line: string) => {
    let ev: Record<string, unknown>;
    try { ev = JSON.parse(line); } catch { if (line.trim()) say(line.trim()); return; }
    if (!job || ev.id !== job.id) return;          // ready, bye, or the answer to a job that is over
    if (ev.event === "accepted") return;
    if (ev.event === "result") return finish(0);
    if (ev.event === "error") { say(String(ev.error ?? "the analysis refused the track")); return finish(1); }
    const { id: _id, ...rest } = ev;
    say(`@event ${JSON.stringify(rest)}`);
  };
  const lines = (feed: (l: string) => void) => { let buf = ""; return (chunk: Buffer) => { buf += chunk.toString("utf-8"); let i: number; while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1); feed(l); } }; };
  const launch = (): ChildProcess => {
    const [exe, ...pre] = command;
    const c = spawn(exe, [...pre, "worker"], { cwd: fs.existsSync(analysisDir) ? analysisDir : undefined, windowsHide: true, env: { ...process.env, ...(opts.env ?? {}), PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" } });
    child = c;
    c.stdout!.on("data", lines(onProto));
    c.stderr!.on("data", lines((l) => { if (l.trim()) say(l); }));
    c.stdin!.on("error", () => { /* it ended with a request on the way: its close says so */ });
    const gone = (code: number | null) => {
      if (child !== c) return;
      child = null;
      const j = job;
      if (!j) return;
      if (!j.killed && !j.retried) {
        j.retried = true;
        say(`the analysis process ended in the middle of the track (code ${code}); starting it again: what had finished is cached`);
        launch().stdin!.write(j.req);
        return;
      }
      finish(typeof code === "number" && code !== 0 ? code : 1);
    };
    c.on("error", (e) => {
      say(notStarted(e, exe));
      // (a program that is not here is not here a moment later either)
      if (job && (e as NodeJS.ErrnoException).code === "ENOENT") job.retried = true;
      gone(-1);
    });
    c.on("close", gone);
    return c;
  };
  const end = (c: ChildProcess, sync = false) => { if (sync) killTreeSync(c.pid); else killTree(c.pid, () => c.kill()); };

  const start: StartAnalyzer = (j) => {
    if (timer) { clearTimeout(timer); timer = null; }
    const id = ++nextId;
    const mine: Job = { id, req: JSON.stringify({ id, cmd: "analyze", file: j.file, slug: j.slug, title: j.title, out: j.out, stop_file: j.stopFile }) + "\n", lines: [], exits: [], done: false, killed: false, retried: false };
    job = mine;
    (child ?? launch()).stdin!.write(mine.req);
    return {
      get pid() { return child?.pid; },
      onLine: (cb) => { mine.lines.push(cb); },
      onExit: (cb) => { mine.exits.push(cb); },
      // (the worker goes with the job: the stage in hand is inside it. The next job starts another.)
      kill: () => { if (mine.done) return; mine.killed = true; const c = child; if (c) end(c); else finish(1); },
    };
  };
  start.kind = "worker";
  start.idle = () => {
    if (job || !child || timer) return;
    timer = setTimeout(() => {
      timer = null;
      const c = child;
      if (job || !c) return;
      try { c.stdin!.write(`${JSON.stringify({ cmd: "quit" })}\n`); } catch { /* gone already */ }
      // a worker that does not take the hint
      const t = setTimeout(() => { if (child === c) end(c); }, 8000);
      t.unref?.();
    }, linger);
    timer.unref?.();
  };
  start.dispose = (sync = false) => {
    if (timer) { clearTimeout(timer); timer = null; }
    const c = child;
    if (!c) return;
    if (job) job.killed = true;
    end(c, sync);
  };
  return start;
}

/** End a process and its children (the stage in hand is a grandchild). */
export function killTree(pid: number | undefined, fallback: () => void = () => {}): void {
  if (!pid) return fallback();
  if (process.platform === "win32") execFile("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true }, (err) => { if (err) fallback(); });
  else { try { process.kill(-pid, "SIGTERM"); } catch { fallback(); } }
}

/** The same, waited for: for the moment the process itself is going away. */
export function killTreeSync(pid: number | undefined): void {
  if (!pid) return;
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    else process.kill(-pid, "SIGTERM");
  } catch { /* already gone */ }
}

/** Whether a process id still names an analysis this queue could have started (Windows: uv or python by image name). */
function looksLikeOurs(pid: number): boolean {
  try {
    if (process.platform !== "win32") { process.kill(pid, 0); return true; }
    const out = execFileSync("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] }).toString().toLowerCase();
    return /"(uv|python|pythonw)[^"]*\.exe"/.test(out);
  } catch { return false; }
}

interface QueueFile { version: 1; paused: boolean; note?: string; items: { id: string; state: ItemState; error?: string }[]; pid?: number; rates?: Record<string, number>; lanes?: Record<string, string> }

export interface ImporterOptions {
  start: StartAnalyzer;
  /** where the queue's state and its stop file live (the library's folder) */
  dir: string;
  now?: () => number;
  /** called when a track's map is written (the service extracts its cover there) */
  onReady?: (t: Track) => void;
  /** tests: do not look for a process left over from another run */
  noOrphanCheck?: boolean;
}

export class Importer extends EventEmitter {
  private items: QueueItem[] = [];
  private paused = false;
  private pausing = false;
  private note: string | undefined;
  private proc: AnalyzerProcess | null = null;
  private runningId: string | null = null;
  private stopping = false;
  private rates: Record<string, number> = { ...STAGE_RATE };
  /** the lane of each stage in the last plan seen (none: the analysis runs one stage after another) */
  private lanes: Record<string, string> = {};
  /** the card's load as last seen (loadOf): what a track is paced by until its own stages say */
  private load = 1;
  private tail: string[] = [];
  /** each failed stage's own error, this run: what the track's message says (the run's last line is its banner) */
  private failures = new Map<string, string>();
  private readonly file: string;
  readonly stopFile: string;
  private readonly now: () => number;
  private readonly lib: Library;
  private readonly opts: ImporterOptions;

  constructor(lib: Library, opts: ImporterOptions) {
    super();
    this.lib = lib; this.opts = opts;
    this.now = opts.now ?? Date.now;
    this.file = path.join(opts.dir, "queue.json");
    this.stopFile = path.join(opts.dir, "stop-analysis");
    const saved = readJson<QueueFile | null>(this.file, null);
    if (saved) {
      this.rates = { ...STAGE_RATE, ...(saved.rates ?? {}) };
      this.lanes = { ...(saved.lanes ?? {}) };
      // a track taken out of the library, or analysed by other means since, is no longer on the queue
      this.items = saved.items.filter((x) => { const t = lib.get(x.id); return !!t && !t.builtin && t.status !== "ready"; })
        .map((x) => ({ id: x.id, state: x.state === "running" ? "paused" : x.state, stages: [], ...(x.error ? { error: x.error } : {}) }));
      const interrupted = saved.items.some((x) => x.state === "running");
      if (interrupted && saved.pid && !opts.noOrphanCheck && looksLikeOurs(saved.pid)) killTree(saved.pid);
      const unfinished = this.items.some((x) => x.state === "queued" || x.state === "paused");
      this.paused = saved.paused || unfinished;
      this.note = interrupted ? "interrupted by a restart: what had finished is cached" : unfinished && !saved.paused ? "paused after a restart" : saved.note;
      for (const x of this.items) lib.update(x.id, { status: x.state === "failed" ? "failed" : x.state === "paused" ? "paused" : "queued" });
      if (!this.paused) this.note = undefined;
      this.save();
    }
  }

  // ---------------------------------------------------------------- what the player asks

  /** Put tracks on the queue (those that are not ready and not on it already), and start if nothing holds it. */
  enqueue(ids: string[]): void {
    for (const id of ids) {
      const t = this.lib.get(id);
      if (!t || t.builtin || t.status === "ready" || this.items.some((x) => x.id === id)) continue;
      this.items.push({ id, state: "queued", stages: [] });
      this.lib.update(id, { status: "queued", error: undefined });
    }
    this.changed();
    this.pump();
  }

  /** Stop before the next stage: nothing is lost. With nothing running, the queue simply holds. */
  pause(): void {
    if (this.proc) { this.pausing = true; try { fs.mkdirSync(path.dirname(this.stopFile), { recursive: true }); fs.writeFileSync(this.stopFile, "pause\n"); } catch { /* then it is a stop at the track's end */ } }
    else this.paused = true;
    this.note = undefined;
    this.changed();
  }

  /** Stop now: the stage in hand is lost and runs again on resume. */
  stop(): void {
    this.paused = true; this.pausing = false; this.note = undefined;
    if (this.proc) { this.stopping = true; this.proc.kill(); }
    this.changed();
  }

  resume(): void {
    this.paused = false; this.pausing = false; this.note = undefined;
    this.clearStopFile();
    this.changed();
    this.pump();
  }

  /** Try a failed track again (its finished stages are cached; the failed one runs again). */
  retry(id: string): void {
    const x = this.items.find((i) => i.id === id);
    if (!x) return this.enqueue([id]);
    if (x.state !== "failed") return;
    x.state = "queued"; delete x.error; x.stages = [];
    this.lib.update(id, { status: "queued", error: undefined });
    this.changed();
    this.pump();
  }

  /** Take a track off the queue (ending its run if it is the one in hand). It stays in the library, not analysed. */
  remove(id: string): void {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return;
    const running = this.runningId === id && this.proc;
    this.items.splice(i, 1);
    const t = this.lib.get(id);
    if (t && t.status !== "ready") this.lib.update(id, { status: "idle", error: undefined });
    if (running) this.proc!.kill();      // its exit finds the item gone and moves on
    this.changed();
  }

  /** Move a waiting track to another place on the queue (0 is next). The one in hand stays in hand. */
  move(id: string, to: number): void {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return;
    const [x] = this.items.splice(i, 1);
    const first = this.items.findIndex((y) => y.state !== "running");
    const lo = first < 0 ? this.items.length : first;
    this.items.splice(Math.max(lo, Math.min(this.items.length, to)), 0, x);
    this.changed();
  }

  /** End the child, if any, without touching the queue's state (the process is going away): the saved queue still
   *  says it was running, so the next start brings it back paused and marked as interrupted. */
  dispose(sync = false): void {
    const proc = this.proc;
    this.proc = null;      // its exit is no longer this queue's news
    if (proc) { if (sync) killTreeSync(proc.pid); else proc.kill(); }
    // (a worker kept between tracks has no run in hand to be found by)
    this.opts.start.dispose?.(sync);
  }

  get busy(): boolean { return !!this.proc; }

  // ---------------------------------------------------------------- the run

  private pump(): void {
    if (this.proc) return;
    const x = this.paused ? undefined : this.items.find((i) => i.state === "paused" || i.state === "queued");
    if (!x) return void this.opts.start.idle?.();
    const t = this.lib.get(x.id);
    if (!t) { this.items = this.items.filter((i) => i !== x); this.changed(); return this.pump(); }
    if (!t.source || !fs.existsSync(t.source)) { this.fail(x, `the file is gone: ${t.source || "(no path)"}`); return this.pump(); }
    this.clearStopFile();
    x.state = "running"; x.stages = []; delete x.error;
    this.runningId = x.id; this.stopping = false; this.tail = []; this.failures = new Map();
    this.lib.update(x.id, { status: "analysing", error: undefined });
    const job: AnalyzerJob = { file: t.source, slug: t.slug, title: fullTitle(t), out: this.lib.mapPathFor(t.slug), stopFile: this.stopFile };
    fs.mkdirSync(path.dirname(job.out), { recursive: true });
    let sawPaused = false, done: { map?: string } | null = null;
    const proc = this.opts.start(job);
    this.proc = proc;
    this.changed();
    proc.onLine((line) => {
      if (!line.startsWith("@event ")) { if (line.trim()) { this.tail.push(line.trim()); if (this.tail.length > 12) this.tail.shift(); } return; }
      let ev: Record<string, unknown>;
      try { ev = JSON.parse(line.slice(7)); } catch { return; }
      if (ev.event === "track") {
        const plan = (ev.plan as { stage: string; action: string; lane?: string }[]) ?? [];
        x.stages = plan.map((p) => ({ stage: p.stage, status: p.action === "cached" ? "cached" : "pending", ...(p.lane ? { lane: p.lane } : {}) }));
        this.lanes = Object.fromEntries(plan.filter((p) => p.lane).map((p) => [p.stage, p.lane!]));
        if (typeof ev.work_dir === "string") this.lib.update(x.id, { entryDir: ev.work_dir });
      } else if (ev.event === "stage") {
        const s = x.stages.find((y) => y.stage === ev.stage) ?? (x.stages.push({ stage: String(ev.stage), status: "pending" }), x.stages[x.stages.length - 1]);
        if (ev.status === "start") { s.status = "running"; s.startedAt = this.now(); }
        else if (ev.status === "cached") s.status = "cached";
        else {
          s.status = ev.status === "ok" ? "ok" : ev.status === "skipped" ? "skipped" : "failed";
          if (typeof ev.runtime_s === "number") { s.runtimeS = ev.runtime_s; if (s.status === "ok") this.learn(s.stage, ev.runtime_s, t.durationS); }
          this.load = this.loadOf(x, t.durationS) ?? this.load;
          if (s.status === "failed" && typeof ev.error === "string") { this.tail.push(`${s.stage}: ${ev.error}`); this.failures.set(s.stage, ev.error); }
          delete s.startedAt; delete s.pieces;
        }
      } else if (ev.event === "progress") {
        // a stage in hand says how far it has come: so many of its pieces finished
        const s = x.stages.find((y) => y.stage === ev.stage);
        const n = Number(ev.done), of = Number(ev.of);
        if (s && s.status === "running" && Number.isInteger(n) && Number.isInteger(of) && of > 0 && n >= 0 && n <= of) {
          const at = this.now(), p = s.pieces;
          if (p && p.of === of && n > 0) { if (n > p.done) { p.done = n; p.at = at; } }
          else {
            // the first word of them, or none finished again (the stage begun again, on the CPU after the card
            // failed): the bar goes on from where it stood
            const e = this.expected(s.stage, t.durationS) * (s.lane === "gpu" ? this.loadOf(x, t.durationS) ?? this.load : 1);
            const stood = p ? piecesShare(p, at, e).share : stageShare(Math.max(0, (at - (s.startedAt ?? at)) / 1000), e);
            s.pieces = { done: n, of, base: n, from: at, at, lead: Math.min(LEAD_TOP, stood) };
          }
        }
      } else if (ev.event === "paused") sawPaused = true;
      else if (ev.event === "done") done = { map: typeof ev.map === "string" ? ev.map : undefined };
      // (a stage's end is saved: what the queue learned from it outlives a restart)
      this.changed(ev.event === "stage" && ev.status !== "start" && ev.status !== "cached");
    });
    proc.onExit((code) => {
      if (this.proc !== proc) return;
      this.proc = null; this.runningId = null;
      const stopped = this.stopping; this.stopping = false;
      const asked = this.pausing; this.pausing = false;
      this.clearStopFile();
      const here = this.items.includes(x);
      for (const s of x.stages) if (s.status === "running") { s.status = "pending"; delete s.startedAt; delete s.pieces; }
      if (!here) { /* removed while it ran */ }
      else if (stopped || sawPaused) { x.state = "paused"; this.lib.update(x.id, { status: "paused" }); this.paused = true; }
      else if (done && code === 0) {
        const failed = x.stages.filter((s) => s.status === "failed").map((s) => s.stage);
        // (why: the failed stages' own errors; the run's last line where none said, which is its closing banner when
        // it ran on: Stiff Kittens, 2026-11-17, "structure failed (=== ...: run finished in 362s wall clock)")
        const why = failed.map((st) => this.failures.get(st)).filter((e): e is string => !!e);
        if (failed.length) this.fail(x, `the analysis could not finish: ${failed.join(", ")} failed${why.length ? ` (${[...new Set(why)].join("; ").slice(0, WHY_LENGTH)})` : this.tail.length ? ` (${this.tail[this.tail.length - 1].slice(0, 200)})` : ""}`);
        else {
          this.items = this.items.filter((i) => i !== x);
          const ready = this.lib.update(x.id, { status: "ready", map: (done as { map?: string }).map ?? job.out, error: undefined });
          if (ready) { try { this.opts.onReady?.(ready); } catch { /* the cover is a nicety */ } }
          if (asked) this.paused = true;     // the pause that was asked for landed on the track's end
        }
      } else this.fail(x, this.lastWord() ?? `the analysis ended with code ${code}`);
      this.changed();
      this.pump();
    });
  }

  /** What a run that died said last: its closing line, the banners and the traceback's frame lines passed over. */
  private lastWord(): string | null {
    const said = this.tail.filter((l) => !/^(===|profile |Traceback|\[assemble\]|File "|\s)/.test(l));
    const line = said[said.length - 1] ?? this.tail[this.tail.length - 1];
    return line ? line.slice(0, WHY_LENGTH) : null;
  }

  private fail(x: QueueItem, error: string): void {
    x.state = "failed"; x.error = error;
    this.lib.update(x.id, { status: "failed", error });
    this.changed();
  }

  private clearStopFile(): void { try { fs.rmSync(this.stopFile, { force: true }); } catch { /* a stale stop file is cleared before the next run too */ } }

  /** A stage's rate learned from a run: three parts what was known, one part what was seen. */
  private learn(stage: string, runtimeS: number, durationS: number): void {
    if (!(durationS > 30)) return;
    const seen = Math.max(0, runtimeS - STAGE_OVERHEAD_S) / (durationS / 60);
    const had = this.rates[stage] ?? DEFAULT_RATE;
    this.rates[stage] = Math.round((0.75 * had + 0.25 * seen) * 100) / 100;
  }

  // ---------------------------------------------------------------- what the player shows

  /** The seconds a stage is expected to take for a track of this length. */
  expected(stage: string, durationS: number): number {
    return (this.rates[stage] ?? DEFAULT_RATE) * ((durationS > 0 ? durationS : DEFAULT_MINUTES * 60) / 60) + STAGE_OVERHEAD_S;
  }

  /** The card's load by a track's own finished stages (null: none of them says yet): the ones whose time goes with
   *  the song's length. A notes stage that took four times what was expected is a song with four times the notes. */
  private loadOf(x: QueueItem, durationS: number): number | null {
    let took = 0, expected = 0;
    for (const s of x.stages) {
      if (s.lane !== "gpu" || s.status !== "ok" || typeof s.runtimeS !== "number" || BY_NOTES.has(s.stage)) continue;
      const e = this.expected(s.stage, durationS);
      if (e < LOAD_MIN_STAGE_S) continue;
      took += s.runtimeS; expected += e;
    }
    return expected > 0 ? Math.min(LOAD_MAX, Math.max(LOAD_MIN, took / expected)) : null;
  }

  private view(x: QueueItem): ItemView {
    const t = this.lib.get(x.id);
    const dur = t?.durationS ?? 0;
    const load = this.loadOf(x, dur) ?? this.load;
    // before the run has said what is cached, every stage of the profile is assumed to be ahead (on the lanes of
    // the last plan seen)
    const stages: StageProgress[] = x.stages.length ? x.stages : MEDIUM_STAGES.map((stage) => ({ stage, status: "pending" as StageStatus, ...(this.lanes[stage] ? { lane: this.lanes[stage] } : {}) }));
    let total = 0, done = 0, late = false;
    const running: string[] = [], left: Record<string, number> = {};
    for (const s of stages) {
      if (s.status === "cached") continue;
      // the stage's weight in the bar is what it was expected to take; what it is expected to take as things are
      // is that at the card's pace, for a stage on the card's lane
      const e = this.expected(s.stage, dur), now = e * (s.lane === "gpu" ? load : 1);
      let d = 0, wait = now;
      if (s.status === "ok" || s.status === "failed" || s.status === "skipped") { d = e; wait = 0; }
      else if (s.status === "running") {
        running.push(s.stage);
        // a stage in hand counts by its own clock, and never as finished before it says so; one that says how far
        // it has come counts by that, and waits for the pieces it has left: it is slow or quick, never late
        const elapsed = Math.max(0, (this.now() - (s.startedAt ?? this.now())) / 1000);
        const said = s.pieces ? piecesShare(s.pieces, this.now(), now) : null;
        d = e * (said ? said.share : stageShare(elapsed, now));
        if (said) wait = said.leftS;
        else {
          wait = now - elapsed;
          if (wait <= 0) { late = true; wait = LATE_LEFT * elapsed; }
        }
      }
      total += e; done += d;
      left[s.lane ?? ""] = (left[s.lane ?? ""] ?? 0) + wait;
    }
    // the work is all of it; the wait is the longer lane's (one lane, where the stages run one after another)
    const progress = x.stages.length && total === 0 ? 1 : total > 0 ? done / total : 0;
    return { ...x, stages: x.stages, progress: Math.round(progress * 1000) / 1000, etaS: Math.max(0, Math.round(Math.max(0, ...Object.values(left)))), stage: running[0] ?? null, also: running.slice(1), late, title: t?.title ?? x.id, artist: t?.artist ?? "" };
  }

  snapshot(): QueueSnapshot {
    const items = this.items.map((x) => this.view(x));
    return {
      paused: this.paused, pausing: this.pausing, ...(this.note ? { note: this.note } : {}), running: this.runningId, items,
      etaS: items.filter((x) => x.state !== "failed").reduce((a, x) => a + x.etaS, 0),
    };
  }

  private changed(save = true): void {
    if (save) this.save();
    this.emit("change");
  }

  private save(): void {
    const out: QueueFile = { version: 1, paused: this.paused, ...(this.note ? { note: this.note } : {}), items: this.items.map((x) => ({ id: x.id, state: x.state, ...(x.error ? { error: x.error } : {}) })), ...(this.proc?.pid ? { pid: this.proc.pid } : {}), rates: this.rates, ...(Object.keys(this.lanes).length ? { lanes: this.lanes } : {}) };
    try { writeJson(this.file, out); } catch (e) { this.emit("warning", String((e as Error).message ?? e)); }
  }
}
