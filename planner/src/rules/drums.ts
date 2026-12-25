// The toms where they carry the groove (reading/drums.ts; the owner, 2026-11-28, of Run Boy Run: "driving drums";
// then "Build it"). Over a song's tom grooves:
//   - the lights that step on the kick step on the toms with it (a laser's chase or set mask, a chase that `follow`s
//     the kick): the march walks across the rig. The sheet names the lane `kick~toms`, which the rig makes (its
//     `drumLanes`): the kick's hits, and in the grooves the toms' too;
//   - the pump that decays from each kick (a pulse or an accent that follows the kick) takes the toms too where the
//     kick under them is thin (`kick~toms:thin`: Too Close's toms over a kick once a bar); over a kick that keeps the
//     beat (Run Boy Run's four) the pump stays on it, and a pump on every one of sixteen tom hits a bar would only
//     flicker;
//   - the lit trusses of the passage lift on the toms' big hits (`toms~accents`: in each beat its loudest tom hit, as
//     loud as the groove's middle and more; the rig's `bigHits`), as the snare's hits lift them; no stand-ins (`rest: false`):
//     where the toms rest, nothing lifts.
// `drums: false` writes none of it: the shows follow the kick as they did.
import type { Reading } from "../reading/types.ts";
import type { Cls } from "../library/types.ts";
import { loadCast } from "../library/cast.ts";

export const DRUMS = {
  /** the lanes the sheet names (the rig makes them) */
  march: "kick~toms", thinPump: "kick~toms:thin", accents: "toms~accents",
  /** the accent on the toms' big hits: its gain (the lit level times 1 + gain at the hit) by class, and its release
   *  in beats (the snare's hits: 0.6 to 0.9, half a beat) */
  gain: { still: 0.5, slow: 0.7, mid: 0.9, fast: 0.8, frantic: 0.8 } as Record<Cls, number>, release: 0.5,
};

type Params = Record<string, unknown>;
const isObj = (v: unknown): v is Params => !!v && typeof v === "object" && !Array.isArray(v);
const NOT_LIFTED = new Set(["laser", "strobe", "blinder"]);

export interface SheetDrums { toms: { bar: number; bars: number; thin: boolean }[] }

/** Writes the toms into a sheet, in place: `sheet.drums`, the kick's follows on the march's lanes, and an accent on the
 *  toms' big hits over each groove. Returns how many follows it moved. */
export function withDrums(sheet: Params, reading: Pick<Reading, "drums" | "bars">, cls: Cls): number {
  const grooves = reading.drums?.toms ?? [];
  if (!grooves.length) return 0;
  sheet.drums = { toms: grooves.map((g) => ({ bar: g.bars[0], bars: g.bars[1] - g.bars[0] + 1, thin: g.thin })) } satisfies SheetDrums;
  const thin = grooves.some((g) => g.thin);
  let n = 0;
  const onMask = (m: unknown) => { if (isObj(m) && (m.pattern === "chase" || m.pattern === "set") && m.follow === "kick") { m.follow = DRUMS.march; n++; } };
  const onParams = (action: unknown, p: unknown) => {
    if (!isObj(p)) return;
    onMask(p.mask);
    if (p.follow !== "kick") return;
    if (action === "chase") { p.follow = DRUMS.march; n++; }
    else if (thin && (action === "pulse" || action === "accent")) { p.follow = DRUMS.thinPump; n++; }
  };
  for (const look of Object.values((sheet.looks ?? {}) as Record<string, { roles?: Record<string, Params> }>)) for (const role of Object.values(look.roles ?? {})) onMask(role.mask);
  for (const prog of Object.values((sheet.programmes ?? {}) as Record<string, { action?: string; params?: Params }>)) onParams(prog.action, prog.params);
  const cues = (sheet.cues ?? []) as { bar: number; beat?: number; action?: string; params?: Params; fixtures?: string[]; duration_beats?: number; note?: string }[];
  for (const cue of cues) onParams(cue.action, cue.params);
  // the toms' big hits lift the trusses the passage lights (a section at a time: each its own look)
  const clsOf = new Map(Object.values(loadCast("house").roles).flat().map((c) => [c!.name, c!.cls]));
  const sections = ([...((sheet.sections ?? []) as { bar: number; bars: number; look: string }[])]).sort((a, b) => a.bar - b.bar);
  const looks = (sheet.looks ?? {}) as Record<string, { roles?: Record<string, { intensity?: number }> }>;
  const beatsOf = new Map(reading.bars.map((b) => [b.i, b.beats]));
  for (const g of grooves) {
    for (const s of sections) {
      const a = Math.max(g.bars[0], s.bar), z = Math.min(g.bars[1], s.bar + s.bars - 1);
      if (z < a) continue;
      const lit = Object.entries(looks[s.look]?.roles ?? {}).filter(([name, r]) => (r.intensity ?? 0) > 0 && !NOT_LIFTED.has(clsOf.get(name) ?? "laser")).map(([name]) => name);
      if (!lit.length) continue;
      let beats = 0; for (let b = a; b <= z; b++) beats += beatsOf.get(b) ?? 4;
      cues.push({ bar: a, beat: 1, action: "accent", params: { follow: DRUMS.accents, gain: DRUMS.gain[cls] ?? 0.8, release: DRUMS.release, rest: false }, duration_beats: beats, fixtures: lit, note: "the toms carry the groove: the lit trusses lift on their big hits" });
    }
  }
  sheet.cues = cues;
  return n;
}
