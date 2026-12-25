// The structure layer: each section picks a look (palette + vocabulary) from its relative tags and its
// measured weight; phrases schedule development (one element per phrase, long stretches must introduce);
// identity letters repeat the frame (the element order, the base pose) and vary the content (palette
// variant, the next pose). It also writes the camera track (cut on a change of preset, one creep per cut).
import type { Cue, LookBlock, Palette } from "./cues.ts";
import { kitActive, trajOf, type MapSection, type SongMap } from "./map.ts";
import type { BeatGrid } from "./grid.ts";
import {
  CAMERA_PRESETS, COLOUR_SLOT, CREEP_TOWARD, ELEMENTS, POSES, STILL_ELEMENTS, travelSeconds, type FixtureClass, type Pose,
} from "./fixtures.ts";
import { DENSE_TAGS, FAST_TAGS, SLOW_TAGS, SPARSE_TAGS, VARIANTS, hasTag, scoreFamilies } from "./palette.ts";
import type { Rng } from "./seed.ts";

export interface StructureResult {
  looks: LookBlock[];
  cues: Cue[];
  camera: Cue[];
  /** bars inside a section whose tags say slow / calm (and whose drum density agrees) */
  slowBars: Set<number>;
  warnings: string[];
}

interface SectionStats { loud: number; dens: number; kitFrac: number; nBars: number }
interface Frame { rotation: number; variantBase: number; poseBase: number; occurrences: number; steps: Map<FixtureClass, number> }

const WASH_LEVEL = 0.5;          // the fill never runs full: the canvas stays near black
const MAX_LOOKAHEAD_BEATS = 64;

export function sectionStats(map: SongMap, s: MapSection): SectionStats {
  let loud = 0, dens = 0, kit = 0, n = 0;
  for (let i = s.bar_start; i <= s.bar_end; i++) {
    const t = trajOf(map, i);
    if (!t) continue;
    n++;
    loud += Math.max(-40, t.loudness_lufs ?? -40);
    dens += t.drum_density ?? 0;
    kit += kitActive(map, i) ? 1 : 0;
  }
  return n ? { loud: loud / n, dens: dens / n, kitFrac: kit / n, nBars: n } : { loud: -40, dens: 0, kitFrac: 0, nBars: 0 };
}

function percentile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const x = (sorted.length - 1) * q;
  const k = Math.floor(x);
  return k + 1 < sorted.length ? sorted[k] + (x - k) * (sorted[k + 1] - sorted[k]) : sorted[k];
}

/** The section's measured intensity against the song's own bars, 0..1, and whether it is still. The scale
 *  is the song's bar-level 15th to 90th percentile of loudness and drum density (over bars where the kit
 *  plays), so a quiet outro or a silent tail does not push every other section to the top. */
export function sectionWeights(map: SongMap): { weight: number; still: boolean }[] {
  const stats = map.structure.sections.map((s) => sectionStats(map, s));
  const kitBars = map.trajectory.filter((t) => kitActive(map, t.i));
  const pool = kitBars.length ? kitBars : map.trajectory;
  const louds = pool.map((t) => Math.max(-40, t.loudness_lufs ?? -40)).sort((a, b) => a - b);
  const denss = pool.map((t) => t.drum_density ?? 0).sort((a, b) => a - b);
  const scale = (v: number, sorted: number[]) => {
    const a = percentile(sorted, 0.15), b = percentile(sorted, 0.9);
    return b - a > 1e-9 ? Math.max(0, Math.min(1, (v - a) / (b - a))) : 0.5;
  };
  return stats.map((x) => {
    const still = x.kitFrac < 0.5;
    const loudN = scale(x.loud, louds);
    const densN = scale(x.dens, denss);
    const w = still ? 0.3 * loudN : 0.5 * loudN + 0.5 * densN;
    return { weight: Math.round(w * 100) / 100, still };
  });
}

/** Where a section develops: its phrase starts, a point every 8 bars inside longer stretches, and 4-bar
 *  sub-points only when a short section has more elements to bring in than points to bring them in on. */
export function developmentPoints(map: SongMap, grid: BeatGrid, s: MapSection, need: number): number[] {
  const pts = new Set<number>();
  if (grid.has(s.bar_start)) pts.add(s.bar_start);
  for (const pi of s.phrases ?? []) {
    const p = map.structure.phrases[pi];
    if (p && p.bar_start > s.bar_start && p.bar_start <= s.bar_end && grid.has(p.bar_start)) pts.add(p.bar_start);
  }
  const bounds = [...pts].sort((a, b) => a - b);
  bounds.push(s.bar_end + 1);
  for (let k = 0; k < bounds.length - 1; k++) {
    for (let b = bounds[k] + 8; b + 4 <= bounds[k + 1]; b += 8) if (grid.has(b)) pts.add(b);
  }
  if (pts.size < need) {
    for (let b = s.bar_start + 4; b <= s.bar_end - 2 && pts.size < need; b += 4) if (grid.has(b)) pts.add(b);
  }
  return [...pts].sort((a, b) => a - b);
}

