// How much of a show moves (the owner on the generated shows, 2026-11-09: "most of the song is relatively static as far
// as rotation and motion goes"): the rig's own evaluation of a sheet sampled every 0.1 s, and for every lit fixture
// whether it is moving (its aim travelling: a head's pan or tilt, a laser fan's aim), and for a laser whether its fan is
// turning (the roll changing), rippling, or changing its shape (ring, spread). Reported per sheet: the share of lit
// fixture-time in motion (heads, lasers), the share of lit laser time turning, and the stretches where the rig stands
// still (under a fifth of what is lit moving for four seconds or more).
//
//   npx tsx scripts/motion.ts                         the six target sheets beside their generated shows, and the unseen
//   npx tsx scripts/motion.ts sk8er-boi amaranth      some songs (a target sheet where there is one)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, regrid, evalPair, blankState, type CueSheet, type Show } from "../src/cues";
import { generateShow } from "../../planner/src/rules/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, "..");
const repo = path.resolve(rig, "..");
loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");

export interface Motion { lit: number; heads: number; lasers: number; turning: number; still: number; stillRuns: number; longestStill: number; seconds: number }

export function motionOf(show: Show, from = show.window.start, to = show.window.end): Motion {
  const dt = 0.1;
  const prev = new Map<string, { pan: number; tilt: number; roll: number; ring: number; ripple: number }>();
  const st = blankState();
  let litH = 0, movH = 0, litL = 0, movL = 0, turnL = 0;
  let stillT = 0, run = 0, runs = 0, longest = 0;
  for (let t = from; t < to; t += dt) {
    let lit = 0, moving = 0;
    for (const [id, ch] of show.pairs) {
      const s = evalPair(show, ch, t, st);
      const p = prev.get(id);
      const now = { pan: s.pan, tilt: s.tilt, roll: s.laser.roll, ring: s.laser.ring, ripple: s.laser.rippleAmp };
      prev.set(id, now);
      if (!p || s.intensity < 0.05 || ch.pair.cls === "strobe" || ch.pair.cls === "blinder") continue;
      const aim = Math.abs(now.pan - p.pan) + Math.abs(now.tilt - p.tilt) > 0.4;   // 4 deg/s and more
      if (ch.pair.cls === "laser") {
        const turn = Math.abs(now.roll - p.roll) > 0.4 || now.ripple > 0.5 || Math.abs(now.ring - p.ring) > 0.2;
        litL++; if (aim || turn) movL++; if (turn) turnL++;
        lit++; if (aim || turn) moving++;
      } else {
        litH++; if (aim) movH++;
        lit++; if (aim) moving++;
      }
    }
    const still = lit > 0 && moving / lit < 0.2;
    if (still) { stillT += dt; run += dt; } else { if (run >= 4) { runs++; longest = Math.max(longest, run); } run = 0; }
  }
  if (run >= 4) { runs++; longest = Math.max(longest, run); }
  const r = (x: number) => Math.round(x * 100) / 100;
  return { lit: r(litH + litL), heads: r(movH / Math.max(1, litH)), lasers: r(movL / Math.max(1, litL)), turning: r(turnL / Math.max(1, litL)), still: r(stillT / (to - from)), stillRuns: runs, longestStill: r(longest), seconds: r(to - from) };
}

function sheetShow(sheet: CueSheet, map: unknown): Show {
  const g = gridFromMap(map as never, sheet.map as string);
  return buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g);
}

const fmt = (name: string, m: Motion) => `${name.padEnd(34)} heads ${String(Math.round(m.heads * 100)).padStart(3)} %  lasers ${String(Math.round(m.lasers * 100)).padStart(3)} %  turning ${String(Math.round(m.turning * 100)).padStart(3)} %  still ${String(Math.round(m.still * 100)).padStart(3)} % of the song (${m.stillRuns} stretches of 4 s+, longest ${m.longestStill.toFixed(1)} s)`;

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const want = process.argv.slice(2);
  const tracks = want.length ? want : ["someone-like-you", "losing-my-religion", "children", "sk8er-boi", "sandstorm", "becoming-insane", "amaranth", "one", "get-lucky"];
  for (const slug of tracks) {
    const map = JSON.parse(fs.readFileSync(path.join(repo, "maps", `${slug}.json`), "utf-8"));
    const target = path.join(rig, "cues", `target-${slug}-house.json`);
    if (fs.existsSync(target)) console.log(fmt(`${slug} (hand-written)`, motionOf(sheetShow(JSON.parse(fs.readFileSync(target, "utf-8")), map))));
    const gen = generateShow(map);
    console.log(fmt(`${slug} (generated, ${gen.plan.song.cls})`, motionOf(sheetShow(gen.sheet as unknown as CueSheet, map))));
  }
}
