// The beams: the house's sixteen narrow shafts (eight on the portal truss over the stage, the library's `shafts`; eight
// on the house trusses over the crowd, its `house-shafts`), their aims and their designs.
//
// Measured on 2026-11-15 over the generated shows of the twelve test songs: the stage row pointed at the sky for 84 %
// of its lit time and across the room for 10 %, always parallel, never re-aimed inside a passage, and all its motion
// was the spots' shapes (waves, circles, can-cans); the house row was dark in five of the twelve; neither had a design
// or a sequence of its own, where the lasers have six designs, cycles and hand-overs. The owner, 2026-11-15, on the
// proposal of new aims and six designs shown as a tour: "Yes, build the tour".
//
// The aims (the scene gives the two clusters the jobs; rig/scenes/house.json):
//   the stage row   sky, across the room, and now: out over the heads into the crowd (its own `over-crowd`, a parallel
//                   rake: the scene's point at the back wall would gather the shafts within 2 m of the wide camera),
//                   straight down along the front of the stage (its own `floor`), a point in the air (`focus`)
//   the house row   across the room, back at the stage, and now: straight down into the crowd (its own `floor`), a
//                   point in the air (`focus`)
//   and a row leaning along its own truss (a look's `pan: -90` with a `tilt`): the crown and the searchlights.
// The point the rows gather on is the beams' own (`focus:air-knot`, level with the portal truss and in front of every
// one of the sixteen): gathered on the scene's `air-front`, a metre and a half lower, the stage row's shafts run on
// down to the wide camera's height, and one swung within 0.6 m of its lens on the way to the split (measured on the
// first tour, 2026-11-15; the haze starts 2 m from the lens, so a nearer shaft looks cut off).
// A sky-pointing row barely answers a pan (it is near its pan axis), which is why a fan was never laid on it: the
// crown is laid in tilt instead (`tiltFan`, the rig's `tilt_fan`).
//
// A design is a phrase-long picture of both rows: each row's set-up (the passage's look wears it, so the rows arrive
// with the look) and its steps in beats from the phrase's downbeat, each a library programme. One move at a time on a
// row, every move arriving on its beat (Frag.on keeps both).
//
// The owner watched the tour (showcase.ts `beamTourSheet`) on 2026-11-15: "lets keep all six, they look good". So a
// design is worn in a generated show (`wearBeams`, asked for by the rules' beams.ts): it takes the two rows for the
// first eight bars of a big passage and nothing else of it.
//   - The rows arrive out of the dark: they are out two beats before the passage (`BEAM_DARK`: the fade is over
//     before the travel begins), travel to the design's set-up unlit, and come in with the passage's look on its
//     downbeat; nothing the passage before wrote may light them on the way. A lit row swung from wherever its last
//     look had it can pass the camera's lens (the house row from across the room straight down: 1.4 m, measured); an
//     unlit one cannot be seen to.
//   - They leave the same way: out two beats before the phrase ends. Where the passage's first section runs on past
//     the phrase, the rows are handed back at its ninth bar: home to the look's own aim and the class's own beam
//     unlit, and lit again at the look's level and colour (a row the look leaves dark stays out; one it brings in
//     later comes in when it says). Where the section is the phrase (eight to eleven bars), the design has it whole,
//     and the next look takes the rows, unlit, as it takes everything.
//   - It keeps clear of the lasers' own designs: a passage whose first eight bars hold a laser design's phrase, or
//     that wears a vocal design, wears no beam design (one figure at a time).
//   - It is seen from the wide shot (the house trusses are out of every other frame), and not worn where the crowd
//     camera's one shot falls in its bars.
//   - What the passage and its layers wrote for the two rows inside the phrase (a pulse, a shape, a level) is taken
//     out; a pulse or an accent that ran the section through comes back with the rows.
// The poses are not placed yet: between designs the rows are where their looks have them, waved as they were.
import type { Cls, Ctx, Fragment, JobName, ProgArgs, RoleLook, RoleRef, Slot } from "./types.ts";
import { Frag, laneHitIn } from "./treatments/kit.ts";
import { wallKey } from "./emit.ts";
import { designIn } from "./vocals.ts";
import { LOOK_BY_ID } from "./looks.ts";

export type BeamRole = "shafts" | "house-shafts";
export const BEAM_ROLES: readonly BeamRole[] = ["shafts", "house-shafts"];

