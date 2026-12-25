import { sectionKey, type Bar, type EvalSidecar, type Part, type Section, type SongMap, type VerdictEntry, type VerdictsFile } from "./types";
import { CUE_LANE_HEIGHTS, drawCameraLane, drawCueLane, drawLookLane, type CueData } from "./cues";
import { REF_CONTROL_LANE_H, REF_LANE_H, drawRefLane, refLabel, type RefData } from "./reflights";
import { READING_LANES, drawReadingLane, readingLabel, type ReadingData } from "./reading";

export const DRUM_PARTS = ["kick", "snare", "hihat", "toms", "cymbals", "ride", "crash", "sub"];
export const PITCHED_PARTS = ["bass", "vocals", "guitar", "piano", "other"];

const SECTION_COLORS: Record<string, string> = {
  intro: "#4a6fa5", verse: "#4f8f6b", "pre-chorus": "#8a9a3a", chorus: "#c2663a", bridge: "#8a5aa5",
  inst: "#3a8a9a", outro: "#6b6b8a", silence: "#333", solo: "#b04a7a",
};
const PART_COLORS: Record<string, string> = {
  sub: "#c77dff", kick: "#ff6b57", snare: "#ffd166", hihat: "#8ecae6", toms: "#f4a261", cymbals: "#c8b6ff", ride: "#c8b6ff", crash: "#e0b0ff",
  bass: "#06d6a0", vocals: "#ff8fab", guitar: "#ffb703", piano: "#a0c4ff", other: "#bdb2ff",
};
export function partColor(p: string) { return PART_COLORS[p] ?? "#aaa"; }
export function sectionColor(label: string) { return SECTION_COLORS[label] ?? "#555"; }

export interface Lane {
  id: string; kind: "ruler" | "structure" | "wave" | "harmony" | "perc" | "pitched" | "traj" | "moments" | "look" | "cue" | "camera" | "ref" | "read";
  y: number; h: number; part?: string;
  /** the verdict lane this canvas lane stands for ("grid" for the ruler, the part name, "structure", ...) */
  verdictLane?: string;
  /** cue lanes: the fixture class */
  cls?: string;
}

export interface ViewState {
  t0: number;          // left edge, seconds
  pxPerSec: number;
  width: number; height: number; dpr: number;
  cursor: number;
  hover: number | null;
  hoverY: number | null;
}

export interface Peaks { blocksPerSec: number; min: Float32Array; max: Float32Array }

/** Viewer-only material drawn over the map: the eval sidecar (raw downbeats), the verdict file, the planner's cue sheet. */
export interface Extras { eval: EvalSidecar | null; verdicts: VerdictsFile | null; cues: CueData | null; ref: RefData | null; reading: ReadingData | null }

export const BOX = 11;      // verdict box size, px
const BOX_GAP = 2;

export function layoutLanes(map: SongMap, parts: Record<string, Part>, width: number, cues: CueData | null = null, ref: RefData | null = null, reading: ReadingData | null = null): Lane[] {
  const lanes: Lane[] = [];
  let y = 0;
  const add = (id: string, kind: Lane["kind"], h: number, part?: string, verdictLane?: string, cls?: string) => { lanes.push({ id, kind, y, h, part, verdictLane, cls }); y += h; };
  add("ruler", "ruler", 24, undefined, "grid");
  add("structure", "structure", 36, undefined, "structure");
  // the song reading, right under the map's own sections so the two read against each other
  if (reading) for (const l of READING_LANES) add(l.id, "read", l.h);
  // the planner's cue sheet, above the map lanes: the look per section, one lane per fixture class, the camera
  if (cues) {
    add("look", "look", CUE_LANE_HEIGHTS.look);
    for (const cls of cues.classes) add(`cue:${cls}`, "cue", CUE_LANE_HEIGHTS.cue, undefined, undefined, cls);
    add("camera", "camera", CUE_LANE_HEIGHTS.camera);
  }
  // reference choreography (a Beat Saber map's lighting on this clock): one lane per light group, then the controls
  if (ref) {
    for (const g of ref.groups) add(`ref:${g.id}`, "ref", REF_LANE_H, undefined, undefined, g.id);
    add("ref:controls", "ref", REF_CONTROL_LANE_H, undefined, undefined, "controls");
  }
  add("wave", "wave", 76);
  if (map.harmony) add("harmony", "harmony", 18, undefined, "harmony");
  for (const p of DRUM_PARTS) if (parts[p]) add(p, "perc", 36, p, p);
  for (const p of PITCHED_PARTS) if (parts[p]) add(p, "pitched", 64, p, p);
  add("traj", "traj", 56);
  add("moments", "moments", 24, undefined, "moments");
  void width;
  return lanes;
}

