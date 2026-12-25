// The third set's music, drawn (the owner, 2026-11-10: "i think that we need to have a lot more LED patterns"): each
// reads a part of the map as the second set does (WallSources.lanes, notes, envelopes) and draws it its own way -
// `shapes` (each drum hit a shape: the kick a disc, the snare triangles, the hats diamonds, the toms hexagons, a crash a
// star), `ribbon` (the voice as a twisting ribbon flowing out from the middle), `tide` (the bass as the sea rising and
// swelling), `constellation` (the lead's notes as stars, each pitch its own place, the riff drawing its own figure),
// `booms` (the sub lane's booms as domes rising from the floor), `heartbeat` (the kick as a heart monitor's trace),
// `harp` (the lead's notes plucking strings across the wall). Where the part is silent the picture rests.
import { rng } from "./patterns";
import type { RGB } from "./cues";
import { clamp01, css, num, str, mix, countTo, type Draw, type DrawFn } from "./wall-util";
import { genSeed, hitLevel, recentHits, notesIn, melodyLine, eqLevels } from "./wall";

// shapes ----------------------------------------------------------------------------------------------------------

type ShapeKind = "disc" | "triangle" | "diamond" | "hexagon" | "star";
/** Each lane's shape: where it may land (fractions of the wall, the left half for a mirrored pair), how long it lives,
 *  its size (fraction of the height), its colour (the cue's or `hex2`). */
