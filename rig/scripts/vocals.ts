// Do the vocal designs follow the voice (planner/src/library/vocals.ts; the owner, 2026-11-15: "a robust design in the
// lasers ... that follows along with the vocals more than the wave or stabs now")? The rig's own evaluation of a sheet
// sampled ten times a second, each section that wears a design set beside the voice's line in those bars:
//
//   today    how many of the rig's laser beams are lit, and how bright the voice's own mount is (the stabs: the measure
//            of "robust" the designs are set against)
//   ribbon   where along its fan the band sits against the pitch being sung (the two should go together), and how many
//            beams a fan lights in a short note against once a note is held
//   bloom    at every sung note, whether a fan lights the beams the phrase's plan gives it (one pair at its first note,
//            a pair more a note to all of them at its highest, back to one pair at its last)
//   halo     the ring's level just after a sung note against long after one, and its size against how loud the song is
//            in the phrase
//
// and for every design, whether it has its mounts whole (every projector of every mount, none left dark by a part of
// the look under it walking the row) and whether any other laser is lit beside it.
//
//   npx tsx scripts/vocals.ts                      the committed tour (rig/cues/library-vocals-house.json)
//   npx tsx scripts/vocals.ts --sheet <file.json>  a tour written elsewhere
//   npx tsx scripts/vocals.ts --song <slug>        the song's generated show (the rules place the designs: planner/src/rules/vocals.ts)
//   npx tsx scripts/vocals.ts --song <slug> --seed 7
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, regrid, evalPair, blankState, type CueSheet, type Show } from "../src/cues";
import { PAIRS, HEADS } from "../src/rig";
import { fanBeamDir } from "../src/patterns";
import { readSong } from "../../planner/src/reading/index.ts";
import { voiceNotes, phrasesOf, bloomSteps, designIn, BLOOM, RIBBON, HALO } from "../../planner/src/library/vocals.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, "..");
const repo = path.resolve(rig, "..");

type Note = [number, number, number, number];
/** One cluster's lasers at a time. `lit` and `beams` are a fan's (the cluster's mean over its pairs). `shown` is the
 *  beams the cluster's projectors show in all, `projectors` how many it has and `given` how many of them are lit at
 *  all: a projector a member chase has dark (the look's own part walking the row one projector at a time) shows
 *  nothing, whatever its fan's mask says. */
export interface LaneNow { lit: number; beams: number; level: number; centre: number | null; height: number; spread: number; ring: number; shown: number; projectors: number; given: number; /** the fans' lean (degrees, the cluster's mean): what a path on the tilt moves */ tilt: number }
export interface SectionLit { mean: number; max: number; notes: number; bars: [number, number]; /** the design's mounts: their projectors, and the share of them given the design on average */ projectors: number; whole: number; /** the laser lanes lit that are not the design's */ others: string[] }
/** One section that wears a design (or the tour's `today`), measured. */
export interface DesignMeasure {
  id: string;
  lit: SectionLit;
  today?: { level: number };
  ribbon?: { r: number; looks: number; short: number; held: number; /** the looks taken inside a held note (none: the passage has no held note) */ holds: number };
  bloom?: { notes: number; asPlanned: number; fan: number; least: number; most: number };
  halo?: { fresh: number; stale: number; least: number; most: number; r: number; phrases: number; /** how far the ring stands from the size its cues set (the motion pass's `breath`), and that against the pitch sung */ breath: { r: number; least: number; most: number } };
}
/** The tour's measures: one section a design, keyed by the design. */
export interface VocalMeasures {
  warnings: string[];
  lit: Record<string, SectionLit>;
  today?: DesignMeasure["today"]; ribbon?: DesignMeasure["ribbon"]; bloom?: DesignMeasure["bloom"]; halo?: DesignMeasure["halo"];
}

function pearson(x: number[], y: number[]): number {
  const n = x.length;
  if (n < 3) return 0;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0);

/** A cluster's lasers at time t: the beams a fan lights (a beam over a third of the fan's level) of how many, their
 *  mean level, where along the fan the light sits (0 its first beam, 1 its last, by brightness), how high the lit
 *  beams point (the mean rise of their directions), the fan's spread and the ring's size; and projector by projector
 *  (a pair's two members, which a member chase tells apart) the beams shown. */
