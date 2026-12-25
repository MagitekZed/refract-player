// What a song's load costs the player's page: drives the player (the base URL) in headless Chrome on the real GPU,
// picks songs from the library the way a double click does, and times each load from the pick to the show being up:
// where the wait goes (the planner's generate, the map, the page's own work), every stretch the page could not answer
// in (the browser's long tasks, the gaps between the frames the player's page was offered), and the first frames of
// the show. The rig page is a frame of the player's on the same origin, so the two share one thread: whatever blocks
// the rig while it builds a show freezes the player's controls and its "Loading the show" bar. And every page of a
// browser shares one graphics process: while that is busy (a pipeline being compiled), no page of it is drawn.
//
//   node scripts/loadtime.mjs                       (from rig/; the dev server must be up already)
//
//   RIG_URL=http://localhost:5194   the server (never the owner's own on 5191 while they use it: use the test server,
//                                   scripts/test-server.mjs)
//   SONGS=sk8er-boi,someone-like-you,coldplay-yellow,sk8er-boi   library ids, picked in this order (the first load of
//                                   a browser is its cold one: nothing compiled yet; a song listed twice is loaded again)
//   AFTER_MS=6000                   how long the show is watched after it is up (the hitches of its opening bars)
//   PROFILE_DIR=<folder>            the browser's profile, kept from run to run (its caches of compiled shaders warm,
//                                   as the owner's own browser's are); none: a fresh one each run
//   CPU=<file>                      also takes a CPU profile of the whole run (a .cpuprofile for Chrome's dev tools) and
//                                   prints its heaviest functions. Slows the page: not for the table
//   TRACE=<file>                    also records Chrome's own trace of the run (every process: the page, the graphics
//                                   process) and prints, per load, what each busy thread spent its time in
//   OUT=<file>                      the raw numbers as JSON
//   NO_FRAMES=1                     the rig's frame is offered no frames at all, as a page that is not in front is
//                                   (the pane's tab behind another): the load must still come up in about the same time
//   EXTRA=debug=1                   more of the player's own address
//   HEADFUL=1                       a window to watch
import fs from "node:fs";
import puppeteer from "puppeteer-core";

const URL_BASE = process.env.RIG_URL ?? "http://localhost:5194";
const SONGS = (process.env.SONGS ?? "sk8er-boi,someone-like-you,coldplay-yellow,sk8er-boi").split(",").map((s) => s.trim()).filter(Boolean);
const AFTER_MS = Number(process.env.AFTER_MS ?? 6000);
const CPU = process.env.CPU ?? "";
const TRACE = process.env.TRACE ?? "";
const OUT = process.env.OUT ?? "";
const PROFILE_DIR = process.env.PROFILE_DIR ?? "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

/** Runs in every document of the tab before its own scripts (the player's page and each load of the rig's frame):
 *  everything is written into one record on the top page, in milliseconds of the wall clock (each document counts its
 *  own time from its own start). */
function instrument() {
  let top;
  try { top = window.top; void top.document; } catch { return; }
  const isTop = window === top;
  if (!isTop && !/\/(rig|drive)\.html/.test(location.pathname)) return;
  const R = (top.__load ??= { events: [], long: [], gaps: [], rigFrames: [], marks: [] });
  const abs = (t) => performance.timeOrigin + t;
  if (isTop) {
    // every task of the page's thread over 50 ms, whichever of the two documents ran it
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) R.long.push({ start: abs(e.startTime), dur: e.duration, rig: [...(e.attribution ?? [])].some((a) => a.containerType === "iframe") }); }).observe({ type: "longtask", buffered: true });
    } catch { /* no long tasks in this browser */ }
    // the frames the player's page is offered: a gap between two is a stretch its bar and its buttons stood still
    let last = 0;
    const tick = (now) => { const a = abs(now); if (last && a - last > 34) R.gaps.push([last, a - last]); last = a; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    // the show saying it is up (or that it failed), as the player hears it
    let host;
    Object.defineProperty(window, "__refractHost", {
      configurable: true, get: () => host,
      set: (v) => {
        const ready = v.ready, failed = v.failed;
        v.ready = (info, ...from) => { performance.mark("loadtime:ready"); R.events.push(["ready", abs(performance.now()), info.track]); return ready(info, ...from); };
        v.failed = (m, ...from) => { R.events.push(["failed", abs(performance.now()), String(m).slice(0, 200)]); return failed(m, ...from); };
        host = v;
      },
    });
  } else {
    R.events.push(["rig-start", abs(0), location.search]);
    // each frame the rig page takes: when, and how long its own work took on the page's thread
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = top.__noFrames ? () => 0 : (f) => raf((now) => { const t0 = performance.now(); try { f(now); } finally { R.rigFrames.push([abs(t0), performance.now() - t0]); } });
    // the page's own marks (performance.mark("load:<step>") in src/main.ts), where it has them
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name.startsWith("load:")) R.marks.push([e.name.slice(5), abs(e.startTime)]); }).observe({ type: "mark", buffered: true }); } catch { /* none */ }
  }
}