export const SHAPE_LANES: { lane: string; shape: ShapeKind; zone: [number, number, number, number]; life: number; size: number; accent: boolean; pair: boolean }[] = [
  { lane: "kick", shape: "disc", zone: [0.5, 0.5, 0.5, 0.62], life: 0.45, size: 0.3, accent: false, pair: false },
  { lane: "snare", shape: "triangle", zone: [0.2, 0.4, 0.32, 0.62], life: 0.42, size: 0.24, accent: true, pair: true },
  { lane: "hihat", shape: "diamond", zone: [0.04, 0.46, 0.07, 0.2], life: 0.22, size: 0.07, accent: true, pair: true },
  { lane: "toms", shape: "hexagon", zone: [0.05, 0.2, 0.55, 0.8], life: 0.55, size: 0.2, accent: false, pair: true },
  { lane: "cymbals", shape: "star", zone: [0.03, 0.14, 0.1, 0.3], life: 1.1, size: 0.34, accent: true, pair: true },
];
function shapePath(ctx: CanvasRenderingContext2D, kind: ShapeKind, x: number, y: number, r: number, rot: number, m: number): void {
  ctx.beginPath();
  if (kind === "disc") { ctx.arc(x, y, r, 0, Math.PI * 2); return; }
  const n = kind === "triangle" ? 3 : kind === "diamond" ? 4 : kind === "hexagon" ? 6 : 10;
  for (let k = 0; k <= n; k++) {
    const rr = kind === "star" && k % 2 ? r * 0.42 : r;
    const th = m * (rot + (k / n) * Math.PI * 2);
    const px = x + rr * Math.sin(th), py = y - rr * Math.cos(th);
    if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** `shapes`: the kit as shapes. Each hit drops its lane's shape at a seeded place in the lane's zone (the same place
 *  every play), popping in and shrinking away over its life at the hit's velocity, turning a little; the pairs are
 *  mirror images about the centre line. `scale` sizes them all. */
function drawShapes(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const seed = genSeed(p, d.src.seed, "shapes");
  const acc = d.accent();
  const k = num(p.scale, 1);
  for (const L of SHAPE_LANES) {
    const hits = d.src.lanes?.[L.lane];
    if (!hits?.length) continue;
    const c = L.accent ? acc : d.col;
    for (const [ht, v] of recentHits(hits, clock.t, L.life)) {
      const f = (clock.t - ht) / L.life;
      const r1 = rng(Math.round(ht * 1000) * 17 + seed + L.lane.length * 131);
      const x = W * (L.zone[0] + (L.zone[1] - L.zone[0]) * r1()), y = H * (L.zone[2] + (L.zone[3] - L.zone[2]) * r1());
      const pop = f < 0.12 ? 1 + 0.25 * Math.sin((Math.PI * f) / 0.12) : 1 - 0.4 * ((f - 0.12) / 0.88);
      const r = L.size * H * k * pop * (0.7 + 0.3 * Math.min(1, v));
      const a = Math.pow(1 - f, 1.4) * Math.pow(Math.max(0.25, Math.min(1, v)), 0.6);
      const rot = r1() * Math.PI * 2 + f * 0.8;
      for (const m of L.pair ? [1, -1] : [1]) {
        const X = m > 0 ? x : W - x;
        shapePath(ctx, L.shape, X, y, r, rot, m);
        ctx.fillStyle = css(c, a * (L.shape === "disc" ? 0.85 : 0.3)); ctx.fill();
        if (L.shape !== "disc") { ctx.strokeStyle = css(c, a); ctx.lineWidth = 1.6; ctx.stroke(); }
      }
    }
  }
}

// ribbon ----------------------------------------------------------------------------------------------------------

/** The voice's pitch at time x from its melody segments ([on, off, pitch], in time order): the note sounding, held
 *  through a breath shorter than `hold` seconds, else NaN (silent). */
export function pitchAt(melody: readonly (readonly number[])[], x: number, hold = 0.3): number {
  let lo = 0, hi = melody.length - 1, f = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (melody[m][0] <= x) { f = m; lo = m + 1; } else hi = m - 1; }
  if (f < 0) return NaN;
  return x <= melody[f][1] + hold ? melody[f][2] : NaN;
}

/** `ribbon`: the voice (`lane`, the vocals) as a ribbon of five strands flowing out from the middle of the wall to both
 *  sides: the voice now at the centre, what it sang `seconds` ago (5) at the edges; its height the pitch (`lo`..`hi`,
 *  MIDI), its width the voice's loudness; the strands cross where a new note begins (the ribbon turns over on every
 *  sung note) and the head at the centre flares on it; the middle strand in `hex2`. Where the voice breathes the ribbon
 *  breaks and the head goes out. (The owner, 2026-11-11: "it wasn't super clear what drove this one": the turn used to
 *  run on a clock and the head glowed steadily; now both are the voice's notes.) */
function drawRibbon(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const lane = str(p.lane, "vocals");
  const notes = d.src.notes?.[lane];
  if (!notes?.length) return;
  const seconds = Math.max(1, num(p.seconds, 5));
  const lo = num(p.lo, 48), hi = Math.max(lo + 1, num(p.hi, 76));
  const t = clock.t;
  const melody = melodyLine(notesIn(notes, t - seconds - 1, t + 0.05));
  // the turn: half a turn on every new note, eased over 0.15 s, so the strands cross where the voice moves
  const onsets = melody.map((m) => m[0]), rows = onsets.map((o) => [o]);
  const turn = (tau: number) => { const k = countTo(rows, tau); const last = onsets[k - 1]; return Math.PI * (k - 1 + (last === undefined ? 1 : Math.min(1, (tau - last) / 0.15))); };
  const N = 96;
  const ys = new Float32Array(N + 1), ws = new Float32Array(N + 1);
  const env = d.src.envelopes?.[lane];
  for (let i = 0; i <= N; i++) {
    const tau = t - (i / N) * seconds;
    const pitch = pitchAt(melody, tau);
    if (!Number.isFinite(pitch)) { ys[i] = NaN; continue; }
    ys[i] = H * 0.84 - ((clamp01((pitch - lo) / (hi - lo))) * H * 0.68);
    const db = env ? env[Math.max(0, Math.min(env.length - 1, Math.floor(tau / (d.src.hop || 0.1))))] : -20;
    ws[i] = 1.5 + H * 0.14 * Math.pow(clamp01((db + 45) / 35), 1.4);
  }
  // a glide: the height smoothed along the ribbon, so a new note bends it rather than stepping it
  const sm = new Float32Array(N + 1);
  for (let i = 0; i <= N; i++) {
    if (!Number.isFinite(ys[i])) { sm[i] = NaN; continue; }
    let s = 0, n = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(N, i + 2); j++) if (Number.isFinite(ys[j])) { s += ys[j]; n++; }
    sm[i] = s / n;
  }
  const acc = d.accent();
  ctx.lineCap = "round";
  for (const s of [-1, -0.5, 0.5, 1, 0]) {
    const colr = s === 0 ? acc : d.col;
    for (const m of [1, -1]) {
      for (let i = 0; i < N; i++) {
        if (!Number.isFinite(sm[i]) || !Number.isFinite(sm[i + 1])) continue;
        const tw = (i: number) => Math.cos(turn(t - (i / N) * seconds));
        const y0 = sm[i] + s * ws[i] * tw(i), y1 = sm[i + 1] + s * ws[i + 1] * tw(i + 1);
        const x0 = W / 2 + m * (i / N) * (W / 2), x1 = W / 2 + m * ((i + 1) / N) * (W / 2);
        ctx.strokeStyle = css(colr, Math.pow(1 - i / N, 0.7) * (s === 0 ? 1 : 0.65));
        ctx.lineWidth = s === 0 ? 2 : 1.2;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
  }
  if (Number.isFinite(sm[0])) {
    // the head: the voice now, flaring on each note
    const last = onsets[countTo(rows, t) - 1];
    const flare = last === undefined ? 0 : Math.exp(-(t - last) / 0.25);
    ctx.shadowBlur = 6 + 8 * flare; ctx.shadowColor = css(acc, 0.9); ctx.fillStyle = css(acc, 0.75 + 0.25 * flare);
    ctx.beginPath(); ctx.arc(W / 2, sm[0], 2.5 + ws[0] * 0.35 + 3 * flare, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  }
  ctx.lineCap = "butt";
}

// tide ------------------------------------------------------------------------------------------------------------

/** `tide`: the bass as the sea. The water's level is the bass's loudness (smoothed over half a second), its waves
 *  travel out from the middle both ways, swelling on each bass note and lengthening as the bass goes lower; a darker
 *  swell behind, the crest in `hex2`, foam running out from the middle on the notes. */
function drawTide(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const t = clock.t;
  const lane = str(p.lane, "bass");
  const env = d.src.envelopes?.[lane] ? lane : "loudness";
  let L = 0; for (let k = 0; k < 5; k++) L += eqLevels(d.src, Math.max(0, t - k * 0.1), [env], -40, -8)[0] / 5;
  const h0 = H * (0.2 + 0.42 * L);
  const onsets = d.src.lanes?.[lane] ?? [];
  const swell = hitLevel(onsets, t, 0.7);
  const notes = d.src.notes?.[lane] ?? [];
  const last = notes.length ? notes[Math.max(0, countTo(notes, t) - 1)] : null;
  const pitch = last ? last[2] : 40;
  const lambda = 95 - 55 * clamp01((pitch - 28) / 30);
  const A = 2 + 9 * swell;
  const acc = d.accent();
  const surf = (x: number, k: number) => { const u = Math.abs(x - W / 2); return H - h0 * k - A * k * (0.6 * Math.sin(2 * Math.PI * (u / lambda - t * 0.35)) + 0.4 * Math.sin(2 * Math.PI * (u / (lambda * 0.53) - t * 0.6) + 1.3)); };
  // the swell behind
  ctx.fillStyle = css(d.col, 0.18);
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 2) { const u = Math.abs(x - W / 2); ctx.lineTo(x, H - h0 * 1.12 - A * 0.5 * Math.sin(2 * Math.PI * (u / (lambda * 1.4) - t * 0.22) + 2)); }
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  // the water
  const g = ctx.createLinearGradient(0, H - h0 - A, 0, H);
  g.addColorStop(0, css(d.col, 0.75)); g.addColorStop(1, css(d.col, 0.08));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 2) ctx.lineTo(x, surf(x, 1));
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = css(acc, 0.9); ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 2) { if (x === 0) ctx.moveTo(x, surf(x, 1)); else ctx.lineTo(x, surf(x, 1)); }
  ctx.stroke();
  // foam on the notes
  for (const [ht, v] of recentHits(onsets, t, 0.6)) {
    const f = (t - ht) / 0.6, r = rng(Math.round(ht * 1000) + 7);
    for (let k = 0; k < 6; k++) {
      const off = (0.05 + 0.9 * r()) * W * 0.5 * Math.min(1, f * 1.6 + 0.2);
      for (const m of [1, -1]) { const x = W / 2 + m * off; ctx.fillStyle = css(acc, Math.min(1, v) * (1 - f)); ctx.fillRect(Math.round(x), Math.round(surf(x, 1)) - 2, 2, 2); }
    }
  }
}

