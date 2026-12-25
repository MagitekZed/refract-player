// The dosage budget (docs/SHOW-LANGUAGE.md section 4: "Dosage is a ledger per song ... Rarity is what makes them
// land"): what a song may spend per minute by its energy class, from the six target sheets' ledgers (2026-11-09,
// step 3). Each class takes the larger rate of its sheets (the sheets are what the owner approved); a song gets its
// rate times its minutes, and one at least of anything its class spends at all. The crowd camera is one a song in
// every class: every one of the six sheets spent it once, on the climax.
//
//   sheet (class, minutes)          strobes  beam strobes  blinders  blackouts  full laser  crowd  lens
//   Someone Like You (still, 4.8)      0         0            0          0          0         1      0
//   Losing My Religion (slow, 4.5)     0         0            0          0          0         1      0
//   Children (mid, 6.7)                2         4            1          0          2         1      0  (never into the lens)
//   Sk8er Boi (fast, 3.4)              4         6            2          1          2         1      0
//   Sandstorm (fast, 3.8)              6         3            3          0          1         1      1  (the stare at 112)
//   Becoming Insane (frantic, 7.3)    11         4            3          3          4         1      2  (two stares)
//
// The sweeps came after the sheets (the owner's ask on the laser pass), so their rate is not the sheets': first the
// sheets' travelling moves (a staggered front across the rig: Children 4, Sandstorm 5, Becoming Insane 2) taken up to
// one or two a minute, then doubled on the owner's note on the generated shows (2026-11-09: "much more dynamic and
// lively"): one and a half a minute in the mid class, three in the busy ones, a hard-driven passage landing one every
// fourth bar (rules/motion.ts).
import type { Cls, Spend } from "../library/types.ts";
import { NO_SPEND } from "../library/types.ts";

export const PER_MINUTE: Record<Cls, Spend> = {
  still: { strobes: 0, beamStrobes: 0, blinders: 0, blackouts: 0, fullLaser: 0, extremeCamera: 0, sweeps: 0, lens: 0 },
  slow: { strobes: 0, beamStrobes: 0, blinders: 0, blackouts: 0, fullLaser: 0, extremeCamera: 0, sweeps: 0, lens: 0 },
  mid: { strobes: 0.3, beamStrobes: 0.6, blinders: 0.15, blackouts: 0, fullLaser: 0.3, extremeCamera: 0, sweeps: 1.5, lens: 0 },
  fast: { strobes: 1.59, beamStrobes: 1.76, blinders: 0.8, blackouts: 0.29, fullLaser: 0.59, extremeCamera: 0, sweeps: 3, lens: 0.27 },
  frantic: { strobes: 1.5, beamStrobes: 0.55, blinders: 0.41, blackouts: 0.41, fullLaser: 0.55, extremeCamera: 0, sweeps: 3, lens: 0.27 },
};
/** The crowd camera: once a song, in every class. */
export const CROWD_SHOTS = 1;

/** What a song of `minutes` may spend at its class. */
export function budgetFor(cls: Cls, minutes: number): Spend {
  const out: Spend = { ...NO_SPEND };
  for (const k of Object.keys(out) as (keyof Spend)[]) { const r = PER_MINUTE[cls][k]; out[k] = r > 0 ? Math.max(1, Math.round(r * minutes)) : 0; }
  out.extremeCamera = CROWD_SHOTS;
  return out;
}

export const KINDS = Object.keys(NO_SPEND) as (keyof Spend)[];

/** Grant `want` from `left` (each kind as much as is left), taking it from `left`. */
export function grant(want: Spend, left: Spend): Spend {
  const g: Spend = { ...NO_SPEND };
  for (const k of KINDS) { g[k] = Math.max(0, Math.min(want[k], left[k])); left[k] -= g[k]; }
  return g;
}

export const add = (a: Spend, b: Spend): Spend => { const o = { ...a }; for (const k of KINDS) o[k] += b[k]; return o; };