const fmt = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`);

async function pick(page, track) {
  // the library's list, searched down to the track, and its row double clicked
  await page.evaluate(() => { if (!document.getElementById("drawer").classList.contains("open")) document.querySelector("#top button.ib")?.click(); });
  await page.waitForSelector("#drawer.open", { timeout: 5000 });
  await page.evaluate(() => { const b = [...document.querySelectorAll("#tabs button")].find((x) => x.textContent.startsWith("Library")); if (b && !b.classList.contains("on")) b.click(); });
  await page.waitForSelector("#pane input[type=search]", { timeout: 5000 });
  await page.evaluate((q) => { const el = document.querySelector("#pane input[type=search]"); el.value = q; el.dispatchEvent(new Event("input", { bubbles: true })); }, track.title);
  const full = track.artist ? `${track.artist} - ${track.title}` : track.title;
  const row = await page.waitForFunction((t) => [...document.querySelectorAll("#list .row")].find((r) => r.title === t) ?? null, { timeout: 5000 }, full);
  await sleep(600);
  const t0 = await page.evaluate((id) => { performance.mark(`loadtime:pick:${id}`); const t = performance.timeOrigin + performance.now(); window.__load.events.push(["pick", t]); return t; }, track.id);
  await row.asElement().click({ count: 2 });
  return t0;
}

/** One load, read out of the page's record: everything from the pick on. */
function summarise(rec, t0, tReady, tEnd, res) {
  const rigStart = rec.events.find((e) => e[0] === "rig-start" && e[1] >= t0)?.[1] ?? null;
  const tasks = rec.long.filter((x) => x.start + x.dur >= t0 && x.start <= tEnd).sort((a, b) => a.start - b.start);
  const loadTasks = tasks.filter((x) => x.start <= tReady), afterTasks = tasks.filter((x) => x.start > tReady);
  const gaps = rec.gaps.filter((g) => g[0] + g[1] >= t0 && g[0] <= tEnd);
  const loadGaps = gaps.filter((g) => g[0] <= tReady), afterGaps = gaps.filter((g) => g[0] > tReady);
  const frames = rec.rigFrames.filter((f) => f[0] >= t0 && f[0] <= tEnd);
  const max = (xs) => xs.reduce((m, x) => Math.max(m, x), 0), sum = (xs) => xs.reduce((s, x) => s + x, 0);
  // the rig's own frames: the stretches between two of them, from its first
  const rigGaps = [];
  for (let i = 1; i < frames.length; i++) if (frames[i][0] - frames[i - 1][0] > 100) rigGaps.push([frames[i - 1][0], frames[i][0] - frames[i - 1][0]]);
  const framesAfter = frames.filter((f) => f[0] > tReady);
  return {
    totalMs: tReady - t0,
    rigStartMs: rigStart === null ? null : rigStart - t0,
    resources: res.map((r) => ({ name: r.name, startMs: r.start - t0, durMs: r.dur })).filter((r) => r.startMs >= -5),
    marks: rec.marks.filter((m) => m[1] >= t0 && m[1] <= tEnd).map((m) => [m[0], m[1] - t0]),
    longTasks: loadTasks.map((x) => ({ rig: x.rig, atMs: x.start - t0, durMs: x.dur })),
    longestTaskMs: max(loadTasks.map((x) => x.dur)), blockedMs: sum(loadTasks.map((x) => x.dur)), over100: loadTasks.filter((x) => x.dur > 100).length,
    gaps: loadGaps.filter((g) => g[1] > 100).map((g) => ({ atMs: g[0] - t0, durMs: g[1] })),
    longestGapMs: max(loadGaps.map((g) => g[1])), stoodStillMs: sum(loadGaps.filter((g) => g[1] > 100).map((g) => g[1])),
    firstFrameMs: frames.length ? frames[0][0] - t0 : null,
    firstFrames: frames.slice(0, 5).map((f) => [Math.round(f[0] - t0), +f[1].toFixed(1)]),
    rigGaps: rigGaps.filter((g) => g[0] <= tReady).map((g) => ({ atMs: g[0] - t0, durMs: g[1] })),
    after: {
      longestTaskMs: max(afterTasks.map((x) => x.dur)), tasks: afterTasks.map((x) => ({ atMs: x.start - tReady, durMs: x.dur })),
      longestGapMs: max(afterGaps.map((g) => g[1])), gaps: afterGaps.filter((g) => g[1] > 50).map((g) => ({ atMs: g[0] - tReady, durMs: g[1] })),
      rigGaps: rigGaps.filter((g) => g[0] > tReady).map((g) => ({ atMs: g[0] - tReady, durMs: g[1] })),
      worstFrameWorkMs: max(framesAfter.map((f) => f[1])), framesDrawn: framesAfter.length,
    },
  };
}

function report(track, s) {
  const list = (xs) => xs.map((x) => `${fmt(x.atMs)}/${fmt(x.durMs)}`).join("  ") || "none";
  console.log(`\n== ${track.id}: up in ${fmt(s.totalMs)}`);
  const r = (n) => s.resources.find((x) => x.name.includes(n));
  const gen = r("/api/generate"), map = r("/maps/"), wav = r("/audio/");
  console.log(`   waits: the map ${map ? `${fmt(map.durMs)} (from ${fmt(map.startMs)})` : "-"}, the planner's generate ${gen ? `${fmt(gen.durMs)} (from ${fmt(gen.startMs)})` : "-"}${wav ? `, the mix for the wall's waveform ${fmt(wav.durMs)} (from ${fmt(wav.startMs)})` : ""}`);
  if (s.marks.length) console.log(`   steps: ${s.marks.map((m) => `${m[0]} ${fmt(m[1])}`).join(", ")}`);
  console.log(`   the page's thread blocked ${fmt(s.blockedMs)} in all over ${s.longTasks.length} tasks, the longest ${fmt(s.longestTaskMs)}, ${s.over100} over 100 ms (at/for): ${list(s.longTasks)}`);
  console.log(`   the player's page stood still (no frame for over 100 ms; at/for): ${list(s.gaps)}  -> longest ${fmt(s.longestGapMs)}, ${fmt(s.stoodStillMs)} in all`);
  console.log(`   the show's first frames (at ms/work ms): ${s.firstFrames.map((f) => `${f[0]}/${f[1]}`).join("  ")}; then no frame for (at/for): ${list(s.rigGaps)}`);
  console.log(`   after it is up (${fmt(AFTER_MS)}): tasks ${list(s.after.tasks)}; the player stood still ${list(s.after.gaps)}; the show stood still ${list(s.after.rigGaps)}; worst frame's work ${fmt(s.after.worstFrameWorkMs)}, ${s.after.framesDrawn} frames`);
}