// constellation -----------------------------------------------------------------------------------------------------

/** Each pitch's star in the left half (fractions of the wall), from the seed, never closer than about 14 LEDs to another:
 *  the same pitch always lights the same star, so a riff draws the same figure every time it comes round. */
export function constellationStars(seed: number, lo: number, hi: number, W: number, H: number): Map<number, [number, number]> {
  const r = rng(seed);
  const out = new Map<number, [number, number]>();
  for (let pch = Math.floor(lo); pch <= Math.ceil(hi); pch++) {
    let best: [number, number] = [0.25, 0.5], bestD = -1;
    for (let tries = 0; tries < 12; tries++) {
      const c: [number, number] = [0.05 + 0.41 * r(), 0.1 + 0.8 * r()];
      let dmin = Infinity;
      for (const q of out.values()) dmin = Math.min(dmin, Math.hypot((c[0] - q[0]) * W, (c[1] - q[1]) * H));
      if (dmin > 14) { best = c; break; }
      if (dmin > bestD) { bestD = dmin; best = c; }
    }
    out.set(pch, best);
  }
  return out;
}

/** `constellation`: the lead's notes (`lane`, the `other` lane) as stars: every pitch from `lo` to `hi` a faint star of
 *  its own (seeded, mirrored), a note lighting its star and drawing a line from the note before, the lines fading over
 *  `trail` seconds (3.5), so the riff draws its figure in the sky; the newest star sparkles in `hex2`. */
