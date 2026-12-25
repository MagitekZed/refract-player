// The third set's seeded geometry (the owner, 2026-11-10: "i think that we need to have a lot more LED patterns"; the
// generative five of 2026-11-08 - kaleido, weave, spiro, warp, mosaic - are the model: "interesting geometric patterns
// that are generated to the music based on a seed ... assuming that we can get them to look cool and not just like
// random chaos", and plain rings read bland). Each of these is, like those:
// - drawn from a seed: the track's own hash unless a cue gives `seed`, stepped by `variant` (genSeed in wall.ts), so a
//   song has designs of its own and a replay draws them again;
// - composed: mirror symmetry about the wall's centre line, two colours (the cue's and `hex2`), moves that land on the
//   beat or the downbeat, a design that develops on the phrase (`phrase` bars, 8) one element at a time;
// - driven by the music: the kick, the snare, the hats, the bass and the loudness light and move its parts; where the
//   kit stops, the motion stops.
// `contour` (a topographic map), `halftone` (a field of dots in interfering waves), `twist` (nested polygons each
// turned a little, an op-art whorl), `rose` (a Maurer rose's web, drawn by the hits), `circuit` (traces from the centre
// line, pulses running out along them on the kick).
import { rng } from "./patterns";
import type { RGB } from "./cues";
import { clamp01, smooth01, css, num, mix, landing, countTo, type Draw, type DrawFn } from "./wall-util";
import { genSeed, phraseAt, barStep, hitLevel, eqLevels, recentHits } from "./wall";

// contour ---------------------------------------------------------------------------------------------------------

/** A hill (or a hollow) of the contour map: where it stands in the left half (fractions of the wall), how wide, how
 *  high (negative: a hollow). Each is mirrored into the right half. */
export interface Bump { x: number; y: number; s: number; a: number }
/** The terrain of phrase `phrase`: four bumps from the seed; each phrase after the first moves one of them (the next in
 *  turn), so the map keeps most of its shape while it develops. */
export function contourBumps(seed: number, phrase: number): Bump[] {
  const make = (r: () => number): Bump => ({ x: 0.06 + 0.4 * r(), y: 0.15 + 0.7 * r(), s: 0.07 + 0.12 * r(), a: (r() < 0.25 ? -0.6 : 1) * (0.55 + 0.45 * r()) });
  const base = rng(seed);
  const bumps = [0, 1, 2, 3].map(() => make(base));
  for (let p = 1; p <= Math.max(0, Math.floor(phrase)); p++) bumps[(p - 1) % 4] = make(rng(seed + p * 104729));
  return bumps;
}
/** The terrain on a grid of (cols + 1) x (rows + 1) points `cell` LEDs apart: one layer per bump (each with its mirror
 *  image), so a frame can weigh them by the music without evaluating the hills again. */
function contourLayers(bumps: Bump[], W: number, H: number, cell: number): { cols: number; rows: number; layers: Float32Array[] } {
  const cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
  const layers = bumps.map((b) => {
    const f = new Float32Array((cols + 1) * (rows + 1));
    const bx = b.x * W, by = b.y * H, s2 = (b.s * W) ** 2;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const x = i * cell, y = j * cell, dy = (y - by) ** 2;
      f[j * (cols + 1) + i] = b.a * (Math.exp(-((x - bx) ** 2 + dy) / s2) + Math.exp(-((W - x - bx) ** 2 + dy) / s2));
    }
    return f;
  });
  return { cols, rows, layers };
}
/** The segments of one level's contour through a grid of values (marching squares), as x0 y0 x1 y1 in grid units. */
export function isoSegments(f: ArrayLike<number>, cols: number, rows: number, v: number, out: number[] = []): number[] {
  const w = cols + 1;
  const lerp = (a: number, b: number) => (Math.abs(b - a) < 1e-9 ? 0.5 : (v - a) / (b - a));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = f[j * w + i], b = f[j * w + i + 1], c = f[(j + 1) * w + i + 1], d = f[(j + 1) * w + i];
    const k = (a > v ? 8 : 0) | (b > v ? 4 : 0) | (c > v ? 2 : 0) | (d > v ? 1 : 0);
    if (k === 0 || k === 15) continue;
    const top = [i + lerp(a, b), j], right = [i + 1, j + lerp(b, c)], bottom = [i + lerp(d, c), j + 1], left = [i, j + lerp(a, d)];
    const seg = (p: number[], q: number[]) => out.push(p[0], p[1], q[0], q[1]);
    switch (k) {
      case 1: case 14: seg(left, bottom); break;
      case 2: case 13: seg(bottom, right); break;
      case 3: case 12: seg(left, right); break;
      case 4: case 11: seg(top, right); break;
      case 5: seg(left, top); seg(bottom, right); break;
      case 6: case 9: seg(top, bottom); break;
      case 7: case 8: seg(left, top); break;
      case 10: seg(top, right); seg(left, bottom); break;
    }
  }
  return out;
}

