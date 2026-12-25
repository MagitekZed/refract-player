// The night drive's route (a spike, 2026-12-16): a song laid out as a road through a neon city. The owner, 2026-12-16:
// "What about using the music data we have to create other kinds of visualizers? For Example, a procedurally generated
// stylized car driving through a neon city that uses the seed and the music data to inform the visuals"; "Build the test".
//
// The song is known before it plays, so the road is planned the way the planner plans a show, not reacted to:
//   - the car's speed is the song's class and each bar's level (a build speeds up, a hole lifts off, a drop surges), and
//     its distance at every moment is that speed summed; a streetlight stands where the car is on each beat, so one
//     passes on every beat whatever the speed, and a crossroads opens on every downbeat;
//   - each section of the reading is a district (DISTRICT_OF): a verse downtown, a chorus up on the highway, a build a
//     ramp that climbs over the city, a hole a tunnel the drop bursts out of; the same music (the reading's letter) is
//     always the same kind of place, in the same colours;
//   - the road is a freeway the whole way (the world plan's section 1, the owner's "freeway as the spine"), only its
//     height changing by district (DECK): up on the highway, a deck over the street downtown, a causeway on the
//     waterfront and across the outskirts, down at the street on the strip; a ramp climbs from one to the next, a tunnel
//     holds its height; the ground stays at 0, and the wet road's mirror follows the road's height under the camera;
//   - the voice's notes (a song without one: its lead part where it leads), and a solo's or a lick's, are laid out along
//     the road as a line of neon tubes (a note's height its pitch), lit as the car passes them: the melody heard is the
//     melody beside you;
//   - oncoming cars meet the car on the snare in the loud passages; the camera cuts on the phrases.
// Everything here is plain data and functions (route.test.ts); the page (main.ts) and the city (city.ts) draw it.
import type { Reading, SectionFn, EnergyClass } from "../../../planner/src/reading/types.ts";
import { hashKey, chance } from "../../../planner/src/library/rng.ts";

export type District = "outskirts" | "downtown" | "ramp" | "highway" | "tunnel" | "waterfront" | "strip";

/** The district a section's function drives through (a break keeps the district before it: its overpass is the break). */
export const DISTRICT_OF: Record<SectionFn, District> = {
  intro: "outskirts", verse: "downtown", chorus: "highway", drop: "highway", build: "ramp", hole: "tunnel",
  bridge: "tunnel", breakdown: "waterfront", break: "downtown", instrumental: "strip", outro: "outskirts",
};

/** Where each class sits on the song's pace (0..1). */
const CLASS_PACE: Record<EnergyClass, number> = { still: 0, slow: 0.25, mid: 0.5, fast: 0.75, frantic: 1 };
/** The song's pace, 0..1: its class first, its energy score within it (the whole song's energy: the owner on 2026-12-17,
 *  "it would be nice to feel like we were moving even faster ... if we could get that to work with song energy, that
 *  would be cool (over all song, not by part)"). */
export function paceOf(cls: EnergyClass, score: number): number {
  return clamp01(0.65 * CLASS_PACE[cls] + 0.35 * clamp01(score / 0.9));
}
/** The car's cruising speed at the stillest pace and the most frantic (m/s: 79 and 216 km/h). */
export const PACE_SPEED: readonly [number, number] = [22, 60];
/** ... times the district's own pace, a little (the highway open, downtown hemmed in): the song sets the speed, its
 *  parts only lean on it. */
export const DISTRICT_PACE: Record<District, number> = { outskirts: 1, downtown: 0.96, ramp: 1, highway: 1.06, tunnel: 1.04, waterfront: 0.96, strip: 0.95 };
/** The lane dashes' least and most a beat, and the stretch one dash and its gap take (m): one a beat at the old pace
 *  passed at the beat's rate whatever the speed, so a faster car felt no faster. */
export const DASH_PERIOD = 10;
/** How high the highway runs over the city (m). */
export const HIGHWAY_RISE = 22;
/** The deck's height by district (m; the world plan's section 1): the highway up over the city, downtown a deck in the
 *  canyon of towers (8, 10 or 12 m by the section's music), the waterfront a causeway over the water, the outskirts a
 *  low embankment, the strip down at the street. A ramp is a slope from the height before it to the one after; a tunnel
 *  holds the height it comes out at. */
export const DECK: Record<Exclude<District, "ramp" | "tunnel">, number> = { highway: HIGHWAY_RISE, downtown: 10, waterfront: 5, outskirts: 2.5, strip: 0 };
export const DOWNTOWN_DECKS = [8, 10, 12] as const;
/** How much a district's road bends (the curvature's share: downtown's streets nearly straight). */
export const DISTRICT_BEND: Record<District, number> = { outskirts: 0.7, downtown: 0.25, ramp: 0.6, highway: 1, tunnel: 0.8, waterfront: 1, strip: 0.3 };
/** The road's half width (four lanes of 3.5 m and a little shoulder), and the car's lane (the inner right one). */
export const ROAD_HALF = 7.5;
export const CAR_LANE = 1.75;
/** The least median gap of a song's lamps on its beats (m): closer, they stand on every other beat (12 since the pace rose on 2026-12-17:
 *  at 9 a still song's quick grid flashed a lamp at 135 a minute). */
export const LAMP_LEAST = 12;
/** The hardest the car speeds up or slows (m/s²), and a drop's surge. */
export const MAX_ACCEL = 8;
export const MAX_SURGE = 20;
/** The samples: time (s) and distance (m). */
export const DT = 0.02;
export const DS = 2;

export interface Beat {
  t: number; s: number; bar: number; inBar: number; downbeat: boolean;
  /** a kick (a snare) within 70 ms of the beat */
  kick: boolean; snare: boolean;
}

/** A streetlight: on a beat of the grid, or where the reading does not trust the grid (double time, a wobble, no beat)
 *  on the song's own steady pulse (`steady`), never flaring there. */
export interface Lamp { t: number; s: number; bar: number; downbeat: boolean; kick: boolean; snare: boolean; steady: boolean }

export interface Slots { primary: string; secondary: string; accent: string; white: string; warm: string; night: string }

export interface RouteSection {
  fn: SectionFn; district: District; music: string; ret: number; level: number;
  start: number; end: number; bars: [number, number];
  /** where the section's road begins and ends (m) */
  s0: number; s1: number;
  /** the section's style seed: the same music, the same city */
  style: number;
  colours: Slots;
  /** a break the band stops in: an overpass at its start, the lamps low under it */
  overpass: boolean;
}

/** A note laid out along the road: its onset and offset (s, and m), its height share (0..1 over the part's range). */
export interface LaidNote { t0: number; t1: number; s0: number; s1: number; pitch: number; lane: string; side: -1 | 1 }