/** Where a row points: a job with its fan (and the fan's profile along the row), or a lean outright in a turn. */
export interface BeamAim {
  job?: JobName; fan?: number; profile?: "zig" | "weave" | "wave";
  tilt?: number; pan?: number; tiltFan?: number; tiltProfile?: "dome" | "ridge" | "ripple";
  /** a focus point split in two, metres off the axis (a step's pose only: a look cannot carry it) */
  twin?: number;
}
export interface BeamRow extends BeamAim { level: number; slot: Slot }
/** The beam every row of a design or a pose is opened to (degrees): the class's widest. Seen from the side a 3 degree
 *  shaft is a hairline at the stage's distance from the wide camera. */
export const BEAM_ZOOM = 4;

/** A look's entry for a row in this aim: every aim field of the look's own entry cleared first, so a row never keeps
 *  half of the pose the look gave it. */
const BARE: Partial<RoleLook> = { job: undefined, fan: undefined, zoom: undefined, slot: undefined, from: undefined, alt: undefined, tilt: undefined, pan: undefined, profile: undefined, tiltFan: undefined, tiltProfile: undefined };
export function lookRow(r: BeamRow | null | undefined): Partial<RoleLook> {
  if (!r) return { ...BARE, level: 0 };
  const { twin: _twin, ...aim } = r;
  return { ...BARE, ...aim, zoom: BEAM_ZOOM, ...(aim.job && aim.fan === undefined ? { fan: 0 } : {}) };
}
/** The same aim as an `aim` cue's parameters (the rig's names). */
export function rigPose(a: BeamAim): Record<string, unknown> {
  return {
    ...(a.job ? { job: a.job, fan: a.fan ?? 0 } : {}),
    ...(a.job === undefined && a.tilt !== undefined ? { pan: a.pan ?? 0, tilt: a.tilt } : {}),
    ...(a.profile ? { profile: a.profile } : {}),
    ...(a.tiltFan ? { tilt_fan: a.tiltFan, tilt_profile: a.tiltProfile ?? "dome" } : {}),
    ...(a.twin ? { twin: a.twin } : {}),
  };
}

/** The point both rows gather on (the scene's, rig/scenes/house.json). */
export const KNOT: JobName = "focus:air-knot";

/** Straight up from a hanging row: `tilt` 180 is the vertical, each degree under it a degree of lean, and the `pan`
 *  is the way it leans: -90 would be outward along the truss on both sides; -60 is outward and a little toward the
 *  house, so an opened row comes over the crowd rather than standing flat above the stage (a shaft side-on to the
 *  camera scatters least: flat above the stage the crown was faint on the first look, 2026-11-15). */
const UP = { pan: -60, tilt: 176 } as const;
/** The open crown: the outer shaft 39 degrees out, each one inside it ten degrees less. */
const CROWN: BeamAim = { ...UP, tiltFan: -40, tiltProfile: "ridge" };

/** The poses a pair of rows can be asked for, by name: what "a new pose at a phrase's turn" draws from. */
export interface BeamPose { id: string; label: string; shafts: BeamAim; house: BeamAim | null }
export const BEAM_POSES: BeamPose[] = [
  { id: "sky", label: "the stage row to the sky, the house row across the room (where the shows have them)", shafts: { job: "sky" }, house: { job: "cross-room" } },
  { id: "rake", label: "the stage row out over the heads into the crowd, the house row back at the stage", shafts: { job: "over-crowd" }, house: { job: "at-stage" } },
  { id: "comb", label: "the rake criss-crossed, the house row opened", shafts: { job: "over-crowd", fan: 10, profile: "zig" }, house: { job: "at-stage", fan: 12 } },
  { id: "columns", label: "both rows straight down: columns along the stage's front and in the crowd", shafts: { job: "floor" }, house: { job: "floor" } },
  { id: "point", label: "all sixteen on one point in the air over the front of the crowd", shafts: { job: KNOT }, house: { job: KNOT } },
  { id: "twin", label: "the point split in two, a knot on each side", shafts: { job: KNOT, twin: 7 }, house: { job: KNOT, twin: 7 } },
  { id: "across", label: "both rows across the room, the stage row lifted into a vault", shafts: { job: "cross-room", tiltFan: 34, tiltProfile: "ridge" }, house: { job: "cross-room" } },
  { id: "crown", label: "the stage row a crown over the stage, each shaft leaning further out than the one inside it", shafts: CROWN, house: null },
];
export const POSE_BY_ID: Record<string, BeamPose> = Object.fromEntries(BEAM_POSES.map((p) => [p.id, p]));

