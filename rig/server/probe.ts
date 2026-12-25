// Finding audio files and naming them: a folder scanned for the formats the analysis decodes (ffmpeg's), and each
// file's title, artist, album and length from its tags (ffprobe), with the path as the fallback (the usual
// `Artist/Album/07 Title.mp3`). Scanning reads only names, so a folder of thousands lists at once; the tags are read
// when a file is added.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";

export const AUDIO_EXT = new Set([".mp3", ".flac", ".wav", ".m4a", ".aac", ".ogg", ".opus", ".wma", ".aiff", ".aif"]);
export const isAudio = (file: string) => AUDIO_EXT.has(path.extname(file).toLowerCase());

export interface Meta { title: string; artist: string; album: string; durationS: number }

/** A title from a file name: the extension, a leading track number and its separator gone (`04 One.mp3`, `1-07 - Song.flac`). */
export function titleFromFile(file: string): string {
  const stem = path.basename(file, path.extname(file));
  const t = stem.replace(/^\s*(\d{1,2}[-.]\d{1,3}|\d{1,3})\s*[-._)]*\s+/, "").replace(/_/g, " ").trim();
  return t || stem;
}

/** A title without its artist in front: "Bon Jovi - Living On A Prayer" by Bon Jovi is "Living On A Prayer" (a file
 *  named "NN - Artist - Title" under the artist's own folder, or a tag written so). */
export function stripArtist(title: string, artist: string): string {
  const m = artist.trim() ? /^(.+?)\s*[-\u2013\u2014:]\s+(.+)$/.exec(title.trim()) : null;
  return m && m[1].trim().toLowerCase() === artist.trim().toLowerCase() && m[2].trim() ? m[2].trim() : title;
}
/** A track's names as one: "Artist - Title", the artist said once. */
export const fullTitle = (t: { title: string; artist: string }): string => (t.artist ? `${t.artist} - ${stripArtist(t.title, t.artist)}` : t.title);

/** What a path says about a track where its tags say nothing: `.../Artist/Album/NN Title.ext`. A folder named like a
 *  drive or a generic bucket is not an artist. */
export function metaFromPath(file: string): Meta {
  const parts = path.resolve(file).split(/[\\/]+/);
  const generic = /^(music|media|downloads?|audio|songs?|tracks?|mp3|flac|desktop|documents|inbox|[a-z]:)$/i;
  const album = parts.length >= 2 ? parts[parts.length - 2] : "";
  const artist = parts.length >= 3 ? parts[parts.length - 3] : "";
  let title = titleFromFile(file), by = generic.test(artist) ? "" : artist;
  // a loose file named "Artist - Title"
  const dash = /^(.+?)\s+-\s+(.+)$/.exec(title);
  if (dash && (!by || generic.test(album))) { by = dash[1].trim(); title = dash[2].trim(); }
  // (or named for the artist under the artist's own folder: `Bon Jovi/Unknown Album/00 - Bon Jovi - Living On A Prayer.mp3`)
  title = stripArtist(title, by);
  return { title, artist: by, album: generic.test(album) ? "" : album.replace(/^_+/, ""), durationS: 0 };
}

/** A slug for a track: lower case, letters and digits, dashes between (as the analysis makes them). */
export function slugify(name: string): string {
  const s = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return (s || "track").slice(0, 72).replace(/-+$/, "");
}

/** A track's tags and length from ffprobe's report: the container's tags, and the audio stream's where the container
 *  keeps none (an Ogg file's, `.opus` and `.ogg`, are on its stream); the path's reading where a tag is missing. */
export function metaOfProbe(report: { format?: { duration?: string; tags?: Record<string, string> }; streams?: { tags?: Record<string, string> }[] }, fallback: Meta): Meta {
  const f = report.format ?? {};
  const tags: Record<string, string> = {};
  for (const src of [report.streams?.[0]?.tags ?? {}, f.tags ?? {}]) for (const [k, v] of Object.entries(src)) if (String(v).trim()) tags[k.toLowerCase()] = String(v).trim();
  const artist = tags.artist || tags.album_artist || tags.albumartist || fallback.artist;
  return {
    title: stripArtist(tags.title || fallback.title, artist),
    artist,
    album: tags.album || fallback.album,
    durationS: Number(f.duration) > 0 ? Math.round(Number(f.duration) * 10) / 10 : 0,
  };
}

/** A track's tags and length by ffprobe; the path's reading where a tag is missing, and for a file ffprobe cannot read. */
export function probe(file: string, ffprobe = "ffprobe"): Promise<Meta> {
  const fallback = metaFromPath(file);
  return new Promise((resolve) => {
    execFile(ffprobe, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", "-select_streams", "a:0", file], { maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
      if (err) return resolve(fallback);
      try { resolve(metaOfProbe(JSON.parse(stdout), fallback)); } catch { resolve(fallback); }
    });
  });
}