/** An oncoming car, met at `t` in the lane `lane` (m from the centre, negative: the far side). */
export interface Meeting { t: number; lane: number; speed: number }
/** A car the drive overtakes at `t` (it drives the outer right lane at `speed`). */
export interface Overtake { t: number; speed: number }

export type Shot = "chase" | "high" | "low" | "front" | "aerial" | "flyby" | "vista" | "open" | "close";
/** The aerial camera (main.ts): over the road's middle this far behind the car (m) and this high over the road, looking
 *  ahead and down past it, the car small in the picture's lower third and the city's streets and towers round it (the
 *  grid plan's phase G5: the owner on 2026-12-18, "the top down view is definitely the worst looking view, because we
 *  can't see hardly any of the city"). */
export const AERIAL_BACK = 62, AERIAL_UP = 66;
/** The vista (vista.ts places it): a camera out along a cross street, looking across the road and on down the street
 *  the other side, the car crossing its picture this long (s) after the cue; it holds VISTA_BARS. */
export const VISTA_LEAD = 1.4, VISTA_BARS = 2;
/** Where a vista's camera stands and looks (the world's x, y, z), the way it eases in (a unit step along x, z: toward
 *  the road), and the crossing's place along the road. */
export interface VistaCam { s: number; cam: [number, number, number]; aim: [number, number, number]; push: [number, number] }
/** The low camera: this far ahead of the car (m), down by the road in the overtaken cars' lane (main.ts's camera). */
export const LOW_AHEAD = 3.6;
/** The flyby camera: planted where the car will be this long after its cue (s), beside the overtaken cars' lane. */
export const FLYBY_LEAD = 1.4;
/** How near (m along the road) an overtaken car may come to the low or flyby camera: no nearer than this. */
export const CAMERA_CLEAR = 9;
/** (`plant`: where along the road the opening's camera stands, and where the close's cut finds the car; `run`: how far
 *  the close's camera rolls on before it stops, to a spot clear of what is over the road, set once the city is built:
 *  main.ts) */
/** The drop's opening shot (the high one, pulling back and up over DROP_PULL seconds as the car drives into the lit city):
 *  from DROP_FROM behind the car and up, to DROP_TO (m; main.ts's camera). A cue's `from`: the camera no further back
 *  along the road than this (a drop out of a tunnel: over its mouth, the car coming out under it). */
export const DROP_FROM = { back: 18, up: 8 }, DROP_TO = { back: 46, up: 23 }, DROP_PULL = 3.2;
/** Where the drop shot's camera stands along the road, the car at `s` and the camera `back` behind it: waiting at `from`
 *  if the cue has one, then off after the car, up to speed over DROP_EASE metres either way (no jerk from a standstill). */
export const DROP_EASE = 22;
export function dropCameraAt(s: number, back: number, from?: number): number {
  if (from === undefined) return s - back;
  const x = s - back - from;
  return from + (x <= -DROP_EASE ? 0 : x >= DROP_EASE ? x : (x + DROP_EASE) ** 2 / (4 * DROP_EASE));
}
export const isDropShot = (c: ShotCue): boolean => c.shot === "high" && c.why.startsWith("drop starts");
export interface ShotCue { t: number; shot: Shot; bar: number; why: string; vista?: VistaCam; plant?: number; run?: number; from?: number }

/** The opening (the owner, 2026-12-18, "Fade up on a wide"): black until the song's first sound, the picture fading up
 *  (FADE_IN, main.ts) on a camera planted low beside the road, the car's lights coming out of the dark toward it,
 *  passing it OPEN_PASS of the way from the first sound to the shot's end and running on down the road toward the city;
 *  the shot ends at the first phrase OPEN_MIN to OPEN_MAX seconds after the first sound. */
export const OPEN_MIN = 8, OPEN_MAX = 20, OPEN_PASS = 0.6;
/** Where the opening's camera stands: off the road's edge on the car's side (m from the road's middle: the car passes
 *  it 10 m off, a pan and not a whip) and this high over the road, looking over the barrier. (Across the road it stood
 *  beside the far barrier's lit band, which filled the picture and hid the car until it had passed.) No car is
 *  overtaken in the opening, nor in OPEN_CLEAR seconds after it: the camera looks down the car's lane. */
export const OPEN_LAT = ROAD_HALF + 4.5, OPEN_UP = 6, OPEN_CLEAR = 6;
/** In the built districts nearer in, over the pavement's edge: the buildings' fronts stand 12.5 m out. Everywhere it
 *  stands midway between two of the road's lamps, whose posts stand between it and the car. */
export const OPEN_LAT_CITY = ROAD_HALF + 1.9;
/** The close (the owner: "Drive off, fade out"): from the last phrase CLOSE_MAX to CLOSE_MIN seconds before the
 *  song's last sound, the camera left standing behind the car and craning up while the car drives on toward the
 *  horizon (the striped sun where it is ahead), the picture fading to black on the last sound (FADE_OUT). */
export const CLOSE_MIN = 8, CLOSE_MAX = 20;
/** No car is overtaken in the close, nor in this long before it (s): one just passed drives through the picture close to
 *  the camera left standing, and the last shot is the car's. */
export const CLOSE_CLEAR = 8;
/** The close's camera: CLOSE_BACK behind the car at the cut (m) and at its speed, letting it go: slowing evenly to a
 *  stop over closeSlow seconds, then craning up CLOSE_RISE (m) by the last sound. (It stood where the cut found it at
 *  first: the car was a speck two seconds on.) */
export const CLOSE_RISE = 30, CLOSE_BACK = 8.5;
export const closeSlow = (seconds: number): number => Math.max(3, Math.min(6, seconds * 0.4));
/** The fade up from black at the song's first sound and down to black at its last (s), by the song's class. */
export const FADE_IN: Record<EnergyClass, number> = { still: 5, slow: 4, mid: 3, fast: 2, frantic: 1.5 };
export const FADE_OUT: Record<EnergyClass, number> = { still: 7, slow: 6, mid: 5, fast: 4, frantic: 3 };
/** A sound: the song's momentary loudness within this many LU of its whole loudness. */
export const SOUND_LU = 30;

export interface Route {
  slug: string; seed: number; cls: EnergyClass; duration: number; tempo: number;
  /** the song's pace (0..1, paceOf) and the lane dashes a beat (about one every DASH_PERIOD metres at its median beat) */
  pace: number; dash: number;
  /** distance and speed every DT seconds from t = 0 */
  s: Float64Array; v: Float64Array;
  length: number;
  /** the road's middle line every DS metres: x, z and the heading (rad; 0 runs toward -z) */
  x: Float64Array; z: Float64Array; heading: Float64Array;
  /** the road's height every DS metres (0 on the street, HIGHWAY_RISE on the highway) */
  y: Float64Array;
  beats: Beat[];
  /** the beats' times, for the searches */
  beatT: Float64Array;
  lamps: Lamp[];
  sections: RouteSection[];
  notes: LaidNote[];
  meetings: Meeting[];
  overtakes: Overtake[];
  shots: ShotCue[];
  /** the song's first and last sound (s): soundSpan */
  sound: { first: number; last: number };
  /** the kit's and the bass's hits for the page's flashes: [time, velocity] in time order */
  hits: Record<"kick" | "snare" | "hats" | "sub", [number, number][]>;
}

