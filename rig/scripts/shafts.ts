// What the beam class does in a show (the house's sixteen narrow shafts: `portal-beam`, the library's `shafts`,
// and `house-beam`, its `house-shafts`). The rig's own evaluation of each show sampled four times a second: how much
// of the song each cluster is lit, how bright, how much of that it is moving, and the stretches it is lit, by bar.
// Beside the generated shows, the six hand-written target shows the owner judged, which are what the library was
// written from: what they did with the shafts is the measure of what a generated show should.
//
//   npx tsx scripts/shafts.ts                          the generated shows of the eval tracks, then the target shows
//   npx tsx scripts/shafts.ts becoming-insane --seed 7 one song at another seed
//   npx tsx scripts/shafts.ts --sheet target-sk8er-boi-house   a committed sheet
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, regrid, evalPair, blankState, type CueSheet, type Show } from "../src/cues";
import { PAIRS } from "../src/rig";
import { generateShow } from "../../planner/src/rules/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, "..");
const repo = path.resolve(rig, "..");
loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");

export const SHAFT_LANES = ["portal-beam", "house-beam"] as const;
export interface ShaftReport {
  seconds: number;
  /** seconds lit (any pair over a twentieth), the mean level of the lit pairs while lit, the seconds of that in
   *  which a lit pair's aim is moving (over two degrees a second), and the seconds it is lit hard (over a half) */
  lit: number; level: number; moving: number; hard: number;
  /** the stretches (a second and more) it is lit: first bar, length in bars, its top level */
  runs: { bar: number; bars: number; top: number }[];
}

export function shaftsOf(show: Show, lane: string, from = show.window.start, to = show.window.end): ShaftReport {
  const dt = 0.25, state = blankState();
  const pairs = PAIRS.filter((p) => p.lane === lane);
  const last = new Map<number, [number, number]>();
  let lit = 0, sum = 0, n = 0, moving = 0, hard = 0;
  const runs: ShaftReport["runs"] = [];
  let run: { t0: number; top: number } | null = null;
  const close = (t: number) => {
    if (run && t - run.t0 >= 1) {
      const b0 = show.grid.locate(run.t0).bar?.i ?? 0, b1 = show.grid.locate(t - dt).bar?.i ?? b0;
      runs.push({ bar: b0, bars: b1 - b0 + 1, top: Math.round(run.top * 100) / 100 });
    }
    run = null;
  };
  for (let t = from; t < to; t += dt) {
    let any = false, moves = false, top = 0;
    for (const pair of pairs) {
      evalPair(show, show.pairs.get(pair.id)!, t, state);
      const was = last.get(pair.id);
      last.set(pair.id, [state.pan, state.tilt]);
      if (state.intensity <= 0.05) continue;
      any = true; sum += state.intensity; n++; top = Math.max(top, state.intensity);
      if (was && Math.hypot(state.pan - was[0], state.tilt - was[1]) / dt > 2) moves = true;
    }
    if (!any) { close(t); continue; }
    lit += dt;
    if (moves) moving += dt;
    if (top > 0.5) hard += dt;
    if (!run) run = { t0: t, top }; else run.top = Math.max(run.top, top);
  }
  close(to);
  const r = (x: number) => Math.round(x * 100) / 100;
  return { seconds: r(to - from), lit: r(lit), level: r(n ? sum / n : 0), moving: r(moving), hard: r(hard), runs };
}

function sheetShow(sheet: CueSheet, map: unknown): Show {
  const g = gridFromMap(map as never, sheet.map as string);
  return buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g);
}

const pct = (x: number, of: number) => `${String(Math.round((100 * x) / Math.max(1e-9, of))).padStart(3)} %`;
export const fmtShafts = (lane: string, c: ShaftReport) =>
  `  ${lane.padEnd(12)} lit ${pct(c.lit, c.seconds)} of the song at ${c.level.toFixed(2)}; over a half ${pct(c.hard, c.seconds)}; moving ${pct(c.moving, c.lit)} of its lit time; ${c.runs.length} stretches: ${c.runs.slice(0, 14).map((s) => `${s.bar}${s.bars > 1 ? `-${s.bar + s.bars - 1}` : ""}@${s.top}`).join(", ")}${c.runs.length > 14 ? ", ..." : ""}`;

function say(name: string, show: Show): void {
  console.log(name);
  for (const lane of SHAFT_LANES) console.log(fmtShafts(lane, shaftsOf(show, lane)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const flag = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const fromSheet = (name: string) => {
    const sheet = JSON.parse(fs.readFileSync(path.join(rig, "cues", `${name}.json`), "utf-8")) as CueSheet;
    const map = JSON.parse(fs.readFileSync(path.join(repo, sheet.map as string), "utf-8"));
    say(name, sheetShow(sheet, map));
  };
  const sheetName = flag("--sheet");
  if (sheetName) fromSheet(sheetName);
  else {
    const seedArg = flag("--seed");
    const seed = seedArg !== undefined ? Number(seedArg) >>> 0 : undefined;
    const want = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
    const tracks = want.length ? want : ["amaranth", "becoming-insane", "children", "get-lucky", "in-da-club", "losing-my-religion", "once-upon-a-time", "one", "sandstorm", "sk8er-boi", "someone-like-you", "vagrant-story-opening"];
    for (const slug of tracks) {
      const map = JSON.parse(fs.readFileSync(path.join(repo, "maps", `${slug}.json`), "utf-8"));
      const gen = generateShow(map, { seed });
      say(`${slug} (${gen.plan.song.cls}, seed ${gen.plan.song.seed}), generated`, sheetShow(gen.sheet as unknown as CueSheet, map));
    }
    if (!want.length) for (const f of fs.readdirSync(path.join(rig, "cues")).filter((f) => f.startsWith("target-")).sort()) fromSheet(f.replace(/\.json$/, ""));
  }
}
