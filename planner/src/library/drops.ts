// Drop identities: what a drop IS, beyond being the fullest look of the song (Prism's money-shots, which the owner
// asked of it: "drops: wants variety, primary and secondary elements within a drop"; docs/LESSONS-FROM-V1.md). An
// identity designs the drop's look: which mounts are lit and where they point, the formations they wear, and what is
// left dark on purpose (a void is part of the picture); and it says how its lasers move: what the backing mounts do,
// which sweeps land at its phrase turns, which cycles its mounts feature. The drop treatments keep their own
// punctuation (the strobe, the blinders, the stare); the identity is the picture they punctuate.
//
// A song's drops take different identities: the seed orders the ones its class allows, and each drop takes the next not
// yet used (the second drop of a song is the tunnel, `drop.movement`, an identity of its own).
import type { Cls, From, Role, RoleLook, RoleRef } from "./types.ts";
import { hashKey } from "./rng.ts";
import { LASER_ROLES } from "./types.ts";
import { LOOK_BY_ID } from "./looks.ts";

export interface DropIdentity {
  id: string;
  classes: Cls[];
  /** the look's roles as the identity designs them, over the drop look's own; its voids are level 0 */
  roles: Partial<Record<RoleRef, Partial<RoleLook>>>;
  /** its hero: the laser mounts that carry the picture at full level; every other lit mount is the halo, held under
   *  them (Prism's tiered drops: "primary and secondary elements within a drop", depth instead of a wall of light) */
  hero: Role[];
  /** what a backing laser mount does: a beam stepping on the kick, its lit beams stepping (spokes), a pair of beams
   *  running along the fan (walk), or the library's usual turn of the first two */
  backing?: "step" | "spokes" | "walk";
  /** the sweeps it lands, in turn (the library's own turn where none fits) */
  sweeps?: string[];
  /** the step cycles its mounts may feature (any where none fits) */
  cycles?: string[];
  /** what its rows of heads do each phrase, in place of the drop's usual shapes */
  rows?: "comb" | "serpent" | "scatter";
  /** mounts whose fans turn slowly one way whenever they are not featuring (a fan from the roof never stands still:
   *  the owner on the needles, 2026-11-09, "the laser fans from the rafters down hold still too long") */
  drift?: Role[];
  /** the shot it is seen from, where the drop look's own would lose it (the roof's mounts are out of frame in every
   *  shot but the wide one: the owner, 2026-11-09) */
  camera?: "wide" | "mid" | "low";
  /** an identity made after the tours, on the mounts cast then (cast.ts LATE): only where the rules drive the drop,
   *  so the tours keep the identities they were judged with */
  late?: boolean;
  from: From[];
  note: string;
}