/** The slice of the song map the route reads. */
export interface DriveMap {
  track: { slug: string; duration_s: number; source_sha256?: string };
  /** the loudness every hop_s (the opening's and the close's fades: the song's first and last sound) */
  loudness?: { integrated_lufs: number; hop_s: number; momentary_lufs: (number | null)[] };
  grid: { beats: number[]; bars: { i: number; start: number; end: number; beats: number[] }[] };
  parts: Record<string, { events?: [number, number][]; notes?: [number, number, number, number][] } | undefined>;
}

export interface Palette { scene(lookId: string, group: string): Slots }

const GROUP_OF: Record<SectionFn, string> = {
  intro: "low", outro: "low", breakdown: "low", verse: "mid", bridge: "mid", chorus: "high", drop: "high", instrumental: "high",
  build: "turn", hole: "turn", break: "turn",
};

/** The song's first and last sound (s): the first and last moments its loudness comes within SOUND_LU of its whole
 *  loudness; the grid's first bar's start and last bar's end where the map has no loudness. (Not the bars where it has:
 *  Children sounds from its first moment, a pad rising under a piano, and its grid begins 29.8 s in.) */
export function soundSpan(map: DriveMap, duration: number): { first: number; last: number } {
  const L = map.loudness;
  let first = -1, last = -1;
  if (L && L.momentary_lufs.length) {
    const floor = L.integrated_lufs - SOUND_LU;
    L.momentary_lufs.forEach((v, i) => { if (v !== null && v > floor) { if (first < 0) first = i * L.hop_s; last = i * L.hop_s; } });
  }
  if (first < 0) {
    const bars = map.grid.bars.filter((b) => b.end > b.start);
    first = bars.length ? bars[0].start : 0;
    last = bars.length ? bars[bars.length - 1].end : duration;
  }
  first = Math.max(0, Math.min(first, duration));
  return { first, last: Math.max(first, Math.min(duration, last)) };
}

/** A seeded stream of numbers in [0, 1) (mulberry32). */
export function stream(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** The first index whose value is past `x` in a sorted list (binary search). */
export function upper(xs: ArrayLike<number>, x: number): number {
  let lo = 0, hi = xs.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m + 1; else hi = m; }
  return lo;
}

/** The distance (m) at time t. */
export function sAt(r: Route, t: number): number {
  const f = t / DT;
  if (f <= 0) return r.s[0] + Math.min(0, t) * r.v[0];
  const k = Math.floor(f);
  if (k >= r.s.length - 1) return r.s[r.s.length - 1] + (t - (r.s.length - 1) * DT) * r.v[r.v.length - 1];
  return lerp(r.s[k], r.s[k + 1], f - k);
}
/** The speed (m/s) at time t. */
export function vAt(r: Route, t: number): number {
  const k = Math.max(0, Math.min(r.v.length - 1, Math.round(t / DT)));
  return r.v[k];
}
/** The time at which the car is at distance s. */
/** How far a point of the ground is from the road's middle (m), up to `cap`: a map of cells FAR_CELL across, made once by
 *  stamping the road's points, read between its cells (the bass's wave over the city's streets: music.ts). */
const FAR_CELL = 20;
export function roadDistance(r: Route, cap = 320): (x: number, z: number) => number {
  const from = -400, to = r.length + 300, step = 10;
  const pts: [number, number][] = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let s = from; s <= to; s += step) {
    const f = frameAt(r, s);
    pts.push([f.x, f.z]);
    x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x); z0 = Math.min(z0, f.z); z1 = Math.max(z1, f.z);
  }
  x0 -= cap + FAR_CELL; z0 -= cap + FAR_CELL;
  const w = Math.ceil((x1 + cap - x0) / FAR_CELL) + 2, h = Math.ceil((z1 + cap - z0) / FAR_CELL) + 2, n = Math.ceil(cap / FAR_CELL);
  const d2 = new Float32Array(w * h).fill(cap * cap);
  for (const [px, pz] of pts) {
    const ci = Math.round((px - x0) / FAR_CELL), cj = Math.round((pz - z0) / FAR_CELL);
    for (let j = Math.max(0, cj - n); j <= Math.min(h - 1, cj + n); j++) {
      const dz = z0 + j * FAR_CELL - pz, dz2 = dz * dz, row = j * w;
      for (let i = Math.max(0, ci - n); i <= Math.min(w - 1, ci + n); i++) { const dx = x0 + i * FAR_CELL - px, q = dx * dx + dz2; if (q < d2[row + i]) d2[row + i] = q; }
    }
  }
  const d = d2.map(Math.sqrt);
  return (x, z) => {
    const u = (x - x0) / FAR_CELL, v = (z - z0) / FAR_CELL, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i + 1 >= w || j + 1 >= h) return cap;
    const a = u - i, b = v - j, o = j * w + i;
    return (d[o] * (1 - a) + d[o + 1] * a) * (1 - b) + (d[o + w] * (1 - a) + d[o + w + 1] * a) * b;
  };
}

export function tAt(r: Route, s: number): number {
  if (s <= r.s[0]) return (s - r.s[0]) / r.v[0];
  const k = upper(r.s, s) - 1;
  if (k >= r.s.length - 1) return (r.s.length - 1) * DT + (s - r.s[r.s.length - 1]) / r.v[r.v.length - 1];
  const a = r.s[k], b = r.s[k + 1];
  return (k + (b > a ? (s - a) / (b - a) : 0)) * DT;
}

export interface Frame { x: number; z: number; heading: number; fx: number; fz: number; rx: number; rz: number; y: number }
/** The road's frame at distance s: its middle, its heading, forward and right (unit, in x and z) and its height. Into
 *  `out` when given (the per-frame callers' scratch: a new object each call made hundreds a frame for the collector). */
