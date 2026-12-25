// The render-quality options (2026-11-09). The owner, watching Children's breakdown: "there are some places where we could
// improve the graphics effects on the haze/bloom/etc. is there any post processing we can do that will help, since
// currently we're getting around 100fps, we should have some room." Each option is off by default, so the signed-off look
// (and every committed capture) was unchanged until the owner picked. The owner picked all five on 2026-11-09 ("Yes, all
// five", Neutral as the tone map): they are the defaults now, and `?post=off` (or each one's own parameter) brings back the
// signed-off look, byte-identical on the default scene to the code before them. main.ts applies them; this module holds
// what can be tested without a GPU.
//
//   tone      the tone map: `aces` (ACES filmic, signed off), `agx`, `neutral` (Khronos PBR Neutral). ACES pushes saturated
//             laser colours toward white and shifts their hue; AgX desaturates them further; Neutral keeps them.
//   dither    a triangular one-LSB dither before the 8-bit output, and each pixel's lookup into the haze grid jittered by up
//             to half a slice: the contour rings in dark haze gradients go.
//   bloom     `stock` (three's bloom as the rig always used it: threshold 0.9 with a 0.01 knee, radius 0.6, so only clipped
//             highlights bloom) or `soft` (threshold 0.35 with a 0.8 knee, radius 1.0: the lasers and the brightest haze get a
//             halo).
//   lineAA    the laser cores' quads at least LINE_AA_PX pixels wide, their brightness scaled to keep the energy (a far beam
//             is a steady two-pixel line instead of a sub-pixel one that crawls as it moves).
//   softHaze  the haze structure mapped through a lognormal instead of a clamped line, so it never reaches clear air (the
//             glow steps along a laser crossing a void: the owner's Children frame).
//   hazeSmooth (2026-11-20, the owner's go-ahead on the graphics' leftovers: "smoother beam edges in the haze") the picture
//             reads the haze's grid through a smooth curve across its columns and rows (a cubic B-spline: smoothLooks),
//             not a straight line between the two nearest: a hard beam edge that crosses the columns at a slant drew a
//             zipper of steps, each column a facet. Four looks a pixel instead of one. No frame is kept from one to the
//             next (the README's "temporal haze" would have averaged a jitter over frames, at the risk of trails behind a
//             fast sweep: this needs none).
import { ACESFilmicToneMapping, AgXToneMapping, NeutralToneMapping } from "three";

export type ToneMap = "aces" | "agx" | "neutral";
export interface RenderOptions { tone: ToneMap; dither: boolean; bloom: "stock" | "soft"; lineAA: boolean; softHaze: boolean; hazeSmooth: boolean }
export const TONE_MAPS = { aces: ACESFilmicToneMapping, agx: AgXToneMapping, neutral: NeutralToneMapping } as const;
/** three's bloom as the rig has always used it (BloomNode's default knee is 0.01), and the soft variant */
export const BLOOM_SETTINGS = { stock: { threshold: 0.9, knee: 0.01, radius: 0.6 }, soft: { threshold: 0.35, knee: 0.8, radius: 1.0 } } as const;
/** The look the rig had until 2026-11-09 (ACES, no dither, three's stock bloom, signed-off cores, the clamped structure). */
export const RENDER_OFF: Readonly<RenderOptions> = { tone: "aces", dither: false, bloom: "stock", lineAA: false, softHaze: false, hazeSmooth: false };
/** The defaults: all five on, Neutral (the owner, 2026-11-09: "Yes, all five"), and the smooth haze lookup (2026-11-20:
 *  on from the day it was built, as it keeps no frame from one to the next and costs a tenth of a millisecond;
 *  `hazesmooth=0` is the haze read as it was). */
export const RENDER_DEFAULTS: Readonly<RenderOptions> = { tone: "neutral", dither: true, bloom: "soft", lineAA: true, softHaze: true, hazeSmooth: true };

/** The options from a page URL: the defaults, or `?post=off` for the signed-off look, then each option's own parameter
 *  over that (`tone=aces|agx|neutral`, `dither=0|1`, `bloom=stock|soft`, `lineaa=0|1`, `softhaze=0|1`, `hazesmooth=0|1`);
 *  anything else is ignored. */
