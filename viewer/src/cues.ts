// Cue lanes: the planner's cue sheet (maps/<slug>.cues.json) drawn over the map, one lane per fixture class,
// a look lane per section and the camera track. Colour is per action type, height is intensity.
import type { Cue, CueSheet, LookBlock } from "../../planner/src/cues.ts";
import { BeatGrid } from "../../planner/src/grid.ts";
import type { SongMap } from "./types";

export type { Cue, CueSheet, LookBlock };

/** A cue placed on the timeline: `t` is when it fires or arrives, [t0, t1] the span it occupies. */
export interface PlacedCue { cue: Cue; t: number; t0: number; t1: number; mechanical: boolean }

export interface CueData {
  sheet: CueSheet;
  grid: BeatGrid;
  classes: string[];                               // lanes to draw, in the sheet's order
  byClass: Map<string, PlacedCue[]>;               // every placed cue that addresses the class
  camera: PlacedCue[];
  looks: { look: LookBlock; t0: number; t1: number }[];
  warnings: string[];
}

export const ACTION_COLORS: Record<string, string> = {
  intensity: "#ffcc55", colour: "#ffffff", pulse: "#ff6b57", accent: "#ff9f43", texture: "#4fd1c5",
  aim: "#7aa2ff", laser: "#7aa2ff", wall: "#c8b6ff", haze: "#9aa0ad", camera: "#e0e0e0",
};
const CUE_LANE_H = 30, LOOK_LANE_H = 22, CAMERA_LANE_H = 18;
export const CUE_LANE_HEIGHTS = { look: LOOK_LANE_H, cue: CUE_LANE_H, camera: CAMERA_LANE_H };

const MECHANICAL = new Set(["aim", "laser"]);
const isMech = (c: Cue) => MECHANICAL.has(c.action) || (c.action === "camera" && c.params.move === "creep");

/** Resolve every cue of the sheet onto the map's clock. Cues on bars the map does not grid are dropped (and counted). */
export function prepareCues(map: SongMap, sheet: CueSheet): CueData {
  const grid = new BeatGrid(map.grid.bars);
  const warnings = [...(sheet.warnings ?? [])];
  let dropped = 0;
  const place = (c: Cue): PlacedCue | null => {
    if (!grid.has(c.bar)) { dropped++; return null; }
    const coord = grid.coord(c.bar, c.beat);
    const t = grid.timeOfCoord(coord);
    const d = c.duration_beats ?? 0;
    const mechanical = isMech(c);
    return mechanical ? { cue: c, t, t0: grid.timeOfCoord(coord - d), t1: t, mechanical } : { cue: c, t, t0: t, t1: grid.timeOfCoord(coord + d), mechanical };
  };
  const byClass = new Map<string, PlacedCue[]>();
  const classes = [...(sheet.fixture_classes ?? [])];
  for (const c of sheet.cues) {
    const p = place(c);
    if (!p) continue;
    for (const f of c.fixtures) {
      if (!byClass.has(f)) { byClass.set(f, []); if (!classes.includes(f)) classes.push(f); }
      byClass.get(f)!.push(p);
    }
  }
  for (const list of byClass.values()) list.sort((a, b) => a.t - b.t);
  const camera = (sheet.camera ?? []).map(place).filter((p): p is PlacedCue => !!p).sort((a, b) => a.t - b.t);
  const looks = (sheet.looks ?? []).filter((l) => grid.has(l.bar_start)).map((look) => ({
    look, t0: grid.bar(look.bar_start).start, t1: grid.has(look.bar_end) ? grid.bar(look.bar_end).end : grid.bar(look.bar_start).end,
  }));
  if (dropped) warnings.push(`${dropped} cue(s) sit on bars this map does not grid`);
  // lanes: every class something addresses; haze is a show parameter (shown on the look lane), not a lane
  return { sheet, grid, classes: classes.filter((c) => byClass.has(c) && c !== "haze"), byClass, camera, looks, warnings };
}

/** The level a class is lit at, at time t (its last intensity cue), and whether a colour is set. */
function levelAt(list: PlacedCue[], t: number): number {
  let v = 0;
  for (const p of list) { if (p.t > t) break; if (p.cue.action === "intensity") v = Number(p.cue.params.value ?? 1); }
  return v;
}

type X = (t: number) => number;

