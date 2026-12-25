// The LED wall as a display (docs/SHOW-LANGUAGE.md section 6, item 7): a pixel-programme system behind the `wall`
// action. A programme draws the wall's LED grid on a 2D canvas at the LED resolution every frame (the house wall
// is 448 x 144 at 16 pixels per metre), the pixels go into a DataTexture the LED material samples with nearest
// filtering (so the LED grid stays visible, each LED one texel), and the frame's mean colour is handed to the
// froxel pass as the wall's light (lights.ts, the wall slots). With no programme the material runs the spike's
// procedural band and bars exactly as before, so a sheet that never names a programme renders byte for byte what
// it did.
//
// Programmes: `title` (text lines: the track's title or any string, a size, an alignment, in and out fades),
// `eq` (bands from the map's 10 Hz envelopes per lane, or its momentary loudness), `waveform` (the decoded mix
// around the playhead when the work dir is present, else the map's mix envelope), `geometric` (bars, grid,
// diamonds, rings at a speed and a scale), `kick` (cells flashing on the beat grid's subdivision, seeded, decaying
// to the next hit) and `mask` (dark with a lit frame, so the beams read against it). Every programme is drawn in
// the cue's colour at the wall's intensity; the show's taste rule holds: the wall never dominates, and the sheet's
// intensity (0.3 is a lot) is the cap.
//
// The pure parts (band levels, the waveform window, the kick cells) are functions a test can call; the drawing
// needs a canvas and runs in the browser (and in the headless bench).
import { DataTexture, RGBAFormat, UnsignedByteType, NearestFilter, ClampToEdgeWrapping, LinearSRGBColorSpace } from "three";
import { rng } from "./patterns";
import { breather } from "./pace";
import type { RGB } from "./cues";
import { clamp01, smooth01, css, num, str, hexRgb, makeCanvas, type Draw, type DrawFn } from "./wall-util";
import { GENERATIVE_MORE } from "./wall-generative";
import { MUSIC_MORE } from "./wall-music";
import { TEXT_MORE, drawTitleCover, titleLayout, TITLE_GAP } from "./wall-text";
import { COVER_MORE, type CoverArt } from "./wall-cover";

export const WALL_PROGRAMMES = ["title", "eq", "waveform", "geometric", "kick", "mask", "roll", "drums", "ripples", "ridge", "rain", "chords", "tunnel", "stars", "aurora", "scope", "kaleido", "weave", "spiro", "warp", "mosaic",
  // the third set (the owner, 2026-11-10: "i think that we need to have a lot more LED patterns"): seeded geometry
  // (wall-generative.ts), the music's parts drawn (wall-music.ts), the title's moments (wall-text.ts) and the album art
  // (wall-cover.ts)
  "contour", "halftone", "twist", "rose", "circuit",
  "shapes", "ribbon", "tide", "constellation", "booms", "heartbeat", "harp",
  "letters", "marquee", "byline", "echo",
  "cover", "cover-kaleido", "cover-tiles"] as const;
export type WallProgrammeName = (typeof WALL_PROGRAMMES)[number];
export const GEOMETRIC_DESIGNS = ["bars", "grid", "diamonds", "rings"] as const;

/** A programme as the cue engine schedules it (cues.ts): its name, its parameters as given, when it started, its
 *  fades (seconds) and when it ends (Infinity = until the next programme). */
export interface WallProgramme {
  name: WallProgrammeName;
  params: Record<string, unknown>;
  t0: number; t1: number; fadeIn: number; fadeOut: number;
  /** the beat coordinate of t0 (for beat-keyed programmes) */
  beat0: number;
  /** the bar the programme started in (the generative programmes count their phrases from it) */
  bar0?: number;
  /** the wall intensity its cue set (if it set one) and until when the intensity is still moving toward it: while it
   *  moves, the programme is drawn at its own level rather than the wall's, so a change of programme never pops */
  level?: number; levelUntil?: number;
  /** the programme it replaced while that one was still showing: with an `in` fade the two crossfade */
  prev?: WallProgramme | null;
}

/** What the programmes read from the track: the title, the map's envelopes and loudness, the kick times, the
 *  decoded mix as a min/max envelope. Any of them may be missing; the programmes degrade. */
export interface WallSources {
  title: string;
  /** `envelopes.db` of the map: dBFS per lane every `hop` seconds */
  envelopes: Record<string, number[]> | null;
  hop: number;
  /** momentary loudness (LUFS) every `hop` seconds */
  loudness: number[] | null;
  /** the decoded mix as a min/max envelope at `rate` samples per second (mono), or null */
  waveform: { rate: number; min: Float32Array; max: Float32Array } | null;
  /** the map's pitched lanes as notes [onset, end, pitch, velocity] sorted by onset (the `roll` programme) */
  notes?: Record<string, [number, number, number, number][]> | null;
  /** every lane's hits [time, velocity] sorted by time: the kit's events, a pitched lane's onsets (`drums`, `ripples`,
   *  `tunnel`, `stars`) */
  lanes?: Record<string, [number, number][]> | null;
  /** the map's harmony: [start, end, label, confidence] per chord (`chords`) */
  chords?: [number, number, string, number][] | null;
  /** the track's seed (`trackSeed` of the map's source hash): the generative programmes' default */
  seed?: number;
  /** the track's album art (wall-cover.ts), from the work dir through the dev server; null where the track has none */
  cover?: CoverArt | null;
}

/** A layer of the `roll` programme: a lane drawn as a `line` (the notes joined, a melody) or as `dots` (each note
 *  a short dash), at `level` of the wall's colour or in its own `hex`. */
export interface RollLayer { lane: string; style: "line" | "dots"; level: number; hex?: string }
/** The notes of a lane inside [t0, t1] (by overlap), for the roll. */
export function notesIn(notes: readonly [number, number, number, number][], t0: number, t1: number): [number, number, number, number][] {
  let lo = 0, hi = notes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (notes[m][0] < t0 - 10) lo = m + 1; else hi = m; }
  const out: [number, number, number, number][] = [];
  for (let i = lo; i < notes.length && notes[i][0] <= t1; i++) if (notes[i][1] >= t0) out.push(notes[i]);
  return out;
}

/** A lane's notes reduced to one melody for the roll's `line`: at each moment the highest note sounding (the
 *  skyline), as [onset, end, pitch] segments in time order that never overlap. A lane with harmonies, doubled notes
 *  or a chord (Becoming Insane's vocal lane) used to be joined note to note in onset order, so the line zigzagged up
 *  and down every chord and drew a scribble over the wall (the owner, 2026-11-08); a monophonic lane is unchanged. */
export function melodyLine(notes: readonly (readonly number[])[]): [number, number, number][] {
  if (!notes.length) return [];
  const cuts = [...new Set(notes.flatMap((n) => [n[0], n[1]]))].sort((a, b) => a - b);
  const out: [number, number, number][] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i], b = cuts[i + 1];
    let top = -Infinity, onset = a;
    for (const n of notes) if (n[0] <= a + 1e-9 && n[1] >= b - 1e-9 && n[2] > top) { top = n[2]; onset = n[0]; }
    if (top === -Infinity) continue;
    const last = out[out.length - 1];
    // the same note carried on (its own onset, contiguous): extend it; a new onset at the same pitch is a new note
    if (last && last[2] === top && Math.abs(last[1] - a) < 1e-9 && onset < a - 1e-9) last[1] = b;
    else out.push([a, b, top]);
  }
  return out;
}

/** Whether the roll's line joins a melody segment to the next: the voice moves on without a breath (under a quarter
 *  second) and by no more than an octave (a wider leap is another voice or a transcription's octave slip). */
export function rollJoins(a: readonly number[], b: readonly number[]): boolean {
  return b[0] - a[1] < 0.25 && Math.abs(b[2] - a[2]) <= 12;
}

/** The clock a frame is drawn at; `intensity` is the wall's intensity channel at t (for the crossfade's levels);
 *  `beatSeconds` the length of the beat sounding (the ridge's spacing in time). */
export interface WallClock { t: number; beat: number; beatFrac: number; subdivisionPhase: (subdivision: number) => number; intensity?: number; beatSeconds?: number; bar?: number; barFrac?: number; timeOfBar?: (bar: number) => number }

// The second set of programmes (the owner, 2026-11-08, on the Losing My Religion target show: "we need to come up with
// a lot more options for the LED screen so its not repetitive and always the same ideas in each song"). Each reads
// something the map carries: the kit's hits (`drums`, `ripples`, `tunnel`, `stars`), the pitched lanes' notes
// (`rain`), the harmony (`chords`), the decoded mix (`ridge`, `scope`), the loudness or a lane's envelope (`aurora`).

/** The hits of a lane in (t - window, t], oldest first (binary search on the sorted lane). */
export function recentHits(hits: readonly [number, number][], t: number, window: number): [number, number][] {
  const a = t - window;
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m][0] <= a) lo = m + 1; else hi = m; }
  const out: [number, number][] = [];
  for (let i = lo; i < hits.length && hits[i][0] <= t; i++) out.push(hits[i]);
  return out;
}

/** How lit a lane is at t: its last hit's velocity (softened) decaying over `decay` seconds; 0 before the first. */
export function hitLevel(hits: readonly [number, number][] | undefined, t: number, decay: number): number {
  if (!hits?.length) return 0;
  const recent = recentHits(hits, t, decay * 5);
  if (!recent.length) return 0;
  const [ht, v] = recent[recent.length - 1];
  return Math.pow(Math.max(0, Math.min(1, v)), 0.6) * Math.exp(-(t - ht) / Math.max(1e-3, decay));
}

const PITCH_CLASS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** A chord label of the map's harmony ("Am", "E", "F#m", "Bb", "D#m") as its root's pitch class, whether it is minor,
 *  and the triad's pitch classes (root, third, fifth); null for no chord ("N", "-", or anything unparsable). */
