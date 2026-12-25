// Repeatable measurement of the spike: drives the page in headless Chrome (GPU enabled, frame-rate limit off),
// benches every mode and froxel grid at the acceptance resolution (and, on the two finest grids, each of the
// post-decision features switched off in turn, so each one's cost is a difference of rows), and asks the page
// for 1440p screenshots of the look at fixed bar positions. Results go to spike/bench.json and are printed as
// a markdown table.
//
//   npm run dev            (in another terminal, or let this script start it)
//   npm run bench          -> spike/bench.json, spike/*.png
//
// Needs Chrome or Edge installed; set CHROME=<path> to override the lookup. RIG_URL=http://localhost:<port> uses
// (or starts) a server on another port, so a worktree's bench does not talk to another checkout's dev server.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const rigDir = path.resolve(here, "..");
const URL_BASE = process.env.RIG_URL ?? "http://localhost:5191";
const RES = process.env.RES ?? "2560x1440";
// SCENE picks rig/scenes/<name>.json (default: the spike's rig). TRACK picks the planner's sheet and grid
// (maps/<track>.cues.json on maps/<track>.json; default one), SHEET a hand-written sheet from rig/cues/ instead (the
// signed-off rows were measured with SHEET=one-heavy / one-heavy-house, keyed to the pilot grid). BENCH_T is the
// song time (s) the benches play from (default 274.5, bar 134 of the pilot grid; the planner's sheet for One is
// busiest around bar 134 of the map, 298.4 s). A scene other than default writes its numbers to
// spike/bench-<scene>.json and prefixes its captures with "<scene>-", so the default's table and captures stay
// the reference (BENCH_OUT and SHOT_PREFIX override).
const SCENE = process.env.SCENE ?? "default";
const TRACK = process.env.TRACK ?? "one";
const SHEET = process.env.SHEET ?? "";
// GEN=1 benches the planner's generated show for TRACK (the dev server writes it on request; SEED another seed than
// the track's own), as the picker's "Generated" heading plays it
const GEN = process.env.GEN === "1";
const SEED = process.env.SEED ?? "";
// EXTRA="crowd=lumps&hits=0" appends its own query parameters to the page URL (an A/B of a URL switch on one build)
const EXTRA = process.env.EXTRA ?? "";
const BENCH_T = Number(process.env.BENCH_T ?? 274.5);
const BENCH_OUT = process.env.BENCH_OUT ?? (SCENE === "default" ? "bench.json" : `bench-${SCENE}.json`);
const SHOT_PREFIX = process.env.SHOT_PREFIX ?? (SCENE === "default" ? "" : `${SCENE}-`);
const BENCH_MS = Number(process.env.BENCH_MS ?? 5000);
// BENCH_BARS=a-b loops the rows over that bar range of the sheet's grid (default: the whole window), so a row timed
// near the end of a short sheet does not wrap round to its quiet start
const BENCH_BARS = /^(\d+)-(\d+)$/.exec(process.env.BENCH_BARS ?? "");
// Before each timed row the bench waits for the page's rolling GPU pass time to hold within GPU_SETTLE_PCT for
// 2 s (default 6 %, capped at BENCH_SETTLE_MS): the card climbs its boost clock over ~10 s of sustained load
// (RTX 4070 Ti, 1500 -> 2730 MHz, measured 2026-11-07) and drops it again on any stall, and a row timed during a
// ramp reads 25-35 % slow (4.7 for 3.7 ms, 7.3 for 5.5 ms). Each row also records the SM clock nvidia-smi saw
// during its window (smClockMHz), so a row taken at 2000 MHz is not mistaken for one taken at 2700.
const BENCH_SETTLE_MS = Number(process.env.BENCH_SETTLE_MS ?? 30000);
const GPU_SETTLE_PCT = Number(process.env.GPU_SETTLE_PCT ?? 6);
const GPU_SETTLE_WINDOW_MS = 2000;
const MODES = (process.env.MODES ?? "froxel,cones,none").split(",");
const GRIDS = (process.env.GRIDS ?? "160x90x64,240x135x96,320x180x128,480x270x160").split(",");
// feature sets: which of the post-decision features are on. "all" is the show as built; the others switch one
// or both off (lasers in the haze; structured haze) so the cost of each is the difference between rows.
// `cull` is the froxel pass's per-tile cone cull (off = the signed-off every-cone gather, the A/B reference);
// `stress` lights that many cones in all (the rig's heads plus jittered copies: 96 is the house rig of
// docs/RIG-DESIGN.md), 0 = the rig as built.
// `hits` the laser landings on the crowd (the dot and the lit heads; the house only), `hitLook` their gains for a variant.
// the render options' signed-off look (src/render.ts RENDER_OFF)
const POST_OFF = { tone: "aces", dither: false, bloom: "stock", lineAA: false, softHaze: false, hazeSmooth: false };
const fset = (o) => ({ laserFog: true, structure: true, cull: true, laserCull: true, stress: 0, wallLight: true, hits: true, occlude: true, ...o });
const FEATURE_SETS = {
  all: fset({}),
  "no-wall-light": fset({ wallLight: false }),          // the LED wall's light into the haze off (the wall still shows)
  "no-laser-haze": fset({ laserFog: false }),
  "no-structure": fset({ structure: false }),
  none: fset({ laserFog: false, structure: false }),
  "cull-off": fset({ cull: false }),
  "stress-96": fset({ stress: 96 }),
  "stress-96-cull-off": fset({ stress: 96, cull: false }),
  "haze-glow-only": fset({ coreGain: 0 }),                 // diagnostic: the laser glow in the haze without the emitter cores
  "haze-glow-only-uniform": fset({ coreGain: 0, structure: false }),   // diagnostic: the glow alone in uniform haze
  "structure-x2": fset({ sliders: { structure: 2 } }),      // diagnostic: the structure amount doubled
  "laser-cull-off": fset({ laserCull: false }),               // diagnostic: every tile lists every beam (the laser glow's steps)
  "hits-off": fset({ hits: false }),                         // the laser landings on the crowd off (the beams still end on the heads)
  "hits-dot": fset({ hitLook: { stripe: 0, pool: 0 } }),      // variant: the dot alone, no lit heads
  "hits-heads": fset({ hitLook: { dot: 0 } }),                // variant: the lit heads alone, no dot
  "occlude-off": fset({ occlude: false }),                    // the fx pass drawn over the scene as before (no depth of the scene)
  "near-0.5": fset({ fogRange: { near: 0.5 } }),              // diagnostic: the haze grid starting 0.5 m from the lens instead of 2 m
  // the render-quality options (src/render.ts): all five on is the default since 2026-11-09 (`all` and `post-all`);
  // `post-off` is the signed-off look before them, and each `post-<one>` is that look with one option on
  "post-off": fset({ render: POST_OFF }),
  "post-agx": fset({ render: { ...POST_OFF, tone: "agx" } }),
  "post-neutral": fset({ render: { ...POST_OFF, tone: "neutral" } }),
  "post-dither": fset({ render: { ...POST_OFF, dither: true } }),
  "post-bloom-soft": fset({ render: { ...POST_OFF, bloom: "soft" } }),
  "post-lineaa": fset({ render: { ...POST_OFF, lineAA: true } }),
  "post-softhaze": fset({ render: { ...POST_OFF, softHaze: true } }),
  "post-hazesmooth": fset({ render: { ...POST_OFF, hazeSmooth: true } }),
  "post-all": fset({ render: { tone: "neutral", dither: true, bloom: "soft", lineAA: true, softHaze: true, hazeSmooth: true } }),
  "tune-bloom-c": fset({ bloomParams: { threshold: 0.2, knee: 1.0, radius: 1.0 } }),   // tuning: a lower bloom threshold than the soft one
  "tune-dither-xy": fset({ ditherXY: 1 }),                                             // tuning: the haze lookup jittered across too (a grain)
};
const FEATURE_GRIDS = (process.env.FEATURE_GRIDS ?? "480x270x160,320x180x128").split(",");
const FEATURE_ROWS = (process.env.FEATURES ?? "all,no-laser-haze,no-structure,none,cull-off,stress-96,stress-96-cull-off").split(",");
const SHOTS = [
  // name, song time (s), mode, grid, camera (null = the cue sheet's), features. Bar 128 = 261.888 s, bar 133 = 271.819 s
  // (One, the pilot grid kept in src/data/one.grid.json).
  ["bar130-froxel-240", 266.9, "froxel", "240x135x96"],
  ["bar130-froxel-480", 266.9, "froxel", "480x270x160"],
  ["bar131-froxel-480", 269.6, "froxel", "480x270x160"],
  ["bar133-froxel-480", 272.1, "froxel", "480x270x160"],
  ["bar134-froxel-480", 275.2, "froxel", "480x270x160"],
  ["bar135-froxel-480", 277.6, "froxel", "480x270x160"],
  ["bar135-sweep-froxel-480", 276.3, "froxel", "480x270x160"],   // mid-move: deck and high lanes tilting toward the camera
  // the post-decision features, each with its "off" twin on the same frame
  ["bar133-lasers-in-haze-480", 272.1, "froxel", "480x270x160", null, "all"],
  ["bar133-lasers-core-only-480", 272.1, "froxel", "480x270x160", null, "no-laser-haze"],
  ["bar134-structured-haze-480", 275.2, "froxel", "480x270x160", null, "all"],
  ["bar134-uniform-haze-480", 275.2, "froxel", "480x270x160", null, "no-structure"],
  ["bar134-crowd-480", 275.2, "froxel", "480x270x160", "crowd", "all"],
  ["bar133-crowd-480", 272.6, "froxel", "480x270x160", "crowd", "all"],
  ["bar130-cones", 266.9, "cones", "240x135x96"],
  ["bar134-cones", 275.2, "cones", "240x135x96"],
  ["bar134-none", 275.2, "none", "240x135x96"],
];
// SHOTS_ONLY=1 skips the benches and leaves bench.json alone (captures only, for checking a change);
// SHOT_LIST="name:time[:mode[:grid[:camera[:features]]]],..." replaces the capture list ("-" = default).
const SHOTS_ONLY = process.env.SHOTS_ONLY === "1";
const dflt = (v, d) => (v === undefined || v === "" || v === "-" ? d : v);
const shotList = process.env.SHOT_LIST
  ? process.env.SHOT_LIST.split(",").map((s) => { const [n, t, m, g, c, f] = s.split(":"); return [n, Number(t), dflt(m, "froxel"), dflt(g, "480x270x160"), dflt(c, null), dflt(f, "all")]; })
  : SHOTS;

