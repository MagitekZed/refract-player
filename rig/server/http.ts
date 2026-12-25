// The player's HTTP face (a connect-style middleware: the rig's dev server mounts it, a desktop shell can too).
//
//   GET  /api/player/state                    the library, the playlists and the import queue
//   GET  /api/player/events                   the same as server-sent events: on every change, and each second while
//                                             the queue runs (the progress bars)
//   POST /api/player/browse  { path }         a folder's folders and the audio files in it ("" lists the drives)
//   POST /api/player/scan    { path }         the audio files under a folder, its folders walked (nothing is added)
//   POST /api/player/add     { paths }        add files to the library and queue them for analysis
//   POST /api/player/upload?name=<file>       the same for a file dropped on the page: its bytes, kept in <library>/inbox
//   POST /api/player/fetch   { url } | { action: dismiss, id }   the audio of a video by its link (yt-dlp, fetch.ts),
//                                             added like a file; the fetches in hand are the state's `fetches`
//   POST /api/player/queue   { action: pause | stop | resume | retry | remove | move | analyse, id?, to? }
//   POST /api/player/playlist { action: create | rename | remove | add | removeAt | move, ... }
//   POST /api/player/track   { action: remove | rename, id, title?, artist?, album? }
//   POST /api/player/note    { track, t, bar, beat, seed, switches, planner, shot, verdict, text, image }   keep a note on a
//                                             moment of a show (notes.ts), its screenshot a JPEG data URL
//   POST /api/player/notes   { action: remove | done | undone, id }
//   GET  /api/player/note-image/<id>          a note's screenshot
//   GET  /api/player/audio/<id>               the track's audio with Range: its decoded mix once the analysis has made
//                                             one (the clock its song map is on), else the file itself
//   GET  /api/player/here                     the folder of the repo this server runs from
//   GET  /api/player/cover/<id>               its album art, or 404
//
// And for the rig page showing one of the library's own tracks, the endpoints it already asks by slug (the dev server
// answers them for the repo's eval tracks): /maps/<slug>.json, /api/generate, /api/track, /api/audio,
// /audio/<slug>.wav, /cover/<slug>.png.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { pipeline } from "node:stream/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { PlayerService } from "./service.ts";
import type { Track } from "./library.ts";
import { browse, fullTitle, isAudio } from "./probe.ts";
import { plannerArgs, PLANNER_SWITCHES } from "../src/planner-switches.ts";
import { noteInput, jpegOf } from "./notes.ts";
import { runOf } from "./scores.ts";
import { isLevel } from "../src/drive/game-level.ts";
import { Fetcher, findYtDlp, ffmpegTag, ffmpegCover } from "./fetch.ts";

/** The service's fetcher (fetch.ts): one for each service, kept on the process like the service itself, so a reload
 *  of this module (the dev server's config) keeps the fetches in hand. */
export function fetcherOf(svc: PlayerService, ytdlp: () => string[] | null = () => { const p = findYtDlp(); return p ? [p] : null; }): Fetcher {
  const g = globalThis as unknown as { __refractFetchers?: WeakMap<PlayerService, Fetcher> };
  const all = (g.__refractFetchers ??= new WeakMap());
  let f = all.get(svc);
  if (!f) {
    f = new Fetcher({ libraryDir: svc.paths.libraryDir, ytdlp, tag: ffmpegTag(), cover: ffmpegCover(), add: (files) => svc.add(files), changed: () => svc.emit("change") });
    all.set(svc, f);
  }
  return f;
}

const MIME: Record<string, string> = { ".mp3": "audio/mpeg", ".flac": "audio/flac", ".wav": "audio/wav", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".wma": "audio/x-ms-wma", ".aiff": "audio/aiff", ".aif": "audio/aiff" };

function json(res: ServerResponse, value: unknown, status = 200): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(value));
}
const fail = (res: ServerResponse, status: number, error: string) => json(res, { error }, status);