export function frameAt(r: Route, s: number, out?: Frame): Frame {
  const n = r.x.length;
  const f = Math.max(0, Math.min(n - 1.0001, s / DS));
  const k = Math.floor(f), u = f - k;
  let x = lerp(r.x[k], r.x[k + 1], u), z = lerp(r.z[k], r.z[k + 1], u);
  const heading = lerp(r.heading[k], r.heading[k + 1], u);
  const fx = Math.sin(heading), fz = -Math.cos(heading);
  // past either end the road runs on straight
  if (s < 0) { x += fx * s; z += fz * s; }
  if (s > (n - 1) * DS) { const over = s - (n - 1) * DS; x += fx * over; z += fz * over; }
  const y = lerp(r.y[k], r.y[k + 1], u);
  if (!out) return { x, z, heading, fx, fz, rx: -fz, rz: fx, y };
  out.x = x; out.z = z; out.heading = heading; out.fx = fx; out.fz = fz; out.rx = -fz; out.rz = fx; out.y = y;
  return out;
}
/** The road's heading at distance s (rad), as frameAt's (held past either end). */
export function headingAt(r: Route, s: number): number {
  const n = r.heading.length;
  const f = Math.max(0, Math.min(n - 1.0001, s / DS)), k = Math.floor(f);
  return lerp(r.heading[k], r.heading[k + 1], f - k);
}
/** How fast the road turns at distance s (rad a metre, over 20 m; positive to the right): a line `lat` metres right of
 *  the road's middle (negative: left) runs 1 - lat * turn metres for each metre of the road, and folds where that
 *  passes 0 (ground.ts's bendLimit). */
export function turnAt(r: Route, s: number): number {
  return (headingAt(r, s + 10) - headingAt(r, s - 10)) / 20;
}
/** The road's frame at a point of the world (x, z): how far along the road (m) and how far right of its middle
 *  (negative: left), by Newton's steps from a guess near it (the place whose square across the road passes through the
 *  point). Within a bend's reach (where a line beside the road does not fold) the answer near the guess is the only one. */
export function frameOf(r: Route, x: number, z: number, guess: number): { s: number; lat: number } {
  const f = frameAt(r, guess);
  let s = guess;
  for (let i = 0; i < 20; i++) {
    const dx = x - f.x, dz = z - f.z;
    const along = dx * f.fx + dz * f.fz, lat = dx * f.rx + dz * f.rz;
    const g = Math.max(0.2, 1 - lat * turnAt(r, s));
    const step = Math.max(-60, Math.min(60, along / g));
    s += step;
    frameAt(r, s, f);
    if (Math.abs(step) < 1e-3) break;
  }
  return { s, lat: (x - f.x) * f.rx + (z - f.z) * f.rz };
}
/** A point beside the road: `side` metres right of the middle (negative: left), `up` over the road. */
export function placeAt(r: Route, s: number, side: number, up = 0): [number, number, number] {
  const f = frameAt(r, s);
  return [f.x + f.rx * side, f.y + up, f.z + f.rz * side];
}
/** The section the car is in at distance s. */
export function sectionAt(r: Route, s: number): RouteSection {
  let lo = 0, hi = r.sections.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.sections[m].s0 <= s) lo = m; else hi = m - 1; }
  return r.sections[lo];
}
/** The beat the car is on at time t (index into beats, -1 before the first), and how far into it (0..1). */
export function beatAt(r: Route, t: number): { i: number; f: number } {
  const i = upper(r.beatT, t) - 1;
  if (i < 0) return { i: -1, f: 0 };
  const b = r.beats[i], next = r.beats[i + 1];
  return { i, f: next ? clamp01((t - b.t) / (next.t - b.t)) : 0 };
}

/** Whether a sorted list of hit times has one within `w` seconds of t. */
function near(times: number[], t: number, w: number): boolean {
  const k = upper(times, t);
  return (k > 0 && t - times[k - 1] <= w) || (k < times.length && times[k] - t <= w);
}

const percentile = (xs: number[], p: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round((s.length - 1) * p)))];
};

/** The district each section drives through: its function's, a break the district before it. */
export function districtsOf(fns: SectionFn[]): District[] {
  const out: District[] = [];
  fns.forEach((fn, i) => out.push(fn === "break" ? (i > 0 ? out[i - 1] : "downtown") : DISTRICT_OF[fn]));
  return out;
}