function findBrowser() {
  const candidates = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("no Chrome/Edge found; set CHROME=<path to chrome.exe>");
  return found;
}

async function serverUp() {
  try { const r = await fetch(`${URL_BASE}/api/audio`); return r.ok; } catch { return false; }
}

async function ensureServer() {
  if (await serverUp()) return null;
  // the port comes from RIG_URL, so a bench in a worktree can run beside another checkout's dev server on 5191
  const port = new URL(URL_BASE).port || "5191";
  console.log(`starting vite dev server on port ${port}...`);
  const child = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["vite", "--port", port, "--strictPort"], { cwd: rigDir, stdio: "ignore", shell: process.platform === "win32" });
  for (let i = 0; i < 60; i++) { await new Promise((r) => setTimeout(r, 500)); if (await serverUp()) return child; }
  child.kill();
  throw new Error("dev server did not come up on " + URL_BASE);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function settle(page, label) {
  // wait for the pipelines of a new mode/grid to compile: frame time under 40 ms for a full second
  const t0 = Date.now();
  let stable = 0;
  while (Date.now() - t0 < 60000) {
    await sleep(250);
    const ms = await page.evaluate(() => window.__rig ? window.__rig.frameMs : 999);
    if (ms < 40) { if (++stable >= 4) return; } else stable = 0;
  }
  console.warn(`${label}: frame time never settled`);
}

