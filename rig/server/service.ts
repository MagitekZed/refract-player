// The player's service: the library, the import queue and the playlists as one thing the HTTP layer (and later a
// desktop shell's main process) talks to. Nothing here knows about HTTP or about the page.
import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { Library, type Track } from "./library.ts";
import { Importer, uvAnalyzer, workerAnalyzer, type QueueSnapshot, type StartAnalyzer } from "./importer.ts";
import { Playlists, type Playlist } from "./playlists.ts";
import { Notes, type Note } from "./notes.ts";
import { Scores, type Score } from "./scores.ts";
import { probe, scan, isAudio, isNetworkPath, type Found, type Meta } from "./probe.ts";
import { resolvePaths, type PlayerPaths } from "./paths.ts";
import { findCover, extractCover } from "../src/cover-source.ts";
import type { FetchJob } from "./fetch.ts";

export interface PlayerState { tracks: Track[]; playlists: Playlist[]; queue: QueueSnapshot; libraryDir: string; analysis: boolean; /** the notes written while watching, the newest first (notes.ts) */ notes: Note[]; /** the game's best runs, by song and level (scores.ts) */ scores: Record<string, Score>; /** the links being fetched (fetch.ts; the HTTP layer adds them) */ fetches?: FetchJob[]; /** what is wrong with the local configuration, if anything (paths.ts) */ trouble?: string; /** links can be fetched here: yt-dlp is installed (the HTTP layer says) */ links?: boolean }

export interface ServiceOptions { paths?: PlayerPaths; start?: StartAnalyzer; probe?: (file: string) => Promise<Meta>; noOrphanCheck?: boolean }

/** What the analysis's process is given beyond this one's environment: where its Python packages are. */
export function analysisEnv(paths: PlayerPaths, env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return paths.venv && !env.UV_PROJECT_ENVIRONMENT && fs.existsSync(paths.venv) ? { UV_PROJECT_ENVIRONMENT: paths.venv } : {};
}

/** How the analysis is run: a worker kept from one track to the next (importer.ts), unless REFRACT_ANALYSIS_WORKER=0
 *  asks for a process per track and per stage, as it was, or REFRACT_ANALYZE names a stand-in for `refract analyze`.
 *  Its Python environment is the one the local configuration names, if that folder is there (uv would otherwise
 *  build one in it, gigabytes, in the middle of an import) and UV_PROJECT_ENVIRONMENT does not say already. */
export function analyzerFor(paths: PlayerPaths, env: NodeJS.ProcessEnv = process.env): StartAnalyzer {
  const more = analysisEnv(paths, env);
  if (env.REFRACT_ANALYZE) return uvAnalyzer(paths.analysisDir, env.REFRACT_ANALYZE.split("|"), more);
  return env.REFRACT_ANALYSIS_WORKER === "0" ? uvAnalyzer(paths.analysisDir, undefined, more) : workerAnalyzer(paths.analysisDir, undefined, { env: more });
}

export class PlayerService extends EventEmitter {
  readonly paths: PlayerPaths;
  readonly library: Library;
  readonly importer: Importer;
  readonly playlists: Playlists;
  readonly notes: Notes;
  readonly scores: Scores;
  private readonly probeFile: (file: string) => Promise<Meta>;

  constructor(opts: ServiceOptions = {}) {
    super();
    this.paths = opts.paths ?? resolvePaths();
    fs.mkdirSync(this.paths.libraryDir, { recursive: true });
    this.library = new Library(this.paths);
    this.playlists = new Playlists(this.paths.libraryDir);
    this.notes = new Notes(this.paths.libraryDir);
    this.scores = new Scores(this.paths.libraryDir);
    this.probeFile = opts.probe ?? probe;
    this.importer = new Importer(this.library, {
      start: opts.start ?? analyzerFor(this.paths), dir: this.paths.libraryDir, noOrphanCheck: opts.noOrphanCheck,
      onReady: (t) => this.takeCover(t),
    });
    this.importer.on("change", () => this.emit("change"));
  }

