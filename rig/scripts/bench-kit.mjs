// The building kit's bench (drive-kit.html, the world pass's phase 1, 2026-12-17): the gallery in headless Chrome on
// the real GPU at 2560 x 1440, warmed until the clock has ramped, then timed one frame at a time (the page's own loop
// paused), each frame from the start of its work to the GPU's finish, along the street in the drive-by and the high
// pass; and the same at a street three times as long, to see how the cost grows with the buildings.
//
//   node rig/scripts/bench-kit.mjs [seed]      RIG_URL=http://localhost:5194 by default (the test server; start it
//                                               first: the bench does not start one)
//   PER=<n>          buildings a side (20 by default; the long street is three times that)
//   STYLE=glass|deco|mega   one style (mixed by default)
//   AT=<name>:<cam>:<n>,...  only captures: rig/spike/<name>.png, cam orbit or street (n the building: from above, or
//                    from across the street at eye height) or drive / high (n metres along the street)

import fs from "node:fs";
import puppeteer from "puppeteer-core";

const URL_BASE = process.env.RIG_URL || "http://localhost:5194";
const SEED = process.argv[2] || "42";
const PER = Number(process.env.PER || 20);
const STYLE = process.env.STYLE || "";
const AT = process.env.AT || "";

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
  const open = async (per) => {
    await page.goto(`${URL_BASE}/drive-kit.html?seed=${SEED}&per=${per}${STYLE ? `&style=${STYLE}` : ""}&res=1440&ui=0`, { waitUntil: "load" });
    await page.waitForFunction(() => !!window.__kit, { timeout: 120000 });
    const adapter = await page.evaluate(async () => { const a = await navigator.gpu?.requestAdapter(); const i = a?.info ?? {}; return a ? `${i.vendor} ${i.architecture ?? ""} ${i.description ?? ""}`.trim() : "none"; });
    console.log(`adapter: ${adapter}`);
    return page.evaluate(() => window.__kit.stats());
  };
  if (AT) {
    await open(PER);
    for (const item of AT.split(",")) {
      const [name, cam, n] = item.split(":");
      await page.evaluate((c, k) => window.__kit.set(c === "orbit" ? { cam: c, focus: k } : c === "street" ? { cam: "orbit", focus: k, street: true } : { cam: c, at: k }), cam, Number(n));
      // (the moving cameras placed again just before the picture: the page's loop moves them meanwhile)
      const bytes = await page.evaluate(async (c, k, nm) => { if (c === "drive" || c === "high") { window.__kit.set({ cam: c, at: k }); } return window.__kit.shot(nm); }, cam, Number(n), name);
      const sig = cam === "orbit" || cam === "street" ? await page.evaluate((k) => window.__kit.lots()[k]?.signature ?? "", Number(n)) : "";
      console.log(`rig/spike/${name}.png (${cam} ${n}${sig ? `, ${sig}` : ""}): ${bytes} bytes`);
    }
    await browser.close(); // (left open, its profile stays behind in the temp folder: 27 MB a run)
    process.exit(0);
  }
  for (const per of [PER, PER * 3]) {
    const stats = await open(per);
    console.log(`\n${per} a side: ${stats.buildings} buildings, ${stats.pieces} pieces, ${(stats.triangles / 1e6).toFixed(2)} M triangles, ${stats.draws} draws`);
    await page.evaluate(() => window.__kit.set({ cam: "drive", at: 50 }));
    console.log(`warmed: ${await page.evaluate(() => window.__kit.warm(8000))} frames in 8 s`);
    const rows = [];
    for (const [cam, at] of [["drive", 60], ["drive", 300], ["drive", per * 40 * 0.5], ["high", 100], ["high", per * 40 * 0.4]]) {
      await page.evaluate((c, a) => window.__kit.set({ cam: c, at: a }), cam, at);
      const r = await page.evaluate(() => window.__kit.frameMs(40));
      rows.push(r);
      console.log(`  ${cam.padEnd(6)} ${String(Math.round(at)).padStart(5)} m   ${r.median.toFixed(2)} / ${r.p95.toFixed(2)} / ${r.worst.toFixed(2)} ms`);
    }
    console.log(`  worst p95 ${Math.max(...rows.map((r) => r.p95)).toFixed(2)} ms (median / p95 / worst of 40 frames a row; the budget 16 ms at 1440p)`);
  }
} finally {
  await browser.close();
}
