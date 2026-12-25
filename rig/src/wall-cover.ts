// The track's album art on the wall (the owner's decisions, 2026-11-10; rig/src/cover-source.ts finds it and puts it in
// the work dir, the dev server serves it, the page hands it to the wall as WallSources.cover):
// - straight on the title card at the start and on the last hit at the end (the `title` programme's `cover`, wall-text.ts);
// - elsewhere two-tone: recoloured into the show's two current colours (the cue's and `hex2`), so it never fights the
//   lights (`cover` with `style: "duotone"`, its slow push-in during a breakdown);
// - or as the source of a pattern: a kaleidoscope sampled from the cover (`cover-kaleido`) and the cover cut into tiles
//   flipping on the kick (`cover-tiles`).
// The square cover sits centred at full height (144 x 144 on the house wall); its sides are filled with the cover's
// colours blurred outward (`sides: "blur"`), mirrored copies (`"mirror"`), or the programme it replaced continuing
// (`"continue"`); the look picks. How often is the planner's (rare, like a motif); the cover's colours never steer the
// show's palette. A track with no art draws nothing here: the planner never asks for the cover then, and a sheet that
// does gets a dark wall where the cover would be (the title falls back to its text).
//
// The pure parts (the square crop, the luma and its stretch, the tone curve, the kaleidoscope's fold) are tested with a
// synthetic image; the drawing runs in the browser.
import { rng } from "./patterns";
import type { RGB } from "./cues";
import { clamp01, num, str, makeCanvas, mix, type Draw, type DrawFn } from "./wall-util";
import { genSeed, phraseAt, barStep, hitLevel } from "./wall";

export interface CoverArt {
  /** the square's side in pixels (the wall's height, 144 on the house) */
  size: number;
  /** the straight picture, size x size RGBA */
  rgba: Uint8ClampedArray;
  /** its luma, stretched so the cover's 2nd to 98th percentile spans 0..1 (a dark cover still uses the two colours) */
  luma: Float32Array;
  /** what the two tones are drawn from: the luma, or for a light cover (its mean brightness above a half) its negative, so the
   *  two-tone picture stays mostly dark and never becomes a sheet of light over the stage */
  tone: Float32Array;
  negative: boolean;
}

/** The centre square of a w x h RGBA image resampled to size x size by area (each output pixel the mean of the source
 *  pixels it covers, weighed by how much of each). One's 200 x 194 loses three columns either side. */
export function squareCover(rgba: ArrayLike<number>, w: number, h: number, size: number): Uint8ClampedArray {
  const side = Math.min(w, h), ox = (w - side) / 2, oy = (h - side) / 2, k = side / size;
  const out = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    const y0 = oy + y * k, y1 = y0 + k;
    for (let x = 0; x < size; x++) {
      const x0 = ox + x * k, x1 = x0 + k;
      let r = 0, g = 0, b = 0, a = 0, wsum = 0;
      for (let sy = Math.floor(y0); sy < Math.ceil(y1); sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        if (wy <= 0 || sy < 0 || sy >= h) continue;
        for (let sx = Math.floor(x0); sx < Math.ceil(x1); sx++) {
          const wx = Math.min(x1, sx + 1) - Math.max(x0, sx);
          if (wx <= 0 || sx < 0 || sx >= w) continue;
          const q = (sy * w + sx) * 4, wt = wx * wy;
          r += rgba[q] * wt; g += rgba[q + 1] * wt; b += rgba[q + 2] * wt; a += rgba[q + 3] * wt; wsum += wt;
        }
      }
      const o = (y * size + x) * 4;
      if (wsum > 0) { out[o] = r / wsum; out[o + 1] = g / wsum; out[o + 2] = b / wsum; out[o + 3] = a / wsum; }
    }
  }
  return out;
}

