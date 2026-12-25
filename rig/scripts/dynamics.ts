// Does the show follow the song's level (the broad audit, docs/AUDIT-2026-11-11-BROAD.md)? The rig's own evaluation
// of a sheet sampled through every bar: the light that is up (the summed intensity of every head and laser pair, a
// laser by the share of its beams lit; the strobes and the blinders apart), how many pairs are lit, set beside the
// reading's loudness level. Reported per sheet:
//   quiet/loud   the light in the song's quiet bars (level under 0.3) over the light in its loud bars (over 0.8):
//                the six hand-written sheets 0.25, by how many pairs are lit more than by how bright each is
//   range        the 90th percentile bar's light over the 10th's (the sheets 9.9)
//   r            the level against the light, bar by bar (the sheets 0.65)
//   arc          each chorus's or drop's light in song order, as a share of the show's peak bar (the sheets climb:
//                the brightest is the last or the one before it)
//   arrival      the light in a chorus's or a drop's first two bars over the two bars before it
//   landing      beat by beat: the light on the first beat of a chorus, a drop or an instrumental over the light on the
//                last beat before it, the median over the song's (the sheets' choruses land at two to five times; out of
//                a hole, twenty and more)
//
//   npx tsx scripts/dynamics.ts                         the six target sheets beside their generated shows, and the unseen
//   npx tsx scripts/dynamics.ts one children            some songs
//   npx tsx scripts/dynamics.ts one --passages          ... and each passage: its treatment, its level, what is lit
//   npx tsx scripts/dynamics.ts one --seed 7 --fast     another seed; sampled each quarter second
//   npx tsx scripts/dynamics.ts one --no-size           the generated show without the planner's size rules (rules/size.ts)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, regrid, evalPair, blankState, type CueSheet, type Show } from "../src/cues";
import { generateShow } from "../../planner/src/rules/index.ts";
import { readSong } from "../../planner/src/reading/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, "..");
const repo = path.resolve(rig, "..");
loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");

export interface BarLight { i: number; level: number; lufs: number; light: number; lit: number; strobe: number }
export interface Dynamics { quietLoud: number; range: number; r: number; arc: number[]; arrival: number; litQuiet: number; litLoud: number; peak: number; mean: number }

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : 0; };
function pearson(x: number[], y: number[]): number {
  const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy || 1);
}

/** The light of a show bar by bar over the reading's bars. */
export function barLights(show: Show, bars: { i: number; start: number; end: number; level: number; lufs: number }[], dt = 0.1): BarLight[] {
  const st = blankState();
  const out: BarLight[] = [];
  for (const b of bars) {
    let n = 0, light = 0, lit = 0, strobe = 0;
    for (let t = b.start; t < b.end; t += dt) {
      for (const [, ch] of show.pairs) {
        const s = evalPair(show, ch, t, st);
        if (s.intensity < 0.05) continue;
        if (ch.pair.cls === "strobe" || ch.pair.cls === "blinder") { strobe += s.intensity; continue; }
        if (ch.pair.cls === "laser") { let m = 0; const nb = Math.max(1, s.beams); for (let k = 0; k < nb; k++) m += s.laser.mask[k]; light += s.intensity * (m / nb); } else light += s.intensity;
        lit++;
      }
      n++;
    }
    if (n) out.push({ i: b.i, level: b.level, lufs: b.lufs, light: light / n, lit: lit / n, strobe: strobe / n });
  }
  return out;
}

/** The figures of a show's light against the song (the music's bars: those over -40 LUFS). `bigs` are the reading's
 *  choruses and drops as bar ranges, in song order. */
export function dynamicsOf(rows: BarLight[], bigs: [number, number][]): Dynamics {
  const body = rows.filter((x) => x.lufs > -40);
  const L = body.map((x) => x.light);
  const peak = Math.max(...L, 1e-6);
  const q = body.filter((x) => x.level < 0.3), l = body.filter((x) => x.level > 0.8);
  const at = new Map(body.map((x) => [x.i, x.light / peak]));
  const span = (a: number, z: number) => { const xs: number[] = []; for (let i = a; i <= z; i++) if (at.has(i)) xs.push(at.get(i)!); return mean(xs); };
  const arrivals = bigs.map(([a, z]) => span(a, Math.min(z, a + 1)) / Math.max(0.02, span(a - 2, a - 1))).filter((x) => Number.isFinite(x));
  return {
    quietLoud: mean(q.map((x) => x.light)) / mean(l.map((x) => x.light)), range: pct(L, 0.9) / Math.max(0.05, pct(L, 0.1)), r: pearson(body.map((x) => x.level), L),
    arc: bigs.map(([a, z]) => span(a, z)).filter((x) => Number.isFinite(x)), arrival: mean(arrivals), litQuiet: mean(q.map((x) => x.lit)), litLoud: mean(l.map((x) => x.lit)), peak, mean: mean(L),
  };
}

/** The median landing of a show: over the reading's choruses, drops and instrumentals, the light on the arriving
 *  bar's first beat over the light on the last beat before it. */