export function chordTriad(label: string): { root: number; minor: boolean; pcs: [number, number, number] } | null {
  const m = /^([A-G])([#b]?)(m(?!aj))?/.exec(String(label).trim());
  if (!m) return null;
  const root = (PITCH_CLASS[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? 11 : 0)) % 12;
  const minor = !!m[3];
  return { root, minor, pcs: [root, (root + (minor ? 3 : 4)) % 12, (root + 7) % 12] };
}
/** A pitch class's place on the circle of fifths: C at 0, G 1, D 2, A 3, E 4, B 5 ... F at 11. */
export const fifthsIndex = (pc: number): number => (((pc * 7) % 12) + 12) % 12;
/** The index of the chord sounding at t in the map's harmony rows (the last that starts at or before t), or -1. */
export function chordIndexAt(chords: readonly [number, number, string, number][], t: number): number {
  let lo = 0, hi = chords.length - 1, found = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (chords[m][0] <= t) { found = m; lo = m + 1; } else hi = m - 1; }
  return found;
}

/** A seeded field of stars in 0..1 (x across, y down) with a base brightness, the same for the same seed. */
export function starField(n: number, seed: number): { x: number; y: number; b: number }[] {
  const next = rng(seed * 9973 + 101);
  return Array.from({ length: Math.max(0, Math.round(n)) }, () => ({ x: next(), y: next(), b: 0.15 + 0.85 * Math.pow(next(), 2.5) }));
}

/** A programme's own fades at t: in from t0 over fadeIn, out to t1 over fadeOut. */
export function programmeFade(prog: WallProgramme, t: number): number {
  return clamp01((prog.fadeIn > 0 ? smooth01((t - prog.t0) / prog.fadeIn) : 1) * (prog.fadeOut > 0 && Number.isFinite(prog.t1) ? smooth01((prog.t1 - t) / prog.fadeOut) : 1));
}
/** A programme's level relative to the wall's intensity I while that intensity is still moving toward the level its
 *  cue set (1 otherwise, and never above 1): a dim frame arriving under a bright wall is drawn dim from its start. */
export function relativeLevel(prog: WallProgramme, t: number, I: number | undefined): number {
  if (prog.level === undefined || I === undefined || I <= 1e-6 || t >= (prog.levelUntil ?? prog.t0)) return 1;
  return Math.min(1, prog.level / I);
}
/** The programmes drawn at t and their levels: the one in force, and while it fades in, the one it replaced fading
 *  out (that one at its own level, the wall's intensity moving away from it). */
export function wallLayers(prog: WallProgramme, t: number, I: number | undefined): { prog: WallProgramme; level: number }[] {
  const x = prog.fadeIn > 0 ? smooth01((t - prog.t0) / prog.fadeIn) : 1;
  const out: { prog: WallProgramme; level: number }[] = [];
  const prev = prog.prev;
  if (prev && x < 1 && t < prev.t1) {
    const prevI = prev.level === undefined || I === undefined || I <= 1e-6 ? 1 : Math.min(1, prev.level / I);
    const keep = (prev.fadeIn > 0 ? smooth01((t - prev.t0) / prev.fadeIn) : 1) * (prev.fadeOut > 0 && Number.isFinite(prev.t1) ? smooth01((prev.t1 - t) / prev.fadeOut) : 1);
    const lv = clamp01(keep) * prevI * (1 - x);
    if (lv > 1e-4) out.push({ prog: prev, level: lv });
  }
  out.push({ prog, level: programmeFade(prog, t) * relativeLevel(prog, t, I) });
  return out;
}

const DEFAULT_BANDS = ["kick", "snare", "toms", "hihat", "bass", "guitar", "piano", "other", "vocals"];

/** The level of each band in 0..1 at time t: the lane's dBFS mapped from `floor` to `ceil` dB (linear in dB).
 *  Bands the map lacks read 0; "loudness" reads the momentary loudness instead (LUFS over the same range + 10). */
export function eqLevels(src: WallSources, t: number, bands: string[], floor = -40, ceil = -8): number[] {
  const i = Math.max(0, Math.floor(t / (src.hop || 0.1)));
  const span = Math.max(1e-6, ceil - floor);
  return bands.map((b) => {
    let db: number | undefined;
    if (b === "loudness") { const v = src.loudness?.[Math.min(i, (src.loudness?.length ?? 1) - 1)]; db = v === undefined ? undefined : v + 10; }
    else { const lane = src.envelopes?.[b]; db = lane ? lane[Math.min(i, lane.length - 1)] : undefined; }
    if (db === undefined || !Number.isFinite(db)) return 0;
    return Math.min(1, Math.max(0, (db - floor) / span));
  });
}

/** The waveform window: `columns` pairs of (min, max) in -1..1 for the `seconds` around t (centred on the
 *  playhead), from the decoded mix when present, else the map's mix envelope as a symmetric amplitude. */
export function waveformWindow(src: WallSources, t: number, seconds: number, columns: number, out?: Float32Array): Float32Array {
  const res = out && out.length >= columns * 2 ? out : new Float32Array(columns * 2);
  const w = src.waveform;
  if (w) {
    const samplesPerCol = (seconds * w.rate) / columns;
    const start = (t - seconds / 2) * w.rate;
    for (let c = 0; c < columns; c++) {
      let lo = 1, hi = -1;
      const a = Math.floor(start + c * samplesPerCol), b = Math.max(a + 1, Math.floor(start + (c + 1) * samplesPerCol));
      for (let s = a; s < b; s++) {
        if (s < 0 || s >= w.min.length) continue;
        if (w.min[s] < lo) lo = w.min[s];
        if (w.max[s] > hi) hi = w.max[s];
      }
      if (hi < lo) { lo = 0; hi = 0; }
      res[c * 2] = lo; res[c * 2 + 1] = hi;
    }
    return res;
  }
  const lane = src.envelopes?.mix ?? src.envelopes?.drums ?? null;
  for (let c = 0; c < columns; c++) {
    const tc = t - seconds / 2 + ((c + 0.5) / columns) * seconds;
    let amp = 0;
    if (lane) {
      const i = Math.floor(tc / (src.hop || 0.1));
      const db = i >= 0 && i < lane.length ? lane[i] : -80;
      amp = Math.pow(10, Math.min(0, db) / 20);
    }
    res[c * 2] = -amp; res[c * 2 + 1] = amp;
  }
  return res;
}

/** The cells lit by the kick programme at `hit` (the hit count since the programme's start): a seeded choice of
 *  `fraction` of the w x h cells, the same cells for the same hit on every play. */
export function kickCells(w: number, h: number, hit: number, fraction: number, seed: number): Uint8Array {
  const cells = new Uint8Array(w * h);
  const next = rng(seed * 7919 + hit * 104729 + 17);
  const n = Math.round(w * h * Math.min(1, Math.max(0, fraction)));
  for (let k = 0; k < n; k++) cells[Math.floor(next() * w * h) % (w * h)] = 1;
  return cells;
}


/** The third set's drawing functions by name, gathered on first use (the modules import this one's helpers, so the
 *  table is not built while the modules are still loading). */
let MORE: Record<string, DrawFn> | null = null;
function moreProgramme(name: string): DrawFn | undefined {
  MORE ??= { ...GENERATIVE_MORE, ...MUSIC_MORE, ...TEXT_MORE, ...COVER_MORE };
  return MORE[name];
}

/** Draws the programmes into a DataTexture of the wall's LED grid and keeps the frame's mean colour. */
export class WallProgrammes {
  readonly texture: DataTexture;
  /** the mean colour of the last frame drawn (0..1 each), for the wall's light */
  mean: RGB = [0, 0, 0];
  /** whether the last frame drew a programme (false: the material's procedural pattern is showing) */
  active = false;
  private canvas: HTMLCanvasElement | OffscreenCanvas;
  private ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  private pixels: Uint8Array;
  private wave: Float32Array;
  private lastKick = -1;
  private fadeLevel = 1;
  /** the texture holds a dark frame (a programme ran out and none followed yet) */
  private dark = false;
  private kickFrame: Uint8Array | null = null;

  /** The canvas the last frame was drawn on, at the LED resolution, top row first (the wall preview page draws it). */
  get frame(): HTMLCanvasElement | OffscreenCanvas { return this.canvas; }

  /** The last frame drawn as a PNG at the LED resolution (a debugging aid: `__rig.wallShot`). */
  async snapshot(): Promise<Blob> {
    const c = this.canvas as OffscreenCanvas & HTMLCanvasElement;
    if (typeof c.convertToBlob === "function") return c.convertToBlob({ type: "image/png" });
    return new Promise((res) => c.toBlob((b: Blob | null) => res(b as Blob), "image/png"));
  }

  constructor(readonly width: number, readonly height: number) {
    this.pixels = new Uint8Array(width * height * 4);
    this.texture = new DataTexture(this.pixels, width, height, RGBAFormat, UnsignedByteType);
    this.texture.minFilter = NearestFilter; this.texture.magFilter = NearestFilter;
    this.texture.wrapS = ClampToEdgeWrapping; this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.colorSpace = LinearSRGBColorSpace;
    this.texture.flipY = false;
    this.texture.needsUpdate = true;
    this.canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(width, height) : Object.assign(document.createElement("canvas"), { width, height });
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    this.wave = new Float32Array(width * 2);
  }

  /** Draw the programme in force (null = none: the material's own pattern shows and the texture is left alone).
   *  `colour` is the wall's colour channel at t (the material multiplies the wall's intensity in, so the pixels
   *  keep their precision at low levels); the programme's own colour parameters override it where given. Returns
   *  whether the texture shows. A programme whose `beats` have run out leaves the wall dark until the next one: the
   *  procedural pattern belongs to sheets that name no programme (or clear it with `programme: null`), and falling
   *  back to it between two programmes flashed it at the last one's level (the Someone Like You title's end at
   *  bar 7, the owner, 2026-11-08). */
  render(prog: WallProgramme | null, colour: RGB, clock: WallClock, src: WallSources): boolean {
    if (!prog || clock.t < prog.t0) { this.active = false; this.mean = [0, 0, 0]; return false; }
    if (clock.t >= prog.t1) {
      if (!this.dark) { this.pixels.fill(0); this.texture.needsUpdate = true; this.dark = true; }
      this.active = true; this.mean = [0, 0, 0];
      return true;
    }
    this.dark = false;
    const ctx = this.ctx as CanvasRenderingContext2D;
    const W = this.width, H = this.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    // the programme in force at its fades (a smooth ramp in from t0 over fadeIn, out to t1 over fadeOut), and while
    // it fades in, the one it replaced fading out under it: the two are added, each at its own level
    const layers = wallLayers(prog, clock.t, clock.intensity);
    layers.forEach(({ prog: pr, level }, i) => {
      ctx.globalCompositeOperation = i === 0 ? "source-over" : "lighter";
      this.drawOne(ctx, pr, colour, level, clock, src, 0);
    });
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    const img = ctx.getImageData(0, 0, W, H).data;
    // the texture's row 0 is the wall's bottom (uv y up), the canvas's row 0 its top: copy flipped
    let r = 0, g = 0, b = 0;
    for (let y = 0; y < H; y++) {
      const srcRow = (H - 1 - y) * W * 4, dstRow = y * W * 4;
      for (let x = 0; x < W * 4; x += 4) {
        const R = img[srcRow + x], G = img[srcRow + x + 1], B = img[srcRow + x + 2];
        this.pixels[dstRow + x] = R; this.pixels[dstRow + x + 1] = G; this.pixels[dstRow + x + 2] = B; this.pixels[dstRow + x + 3] = 255;
        r += R; g += G; b += B;
      }
    }
    const n = W * H * 255;
    this.mean = [r / n, g / n, b / n];
    this.texture.needsUpdate = true;
    this.active = true;
    return true;
  }

  /** One programme drawn on the canvas at its level: the first and second sets by their methods here, the third set
   *  by its functions (wall-generative.ts, wall-music.ts, wall-text.ts, wall-cover.ts) through a Draw. `depth` keeps a
   *  cover's `sides: "continue"` from drawing a chain of programmes under it. */
  private drawOne(ctx: CanvasRenderingContext2D, pr: WallProgramme, colour: RGB, level: number, clock: WallClock, src: WallSources, depth: number): void {
    const col: RGB = [colour[0] * level, colour[1] * level, colour[2] * level];
    this.fadeLevel = level;
    const p = pr.params;
    const more = moreProgramme(pr.name);
    if (more) {
      ctx.save();
      more(this.drawFor(ctx, pr, colour, level, clock, src, depth));
      ctx.restore();
      this.fadeLevel = level;
      return;
    }
    switch (pr.name) {
      case "title":
        // the title with the album art (wall-text.ts): the cover first, or beside the names; without art, the title alone
        if (p.cover && src.cover) { ctx.save(); drawTitleCover(this.drawFor(ctx, pr, colour, level, clock, src, depth), (k) => this.drawTitle(ctx, p, [col[0] * k, col[1] * k, col[2] * k], src)); ctx.restore(); }
        else this.drawTitle(ctx, p, col, src);
        break;
      case "eq": this.drawEq(ctx, p, col, clock, src); break;
      case "waveform": this.drawWaveform(ctx, p, col, clock, src); break;
      case "geometric": this.drawGeometric(ctx, p, col, clock); break;
      case "kick": this.drawKick(ctx, p, col, clock, pr); break;
      case "mask": this.drawMask(ctx, p, col); break;
      case "roll": this.drawRoll(ctx, p, col, clock, src); break;
      case "drums": this.drawDrums(ctx, p, col, clock, src); break;
      case "ripples": this.drawRipples(ctx, p, col, clock, src); break;
      case "ridge": this.drawRidge(ctx, p, col, clock, src); break;
      case "rain": this.drawRain(ctx, p, col, clock, src); break;
      case "chords": this.drawChords(ctx, p, col, clock, src); break;
      case "tunnel": this.drawTunnel(ctx, p, col, clock, src); break;
      case "stars": this.drawStars(ctx, p, col, clock, src); break;
      case "aurora": this.drawAurora(ctx, p, col, clock, src); break;
      case "scope": this.drawScope(ctx, p, col, clock, src); break;
      case "kaleido": this.drawKaleido(ctx, p, col, clock, src, pr); break;
      case "weave": this.drawWeave(ctx, p, col, clock, src, pr); break;
      case "spiro": this.drawSpiro(ctx, p, col, clock, src, pr); break;
      case "warp": this.drawWarp(ctx, p, col, clock, src); break;
      case "mosaic": this.drawMosaic(ctx, p, col, clock, src); break;
    }
  }

  private memoMap = new Map<string, unknown>();
  private scratchCanvas: { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D; img: ImageData } | null = null;
  /** The Draw a third-set programme is handed (wall-util.ts). */
  private drawFor(ctx: CanvasRenderingContext2D, pr: WallProgramme, colour: RGB, level: number, clock: WallClock, src: WallSources, depth: number): Draw {
    const col: RGB = [colour[0] * level, colour[1] * level, colour[2] * level];
    const p = pr.params;
    return {
      ctx, W: this.width, H: this.height, col, level, clock, src, p, prog: pr,
      tint: (v, k = 1) => { const c = typeof v === "string" ? hexRgb(v, col).map((x) => x * level) as RGB : col; return [c[0] * k, c[1] * k, c[2] * k]; },
      accent: () => (typeof p.hex2 === "string" ? hexRgb(p.hex2, col).map((x) => x * level) as RGB : [Math.min(1, col[0] * 0.45 + 0.55 * level), Math.min(1, col[1] * 0.45 + 0.55 * level), Math.min(1, col[2] * 0.45 + 0.55 * level)]),
      memo: <T>(key: string, make: () => T): T => { if (!this.memoMap.has(key)) { if (this.memoMap.size > 400) this.memoMap.clear(); this.memoMap.set(key, make()); } return this.memoMap.get(key) as T; },
      scratch: () => {
        if (!this.scratchCanvas) { const c = makeCanvas(this.width, this.height); this.scratchCanvas = { ...c, img: c.ctx.createImageData(this.width, this.height) }; }
        return this.scratchCanvas;
      },
      hits: (fallback) => this.hitsOf(p, src, fallback),
      drawPrev: depth === 0 && pr.prev ? () => this.drawOne(ctx, pr.prev!, colour, level, clock, src, depth + 1) : undefined,
    };
  }

  private drawTitle(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, src: WallSources): void {
    const W = this.width, H = this.height;
    const raw = str(p.text, "$title").replace(/\$title/g, src.title || "");
    const names = raw.split(/\n| - /).map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    const align = str(p.align, "centre");
    ctx.fillStyle = css(col);
    ctx.textAlign = align === "left" ? "left" : align === "right" ? "right" : "center";
    ctx.textBaseline = "middle";
    const x = align === "left" ? Math.round(W * 0.04) : align === "right" ? Math.round(W * 0.96) : W / 2;
    // the face: `font` is a CSS family list (the display face a look picks: "Impact, 'Arial Black', sans-serif"),
    // `weight` and `style` its weight and style; the default is the bold sans the proof sheet used
    const family = str(p.font, "Arial, Helvetica, sans-serif");
    const weight = str(p.weight, "bold");
    const style = str(p.style, "normal");
    const font = (px: number) => `${style} ${weight} ${px}px ${family}`;
    // the rows and their sizes: the block fits the wall's height, each row its width (wall-text.ts `titleLayout`)
    ctx.font = font(100);
    const lay = titleLayout(names, W, H, num(p.size, names.length > 1 ? 0.34 : 0.45) * H, (s) => ctx.measureText(s).width);
    const gap = lay.size * TITLE_GAP;
    const top = H / 2 - ((lay.lines.length - 1) * gap) / 2;
    lay.lines.forEach((line, i) => {
      ctx.font = font(lay.px[i]);
      ctx.fillText(line, x, top + i * gap);
    });
  }

  private drawEq(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height;
    const bands = Array.isArray(p.bands) && p.bands.length ? (p.bands as unknown[]).filter((b): b is string => typeof b === "string") : DEFAULT_BANDS.filter((b) => !!src.envelopes?.[b]);
    const list = bands.length ? bands : ["loudness"];
    const levels = eqLevels(src, clock.t, list, num(p.floor, -40), num(p.ceil, -8));
    const mirror = p.mirror !== false;
    const cols = mirror ? list.length * 2 : list.length;
    const gapCells = Math.max(1, Math.round(num(p.gap, 2)));
    const colW = (W - gapCells * (cols + 1)) / cols;
    const top: RGB = Array.isArray(p.top) && p.top.length === 3 ? [Number(p.top[0]), Number(p.top[1]), Number(p.top[2])] : typeof p.top === "string" ? hexRgb(p.top, col) : [Math.min(1, col[0] * 1.6 + 0.2), Math.min(1, col[1] * 1.6 + 0.2), Math.min(1, col[2] * 1.6 + 0.2)];
    for (let c = 0; c < cols; c++) {
      const bi = mirror ? (c < list.length ? list.length - 1 - c : c - list.length) : c;
      const lv = levels[bi];
      const x = gapCells + c * (colW + gapCells);
      const hgt = Math.round(lv * H);
      if (hgt <= 0) continue;
      const grad = ctx.createLinearGradient(0, H, 0, 0);
      grad.addColorStop(0, css(col)); grad.addColorStop(1, css([top[0] * (col[0] > 0 ? 1 : 0) + (col[0] > 0 ? 0 : 0), top[1], top[2]]));
      ctx.fillStyle = grad;
      ctx.fillRect(Math.round(x), H - hgt, Math.round(colW), hgt);
    }
  }

  private drawWaveform(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height;
    const seconds = num(p.seconds, 2);
    const wave = waveformWindow(src, clock.t, seconds, W, this.wave);
    const gain = num(p.gain, 1);
    const mid = H / 2;
    ctx.fillStyle = css(col);
    for (let x = 0; x < W; x++) {
      const lo = clamp01(-wave[x * 2] * gain), hi = clamp01(wave[x * 2 + 1] * gain);
      const y0 = Math.round(mid - hi * mid), y1 = Math.round(mid + lo * mid);
      ctx.fillRect(x, y0, 1, Math.max(1, y1 - y0));
    }
    // the playhead: a brighter column in the middle
    ctx.fillStyle = css([Math.min(1, col[0] + 0.3), Math.min(1, col[1] + 0.3), Math.min(1, col[2] + 0.3)]);
    ctx.fillRect(Math.floor(W / 2), 0, 1, H);
  }

  private drawGeometric(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock): void {
    const W = this.width, H = this.height;
    const design = str(p.design, "bars");
    const speed = num(p.speed, 4);
    const scale = Math.max(2, num(p.scale, Math.round(H / 6)));
    const phase = speed !== 0 ? clock.beat / speed : 0;   // cycles
    const f = phase - Math.floor(phase);
    ctx.fillStyle = css(col);
    switch (design) {
      case "bars": {
        // vertical bars a `scale` wide, scrolling one period per cycle
        const period = scale * 2;
        for (let x = -period + Math.round(f * period); x < W + period; x += period) ctx.fillRect(x, 0, scale, H);
        break;
      }
      case "grid": {
        // a lattice of lines `scale` apart, breathing with the cycle
        const thick = Math.max(1, Math.round(1 + 2 * Math.sin(Math.PI * f) ** 2));
        for (let x = 0; x < W; x += scale) ctx.fillRect(x, 0, thick, H);
        for (let y = 0; y < H; y += scale) ctx.fillRect(0, y, W, thick);
        break;
      }
      case "diamonds": {
        // nested diamonds from the centre, growing with the cycle
        const cx = W / 2, cy = H / 2;
        const step = scale;
        const maxR = Math.hypot(cx, cy) + step;
        for (let r = (f * step); r < maxR; r += step) {
          ctx.beginPath();
          ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r * (W / H), cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r * (W / H), cy); ctx.closePath();
          ctx.lineWidth = Math.max(1, step * 0.25);
          ctx.strokeStyle = css(col);
          ctx.stroke();
        }
        break;
      }
      case "rings": {
        // concentric rings from the centre, growing with the cycle
        const cx = W / 2, cy = H / 2;
        const step = scale;
        const maxR = Math.hypot(cx, cy) + step;
        ctx.lineWidth = Math.max(1, step * 0.3);
        ctx.strokeStyle = css(col);
        for (let r = f * step + 0.5; r < maxR; r += step) { ctx.beginPath(); ctx.ellipse(cx, cy, r * (W / H), r, 0, 0, Math.PI * 2); ctx.stroke(); }
        break;
      }
      default:
        break;
    }
  }

  private drawKick(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, prog: WallProgramme): void {
    const W = this.width, H = this.height;
    const subdivision = Math.max(1, num(p.subdivision, 1));
    const cell = Math.max(1, Math.round(num(p.cell, 4)));
    const cw = Math.ceil(W / cell), chh = Math.ceil(H / cell);
    const hit = Math.floor((clock.beat - prog.beat0) * subdivision + 1e-9);
    if (hit !== this.lastKick || !this.kickFrame || this.kickFrame.length !== cw * chh) { this.kickFrame = kickCells(cw, chh, hit, num(p.cells, 0.15), num(p.seed, 1)); this.lastKick = hit; }
    const phase = clock.subdivisionPhase(subdivision);
    const decay = num(p.decay, 3);
    const a = Math.exp(-phase * decay);
    ctx.fillStyle = css(col, a);
    for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) if (this.kickFrame[y * cw + x]) ctx.fillRect(x * cell, y * cell, cell, cell);
  }

  /** `roll`: the song as a piano roll scrolling past a playhead: time across the wall (`seconds` visible, the
   *  playhead at `at` of the width), pitch up the wall (`lo`..`hi`, MIDI), one layer per lane (`layers`, default the
   *  voice as a line over the piano as dots), `thickness` LEDs thick with a `glow` halo. Notes sounding at the
   *  playhead are at full, the ones played fade as they leave to the left, the ones to come are faint (`ahead`). */
  private drawRoll(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height;
    const seconds = Math.max(0.5, num(p.seconds, 8));
    const at = clamp01(num(p.at, 0.6));
    const lo = num(p.lo, 45), hi = Math.max(lo + 1, num(p.hi, 80));
    const ahead = clamp01(num(p.ahead, 0.18));
    const margin = Math.round(H * 0.12);
    const thick = Math.max(1, num(p.thickness, 3));   // the melody's line in LEDs; the dots are two thirds of it
    const glowPx = Math.max(0, num(p.glow, 5));       // a soft halo around what sounds, in LEDs
    const t = clock.t;
    const t0 = t - at * seconds, t1 = t + (1 - at) * seconds;
    const x = (time: number) => ((time - t0) / seconds) * W;
    const y = (pitch: number) => H - margin - ((pitch - lo) / (hi - lo)) * (H - 2 * margin);
    const layers: RollLayer[] = Array.isArray(p.layers) && p.layers.length
      ? (p.layers as Record<string, unknown>[]).map((l) => ({ lane: str(l.lane, "vocals"), style: l.style === "dots" ? "dots" : "line", level: num(l.level, 1), hex: typeof l.hex === "string" ? l.hex : undefined }))
      : [{ lane: "piano", style: "dots", level: 0.45 }, { lane: "vocals", style: "line", level: 1 }];
    // a pen at the playhead: the part of a note already sung is drawn bright (fading as it scrolls away), the part
    // still to come faint, so the bright line's head is the voice now and steps to a new pitch as the note strikes
    const tau = Math.max(0.3, at * seconds * 0.45);
    const sung = (end: number) => Math.max(0, Math.exp(-(t - Math.min(end, t)) / tau));
    for (const layer of layers) {
      const notes = src.notes?.[layer.lane];
      if (!notes?.length) continue;
      const base = layer.hex ? hexRgb(layer.hex, col).map((v) => v * this.fadeLevel) as RGB : col;
      const shade = (k: number) => css([base[0] * layer.level * k, base[1] * layer.level * k, base[2] * layer.level * k]);
      const visible = notesIn(notes, t0, t1);
      ctx.shadowBlur = glowPx; ctx.shadowColor = shade(0.8);
      if (layer.style === "dots") {
        const h = Math.max(2, Math.round(thick * 0.67));
        for (const [on, off, pitch] of visible) {
          if (pitch < lo || pitch > hi) continue;
          const end = Math.min(off, on + 0.6), yy = Math.round(y(pitch) - h / 2);
          // a dash whose onset has passed the playhead is struck: bright; one still to come is faint
          ctx.fillStyle = shade(on <= t ? sung(end) : ahead);
          const x0 = Math.round(x(on)), x1 = Math.round(x(end));
          ctx.fillRect(x0, yy, Math.max(2, x1 - x0), h);
        }
      } else {
        // the melody: each note a bar at its pitch, joined to the next when the voice moves on without a breath; the
        // sung part and the part to come split at the playhead
        ctx.lineWidth = thick;
        ctx.lineCap = "round";
        const seg = (ta: number, pa: number, tb: number, pb: number, k: number) => {
          if (tb <= ta && pa === pb) return;
          ctx.strokeStyle = shade(k);
          ctx.beginPath(); ctx.moveTo(x(ta), y(pa)); ctx.lineTo(x(tb), y(pb)); ctx.stroke();
        };
        let pen: number | null = null;
        const melody = melodyLine(visible.filter((n) => n[2] >= lo && n[2] <= hi));
        for (let i = 0; i < melody.length; i++) {
          const [on, off, pitch] = melody[i];
          if (on <= t) { seg(on, pitch, Math.min(off, t), pitch, sung(off)); if (off > t) pen = pitch; }
          if (off > t) seg(Math.max(on, t), pitch, off, pitch, ahead);
          const nx = melody[i + 1];
          if (nx && rollJoins(melody[i], nx)) seg(off, pitch, nx[0], nx[2], nx[0] <= t ? sung(nx[0]) : ahead);
        }
        // the pen: a brighter point where the voice is now
        if (pen !== null) {
          ctx.fillStyle = shade(1);
          ctx.beginPath(); ctx.arc(x(t), y(pen), thick * 0.9, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.shadowBlur = 0;
    // the playhead: a faint column where the song is now
    ctx.fillStyle = css([col[0] * 0.12, col[1] * 0.12, col[2] * 0.12]);
    ctx.fillRect(Math.round(at * W), margin, 1, H - 2 * margin);
  }

  private drawMask(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB): void {
    const W = this.width, H = this.height;
    const frame = Math.max(1, Math.round(num(p.frame, 3)));
    ctx.fillStyle = css(col);
    ctx.fillRect(0, 0, W, frame); ctx.fillRect(0, H - frame, W, frame);
    ctx.fillRect(0, 0, frame, H); ctx.fillRect(W - frame, 0, frame, H);
  }

  /** A colour from a parameter (`hex` string) or the programme's own, scaled by a level. */
  private tint(v: unknown, col: RGB, k = 1): RGB {
    const c = typeof v === "string" ? hexRgb(v, col).map((x) => x * this.fadeLevel) as RGB : col;
    return [c[0] * k, c[1] * k, c[2] * k];
  }

  /** `drums`: the kit played on the wall. The kick a disc in the middle swelling on each hit, the snare two bars either
   *  side, the hats a row of cells across the top lit one after another, the toms two discs low at the sides, a crash
   *  two rings opening from the top corners and the frame flashing. Each element decays from its hit (`decay` seconds,
   *  the crash four times as long), at the hit's velocity; at rest the kit stands at `rest` (0.06) so it reads as a
   *  kit. `snare_hex`, `hats_hex`, `crash_hex` colour the elements apart from the kick's. */
  private drawDrums(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const decay = Math.max(0.05, num(p.decay, 0.3));
    const rest = clamp01(num(p.rest, 0.06));
    const L = (lane: string, d = decay) => rest + (1 - rest) * hitLevel(src.lanes?.[lane], t, d);
    const k = L("kick"), s = L("snare", decay * 0.8), tm = L("toms"), cr = hitLevel(src.lanes?.cymbals, t, decay * 4);
    const kick = this.tint(p.kick_hex, col), snare = this.tint(p.snare_hex, col), hats = this.tint(p.hats_hex, col), crash = this.tint(p.crash_hex, col);
    ctx.shadowBlur = 6;
    // the kick: a disc swelling a little on the hit
    const R = H * 0.3 * (0.88 + 0.12 * k);
    ctx.shadowColor = css(kick, k); ctx.fillStyle = css(kick, k);
    ctx.beginPath(); ctx.arc(W / 2, H * 0.56, R, 0, Math.PI * 2); ctx.fill();
    // the snare: two bars either side
    ctx.shadowColor = css(snare, s); ctx.fillStyle = css(snare, s);
    for (const x of [W * 0.3, W * 0.7]) ctx.fillRect(Math.round(x - W * 0.022), Math.round(H * 0.2), Math.round(W * 0.044), Math.round(H * 0.68));
    // the toms: two discs low at the sides
    ctx.shadowColor = css(snare, tm); ctx.fillStyle = css(snare, tm);
    for (const x of [W * 0.13, W * 0.87]) { ctx.beginPath(); ctx.arc(x, H * 0.66, H * 0.16, 0, Math.PI * 2); ctx.fill(); }
    // the hats: sixteen cells across the top, each hit lighting the next, the last four fading behind it
    const hh = src.lanes?.hihat ?? [];
    const recent = recentHits(hh, t, 2);
    const cells = 16, cw = W / cells;
    ctx.shadowBlur = 3;
    for (let c = 0; c < cells; c++) { ctx.fillStyle = css(hats, rest * 0.6); ctx.fillRect(Math.round(c * cw + cw * 0.2), Math.round(H * 0.05), Math.round(cw * 0.6), Math.round(H * 0.07)); }
    const lastIdx = (() => { let lo = 0, hi = hh.length - 1, f = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (hh[m][0] <= t) { f = m; lo = m + 1; } else hi = m - 1; } return f; })();
    for (let j = 0; j < Math.min(4, recent.length); j++) {
      const [ht, v] = recent[recent.length - 1 - j];
      const a = Math.pow(v, 0.6) * Math.exp(-(t - ht) / Math.max(0.05, decay * 1.5));
      const c = (lastIdx - j + cells * 1000) % cells;
      ctx.shadowColor = css(hats, a); ctx.fillStyle = css(hats, a);
      ctx.fillRect(Math.round(c * cw + cw * 0.2), Math.round(H * 0.05), Math.round(cw * 0.6), Math.round(H * 0.07));
    }
    // the crash: rings opening from the two top corners and the frame
    if (cr > 0.01) {
      const last = recentHits(src.lanes?.cymbals ?? [], t, decay * 20);
      const age = last.length ? t - last[last.length - 1][0] : 0;
      ctx.shadowBlur = 8; ctx.strokeStyle = css(crash, cr); ctx.shadowColor = css(crash, cr); ctx.lineWidth = 2;
      for (const x of [0, W]) { ctx.beginPath(); ctx.arc(x, 0, H * (0.3 + 2.2 * Math.min(1, age / (decay * 4))), 0, Math.PI * 2); ctx.stroke(); }
      ctx.fillStyle = css(crash, cr * 0.8);
      ctx.fillRect(0, 0, W, 2); ctx.fillRect(0, H - 2, W, 2); ctx.fillRect(0, 0, 2, H); ctx.fillRect(W - 2, 0, 2, H);
    }
    ctx.shadowBlur = 0;
  }

  /** `ripples`: rain on a pond. Each hit of a layer's lane drops a ring at a seeded place (the same place every play)
   *  that opens and fades over `life` seconds, its size by the layer's `size`; default the kick's big rings and the
   *  snare's small ones. `layers: [{ lane, size, level, hex }]`. */
  private drawRipples(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const life = Math.max(0.2, num(p.life, 1.6));
    const seed = num(p.seed, 3);
    const layers = Array.isArray(p.layers) && p.layers.length
      ? (p.layers as Record<string, unknown>[]).map((l) => ({ lane: str(l.lane, "kick"), size: num(l.size, 1), level: num(l.level, 1), hex: l.hex }))
      : [{ lane: "kick", size: 1, level: 1, hex: undefined }, { lane: "snare", size: 0.55, level: 0.7, hex: undefined }];
    ctx.shadowBlur = 4;
    for (const layer of layers) {
      const c = this.tint(layer.hex, col, layer.level);
      for (const [ht, v] of recentHits(src.lanes?.[layer.lane] ?? [], t, life)) {
        const f = (t - ht) / life;
        const r1 = rng(Math.round(ht * 1000) * 13 + seed * 7 + layer.lane.length);
        const cx = W * (0.08 + 0.84 * r1()), cy = H * (0.2 + 0.6 * r1());
        const r = layer.size * H * 0.75 * (1 - Math.pow(1 - f, 2.2));
        const a = Math.pow(1 - f, 1.4) * Math.pow(Math.max(0.2, v), 0.6);
        ctx.lineWidth = Math.max(1, 2.5 * (1 - f) + 0.6);
        ctx.strokeStyle = css(c, a); ctx.shadowColor = css(c, a);
        ctx.beginPath(); ctx.arc(cx, cy, Math.max(0.5, r), 0, Math.PI * 2); ctx.stroke();
        if (r > 4) { ctx.strokeStyle = css(c, a * 0.45); ctx.beginPath(); ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2); ctx.stroke(); }
      }
    }
    ctx.shadowBlur = 0;
  }

  /** `ridge`: the record sleeve's ridgeline. `lines` slices of the mix's waveform stacked up the wall, the newest at the
   *  bottom, a new one every `step` beats as the older ones climb away and fade; each slice is `window` seconds of the
   *  mix around its time across the wall, swelling in the middle, and hides the slices behind it. */
  private drawRidge(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const lines = Math.max(3, Math.round(num(p.lines, 16)));
    const step = Math.max(0.125, num(p.step, 0.5));
    const windowS = Math.max(0.1, num(p.window, 1.2));
    const gain = num(p.gain, 1.6);
    const beatS = clock.beatSeconds ?? 0.5;
    const ph = clock.beat / step - Math.floor(clock.beat / step);
    const top = H * 0.08, bottom = H * 0.95;
    const gap = (bottom - top) / lines;
    const cols = Math.round(W / 2);
    const wave = new Float32Array(cols * 2);
    ctx.lineWidth = 1.4;
    for (let k = lines; k >= 0; k--) {
      const tk = t - (k + ph) * step * beatS;
      const yb = bottom - (k + ph) * gap;
      if (yb < top - gap) continue;
      waveformWindow(src, tk, windowS, cols, wave);
      ctx.beginPath();
      for (let i = 0; i < cols; i++) {
        const u = i / (cols - 1);
        const bell = 0.12 + 0.88 * Math.exp(-(((u - 0.5) / 0.2) ** 2));
        const amp = clamp01(((wave[i * 2 + 1] - wave[i * 2]) / 2) * gain) * bell;
        const y = yb - amp * gap * 4.5;
        if (i === 0) ctx.moveTo(0, y); else ctx.lineTo(u * W, y);
      }
      // hide what is behind: fill black from the line down to its base, then stroke the line
      ctx.lineTo(W, yb + gap); ctx.lineTo(0, yb + gap); ctx.closePath();
      ctx.fillStyle = "#000"; ctx.fill();
      const fade = Math.pow(1 - Math.min(1, (k + ph) / (lines + 1)), 0.6) * (k === lines ? 1 - ph : 1);
      ctx.strokeStyle = css(col, fade);
      ctx.beginPath();
      for (let i = 0; i < cols; i++) {
        const u = i / (cols - 1);
        const bell = 0.12 + 0.88 * Math.exp(-(((u - 0.5) / 0.2) ** 2));
        const amp = clamp01(((wave[i * 2 + 1] - wave[i * 2]) / 2) * gain) * bell;
        const y = yb - amp * gap * 4.5;
        if (i === 0) ctx.moveTo(0, y); else ctx.lineTo(u * W, y);
      }
      ctx.stroke();
    }
  }

  /** `rain`: the notes falling onto a keyboard. Pitch across the wall (`lo`..`hi`, MIDI), time down it: each note
   *  falls from the top over `seconds` and lands on the key line near the bottom as it sounds, a bar as long as the
   *  note, flaring as it strikes. `layers: [{ lane, level, hex }]` (default the guitar lane). */
  private drawRain(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const seconds = Math.max(0.5, num(p.seconds, 3));
    const lo = num(p.lo, 45), hi = Math.max(lo + 1, num(p.hi, 80));
    const key = H * 0.86, margin = W * 0.04;
    const x = (pitch: number) => margin + ((pitch - lo) / (hi - lo)) * (W - 2 * margin);
    const y = (time: number) => key - ((time - t) / seconds) * key;
    const colW = Math.max(2, ((W - 2 * margin) / (hi - lo + 1)) * 0.75);
    const layers = Array.isArray(p.layers) && p.layers.length
      ? (p.layers as Record<string, unknown>[]).map((l) => ({ lane: str(l.lane, "guitar"), level: num(l.level, 1), hex: l.hex }))
      : [{ lane: "guitar", level: 1, hex: undefined }];
    for (const layer of layers) {
      const c = this.tint(layer.hex, col, layer.level);
      const notes = src.notes?.[layer.lane];
      if (!notes?.length) continue;
      for (const [on, off, pitch, v] of notesIn(notes, t - 0.4, t + seconds)) {
        if (pitch < lo || pitch > hi) continue;
        const end = Math.min(off, on + 1.2);
        const xx = Math.round(x(pitch) - colW / 2);
        const a = Math.pow(Math.max(0.3, Math.min(1, v)), 0.5);
        if (on > t) {
          const y0 = y(on), y1 = Math.max(0, y(end));
          ctx.fillStyle = css(c, 0.4 * a); ctx.fillRect(xx, Math.round(y1), Math.round(colW), Math.max(2, Math.round(y0 - y1)));
        } else {
          const age = t - on;
          const flare = Math.exp(-age / 0.25);
          ctx.shadowBlur = 6; ctx.shadowColor = css(c, a);
          ctx.fillStyle = css(c, a * (0.45 + 0.55 * flare));
          const h = Math.max(2, Math.round(4 + 6 * flare));
          if (end > t) ctx.fillRect(xx, Math.round(key - h), Math.round(colW), h);
          else if (age < 0.6) { ctx.fillStyle = css(c, a * 0.4 * (1 - age / 0.6)); ctx.fillRect(xx, Math.round(key - 2), Math.round(colW), 2); }
          ctx.shadowBlur = 0;
        }
      }
    }
    ctx.fillStyle = css(col, 0.25); ctx.fillRect(0, Math.round(key), W, 1);
  }

  /** `chords`: the harmony on a clock of the twelve notes. Twelve points round an ellipse (C at the top, the semitones
   *  clockwise; `circle: "fifths"` lays them out by fifths instead, where a triad's notes bunch together); the chord
   *  sounding is a triangle joining its root, third and fifth, the root a bright point, gliding to the next chord over
   *  `glide` seconds and flaring as it changes; its name in the middle (`label`, `font`). The map's harmony drives it. */
  private drawChords(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const rows = src.chords ?? [];
    const cx = W / 2, cy = H / 2, rx = Math.min(W * 0.4, H * 1.6), ry = H * 0.42;
    const place = p.circle === "fifths" ? fifthsIndex : (pc: number) => pc;
    const pt = (pc: number): [number, number] => { const a = -Math.PI / 2 + (place(pc) / 12) * Math.PI * 2; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; };
    ctx.strokeStyle = css(col, 0.12); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
    for (let pc = 0; pc < 12; pc++) { const [px, py] = pt(pc); ctx.fillStyle = css(col, 0.22); ctx.fillRect(Math.round(px - 1), Math.round(py - 1), 3, 3); }
    const i = chordIndexAt(rows, t);
    if (i < 0) return;
    const cur = chordTriad(rows[i][2]);
    if (!cur) return;
    const glide = Math.max(0.01, num(p.glide, 0.2));
    const age = t - rows[i][0];
    const prev = i > 0 ? chordTriad(rows[i - 1][2]) : null;
    const g = prev ? smooth01(age / glide) : 1;
    const pts = cur.pcs.map((pc, j) => { const a = pt(pc), b = prev ? pt(prev.pcs[j]) : a; return [b[0] + (a[0] - b[0]) * g, b[1] + (a[1] - b[1]) * g] as [number, number]; });
    const flare = Math.exp(-age / 0.35);
    ctx.shadowBlur = 6; ctx.shadowColor = css(col, 0.8);
    ctx.fillStyle = css(col, 0.18 + 0.25 * flare);
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); ctx.lineTo(pts[1][0], pts[1][1]); ctx.lineTo(pts[2][0], pts[2][1]); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = css(col, 0.75 + 0.25 * flare); ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = css(col, 1);
    ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], 4 + 3 * flare, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
    if (p.label !== false) {
      const family = str(p.font, "Georgia, serif");
      ctx.font = `${str(p.style, "italic")} bold ${Math.round(H * 0.24)}px ${family}`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = css(col, 0.55 + 0.45 * flare);
      ctx.fillText(String(rows[i][2]).replace(/:.*/, ""), cx, cy);
    }
  }

  /** `tunnel`: frames rushing out of a vanishing point, one born on each hit of `lane` (the kick by default; a list of
   *  lanes, e.g. the kick and the snare; the beat when the lanes are missing), coming toward the viewer in perspective
   *  over `life` seconds and leaving past the wall's edge, brighter as they near, along faint rails from the corners
   *  to the vanishing point; `shape` rect or ellipse. */
  private drawTunnel(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const life = Math.max(0.3, num(p.life, 1.8));
    const names = Array.isArray(p.lane) ? (p.lane as unknown[]).filter((x): x is string => typeof x === "string") : [str(p.lane, "kick")];
    const all = names.flatMap((n) => src.lanes?.[n] ?? []);
    const born: [number, number][] = all.length ? names.flatMap((n) => recentHits(src.lanes?.[n] ?? [], t, life))
      : Array.from({ length: Math.ceil(life / (clock.beatSeconds ?? 0.5)) + 1 }, (_, j) => [t - (clock.beatFrac + j) * (clock.beatSeconds ?? 0.5), 1] as [number, number]).filter((h) => t - h[0] < life).reverse();
    const ellipse = p.shape === "ellipse";
    // the rails: the corners to the vanishing point, faint
    ctx.strokeStyle = css(col, 0.1); ctx.lineWidth = 1;
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(W / 2, H / 2); ctx.stroke(); }
    ctx.fillStyle = css(col, 0.25);
    ctx.beginPath(); ctx.arc(W / 2, H / 2, 3, 0, Math.PI * 2); ctx.fill();
    for (const [ht, v] of born) {
      const f = (t - ht) / life;
      // perspective: the frame's distance falls linearly, its size goes as one over the distance
      const s = 0.07 / Math.max(0.05, 1 - 0.95 * f);
      const a = Math.min(1, f * 10) * Math.pow(Math.max(0, 1 - f), 0.25) * Math.pow(Math.max(0.2, Math.min(1, v)), 0.6) * (0.45 + 0.55 * Math.min(1, s));
      ctx.lineWidth = Math.max(1, 3 * Math.min(1.5, s));
      ctx.strokeStyle = css(col, a);
      const w = W * s, h = H * s;
      if (ellipse) { ctx.beginPath(); ctx.ellipse(W / 2, H / 2, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.stroke(); }
      else ctx.strokeRect(W / 2 - w / 2, H / 2 - h / 2, w, h);
    }
  }

  /** `stars`: a night sky. A seeded field of `count` stars at their own faint brightness, drifting sideways a wall's
   *  width every `drift` beats (0 holds them); each hit of `lane` (the hats by default) lights `per` stars of its own
   *  (seeded by the hit) that flare and fade, and a hit of `pulse` (the kick, if given) lifts the whole field. */
  private drawStars(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const n = Math.round(num(p.count, 220)), seed = num(p.seed, 7);
    if (!this.stars || this.stars.n !== n || this.stars.seed !== seed) this.stars = { n, seed, field: starField(n, seed) };
    const field = this.stars.field;
    const drift = num(p.drift, 96);
    const dx = drift ? ((clock.beat / drift) % 1) * W : 0;
    const lift = typeof p.pulse === "string" ? 0.5 * hitLevel(src.lanes?.[p.pulse], t, 0.25) : 0;
    const base = clamp01(num(p.base, 0.55));
    for (const s of field) {
      const xx = Math.round((s.x * W + dx) % W), yy = Math.round(s.y * H);
      ctx.fillStyle = css(col, Math.min(1, s.b * base + lift * s.b));
      ctx.fillRect(xx, yy, 1, 1);
    }
    const per = Math.max(1, Math.round(num(p.per, 3)));
    ctx.shadowBlur = 5;
    for (const [ht, v] of recentHits(src.lanes?.[str(p.lane, "hihat")] ?? [], t, 0.8)) {
      const r1 = rng(Math.round(ht * 1000) * 17 + seed);
      const a = Math.pow(Math.max(0.2, Math.min(1, v)), 0.6) * Math.exp(-(t - ht) / 0.22);
      for (let j = 0; j < per; j++) {
        const s = field[Math.floor(r1() * field.length) % Math.max(1, field.length)];
        if (!s) continue;
        const xx = Math.round((s.x * W + dx) % W), yy = Math.round(s.y * H);
        ctx.shadowColor = css(col, a); ctx.fillStyle = css(col, a);
        ctx.fillRect(xx - 2, yy, 5, 1); ctx.fillRect(xx, yy - 2, 1, 5); ctx.fillRect(xx - 1, yy - 1, 3, 3);
      }
    }
    ctx.shadowBlur = 0;
  }
  private stars: { n: number; seed: number; field: { x: number; y: number; b: number }[] } | null = null;

  /** `aurora`: curtains of light. `ribbons` waves drifting across the wall once every `speed` beats, each a curtain
   *  hanging from its edge, brightest at the edge and fading up; their height follows `follow` (the momentary loudness,
   *  or any lane's envelope), so the curtains rise with the music; `hex2` colours the upper part. */
  private drawAurora(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const ribbons = Math.max(1, Math.round(num(p.ribbons, 3)));
    const speed = Math.max(1, num(p.speed, 16));
    const lvl = eqLevels(src, t, [str(p.follow, "loudness")], num(p.floor, -30), num(p.ceil, -8))[0];
    const upper = this.tint(p.hex2, [col[1] * 0.6, col[2], col[0] * 0.8]);
    const ph = clock.beat / speed;
    const steps = 6;
    for (let r = 0; r < ribbons; r++) {
      const off = r * 2.17;
      for (let x = 0; x < W; x += 2) {
        const u = x / W;
        const edge = H * (0.62 + 0.18 * (r / Math.max(1, ribbons - 1)) - 0.05) + H * 0.12 * Math.sin(2 * Math.PI * (u * 1.3 + ph + off)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * (u * 0.7 - ph * 0.6 + r)));
        const height = H * (0.18 + 0.42 * lvl) * (0.55 + 0.45 * Math.sin(2 * Math.PI * (u * 2.1 + ph * 1.4 + off * 0.5)) ** 2);
        for (let j = 0; j < steps; j++) {
          const f = j / steps;
          const a = (1 - f) * (1 - f) * 0.55;
          const c: RGB = [col[0] * (1 - f) + upper[0] * f, col[1] * (1 - f) + upper[1] * f, col[2] * (1 - f) + upper[2] * f];
          ctx.fillStyle = css(c, a);
          ctx.fillRect(x, Math.round(edge - (f + 1 / steps) * height), 2, Math.max(1, Math.round(height / steps)));
        }
        ctx.fillStyle = css(col, 0.8);
        ctx.fillRect(x, Math.round(edge), 2, 1);
      }
    }
  }

  /** `scope`: the mix's waveform drawn round a ring, a circular oscilloscope: the last `seconds` of the mix spread
   *  round the ring, its radius breathing with the loudness, the ring turning once every `spin` beats, stretched
   *  `stretch` times across the wide wall. */
  private drawScope(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const points = 200;
    const seconds = Math.max(0.05, num(p.seconds, 0.8));
    const gain = num(p.gain, 1.4);
    const wave = waveformWindow(src, t - seconds / 2, seconds, points, this.scopeWave);
    const loud = eqLevels(src, t, ["loudness"], -30, -8)[0];
    const stretch = num(p.stretch, 2.2);
    const R = H * 0.24 * (0.85 + 0.3 * loud);
    const spin = num(p.spin, 32);
    const a0 = spin ? (clock.beat / spin) * Math.PI * 2 : 0;
    ctx.shadowBlur = 6; ctx.shadowColor = css(col, 0.9);
    ctx.strokeStyle = css(col, 0.25); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(W / 2, H / 2, R * stretch * 0.7, R * 0.7, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = css(col, 1); ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= points; i++) {
      const k = i % points;
      const amp = clamp01(((wave[k * 2 + 1] - wave[k * 2]) / 2) * gain);
      const r = R + amp * H * 0.24;
      const a = a0 + (i / points) * Math.PI * 2;
      const xx = W / 2 + Math.cos(a) * r * stretch, yy = H / 2 + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
    }
    ctx.closePath(); ctx.stroke();
    ctx.shadowBlur = 0;
  }
  private scopeWave = new Float32Array(400);

  /** The second colour of a generative programme: `hex2`, else the cue's colour whitened (an accent of the same hue). */
  private accent(p: Record<string, unknown>, col: RGB): RGB {
    if (typeof p.hex2 === "string") return this.tint(p.hex2, col);
    const L = this.fadeLevel;
    return [Math.min(1, col[0] * 0.45 + 0.55 * L), Math.min(1, col[1] * 0.45 + 0.55 * L), Math.min(1, col[2] * 0.45 + 0.55 * L)];
  }
  /** A lane's light at t: its last hit decaying over `decay` seconds (0 where the lane is missing or silent). */
  private laneLight(src: WallSources, lane: string, t: number, decay: number): number { return hitLevel(src.lanes?.[lane], t, decay); }
  /** The hits of a programme's lanes (`lane`: a name or a list, default the kick and the snare together) merged in time
   *  order, a hit within 30 ms of another folded into it. */
  private hitsOf(p: Record<string, unknown>, src: WallSources, fallback: string[]): [number, number][] {
    const names = Array.isArray(p.lane) ? (p.lane as unknown[]).filter((x): x is string => typeof x === "string") : typeof p.lane === "string" ? [p.lane] : fallback;
    const key = names.join("+");
    const lanes = names.map((n) => src.lanes?.[n] ?? []);
    const cached = this.mergedHits.get(key);
    if (cached && cached.src === src.lanes) return cached.hits;
    const all = lanes.flat().sort((a, b) => a[0] - b[0]);
    const out: [number, number][] = [];
    for (const h of all) { const last = out[out.length - 1]; if (last && h[0] - last[0] < 0.03) last[1] = Math.max(last[1], h[1]); else out.push([h[0], h[1]]); }
    this.mergedHits.set(key, { src: src.lanes, hits: out });
    return out;
  }
  private mergedHits = new Map<string, { src: unknown; hits: [number, number][] }>();
  /** The index of the last hit at or before t (-1 before the first). */
  private static lastIndex(hits: readonly [number, number][], t: number): number {
    let lo = 0, hi = hits.length - 1, f = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (hits[m][0] <= t) { f = m; lo = m + 1; } else hi = m - 1; }
    return f;
  }

  /** `warp`: hyperspace. Every hit of `lane` (the kick and the snare by default) throws a burst of streaks from the
   *  middle of the wall out past its edges (`life`, 0.7 s), the seed's number of them (8 to 24), each burst a mirror
   *  image of itself and set half a step round from the last by a seeded alternation, every fourth in the accent colour
   *  (`hex2`); behind them a field of stars streams outward with the beat. A snare roll throws sixteen bursts a bar,
   *  then thirty-two; the loudness's rise lengthens and brightens the streaks. */
  private drawWarp(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const seed = genSeed(p, src.seed, "warp");
    const life = Math.max(0.15, num(p.life, 0.7));
    const hits = this.hitsOf(p, src, ["kick", "snare"]);
    const loud = eqLevels(src, t, ["loudness"], -24, -5)[0];
    const acc = this.accent(p, col);
    const cx = W / 2, cy = H / 2, sx = W * 0.56, sy = H * 0.62;
    const P = (r: number, th: number): [number, number] => [cx + Math.sin(th) * r * sx, cy - Math.cos(th) * r * sy];
    // the star stream: seeded stars, each running out from the middle once every `stream` beats (2), a short streak
    if (!this.warpStars || this.warpStars.seed !== seed) this.warpStars = { seed, field: starField(160, seed) };
    const stream = Math.max(0.25, num(p.stream, 2));
    ctx.lineCap = "round";
    ctx.lineWidth = 1;
    for (const s of this.warpStars.field) {
      const th = s.x * Math.PI * 2, f = (s.y + clock.beat / stream) % 1;
      const r = 0.04 + 1.1 * f * f, len = (0.01 + 0.05 * loud) * (0.4 + f);
      const [x0, y0] = P(r, th), [x1, y1] = P(r + len, th);
      ctx.strokeStyle = css(col, s.b * f * (0.35 + 0.5 * loud));
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2 * cx - x0, y0); ctx.lineTo(2 * cx - x1, y1); ctx.stroke();   // mirrored
    }
    // the bursts
    const last = WallProgrammes.lastIndex(hits, t);
    ctx.shadowBlur = 4;
    for (let j = last; j >= 0 && t - hits[j][0] < life; j--) {
      const [ht, v] = hits[j];
      const f = (t - ht) / life;
      const b = warpBurst(seed, j);
      const sigma = (Math.PI * 2) / b.n;
      const r0 = 0.06 + 1.15 * f * f, len = (b.long ? 0.3 : 0.16) * (0.5 + f) * (0.75 + 0.5 * loud);
      const a = Math.pow(1 - f, 0.8) * Math.pow(Math.max(0.3, Math.min(1, v)), 0.6) * (0.7 + 0.3 * loud);
      const c = j % 4 === 0 ? acc : col;
      ctx.strokeStyle = css(c, a); ctx.shadowColor = css(c, a);
      ctx.lineWidth = 1 + 1.5 * (1 - f);
      ctx.beginPath();
      for (let k = 0; k < b.n; k++) {
        const th = (k + b.offset) * sigma;
        const [x0, y0] = P(r0, th), [x1, y1] = P(r0 + len, th);
        ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      }
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.lineCap = "butt";
  }
  private warpStars: { seed: number; field: { x: number; y: number; b: number }[] } | null = null;

  /** `mosaic`: the wall as a board of cells (`cell` LEDs, 12) flashing one figure a hit of `lane` (the kick and the
   *  snare by default): groups of four hits sweep one figure (rings out from the middle, diamonds in, columns either
   *  side of the centre line, rows, a cross, a widening checker, a mirrored cluster) in a seeded order, each flash
   *  fading over `decay` seconds (0.16), every figure symmetric about both axes, the first hit of each group in the
   *  accent colour. A hit a beat sweeps one figure a bar; a snare roll four, then eight. The board's cells stand faint
   *  between hits, brighter as the music gets louder. */
  private drawMosaic(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources): void {
    const W = this.width, H = this.height, t = clock.t;
    const seed = genSeed(p, src.seed, "mosaic");
    const rows = 2 * Math.max(1, Math.round(H / Math.max(4, num(p.cell, 12)) / 2));
    const cs = H / rows;
    let cols = Math.ceil(W / cs); if (cols % 2) cols++;
    const x0 = (W - cols * cs) / 2;
    const decay = Math.max(0.03, num(p.decay, 0.16));
    const hits = this.hitsOf(p, src, ["kick", "snare"]);
    const loud = eqLevels(src, t, ["loudness"], -24, -5)[0];
    const acc = this.accent(p, col);
    const level = new Float32Array(cols * rows), accent = new Uint8Array(cols * rows);
    const last = WallProgrammes.lastIndex(hits, t);
    for (let j = last; j >= 0 && t - hits[j][0] < decay * 5; j--) {
      const [ht, v] = hits[j];
      const a = Math.exp(-(t - ht) / decay) * Math.pow(Math.max(0.3, Math.min(1, v)), 0.5);
      const fig = mosaicFigure(seed, j, cols, rows);
      for (let i = 0; i < fig.cells.length; i++) if (fig.cells[i] && a > level[i]) { level[i] = a; accent[i] = j % 4 === 0 ? 1 : 0; }
    }
    const rest = 0.03 + 0.05 * loud, gap = Math.max(1, Math.round(cs * 0.12));
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const a = Math.max(rest, level[i]);
      ctx.fillStyle = css(accent[i] && level[i] > rest ? acc : col, Math.min(1, a));
      ctx.fillRect(Math.round(x0 + x * cs + gap / 2), Math.round(y * cs + gap / 2), Math.max(1, Math.round(cs - gap)), Math.max(1, Math.round(cs - gap)));
    }
  }

  private kaleidoMemo = new Map<string, KaleidoDesign>();
  private weaveMemo = new Map<string, Uint8Array>();

  /** `kaleido`: a seeded mandala in the middle of the wall and its mirrored echoes either side. Four rings inside out
   *  (petals, stars, dashed rings, dots, rays, a lattice; the seed picks the folds, 5 to 12, and each ring), each lit by
   *  its lane: the heart swells on the kick, the riff (`lead`, the `other` lane) lights the second ring's elements by
   *  pitch class with their mirror images, the snare lights the third, each hat ticks one element further round the
   *  rim from the top both ways. The rings step half an element round on every downbeat, alternate rings opposite
   *  ways, at rest on the beat; every `phrase` bars (8) one ring is redrawn and crossfades in over the phrase's first
   *  beat. `steps` (1) how many steps a bar (2 or 4 for more action). `hex2` the accent colour, `lead` the riff's lane,
   *  `seed` / `variant`. */
  private drawKaleido(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources, prog: WallProgramme): void {
    const W = this.width, H = this.height, t = clock.t;
    const seed = genSeed(p, src.seed, "kaleido");
    const phraseBars = Math.max(1, Math.round(num(p.phrase, 8)));
    const ph = phraseAt(clock, prog, phraseBars);
    const memo = (k: number) => { const key = `${seed}:${k}`; let d = this.kaleidoMemo.get(key); if (!d) { d = kaleidoDesign(seed, k); this.kaleidoMemo.set(key, d); } return d; };
    const design = memo(ph.index);
    const prev = ph.index > 0 ? memo(ph.index - 1) : null;
    const morph = prev ? smooth01(ph.frac * phraseBars * 4) : 1;   // one beat
    const acc = this.accent(p, col);
    const leadNotes = src.notes?.[str(p.lead, "other")] ?? [];
    const loud = eqLevels(src, t, ["loudness"], -30, -6)[0];
    // the rings step half an element `steps` times a bar (1: on the downbeat; 2 or 4 for a build or a drop that wants
    // more action), each step landing on its beat; the count is in steps, so a step is always half an element
    const steps = Math.max(1, Math.round(num(p.steps, 1)));
    const step = barStep(ph.bars * steps);
    const hats = src.lanes?.hihat ?? [];
    const hatIdx = (() => { let lo = 0, hi = hats.length - 1, f = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (hats[m][0] <= t) { f = m; lo = m + 1; } else hi = m - 1; } return f; })();
    const hatLit = hatIdx >= 0 ? Math.exp(-(t - hats[hatIdx][0]) / 0.18) : 0;
    const kick = this.laneLight(src, "kick", t, 0.22);
    // the copies: the mandala in the middle, its echoes either side mirrored (so the wall is symmetric about its
    // centre line), each copy's rings turning the other way
    const copies: [number, number, number][] = [[W / 2, H * 0.47, 1], [W / 2 - W * 0.335, H * 0.33, -1], [W / 2 + W * 0.335, H * 0.33, 1]];
    const drawRing = (L: KaleidoLayer, band: number, fade: number) => {
      if (fade <= 0.003) return;
      const sigma = (Math.PI * 2) / L.count;
      const laneLv = L.lane === "lead" ? 0 : this.laneLight(src, L.lane, t, L.lane === "kick" ? 0.25 : L.lane === "snare" ? 0.3 : 0.2);
      const base = (0.3 + 0.7 * laneLv) * (0.8 + 0.2 * loud) * fade;
      // the elements lit apart from the ring: the riff's notes by pitch class (and their mirrors), the hats' tick
      const lit = new Float32Array(L.count);
      // where the ring rests this bar (its half-step turn and the half steps it has taken), so a lit pair is mirrored
      const rest = L.turn + L.spin * Math.floor(step) * 0.5;
      if (L.lane === "lead") for (const [on, , pitch, v] of notesIn(leadNotes, t - 0.6, t)) {
        if (on > t) continue;
        const a = Math.pow(Math.max(0.3, Math.min(1, v)), 0.6) * Math.exp(-(t - on) / 0.3);
        for (const k of kaleidoKeys(pitch, L.count, rest)) lit[k] = Math.max(lit[k], a);
      }
      if (L.lane === "hihat" && hatIdx >= 0) { const k = hatIdx % L.count; for (const j of [k, kaleidoMirror(k, L.count, rest)]) lit[j] = Math.max(lit[j], hatLit); }
      for (const [cx, R0, mirror] of copies) {
        const R = R0 * (0.9 + 0.1 * loud) * (band === 0 ? 1 + 0.08 * kick : 1);
        const a0 = (L.turn + L.spin * step * 0.5) * sigma;
        const P = (r: number, th: number): [number, number] => { const a = mirror * th; return [cx + R * r * Math.sin(a), H / 2 - R * r * Math.cos(a)]; };
        const rm = (L.r0 + L.r1) / 2;
        for (let k = 0; k < L.count; k++) {
          const th = a0 + k * sigma;
          const lv = Math.min(1, base + (L.lane === "lead" ? 0.25 * fade : 0) + lit[k] * fade);
          const c = lit[k] > 0.05 ? acc : col;
          ctx.strokeStyle = css(c, lv); ctx.fillStyle = css(c, lv * (L.kind === "dots" ? 1 : 0.22));
          ctx.lineWidth = band === 0 ? 1.8 : 1.3;
          ctx.beginPath();
          switch (L.kind) {
            case "petals": { const a = P(L.r0, th), b = P(L.r1, th), c1 = P(rm * 1.04, th + sigma * 0.42), c2 = P(rm * 1.04, th - sigma * 0.42); ctx.moveTo(a[0], a[1]); ctx.quadraticCurveTo(c1[0], c1[1], b[0], b[1]); ctx.quadraticCurveTo(c2[0], c2[1], a[0], a[1]); ctx.fill(); ctx.stroke(); break; }
            case "ring": { for (let j = 0; j <= 6; j++) { const q = P(rm, th - sigma * 0.36 + (j / 6) * sigma * 0.72); if (j === 0) ctx.moveTo(q[0], q[1]); else ctx.lineTo(q[0], q[1]); } ctx.stroke(); break; }
            case "star": { const a = P(L.r0, th - sigma / 2), b = P(L.r1, th), c2 = P(L.r0, th + sigma / 2); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c2[0], c2[1]); ctx.stroke(); break; }
            case "dots": { const q = P(rm, th); ctx.arc(q[0], q[1], Math.max(1.1, R * (L.r1 - L.r0) * 0.2), 0, Math.PI * 2); ctx.fill(); break; }
            case "rays": { const a = P(L.r0, th), b = P(L.r1, th); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); break; }
            case "lattice": { const a = P(L.r0, th), b = P(L.r1, th + sigma), c2 = P(L.r0, th + sigma), d = P(L.r1, th); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(c2[0], c2[1]); ctx.lineTo(d[0], d[1]); ctx.stroke(); break; }
          }
        }
      }
    };
    design.layers.forEach((L, band) => {
      const old = prev?.layers[band];
      const changed = !!old && JSON.stringify(old) !== JSON.stringify(L);
      if (changed && morph < 1) { drawRing(old!, band, 1 - morph); drawRing(L, band, morph); }
      else drawRing(L, band, 1);
    });
  }

  /** `weave`: a carpet of tiles from a seed, mirrored about the centre line and the middle row: quarter arcs (the
   *  seed picks `arcs`, `ribbons`, `diagonal` or `triangle`; `style` names one), `cell` LEDs a tile (18). Each hit of
   *  `lane` (the kick) turns over one ring of tiles, the middle ring on the first hit, the next ring out on the next
   *  (`rings`, 4: a ring a beat, the carpet re-woven from the middle out every bar of four on the floor), the ring it
   *  turned flashing; where the lane is silent the carpet holds. Every `phrase` bars (8) a new carpet arrives the same
   *  way, ring by ring on the hits. The riff (`lead`) lights four mirrored tiles per note, placed by its pitch. */
  private drawWeave(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources, prog: WallProgramme): void {
    const W = this.width, H = this.height, t = clock.t;
    const seed = genSeed(p, src.seed, "weave");
    const style = weaveStyleFor(p, src.seed);
    const rows = 2 * Math.max(1, Math.round(H / Math.max(6, num(p.cell, 18)) / 2));
    const cs = H / rows;
    let cols = Math.ceil(W / cs); if (cols % 2) cols++;
    const x0 = (W - cols * cs) / 2;
    const rings = Math.max(1, Math.round(num(p.rings, 4)));
    const phraseBars = Math.max(1, Math.round(num(p.phrase, 8)));
    const ph = phraseAt(clock, prog, phraseBars);
    const memo = (k: number) => { const key = `${seed}:${k}:${cols}:${rows}:${style}`; let f = this.weaveMemo.get(key); if (!f) { f = weaveField(seed, k, cols, rows, style); this.weaveMemo.set(key, f); } return f; };
    const field = memo(ph.index), old = ph.index > 0 ? memo(ph.index - 1) : field;
    const hits = src.lanes?.[str(p.lane, "kick")] ?? [];
    const countTo = (x: number) => { let lo = 0, hi = hits.length; while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m][0] <= x) lo = m + 1; else hi = m; } return lo; };
    const tStart = prog.t0;
    const tPhrase = clock.timeOfBar && prog.bar0 !== undefined ? clock.timeOfBar(prog.bar0 + ph.index * phraseBars) : t - (ph.frac * phraseBars * 4) * (clock.beatSeconds ?? 0.45);
    const n = countTo(t) - countTo(tStart - 0.02);          // hits since the programme began
    const nPhrase = countTo(t) - countTo(tPhrase - 0.02);   // hits since the phrase began
    const lastHit = n > 0 ? hits[countTo(t) - 1] : null;
    const flash = lastHit ? Math.pow(Math.max(0.3, Math.min(1, lastHit[1])), 0.6) * Math.exp(-(t - lastHit[0]) / 0.3) : 0;
    const flashRing = n > 0 ? (n - 1) % rings : -1;
    const loud = eqLevels(src, t, ["loudness"], -30, -6)[0];
    const acc = this.accent(p, col);
    // the riff's tiles: each note lights the tile its pitch places in the top-left quarter and that tile's mirrors
    const hc = cols / 2, hr = rows / 2;
    const lit = new Float32Array(cols * rows);
    for (const [on, , pitch, v] of notesIn(src.notes?.[str(p.lead, "other")] ?? [], t - 0.6, t)) {
      if (on > t) continue;
      const a = Math.pow(Math.max(0.3, Math.min(1, v)), 0.6) * Math.exp(-(t - on) / 0.3);
      const x = (((Math.round(pitch) % 12) + 12) % 12 * 5 + (seed % 7)) % hc, y = (Math.floor(pitch / 12) + (seed % 3)) % hr;
      for (const [xx, yy] of [[x, y], [cols - 1 - x, y], [x, rows - 1 - y], [cols - 1 - x, rows - 1 - y]]) lit[yy * cols + xx] = Math.max(lit[yy * cols + xx], a);
    }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const r = Math.min(rings - 1, Math.floor(Math.max(Math.abs(x - (cols - 1) / 2) / hc, Math.abs(y - (rows - 1) / 2) / hr) * rings));
      // the new carpet reaches ring r on the phrase's (r+1)th hit; the flips so far are counted from the programme's start
      const arrived = ph.index === 0 || nPhrase > r;
      let v = arrived ? field[i] : old[i];
      const flips = n > r ? Math.floor((n - 1 - r) / rings) + 1 : 0;
      if (flips % 2) v = weaveFlip(style, v);
      const lv = Math.min(1, (0.34 + 0.16 * loud) + (r === flashRing ? 0.66 * flash : 0));
      const c = lit[i] > 0.05 ? acc : col;
      const a = Math.min(1, lv + lit[i]);
      const X = x0 + x * cs, Y = y * cs, h = cs / 2;
      ctx.strokeStyle = css(c, a); ctx.fillStyle = css(c, a * 0.5);
      ctx.lineWidth = Math.max(1, cs * 0.12);
      ctx.beginPath();
      if (style === "arcs" || style === "ribbons") {
        // quarter arcs round two opposite corners: 0 top-left and bottom-right, 1 top-right and bottom-left
        const corners: [number, number, number][] = v === 0 ? [[X, Y, 0], [X + cs, Y + cs, Math.PI]] : [[X + cs, Y, Math.PI / 2], [X, Y + cs, -Math.PI / 2]];
        for (const [cx, cy, a0] of corners) {
          for (const rr of style === "ribbons" ? [h * 0.7, h * 1.3] : [h]) { ctx.moveTo(cx + rr * Math.cos(a0), cy + rr * Math.sin(a0)); ctx.arc(cx, cy, rr, a0, a0 + Math.PI / 2); }
        }
        ctx.stroke();
      } else if (style === "diagonal") {
        if (v === 0) { ctx.moveTo(X, Y); ctx.lineTo(X + cs, Y + cs); } else { ctx.moveTo(X + cs, Y); ctx.lineTo(X, Y + cs); }
        ctx.stroke();
      } else {
        // a triangle filling a corner (0 top left, 1 top right, 2 bottom right, 3 bottom left), outlined, faintly filled
        const pts: [number, number][] = [[X, Y], [X + cs, Y], [X + cs, Y + cs], [X, Y + cs]];
        const k = v % 4;
        const a1 = pts[k], a2 = pts[(k + 1) % 4], a3 = pts[(k + 3) % 4];
        ctx.moveTo(a1[0], a1[1]); ctx.lineTo(a2[0], a2[1]); ctx.lineTo(a3[0], a3[1]); ctx.closePath();
        ctx.fillStyle = css(c, a * 0.35); ctx.fill(); ctx.stroke();
      }
    }
  }

  /** `spiro`: a damped harmonograph from a seed, a pair of mirror images (the right figure the left one's reflection
   *  across the centre line; `layout: "single"` one figure across the whole wall). A pen draws a Lissajous figure of a
   *  seeded frequency pair once every `bars` bars (2); the figure it leaves behind shrinks toward the middle and fades
   *  turn by turn (`turns` drawn, 3; `damp`, 0.3 a turn), and the figure turns a step on every downbeat, so the trail
   *  is a rosette of nested figures, each older one turned a step back. Every `phrase` bars (8) the pen moves to a new
   *  pair, morphing over two beats, and the old pair's rings shrink away inside the new. The kick widens the line and
   *  flares the pen, the snare lights the newest figure whole, the loudness sizes it. */
  private drawSpiro(ctx: CanvasRenderingContext2D, p: Record<string, unknown>, col: RGB, clock: WallClock, src: WallSources, prog: WallProgramme): void {
    const W = this.width, H = this.height, t = clock.t;
    const seed = genSeed(p, src.seed, "spiro");
    const phraseBars = Math.max(1, Math.round(num(p.phrase, 8)));
    const ph = phraseAt(clock, prog, phraseBars);
    const per = Math.max(0.25, num(p.bars, 2));
    const turns = Math.max(0.5, num(p.turns, 3));
    const damp = Math.max(0, num(p.damp, 0.3));
    const figs = new Map<number, { a: number; b: number; delta: number }>();
    const figOf = (k: number) => { let f = figs.get(k); if (!f) { f = spiroFigure(seed, Math.max(0, k)); figs.set(k, f); } return f; };
    const loud = eqLevels(src, t, ["loudness"], -30, -6)[0];
    const kick = this.laneLight(src, "kick", t, 0.2), snare = this.laneLight(src, "snare", t, 0.3);
    const single = p.layout === "single";
    const cx = single ? W / 2 : W / 4, Ax = (single ? W * 0.46 : W * 0.22) * (0.9 + 0.1 * loud), Ay = H * 0.44 * (0.9 + 0.1 * loud);
    const acc = this.accent(p, col);
    const TAU = Math.PI * 2;
    const head = (TAU * ph.bars) / per;
    // a point of the pen's path at angle th (the pen was there `per` bars per turn ago): the figure of its phrase,
    // morphing from the one before over the phrase's first two beats, turned by the downbeats up to then, shrunk by
    // its age in turns
    const at = (th: number): [number, number] => {
      const bars = Math.max(0, (th * per) / TAU);
      const idx = Math.floor(bars / phraseBars + 1e-9), local = bars - idx * phraseBars;
      const f = figOf(idx), g = idx > 0 ? figOf(idx - 1) : f;
      const u = idx > 0 ? smooth01(local * 2) : 1;
      const delta = g.delta * (1 - u) + f.delta * u + (barStep(bars) * Math.PI) / 8;
      const s = Math.exp(-damp * Math.max(0, head - th) / TAU);
      return [cx + Ax * s * ((1 - u) * Math.sin(g.a * th + delta) + u * Math.sin(f.a * th + delta)), H / 2 + Ay * s * ((1 - u) * Math.sin(g.b * th) + u * Math.sin(f.b * th))];
    };
    const mirrors = single ? [1] : [1, -1];
    const from = Math.max(0, head - TAU * turns);
    const seg = Math.max(8, Math.round(turns * 12)), per_seg = 16;
    ctx.lineCap = "round";
    for (const m of mirrors) {
      for (let sgi = 0; sgi < seg; sgi++) {
        const a0 = from + ((head - from) * sgi) / seg, a1 = from + ((head - from) * (sgi + 1)) / seg;
        const age = (head - a1) / TAU;   // turns behind the pen
        const newest = age < 1;
        const a = Math.exp(-0.75 * age) * (0.5 + 0.5 * loud) * (newest ? 1 + 0.6 * snare : 1);
        if (a < 0.02) continue;
        ctx.strokeStyle = css(col, Math.min(1, a));
        ctx.lineWidth = newest ? 1.4 + 1.6 * kick : 1.1;
        ctx.beginPath();
        for (let i = 0; i <= per_seg; i++) {
          const [x, y] = at(a0 + ((a1 - a0) * i) / per_seg); const X = m > 0 ? x : W - x;
          if (i === 0) ctx.moveTo(X, y); else ctx.lineTo(X, y);
        }
        ctx.stroke();
      }
      const [hx, hy] = at(head); const HX = m > 0 ? hx : W - hx;
      ctx.shadowBlur = 6; ctx.shadowColor = css(acc, 0.9); ctx.fillStyle = css(acc, 0.7 + 0.3 * kick);
      ctx.beginPath(); ctx.arc(HX, hy, 1.8 + 2.6 * kick, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
    }
    ctx.lineCap = "butt";
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The generative programmes (the owner, 2026-11-08, asking for the next shows: "a couple of like... interesting
// geometric patterns that are generated to the music based on a seed to have some that are always going to be new,
// assuming that we can get them to look cool and not just like random chaos"): `kaleido` (a mandala), `weave` (a
// carpet of woven tiles) and `spiro` (a mirrored harmonograph). Each one is
// - drawn from a seed: the same seed and the same song draw the same picture, a new seed a new design. The seed is
//   the track's own hash unless a cue gives one (WallSources.seed, from the map's source hash), so every song has
//   designs of its own and a replay or a re-render draws them again; `variant` steps it (another section of the same
//   song in another design), `seed` sets it outright;
// - composed, not noise: mirror symmetry about the wall's centre line (the rig's own axis), two colours (the cue's
//   and `hex2`), moves that land on the beat or the downbeat, and a design that develops on the phrase (`phrase`
//   bars, 8, counted from the programme's first bar), one element at a time, so it keeps its identity;
// - driven by the music: the kick, the snare, the hats and a pitched lane (`lead`, the `other` lane: a synth's riff)
//   light and move its parts, the loudness its size. Where the kit stops, the motion stops.

/** A string's 32-bit FNV-1a hash: the track's seed (the map's `track.source_sha256`, else the slug). */
export function trackSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** The seed a generative programme draws from: the cue's `seed` outright, else the track's seed stepped by the cue's
 *  `variant`; mixed with the programme's name, so two programmes of one song make their own choices. */
export function genSeed(p: Record<string, unknown>, songSeed: number | undefined, name: string): number {
  const base = typeof p.seed === "number" && Number.isFinite(p.seed) ? p.seed : (songSeed ?? 1) + Math.round(typeof p.variant === "number" ? p.variant : 0) * 7919;
  return (trackSeed(name) ^ Math.imul(Math.floor(Math.abs(base)) >>> 0, 0x9e3779b1)) >>> 0;
}

/** Where a moment sits in a programme's phrases: `bars` since its first bar (continuous; the beats over four where the
 *  clock carries no bar), the phrase's `index` and how far into it (`frac`, 0..1). */
export function phraseAt(clock: WallClock, prog: Pick<WallProgramme, "bar0" | "beat0">, phraseBars: number): { bars: number; index: number; frac: number } {
  const len = Math.max(1, Math.round(phraseBars));
  const bars = clock.bar !== undefined && prog.bar0 !== undefined ? clock.bar - prog.bar0 + (clock.barFrac ?? 0) : (clock.beat - prog.beat0) / 4;
  const b = Math.max(0, bars);
  const index = Math.floor(b / len + 1e-9);
  return { bars: b, index, frac: b / len - index };
}

/** A step that lands on the downbeat: the whole bars elapsed, plus the step eased over the bar's last quarter. */
export function barStep(bars: number): number {
  const k = Math.floor(bars), f = bars - k;
  const x = f <= 0.75 ? 0 : (f - 0.75) / 0.25;
  return k + x * x * (3 - 2 * x);
}

// kaleido -------------------------------------------------------------------------------------------------------

export const KALEIDO_KINDS = ["petals", "ring", "star", "dots", "rays", "lattice"] as const;
export type KaleidoKind = (typeof KALEIDO_KINDS)[number];
/** A ring of the mandala: its kind, its band (r0..r1 of the radius), how many elements (a multiple of the folds), set
 *  half a step round or not (`turn`), the lane that lights it, which way it steps each bar (`spin`), and for a star
 *  how many points it skips. */
export interface KaleidoLayer { kind: KaleidoKind; r0: number; r1: number; count: number; turn: number; lane: string; spin: number; skip: number }
export interface KaleidoDesign { folds: number; layers: KaleidoLayer[] }
const KALEIDO_FOLDS = [5, 6, 8, 10, 12];
/** The four bands, inside out, and the lane each listens to: the heart beats with the kick, the riff plays on the
 *  second ring, the snare lights the third, the hats tick round the rim. */
export const KALEIDO_BANDS: readonly [number, number, string][] = [[0.06, 0.3, "kick"], [0.3, 0.56, "lead"], [0.56, 0.8, "snare"], [0.8, 1, "hihat"]];

function kaleidoLayer(next: () => number, band: number, folds: number, spinSign: number): KaleidoLayer {
  const [lo, hi, lane] = KALEIDO_BANDS[band];
  const kinds: KaleidoKind[] = band === 0 ? ["petals", "star", "ring", "dots"] : band === 3 ? ["dots", "rays", "ring", "petals"] : ["petals", "star", "rays", "lattice", "dots", "ring"];
  const kind = kinds[Math.floor(next() * kinds.length) % kinds.length];
  const mult = kind === "dots" || kind === "rays" ? [1, 2, 3][Math.floor(next() * 3) % 3] : kind === "ring" ? 2 : [1, 2][Math.floor(next() * 2) % 2];
  const span = hi - lo;
  const r0 = lo + span * 0.12 * next(), r1 = hi - span * 0.12 * next();
  const count = folds * mult;
  return { kind, r0, r1, count, turn: next() < 0.5 ? 0 : 0.5, lane, spin: band === 0 ? 0 : (band % 2 ? 1 : -1) * spinSign, skip: 1 + Math.floor(next() * Math.max(1, Math.floor((count - 1) / 2))) };
}

/** The mandala of phrase `phrase`: the seed sets the folds and the first design; each phrase after the first redraws
 *  one ring (the next in a seeded order), so the mandala keeps its folds and most of its rings while it develops. */
export function kaleidoDesign(seed: number, phrase: number): KaleidoDesign {
  const base = rng(seed);
  const folds = KALEIDO_FOLDS[Math.floor(base() * KALEIDO_FOLDS.length) % KALEIDO_FOLDS.length];
  const spinSign = base() < 0.5 ? 1 : -1;
  const offset = Math.floor(base() * KALEIDO_BANDS.length);
  const layers = KALEIDO_BANDS.map((_, b) => kaleidoLayer(base, b, folds, spinSign));
  for (let p = 1; p <= Math.max(0, Math.floor(phrase)); p++) {
    const b = (offset + p) % KALEIDO_BANDS.length;
    layers[b] = kaleidoLayer(rng(seed + p * 104729), b, folds, spinSign);
  }
  return { folds, layers };
}

/** The element a pitch lights on a ring of `count` (by pitch class, so a note always lands on the same element) and
 *  its mirror image about the centre line. The ring sits `offset` elements round from the top (its half-step `turn`
 *  plus the half steps it has taken; a whole or half number at rest): element k is at (offset + k) steps and its
 *  mirror at -(offset + k), which is element -2 offset - k. */
export function kaleidoKeys(pitch: number, count: number, offset: number): [number, number] {
  const k = (((Math.round(pitch) % 12) + 12) % 12) % count;
  return [k, kaleidoMirror(k, count, offset)];
}
/** The element mirroring element k of a ring of `count` sitting `offset` elements round (see `kaleidoKeys`). */
export function kaleidoMirror(k: number, count: number, offset: number): number {
  return (((-Math.round(2 * offset) - k) % count) + count) % count;
}

// weave ---------------------------------------------------------------------------------------------------------

export const WEAVE_STYLES = ["arcs", "ribbons", "diagonal", "triangle"] as const;
export type WeaveStyle = (typeof WEAVE_STYLES)[number];
/** A tile's mirror images: across the centre line (left-right) and across the middle row (top-bottom). Arcs and
 *  diagonals have two orientations that are each other's mirror; a triangle fills one of four corners (0 top left,
 *  1 top right, 2 bottom right, 3 bottom left). */
export function weaveMirror(style: WeaveStyle, v: number, axis: "x" | "y"): number {
  if (style !== "triangle") return 1 - v;
  return axis === "x" ? [1, 0, 3, 2][v] : [3, 2, 1, 0][v];
}
/** A tile turned over (the flip a hit makes): the other orientation, or the opposite corner. Flipping a cell and its
 *  mirror images together keeps the symmetry. */
export function weaveFlip(style: WeaveStyle, v: number): number { return style === "triangle" ? (v + 2) % 4 : 1 - v; }

/** The carpet of phrase `phrase`: `cols` x `rows` tiles (both even), a seeded quarter mirrored into the other three, so
 *  the carpet is symmetric about the centre line and the middle row. Row-major, row 0 at the top. */
export function weaveField(seed: number, phrase: number, cols: number, rows: number, style: WeaveStyle): Uint8Array {
  const out = new Uint8Array(cols * rows);
  const hc = Math.ceil(cols / 2), hr = Math.ceil(rows / 2);
  const next = rng(seed + Math.max(0, Math.floor(phrase)) * 7919 + 13);
  const kinds = style === "triangle" ? 4 : 2;
  for (let y = 0; y < hr; y++) for (let x = 0; x < hc; x++) {
    const v = Math.floor(next() * kinds) % kinds;
    const mx = cols - 1 - x, my = rows - 1 - y;
    out[y * cols + x] = v;
    out[y * cols + mx] = weaveMirror(style, v, "x");
    out[my * cols + x] = weaveMirror(style, v, "y");
    out[my * cols + mx] = weaveMirror(style, weaveMirror(style, v, "x"), "y");
  }
  return out;
}
/** A tile's ring: how many tiles out from the carpet's middle (the flips and the light run out ring by ring), with the
 *  wall's width weighed against its height so the rings are the wall's shape. */
export function weaveRing(x: number, y: number, cols: number, rows: number): number {
  const dx = Math.abs(x - (cols - 1) / 2), dy = Math.abs(y - (rows - 1) / 2);
  return Math.floor(Math.max(dx * (rows / cols) * 1.6, dy));
}

// spiro ---------------------------------------------------------------------------------------------------------

/** Frequency pairs of the harmonograph (coprime, so each draws one closed figure), from simple to dense. */
export const SPIRO_PAIRS: readonly [number, number][] = [[1, 2], [2, 3], [1, 3], [3, 4], [2, 5], [3, 5], [4, 5], [1, 4], [5, 6], [3, 7], [4, 7], [5, 7], [5, 8], [6, 7]];
/** The figure of phrase `phrase`: a frequency pair (never the same as the phrase before) and the phase it starts from. */
export function spiroFigure(seed: number, phrase: number): { a: number; b: number; delta: number } {
  const pick = (p: number) => { const r = rng(seed + p * 6151 + 3); return { i: Math.floor(r() * SPIRO_PAIRS.length) % SPIRO_PAIRS.length, delta: r() * Math.PI }; };
  const k = Math.max(0, Math.floor(phrase));
  let cur = pick(0);
  for (let p = 1; p <= k; p++) { let nx = pick(p); if (nx.i === cur.i) nx = { i: (nx.i + 1 + (p % (SPIRO_PAIRS.length - 1))) % SPIRO_PAIRS.length, delta: nx.delta }; cur = nx; }
  const [a, b] = SPIRO_PAIRS[cur.i];
  return { a, b, delta: cur.delta };
}


/** Decode a WAV (as the dev server serves the mix) into a mono min/max envelope at `rate` samples per second,
 *  so the waveform programme carries a few hundred kilobytes rather than the whole mix. */
export async function decodeWaveform(url: string, rate = 2000): Promise<WallSources["waveform"]> {
  const r = await fetch(url);
  if (!r.ok) return null;
  const buf = await r.arrayBuffer();
  const Ctx = (window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; AudioContext?: typeof AudioContext }).OfflineAudioContext ?? (window as unknown as { AudioContext?: typeof AudioContext }).AudioContext;
  if (!Ctx) return null;
  const ctx = new (Ctx as typeof OfflineAudioContext)(1, 1, 44100);
  const audio = await ctx.decodeAudioData(buf);
  const n = Math.ceil(audio.duration * rate);
  const min = new Float32Array(n), max = new Float32Array(n);
  min.fill(1); max.fill(-1);
  const per = audio.sampleRate / rate;
  // (a song's mix is some twenty million samples, a tenth of a second of the page's thread in one piece, and it
  // arrives while the show's opening bars play: read a slice at a time, the page given a turn between)
  const breathe = breather(), SLICE = 1 << 20;
  for (let ch = 0; ch < audio.numberOfChannels; ch++) {
    const data = audio.getChannelData(ch);
    for (let from = 0; from < data.length; from += SLICE) {
      const to = Math.min(data.length, from + SLICE);
      for (let i = from; i < to; i++) {
        const k = Math.min(n - 1, Math.floor(i / per));
        const v = data[i];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
      await breathe();
    }
  }
  for (let k = 0; k < n; k++) if (max[k] < min[k]) { min[k] = 0; max[k] = 0; }
  return { rate, min, max };
}

/** A song's weave style: from the song's seed (or a cue's `seed`), never from a `variant`, so a song keeps one style of
 *  carpet however many variants it wears (the owner, 2026-11-08: "we probably don't want to use too many different weave
 *  patterns in the same song"); `style` names one outright. */
export function weaveStyleFor(p: Record<string, unknown>, songSeed: number | undefined): WeaveStyle {
  if ((WEAVE_STYLES as readonly string[]).includes(String(p.style))) return p.style as WeaveStyle;
  return WEAVE_STYLES[genSeed({ seed: p.seed }, songSeed, "weave-style") % WEAVE_STYLES.length];
}

// The frantic programmes (the owner, 2026-11-08, after the generative showcase: "a few LED board designs that are...
// faster and more frantic? when there's a fast beat and crescendo or things like that we could have some designs ...
// have more action"): `warp` (streaks bursting from the middle on every hit) and `mosaic` (a board of cells flashing a
// sequence of symmetric figures, one figure a hit). Their speed is the music's: a hit a beat on the kick, sixteen a bar
// on a snare roll, thirty-two in its last bar, so a build accelerates them by itself; the loudness's rise (the
// crescendo) lengthens and brightens them. Seeded and mirrored like the generative three.

/** A warp burst: how many streaks each hit throws (the seed's choice of 8 to 24) and, for hit j, whether its fan sits
 *  half a step round from the one before (a seeded alternation); both settings are mirror images of themselves about
 *  the centre line, so every burst is symmetric. */
export function warpBurst(seed: number, hit: number): { n: number; offset: number; long: boolean } {
  const n = [8, 12, 16, 20, 24][rng(seed)() * 5 | 0];
  const r = rng(seed * 31 + Math.max(0, Math.floor(hit)) * 7919 + 5);
  return { n, offset: r() < 0.5 ? 0 : 0.5, long: r() < 0.25 };
}

export const MOSAIC_FIGURES = ["rings", "diamonds", "columns", "rows", "cross", "checker", "cluster"] as const;
export type MosaicFigure = (typeof MOSAIC_FIGURES)[number];
/** The figure a mosaic lights on hit `hit`: the hits run in groups of four, each group one figure swept in four steps
 *  (rings from the middle out, diamonds in, the columns either side of the centre line from the middle out, ...), the
 *  figures in a seeded order, so a hit a beat sweeps one figure a bar and a snare roll four or eight. Every figure is
 *  symmetric about the centre line and the middle row. Row-major, row 0 at the top. */
export function mosaicFigure(seed: number, hit: number, cols: number, rows: number): { kind: MosaicFigure; cells: Uint8Array } {
  const h = Math.max(0, Math.floor(hit));
  const group = Math.floor(h / 4), k = h % 4;
  const order = rng(seed + 17);
  const perm = [...MOSAIC_FIGURES].map((f) => [order(), f] as const).sort((a, b) => a[0] - b[0]).map(([, f]) => f);
  const kind = perm[group % perm.length];
  const dir = rng(seed + group * 104729 + 3)() < 0.5;   // out or in
  const step = dir ? k : 3 - k;
  const cells = new Uint8Array(cols * rows);
  const cx = (cols - 1) / 2, cy = (rows - 1) / 2;
  const cluster = kind === "cluster" ? rng(seed + group * 7 + k * 131) : null;
  const hc = Math.ceil(cols / 2), hr = Math.ceil(rows / 2);
  const quarter = cluster ? Array.from({ length: hc * hr }, () => cluster() < 0.22) : null;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const u = Math.abs(x - cx) / (cols / 2), v = Math.abs(y - cy) / (rows / 2);   // 0 at the middle, ~1 at the edge
    let on = false;
    switch (kind) {
      case "rings": on = Math.min(3, Math.floor(Math.max(u, v) * 4)) === step; break;
      case "diamonds": on = Math.min(3, Math.floor(((u + v) / 2) * 4.4)) === step; break;
      case "columns": on = Math.min(3, Math.floor(u * 4)) === step; break;
      case "rows": on = Math.min(1, Math.floor(v * 2)) === step % 2 && Math.min(1, Math.floor(u * 2)) === (step >> 1); break;
      case "cross": on = step % 2 === 0 ? Math.abs(u - v) < 0.14 + 0.06 * step : Math.min(u * 3, v) < 0.18 * step; break;
      case "checker": on = Math.min(3, Math.floor(Math.max(u, v) * 4)) <= step && ((Math.floor(Math.abs(x - cx)) + Math.floor(Math.abs(y - cy)) + step) % 2 === 0); break;
      case "cluster": { const qx = x < hc ? x : cols - 1 - x, qy = y < hr ? y : rows - 1 - y; on = !!quarter![qy * hc + qx]; break; }
    }
    if (on) cells[y * cols + x] = 1;
  }
  return { kind, cells };
}
