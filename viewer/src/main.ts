import { LAYER_LANES, VERDICTS_SCHEMA, sectionKey, type EvalSidecar, type Part, type Section, type SongMap, type TrajBar, type VerdictEntry, type VerdictsFile } from "./types";
import { DRUM_PARTS, PITCHED_PARTS, draw, laneAt, layoutLanes, partColor, sectionAt, totalHeight, verdictBoxAt, verdictFor, type Extras, type Lane, type Peaks, type ViewState } from "./render";
import { ACTION_COLORS, cuesInBar, prepareCues, type CueData, type CueSheet } from "./cues";
import { prepareRef, refEventsBetween, type RefData, type RefLightsFile } from "./reflights";
import { prepareReading, readingTable, type ReadingData } from "./reading";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("tl");
const ctx = canvas.getContext("2d")!;
const audio = $<HTMLAudioElement>("audio");
const trackSel = $<HTMLSelectElement>("track");
const drumSel = $<HTMLSelectElement>("drumSource");
const noteSel = $<HTMLSelectElement>("noteSource");
const zoom = $<HTMLInputElement>("zoom");
const playBtn = $<HTMLButtonElement>("play");
const clock = $("clock");
const barpos = $("barpos");
const infoBody = $("infoBody");
const vstatus = $("vstatus");
const showCues = $<HTMLInputElement>("showCues");
const showRef = $<HTMLInputElement>("showRef");
const showReading = $<HTMLInputElement>("showReading");

interface TrackEntry { slug: string; title: string; profile: string; schema: string; hasAudio: boolean; hasEval: boolean; hasVerdicts: boolean; hasCues?: boolean; hasRef?: boolean; /** one of the owner's own songs, from the player's library (the dev server's data.ts) */ library?: boolean }

let map: SongMap | null = null;
let evalData: EvalSidecar | null = null;
let verdicts: VerdictsFile | null = null;
let cueData: CueData | null = null;
let tracks: Record<string, TrackEntry> = {};
let currentSlug = "";
let parts: Record<string, Part> = {};
let lanes: Lane[] = [];
let peaks: Peaks | null = null;
let follow = true;
let verdictScope: "section" | "*" = "section";
const view: ViewState = { t0: 0, pxPerSec: 10, width: 800, height: 600, dpr: 1, cursor: 0, hover: null, hoverY: null };
const extras: Extras = { eval: null, verdicts: null, cues: null, ref: null, reading: null };
let refData: RefData | null = null;
let readingData: ReadingData | null = null;

