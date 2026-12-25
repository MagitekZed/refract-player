// The taste rules (docs/TASTE.md) compiled as gates with teeth: every planned sheet passes through them, and
// each is proven by a test that reintroduces the bug it guards and watches it go red on its own assertion.
import { isMechanical, type Cue, type CueSheet } from "./cues.ts";
import { kitActive, type SongMap } from "./map.ts";
import { BeatGrid } from "./grid.ts";
import { CAMERA_PRESETS, CAMERA_SPEED, FIXTURE_CLASSES, JOBS, JOBS_OF, POSE_LIMITS, TARGETS, poseFromParams, travelSeconds, type FixtureClass, type Pose } from "./fixtures.ts";
import { barPattern } from "./pulse.ts";

export class GateError extends Error {
  violations: string[];
  constructor(violations: string[]) {
    super(`${violations.length} taste-rule violation${violations.length === 1 ? "" : "s"}:\n  ${violations.join("\n  ")}`);
    this.name = "GateError";
    this.violations = violations;
  }
}

interface Ctx { sheet: CueSheet; map: SongMap; grid: BeatGrid }
type Gate = (ctx: Ctx) => string[];

const label = (c: Cue) => `bar ${c.bar} beat ${c.beat} ${c.action} [${c.fixtures.join(",")}]`;
const num = (v: unknown): number | undefined => (typeof v === "number" && isFinite(v) ? v : undefined);
const allCues = (s: CueSheet) => [...s.cues, ...s.camera];

export const WALL_MAX = 0.3;
export const HAZE_MAX = 0.06;
export const WASH_MAX = 0.7;
export const INTENSITY_MAX = 1.6;
const PULSE_SUBDIVISIONS = new Set([1, 2, 3, 4, 6]);
const BANNED_PARAMS = new Set(["jitter", "random", "humanize", "wobble", "offset_ms", "offset_s", "phase_offset", "left", "right", "side", "pair", "head", "member", "per_fixture"]);

/** Mirrored pairs are exact: a cue addresses whole classes, never a side, a pair or a head, and its params
 *  carry nothing per member. */
export const gateMirroredPairs: Gate = ({ sheet }) => {
  const v: string[] = [];
  for (const c of allCues(sheet)) {
    if (!c.fixtures.length) v.push(`mirrored-pairs: ${label(c)} addresses nothing`);
    for (const f of c.fixtures) {
      if (!TARGETS.has(f)) v.push(`mirrored-pairs: ${label(c)} addresses "${f}", not a fixture class`);
    }
    if (new Set(c.fixtures).size !== c.fixtures.length) v.push(`mirrored-pairs: ${label(c)} lists a class twice`);
    for (const k of Object.keys(c.params)) if (["left", "right", "side", "pair", "head", "member", "per_fixture"].includes(k)) v.push(`mirrored-pairs: ${label(c)} carries a per-member param "${k}"`);
    const only = (t: string) => { if (c.fixtures.some((f) => f !== t)) v.push(`mirrored-pairs: ${label(c)} must address only "${t}"`); };
    if (c.action === "haze") only("haze");
    if (c.action === "camera") only("camera");
    if (c.action === "wall") only("wall");
    if ((c.action === "aim" || c.action === "laser" || c.action === "pulse" || c.action === "accent" || c.action === "texture") && c.fixtures.includes("wall")) v.push(`mirrored-pairs: ${label(c)}: the wall neither moves nor pumps`);
  }
  return v;
};

/** No per-element jitter: nothing random or humanised, one value per (time, action, class), pulses on whole
 *  subdivisions, accents on the 8th grid. */