export interface BeamStep { at: number; rows: BeamRole[]; prog: string; args?: Partial<ProgArgs> }
export interface BeamDesign {
  id: string;
  label: string;
  classes: Cls[];
  /** each row's set-up (null: dark throughout) */
  rows: Record<BeamRole, BeamRow | null>;
  /** its steps over a phrase of `len` beats; `has` says whether the song carries a lane (a step that follows a lane
   *  the song lacks is written for the kick, or left out) */
  steps(cls: Cls, len: number, has: (lane: string) => boolean, tempo: number): BeamStep[];
  /** a lane the song must carry for it (the steps' kick) */
  needs?: string;
  note: string;
}

const BOTH: BeamRole[] = ["shafts", "house-shafts"];
const pose = (a: BeamAim, beats: number): Partial<ProgArgs> => ({ pose: rigPose(a), beats });

export const BEAM_DESIGNS: BeamDesign[] = [
  {
    id: "pillars", label: "all sixteen straight down, columns along the stage's front and standing in the crowd", classes: ["slow", "mid", "fast", "frantic"],
    rows: { shafts: { job: "floor", level: 1, slot: "white" }, "house-shafts": { job: "floor", level: 1, slot: "white" } },
    // nothing moves: the stage's columns pound with the kick and the crowd's answer on the snare
    steps: (_cls, _len, has) => [
      { at: 0, rows: ["shafts"], prog: "kick-pump" },
      { at: 0, rows: ["house-shafts"], prog: has("snare") ? "snare-flash" : "kick-pump" },
    ],
    note: "columns of light: the stage row straight down along the front of the stage and the house row straight down into the crowd, still, the stage's pounding with the kick and the crowd's flashing on the snare",
  },
  {
    id: "tent", label: "all sixteen meet at one point over the front of the crowd, the point splits in two, then they fly apart: the stage row up into a crown, the house row down into columns", classes: ["mid", "fast", "frantic"],
    rows: { shafts: { job: KNOT, level: 0.8, slot: "white" }, "house-shafts": { job: KNOT, level: 0.7, slot: "primary" } },
    steps: (_cls, len) => [
      { at: 0, rows: BOTH, prog: "kick-pump" },
      { at: len / 2, rows: BOTH, prog: "aim-pose", args: pose({ job: KNOT, twin: 7 }, 4) },
      // (the stage row leaves the knot upward: brought down into columns from here its inner shafts swing through the
      // wide camera's line, 1.3 m from the lens on the first tour)
      { at: len - 8, rows: ["shafts"], prog: "aim-pose", args: pose(CROWN, 2) },
      { at: len - 8, rows: ["house-shafts"], prog: "aim-pose", args: pose({ job: "floor" }, 2) },
    ],
    note: "a knot of light: both rows gathered on one point in the air over the front of the crowd, level with the stage's truss, so the shafts cross there and run on; at the phrase's middle the point splits into a knot on each side, and two bars from its end they fly apart, the stage row up into a crown and the house row down into columns",
  },
  {
    id: "weave", label: "the stage row raked out over the crowd and criss-crossed, the house row raked back at the stage, crossing overhead", classes: ["mid", "fast", "frantic"],
    rows: { shafts: { job: "over-crowd", fan: 10, profile: "zig", level: 0.75, slot: "primary" }, "house-shafts": { job: "at-stage", level: 0.6, slot: "secondary" } },
    steps: (_cls, len, has) => {
      const out: BeamStep[] = [{ at: 0, rows: ["shafts"], prog: "kick-pump" }, { at: 0, rows: ["house-shafts"], prog: has("snare") ? "snare-hits" : "kick-soft" }];
      // every two bars each of the stage's shafts swings through its neighbour: the comb's other phase, and back
      for (let at = 8, i = 0; at < len; at += 8, i++) out.push({ at, rows: ["shafts"], prog: "aim-pose", args: pose({ job: "over-crowd", fan: 10, profile: i % 2 ? "zig" : "weave" }, 2) });
      out.push({ at: len / 2, rows: ["house-shafts"], prog: "aim-pose", args: pose({ job: "at-stage", fan: 12 }, 4) });
      return out;
    },
    note: "a weave over the room: the stage row raked out over the heads as a comb, neighbouring shafts leaning opposite ways, the house row raked back at the stage through them; every two bars each stage shaft swings through its neighbour, and at the middle the house row opens",
  },
  {
    id: "crown", label: "the stage row straight up, opening into a crown", classes: ["slow", "mid", "fast", "frantic"],
    rows: { shafts: { ...UP, level: 1, slot: "warm" }, "house-shafts": null },
    // one slow one-way move: from the phrase's second bar to two bars before its end the row opens, the outer shafts
    // furthest; the open crown lifts on the snare for its last bars
    steps: (_cls, len, has) => [
      { at: 0, rows: ["shafts"], prog: "kick-pump" },
      { at: len - 8, rows: ["shafts"], prog: "aim-pose", args: pose(CROWN, len - 12) },
      ...(has("snare") ? [{ at: len - 8, rows: ["shafts"] as BeamRole[], prog: "snare-hits" }] : []),
    ],
    note: "a crown over the stage: the stage row stands straight up and opens in one slow move through the phrase, each shaft leaning further out (and a little toward the house) than the one inside it, the open crown lifting on the snare",
  },
  {
    id: "steps", label: "one shaft at a time walking each row, a step on every hit of the kit", classes: ["mid", "fast", "frantic"], needs: "kick",
    rows: { shafts: { job: "over-crowd", level: 0.8, slot: "white" }, "house-shafts": { job: "floor", level: 1, slot: "white" } },
    steps: (_cls, len, has) => {
      const back = has("snare") ? "snare" : "kick";
      const out: BeamStep[] = [];
      // the stage row, raked out over the crowd, steps on the kick and turns round every two bars; the crowd's columns
      // step on the snare the other way
      for (let at = 0, i = 0; at < len; at += 8, i++) {
        out.push({ at, rows: ["shafts"], prog: "shaft-step", args: { lane: "kick", order: i % 2 ? "right-left" : "left-right", beats: Math.min(8, len - at) } });
        out.push({ at, rows: ["house-shafts"], prog: "shaft-step", args: { lane: back, order: i % 2 ? "left-right" : "right-left", beats: Math.min(8, len - at) } });
      }
      return out;
    },
    note: "single shafts in sequence: one shaft of each row lit at a time, the stage row raked out over the crowd and stepping across the stage on every kick, turning round every two bars, the crowd's columns stepping the other way on the snare",
  },
  {
    id: "searchlights", label: "the stage row straight up, neighbouring shafts leaning slowly opposite ways, crossing and uncrossing", classes: ["still", "slow"],
    rows: { shafts: { ...UP, tilt: 168, level: 0.85, slot: "white" }, "house-shafts": { job: "at-stage", level: 0.3, slot: "white" } },
    // a cycle about every ten seconds whatever the tempo, in whole bars
    steps: (_cls, _len, _has, tempo) => {
      const beats = Math.max(8, Math.min(32, 4 * Math.round((10 * tempo) / 60 / 4)));
      return [
        { at: 0, rows: ["shafts"], prog: "searchlight", args: { beats, value: 18 } },
        { at: 0, rows: ["house-shafts"], prog: "drift-tilt" },
      ];
    },
    note: "searchlights: the stage row straight up, neighbouring shafts leaning slowly out and in opposite ways so they cross and uncross about every ten seconds, the house row dim on the stage and drifting: the quiet songs', where the house row was never lit",
  },
];
export const BEAM_DESIGN_BY_ID: Record<string, BeamDesign> = Object.fromEntries(BEAM_DESIGNS.map((d) => [d.id, d]));