export function totalHeight(lanes: Lane[]) { return lanes.length ? lanes[lanes.length - 1].y + lanes[lanes.length - 1].h : 0; }

function fmtTime(t: number) {
  const m = Math.floor(t / 60); const s = t - m * 60;
  return `${m}:${s.toFixed(0).padStart(2, "0")}`;
}

/** Where a lane's verdict boxes sit for a section: [ok box, bad box] as {x, y, w, h}. */
export function verdictBoxes(lane: Lane, section: Section, x: (t: number) => number): { ok: Rect; bad: Rect } | null {
  if (!lane.verdictLane) return null;
  const x0 = Math.round(x(section.start)) + 2;
  const y0 = lane.kind === "ruler" ? lane.y + 1 : lane.y + lane.h - BOX - 3;
  return { ok: { x: x0, y: y0, w: BOX, h: BOX }, bad: { x: x0 + BOX + BOX_GAP, y: y0, w: BOX, h: BOX } };
}
export interface Rect { x: number; y: number; w: number; h: number }
const inRect = (r: Rect, px: number, py: number) => px >= r.x && px < r.x + r.w && py >= r.y && py < r.y + r.h;

/** The verdict box under a canvas point, if any. */
export function verdictBoxAt(map: SongMap, lanes: Lane[], v: ViewState, px: number, py: number): { lane: Lane; section: Section; which: "ok" | "bad" } | null {
  const x = (t: number) => (t - v.t0) * v.pxPerSec;
  const lane = lanes.find((l) => py >= l.y && py < l.y + l.h);
  if (!lane || !lane.verdictLane) return null;
  for (const s of map.structure.sections) {
    const b = verdictBoxes(lane, s, x);
    if (!b) continue;
    if (inRect(b.ok, px, py)) return { lane, section: s, which: "ok" };
    if (inRect(b.bad, px, py)) return { lane, section: s, which: "bad" };
  }
  return null;
}

export function laneAt(lanes: Lane[], py: number): Lane | null { return lanes.find((l) => py >= l.y && py < l.y + l.h) ?? null; }
export function sectionAt(map: SongMap, t: number): Section | null { return map.structure.sections.find((s) => s.start <= t && t < s.end) ?? null; }