export const DROPS: DropIdentity[] = [
  {
    id: "cage", classes: ["mid", "fast", "frantic"],
    roles: {
      "stage-lasers": { level: 0 }, "house-lasers": { level: 0 }, "high-lasers": { level: 0 }, "side-lasers": { level: 0 },
      "deck-lasers": { level: 0.6, job: "sky", formation: ["pillars", "uprights"] }, "bar-lasers": { level: 0.6, job: "sky", formation: ["uprights"] },
      frame: { job: "floor", fan: 0, zoom: 6 }, backlight: { job: "sky", fan: 0 }, pipes: { job: "sky", fan: 0 },
      "house#1": { level: 0 }, "house#2": { level: 0 }, "house#3": { level: 0 }, upper: { level: 0 }, "house-shafts": { level: 0 },
    },
    hero: ["deck-lasers", "bar-lasers"], backing: "step", sweeps: ["wipe", "sunrise", "zip"], cycles: ["colonnade", "open", "comb"], rows: "comb",
    from: [{ sheet: "prism", looks: ["Cage", "Colonnade", "Portal"] }, { sheet: "losing-my-religion", programmes: ["deck-pillars"] }, { sheet: "becoming-insane", looks: ["strip"] }],
    note: "the architectural drop: standing columns of light from the deck and the frame, and nothing overhead (the sky is black); the light runs through the bars, and the frame's columns criss-cross",
  },
  {
    id: "storm", classes: ["mid", "fast", "frantic"],
    roles: { "stage-lasers": { formation: ["fan", "comb"] }, "bar-lasers": { formation: ["bar-fan", "comb"] }, "side-lasers": { level: 0 } },
    hero: ["stage-lasers", "bar-lasers"], sweeps: ["storm", "collide", "zip"], cycles: ["comb", "serpent", "knots", "bloom"], rows: "scatter",
    from: [{ sheet: "prism", looks: ["Storm", "Ballyhoo", "Crossfire"] }, { sheet: "becoming-insane", looks: ["drop"] }],
    note: "frozen chaos at full scale: the rows of heads and the fans re-scatter on the bar and resolve to one point each phrase; every mount lit",
  },
  {
    id: "flood", classes: ["mid", "fast", "frantic"],
    roles: {
      "deck-lasers": { formation: ["sheets"] }, "stage-lasers": { formation: ["wide-sheet", "blades"] }, "high-lasers": { formation: ["blades"] }, "house-lasers": { formation: ["blades"] },
      "bar-lasers": { level: 0 }, "side-lasers": { level: 0 },
      frame: { job: "floor", fan: 14, zoom: 16 }, upper: { zoom: 18 },
    },
    hero: ["deck-lasers", "stage-lasers"], backing: "spokes", sweeps: ["sunrise", "roll", "cross"], cycles: ["rays", "rake", "open"], rows: "serpent", drift: ["high-lasers", "house-lasers"], camera: "wide",
    from: [{ sheet: "prism", looks: ["Flood", "Flyover", "Skyline", "Spectrum"] }, { sheet: "becoming-insane", looks: ["strip", "guitar"] }, { sheet: "children", looks: ["lift"] }],
    note: "the drop made of surface: sheets and blades of light from the deck, the portal and the roof instead of lines, wide soft spots under them; which blades are lit steps on the kick",
  },
  {
    id: "needles", classes: ["mid", "fast", "frantic"],
    roles: {
      "house-lasers": { level: 0.55, job: "floor", formation: ["needles"] }, "high-lasers": { level: 0.55, job: "over-crowd", formation: ["needles"] }, "stage-lasers": { level: 0.5, formation: ["needles"] },
      "deck-lasers": { level: 0 }, "bar-lasers": { level: 0 }, "side-lasers": { level: 0 },
      frame: { job: "floor", fan: 6, zoom: 5 }, pipes: { level: 0 },
    },
    hero: ["house-lasers", "high-lasers"], backing: "walk", sweeps: ["roll", "wipe", "sunrise"], cycles: ["rain", "rake", "rays", "serpent"], rows: "serpent", drift: ["house-lasers", "high-lasers", "stage-lasers"], camera: "wide",
    from: [{ sheet: "prism", looks: ["NeedleRain", "Downpour", "TrussRain", "HotComb"] }, { sheet: "children", looks: ["strings"] }],
    note: "everything hairline and from above: the roof's fans and the portal's as many fine lines as they hold, raining onto the crowd, turning slowly, pairs of beams running along them; the deck dark; seen from the wide shot",
  },
  {
    id: "scan", classes: ["fast", "frantic"],
    roles: {
      "house-lasers": { level: 0 }, "high-lasers": { level: 0 }, "side-lasers": { level: 0 },
      "stage-lasers": { job: "over-crowd" }, "bar-lasers": { job: "over-crowd" }, "deck-lasers": { job: "over-crowd", alt: "sky", formation: ["fan"] },
      upper: { level: 0 }, "house#3": { level: 0 },
    },
    hero: ["stage-lasers", "bar-lasers"], backing: "step", sweeps: ["scan", "cross", "zip"], cycles: ["arc", "zip-places", "comb"], rows: "comb",
    from: [{ sheet: "prism", looks: ["Scan", "CrowdScan", "FloorScan"] }, { sheet: "sandstorm", programmes: ["lens-stare", "lens-sweep", "bar-stare"] }, { sheet: "becoming-insane", programmes: ["lens-stare"] }],
    note: "the drop that looks at you: every fan of the stage low over the crowd and passing through the lens at the phrase turns; nothing overhead",
  },
  {
    // the owner, 2026-11-10: lasers "straight ahead or from the sides of the stage"; Prism's tower heads aimed across
    // the stage and its mid truss's sheets toward the camera
    id: "crossfire", classes: ["mid", "fast", "frantic"], late: true,
    roles: {
      "pillar-lasers": { level: 0.8, job: "cross-room", formation: ["gate"], slots: ["primary", "white"] },
      "centre-lasers": { level: 0.75, job: "over-crowd", formation: ["fan", "spokes"], slots: ["white", "secondary"] },
      "house-lasers": { level: 0.55, job: "over-crowd", formation: ["canopy", "lattice"], slots: ["secondary"] },
      "stage-lasers": { level: 0 }, "high-lasers": { level: 0 }, "side-lasers": { level: 0 }, "bar-lasers": { level: 0 },
      "deck-lasers": { level: 0.5, job: "sky", formation: ["uprights"] },
      frame: { job: "floor", fan: 8, zoom: 8 }, upper: { level: 0 },
    },
    hero: ["pillar-lasers", "centre-lasers"], backing: "spokes", sweeps: ["cross", "collide", "storm"], cycles: ["beacon", "spokes", "knots", "bloom"], rows: "comb", drift: ["house-lasers"], camera: "wide",
    from: [{ sheet: "prism", looks: ["Crossfire", "TowerLaser", "mid truss sheets"] }, { sheet: "becoming-insane", looks: ["drop"], programmes: ["sheet-turn"] }, { sheet: "sandstorm", programmes: ["canopy"] }],
    note: "the drop from the sides and straight ahead: the pillars' fans standing upright across the stage and crossing, the centre row firing straight out of the stage over the heads, a canopy of the roof's fans turning slowly over the crowd; nothing from the portal top; seen from the wide shot",
  },
];

