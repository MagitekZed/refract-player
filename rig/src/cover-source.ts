// A track's album art for the wall (the owner's decisions, 2026-11-10): local files only, never looked up online (that
// would be a player setting later). The picture embedded in the audio file comes first; otherwise an image beside it,
// in this order: `Folder.jpg`, `cover.jpg` (any case, .jpg/.jpeg/.png), then Windows Media Player's
// `AlbumArt_{...}_Large.jpg`. The picture is copied as a PNG into the gitignored work dir next to the decoded mix
// (`<work_dir>/<slug>/cover.png`), where the dev server serves it (`/cover/<slug>.png`) the way it serves `mix.wav`, and
// where the planner's command line looks to know a song has art. The art never enters git, nor any capture of it.
//
// Node only (the dev server and `scripts/covers.ts`); the extraction runs ffmpeg, which the analysis already needs.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

/** The image files beside the audio that may be its cover, in the order they are tried. */
export const SIDE_IMAGES: readonly RegExp[] = [/^folder\.(jpe?g|png)$/i, /^cover\.(jpe?g|png)$/i, /^albumart_\{[^}]+\}_large\.(jpe?g|png)$/i];

/** The side image to use from a folder's file names (null: none). `AlbumArtSmall.jpg` and the `_Small` copies are too
 *  small for 144 LEDs of height and are never taken. */
export function pickSideImage(files: readonly string[]): string | null {
  for (const re of SIDE_IMAGES) {
    const hit = [...files].sort().find((f) => re.test(f));
    if (hit) return hit;
  }
  return null;
}

/** Where a track's cover lives in the work dir. */
export const coverPath = (workDir: string, slug: string): string => path.join(workDir, slug, "cover.png");

export type CoverSource = { kind: "embedded"; file: string } | { kind: "side"; file: string } | null;

/** Whether the audio file carries an attached picture (ffprobe's `attached_pic` disposition on a video stream). */
export function hasEmbedded(audio: string, ffprobe = "ffprobe"): boolean {
  try {
    const out = execFileSync(ffprobe, ["-v", "error", "-select_streams", "v", "-show_entries", "stream_disposition=attached_pic", "-of", "csv=p=0", audio], { stdio: ["ignore", "pipe", "ignore"] }).toString();
    return /(^|\D)1(\D|$)/.test(out);
  } catch { return false; }
}

/** Where a track's art comes from: the embedded picture first, then a side image. */
export function findCover(audio: string, ffprobe = "ffprobe"): CoverSource {
  if (fs.existsSync(audio) && hasEmbedded(audio, ffprobe)) return { kind: "embedded", file: audio };
  const dir = path.dirname(audio);
  let files: string[] = [];
  try { files = fs.readdirSync(dir); } catch { return null; }
  const side = pickSideImage(files);
  return side ? { kind: "side", file: path.join(dir, side) } : null;
}

/** Write the cover as a PNG (the picture as it is, its size kept: most are about 200 px, enough for 144 LEDs). */
export function extractCover(src: NonNullable<CoverSource>, out: string, ffmpeg = "ffmpeg"): void {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const input = src.kind === "embedded" ? ["-i", src.file, "-map", "0:v:0"] : ["-i", src.file];
  execFileSync(ffmpeg, ["-v", "error", "-y", ...input, "-frames:v", "1", "-update", "1", "-c:v", "png", out], { stdio: ["ignore", "ignore", "pipe"] });
}

/** The size of a PNG from its header (width, height), or null when the file is not one. */
export function pngSize(file: string): [number, number] | null {
  try {
    const b = fs.readFileSync(file);
    if (b.length < 24 || b.readUInt32BE(0) !== 0x89504e47) return null;
    return [b.readUInt32BE(16), b.readUInt32BE(20)];
  } catch { return null; }
}

export interface TracksConfig { tracks: Record<string, { title: string; audio: string }>; work_dir: string }

/** Copy every configured track's art into the work dir. A track without art gets none (and a stale copy is left as it
 *  is unless `force`). Returns one line per track. */
export function extractAll(cfg: TracksConfig, opts: { only?: string[]; force?: boolean; ffmpeg?: string; ffprobe?: string } = {}): { slug: string; source: CoverSource; out: string | null; size: [number, number] | null; note: string }[] {
  const rows = [];
  for (const [slug, t] of Object.entries(cfg.tracks)) {
    if (opts.only?.length && !opts.only.includes(slug)) continue;
    const out = coverPath(cfg.work_dir, slug);
    const source = findCover(t.audio, opts.ffprobe);
    if (!source) { rows.push({ slug, source, out: null, size: null, note: "no art" }); continue; }
    if (fs.existsSync(out) && !opts.force) { rows.push({ slug, source, out, size: pngSize(out), note: "kept" }); continue; }
    try { extractCover(source, out, opts.ffmpeg); rows.push({ slug, source, out, size: pngSize(out), note: "written" }); }
    catch (e) { rows.push({ slug, source, out: null, size: null, note: `failed: ${String((e as { stderr?: Buffer }).stderr ?? e).trim().split("\n")[0]}` }); }
  }
  return rows;
}
