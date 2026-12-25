// Where the centre truss's lasers point (the owner on the emitters tour, 2026-11-11: "i didn't see the center truss
// lasers pointing down very often, which could add more of another dimension"): the rig's own evaluation of each
// generated show sampled four times a second, and for every lit beam of the centre row (`laser-mid`) what it ends on
// (beamEnd, the crowd standing still): the deck in front of the band, the crowd, the LED wall, or nothing (over the
// heads to the back of the room, or up). Reported per show: how much of the song the row is lit, how much of that it
// points down (most of its lit beams on the deck or the crowd), and the stretches it does, by bar.
//
//   npx tsx scripts/centre.ts                          the generated shows of the analysed tracks, at their own seeds
//   npx tsx scripts/centre.ts becoming-insane --seed 7 one song at another seed
//   npx tsx scripts/centre.ts --sheet library-centre-down-house   a committed sheet (a tour)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, regrid, evalPair, blankState, type CueSheet, type Show } from "../src/cues";
import { PAIRS, HEADS, CROWD, beamDir, beamEnd, emitterPos } from "../src/rig";
import { stillMotion } from "../src/crowd";
import { fanBeamDir } from "../src/patterns";
import { generateShow } from "../../planner/src/rules/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, "..");
const repo = path.resolve(rig, "..");
loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");

export type End = "deck" | "crowd" | "wall" | "band" | "hall" | "out";
export interface CentreReport {
  seconds: number;
  /** seconds the row is lit, and of those the seconds most of its lit beams end on the deck, on the crowd */
  lit: number; deck: number; crowd: number;
  /** the stretches (a second and more) it points down: their first bar and length in bars, where they end */
  down: { bar: number; bars: number; on: "deck" | "crowd" }[];
}

/** Where the centre row's lit beams end at time t: a count per surface (none when the row is dark). */
export function centreEnds(show: Show, t: number, lane = "laser-mid"): Record<End, number> | null {
  const state = blankState(), d = new Vector3(), a = new Vector3(), tmp = new Vector3(), o = new Vector3();
  const out: Record<End, number> = { deck: 0, crowd: 0, wall: 0, band: 0, hall: 0, out: 0 };
  let lit = false;
  for (const pair of PAIRS) {
    if (pair.lane !== lane) continue;
    evalPair(show, show.pairs.get(pair.id)!, t, state);
    if (state.intensity <= 0.05) continue;
    lit = true;
    const n = Math.max(1, Math.round(state.beams));
    for (const hid of pair.heads) for (let b = 0; b < n; b++) {
      fanBeamDir(HEADS[hid].frame, state.pan, state.tilt, state.zoom, n, b, state.laser, d, a, tmp);
      emitterPos(HEADS[hid], beamDir(HEADS[hid].frame, state.pan, state.tilt, a), o);
      const e = beamEnd(o, d, 90);
      out[e.surface === "floor" ? "deck" : e.surface === "none" ? "out" : e.surface]++;
    }
  }
  return lit ? out : null;
}

export function centreOf(show: Show, from = show.window.start, to = show.window.end): CentreReport {
  CROWD.motion = stillMotion();
  const dt = 0.25;
  let lit = 0, deck = 0, crowd = 0;
  const down: CentreReport["down"] = [];
  let run: { t0: number; on: "deck" | "crowd" } | null = null;
  const close = (t: number) => {
    if (run && t - run.t0 >= 1) {
      const b0 = show.grid.locate(run.t0).bar?.i ?? 0, b1 = show.grid.locate(t - dt).bar?.i ?? b0;
      down.push({ bar: b0, bars: b1 - b0 + 1, on: run.on });
    }
    run = null;
  };
  for (let t = from; t < to; t += dt) {
    const e = centreEnds(show, t);
    if (!e) { close(t); continue; }
    lit += dt;
    const all = e.deck + e.crowd + e.wall + e.out;
    const on = e.deck + e.crowd > all / 2 ? (e.deck >= e.crowd ? "deck" : "crowd") : null;
    if (on === "deck") deck += dt; else if (on === "crowd") crowd += dt;
    if (on && run && run.on !== on) close(t);
    if (on && !run) run = { t0: t, on };
    if (!on) close(t);
  }
  close(to);
  const r = (x: number) => Math.round(x * 100) / 100;
  return { seconds: r(to - from), lit: r(lit), deck: r(deck), crowd: r(crowd), down };
}

function sheetShow(sheet: CueSheet, map: unknown): Show {
  const g = gridFromMap(map as never, sheet.map as string);
  return buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g);
}

const pct = (x: number, of: number) => `${String(Math.round((100 * x) / Math.max(1e-9, of))).padStart(3)} %`;
export const fmtCentre = (name: string, c: CentreReport) =>
  `${name.padEnd(36)} lit ${pct(c.lit, c.seconds)} of the song; of that down ${pct(c.deck + c.crowd, c.lit)} (deck ${pct(c.deck, c.lit)}, crowd ${pct(c.crowd, c.lit)}); ${c.down.length} stretches down: ${c.down.map((s) => `${s.bar}${s.bars > 1 ? `-${s.bar + s.bars - 1}` : ""} ${s.on}`).join(", ")}`;

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const flag = (k: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
  const sheetName = flag("--sheet");
  if (sheetName) {
    const sheet = JSON.parse(fs.readFileSync(path.join(rig, "cues", `${sheetName}.json`), "utf-8")) as CueSheet;
    const map = JSON.parse(fs.readFileSync(path.join(repo, sheet.map as string), "utf-8"));
    console.log(fmtCentre(sheetName, centreOf(sheetShow(sheet, map), )));
  } else {
    const seedArg = flag("--seed");
    const seed = seedArg !== undefined ? Number(seedArg) >>> 0 : undefined;
    const want = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
    const tracks = want.length ? want : ["amaranth", "becoming-insane", "children", "get-lucky", "in-da-club", "losing-my-religion", "once-upon-a-time", "one", "sandstorm", "sk8er-boi", "someone-like-you", "vagrant-story-opening"];
    for (const slug of tracks) {
      const map = JSON.parse(fs.readFileSync(path.join(repo, "maps", `${slug}.json`), "utf-8"));
      const gen = generateShow(map, { seed });
      console.log(fmtCentre(`${slug} (${gen.plan.song.cls}, seed ${gen.plan.song.seed})`, centreOf(sheetShow(gen.sheet as unknown as CueSheet, map))));
    }
  }
}