/** The route for a song: its map, its reading, the seed and the palette the seed draws. */
export function planRoute(map: DriveMap, reading: Reading, seed: number, palette: Palette): Route {
  const duration = map.track.duration_s;
  const cls = reading.energy.class;
  const bars = map.grid.bars.filter((b) => b.end > b.start);
  const rs = reading.sections.length ? reading.sections : [{ fn: "verse" as SectionFn, music: "A", ret: 0, level: 0.5, start: 0, end: duration, bars: [0, Math.max(0, bars.length - 1)] as [number, number], lufs: 0, hint: "", why: "" }];
  const districts = districtsOf(rs.map((s) => s.fn));

  // ---- the speed: the song's pace, a target a bar about it, eased toward (a drop's first beat surges)
  const pace = paceOf(cls, reading.energy.score ?? 0);
  const base = PACE_SPEED[0] + (PACE_SPEED[1] - PACE_SPEED[0]) * pace;
  const barTarget = new Map<number, number>();
  const builds = reading.builds ?? [];
  const holes = new Set(reading.holes ?? []);
  const drops = new Set(reading.drops ?? []);
  const sectionOfBar = new Map<number, number>();
  rs.forEach((s, k) => { for (let b = s.bars[0]; b <= s.bars[1]; b++) sectionOfBar.set(b, k); });
  for (const b of bars) {
    const k = sectionOfBar.get(b.i) ?? 0;
    const level = reading.bars[b.i]?.level ?? rs[k].level;
    let v = base * DISTRICT_PACE[districts[k]] * (0.94 + 0.12 * clamp01(level));
    const build = builds.find((x) => b.i >= x.bars[0] && b.i <= x.bars[1]);
    if (build) v *= 1 + 0.1 * ((b.i - build.bars[0] + 1) / (build.bars[1] - build.bars[0] + 1));
    if (holes.has(b.i)) v *= 0.93;
    if (drops.has(b.i)) v *= 1.08;
    barTarget.set(b.i, v);
  }
  const starts = bars.map((b) => b.start);
  const targetAt = (t: number): number => {
    if (!bars.length) return base;
    const k = Math.max(0, Math.min(bars.length - 1, upper(starts, t) - 1));
    return barTarget.get(bars[k].i) ?? base;
  };
  const dropTimes = bars.filter((b) => drops.has(b.i)).map((b) => b.start);
  const nS = Math.ceil((duration + 4) / DT) + 1;
  const s = new Float64Array(nS), v = new Float64Array(nS);
  v[0] = targetAt(0);
  for (let k = 1; k < nS; k++) {
    const t = k * DT;
    const surge = dropTimes.some((d) => t >= d && t < d + 0.6);
    const tau = surge ? 0.35 : 1.6;
    const target = targetAt(t);
    // eased toward the target, the change held to a car's (a drop's surge 2 g, else under 1 g)
    const cap = (surge ? MAX_SURGE : MAX_ACCEL) * DT;
    v[k] = v[k - 1] + Math.max(-cap, Math.min(cap, (target - v[k - 1]) * (1 - Math.exp(-DT / tau))));
    s[k] = s[k - 1] + 0.5 * (v[k] + v[k - 1]) * DT;
  }
  const length = s[nS - 1];

  const route: Route = {
    slug: map.track.slug, seed, cls, duration, tempo: reading.tempo, pace, dash: 1, s, v, length,
    x: new Float64Array(0), z: new Float64Array(0), heading: new Float64Array(0), y: new Float64Array(0),
    beats: [], beatT: new Float64Array(0), lamps: [], sections: [], notes: [], meetings: [], overtakes: [], shots: [],
    sound: soundSpan(map, duration), hits: { kick: [], snare: [], hats: [], sub: [] },
  };

  // ---- the sections along the road
  route.sections = rs.map((sec, k) => {
    const t0 = k === 0 ? Math.min(0, sec.start) : sec.start;
    const t1 = k === rs.length - 1 ? Math.max(duration + 4, sec.end) : rs[k + 1].start;
    const music = sec.music || "A";
    const c = palette.scene(`drive:${music}`, GROUP_OF[sec.fn]);
    return {
      fn: sec.fn, district: districts[k], music, ret: sec.ret, level: sec.level,
      start: sec.start, end: sec.end, bars: sec.bars as [number, number],
      s0: sAt(route, t0), s1: sAt(route, t1),
      style: hashKey(seed, `drive:style:${music}`),
      colours: { primary: c.primary, secondary: c.secondary, accent: c.accent, white: c.white, warm: c.warm, night: c.night },
      overpass: sec.fn === "break" && !("holds" in sec && sec.holds),
    };
  });
  route.sections[0].s0 = Math.min(route.sections[0].s0, -400);

  // ---- the road's line: a gentle curvature drawn by the seed, each district its share of it
  const nD = Math.ceil(length / DS) + 2;
  const x = new Float64Array(nD), z = new Float64Array(nD), heading = new Float64Array(nD);
  const waves = [0, 1, 2].map((i) => ({ len: [1100, 1900, 3300][i] * (0.8 + 0.4 * chance(seed, `drive:bend:len${i}`)), ph: chance(seed, `drive:bend:ph${i}`) * Math.PI * 2, amp: [0.0016, 0.0011, 0.0008][i] }));
  const bendAt = (d: number): number => DISTRICT_BEND[sectionAt(route, d).district];
  // the bend's share eased across a section's edge (a 120 m blend) so a curve never kinks
  const share = new Float64Array(nD);
  for (let k = 0; k < nD; k++) share[k] = bendAt(k * DS);
  const shareS = boxSmooth(share, 60 / DS, 2);
  for (let k = 1; k < nD; k++) {
    const d = k * DS;
    let kappa = 0;
    for (const w of waves) kappa += w.amp * Math.sin((2 * Math.PI * d) / w.len + w.ph);
    heading[k] = heading[k - 1] + kappa * shareS[k] * DS;
    x[k] = x[k - 1] + Math.sin(heading[k]) * DS;
    z[k] = z[k - 1] - Math.cos(heading[k]) * DS;
  }
  route.x = x; route.z = z; route.heading = heading;

  // ---- the road's height (DECK): a ramp's a slope from the height before to the one after, a tunnel at the height it
  // comes out at
  const heightOf = (sec: RouteSection): number => {
    if (sec.district === "downtown") return DOWNTOWN_DECKS[Math.floor(chance(seed, `drive:deck:${sec.music}`) * DOWNTOWN_DECKS.length)];
    return sec.district === "ramp" || sec.district === "tunnel" ? 0 : DECK[sec.district];
  };
  const secY = route.sections.map(heightOf);
  for (let k = secY.length - 1; k >= 0; k--) if (route.sections[k].district === "tunnel") secY[k] = k + 1 < secY.length ? secY[k + 1] : 0;
  const raw = new Float64Array(nD);
  for (let k = 0; k < nD; k++) {
    const d = k * DS;
    const i = route.sections.indexOf(sectionAt(route, d));
    const sec = route.sections[i];
    if (sec.district === "ramp") {
      const before = i > 0 ? secY[i - 1] : 0;
      let after = 0;
      for (let j = i + 1; j < route.sections.length; j++) if (route.sections[j].district !== "tunnel") { after = secY[j]; break; }
      const f = clamp01((d - Math.max(0, sec.s0)) / Math.max(1, sec.s1 - Math.max(0, sec.s0)));
      raw[k] = lerp(before, after, f * f * (3 - 2 * f));
    } else raw[k] = secY[i];
  }
  route.y = boxSmooth(raw, 75 / DS, 2);

  // ---- the beats: where the car is on each, and whether the kick or the snare plays it
  const kicks = (map.parts.kick?.events ?? []).map((e) => e[0]).sort((a, b) => a - b);
  const snares = (map.parts.snare?.events ?? []).map((e) => e[0]).sort((a, b) => a - b);
  for (const b of bars) {
    b.beats.forEach((bt, j) => {
      route.beats.push({ t: bt, s: sAt(route, bt), bar: b.i, inBar: j, downbeat: j === 0, kick: near(kicks, bt, 0.07), snare: near(snares, bt, 0.07) });
    });
  }
  route.beats.sort((a, b) => a.t - b.t);
  route.beatT = Float64Array.from(route.beats, (b) => b.t);

  // ---- the lamps: a beat's, but where the reading does not trust the grid, the song's steady pulse (Children's bars
  // 100-111 run double time in the grid: a lamp every 4.6 m)
  const loose = (reading.untrusted ?? []).filter((u) => u.reason === "double" || u.reason === "wobble" || u.reason === "beatless");
  const looseAt = (t: number) => loose.some((u) => t >= u.start && t < u.end);
  // a song whose beats come quicker than the car covers LAMP_LEAST metres (Someone Like You: its grid counts the quick
  // pulse of a still song, a lamp every 5 m) has its lamps on every other beat, the downbeats kept
  const gaps = route.beats.slice(1).map((b, i) => b.s - route.beats[i].s).sort((a, b) => a - b);
  const halve = gaps.length > 0 && gaps[gaps.length >> 1] < LAMP_LEAST;
  for (const b of route.beats) if (!looseAt(b.t) && (!halve || b.inBar % 2 === 0)) route.lamps.push({ t: b.t, s: b.s, bar: b.bar, downbeat: b.downbeat, kick: b.kick, snare: b.snare, steady: false });
  const pulse = (halve ? 2 : 1) * 60 / (reading.tempo > 0 ? reading.tempo : 120);
  for (const u of loose) {
    for (let k = 0, t = u.start; t < u.end - 1e-6; k++, t = u.start + k * pulse) {
      const bar = bars[Math.max(0, upper(starts, t) - 1)]?.i ?? 0;
      route.lamps.push({ t, s: sAt(route, t), bar, downbeat: k % 4 === 0, kick: false, snare: false, steady: true });
    }
  }
  route.lamps.sort((a, b) => a.t - b.t);
  // the lane dashes a beat: about one every DASH_PERIOD metres at the song's median beat (1 to 4)
  {
    const gaps = route.beats.slice(1).map((b, i) => b.s - route.beats[i].s).sort((x, y) => x - y);
    const med = gaps.length ? gaps[gaps.length >> 1] : DASH_PERIOD;
    route.dash = Math.max(1, Math.min(4, Math.round(med / DASH_PERIOD)));
  }

  // ---- the hits the page flashes on
  const evs = (lane: string): [number, number][] => (map.parts[lane]?.events ?? []).map((e) => [e[0], e[1] ?? 1] as [number, number]).sort((a, b) => a[0] - b[0]);
  route.hits = { kick: evs("kick"), snare: evs("snare"), hats: evs("hihat"), sub: evs("sub") };

  // ---- the melody beside the road: the voice's notes on the left, a solo's or a lick's on the right
  const lay = (lane: string, side: -1 | 1, spans: { start: number; end: number }[] | null) => {
    const notes = (map.parts[lane]?.notes ?? []).filter((n) => n[1] > n[0]);
    if (notes.length < 8) return;
    const pitches = notes.map((n) => n[2]);
    let lo = percentile(pitches, 0.05), hi = percentile(pitches, 0.95);
    if (hi - lo < 12) { const m = (lo + hi) / 2; lo = m - 6; hi = m + 6; }
    // (one line: of notes struck together the highest, each ending where the next begins. Sandstorm's riff is six notes
    // at once, and six tubes over each other past the camera were a wall of light down the left of the picture)
    const line = notes.filter((n) => !spans || spans.some((sp) => n[0] >= sp.start && n[0] < sp.end)).sort((a, b) => a[0] - b[0] || b[2] - a[2]);
    const top: typeof notes = [];
    for (const n of line) {
      const last = top[top.length - 1];
      if (last && n[0] - last[0] < 0.045) { if (n[2] > last[2]) top[top.length - 1] = [last[0], n[1], n[2], n[3]]; } else top.push(n);
    }
    for (const [i, n] of top.entries()) {
      const t1 = Math.max(Math.min(n[1], top[i + 1]?.[0] ?? Infinity), n[0] + 0.045);
      route.notes.push({ t0: n[0], t1, s0: sAt(route, n[0]), s1: sAt(route, t1), pitch: clamp01((n[2] - lo) / (hi - lo)), lane, side });
    }
  };
  // (a song with no voice: its lead part where the reading says it leads, Sandstorm's riff)
  const main = reading.voice.lane ?? reading.lead.lane;
  if (reading.voice.lane) lay(reading.voice.lane, -1, null);
  else if (reading.lead.lane && reading.lead.leads.length) lay(reading.lead.lane, -1, reading.lead.leads);
  const leadSpans = [...reading.solos, ...reading.licks].map((x) => ({ lane: x.lane, start: x.start, end: x.end }));
  for (const lane of new Set(leadSpans.map((x) => x.lane))) if (lane !== main) lay(lane, 1, leadSpans.filter((x) => x.lane === lane));
  route.notes.sort((a, b) => a.t0 - b.t0);

  // ---- the traffic: oncoming cars met on the snare where the song is loud, cars overtaken on a verse's downbeats
  const rnd = stream(hashKey(seed, "drive:traffic"));
  let lastMeet = -9;
  for (const b of route.beats) {
    const sec = sectionAt(route, b.s);
    if (sec.district === "tunnel" || sec.district === "waterfront") continue;
    const level = reading.bars[b.bar]?.level ?? sec.level;
    if (b.snare && level > 0.55 && b.t - lastMeet > 0.4 && rnd() < 0.25 + 0.4 * level) {
      route.meetings.push({ t: b.t, lane: rnd() < 0.6 ? -1.75 : -5.25, speed: 18 + rnd() * 10 });
      lastMeet = b.t;
    }
    if (b.downbeat && (sec.district === "downtown" || sec.district === "strip" || sec.district === "outskirts") && rnd() < 0.3) {
      route.overtakes.push({ t: b.t, speed: vAt(route, b.t) * (0.45 + 0.2 * rnd()) });
    }
  }

  route.shots = planShots(route, reading);
  // no car overtaken through the low or the flyby camera (both stand in its lane: the review of 2026-12-17 found the lens
  // inside passing cars and their trails)
  route.overtakes = route.overtakes.filter((o) => !passesCloseCamera(route, o));
  return route;
}

