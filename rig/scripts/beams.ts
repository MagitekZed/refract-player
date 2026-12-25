// What the beams do in a sheet, measured in the room (the house's sixteen narrow shafts: `portal-beam`, the library's
// `shafts`, over the stage; `house-beam`, its `house-shafts`, over the crowd). The rig's own evaluation of the sheet,
// each projector's shaft drawn from its lens to where it lands: how upright a row stands, how near its shafts pass a
// point, which way each leans, where they end, how many are lit at once, and how near the camera's lens a lit shaft
// passes (the haze starts 2 m from it: a nearer shaft looks cut off). The beam tour's test reads these, and this
// prints them section by section.
//
//   npx tsx scripts/beams.ts                         the beam tour (rig/cues/library-beams-house.json)
//   npx tsx scripts/beams.ts --sheet <name>          another committed sheet, section by section
//   npx tsx scripts/beams.ts --song <slug> [--seed n]   a generated show: each beam design it wears, measured, beside
//                                                    the same show without them (omit the slug for the eval tracks)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, regrid, evalPair, blankState, hitsBetween, type CueSheet, type Show } from "../src/cues";
import { LANE_PAIRS, beamDir, beamEnd, emitterPos, mirrorFrame } from "../src/rig";
import { generateShow } from "../../planner/src/rules/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, "..");
const repo = path.resolve(rig, "..");

export const BEAM_LANES = ["portal-beam", "house-beam"] as const;
export type BeamLane = (typeof BEAM_LANES)[number];
type V3 = [number, number, number];

/** One projector's shaft at a time: where it hangs (its place along the row, 0 the audience's far left), how lit it
 *  is, its direction, where it leaves the lens and where it ends. */
export interface Shaft { lane: BeamLane; pair: number; side: 0 | 1; x: number; z: number; lit: number; dir: V3; from: V3; to: V3; surface: string; pan: number; tilt: number }

const LIT = 0.05;
const D = new Vector3(), O = new Vector3();

export function shaftsAt(show: Show, t: number, lanes: readonly BeamLane[] = BEAM_LANES): Shaft[] {
  const state = blankState();
  const out: Shaft[] = [];
  for (const lane of lanes) for (const pair of LANE_PAIRS.get(lane) ?? []) {
    evalPair(show, show.pairs.get(pair.id)!, t, state);
    for (const side of [0, 1] as const) {
      const frame = side ? mirrorFrame(pair.frame) : pair.frame;
      const pos: V3 = side ? [-pair.pos[0], pair.pos[1], pair.pos[2]] : [pair.pos[0], pair.pos[1], pair.pos[2]];
      beamDir(frame, state.pan, state.tilt, D);
      emitterPos({ pos, frame }, D, O);
      const end = beamEnd(O, D, 80);
      out.push({
        lane, pair: pair.index, side, x: pos[0], z: pos[2], lit: state.intensity * state.side[side], pan: state.pan, tilt: state.tilt,
        dir: [D.x, D.y, D.z], from: [O.x, O.y, O.z], to: [O.x + D.x * end.len, O.y + D.y * end.len, O.z + D.z * end.len], surface: end.surface,
      });
    }
  }
  return out;
}

const deg = (rad: number) => (rad * 180) / Math.PI;
const r2 = (x: number) => Math.round(x * 100) / 100;
/** The angle (degrees) between a shaft and a direction. */
export const angleTo = (s: Shaft, d: V3) => deg(Math.acos(Math.max(-1, Math.min(1, (s.dir[0] * d[0] + s.dir[1] * d[1] + s.dir[2] * d[2]) / Math.hypot(d[0], d[1], d[2])))));
/** How far (m) a shaft's line passes from a point (the line, not only the lit length: a knot is where lines meet). */
export function missBy(s: Shaft, p: V3): number {
  const w: V3 = [p[0] - s.from[0], p[1] - s.from[1], p[2] - s.from[2]];
  const along = w[0] * s.dir[0] + w[1] * s.dir[1] + w[2] * s.dir[2];
  return Math.hypot(w[0] - along * s.dir[0], w[1] - along * s.dir[1], w[2] - along * s.dir[2]);
}
/** How far (m) a point is from a shaft as drawn (its lens to its end). */
function gapTo(s: Shaft, p: V3): number {
  const len = Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1], s.to[2] - s.from[2]);
  const w: V3 = [p[0] - s.from[0], p[1] - s.from[1], p[2] - s.from[2]];
  const along = Math.max(0, Math.min(len, w[0] * s.dir[0] + w[1] * s.dir[1] + w[2] * s.dir[2]));
  return Math.hypot(w[0] - along * s.dir[0], w[1] - along * s.dir[1], w[2] - along * s.dir[2]);
}
/** A shaft's lean from straight up along its own truss (degrees; positive outward, away from the stage's centre). */
export const leanOut = (s: Shaft) => deg(Math.atan2(s.dir[0] * Math.sign(s.x), s.dir[1]));
const lit = (ss: Shaft[]) => ss.filter((s) => s.lit > LIT);
const row = (ss: Shaft[], lane: BeamLane) => ss.filter((s) => s.lane === lane);
const UPRIGHT: V3 = [0, -1, 0];
/** The point both rows gather on (the scene's `focus:air-knot`), and the beats before a section's end its look still
 *  owns: the next look's aims leave two beats before its downbeat. */