export function laneNow(show: Show, lane: string, t: number): LaneNow {
  const state = blankState(), d = new Vector3(), a = new Vector3(), tmp = new Vector3();
  let lit = 0, beams = 0, level = 0, wsum = 0, csum = 0, hsum = 0, hn = 0, spread = 0, ring = 0, pairs = 0, shown = 0, projectors = 0, given = 0, tilt = 0;
  for (const pair of PAIRS) {
    if (pair.lane !== lane) continue;
    evalPair(show, show.pairs.get(pair.id)!, t, state);
    pairs++;
    spread += state.zoom; ring += state.laser.ring; tilt += state.tilt;
    const n = Math.max(1, Math.round(state.beams));
    pair.heads.forEach((_h, m) => {
      const on = state.intensity * state.side[Math.min(m, 1)] > 0.02, mask = m === 1 && state.laser.split ? state.laser.maskRight : state.laser.mask;
      projectors++;
      if (!on) return;
      given++;
      for (let b = 0; b < n; b++) if (mask[b] > 0.33) shown++;
    });
    for (let b = 0; b < n; b++) {
      const v = state.intensity * state.laser.mask[b];
      beams++;
      if (state.intensity > 0.02 && state.laser.mask[b] > 0.33) {
        lit++; level += v;
        fanBeamDir(HEADS[pair.heads[0]].frame, state.pan, state.tilt, state.zoom, n, b, state.laser, d, a, tmp);
        hsum += d.y; hn++;
      }
      wsum += v; csum += v * (n > 1 ? b / (n - 1) : 0.5);
    }
  }
  const k = Math.max(1, pairs);
  return { lit: lit / k, beams: beams / k, level: lit ? level / lit : 0, centre: wsum > 1e-6 ? csum / wsum : null, height: hn ? hsum / hn : 0, spread: spread / k, ring: ring / k, shown, projectors, given, tilt: tilt / k };
}

/** The beams a cluster's first fan is heading for at t: those whole or coming up, not those going out (the bloom's
 *  pairs fade in and out since the motion pass of 2026-11-21: `petals`; before it a beam was on or off). */
export function headingFor(show: Show, lane: string, t: number): number {
  const pair = PAIRS.find((p) => p.lane === lane);
  if (!pair) return 0;
  const state = blankState();
  evalPair(show, show.pairs.get(pair.id)!, t, state);
  const n = Math.max(1, Math.round(state.beams)), was = Array.from(state.laser.mask.slice(0, n));
  evalPair(show, show.pairs.get(pair.id)!, t + 0.02, state);
  let count = 0;
  for (let b = 0; b < n; b++) if (state.laser.mask[b] > 0.02 && state.laser.mask[b] >= was[b] - 1e-6) count++;
  return count;
}
/** A cluster's ring as its cues set it at t (the mean of its pairs' own tracks: without a shape riding on it). */
export function ringSet(show: Show, lane: string, t: number): number {
  const ps = PAIRS.filter((p) => p.lane === lane);
  return ps.length ? ps.reduce((acc, p) => acc + show.pairs.get(p.id)!.ring.valueAt(t), 0) / ps.length : 0;
}

const noteAt = (notes: Note[], t: number): Note | null => { let found: Note | null = null; for (const n of notes) { if (n[0] > t) break; if (n[1] > t) found = n; } return found; };
const lastOnset = (notes: Note[], t: number): number => { let at = -Infinity; for (const n of notes) { if (n[0] > t) break; at = n[0]; } return at; };
/** The beams a `set` selection lights on a fan of n (the rig's own rule: each place with its mirror beam). */
const beamsOf = (at: number[], n: number): number => { const s = new Set<number>(); for (const a of at) { const b = Math.round(Math.max(0, Math.min(1, a)) * ((n - 1) / 2)); s.add(b); s.add(n - 1 - b); } return s.size; };

/** The rig's lanes a design's mounts are on the house (planner/src/library/cast.ts binds the roles): the first is the
 *  one the design's own measure is taken on. */
