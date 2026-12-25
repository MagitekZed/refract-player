// Diagnostic: open the page headless, seek to a song time, and ask which fog lights reach points along a
// screen ray (CPU mirror of the froxel cone test). Usage: node scripts/probe.mjs <time> <ndcX> <ndcY> [depths...]
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const [time = "275.2", ndcX = "-0.9", ndcY = "-0.85", ...depthArgs] = process.argv.slice(2);
const depths = depthArgs.length ? depthArgs.map(Number) : [2, 2.5, 3, 3.5, 4, 5, 6, 8];
const URL_BASE = process.env.RIG_URL ?? "http://localhost:5191";
const chrome = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((p) => fs.existsSync(p));

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--window-size=1280,720"], defaultViewport: null });
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("[page error]", e.message));
  await page.goto(`${URL_BASE}/rig.html?res=1280x720`, { waitUntil: "load" });
  await page.waitForFunction(() => !!window.__rig, { timeout: 120000 });
  await page.evaluate((t) => { window.__rig.pause(); window.__rig.seek(t); }, Number(time));
  await new Promise((r) => setTimeout(r, 3000));
  const res = await page.evaluate((x, y, ds) => ({ cam: window.__rig.cameraPos(), rays: window.__rig.probeRay(x, y, ds) }), Number(ndcX), Number(ndcY), depths);
  console.log(JSON.stringify(res, null, 1));
} finally {
  await browser.close();
}