export function draw(ctx: CanvasRenderingContext2D, map: SongMap, parts: Record<string, Part>, lanes: Lane[], v: ViewState, peaks: Peaks | null, extras: Extras) {
  const W = v.width, H = v.height;
  ctx.save();
  ctx.scale(v.dpr, v.dpr);
  ctx.fillStyle = "#111317";
  ctx.fillRect(0, 0, W, H);
  const x = (t: number) => (t - v.t0) * v.pxPerSec;
  const t1 = v.t0 + W / v.pxPerSec;
  const grid = map.grid;

  // --- no-grid spans shading (whole height)
  for (const s of grid.no_grid_spans) {
    if (s.end < v.t0 || s.start > t1) continue;
    ctx.fillStyle = "rgba(255,80,80,0.08)";
    ctx.fillRect(x(s.start), 0, x(s.end) - x(s.start), H);
  }

  // --- beat / downbeat lines (under everything)
  const dbSet = new Set(grid.downbeats.map((d) => d.toFixed(4)));
  const showBeats = v.pxPerSec * grid.median_beat_s > 6;
  for (let i = 0; i < grid.beats.length; i++) {
    const b = grid.beats[i];
    if (b < v.t0 || b > t1) continue;
    const isDb = dbSet.has(b.toFixed(4));
    if (!isDb && !showBeats) continue;
    const conf = grid.beat_confidence[i] ?? 1;
    ctx.strokeStyle = isDb ? (conf < 0.6 ? "rgba(140,150,190,0.5)" : "#5d6684") : (conf < 0.6 ? "rgba(70,78,100,0.5)" : "#2e3340");
    ctx.lineWidth = isDb ? 1.2 : 1;
    ctx.setLineDash(conf < 0.6 ? [3, 3] : []);
    const px = Math.round(x(b)) + 0.5;
    ctx.beginPath(); ctx.moveTo(px, 24); ctx.lineTo(px, H); ctx.stroke();
  }
  ctx.setLineDash([]);

  // --- hovered lane: a faint band so the keyboard verdict (v / x / c) has a visible target
  if (v.hoverY !== null) {
    const hl = laneAt(lanes, v.hoverY);
    if (hl?.verdictLane) { ctx.fillStyle = "rgba(255,255,255,0.03)"; ctx.fillRect(0, hl.y, W, hl.h); }
  }

  for (const lane of lanes) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, lane.y, W, lane.h); ctx.clip();
    // lane separator
    ctx.strokeStyle = "#20242c"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, lane.y + lane.h - 0.5); ctx.lineTo(W, lane.y + lane.h - 0.5); ctx.stroke();

    switch (lane.kind) {
      case "ruler": drawRuler(ctx, map, lane, v, x, t1, extras); break;
      case "structure": drawStructure(ctx, map, lane, v, x, t1); break;
      case "wave": drawWave(ctx, map, lane, v, x, t1, peaks); break;
      case "harmony": drawHarmony(ctx, map, lane, v, x, t1); break;
      case "perc": drawPerc(ctx, map, parts[lane.part!], lane, v, x, t1); break;
      case "pitched": drawPitched(ctx, map, parts[lane.part!], lane, v, x, t1); break;
      case "traj": drawTraj(ctx, map, lane, v, x, t1); break;
      case "moments": drawMoments(ctx, map, lane, v, x, t1); break;
      case "look": if (extras.cues) { ctx.fillStyle = "#14171d"; ctx.fillRect(0, lane.y, W, lane.h); drawLookLane(ctx, extras.cues, lane.y, lane.h, v, x, t1); } break;
      case "cue": if (extras.cues) { ctx.fillStyle = "#14171d"; ctx.fillRect(0, lane.y, W, lane.h); drawCueLane(ctx, extras.cues, lane.cls!, lane.y, lane.h, v, x, t1); } break;
      case "camera": if (extras.cues) { ctx.fillStyle = "#14171d"; ctx.fillRect(0, lane.y, W, lane.h); drawCameraLane(ctx, extras.cues, lane.y, lane.h, v, x, t1); } break;
      case "read": if (extras.reading) drawReadingLane(ctx, extras.reading, lane.id, lane.y, lane.h, v, x, t1); break;
      case "ref": if (extras.ref) { ctx.fillStyle = "#121a16"; ctx.fillRect(0, lane.y, W, lane.h); drawRefLane(ctx, extras.ref, lane.cls!, lane.y, lane.h, v, x, t1); } break;
    }
    if (lane.verdictLane) drawVerdicts(ctx, map, lane, v, x, t1, extras.verdicts);
    // lane label
    if (lane.kind !== "ruler") {
      ctx.fillStyle = "rgba(17,19,23,0.75)";
      const pp = lane.part ? parts[lane.part] : undefined;
      let label = lane.part ? `${lane.part}${pp?.source ? "  ·  " + pp.source : ""}${pp?.tier === "prior" ? "  ·  PRIOR" : ""}` : lane.id;
      if (pp?.splices?.length) label += `  ·  spliced ${pp.splices.map((s) => s.source + " in " + s.section).join(", ")}`;
      const vs = lane.verdictLane ? verdictCounts(extras.verdicts, lane.verdictLane) : null;
      if (vs) label += `  ·  ✓${vs.ok} ✗${vs.bad}`;
      if (lane.kind === "look" && extras.cues) label = `look  ·  ${extras.cues.sheet.planner.name} ${extras.cues.sheet.planner.version} seed ${extras.cues.sheet.planner.seed}  ·  ${extras.cues.sheet.cues.length} cues${extras.cues.warnings.length ? "  ·  " + extras.cues.warnings.length + " warning(s)" : ""}`;
      if (lane.kind === "cue") label = lane.cls!;
      if (lane.kind === "camera") label = "camera  ·  creep / cut";
      if (lane.kind === "ref" && extras.ref) label = refLabel(extras.ref, lane.cls!);
      if (lane.kind === "read" && extras.reading) label = readingLabel(extras.reading, lane.id);
      ctx.font = "11px system-ui";
      const tw = ctx.measureText(label).width + 8;
      ctx.fillRect(0, lane.y, tw, 15);
      ctx.fillStyle = lane.part ? partColor(lane.part) : lane.kind === "cue" || lane.kind === "look" || lane.kind === "camera" ? "#c9cfdb" : lane.kind === "ref" ? "#9ad1b0" : lane.kind === "read" ? "#ffd9a0" : "#9aa0ad";
      ctx.fillText(label, 4, lane.y + 11);
      if (lane.id === "cue:" + (extras.cues?.classes[0] ?? "")) drawCueLegend(ctx, lane, W);
    }
    ctx.restore();
  }

  // --- hover & cursor
  if (v.hover !== null) {
    ctx.strokeStyle = "rgba(255,255,255,0.25)"; ctx.lineWidth = 1;
    const px = Math.round(x(v.hover)) + 0.5;
    ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, H); ctx.stroke();
  }
  ctx.strokeStyle = "#ffcc55"; ctx.lineWidth = 1.5;
  const cx = x(v.cursor);
  ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, H); ctx.stroke();
  ctx.restore();
}