/** How far under the hero the halo sits. */
export const HALO = 0.65;
/** The drop look's roles as an identity wears them: its own design, its hero at the look's level and every other lit
 *  laser mount held under it. */
export function dropRoles(d: DropIdentity): Partial<Record<RoleRef, Partial<RoleLook>>> {
  const base = LOOK_BY_ID.drop.roles as Partial<Record<RoleRef, RoleLook>>;
  const out: Partial<Record<RoleRef, Partial<RoleLook>>> = { ...d.roles };
  for (const role of LASER_ROLES) {
    if (d.hero.includes(role)) continue;
    const level = out[role]?.level ?? base[role]?.level ?? 0;
    if (level > 0) out[role] = { ...(out[role] ?? {}), level: Math.round(level * HALO * 100) / 100 };
  }
  return out;
}

export const DROP_BY_ID: Record<string, DropIdentity> = Object.fromEntries(DROPS.map((d) => [d.id, d]));

/** The identity of a drop: the one asked for; else the next of the class's identities, in the seed's order, that the
 *  song has not used (`used` is the song's memory, in playing order; with none, the drop's own number takes its turn). */
export function dropIdentity(seed: number, cls: Cls, nth: number, used?: string[], want?: string, late = false): DropIdentity | null {
  if (want) return DROP_BY_ID[want] ?? null;
  const pool = DROPS.filter((d) => d.classes.includes(cls) && (late || !d.late)).sort((a, b) => hashKey(seed, `drop:${a.id}`) - hashKey(seed, `drop:${b.id}`));
  if (!pool.length) return null;
  if (!used) return pool[nth % pool.length];
  const fresh = pool.filter((d) => !used.includes(d.id));
  const pick = fresh[0] ?? pool.find((d) => d.id !== used[used.length - 1]) ?? pool[0];
  used.push(pick.id);
  return pick;
}