function fmtClock(t: number) {
  const m = Math.floor(t / 60); const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, "0")}`;
}

async function loadTracks() {
  const list: TrackEntry[] = await (await fetch("/api/tracks")).json();
  trackSel.innerHTML = "";
  const add = (into: HTMLElement, ts: TrackEntry[]) => {
    for (const t of ts) {
      const o = document.createElement("option");
      o.value = t.slug; o.textContent = `${t.title} · ${t.profile}` + (t.hasAudio ? "" : " (no audio)") + (!t.schema.startsWith("1.") ? ` (schema ${t.schema})` : "");
      into.appendChild(o);
    }
  };
  // the eval set, then the owner's own songs from the player's library, each under its heading where there are both
  const own = list.filter((t) => t.library), evalSet = list.filter((t) => !t.library);
  if (own.length && evalSet.length) {
    for (const [label, ts] of [["The eval set", evalSet], ["Your library", own]] as const) {
      const g = document.createElement("optgroup");
      g.label = `${label} (${ts.length})`;
      add(g, ts);
      trackSel.appendChild(g);
    }
  } else add(trackSel, list);
  tracks = Object.fromEntries(list.map((t) => [t.slug, t]));
  const fromHash = location.hash.slice(1);
  const want = tracks[fromHash] ? fromHash : list[0]?.slug;
  if (want) { trackSel.value = want; await loadTrack(want); }
}

function sourcesFor(family: string[]): string[] {
  if (!evalData) return [];
  const s = new Set<string>();
  for (const k of Object.keys(evalData.alternates)) {
    const [p, src] = k.split("@");
    if (family.includes(p)) s.add(src);
  }
  return [...s];
}

/** Alternates of one lane in the eval sidecar, by source name. */
function alternatesOf(lane: string): string[] {
  if (!evalData) return [];
  return Object.keys(evalData.alternates).filter((k) => k.split("@")[0] === lane).map((k) => k.slice(lane.length + 1));
}

function applySources() {
  if (!map) return;
  parts = {};
  for (const [k, p] of Object.entries(map.parts)) parts[k] = p;
  const ds = drumSel.value, ns = noteSel.value;
  const useAlt = (family: string[], src: string) => {
    if (src === "primary" || !evalData) return;
    for (const p of family) {
      const alt = evalData.alternates[`${p}@${src}`];
      if (alt) parts[p] = { ...alt, source: src, tier: parts[p]?.tier ?? "measured" } as Part;
      else if (parts[p]) parts[p] = { ...parts[p], source: `${parts[p].source} (no ${src})` };
    }
  };
  useAlt(DRUM_PARTS, ds);
  useAlt(PITCHED_PARTS, ns);
  resize();
}

function fillSourceSelect(sel: HTMLSelectElement, family: string[]) {
  sel.innerHTML = "";
  for (const s of ["primary", ...sourcesFor(family)]) {
    const o = document.createElement("option"); o.value = s; o.textContent = s; sel.appendChild(o);
  }
}

async function fetchOptional<T>(url: string): Promise<T | null> {
  const r = await fetch(url);
  return r.ok ? (await r.json()) as T : null;
}

async function loadTrack(slug: string) {
  const sameAudio = currentSlug === slug;
  const keepTime = sameAudio ? audio.currentTime : 0;
  location.hash = slug;
  currentSlug = slug;
  if (!sameAudio) audio.pause();
  await flushVerdicts();
  map = await (await fetch(`/maps/${slug}.json`)).json();
  const entry = tracks[slug];
  evalData = entry?.hasEval === false ? null : await fetchOptional<EvalSidecar>(`/maps/${slug}.eval.json`);
  verdicts = (entry?.hasVerdicts === false ? null : await fetchOptional<VerdictsFile>(`/maps/${slug}.verdicts.json`)) ?? emptyVerdicts(slug);
  if (!verdicts.lanes) verdicts.lanes = {};
  // the planner's cue sheet, when one has been written for this track (node planner/src/cli.ts <slug>)
  const sheet = entry?.hasCues === false ? null : await fetchOptional<CueSheet>(`/maps/${slug}.cues.json`);
  cueData = sheet && map ? prepareCues(map, sheet) : null;
  showCues.disabled = !cueData;
  // reference choreography: a Beat Saber map's lighting lane on this clock (analysis/scripts/import_beatsaber.py)
  const refFile = entry?.hasRef === false ? null : await fetchOptional<RefLightsFile>(`/maps/${slug}.ref-lights.json`);
  refData = refFile && map ? prepareRef(refFile, map.grid.median_beat_s) : null;
  showRef.disabled = !refData;
  // the song reading (planner/src/reading), read live from the map
  try { readingData = map ? prepareReading(map) : null; } catch (e) { readingData = null; console.warn("the song reading failed", e); }
  showReading.disabled = !readingData;
  extras.reading = readingData && showReading.checked ? readingData : null;
  extras.eval = evalData; extras.verdicts = verdicts; extras.cues = cueData && showCues.checked ? cueData : null; extras.ref = refData && showRef.checked ? refData : null;
  setVerdictStatus("saved");
  if (!sameAudio) peaks = null;
  fillSourceSelect(drumSel, DRUM_PARTS);
  fillSourceSelect(noteSel, PITCHED_PARTS);
  applySources();
  if (!sameAudio) {
    view.t0 = 0; view.cursor = 0;
    const src = `/audio/${slug}.wav?sha=${encodeURIComponent(map!.track.source_sha256)}`;
    audio.src = src;
    decodePeaks(src).catch((e) => console.warn("waveform decode failed", e));
  } else {
    view.cursor = keepTime; infoDirty = true;
  }
  setZoom(parseInt(zoom.value, 10));
  renderInfo();
}

function emptyVerdicts(slug: string): VerdictsFile {
  return {
    schema_version: VERDICTS_SCHEMA, slug,
    _about: "Owner verdicts from listening in the viewer. lanes.<lane>.<key>: key '*' = the whole song, '<label>@<start s>' = one section. An entry rates the lane as it was showing: with 'source' set, that alternate from <slug>.eval.json; without it, the map's own lane. verdict ok|bad, note, at, by, profile. Written by the viewer, read by the assembler (an ok entry with a source is applied). Format: docs/SONG-MAP-SCHEMA.md.",
    lanes: {},
  };
}

async function decodePeaks(src: string) {
  const buf = await (await fetch(src)).arrayBuffer();
  const ac = new (window.AudioContext || (window as any).webkitAudioContext)();
  const ab = await ac.decodeAudioData(buf);
  const bps = 200;
  const n = Math.ceil(ab.duration * bps);
  const mn = new Float32Array(n).fill(1), mx = new Float32Array(n).fill(-1);
  const per = ab.sampleRate / bps;
  for (let c = 0; c < ab.numberOfChannels; c++) {
    const d = ab.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * per), b = Math.min(d.length, Math.floor((i + 1) * per));
      for (let j = a; j < b; j++) { const s = d[j]; if (s < mn[i]) mn[i] = s; if (s > mx[i]) mx[i] = s; }
    }
  }
  peaks = { blocksPerSec: bps, min: mn, max: mx };
  ac.close();
  requestDraw();
}

// ---- verdict capture: ✓/✗ per lane per section, saved to maps/<slug>.verdicts.json through the dev server

let saveTimer: number | null = null;
let saving = false;
let pendingSave = false;

function setVerdictStatus(state: "saved" | "unsaved" | "saving" | "error", detail = "") {
  vstatus.textContent = state === "saved" ? "verdicts saved" : state === "unsaved" ? "verdicts: unsaved…" : state === "saving" ? "saving verdicts…" : `verdict save failed ${detail}`;
  vstatus.className = state;
}

/** The source the lane is drawn with right now (an alternate from the dropdowns, or the map's own). */
function shownSource(lane: string): string | undefined {
  if (!map || !map.parts[lane]) return undefined;
  const shown = parts[lane]?.source;
  return shown && shown !== map.parts[lane].source ? shown : undefined;
}

function setVerdict(lane: string, key: string, patch: Partial<VerdictEntry> | null) {
  if (!verdicts || !map) return;
  const lanes = verdicts.lanes;
  if (patch === null) {
    if (lanes[lane]) { delete lanes[lane][key]; if (!Object.keys(lanes[lane]).length) delete lanes[lane]; }
  } else {
    const prev = lanes[lane]?.[key] ?? {} as VerdictEntry;
    const next: VerdictEntry = { ...prev, ...patch, at: new Date().toISOString().slice(0, 19) + "Z", profile: map.track.analysis_profile } as VerdictEntry;
    if (!next.verdict) next.verdict = "ok";
    if (!next.source) delete next.source;
    if (!next.note) delete next.note;
    (lanes[lane] ??= {})[key] = next;
  }
  setVerdictStatus("unsaved");
  if (saveTimer !== null) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => { saveTimer = null; void saveVerdicts(); }, 400);
  infoDirty = true; requestDraw();
}

/** Toggle: clicking the verdict already set clears it; the source the lane is drawn with rides along. */
function toggleVerdict(lane: string, key: string, which: "ok" | "bad") {
  const cur = verdictFor(verdicts, lane, key);
  if (cur?.verdict === which) setVerdict(lane, key, null);
  else {
    const src = LAYER_LANES.includes(lane) ? undefined : shownSource(lane);
    setVerdict(lane, key, { verdict: which, source: src, note: cur?.note });
  }
}

async function saveVerdicts() {
  if (!verdicts) return;
  if (saving) { pendingSave = true; return; }
  saving = true; setVerdictStatus("saving");
  try {
    const r = await fetch(`/api/verdicts/${verdicts.slug}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(verdicts) });
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    setVerdictStatus("saved");
  } catch (e) {
    setVerdictStatus("error", String(e));
  } finally {
    saving = false;
    if (pendingSave) { pendingSave = false; void saveVerdicts(); }
  }
}