/** A legend for the cue lanes, right-aligned on the first class lane: colour per action type. */
function drawCueLegend(ctx: CanvasRenderingContext2D, lane: Lane, W: number) {
  const items: [string, string][] = [["intensity", "#ffcc55"], ["pulse", "#ff6b57"], ["accent", "#ff9f43"], ["texture", "#4fd1c5"], ["aim", "#7aa2ff"], ["colour strip", "#ffffff"]];
  ctx.font = "9px system-ui";
  let xx = W - 6;
  for (let i = items.length - 1; i >= 0; i--) {
    const [name, col] = items[i];
    const w = ctx.measureText(name).width;
    xx -= w;
    ctx.fillStyle = "rgba(17,19,23,0.75)"; ctx.fillRect(xx - 12, lane.y + 1, w + 14, 12);
    ctx.fillStyle = col; ctx.fillRect(xx - 10, lane.y + 4, 7, 6);
    ctx.fillStyle = "#9aa0ad"; ctx.fillText(name, xx, lane.y + 10);
    xx -= 10;
  }
}

function verdictCounts(vf: VerdictsFile | null, lane: string) {
  const entries = vf?.lanes[lane];
  if (!entries) return null;
  let ok = 0, bad = 0;
  for (const e of Object.values(entries)) { if (e.verdict === "ok") ok++; else if (e.verdict === "bad") bad++; }
  return { ok, bad };
}

export function verdictFor(vf: VerdictsFile | null, lane: string, key: string): VerdictEntry | undefined { return vf?.lanes[lane]?.[key]; }

function drawVerdicts(ctx: CanvasRenderingContext2D, map: SongMap, lane: Lane, v: ViewState, x: (t: number) => number, t1: number, vf: VerdictsFile | null) {
  const whole = verdictFor(vf, lane.verdictLane!, "*");
  for (const s of map.structure.sections) {
    if (s.end < v.t0 || s.start > t1) continue;
    const b = verdictBoxes(lane, s, x); if (!b) continue;
    if (x(s.end) - x(s.start) < 2 * BOX + 6) continue;
    const e = verdictFor(vf, lane.verdictLane!, sectionKey(s)) ?? (whole ? { ...whole, _whole: true } as VerdictEntry & { _whole?: boolean } : undefined);
    const inherited = !!(e as any)?._whole;
    drawBox(ctx, b.ok, "✓", e?.verdict === "ok", "#3fb950", inherited, !!e?.source && e?.verdict === "ok");
    drawBox(ctx, b.bad, "✗", e?.verdict === "bad", "#f85149", inherited, false);
  }
}

function drawBox(ctx: CanvasRenderingContext2D, r: Rect, glyph: string, set: boolean, color: string, inherited: boolean, withSource: boolean) {
  ctx.globalAlpha = set ? (inherited ? 0.55 : 1) : 0.35;
  ctx.fillStyle = set ? color : "rgba(255,255,255,0.08)";
  ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.strokeStyle = set ? color : "rgba(255,255,255,0.35)"; ctx.lineWidth = 1;
  ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  ctx.fillStyle = set ? "#111317" : "#c9cfdb"; ctx.font = "bold 9px system-ui";
  ctx.fillText(glyph, r.x + 2, r.y + 9);
  if (withSource) { ctx.fillStyle = "#fff"; ctx.fillRect(r.x + r.w - 3, r.y + 1, 2, 2); }
  ctx.globalAlpha = 1;
}