// wait for the page's rolling GPU pass time (its last 120 frames) to hold within GPU_SETTLE_PCT for
// GPU_SETTLE_WINDOW_MS: the boost clock ramps over ~10 s and the pass time tracks it
async function settleGpu(page, label) {
  const t0 = Date.now();
  if (!(await page.evaluate(() => !!(window.__rig && window.__rig.stats.gpuAvailable)))) return { ok: false, seconds: 0 };
  const n = Math.ceil(GPU_SETTLE_WINDOW_MS / 250);
  const recent = [];
  while (Date.now() - t0 < BENCH_SETTLE_MS) {
    await sleep(250);
    const ms = await page.evaluate(() => window.__rig.gpuMs);
    if (ms > 0) recent.push(ms);
    if (recent.length > n) recent.shift();
    if (recent.length === n && Math.max(...recent) <= Math.min(...recent) * (1 + GPU_SETTLE_PCT / 100)) return { ok: true, seconds: (Date.now() - t0) / 1000 };
  }
  console.warn(`${label}: the GPU pass time never settled (${recent.map((v) => v.toFixed(2)).join(" ")} ms over the last ${GPU_SETTLE_WINDOW_MS / 1000} s); the row is taken anyway`);
  return { ok: false, seconds: (Date.now() - t0) / 1000 };
}

