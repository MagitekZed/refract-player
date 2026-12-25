// Sweeps: the big laser motions for a moment, where a change's TIME is a function of its PLACE (Prism's travelling
// family, which the owner signed off there: Collide, Sunrise, Zipper, Diagonal; and its lens family: a sweep through
// the camera). The owner on the laser pass, 2026-11-09: "we still don't really have sweeps across the stage ... big
// motions with movements and lasers turning on and off that cross the stage would be good for moments".
//
// A sweep takes several laser mounts at once for a bar or two around a landing downbeat (a phrase turning over inside
// a chorus, a drop or an instrumental), and each mount plays its steps: beats counted from the landing, negative
// before it. Poses keep the mount where its look put it (`job: "$look"`, filled in by the emitter) unless the sweep is
// about going somewhere; every sweep that moves the fans brings them home. A sweep is punctuation: one a phrase at
// most, counted in the ledger (`sweeps`; a pass through the lens also `lens`), and none in the quiet classes.
import type { Cls, From, ProgArgs, Role } from "./types.ts";

export interface SweepStep { at: number; prog: string; args?: Partial<ProgArgs> }
export interface Sweep {
  id: string;
  /** The mounts that can play it, in the order it reaches them (the sunrise climbs this list). */
  roles: Role[];
  classes: Cls[];
  /** The fewest mounts it reads on. */
  min: number;
  /** Only in a drop (a pass through the lens is rare). */
  dropOnly?: boolean;
  /** Bars before the landing its mounts are taken, and bars after it they are let go. */
  lead: number; tail: number;
  /** One mount's steps: `i` of `n` in the sweep's order; `back` on every other use (the other way round). */
  steps(role: Role, i: number, n: number, back: boolean, cls: Cls): SweepStep[];
  lens?: boolean;
  from: From[];
  note: string;
}

const FLAT = { ring: 0, roll: 0, roll_rate: 0 };
/** How many beats a sweep's travel takes: a bar in the mid class, half a bar above it. */
const span = (cls: Cls) => (cls === "mid" ? 4 : 2);
const FRONT = ["stage-lasers", "bar-lasers", "high-lasers", "deck-lasers", "centre-lasers", "pillar-lasers"];