async function flushVerdicts() {
  if (saveTimer !== null) { window.clearTimeout(saveTimer); saveTimer = null; await saveVerdicts(); }
}

function setZoom(z: number) {
  if (!map) return;
  const centre = view.t0 + view.width / view.pxPerSec / 2;
  const minPps = view.width / map.track.duration_s;
  view.pxPerSec = Math.max(minPps, 2 * Math.pow(2, (z / 100) * 7.5));
  view.t0 = clampT0(centre - view.width / view.pxPerSec / 2);
  requestDraw();
}

function clampT0(t0: number) {
  if (!map) return 0;
  const span = view.width / view.pxPerSec;
  return Math.max(0, Math.min(map.track.duration_s - span, t0));
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  view.dpr = window.devicePixelRatio || 1;
  view.width = Math.max(100, rect.width); view.height = Math.max(100, rect.height);
  if (map) {
    lanes = layoutLanes(map, parts, view.width, extras.cues, extras.ref, extras.reading);
    const need = totalHeight(lanes);
    // scale lane heights to fit the canvas if the stack is taller than the viewport
    if (need > view.height) {
      const k = view.height / need;
      let y = 0; for (const l of lanes) { l.y = y; l.h = Math.floor(l.h * k); y += l.h; }
    }
  }
  canvas.width = Math.floor(view.width * view.dpr); canvas.height = Math.floor(view.height * view.dpr);
  requestDraw();
}

let drawPending = false;
function requestDraw() {
  if (drawPending) return; drawPending = true;
  requestAnimationFrame(() => { drawPending = false; if (map) draw(ctx, map, parts, lanes, view, peaks, extras); });
}

function barAt(t: number): TrajBar | null {
  if (!map) return null;
  const T = map.trajectory;
  let lo = 0, hi = T.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (T[m].end <= t) lo = m + 1; else if (T[m].start > t) hi = m - 1; else return T[m]; }
  return null;
}