/** The heaviest functions of a CPU profile: by their own time, and by the time under them. */
function heaviest(profile, n = 45) {
  const byId = new Map(profile.nodes.map((x) => [x.id, x]));
  const parent = new Map();
  for (const x of profile.nodes) for (const c of x.children ?? []) parent.set(c, x.id);
  const self = new Map(), total = new Map();
  const key = (x) => `${x.callFrame.functionName || "(anonymous)"} ${String(x.callFrame.url).replace(/^https?:\/\/[^/]+/, "").replace(/\?.*$/, "")}:${x.callFrame.lineNumber + 1}`;
  let all = 0;
  profile.samples.forEach((id, i) => {
    const dt = (profile.timeDeltas[i] ?? 0) / 1000;
    const leaf = byId.get(id);
    if (!leaf || ["(idle)", "(program)", "(root)"].includes(leaf.callFrame.functionName)) return;
    all += dt;
    self.set(key(leaf), (self.get(key(leaf)) ?? 0) + dt);
    const seen = new Set();
    for (let k = id; k !== undefined; k = parent.get(k)) { const kk = key(byId.get(k)); if (!seen.has(kk)) { seen.add(kk); total.set(kk, (total.get(kk) ?? 0) + dt); } }
  });
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${v.toFixed(0).padStart(6)} ms  ${k}`).join("\n");
  return `script time in all ${all.toFixed(0)} ms\n-- by own time\n${top(self)}\n-- by the time under them\n${top(total)}`;
}

/** Chrome's trace, per load (between this script's own marks): each thread that was busy, and what it spent its time in. */
function traceReport(file, n = 12) {
  const events = JSON.parse(fs.readFileSync(file, "utf-8")).traceEvents ?? [];
  const procs = new Map(), threads = new Map();
  for (const e of events) {
    if (e.ph !== "M") continue;
    if (e.name === "process_name") procs.set(e.pid, e.args?.name);
    if (e.name === "thread_name") threads.set(`${e.pid}:${e.tid}`, e.args?.name);
  }
  const marks = events.filter((e) => typeof e.name === "string" && e.name.startsWith("loadtime:") && (e.ph === "R" || e.ph === "I" || e.ph === "i" || e.ph === "n")).sort((a, b) => a.ts - b.ts);
  const picks = marks.filter((m) => m.name.startsWith("loadtime:pick:"));
  const lines = [];
  for (const p of picks) {
    const ready = marks.find((m) => m.name === "loadtime:ready" && m.ts > p.ts);
    if (!ready) continue;
    const from = p.ts, to = ready.ts;
    lines.push(`\n-- ${p.name.slice(14)}: ${((to - from) / 1000).toFixed(0)} ms from the pick to the show being up`);
    const per = new Map();
    for (const e of events) {
      if (e.ph !== "X" || !(e.dur > 0) || e.ts + e.dur < from || e.ts > to) continue;
      const k = `${e.pid}:${e.tid}`;
      const d = (Math.min(e.ts + e.dur, to) - Math.max(e.ts, from)) / 1000;
      let t = per.get(k);
      if (!t) per.set(k, (t = { top: 0, names: new Map() }));
      // (a thread's own tasks, for how busy it was; everything else by name, nested or not, for what it was busy with)
      if (/RunTask|ThreadPool_RunTask|SequenceManager::RunTask/.test(e.name)) t.top += d;
      else t.names.set(e.name, (t.names.get(e.name) ?? 0) + d);
    }
    const busy = [...per].map(([k, t]) => ({ k, ...t, busy: t.top || Math.max(0, ...t.names.values()) })).filter((t) => t.busy > 60).sort((a, b) => b.busy - a.busy).slice(0, 8);
    for (const t of busy) {
      const [pid] = t.k.split(":");
      lines.push(`   ${procs.get(Number(pid)) ?? pid} / ${threads.get(t.k) ?? t.k}: busy ${t.busy.toFixed(0)} ms`);
      for (const [name, d] of [...t.names].sort((a, b) => b[1] - a[1]).slice(0, n)) if (d > 15) lines.push(`      ${d.toFixed(0).padStart(6)} ms  ${name}`);
    }
  }
  return lines.join("\n");
}

async function main() {
  const state = await fetch(`${URL_BASE}/api/player/state`).then((r) => r.json()).catch(() => null);
  if (!state) throw new Error(`no player on ${URL_BASE}: start the test server first (node scripts/test-server.mjs)`);
  const tracks = SONGS.map((id) => { const t = state.tracks.find((x) => x.id === id); if (!t) throw new Error(`no track "${id}" in the library on ${URL_BASE}`); if (t.status !== "ready") throw new Error(`"${id}" has no show (${t.status})`); return t; });
  const browser = await puppeteer.launch({
    executablePath: findBrowser(),
    headless: process.env.HEADFUL !== "1",
    args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11", "--enable-gpu-rasterization", "--window-size=1600,900", "--hide-scrollbars", "--mute-audio", "--autoplay-policy=no-user-gesture-required"],
    defaultViewport: null,
    ...(PROFILE_DIR ? { userDataDir: PROFILE_DIR } : {}),
  });
  const out = { when: new Date().toISOString(), url: URL_BASE, afterMs: AFTER_MS, profileDir: PROFILE_DIR || null, loads: [] };
  try {
    const page = await browser.newPage();
    page.on("console", (m) => { if (m.type() === "error" && !/404 \(Not Found\)/.test(m.text())) console.log(`[page error] ${m.text()}`); });
    page.on("pageerror", (e) => console.log("[page error]", e.message));
    if (process.env.NO_FRAMES === "1") await page.evaluateOnNewDocument(() => { if (window === window.top) window.__noFrames = true; });
    await page.evaluateOnNewDocument(instrument);
    // a kept profile remembers the last sitting's queue and place: every run starts with nothing loaded
    await page.evaluateOnNewDocument(() => { if (window === window.top && !sessionStorage.getItem("loadtime")) { sessionStorage.setItem("loadtime", "1"); localStorage.removeItem("refract.player.v1"); } });
    const cdp = await page.createCDPSession();
    await page.goto(`${URL_BASE}/${process.env.EXTRA ? `?${process.env.EXTRA}` : ""}`, { waitUntil: "load" });
    await page.waitForFunction(() => !!document.querySelector("#list .row") || !!document.querySelector("#card .btn"), { timeout: 30000 });
    await sleep(1500);
    if (TRACE) await page.tracing.start({ path: TRACE, categories: ["toplevel", "gpu", "viz", "cc", "blink.user_timing", "devtools.timeline", "v8", "disabled-by-default-gpu.dawn", "disabled-by-default-gpu.graphite.dawn"] });
    if (CPU) { await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 250 }); await cdp.send("Profiler.start"); }
    const seen = new Set();
    for (const track of tracks) {
      const t0 = await pick(page, track);
      const tReady = await page.waitForFunction((t) => { const e = window.__load.events.find((x) => (x[0] === "ready" || x[0] === "failed") && x[1] >= t); return e ? e : null; }, { timeout: 60000, polling: 50 }, t0).then((h) => h.jsonValue()).catch(async (e) => {
        // what the page was doing when the show never came up
        console.log("no show:", await page.evaluate(() => JSON.stringify({ events: window.__load.events, card: document.getElementById("card")?.innerText, frame: document.getElementById("show")?.src, hooked: !!window.__refractHost })));
        throw e;
      });
      if (tReady[0] === "failed") throw new Error(`the show for ${track.id} failed: ${tReady[2]}`);
      await sleep(AFTER_MS);
      const tEnd = tReady[1] + AFTER_MS;
      const rec = await page.evaluate(() => window.__load);
      const res = await page.evaluate(() => { const w = document.getElementById("show").contentWindow; return w.performance.getEntriesByType("resource").filter((e) => /\/api\/|\/maps\/|\/audio\/|\/cover\//.test(e.name)).map((e) => ({ name: e.name.replace(/^https?:\/\/[^/]+/, ""), start: w.performance.timeOrigin + e.startTime, dur: e.duration })); });
      const s = summarise(rec, t0, tReady[1], tEnd, res);
      s.track = track.id; s.load = !seen.size ? "first of the browser" : seen.has(track.id) ? "again" : "new song";
      seen.add(track.id);
      report(track, s);
      out.loads.push(s);
    }
    if (CPU) {
      const { profile } = await cdp.send("Profiler.stop");
      fs.writeFileSync(CPU, JSON.stringify(profile));
      console.log(`\nCPU profile of the run (${CPU}):\n${heaviest(profile)}`);
    }
    if (TRACE) { await page.tracing.stop(); console.log(`\nChrome's trace of the run (${TRACE}):${traceReport(TRACE)}`); }
    console.log("\n| song | load | up in | generate | longest block of the page's thread | blocked in all | blocks over 100 ms | the player's longest standstill | stood still in all | longest block in the opening bars |");
    console.log("|---|---|---|---|---|---|---|---|---|---|");
    for (const s of out.loads) {
      const gen = s.resources.find((x) => x.name.includes("/api/generate"));
      console.log(`| ${s.track} | ${s.load} | ${fmt(s.totalMs)} | ${gen ? fmt(gen.durMs) : "-"} | ${fmt(s.longestTaskMs)} | ${fmt(s.blockedMs)} | ${s.over100} | ${fmt(s.longestGapMs)} | ${fmt(s.stoodStillMs)} | ${fmt(Math.max(s.after.longestTaskMs, s.after.longestGapMs))} |`);
    }
    if (OUT) { fs.writeFileSync(OUT, JSON.stringify(out, null, 2)); console.log(`\nwrote ${OUT}`); }
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
