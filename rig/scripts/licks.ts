// What a lick's statement puts on the rig (the owner, 2026-11-15: a short punchy lick played "even more
// aggressively/loudly (more lasers/energy/etc.) than in a solo"; planner/src/rules/licks.ts). The rig's own evaluation
// of a generated show through each lick the reading found, twenty times a second: how many laser projectors are lit
// and how many beams they show, how many laser rows carry light at all, and the spots' mean level; beside the same
// show written without the statements.
//
//   npx tsx scripts/licks.ts <slug> [--seed n]      a repo map (maps/<slug>.json) or a library song (the work dir's)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, evalPair, blankState, type CueSheet, type Show } from "../src/cues";
import { CLUSTERS, PAIRS } from "../src/rig";
import { laneNow } from "./vocals";
import { generateShow } from "../../planner/src/rules/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, ".."), repo = path.resolve(rig, "..");

export interface LickSpan { bars: [number, number]; start: number; end: number }
/** A lick as the rig plays it: the laser rows that carry light at some moment of it, the projectors lit and the beams
 *  shown on average and at the most, and the spots' mean level; and where the cluster that plays its notes (`line`)
 *  is named, the share of the lasers' light that cluster carries (every lit beam's level summed, projector by
 *  projector) and how bright one of its lit beams is on average against one of the rest's. */
export interface LickMeasure { bars: [number, number]; rows: number; projectors: number; beams: number; most: number; spots: number; line?: string; lineShare?: number; lineBeam?: number; restBeam?: number }

/** The laser cluster a sheet has playing a lick's notes from its first bar (the statement's cue says so), if any. */
export function lineOf(sheet: CueSheet, lick: LickSpan): string | undefined {
  const cues = ((sheet as unknown as { cues?: { bar: number; fixtures: string[]; note?: string }[] }).cues ?? []);
  return cues.find((c) => c.bar >= lick.bars[0] && c.bar <= lick.bars[1] && /^the lick: .*on its notes/.test(c.note ?? ""))?.fixtures[0];
}

/** Every lit laser beam's level at t, cluster by cluster: the light summed, and the beams lit. */
function laserLight(show: Show, t: number): Map<string, { light: number; lit: number }> {
  const state = blankState(), out = new Map<string, { light: number; lit: number }>();
  for (const pair of PAIRS) {
    if (pair.cls !== "laser") continue;
    evalPair(show, show.pairs.get(pair.id)!, t, state);
    const n = Math.max(1, Math.round(state.beams));
    const x = out.get(pair.lane) ?? { light: 0, lit: 0 };
    pair.heads.forEach((_h, m) => {
      const mask = m === 1 && state.laser.split ? state.laser.maskRight : state.laser.mask;
      const g = state.intensity * state.side[Math.min(m, 1)];
      if (g <= 0.02) return;
      for (let q = 0; q < n; q++) { const v = g * mask[q]; if (v > 0.02) { x.light += v; x.lit++; } }
    });
    out.set(pair.lane, x);
  }
  return out;
}

export function measureLick(show: Show, lick: LickSpan, line?: string): LickMeasure {
  const lasers = [...CLUSTERS.values()].filter((c) => c.cls === "laser").map((c) => c.name);
  const spots = PAIRS.filter((p) => p.cls === "spot");
  const state = blankState();
  const t0 = lick.start, t1 = Math.max(lick.end, lick.start + 0.2);
  const lit = new Set<string>();
  let projectors = 0, beams = 0, most = 0, level = 0, n = 0;
  let lineLight = 0, lineLit = 0, restLight = 0, restLit = 0;
  for (let t = t0; t < t1; t += 0.05) {
    if (line) for (const [lane, x] of laserLight(show, t)) { if (lane === line) { lineLight += x.light; lineLit += x.lit; } else { restLight += x.light; restLit += x.lit; } }
    let p = 0, b = 0;
    for (const lane of lasers) { const now = laneNow(show, lane, t); p += now.given; b += now.shown; if (now.given > 0 && now.shown > 0) lit.add(lane); }
    let s = 0; for (const pair of spots) { evalPair(show, show.pairs.get(pair.id)!, t, state); s += state.intensity; }
    projectors += p; beams += b; most = Math.max(most, b); level += s / Math.max(1, spots.length); n++;
  }
  const r = (x: number) => Math.round((x / Math.max(1, n)) * 100) / 100;
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return { bars: lick.bars, rows: lit.size, projectors: r(projectors), beams: r(beams), most, spots: r(level),
    ...(line ? { line, lineShare: r2(lineLight / Math.max(1e-9, lineLight + restLight)), lineBeam: r2(lineLight / Math.max(1, lineLit)), restBeam: r2(restLight / Math.max(1, restLit)) } : {}) };
}

function main(): void {
  const args = process.argv.slice(2);
  const slug = args.find((a) => !a.startsWith("--") && !/^\d+$/.test(a));
  if (!slug) throw new Error("which song?");
  const s = args.indexOf("--seed"), seed = s >= 0 ? Number(args[s + 1]) >>> 0 : undefined;
  const work = path.resolve(repo, "..", "Refract-work", "library", "maps", `${slug}.json`);
  const file = fs.existsSync(path.join(repo, "maps", `${slug}.json`)) ? path.join(repo, "maps", `${slug}.json`) : work;
  const map = JSON.parse(fs.readFileSync(file, "utf-8"));
  loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");
  const build = (licks: boolean) => { const gen = generateShow(map, { seed, licks }); const sheet = gen.sheet as unknown as CueSheet; return { gen, sheet, show: buildShow(sheet, gridFromMap(map as never, sheet.map as string)) }; };
  const on = build(true), off = build(false);
  const licks = on.gen.plan.reading.licks;
  console.log(`${slug} (${on.gen.plan.song.cls}): ${licks.length} lick${licks.length === 1 ? "" : "s"}; ${on.show.warnings.length} warnings (${off.show.warnings.length} without the statements)`);
  for (const w of on.show.warnings.filter((x) => !off.show.warnings.includes(x)).slice(0, 8)) console.log(`    new warning: ${w.slice(0, 220)}`);
  for (const l of licks) {
    const line = lineOf(on.sheet, l);
    const a = measureLick(on.show, l, line), b = measureLick(off.show, l);
    console.log(`  bars ${l.bars[0]}-${l.bars[1]} (${l.why})`);
    console.log(`    as a statement: ${a.rows} laser rows, ${a.projectors} projectors lit, ${a.beams} beams shown (${a.most} at the most), spots at ${a.spots}`);
    console.log(`      the line: ${line ? `${line}, ${Math.round(100 * a.lineShare!)} % of the lasers' light, a lit beam at ${a.lineBeam} against ${a.restBeam} for the rest` : "no cluster plays its notes"}`);
    console.log(`    without:        ${b.rows} laser rows, ${b.projectors} projectors lit, ${b.beams} beams shown (${b.most} at the most), spots at ${b.spots}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) main();
