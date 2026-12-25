// Reference lighting lanes: a Beat Saber map's lighting events on this song's clock (maps/<slug>.ref-lights.json,
// written by analysis/scripts/import_beatsaber.py), drawn as one lane per light group plus the ring and
// laser-speed controls. Reference choreography for the show language (docs/SHOW-LANGUAGE.md), not ours.

export interface RefLightsFile {
  schema_version: string;
  slug: string;
  source: { kind: string; id: string; url: string; song: string; mapper: string; difficulty: string; bpm: number; events: number; notes: number };
  alignment: { offset_s: number; method: string; notes_matched: number | null; quarters: { offset_s: number; matched: number }[] };
  groups: { id: string; name: string }[];
  events: [number, number, number][];      // t, group index, value
  controls: [number, string, number][];    // t, kind, value
}

export interface RefEvent { t: number; value: number }
export interface RefData {
  file: RefLightsFile;
  groups: { id: string; name: string; events: RefEvent[] }[];
  controls: { t: number; kind: string; value: number }[];
  beat: number;                            // seconds per beat on our grid, for the fade length
}

export const REF_LANE_H = 26, REF_CONTROL_LANE_H = 24;

export function prepareRef(file: RefLightsFile, medianBeat: number): RefData {
  const groups = file.groups.map((g) => ({ id: g.id, name: g.name, events: [] as RefEvent[] }));
  for (const [t, gi, value] of file.events) if (groups[gi]) groups[gi].events.push({ t, value });
  for (const g of groups) g.events.sort((a, b) => a.t - b.t);
  const controls = file.controls.map(([t, kind, value]) => ({ t, kind, value })).sort((a, b) => a.t - b.t);
  return { file, groups, controls, beat: medianBeat || 0.5 };
}

/** Beat Saber v2 light values: 0 off; 1-3 blue on / flash / fade; 5-7 red; 9-11 white; 4 and 8 are transitions. */
function decode(value: number): { colour: string; state: "off" | "on" | "flash" | "fade" } {
  if (value === 0) return { colour: "", state: "off" };
  const colour = value >= 9 ? "#e8e8e8" : value >= 5 ? "#ff5a5a" : "#4f8cff";
  const k = value % 4;
  return { colour, state: k === 2 ? "flash" : k === 3 ? "fade" : "on" };
}

export function refLabel(data: RefData, cls: string): string {
  const s = data.file.source;
  if (cls === "controls") return `ref  ·  rings & laser speed`;
  const g = data.groups.find((x) => x.id === cls);
  const head = data.groups[0]?.id === cls ? `  ·  BeatSaver ${s.id} by ${s.mapper}, ${s.events} events, offset ${data.file.alignment.offset_s >= 0 ? "+" : ""}${data.file.alignment.offset_s.toFixed(2)} s` : "";
  return `ref  ·  ${g?.name ?? cls}${head}`;
}

type X = (t: number) => number;

/** One light group: on = a band in the colour, flash = a full tick then the band, fade = a tick decaying to dark. */
export function drawRefLane(ctx: CanvasRenderingContext2D, data: RefData, cls: string, y: number, h: number, v: { t0: number; width: number }, x: X, t1: number) {
  if (cls === "controls") { drawControls(ctx, data, y, h, v, x, t1); return; }
  const g = data.groups.find((x) => x.id === cls);
  if (!g) return;
  // the whole lane height is the drawing; the label overlays the top-left corner
  const top = y + 3, bottom = y + h - 3, H = bottom - top;
  if (H <= 2) return;
  const ev = g.events;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i];
    const next = i + 1 < ev.length ? ev[i + 1].t : Infinity;
    if (next < v.t0 || e.t > t1) continue;
    const { colour, state } = decode(e.value);
    if (state === "off") continue;
    const x0 = Math.max(0, x(e.t)), x1 = Math.min(v.width, x(next));
    if (state === "on" || state === "flash") {
      ctx.globalAlpha = 0.35; ctx.fillStyle = colour;
      ctx.fillRect(x0, bottom - H * 0.6, Math.max(1, x1 - x0), H * 0.6);
    }
    if (state === "fade") {
      // a wedge from full to nothing over a beat (or until the next event)
      const xe = Math.min(x1, x(e.t + data.beat));
      ctx.globalAlpha = 0.5; ctx.fillStyle = colour;
      ctx.beginPath(); ctx.moveTo(x0, bottom); ctx.lineTo(x0, top); ctx.lineTo(Math.max(x0 + 1, xe), bottom); ctx.closePath(); ctx.fill();
    }
    if (state === "flash" || state === "fade") {
      ctx.globalAlpha = 1; ctx.fillStyle = colour;
      ctx.fillRect(Math.round(x(e.t)), top, 2, H);
    }
    ctx.globalAlpha = 1;
  }
}

function drawControls(ctx: CanvasRenderingContext2D, data: RefData, y: number, h: number, v: { t0: number; width: number }, x: X, t1: number) {
  const top = y + 3, bottom = y + h - 3, H = bottom - top;
  if (H <= 2) return;
  // laser speeds as step lines: left in blue, right in orange, height = value / 9
  for (const side of ["left-speed", "right-speed"] as const) {
    const pts = data.controls.filter((c) => c.kind === side);
    ctx.strokeStyle = side === "left-speed" ? "rgba(79,140,255,0.8)" : "rgba(255,159,67,0.8)"; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const c = pts[i], next = i + 1 < pts.length ? pts[i + 1].t : Infinity;
      if (next < v.t0 || c.t > t1) continue;
      const yy = bottom - H * Math.min(1, c.value / 9) + (side === "right-speed" ? 1 : 0);
      ctx.moveTo(Math.max(0, x(c.t)), yy); ctx.lineTo(Math.min(v.width, x(next)), yy);
    }
    ctx.stroke();
  }
  for (const c of data.controls) {
    if (c.t < v.t0 || c.t > t1) continue;
    const px = Math.round(x(c.t));
    if (c.kind === "ring-spin") { ctx.fillStyle = "#c8b6ff"; ctx.beginPath(); ctx.moveTo(px - 3, top); ctx.lineTo(px + 3, top); ctx.lineTo(px, top + 5); ctx.closePath(); ctx.fill(); }
    else if (c.kind === "ring-zoom") { ctx.fillStyle = "#4fd1c5"; ctx.beginPath(); ctx.moveTo(px, top + 6); ctx.lineTo(px + 3, top + 9); ctx.lineTo(px, top + 12); ctx.lineTo(px - 3, top + 9); ctx.closePath(); ctx.fill(); }
    else if (c.kind === "boost") { ctx.fillStyle = "#ffffff"; ctx.fillRect(px, top, 1, H); }
  }
}

/** The reference events inside [t0, t1), for the info panel. */
export function refEventsBetween(data: RefData, t0: number, t1: number): { t: number; what: string }[] {
  const out: { t: number; what: string }[] = [];
  for (const g of data.groups) for (const e of g.events) if (e.t >= t0 && e.t < t1) { const d = decode(e.value); out.push({ t: e.t, what: `${g.name}: ${d.state}${d.colour ? " " + (d.colour === "#4f8cff" ? "blue" : d.colour === "#ff5a5a" ? "red" : "white") : ""}` }); }
  for (const c of data.controls) if (c.t >= t0 && c.t < t1) out.push({ t: c.t, what: `${c.kind} ${c.value}` });
  return out.sort((a, b) => a.t - b.t);
}