// nvidia-smi's SM clock every 250 ms while a row is timed (null when nvidia-smi is not installed)
function sampleClocks() {
  let proc = null;
  const samples = [];
  try {
    proc = spawn("nvidia-smi", ["--query-gpu=clocks.sm", "--format=csv,noheader,nounits", "-lms", "250"], { stdio: ["ignore", "pipe", "ignore"] });
    proc.stdout.on("data", (d) => { for (const line of String(d).split(/\r?\n/)) { const v = Number(line.trim()); if (line.trim() && Number.isFinite(v)) samples.push(v); } });
    proc.on("error", () => { proc = null; });
  } catch { proc = null; }
  return {
    stop() {
      if (proc) { try { proc.kill(); } catch { /* already gone */ } }
      if (!samples.length) return null;
      return { min: Math.min(...samples), avg: Math.round(samples.reduce((s, v) => s + v, 0) / samples.length), max: Math.max(...samples), samples: samples.length };
    },
  };
}

async function main() {
  const server = await ensureServer();
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: true,
    args: [
      "--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu-rasterization",
      "--disable-frame-rate-limit", "--disable-gpu-vsync",
      `--window-size=${RES.replace("x", ",")}`, "--hide-scrollbars",
    ],
    defaultViewport: null,
  });
  try {
    const page = await browser.newPage();
    page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(`[page ${m.type()}] ${m.text()}`); });
    page.on("pageerror", (e) => console.log("[page error]", e.message));
    await page.goto(`${URL_BASE}/rig.html?res=${RES}&scene=${encodeURIComponent(SCENE)}&track=${encodeURIComponent(TRACK)}${SHEET ? `&sheet=${encodeURIComponent(SHEET)}` : ""}${GEN ? `&gen=1${SEED ? `&seed=${encodeURIComponent(SEED)}` : ""}` : ""}${EXTRA ? `&${EXTRA}` : ""}`, { waitUntil: "load" });
    const adapter = await page.evaluate(async () => {
      if (!navigator.gpu) return { error: "navigator.gpu missing" };
      const a = await navigator.gpu.requestAdapter();
      if (!a) return { error: "no adapter" };
      const info = a.info ?? (a.requestAdapterInfo ? await a.requestAdapterInfo() : {});
      return { vendor: info.vendor, architecture: info.architecture, device: info.device, description: info.description, timestampQuery: a.features.has("timestamp-query") };
    });
    console.log("adapter:", JSON.stringify(adapter));
    await page.waitForFunction(() => !!window.__rig || document.getElementById("fatal")?.style.display === "flex", { timeout: 120000 });
    const fatalText = await page.evaluate(() => (window.__rig ? null : document.getElementById("fatal")?.textContent));
    if (fatalText) throw new Error(`the page failed to start:\n${fatalText}`);
    console.log(`scene ${SCENE}, track ${TRACK}${SHEET ? `, sheet ${SHEET}` : " (the planner's sheet)"}: ${await page.evaluate(() => `${window.__rig.scene} / ${window.__rig.sheet}, window ${window.__rig.window.start.toFixed(2)}-${window.__rig.window.end.toFixed(2)} s`)}`);
    if (BENCH_BARS) console.log("loop bars:", await page.evaluate((a, b) => JSON.stringify(window.__rig.loop(a, b)), Number(BENCH_BARS[1]), Number(BENCH_BARS[2])));
    await page.evaluate((t) => { window.__rig.hideUI(); window.__rig.seek(t); window.__rig.play(); }, BENCH_T);
    await settle(page, "startup");

    const results = [];
    const rows = [];
    for (const mode of SHOTS_ONLY ? [] : MODES) {
      if (mode !== "froxel") { rows.push([mode, "-", "all"]); continue; }
      for (const grid of GRIDS) for (const f of FEATURE_GRIDS.includes(grid) ? FEATURE_ROWS : ["all"]) rows.push([mode, grid, f]);
    }
    for (const [mode, grid, feat] of rows) {
      await page.evaluate((m, g, f, t) => { if (g !== "-") window.__rig.setGrid(g); window.__rig.setMode(m); window.__rig.features(f); if (window.__rig.render) window.__rig.render({ ...window.__rig.renderDefaults, ...(f.render ?? {}) }); window.__rig.seek(t); window.__rig.play(); }, mode, grid, FEATURE_SETS[feat], BENCH_T);
      await settle(page, `${mode} ${grid} ${feat}`);
      const settled = await settleGpu(page, `${mode} ${grid} ${feat}`);
      const clocks = sampleClocks();
      await page.evaluate((ms) => { window.__rig.stats.reset(); window.__rig.bench(ms); }, BENCH_MS);
      await sleep(BENCH_MS + 800);
      const r = await page.waitForFunction(() => window.__bench && !window.__rig.stats.benching, { timeout: 30000 }).then(() => page.evaluate(() => window.__bench));
      const smClockMHz = clocks.stop();
      const row = { mode, grid, features: feat, res: RES, ...r, gpuSettled: settled.ok, settleSeconds: +settled.seconds.toFixed(1), smClockMHz };
      results.push(row);
      console.log(`${mode.padEnd(7)} ${grid.padEnd(12)} ${feat.padEnd(14)} ${r.fps.toFixed(1).padStart(6)} fps  cpu ${r.cpuAvgMs.toFixed(2)} ms avg / ${r.cpuP95Ms.toFixed(2)} p95   gpu ${r.gpuTotalAvgMs.toFixed(2)} ms avg / ${r.gpuTotalP95Ms.toFixed(2)} p95 (render ${r.gpuRenderAvgMs.toFixed(2)}, compute ${r.gpuComputeAvgMs.toFixed(2)})${smClockMHz ? `  clock ${smClockMHz.min}-${smClockMHz.max} MHz` : ""}  settled ${settled.ok ? "in" : "NOT, after"} ${settled.seconds.toFixed(1)} s`);
    }

    const shots = [];
    for (const [bare, t, mode, grid, cam = null, feat = "all"] of shotList) {
      const name = SHOT_PREFIX + bare;
      await page.evaluate((m, g, tt, c, f) => { window.__rig.setGrid(g); window.__rig.setMode(m); window.__rig.features(f); window.__rig.laserCoreGain(f.coreGain ?? 1); if (window.__rig.hitLook) window.__rig.hitLook({ dot: 1, sparkle: 0.3, stripe: 1, pool: 1, ...(f.hitLook ?? {}) }); if (window.__rig.fogRange) window.__rig.fogRange({ near: 2, far: 56, ...(f.fogRange ?? {}) }); if (window.__rig.render) window.__rig.render({ ...window.__rig.renderDefaults, ...(f.render ?? {}) }); if (f.bloomParams) window.__rig.bloomParams(f.bloomParams); if (window.__rig.ditherXY) window.__rig.ditherXY(f.ditherXY ?? 0); for (const [k, v] of Object.entries(f.sliders ?? {})) window.__rig.slider(k, v); window.__rig.camera(c); window.__rig.pause(); window.__rig.seek(tt); }, mode, grid, t, cam, FEATURE_SETS[feat] ?? FEATURE_SETS.all);
      await settle(page, `shot ${name}`);
      await sleep(300);
      const file = await page.evaluate(async (n) => {
        return await new Promise((resolve) => {
          const orig = console.log;
          console.log = (...a) => { if (a[0] === "[shot]") { console.log = orig; resolve(a[1]); } orig(...a); };
          window.__rig.shot(n);
          setTimeout(() => resolve(null), 8000);
        });
      }, name);
      console.log(`shot ${name}: ${file ? file.file + " (" + (file.bytes / 1024).toFixed(0) + " KB)" : "FAILED"}`);
      shots.push({ name, t, mode, grid, camera: cam, features: feat, file: file?.file ?? null });
    }
    await page.evaluate(() => { window.__rig.camera(null); window.__rig.features({ laserFog: true, structure: true }); window.__rig.laserCoreGain(1); });

    if (SHOTS_ONLY) return;
    const out = { when: new Date().toISOString(), scene: SCENE, track: TRACK, sheet: SHEET || (GEN ? `generated${SEED ? ` seed ${SEED}` : ""}` : `maps/${TRACK}.cues.json`), benchT: BENCH_T, res: RES, adapter, benchMs: BENCH_MS, gpuSettle: { withinPct: GPU_SETTLE_PCT, windowMs: GPU_SETTLE_WINDOW_MS, capMs: BENCH_SETTLE_MS }, results, shots };
    fs.mkdirSync(path.join(rigDir, "spike"), { recursive: true });
    fs.writeFileSync(path.join(rigDir, "spike", BENCH_OUT), JSON.stringify(out, null, 2));
    console.log("\n| mode | froxel grid | features | fps | CPU frame avg / p95 (ms) | GPU total avg / p95 (ms) | GPU render | GPU compute |");
    console.log("|---|---|---|---|---|---|---|---|");
    for (const r of results) console.log(`| ${r.mode} | ${r.grid} | ${r.features} | ${r.fps.toFixed(0)} | ${r.cpuAvgMs.toFixed(2)} / ${r.cpuP95Ms.toFixed(2)} | ${r.gpuTotalAvgMs.toFixed(2)} / ${r.gpuTotalP95Ms.toFixed(2)} | ${r.gpuRenderAvgMs.toFixed(2)} | ${r.gpuComputeAvgMs.toFixed(2)} |`);
    console.log(`\nwrote spike/${BENCH_OUT}`);
  } finally {
    await browser.close();
    // on Windows the npm shell dies but vite would survive it: kill the whole tree
    if (server) { if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" }); else server.kill(); }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