/** Whether an overtaken car comes within `CAMERA_CLEAR` of the low or flyby camera while that shot is on. */
export function passesCloseCamera(r: Route, o: Overtake): boolean {
  if (r.shots[0]?.shot === "open" && o.t < (r.shots[1]?.t ?? r.duration) + OPEN_CLEAR) return true;
  const end = r.shots[r.shots.length - 1];
  if (end?.shot === "close" && o.t > end.t - CLOSE_CLEAR) return true;
  const s0 = sAt(r, o.t);
  for (let i = 0; i < r.shots.length; i++) {
    const c = r.shots[i];
    if (c.shot !== "low" && c.shot !== "flyby") continue;
    const end = r.shots[i + 1]?.t ?? r.duration;
    const anchor = sAt(r, c.t + FLYBY_LEAD);
    for (let t = c.t; t < end; t += 0.05) {
      const cam = c.shot === "low" ? sAt(r, t) + LOW_AHEAD : anchor;
      if (Math.abs(s0 + o.speed * (t - o.t) - cam) < CAMERA_CLEAR) return true;
    }
  }
  return false;
}

/** A moving average of `half` samples each side, `passes` times (a box filter twice is a soft ramp). */
export function boxSmooth(xs: Float64Array, half: number, passes: number): Float64Array {
  let cur = Float64Array.from(xs);
  const h = Math.max(1, Math.round(half));
  for (let p = 0; p < passes; p++) {
    const out = new Float64Array(cur.length);
    let acc = 0, n = 0;
    // a running sum over [k - h, k + h], the ends held
    const at = (i: number) => cur[Math.max(0, Math.min(cur.length - 1, i))];
    for (let i = -h; i <= h; i++) { acc += at(i); n++; }
    for (let k = 0; k < cur.length; k++) {
      out[k] = acc / n;
      acc += at(k + h + 1) - at(k - h);
    }
    cur = out;
  }
  return cur;
}