/** The roles of a look's use that set both rows up for a design (a dark row is named, so it is dark), their levels
 *  times `k`. */
export function designRoles(d: BeamDesign, k = 1): Partial<Record<RoleRef, Partial<RoleLook>>> {
  const row = (r: BeamRow | null) => lookRow(r ? { ...r, level: Math.round(Math.min(1, r.level * k) * 100) / 100 } : null);
  return { shafts: row(d.rows.shafts), "house-shafts": row(d.rows["house-shafts"]) };
}
/** The roles that set both rows in a named pose at a level. */
export function poseRoles(p: BeamPose, level: { shafts: number; house: number }, slot: Slot = "white"): Partial<Record<RoleRef, Partial<RoleLook>>> {
  return { shafts: lookRow({ ...p.shafts, level: level.shafts, slot }), "house-shafts": lookRow(p.house ? { ...p.house, level: level.house, slot } : null) };
}

/** The bar and beat of a section `at` beats past its bar `k` (null past its end). */
function spot(ctx: Ctx, k: number, at: number): { k: number; beat: number } | null {
  const n = (i: number) => ctx.reading.bars[ctx.bar + i]?.beats ?? 4;
  let rem = at;
  while (rem >= n(k) - 1e-9) { rem -= n(k); k++; if (k >= ctx.bars) return null; }
  return { k, beat: 1 + Math.max(0, rem) };
}