function tick() {
  view.cursor = audio.currentTime;
  clock.textContent = fmtClock(view.cursor);
  if (map) {
    const b = barAt(view.cursor);
    if (b) {
      const bar = map.grid.bars[b.i];
      const beatIdx = bar.beats.filter((x) => x <= view.cursor + 1e-3).length;
      const num = b.i + (map.grid.bars[0].pickup ? 0 : 1);
      barpos.textContent = `bar ${num}${bar.pickup ? " (pickup)" : ""} · beat ${Math.max(1, beatIdx)}/${bar.n_beats} · ${bar.tempo_bpm ?? "?"} bpm${bar.has_grid ? "" : " · NO GRID"}${bar.kit_active === false ? " · no kit" : ""}`;
    } else barpos.textContent = map.grid.bars.length ? "outside grid" : "no grid layer";
    if (follow && !audio.paused) {
      const span = view.width / view.pxPerSec;
      if (view.cursor > view.t0 + span * 0.9 || view.cursor < view.t0) view.t0 = clampT0(view.cursor - span * 0.1);
    }
  }
  if (!audio.paused || infoDirty) { renderInfo(); infoDirty = false; }
  requestDraw();
  requestAnimationFrame(tick);
}
let infoDirty = true;

function td(k: string, v: string, cls = "") { return `<tr><td class="k">${k}</td><td class="${cls}">${v}</td></tr>`; }
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

function verdictTable(sec: Section | null): string {
  if (!map || !verdicts) return "";
  const key = verdictScope === "*" || !sec ? "*" : sectionKey(sec);
  const scopeSel = `<select id="vscope" data-act="scope"><option value="section"${verdictScope === "section" ? " selected" : ""}>this section</option><option value="*"${verdictScope === "*" ? " selected" : ""}>whole song</option></select>`;
  let html = `<h3>verdicts · ${esc(key)}</h3><div class="vhint">${scopeSel} · click ✓/✗ (again to clear) · a source other than primary is recorded with the verdict · hover a lane and press v / x / c</div><table class="vt">`;
  const laneNames = [...LAYER_LANES, ...Object.keys(map.parts)];
  for (const lane of laneNames) {
    const e = verdictFor(verdicts, lane, key);
    const whole = key !== "*" ? verdictFor(verdicts, lane, "*") : undefined;
    const alts = LAYER_LANES.includes(lane) ? [] : alternatesOf(lane);
    const col = map.parts[lane] ? partColor(lane) : "#9aa0ad";
    const okCls = e?.verdict === "ok" ? "set ok" : "", badCls = e?.verdict === "bad" ? "set bad" : "";
    let src = "";
    if (alts.length) {
      src = `<select data-act="source" data-lane="${lane}" data-key="${esc(key)}" title="which source this verdict is about"><option value="">${esc(map.parts[lane]?.source ?? "primary")}</option>`;
      for (const a of alts) src += `<option value="${esc(a)}"${e?.source === a ? " selected" : ""}>${esc(a)}</option>`;
      src += "</select>";
    }
    const inherited = !e && whole ? `<span class="dim" title="inherited from the whole-song entry">(${whole.verdict === "ok" ? "✓" : "✗"} song${whole.source ? " · " + esc(whole.source) : ""})</span>` : "";
    html += `<tr><td class="k" style="color:${col}">${lane}</td>`
      + `<td><button class="vb ${okCls}" data-act="ok" data-lane="${lane}" data-key="${esc(key)}">✓</button><button class="vb ${badCls}" data-act="bad" data-lane="${lane}" data-key="${esc(key)}">✗</button></td>`
      + `<td>${src}${inherited}</td>`
      + `<td><input class="vnote" data-act="note" data-lane="${lane}" data-key="${esc(key)}" placeholder="note" value="${esc(e?.note ?? "")}"${e ? "" : " disabled"}></td></tr>`;
  }
  html += "</table>";
  const prov = map.provenance.verdicts;
  if (prov) {
    const applied = Object.entries(prov.source_overrides).map(([l, s]) => `${l} → ${s}`).join(", ");
    const spliced = Object.entries(prov.splices).map(([l, k]) => `${l}: ${k.join(", ")}`).join("; ");
    html += `<div class="dim">applied at the last assembly: ${applied || "no source overrides"}${spliced ? "; splices " + spliced : ""}. Re-run <code>refract assemble ${map.track.slug}</code> after changing sources.</div>`;
  }
  return html;
}

