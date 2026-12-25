// The night drive's game (docs/DRIVE-GAME-PLAN.md): what its parts share. The plan (game-plan.ts) turns a song into a
// list of cars, each met by the player's car exactly on something heard; the run (game.ts) steers, and says
// what was hit; the page (main.ts, city.ts) draws them. All of it in the song's time (s) and the road's metres.
import { sAt, upper, type Route } from "./route.ts";
import { TRAFFIC } from "./models.ts";
import type { Level } from "./game-level.ts";
import type { Works } from "./game-works.ts";

export type TrafficKind = (typeof TRAFFIC)[number];

export { LEVELS, isLevel, type Level } from "./game-level.ts";

/** The four lanes, 0 the leftmost: all alike, all their cars going the player's way, slower. (They came the other way at
 *  first; the owner, 2026-12-23: "we could just be going that much faster than the cars that are going in the same
 *  direction".) */
export const LANES = 4;
export const LANE_W = 3.5;
/** A lane's middle, right of the road's middle (m). */
export const laneLat = (lane: number): number => (lane - (LANES - 1) / 2) * LANE_W;
/** The lane the player starts in: the drive's own (route.ts CAR_LANE). */
export const START_LANE = 2;

/** The traffic's own speed, one for all, so none runs through another: SLOW_V and a SLOW_SHARE of the player's, 7 m/s in the
 *  stillest songs to 12 in the most frantic (26 to 42 km/h). (A third of the player's speed, tried first, left the cars
 *  beside them too long in fast songs: a careful simulated driver got through a quarter of the library's songs on Hard
 *  unhit, where nine in ten had gone against the traffic.) */
export const SLOW_V = 5, SLOW_SHARE = 0.1;
export const trafficV = (v: number): number => SLOW_V + SLOW_SHARE * v;
/** How far the player has come up on the traffic by the time `t` (m), and how fast they do at the speed `v` (m/s). */
export const gainAt = (r: Route, t: number): number => (1 - SLOW_SHARE) * sAt(r, t) - SLOW_V * t;
export const gainV = (v: number): number => v - trafficV(v);
/** The player's car, and each kind of the traffic's (m, off the models): width, length. */
export const HERO_SIZE: readonly [number, number] = [2.15, 4.86];
export const KIND_SIZE: Record<TrafficKind, readonly [number, number]> = {
  hatch: [1.92, 3.99], sedan: [1.96, 4.69], coupe: [2.0, 4.49], suv: [2.12, 4.93], pickup: [2.2, 5.52], van: [2.16, 5.02], truck: [2.76, 7.2],
};
/** How far two cars' sides may overlap and still count as a miss (m): a brush is no crash. */
export const FORGIVE = 0.25;

/** One lane's change (s), and the least a driver rests before the next (the solver's, not a limit on the player). */
export const LANE_CHANGE = 0.18;
export const LANE_REST = 0.07;

/** A car changing lanes ahead of the player (Expert): from the lane `from`, over SLIDE seconds from `t` on, which is
 *  something heard; its indicator from `blink` on. It is over, and in `GameCar.lane`, well before the player is there. */
export interface Slide { from: number; t: number; blink: number }
export const SLIDE = 0.5;

/** One of the traffic's cars. */
export interface GameCar {
  id: number;
  /** the player's nose reaches its tail (s): exactly on the hit it is for */
  t: number;
  /** its nose leaves the player's tail (s): from `t` to here it is beside the player, or in them */
  gone: number;
  lane: number;
  kind: TrafficKind;
  /** `dodge`: it comes down the lane the way through is leaving; `block`: it shuts another lane at the same moment;
   *  `extra`: it goes by on a hit of its own and forces nothing */
  role: "dodge" | "block" | "extra";
  /** a block that shuts no lane at a dodge, but the next dodge's gap until just before it (a `Gate`) */
  holds?: true;
  /** it speeds up beside the player, and so is beside them for longer: how far it has got ahead of the traffic by `gone` (m) */
  rush?: number;
  /** it comes over from another lane on the way: `lane` is the one the player finds it in */
  slide?: Slide;
  /** the thickness (0..1) from which it is on the road: 0 for every dodge and block, over 0 for the extras, so a dial
   *  thins them without a new plan */
  thin: number;
  /** its brake lights come on (s): one bar before `t` */
  lit: number;
  /** what is heard as it passes: "kick", "snare", "voice", "kick+cymbals", ... */
  src: string;
  /** it is met just past roadworks in its lane, which it would be seen to drive through on the way: it is not drawn before this (s) */
  out?: number;
}
/** What shuts a lane for a while: a car, or roadworks. */
export type Shuts = Pick<GameCar, "t" | "gone" | "lane">;

