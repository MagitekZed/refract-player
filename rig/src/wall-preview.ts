// The wall preview (rig/wall.html): the LED wall alone, on a plain 2D canvas, playing a sheet's wall cues with the
// same renderer the rig uses (wall.ts) and the same sources (the map's lanes, notes and envelopes, the decoded mix,
// the album art from the work dir). No WebGPU and no 3D: for judging the wall's programmes up close and for working
// on them while the GPU is busy. `?sheet=<a sheet in cues/>`, or `?gen=1&track=<slug>[&seed=n]` for a generated show;
// `&bar=n` opens there; `&scale=3` the LED size in pixels. Space plays.
import { loadScene } from "./scene-loader";
import { buildShow, gridFromMap, regrid, pulsePhase, type CueSheet, type GridData } from "./cues";
import { WallProgrammes, decodeWaveform, trackSeed, type WallSources } from "./wall";
import { loadCover } from "./wall-cover";

const sceneModules = import.meta.glob("../scenes/*.json");
const sheetModules = import.meta.glob("../cues/*.json");
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function json(url: string): Promise<unknown> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} -> ${r.status} ${(await r.text()).trim()}`);
  return r.json();
}

async function main() {
  const params = new URLSearchParams(location.search);
  const info = $("info");
  const sheetName = params.get("sheet");
  let sheet: CueSheet;
  let track: string;
  if (sheetName) {
    const load = sheetModules[`../cues/${sheetName}.json`];
    if (!load) throw new Error(`no cue sheet "${sheetName}"`);
    sheet = ((await load()) as { default: CueSheet }).default;
    track = /^maps\/([a-z0-9-]+)\.json$/.exec(sheet.map ?? "")?.[1] ?? params.get("track") ?? "one";
  } else {
    track = params.get("track") ?? "one";
    const seed = params.get("seed");
    sheet = (await json(`/api/generate?track=${encodeURIComponent(track)}${seed ? `&seed=${encodeURIComponent(seed)}` : ""}`)) as CueSheet;
  }
  const sceneName = (sheet as { scene?: string }).scene ?? params.get("scene") ?? "house";
  const loadSceneJson = sceneModules[`../scenes/${sceneName}.json`];
  loadScene(((await loadSceneJson()) as { default: unknown }).default, sceneName);
  const map = (await json(`/maps/${track}.json`)) as { grid: { bars: never[] }; track?: { title?: string; source_sha256?: string }; envelopes?: { hop_s?: number; db?: Record<string, number[]> }; loudness?: { momentary_lufs?: number[] }; harmony?: { chords?: [number, number, string, number][] } };
  const fromMap: GridData = gridFromMap(map as unknown as Parameters<typeof gridFromMap>[0], sheet.map);
  const grid = (sheet as { grid?: unknown }).grid ? regrid(fromMap, (sheet as { grid?: never }).grid!) : fromMap;
  const show = buildShow(sheet, grid);
  if (show.warnings.length) console.warn(`[wall preview] ${show.warnings.length} warnings\n${show.warnings.join("\n")}`);

  const src: WallSources = {
    title: map.track?.title ?? track,
    envelopes: map.envelopes?.db ?? null, hop: map.envelopes?.hop_s ?? 0.1,
    loudness: map.loudness?.momentary_lufs ?? null,
    waveform: null, notes: grid.notes ?? null, lanes: grid.lanes ?? null,
    chords: Array.isArray(map.harmony?.chords) ? map.harmony!.chords! : null,
    seed: trackSeed(map.track?.source_sha256 ?? track),
  };
  try { const r = (await json(`/api/track?track=${encodeURIComponent(track)}`)) as { title?: string }; if (r.title) src.title = r.title; } catch { /* the map's title */ }
  loadCover(`/cover/${encodeURIComponent(track)}.png`).then((c) => { src.cover = c; }).catch(() => {});
  let audio: HTMLAudioElement | null = null;
  try {
    const r = (await json(`/api/audio?track=${encodeURIComponent(track)}`)) as { available?: boolean };
    if (r.available) { audio = new Audio(`/audio/${track}.wav`); decodeWaveform(`/audio/${track}.wav`).then((w) => { src.waveform = w; }).catch(() => {}); }
  } catch { /* no audio */ }

  const W = 448, H = 144;
  const wall = new WallProgrammes(W, H);
  const scale = Math.max(1, Number(params.get("scale") ?? 3));
  const cv = $<HTMLCanvasElement>("wall");
  cv.width = W * scale; cv.height = H * scale;
  const out = cv.getContext("2d")!;
  out.imageSmoothingEnabled = false;
  const sections = ((sheet as { sections?: { bar: number; bars: number; label?: string; look: string }[] }).sections ?? []).slice().sort((a, b) => a.bar - b.bar);

  const win = show.window;
  let t = params.get("bar") && show.grid.has(Number(params.get("bar"))) ? show.grid.bar(Number(params.get("bar"))).start : win.start;
  let playing = false, last = performance.now();
  const seek = $<HTMLInputElement>("seek"), barNo = $<HTMLInputElement>("barNo"), audioBox = $<HTMLInputElement>("audio"), raw = $<HTMLInputElement>("raw");
  const setT = (x: number) => { t = Math.max(win.start, Math.min(win.end, x)); if (audio && playing && audioBox.checked) audio.currentTime = t; };
  const toggle = () => { playing = !playing; $("play").textContent = playing ? "pause" : "play"; last = performance.now(); if (audio && audioBox.checked) { if (playing) { audio.currentTime = t; audio.play().catch(() => {}); } else audio.pause(); } };
  $("play").addEventListener("click", toggle);
  addEventListener("keydown", (e) => { if (e.code === "Space" && (e.target as HTMLElement).tagName !== "INPUT") { e.preventDefault(); toggle(); } });
  seek.addEventListener("input", () => setT(win.start + seek.valueAsNumber * (win.end - win.start)));
  barNo.addEventListener("change", () => { const b = barNo.valueAsNumber; if (show.grid.has(b)) setT(show.grid.bar(b).start); });
  audioBox.addEventListener("change", () => { if (!audio) return; if (audioBox.checked && playing) { audio.currentTime = t; audio.play().catch(() => {}); } else audio.pause(); });
  audioBox.disabled = !audio;

  let cpu = 0;
  const draw = () => {
    const loc = show.grid.locate(t);
    const beat = show.grid.beatOf(t);
    const beatSeconds = show.grid.timeOfBeat(Math.floor(beat) + 1) - show.grid.timeOfBeat(Math.floor(beat));
    const I = show.wall.intensity.valueAt(t);
    const prog = show.wall.programme.valueAt(t);
    const t0 = performance.now();
    const drawn = wall.render(prog, show.wall.colour.valueAt(t), { t, beat, beatFrac: loc.beatFrac, subdivisionPhase: (s) => pulsePhase(show.grid, t, s), intensity: I, beatSeconds, bar: loc.bar?.i, barFrac: loc.bar ? (loc.beat - 1 + loc.beatFrac) / loc.bar.n_beats : 0, timeOfBar: (i) => (show.grid.has(i) ? show.grid.bar(i).start : t) }, src);
    cpu = cpu * 0.9 + (performance.now() - t0) * 0.1;
    out.fillStyle = "#000"; out.fillRect(0, 0, cv.width, cv.height);
    if (drawn) {
      out.globalAlpha = raw.checked ? 1 : Math.min(1, I / 0.3);
      out.drawImage(wall.frame as CanvasImageSource, 0, 0, cv.width, cv.height);
      out.globalAlpha = 1;
    }
    const sec = sections.filter((s) => s.bar <= (loc.bar?.i ?? -1)).pop();
    info.innerHTML = `<b>bar ${loc.bar?.i ?? "-"}</b> beat ${loc.beat ?? "-"} &middot; ${t.toFixed(2)} s &middot; <b>${sec?.label ?? sec?.look ?? ""}</b> &middot; programme <b>${prog && t < prog.t1 ? prog.name : "none"}</b> &middot; intensity ${I.toFixed(2)} &middot; mean ${wall.mean.map((v) => v.toFixed(2)).join(" ")} &middot; draw ${cpu.toFixed(2)} ms${src.cover ? " &middot; cover loaded" : ""}`;
    seek.value = String((t - win.start) / Math.max(1e-6, win.end - win.start));
    if (document.activeElement !== barNo) barNo.value = String(loc.bar?.i ?? "");
  };
  const frame = (now: number) => {
    if (playing) { const dt = Math.min(0.1, (now - last) / 1000); t = audio && audioBox.checked && !audio.paused ? audio.currentTime : t + dt; if (t >= win.end) setT(win.start); }
    last = now;
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // for a script driving the page: seek to a bar and beat, draw, and report
  (window as unknown as Record<string, unknown>).__wall = {
    at: (bar: number, beatIn = 1) => { t = show.grid.timeAt(bar, beatIn); draw(); return { t, programme: show.wall.programme.valueAt(t)?.name ?? null, mean: wall.mean, cpu }; },
    time: (x: number) => { t = x; draw(); return { programme: show.wall.programme.valueAt(t)?.name ?? null }; },
    cover: () => !!src.cover,
    warnings: () => show.warnings,
    sections: () => sections.map((s) => ({ bar: s.bar, label: s.label ?? s.look })),
    /** the CPU cost of a programme: n frames drawn across a bar range, the mean and worst milliseconds */
    cost: (from: number, to: number, n = 200) => {
      const a = show.grid.bar(from).start, b = show.grid.bar(to).end;
      let sum = 0, worst = 0;
      for (let k = 0; k < n; k++) { t = a + ((b - a) * k) / n; const t0 = performance.now(); draw(); const d = performance.now() - t0; sum += d; worst = Math.max(worst, d); }
      return { mean: sum / n, worst };
    },
  };
}

main().catch((e) => { $("info").textContent = String(e?.stack ?? e); console.error(e); });