/** The cover as the wall uses it: the centre square at `size`, its luma stretched between the 2nd and 98th percentiles. */
export function coverArt(rgba: ArrayLike<number>, w: number, h: number, size = 144): CoverArt {
  const sq = squareCover(rgba, w, h, size);
  const n = size * size, raw = new Float32Array(n);
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) {
    const l = (0.2126 * sq[i * 4] + 0.7152 * sq[i * 4 + 1] + 0.0722 * sq[i * 4 + 2]) / 255;
    raw[i] = l; hist[Math.min(255, Math.round(l * 255))]++;
  }
  const at = (q: number) => { let c = 0; for (let v = 0; v < 256; v++) { c += hist[v]; if (c >= q * n) return v / 255; } return 1; };
  let lo = at(0.02), hi = at(0.98);
  if (hi - lo < 0.05) { lo = 0; hi = 1; }
  const luma = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) { luma[i] = clamp01((raw[i] - lo) / (hi - lo)); sum += raw[i]; }
  // light or dark by the picture as it is (the stretch evens every picture out)
  const negative = sum / n > 0.5;
  const tone = negative ? luma.map((l) => 1 - l) : luma;
  return { size, rgba: sq, luma, tone, negative };
}

/** The two-tone curve: the shadows black, the middle tones the first colour, the highlights the second, so the picture
 *  reads in the show's two colours and its dark parts stay dark. */
export function toneAt(l: number, a: RGB, b: RGB): RGB {
  const x = clamp01(l);
  if (x < 0.5) { const k = Math.pow(x / 0.5, 1.4); return [a[0] * k, a[1] * k, a[2] * k]; }
  return mix(a, b, (x - 0.5) / 0.5);
}
/** The tone curve as a table of 256 RGB bytes. */
export function toneLut(a: RGB, b: RGB): Uint8ClampedArray {
  const out = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) { const c = toneAt(i / 255, a, b); out[i * 3] = c[0] * 255; out[i * 3 + 1] = c[1] * 255; out[i * 3 + 2] = c[2] * 255; }
  return out;
}

/** The kaleidoscope's fold: an angle (radians from straight up, clockwise) folded into the first half wedge of
 *  `folds` mirrored wedges, so the picture is symmetric about every wedge's edge (and, the folds even, about the
 *  wall's centre line). */
export function foldAngle(theta: number, folds: number): number {
  const w = (Math.PI * 2) / Math.max(2, folds);
  let a = ((theta % w) + w) % w;
  if (a > w / 2) a = w - a;
  return a;
}
/** A coordinate reflected into [0, size): the picture mirrored at its edges, so a sample past them never tears. */
export function reflect(v: number, size: number): number {
  const p = 2 * size;
  let x = ((v % p) + p) % p;
  if (x >= size) x = p - 1 - x;
  return Math.max(0, Math.min(size - 1, Math.floor(x)));
}

// --- the drawing (browser) --------------------------------------------------------------------------------------

type Pic = HTMLCanvasElement | OffscreenCanvas;
const key3 = (c: RGB) => c.map((v) => Math.round(clamp01(v) * 96)).join(",");

/** The straight picture as a canvas (made once per cover). */
function straightPic(d: Draw, cover: CoverArt): Pic {
  return d.memo(`cover-straight:${cover.size}:${cover.rgba.length}:${cover.rgba[0]}:${cover.rgba[cover.rgba.length >> 1]}`, () => {
    const { canvas, ctx } = makeCanvas(cover.size, cover.size);
    const img = ctx.createImageData(cover.size, cover.size);
    img.data.set(cover.rgba);
    ctx.putImageData(img, 0, 0);
    return canvas;
  });
}
/** The picture in two tones (a canvas per pair of colours, redrawn when they move by more than a 96th). */
function duoPic(d: Draw, cover: CoverArt, a: RGB, b: RGB, slot = "a"): Pic {
  const st = d.memo(`cover-duo:${slot}`, () => ({ key: "", ...makeCanvas(cover.size, cover.size), img: null as ImageData | null, size: 0 }));
  const key = `${cover.size}:${cover.tone.length}:${cover.negative}:${key3(a)}:${key3(b)}`;
  if (st.key !== key) {
    if (st.size !== cover.size) { st.canvas.width = cover.size; st.canvas.height = cover.size; st.img = st.ctx.createImageData(cover.size, cover.size); st.size = cover.size; }
    const lut = toneLut(a, b), px = st.img!.data;
    for (let i = 0; i < cover.tone.length; i++) { const v = Math.round(cover.tone[i] * 255) * 3; px[i * 4] = lut[v]; px[i * 4 + 1] = lut[v + 1]; px[i * 4 + 2] = lut[v + 2]; px[i * 4 + 3] = 255; }
    st.ctx.putImageData(st.img!, 0, 0);
    st.key = key;
  }
  return st.canvas;
}