/** A step of the way through: in this lane from `t` on. `via`: on the way to a gap two lanes over, the first of the two
 *  changes, which no car of its own asks for. */
export interface Way { t: number; lane: number; via?: true }

/** A gap that opens on the beat (Expert): at the dodge of `t` the lane `lane` is the only one open, and the car that held it
 *  is gone at `open` (s), so there is no going there early. */
export interface Gate { t: number; lane: number; open: number }
/** A fork with a dead end (Expert): at the dodge of `t` two lanes are open, and the one of them, `lane`, is shut at `till`, by
 *  cars lit since `lit` (s), and the lane beside it with it: the way out is back over two lanes, and quickly. */
export interface Fork { t: number; lane: number; till: number; lit: number }

/** A slalom: across the road from the edge lane `from` in three quick steps, each at a row of cars (`ts`), the way `way` says;
 *  whose notes they are on; and when the first row's lights come on (s: the others' as much later as they are). */
export interface Slalom { ts: number[]; from: number; way: -1 | 1; src: string; lit: number }

/** A weave: a slalom that goes on, a lane at each row of cars (`ts`), back and forth: `lanes` is the one each step goes to. Driven
 *  whole it is worth star power (game-score.ts). */
export interface Weave { ts: number[]; lanes: number[]; from: number; src: string; lit: number }

/** How long star power lasts (s). */
export const STAR_S = 10;

/** A lane change: the press (s) and the lane it goes to, always one over. */
export interface Move { t: number; to: number }

export interface GamePlan {
  slug: string; seed: number; level: Level;
  /** every car, by `t` */
  cars: GameCar[];
  /** the way through the traffic was laid round: from `t` on, the lane (the first entry before the song) */
  way: Way[];
  /** Expert's gaps that open on the beat, and its forks: those the check left as they were laid */
  gates: Gate[]; forks: Fork[];
  /** the roadworks: an outer lane shut for as long as a note is held */
  works: Works[];
  /** the slaloms: three rows one after another across the road */
  slaloms: Slalom[];
  /** the weaves, longer and rarer */
  weaves: Weave[];
  /** the first moment a car may pass, and the last sound (s) */
  start: number; end: number;
  /** how hard it is, 1..10 (one decimal), over all songs and levels alike */
  stars: number;
  /** cars taken out again to keep every way fair (game-plan.ts), and how many hits got no car for want of room */
  removed: number; missed: number;
}

/** Whether a car is on the road at this thickness. */
export const onRoad = (c: GameCar, thick: number): boolean => c.thin <= thick + 1e-9;

/** How far over a car is at `t`, from 0 in the lane it comes from to 1 in its own: eased at both ends. */
export function slid(c: GameCar, t: number): number {
  if (!c.slide) return 1;
  const u = Math.max(0, Math.min(1, (t - c.slide.t) / SLIDE));
  return u * u * (3 - 2 * u);
}
/** Where a car's middle is across the road at `t` (m, right of the road's middle). */
export const carLat = (c: GameCar, t: number): number => (c.slide ? laneLat(c.slide.from) + (laneLat(c.lane) - laneLat(c.slide.from)) * slid(c, t) : laneLat(c.lane));

/** Whether a lane changer's indicator is on at `t`: for the first half of every beat; where the grid has a hole, or is over,
 *  at the song's usual pulse (in Rooster 32 s pass without a beat: cut in two, the light was on for 16 of them). */
export function indicatorOn(beats: ArrayLike<number>, pulse: number, t: number): boolean {
  const k = upper(beats, t) - 1;
  if (k < 0 || k + 1 >= beats.length) return (((t - (beats[Math.max(0, k)] ?? 0)) / pulse) % 1 + 1) % 1 < 0.5;
  const gap = beats[k + 1] - beats[k];
  return ((t - beats[k]) / (gap / Math.max(1, Math.round(gap / pulse)))) % 1 < 0.5;
}

/** Where a car's middle is along the road at time `t` (m; the same measure as route.ts's `sAt`): its tail at the player's
 *  nose at `c.t`. */
export function carS(r: Route, c: GameCar, t: number): number {
  const s = sAt(r, t) + (HERO_SIZE[1] + KIND_SIZE[c.kind][1]) / 2 + gainAt(r, c.t) - gainAt(r, t);
  if (!c.rush || t <= c.t) return s;
  const u = Math.min(1, (t - c.t) / (c.gone - c.t));
  return s + c.rush * u * u * (3 - 2 * u);
}
