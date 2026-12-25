// Step cycles: a laser mount stepping through three to six distinct poses on the drummer's kicks (Prism's looks were
// cycles like these, "ClusterBloom: wide spray, narrow, a spinning pyramid, wide, a fat twin pair, fine spray", and the
// owner found Prism's variety better: 2026-11-09). Each pose is the laser's own parameters (a spread, a beam count, a
// cone, a lean, a place); a cycle always moves on to a new picture, never back and forth (Becoming Insane's fourth
// watch: waving reads as bobbing), and when its turn ends the mount returns to its look's own formation (`restore`).
// The class sets how often it steps (every kick in the frantic class, every bar in the mid, every two in the slow) and
// a cycle only runs where the class allows it.
import type { Cls, From, Role } from "./types.ts";

export interface Cycle {
  id: string;
  roles: Role[];
  classes: Cls[];
  poses: Record<string, unknown>[];
  from: From[];
  note: string;
  /** The slowest a cycle that changes place may step (beats between steps, beats of glide): a fan thrown across the
   *  room needs the time its heads take to get there. */
  pace?: { gap: number; glide: number };
}

const FAN = { ring: 0, roll: 0, roll_rate: 0, mask: "all" };

export const CYCLES: Cycle[] = [
  {
    id: "bloom", roles: ["stage-lasers", "high-lasers", "centre-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [{ ...FAN, spread: 44, beams: 16 }, { ...FAN, spread: 14, beams: 8 }, { ring: 8, beams: 12, roll: 0, roll_rate: 0, mask: "all" }, { ...FAN, spread: 52, beams: 16 }, { ...FAN, spread: 4, beams: 2 }, { ...FAN, spread: 26, beams: 12, mask: "odd" }],
    from: [{ sheet: "prism", looks: ["ClusterBloom"] }, { sheet: "sk8er-boi", programmes: ["ring-spin", "flat-fan"] }],
    note: "a wide spray, a narrow one, a cone, the widest, a fat pair, a fine spray of every other beam",
  },
  {
    id: "spokes", roles: ["stage-lasers", "house-lasers", "centre-lasers", "pillar-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [{ ring: 0, roll: 0, roll_rate: 0, spread: 58, beams: 12, mask: "outer" }, { mask: { pattern: "set", at: [0, 1] } }, { mask: { pattern: "set", at: [0, 0.5, 1] } }, { mask: { pattern: "set", at: [0, 0.25, 0.5, 0.75, 1] } }, { mask: "all" }],
    from: [{ sheet: "prism", looks: ["Spokes"] }, { sheet: "sk8er-boi", programmes: ["flat-fan"] }],
    note: "a wide star opening spoke by spoke: the outer pair, then the inner pair with it, six spokes, ten, all (which beams are lit, nothing moving)",
  },
  {
    id: "beacon", roles: ["stage-lasers", "high-lasers", "centre-lasers", "pillar-lasers"], classes: ["slow", "mid", "fast", "frantic"],
    poses: [{ ring: 0, roll_rate: 0, mask: "all", spread: 6, beams: 2, roll: 0 }, { roll: 60 }, { roll: 120 }, { roll: 180 }],
    from: [{ sheet: "prism", looks: ["ClusterBeacon", "CornerBeacon"] }],
    note: "a lighthouse: a fat pair turning a step at a time, one way",
  },
  {
    id: "arc", roles: ["stage-lasers", "centre-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [{ job: "over-crowd", fan: 0 }, { job: "sky", fan: 10 }, { job: "focus:air-back", fan: 0 }, { job: "over-crowd", fan: -20 }],
    from: [{ sheet: "prism", looks: ["ClusterArc"] }, { sheet: "sandstorm", programmes: ["lift-sky", "back-over"] }],
    note: "searchlight arcs: over the crowd, up to the sky, gathered at the back of the house, splayed over the heads",
    pace: { gap: 4, glide: 2 },
  },
  {
    id: "drill", roles: ["stage-lasers", "high-lasers", "centre-lasers"], classes: ["fast", "frantic"],
    poses: [{ ring: 6, beams: 12, roll_rate: 45, mask: "all" }, { ring: 10, roll_rate: 45 }, { ring: 14, roll_rate: 90 }, { ring: 0, roll: 0, roll_rate: 0, spread: 30, beams: 12 }],
    from: [{ sheet: "prism", looks: ["TowerDrill"] }, { sheet: "becoming-insane", programmes: ["tunnel", "cones-in"] }],
    note: "spinning cones widening and speeding, then a flat fan: four bars at most",
  },
  {
    id: "rake", roles: ["house-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [{ ...FAN, job: "at-stage", fan: 0, spread: 12 }, { ...FAN, job: "at-stage", fan: 0, spread: 30 }, { ...FAN, job: "over-crowd", fan: 0, spread: 30 }, { ...FAN, job: "floor", fan: 0, spread: 20 }],
    from: [{ sheet: "prism", looks: ["TrussVee", "FloorRake"] }, { sheet: "children", programmes: ["zip-crowd", "zip-stage"] }],
    note: "the ceiling's fans narrow at the stage, open, swing out over the heads, rake down onto the crowd",
    pace: { gap: 2, glide: 1 },
  },
  {
    id: "rain", roles: ["house-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [{ ...FAN, job: "floor", spread: 8, beams: 15 }, { ...FAN, job: "floor", spread: 20, beams: 15 }, { ...FAN, job: "floor", spread: 36, beams: 15 }, { ...FAN, job: "at-stage", spread: 24, beams: 15 }],
    from: [{ sheet: "prism", looks: ["TrussRain", "Icicle", "Rain"] }],
    note: "rain from the trusses: a narrow fall widening onto the crowd, then thrown at the stage",
    pace: { gap: 2, glide: 1 },
  },
  {
    id: "colonnade", roles: ["deck-lasers"], classes: ["slow", "mid", "fast", "frantic"],
    poses: [{ ...FAN, beams: 3 }, { ...FAN, beams: 7, mask: "odd" }, { ...FAN, beams: 7 }, { ...FAN, beams: 9 }],
    from: [{ sheet: "prism", looks: ["Colonnade", "HotComb"] }, { sheet: "losing-my-religion", programmes: ["deck-pillars", "deck-fill"] }],
    note: "the deck's pillars thickening into fans, beam by beam: one small motion at a time",
  },
  {
    id: "open", roles: ["deck-lasers", "bar-lasers", "pillar-lasers"], classes: ["slow", "mid", "fast", "frantic"],
    poses: [{ ring: 0, roll: 0, roll_rate: 0, spread: 16 }, { spread: 28 }, { spread: 40 }, { spread: 52 }],
    from: [{ sheet: "prism", looks: ["Fan"] }, { sheet: "losing-my-religion", programmes: ["deck-open"] }],
    note: "a fan opening a step at a time, one way (Prism's breathing fan without the breath back, which the owner called a lame go-to)",
  },
  {
    id: "zip-places", roles: ["bar-lasers"], classes: ["fast", "frantic"],
    poses: [{ job: "sky", fan: 20, stagger: 0.25, stagger_order: "inside-out" }, { job: "cross-room", fan: 0, stagger: 0.25, stagger_order: "outside-in" }, { job: "over-crowd", fan: 16, stagger: 0.25, stagger_order: "inside-out" }],
    from: [{ sheet: "sandstorm", programmes: ["bar-zip-sky", "bar-zip-across", "bar-zip-crowd"] }, { sheet: "prism", looks: ["Zipper"] }],
    note: "the bar's heads flying up, across and out one after another: always onward",
    pace: { gap: 4, glide: 2 },
  },
  {
    id: "vault", roles: ["side-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [{ ...FAN, job: "over-crowd", spread: 30 }, { ...FAN, job: "cross-room", spread: 30 }, { ...FAN, job: "focus:air-centre", spread: 10 }],
    from: [{ sheet: "prism", looks: ["Vault", "Canopy"] }, { sheet: "children", looks: ["strings"] }],
    note: "the side walls' canopy, then a ceiling across the room, then every fan meeting at one high point",
    pace: { gap: 4, glide: 2 },
  },
  {
    id: "rays", roles: ["high-lasers"], classes: ["slow", "mid", "fast", "frantic"],
    poses: [{ ...FAN, job: "sky", spread: 10, beams: 12 }, { ...FAN, job: "sky", spread: 30, beams: 12 }, { ...FAN, job: "sky", spread: 50, beams: 12, mask: "odd" }, { ...FAN, job: "over-crowd", spread: 30, beams: 12 }],
    from: [{ sheet: "prism", looks: ["MidGlow"] }, { sheet: "losing-my-religion", looks: ["strings"] }],
    note: "rays over the wall: a narrow shaft, opening, every other beam wide, laid over the house",
  },
];

// the rig's row patterns as cycles (rig/README.md, "Row patterns and beam sets"): the fans of a row leaning by a
// pattern along it, in the place the look put them (`job: "$look"`, filled in by the emitter)
CYCLES.push(
  {
    id: "comb", roles: ["stage-lasers", "bar-lasers", "house-lasers", "deck-lasers", "centre-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [{ ...FAN, job: "$look", fan: 14, profile: "zig" }, { ...FAN, job: "$look", fan: 14, profile: "weave" }, { ...FAN, job: "$look", fan: 22, profile: "zig" }, { ...FAN, job: "$look", fan: 22, profile: "weave" }],
    from: [{ sheet: "prism", looks: ["FloorWeave", "Zigzag", "Crossfire"] }, { sheet: "sandstorm", programmes: ["bar-zip-across"] }],
    note: "a criss-cross along the row, every fan flipping through its neighbour on the step, then wider",
  },
  {
    id: "serpent", roles: ["bar-lasers", "house-lasers", "side-lasers", "stage-lasers", "centre-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [0, 0.25, 0.5, 0.75].map((phase) => ({ ...FAN, job: "$look", fan: 16, profile: "wave", cycles: 1, phase })),
    from: [{ sheet: "prism", looks: ["Serpent", "Chevron"] }, { sheet: "becoming-insane", programmes: ["scan-wave"] }],
    note: "a wave of leans along the row, a quarter of its length on at every step: a serpent travelling, always onward",
  },
  {
    id: "knots", roles: ["stage-lasers", "bar-lasers", "house-lasers", "high-lasers", "centre-lasers", "pillar-lasers"], classes: ["mid", "fast", "frantic"],
    poses: [{ ...FAN, job: "focus:air-front", fan: 0, spread: 12, twin: 7 }, { ...FAN, job: "focus:air-front", fan: 0, spread: 12, twin: 3.5 }, { ...FAN, job: "focus:air-front", fan: 0, spread: 8, twin: 0 }],
    from: [{ sheet: "prism", looks: ["TwinFountain", "TwinRain", "Converge"] }, { sheet: "becoming-insane", programmes: ["converge-centre"] }],
    note: "two mirrored knots of beams, one each side of the stage, drawing together into one",
    pace: { gap: 4, glide: 2 },
  },
);

export const CYCLE_BY_ID: Record<string, Cycle> = Object.fromEntries(CYCLES.map((c) => [c.id, c]));
/** How often a cycle steps, in beats at least, and how long each step glides, by class. */
export const STEP: Record<Cls, { gap: number; glide: number }> = { still: { gap: 16, glide: 4 }, slow: { gap: 8, glide: 2 }, mid: { gap: 4, glide: 1 }, fast: { gap: 2, glide: 0.5 }, frantic: { gap: 1, glide: 0.5 } };
/** How a cycle steps at a class: the class's step, no faster than the cycle's own pace. */
export function paceOf(c: Cycle, cls: Cls): { gap: number; glide: number } {
  return { gap: Math.max(STEP[cls].gap, c.pace?.gap ?? 0), glide: Math.max(STEP[cls].glide, c.pace?.glide ?? 0) };
}
