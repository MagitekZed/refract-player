// The traffic gallery's captures (drive-cars.html, 2026-12-17): the gallery in headless Chrome on the real GPU at
// 2560 x 1440, each view written to rig/spike/<name>.png by the dev server.
//
//   node rig/scripts/shot-cars.mjs [seed]      RIG_URL=http://localhost:5194 by default (the test server; start it
//                                               first: this does not start one)
//   AT=<name>:<row>[:<dist>[:<x>]],...   the views: row "all" for every row, or 0..6 a row (front to back) from <dist>
//                                         metres, <x> along it; "all" by default
//   PER=<n>          cars a row (8 by default)

import fs from "node:fs";
import puppeteer from "puppeteer-core";

const URL_BASE = process.env.RIG_URL || "http://localhost:5194";
const SEED = process.argv[2] || "42";
const PER = Number(process.env.PER || 8);
const AT = process.env.AT || `cars-${SEED}:all`;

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
  args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu-rasterization", "--window-size=2560,1440", "--hide-scrollbars"],
  defaultViewport: null,
});
try {
  const page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(`[page ${m.type()}] ${m.text()}`); });
  page.on("pageerror", (e) => console.log("[page error]", e.message));
  await page.goto(`${URL_BASE}/drive-cars.html?seed=${SEED}&per=${PER}&res=1440&ui=0`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__cars, { timeout: 120000 });
  for (const item of AT.split(",")) {
    const [name, row, dist, x] = item.split(":");
    await page.evaluate((r, d, xx) => window.__cars.view(r === "all" ? {} : { row: Number(r), dist: d ? Number(d) : undefined, x: xx ? Number(xx) : undefined }), row, dist, x);
    const bytes = await page.evaluate((nm) => window.__cars.shot(nm), name);
    console.log(`rig/spike/${name}.png (${row}${dist ? ` from ${dist} m` : ""}): ${bytes} bytes`);
  }
  if (process.env.LIST) console.log(JSON.stringify(await page.evaluate(() => window.__cars.list()), null, 1));
} finally {
  await browser.close();
}