/** Write a design's steps into the section `b` wears, its phrase starting at the section's bar `k` and running `bars`
 *  bars. The look the section wears must already carry the design's set-up (`designRoles`). Returns what could not be
 *  placed (a move with another still travelling), for the caller to report. */
export function placeBeams(b: Frag, ctx: Ctx, d: BeamDesign, k = 0, bars = ctx.bars - k): string[] {
  let len = 0; for (let j = k; j < k + bars; j++) len += ctx.reading.bars[ctx.bar + j]?.beats ?? 4;
  const has = (lane: string) => ctx.song.lanes.has(lane);
  const missed: string[] = [];
  for (const st of d.steps(ctx.cls, len, has, ctx.song.tempo)) {
    const rows = st.rows.filter((r) => d.rows[r]);
    const x = spot(ctx, k, st.at);
    if (!x || !rows.length) { if (!x) missed.push(`${d.id}: ${st.prog} at ${st.at}`); continue; }
    b.on(rows, st.prog, { ...(st.args ?? {}), ...(x.beat !== 1 ? { beat: x.beat } : {}) }, x.k);
    if (!b.placed) missed.push(`${d.id}: ${st.prog} at ${st.at}`);
  }
  return missed;
}

/** A section's label for a design (not "design <id> @bar": that is a laser design's, which the dials lift the lasers
 *  for and a vocal design keeps clear of). */
export const beamTag = (d: Pick<BeamDesign, "id" | "label">, bar: number) => `beams ${d.id} @${bar}: ${d.label}`;

// ---------------------------------------------------------------- a design worn in a written passage

/** The bars a design takes of a passage, and how much longer than that a section may be and still be the design's
 *  whole (under four bars more is no phrase for the rows to come back to). */
export const BEAM_BARS = 8, BEAM_WHOLE = 4;
/** The beats a row's own way home takes, and the beats its fade takes before any travel: a row is dark before it
 *  moves. A look's aims leave its `transition` beats before its downbeat (one, two or four: looks.ts). */
export const BEAM_DARK = 2, BEAM_FADE = 0.5;
/** The beam the rows go back to (degrees): the beam class's own, as the scene's clusters have it at home. */
export const BEAM_HOME = 3;
/** A design's levels in the quiet classes: beside a ballad's candle-lit looks a row at a busy song's level would be
 *  the brightest thing in the room. */
export const BEAM_QUIET: Partial<Record<Cls, number>> = { still: 0.55, slow: 0.7 };
/** A laser design's phrase, named in a section's label or a layer's mark by the bar it starts at (four bars). */
const LASER_DESIGN_AT = /(?<!vocal )\bdesign [a-z-]+(?: back)? @(-?\d+)/g;

/** The bars a design would take of a written passage: its first section whole where that runs eight to eleven bars,
 *  its first eight where it runs on (0: the section is too short). */
export function beamSpan(f: Pick<Fragment, "sections">): number {
  const s = f.sections[0];
  return !s || s.bars < BEAM_BARS ? 0 : s.bars < BEAM_BARS + BEAM_WHOLE ? s.bars : BEAM_BARS;
}

/** Whether a written passage has room for a beam design: its first section runs the eight bars, and they hold no
 *  laser design's phrase, no vocal design, and no bar of the crowd camera's shot (from down in the crowd a raked
 *  shaft passes 2.4 m over the lens, and the wide shot a design is seen from cannot be had). */
export function beamRoom(f: Pick<Fragment, "sections" | "marks">, layers: Pick<Fragment, "marks">[] = [], crowd?: { bar: number; bars: number }): boolean {
  const s = f.sections[0], bars = beamSpan(f);
  if (!s || !bars) return false;
  if (crowd && crowd.bar < s.bar + bars && crowd.bar + crowd.bars > s.bar) return false;
  const said = [...f.sections.map((x) => x.label), ...(f.marks ?? []).map((m) => m.text), ...layers.flatMap((l) => (l.marks ?? []).map((m) => m.text))];
  if (said.some((t) => designIn(t))) return false;
  for (const t of said) for (const m of t.matchAll(LASER_DESIGN_AT)) { const at = Number(m[1]); if (at < s.bar + BEAM_BARS && at + 4 > s.bar) return false; }
  return true;
}

