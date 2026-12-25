// Music from a link (the owner, 2026-12-04: "can we create a built in tool that uses like yt-dl or something like that
// to get the audio from a youtube video and make a concert out of it?"). yt-dlp fetches the audio of a video (YouTube's,
// or a page of any site it knows), the audio as the site keeps it (no second encoding: YouTube's Opus as `.opus`, its
// AAC as `.m4a`), with the video's picture and its facts. The file is named and tagged from them (the song and the
// artist where the site knows them, else read off the video's title: "Artist - Title (Official Video)"), the picture
// cut square beside it as its cover, in a folder of its own under the library (`<library>/youtube/<id>/`), and the
// file is then added like any other: on the import queue, its show written when the analysis is done.
//
// yt-dlp is the machine's own (`winget install yt-dlp.yt-dlp`, beside ffmpeg; or REFRACT_YTDLP names it), looked for at
// each fetch, so one installed while the server runs is found. A playlist's link takes only its one video; a live
// stream, or anything over half an hour, is turned down.
import fs from "node:fs";
import path from "node:path";
import { spawn, execFile } from "node:child_process";
import type { Track } from "./library.ts";
import { killTree } from "./importer.ts";

/** What yt-dlp says of a video (its `--write-info-json`), the fields used. */
export interface LinkInfo {
  id?: string; title?: string; fulltitle?: string;
  /** a song's own names where the site keeps them (YouTube Music's "Provided to YouTube by ..." uploads) */
  track?: string; artist?: string; artists?: string[]; creator?: string; album?: string;
  uploader?: string; channel?: string; duration?: number; is_live?: boolean; webpage_url?: string;
}

export interface LinkNames { title: string; artist: string; album: string }

/** The longest a fetched video may run (s): a song, a long one, or a short set; not a three-hour stream. */
export const FETCH_LONGEST = 30 * 60;

/** A bracket holding only what the upload is (the video, the lyrics, its quality), not the song: dropped from a title.
 *  "(feat. X)", "(Live at ...)", "(Remastered 2011)" and a remix's name are the song's own and stay. */
const JUNK = /\s*[([{【]\s*[^)\]}】]*?\b(official|video|audio|lyrics?|visuali[sz]er|hd|hq|4k|1080p|720p|mv|m\/v|clip officiel|music video|full song|color coded)\b[^)\]}】]*[)\]}】]/gi;
/** a trailing "| Official Video" or "// Lyrics" segment */
const JUNK_TAIL = /\s*(\||\/\/)\s*[^|/]*\b(official|video|audio|lyrics?|visuali[sz]er|hd|4k)\b.*$/i;

/** The channel as an artist: YouTube's "Artist - Topic" channels and "ArtistVEVO". */
export function artistOfChannel(channel: string): string {
  return channel.replace(/\s+-\s+Topic$/i, "").replace(/(?<=\S)VEVO$/, "").trim();
}

/** The song's names from what the site says: its own fields where it has them, else the video's title read as
 *  "Artist - Title" with the upload's words taken off, the channel the artist where the title names none. */