export const gateNoJitter: Gate = ({ sheet, grid }) => {
  const v: string[] = [];
  const seen = new Map<string, string>();
  for (const c of allCues(sheet)) {
    for (const k of Object.keys(c.params)) if (BANNED_PARAMS.has(k) && !["left", "right", "side", "pair", "head", "member", "per_fixture"].includes(k)) v.push(`no-jitter: ${label(c)} carries "${k}"`);
    if (c.action === "pulse") {
      const sub = num(c.params.subdivision);
      if (sub === undefined || !PULSE_SUBDIVISIONS.has(sub)) v.push(`no-jitter: ${label(c)} pulses at subdivision ${String(c.params.subdivision)}, not a whole division of the beat`);
    }
    if (c.action === "accent" && Math.abs((c.beat - 1) * 2 - Math.round((c.beat - 1) * 2)) > 1e-6) v.push(`no-jitter: ${label(c)} accent off the 8th grid`);
    if (!grid.has(c.bar)) continue;
    const t = grid.timeAt(c.bar, c.beat).toFixed(4);
    const channel = c.action === "pulse" ? String(c.params.channel ?? "intensity") : "";
    for (const f of c.fixtures) {
      const key = `${t}|${c.action}|${channel}|${f}`;
      const val = JSON.stringify(c.params);
      const prev = seen.get(key);
      if (prev !== undefined && prev !== val) v.push(`no-jitter: ${label(c)} conflicts with another ${c.action} on ${f} at the same beat`);
      seen.set(key, val);
    }
  }
  return v;
};

/** Beat-sacred arrivals: every cue sits on a gridded bar, on the 16th / triplet grid inside it. */
export const gateBeatSacred: Gate = ({ sheet, grid }) => {
  const v: string[] = [];
  for (const c of allCues(sheet)) {
    if (!grid.has(c.bar)) { v.push(`beat-sacred: ${label(c)} is on a bar with no grid`); continue; }
    const n = grid.bar(c.bar).beats.length;
    if (!(c.beat >= 1 && c.beat < n + 1)) v.push(`beat-sacred: ${label(c)}: bar ${c.bar} has ${n} beats`);
    if (Math.abs((c.beat - 1) * 12 - Math.round((c.beat - 1) * 12)) > 1e-6) v.push(`beat-sacred: ${label(c)} is off the 16th / triplet grid`);
    const d = c.duration_beats ?? 0;
    if (!(isFinite(d) && d >= 0)) v.push(`beat-sacred: ${label(c)} has a bad duration`);
    if (isMechanical(c) && c.params.preset !== true && d < 1 && c.action !== "camera") v.push(`beat-sacred: ${label(c)} is mechanical but given less than a beat to land`);
  }
  return v;
};

/** Lookahead per fixture class: a mechanical move starts early enough for its class's slew to land it on the
 *  beat, and never before that class's previous arrival. The camera creep is mechanical too. */
export const gateLookahead: Gate = ({ sheet, grid }) => {
  const v: string[] = [];
  const state = new Map<string, { pose: Pose; arrival: number }>();
  const mech = sheet.cues.filter(isMechanical).filter((c) => grid.has(c.bar)).map((c) => ({ c, t: grid.timeAt(c.bar, c.beat) })).sort((a, b) => a.t - b.t);
  for (const { c, t } of mech) {
    const pose = poseFromParams(c.params);
    const d = c.duration_beats ?? 0;
    for (const f of c.fixtures) {
      if (!(FIXTURE_CLASSES as readonly string[]).includes(f)) continue;   // the mirrored-pairs gate names it
      const cls = f as FixtureClass;
      const prev = state.get(f);
      if (c.params.preset === true) {
        if (prev) v.push(`lookahead: ${label(c)} is a preset but ${f} has already moved`);
        state.set(f, { pose, arrival: t });
        continue;
      }
      const needed = travelSeconds(cls, prev?.pose ?? null, pose);
      const start = grid.timeOfCoord(grid.coord(c.bar, c.beat) - d);
      if (t - start + 1e-6 < needed) v.push(`lookahead: ${label(c)}: ${f} needs ${needed.toFixed(2)} s of travel, has ${(t - start).toFixed(2)} s (duration_beats ${d})`);
      if (prev && start + 1e-6 < prev.arrival) v.push(`lookahead: ${label(c)}: ${f} would have to start ${(prev.arrival - start).toFixed(2)} s before its previous arrival`);
      state.set(f, { pose, arrival: t });
    }
  }
  let camPos: [number, number, number] = CAMERA_PRESETS.wide.pos;
  let camLast = -Infinity;
  const cam = sheet.camera.filter((c) => grid.has(c.bar)).map((c) => ({ c, t: grid.timeAt(c.bar, c.beat) })).sort((a, b) => a.t - b.t);
  for (const { c, t } of cam) {
    const preset = typeof c.params.preset === "string" ? CAMERA_PRESETS[c.params.preset] : undefined;
    const toward = num(c.params.toward);
    const crept = preset && toward !== undefined ? ([0, 1, 2].map((i) => preset.pos[i] + toward * (preset.look[i] - preset.pos[i])) as [number, number, number]) : undefined;
    const to = (Array.isArray(c.params.to) ? (c.params.to as [number, number, number]) : crept ?? preset?.pos) ?? camPos;
    if (c.params.move === "creep") {
      const d = c.duration_beats ?? 0;
      const start = grid.timeOfCoord(grid.coord(c.bar, c.beat) - d);
      const dist = Math.hypot(to[0] - camPos[0], to[1] - camPos[1], to[2] - camPos[2]);
      if (t - start + 1e-6 < dist / CAMERA_SPEED) v.push(`lookahead: ${label(c)}: the camera needs ${(dist / CAMERA_SPEED).toFixed(2)} s to creep ${dist.toFixed(2)} m, has ${(t - start).toFixed(2)} s`);
      if (start + 1e-6 < camLast) v.push(`lookahead: ${label(c)}: the creep would start before the previous camera move`);
    } else if (c.params.move !== "cut") v.push(`lookahead: ${label(c)}: the camera only creeps or cuts`);
    camPos = to; camLast = t;
  }
  return v;
};