/** The colours of a strip of the cover (its outer `cols` columns on one side) in `bands` bands top to bottom: straight,
 *  or through the tone curve. */
export function edgeProfile(cover: CoverArt, side: "left" | "right", bands: number, cols: number, tone?: [RGB, RGB]): RGB[] {
  const S = cover.size, out: RGB[] = [];
  for (let k = 0; k < bands; k++) {
    let r = 0, g = 0, b = 0, l = 0, n = 0;
    for (let y = Math.floor((k * S) / bands); y < Math.floor(((k + 1) * S) / bands); y++) for (let j = 0; j < cols; j++) {
      const x = side === "left" ? j : S - 1 - j, i = y * S + x;
      r += cover.rgba[i * 4]; g += cover.rgba[i * 4 + 1]; b += cover.rgba[i * 4 + 2]; l += cover.tone[i]; n++;
    }
    out.push(tone ? toneAt(l / Math.max(1, n), tone[0], tone[1]) : [r / Math.max(1, n) / 255, g / Math.max(1, n) / 255, b / Math.max(1, n) / 255]);
  }
  return out;
}

export type Sides = "blur" | "mirror" | "continue" | "dark";
export interface CoverBlock { style: "straight" | "duotone"; sides: Sides; /** the drawn side (the push-in grows it past the wall's height) */ s: number; cx?: number; alpha?: number }

/** The cover centred at full height with its sides filled. */
export function drawCoverBlock(d: Draw, cover: CoverArt, o: CoverBlock): void {
  const { ctx, W, H } = d;
  const s = o.s, cx = o.cx ?? W / 2, x0 = cx - s / 2, y0 = (H - s) / 2;
  const tone: [RGB, RGB] | undefined = o.style === "duotone" ? [d.col, d.accent()] : undefined;
  const pic = tone ? duoPic(d, cover, tone[0], tone[1]) : straightPic(d, cover);
  // the straight picture is drawn at the layer's level (its own colours); the two-tone one carries the level already
  const level = (o.alpha ?? 1) * (tone ? 1 : d.level);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  if (o.sides === "continue" && d.drawPrev) {
    d.drawPrev();
    // a dark margin round the picture, so it sits in the programme rather than on it
    ctx.globalAlpha = 0.85 * (o.alpha ?? 1); ctx.fillStyle = "#000"; ctx.fillRect(Math.round(x0 - 5), 0, Math.round(s + 10), H);
  } else if (o.sides === "blur") {
    // the cover's colours at its two edges, smeared outward and darkening toward the wall's ends
    const bands = 8;
    const strip = d.memo("cover-strip", () => makeCanvas(2, bands));
    const img = strip.ctx.createImageData(2, bands);
    const L = edgeProfile(cover, "left", bands, Math.max(2, Math.round(cover.size / 10)), tone), R = edgeProfile(cover, "right", bands, Math.max(2, Math.round(cover.size / 10)), tone);
    const k = tone ? 1 : d.level;
    for (let b = 0; b < bands; b++) for (const [x, c] of [[0, L[b]], [1, R[b]]] as [number, RGB][]) { const q = (b * 2 + x) * 4; img.data[q] = c[0] * k * 255; img.data[q + 1] = c[1] * k * 255; img.data[q + 2] = c[2] * k * 255; img.data[q + 3] = 255; }
    strip.ctx.putImageData(img, 0, 0);
    ctx.globalAlpha = 0.75 * (o.alpha ?? 1);
    ctx.drawImage(strip.canvas, 0, 0, 1, bands, 0, y0, Math.ceil(x0) + 1, s);
    ctx.drawImage(strip.canvas, 1, 0, 1, bands, Math.floor(x0 + s) - 1, y0, W - Math.floor(x0 + s) + 1, s);
    ctx.globalAlpha = 1;
    const fade = (from: number, to: number) => { const g = ctx.createLinearGradient(from, 0, to, 0); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,0.94)"); return g; };
    ctx.fillStyle = fade(x0, 0); ctx.fillRect(0, 0, Math.ceil(x0), H);
    ctx.fillStyle = fade(x0 + s, W); ctx.fillRect(Math.floor(x0 + s), 0, W - Math.floor(x0 + s), H);
  } else if (o.sides === "mirror") {
    // mirrored copies either side, dimmer, the picture's edges meeting their reflections
    ctx.globalAlpha = 0.55 * level;
    const put = (x: number, flip: boolean) => {
      if (!flip) { ctx.drawImage(pic, x, y0, s, s); return; }
      ctx.save(); ctx.translate(x + s, y0); ctx.scale(-1, 1); ctx.drawImage(pic, 0, 0, s, s); ctx.restore();
    };
    for (let c = 1; c <= 4 && x0 - (c - 1) * s > 0; c++) { put(x0 - c * s, c % 2 === 1); put(x0 + c * s, c % 2 === 1); }
    ctx.globalAlpha = 1;
    const fade = (from: number, to: number) => { const g = ctx.createLinearGradient(from, 0, to, 0); g.addColorStop(0, "rgba(0,0,0,0.1)"); g.addColorStop(1, "rgba(0,0,0,0.8)"); return g; };
    ctx.fillStyle = fade(x0, 0); ctx.fillRect(0, 0, Math.ceil(x0), H);
    ctx.fillStyle = fade(x0 + s, W); ctx.fillRect(Math.floor(x0 + s), 0, W - Math.floor(x0 + s), H);
  }
  ctx.globalAlpha = level;
  ctx.drawImage(pic, x0, y0, s, s);
  ctx.restore();
}