  state(): PlayerState {
    return { tracks: this.library.list(), playlists: this.playlists.list(), queue: this.importer.snapshot(), libraryDir: this.paths.libraryDir, analysis: !!this.paths.workDir, notes: this.notes.list(), scores: this.scores.all(), ...(this.paths.trouble ? { trouble: this.paths.trouble } : {}) };
  }

  /** The audio files at a path (a folder, walked, or one file), each marked if it is in the library already. */
  scan(target: string): { files: (Found & { inLibrary: boolean })[]; truncated: boolean; error?: string } {
    const r = scan(target.trim().replace(/^"|"$/g, ""));
    return { ...r, files: r.files.map((f) => ({ ...f, inLibrary: !!this.library.bySource(f.path) })) };
  }

  /** Add files to the library and put them on the import queue. Their tags are read first (a tenth of a second each). */
  async add(files: string[]): Promise<{ added: Track[]; already: Track[]; rejected: string[] }> {
    const added: Track[] = [], already: Track[] = [], rejected: string[] = [];
    // (one time for the whole batch: "recently added" then keeps an album in its own order)
    const now = new Date();
    for (const f of files) {
      if (isNetworkPath(f)) { rejected.push(f); continue; }
      const file = path.resolve(f);
      if (!isAudio(file) || !fs.existsSync(file)) { rejected.push(f); continue; }
      const had = this.library.bySource(file);
      if (had) { already.push(had); continue; }
      const meta = await this.probeFile(file);
      const r = this.library.add(file, meta, now);
      (r.added ? added : already).push(r.track);
    }
    // a track already known but never analysed goes on the queue too
    this.importer.enqueue([...added, ...already.filter((t) => t.status === "idle" || t.status === "failed")].map((t) => t.id));
    this.emit("change");
    return { added, already, rejected };
  }

  /** Take a track out of the library (and off the queue and every playlist). Its file and its cache stay. */
  removeTrack(id: string): boolean {
    const t = this.library.get(id);
    if (!t || t.builtin) return false;
    this.importer.remove(id);
    this.playlists.dropTrack(id);
    const ok = this.library.remove(id);
    this.emit("change");
    return ok;
  }

  /** Change a track's names as the library shows them (the file's tags are not written). */
  rename(id: string, patch: { title?: string; artist?: string; album?: string }): Track | undefined {
    const clean: { title?: string; artist?: string; album?: string } = {};
    if (typeof patch.title === "string" && patch.title.trim()) clean.title = patch.title.trim();
    if (typeof patch.artist === "string") clean.artist = patch.artist.trim();
    if (typeof patch.album === "string") clean.album = patch.album.trim();
    const t = this.library.update(id, clean);
    this.emit("change");
    return t;
  }

  /** A track's album art into its cache entry, where the rig serves it from: the picture in the file, else one beside it. */
  private takeCover(t: Track): void {
    if (!t.entryDir || !t.source) return;
    const out = path.join(t.entryDir, "cover.png");
    if (fs.existsSync(out)) return;
    const src = findCover(t.source);
    if (src) extractCover(src, out);
  }

  dispose(sync = false): void { this.importer.dispose(sync); }
}

/** The one service of this process. Vite loads its config again when a config file changes; the service, with a run
 *  that may be minutes in, must outlive that, so it hangs off the process and not off the module. */
export function sharedService(make: () => PlayerService = () => new PlayerService()): PlayerService {
  const g = globalThis as unknown as { __refractPlayer?: PlayerService };
  if (!g.__refractPlayer) {
    const svc = (g.__refractPlayer = make());
    // an analysis in hand does not outlive the server: it would hold the GPU with nobody to show its progress
    process.once("exit", () => svc.dispose(true));
  }
  return g.__refractPlayer;
}