function readBody(req: IncomingMessage, limit = 16 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let n = 0;
    req.on("data", (c: Buffer) => { n += c.length; if (n > limit) { reject(new Error("the request is too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const b = await readBody(req);
  if (!b.length) return {};
  // (a page of another site can send plain text without the browser asking first, and not this: server/guard.ts's second lock)
  if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) throw new Error("the request is not sent as application/json");
  const v = JSON.parse(b.toString("utf-8"));
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("the request body is not an object");
  return v as Record<string, unknown>;
}

/** A file with Range support, so an <audio> element can seek in it. */
export function sendFile(req: IncomingMessage, res: ServerResponse, file: string, type: string, headers: Record<string, string> = {}): void {
  let size: number;
  try { size = fs.statSync(file).size; } catch { res.statusCode = 404; res.end("not found"); return; }
  res.setHeader("accept-ranges", "bytes");
  res.setHeader("content-type", type);
  res.setHeader("cache-control", "no-store");
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (m && (m[1] || m[2])) {
    let start = m[1] ? parseInt(m[1], 10) : Math.max(0, size - parseInt(m[2], 10));
    let end = m[1] && m[2] ? Math.min(parseInt(m[2], 10), size - 1) : size - 1;
    if (!(start <= end) || start >= size) { res.statusCode = 416; res.setHeader("content-range", `bytes */${size}`); res.end(); return; }
    start = Math.max(0, start); end = Math.min(size - 1, end);
    res.statusCode = 206;
    res.setHeader("content-range", `bytes ${start}-${end}/${size}`);
    res.setHeader("content-length", end - start + 1);
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file, { start, end }).on("error", () => res.destroy()).pipe(res);
  } else {
    res.setHeader("content-length", size);
    if (req.method === "HEAD") { res.end(); return; }
    fs.createReadStream(file).on("error", () => res.destroy()).pipe(res);
  }
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** The largest file the page may hand over (an hour of 24-bit FLAC is under it). */
export const UPLOAD_LIMIT = 2 * 1024 * 1024 * 1024;

/** A file name safe to keep in the inbox. */
export function safeName(name: string): string {
  const base = path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").trim();
  return base && base !== "." && base !== ".." ? base : "track";
}

export function playerMiddleware(svc: PlayerService, uploadLimit = UPLOAD_LIMIT): (req: IncomingMessage, res: ServerResponse, next: () => void) => void {
  const repo = svc.paths.repo;
  const fetcher = fetcherOf(svc);
  /** the service's state and the fetches in hand */
  const state = () => ({ ...svc.state(), fetches: fetcher.list(), links: canFetch() });
  // (looked for now and then, and not with every word sent: it may be installed while the player is up)
  let looked = -Infinity, found = false;
  const canFetch = () => { if (Date.now() - looked > 20_000) { looked = Date.now(); found = !!findYtDlp(); } return found; };
  const clients = new Set<ServerResponse>();
  let pending: ReturnType<typeof setTimeout> | null = null;
  const push = () => {
    pending = null;
    if (!clients.size) return;
    const line = `data: ${JSON.stringify(state())}\n\n`;
    for (const c of clients) c.write(line);
  };
  const soon = () => { if (!pending) pending = setTimeout(push, 80); };
  svc.on("change", soon);
  // the progress of the stage in hand is a clock: tell the pages each second while the queue runs
  const tick = setInterval(() => { if (clients.size && svc.importer.busy) push(); }, 1000);
  tick.unref?.();

  /** One of the library's own tracks by the slug the rig page asks with (an eval track is the dev server's). */
  const own = (slug: string | undefined): Track | undefined => { const t = slug ? svc.library.get(slug) : undefined; return t && !t.builtin ? t : undefined; };

  return (req, res, next) => {
    const [url, query = ""] = (req.url || "").split("?");
    const q = new URLSearchParams(query);
    const handle = async (): Promise<void> => {
      // ------------------------------------------------------------ the rig page's own endpoints, for a library track
      const mapM = /^\/maps\/([a-z0-9-]+)\.json$/.exec(url);
      if (mapM) { const t = own(mapM[1]); if (!t?.map || !fs.existsSync(t.map)) return next(); return sendFile(req, res, t.map, "application/json"); }
      if (url === "/api/generate" || url === "/api/track" || url === "/api/audio") {
        const t = own(q.get("track") ?? undefined);
        if (!t) return next();
        if (url === "/api/track") return json(res, { title: fullTitle(t) });
        if (url === "/api/audio") return json(res, { available: !!svc.library.mixOf(t) });
        if (!t.map || !fs.existsSync(t.map)) return fail(res, 404, `no song map yet for ${t.slug}`);
        const seed = q.get("seed");
        const args = [path.join(repo, "planner", "src", "rules", "cli.ts"), t.slug, "--map", t.map, "--stdout", ...(seed && /^\d+$/.test(seed) ? ["--seed", seed] : []), ...plannerArgs(q), ...(svc.library.coverOf(t) ? [] : ["--no-cover"])];
        return void execFile(process.execPath, args, { cwd: path.join(repo, "planner"), maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
          if (err) { res.statusCode = 500; res.end(`the planner failed for ${t.slug}: ${String(stderr || err.message).trim()}`); return; }
          res.setHeader("content-type", "application/json"); res.setHeader("cache-control", "no-store"); res.end(stdout);
        });
      }
      if (url === "/api/palettes") {
        // the palettes page (palettes.html) on a library track: the planner's palettes from the library's own map
        const t = own(q.get("track") ?? undefined);
        if (!t) return next();
        if (!t.map || !fs.existsSync(t.map)) return fail(res, 404, `no song map yet for ${t.slug}`);
        const num = (k: string) => { const v = q.get(k); return v && /^\d+$/.test(v) ? [`--${k}`, v] : []; };
        const args = [path.join(repo, "planner", "src", "library", "cli.ts"), "palettes", t.slug, "--map", t.map, "--stdout", ...num("from"), ...num("n")];
        return void execFile(process.execPath, args, { cwd: path.join(repo, "planner"), maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
          if (err) { res.statusCode = 500; res.end(`the planner failed for ${t.slug}: ${String(stderr || err.message).trim()}`); return; }
          res.setHeader("content-type", "application/json"); res.setHeader("cache-control", "no-store"); res.end(stdout);
        });
      }
      const wavM = /^\/audio\/([a-z0-9-]+)\.wav$/.exec(url);
      if (wavM) { const t = own(wavM[1]); const mix = t ? svc.library.mixOf(t) : null; if (!mix) return next(); return sendFile(req, res, mix, "audio/wav"); }
      const cvM = /^\/cover\/([a-z0-9-]+)\.png$/.exec(url);
      if (cvM) { const t = own(cvM[1]); if (!t) return next(); const c = svc.library.coverOf(t); if (!c) { res.statusCode = 404; res.end("no cover.png"); return; } return sendFile(req, res, c, "image/png"); }

      if (!url.startsWith("/api/player/")) return next();
      const route = url.slice("/api/player/".length);
      // ------------------------------------------------------------ reads
      if (route === "state" && req.method === "GET") { svc.library.refreshBuiltins(); return json(res, state()); }
      if (route === "events" && req.method === "GET") {
        res.statusCode = 200;
        res.setHeader("content-type", "text/event-stream"); res.setHeader("cache-control", "no-store"); res.setHeader("connection", "keep-alive");
        res.write(`retry: 2000\ndata: ${JSON.stringify(state())}\n\n`);
        clients.add(res);
        req.on("close", () => clients.delete(res));
        return;
      }
      const audioM = /^audio\/([a-z0-9-]+)$/.exec(route);
      if (audioM) {
        const t = svc.library.get(audioM[1]);
        if (!t) return fail(res, 404, "no such track");
        // once analysed, the decoded mix (the clock its map is on); until then the file itself, so the page knows which
        // it is playing by the track's status alone
        const mix = svc.library.mixOf(t), src = t.source && fs.existsSync(t.source) ? t.source : null;
        if (mix && (t.status === "ready" || !src)) return sendFile(req, res, mix, "audio/wav", { "x-refract-clock": "mix" });
        if (src) return sendFile(req, res, src, MIME[path.extname(src).toLowerCase()] ?? "application/octet-stream", { "x-refract-clock": "source" });
        return fail(res, 404, `the audio of ${t.title} is not where it was: ${t.source || "(no path)"}`);
      }
      const coverM = /^cover\/([a-z0-9-]+)$/.exec(route);
      // (album art does not change under a track: the browser may keep it for the session's lists)
      if (coverM) { const t = svc.library.get(coverM[1]); const c = t ? svc.library.coverOf(t) : null; if (!c) { res.statusCode = 404; res.end("no cover"); return; } return sendFile(req, res, c, "image/png", { "cache-control": "max-age=3600" }); }
      // (a note's screenshot does not change: the browser may keep it)
      const noteImgM = /^note-image\/([a-z0-9-]+)$/.exec(route);
      if (noteImgM) { const p = svc.notes.imageOf(noteImgM[1]); if (!p) { res.statusCode = 404; res.end("no screenshot"); return; } return sendFile(req, res, p, "image/jpeg", { "cache-control": "max-age=86400" }); }
      // (which copy of Refract this is: scripts/start.mjs asks, before it starts another)
      if (route === "here" && req.method === "GET") return json(res, { root: repo });
      if (route === "scores" && req.method === "GET") return json(res, { scores: svc.scores.all() });
      if (req.method !== "POST") return fail(res, 405, "POST");
      // ------------------------------------------------------------ writes
      if (route === "upload") {
        const name = safeName(q.get("name") || "track");
        if (!isAudio(name)) return fail(res, 415, `${name} is not an audio file the analysis can read`);
        if (Number(req.headers["content-length"]) > uploadLimit) return fail(res, 413, `${name} is too large`);
        const inbox = path.join(svc.paths.libraryDir, "inbox");
        fs.mkdirSync(inbox, { recursive: true });
        let file = path.join(inbox, name);
        for (let k = 2; fs.existsSync(file); k++) file = path.join(inbox, `${path.basename(name, path.extname(name))} (${k})${path.extname(name)}`);
        // (what did not arrive whole is not kept)
        try {
          let n = 0;
          await pipeline(req, async function* (src) { for await (const c of src as AsyncIterable<Buffer>) { n += c.length; if (n > uploadLimit) throw new Error(`${name} is too large`); yield c; } }, fs.createWriteStream(file));
        } catch (e) { fs.rmSync(file, { force: true }); throw e; }
        return json(res, await svc.add([file]));
      }
      const body = await readJsonBody(req);
      const action = str(body.action), id = str(body.id);
      if (route === "fetch") {
        if (action === "dismiss") { fetcher.dismiss(id); return json(res, state()); }
        const r = fetcher.start(str(body.url));
        if ("error" in r) return fail(res, 400, r.error);
        return json(res, { ...state(), job: r.job });
      }
      if (route === "browse") return json(res, browse(str(body.path)));
      if (route === "scan") return json(res, svc.scan(str(body.path)));
      if (route === "add") return json(res, await svc.add(strs(body.paths)));
      if (route === "queue") {
        const im = svc.importer;
        if (action === "pause") im.pause();
        else if (action === "stop") im.stop();
        else if (action === "resume") im.resume();
        else if (action === "retry") im.retry(id);
        else if (action === "analyse") im.enqueue(strs(body.ids).length ? strs(body.ids) : [id]);
        else if (action === "remove") im.remove(id);
        else if (action === "move") im.move(id, num(body.to) ?? 0);
        else return fail(res, 400, `unknown queue action "${action}"`);
        return json(res, state());
      }
      if (route === "playlist") {
        const pl = svc.playlists;
        // only tracks the library has go on a list
        const tracks = strs(body.tracks).filter((t) => !!svc.library.get(t));
        let made: unknown;
        if (action === "create") made = pl.create(str(body.name), tracks);
        else if (action === "rename") pl.rename(id, str(body.name));
        else if (action === "remove") pl.remove(id);
        else if (action === "add") pl.add(id, tracks, num(body.at));
        else if (action === "removeAt") pl.removeAt(id, num(body.index) ?? -1);
        else if (action === "move") pl.move(id, num(body.from) ?? -1, num(body.to) ?? 0);
        else return fail(res, 400, `unknown playlist action "${action}"`);
        svc.emit("change");
        return json(res, { ...state(), ...(made ? { created: made } : {}) });
      }
      if (route === "track") {
        if (action === "remove") { if (!svc.removeTrack(id)) return fail(res, 400, "that track cannot be removed (an eval track of the repo, or not in the library)"); }
        else if (action === "rename") svc.rename(id, { title: str(body.title) || undefined, artist: typeof body.artist === "string" ? body.artist : undefined, album: typeof body.album === "string" ? body.album : undefined });
        else return fail(res, 400, `unknown track action "${action}"`);
        return json(res, state());
      }
      // (a run of the night drive's game that is its page's best: src/drive/game-bests.ts)
      if (route === "score") {
        const t = svc.library.get(str(body.track)), level = body.level, run = runOf(body);
        if (!t) return fail(res, 400, "no such track");
        if (!isLevel(level)) return fail(res, 400, "no such level");
        if (!run) return fail(res, 400, "that is no run");
        const kept = svc.scores.keep(t.slug, level, run);
        if (kept) svc.emit("change");
        return json(res, { kept, best: svc.scores.of(t.slug, level) });
      }
      if (route === "note") {
        const t = svc.library.get(str(body.track));
        if (!t) return fail(res, 400, "no such track");
        const note = svc.notes.add(noteInput(body, { id: t.id, slug: t.slug, title: fullTitle(t) }, PLANNER_SWITCHES), jpegOf(body.image));
        svc.emit("change");
        return json(res, { ...state(), note });
      }
      if (route === "notes") {
        if (action === "remove") { if (!svc.notes.remove(id)) return fail(res, 400, "no such note"); }
        else if (action === "done" || action === "undone") { if (!svc.notes.setDone(id, action === "done")) return fail(res, 400, "no such note"); }
        else return fail(res, 400, `unknown notes action "${action}"`);
        svc.emit("change");
        return json(res, state());
      }
      return fail(res, 404, `no player endpoint "${route}"`);
    };
    handle().catch((e) => { if (!res.headersSent) fail(res, 500, String((e as Error)?.message ?? e)); else res.end(); });
  };
}