function barWidthPx(bars: Bar[], v: ViewState) {
  if (!bars.length) return 0;
  const med = bars[Math.floor(bars.length / 2)];
  return (med.end - med.start) * v.pxPerSec;
}

function drawRuler(ctx: CanvasRenderingContext2D, map: SongMap, lane: Lane, v: ViewState, x: (t: number) => number, t1: number, extras: Extras) {
  ctx.fillStyle = "#15181e"; ctx.fillRect(0, lane.y, v.width, lane.h);
  // time ticks
  const steps = [1, 2, 5, 10, 15, 30, 60];
  let step = 60; for (const s of steps) if (s * v.pxPerSec >= 70) { step = s; break; }
  ctx.fillStyle = "#8b919e"; ctx.font = "10px Consolas, monospace";
  for (let t = Math.floor(v.t0 / step) * step; t <= t1; t += step) {
    const px = x(t);
    ctx.fillRect(px, lane.y + 14, 1, 10);
    ctx.fillText(fmtTime(t), px + 3, lane.y + 22);
  }
  // bar numbers (shifted right where a section's verdict boxes sit)
  const bw = barWidthPx(map.grid.bars, v);
  const sectionStarts = new Set(map.structure.sections.map((s) => s.bar_start));
  if (bw > 14) {
    const every = bw > 36 ? 1 : bw > 20 ? 2 : 4;
    ctx.fillStyle = "#c9cfdb"; ctx.font = "10px Consolas, monospace";
    for (const b of map.grid.bars) {
      if (b.end < v.t0 || b.start > t1) continue;
      const dx = sectionStarts.has(b.i) ? 2 * BOX + 6 : 2;
      if (b.pickup) { ctx.fillStyle = "#7d8290"; ctx.fillText("pu", x(b.start) + dx, lane.y + 10); ctx.fillStyle = "#c9cfdb"; continue; }
      const n = b.i + (map.grid.bars[0].pickup ? 0 : 1);
      if (n % every === 0 || every === 1) ctx.fillText(String(n), x(b.start) + dx, lane.y + 10);
      if (!b.has_grid) { ctx.fillStyle = "rgba(255,80,80,0.35)"; ctx.fillRect(x(b.start), lane.y, x(b.end) - x(b.start), 3); ctx.fillStyle = "#c9cfdb"; }
    }
  }
  // raw (model) downbeats from the eval sidecar as small triangles: where Beat This! fired
  // before the meter-consistent smoothing placed the bar lines
  const raw = extras.eval?.grid?.downbeats_raw;
  if (raw && v.pxPerSec * map.grid.median_beat_s > 3) {
    ctx.fillStyle = "#ff9f43";
    for (const d of raw) {
      if (d < v.t0 || d > t1) continue;
      const px = x(d);
      ctx.beginPath(); ctx.moveTo(px - 3, lane.y + lane.h); ctx.lineTo(px + 3, lane.y + lane.h); ctx.lineTo(px, lane.y + lane.h - 5); ctx.fill();
    }
  }
  for (const s of map.grid.no_grid_spans) {
    if (s.end < v.t0 || s.start > t1) continue;
    ctx.fillStyle = "rgba(255,80,80,0.6)"; ctx.fillRect(x(s.start), lane.y, x(s.end) - x(s.start), 3);
    ctx.fillStyle = "#ff8f8f"; ctx.font = "9px system-ui";
    if (x(s.end) - x(s.start) > 50) ctx.fillText("no grid: " + s.reason, x(s.start) + 2, lane.y + 10);
  }
  // amber: a pulse is tracked but the kit is not playing (clean intros)
  for (const s of map.grid.no_kit_spans ?? []) {
    if (s.end < v.t0 || s.start > t1) continue;
    ctx.fillStyle = "rgba(255,180,60,0.7)"; ctx.fillRect(x(s.start), lane.y, x(s.end) - x(s.start), 3);
    ctx.fillStyle = "#ffcf7a"; ctx.font = "9px system-ui";
    if (x(s.end) - x(s.start) > 60) ctx.fillText("pulse, no kit", x(s.start) + 2, lane.y + 10);
  }
}