/** The longest a shot holds (bars), by class; a cut comes at the next phrase start past it. */
export const HOLD_BARS: Record<EnergyClass, number> = { still: 16, slow: 16, mid: 12, fast: 8, frantic: 8 };
/** The shots a section's function cuts among, the first on its first arrival. */
export const SHOTS_OF: Record<SectionFn, Shot[]> = {
  intro: ["aerial", "high", "chase"], verse: ["chase", "low", "vista", "front", "chase"], chorus: ["high", "chase", "vista", "aerial", "low"],
  // (a drop opens on a shot with the car and the city in it: till 2026-12-19 on a flyby, so every drop landed on an empty
  // road, the car a second away: 12 of 12 in the test songs)
  drop: ["high", "aerial", "flyby", "chase", "vista", "low"], build: ["front", "low"], hole: ["chase"], bridge: ["chase", "vista", "front"],
  breakdown: ["aerial", "vista", "high", "chase"], break: ["front"], instrumental: ["low", "vista", "front", "chase"], outro: ["high", "aerial"],
};
/** The shots that never come up in a tunnel: the flyby stands by the road and the vista out along a cross street. */
const NOT_IN_TUNNELS: Shot[] = ["flyby", "vista"];

const FALLBACK_SHOTS: Shot[] = ["chase", "high", "low", "front"];
/** The shortest a shot is held (s): a cut sooner reads as a stutter (the owner on the concert's cuts). */
export const MIN_SHOT_S = 3.5;
/** How long a flyby holds (bars): the car is past the camera in a second or two. */
export const FLYBY_BARS = 2;
/** The shots a camera stands still for while the car passes: held only so long (bars), then the next. */
const PASSING: Partial<Record<Shot, number>> = { flyby: FLYBY_BARS, vista: VISTA_BARS };

/** The camera's cuts: one on every section's start, and inside a section one on a phrase start once the shot has held
 *  HOLD_BARS (a major phrase may cut from half that); never the same shot twice running, never a flyby or a vista in a
 *  tunnel. A vista is only asked for here: vista.ts finds its crossing, once the city grid is planned, or puts another
 *  shot in its place. */
export function planShots(r: Route, reading: Reading): ShotCue[] {
  const out: ShotCue[] = [];
  const hold = HOLD_BARS[r.cls];
  const phrases = reading.phrases ?? [];
  const bars = new Map(reading.bars.map((b) => [b.i, b.start]));
  r.sections.forEach((sec, k) => {
    const list = SHOTS_OF[sec.fn].filter((x) => !(NOT_IN_TUNNELS.includes(x) && sec.district === "tunnel"));
    let n = (sec.ret + hashKey(r.seed, `drive:shot:${sec.music}`)) % Math.max(1, list.length);
    if (sec.ret === 0 || sec.fn === "drop") n = 0;
    const startT = k === 0 ? 0 : sec.start;
    const push = (t: number, bar: number, why: string) => {
      // a cut sooner than MIN_SHOT_S after the one before (Sk8er Boi's one-bar intro, a phrase a bar and a half before
      // the chorus) takes that one's place, the song's first shot keeping the song's start; a flyby keeps its two bars
      let at = t;
      const last = out[out.length - 1];
      if (last && !PASSING[last.shot] && t - last.t < MIN_SHOT_S) {
        // (but a passing shot's end stays, and this cut gives way to it, the shot after running into the new section:
        // Becoming Insane's vista at bar 117, its end and three short breaks' cuts after it each popping the one
        // before, held it 7 bars)
        if (out.length > 1 && PASSING[out[out.length - 2].shot] && last.why.startsWith("after the")) return;
        if (out.length === 1) at = last.t;
        out.pop();
      }
      const prev = out.length ? out[out.length - 1].shot : null;
      // the list from n on, then the plain ones: the first that is not the shot before
      const order = [...list.map((_, j) => list[(n + j) % list.length]), ...FALLBACK_SHOTS];
      const opens = why === "drop starts";
      const shot = order.find((x) => x !== prev && !(opens && PASSING[x]) && !((NOT_IN_TUNNELS.includes(x) || TUNNEL_BARRED[x]) && sec.district === "tunnel")) ?? "chase";
      out.push({ t: at, shot, bar, why });
      n++;
    };
    push(startT, sec.bars[0], `${sec.fn} starts`);
    let lastBar = sec.bars[0];
    // a flyby or a vista is over once the car has passed: the next shot FLYBY_BARS (VISTA_BARS) later
    const after = () => {
      const last = out[out.length - 1];
      const held = PASSING[last.shot];
      if (!held) return;
      const bar = last.bar + held;
      const t = bars.get(bar);
      if (bar <= sec.bars[1] && t !== undefined) { push(t, bar, `after the ${last.shot}`); lastBar = bar; }
    };
    after();
    for (const p of phrases) {
      if (p.bar <= lastBar || p.bar <= sec.bars[0] || p.bar > sec.bars[1]) continue;
      const held = p.bar - lastBar;
      if (held >= hold || (p.major && held >= hold / 2)) { push(p.start, p.bar, p.major ? "a major phrase" : "the hold"); lastBar = p.bar; after(); }
    }
  });
  return bookends(r, reading, clearOfTunnels(r, out));
}

/** The opening and the close put at the song's two ends (OPEN_MIN.., CLOSE_MIN..): the cuts inside them gone, the shot
 *  in force at the opening's end picked up after it. Neither where its stretch of road has a tunnel in it, nor in a
 *  song too short for both. */
