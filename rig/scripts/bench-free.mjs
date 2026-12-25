// The free camera's cost across the hall (the camera menu with free mode, 2026-12-04): on the headless bench (bench.mjs's
// way: headless Chrome on the real GPU, no frame-rate limit), a generated show at its busiest is held still at places
// across the hall, at three heights, looking at the stage and back at the crowd, each place benched once its GPU pass
// time settles. The budget is p95 <= 16 ms at 1440p (the owner, 2026-11-28). A place the house cameras never stand in
// (right over the crowd, low by the stage, high in the middle of the room) is the risk this maps.
//
//   RIG_URL=http://localhost:5194 TRACK=sandstorm BENCH_T=150 node scripts/bench-free.mjs
//   (EXTRA=&phones=0 adds to the page's address, a switch off; NAME names the results' file in its place)
//
// Check `nvidia-smi` first (the owner may be gaming on the card) and park the browser pane on a static page. Results:
// spike/bench-free-<track or NAME>.json and a table on stdout.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const here = path.dirname(fileURLToPath(import.meta.url));
const rigDir = path.resolve(here, "..");
const URL_BASE = process.env.RIG_URL ?? "http://localhost:5194";
const RES = process.env.RES ?? "2560x1440";
const TRACK = process.env.TRACK ?? "sandstorm";
const BENCH_T = Number(process.env.BENCH_T ?? 150);
const BENCH_MS = Number(process.env.BENCH_MS ?? 2500);
const EXTRA = process.env.EXTRA ?? "";
const NAME = process.env.NAME ?? TRACK;
const BUDGET_MS = 16;

/** The places: x across the room, z from the stage to the back, three heights; each looks at the stage and back. */
const XS = (process.env.XS ?? "-16,0,16").split(",").map(Number);
const ZS = (process.env.ZS ?? "-3,6,16,28,38").split(",").map(Number);
const YS = (process.env.YS ?? "2.2,6,11").split(",").map(Number);

function findBrowser() {
  for (const c of [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe", `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"]) {
    if (c && fs.existsSync(c)) return c;
  }
  throw new Error("no Chrome or Edge found: set CHROME=<path>");
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function settleGpu(page) {
  const t0 = Date.now(), recent = [];
  while (Date.now() - t0 < 20000) {
    await sleep(250);
    const ms = await page.evaluate(() => window.__rig.gpuMs);
    if (ms > 0) recent.push(ms);
    if (recent.length > 8) recent.shift();
    if (recent.length === 8 && Math.max(...recent) <= Math.min(...recent) * 1.06) return true;
  }
  return false;
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: findBrowser(), headless: true, defaultViewport: null,
    args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu-rasterization", "--disable-frame-rate-limit", "--disable-gpu-vsync", `--window-size=${RES.replace("x", ",")}`, "--hide-scrollbars"],
  });
  const out = { track: TRACK, t: BENCH_T, res: RES, budget: BUDGET_MS, rows: [] };
  try {
    const page = await browser.newPage();
    page.on("pageerror", (e) => console.log("[page error]", e.message));
    await page.goto(`${URL_BASE}/rig.html?res=${RES}&scene=house&track=${encodeURIComponent(TRACK)}&gen=1${EXTRA}`, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__rig?.free, { timeout: 180000 });
    await page.evaluate((t) => { window.__rig.hideUI(); window.__rig.seek(t); window.__rig.play(); }, BENCH_T);
    await sleep(4000);
    for (const y of YS) for (const z of ZS) for (const x of XS) for (const [dir, yaw] of [["stage", 0], ["crowd", Math.PI]]) {
      if (dir === "crowd" && z > 30) continue; // (the back wall a few metres behind: nothing to look back at)
      const pose = { pos: [x, y, z], yaw: yaw + (dir === "stage" ? -Math.atan2(x, z + 6) * 0.6 : 0), pitch: dir === "stage" ? -0.08 : -0.15, fov: 52 };
      await page.evaluate((p, t) => { window.__rig.free(p); window.__rig.seek(t); window.__rig.play(); }, pose, BENCH_T);
      const settled = await settleGpu(page);
      await page.evaluate((ms) => { window.__rig.stats.reset(); window.__rig.bench(ms); }, BENCH_MS);
      await sleep(BENCH_MS + 600);
      const r = await page.waitForFunction(() => window.__bench && !window.__rig.stats.benching, { timeout: 30000 }).then(() => page.evaluate(() => window.__bench));
      const at = await page.evaluate(() => window.__rig.freePose()?.pos ?? null);
      const row = { x, y, z, look: dir, at, gpuAvg: +r.gpuTotalAvgMs.toFixed(2), gpuP95: +r.gpuTotalP95Ms.toFixed(2), cpuP95: +r.cpuP95Ms.toFixed(2), settled };
      out.rows.push(row);
      console.log(`${String(x).padStart(4)} ${String(y).padStart(5)} ${String(z).padStart(4)} ${dir.padEnd(6)} gpu ${row.gpuAvg.toFixed(2)} avg / ${row.gpuP95.toFixed(2)} p95  cpu p95 ${row.cpuP95.toFixed(2)}${at ? `  (held at ${at.map((v) => v.toFixed(1)).join(", ")})` : ""}${settled ? "" : "  not settled"}`);
    }
  } finally { await browser.close(); }
  const worst = out.rows.reduce((a, r) => (r.gpuP95 > a.gpuP95 ? r : a), { gpuP95: 0 });
  out.worst = worst;
  fs.mkdirSync(path.join(rigDir, "spike"), { recursive: true });
  fs.writeFileSync(path.join(rigDir, "spike", `bench-free-${NAME}.json`), JSON.stringify(out, null, 1));
  console.log(`\nworst p95 ${worst.gpuP95} ms at (${worst.x}, ${worst.y}, ${worst.z}) looking at the ${worst.look}, against the ${BUDGET_MS} ms budget: ${worst.gpuP95 <= BUDGET_MS ? "under" : "OVER"}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