export const DESIGN_LANES: Record<string, string[]> = { ribbon: ["laser-top", "laser-house", "laser-foh"], bloom: ["laser-mid", "laser-pillar", "laser-top"], halo: ["laser-mid", "laser-top"] };

/** Every section of a sheet that wears a design (its label names it: `designIn`), and the tour's `today`, measured in
 *  the sheet's order. */
export function measureDesigns(show: Show, sheet: { sections?: { bar: number; bars: number; label?: string }[] }, map: unknown): DesignMeasure[] {
  const out: DesignMeasure[] = [];
  const reading = readSong(map as never);
  const lasers = [...new Set(PAIRS.filter((p) => p.cls === "laser").map((p) => p.lane))];
  for (const s of sheet.sections ?? []) {
    const id = designIn(s.label) ?? /vocal\.(today)/.exec(s.label ?? "")?.[1];
    if (!id) continue;
    const t0 = show.grid.timeAt(s.bar, 1), t1 = show.grid.bar(s.bar + s.bars - 1).end;
    const beat = (show.grid.bar(s.bar).end - show.grid.bar(s.bar).start) / show.grid.bar(s.bar).beats.length;
    // the section's voice as the planner read it: its line, and its phrases (planner/src/library/vocals.ts)
    const phs = phrasesOf(voiceNotes({ reading, map, bar: s.bar, bars: s.bars } as never, { lane: "vocals", lo: 0, hi: 127 })).map((ph) => ({ ph, notes: ph.notes.map((n) => [n.t, n.end, n.pitch, n.vel] as Note) }));
    const notes = phs.flatMap((x) => x.notes);
    const times: number[] = [];
    for (let t = t0 + 2.5 * beat; t < t1; t += 0.1) times.push(t);
    const mine = DESIGN_LANES[id] ?? [];
    const now = times.map((t) => lasers.map((lane) => ({ lane, ...laneNow(show, lane, t) })));
    const litAll = now.map((ls) => ls.reduce((acc, l) => acc + l.shown, 0));
    const own = (ls: (typeof now)[number]) => ls.filter((l) => mine.includes(l.lane));
    const projectors = now.length ? own(now[0]).reduce((acc, l) => acc + l.projectors, 0) : 0;
    const whole = projectors ? mean(now.map((ls) => own(ls).reduce((acc, l) => acc + l.given, 0) / projectors)) : 0;
    // (from six beats in: the look before hands its own lasers over across its fade, a bar at the most)
    const others = [...new Set(now.filter((_ls, i) => times[i] >= t0 + 6 * beat).flatMap((ls) => ls.filter((l) => !mine.includes(l.lane) && l.shown > 0).map((l) => l.lane)))];
    const m: DesignMeasure = { id, lit: { mean: mean(litAll), max: Math.max(...litAll), notes: notes.length, bars: [s.bar, s.bar + s.bars - 1], projectors, whole, others } };
    if (id === "today") m.today = { level: mean(times.map((t) => laneNow(show, "laser-high", t).level).filter((x) => x > 0)) };
    if (id === "ribbon") {
      const xs: number[] = [], ys: number[] = [], held: number[] = [], short: number[] = [];
      for (const t of times) {
        const n = noteAt(notes, t), at = laneNow(show, "laser-top", t);
        if (!n || at.centre === null) continue;
        // (the band's place while it is a band: a note held past the swell has opened the fan from it, and an open
        // fan's middle is the fan's, whatever is sung)
        if (t - n[0] <= RIBBON.swell * beat) { xs.push(n[2]); ys.push(at.centre); }
        (t - n[0] > 2.5 * beat ? held : n[1] - n[0] < beat ? short : []).push(at.lit);
      }
      m.ribbon = { r: pearson(xs, ys), looks: xs.length, short: mean(short), held: mean(held), holds: held.length };
    }
    if (id === "bloom") {
      let asPlanned = 0, n = 0, least = Infinity, most = 0;
      const fan = Math.round(laneNow(show, "laser-mid", t0 + 4 * beat).beams);
      for (const { ph, notes: ns } of phs) {
        const steps = bloomSteps(ph, BLOOM.pairs);
        ns.forEach((note, i) => {
          const lit = headingFor(show, "laser-mid", note[0] + 0.03);
          n++; least = Math.min(least, lit); most = Math.max(most, lit);
          if (lit === beamsOf(steps[i], fan)) asPlanned++;
        });
      }
      m.bloom = { notes: n, asPlanned, fan, least, most };
    }
    if (id === "halo") {
      const fresh: number[] = [], stale: number[] = [], loud: number[] = [], size: number[] = [];
      for (const t of times) { const since = t - lastOnset(notes, t); const lv = laneNow(show, "laser-mid", t).level; if (since < 0.25 * beat) fresh.push(lv); else if (since > 2 * beat) stale.push(lv); }
      for (const { notes: ph } of phs) {
        // (a phrase that begins in the section's last bar keeps the ring it found: the halo makes no move there, so
        // that what follows has the time to take the mounts to its own pose)
        if (size.length && ph[0][0] > t1 - HALO.clear * beat) continue;
        // (the bars the phrase is sung in, inside the section: its last note may ring on past the section's end)
        const inside = reading.bars.filter((b) => b.i >= s.bar && b.i < s.bar + s.bars && b.end > ph[0][0] && b.start < ph[ph.length - 1][1]);
        loud.push(mean(inside.map((b) => b.level)));
        size.push(ringSet(show, "laser-mid", Math.max(ph[0][0], t0 + 2.5 * beat) + 0.05));
      }
      // (the breath, the motion pass's: how far the ring stands from the size its cues set, beside the pitch sung)
      const off: number[] = [], sung: number[] = [];
      for (const t of times) { const n = noteAt(notes, t); if (!n || t > t1 - (HALO.clear + 1) * beat) continue; off.push(laneNow(show, "laser-mid", t).ring - ringSet(show, "laser-mid", t)); sung.push(n[2]); }
      m.halo = { fresh: mean(fresh), stale: mean(stale), least: Math.min(...size), most: Math.max(...size), r: pearson(loud, size), phrases: size.length, breath: { r: pearson(sung, off), least: off.length ? Math.min(...off) : 0, most: off.length ? Math.max(...off) : 0 } };
    }
    out.push(m);
  }
  return out;
}