function rotate<T>(a: T[], k: number): T[] { if (!a.length) return a; const r = ((k % a.length) + a.length) % a.length; return [...a.slice(r), ...a.slice(0, r)]; }
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

export function planStructure(map: SongMap, grid: BeatGrid, rng: Rng): StructureResult {
  const cues: Cue[] = [];
  const camera: Cue[] = [];
  const looks: LookBlock[] = [];
  const warnings: string[] = [];
  const slowBars = new Set<number>();
  const frames = new Map<string, Frame>();
  const weights = sectionWeights(map);

  // "slow" needs the measurement to agree with the tag: a section is slow only when its drum density also
  // sits below the song's median bar (One's double-kick interlude is tagged slow relative to the song; it is not)
  const kitDens = map.trajectory.filter((t) => kitActive(map, t.i)).map((t) => t.drum_density ?? 0).sort((a, b) => a - b);
  const medianDens = percentile(kitDens, 0.5);

  const lit = new Set<FixtureClass>();
  const curPose = new Map<FixtureClass, Pose>();
  const lastArrival = new Map<FixtureClass, number>();
  const curColour = new Map<FixtureClass, string>();
  let curPreset: string | null = null;

  const push = (c: Cue) => { cues.push({ layer: "structure", ...c }); };

  /** A mechanical aim that lands on (bar, 1): the move starts as many whole beats earlier as the class's travel
   *  needs, never before the class's previous arrival. The first aim of a class is a preset (the rig takes it
   *  before the song) when there is no room for the travel. The cue carries the pose as a job and a spread
   *  (`job`, `fan`, and `spread` for lasers) plus the pose's name; never a pan or a tilt. */
  const aim = (cls: FixtureClass, bar: number, pose: Pose, note?: string): boolean => {
    if (!POSES[cls].length) return false;
    const prev = curPose.get(cls) ?? null;
    if (prev && prev.name === pose.name) return false;
    const tA = grid.timeAt(bar, 1);
    const coord = grid.coord(bar, 1);
    const needed = travelSeconds(cls, prev, pose);
    let d = 1;
    while (d < MAX_LOOKAHEAD_BEATS && coord - d > 0 && tA - grid.timeOfCoord(coord - d) < needed) d++;
    const start = grid.timeOfCoord(coord - d);
    const params: Record<string, unknown> = { pose: pose.name, job: pose.job, fan: pose.fan };
    if (pose.spread !== undefined) params.spread = pose.spread;
    const first = !lastArrival.has(cls);
    if (first && (coord - d <= 0 || tA - start < needed)) {
      push({ bar, beat: 1, fixtures: [cls], action: cls === "laser" ? "laser" : "aim", params: { ...params, preset: true }, duration_beats: 0, easing: "inout", note: note ?? "preset: the rig takes this pose before the song starts" });
    } else {
      const prevArrival = lastArrival.get(cls) ?? -Infinity;
      if (start + 1e-9 < prevArrival || tA - start + 1e-9 < needed) {
        warnings.push(`bar ${bar}: ${cls} cannot reach pose "${pose.name}" in time (needs ${needed.toFixed(2)} s, previous arrival ${(tA - prevArrival).toFixed(2)} s earlier); pose kept`);
        return false;
      }
      push({ bar, beat: 1, fixtures: [cls], action: cls === "laser" ? "laser" : "aim", params, duration_beats: d, easing: "inout", note });
    }
    curPose.set(cls, pose);
    lastArrival.set(cls, tA);
    return true;
  };

  const colour = (cls: FixtureClass, bar: number, hex: string) => {
    if (curColour.get(cls) === hex) return;
    push({ bar, beat: 1, fixtures: [cls], action: "colour", params: { hex }, duration_beats: 0 });
    curColour.set(cls, hex);
  };
  const level = (cls: FixtureClass) => (cls === "wash" ? WASH_LEVEL : 1);
  const enter = (cls: FixtureClass, bar: number, note?: string) => {
    push({ bar, beat: 1, fixtures: [cls], action: "intensity", params: { value: level(cls) }, duration_beats: 0, easing: "linear", note });
    lit.add(cls);
  };
  const leave = (cls: FixtureClass, bar: number) => {
    push({ bar, beat: 1, fixtures: [cls], action: "intensity", params: { value: 0 }, duration_beats: 0, easing: "linear" });
    lit.delete(cls);
  };

  map.structure.sections.forEach((s, si) => {
    if (!grid.has(s.bar_start)) {
      // a section with no grid at its start (before the first beat): nothing can be keyed to it
      let b = s.bar_start;
      while (b <= s.bar_end && !grid.has(b)) b++;
      if (b > s.bar_end) { warnings.push(`section ${si} (${s.label}) has no gridded bar; skipped`); return; }
      s = { ...s, bar_start: b };
    }
    const { weight, still } = weights[si];
    const slow = hasTag(s, SLOW_TAGS) && !hasTag(s, FAST_TAGS) && sectionStats(map, s).dens <= medianDens;
    const key = s.identity ?? `#${s.label}`;
    let frame = frames.get(key);
    if (!frame) { frame = { rotation: rng.int(ELEMENTS.length), variantBase: rng.int(3), poseBase: si, occurrences: 0, steps: new Map() }; frames.set(key, frame); }
    const occurrence = frame.occurrences++;

    // vocabulary: how many elements the section earns, which ones (by priority), in what order (seeded, per frame)
    let n = 1 + Math.round(weight * (ELEMENTS.length - 1));
    if (hasTag(s, DENSE_TAGS)) n++;
    if (hasTag(s, SPARSE_TAGS)) n--;
    n = Math.max(1, Math.min(ELEMENTS.length, n));
    const base = still ? STILL_ELEMENTS.slice(0, Math.min(n, STILL_ELEMENTS.length)) : ELEMENTS.slice(0, n);
    const order = rotate(base, frame.rotation);
    const set = new Set<FixtureClass>(order);

    // palette: the family from the tags, the variant from the frame (seeded) stepped per occurrence
    const { family } = scoreFamilies(map, s);
    const variants = VARIANTS[family];
    const variant = (frame.variantBase + occurrence) % variants.length;
    const palette: Palette = variants[variant];

    const points = developmentPoints(map, grid, s, order.filter((e) => !lit.has(e)).length);
    const toIntroduce = order.filter((e) => !lit.has(e));
    const introductions: LookBlock["introductions"] = [];
    const variations: LookBlock["variations"] = [];
    const poseFor = (cls: FixtureClass, step: number): Pose => { const ps = POSES[cls]; return ps[(frame!.poseBase + step) % ps.length]; };

    // the section start: the look lands on the downbeat. Elements not in this look leave; those that stay
    // take the frame's pose and the new colour; the first new element enters.
    const b0 = s.bar_start;
    for (const cls of [...lit]) if (!set.has(cls)) leave(cls, b0);
    for (const cls of order) colour(cls, b0, palette[COLOUR_SLOT[cls]]);
    for (const cls of order) if (lit.has(cls)) aim(cls, b0, poseFor(cls, occurrence), occurrence ? `${s.label} ${key}: the frame again, pose varied` : undefined);
    push({ bar: b0, beat: 1, fixtures: ["wall"], action: "wall", params: { intensity: still ? 0.08 : round(0.1 + 0.15 * weight, 2), hex: palette.wall, pattern: 1 }, duration_beats: 0 });
    const haze = round(0.02 + 0.03 * weight, 3);
    push({ bar: b0, beat: 1, fixtures: ["haze"], action: "haze", params: { density: haze }, duration_beats: 4, easing: "linear" });
    if (slow) for (let b = s.bar_start; b <= s.bar_end; b++) slowBars.add(b);

    // development: one element per point until the vocabulary is in, then the content varies (the next pose
    // on the next element); still sections hold (slow things happen in metal: nothing moves)
    points.forEach((bar, k) => {
      if (k < toIntroduce.length) {
        const cls = toIntroduce[k];
        aim(cls, bar, poseFor(cls, occurrence), k === 0 ? `${s.label}${s.identity ? " " + s.identity : ""}: look lands` : "enters");
        enter(cls, bar, k === 0 ? `${s.label}: first element` : `phrase: ${cls} enters`);
        introductions.push({ bar, element: cls });
      } else if (k > 0 && !still && order.length) {
        // (the section start itself is the look landing: its aims are above, not a variation)
        const cls = order[k % order.length];
        let step = (frame!.steps.get(cls) ?? 0) + 1;
        let pose = poseFor(cls, occurrence + step);
        if (pose.name === curPose.get(cls)?.name) { step++; pose = poseFor(cls, occurrence + step); }
        frame!.steps.set(cls, step);
        if (aim(cls, bar, pose, `development: ${cls} to ${pose.name}`)) variations.push({ bar, element: cls, pose: pose.name });
      }
    });

    // camera: cut on a change of preset, then one creep landing on the section's last downbeat. The creep names the
    // preset and how far toward its look point to go (`toward`): the scene's preset decides the positions.
    const preset = still ? "mid" : weight >= 0.75 ? "low" : weight >= 0.35 ? "wide" : "mid";
    if (preset !== curPreset) {
      camera.push({ bar: b0, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "cut", preset }, duration_beats: 0, layer: "camera" });
      curPreset = preset;
      const lastBar = s.bar_end;
      if (grid.has(lastBar) && lastBar - b0 >= 8 && CAMERA_PRESETS[preset]) {
        const dur = grid.coord(lastBar, 1) - grid.coord(b0, 1);
        camera.push({ bar: lastBar, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "creep", preset, toward: CREEP_TOWARD }, duration_beats: dur, easing: "inout", layer: "camera", note: "creep in from the cut toward the look point, landing on the section's last downbeat" });
      }
    }

    looks.push({
      section: si, label: s.label, identity: s.identity ?? null, bar_start: s.bar_start, bar_end: s.bar_end,
      weight, still, slow, family, variant, palette, elements: order, introductions, variations, haze, camera: preset,
    });
  });

  return { looks, cues, camera, slowBars, warnings };
}