/** The planner's look for the bar's section and every cue keyed to the bar. */
function cueTable(data: CueData, bar: number): string {
  const look = data.looks.find((l) => bar >= l.look.bar_start && bar <= l.look.bar_end)?.look;
  let html = `<h3>cues · bar ${bar + (map!.grid.bars[0].pickup ? 0 : 1)} <span class="dim">(${esc(data.sheet.planner.name)} ${esc(data.sheet.planner.version)}, seed ${data.sheet.planner.seed})</span></h3>`;
  if (look) {
    const sw = (c: string) => `<span style="display:inline-block;width:10px;height:10px;background:${esc(c)};vertical-align:middle;margin-right:2px"></span>`;
    html += `<table>${td("look", `${sw(look.palette.primary)}${sw(look.palette.secondary)}${sw(look.palette.accent)} ${esc(look.family)} v${look.variant} · weight ${look.weight.toFixed(2)}${look.still ? ' · <span class="warn">still</span>' : ""}${look.slow ? " · slow" : ""} · camera ${esc(look.camera)} · haze ${look.haze}`)}`
      + td("elements", look.elements.map((e, i) => `${i ? ", " : ""}${esc(e)}`).join("") + (look.introductions.length ? `<br><span class="dim">enter: ${look.introductions.map((i) => `${esc(i.element)}@${i.bar + 1}`).join(", ")}</span>` : "") + (look.variations.length ? `<br><span class="dim">vary: ${look.variations.map((i) => `${esc(i.element)}→${esc(i.pose)}@${i.bar + 1}`).join(", ")}</span>` : ""))
      + "</table>";
  }
  const cues = cuesInBar(data, bar);
  if (!cues.length) { html += `<div class="dim">no cue starts in this bar</div>`; return html; }
  html += "<table>";
  for (const c of cues) {
    const p = Object.entries(c.params).filter(([k]) => k !== "pose" && k !== "preset").map(([k, v]) => `${k} ${Array.isArray(v) ? v.join(",") : String(v)}`).join(" · ");
    const col = ACTION_COLORS[c.action] ?? "#aaa";
    html += td(`b${c.beat}`, `<span style="color:${col}">${esc(c.action)}</span> <b>${esc(c.fixtures.join(", "))}</b>${typeof c.params.pose === "string" ? " " + esc(c.params.pose) : ""}${c.params.preset === true ? " (preset)" : ""} <span class="dim">${esc(p)}${c.duration_beats ? ` · ${c.duration_beats} beats` : ""}</span>${c.note ? `<br><span class="dim">${esc(c.note)}</span>` : ""}`);
  }
  html += "</table>";
  if (data.warnings.length) html += `<div class="warn">${data.warnings.map(esc).join("<br>")}</div>`;
  return html;
}