/** The tour's measures, keyed by the design (the tour shows each once). */
export function measureVocals(show: Show, sheet: { sections?: { bar: number; bars: number; label?: string }[] }, map: unknown): VocalMeasures {
  const out: VocalMeasures = { warnings: [...show.warnings], lit: {} };
  for (const m of measureDesigns(show, sheet, map)) {
    out.lit[m.id] = m.lit;
    if (m.today) out.today = m.today;
    if (m.ribbon) out.ribbon = m.ribbon;
    if (m.bloom) out.bloom = m.bloom;
    if (m.halo) out.halo = m.halo;
  }
  return out;
}

export function fmtDesign(m: DesignMeasure): string {
  const l = m.lit;
  const mounts = m.id === "today" ? "" : `; its mounts' ${l.projectors} projectors: ${(l.whole * 100).toFixed(0)}% given the design${l.others.length ? `; ALSO LIT: ${l.others.join(", ")}` : ", no other laser lit"}`;
  const head = `bars ${l.bars[0]}-${l.bars[1]} ${m.id.padEnd(7)} ${l.notes} sung notes; laser beams shown: ${l.mean.toFixed(0)} on average, ${l.max} at most${mounts}`;
  if (m.today) return `${head}; the voice's own mount at ${m.today.level.toFixed(2)}`;
  if (m.ribbon) return `${head}; the band's place along the fan against the pitch sung: r ${m.ribbon.r.toFixed(2)} over ${m.ribbon.looks} looks; beams a fan lights: ${m.ribbon.short.toFixed(1)} in a short note, ${m.ribbon.holds ? `${m.ribbon.held.toFixed(1)} once a note is held` : "no note held in these bars"}`;
  if (m.bloom) return `${head}; a fan of ${m.bloom.fan} lights the beams its phrase's plan gives it at ${m.bloom.asPlanned} of ${m.bloom.notes} sung notes: ${m.bloom.least} at the least, ${m.bloom.most} at the most`;
  if (m.halo) return `${head}; the ring's level ${m.halo.fresh.toFixed(2)} just after a sung note, ${m.halo.stale.toFixed(2)} two beats and more after one; its size ${m.halo.least.toFixed(0)} to ${m.halo.most.toFixed(0)} deg, against how loud the song is in the phrase r ${m.halo.r.toFixed(2)} over ${m.halo.phrases} phrases`;
  return head;
}
export const fmtVocals = (m: VocalMeasures): string[] => ["today", "ribbon", "bloom", "halo"].filter((id) => m.lit[id]).map((id) => fmtDesign({ id, lit: m.lit[id], ...(id === "today" ? { today: m.today } : {}), ...(id === "ribbon" ? { ribbon: m.ribbon } : {}), ...(id === "bloom" ? { bloom: m.bloom } : {}), ...(id === "halo" ? { halo: m.halo } : {}) }));

