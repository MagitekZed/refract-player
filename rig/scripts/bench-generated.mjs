// The judge's GPU check for the generated shows (planner/src/rules, step 3): for every analysed track, the busiest
// passage of its generated show (the most laser beams lit, then the most lit heads, by the looks the sheet writes) is
// benched on the headless bench (bench.mjs, GEN=1: the dev server writes the show on request) at the finest froxel grid
// with everything on, one settled row looping over that passage's bars, with a capture. The budget is 12 ms of GPU a
// frame at p95 (13 the ceiling; the owner, 2026-11-11; 11 before). Results: spike/bench-generated.json, and a table on stdout.
//
//   RIG_URL=http://localhost:5194 node scripts/bench-generated.mjs            every analysed track
//   ONLY=sk8er-boi,children RIG_URL=... node scripts/bench-generated.mjs    some of them
//
// Each big design's first phrase gets a row (DESIGNS=0 skips them), and each track's first driven build where the centre
// row rises from the deck (RISES=0 skips them).
// Check `nvidia-smi` first (the owner may be gaming on the card) and park the browser pane on a static page.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const rigDir = path.resolve(here, "..");
const repo = path.resolve(rigDir, "..");
const URL_BASE = process.env.RIG_URL ?? "http://localhost:5191";
const GRID = process.env.GRID ?? "480x270x160";
// the owner, 2026-11-11 (on the crowd of figures): "we can probably go to 12 or 13 ms as the target"; 11 until then
const BUDGET_MS = 12;
// BENCH_GEN_OUT names the record (default spike/bench-generated.json), so a partial or A/B run does not replace the full one
const OUT_NAME = process.env.BENCH_GEN_OUT ?? "bench-generated.json";
const only = (process.env.ONLY ?? "").split(",").filter(Boolean);
const tracks = fs.readdirSync(path.join(repo, "maps")).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(0, -5)).filter((t) => !only.length || only.includes(t)).sort();

/** How busy a section's look is: lit laser beams first (each beam is a line through the haze), then lit heads. */
function load(look) {
  let beams = 0, heads = 0;
  for (const [cluster, e] of Object.entries(look?.roles ?? {})) {
    const lit = (e.intensity ?? 1) > 0;
    if (!lit) continue;
    if (cluster.startsWith("laser-")) beams += typeof e.beams === "number" ? e.beams : 6;
    else if (!cluster.startsWith("strobe-") && !cluster.startsWith("blinder-")) heads++;
  }
  return { beams, heads };
}

const run = (env) => new Promise((resolve, reject) => {
  const p = spawn(process.execPath, [path.join(here, "bench.mjs")], { cwd: rigDir, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "inherit"] });
  let out = "";
  p.stdout.on("data", (d) => { out += d; process.stdout.write(d); });
  p.on("exit", (code) => (code === 0 ? resolve(out) : reject(new Error(`bench.mjs exited ${code}`))));
});

const rows = [];
/** the first phrase each big design plays on, over the tracks benched (planner/src/library/designs.ts): its mounts are
 *  brought in by programme, which the looks' count above does not see, so each design gets a row of its own */
const designs = new Map();
/** each track's first driven build, where the centre truss's row rises from the deck (planner build.riser, 2026-11-11):
 *  brought in by programme too, so its last bars (the row over the crowd beside the stage's cones) get a row each */