function drawConstellation(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const lane = str(p.lane, "other");
  const notes = d.src.notes?.[lane];
  if (!notes?.length) return;
  const lo = Math.round(num(p.lo, 48)), hi = Math.max(lo + 1, Math.round(num(p.hi, 84)));
  const seed = genSeed(p, d.src.seed, "constellation");
  const stars = d.memo(`const:${seed}:${lo}:${hi}:${W}:${H}`, () => constellationStars(seed, lo, hi, W, H));
  const t = clock.t, trail = Math.max(0.5, num(p.trail, 3.5));
  const acc = d.accent();
  const lift = 0.1 * hitLevel(d.src.lanes?.kick, t, 0.3);
  const pos = (pch: number, m: number): [number, number] | null => { const s = stars.get(Math.round(pch)); return s ? [m > 0 ? s[0] * W : W - s[0] * W, s[1] * H] : null; };
  for (const m of [1, -1]) for (const pch of stars.keys()) { const q = pos(pch, m)!; ctx.fillStyle = css(d.col, 0.16 + lift); ctx.fillRect(Math.round(q[0]), Math.round(q[1]), 1, 1); }
  const recent = notesIn(notes, t - trail, t).filter((n) => n[0] <= t && n[0] >= t - trail && n[2] >= lo && n[2] <= hi);
  ctx.lineWidth = 1;
  for (let i = 1; i < recent.length; i++) {
    const a = recent[i - 1], b = recent[i];
    const age = t - b[0], alpha = 0.6 * Math.pow(1 - age / trail, 1.2);
    for (const m of [1, -1]) {
      const pa = pos(a[2], m), pb = pos(b[2], m);
      if (!pa || !pb) continue;
      ctx.strokeStyle = css(d.col, alpha);
      ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
    }
  }
  ctx.shadowBlur = 5;
  recent.forEach((n, i) => {
    const age = t - n[0], v = Math.pow(Math.max(0.3, Math.min(1, n[3])), 0.6);
    const a = v * Math.max(0.25 * (1 - age / trail), Math.exp(-age / 0.7));
    const r = 1 + 2.2 * Math.exp(-age / 0.35);
    const colr = i === recent.length - 1 ? acc : d.col;
    for (const m of [1, -1]) {
      const q = pos(n[2], m)!;
      ctx.shadowColor = css(colr, a); ctx.fillStyle = css(colr, a);
      ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill();
      if (i === recent.length - 1 && age < 0.5) { const s = 5 * (1 - age / 0.5); ctx.fillRect(Math.round(q[0] - s), Math.round(q[1]), Math.round(2 * s) + 1, 1); ctx.fillRect(Math.round(q[0]), Math.round(q[1] - s), 1, Math.round(2 * s) + 1); }
    }
  });
  ctx.shadowBlur = 0;
}

// booms -----------------------------------------------------------------------------------------------------------

/** The booms that raise a dome: hits of at least `min` velocity with no hit as strong in the `gap` seconds before
 *  (a local rule, so a seek draws what playing drew). */
