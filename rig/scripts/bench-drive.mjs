// The night drive's bench (drive.html, a spike, 2026-12-16): the page in headless Chrome on the real GPU at 2560 x 1440,
// warmed until the clock has ramped, then each section's middle timed one frame at a time (the page's own loop paused),
// each frame from the start of its work to the GPU's finish: the CPU's part included, an upper bound on its cost.
//
//   node rig/scripts/bench-drive.mjs [track] [seed]       RIG_URL=http://localhost:5194 by default (the test server; start
//                                                          it first: the bench does not start one)
//   SHOTS=1 also writes a capture of each row to rig/spike/drive-bench-<track>-<t>.png (delete them after reading)
//   AT=<name>:<t>[:<shot>],...  only captures: rig/spike/<name>.png at each time, in the song's shot or the one named
//   LOOK=now|rain|lines  another of the page's looks (city.ts's Look; the synthwave by default)
//   CAR=wedge            the other hero car (models.ts's HEROES; the sleek by default)
//   BLAST=0              without the blast at the song's moments (blast.ts), to measure what it costs
//   KIT=0                the synth's rows as boxes, not the building kit (the world pass's phase 2), to compare
//   ONLY=<t>,<t>         only the rows nearest these times (s)
//   Q=<a=b&c=d>          more of the page's switches, as they are
//   EVAL=<expression>    only prints what the expression gives on the page once it is ready (window.__drive in reach)
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const URL_BASE = process.env.RIG_URL || "http://localhost:5194";
const TRACK = process.argv[2] || "sk8er-boi";
const SEED = process.argv[3] || "";
const SHOTS = process.env.SHOTS === "1";
const AT = process.env.AT || "";
const LOOK = process.env.LOOK || "";
const CAR = process.env.CAR || "";
const BLAST = process.env.BLAST || "";
const KIT = process.env.KIT || "";
const ONLY = (process.env.ONLY || "").split(",").filter(Boolean).map(Number);
const Q = process.env.Q || "";
const EVAL = process.env.EVAL || "";

function findBrowser() {
  const candidates = [
    process.env.CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) throw new Error("no Chrome/Edge found; set CHROME=<path to chrome.exe>");
  return found;
}

const browser = await puppeteer.launch({
  executablePath: findBrowser(),
  headless: true,
  args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu-rasterization", "--disable-frame-rate-limit", "--disable-gpu-vsync", "--window-size=2560,1440", "--hide-scrollbars"],
  defaultViewport: null,
});
try {
  const page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(`[page ${m.type()}] ${m.text()}`); });
  page.on("pageerror", (e) => console.log("[page error]", e.message));
  await page.goto(`${URL_BASE}/drive.html?track=${encodeURIComponent(TRACK)}${SEED ? `&seed=${SEED}` : ""}${LOOK ? `&look=${LOOK}` : ""}${CAR ? `&car=${CAR}` : ""}${BLAST ? `&blast=${BLAST}` : ""}${KIT ? `&kit=${KIT}` : ""}${Q ? `&${Q}` : ""}&res=1440&mute=1&ui=0`, { waitUntil: "load" });
  const adapter = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); const i = a?.info ?? {}; return a ? `${i.vendor} ${i.architecture ?? ""} ${i.description ?? ""}`.trim() : "none"; });
  console.log(`adapter: ${adapter}`);
  await page.waitForFunction(() => !!window.__drive, { timeout: 120000 });
  if (EVAL) {
    console.log(JSON.stringify(await page.evaluate((e) => (0, eval)(e), EVAL)));
    await browser.close(); // (left open, its profile stays behind in the temp folder: 27 MB a run)
    process.exit(0);
  }
  if (process.env.STEPS) {
    // STEPS=<prefix>:<t0>:<n>[:<shot>]: n frames one after another from t0, as the page plays them
    const [prefix, t0, n, cam] = process.env.STEPS.split(":");
    await page.evaluate((c) => window.__drive.cam(c || null), cam ?? "");
    const bytes = await page.evaluate((p, tt, nn) => window.__drive.steps(p, tt, nn), prefix, Number(t0), Number(n));
    console.log(`rig/spike/${prefix}-0..${Number(n) - 1}.png from ${t0} s: ${bytes} bytes`);
    await browser.close(); // (left open, its profile stays behind in the temp folder: 27 MB a run)
    process.exit(0);
  }
  if (AT) {
    for (const item of AT.split(",")) {
      const [name, t, cam] = item.split(":");
      await page.evaluate((c) => window.__drive.cam(c || null), cam ?? "");
      const bytes = await page.evaluate((n, tt) => window.__drive.shot(n, tt), name, Number(t));
      console.log(`rig/spike/${name}.png at ${t} s (${cam || "the song's shot"}): ${bytes} bytes`);
    }
    await browser.close(); // (left open, its profile stays behind in the temp folder: 27 MB a run)
    process.exit(0);
  }
  const all = await page.evaluate(() => window.__drive.route.sections.map((s) => ({ t: (Math.max(0, s.start) + s.end) / 2, fn: s.fn, district: s.district })));
  const rows = ONLY.length ? all.filter((r) => ONLY.some((t) => Math.abs(t - r.t) < 1)) : all;
  console.log(`${TRACK}: ${rows.length} sections, ${JSON.stringify(await page.evaluate(() => window.__drive.city))}`);
  const warmed = await page.evaluate((t) => window.__drive.warm(t, 10000), rows[0].t);
  console.log(`warmed: ${warmed} frames in 10 s`);
  const out = [];
  for (const r of rows) {
    const res = await page.evaluate((t) => window.__drive.frameMs(t, 30), r.t);
    const shot = res.shot;
    out.push({ ...r, shot, ...res });
    console.log(`${r.t.toFixed(1).padStart(6)} s ${r.fn.padEnd(12)} ${r.district.padEnd(10)} ${String(shot).padEnd(7)} ${res.median.toFixed(2)} / ${res.p95.toFixed(2)} / ${res.worst.toFixed(2)} ms${res.steady ? `, steady ${res.steady.toFixed(2)}` : ""}${res.page !== undefined ? ` (page ${res.page.toFixed(1)}${res.draws ? `, ${res.draws} draws` : ""})` : ""}${res.worst > 16 && res.split ? `   (the worst, frame ${res.split.at}: page ${res.split.cpu.toFixed(1)} ms, GPU wait ${res.split.wait.toFixed(1)} ms)` : ""}`);
    if (SHOTS) await page.evaluate((name, t) => window.__drive.shot(name, t), `drive-bench-${TRACK}-${r.t.toFixed(0)}`, r.t);
  }
  console.log(`\nworst p95 ${Math.max(...out.map((o) => o.p95)).toFixed(2)} ms, worst median ${Math.max(...out.map((o) => o.median)).toFixed(2)} ms (median / p95 / worst of 30 frames a row, each timed alone: an upper bound; the budget 16 ms at 1440p)`);
  if (out.some((o) => o.steady)) console.log(`worst steady ${Math.max(...out.map((o) => o.steady ?? 0)).toFixed(2)} ms (the 30 frames drawn as the page draws them, the next worked out while the GPU draws the last: the pace it plays at)`);
} finally {
  await browser.close();
}
