// The small helpers every wall programme uses (wall.ts and the third set: wall-generative.ts, wall-music.ts,
// wall-text.ts, wall-cover.ts), and the drawing context the third set's programmes are handed.
import type { RGB } from "./cues";
import type { WallClock, WallSources, WallProgramme } from "./wall";

/** What a programme of the third set is handed each frame: the canvas at the LED resolution, the cue's colour at the
 *  layer's level (`col`; `level` the level itself, for a colour parameter of its own), the clock, the track's sources,
 *  the programme's parameters, and the renderer's services (a memo that lives as long as the wall, a scratch canvas
 *  for drawing by the pixel, the programme's lanes' hits merged, and, for a cover whose sides continue the programme it
 *  replaced, that programme drawn under it). */
export interface Draw {
  ctx: CanvasRenderingContext2D; W: number; H: number;
  col: RGB; level: number;
  clock: WallClock; src: WallSources; p: Record<string, unknown>; prog: WallProgramme;
  /** a `hex` parameter at the layer's level times k, else the cue's colour times k */
  tint(v: unknown, k?: number): RGB;
  /** `hex2`, else the cue's colour whitened: the second colour */
  accent(): RGB;
  memo<T>(key: string, make: () => T): T;
  /** a canvas and an ImageData the wall's size, for a programme drawn pixel by pixel (put, then drawn onto `ctx`) */
  scratch(): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D; img: ImageData };
  /** the hits of the programme's `lane` (a name or a list) merged in time order, else of `fallback` */
  hits(fallback: string[]): [number, number][];
  /** the programme this one replaced, drawn on the whole wall at this layer's level (a cover's `sides: "continue"`) */
  drawPrev?(): void;
}
export type DrawFn = (d: Draw) => void;

export const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth01 = (x: number): number => { const y = clamp01(x); return y * y * (3 - 2 * y); };
export const css = (c: RGB, a = 1): string => `rgba(${Math.round(clamp01(c[0]) * 255)},${Math.round(clamp01(c[1]) * 255)},${Math.round(clamp01(c[2]) * 255)},${clamp01(a)})`;
export const num = (v: unknown, d: number): number => (typeof v === "number" && Number.isFinite(v) ? v : d);
export const str = (v: unknown, d: string): string => (typeof v === "string" ? v : d);
export const mix = (a: RGB, b: RGB, x: number): RGB => [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x, a[2] + (b[2] - a[2]) * x];
export const scale = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export function hexRgb(hex: string, fallback: RGB): RGB {
  const h = hex.replace("#", "");
  if (h.length !== 6) return fallback;
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}

/** A canvas of a size, offscreen where the browser has it (never in a test: the tests call the pure parts). */
export function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D } {
  const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  return { canvas, ctx: canvas.getContext("2d", { willReadFrequently: true }) as unknown as CanvasRenderingContext2D };
}

/** The ease of a step that lands on its beat: 0 until the last quarter of the unit, then a smooth rise to 1. */
export function landing(f: number): number { const x = f <= 0.75 ? 0 : (f - 0.75) / 0.25; return x * x * (3 - 2 * x); }

/** The count of sorted [time, ...] rows at or before t (binary search). */
export function countTo(rows: readonly (readonly number[])[], t: number): number {
  let lo = 0, hi = rows.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (rows[m][0] <= t) lo = m + 1; else hi = m; }
  return lo;
}
