// The dials as cues (the broad audit's item 4, docs/AUDIT-2026-11-11-BROAD.md Q2; the owner's pick of it,
// 2026-11-12 "Go with your pick", and again on 2026-11-15: "we do 1, 3, 4, 5"). The rig page has eight sliders and a
// generated show moved one of them, the haze, by its look's name: the haze's structure, the bloom, the exposure and
// the lasers' power were one number for the whole song. Here each follows the music, passage by passage:
//
//   haze        the look's own density, thickened by the passage's level: a loud passage's beams stand in thicker air
//   structure   the haze's churn and its wind by the passage's drive: still air under a ballad, churn under a heavy
//               passage
//   lasers      the lasers' power up where they are the moment: a solo, and the phrase a big design takes. (A part
//               played note by note and the voice's glide were tried as well: in the quiet songs one of them is
//               on in nearly every passage, and the lasers were up for 94 to 100% of the song: a louder setting,
//               not a dial that follows anything)
//   bloom       a softer glow in a quiet passage, the look's own on a loud one
//   exposure    a slow ramp, a few percent, with the song's arc: up to the loud passages and most at the climax
//
// The owner's standing note on dynamics (2026-11-11): "i generally don't think that there are many areas where there
// is too MUCH going on, so we don't want to skew towards making things calmer overall". So every dial only adds to
// where the shows sit: the quietest passage has the haze, the lasers and the exposure it had, and the loudest the
// bloom it had. What the audit proposed the other way (thin air for a quiet passage, the lasers down under the
// heads, a crisper bloom on a drop) is not written.
//
// Written as flat cues beside the sections: a flat `haze` cue on a section's downbeat wins over its look's (the rig
// sorts it after), and `grade` is the rig's cue for the lasers' power, the bloom and the exposure (rig/src/cues.ts).
// `generateShow(map, { dials: false })` writes the show without them, byte for byte as it was.
import type { Cls } from "../library/types.ts";
import type { Placement } from "../library/index.ts";
import type { Passage } from "./passages.ts";

/** The look's haze density times this: at the song's quietest and at its loudest; and the thickest it is made (the
 *  hand-written sheets' own top). */
export const HAZE_QUIET = 1, HAZE_LOUD = 1.4, HAZE_TOP = 0.055;
/** The haze's structure (0 = uniform; every look's is 0.6) and its wind (times the look's) at no drive and at full. */
export const STRUCTURE_STILL = 0.4, STRUCTURE_CHURN = 0.85, WIND_STILL = 0.4, WIND_CHURN = 1.8;
/** The lasers' power, times the sheet's, where they carry the passage or the phrase. */
export const LASER_LEAD = 1.25;
/** The bloom's strength at the song's quietest and at its loudest (the sheets' own is 0.5). */
export const BLOOM_QUIET = 0.66, BLOOM_LOUD = 0.5;
/** The exposure at the song's quietest and loudest passages, and at its climax. */
export const EXPOSURE_QUIET = 1, EXPOSURE_LOUD = 1.05, EXPOSURE_CLIMAX = 1.07;
/** The beats the air takes to change, the grade's fade, and the least an exposure ramp takes (the rig asks four). */
export const HAZE_BEATS = 8, GRADE_BEATS = 4, EXPOSURE_BEATS = 16;
/** The bars a big design's phrase runs (designs.ts: each takes a whole phrase). */
export const DESIGN_BARS = 4;
/** The drive the dials take for a passage of the quiet classes (motion.ts gives them none), by its level. */
export const QUIET_DRIVE: Partial<Record<Cls, number>> = { still: 0.15, slow: 0.3 };
/** The layers with which the lasers are the passage's moment: a solo's. */
export const LASER_LAYERS = ["solo.figures", "solo.stabs"];

export interface Dials { haze: number; structure: number; wind: number; laser: number; bloom: number; exposure: number }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, x: number) => a + (b - a) * clamp01(x);
const r2 = (x: number) => Math.round(x * 100) / 100;
const r4 = (x: number) => Math.round(x * 10000) / 10000;

/** How far a passage's level is believed (0..1): the level itself, pulled toward the middle where the song's
 *  loudness barely moves (size.ts `levelTrust`: such a song says little by its level). */
export function believed(level: number, trust: number): number {
  return clamp01(0.5 + (level - 0.5) * (0.5 + 0.5 * clamp01(trust)));
}

/** A passage's dials: `haze` and `wind` and `laser` are factors on the look's and the sheet's values, the rest are
 *  the values themselves. */
export function dialsFor(p: Pick<Passage, "level">, pl: Pick<Placement, "drive" | "layers" | "solo">, cls: Cls, trust: number, climax: boolean): Dials {
  const e = believed(p.level, trust);
  const drive = pl.drive ?? clamp01((QUIET_DRIVE[cls] ?? 0.3) + 0.3 * (p.level - 0.5));
  const lead = !!pl.solo || (pl.layers ?? []).some((l: string) => LASER_LAYERS.includes(l));
  return {
    haze: r2(mix(HAZE_QUIET, HAZE_LOUD, e)),
    structure: r2(mix(STRUCTURE_STILL, STRUCTURE_CHURN, drive)),
    wind: r2(mix(WIND_STILL, WIND_CHURN, drive)),
    laser: lead ? LASER_LEAD : 1,
    bloom: r2(mix(BLOOM_QUIET, BLOOM_LOUD, e)),
    exposure: climax ? EXPOSURE_CLIMAX : r2(mix(EXPOSURE_QUIET, EXPOSURE_LOUD, e)),
  };
}

