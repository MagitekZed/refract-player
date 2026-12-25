// The city map's captures (drive-map.html, the grid plan's phase G1): the map in headless Chrome at 2560 x 1440, each
// view written to rig/spike/<name>.png.
//
//   node rig/scripts/shot-map.mjs [track] [seed]   RIG_URL=http://localhost:5194 by default (the test server; start it
//                                                    first: this does not start one)
//   AT=<name>:<s>:<zoom>,...   the views: the road's place s (m) at <zoom> pixels a metre, or "fit" for the whole song;
//                              drive-map-<track>:fit by default
//   REACH=450                  the grid's fallback reach
//   LIMITS=1                   with the limits drawn (how far each side may go: red; a bend's inside: green)
//   DRAWN=1                    with the streets as drawn (streets-plan.ts: links, junctions, corners, lamps, signals)
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const URL_BASE = process.env.RIG_URL || "http://localhost:5194";
const TRACK = process.argv[2] || "sandstorm";
const SEED = process.argv[3] || "";
const AT = process.env.AT || `drive-map-${TRACK}:fit`;
const REACH = process.env.REACH || "";
const LIMITS = process.env.LIMITS === "1";
const DRAWN = process.env.DRAWN === "1";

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

const browser = await puppeteer.launch({ executablePath: findBrowser(), headless: true, args: ["--window-size=2560,1440", "--hide-scrollbars"], defaultViewport: { width: 2560, height: 1440 } });
try {
  const page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log(`[page ${m.type()}] ${m.text()}`); });
  page.on("pageerror", (e) => console.log("[page error]", e.message));
  const q = `track=${TRACK}${SEED ? `&seed=${SEED}` : ""}${REACH ? `&reach=${REACH}` : ""}${LIMITS ? "&limits=1" : ""}${DRAWN ? "&drawn=1" : ""}&res=1440&ui=0`;
  await page.goto(`${URL_BASE}/drive-map.html?${q}`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__map?.capture, { timeout: 120000 });
  console.log(await page.evaluate(() => document.getElementById("info").innerText));
  for (const item of AT.split(",")) {
    const [name, s, zoom] = item.split(":");
    await page.evaluate((ss, zz) => window.__map.look(ss === "fit" ? null : Number(ss), Number(zz)), s, zoom ?? "1");
    await page.screenshot({ path: `spike/${name}.png` });
    console.log(`rig/spike/${name}.png (${s === "fit" ? "the whole song" : `at ${s} m, ${zoom} px a metre`})`);
  }
} finally {
  await browser.close();
}
