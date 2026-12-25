// How do the lasers that play a part (the keys mask, the stabs) look to the eye? For every laser pair whose mask plays
// a pitched lane, sampled at 100 Hz: each time a beam comes up (a flash), which projector it is on, how far that is
// from the projector of the flash before in its own row, and how long the beam stays up.
//   npx tsx scripts/stabs.ts one --no-line            the show without the fast line (Song.line): as before 2026-11-12
//   npx tsx scripts/stabs.ts one --no-figures         ... with the line and without the figures (Song.figures)
//   npx tsx scripts/stabs.ts one --no-picking         ... a picked guitar's stacks played whole (the motion pass's `picking`)
//   npx tsx scripts/stabs.ts one --leads              ... and the bars a part is drawn in: in a solo, where the lead leads, elsewhere
//   npx tsx scripts/stabs.ts one sk8er-boi            eval tracks by slug
//   npx tsx scripts/stabs.ts path/to/map.json         any map file
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadScene } from "../src/scene-loader";
import { buildShow, gridFromMap, regrid, evalPair, blankState, type CueSheet, type Show } from "../src/cues";
import { generateShow } from "../../planner/src/rules/index.ts";
import { readSong } from "../../planner/src/reading/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const rig = path.resolve(here, "..");
const repo = path.resolve(rig, "..");
loadScene(JSON.parse(fs.readFileSync(path.join(rig, "scenes", "house.json"), "utf-8")), "house");

const args = process.argv.slice(2);
const seedAt = args.indexOf("--seed");
const seed = seedAt >= 0 ? Number(args[seedAt + 1]) : undefined;
const verbose = args.includes("--bars");
// (the voice's keys are another matter, often under a strobe or a pulse of their own: left out unless --voice)
const withVoice = args.includes("--voice");
const names = args.filter((a, k) => !a.startsWith("--") && !(seedAt >= 0 && k === seedAt + 1));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const med = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const f = (x: number, d = 1, w = 6) => x.toFixed(d).padStart(w);
// (a beam is up over TH and down under DOWN: a beam fading under a pulse does not count as flashes)
const DT = 0.01, TH = 0.15, DOWN = 0.05;

interface BarRow { i: number; secs: number; flashes: number; hops: number; hopM: number[]; litMs: number[]; emitters: Set<string>; conc: number[]; mode: string; cluster: string; lane: string; notes: number; span: number }
const total: { rate: number; secs: number; hopShare: number; hopFrac: number; lit: number }[] = [];
// (where the part is drawn note by note, against where the reading says it leads: `--leads`)
const drawnAll = { bars: 0, drawn: 0, solo: 0, leads: 0, elsewhere: 0 };