interface SheetLook { haze?: { density?: number; wind?: number[] } }
interface SheetSection { bar: number; bars: number; look: string; label?: string }
/** A big design's phrase as a passage's label names it (passages.ts: `design orbit @85`, `design cascade back @41`);
 *  not a vocal design's (`vocal design ribbon @88`, vocals.ts): it stands at the power the owner judged it at. */
const DESIGN_AT = /(?<!vocal )\bdesign [a-z-]+(?: back)? @(-?\d+)/g;
export interface DialCue { bar: number; beat: number; action: "haze" | "grade"; params: Record<string, unknown>; duration_beats: number; note: string; fixtures: string[] }

/** The dial cues of a written show: for each passage a haze cue on each of its sections' downbeats (the look's own
 *  density times the passage's), and a grade cue where the lasers' power, the bloom or the exposure change; and
 *  the lasers lifted for the phrase of a big design (named in its section's label). `beatsOf(bar)`: the beats in a bar (an exposure ramp is never
 *  written shorter than the rig takes). */
export function dialCues(
  sheet: { look?: { laser_power?: number; bloom?: number; exposure?: number }; looks?: Record<string, SheetLook>; sections?: SheetSection[] },
  passages: Passage[], placements: Placement[], cls: Cls, trust: number, climax: Passage | null,
  beatsOf: (bar: number) => number = () => 4,
): { cues: DialCue[]; dials: Dials[] } {
  const cues: DialCue[] = [], dials: Dials[] = [];
  const base = sheet.look?.laser_power ?? 0;
  const sections = [...(sheet.sections ?? [])].sort((a, b) => a.bar - b.bar);
  // the designs' phrases, from what the sections' labels say of them
  const designs = [...new Set(sections.flatMap((s) => [...(s.label ?? "").matchAll(DESIGN_AT)].map((m) => Number(m[1]))))].sort((a, b) => a - b);
  // what is in force as each passage begins: the sheet's own values at the top
  let laserNow = 1, bloomNow = sheet.look?.bloom ?? 0.5, exposureNow = sheet.look?.exposure ?? 1;
  passages.forEach((p, i) => {
    const pl = placements[i];
    const d = dialsFor(p, pl, pl.cls ?? cls, trust, p === climax);
    dials.push(d);
    const end = p.bar + p.bars;
    const why = `dials: level ${p.level.toFixed(2)}${pl.drive !== undefined ? `, drive ${pl.drive}` : ""}`;
    // the air: every section of the passage that sets the haze, by its own look's density
    for (const s of sections) {
      if (s.bar < p.bar || s.bar >= end) continue;
      const lh = sheet.looks?.[s.look]?.haze;
      if (!lh || typeof lh.density !== "number") continue;
      const wind = (lh.wind ?? [0.5, 0.1, 0.3]).map((w) => r2(w * d.wind));
      let beats = 0;
      for (let b = s.bar; b < s.bar + s.bars && beats < HAZE_BEATS; b++) beats += beatsOf(b);
      cues.push({ bar: s.bar, beat: 1, action: "haze", params: { density: r4(Math.max(lh.density, Math.min(HAZE_TOP, lh.density * d.haze))), structure: d.structure, wind }, duration_beats: Math.min(HAZE_BEATS, beats), note: `${why}: haze x${d.haze}, structure ${d.structure}, wind x${d.wind}`, fixtures: ["haze"] });
    }
    // the grade: the lasers and the bloom where they change, on the passage's downbeat
    const grade: Record<string, unknown> = {};
    if (base > 0 && laserNow !== d.laser) grade.laser_power = r2(base * d.laser);
    if (bloomNow !== d.bloom) grade.bloom = d.bloom;
    if (Object.keys(grade).length) cues.push({ bar: p.bar, beat: 1, action: "grade", params: grade, duration_beats: GRADE_BEATS, note: `${why}:${grade.laser_power !== undefined ? (d.laser !== 1 ? " the lasers carry it" : " the lasers back to the sheet's") : ""}${grade.laser_power !== undefined && grade.bloom !== undefined ? "," : ""}${grade.bloom !== undefined ? ` bloom ${d.bloom}` : ""}`, fixtures: ["grade"] });
    laserNow = d.laser; bloomNow = d.bloom;
    // the exposure: a slow ramp over the passage's first bars, and only where the passage is long enough for one
    let room = 0;
    for (let b = p.bar; b < end && room < EXPOSURE_BEATS; b++) room += beatsOf(b);
    if (exposureNow !== d.exposure && room >= EXPOSURE_BEATS / 2) {
      cues.push({ bar: p.bar, beat: 1, action: "grade", params: { exposure: d.exposure }, duration_beats: Math.min(EXPOSURE_BEATS, room), note: `${why}: exposure ${d.exposure}${p === climax ? " (the climax)" : ""}`, fixtures: ["grade"] });
      exposureNow = d.exposure;
    } else d.exposure = exposureNow;      // as it was, or too short a passage to ramp in: it keeps what it had
    // a big design's phrase: the lasers lifted for it, and back where the passage goes on after it
    if (base > 0 && d.laser === 1) for (const bar of designs) {
      if (bar < p.bar || bar >= end) continue;
      if (laserNow !== LASER_LEAD) cues.push({ bar, beat: 1, action: "grade", params: { laser_power: r2(base * LASER_LEAD) }, duration_beats: GRADE_BEATS, note: "dials: a design's phrase, the lasers carry it", fixtures: ["grade"] });
      laserNow = LASER_LEAD;
      const back = bar + DESIGN_BARS;
      if (back < end && !designs.includes(back)) { cues.push({ bar: back, beat: 1, action: "grade", params: { laser_power: r2(base) }, duration_beats: GRADE_BEATS, note: "dials: the design is over", fixtures: ["grade"] }); laserNow = 1; }
    }
  });
  return { cues, dials };
}
