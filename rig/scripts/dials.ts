// What the dials do through a show (the broad audit's Q2: of the page's eight sliders a generated show moved one,
// the haze, and by its look's name): the rig's own evaluation of a sheet at the middle of every bar, set beside the
// reading's loudness level. Reported per sheet: the haze's density (its range, and how it goes with the level bar by
// bar: the hand-written Sandstorm 0.87), its structure's range, how much of the song the lasers' power is lifted, the
// bloom's and the exposure's ranges, and how often each moves.
//
//   npx tsx scripts/dials.ts                 every eval track's generated show with the dials and without, then the
//                                            six hand-written target shows
//   npx tsx scripts/dials.ts one children    some songs
//   npx tsx scripts/dials.ts one --seed 7    another seed
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, regrid, type CueSheet, type Show } from "../src/cues";
import { generateShow } from "../../planner/src/rules/index.ts";
import { readSong } from "../../planner/src/reading/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, "..");
const repo = path.resolve(rig, "..");
loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");

export interface DialReport {
  haze: [number, number]; hazeR: number; structure: [number, number];
  /** the share of the song's bars with the lasers' power over the sheet's, and the most it is lifted */
  lasersUp: number; lasersTop: number;
  bloom: [number, number]; exposure: [number, number];
  /** how many bars each differs from the bar before by more than a hundredth of its range */
  moves: { haze: number; structure: number; lasers: number; bloom: number; exposure: number };
}

function pearson(x: number[], y: number[]): number {
  const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
}

export function dialsOf(show: Show, bars: { start: number; end: number; level: number }[]): DialReport {
  const at = bars.map((b) => (b.start + b.end) / 2);
  const haze = at.map((t) => show.haze.valueAt(t)), structure = at.map((t) => show.hazeNoise.amount.valueAt(t));
  const base = show.grade.laser.valueAt(-1e9);
  const lasers = at.map((t) => (base > 0 ? show.grade.laser.valueAt(t) / base : 1));
  const bloom = at.map((t) => show.grade.bloom.valueAt(t)), exposure = at.map((t) => show.grade.exposure.valueAt(t));
  const range = (v: number[]): [number, number] => [Math.min(...v), Math.max(...v)];
  const moves = (v: number[], step: number) => v.filter((x, i) => i > 0 && Math.abs(x - v[i - 1]) > step).length;
  return {
    haze: range(haze), hazeR: pearson(bars.map((b) => b.level), haze), structure: range(structure),
    lasersUp: lasers.filter((x) => x > 1.01).length / Math.max(1, lasers.length), lasersTop: Math.max(...lasers),
    bloom: range(bloom), exposure: range(exposure),
    moves: { haze: moves(haze, 0.0005), structure: moves(structure, 0.01), lasers: moves(lasers, 0.01), bloom: moves(bloom, 0.005), exposure: moves(exposure, 0.002) },
  };
}

function sheetShow(sheet: CueSheet, map: unknown): Show {
  const g = gridFromMap(map as never, sheet.map as string);
  return buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g);
}

const f = (x: number, d = 3) => x.toFixed(d);
export const fmtDials = (name: string, d: DialReport) =>
  `${name.padEnd(46)} haze ${f(d.haze[0])}-${f(d.haze[1])} (r ${f(d.hazeR, 2).padStart(5)}, ${String(d.moves.haze).padStart(3)} moves)  structure ${f(d.structure[0], 2)}-${f(d.structure[1], 2)} (${String(d.moves.structure).padStart(3)})  lasers up ${String(Math.round(100 * d.lasersUp)).padStart(3)} % (x${f(d.lasersTop, 2)})  bloom ${f(d.bloom[0], 2)}-${f(d.bloom[1], 2)} (${String(d.moves.bloom).padStart(2)})  exposure ${f(d.exposure[0], 2)}-${f(d.exposure[1], 2)} (${String(d.moves.exposure).padStart(2)})`;

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const flag = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const seedArg = flag("--seed");
  const seed = seedArg !== undefined ? Number(seedArg) >>> 0 : undefined;
  const want = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
  const tracks = want.length ? want : ["amaranth", "becoming-insane", "children", "get-lucky", "in-da-club", "losing-my-religion", "once-upon-a-time", "one", "sandstorm", "sk8er-boi", "someone-like-you", "vagrant-story-opening"];
  const rs: { on: number[]; off: number[] } = { on: [], off: [] };
  for (const slug of tracks) {
    const map = JSON.parse(fs.readFileSync(path.join(repo, "maps", `${slug}.json`), "utf-8"));
    const bars = readSong(map).bars;
    for (const dials of [false, true]) {
      const gen = generateShow(map, { seed, dials });
      const d = dialsOf(sheetShow(gen.sheet as unknown as CueSheet, map), bars);
      (dials ? rs.on : rs.off).push(d.hazeR);
      console.log(fmtDials(`${slug} (${gen.plan.song.cls}) ${dials ? "with the dials" : "without       "}`, d));
    }
  }
  const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
  console.log(`the haze against the level, bar by bar, over these shows: ${f(mean(rs.off), 2)} without the dials, ${f(mean(rs.on), 2)} with them`);
  if (!want.length) for (const file of fs.readdirSync(path.join(rig, "cues")).filter((x) => x.startsWith("target-")).sort()) {
    const sheet = JSON.parse(fs.readFileSync(path.join(rig, "cues", file), "utf-8")) as CueSheet;
    const map = JSON.parse(fs.readFileSync(path.join(repo, sheet.map as string), "utf-8"));
    console.log(fmtDials(`${file.replace(/\.json$/, "")} (hand-written)`, dialsOf(sheetShow(sheet, map), readSong(map).bars)));
  }
}