/** The beats a look's aims take to arrive (they leave that long before its downbeat). */
export const lookTravel = (use: Pick<import("./types.ts").LookUse, "look"> | undefined): number => (use ? LOOK_BY_ID[use.look]?.transition : undefined) ?? 2;

/** The cue that has both rows out before a look's aims leave for the downbeat of `bar`: faded out `travel` beats
 *  and half a beat before it (null where the show does not reach back that far). */
export function beamsOut(reading: Ctx["reading"], bar: number, travel: number, note: string): import("./types.ts").FragCue | null {
  let b = bar, back = travel + BEAM_FADE;
  while (back > 1e-9) { b--; const n = reading.bars[b]?.beats; if (n === undefined || reading.bars[b].i !== b) return null; back -= n; }
  return { bar: b, beat: 1 - back, roles: [...BEAM_ROLES], action: "intensity", params: { value: 0 }, duration_beats: BEAM_FADE, note };
}

const isBeam = (ref: string) => (BEAM_ROLES as readonly string[]).includes(ref.split(/[#:]/)[0]) || ref === "@beams";

/** Take the two rows out of whatever cues `frags` wrote for them from `from` beats before the downbeat of `bar` to
 *  `to` beats after it (a shape, a level, a move), but for a dip, which takes everything down together and gives it
 *  back. */
export function clearBeams(frags: Fragment[], reading: Ctx["reading"], bar: number, from: number, to: number): void {
  // (beats from the downbeat of `bar`, counted over the map's own bars)
  const rel = (c: { bar: number; beat: number }) => {
    let n = 0;
    if (c.bar >= bar) for (let k = bar; k < c.bar; k++) n += reading.bars[k]?.beats ?? 4;
    else for (let k = c.bar; k < bar; k++) n -= reading.bars[k]?.beats ?? 4;
    return n + c.beat - 1;
  };
  for (const x of frags) x.cues = x.cues.flatMap((c) => {
    if (!Array.isArray(c.roles) || c.action === "dip") return [c];
    const at = rel(c);
    if (at < -from - 1e-9 || at >= to - 1e-9) return [c];
    const left = c.roles.filter((ref) => !isBeam(ref));
    return left.length === c.roles.length ? [c] : left.length ? [{ ...c, roles: left }] : [];
  });
}

/** Wear a design on a written passage's first phrase (see the head of this file). `before`: the passage before with
 *  its layers. Returns null where the passage has no room, else what was worn: the bars it took, the rows it lit,
 *  whether it has its section whole, the bar the next look arrives on where the rows are left for it (they must be out
 *  before its aims leave: `beamsOut`), and what could not be placed. */
export function wearBeams(f: Fragment, layers: Fragment[], ctx: Ctx, d: BeamDesign, before: Fragment[] = [], crowd?: { bar: number; bars: number }): { bars: number; rows: BeamRole[]; whole: boolean; next?: number; missed: string[] } | null {
  if (!beamRoom(f, layers, crowd)) return null;
  const s = f.sections[0];
  const bars = beamSpan(f), whole = bars === s.bars;
  const rows = BEAM_ROLES.filter((r) => d.rows[r]);
  let len = 0; for (let j = 0; j < bars; j++) len += ctx.reading.bars[ctx.bar + j]?.beats ?? 4;
  // the first section's look lends the two rows; a use other sections wear too is copied, so only this one lends
  let key = s.look;
  if (f.sections.some((x, i) => i > 0 && x.look === key)) { key = `${s.look}~beams`; f.looks[key] = { ...f.looks[s.look] }; s.look = key; }
  const use = f.looks[key];
  use.wallAs ??= wallKey(use);
  use.roles = { ...(use.roles ?? {}), ...designRoles(d, BEAM_QUIET[ctx.cls] ?? 1) };
  use.lent = [...BEAM_ROLES];
  // (a row the look brings in later: it is the design's from the downbeat, and comes in at the look's level when the
  // look said, if that is after the phrase)
  const entered: Partial<Record<BeamRole, number>> = {};
  if (use.enter) { use.enter = { ...use.enter }; for (const r of BEAM_ROLES) { if (use.enter[r] !== undefined) entered[r] = use.enter[r]; delete use.enter[r]; } }
  // what the passage wrote for the two rows inside the phrase goes; a pulse or an accent that ran the section through
  // comes back when the rows do (an accent that follows a lane, only where that lane plays in what is left of the
  // section: Extreme Ways' crash-lift came back at bar 84 with no crash after it, and the rig warned)
  for (const ref of Object.keys(s.programmes) as RoleRef[]) {
    if (!isBeam(ref)) continue;
    const keep: string[] = [];
    for (const entry of s.programmes[ref]!) {
      const m = /^(.*?)(?:@(\d+))?$/.exec(entry)!;
      if (m[2] !== undefined && Number(m[2]) >= bars) { keep.push(entry); continue; }
      const pr = f.programmes[m[1]];
      if (!whole && m[2] === undefined && pr && pr.duration_beats === undefined && pr.every === undefined && (pr.action === "pulse" || pr.action === "accent")) {
        const follow = typeof pr.params.follow === "string" ? pr.params.follow : null;
        const t0 = ctx.reading.bars[s.bar + bars]?.start, t1 = ctx.reading.bars[s.bar + s.bars - 1]?.end;
        if (pr.action === "accent" && follow && (t0 === undefined || t1 === undefined || !laneHitIn(ctx, follow, t0, t1))) continue;
        keep.push(`${m[1]}@${bars}`);
      }
    }
    if (keep.length) s.programmes[ref] = keep; else delete s.programmes[ref];
  }
  // and what a cue does to them, the passage's own, a layer's, or one the passage before wrote that lands in the
  // phrase or on the rows' way in (the kit's entry flashes the shafts kick by kick)
  const travel = lookTravel(use);
  clearBeams([...before, f, ...layers], ctx.reading, s.bar, travel + BEAM_FADE, len);
  // out of the dark: both rows faded out before the look's aims leave, so they travel to the set-up unlit
  const out = ctx.prev !== undefined ? beamsOut(ctx.reading, s.bar, travel, `beams ${d.id}: the rows go out, to travel to their set-up unlit`) : null;
  if (out) f.cues.push(out);
  // the design's steps, placed as a treatment places its own
  const b = Frag.resume(f, ctx, 0);
  const missed = placeBeams(b, ctx, d, 0, bars);
  // the rows leave as they came: out before whatever moves them next begins to. The way home takes its two beats; a
  // look that follows in the same passage, its own travel; the next passage's is not written yet, so the caller has
  // them out for it (`next`)
  const after = f.sections.find((x) => x !== s && x.bar === s.bar + s.bars);
  const leave = whole && after ? lookTravel(f.looks[after.look]) : BEAM_DARK;
  const x = spot(ctx, 0, len - leave - BEAM_FADE);
  if (x) b.on(rows, "out", { beats: BEAM_FADE, ...(x.beat !== 1 ? { beat: x.beat } : {}) }, x.k);
  if (!whole) {
    // the hand-back: home unlit, lit again as the look has them (a row it brings in later, when it says)
    b.on([...BEAM_ROLES], "restore", { beats: BEAM_DARK, pose: { angle: BEAM_HOME } }, bars);
    if (!b.placed) missed.push(`${d.id}: the way home`);
    const later = BEAM_ROLES.filter((r) => (entered[r] ?? 0) > bars);
    const now = BEAM_ROLES.filter((r) => !later.includes(r));
    if (now.length) b.on(now, "relight", { beats: 1 }, bars);
    for (const r of later) if (entered[r]! < s.bars) b.on(r, "relight", { beats: 0 }, entered[r]!);
  }
  b.tag(beamTag(d, s.bar));
  b.done();
  (f.shots ??= []).push({ bar: s.bar, bars, preset: "wide", note: `shot: wide for the beams' ${d.id} (the house trusses are out of every other frame)` });
  return { bars, rows, whole, ...(whole && !after ? { next: s.bar + s.bars } : {}), missed };
}

/** The cue that brings rows a design left opened back to the class's own beam, on a downbeat where no look of a
 *  design's arrives. */
export function beamsHome(bar: number): import("./types.ts").FragCue {
  return { bar, beat: 1, roles: [...BEAM_ROLES], action: "aim", params: { angle: BEAM_HOME }, duration_beats: 2, note: "the beams back at their own width after a design" };
}