export const KNOT: V3 = [0, 10.4, 12];
const LEAVE = 2.25;

export interface Section { bar: number; bars: number; label: string }

/** The nearest a lit shaft passes the camera's lens over a stretch (m), and where. */
export function lensGap(show: Show, from = show.window.start, to = show.window.end, dt = 0.05): { gap: number; bar: number; lane: string } {
  let out = { gap: Infinity, bar: 0, lane: "" };
  for (let t = from; t < to; t += dt) {
    const cam = show.camera.pos.valueAt(t) as V3;
    for (const s of lit(shaftsAt(show, t))) { const g = gapTo(s, cam); if (g < out.gap) out = { gap: r2(g), bar: show.grid.locate(t).bar?.i ?? 0, lane: s.lane }; }
  }
  return out;
}

/** A beam design worn in a sheet (its section's label says so): which, from which bar, for how many. */
export interface Worn { id: string; bar: number; bars: number; section: Section }
export function wornIn(sheet: CueSheet): Worn[] {
  const secs = (sheet as unknown as { sections?: Section[] }).sections ?? [];
  return secs.flatMap((s) => [...s.label.matchAll(/\bbeams ([a-z]+) @(-?\d+)/g)].map((m) => ({ id: m[1], bar: Number(m[2]), bars: s.bars < 12 ? s.bars : 8, section: s })));
}

/** One worn design measured: the rows lit a bar in and in its last bar but one, how near a lit shaft passes the lens
 *  inside it and over the two beats either side (the way in and the way out), the shot it is seen from, and the rows
 *  just before and just after (lit, and how far from where they stood a bar earlier they have turned). */
export interface WornMeasure extends Worn { lit: number; lens: number; inLit: number; wide: boolean; afterLit: number; afterZoom: number[] }
export function measureWorn(show: Show, sheet: CueSheet): WornMeasure[] {
  const at = (bar: number, beat = 1) => show.grid.timeAt(bar, beat);
  const beats = (t: number, n: number) => show.grid.timeOfBeat(show.grid.beatOf(t) + n);
  const state = blankState();
  return wornIn(sheet).map((w) => {
    const t0 = at(w.bar), t1 = at(w.bar + w.bars);
    const zoomAt = (t: number) => BEAM_LANES.flatMap((lane) => (LANE_PAIRS.get(lane) ?? []).map((p) => { evalPair(show, show.pairs.get(p.id)!, t, state); return r2(state.zoom); }));
    const cam = show.camera.pos.valueAt(t0 + 0.2) as V3;
    return {
      ...w,
      lit: lit(shaftsAt(show, at(w.bar + 1, 1.1))).length,
      lens: lensGap(show, beats(t0, -2), Math.min(show.window.end, beats(t1, 2))).gap,
      // the way in: the most shafts lit at once over the two beats before the downbeat (unlit travel: none)
      inLit: Math.max(...[1.95, 1.5, 1, 0.5, 0.05].map((n) => lit(shaftsAt(show, beats(t0, -n))).length)),
      // (the wide shot, where it stands or pushed in and pulling back as a look's own creep has it: on the room's axis
      // at its own height, 5.8 to 6 m; the mid shot stands at 4.8 m, the low one at 2.2, the aerial at 12.6, the crowd's
      // off the axis)
      wide: Math.abs(cam[0]) < 0.01 && cam[1] > 5.5 && cam[1] < 7,
      afterLit: t1 < show.window.end - 1 ? lit(shaftsAt(show, beats(t1, 4.1))).length : -1,
      afterZoom: t1 < show.window.end - 1 ? [...new Set(zoomAt(beats(t1, 4.1)))] : [],
    };
  });
}
export interface BeamTour {
  warnings: string[];
  /** the nearest a lit shaft passes the camera's lens over the tour (m), and where */
  lens: { gap: number; bar: number; lane: string };
  today: { sky: number; across: number; moving: number };
  /** each pose a beat after its downbeat: what the two rows are doing there */
  poses: Record<string, Record<string, number | string>>;
  pillars: { upright: number; lit: number; stage: string[]; crowd: string[] };
  tent: { knot: number; split: number; apart: number; crown: number[]; columns: number };
  weave: { comb: number[]; swapped: number[]; back: number[]; house: number; opened: number };
  crown: { start: number[]; end: number[]; plane: number; dark: number; opening: number[] };
  steps: { most: number; walked: { stage: number; hits: number }; order: number[]; back: number[]; raked: number; crowd: number; crowdHits: number; columns: number };
  searchlights: { swing: number; opposite: number; period: number; peak: number; house: number };
}