export function drawLookLane(ctx: CanvasRenderingContext2D, data: CueData, y: number, h: number, v: { t0: number; width: number }, x: X, t1: number) {
  for (const { look, t0, t1: te } of data.looks) {
    if (te < v.t0 || t0 > t1) continue;
    const x0 = x(t0), x1 = x(te);
    ctx.fillStyle = look.still ? "rgba(120,130,150,0.18)" : "rgba(255,204,85,0.10)";
    ctx.fillRect(x0, y + 2, x1 - x0 - 1, h - 5);
    // the palette as three swatches on the left edge, their height the section's weight
    const sw = 6, pad = 2;
    const cols = [look.palette.primary, look.palette.secondary, look.palette.accent];
    const sh = Math.max(4, Math.round((h - 8) * (0.35 + 0.65 * look.weight)));
    cols.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(x0 + pad + i * (sw + 1), y + h - 3 - sh, sw, sh); });
    ctx.fillStyle = "#d8dbe2"; ctx.font = "10px system-ui";
    const txt = `${look.family} v${look.variant} · ${look.elements.length} el · w ${look.weight.toFixed(2)}${look.still ? " · still" : look.slow ? " · slow" : ""} · haze ${look.haze} · cam ${look.camera}`;
    const short = `${look.family} v${look.variant}`;
    const tx = x0 + pad + 3 * (sw + 1) + 3;
    if (x1 - tx > ctx.measureText(txt).width + 4) ctx.fillText(txt, tx, y + 14);
    else if (x1 - tx > ctx.measureText(short).width + 4) ctx.fillText(short, tx, y + 14);
    ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(Math.round(x0) + 0.5, y + 2); ctx.lineTo(Math.round(x0) + 0.5, y + h - 3); ctx.stroke();
  }
}

export function drawCameraLane(ctx: CanvasRenderingContext2D, data: CueData, y: number, h: number, v: { t0: number }, x: X, t1: number) {
  ctx.font = "9px system-ui";
  for (const p of data.camera) {
    if (p.t1 < v.t0 || p.t0 > t1) continue;
    const move = String(p.cue.params.move);
    if (move === "cut") {
      ctx.fillStyle = ACTION_COLORS.camera;
      ctx.fillRect(Math.round(x(p.t)), y + 3, 2, h - 6);
      ctx.fillText(`cut ${p.cue.params.preset ?? ""}`, x(p.t) + 4, y + 11);
    } else {
      // a creep: a ramp from where it starts to where it lands
      ctx.strokeStyle = "rgba(224,224,224,0.6)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x(p.t0), y + h - 4); ctx.lineTo(x(p.t1), y + 5); ctx.stroke();
      ctx.fillStyle = "#9aa0ad";
      if (x(p.t1) - x(p.t0) > 60) ctx.fillText("creep", x(p.t0) + 3, y + h - 6);
    }
  }
}