function bookends(r: Route, reading: Reading, out: ShotCue[]): ShotCue[] {
  const { first, last } = r.sound;
  if (last - first < OPEN_MAX + CLOSE_MAX + 2 * MIN_SHOT_S || !out.length) return out;
  const barAt = (t: number) => { let i = 0; for (const b of reading.bars) { if (b.start <= t + 1e-6) i = b.i; else break; } return i; };
  // a phrase's start in [lo, hi] (a major one if there is one: the first, or the last), else the bar nearest `want`
  const pick = (lo: number, hi: number, want: number, latest: boolean): number => {
    const ps = (reading.phrases ?? []).filter((p) => p.start >= lo && p.start <= hi);
    const pool = ps.some((p) => p.major) ? ps.filter((p) => p.major) : ps;
    if (pool.length) return latest ? pool[pool.length - 1].start : pool[0].start;
    let best = want, d = Infinity;
    for (const b of reading.bars) { const e = Math.abs(b.start - want); if (b.start >= lo && b.start <= hi && e < d) { d = e; best = b.start; } }
    return best;
  };
  const tunnelOn = (t0: number, t1: number) => {
    for (let s = sAt(r, t0), s1 = sAt(r, t1); s <= s1; s += 5) if (sectionAt(r, s).district === "tunnel") return true;
    return false;
  };
  const other = (not: (Shot | undefined)[]): Shot => FALLBACK_SHOTS.find((x) => !not.includes(x)) ?? "chase";
  let res = out;
  const openEnd = pick(first + OPEN_MIN, first + OPEN_MAX, first + 12, false);
  if (!tunnelOn(0, openEnd)) {
    const held = [...res].reverse().find((c) => c.t < openEnd)!;
    const rest = res.filter((c) => c.t >= openEnd);
    const picked: ShotCue[] = [];
    if (!rest.length || rest[0].t - openEnd >= MIN_SHOT_S) {
      // (a passing shot's camera is placed by its own cue's time: another in its place)
      const shot = PASSING[held.shot] || held.shot === rest[0]?.shot ? other(["open", rest[0]?.shot]) : held.shot;
      picked.push({ t: openEnd, shot, bar: barAt(openEnd), why: `${held.why} (after the opening)` });
    }
    // (midway between the two lamps it falls between)
    let plant = sAt(r, first + OPEN_PASS * (openEnd - first));
    const j = r.lamps.findIndex((l) => l.s > plant);
    if (j > 0) plant = (r.lamps[j - 1].s + r.lamps[j].s) / 2;
    res = [{ t: 0, shot: "open", bar: barAt(0), why: "the opening", plant }, ...picked, ...rest];
  }
  const closeT = pick(last - CLOSE_MAX, last - CLOSE_MIN, last - 12, true);
  if (!tunnelOn(closeT, r.duration)) {
    const keep = res.filter((c) => c.t < closeT);
    // (the shot before it no shorter than a shot may be: the close takes its place)
    while (keep.length > 1 && closeT - keep[keep.length - 1].t < MIN_SHOT_S && keep[keep.length - 1].shot !== "open") keep.pop();
    res = [...keep, { t: closeT, shot: "close", bar: barAt(closeT), why: "the close", plant: sAt(r, closeT) }];
  }
  return res;
}

/** Where each shot's camera stands along the road from the car (m; main.ts's camera), for the shots that may not go
 *  into a tunnel: the high one behind and above the car and the aerial one high behind it would stand in the block of
 *  buildings over the road (the owner on 2026-12-17, Blackstar's bar 111: "the camera is going through the tunnel walls
 *  above the car"), and no flyby in one. */
const TUNNEL_BARRED: Partial<Record<Shot, number[]>> = { high: [0, -30], aerial: [0, -AERIAL_BACK], flyby: [0] };
/** How far past a tunnel's end a drop's camera waits (m): clear of its hood, the walls and roof running on 8 m and up to
 *  a step more past the last of it (city.ts's tunnels). */
const DROP_MOUTH = 15;
/** The shots put in their place, the first that differs from the shots either side. */
const TUNNEL_SHOTS: Shot[] = ["chase", "low", "front"];

/** Every shot whose camera would be in a tunnel's block at some moment it is on, swapped for one at the road's height:
 *  a tunnel's section can cut to the high camera (its only shot the chase, and the one before a chase too), a short
 *  tunnel's cut can give way to the next section's and leave the shot before it running through, and the high camera
 *  trails the car out of one by 30 m. */
function clearOfTunnels(r: Route, out: ShotCue[]): ShotCue[] {
  const inTunnel = (s: number) => sectionAt(r, s).district === "tunnel";
  out.forEach((c, k) => {
    const marks = TUNNEL_BARRED[c.shot];
    if (!marks) return;
    const end = k + 1 < out.length ? out[k + 1].t : r.duration;
    if (isDropShot(c)) {
      // (out of a tunnel the camera waits over its mouth, DROP_MOUTH past it, for the car to come out under it)
      const s0 = sAt(r, c.t);
      let mouth = -1;
      for (let s = s0 + 12; s > s0 - DROP_TO.back - 2 && mouth < 0; s -= 0.5) if (inTunnel(s)) mouth = s + 0.5;
      let ahead = false;
      for (let t = c.t; t < end && !ahead; t += 0.05) { const s = sAt(r, t); ahead = s > s0 + 12 && inTunnel(s); }
      if (!ahead) { if (mouth >= 0) out[k] = { ...c, from: mouth + DROP_MOUTH }; return; }
    }
    let hits = false;
    // (from a hair after the cut: a section's start can map a few centimetres back into the tunnel before it)
    for (let t = c.t + 0.05; t < end && !hits; t += 0.05) { const s = sAt(r, t); hits = marks.some((d) => inTunnel(s + d)); }
    if (!hits) return;
    const prev = k ? out[k - 1].shot : null, next = out[k + 1]?.shot ?? null;
    out[k] = { ...c, shot: TUNNEL_SHOTS.find((x) => x !== prev && x !== next) ?? "chase", why: `${c.why} (a tunnel: no ${c.shot})` };
  });
  return out;
}

/** The shot at time t, and when it started. */
export function shotAt(r: Route, t: number): ShotCue {
  let pick = r.shots[0];
  for (const c of r.shots) { if (c.t <= t) pick = c; else break; }
  return pick ?? { t: 0, shot: "chase", bar: 0, why: "" };
}

// ---- the blast's moments (blast.ts draws them)

/** The strongest blast: a drop's first kick. */
export const BLAST_MAX = 1.6;
/** A chorus's first kick, by the song's class (a still song's a puff, a frantic one's a blast). */
export const BLAST_CHORUS: Record<EnergyClass, number> = { still: 0.45, slow: 0.6, mid: 0.85, fast: 1, frantic: 1.05 };
/** How late a moment's kick may land after its drop or chorus starts (s): a drop's kick often lands a little late. */
export const BLAST_LATE = 0.5;

/** The kicks that fire the blast, and how strong. Not every kick: the owner on 2026-12-17, "doing it on every kick for
 *  the whole song seems like a lot. most of the other elements that play along with the song are much more subtle". Only
 *  the song's moments: a drop's first kick at full strength, and the first kick of a chorus that doesn't follow a chorus
 *  or a drop, by the song's class. A song without a kit has none (the kick itself moves into the city in the music
 *  pass: docs/DRIVE-WORLD-PLAN.md). `dropStarts`: the reading's drops' start times. */
export function blastMoments(r: Route, dropStarts: number[]): { t: number; strength: number }[] {
  const k = r.hits.kick;
  const first = (at: number): number => {
    const i = k.findIndex(([t]) => t >= at - 0.05);
    return i >= 0 && k[i][0] < at + BLAST_LATE ? i : -1;
  };
  const out = new Map<number, number>();
  r.sections.forEach((sec, n) => {
    const prev = n > 0 ? r.sections[n - 1].fn : null;
    if (sec.fn !== "chorus" || prev === "chorus" || prev === "drop") return;
    const i = first(sec.start);
    if (i >= 0) out.set(i, BLAST_CHORUS[r.cls]);
  });
  for (const d of dropStarts) { const i = first(d); if (i >= 0) out.set(i, BLAST_MAX); }
  return [...out].sort((a, b) => a[0] - b[0]).map(([i, strength]) => ({ t: k[i][0], strength }));
}
