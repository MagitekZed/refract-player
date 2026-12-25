// The song reading (planner/src/reading) drawn as lanes under the map's own structure, so the owner can check it by
// eye on any analysed track: the reading's sections (function, letter, return), the grid's trust, what plays per bar
// (the kit, the voice, the lead, the level) and the level moments with the signature candidate. The viewer reads the
// song live from the map; nothing is written to disk.
import { readSong, type Reading, type ReadSection, type BarReading } from "../../planner/src/reading/index.ts";
import type { ReadableMap } from "../../planner/src/reading/types.ts";
import type { SongMap } from "./types";

export type { Reading };

export interface ReadingData { reading: Reading; ms: number }

export function prepareReading(map: SongMap): ReadingData {
  const t0 = performance.now();
  const reading = readSong(map as unknown as ReadableMap);
  return { reading, ms: performance.now() - t0 };
}

export const READING_LANES: { id: string; h: number }[] = [
  { id: "read:sections", h: 40 },
  { id: "read:trust", h: 18 },
  { id: "read:bars", h: 58 },
  { id: "read:levels", h: 24 },
];

export const FN_COLORS: Record<string, string> = {
  intro: "#4a6fa5", verse: "#4f8f6b", chorus: "#c2663a", bridge: "#8a5aa5", build: "#d6a43a", hole: "#e8e8e8", drop: "#e0384a",
  breakdown: "#5a5aa5", break: "#8a8a9a", instrumental: "#3a9a8a", outro: "#6b6b8a",
};
const TRUST_COLORS: Record<string, string> = { beatless: "#ff5050", wobble: "#ff9f43", double: "#ff6bd6", meter: "#ffd166", splice: "#ffffff" };

type X = (t: number) => number;

export function readingLabel(d: ReadingData, id: string): string {
  const r = d.reading;
  switch (id) {
    case "read:sections": return `reading  ·  ${r.energy.class} (${r.energy.score})  ·  ${r.sections.length} sections  ·  drops ${r.drops.join(" ") || "-"}  ·  ${r.version}`;
    case "read:trust": return r.untrusted.length ? `grid trust  ·  ${r.untrusted.map((u) => `${u.bars[0] + 1}-${u.bars[1] + 1} ${u.reason}`).join(", ")}` : "grid trust  ·  steady";
    case "read:bars": return `per bar  ·  kit / voice${r.voice.lane ? "" : " (none)"} / lead ${r.lead.lane ?? "-"} (bright: it leads) / level`;
    case "read:levels": return `level rules${r.signature ? `  ·  signature candidate: ${r.signature.hits.length} hits` : ""}`;
  }
  return id;
}

export function drawReadingLane(ctx: CanvasRenderingContext2D, d: ReadingData, id: string, y: number, h: number, v: { t0: number }, x: X, t1: number) {
  const r = d.reading;
  ctx.fillStyle = "#14171d"; ctx.fillRect(0, y, ctx.canvas.width, h);
  if (id === "read:sections") drawSections(ctx, r, y, h, v, x, t1);
  else if (id === "read:trust") {
    for (const u of r.untrusted) {
      if (u.end < v.t0 || u.start > t1) continue;
      ctx.fillStyle = TRUST_COLORS[u.reason] ?? "#ff9f43";
      ctx.globalAlpha = 0.55; ctx.fillRect(x(u.start), y + 3, Math.max(2, x(u.end) - x(u.start)), h - 6); ctx.globalAlpha = 1;
    }
  } else if (id === "read:bars") drawBars(ctx, r.bars, y, h, v, x, t1);
  else if (id === "read:levels") drawLevels(ctx, r, y, h, v, x, t1);
}