/** `cover`: the album art centred at full height. `style` `duotone` (the cue's colour and `hex2`; the default) or
 *  `straight`; `sides` `blur` (default), `mirror`, `continue` (the programme it replaced goes on round it) or `dark`;
 *  `push` the scale it pushes in to (1.25: a slow push-in) over the programme's `beats`, else over `push_beats` (32). */
function drawCover(d: Draw): void {
  const cover = d.src.cover;
  if (!cover) return;
  const push = Math.max(0.5, num(d.p.push, 1));
  let f = 0;
  if (push !== 1) {
    const span = Number.isFinite(d.prog.t1) ? (d.clock.t - d.prog.t0) / Math.max(1e-3, d.prog.t1 - d.prog.t0) : (d.clock.beat - d.prog.beat0) / Math.max(1, num(d.p.push_beats, 32));
    f = 0.5 - 0.5 * Math.cos(Math.PI * clamp01(span));   // eased in and out: a camera's push
  }
  const style = d.p.style === "straight" ? "straight" : "duotone";
  const sides = (["blur", "mirror", "continue", "dark"] as const).find((s) => s === d.p.sides) ?? "blur";
  drawCoverBlock(d, cover, { style, sides, s: d.H * (1 + (push - 1) * f) });
}

/** The fixed geometry of the kaleidoscope for a wall and a fold count: for each pixel of the left half, its distance
 *  from the middle and the direction it samples (the folded angle's cosine and sine). */
function kaleidoTable(W: number, H: number, folds: number): { half: number; r: Float32Array; c: Float32Array; s: Float32Array } {
  const half = Math.ceil(W / 2), n = half * H;
  const r = new Float32Array(n), c = new Float32Array(n), s = new Float32Array(n);
  const cx = W / 2 - 0.5, cy = H / 2 - 0.5;
  for (let y = 0; y < H; y++) for (let x = 0; x < half; x++) {
    const dx = x - cx, dy = y - cy, i = y * half + x;
    const a = foldAngle(Math.atan2(dx, -dy), folds);
    r[i] = Math.hypot(dx, dy); c[i] = Math.cos(a); s[i] = Math.sin(a);
  }
  return { half, r, c, s };
}

/** `cover-kaleido`: a kaleidoscope sampled from the cover, in two tones. The mirrors are fixed on the wall (`folds` of
 *  them, even, from the seed: 6 to 12), the picture turns behind them half a wedge on every downbeat (`steps` a bar,
 *  1), the kick zooms it in a little; every `phrase` bars (8) the window moves to another part of the cover, crossing
 *  over a beat. Symmetric about the wall's centre line. */
