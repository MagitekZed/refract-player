// The song's laser motif: one short phrase of poses (three or four steps on the kicks) that opens every chorus and
// every drop, so the big moments of a song share a figure the way Prism's shows did (its per-song motifs: converge,
// cross, canopy, burst, riseSplay, whip, iris, pulseTrain, tide; the owner found Prism's variety better, 2026-11-09).
// The seed picks the song's motif; each return grows it (one mount the first time, two the next, every mount that can
// play it after; a drop starts at two) and every other return plays it backwards, so it is recognised and never the
// same twice. The event gestures beside it answer the music where it changes inside a passage: a mount gathers to a
// point on a drum fill and pops open on the downbeat after it, and blooms open where a part comes in and stays.
import type { Cls, From, Role } from "./types.ts";

export interface Motif {
  id: string;
  /** The mounts that can play it, in the order it reaches them as it grows. */
  roles: Role[];
  /** Complete poses (each sets every parameter the motif moves), so the phrase reads the same backwards. */
  poses: Record<string, unknown>[];
  /** The slowest it may step (a place change needs its travel), as in cycles.ts. */
  pace?: { gap: number; glide: number };
  from: From[];
  note: string;
}

const FLAT = { ring: 0, roll: 0, roll_rate: 0, mask: "all" };

export const MOTIFS: Motif[] = [
  {
    id: "converge", roles: ["stage-lasers", "high-lasers", "house-lasers", "side-lasers", "deck-lasers", "centre-lasers", "pillar-lasers"],
    poses: [{ ...FLAT, spread: 48, beams: 12 }, { ...FLAT, spread: 26, beams: 8 }, { ...FLAT, spread: 8, beams: 4 }],
    from: [{ sheet: "prism", looks: ["motif converge"] }, { sheet: "becoming-insane", programmes: ["converge-centre"] }],
    note: "the fans closing in three steps to a fat beam (backwards: a beam opening into a fan)",
  },
  {
    id: "burst", roles: ["stage-lasers", "high-lasers", "house-lasers", "deck-lasers", "bar-lasers", "centre-lasers", "pillar-lasers"],
    poses: [{ ...FLAT, spread: 4, beams: 2 }, { ...FLAT, spread: 28, beams: 8 }, { ...FLAT, spread: 56, beams: 16 }],
    from: [{ sheet: "prism", looks: ["motif burst"] }, { sheet: "sandstorm", programmes: ["riff-snap"] }],
    note: "a pair of beams bursting into the widest fan (backwards: the fan collapsing to a pair)",
  },
  {
    id: "iris", roles: ["stage-lasers", "high-lasers", "centre-lasers"],
    poses: [{ ring: 14, beams: 12, roll: 0, roll_rate: 0, mask: "all" }, { ring: 8, beams: 12, roll: 0, roll_rate: 0, mask: "all" }, { ring: 3, beams: 12, roll: 0, roll_rate: 0, mask: "all" }],
    from: [{ sheet: "prism", looks: ["motif iris"] }, { sheet: "becoming-insane", programmes: ["cones-in"] }],
    note: "a cone of beams closing like an iris (backwards: opening)",
  },
  {
    id: "whip", roles: ["stage-lasers", "high-lasers", "deck-lasers", "centre-lasers"],
    poses: [{ ...FLAT, spread: 30, beams: 12, roll: 0 }, { ...FLAT, spread: 30, beams: 12, roll: 45 }, { ...FLAT, spread: 30, beams: 12, roll: 90 }],
    from: [{ sheet: "prism", looks: ["motif whip"] }, { sheet: "sk8er-boi", programmes: ["flat-fan"] }],
    note: "a flat fan whipped round a quarter in two steps (backwards: back up from upright)",
  },
  {
    id: "tide", roles: ["deck-lasers", "house-lasers", "side-lasers", "stage-lasers"],
    poses: [{ ...FLAT, spread: 18, beams: 5 }, { ...FLAT, spread: 30, beams: 9 }, { ...FLAT, spread: 44, beams: 13 }, { ...FLAT, spread: 56, beams: 15 }],
    from: [{ sheet: "prism", looks: ["motif tide"] }, { sheet: "losing-my-religion", programmes: ["deck-open", "deck-fill"] }],
    note: "a tide coming in: the fan wider and fuller at each step (backwards: going out)",
  },
  {
    id: "pulse-train", roles: ["stage-lasers", "house-lasers", "high-lasers", "deck-lasers", "side-lasers", "bar-lasers", "centre-lasers", "pillar-lasers"],
    poses: [{ mask: "odd" }, { mask: "even" }, { mask: "odd" }, { mask: "all" }],
    from: [{ sheet: "prism", looks: ["motif pulseTrain"] }, { sheet: "becoming-insane", programmes: ["mask-all"] }],
    note: "every other beam, the others, every other again, all of them: a train of beams on the kicks",
  },
  {
    id: "rise-splay", roles: ["stage-lasers", "high-lasers", "bar-lasers", "centre-lasers"],
    poses: [{ ...FLAT, job: "over-crowd", fan: 0, spread: 12 }, { ...FLAT, job: "sky", fan: 14, spread: 28 }, { ...FLAT, job: "sky", fan: 28, spread: 48 }],
    pace: { gap: 4, glide: 2 },
    from: [{ sheet: "prism", looks: ["motif riseSplay"] }, { sheet: "sandstorm", programmes: ["lift-sky"] }, { sheet: "children", programmes: ["lift-back"] }],
    note: "the fans rising off the crowd into the sky and splaying open (backwards: folding down onto the crowd)",
  },
  {
    id: "canopy", roles: ["stage-lasers", "high-lasers"],
    poses: [{ ...FLAT, job: "sky", fan: 10, spread: 16 }, { ...FLAT, job: "sky", fan: 20, spread: 32 }, { ...FLAT, job: "over-crowd", fan: 0, spread: 44 }],
    pace: { gap: 4, glide: 2 },
    from: [{ sheet: "prism", looks: ["motif canopy"] }, { sheet: "children", looks: ["strings"] }],
    note: "shafts in the sky opening and coming down as a canopy over the crowd (backwards: lifting away)",
  },
];

export const MOTIF_BY_ID: Record<string, Motif> = Object.fromEntries(MOTIFS.map((m) => [m.id, m]));

/** The event gestures: a mount gathering to a point on a fill and popping open on the downbeat after it; a mount
 *  blooming open where a part comes in. Poses carry no mask, so a stepping beam keeps stepping through them. */
export const GATHER = { ring: 0, roll: 0, roll_rate: 0, spread: 4, beams: 4 };
export const POP = { ring: 0, roll: 0, roll_rate: 0, spread: 56, beams: 16 };
export const BLOOM_FROM = { ring: 0, roll: 0, roll_rate: 0, spread: 8 };
export const BLOOM_TO = { ring: 0, roll: 0, roll_rate: 0, spread: 44 };
/** The classes the motif and the event gestures play in (the quiet classes keep their lasers to one change a phrase). */
export const MOTIF_CLASSES: Cls[] = ["mid", "fast", "frantic"];