/** A folder of another computer (`\\server\share`), or one of Windows' other names for a path (`\\?\`): neither is opened,
 *  since Windows signs in to the computer a path names with the user's own login as soon as it is touched. A network folder
 *  is reached by the drive letter it has been given. */
export const isNetworkPath = (p: string, platform: NodeJS.Platform = process.platform): boolean => platform === "win32" && /^[\\/]{2}/.test(p.trim().replace(/^"/, ""));
export const NETWORK_PATH = "a network folder opens only by a drive letter: give it one in Windows first (Map network drive)";

export interface Found { path: string; title: string; artist: string; album: string }

/** The audio files under a folder (or the file itself), sorted by path, the tree walked to `depth`; at most `limit`,
 *  and for at most `budgetMs` (a whole drive is not walked while the page waits: what was found by then is the answer,
 *  marked `truncated`). */
export function scan(target: string, limit = 5000, depth = 8, budgetMs = 4000): { files: Found[]; truncated: boolean; error?: string } {
  const out: Found[] = [];
  let truncated = false;
  const until = Date.now() + budgetMs;
  const add = (p: string) => { const m = metaFromPath(p); out.push({ path: p, title: m.title, artist: m.artist, album: m.album }); };
  if (isNetworkPath(target)) return { files: [], truncated: false, error: NETWORK_PATH };
  let st: fs.Stats;
  try { st = fs.statSync(target); } catch { return { files: [], truncated: false, error: `nothing at ${target}` }; }
  if (st.isFile()) { if (isAudio(target)) add(path.resolve(target)); return { files: out, truncated, ...(out.length ? {} : { error: "not an audio file the analysis can read" }) }; }
  const walk = (dir: string, d: number): void => {
    if (truncated) return;
    if (Date.now() > until) { truncated = true; return; }
    let names: fs.Dirent[];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    names.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const n of names) {
      if (truncated) return;
      const p = path.join(dir, n.name);
      if (n.isDirectory()) { if (d < depth && !n.name.startsWith(".")) walk(p, d + 1); }
      else if (n.isFile() && isAudio(n.name)) { if (out.length >= limit) { truncated = true; return; } add(p); }
    }
  };
  walk(path.resolve(target), 0);
  return { files: out, truncated };
}

export interface Folder {
  path: string;
  parent: string | null;
  dirs: string[];
  /** the audio files in the folder itself, by name */
  files: Found[];
  audio: number;
  /** the audio file the path named: its folder is what is listed */
  focus?: string;
  error?: string;
}

/** A folder as the "add music" browser shows it: the folders in it and the audio files it holds itself (one view of
 *  both: the owner, 2026-11-12, "seems like those could be integrated together"). With no path: the drives (Windows)
 *  or the root. The path of an audio file lists its folder, with the file as `focus`. */
export function browse(target: string): Folder {
  const t = target.trim().replace(/^"|"$/g, "");
  if (!t) {
    if (process.platform !== "win32") return browse("/");
    const drives: string[] = [];
    for (let c = 65; c <= 90; c++) { const d = `${String.fromCharCode(c)}:\\`; try { if (fs.existsSync(d)) drives.push(d); } catch { /* not a drive */ } }
    return { path: "", parent: null, dirs: drives, files: [], audio: 0 };
  }
  if (isNetworkPath(t)) return { path: t, parent: "", dirs: [], files: [], audio: 0, error: NETWORK_PATH };
  const dir = path.resolve(t);
  const up = path.dirname(dir);
  // (above a drive's root: the list of drives; a root elsewhere is the top)
  const parent = up === dir ? (process.platform === "win32" ? "" : null) : up;
  if (isAudio(dir)) { try { if (fs.statSync(dir).isFile()) return { ...browse(up), focus: dir }; } catch { /* nothing there: the error below says so */ } }
  let names: fs.Dirent[];
  try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return { path: dir, parent, dirs: [], files: [], audio: 0, error: `cannot open ${dir}: ${(e as NodeJS.ErrnoException).code ?? "error"}` }; }
  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const dirs = names.filter((n) => n.isDirectory() && !n.name.startsWith(".") && !n.name.startsWith("$")).map((n) => n.name).sort(byName);
  const files = names.filter((n) => n.isFile() && isAudio(n.name)).map((n) => n.name).sort(byName).map((n): Found => { const p = path.join(dir, n); const m = metaFromPath(p); return { path: p, title: m.title, artist: m.artist, album: m.album }; });
  return { path: dir, parent, dirs, files, audio: files.length };
}