function drawCoverKaleido(d: Draw): void {
  const cover = d.src.cover;
  if (!cover) return;
  const { W, H, p, clock } = d;
  const seed = genSeed(p, d.src.seed, "cover-kaleido");
  const r0 = rng(seed);
  const folds = Math.max(2, 2 * Math.round(num(p.folds, [6, 8, 10, 12][Math.floor(r0() * 4) % 4]) / 2));
  const dir = r0() < 0.5 ? 1 : -1;
  const tab = d.memo(`ck:${W}:${H}:${folds}`, () => kaleidoTable(W, H, folds));
  const ph = phraseAt(clock, d.prog, Math.max(1, Math.round(num(p.phrase, 8))));
  const steps = Math.max(1, Math.round(num(p.steps, 1)));
  const rot = dir * barStep(ph.bars * steps) * (Math.PI / folds);
  const kick = hitLevel(d.src.lanes?.kick, clock.t, 0.25);
  const S = cover.size;
  // cover pixels per LED: the cover a little magnified, the kick pushing in
  const z = num(p.zoom, 0.62) * (S / 144) * (1 - 0.07 * kick);
  const centre = (k: number) => { const q = rng(seed + 31 + Math.max(0, k) * 7919); return [S * (0.3 + 0.4 * q()), S * (0.3 + 0.4 * q())]; };
  const [ax, ay] = centre(ph.index), [bx, by] = centre(ph.index - 1);
  const blend = ph.index > 0 ? clamp01(ph.frac * Math.max(1, Math.round(num(p.phrase, 8))) * 4) : 1;   // over the phrase's first beat
  const lut = toneLut(d.col, d.accent());
  const sc = d.scratch(), px = sc.img.data, L = cover.tone;
  const cr = Math.cos(rot), sr = Math.sin(rot);
  for (let y = 0; y < H; y++) for (let x = 0; x < tab.half; x++) {
    const i = y * tab.half + x;
    const rr = tab.r[i] * z, u = tab.c[i] * cr - tab.s[i] * sr, v = tab.s[i] * cr + tab.c[i] * sr;
    let l = L[reflect(ay - rr * u, S) * S + reflect(ax + rr * v, S)];
    if (blend < 1) l = l * blend + L[reflect(by - rr * u, S) * S + reflect(bx + rr * v, S)] * (1 - blend);
    const q = Math.round(l * 255) * 3;
    const o1 = (y * W + x) * 4, o2 = (y * W + (W - 1 - x)) * 4;
    px[o1] = px[o2] = lut[q]; px[o1 + 1] = px[o2 + 1] = lut[q + 1]; px[o1 + 2] = px[o2 + 2] = lut[q + 2]; px[o1 + 3] = px[o2 + 3] = 255;
  }
  sc.ctx.putImageData(sc.img, 0, 0);
  d.ctx.drawImage(sc.canvas, 0, 0);
}

/** A tile's ring on the board of `cols` x `rows` tiles: how far from the middle, so the flips run out from it. */
export function tileRing(i: number, j: number, cols: number, rows: number): number {
  return Math.floor(Math.max(Math.abs(i - (cols - 1) / 2), Math.abs(j - (rows - 1) / 2)));
}
/** The waves of turning tiles: the hits since the programme began, at most one every `gap` seconds (a hit sooner after
 *  the last wave is passed over), so each wave has the time to finish before the next. */
export function tileWaves(hits: readonly (readonly number[])[], t0: number, t: number, gap: number): number[] {
  const out: number[] = [];
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m][0] < t0 - 0.02) lo = m + 1; else hi = m; }
  for (let i = lo; i < hits.length && hits[i][0] <= t; i++) if (!out.length || hits[i][0] - out[out.length - 1] >= gap) out.push(hits[i][0]);
  return out;
}

/** `cover-tiles`: three covers across the wall (the middle one as it is, the outer two its mirror images), cut into
 *  `tiles` x `tiles` (3 or 4 from the seed) and drawn in two tones. Each hit of `lane` (the kick; at most one a beat)
 *  sends a wave of turning tiles out from the middle across the whole board, each tile flipping over to its other face
 *  (the two colours swapped); the wave takes under a beat and always finishes, so the board between hits is one face
 *  (the owner, 2026-11-11: "need to make sure that it finishes the tile flips"; it used to turn one ring a hit and
 *  stop mid-sweep). Where the lane is silent the board holds. */
