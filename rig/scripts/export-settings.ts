// The export's settings by name (scripts/export.mjs), to mix and match: the view (`concert`, `drive`, `game`), the picture (1440p60, 1440p30, 1080p60, 1080p30)
// and the files (`h264`: the H.264 MP4 the card encodes in the page; `av1`: that MP4 transcoded to AV1 on the card, about
// a fifth of the size at a VMAF of 97 against it; `h264+av1`: both). Plain, so export.test.ts can check the names.
import path from "node:path";

export interface Picture { width: number; height: number; fps: number }
export type Codecs = "h264" | "h264+av1" | "av1";
/** the player's views of a song (src/player/views.ts); the game's is a run of it, given as its presses */
export type View = "concert" | "drive" | "game";

export const VIDEO: Record<string, Picture> = {
  "1440p60": { width: 2560, height: 1440, fps: 60 },
  "1440p30": { width: 2560, height: 1440, fps: 30 },
  "1080p60": { width: 1920, height: 1080, fps: 60 },
  "1080p30": { width: 1920, height: 1080, fps: 30 },
};
export const CODECS: Record<Codecs, { h264: boolean; av1: boolean }> = {
  h264: { h264: true, av1: false },
  "h264+av1": { h264: true, av1: true },
  av1: { h264: false, av1: true },
};
/** The level a run of the game is filmed on where none is said. */
export const FILMED_LEVEL = "expert";
export const DEFAULTS = { video: "1440p60", codecs: "h264" as Codecs, view: "concert" as View };
/** the AV1 encoder's constant-quality level (av1_nvenc's -cq; lower is better and bigger): 36 measured at a VMAF of 97.3
 *  against the 40 Mbit/s H.264 export and 8.3 Mbit/s on Sandstorm's busiest 20 s at 1440p60; 30 gave 98.2 at 12.3 */
export const AV1_CQ = 36;
/** Each view's page as the export asks for it, the name the page keeps its exportReady and exportShow under, and what its
 *  picture needs: the H.264's bits against the default's, and the AV1 copy's quality. The drive's city, all thin lines
 *  and windows going by, is harder on both than the hall: at 36 its drop came out at a VMAF of 95.7 (1 % of the frames
 *  under 92.6), at 32 97.7 (95.0), at 12.6 Mbit/s at 1080p60 (Faded, 2026-12-19). */
export const VIEWS: Record<View, { hook: "__rig" | "__drive"; bits: number; av1cq: number; url(o: { slug: string; picture: Picture; seed: string | null; level?: string }): string }> = {
  concert: { hook: "__rig", bits: 1, av1cq: AV1_CQ, url: (o) => `/rig.html?scene=house&track=${encodeURIComponent(o.slug)}&gen=1&export=1&${asked(o)}` },
  drive: { hook: "__drive", bits: 2, av1cq: 32, url: (o) => `/drive.html?track=${encodeURIComponent(o.slug)}&ui=0&export=1&${asked(o)}` },
  game: { hook: "__drive", bits: 2, av1cq: 32, url: (o) => `/drive.html?track=${encodeURIComponent(o.slug)}&ui=0&export=1&game=1&level=${o.level ?? FILMED_LEVEL}&${asked(o)}` },
};
const asked = (o: { picture: Picture; seed: string | null }): string => `fps=${o.picture.fps}&res=${o.picture.width}x${o.picture.height}${o.seed !== null ? `&seed=${o.seed}` : ""}`;

const SIZES: Record<string, [number, number]> = { "1440p": [2560, 1440], "1080p": [1920, 1080] };

/** `--res`: WIDTHxHEIGHT, 1440p or 1080p (even sizes only: the stream is 4:2:0). */
export function parseRes(s: string): { width: number; height: number } {
  const named = SIZES[s];
  const m = /^(\d+)x(\d+)$/.exec(s);
  if (!named && !m) throw new Error(`--res: WIDTHxHEIGHT, 1440p or 1080p (got ${s})`);
  const [width, height] = named ?? [Number(m![1]), Number(m![2])];
  if (width % 2 || height % 2) throw new Error(`--res: even sizes only, for the 4:2:0 stream (got ${s})`);
  return { width, height };
}