export function namesOf(info: LinkInfo): LinkNames {
  const channel = artistOfChannel(info.channel || info.uploader || "");
  const artistField = info.artists?.length ? info.artists.join(", ") : info.artist || info.creator || "";
  if (info.track?.trim()) return { title: info.track.trim(), artist: artistField.trim() || channel, album: info.album?.trim() ?? "" };
  let title = (info.title || info.fulltitle || "").replace(JUNK, "").replace(JUNK_TAIL, "").replace(/\s{2,}/g, " ").trim();
  let artist = artistField.trim();
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  if (dash) { artist = artist || dash[1].trim(); title = dash[2].trim(); }
  // the title in quotes after the artist's name (`Artist "Title"`)
  else { const q = /^(.+?)\s+["“'](.+?)["”']\s*$/.exec(title); if (q) { artist = artist || q[1].trim(); title = q[2].trim(); } }
  title = title.replace(/^["“'](.+)["”']$/, "$1").trim();
  return { title: title || info.id || "A video", artist: artist || channel, album: info.album?.trim() ?? "" };
}

/** How many links are fetched at a time. */
export const FETCH_AT_ONCE = 2;

/** A link worth handing to yt-dlp: http or https, nothing else (no file paths, no options). */
export function linkOf(text: string): string | null {
  const s = text.trim();
  try { const u = new URL(s); return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null; } catch { return null; }
}

/** Where yt-dlp is: REFRACT_YTDLP, else on the PATH, else where winget links what it installs. null: not here. */
export function findYtDlp(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.REFRACT_YTDLP && fs.existsSync(env.REFRACT_YTDLP)) return env.REFRACT_YTDLP;
  const exe = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);
  if (env.LOCALAPPDATA) dirs.push(path.join(env.LOCALAPPDATA, "Microsoft", "WinGet", "Links"));
  for (const d of dirs) { const p = path.join(d, exe); if (fs.existsSync(p)) return p; }
  return null;
}

/** yt-dlp's words: the audio alone as the site keeps it, its picture and facts, a progress line we read. */
export function fetchArgs(url: string, dir: string): string[] {
  return [
    "--no-playlist", "--newline", "--no-colors",
    "--progress-template", "download:@progress %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s",
    "--match-filter", `!is_live & duration <=? ${FETCH_LONGEST}`,
    "--max-filesize", "500M",
    "-f", "bestaudio/best", "-x",
    "--write-thumbnail", "--convert-thumbnails", "jpg", "--write-info-json",
    // (YouTube's pages now need a script run to give their audio: Node, which this server runs on, does it)
    "--js-runtimes", "node",
    "-o", path.join(dir, "audio.%(ext)s"),
    "--", url,
  ];
}

/** A progress line's share (0..1), or null where the line is not one. */
export function progressOf(line: string): number | null {
  const m = /^@progress\s+(\S+)\s+(\S+)\s+(\S+)/.exec(line.trim());
  if (!m) return null;
  const got = Number(m[1]), total = Number(m[2]) || Number(m[3]);
  return got >= 0 && total > 0 ? Math.min(1, got / total) : null;
}

export interface FetchJob {
  id: string;
  url: string;
  /** the video's names once yt-dlp has said them, the link until then */
  title: string;
  state: "fetching" | "adding" | "done" | "failed";
  /** the download's share, 0..1 */
  pct: number;
  error?: string;
  /** the track it became */
  track?: string;
  at: number;
}

export interface FetchDeps {
  /** the library's folder: the fetched files go under `youtube/` in it */
  libraryDir: string;
  /** how yt-dlp is started (its program and any words before ours), or null where it is not installed */
  ytdlp(): string[] | null;
  /** the audio copied into `out` with its names written in (ffmpeg, the stream as it is) */
  tag(src: string, out: string, names: LinkNames, url: string): Promise<void>;
  /** the picture cut square into `out` */
  cover(src: string, out: string): Promise<void>;
  /** the file into the library and onto the import queue (the service's add) */
  add(files: string[]): Promise<{ added: Track[]; already: Track[]; rejected: string[] }>;
  /** something to show: the pages are told */
  changed(): void;
}

const AUDIO_OUT = /^audio\.(opus|m4a|mp3|ogg|aac|flac|wav)$/i;
const sanitize = (s: string) => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").replace(/\s+/g, " ").replace(/[. ]+$/, "").trim().slice(0, 120);

export class Fetcher {
  private readonly jobs: FetchJob[] = [];
  private readonly procs = new Map<string, { kill(): void }>();
  private n = 0;

  constructor(private readonly deps: FetchDeps) {}

  list(): FetchJob[] { return this.jobs.map((j) => ({ ...j })); }

  /** Start fetching a link: the job, or why it cannot start. */
  start(text: string): { job: FetchJob } | { error: string } {
    const url = linkOf(text);
    if (!url) return { error: "That is not a link: paste a video's address (https://...)." };
    const ytdlp = this.deps.ytdlp();
    if (!ytdlp) return { error: "yt-dlp is not installed on this machine: in a terminal, winget install yt-dlp.yt-dlp" };
    const busy = this.jobs.find((j) => j.url === url && (j.state === "fetching" || j.state === "adding"));
    if (busy) return { job: { ...busy } };
    if (this.jobs.filter((j) => j.state === "fetching" || j.state === "adding").length >= FETCH_AT_ONCE) return { error: "Two links are being fetched already: add this one when one of them is in." };
    const job: FetchJob = { id: `f${Date.now().toString(36)}${(this.n++).toString(36)}`, url, title: url, state: "fetching", pct: 0, at: Date.now() };
    this.jobs.push(job);
    this.deps.changed();
    void this.run(job, ytdlp).catch((e) => this.fail(job, String((e as Error)?.message ?? e)));
    return { job: { ...job } };
  }

  /** Take a job off the list (one still fetching is stopped). */
  dismiss(id: string): boolean {
    const i = this.jobs.findIndex((j) => j.id === id);
    if (i < 0) return false;
    this.procs.get(id)?.kill();
    this.jobs.splice(i, 1);
    this.deps.changed();
    return true;
  }

  private fail(job: FetchJob, error: string): void {
    if (!this.jobs.includes(job)) return;
    job.state = "failed"; job.error = error.trim().slice(0, 400) || "The fetch did not finish.";
    this.deps.changed();
  }

  private async run(job: FetchJob, ytdlp: string[]): Promise<void> {
    const root = path.join(this.deps.libraryDir, "youtube");
    const tmp = path.join(root, `.${job.id}`);
    fs.mkdirSync(tmp, { recursive: true });
    try {
      const err = await this.download(job, ytdlp, tmp);
      if (!this.jobs.includes(job)) return; // dismissed meanwhile
      const names = fs.readdirSync(tmp);
      const audio = names.find((f) => AUDIO_OUT.test(f));
      if (!audio) {
        if (err) return this.fail(job, err);
        return this.fail(job, `Nothing was fetched: a live stream, or longer than ${FETCH_LONGEST / 60} minutes, is not taken.`);
      }
      let info: LinkInfo = {};
      try { info = JSON.parse(fs.readFileSync(path.join(tmp, "audio.info.json"), "utf8")) as LinkInfo; } catch { /* named from the link alone */ }
      const n = namesOf(info);
      job.title = n.artist ? `${n.artist} - ${n.title}` : n.title;
      job.state = "adding"; job.pct = 1;
      this.deps.changed();
      const dir = path.join(root, sanitize(info.id || job.id) || job.id);
      fs.mkdirSync(dir, { recursive: true });
      const out = path.join(dir, `${sanitize(job.title) || "track"}${path.extname(audio).toLowerCase()}`);
      if (!fs.existsSync(out)) await this.deps.tag(path.join(tmp, audio), out, n, info.webpage_url || job.url);
      const thumb = names.find((f) => /^audio\.jpe?g$/i.test(f));
      const cover = path.join(dir, "cover.jpg");
      if (thumb && !fs.existsSync(cover)) await this.deps.cover(path.join(tmp, thumb), cover).catch(() => { /* no cover: the wall does without */ });
      fs.writeFileSync(path.join(dir, "link.json"), JSON.stringify({ url: info.webpage_url || job.url, id: info.id ?? null, title: info.title ?? null, channel: info.channel || info.uploader || null, duration: info.duration ?? null, fetched: new Date().toISOString() }, null, 1));
      const r = await this.deps.add([out]);
      const t = r.added[0] ?? r.already[0];
      if (!t) return this.fail(job, `The fetched file could not be added (${path.basename(out)}).`);
      job.state = "done"; job.track = t.id; job.title = t.artist ? `${t.artist} - ${t.title}` : t.title;
      this.deps.changed();
      // (a finished fetch stays a moment, so the page can say so, then leaves)
      setTimeout(() => { const i = this.jobs.indexOf(job); if (i >= 0) { this.jobs.splice(i, 1); this.deps.changed(); } }, 8000).unref?.();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  /** yt-dlp run into `dir`: its last error line, if it gave one. */
  private download(job: FetchJob, ytdlp: string[], dir: string): Promise<string | null> {
    return new Promise((resolve) => {
      const [cmd, ...pre] = ytdlp;
      const p = spawn(cmd, [...pre, ...fetchArgs(job.url, dir)], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
      this.procs.set(job.id, { kill: () => killTree(p.pid, () => { try { p.kill(); } catch { /* gone */ } }) });
      let last: string | null = null, buf = "";
      const onText = (chunk: Buffer) => {
        buf += chunk.toString("utf8");
        const lines = buf.split(/\r?\n|\r/);
        buf = lines.pop() ?? "";
        for (const l of lines) {
          const pct = progressOf(l);
          if (pct !== null) { if (pct - job.pct >= 0.02 || pct === 1) { job.pct = pct; this.deps.changed(); } continue; }
          const e = /^ERROR:\s*(.+)$/.exec(l.trim());
          if (e) last = e[1].replace(/^\[[^\]]+\]\s*[\w-]+:\s*/, "");
        }
      };
      p.stdout.on("data", onText);
      p.stderr.on("data", onText);
      p.on("error", (e) => { this.procs.delete(job.id); resolve(`yt-dlp did not start: ${e.message}`); });
      p.on("close", (code) => { this.procs.delete(job.id); resolve(code === 0 ? null : last ?? `yt-dlp stopped (exit ${code}).`); });
    });
  }
}

const run = (cmd: string, args: string[]): Promise<void> => new Promise((resolve, reject) => {
  execFile(cmd, args, { windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, _out, stderr) => (err ? reject(new Error(String(stderr || err.message).trim().split("\n")[0])) : resolve()));
});

/** The names written into a copy of the audio (ffmpeg, the stream copied as it is), the link kept as its comment. */
export const ffmpegTag = (ffmpeg = "ffmpeg") => (src: string, out: string, n: LinkNames, url: string): Promise<void> =>
  run(ffmpeg, ["-v", "error", "-y", "-i", src, "-map", "0:a:0", "-c", "copy", "-map_metadata", "-1", "-metadata", `title=${n.title}`, "-metadata", `artist=${n.artist}`, "-metadata", `album=${n.album}`, "-metadata", `comment=${url}`, out]);

/** The video's picture cut to its middle square (a cover is square; a video's picture is wide). */
export const ffmpegCover = (ffmpeg = "ffmpeg") => (src: string, out: string): Promise<void> =>
  run(ffmpeg, ["-v", "error", "-y", "-i", src, "-vf", "crop='min(iw,ih)':'min(iw,ih)'", "-frames:v", "1", "-q:v", "2", out]);