/** The beam tour measured: `sheet` is the tour's sheet (its sections name what each shows). */
export function measureBeamTour(show: Show, sheet: CueSheet): BeamTour {
  const secs = (sheet as unknown as { sections?: Section[] }).sections ?? [];
  const find = (what: string) => { const s = secs.find((x) => x.label.includes(what)); if (!s) throw new Error(`the tour has no section "${what}"`); return s; };
  const at = (bar: number, beat = 1) => show.grid.timeAt(bar, beat);
  const end = (s: Section) => show.grid.timeOfBeat(show.grid.beatOf(at(s.bar + s.bars)) - LEAVE);
  const each = <T>(s: Section, f: (ss: Shaft[], t: number) => T, dt = 0.1): T[] => { const out: T[] = []; for (let t = at(s.bar) + 0.02; t < end(s); t += dt) out.push(f(shaftsAt(show, t), t)); return out; };
  const max = (xs: number[]) => xs.reduce((a, b) => Math.max(a, b), -Infinity), min = (xs: number[]) => xs.reduce((a, b) => Math.min(a, b), Infinity);
  // the nearest a lit shaft passes the lens
  let lens = { gap: Infinity, bar: 0, lane: "" };
  for (let t = show.window.start; t < show.window.end; t += 0.1) {
    const cam = show.camera.pos.valueAt(t) as V3;
    for (const s of lit(shaftsAt(show, t))) { const g = gapTo(s, cam); if (g < lens.gap) lens = { gap: r2(g), bar: show.grid.locate(t).bar?.i ?? 0, lane: s.lane }; }
  }
  // today
  const today = find("beams.today");
  const tSky = each(today, (ss) => max(row(ss, "portal-beam").map((s) => angleTo(s, [0, 1, 0.25]))));
  const tAcross = each(today, (ss) => max(row(ss, "house-beam").map((s) => Math.abs(deg(Math.asin(s.dir[1]))))));
  let moving = 0, seen = 0, was: Shaft[] | null = null;
  for (let t = at(today.bar) + 0.02; t < end(today) - 0.02; t += 0.25) { const ss = shaftsAt(show, t); if (was) { seen++; if (ss.some((s, i) => Math.hypot(s.pan - was![i].pan, s.tilt - was![i].tilt) / 0.25 > 2)) moving++; } was = ss; }
  // the poses, a beat after each one's downbeat
  const walk = find("beams.poses");
  const names = /the poses, (\d+) bars each: ([a-z, ]+)/.exec(walk.label);
  const per = names ? Number(names[1]) : 2;
  const poses: BeamTour["poses"] = {};
  (names ? names[2].split(", ") : []).forEach((id, i) => {
    const ss = shaftsAt(show, at(walk.bar + i * per, 2));
    const st = row(ss, "portal-beam"), ho = row(ss, "house-beam");
    poses[id] = {
      // the stage row: its spread (the widest angle between two of its shafts on one side), how far from straight up
      // and straight down it stands, how its ends lie
      stageUp: r2(max(st.map((s) => angleTo(s, [0, 1, 0])))), stageDown: r2(max(st.map((s) => angleTo(s, UPRIGHT)))),
      stageOut: r2(min(st.map((s) => s.dir[2]))), stageLands: [...new Set(st.map((s) => s.surface))].sort().join("+"),
      stageEndZ: `${r2(min(st.map((s) => s.to[2])))}..${r2(max(st.map((s) => s.to[2])))}`,
      stagePans: st.filter((s) => s.side === 0).map((s) => r2(s.pan)).join(" "), stageLeans: st.filter((s) => s.side === 0).map((s) => r2(leanOut(s))).join(" "),
      stageRise: st.filter((s) => s.side === 0).map((s) => r2(deg(Math.asin(s.dir[1])))).join(" "),
      houseDown: r2(max(ho.map((s) => angleTo(s, UPRIGHT)))), houseLit: lit(ho).length, houseLands: [...new Set(ho.map((s) => s.surface))].sort().join("+"),
      houseFlat: r2(max(ho.map((s) => Math.abs(deg(Math.asin(s.dir[1])))))),
      houseStage: r2(max(ho.map((s) => missBy(s, [0, 1.5, -5])))),
      knot: r2(max(ss.map((s) => missBy(s, KNOT)))), twin: r2(max(ss.map((s) => missBy(s, [s.side ? 7 : -7, KNOT[1], KNOT[2]])))),
    };
  });
  // pillars
  const pil = find("beams pillars");
  const pillars = {
    upright: r2(max(each(pil, (ss) => max(ss.map((s) => angleTo(s, UPRIGHT)))))),
    lit: min(each(pil, (ss) => lit(ss).length, 0.5).slice(1)),
    stage: [...new Set(each(pil, (ss) => row(ss, "portal-beam").map((s) => s.surface)).flat())].sort(),
    crowd: [...new Set(each(pil, (ss) => row(ss, "house-beam").map((s) => s.surface)).flat())].sort(),
  };
  // tent: the knot, the split at the phrase's middle, the columns two bars from its end
  const ten = find("beams tent");
  const knotAt = (bar: number, beat: number, twin: number) => r2(max(shaftsAt(show, at(bar, beat)).map((s) => missBy(s, [twin ? (s.side ? twin : -twin) : 0, KNOT[1], KNOT[2]]))));
  const tent = {
    knot: r2(max(each({ ...ten, bars: ten.bars / 2 - 1 }, (ss) => max(ss.map((s) => missBy(s, KNOT)))))),
    split: knotAt(ten.bar + ten.bars / 2, 1.05, 7),
    apart: r2(min(shaftsAt(show, at(ten.bar + ten.bars / 2, 1.05)).map((s) => missBy(s, KNOT)))),
    crown: row(shaftsAt(show, at(ten.bar + ten.bars - 2, 1.05)), "portal-beam").filter((s) => s.side === 0).map((s) => r2(leanOut(s))),
    columns: r2(max(row(shaftsAt(show, at(ten.bar + ten.bars - 2, 1.05)), "house-beam").map((s) => angleTo(s, UPRIGHT)))),
  };
  // weave: the stage row's pans (the left members, outer first) at the start, after each swing, and the house row
  const wea = find("beams weave");
  const pans = (bar: number, beat = 1.05) => row(shaftsAt(show, at(bar, beat)), "portal-beam").filter((s) => s.side === 0).map((s) => r2(s.pan));
  const houseMiss = (bar: number) => r2(max(row(shaftsAt(show, at(bar, 1.05)), "house-beam").map((s) => missBy(s, [0, 1.5, -5]))));
  const weave = { comb: pans(wea.bar), swapped: pans(wea.bar + 2), back: pans(wea.bar + 4), house: houseMiss(wea.bar), opened: houseMiss(wea.bar + wea.bars / 2) };
  // crown: each left member's lean outward at the start and once open, how far out of the truss's plane, the opening
  const cro = find("beams crown");
  const leans = (t: number) => row(shaftsAt(show, t), "portal-beam").filter((s) => s.side === 0).map((s) => r2(leanOut(s)));
  const crown = {
    start: leans(at(cro.bar, 1.05)), end: leans(at(cro.bar + cro.bars - 2, 1.05)),
    plane: r2(max(each(cro, (ss) => max(row(ss, "portal-beam").map((s) => Math.abs(deg(Math.asin(s.dir[2])))))))),
    dark: max(each(cro, (ss) => lit(row(ss, "house-beam")).length)),
    opening: [0, 2, 3, 4, 5, 6].map((k) => leans(at(cro.bar + k, 1.05))[0]),
  };
  // steps: how many are lit at once in a row; the stage row's lit shaft over its first two bars against the kick's hits
  const ste = find("beams steps");
  const kick = show.lanes.kick ?? [], snare = show.lanes.snare ?? kick;
  const litNow = (t: number, lane: BeamLane) => lit(row(shaftsAt(show, t), lane));
  const walked = (lane: BeamLane, hits: readonly [number, number][]) => {
    const t0 = at(ste.bar), t1 = at(ste.bar + 2);
    // (a projector by its side of the stage and its truss: the house row hangs two deep)
    const order: number[] = [], keys: string[] = [];
    for (let t = t0 + 0.01; t < t1 - 0.03; t += 0.02) { const now = litNow(t, lane); if (now.length === 1 && keys[keys.length - 1] !== `${now[0].x},${now[0].z}`) { keys.push(`${now[0].x},${now[0].z}`); order.push(now[0].x); } }
    return { order, hits: hitsBetween(hits, t0 - 0.02, t1 - 0.03) };
  };
  const stageWalk = walked("portal-beam", kick), crowdWalk = walked("house-beam", snare);
  const steps = {
    most: max(each(ste, (ss) => Math.max(lit(row(ss, "portal-beam")).length, lit(row(ss, "house-beam")).length), 0.05)),
    walked: { stage: stageWalk.order.length, hits: stageWalk.hits }, order: stageWalk.order,
    // (the stage row's walk over its third and fourth bars: the other way)
    back: (() => { const out: number[] = []; for (let t = at(ste.bar + 2) + 0.01; t < at(ste.bar + 4) - 0.03; t += 0.02) { const now = litNow(t, "portal-beam"); if (now.length === 1 && out[out.length - 1] !== now[0].x) out.push(now[0].x); } return out; })(),
    raked: r2(min(each(ste, (ss) => min(row(ss, "portal-beam").map((s) => s.dir[2]))))),
    crowd: crowdWalk.order.length, crowdHits: crowdWalk.hits,
    columns: r2(max(each(ste, (ss) => max(row(ss, "house-beam").map((s) => angleTo(s, UPRIGHT)))))),
  };
  // searchlights: how far a shaft swings, whether neighbours go opposite ways, the cycle, the fastest it turns
  const sea = find("beams searchlights");
  const series = each(sea, (ss, t) => ({ t, leans: row(ss, "portal-beam").filter((s) => s.side === 0).map((s) => leanOut(s)) }), 0.05);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const dev = (i: number) => { const m = mean(series.map((x) => x.leans[i])); return series.map((x) => x.leans[i] - m); };
  const corr = (a: number[], b: number[]) => { const sa = Math.sqrt(mean(a.map((x) => x * x))), sb = Math.sqrt(mean(b.map((x) => x * x))); return sa && sb ? mean(a.map((x, i) => x * b[i])) / (sa * sb) : 0; };
  const d0 = dev(0), d1 = dev(1);
  const ups: number[] = []; for (let i = 1; i < d0.length; i++) if (d0[i - 1] < 0 && d0[i] >= 0) ups.push(series[i].t);
  let peak = 0; for (let i = 1; i < series.length; i++) peak = Math.max(peak, Math.abs(series[i].leans[0] - series[i - 1].leans[0]) / 0.05);
  const searchlights = {
    swing: r2((max(series.map((x) => x.leans[0])) - min(series.map((x) => x.leans[0]))) / 2), opposite: r2(corr(d0, d1)),
    period: ups.length > 1 ? r2((ups[ups.length - 1] - ups[0]) / (ups.length - 1)) : 0, peak: r2(peak),
    house: min(each(sea, (ss) => lit(row(ss, "house-beam")).length, 0.5).slice(1)),
  };
  return { warnings: show.warnings, lens, today: { sky: r2(max(tSky)), across: r2(max(tAcross)), moving: r2(moving / Math.max(1, seen)) }, poses, pillars, tent, weave, crown, steps, searchlights };
}