export function landingOf(show: Show, bars: { i: number; start: number; end: number; beats: number }[], starts: number[]): number {
  const st = blankState();
  const lightIn = (t0: number, t1: number) => {
    let sum = 0;
    for (let k = 0; k < 6; k++) {
      const t = t0 + ((k + 0.5) / 6) * (t1 - t0);
      for (const [, ch] of show.pairs) {
        if (ch.pair.cls === "strobe" || ch.pair.cls === "blinder") continue;
        const s = evalPair(show, ch, t, st);
        if (s.intensity < 0.05) continue;
        if (ch.pair.cls === "laser") { let m = 0; const nb = Math.max(1, s.beams); for (let j = 0; j < nb; j++) m += s.laser.mask[j]; sum += s.intensity * (m / nb); } else sum += s.intensity;
      }
    }
    return sum / 6;
  };
  const at = new Map(bars.map((b) => [b.i, b]));
  let peak = 0;
  for (const b of bars) peak = Math.max(peak, lightIn(b.start, b.end));
  const xs: number[] = [];
  for (const a of starts) {
    const prev = at.get(a - 1), cur = at.get(a);
    if (!prev || !cur || !(prev.beats > 0) || !(cur.beats > 0)) continue;
    const pb = (prev.end - prev.start) / prev.beats, cb = (cur.end - cur.start) / cur.beats;
    xs.push(lightIn(cur.start, cur.start + cb) / Math.max(0.02 * peak, lightIn(prev.end - pb, prev.end)));
  }
  xs.sort((x, y) => x - y);
  return xs.length ? xs[Math.floor(xs.length / 2)] : NaN;
}

export function sheetShow(sheet: CueSheet, map: unknown): Show {
  const g = gridFromMap(map as never, sheet.map as string);
  return buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g);
}

const SIX = ["someone-like-you", "losing-my-religion", "children", "sk8er-boi", "sandstorm", "becoming-insane"];
const UNSEEN = ["vagrant-story-opening", "once-upon-a-time", "one", "in-da-club", "get-lucky", "amaranth", "blackstar"];

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const flag = (f: string) => args.includes(f);
  const seedAt = args.indexOf("--seed");
  const seed = seedAt >= 0 ? Number(args[seedAt + 1]) : undefined;
  const slugs = args.filter((a, k) => !a.startsWith("--") && !(seedAt >= 0 && k === seedAt + 1));
  const dt = flag("--fast") ? 0.25 : 0.1;
  const f2 = (x: number, w = 6) => (Number.isFinite(x) ? x.toFixed(2) : "-").padStart(w);
  console.log("song                  show | quiet/loud  range     r  arrival landing  lit quiet/loud | arc (choruses and drops in order, share of the peak bar)");
  const all: Record<string, Dynamics[]> = { "hand-written": [], generated: [], unseen: [] };
  const landings: Record<string, number[]> = { "hand-written": [], generated: [], unseen: [] };
  for (const slug of slugs.length ? slugs : [...SIX, ...UNSEEN]) {
    const map = JSON.parse(fs.readFileSync(path.join(repo, "maps", `${slug}.json`), "utf-8"));
    const reading = readSong(map);
    const bigs = reading.sections.filter((s) => s.fn === "chorus" || s.fn === "drop").map((s) => [s.bars[0], s.bars[1]] as [number, number]);
    const gen = generateShow(map, { seed, size: !flag("--no-size") });
    const shows: [string, CueSheet][] = [["generated", gen.sheet as unknown as CueSheet]];
    const hw = path.join(rig, "cues", `target-${slug}-house.json`);
    if (fs.existsSync(hw)) shows.push(["hand-written", JSON.parse(fs.readFileSync(hw, "utf-8"))]);
    const arrivals = reading.sections.filter((s) => s.fn === "chorus" || s.fn === "drop" || s.fn === "instrumental").map((s) => s.bars[0]);
    for (const [name, sheet] of shows) {
      const show = sheetShow(sheet, map);
      const rows = barLights(show, reading.bars, dt);
      const d = dynamicsOf(rows, bigs);
      const landing = landingOf(show, reading.bars, arrivals);
      const group = name === "generated" && !SIX.includes(slug) ? "unseen" : name;
      all[group].push(d);
      if (Number.isFinite(landing)) landings[group].push(landing);
      console.log(`${slug.padEnd(21)} ${name.slice(0, 4)} | ${f2(d.quietLoud, 9)} ${f2(d.range, 7)} ${f2(d.r)} ${f2(d.arrival, 8)} ${f2(landing, 7)}  ${f2(d.litQuiet, 5)} /${f2(d.litLoud, 5)}  | ${d.arc.map((x) => x.toFixed(2)).join(" ")}`);
      if (name === "generated" && flag("--passages")) {
        const peak = d.peak;
        for (const p of gen.plan.placements) {
          const seg = rows.filter((x) => x.i >= p.bar && x.i < p.bar + p.bars);
          if (!seg.length) continue;
          const pas = gen.plan.passages.find((x) => x.bar === p.bar);
          console.log(`    ${String(p.bar).padStart(4)} +${String(p.bars).padEnd(3)} ${p.fn.padEnd(12)} ${p.treatment.padEnd(19)} level ${f2(mean(seg.map((x) => x.level)), 5)}  lit ${f2(mean(seg.map((x) => x.lit)), 5)}  light ${f2(mean(seg.map((x) => x.light)) / peak, 5)}${pas ? `  ret ${pas.ret}` : ""}${(p as { size?: string }).size ? `  ${(p as { size?: string }).size}` : ""}`);
        }
      }
    }
  }
  for (const [k, ds] of Object.entries(all)) if (ds.length > 1) console.log(`${`mean, ${k} (${ds.length})`.padEnd(26)} | ${f2(mean(ds.map((d) => d.quietLoud).filter(Number.isFinite)), 9)} ${f2(mean(ds.map((d) => d.range)), 7)} ${f2(mean(ds.map((d) => d.r)))} ${f2(mean(ds.map((d) => d.arrival).filter(Number.isFinite)), 8)} ${f2(mean(landings[k]), 7)}`);
}