function renderInfo() {
  if (!map) return;
  const t = view.cursor;
  const b = barAt(t);
  const sec = sectionAt(map, t);
  let html = `<h3>${esc(map.track.title)} · ${map.track.analysis_profile}</h3><table>`;
  html += td("time", fmtClock(t));
  html += td("map", `schema ${map.schema_version} · ${esc(map.track.generator)} · ${map.track.source_sha256.slice(0, 12)}`);
  html += td("tempo", `${map.grid.tempo_global_bpm ?? "?"} bpm global · ${map.grid.meter_beats_per_bar ?? "?"} beats/bar · bars ${JSON.stringify(map.grid.meter_histogram)}`);
  if (map.grid.kit_absent) html += td("kit", `<span class="warn">no kit on this track</span> (drums stem ${evalData?.drums_stem_below_mix_db ?? "?"} dB below the mix)`);
  if (Object.keys(map.provenance.absent_parts).length) html += td("absent lanes", Object.entries(map.provenance.absent_parts).map(([p, r]) => `${p}: ${esc(r)}`).join("<br>"));
  if (map.grid.phase_refinement?.applied) html += td("kit lock", `grid shifted onto the kit in ${map.grid.phase_refinement.bars_shifted}/${map.grid.phase_refinement.bars_total} bars · median ${map.grid.phase_refinement.median_abs_shift_ms} ms, max ${map.grid.phase_refinement.max_abs_shift_ms} ms`);
  if (map.grid.downbeat_smoothing) html += td("downbeats", `${map.grid.downbeat_smoothing.raw_downbeats_kept}/${map.grid.downbeat_smoothing.raw_downbeats_total} raw kept after smoothing${evalData?.grid?.downbeats_raw ? " (orange ticks = raw)" : ""}`);
  const bc = map.grid.beat_cleanup, bp = map.grid.beat_phase_correction, bv = map.grid.bar_phase_vote;
  if (bc?.applied && (bc.dropped ?? 0) + (bc.respaced ?? 0) + (bc.inserted ?? 0) > 0) html += td("beat cleanup", `${bc.dropped ?? 0} doubled beats dropped · ${bc.respaced ?? 0} re-spaced · ${bc.inserted ?? 0} gaps filled`);
  if (bp?.applied && bp.bars_shifted) html += td("beat phase", `${bp.bars_shifted}/${bp.bars_total} bars moved onto the snare's backbeat (median ${bp.median_shift_beats} beat, max ${bp.max_shift_beats})`);
  if (bv?.applied && bv.downbeats_moved) html += td("bar phase", `${bv.downbeats_moved} downbeats moved by the kick / crash / chord-change / section vote · bars ${JSON.stringify(bv.bar_lengths_before)} → ${JSON.stringify(bv.bar_lengths_after)}`);
  if (sec) html += td("section", `<b>${sec.label}</b> <span class="dim">(label: prior)</span>${sec.identity ? " · identity " + sec.identity : ""} (${fmtClock(sec.start)}–${fmtClock(sec.end)}, bars ${sec.bar_start + 1}–${sec.bar_end + 1}${sec.phrases && sec.phrases.length > 1 ? ", " + sec.phrases.length + " phrases" : ""})`);
  const ph = map.structure.phrases?.find((p) => p.start <= t && t < p.end);
  if (ph && sec && sec.phrases && sec.phrases.length > 1) html += td("phrase", `${fmtClock(ph.start)}–${fmtClock(ph.end)} (bars ${ph.bar_start + 1}–${ph.bar_end + 1})`);
  if (sec?.tags) html += td("tags (abs)", Object.entries(sec.tags).map(([g, [tag, s]]) => `${g}: <i>${tag}</i> (${s.toFixed(2)})`).join("<br>"));
  if (sec?.tags_relative) html += td("vs song", `<span class="ok">more:</span> ${sec.tags_relative.up.map(([t, z]) => `${t} (${z > 0 ? "+" : ""}${z})`).join("; ")}<br><span class="warn">less:</span> ${sec.tags_relative.down.map(([t, z]) => `${t} (${z})`).join("; ")}`);
  html += "</table>";
  // the song reading first: it is what the owner checks by eye on the unseen tracks
  if (b && extras.reading) html += readingTable(extras.reading, b.i, esc);
  html += verdictTable(sec);
  if (b && extras.cues) html += cueTable(extras.cues, b.i);
  if (b && extras.ref) {
    const evs = refEventsBetween(extras.ref, b.start, b.end);
    html += `<h3>reference lights <span class="dim">(${esc(extras.ref.file.source.song)}, BeatSaver ${esc(extras.ref.file.source.id)} by ${esc(extras.ref.file.source.mapper)})</span></h3>`;
    html += evs.length ? `<div class="dim">${evs.map((e) => `${e.t.toFixed(2)} s  ${esc(e.what)}`).join("<br>")}</div>` : `<div class="dim">no reference event in this bar</div>`;
  }
  if (b) {
    html += `<h3>bar ${b.i + (map.grid.bars[0].pickup ? 0 : 1)} · ${fmtClock(b.start)}–${fmtClock(b.end)}</h3><table>`;
    const barShift = map.grid.bars[b.i]?.phase_shift_ms;
    if (barShift !== undefined && barShift !== null) html += td("grid shift", `${barShift > 0 ? "+" : ""}${barShift} ms onto the kit`);
    if (b.loudness_lufs !== undefined) html += td("loudness", `${b.loudness_lufs} LUFS (max ${b.loudness_max_lufs})`);
    if (b.low_weight_db !== undefined) html += td("low weight", `${b.low_weight_db} dB`);
    if (b.novelty !== undefined) html += td("novelty", b.novelty.toFixed(3));
    html += td("drums", `${b.drum_events} events · ${b.drum_density}/beat${b.kit_active === false ? ' · <span class="warn">kit out</span>' : ""}`);
    html += "</table><table>";
    html += `<tr><td class="k">part</td><td>n · dens/beat · subdiv · level</td></tr>`;
    for (const [p, pt] of Object.entries(b.parts)) {
      if (!parts[p]) continue;
      const reg = pt.register !== undefined ? ` · reg ${pt.register}` : "";
      html += `<tr><td class="k" style="color:${partColor(p)}">${p}</td><td>${pt.n} · ${pt.density} · <b>${pt.subdivision}</b>${pt.subdivision_fit ? " (" + pt.subdivision_fit.toFixed(2) + ")" : ""} · ${pt.level_db ?? "–"} dB${reg}${pt.active ? "" : " · <span class=warn>silent</span>"}</td></tr>`;
    }
    html += "</table>";
  }
  const near = map.moments.filter((m) => Math.abs(m.time - t) < 6);
  if (near.length) {
    html += `<h3>moments ±6 s <span class="dim">(prior)</span></h3><table>`;
    for (const m of near) html += td(fmtClock(m.time), `<span style="color:${m.part ? partColor(m.part) : "#fff"}">${m.type}</span> ${m.part ?? ""} <span class="dim">conf ${m.confidence}</span> ${m.detail ? JSON.stringify(m.detail) : ""}`);
    html += "</table>";
  }
  if (map.character) {
    html += `<h3>song character (MuQ-MuLan) <span class="dim">(prior)</span></h3><table>`;
    for (const [g, tags] of Object.entries(map.character.song_tags)) html += td(g, tags.slice(0, 2).map(([n, s]) => `${n} <span style="color:#7d8290">${s.toFixed(2)}</span>`).join("<br>"));
    html += "</table>";
  }
  if (map.harmony) html += `<h3>harmony (baseline) <span class="dim">(prior)</span></h3><table>${td("key", `${map.harmony.key.tonic} ${map.harmony.key.mode} (${map.harmony.key.score}); runner-up ${map.harmony.key.runner_up}`)}</table>`;
  if (map.grid.no_grid_spans.length || (map.grid.no_kit_spans ?? []).length) {
    html += `<h3>no-grid / no-kit spans</h3><table>`;
    for (const s of map.grid.no_grid_spans) html += td(`${fmtClock(s.start)}–${fmtClock(s.end)}`, `<span class="warn">no grid</span>: ${s.reason}`);
    for (const s of map.grid.no_kit_spans ?? []) html += td(`${fmtClock(s.start)}–${fmtClock(s.end)}`, `<span style="color:#ffcf7a">pulse, no kit</span> (bars ${s.bars ? s.bars[0] + 1 + "–" + (s.bars[1] + 1) : ""})`);
    html += "</table>";
  }
  html += `<h3>lanes</h3><table>`;
  for (const [name, p] of Object.entries(map.parts)) {
    const sel = map.provenance.note_source_selection[name]?.reason ?? map.provenance.kit_source_selection[name]?.scores?.[p.source]?.reason ?? "";
    html += td(`<span style="color:${partColor(name)}">${name}</span>`, `${esc(p.source)} · <span class="${p.tier === "prior" ? "warn" : "ok"}">${p.tier}</span>${sel ? `<br><span class="dim">${esc(sel)}</span>` : ""}`);
  }
  html += "</table>";
  html += `<h3>layers</h3><table>`;
  for (const [name, L] of Object.entries(map.provenance.layers)) {
    const cls = L.status === "ok" ? "ok" : "warn";
    const model = typeof L.model === "object" && L.model ? (L.model.name ?? L.stage) : L.stage;
    const run = L.runtime_s !== undefined && L.runtime_s !== null ? `${L.device ?? ""} ${L.runtime_s}s` : "";
    html += td(name, `<span class="${cls}">${L.status}</span> · ${model}${L.variant ? " " + L.variant : ""}${run || L.error ? `<br><span style="color:#7d8290">${run}${L.fallback_from_cuda ? " · fell back from CUDA" : ""}${L.error ? "<br>" + esc(L.error.slice(0, 160)) : ""}</span>` : ""}`);
  }
  html += "</table>";
  const inst = map.provenance.muscriptor?.instruments ?? {};
  if (Object.keys(inst).length) {
    html += `<h3>MuScriptor instruments</h3><div style="color:#9aa0ad">${Object.entries(inst).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}</div>`;
  }
  infoBody.innerHTML = html;
}