export function tourShow(name = "library-beams-house"): { show: Show; sheet: CueSheet } {
  loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");
  const sheet = JSON.parse(fs.readFileSync(path.join(rig, "cues", `${name}.json`), "utf-8")) as CueSheet;
  const map = JSON.parse(fs.readFileSync(path.join(repo, sheet.map as string), "utf-8"));
  const g = gridFromMap(map as never, sheet.map as string);
  return { show: buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g), sheet };
}

function generated(slug: string, seed: number | undefined, beams: boolean): { show: Show; sheet: CueSheet; cls: string } {
  loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");
  const map = JSON.parse(fs.readFileSync(path.join(repo, "maps", `${slug}.json`), "utf-8"));
  const gen = generateShow(map, { seed, beams });
  const sheet = gen.sheet as unknown as CueSheet;
  const g = gridFromMap(map as never, sheet.map as string);
  return { show: buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g), sheet, cls: gen.plan.song.cls };
}

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes("--song")) {
    const k = args.indexOf("--song"), named = args[k + 1] && !args[k + 1].startsWith("--") ? [args[k + 1]] : null;
    const s = args.indexOf("--seed"), seed = s >= 0 ? Number(args[s + 1]) >>> 0 : undefined;
    for (const slug of named ?? ["amaranth", "becoming-insane", "blackstar", "children", "get-lucky", "in-da-club", "losing-my-religion", "once-upon-a-time", "one", "sandstorm", "sk8er-boi", "someone-like-you"]) {
      const on = generated(slug, seed, true), off = generated(slug, seed, false);
      console.log(`${slug} (${on.cls}): ${on.show.warnings.length} warnings (${off.show.warnings.length} without the designs); nearest lit shaft to the lens ${lensGap(on.show, undefined, undefined, 0.1).gap} m (${lensGap(off.show, undefined, undefined, 0.1).gap} m without)`);
      for (const w of on.show.warnings.filter((x) => !off.show.warnings.includes(x)).slice(0, 6)) console.log(`    new warning: ${w.slice(0, 200)}`);
      for (const m of measureWorn(on.show, on.sheet)) console.log(`  ${m.id.padEnd(12)} bar ${String(m.bar).padStart(3)} +${m.bars}${m.bars === m.section.bars ? " (its section)" : ` of ${m.section.bars}`}: ${m.lit} shafts lit a bar in, ${m.wide ? "the wide shot" : "NOT the wide shot"}, nearest to the lens ${m.lens} m, ${m.inLit} lit on the way in, after it ${m.afterLit < 0 ? "the show ends" : `${m.afterLit} lit at ${m.afterZoom.join("/")} deg`}`);
    }
    return;
  }
  const i = args.indexOf("--sheet");
  const { show, sheet } = tourShow(i >= 0 ? args[i + 1] : undefined);
  const secs = (sheet as unknown as { sections?: Section[] }).sections ?? [];
  if (i < 0) {
    const m = measureBeamTour(show, sheet);
    console.log(`warnings: ${m.warnings.length ? "\n  " + m.warnings.join("\n  ") : "none"}`);
    console.log(`nearest a lit shaft passes the lens: ${m.lens.gap} m (bar ${m.lens.bar}, ${m.lens.lane})`);
    console.log(`today: the stage row within ${m.today.sky} deg of the sky, the house row within ${m.today.across} deg of level, moving ${Math.round(100 * m.today.moving)} % of the time`);
    for (const [id, p] of Object.entries(m.poses)) console.log(`pose ${id.padEnd(8)} ${Object.entries(p).map(([k, v]) => `${k} ${v}`).join("; ")}`);
    for (const k of ["pillars", "tent", "weave", "crown", "steps", "searchlights"] as const) console.log(`${k.padEnd(13)} ${JSON.stringify(m[k])}`);
    return;
  }
  // any sheet: each section's rows, a beat in
  for (const s of secs) {
    const ss = shaftsAt(show, show.grid.timeAt(s.bar, 2));
    console.log(`bar ${String(s.bar).padStart(3)} +${s.bars} ${s.label.slice(0, 70)}`);
    for (const lane of BEAM_LANES) { const r = row(ss, lane); console.log(`  ${lane.padEnd(12)} lit ${lit(r).length}/8, from straight down ${r2(Math.max(...r.map((x) => angleTo(x, UPRIGHT))))} deg, ends ${[...new Set(r.map((x) => x.surface))].join("+")}`); }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) main();
