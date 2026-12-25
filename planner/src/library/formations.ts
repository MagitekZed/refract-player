// Laser formations: what a laser role's beams draw while a look holds (the vocabulary's section 3.5). A look names
// the kinds a role may wear; the seed picks a kind and one of its variants per song and look, so a chorus keeps its
// formation every time it returns and another song's chorus may wear another. Every variant is a set of the rig's
// laser parameters as one of the six sheets wrote it (the provenance), and every formation resets what it does not
// set (no cone, roll or ripple left over from the look before).
import type { FormationKind, From, Role, JobName } from "./types.ts";

export interface Formation {
  kind: FormationKind;
  /** the laser roles it suits */
  roles: Role[];
  /** a job the formation itself needs (a horizon lies across the stage), over the look's */
  job?: JobName;
  variants: Record<string, unknown>[];
  from: From[];
  note: string;
}

/** What every laser look entry starts from: a flat fan, level, no spin, no ripple, every beam lit. */
export const LASER_RESET: Record<string, unknown> = { ring: 0, roll: 0, roll_rate: 0, ripple: null, blade: 0, mask: "all", colour_rate: 0 };

export const FORMATIONS: Record<FormationKind, Formation> = {
  fan: {
    kind: "fan", roles: ["stage-lasers", "house-lasers", "high-lasers", "deck-lasers", "rear-lasers", "side-lasers", "centre-lasers", "pillar-lasers"],
    variants: [{ spread: 30, beams: 12 }, { spread: 36, beams: 9 }, { spread: 24, beams: 12, colour_rate: 1 }, { spread: 32, beams: 12, colour_rate: 2 }],
    from: [{ sheet: "sk8er-boi", looks: ["chorus", "verse"] }, { sheet: "becoming-insane", looks: ["drop", "groove"] }, { sheet: "sandstorm", looks: ["intro", "drop"] }],
    note: "a wide flat fan, the staple; some variants run the palette along the beams",
  },
  "fan-odd": {
    kind: "fan-odd", roles: ["high-lasers", "stage-lasers", "house-lasers", "centre-lasers"],
    variants: [{ spread: 30, beams: 12, mask: "odd" }, { spread: 36, beams: 10, mask: "odd" }],
    from: [{ sheet: "sk8er-boi", looks: ["chorus"] }, { sheet: "becoming-insane", looks: ["groove", "drop"] }],
    note: "every other beam: a sparser fan that leaves the air between its lines",
  },
  keyboard: {
    kind: "keyboard", roles: ["stage-lasers", "high-lasers", "centre-lasers"],
    variants: [{ fan: -20, spread: 10, beams: 12 }, { fan: -20, spread: 10, beams: 7 }, { fan: -20, spread: 16, beams: 12 }],
    from: [{ sheet: "someone-like-you", looks: ["chorus"] }, { sheet: "losing-my-religion", looks: ["chorus", "strings"] }, { sheet: "becoming-insane", looks: ["lead", "anthem"] }, { sheet: "children", looks: ["beat", "lift"] }],
    note: "the projectors splayed into one fan across the house, so a part played by pitch runs from the audience's left to its right",
  },
  "keys-low": {
    kind: "keys-low", roles: ["deck-lasers"],
    variants: [{ spread: 44, beams: 9 }, { spread: 40, beams: 9 }, { spread: 50, beams: 9 }],
    from: [{ sheet: "someone-like-you", looks: ["verse", "intro"] }, { sheet: "losing-my-religion", looks: ["intro", "verse"] }, { sheet: "children", looks: ["outro"] }],
    note: "the deck's Vs as a keyboard rising from the stage: dim, one beam a note",
  },
  cone: {
    kind: "cone", roles: ["stage-lasers", "high-lasers", "centre-lasers"],
    variants: [{ ring: 6, beams: 16, spread: 0, roll_rate: 22.5 }, { ring: 8, beams: 16, spread: 0, roll_rate: 45 }, { ring: 10, beams: 16, spread: 0, roll_rate: 45 }],
    from: [{ sheet: "sk8er-boi", looks: ["inst"], programmes: ["ring-spin"] }, { sheet: "children", programmes: ["cones-turn"] }, { sheet: "sandstorm", looks: ["build"] }],
    note: "beams on a turning cone over the crowd; never more than four bars running (the owner on Becoming Insane)",
  },
  tunnel: {
    kind: "tunnel", roles: ["stage-lasers"],
    variants: [{ ring: 10, beams: 16, spread: 0, roll_rate: 90 }, { ring: 18, beams: 16, spread: 0, roll_rate: 45 }],
    from: [{ sheet: "becoming-insane", programmes: ["tunnel"], looks: ["build"] }, { sheet: "sandstorm", programmes: ["cones"] }],
    note: "the tunnel of spinning cones: frantic and fast drops only, four bars at most",
  },
  sheets: {
    kind: "sheets", roles: ["deck-lasers"],
    variants: [{ spread: 56, beams: 3, blade: 10 }, { spread: 48, beams: 5, blade: 8 }, { spread: 36, beams: 3, blade: 6 }],
    from: [{ sheet: "becoming-insane", looks: ["strip", "guitar"] }, { sheet: "children", looks: ["groove", "lift"] }, { sheet: "losing-my-religion", looks: ["chorus"] }, { sheet: "sandstorm", looks: ["drop"] }],
    note: "sheets of light from the ground: each beam a flat blade with two laser edges (the owner's reference photo); no wider than 56 degrees, which growth widens by half again at a last return (the owner found wider ones wild in a drop)",
  },
  horizon: {
    kind: "horizon", roles: ["deck-lasers"], job: "cross-room",
    variants: [{ spread: 16, beams: 7 }, { spread: 20, beams: 7, blade: 6 }],
    from: [{ sheet: "losing-my-religion", programmes: ["deck-horizon", "deck-floorlight"] }],
    note: "the deck's projectors lying low across the stage: a horizon of lines",
  },
  pillars: {
    kind: "pillars", roles: ["deck-lasers"],
    variants: [{ spread: 50, beams: 7, mask: 3 }, { spread: 40, beams: 3, mask: 1 }],
    from: [{ sheet: "losing-my-religion", programmes: ["deck-pillars"] }, { sheet: "children", programmes: ["pillars-in"] }],
    note: "single beams standing up from the deck, ready to fill into fans",
  },
  canopy: {
    kind: "canopy", roles: ["side-lasers", "house-lasers"],
    variants: [{ spread: 30, beams: 9, ripple: { amplitude: 2, speed: 8, phase: 1 } }, { spread: 30, beams: 9, colour_rate: 1, ripple: { amplitude: 3, speed: 2, phase: 1 } }, { spread: 30, beams: 9 }],
    from: [{ sheet: "children", looks: ["strings"], programmes: ["canopy-ripple"] }, { sheet: "sk8er-boi", looks: ["inst"] }, { sheet: "sandstorm", programmes: ["canopy"] }],
    note: "lines across the house over the heads from the side walls, rippling",
  },
  lattice: {
    kind: "lattice", roles: ["house-lasers"],
    variants: [{ spread: 24, beams: 15 }, { spread: 30, beams: 15, colour_rate: 1 }],
    from: [{ sheet: "children", looks: ["groove"], programmes: ["lattice-in", "ceiling-walk"] }, { sheet: "becoming-insane", looks: ["drop"] }],
    note: "the house trusses' fans as a ceiling over the heads toward the stage",
  },
  "wide-sheet": {
    kind: "wide-sheet", roles: ["stage-lasers"],
    variants: [{ spread: 56, beams: 16, ripple: { amplitude: 2.5, speed: 8, phase: 0.75 } }, { spread: 48, beams: 16, ripple: { amplitude: 2, speed: 8, phase: 1 } }],
    from: [{ sheet: "sandstorm", looks: ["night", "dunes"] }],
    note: "one sheet of many beams over the crowd, rippling like wind over dunes",
  },
  bundle: {
    kind: "bundle", roles: ["stage-lasers", "house-lasers", "high-lasers", "side-lasers", "rear-lasers", "centre-lasers", "pillar-lasers"],
    variants: [{ spread: 12 }, { spread: 0 }],
    from: [{ sheet: "sk8er-boi", looks: ["outro"] }, { sheet: "children", programmes: ["top-converge"] }],
    note: "the fans closed into bundles: for a convergence at a point in the air",
  },
  single: {
    kind: "single", roles: ["house-lasers", "stage-lasers", "high-lasers", "centre-lasers"],
    variants: [{ spread: 24, beams: 15, mask: 7 }, { spread: 24, beams: 9, mask: 4 }],
    from: [{ sheet: "sk8er-boi", programmes: ["single-beam"] }, { sheet: "losing-my-religion", looks: ["intro"] }],
    note: "one beam of each fan: thin lines for a sequence (the voice's gaps, the toms' pickups)",
  },
  comb: {
    kind: "comb", roles: ["stage-lasers", "bar-lasers", "house-lasers", "deck-lasers", "centre-lasers"],
    variants: [{ spread: 20, beams: 8, fan: 14, profile: "zig" }, { spread: 24, beams: 6, fan: 12, profile: "weave" }, { spread: 16, beams: 8, fan: 16, profile: "wave", cycles: 1 }],
    from: [{ sheet: "prism", looks: ["FloorWeave", "Zigzag", "Serpent", "Chevron"] }, { sheet: "sandstorm", looks: ["drop"] }],
    note: "the fans of a row leaning opposite ways, a criss-cross (its other phase; a serpent along the row): the rig's row patterns held as a formation",
  },
  spokes: {
    kind: "spokes", roles: ["stage-lasers", "high-lasers", "house-lasers", "deck-lasers", "centre-lasers", "pillar-lasers"],
    variants: [{ spread: 56, beams: 12, mask: { pattern: "set", at: [0, 0.5, 1] } }, { spread: 50, beams: 12, mask: { pattern: "set", at: [0, 1] } }, { spread: 60, beams: 16, mask: { pattern: "set", at: [0.25, 0.75] } }],
    from: [{ sheet: "prism", looks: ["Spokes", "Peacock"] }, { sheet: "sk8er-boi", looks: ["chorus"] }],
    note: "a wide fan with only chosen beams lit: a six-spoke star, the outer and inner pairs, the pairs between (which beams, not how many)",
  },
  needles: {
    kind: "needles", roles: ["house-lasers", "high-lasers", "stage-lasers", "centre-lasers"],
    variants: [{ spread: 54, beams: 16 }, { spread: 44, beams: 16, mask: "odd" }],
    from: [{ sheet: "prism", looks: ["NeedleRain", "HotComb", "Downpour"] }, { sheet: "children", looks: ["strings"] }],
    note: "as many fine lines as a fan holds, wide: the hairline look, the opposite of a fat pair",
  },
  uprights: {
    kind: "uprights", roles: ["bar-lasers", "deck-lasers"],
    variants: [{ spread: 5, beams: 2 }, { spread: 8, beams: 3 }],
    from: [{ sheet: "prism", looks: ["Cage", "Colonnade", "TowerLaser"] }, { sheet: "losing-my-religion", programmes: ["deck-pillars"] }],
    note: "standing columns: each head a tight pair or three, bars of a cage",
  },
  blades: {
    kind: "blades", roles: ["high-lasers", "house-lasers", "stage-lasers", "centre-lasers"],
    variants: [{ spread: 30, beams: 5, blade: 8 }, { spread: 40, beams: 4, blade: 10 }],
    from: [{ sheet: "prism", looks: ["Flood", "Flyover", "Skyline"] }, { sheet: "becoming-insane", looks: ["strip", "guitar"] }],
    note: "sheets of light from above: each beam a blade, a wall rather than lines",
  },
  gate: {
    kind: "gate", roles: ["pillar-lasers"], job: "cross-room",
    variants: [{ spread: 34, beams: 9, roll: 90 }, { spread: 28, beams: 9, roll: 90, mask: "odd" }, { spread: 40, beams: 9, roll: 90, colour_rate: 1 }],
    from: [{ sheet: "prism", looks: ["TowerLaser", "Crossfire"] }, { sheet: "becoming-insane", programmes: ["sheet-turn", "sheet-v"] }],
    note: "the side pillars' fans standing upright across the stage, crossing at its middle: a gate of light (flat they read as two lines from the house)",
  },
  "bar-fan": {
    kind: "bar-fan", roles: ["bar-lasers"],
    variants: [{ spread: 24, beams: 6 }, { spread: 28, beams: 6, colour_rate: 1 }],
    from: [{ sheet: "sandstorm", looks: ["drop"], programmes: ["bar-form"] }],
    note: "the laser bar's small fans, level",
  },
};