/** Motion limits: an aim is a job of the design doc (one the role asks for) plus a spread inside its range, never a
 *  pan or a tilt (positions are the scene's); no fan pump above two hits a beat (a mechanical twitch); no direction
 *  reversal of a class within two beats. */
export const gateMotionLimits: Gate = ({ sheet, grid }) => {
  const v: string[] = [];
  const last = new Map<string, { pan: number; t: number; delta: number }>();
  const mech = sheet.cues.filter((c) => c.action === "aim" || c.action === "laser").filter((c) => grid.has(c.bar)).map((c) => ({ c, t: grid.timeAt(c.bar, c.beat) })).sort((a, b) => a.t - b.t);
  for (const { c, t } of mech) {
    const p = poseFromParams(c.params);
    if (!(JOBS as readonly string[]).includes(p.job)) v.push(`motion-limits: ${label(c)} aims at ${JSON.stringify(c.params.job)}, not a job (${JOBS.join(", ")})`);
    else for (const f of c.fixtures) if ((FIXTURE_CLASSES as readonly string[]).includes(f) && !JOBS_OF[f as FixtureClass].includes(p.job)) v.push(`motion-limits: ${label(c)} asks ${f} for job "${p.job}", which the role never asks for (${JOBS_OF[f as FixtureClass].join(", ")})`);
    for (const k of ["pan", "tilt"]) if (c.params[k] !== undefined) v.push(`motion-limits: ${label(c)} carries a ${k}: positions are the scene's, an aim is a job and a spread`);
    const pan = p.fan;
    if (Math.abs(pan) > POSE_LIMITS.fan) v.push(`motion-limits: ${label(c)} fans ${pan}°, beyond ±${POSE_LIMITS.fan}`);
    if (p.spread !== undefined && (p.spread < POSE_LIMITS.spread[0] || p.spread > POSE_LIMITS.spread[1])) v.push(`motion-limits: ${label(c)} spreads ${p.spread}°, outside ${POSE_LIMITS.spread.join("..")}`);
    for (const f of c.fixtures) {
      const prev = last.get(f);
      if (prev) {
        const delta = pan - prev.pan;
        if (delta !== 0 && prev.delta !== 0 && Math.sign(delta) !== Math.sign(prev.delta) && t - prev.t < 2 * grid.beatSeconds(c.bar)) v.push(`motion-limits: ${label(c)}: ${f} reverses direction within two beats (twitch)`);
        last.set(f, { pan, t, delta });
      } else last.set(f, { pan, t, delta: 0 });
    }
  }
  for (const c of sheet.cues) {
    if (c.action === "pulse" && c.params.channel === "fan" && (num(c.params.subdivision) ?? 0) > 2) v.push(`motion-limits: ${label(c)} pumps the fan at ${String(c.params.subdivision)} a beat: metal cannot, that is a twitch`);
  }
  return v;
};