function drawCoverTiles(d: Draw): void {
  const cover = d.src.cover;
  if (!cover) return;
  const { ctx, W, H, p, clock } = d;
  const seed = genSeed(p, d.src.seed, "cover-tiles");
  const n = Math.max(2, Math.round(num(p.tiles, [3, 4][rng(seed)() < 0.5 ? 0 : 1])));
  const S = H, x0 = Math.round((W - 3 * S) / 2), tw = S / n;
  const a = d.col, b = d.accent();
  // the two faces: the three covers in the colours one way and the other
  const faces = d.memo(`ct-faces:${W}:${H}`, () => ({ A: makeCanvas(3 * S, S), B: makeCanvas(3 * S, S), key: "" }));
  const key = `${key3(a)}:${key3(b)}:${cover.size}:${cover.tone.length}:${cover.negative}`;
  if (faces.key !== key) {
    for (const [f, c1, c2, slot] of [[faces.A, a, b, "ta"], [faces.B, b, a, "tb"]] as const) {
      const pic = duoPic(d, cover, c1, c2, slot);
      f.ctx.clearRect(0, 0, 3 * S, S);
      f.ctx.imageSmoothingEnabled = true;
      f.ctx.save(); f.ctx.translate(S, 0); f.ctx.scale(-1, 1); f.ctx.drawImage(pic, 0, 0, S, S); f.ctx.restore();
      f.ctx.drawImage(pic, S, 0, S, S);
      f.ctx.save(); f.ctx.translate(3 * S, 0); f.ctx.scale(-1, 1); f.ctx.drawImage(pic, 0, 0, S, S); f.ctx.restore();
    }
    faces.key = key;
  }
  const spb = clock.beatSeconds ?? 0.5;
  const waves = tileWaves(d.hits([str(p.lane, "kick")]), d.prog.t0, clock.t, 0.9 * spb);
  const count = waves.length, start = waves[count - 1] ?? -Infinity;
  const cols = 3 * n, rows = n;
  const rings = tileRing(0, 0, cols, rows) + 1;
  // the wave: the middle ring turns on the hit, the outermost when three quarters of it have passed; each tile's turn takes
  // the rest, the whole within 0.45 s and 0.85 of a beat
  const dur = Math.min(0.45, 0.85 * spb), flipS = dur / 4;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const ring = tileRing(i, j, cols, rows);
    const flips = count;
    const f = count ? clamp01((clock.t - start - (ring / Math.max(1, rings - 1)) * (dur - flipS)) / flipS) : 1;
    const sx = i * tw, sy = j * tw, dx = x0 + sx;
    const face = (k: number) => (k % 2 ? faces.B : faces.A).canvas;
    if (f >= 1) { ctx.drawImage(face(flips), sx, sy, tw, tw, dx, sy, tw, tw); continue; }
    // mid-flip: the old face narrowing to the tile's middle, then the new one opening out of it
    const w = Math.max(0.5, tw * Math.abs(Math.cos(Math.PI * f)));
    ctx.drawImage(face(f < 0.5 ? flips - 1 : flips), sx, sy, tw, tw, dx + (tw - w) / 2, sy, w, tw);
  }
  // the seams: a dark line between the tiles
  ctx.fillStyle = "#000";
  for (let i = 0; i <= cols; i++) ctx.fillRect(Math.round(x0 + i * tw) - 1, 0, 1, H);
  for (let j = 1; j < rows; j++) ctx.fillRect(x0, Math.round(j * tw), 3 * S, 1);
}

export const COVER_MORE: Record<string, DrawFn> = { cover: drawCover, "cover-kaleido": drawCoverKaleido, "cover-tiles": drawCoverTiles };

/** Decode the cover the dev server serves (404: the track has none) into the wall's square. */
export async function loadCover(url: string, size = 144): Promise<CoverArt | null> {
  const r = await fetch(url);
  if (!r.ok) return null;
  const bmp = await createImageBitmap(await r.blob());
  const { ctx } = makeCanvas(bmp.width, bmp.height);
  ctx.drawImage(bmp, 0, 0);
  const img = ctx.getImageData(0, 0, bmp.width, bmp.height);
  return coverArt(img.data, bmp.width, bmp.height, size);
}