export function strongBooms(hits: readonly [number, number][], min: number, gap: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < hits.length; i++) {
    const [t, v] = hits[i];
    if (v < min) continue;
    let ok = true;
    for (let k = i - 1; k >= 0 && t - hits[k][0] < gap; k--) if (hits[k][1] >= v) { ok = false; break; }
    if (ok) out.push([t, v]);
  }
  return out;
}

/** `booms`: the sub lane's strong booms (`min` velocity, 0.5; the kick's where the map has no sub lane) as domes
 *  rising out of the floor in the middle and spreading over `life` seconds (1.6), at most half the wall wide and two
 *  thirds high, sized by the boom, the edge in `hex2`; a horizon near the bottom glowing with the sub's loudness and
 *  shaking on a big boom. (The owner, 2026-11-11: "very big and didn't match the music that great" on One: now smaller,
 *  only the strong booms, and only for songs whose sub booms, by the library's tags.) */
function drawBooms(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const t = clock.t;
  const lane = str(p.lane, d.src.lanes?.sub?.length ? "sub" : "kick");
  const raw = d.src.lanes?.[lane] ?? [];
  const hits = d.memo(`booms:${lane}:${raw.length}:${num(p.min, 0.5)}`, () => strongBooms(raw, num(p.min, 0.5), 0.3));
  const life = Math.max(0.3, num(p.life, 1.6));
  const acc = d.accent();
  const rumble = eqLevels(d.src, t, [d.src.envelopes?.sub ? "sub" : "loudness"], -50, -15)[0];
  const shake = hitLevel(hits, t, 0.3);
  const yH = H * 0.93 + 2 * shake * Math.sin(t * 70);
  ctx.fillStyle = css(d.col, 0.25 * rumble); ctx.fillRect(0, Math.round(yH), W, H - Math.round(yH));
  for (const [ht, v] of recentHits(hits, t, life)) {
    const f = (t - ht) / life, e = 1 - (1 - f) * (1 - f) * (1 - f);
    const k = 0.6 + 0.4 * Math.min(1, v);
    const rx = (0.08 + 0.42 * e) * W * 0.5 * k, ry = (0.12 + 0.55 * e) * H * k;
    const a = Math.pow(1 - f, 1.3) * Math.pow(Math.max(0.3, Math.min(1, v)), 0.6);
    ctx.beginPath(); ctx.ellipse(W / 2, yH, rx, ry, 0, Math.PI, Math.PI * 2);
    ctx.fillStyle = css(d.col, 0.13 * a); ctx.fill();
    ctx.strokeStyle = css(acc, a); ctx.lineWidth = 1 + 3 * (1 - f); ctx.stroke();
  }
  ctx.fillStyle = css(acc, 0.3 + 0.7 * Math.max(rumble, shake)); ctx.fillRect(0, Math.round(yH), W, 1);
}

// heartbeat -------------------------------------------------------------------------------------------------------

/** The heart monitor's beat: the trace's height `dt` seconds after a hit (a dip, the spike, a dip, a slow bump). */
export function beatTrace(dt: number): number {
  if (dt < 0 || dt > 0.4) return 0;
  if (dt < 0.015) return -0.12 * (dt / 0.015);
  if (dt < 0.032) return -0.12 + 1.12 * ((dt - 0.015) / 0.017);
  if (dt < 0.05) return 1 - 1.3 * ((dt - 0.032) / 0.018);
  if (dt < 0.07) return -0.3 + 0.3 * ((dt - 0.05) / 0.02);
  if (dt > 0.16 && dt < 0.34) return 0.2 * Math.sin((Math.PI * (dt - 0.16)) / 0.18);
  return 0;
}

/** `heartbeat`: the kick as a heart monitor. A trace across the wall with the moment at the middle and the last
 *  `seconds` (3) running out to both edges: a spike on each kick at its velocity, a smaller one on each snare, flat
 *  between; a monitor's faint grid behind, the head a bright point in `hex2`. */