function drawSections(ctx: CanvasRenderingContext2D, r: Reading, y: number, h: number, v: { t0: number }, x: X, t1: number) {
  for (const s of r.sections) {
    if (s.end < v.t0 || s.start > t1) continue;
    const x0 = x(s.start), x1 = x(s.end);
    ctx.fillStyle = FN_COLORS[s.fn] ?? "#555";
    ctx.globalAlpha = s.fn === "hole" ? 0.35 : 0.75;
    ctx.fillRect(x0, y + 15, Math.max(1, x1 - x0 - 1), h - 17);
    ctx.globalAlpha = 1;
    if (x1 - x0 > 30) {
      ctx.fillStyle = s.fn === "hole" ? "#111" : "#fff";
      ctx.font = "10px system-ui";
      const label = `${s.fn} ${s.music}${s.ret ? "+" + s.ret : ""}`;
      ctx.save(); ctx.beginPath(); ctx.rect(x0, y + 15, x1 - x0 - 2, h - 17); ctx.clip();
      ctx.fillText(label, x0 + 3, y + h - 6);
      ctx.restore();
    }
  }
  // phrase ticks: the major (eight-bar) ones taller
  ctx.strokeStyle = "rgba(255,255,255,0.55)"; ctx.lineWidth = 1;
  for (const p of r.phrases) {
    if (p.start < v.t0 || p.start > t1) continue;
    const px = Math.round(x(p.start)) + 0.5;
    ctx.beginPath(); ctx.moveTo(px, y + h - (p.major ? 19 : 9)); ctx.lineTo(px, y + h - 2); ctx.stroke();
  }
}

function drawBars(ctx: CanvasRenderingContext2D, bars: BarReading[], y: number, h: number, v: { t0: number }, x: X, t1: number) {
  const row = (h - 4) / 4;
  for (const b of bars) {
    if (b.end < v.t0 || b.start > t1) continue;
    const x0 = x(b.start), w = Math.max(1, x(b.end) - x0 - 1);
    // the kit: full when the kick plays, half when only the snare or the hats do; a roll in red
    if (b.kit) { ctx.fillStyle = b.roll >= 2 ? "#ff5a5a" : b.kick ? "#ff8a6b" : "#a8604f"; ctx.fillRect(x0, y + 2, w, row - 1); }
    // the voice: sings pink, the gap dark with a frame
    if (b.voice === "sings") { ctx.fillStyle = "#ff8fab"; ctx.fillRect(x0, y + 2 + row, w, row - 1); }
    else if (b.voice === "gap") { ctx.strokeStyle = "#ff8fab"; ctx.globalAlpha = 0.6; ctx.strokeRect(x0 + 0.5, y + 2.5 + row, w - 1, row - 2); ctx.globalAlpha = 1; }
    // the lead: alone bright, under dim; it leads: full colour, it only repeats: a thin bar
    if (b.lead !== "out") {
      ctx.fillStyle = b.lead === "alone" ? "#ffd166" : "#b38f3a";
      const hh = b.leads ? row - 1 : Math.max(2, (row - 1) / 3);
      ctx.fillRect(x0, y + 2 + 2 * row + (row - 1 - hh), w, hh);
    }
    // the level within the song's range, and a white tick where it is not to be trusted
    ctx.fillStyle = "#8ecae6";
    const lh = Math.max(1, b.level * (row - 1));
    ctx.fillRect(x0, y + 2 + 4 * row - 1 - lh, w, lh);
    if (!b.trusted) { ctx.fillStyle = "#ff9f43"; ctx.fillRect(x0, y + h - 2, w, 2); }
  }
}

const LEVEL_GLYPH: Record<string, [string, string]> = {
  surge: ["▲", "#ff5a5a"], fall: ["▼", "#6bb3ff"], silence: ["■", "#cfcfcf"], up: ["↑", "#ff9f43"], down: ["↓", "#8ecae6"],
  enter: ["›", "#7fd48a"], leave: ["‹", "#c97f7f"],
};