/** `contour`: a topographic map of the song's own terrain (four hills and hollows from the seed, mirrored). `levels`
 *  lines (9) flow outward from the hilltops a quarter of a line a beat, each step landing on its beat; the bass swells
 *  the hills; each kick lights the next line out, every third line is an index line in `hex2`; every phrase one hill
 *  moves, the terrain morphing over the phrase's first beat. */
function drawContour(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const seed = genSeed(p, d.src.seed, "contour");
  const phraseBars = Math.max(1, Math.round(num(p.phrase, 8)));
  const ph = phraseAt(clock, d.prog, phraseBars);
  const cell = Math.max(2, Math.round(num(p.cell, 4)));
  const grid = (k: number) => d.memo(`contour:${seed}:${k}:${W}:${H}:${cell}`, () => contourLayers(contourBumps(seed, k), W, H, cell));
  const now = grid(ph.index), old = ph.index > 0 ? grid(ph.index - 1) : now;
  const morph = ph.index > 0 ? smooth01(ph.frac * phraseBars * 4) : 1;
  const bass = eqLevels(d.src, clock.t, [d.src.envelopes?.bass ? "bass" : "loudness"], -36, -8)[0];
  const swell = 0.8 + 0.4 * bass;
  const n = (now.cols + 1) * (now.rows + 1);
  const f = d.memo(`contour-f:${n}`, () => new Float32Array(n));
  let lo = Infinity, hi = -Infinity;
  for (let q = 0; q < n; q++) {
    let v = 0;
    for (const L of now.layers) v += L[q] * morph;
    if (morph < 1) for (const L of old.layers) v += L[q] * (1 - morph);
    v *= swell;
    f[q] = v; if (v < lo) lo = v; if (v > hi) hi = v;
  }
  const levels = Math.max(3, Math.round(num(p.levels, 9)));
  // the lines' fixed range (the terrain at rest), so the swell moves them rather than re-spacing them
  const span = Math.max(1e-3, hi - lo);
  const b = clock.beat - d.prog.beat0;
  const flow = (Math.floor(b) + landing(b - Math.floor(b))) * 0.25;
  const hits = d.hits(["kick"]);
  const lastHit = countTo(hits, clock.t) - 1;
  const lit = lastHit >= 0 ? ((lastHit % levels) + levels) % levels : -1;
  const flash = lastHit >= 0 ? Math.exp(-(clock.t - hits[lastHit][0]) / 0.35) : 0;
  const acc = d.accent();
  const segs: number[] = [];
  ctx.lineCap = "round";
  for (let i = 0; i < levels; i++) {
    const u = (((i - flow) / levels) % 1 + 1) % 1;
    if (u < 0.04) continue;   // the line being born at the floor
    segs.length = 0;
    isoSegments(f, now.cols, now.rows, lo + u * span, segs);
    if (!segs.length) continue;
    const index = i % 3 === 0;
    const a = (0.32 + 0.38 * u) * (index ? 1.15 : 1) + (i === lit ? 0.6 * flash : 0);
    ctx.strokeStyle = css(index || i === lit ? mix(d.col, acc, i === lit ? flash : 0.55) : d.col, Math.min(1, a));
    ctx.lineWidth = index ? 1.6 : 1.1;
    ctx.beginPath();
    for (let s = 0; s < segs.length; s += 4) { ctx.moveTo(segs[s] * cell, segs[s + 1] * cell); ctx.lineTo(segs[s + 2] * cell, segs[s + 3] * cell); }
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

// halftone --------------------------------------------------------------------------------------------------------

/** The wave sources of a halftone phrase: two points in the left half (mirrored), and the wavelength in LEDs. */
export function halftoneSources(seed: number, phrase: number): { pts: [number, number][]; lambda: number } {
  const r = rng(seed + Math.max(0, Math.floor(phrase)) * 6151 + 7);
  return { pts: [[0.05 + 0.4 * r(), 0.1 + 0.8 * r()], [0.05 + 0.4 * r(), 0.1 + 0.8 * r()]], lambda: 26 + 34 * r() };
}

/** `halftone`: the wall as a field of dots (`cell` LEDs apart, 8), each dot's size the meeting of waves rippling out
 *  of the seed's sources (two, mirrored), the waves stepping out a quarter wavelength a beat and landing on it; each
 *  kick sends a ring of swollen dots out from the middle; the loudness fills the field; the largest dots in `hex2`;
 *  every phrase new sources, crossing over a beat. */
function drawHalftone(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const seed = genSeed(p, d.src.seed, "halftone");
  const phraseBars = Math.max(1, Math.round(num(p.phrase, 8)));
  const ph = phraseAt(clock, d.prog, phraseBars);
  const pitch = Math.max(4, num(p.cell, 8));
  const cols = Math.floor(W / pitch), rows = Math.floor(H / pitch);
  const ox = (W - cols * pitch) / 2 + pitch / 2, oy = (H - rows * pitch) / 2 + pitch / 2;
  const now = halftoneSources(seed, ph.index), old = halftoneSources(seed, ph.index - 1);
  const morph = ph.index > 0 ? smooth01(ph.frac * phraseBars * 4) : 1;
  const b = clock.beat - d.prog.beat0;
  const phase = (Math.floor(b) + landing(b - Math.floor(b))) * 0.25;
  const loud = eqLevels(d.src, clock.t, ["loudness"], -30, -6)[0];
  const kicks = recentHits(d.src.lanes?.kick ?? [], clock.t, 1.2);
  const field = (S: { pts: [number, number][]; lambda: number }, x: number, y: number) => {
    let v = 0;
    for (const [px, py] of S.pts) for (const sx of [px * W, W - px * W]) v += Math.cos(2 * Math.PI * (Math.hypot(x - sx, y - py * H) / S.lambda - phase));
    return 0.5 + v / (2 * S.pts.length * 2) * 1.6;
  };
  const acc = d.accent();
  const big = new Path2D(), small = new Path2D();
  const maxR = pitch * 0.44 * (0.75 + 0.25 * loud);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const x = ox + i * pitch, y = oy + j * pitch;
    let v = field(now, x, y) * morph + (morph < 1 ? field(old, x, y) * (1 - morph) : 0);
    // the kick's ring, out from the middle across the wall in 0.6 s
    const dc = Math.hypot((x - W / 2) * 0.55, y - H / 2);
    for (const [ht, vel] of kicks) { const age = clock.t - ht, R = (age / 0.6) * W * 0.32; v += 0.7 * Math.min(1, vel) * Math.exp(-(((dc - R) / 9) ** 2)) * Math.exp(-age / 0.5); }
    const r = maxR * clamp01(0.12 + 0.88 * clamp01(v) ** 1.3);
    if (r < 0.6) continue;
    const path = v > 0.86 ? big : small;
    path.moveTo(x + r, y); path.arc(x, y, r, 0, Math.PI * 2);
  }
  ctx.fillStyle = css(d.col, 0.72); ctx.fill(small);
  ctx.fillStyle = css(acc, 0.95); ctx.fill(big);
}

// twist -----------------------------------------------------------------------------------------------------------

/** The scale between two nested regular n-gons when the inner one is turned by `alpha` and its corners touch the outer
 *  one's sides (the whorl's step). */
export function twistScale(n: number, alpha: number): number {
  const a = Math.min(Math.abs(alpha), Math.PI / n - 1e-3);
  return Math.cos(Math.PI / n) / Math.cos(Math.PI / n - a);
}
/** The whorl of phrase `phrase`: its polygon's sides and how many nested copies. */
export function twistDesign(seed: number, phrase: number): { sides: number; rings: number } {
  const r = rng(seed + Math.max(0, Math.floor(phrase)) * 7919 + 3);
  return { sides: [3, 4, 4, 5, 6, 8][Math.floor(r() * 6) % 6], rings: 14 + Math.floor(r() * 8) };
}
/** The turn between neighbouring polygons in bar k: a seeded angle of 3 to 10 degrees, its sign alternating by bar. */
export function twistAngle(seed: number, bar: number): number {
  const k = Math.max(0, Math.floor(bar));
  return (k % 2 ? -1 : 1) * ((3 + 7 * rng(seed * 13 + k * 101 + 1)()) * Math.PI) / 180;
}

/** `twist`: three whorls of nested polygons (the middle one smaller), each polygon turned a little from the one around
 *  it, the turn swinging to a new angle on every downbeat (the right whorl the left's mirror image); each kick sends a
 *  bright ring inward through the nest over a beat, the snare flashes every other polygon in `hex2`, the loudness
 *  thickens the lines; every phrase a new polygon. */
function drawTwist(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const seed = genSeed(p, d.src.seed, "twist");
  const phraseBars = Math.max(1, Math.round(num(p.phrase, 8)));
  const ph = phraseAt(clock, d.prog, phraseBars);
  const design = twistDesign(seed, ph.index), prev = ph.index > 0 ? twistDesign(seed, ph.index - 1) : null;
  const morph = prev ? smooth01(ph.frac * phraseBars * 2) : 1;   // over two beats
  const steps = Math.max(1, Math.round(num(p.steps, 1)));
  const st = barStep(ph.bars * steps), k = Math.floor(st);
  const alpha = twistAngle(seed, k) + (twistAngle(seed, k + 1) - twistAngle(seed, k)) * (st - k);
  const loud = eqLevels(d.src, clock.t, ["loudness"], -30, -6)[0];
  const spb = clock.beatSeconds ?? 0.5;
  const kicks = recentHits(d.src.lanes?.kick ?? [], clock.t, spb * 1.2);
  const snare = hitLevel(d.src.lanes?.snare, clock.t, 0.25);
  const acc = d.accent();
  const whorl = (cx: number, R: number, mirror: number, des: { sides: number; rings: number }, fade: number) => {
    const n = des.sides, s = twistScale(n, alpha);
    let r = R, rot = 0;
    for (let j = 0; j < des.rings && r > 1.5; j++) {
      // the kick's ring: a pulse running inward, a ring a fraction of a beat
      let pulse = 0;
      for (const [ht, v] of kicks) { const at = ((clock.t - ht) / spb) * des.rings; pulse = Math.max(pulse, Math.min(1, v) * Math.exp(-((j - at) ** 2) / 2.5) * Math.exp(-(clock.t - ht) / (spb * 1.2))); }
      const sn = j % 2 ? snare : 0;
      const a = fade * Math.min(1, 0.32 + 0.45 * (1 - j / des.rings) + 0.6 * pulse + 0.5 * sn);
      ctx.strokeStyle = css(mix(d.col, acc, Math.min(1, j / des.rings * 0.6 + pulse + sn * 0.8)), a);
      ctx.lineWidth = 1 + 0.7 * loud;
      ctx.beginPath();
      for (let q = 0; q <= n; q++) {
        const th = mirror * (rot + (q / n) * Math.PI * 2);
        const x = cx + r * Math.sin(th), y = H / 2 - r * Math.cos(th);
        if (q === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      rot += alpha; r *= s;
    }
  };
  const R = H * 0.47;
  const draw = (des: { sides: number; rings: number }, fade: number) => {
    whorl(W * 0.25, R, 1, des, fade); whorl(W * 0.75, R, -1, des, fade);
    whorl(W / 2, R * 0.62, 1, des, fade * 0.85);
  };
  if (prev && morph < 1) draw(prev, 1 - morph);
  draw(design, morph);
}

// rose ------------------------------------------------------------------------------------------------------------

const ROSE_D = [29, 31, 37, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97, 101, 107, 113, 127];
/** The Maurer rose of phrase `phrase`: the petals' number n and the web's step d (degrees, prime: the web visits every
 *  degree before it closes). */
export function roseDesign(seed: number, phrase: number): { n: number; d: number } {
  const r = rng(seed + Math.max(0, Math.floor(phrase)) * 3571 + 11);
  return { n: 2 + Math.floor(r() * 6), d: ROSE_D[Math.floor(r() * ROSE_D.length) % ROSE_D.length] };
}
/** A point of the rose r = sin(n theta), theta in degrees from straight up, at radius R round (cx, cy). */
const rosePt = (n: number, deg: number, R: number, cx: number, cy: number): [number, number] => { const th = (deg * Math.PI) / 180, r = Math.sin(n * th) * R; return [cx + r * Math.sin(th), cy - r * Math.cos(th)]; };

/** `rose`: a Maurer rose: the web of straight lines joining the rose's points a seeded number of degrees apart, drawn
 *  by the music (`per` steps a hit of the kick, the snare and the hats; eight a beat where the kit is silent), from both
 *  ends at once so it is symmetric while it grows, the newest strokes in `hex2`; once the web is whole the rose's own
 *  petals glow through it. Every phrase a new rose begins and the old one fades over a bar. A large rose in the middle
 *  and two smaller ones either side, mirror images. */
function drawRose(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const seed = genSeed(p, d.src.seed, "rose");
  const phraseBars = Math.max(1, Math.round(num(p.phrase, 8)));
  const ph = phraseAt(clock, d.prog, phraseBars);
  const hits = d.hits(["kick", "snare", "hihat"]);
  const per = Math.max(1, num(p.per, 4));
  const spb = clock.beatSeconds ?? 0.5;
  // the steps drawn in this phrase so far: by the hits since it began (by the beat where the lanes are silent)
  const tPhrase = clock.t - ph.frac * phraseBars * 4 * spb;
  const hitsIn = countTo(hits, clock.t) - countTo(hits, tPhrase - 0.02);
  // half the web by the clock (whole by three quarters of the phrase on its own), the rest by the hits
  const beats = ph.frac * phraseBars * 4;
  const steps = 0.5 * (360 * beats) / (0.75 * phraseBars * 4) + hitsIn * per;
  const loud = eqLevels(d.src, clock.t, ["loudness"], -30, -6)[0];
  const kick = hitLevel(d.src.lanes?.kick, clock.t, 0.25);
  const acc = d.accent();
  const copies: [number, number, number][] = [[W / 2, H * 0.47, 1], [W / 2 - W * 0.33, H * 0.36, -1], [W / 2 + W * 0.33, H * 0.36, 1]];
  const web = (des: { n: number; d: number }, upto: number, fade: number) => {
    const half = Math.min(180, upto / 2);
    for (const [cx, R0, m] of copies) {
      const R = R0 * (0.92 + 0.08 * loud);
      const pt = (k: number) => { const [x, y] = rosePt(des.n, k * des.d, R, cx, H / 2); return [cx + (x - cx) * m, y] as [number, number]; };
      // the web from both ends: step k and its mirror image (-k), so the figure stays symmetric as it grows
      ctx.strokeStyle = css(d.col, 0.5 * fade); ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = 0; k < Math.floor(half); k++) for (const s of [1, -1]) { const a = pt(s * k), b = pt(s * (k + 1)); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();
      // the petals, faint while the web grows
      if (upto < 360) {
        ctx.strokeStyle = css(d.col, 0.16 * fade); ctx.lineWidth = 1;
        ctx.beginPath();
        for (let q = 0; q <= 240; q++) { const [x, y] = pt(q * 1.5 / des.d); if (q === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.stroke();
        // the pen: the newest strokes brighter, flaring on the kick
        ctx.strokeStyle = css(acc, Math.min(1, (0.7 + 0.3 * kick) * fade)); ctx.lineWidth = 1.4 + kick;
        ctx.beginPath();
        for (let k = Math.max(0, Math.floor(half) - 6); k < Math.floor(half); k++) for (const s of [1, -1]) { const a = pt(s * k), b = pt(s * (k + 1)); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
        ctx.stroke();
      } else {
        // whole: the rose's petals through the web
        ctx.strokeStyle = css(acc, 0.55 * fade); ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (let q = 0; q <= 240; q++) { const [x, y] = pt(q * 1.5 / des.d); if (q === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.stroke();
      }
    }
  };
  if (ph.index > 0) { const out = 1 - smooth01(ph.frac * phraseBars); if (out > 0.01) web(roseDesign(seed, ph.index - 1), 360, out); }
  web(roseDesign(seed, ph.index), Math.min(360, steps), 1);
}

// circuit ---------------------------------------------------------------------------------------------------------

/** The traces of a circuit phrase in the left half: polylines of grid points (`g` LEDs apart) from the centre line out,
 *  each a seeded walk (mostly outward, turning 45 degrees now and then) that never crosses another; mirrored when drawn. */
export function circuitTraces(seed: number, phrase: number, W: number, H: number, g = 8): [number, number][][] {
  const r = rng(seed + Math.max(0, Math.floor(phrase)) * 7907 + 5);
  const hc = Math.floor(W / 2 / g), rows = Math.floor(H / g);
  const used = new Uint8Array((hc + 1) * (rows + 1));
  const traces: [number, number][][] = [];
  const count = 10 + Math.floor(r() * 7);
  const starts = Array.from({ length: rows - 1 }, (_, i) => i + 1).sort(() => r() - 0.5).slice(0, count);
  for (const row of starts) {
    let x = hc - 1, y = row;
    if (used[y * (hc + 1) + x]) continue;
    const pts: [number, number][] = [[hc, y], [x, y]];
    used[y * (hc + 1) + x] = 1;
    const len = 5 + Math.floor(r() * 22);
    let dy = 0;
    for (let s = 0; s < len; s++) {
      const turn = r();
      const ndy = dy !== 0 ? (turn < 0.55 ? 0 : dy) : turn < 0.14 ? -1 : turn < 0.28 ? 1 : 0;
      const nx = x - 1, ny = y + ndy;
      if (nx < 1 || ny < 1 || ny >= rows || used[ny * (hc + 1) + nx] || (ndy !== 0 && used[y * (hc + 1) + nx] && used[ny * (hc + 1) + x])) break;
      x = nx; y = ny; dy = ndy;
      used[y * (hc + 1) + x] = 1;
      pts.push([x, y]);
    }
    if (pts.length >= 4) traces.push(pts.map(([px, py]) => [px * g, py * g + (H - rows * g) / 2]));
  }
  return traces;
}
const polyLen = (pts: [number, number][]) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; };
/** The point a fraction f along a polyline, and the index of the segment it is on. */
function along(pts: [number, number][], f: number): [number, number, number] {
  let rest = clamp01(f) * polyLen(pts);
  for (let i = 1; i < pts.length; i++) {
    const L = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (rest <= L || i === pts.length - 1) { const u = L ? Math.min(1, rest / L) : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u, i]; }
    rest -= L;
  }
  return [pts[0][0], pts[0][1], 1];
}

/** `circuit`: a board of traces running out from the wall's centre line to pads at their ends, mirrored, faint at rest;
 *  each kick sends a pulse out along a few of them (seeded per hit) over `travel` beats (1), the snare lights a few pads
 *  in `hex2`, the hats flicker the vias; every phrase a new board grows out from the middle over two bars as the old one
 *  fades. */
function drawCircuit(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const seed = genSeed(p, d.src.seed, "circuit");
  const phraseBars = Math.max(1, Math.round(num(p.phrase, 8)));
  const ph = phraseAt(clock, d.prog, phraseBars);
  const board = (k: number) => d.memo(`circuit:${seed}:${k}:${W}:${H}`, () => circuitTraces(seed, k, W, H));
  const now = board(ph.index);
  const grow = ph.index > 0 ? smooth01((ph.bars - ph.index * phraseBars) / 2) : 1;
  const acc = d.accent();
  const X = (x: number, m: number) => (m > 0 ? x : W - x);
  const strokeTrace = (pts: [number, number][], upto: number, colr: RGB, a: number, width: number) => {
    const [ex, ey, ei] = along(pts, upto);
    ctx.strokeStyle = css(colr, a); ctx.lineWidth = width;
    ctx.beginPath();
    for (const m of [1, -1]) { ctx.moveTo(X(pts[0][0], m), pts[0][1]); for (let i = 1; i < ei; i++) ctx.lineTo(X(pts[i][0], m), pts[i][1]); ctx.lineTo(X(ex, m), ey); }
    ctx.stroke();
  };
  if (ph.index > 0 && grow < 1) for (const t of board(ph.index - 1)) strokeTrace(t, 1, d.col, 0.4 * (1 - grow), 1);
  for (const t of now) strokeTrace(t, grow, d.col, 0.42, 1);
  // pads and vias
  const snare = recentHits(d.src.lanes?.snare ?? [], clock.t, 0.6);
  const hat = hitLevel(d.src.lanes?.hihat, clock.t, 0.12);
  // each snare hit lights a seeded quarter of the pads
  const padLit = new Float32Array(now.length);
  for (const [ht, v] of snare) { const r = rng(Math.round(ht * 1000) * 7 + seed); for (let ti = 0; ti < now.length; ti++) if (r() < 0.25) padLit[ti] = Math.max(padLit[ti], Math.min(1, v) * Math.exp(-(clock.t - ht) / 0.25)); }
  now.forEach((t, ti) => {
    if (grow < 1) return;
    const [ex, ey] = t[t.length - 1];
    const lit = padLit[ti];
    for (const m of [1, -1]) {
      ctx.fillStyle = css(lit > 0.05 ? acc : d.col, 0.35 + 0.65 * lit); ctx.fillRect(Math.round(X(ex, m)) - 2, Math.round(ey) - 2, 5, 5);
      for (let i = 2; i < t.length - 1; i++) if ((t[i][1] - t[i - 1][1]) !== (t[i + 1][1] - t[i][1])) { ctx.fillStyle = css(d.col, 0.3 + 0.5 * hat * ((i + ti) % 2)); ctx.fillRect(Math.round(X(t[i][0], m)) - 1, Math.round(t[i][1]) - 1, 3, 3); }
    }
  });
  // the pulses: each kick sends one out along a few traces
  const spb = clock.beatSeconds ?? 0.5, travel = Math.max(0.25, num(p.travel, 1)) * spb;
  const kicks = recentHits(d.hits(["kick"]), clock.t, travel);
  ctx.lineCap = "round";
  for (const [ht, v] of kicks) {
    const f = (clock.t - ht) / travel;
    const r = rng(Math.round(ht * 1000) * 31 + seed);
    const pick = now.filter(() => r() < 0.3);
    for (const t of pick.length ? pick : now.slice(0, 2)) {
      const L = polyLen(t), tail = Math.min(1, 44 / Math.max(1, L));
      const a0 = Math.max(0, f - tail);
      const [hx, hy] = along(t, f);
      const [, , i0] = along(t, a0);
      ctx.strokeStyle = css(acc, Math.min(1, 0.4 + v) * (1 - f * 0.5)); ctx.lineWidth = 2;
      ctx.beginPath();
      for (const m of [1, -1]) { const [sx, sy] = along(t, a0); ctx.moveTo(X(sx, m), sy); const [, , i1] = along(t, f); for (let i = i0; i < i1; i++) ctx.lineTo(X(t[i][0], m), t[i][1]); ctx.lineTo(X(hx, m), hy); }
      ctx.stroke();
    }
  }
  ctx.lineCap = "butt";
}

export const GENERATIVE_MORE: Record<string, DrawFn> = { contour: drawContour, halftone: drawHalftone, twist: drawTwist, rose: drawRose, circuit: drawCircuit };