/** A picture's name: 1440p60, 1080p30, ... (WIDTHxHEIGHTp<fps> for a size of no name). */
export function videoName(p: Picture): string {
  const known = Object.entries(SIZES).find(([, [w, h]]) => w === p.width && h === p.height);
  return known ? `${known[0]}${p.fps}` : `${p.width}x${p.height}p${p.fps}`;
}

/** A word on the command line as a setting: a picture (1440p60 ...), the codecs (h264, h264+av1, av1), the view
 *  (concert, drive), or null. */
export function settingOf(word: string): { video: Picture } | { codecs: Codecs } | { view: View } | null {
  if (VIDEO[word]) return { video: { ...VIDEO[word] } };
  if (word in CODECS) return { codecs: word as Codecs };
  if (word in VIEWS) return { view: word as View };
  return null;
}

/** The show's seed from `--seed`: a random one when none is given, drawn as the player's dice draws one (the owner,
 *  2026-11-17: "have these use a random seed by default"); a whole number as given; `own` for the track's own seed
 *  (null: the URL asks for none, the show the player plays before its dice is pressed). */
export function seedOf(arg: string | null, rand: () => number = Math.random): string | null {
  if (arg === null) return String(Math.floor(rand() * 1e9));
  if (arg === "own") return null;
  if (!/^\d+$/.test(arg)) throw new Error(`--seed: a whole number, or own for the track's own seed (got ${arg})`);
  return arg;
}

/** The presses of a run (`--presses`): a list of [time, -1 or 1] in time order, and nothing else. */
export function pressesOf(x: unknown): [number, -1 | 1][] {
  if (!Array.isArray(x)) throw new Error("--presses: a list of [time, -1 or 1]");
  x.forEach((p, i) => { if (!Array.isArray(p) || !Number.isFinite(p[0]) || (p[1] !== -1 && p[1] !== 1) || (i && p[0] < x[i - 1][0])) throw new Error(`--presses: number ${i + 1} is ${JSON.stringify(p)}, and each is [time, -1 or 1], in time order`); });
  return x as [number, -1 | 1][];
}

/** The files an export writes, null for one it does not: the H.264 MP4 and the AV1 copy (`-av1` before the extension).
 *  The name carries every setting but the defaults, and the seed (random unless asked) unless it is the track's own:
 *  sandstorm.mp4, sandstorm-1080p30.mp4, sandstorm-av1.mp4, sandstorm-1440p30-seed7-av1.mp4, sandstorm-drive.mp4. `out` names the H.264
 *  file (and the AV1 file beside it), or the AV1 file alone. */
export function outputFiles(o: { dir: string; slug: string; view?: View; picture: Picture; codecs: Codecs; seed?: string | number | null; level?: string | null; from?: number | null; to?: number | null; out?: string | null }): { h264: string | null; av1: string | null } {
  const c = CODECS[o.codecs];
  const pic = videoName(o.picture);
  const base = [o.slug, (o.view ?? DEFAULTS.view) === DEFAULTS.view ? null : o.view, o.view === "game" && o.level && o.level !== FILMED_LEVEL ? o.level : null, pic === DEFAULTS.video ? null : pic, o.seed != null ? `seed${o.seed}` : null, o.from != null || o.to != null ? `${o.from ?? "start"}-${o.to ?? "end"}s` : null].filter(Boolean).join("-");
  const besideAv1 = (f: string) => { const ext = path.extname(f) || ".mp4"; return path.join(path.dirname(f), `${path.basename(f, path.extname(f))}-av1${ext}`); };
  const h264 = o.out ? path.resolve(o.out) : path.join(o.dir, `${base}.mp4`);
  const av1 = o.out && !c.h264 ? path.resolve(o.out) : besideAv1(h264);
  return { h264: c.h264 ? h264 : null, av1: c.av1 ? av1 : null };
}