// ---- interactions
canvas.addEventListener("click", (e) => {
  if (!map) return;
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left, py = e.clientY - rect.top;
  const hit = verdictBoxAt(map, lanes, view, px, py);
  if (hit) {
    const key = sectionKey(hit.section);
    if (e.shiftKey) {
      const cur = verdictFor(verdicts, hit.lane.verdictLane!, key);
      const note = window.prompt(`note for ${hit.lane.verdictLane} · ${key}`, cur?.note ?? "");
      if (note !== null) setVerdict(hit.lane.verdictLane!, key, { verdict: cur?.verdict ?? hit.which, source: cur?.source ?? shownSource(hit.lane.verdictLane!), note });
    } else toggleVerdict(hit.lane.verdictLane!, key, hit.which);
    return;
  }
  const t = view.t0 + px / view.pxPerSec;
  audio.currentTime = Math.max(0, Math.min(audio.duration || t, t));
  view.cursor = audio.currentTime; infoDirty = true; requestDraw();
});
canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  view.hover = view.t0 + (e.clientX - rect.left) / view.pxPerSec; view.hoverY = e.clientY - rect.top;
  const hit = map ? verdictBoxAt(map, lanes, view, e.clientX - rect.left, view.hoverY) : null;
  canvas.style.cursor = hit ? "pointer" : "crosshair";
  canvas.title = hit ? `${hit.lane.verdictLane} · ${sectionKey(hit.section)}: mark ${hit.which === "ok" ? "✓ right" : "✗ wrong"} (shift+click: note)` : "";
  requestDraw();
});
canvas.addEventListener("mouseleave", () => { view.hover = null; view.hoverY = null; requestDraw(); });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  if (e.ctrlKey) {
    const z = Math.max(0, Math.min(100, parseInt(zoom.value, 10) - Math.sign(e.deltaY) * 4));
    zoom.value = String(z);
    const rect = canvas.getBoundingClientRect();
    const tAt = view.t0 + (e.clientX - rect.left) / view.pxPerSec;
    const frac = (e.clientX - rect.left) / view.width;
    setZoom(z);
    view.t0 = clampT0(tAt - frac * (view.width / view.pxPerSec));
  } else {
    const span = view.width / view.pxPerSec;
    view.t0 = clampT0(view.t0 + Math.sign(e.deltaY + e.deltaX) * span * 0.15);
    follow = false;
  }
  requestDraw();
}, { passive: false });
zoom.addEventListener("input", () => setZoom(parseInt(zoom.value, 10)));
showCues.addEventListener("change", () => { extras.cues = cueData && showCues.checked ? cueData : null; infoDirty = true; resize(); });
showRef.addEventListener("change", () => { extras.ref = refData && showRef.checked ? refData : null; infoDirty = true; resize(); });
showReading.addEventListener("change", () => { extras.reading = readingData && showReading.checked ? readingData : null; infoDirty = true; resize(); });
trackSel.addEventListener("change", () => loadTrack(trackSel.value));
drumSel.addEventListener("change", applySources);
noteSel.addEventListener("change", applySources);
playBtn.addEventListener("click", togglePlay);
audio.addEventListener("play", () => { playBtn.textContent = "❚❚"; follow = true; });
audio.addEventListener("pause", () => { playBtn.textContent = "▶"; infoDirty = true; });
function togglePlay() { if (audio.paused) audio.play(); else audio.pause(); }
function seekBy(dt: number) { audio.currentTime = Math.max(0, audio.currentTime + dt); view.cursor = audio.currentTime; infoDirty = true; follow = true; requestDraw(); }