type Sheet = CueSheet & { sections?: { bar: number; bars: number; label?: string }[] };
/** A sheet's show on the house, and its map. */
export function sheetShow(sheet: Sheet, map?: unknown): { show: Show; sheet: Sheet; map: unknown } {
  loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");
  map ??= JSON.parse(fs.readFileSync(path.join(repo, sheet.map as string), "utf-8"));
  const g = gridFromMap(map as never, sheet.map as string);
  return { show: buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g), sheet, map };
}
/** The show of a tour sheet (rig/cues/<name>.json, or a file) on the house, and its map. */
export const tourShow = (file: string) => sheetShow(JSON.parse(fs.readFileSync(file, "utf-8")) as Sheet);

async function main(): Promise<void> {
  const flag = (k: string) => { const i = process.argv.indexOf(k); return i >= 0 ? process.argv[i + 1] : undefined; };
  const song = flag("--song");
  if (song) {
    const { generateShow } = await import("../../planner/src/rules/index.ts");
    const { hasCover } = await import("../../planner/src/library/cover.ts");
    const map = JSON.parse(fs.readFileSync(path.join(repo, "maps", `${song}.json`), "utf-8"));
    const seed = flag("--seed");
    const write = (vocals: boolean) => sheetShow(generateShow(map, { cover: hasCover(song), ...(seed !== undefined ? { seed: Number(seed) >>> 0 } : {}), vocals }).sheet as never, map);
    const on = write(true), off = write(false);
    const ms = measureDesigns(on.show, on.sheet, map);
    console.log(`${song}: the generated show, ${on.show.warnings.length} warnings (${off.show.warnings.length} without the designs), ${ms.length} sections wear a design`);
    for (const w of on.show.warnings.filter((x) => !off.show.warnings.includes(x)).slice(0, 12)) console.log(`  ! ${w}`);
    const lasers = [...new Set(PAIRS.filter((p) => p.cls === "laser").map((p) => p.lane))];
    for (const m of ms) {
      console.log(fmtDesign(m));
      // the same bars as the show stands without the designs
      const t0 = off.show.grid.timeAt(m.lit.bars[0], 1), t1 = off.show.grid.bar(m.lit.bars[1]).end, beat = (off.show.grid.bar(m.lit.bars[0]).end - t0) / off.show.grid.bar(m.lit.bars[0]).beats.length;
      const was: number[] = [];
      for (let t = t0 + 2.5 * beat; t < t1; t += 0.1) was.push(lasers.reduce((acc, lane) => acc + laneNow(off.show, lane, t).shown, 0));
      console.log(`    without the design, the same bars show ${mean(was).toFixed(0)} laser beams on average, ${Math.max(...was)} at most`);
    }
  } else {
    const file = flag("--sheet") ?? path.join(rig, "cues", "library-vocals-house.json");
    const { show, sheet, map } = tourShow(file);
    const m = measureVocals(show, sheet, map);
    console.log(`${path.basename(file)}: ${m.warnings.length} warnings`);
    for (const w of m.warnings.slice(0, 12)) console.log(`  ! ${w}`);
    for (const line of fmtVocals(m)) console.log(line);
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) void main();