for (const name of names) {
  const file = fs.existsSync(name) ? name : path.join(repo, "maps", name + ".json");
  const map = JSON.parse(fs.readFileSync(file, "utf-8"));
  const reading = readSong(map);
  const gen = generateShow(map, { seed, line: !args.includes("--no-line"), figures: !args.includes("--no-figures"), picking: !args.includes("--no-picking") });
  const sheet = gen.sheet as unknown as CueSheet;
  const g = gridFromMap(map as never, sheet.map as string);
  const show: Show = buildShow(sheet, sheet.grid ? regrid(g, sheet.grid) : g);
  const lasers = [...show.pairs].map(([, ch]) => ch).filter((ch) => ch.pair.cls === "laser");
  const st = blankState();
  const up = new Map<string, number>();          // beam key -> the time it came up
  // (the projectors of the flash before, row by row: two rows playing the same note are not a hop, and neither are
  // the projectors of one row coming up together, a unison)
  const lastOn = new Map<string, { set: string; x: number }>();
  const rows: BarRow[] = [];
  for (const b of reading.bars) {
    const row: BarRow = { i: b.i, secs: 0, flashes: 0, hops: 0, hopM: [], litMs: [], emitters: new Set(), conc: [], mode: "", cluster: "", lane: "", notes: 0, span: 0 };
    for (let t = b.start; t < b.end; t += DT) {
      let playing = false; const litNow = new Set<string>();
      const came = new Map<string, { ids: string[]; xs: number[] }>();
      for (const ch of lasers) {
        const lp = ch.laserPattern.active(t);
        const m = lp?.mask;
        const lane = m ? (m.pattern === "keys" ? m.lane : m.pattern === "chase" && m.follow && show.notes[m.follow]?.length ? m.follow : "") : "";
        if (!m || !lane) continue;
        if (!withVoice && reading.voice.lane && lane.split("~")[0] === reading.voice.lane) continue;
        const s = evalPair(show, ch, t, st);
        const nb = Math.max(1, Math.round(s.beams));
        const members = ch.pair.centre ? [0] : [0, 1];
        if (s.intensity >= 0.05) { playing = true; row.mode = m.pattern === "keys" ? "pitch" : "time"; row.cluster = ch.pair.lane; row.lane = lane; row.span = Math.max(row.span, Math.abs(ch.pair.pos[0]) * 2); }
        for (const side of members) {
          const x = side === 0 ? ch.pair.pos[0] : -ch.pair.pos[0];
          const emitter = ch.pair.id + ":" + side;
          for (let k = 0; k < nb; k++) {
            const lv = s.intensity * s.side[side] * (side === 1 && s.laser.split ? s.laser.maskRight[k] : s.laser.mask[k]);
            const key = emitter + ":" + k;
            if (lv > TH) {
              litNow.add(emitter);
              if (!up.has(key)) {
                up.set(key, t); row.flashes++; row.emitters.add(emitter);
                const c = came.get(ch.pair.lane) ?? came.set(ch.pair.lane, { ids: [], xs: [] }).get(ch.pair.lane)!;
                if (!c.ids.includes(emitter)) { c.ids.push(emitter); c.xs.push(x); }
              }
            } else if (lv < DOWN && up.has(key)) { row.litMs.push((t - up.get(key)!) * 1000); up.delete(key); }
            else if (up.has(key)) litNow.add(emitter);
          }
        }
      }
      for (const [lane, c] of came) {
        const set = c.ids.slice().sort().join(","), x = mean(c.xs), was = lastOn.get(lane);
        if (was && set !== was.set) { row.hops++; row.hopM.push(Math.abs(x - was.x)); }
        lastOn.set(lane, { set, x });
      }
      if (playing) { row.secs += DT; row.conc.push(litNow.size); }
    }
    if (row.lane) { const ns = show.notes[row.lane] ?? []; row.notes = ns.filter((n) => n[0] >= b.start && n[0] < b.end).length; }
    rows.push(row);
  }
  if (args.includes("--leads")) {
    const inSolo = (i: number) => (reading.solos ?? []).some((x) => i >= x.bars[0] && i <= x.bars[1]);
    const d = { drawn: 0, solo: 0, leads: 0, elsewhere: 0 };
    for (const r of rows) { if (r.flashes < 3) continue; d.drawn++; if (inSolo(r.i)) d.solo++; else if (reading.bars[r.i]?.leads) d.leads++; else d.elsewhere++; }
    drawnAll.bars += rows.length; drawnAll.drawn += d.drawn; drawnAll.solo += d.solo; drawnAll.leads += d.leads; drawnAll.elsewhere += d.elsewhere;
    console.log("");
    console.log(map.track.title + ": a part drawn in " + d.drawn + " of " + rows.length + " bars: in a solo " + d.solo + ", where the lead leads " + d.leads + ", elsewhere " + d.elsewhere);
  }
  console.log("");
  console.log(map.track.title + "  (" + reading.energy.class + ", " + Math.round(reading.tempo) + " bpm)");
  console.log("   bar +bars fn            treatment            mode  cluster      lane     notes/s flashes/s  hops/s  hop m (of span)  lit ms  projectors/bar  at once");
  for (const p of gen.plan.placements) {
    const seg = rows.filter((r) => r.i >= p.bar && r.i < p.bar + p.bars && r.secs > 0.5 && r.flashes > 0);
    if (seg.length < 1) continue;
    const secs = seg.reduce((a, r) => a + r.secs, 0);
    const flashes = seg.reduce((a, r) => a + r.flashes, 0), hops = seg.reduce((a, r) => a + r.hops, 0), notes = seg.reduce((a, r) => a + r.notes, 0);
    const hopM = seg.flatMap((r) => r.hopM), lit = seg.flatMap((r) => r.litMs), span = Math.max(...seg.map((r) => r.span));
    const modes = [...new Set(seg.map((r) => r.mode))].join("+"), clusters = [...new Set(seg.map((r) => r.cluster))].join("+"), lanes = [...new Set(seg.map((r) => r.lane))].join("+");
    console.log(String(p.bar).padStart(6) + " +" + String(seg.length).padEnd(4) + p.fn.padEnd(14) + p.treatment.padEnd(21) + modes.padEnd(6) + clusters.padEnd(13) + lanes.padEnd(9) + f(notes / secs) + "  " + f(flashes / secs, 1, 7) + "  " + f(hops / secs) + "  " + f(mean(hopM), 1, 5) + " (" + (span ? Math.round((mean(hopM) / span) * 100) : 0) + "%)".padEnd(6) + "  " + f(med(lit), 0, 5) + "  " + f(mean(seg.map((r) => r.emitters.size)), 1, 8) + "       " + f(mean(seg.flatMap((r) => r.conc)), 1, 5));
    total.push({ rate: flashes / secs, secs, hopShare: flashes ? hops / flashes : 0, hopFrac: span ? mean(hopM) / span : 0, lit: med(lit) });
    if (verbose) for (const r of seg) console.log("        bar " + String(r.i).padStart(4) + "  notes " + String(r.notes).padStart(3) + "  flashes " + String(r.flashes).padStart(3) + "  hops " + String(r.hops).padStart(3) + "  projectors " + r.emitters.size + "  hop " + f(mean(r.hopM), 1, 4) + " m");
  }
}
if (args.includes("--leads")) console.log("all: " + drawnAll.bars + " bars, a part drawn in " + drawnAll.drawn + " (" + Math.round((drawnAll.drawn / Math.max(1, drawnAll.bars)) * 100) + "%): in a solo " + drawnAll.solo + ", where the lead leads " + drawnAll.leads + ", elsewhere " + drawnAll.elsewhere);
if (total.length > 1) {
  console.log("");
  console.log("all passages where a laser plays a part, by how fast the flashes come:");
  for (const [lo, hi] of [[0, 3], [3, 6], [6, 10], [10, 99]]) {
    const xs = total.filter((x) => x.rate >= lo && x.rate < hi), secs = xs.reduce((a, x) => a + x.secs, 0), all = total.reduce((a, x) => a + x.secs, 0);
    const w = (k: "hopShare" | "hopFrac" | "lit") => (secs ? xs.reduce((a, x) => a + x[k] * x.secs, 0) / secs : 0);
    console.log("  " + (hi > 50 ? "over " + lo : lo + " to " + hi).padEnd(8) + " a second: " + f(secs, 0, 5) + " s (" + Math.round((secs / all) * 100) + "% of the time)   a flash is on another projector " + Math.round(w("hopShare") * 100) + "% of the time, " + Math.round(w("hopFrac") * 100) + "% of the row away   up for " + Math.round(w("lit")) + " ms");
  }
}