function drawStructure(ctx: CanvasRenderingContext2D, map: SongMap, lane: Lane, v: ViewState, x: (t: number) => number, t1: number) {
  for (const s of map.structure.sections) {
    if (s.end < v.t0 || s.start > t1) continue;
    const x0 = x(s.start), x1 = x(s.end);
    ctx.fillStyle = sectionColor(s.label);
    ctx.globalAlpha = 0.55; ctx.fillRect(x0, lane.y + 3, x1 - x0 - 1, lane.h - 7); ctx.globalAlpha = 1;
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1; ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.moveTo(Math.round(x0) + 0.5, lane.y + 2); ctx.lineTo(Math.round(x0) + 0.5, lane.y + lane.h - 3); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = "#fff"; ctx.font = "bold 11px system-ui";
    const label = `${s.label}${s.identity ? " " + s.identity : ""}`;
    if (x1 - x0 > ctx.measureText(label).width + 8) ctx.fillText(label, x0 + 4, lane.y + 14);
    else if (x1 - x0 > 14) ctx.fillText(s.label.slice(0, 1), x0 + 3, lane.y + 14);
  }
  // phrase ticks (SongFormer's raw segment boundaries) along the bottom edge of the lane
  for (const ph of map.structure.phrases ?? []) {
    if (ph.start < v.t0 || ph.start > t1) continue;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillRect(Math.round(x(ph.start)), lane.y + lane.h - 6, 1, 5);
  }
  if (!map.structure.sections.length) { ctx.fillStyle = "#555"; ctx.font = "11px system-ui"; ctx.fillText("(no structure layer)", 70, lane.y + 17); }
}

function drawWave(ctx: CanvasRenderingContext2D, map: SongMap, lane: Lane, v: ViewState, x: (t: number) => number, t1: number, peaks: Peaks | null) {
  const mid = lane.y + lane.h / 2, amp = lane.h / 2 - 3;
  if (peaks) {
    ctx.fillStyle = "#5b6b84";
    const bps = peaks.blocksPerSec;
    for (let px = 0; px < v.width; px++) {
      const ta = v.t0 + px / v.pxPerSec, tb = v.t0 + (px + 1) / v.pxPerSec;
      const ia = Math.max(0, Math.floor(ta * bps)), ib = Math.min(peaks.min.length - 1, Math.max(ia, Math.floor(tb * bps)));
      if (ia >= peaks.min.length) break;
      let mn = 1, mx = -1;
      for (let i = ia; i <= ib; i++) { if (peaks.min[i] < mn) mn = peaks.min[i]; if (peaks.max[i] > mx) mx = peaks.max[i]; }
      ctx.fillRect(px, mid - mx * amp, 1, Math.max(1, (mx - mn) * amp));
    }
  } else { ctx.fillStyle = "#444"; ctx.font = "11px system-ui"; ctx.fillText("decoding audio…", 60, mid); }
  // momentary loudness over the waveform
  if (map.loudness) {
    const L = map.loudness.momentary_lufs, hop = map.loudness.hop_s;
    ctx.strokeStyle = "rgba(255,204,85,0.8)"; ctx.lineWidth = 1; ctx.beginPath();
    let started = false;
    for (let i = Math.max(0, Math.floor(v.t0 / hop)); i < L.length && i * hop <= t1; i++) {
      const l = Math.max(-60, L[i]); const y = lane.y + lane.h - 2 - ((l + 60) / 60) * (lane.h - 6);
      if (!started) { ctx.moveTo(x(i * hop), y); started = true; } else ctx.lineTo(x(i * hop), y);
    }
    ctx.stroke();
  }
}