/** Near-black canvas: the wall stays low, haze stays thin, the fill never runs full, nothing floods every class
 *  at once and no level runs past the accent ceiling. */
export const gateNearBlack: Gate = ({ sheet }) => {
  const v: string[] = [];
  for (const c of allCues(sheet)) {
    if (c.fixtures.some((f) => f === "all" || f === "*")) v.push(`near-black: ${label(c)} floods every class`);
    if (c.action === "wall") { const i = num(c.params.intensity); if (i !== undefined && i > WALL_MAX) v.push(`near-black: ${label(c)} runs the wall at ${i} (max ${WALL_MAX})`); }
    if (c.action === "haze") { const h = num(c.params.density); if (h !== undefined && h > HAZE_MAX) v.push(`near-black: ${label(c)} sets haze ${h} (max ${HAZE_MAX})`); }
    if (c.action === "intensity") {
      const i = num(c.params.value) ?? 1;
      if (i < 0 || i > INTENSITY_MAX) v.push(`near-black: ${label(c)} level ${i} outside 0..${INTENSITY_MAX}`);
      if (c.fixtures.includes("wash") && i > WASH_MAX) v.push(`near-black: ${label(c)} runs the wash at ${i} (max ${WASH_MAX})`);
    }
    if (c.action === "accent") { const g = num(c.params.gain); if (g === undefined || g < 0 || g > INTENSITY_MAX - 1) v.push(`near-black: ${label(c)} accent gain ${String(c.params.gain)} outside 0..${INTENSITY_MAX - 1}`); }
    if (c.action === "pulse" && c.params.channel !== "fan") { const d = num(c.params.depth); if (d === undefined || d < 0 || d > 1) v.push(`near-black: ${label(c)} pump depth ${String(c.params.depth)} outside 0..1`); }
  }
  return v;
};

/** A fast song gets a fast show, slow things go still: every pump runs at the bar's own subdivision, every
 *  texture at the bar's hats rate, and nothing in the pulse layer touches a bar whose kit is out. */
export const gateKitHonoured: Gate = ({ sheet, map, grid }) => {
  const v: string[] = [];
  const coveredBars = (c: Cue): number[] => {
    const out: number[] = [];
    let left = c.duration_beats ?? 0;
    for (let b = c.bar; left > 0 && grid.has(b); b++) { out.push(b); left -= grid.bar(b).beats.length; }
    if (!out.length) out.push(c.bar);
    return out;
  };
  for (const c of sheet.cues) {
    if (c.action === "pulse" || c.action === "texture") {
      for (const b of coveredBars(c)) {
        if (!grid.has(b)) continue;
        if (!kitActive(map, b)) { v.push(`kit: ${label(c)} runs over bar ${b}, where the kit is out`); continue; }
        const p = barPattern(map, b);
        if (c.action === "pulse" && num(c.params.subdivision) !== p.sub) v.push(`kit: ${label(c)} pumps at ${String(c.params.subdivision)} a beat over bar ${b}, whose kick plays ${p.sub ?? "no pattern"}`);
        if (c.action === "texture" && num(c.params.rate) !== p.hatsRate) v.push(`kit: ${label(c)} textures at ${String(c.params.rate)} a beat over bar ${b}, whose hats play ${p.hatsRate ?? "no pattern"}`);
      }
    }
    if (c.action === "accent" && grid.has(c.bar) && !kitActive(map, c.bar)) v.push(`kit: ${label(c)} accents a bar where the kit is out`);
  }
  return v;
};

export const GATES: Record<string, Gate> = {
  "mirrored-pairs": gateMirroredPairs,
  "no-jitter": gateNoJitter,
  "beat-sacred": gateBeatSacred,
  "lookahead": gateLookahead,
  "motion-limits": gateMotionLimits,
  "near-black": gateNearBlack,
  "kit": gateKitHonoured,
};

/** Run every gate; throw a GateError naming each violation. */
export function runGates(sheet: CueSheet, map: SongMap): void {
  const ctx: Ctx = { sheet, map, grid: new BeatGrid(map.grid.bars) };
  const violations: string[] = [];
  for (const gate of Object.values(GATES)) violations.push(...gate(ctx));
  if (violations.length) throw new GateError(violations);
}