export function parseRenderOptions(params: URLSearchParams): RenderOptions {
  const o: RenderOptions = { ...(params.get("post") === "off" ? RENDER_OFF : RENDER_DEFAULTS) };
  const tone = params.get("tone");
  if (tone === "aces" || tone === "agx" || tone === "neutral") o.tone = tone;
  const flag = (k: string): boolean | undefined => (params.get(k) === "1" ? true : params.get(k) === "0" ? false : undefined);
  o.dither = flag("dither") ?? o.dither;
  o.lineAA = flag("lineaa") ?? o.lineAA;
  o.softHaze = flag("softhaze") ?? o.softHaze;
  o.hazeSmooth = flag("hazesmooth") ?? o.hazeSmooth;
  const bloom = params.get("bloom");
  if (bloom === "stock" || bloom === "soft") o.bloom = bloom;
  return o;
}

/** The thin-line AA's least core QUAD width, in pixels. The core's profile across its quad is exp(-7 x²) for x in -1..1, half
 *  as bright at |x| = 0.315, so its visible width is about a third of the quad's: 6 px keeps the line about two pixels across.
 *  The signed-off quad (0.13 m) is 6 px wide at about 35 m from the wide camera, so nearer beams are unchanged. */
export const LINE_AA_PX = 6;
/** The core's width at half its brightness, as a fraction of its quad's width. */
export const CORE_FWHM_OF_QUAD = Math.sqrt(Math.log(2) / 7);

/** The haze structure's density factor for a noise value `nn` (two octaves of Perlin, n1 + 0.5 n2) at `amount`, as the froxel
 *  kernel computes it (volumetrics.ts reads these constants). `hard` is the signed-off map, a line clamped at zero: from
 *  nn = -1 / (4 amount) the haze is clear air. `soft` is lognormal: the same clumps (within a few percent at nn = +0.4 for
 *  amount 0.7) and voids that keep about half the haze; exp(-k² var / 2) keeps its mean at 1 for var(nn) = SOFT_NOISE_VAR. */
export const HARD_GAIN = 4.0;
export const SOFT_GAIN = 2.7;
export const SOFT_NOISE_VAR = 0.048;
export const hardHazeFactor = (nn: number, amount: number): number => Math.max(1 + nn * amount * HARD_GAIN, 0);
export const softHazeFactor = (nn: number, amount: number): number => { const k = amount * SOFT_GAIN; return Math.exp(nn * k - (k * k * SOFT_NOISE_VAR) / 2); };

/** The smooth lookup across a row of the haze's grid (a cubic B-spline through its columns) as two straight-line looks:
 *  for a place `f` of the way from one column's middle to the next (0 to 1), the two looks' places from that column's
 *  middle, in columns (`h`: the first between the column before and this one, the second between the next two), and each
 *  one's share (`g`, summing to 1). A straight-line look between two neighbours weighs them by its place between them, so
 *  two such looks give the curve's four weights exactly (Sigg and Hadwiger's trick; the graphics card does a look's own
 *  mixing for nothing). Across and up at once: the four looks at (h[a], h[b]) with shares g[a] * g[b]. */
export function smoothLooks(f: number): { h: [number, number]; g: [number, number] } {
  const f2 = f * f, f3 = f2 * f;
  const w0 = (1 - 3 * f + 3 * f2 - f3) / 6, w1 = (4 - 6 * f2 + 3 * f3) / 6, w2 = (1 + 3 * f + 3 * f2 - 3 * f3) / 6, w3 = f3 / 6;
  const g0 = w0 + w1, g1 = w2 + w3;
  return { h: [w1 / g0 - 1, w3 / g1 + 1], g: [g0, g1] };
}
/** A row of the grid read the smooth way at `x` columns (0 the first column's middle): the two looks of smoothLooks,
 *  each a straight line between its two neighbours (the row's ends held past them). What the picture's shader does
 *  across and up. */
export function smoothRow(row: readonly number[], x: number): number {
  const at = (u: number) => { const c = Math.max(0, Math.min(row.length - 1, u)), i = Math.min(row.length - 2, Math.floor(c)), t = c - i; return row.length < 2 ? row[0] : row[i] * (1 - t) + row[i + 1] * t; };
  const i = Math.floor(x), { h, g } = smoothLooks(x - i);
  return g[0] * at(i + h[0]) + g[1] * at(i + h[1]);
}