// verdict controls in the info panel (delegated: the panel is re-rendered while playing)
infoBody.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest("button[data-act]") as HTMLButtonElement | null;
  if (!el) return;
  const act = el.dataset.act!, lane = el.dataset.lane!, key = el.dataset.key!;
  if (act === "ok" || act === "bad") toggleVerdict(lane, key, act);
});
infoBody.addEventListener("change", (e) => {
  const el = e.target as HTMLElement;
  const act = el.dataset.act;
  if (act === "scope") { verdictScope = (el as HTMLSelectElement).value as "section" | "*"; infoDirty = true; renderInfo(); return; }
  const lane = el.dataset.lane!, key = el.dataset.key!;
  const cur = verdictFor(verdicts, lane, key);
  if (act === "source") {
    const src = (el as HTMLSelectElement).value || undefined;
    setVerdict(lane, key, { verdict: cur?.verdict ?? "ok", source: src, note: cur?.note });
  } else if (act === "note" && cur) {
    setVerdict(lane, key, { ...cur, note: (el as HTMLInputElement).value });
  }
});
infoBody.addEventListener("keydown", (e) => { if (e.key === "Enter") (e.target as HTMLElement).blur(); e.stopPropagation(); });

window.addEventListener("keydown", (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === "SELECT" || tag === "INPUT" || tag === "BUTTON") return;
  if (e.code === "Space") { e.preventDefault(); togglePlay(); }
  else if (e.key === "ArrowLeft") seekBy(-5);
  else if (e.key === "ArrowRight") seekBy(5);
  else if (e.key === "[" || e.key === "]") {
    if (!map) return;
    const b = barAt(view.cursor); if (!b) return;
    const nb = map.grid.bars[Math.max(0, Math.min(map.grid.bars.length - 1, b.i + (e.key === "]" ? 1 : -1)))];
    audio.currentTime = nb.start; view.cursor = nb.start; infoDirty = true; follow = true; requestDraw();
  } else if (e.key.toLowerCase() === "f") { follow = !follow; }
  else if (["v", "x", "c"].includes(e.key.toLowerCase())) {
    // verdict for the lane under the mouse and the section under the mouse (or the playhead)
    if (!map || view.hoverY === null) return;
    const lane = laneAt(lanes, view.hoverY);
    const sec = sectionAt(map, view.hover ?? view.cursor);
    if (!lane?.verdictLane || !sec) return;
    const key = verdictScope === "*" ? "*" : sectionKey(sec);
    if (e.key.toLowerCase() === "c") setVerdict(lane.verdictLane, key, null);
    else toggleVerdict(lane.verdictLane, key, e.key.toLowerCase() === "v" ? "ok" : "bad");
  }
});
window.addEventListener("resize", resize);
window.addEventListener("hashchange", () => {
  const slug = location.hash.slice(1);
  if (slug && slug !== currentSlug && tracks[slug]) { trackSel.value = slug; loadTrack(slug); }
});
window.addEventListener("beforeunload", () => { if (saveTimer !== null) { window.clearTimeout(saveTimer); saveTimer = null; if (verdicts) navigator.sendBeacon?.(`/api/verdicts/${verdicts.slug}`, new Blob([JSON.stringify(verdicts)], { type: "application/json" })); } });

resize();
loadTracks().then(() => { resize(); requestAnimationFrame(tick); });