export const SWEEPS: Sweep[] = [
  {
    id: "cross", roles: ["stage-lasers", "bar-lasers", "deck-lasers", "high-lasers", "house-lasers", "centre-lasers", "pillar-lasers"], classes: ["mid", "fast", "frantic"], min: 1, lead: 1, tail: 1,
    steps(_role, _i, _n, back) {
      const a = back ? 26 : -24, z = back ? -24 : 26;
      // the wind-up on beat 2 of the bar before, the sweep over its last two beats, home through the landing bar
      return [
        { at: -4, prog: "full-fan" },
        { at: -3, prog: "laser-pose", args: { pose: { ...FLAT, job: "$look", fan: a }, beats: 1 } },
        { at: 0, prog: "laser-pose", args: { pose: { ...FLAT, job: "$look", fan: z }, beats: 2 } },
        { at: 4, prog: "restore", args: { beats: 2 } },
      ];
    },
    from: [{ sheet: "prism", looks: ["Crossfire", "motif cross", "motif whip"] }, { sheet: "sandstorm", programmes: ["bar-zip-across"] }],
    note: "the scissor: every fan of a row swings from splayed wide to crossed through its mirror, landing crossed on the downbeat, and swings home through the next bar (the other way round on every other use)",
  },
  {
    id: "wipe", roles: ["bar-lasers", "stage-lasers", "deck-lasers", "house-lasers", "centre-lasers"], classes: ["mid", "fast", "frantic"], min: 1, lead: 1, tail: 2,
    steps(role, _i, _n, back, cls) {
      const t = span(cls), there = back ? "right-left" : "left-right", home = back ? "left-right" : "right-left";
      const width = role === "bar-lasers" ? 2 : 1;
      // the light crosses over the bar before and each head splays as it is reached, the last on the downbeat; a beat
      // later light and fans run home the other way
      return [
        { at: -t, prog: "full-fan" },
        { at: -t, prog: "wipe", args: { order: there, beats: t, width } },
        { at: 0, prog: "laser-pose", args: { pose: { ...FLAT, job: "$look", fan: -22, stagger_across: t, stagger_order: there, stagger_end: true }, beats: 0.5 } },
        { at: 1, prog: "wipe", args: { order: home, beats: t, width } },
        { at: t + 1, prog: "restore", args: { beats: 0.5, pose: { stagger_across: t, stagger_order: home, stagger_end: true } } },
      ];
    },
    from: [{ sheet: "prism", looks: ["Diagonal", "Zipper"] }, { sheet: "sk8er-boi", programmes: ["seq-lr-b2", "seq-rl-b4"] }],
    note: "the light crosses the stage: on every row one head after another is lit from the audience's left to its right and splays open as it is lit, the last on the downbeat; then light and fans run home the other way (from the right on every other use)",
  },
  {
    id: "collide", roles: ["stage-lasers", "bar-lasers", "house-lasers", "high-lasers", "centre-lasers", "pillar-lasers"], classes: ["mid", "fast", "frantic"], min: 2, lead: 1, tail: 2,
    steps(role, _i, _n, back, cls) {
      const s = cls === "frantic" ? 0.25 : 0.5;
      const point = FRONT.includes(role) ? "focus:air-front" : "focus:air-centre";
      return [
        { at: -3, prog: "full-fan" },
        { at: 0, prog: "laser-pose", args: { pose: { ...FLAT, job: point, fan: 0, spread: 10, stagger: s, stagger_order: back ? "inside-out" : "outside-in", stagger_end: true }, beats: 1.5 } },
        { at: 4, prog: "restore", args: { beats: 1.5, pose: { stagger: s, stagger_order: back ? "outside-in" : "inside-out" } } },
      ];
    },
    from: [{ sheet: "prism", looks: ["Collide", "Converge", "Vault"] }, { sheet: "becoming-insane", programmes: ["converge-centre"] }],
    note: "two fronts meeting: the fans of every row gather on one point in the air, a pair at a time from the edges in, the last landing on the downbeat; a bar later they let go from the middle out (from the middle in, and out from the edges, on every other use)",
  },
  {
    id: "sunrise", roles: ["bar-lasers", "deck-lasers", "pillar-lasers", "rear-lasers", "centre-lasers", "stage-lasers", "high-lasers", "house-lasers"], classes: ["mid", "fast", "frantic"], min: 3, lead: 1, tail: 0,
    steps(_role, i, n, back, cls) {
      const t = cls === "mid" ? 4 : 3, step = t / n, k = back ? n - 1 - i : i, q = (x: number) => Math.round(x * 4) / 4;
      const out: SweepStep[] = [];
      // every mount drops to its middle beams, then fills in turn from the floor up (from the roof down on every other use)
      if (k > 0) out.push({ at: -t, prog: "beam-fill", args: { beats: 64, order: "inside-out" } });
      out.push({ at: q(-t + k * step), prog: "beam-fill", args: { beats: Math.max(0.5, q(Math.min(step * 1.5, t - k * step))), order: "inside-out" } });
      return out;
    },
    from: [{ sheet: "prism", looks: ["Sunrise", "TowerFall"] }, { sheet: "children", programmes: ["dawn-fill", "lattice-in"] }],
    note: "a wipe up the whole rig: every lit mount drops to its middle beams and fills back in, mount after mount from the floor to the roof, the last full on the downbeat (from the roof down on every other use)",
  },
  {
    id: "roll", roles: ["house-lasers", "rear-lasers"], classes: ["mid", "fast", "frantic"], min: 1, lead: 1, tail: 2,
    steps(role, _i, _n, back, cls) {
      const s = cls === "mid" ? 1 : 0.5;
      const to = back ? "floor" : "over-crowd";
      return [
        { at: -4, prog: "full-fan" },
        { at: 0, prog: "laser-pose", args: { pose: { ...FLAT, job: to, fan: 0, stagger: s, stagger_end: true }, beats: 1 } },
        { at: 4, prog: "restore", args: { beats: 1, pose: { stagger: s, stagger_order: "inside-out" } } },
      ];
    },
    from: [{ sheet: "prism", looks: ["Flyover", "TrussRain"] }, { sheet: "children", programmes: ["zip-crowd", "zip-stage"] }],
    note: "a wave down the room: the ceiling's fans swing out over the heads truss by truss from the stage to the back, the last landing on the downbeat, and roll home from the back a bar later (down onto the crowd on every other use)",
  },
  {
    id: "scan", roles: ["stage-lasers", "bar-lasers", "deck-lasers", "centre-lasers"], classes: ["fast", "frantic"], min: 1, dropOnly: true, lens: true, lead: 1, tail: 2,
    steps(_role, _i, _n, back) {
      return [
        { at: -2, prog: "full-fan" },
        { at: 0, prog: "laser-pose", args: { pose: { ...FLAT, job: "blinder", fan: 0, spread: 16 }, beats: 2 } },
        { at: 2, prog: "laser-pose", args: { pose: { ...FLAT, job: "over-crowd", fan: back ? 16 : -16, spread: 30 }, beats: 1 } },
        { at: 6, prog: "restore", args: { beats: 2 } },
      ];
    },
    from: [{ sheet: "prism", looks: ["CrowdScan", "Scan", "FloorScan"] }, { sheet: "sandstorm", programmes: ["lens-sweep", "bar-stare"] }, { sheet: "becoming-insane", programmes: ["lens-sweep"] }],
    note: "a pass through the lens: the fans rise off the crowd into the camera, bore in on the downbeat, and sweep on past it out over the heads; a drop's, and rare",
  },
  {
    id: "zip", roles: ["bar-lasers", "stage-lasers", "house-lasers", "deck-lasers", "centre-lasers"], classes: ["mid", "fast", "frantic"], min: 1, lead: 2, tail: 1,
    steps(_role, _i, _n, back, cls) {
      const s = cls === "frantic" ? 0.25 : 0.5;
      // the criss-cross set a bar and a half before; it inverts a head at a time across the stage, the last on the downbeat
      return [
        { at: -8, prog: "full-fan" },
        { at: -6, prog: "laser-pose", args: { pose: { ...FLAT, job: "$look", fan: 16, profile: "zig" }, beats: 1 } },
        { at: 0, prog: "laser-pose", args: { pose: { ...FLAT, job: "$look", fan: 16, profile: "weave", stagger: s, stagger_order: back ? "right-left" : "left-right", stagger_end: true }, beats: 1 } },
        { at: 4, prog: "restore", args: { beats: 2 } },
      ];
    },
    from: [{ sheet: "prism", looks: ["Zipper", "Zigzag"] }, { sheet: "children", programmes: ["zip-crowd", "zip-stage"] }, { sheet: "sandstorm", programmes: ["bar-zip-across"] }],
    note: "the zipper: a row's fans stand in a criss-cross, and it inverts one head at a time from the audience's left to its right, the last flipping on the downbeat (from the right on every other use)",
  },
  {
    id: "diagonal", roles: ["bar-lasers", "deck-lasers", "pillar-lasers", "centre-lasers", "stage-lasers", "high-lasers"], classes: ["mid", "fast", "frantic"], min: 2, lead: 2, tail: 2,
    steps(_role, i, n, back, cls) {
      const s = cls === "frantic" ? 0.25 : 0.5;
      // each row's fans lean in, one head at a time across the stage; the floor's row lands first and each row above a
      // beat later, the roof's on the downbeat: a slanted front (from the roof down and the other side on the way back)
      const k = back ? n - 1 - i : i;
      return [
        { at: -8, prog: "full-fan" },
        { at: -(n - 1 - k), prog: "laser-pose", args: { pose: { ...FLAT, job: "$look", fan: 24, stagger: s, stagger_order: back ? "right-left" : "left-right", stagger_end: true }, beats: 1 } },
        { at: 4, prog: "restore", args: { beats: 1, pose: { stagger: s, stagger_order: back ? "left-right" : "right-left" } } },
      ];
    },
    from: [{ sheet: "prism", looks: ["Diagonal", "Sunrise"] }, { sheet: "sandstorm", programmes: ["bar-zip-across", "lift-sky"] }],
    note: "corner to corner: the fans lean in one head at a time across the stage, the floor's row first and each row above it a beat behind, so the front crosses on a slant; a bar later they come home from the other side",
  },
  {
    id: "storm", roles: ["stage-lasers", "bar-lasers", "house-lasers", "deck-lasers", "high-lasers", "centre-lasers", "pillar-lasers"], classes: ["mid", "fast", "frantic"], min: 2, lead: 1, tail: 1,
    steps(role, _i, _n, back) {
      const point = role === "deck-lasers" ? "$look" : FRONT.includes(role) ? "focus:air-front" : "focus:air-centre";
      const seeds = back ? [6, 5] : [1, 2];
      // two scatters over the bar before, every fan gliding to each together (a beat and more of travel: the owner
      // found the first cut's half-beat snaps too fast); one point on the downbeat
      return [
        { at: -4, prog: "full-fan" },
        { at: -3, prog: "laser-pose", args: { pose: { ...FLAT, job: "$look", fan: 22, profile: "scatter", seed: seeds[0] }, beats: 1 } },
        { at: -1.5, prog: "laser-pose", args: { pose: { ...FLAT, job: "$look", fan: 22, profile: "scatter", seed: seeds[1] }, beats: 1.25 } },
        { at: 0, prog: "laser-pose", args: { pose: { ...FLAT, job: point, fan: 0, spread: 10, ...(back && point !== "$look" ? { twin: 5 } : {}) }, beats: 1.25 } },
        { at: 4, prog: "restore", args: { beats: 2 } },
      ];
    },
    from: [{ sheet: "prism", looks: ["Storm", "Ballyhoo"] }, { sheet: "becoming-insane", programmes: ["converge-centre"] }],
    note: "frozen chaos resolving: every fan glides to a scatter, then to another, over the bar before, then all of it gathers on one point on the downbeat (on two mirrored points on every other use)",
  },
];

export const SWEEP_BY_ID: Record<string, Sweep> = Object.fromEntries(SWEEPS.map((s) => [s.id, s]));
/** The passages a sweep may punctuate (the verses keep to one small motion at a time). */
export const SWEEP_FNS = ["chorus", "drop", "instrumental"];