function drawHarmony(ctx: CanvasRenderingContext2D, map: SongMap, lane: Lane, v: ViewState, x: (t: number) => number, t1: number) {
  if (!map.harmony) return;
  ctx.font = "10px Consolas, monospace";
  for (const [a, b, name, score] of map.harmony.chords) {
    if (b < v.t0 || a > t1) continue;
    const x0 = x(a), x1 = x(b);
    ctx.fillStyle = `rgba(160,196,255,${0.1 + 0.3 * score})`; ctx.fillRect(x0, lane.y + 2, x1 - x0 - 1, lane.h - 5);
    if (x1 - x0 > 20) { ctx.fillStyle = "#cfe0ff"; ctx.fillText(name, x0 + 2, lane.y + 13); }
  }
  ctx.fillStyle = "#7d8290"; ctx.fillText(`key ${map.harmony.key.tonic} ${map.harmony.key.mode} (prior)`, v.width - 150, lane.y + 13);
}

function trajText(ctx: CanvasRenderingContext2D, map: SongMap, part: string, lane: Lane, v: ViewState, x: (t: number) => number, t1: number) {
  const bw = barWidthPx(map.grid.bars, v);
  if (bw < 34) return;
  ctx.font = "9px Consolas, monospace";
  for (const tb of map.trajectory) {
    if (tb.end < v.t0 || tb.start > t1) continue;
    const p = tb.parts[part]; if (!p || p.n === 0) continue;
    const sub = p.subdivision === "quarter" ? "¼" : p.subdivision === "8th" ? "⅛" : p.subdivision === "16th" ? "1/16" : p.subdivision === "8th-triplet" ? "⅛³" : p.subdivision === "16th-triplet" ? "1/16³" : p.subdivision === "sparse" ? "·" : "~";
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    // leave the bottom-left corner of a section to the verdict boxes
    ctx.fillText(bw > 60 ? `${sub} ${p.density.toFixed(1)}/b` : sub, x(tb.start) + 3, lane.y + lane.h - 16);
  }
}

function envelopeLine(ctx: CanvasRenderingContext2D, map: SongMap, part: string, lane: Lane, v: ViewState, x: (t: number) => number, t1: number) {
  const env = map.envelopes?.db[part]; if (!env) return;
  const hop = map.envelopes!.hop_s;
  ctx.strokeStyle = "rgba(255,255,255,0.18)"; ctx.lineWidth = 1; ctx.beginPath();
  let started = false;
  for (let i = Math.max(0, Math.floor(v.t0 / hop)); i < env.length && i * hop <= t1; i++) {
    const l = Math.max(-60, Math.min(0, env[i])); const y = lane.y + lane.h - 2 - ((l + 60) / 60) * (lane.h - 16);
    if (!started) { ctx.moveTo(x(i * hop), y); started = true; } else ctx.lineTo(x(i * hop), y);
  }
  ctx.stroke();
}

function drawPerc(ctx: CanvasRenderingContext2D, map: SongMap, part: Part, lane: Lane, v: ViewState, x: (t: number) => number, t1: number) {
  envelopeLine(ctx, map, lane.part!, lane, v, x, t1);
  const col = partColor(lane.part!);
  ctx.fillStyle = col;
  const base = lane.y + lane.h - 3, hmax = lane.h - 18;
  const w = v.pxPerSec > 60 ? 2 : 1;
  const ring = part.ring_s;
  (part.events ?? []).forEach(([t, vel], k) => {
    if (t < v.t0 - 6 || t > t1) return;
    const h = Math.max(3, hmax * Math.min(1, vel));
    ctx.globalAlpha = 0.45 + 0.55 * Math.min(1, vel);
    ctx.fillRect(Math.round(x(t)), base - h, w, h);
    // the sub lane (schema 1.1): each onset's ring as a tail at its height, how long it stays within 20 dB of its peak
    if (ring && ring[k] > 0) { ctx.globalAlpha = 0.35; ctx.fillRect(Math.round(x(t)), base - h, Math.max(1, x(t + ring[k]) - x(t)), 2); }
  });
  ctx.globalAlpha = 1;
  trajText(ctx, map, lane.part!, lane, v, x, t1);
}