/** One fixture class: intensity as a band, colour as a strip, pumps / accents / textures / aims in their own colours. */
export function drawCueLane(ctx: CanvasRenderingContext2D, data: CueData, cls: string, y: number, h: number, v: { t0: number; width: number; pxPerSec: number }, x: X, t1: number) {
  const list = data.byClass.get(cls) ?? [];
  const top = y + 15, bottom = y + h - 4, H = bottom - top;
  if (H <= 2) return;
  // intensity: a band whose height is the lit level, segment by segment
  let lvl = 0, from = -Infinity, col: string | null = null, colFrom = -Infinity;
  const segs: { t0: number; t1: number; v: number }[] = [];
  const cols: { t0: number; t1: number; hex: string }[] = [];
  for (const p of list) {
    if (p.cue.action === "intensity") { segs.push({ t0: from, t1: p.t, v: lvl }); lvl = Number(p.cue.params.value ?? 1); from = p.t; }
    if (p.cue.action === "colour" && typeof p.cue.params.hex === "string") { if (col) cols.push({ t0: colFrom, t1: p.t, hex: col }); col = p.cue.params.hex; colFrom = p.t; }
  }
  segs.push({ t0: from, t1: Infinity, v: lvl });
  if (col) cols.push({ t0: colFrom, t1: Infinity, hex: col });
  for (const s of segs) {
    if (s.v <= 0 || s.t1 < v.t0 || s.t0 > t1) continue;
    const x0 = Math.max(0, x(s.t0)), x1 = Math.min(v.width, x(s.t1));
    const hh = Math.max(1, H * Math.min(1, s.v));
    ctx.fillStyle = "rgba(255,204,85,0.22)";
    ctx.fillRect(x0, bottom - hh, x1 - x0, hh);
  }
  // the colour strip: full where the class is lit, faint where it is dark (the colour it will come up in)
  for (const c of cols) {
    if (c.t1 < v.t0 || c.t0 > t1) continue;
    for (const s of segs) {
      const a = Math.max(c.t0, s.t0, v.t0), b = Math.min(c.t1, s.t1, t1);
      if (b <= a) continue;
      ctx.globalAlpha = s.v > 0 ? 1 : 0.3;
      ctx.fillStyle = c.hex;
      ctx.fillRect(Math.max(0, x(a)), bottom, Math.min(v.width, x(b)) - Math.max(0, x(a)), 3);
    }
    ctx.globalAlpha = 1;
  }
  const pxPerBeat = v.pxPerSec * (data.grid.times.length > 1 ? (data.grid.times[1] - data.grid.times[0]) : 0.5);
  for (const p of list) {
    if (p.t1 < v.t0 || p.t0 > t1) continue;
    const c = p.cue;
    const lit = levelAt(list, p.t) > 0;
    const alpha = lit ? 1 : 0.3;      // a pump on a dark class is nothing: drawn faint
    switch (c.action) {
      case "pulse": {
        const fan = c.params.channel === "fan";
        const depth = Number(c.params.depth ?? 0.5);
        const sub = Number(c.params.subdivision ?? 1);
        const x0 = Math.max(0, x(p.t0)), x1 = Math.min(v.width, x(p.t1));
        const hh = fan ? 4 : Math.max(2, H * 0.55 * Math.min(1, depth / 0.6));
        const yb = fan ? top + 5 : bottom - 3;
        ctx.globalAlpha = alpha * (fan ? 0.9 : 0.35);
        ctx.fillStyle = fan ? ACTION_COLORS.aim : ACTION_COLORS.pulse;
        ctx.fillRect(x0, yb - hh, x1 - x0, hh);
        // one tick per hit once a beat is wide enough to show them
        if (!fan && pxPerBeat / sub >= 4) {
          ctx.globalAlpha = alpha * 0.9;
          const c0 = data.grid.coordOfTime(Math.max(p.t0, v.t0)), c1 = data.grid.coordOfTime(Math.min(p.t1, t1));
          for (let k = Math.ceil(c0 * sub); k <= c1 * sub; k++) {
            const tk = data.grid.timeOfCoord(k / sub);
            if (tk < p.t0 || tk >= p.t1) continue;
            ctx.fillRect(Math.round(x(tk)), yb - hh, 1, hh);
          }
        }
        ctx.globalAlpha = 1;
        break;
      }
      case "accent": {
        const gain = Number(c.params.gain ?? 0.4);
        const hh = Math.max(3, H * (0.4 + gain));
        ctx.globalAlpha = alpha;
        ctx.fillStyle = ACTION_COLORS.accent;
        ctx.fillRect(Math.round(x(p.t)), bottom - Math.min(H, hh), 2, Math.min(H, hh));
        ctx.globalAlpha = 1;
        break;
      }
      case "texture": {
        const rate = Number(c.params.rate ?? 1);
        const x0 = Math.max(0, x(p.t0)), x1 = Math.min(v.width, x(p.t1));
        ctx.globalAlpha = alpha * 0.8;
        ctx.strokeStyle = ACTION_COLORS.texture; ctx.lineWidth = 1;
        ctx.setLineDash([Math.max(2, pxPerBeat / rate / 2), Math.max(2, pxPerBeat / rate / 2)]);
        ctx.beginPath(); ctx.moveTo(x0, top + 9.5); ctx.lineTo(x1, top + 9.5); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        break;
      }
      case "aim": case "laser": {
        // mechanical: a lead-in from where the move starts to the beat it lands on, a diamond at the arrival
        const xa = x(p.t), xs = x(p.t0);
        ctx.strokeStyle = ACTION_COLORS.aim; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(xs, top + 4); ctx.lineTo(xa, top + 4); ctx.stroke();
        ctx.fillStyle = c.params.preset === true ? "rgba(122,162,255,0.5)" : ACTION_COLORS.aim;
        ctx.beginPath(); ctx.moveTo(xa, top); ctx.lineTo(xa + 4, top + 4); ctx.lineTo(xa, top + 8); ctx.lineTo(xa - 4, top + 4); ctx.closePath(); ctx.fill();
        if (pxPerBeat > 6 && typeof c.params.pose === "string") { ctx.fillStyle = "#c9cfdb"; ctx.font = "9px system-ui"; ctx.fillText(c.params.pose, xa + 6, top + 8); }
        break;
      }
      case "intensity": {
        const val = Number(c.params.value ?? 1);
        ctx.fillStyle = ACTION_COLORS.intensity;
        ctx.fillRect(Math.round(x(p.t)), bottom - H * Math.min(1, val) - 1, 1, H * Math.min(1, val) + 1);
        break;
      }
      case "wall": {
        const i = Number(c.params.intensity ?? 0);
        const x0 = x(p.t);
        ctx.fillStyle = typeof c.params.hex === "string" ? c.params.hex : ACTION_COLORS.wall;
        ctx.fillRect(Math.round(x0), bottom - Math.max(2, H * i / 0.3), 3, Math.max(2, H * i / 0.3));
        break;
      }
      default: break;
    }
  }
}

/** The cues of one bar, for the info panel. */
export function cuesInBar(data: CueData, bar: number): Cue[] {
  const out: Cue[] = [];
  const seen = new Set<Cue>();
  for (const list of data.byClass.values()) for (const p of list) if (p.cue.bar === bar && !seen.has(p.cue)) { seen.add(p.cue); out.push(p.cue); }
  for (const p of data.camera) if (p.cue.bar === bar && !seen.has(p.cue)) { seen.add(p.cue); out.push(p.cue); }
  return out.sort((a, b) => a.beat - b.beat);
}
