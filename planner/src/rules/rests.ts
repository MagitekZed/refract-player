// A light that follows a part plays on through the part's rests (the owner, 2026-11-21, of Becoming Insane: "in the
// first couple minutes, there seem to be a lot of sounds/notes that are basically ignored by the show"; then, of the
// survey's six causes, the first to fix: a light following a lane that is silent there).
//
// What the survey found (70 songs, the shows as generated): a fixture followed a lane with no hit for two bars and
// more for 5,240 s. Most of it the voice: the voice's line on the lasers dark through the singer's rests (2,000 s,
// in the looks that carry it: verse.canopy, instrumental.above, outro.gather, verse.ceiling ...), the pulses and the
// lasers' chases on the voice; then the kit: a snare pulse in a build that has no snare (Becoming Insane's), the
// hats' pulse, the kick's chase where the kick rests; and a chase on a lead whose lane is empty there.
//
// So every follow the sheet writes (a laser's keys or its chase, a pulse, an accent, a chase) is given its stand-ins,
// `rest`: the parts, in order, that the rig takes on where the lane it follows rests two bars and more (the rig's
// REST, rig/src/cues.ts `restLane`): in each such rest the first of them that plays there, until the lane comes back.
// The order: the lead (the part the ear follows when the voice rests), the voice, the other pitched parts by how much
// they play, and for a pulse, an accent or a chase that does not walk a tune, the kit (kick, snare, hats) last. A
// keys mask, or a chase that walks the tune (`contour`, `line`), takes pitched parts alone. A follow that already says
// `rest` keeps it: the vocal designs' say `rest: false` (library/vocals.ts), the voice's own, resting with the singer.
import type { ReadableMap, Reading } from "../reading/types.ts";
import { lanesOf, notesOf } from "../reading/signal.ts";

/** The kit lanes a pulse, an accent or a chase may take on, in order. */
const KIT_STANDINS = ["kick", "snare", "hihat"];

/** The stand-ins for a follow of `lane`: `pitched` for a keys mask or a chase that walks the tune. */
export function standIns(map: ReadableMap, reading: Pick<Reading, "lead" | "voice">, lane: string, pitched: boolean): string[] {
  const base = lane.split("~")[0];
  const { pitched: lanes, kit } = lanesOf(map);
  const byNotes = [...lanes].sort((a, b) => notesOf(map, b).length - notesOf(map, a).length);
  const order = [reading.lead?.lane, reading.voice?.lane, ...byNotes].filter((l): l is string => !!l && lanes.includes(l));
  const out: string[] = [];
  for (const l of order) if (l !== base && !out.includes(l)) out.push(l);
  if (!pitched) for (const l of KIT_STANDINS) if (kit.includes(l) && l !== base) out.push(l);
  return out;
}

type Params = Record<string, unknown>;
const isObj = (v: unknown): v is Params => !!v && typeof v === "object" && !Array.isArray(v);

/** Gives every follow in a sheet its stand-ins (`rest`), in place: the looks' roles' masks, the programmes' and the
 *  flat cues' masks, and their pulses', accents' and chases' `follow`. Returns how many follows were given them. */
export function withRests(sheet: Params, map: ReadableMap, reading: Pick<Reading, "lead" | "voice">): number {
  let n = 0;
  const onMask = (m: unknown) => {
    if (!isObj(m) || "rest" in m) return;
    if (m.pattern === "keys" && typeof m.lane === "string" && m.lane) {
      const r = standIns(map, reading, m.lane, true);
      if (r.length) { m.rest = r; n++; }
    } else if (typeof m.follow === "string" && m.follow) {
      const r = standIns(map, reading, m.follow, m.contour === true || m.line === true);
      if (r.length) { m.rest = r; n++; }
    }
  };
  const onParams = (action: unknown, p: unknown) => {
    if (!isObj(p)) return;
    onMask(p.mask);
    if ((action === "pulse" || action === "accent" || action === "chase") && typeof p.follow === "string" && p.follow && !("rest" in p)) {
      const r = standIns(map, reading, p.follow, false);
      if (r.length) { p.rest = r; n++; }
    }
  };
  for (const look of Object.values((sheet.looks ?? {}) as Record<string, { roles?: Record<string, Params> }>)) for (const role of Object.values(look.roles ?? {})) onMask(role.mask);
  for (const prog of Object.values((sheet.programmes ?? {}) as Record<string, { action?: string; params?: Params }>)) onParams(prog.action, prog.params);
  for (const cue of (sheet.cues ?? []) as { action?: string; params?: Params }[]) onParams(cue.action, cue.params);
  return n;
}