const rises = new Map();
for (const track of tracks) {
  const [sheet, map] = await Promise.all([
    fetch(`${URL_BASE}/api/generate?track=${track}`).then((r) => r.json()),
    fetch(`${URL_BASE}/maps/${track}.json`).then((r) => r.json()),
  ]);
  for (const s of sheet.sections) for (const m of s.label.matchAll(/design ([a-z]+)(?: back)? @(\d+)/g)) if (!designs.has(m[1])) designs.set(m[1], { track, at: Number(m[2]), map });
  for (const s of sheet.sections) { const m = /the centre row rises from the deck @(\d+)/.exec(s.label); if (m && !rises.has(track) && s.bars >= 4) rises.set(track, { from: Math.max(Number(m[1]), s.bar + s.bars - 4), to: s.bar + s.bars - 1, map }); }
  const scored = sheet.sections.map((s) => ({ s, ...load(sheet.looks[s.look]) })).sort((a, b) => b.beams - a.beams || b.heads - a.heads || b.s.bar - a.s.bar);
  const top = scored[0];
  const bar = map.grid.bars.find((b) => b.i === top.s.bar + Math.min(1, top.s.bars - 1));
  const last = top.s.bar + Math.max(0, Math.min(top.s.bars, 8) - 1);
  console.log(`\n== ${track}: bars ${top.s.bar}-${last} (${top.s.label}): ${top.beams} beams, ${top.heads} head clusters lit`);
  const name = `bench-generated-${track}.json`;
  await run({ RIG_URL: URL_BASE, SCENE: "house", TRACK: track, GEN: "1", BENCH_T: String(bar.start + 0.05), BENCH_BARS: `${top.s.bar}-${last}`, MODES: "froxel", GRIDS: GRID, FEATURE_GRIDS: GRID, FEATURES: "all", SHOT_LIST: `generated-${track}:${bar.start + 0.05}:froxel:${GRID}`, SHOT_PREFIX: "", BENCH_OUT: name });
  const res = JSON.parse(fs.readFileSync(path.join(rigDir, "spike", name), "utf-8"));
  const r = res.results[0];
  rows.push({ track, bars: [top.s.bar, last], label: top.s.label, beams: top.beams, heads: top.heads, gpuAvgMs: r.gpuTotalAvgMs, gpuP95Ms: r.gpuTotalP95Ms, fps: r.fps, settled: r.gpuSettled, smClockMHz: r.smClockMHz, shot: res.shots[0]?.file ?? null });
  fs.rmSync(path.join(rigDir, "spike", name));
}
if (process.env.DESIGNS !== "0") for (const [id, { track, at, map }] of designs) {
  const bar = map.grid.bars.find((b) => b.i === at + 1);
  console.log(`
== ${track}: the ${id} design, bars ${at}-${at + 3}`);
  const name = `bench-generated-${track}-${id}.json`;
  await run({ RIG_URL: URL_BASE, SCENE: "house", TRACK: track, GEN: "1", BENCH_T: String(bar.start + 0.05), BENCH_BARS: `${at}-${at + 3}`, MODES: "froxel", GRIDS: GRID, FEATURE_GRIDS: GRID, FEATURES: "all", SHOT_LIST: `generated-${track}-${id}:${bar.start + 0.05}:froxel:${GRID}`, SHOT_PREFIX: "", BENCH_OUT: name });
  const res = JSON.parse(fs.readFileSync(path.join(rigDir, "spike", name), "utf-8"));
  const r = res.results[0];
  rows.push({ track, bars: [at, at + 3], label: `design ${id}`, beams: null, heads: null, gpuAvgMs: r.gpuTotalAvgMs, gpuP95Ms: r.gpuTotalP95Ms, fps: r.fps, settled: r.gpuSettled, smClockMHz: r.smClockMHz, shot: res.shots[0]?.file ?? null });
  fs.rmSync(path.join(rigDir, "spike", name));
}
if (process.env.RISES !== "0") for (const [track, { from, to, map }] of rises) {
  const bar = map.grid.bars.find((b) => b.i === from);
  console.log(`
== ${track}: the centre row rising through the build, bars ${from}-${to}`);
  const name = `bench-generated-${track}-rise.json`;
  await run({ RIG_URL: URL_BASE, SCENE: "house", TRACK: track, GEN: "1", BENCH_T: String(bar.start + 0.05), BENCH_BARS: `${from}-${to}`, MODES: "froxel", GRIDS: GRID, FEATURE_GRIDS: GRID, FEATURES: "all", SHOT_LIST: `generated-${track}-rise:${bar.start + 0.05}:froxel:${GRID}`, SHOT_PREFIX: "", BENCH_OUT: name });
  const res = JSON.parse(fs.readFileSync(path.join(rigDir, "spike", name), "utf-8"));
  const r = res.results[0];
  rows.push({ track, bars: [from, to], label: "build rise", beams: null, heads: null, gpuAvgMs: r.gpuTotalAvgMs, gpuP95Ms: r.gpuTotalP95Ms, fps: r.fps, settled: r.gpuSettled, smClockMHz: r.smClockMHz, shot: res.shots[0]?.file ?? null });
  fs.rmSync(path.join(rigDir, "spike", name));
}
const out = { when: new Date().toISOString(), grid: GRID, budgetMs: BUDGET_MS, rows, worst: rows.reduce((m, r) => Math.max(m, r.gpuP95Ms), 0) };
fs.mkdirSync(path.join(rigDir, "spike"), { recursive: true });
fs.writeFileSync(path.join(rigDir, "spike", OUT_NAME), JSON.stringify(out, null, 2));
console.log("\n| track | busiest bars | beams | heads | GPU avg / p95 (ms) | clock (MHz) | settled |");
console.log("|---|---|---|---|---|---|---|");
for (const r of rows) console.log(`| ${r.track} | ${r.bars.join("-")}${r.beams === null ? ` (${r.label})` : ""} | ${r.beams ?? "-"} | ${r.heads ?? "-"} | ${r.gpuAvgMs.toFixed(2)} / ${r.gpuP95Ms.toFixed(2)} | ${r.smClockMHz ? `${r.smClockMHz.min}-${r.smClockMHz.max}` : "-"} | ${r.settled ? "yes" : "no"} |`);
console.log(`\nworst p95 ${out.worst.toFixed(2)} ms against the ${BUDGET_MS} ms budget: ${out.worst < BUDGET_MS ? "under" : "OVER"}`);