function drawPitched(ctx: CanvasRenderingContext2D, map: SongMap, part: Part, lane: Lane, v: ViewState, x: (t: number) => number, t1: number) {
  envelopeLine(ctx, map, lane.part!, lane, v, x, t1);
  const notes = (part.notes ?? []) as number[][];
  let lo = 127, hi = 0;
  for (const n of notes) { if (n[2] < lo) lo = n[2]; if (n[2] > hi) hi = n[2]; }
  if (hi < lo) { lo = 36; hi = 84; }
  lo -= 1; hi += 1;
  const top = lane.y + 16, bottom = lane.y + lane.h - 3;
  const yOf = (p: number) => bottom - ((p - lo) / (hi - lo)) * (bottom - top);
  const nh = Math.max(2, Math.min(6, (bottom - top) / (hi - lo)));
  const col = partColor(lane.part!);
  for (const n of notes) {
    const [on, off, pitch, extra] = n;
    if (off < v.t0) continue; if (on > t1) break;
    const x0 = x(on), x1 = Math.max(x0 + 2, x(off));
    // the map's notes carry a velocity; eval alternates from MuScriptor carry an instrument index instead
    const vel = typeof extra === "number" && extra <= 1 ? extra : 0.9;
    ctx.fillStyle = col; ctx.globalAlpha = 0.3 + 0.5 * vel;
    // body with a 1 px gap before the next note, so abutting repeated notes stay countable
    ctx.fillRect(x0, yOf(pitch) - nh / 2, Math.max(1, x1 - x0 - 1), nh);
    // onset marker: brighter, taller tick at the note start
    ctx.globalAlpha = 1;
    ctx.fillRect(Math.round(x0), yOf(pitch) - nh / 2 - 1, v.pxPerSec > 40 ? 2 : 1, nh + 2);
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#6a7080"; ctx.font = "9px Consolas, monospace";
  ctx.fillText(String(hi - 1), v.width - 22, top + 8); ctx.fillText(String(lo + 1), v.width - 22, bottom - 1);
  trajText(ctx, map, lane.part!, lane, v, x, t1);
}

function drawTraj(ctx: CanvasRenderingContext2D, map: SongMap, lane: Lane, v: ViewState, x: (t: number) => number, t1: number) {
  const T = map.trajectory; if (!T.length) return;
  const maxD = Math.max(1, ...T.map((b) => b.drum_density));
  const base = lane.y + lane.h - 3, h = lane.h - 18;
  for (const b of T) {
    if (b.end < v.t0 || b.start > t1) continue;
    const x0 = x(b.start), x1 = x(b.end);
    const dh = (b.drum_density / maxD) * h;
    ctx.fillStyle = "rgba(255,107,87,0.45)"; ctx.fillRect(x0, base - dh, Math.max(1, x1 - x0 - 1), dh);
    if (b.loudness_lufs !== undefined) {
      const ly = base - ((Math.max(-50, b.loudness_lufs) + 50) / 50) * h;
      ctx.fillStyle = "#ffcc55"; ctx.fillRect(x0, ly - 1, Math.max(1, x1 - x0 - 1), 2);
    }
    if (b.novelty !== undefined) {
      const ny = base - Math.min(1, b.novelty * 4) * h;
      ctx.fillStyle = "rgba(160,196,255,0.9)"; ctx.fillRect(x0 + (x1 - x0) / 2 - 1, ny - 1, 2, 2);
    }
  }
  ctx.fillStyle = "#7d8290"; ctx.font = "9px system-ui";
  ctx.fillText("red: drum events/beat · yellow: bar LUFS · blue: MuQ novelty", 70, lane.y + 11);
}

const MOMENT_GLYPH: Record<string, string> = { entrance: "▲", dropout: "▽", density_up: "⇈", density_down: "⇊", gear_up: "⏩", gear_down: "⏪", stop: "■" };

function drawMoments(ctx: CanvasRenderingContext2D, map: SongMap, lane: Lane, v: ViewState, x: (t: number) => number, t1: number) {
  ctx.font = "10px system-ui";
  let lastX = -1e9, row = 0;
  for (const m of map.moments) {
    if (m.time < v.t0 || m.time > t1) continue;
    const px = x(m.time);
    row = px - lastX < 60 ? (row + 1) % 2 : 0; lastX = px;
    const col = m.part ? partColor(m.part) : "#fff";
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.4 + 0.6 * (m.confidence ?? 1);   // faint = low confidence
    ctx.fillRect(Math.round(px), lane.y + 2, 1, lane.h - 4);
    const txt = `${MOMENT_GLYPH[m.type] ?? "•"}${m.part ? m.part.slice(0, 2) : ""}`;
    ctx.fillText(txt, px + 2, lane.y + 10 + row * 11);
    ctx.globalAlpha = 1;
  }
}