function drawHeartbeat(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const t = clock.t, seconds = Math.max(0.5, num(p.seconds, 3));
  const kicks = recentHits(d.src.lanes?.[str(p.lane, "kick")] ?? [], t, seconds + 0.5);
  const snares = recentHits(d.src.lanes?.snare ?? [], t, seconds + 0.5);
  const acc = d.accent();
  ctx.fillStyle = css(d.col, 0.07);
  for (let x = (W / 2) % 16; x < W; x += 16) ctx.fillRect(Math.round(x), 0, 1, H);
  for (let y = 8; y < H; y += 16) ctx.fillRect(0, y, W, 1);
  const base = H * 0.62, amp = H * 0.48;
  const v = (tau: number) => { let s = 0; for (const [ht, vel] of kicks) s += Math.min(1, vel) * beatTrace(tau - ht); for (const [ht, vel] of snares) s += 0.45 * Math.min(1, vel) * beatTrace(tau - ht); return s; };
  const step = 2, half = W / 2, n = Math.ceil(half / step);
  const ys = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) ys[i] = base - amp * v(t - ((i * step) / half) * seconds);
  ctx.lineWidth = 1.5; ctx.lineJoin = "round";
  const chunk = 12;
  for (let c = 0; c < n; c += chunk) {
    ctx.strokeStyle = css(d.col, 0.95 * Math.pow(1 - c / n, 0.8));
    ctx.beginPath();
    for (const m of [1, -1]) { for (let i = c; i <= Math.min(n, c + chunk); i++) { const x = W / 2 + m * i * step; if (i === c) ctx.moveTo(x, ys[i]); else ctx.lineTo(x, ys[i]); } }
    ctx.stroke();
  }
  ctx.shadowBlur = 8; ctx.shadowColor = css(acc, 1); ctx.fillStyle = css(acc, 1);
  ctx.beginPath(); ctx.arc(W / 2, ys[0], 2.5, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
}

// harp ------------------------------------------------------------------------------------------------------------

/** `harp`: the lead's notes (`lane`, the `other` lane) plucking strings across the wall, one string a semitone from
 *  `lo` to `hi` (low on the left), each faint at rest; a note sets its string vibrating at the note's velocity, the
 *  swing dying away over `decay` seconds (0.9) and held while the note sounds, the string brightening toward `hex2`. */
function drawHarp(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const lane = str(p.lane, "other");
  const notes = d.src.notes?.[lane] ?? [];
  const lo = Math.round(num(p.lo, 48)), hi = Math.max(lo + 2, Math.round(num(p.hi, 79)));
  const n = Math.min(48, hi - lo + 1);
  const margin = W * 0.05, gap = (W - 2 * margin) / Math.max(1, n - 1);
  const y0 = H * 0.08, y1 = H * 0.92;
  const t = clock.t, decay = Math.max(0.2, num(p.decay, 0.9));
  const acc = d.accent();
  const level = new Float32Array(n), onset = new Float32Array(n);
  for (const [on, off, pitch, vel] of notesIn(notes, t - decay * 3, t)) {
    if (on > t) continue;
    const k = Math.round(pitch) - lo;
    if (k < 0 || k >= n) continue;
    const a = Math.pow(Math.max(0.3, Math.min(1, vel)), 0.6) * Math.max(Math.exp(-(t - on) / decay), t < off ? 0.45 : 0);
    if (a > level[k]) { level[k] = a; onset[k] = on; }
  }
  for (let k = 0; k < n; k++) {
    const x = margin + k * gap, a = level[k];
    if (a < 0.02) { ctx.fillStyle = css(d.col, 0.13); ctx.fillRect(Math.round(x), Math.round(y0), 1, Math.round(y1 - y0)); continue; }
    const A = 4.5 * a, freq = 4 + (k / n) * 6, ph = 2 * Math.PI * freq * (t - onset[k]);
    ctx.strokeStyle = css(mix(d.col, acc, a), 0.3 + 0.7 * a); ctx.lineWidth = 1 + a;
    ctx.beginPath();
    for (let q = 0; q <= 24; q++) { const u = q / 24, y = y0 + u * (y1 - y0), xx = x + A * Math.sin(Math.PI * u) * Math.sin(ph); if (q === 0) ctx.moveTo(xx, y); else ctx.lineTo(xx, y); }
    ctx.stroke();
  }
}

export const MUSIC_MORE: Record<string, DrawFn> = { shapes: drawShapes, ribbon: drawRibbon, tide: drawTide, constellation: drawConstellation, booms: drawBooms, heartbeat: drawHeartbeat, harp: drawHarp };
