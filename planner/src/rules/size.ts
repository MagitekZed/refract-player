// The music's level in the size of the show (the broad audit, docs/AUDIT-2026-11-11-BROAD.md; the owner's pick of it,
// 2026-11-11: "Loudness and arc"). Measured through the rig's evaluator (rig/scripts/dynamics.ts), the six hand-written
// sheets weigh a bar's loudness level twice as heavily in how much is lit as the generated shows did (0.51 against
// 0.25), and climb to their last big passage where the generated shows had no arc: a look's size was its treatment's
// and its return count, and nothing read the passage's level. One's heavy back half (level 0.87 to 0.99) sat at a
// tenth to a fifth of its peak light in verse looks, under the choruses of its quiet first half.
//
// The owner's note as this was built (2026-11-11): "i generally don't think that there are many areas where there is
// too MUCH going on, so we don't want to skew towards making things calmer overall". So the rules here only add: a
// quiet passage wears what it wore, nothing is dimmed and no row is held back for the level. The range widens from the
// top. (The audit read the sheets' darker quiet passages as something to match; the owner's eye says otherwise, and
// the eye is the ground truth.)
//
//   1. the lean: a loud passage draws its look from the fuller ones. Where a verse, a chorus or an instrumental near
//      the top of the song's level takes a fresh look, the seed's draw leans toward the treatments whose looks light
//      more of the rig (a look's size: its roles' levels times the fixtures they bind), the more the louder. A return
//      still keeps its look and the drops keep their own order.
//   2. the climax: the song's last big passage (camera.ts `climaxOf`) wears its look fully grown, whatever its return
//      count, and lifted toward the class's top, so the largest moment is the one the song builds to. The return
//      ladder under it stands as it was.
//
// Both are the busy classes' (mid, fast, frantic). The quiet classes' looks are all of a size and their levels are
// their design (Someone Like You's bloom is the still class at full; Losing My Religion's last chorus fully grown
// overshot its sheet); they wait for the slow tour, the audit's item 5.
//
// A song whose loudness barely moves says little by its level (In Da Club swings 2.4 LU, Sk8er Boi 2.7): the lean
// fades out with the song's swing (`levelTrust`) and such a song is left as it was, but for its climax. A level that
// also hears the arrangement is the audit's next step for those; it is a new measurement and goes to the viewer first.
//
// What was tried and taken out: a loud passage heard once worn a step grown (it made a four-bar chorus of Sandstorm's
// and a three-bar tail of Becoming Insane's the brightest things in their shows), and the climax fully grown in the
// quiet classes (above).
import type { Ctx, Cls, LibLook, Treatment, RoleRef, RoleLook } from "../library/types.ts";
import type { Reading } from "../reading/types.ts";
import { LOOK_BY_ID } from "../library/looks.ts";
import { loadCast, bindRef, type Cast } from "../library/cast.ts";
import type { Passage } from "./passages.ts";

/** The level from which a fresh pick leans to the fuller looks, and that at which it leans all the way. */
export const LEAN_FROM = 0.75, LEAN_FULL = 0.9;
/** How hard the draw leans at full: a look's weight times (its size over the largest in the pool) to this power. */
export const LEAN = 3;
/** The swing of a song's loudness (LU, the reading's contrast: its 95th percentile bar over its 10th) under which its
 *  level says nothing, and that from which it is trusted whole. */
export const TRUST_FROM = 3, TRUST_FULL = 6;
/** The climax: the level its look's brightest row is lifted toward (as written, at the look's own class), and the
 *  least and the most the look's levels are multiplied by. */
export const CLIMAX_TOP = 0.8, CLIMAX_GAIN_MIN = 1.1, CLIMAX_GAIN_MAX = 1.4;
/** The classes whose library has looks of several sizes to lean between, and whose climax is lifted. */
export const SIZED: readonly Cls[] = ["mid", "fast", "frantic"];
/** The functions that are the music at full: what leans. */
const LEANS = new Set(["verse", "chorus", "instrumental"]);

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ramp = (x: number, from: number, full: number) => clamp01((x - from) / (full - from));

/** How far a song's level is to be believed (0..1), from the swing of its loudness. */
export function levelTrust(reading: Pick<Reading, "energy">): number {
  return Math.round(ramp(reading.energy.features.contrast ?? 0, TRUST_FROM, TRUST_FULL) * 100) / 100;
}

/** How far a passage's fresh pick leans to the fuller looks (0..1). */
export function leanOf(p: Pick<Passage, "fn" | "level">, cls: Cls, trust: number): number {
  if (!SIZED.includes(cls) || !LEANS.has(p.fn)) return 0;
  return Math.round(trust * ramp(p.level, LEAN_FROM, LEAN_FULL) * 100) / 100;
}

let house: Cast | null = null;
/** A look's size: the sum over its roles of the level times the fixtures the role binds on the house (a part played
 *  as keys counts a third: its beams light note by note), at a growth. It follows what the rig's evaluator measures
 *  (from-above 30 and chorus-full 29 against the ceiling's 8 and the pools' 5). */
export function lookSize(look: LibLook, growth = 0, cast: Cast = (house ??= loadCast("house"))): number {
  let s = 0;
  const seen = new Set<string>();
  // (a role's nth cluster named alone over the role named whole, as the emitter binds them)
  const entries = (Object.entries(look.roles) as [RoleRef, RoleLook][]).sort(([a], [b]) => (b.includes("#") ? 1 : 0) - (a.includes("#") ? 1 : 0));
  for (const [ref, r] of entries) {
    if (ref.startsWith("@")) continue;
    for (const t of bindRef(cast, ref)) {
      if (!t.cluster || seen.has(t.cluster.name)) continue;
      seen.add(t.cluster.name);
      if (r.level > 0 && (r.from ?? 0) <= growth + 1e-9) s += r.level * (r.keys ? 0.35 : 1) * t.cluster.members;
    }
  }
  return s;
}

/** The library look a treatment wears for a passage (its first section's), from a writing of it. */
export function lookOf(t: Treatment, ctx: Ctx): LibLook | undefined {
  const f = t.write({ ...ctx, memo: undefined, allow: undefined });
  const use = f.sections[0] ? f.looks[f.sections[0].look] : undefined;
  return use ? LOOK_BY_ID[use.look] : undefined;
}

/** The gain on the climax's looks: its brightest row lifted toward the class's top, within the least and the most. */
export function climaxGain(look: LibLook | undefined, cls: Cls): number {
  if (!look || !SIZED.includes(cls)) return 1;
  const top = Math.max(0, ...Object.values(look.roles).map((r) => (r && !r.keys ? r.level : 0)));
  if (!(top > 0)) return 1;
  return Math.round(Math.max(CLIMAX_GAIN_MIN, Math.min(CLIMAX_GAIN_MAX, CLIMAX_TOP / top)) * 100) / 100;
}