function drawLevels(ctx: CanvasRenderingContext2D, r: Reading, y: number, h: number, v: { t0: number }, x: X, t1: number) {
  ctx.font = "11px system-ui";
  for (const m of r.levels) {
    if (m.time < v.t0 || m.time > t1) continue;
    const [g, c] = LEVEL_GLYPH[m.type] ?? ["·", "#aaa"];
    ctx.fillStyle = c;
    const lane = m.lane ? m.lane[0].toUpperCase() : "";
    ctx.fillText(g + lane, x(m.time) - 3, y + h - 6);
  }
  if (r.signature) {
    ctx.fillStyle = "#e0b0ff";
    for (const s of r.signature.hits) { if (s.time < v.t0 || s.time > t1) continue; ctx.fillText("◆", x(s.time) - 4, y + 11); }
  }
}

/** The info panel's reading table for the bar under the playhead. */
export function readingTable(d: ReadingData, bar: number, esc: (s: string) => string): string {
  const r = d.reading;
  const b = r.bars.find((x) => x.i === bar);
  const s: ReadSection | undefined = r.sections.find((x) => bar >= x.bars[0] && bar <= x.bars[1]);
  if (!b) return "";
  const row = (k: string, val: string) => `<tr><td class="k">${k}</td><td>${val}</td></tr>`;
  let html = `<h3>reading <span class="dim">(${esc(r.version)}, ${d.ms.toFixed(0)} ms)</span></h3><table>`;
  html += row("song", `${esc(r.energy.class)} <span class="dim">${esc(r.energy.why)}</span>`);
  html += row("lead", `${esc(r.lead.lane ?? "-")} <span class="dim">${esc(r.lead.ranked.map((x) => `${x.lane} ${x.score}`).join(", "))}</span>`);
  if (s) html += row("section", `<b style="color:${FN_COLORS[s.fn]}">${s.fn}</b> ${esc(s.music)}${s.ret ? ` (return ${s.ret})` : ""}, bars ${s.bars[0] + 1}-${s.bars[1] + 1}, ${s.lufs} LUFS <span class="dim">(map: ${esc(s.hint)}; ${esc(s.why)})</span>`);
  html += row("bar", `kit ${b.kit ? (b.kick ? "kick" : "no kick") + (b.snare ? " + snare" : "") + (b.hats ? " + hats" : "") : "out"}${b.roll >= 1.5 ? `, a roll (${b.roll}/beat)` : ""}`);
  html += row("voice", b.voice === "none" ? "none in this song" : b.voice === "gap" ? "<span class=\"warn\">in a gap</span>" : `sings (${Math.round(b.sung * 100)} % of the bar)`);
  html += row("lead", b.lead === "out" ? "out" : `${b.lead}${b.leads ? ", <b>leads</b>" : ", only repeats"}`);
  html += row("level", `${b.lufs} LUFS (${Math.round(b.level * 100)} % of the song's range), slope ${b.slope >= 0 ? "+" : ""}${b.slope} LU/bar; density ${b.density}/beat`);
  if (!b.trusted) { const u = r.untrusted.find((x) => bar >= x.bars[0] && bar <= x.bars[1]); html += row("grid", `<span class="warn">not to be trusted${u ? ": " + u.reason : ""}</span>`); }
  const ms = r.levels.filter((m) => m.bar === bar);
  if (ms.length) html += row("moments", ms.map((m) => `${m.type}${m.lane ? " " + m.lane : ""}${m.type === "surge" || m.type === "fall" ? ` ${m.value} LU` : m.type === "silence" ? ` ${m.value} s` : ""} @${m.beat}`).join(", "));
  const gaps = r.voice.gaps.filter((g) => bar >= g.bars[0] && bar <= g.bars[1]);
  if (gaps.length) html += row("voice gap", gaps.map((g) => `bars ${g.bars[0] + 1}-${g.bars[1] + 1}, ${g.beats} beats`).join("; "));
  const sig = r.signature?.hits.filter((h) => h.bar === bar) ?? [];
  if (sig.length) html += row("signature", sig.map((h) => `beat ${h.beat} (ring ${h.strength})`).join(", "));
  return html + "</table>";
}
