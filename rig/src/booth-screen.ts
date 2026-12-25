// The DJ booth's LED screen (the owner's stage spec, 2026-11-16: "a small LED screen in the front of it that plays
// complimentary visuals to the big one"; then, of eight looks mocked up, "all of them in rotation, measure the room feed
// first"). A panel on the booth's face, 96 x 36 LEDs, drawn each frame on a canvas at that size in the big wall's colour
// and under its level (never brighter: the wall never dominates, and neither does the booth), never dark while the song
// plays. Its looks:
//   deck      the DJ's own screen: the song's waveform scrolling past the playhead on one deck, the drums' on the other,
//             the beat grid, a marker riding in to the next section;
//   other     the other half: a part the big wall is not following, as a piano roll, the kick and the snare on its edges;
//   fold      the big wall's live picture folded six ways about the middle;
//   life      kick life: the kick seeds cells, the snare sweeps a row, the cells live and die between the hits;
//   room      the room feed: the crowd as the stage sees it (room-feed.ts, a small render; on only where the page asks,
//             until it is measured);
//   countdown a build's: the screen fills as the build runs, the last four bars counted down, the beat doubling;
//   echo      the big wall's picture a bar late, whitened, like a reflection lagging behind;
//   title     the track's title stepping in letter by letter on the beat.
// Which look plays where (`boothLooks`): by the sheet's sections, a build always counting down, a drop the room feed, the
// fold or kick life, a verse or a breakdown the deck, the other half or the echo, the first and the last section the
// title, the rest any; never one look two sections running (a short section keeps the look before it), the least worn
// first, the show's seed choosing among equals. Every drop flashes the screen white for a beat and fades it over the next
// one and a half, whatever its look.
import { DataTexture, RGBAFormat, UnsignedByteType, NearestFilter, ClampToEdgeWrapping, LinearSRGBColorSpace } from "three";
import { clamp01, css, makeCanvas } from "./wall-util";
import type { RGB } from "./cues";

export const BOOTH = {
  /** the screen's LEDs across and up */
  w: 96, h: 36,
  /** its size on the booth's face (m), its middle's height over the booth's foot, how far out (the dark face, stage.ts, is at 0.41) */
  size: [2.3, 0.85] as [number, number], centreY: 0.475, front: 0.414,
  /** its level: the wall's, `floor` at the least while the song plays */
  floor: 0.18,
  /** a drop's flash: full for `flash` beats, out over `fade` more */
  flash: 1, fade: 1.5,
  /** a section shorter than this (bars) keeps the look before it */
  short: 2,
  /** the echo's delay (bars) and the frames it keeps (seconds) */
  echoBars: 1, echoKeep: 4,
  /** kick life: steps a beat, clusters a kick, a cluster's side and how full it is, a dead cell's glow kept a step */
  lifeSteps: 2, lifeSeeds: 2, lifeSide: 5, lifeFill: 0.45, lifeTrail: 0.8,
  /** the deck view: LEDs a beat, the playhead's column */
  deckBeat: 9, playhead: 34,
};

export type BoothLook = "deck" | "other" | "fold" | "life" | "room" | "countdown" | "echo" | "title";
export const BOOTH_LOOKS: readonly BoothLook[] = ["deck", "other", "fold", "life", "room", "countdown", "echo", "title"];
/** The looks each kind of section may wear. */
export const BOOTH_GROUPS: Record<"build" | "drop" | "calm" | "ends" | "rest", readonly BoothLook[]> = {
  build: ["countdown"],
  drop: ["room", "fold", "life"],
  calm: ["deck", "other", "echo"],
  ends: ["title"],
  rest: ["fold", "echo", "other", "life", "deck"],
};

/** A section's function from its label (the library's treatment id leads it: "drop.strobe (fast) - ..." is a drop). */
export function sectionFn(label: string | undefined): string { return /^([a-z]+)\./.exec(label ?? "")?.[1] ?? ""; }
/** The group of looks a section's function wears. */
export function groupOf(fn: string): keyof typeof BOOTH_GROUPS {
  if (fn === "build") return "build";
  if (fn === "drop") return "drop";
  if (fn === "verse" || fn === "breakdown" || fn === "bridge" || fn === "break") return "calm";
  if (fn === "intro" || fn === "outro") return "ends";
  return "rest";
}

const hash = (seed: number, i: number, s: string): number => {
  let x = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0;
  for (let k = 0; k < s.length; k++) x = Math.imul(x ^ s.charCodeAt(k), 0x01000193) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d) >>> 0; x ^= x >>> 12;
  return x >>> 0;
};

export interface BoothSpan { bar: number; bars: number; look: BoothLook }
/** The look of each stretch of the show (see the head of this file). `feed`: the room feed is on. */
export function boothLooks(sections: readonly { bar: number; bars: number; label?: string }[], seed: number, opts: { feed?: boolean } = {}): BoothSpan[] {
  const sorted = [...sections].sort((a, b) => a.bar - b.bar);
  const used = new Map<BoothLook, number>();
  const out: BoothSpan[] = [];
  let prev: BoothLook | null = null;
  sorted.forEach((s, i) => {
    let look: BoothLook;
    if (s.bars < BOOTH.short && prev) look = prev;
    else {
      const fn = sectionFn(s.label);
      const g = fn === "build" || fn === "drop" ? groupOf(fn) : i === 0 || i === sorted.length - 1 ? "ends" : groupOf(fn);
      let cands = BOOTH_GROUPS[g].filter((l) => opts.feed || l !== "room");
      if (cands.length > 1) cands = cands.filter((l) => l !== prev);
      const order = (l: BoothLook) => (used.get(l) ?? 0) * 1e10 + hash(seed, i, l);
      look = [...cands].sort((a, b) => order(a) - order(b))[0];
    }
    used.set(look, (used.get(look) ?? 0) + 1);
    const last = out[out.length - 1];
    if (last && last.look === look && last.bar + last.bars === s.bar) last.bars += s.bars;
    else out.push({ bar: s.bar, bars: s.bars, look });
    prev = look;
  });
  return out;
}

/** A build's countdown at t: the share run (the fill), the bars left in its last four (4 to 1, else null), and whether
 *  the beat doubles (its last two bars). */
export function countdownAt(t: number, b: { t0: number; t1: number; bars: number }): { fill: number; digit: number | null; double: boolean } {
  const fill = clamp01((t - b.t0) / Math.max(1e-6, b.t1 - b.t0));
  const left = Math.max(1, Math.ceil((1 - fill) * b.bars - 1e-9));
  return { fill, digit: left <= 4 ? left : null, double: left <= 2 };
}

/** The drop's flash at t: 1 for `BOOTH.flash` beats from a drop, fading out over `BOOTH.fade` more; 0 after. */
export function dropFlash(t: number, drops: readonly number[], beatSeconds: number): number {
  let d = -Infinity;
  for (const x of drops) if (x <= t && x > d) d = x;
  const k = (t - d) / Math.max(1e-6, beatSeconds);
  return k < BOOTH.flash ? 1 : k < BOOTH.flash + BOOTH.fade ? 1 - (k - BOOTH.flash) / BOOTH.fade : 0;
}

/** One step of the cells (Conway's rules, the edges wrapping): the next cells, and which were born. */
export function stepLife(cells: Uint8Array, w: number, h: number): { cells: Uint8Array; born: Uint8Array } {
  const next = new Uint8Array(w * h), born = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) n += cells[((y + dy + h) % h) * w + ((x + dx + w) % w)];
    const i = y * w + x, alive = cells[i] === 1;
    if ((alive && (n === 2 || n === 3)) || (!alive && n === 3)) { next[i] = 1; if (!alive) born[i] = 1; }
  }
  return { cells: next, born };
}

/** The lanes the other half may play, the first with notes near t that the big wall is not following. */
export const OTHER_LANES = ["bass", "other", "synth", "keys", "piano", "guitar", "vocals"];
export function otherLane(wallLanes: readonly string[], notes: Record<string, readonly (readonly number[])[]> | null | undefined, t: number): string | null {
  for (const lane of OTHER_LANES) {
    if (wallLanes.includes(lane)) continue;
    if ((notes?.[lane] ?? []).some((n) => n[1] > t - 1 && n[0] < t + 4)) return lane;
  }
  return null;
}

/** The lanes a wall programme follows (its `lane`, a name or a list), for the other half to stay off. */
export function wallLanesOf(params: Record<string, unknown> | null | undefined): string[] {
  const l = params?.lane;
  return typeof l === "string" ? [l] : Array.isArray(l) ? l.filter((x): x is string => typeof x === "string") : [];
}

/** Where the title's text starts (LEDs from the left): a title that fits is centred where it will end; a wider one
 *  starts at the left edge and slides once its newest letter reaches the right. (Centred on the whole title, a wide
 *  one's first letters fell off the left: "Darude - Sandstorm", the first look in the show.) `shown` and `whole` are the
 *  widths of the letters in so far and of the whole title. */
export function titleX(shown: number, whole: number, w: number = BOOTH.w): number {
  return whole <= w - 6 ? (w - whole) / 2 : shown <= w - 6 ? 3 : w - 3 - shown;
}

/** What the screen is handed each frame. */
export interface BoothFrame {
  t: number; started: boolean;
  /** the big wall's colour and level now */
  colour: RGB; intensity: number;
  /** the beat clock: the beat coordinate, its length (s) */
  beat: number; beatSeconds: number;
  /** the big wall's canvas this frame (null: dark) and the lanes its programme follows */
  wall: { frame: CanvasImageSource | null; lanes: string[] };
}
/** What the screen reads for the song: its sections and the grid's bar times, the seed, the track's title, the map's
 *  envelopes, notes and hits, the drops, whether the room feed is on. */
export interface BoothInputs {
  sections: readonly { bar: number; bars: number; label?: string }[];
  timeOfBar: (bar: number) => number;
  /** the beats' times from t0 to t1 (the grid's) */
  beatsIn: (t0: number, t1: number) => number[];
  seed: number; title: string;
  envelopes: Record<string, number[]> | null; hop: number;
  notes: Record<string, [number, number, number, number][]> | null;
  lanes: Record<string, [number, number][]> | null;
  /** the band's jumps (drops and loud choruses out of a build), seconds */
  jumps: readonly number[];
  feed: boolean;
}

/** An envelope's level at t (0 to 1 over 60 dB under full scale). */
const envAt = (env: number[] | undefined, hop: number, t: number) => { if (!env?.length) return 0; const v = env[Math.max(0, Math.min(env.length - 1, Math.round(t / hop)))]; return clamp01((v + 60) / 60); };
/** The hits of a lane in [t0, t1). */
const hitsIn = (hits: readonly [number, number][] | undefined, t0: number, t1: number) => (hits ?? []).filter(([t]) => t >= t0 && t < t1);

const TITLE_FONT = "bold 13px Arial, sans-serif";

export class BoothScreen {
  readonly texture: DataTexture;
  readonly spans: (BoothSpan & { t0: number; t1: number })[];
  /** the drops: each drop section's start, and the band's jumps */
  readonly drops: number[];
  readonly builds: { t0: number; t1: number; bars: number }[];
  private readonly W = BOOTH.w; private readonly H = BOOTH.h;
  private readonly canvas; private readonly ctx: CanvasRenderingContext2D;
  private readonly pixels: Uint8Array;
  private readonly small; private readonly sctx: CanvasRenderingContext2D;
  private readonly echo: { t: number; img: ImageData }[] = [];
  private life: { cells: Uint8Array; born: Float32Array; glow: Float32Array; at: number; span: number } = { cells: new Uint8Array(BOOTH.w * BOOTH.h), born: new Float32Array(BOOTH.w * BOOTH.h), glow: new Float32Array(BOOTH.w * BOOTH.h), at: -Infinity, span: -1 };
  /** the look showing at the last draw, and whether the room feed shows */
  look: BoothLook | null = null;
  feed = 0;

  constructor(private readonly src: BoothInputs) {
    const W = this.W, H = this.H;
    this.pixels = new Uint8Array(W * H * 4);
    this.texture = new DataTexture(this.pixels, W, H, RGBAFormat, UnsignedByteType);
    this.texture.minFilter = NearestFilter; this.texture.magFilter = NearestFilter;
    this.texture.wrapS = ClampToEdgeWrapping; this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.colorSpace = LinearSRGBColorSpace; this.texture.flipY = false; this.texture.needsUpdate = true;
    ({ canvas: this.canvas, ctx: this.ctx } = makeCanvas(W, H));
    ({ canvas: this.small, ctx: this.sctx } = makeCanvas(W, H));
    const spans = boothLooks(src.sections, src.seed, { feed: src.feed });
    this.spans = spans.map((s) => ({ ...s, t0: src.timeOfBar(s.bar), t1: src.timeOfBar(s.bar + s.bars) }));
    const secs = [...src.sections].sort((a, b) => a.bar - b.bar);
    this.drops = [...secs.filter((s) => sectionFn(s.label) === "drop").map((s) => src.timeOfBar(s.bar)), ...src.jumps].sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1] > 0.5);
    this.builds = secs.filter((s) => sectionFn(s.label) === "build").map((s) => ({ t0: src.timeOfBar(s.bar), t1: src.timeOfBar(s.bar + s.bars), bars: s.bars }));
  }

  /** The canvas the last frame was drawn on, at the LED resolution, top row first. */
  get frame(): HTMLCanvasElement | OffscreenCanvas { return this.canvas; }

  /** The stretch of the show at t (the first before the first section, the last after the last). */
  spanAt(t: number): number {
    let k = 0;
    while (k + 1 < this.spans.length && this.spans[k + 1].t0 <= t) k++;
    return k;
  }

  /** Draw the look at t; returns whether the texture changed. `level`: the screen's level for the material. */
  draw(f: BoothFrame): { level: number } {
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    // the wall's frame kept a bar for the echo, at the screen's size
    if (f.wall.frame) {
      this.sctx.clearRect(0, 0, W, H); this.sctx.imageSmoothingQuality = "high"; this.sctx.drawImage(f.wall.frame, 0, 0, W, H);
      this.echo.push({ t: f.t, img: this.sctx.getImageData(0, 0, W, H) });
      while (this.echo.length && (this.echo[0].t < f.t - BOOTH.echoKeep || this.echo[0].t > f.t)) this.echo.shift();
    }
    const k = this.spanAt(f.t), span = this.spans[k];
    this.look = span?.look ?? "deck";
    this.feed = 0;
    const col = f.colour;
    switch (this.look) {
      case "deck": this.deck(f, col); break;
      case "other": this.other(f, col); break;
      case "fold": this.fold(f); break;
      case "life": this.lifeDraw(f, col, k); break;
      case "room": this.feed = 1; break;
      case "countdown": this.countdown(f, col); break;
      case "echo": this.echoDraw(f, col); break;
      case "title": this.title(f, col, span); break;
    }
    // a drop's flash over whatever shows
    const flash = dropFlash(f.t, this.drops, f.beatSeconds);
    if (flash > 0) { ctx.globalAlpha = flash; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; this.feed *= 1 - flash; }
    this.upload();
    return { level: f.started ? Math.max(BOOTH.floor, f.intensity) : 0 };
  }

  private upload(): void {
    const W = this.W, H = this.H, img = this.ctx.getImageData(0, 0, W, H).data;
    // the texture's row 0 is the panel's bottom, the canvas's its top
    for (let y = 0; y < H; y++) {
      const s = (H - 1 - y) * W * 4, d = y * W * 4;
      for (let x = 0; x < W * 4; x += 4) { this.pixels[d + x] = img[s + x]; this.pixels[d + x + 1] = img[s + x + 1]; this.pixels[d + x + 2] = img[s + x + 2]; this.pixels[d + x + 3] = 255; }
    }
    this.texture.needsUpdate = true;
  }

  /** The deck view: the mix scrolling past the playhead on the top deck, the drums on the bottom one, the beats ticked,
   *  the bars marked, a marker riding in to the next section's start. */
  private deck(f: BoothFrame, col: RGB): void {
    const ctx = this.ctx, W = this.W, H = this.H, s = this.src, P = BOOTH.playhead, per = f.beatSeconds / BOOTH.deckBeat;
    const lane = (cy: number, env: string, c: RGB, k: number) => {
      for (let x = 0; x < W; x++) {
        const t = f.t + (x - P) * per, a = envAt(s.envelopes?.[env], s.hop, t) * k * (x < P ? 0.6 : 1);
        const h = Math.round(a * 7);
        ctx.fillStyle = css(c, x < P ? 0.55 : 0.95); ctx.fillRect(x, cy - h, 1, h * 2 + 1);
      }
    };
    lane(9, "mix", col, 1);
    lane(26, "drums", [Math.min(1, col[0] * 0.5 + 0.5), Math.min(1, col[1] * 0.5 + 0.5), Math.min(1, col[2] * 0.5 + 0.5)], 0.85);
    // the beats, the bars brighter, and the next section's start
    const t0 = f.t - P * per, t1 = f.t + (W - P) * per;
    for (const b of s.beatsIn(t0, t1)) { const x = Math.round(P + (b - f.t) / per); ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.fillRect(x, 0, 1, 1); ctx.fillRect(x, H - 1, 1, 1); }
    const next = this.spans.find((sp) => sp.t0 > f.t);
    if (next && next.t0 < t1) { const x = Math.round(P + (next.t0 - f.t) / per); ctx.fillStyle = "rgb(255,200,40)"; ctx.fillRect(x - 2, 0, 5, 1); ctx.fillRect(x - 1, 1, 3, 1); ctx.fillRect(x, 2, 1, 1); }
    ctx.fillStyle = "#fff"; ctx.fillRect(P, 0, 1, H);
  }

  /** The other half: a part the big wall is not following, as a piano roll scrolling past (now at a quarter in), the
   *  kick along the bottom, the snare along the top. */
  private other(f: BoothFrame, col: RGB): void {
    const ctx = this.ctx, W = this.W, H = this.H, s = this.src, now = Math.round(W / 4), per = f.beatSeconds / 8;
    const lane = otherLane(f.wall.lanes, s.notes, f.t);
    const t0 = f.t - now * per, t1 = f.t + (W - now) * per;
    if (lane) {
      const notes = (s.notes?.[lane] ?? []).filter((n) => n[1] > t0 && n[0] < t1);
      const lo = Math.min(...notes.map((n) => n[2]), 60), hi = Math.max(...notes.map((n) => n[2]), lo + 12);
      for (const n of notes) {
        const x0 = Math.max(0, Math.round(now + (n[0] - f.t) / per)), x1 = Math.min(W, Math.round(now + (n[1] - f.t) / per));
        const y = Math.round(29 - ((n[2] - lo) / Math.max(1, hi - lo)) * 24);
        const playing = n[0] <= f.t && n[1] > f.t;
        ctx.fillStyle = playing ? "#fff" : css(col, x1 < now ? 0.5 : 0.95);
        ctx.fillRect(x0, y, Math.max(1, x1 - x0), 2);
      }
    }
    for (const [t] of hitsIn(s.lanes?.kick, t0, t1)) { const x = Math.round(now + (t - f.t) / per); ctx.fillStyle = css(col, 0.9); ctx.fillRect(x, H - 3, 2, 3); }
    for (const [t] of hitsIn(s.lanes?.snare, t0, t1)) { const x = Math.round(now + (t - f.t) / per); ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.fillRect(x, 0, 2, 2); }
    ctx.fillStyle = "rgba(255,255,255,0.25)"; ctx.fillRect(now, 0, 1, H);
  }

  /** The fold: the big wall's picture shrunk to the panel (the echo's copy of this frame), a window round its middle
   *  drifting slowly, folded six ways about the panel's middle and drawn twice over, so a thin line programme comes
   *  through bright. (A small window drifting over the whole wall found its empty corners: the first look in the show
   *  went black where the wall's rays filled its middle.) */
  private fold(f: BoothFrame): void {
    const ctx = this.ctx, W = this.W, H = this.H, frame = f.wall.frame ? this.small : null;
    if (!frame) return;
    const R = W * 0.6, spin = f.t * 0.12;
    const sw = H * 0.85, sx = (W - sw) / 2 + Math.sin(f.t * 0.07) * W * 0.2, sy = (H - sw) / 2;
    for (let k = 0; k < 6; k++) {
      ctx.save();
      // (an odd wedge is the even one's mirror, turned on to the next sector: a mirror turned only to its own fell back over
      // the wedge before, and half the circle stayed dark)
      ctx.translate(W / 2, H / 2); ctx.rotate(spin + ((k % 2 ? k + 1 : k) * Math.PI) / 3); if (k % 2) ctx.scale(1, -1);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(R, 0); ctx.lineTo(R * Math.cos(Math.PI / 3), R * Math.sin(Math.PI / 3)); ctx.closePath(); ctx.clip();
      ctx.drawImage(frame, sx, sy, sw, sw, 0, 0, R, R);
      ctx.globalCompositeOperation = "lighter"; ctx.drawImage(frame, sx, sy, sw, sw, 0, 0, R, R);
      ctx.restore();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  /** Kick life: the cells stepped `lifeSteps` times a beat; each kick seeds `lifeSeeds` clusters, each snare sweeps a
   *  row; a cell that dies glows out over a few steps (the first look in the show, 2026-11-16: one small cluster six
   *  seconds in, the random three-by-three seeds dying in a step or two). */
  private lifeDraw(f: BoothFrame, col: RGB, span: number): void {
    const W = this.W, H = this.H, L = this.life, s = this.src;
    const step = f.beatSeconds / BOOTH.lifeSteps;
    // a new stretch, a seek back or a jump: start again a beat before
    if (L.span !== span || f.t < L.at || f.t - L.at > 2) { L.cells.fill(0); L.born.fill(0); L.glow.fill(0); L.at = f.t - f.beatSeconds; L.span = span; }
    while (L.at + step <= f.t) {
      const a = L.at, b = L.at + step;
      hitsIn(s.lanes?.kick, a, b).forEach(([t]) => {
        for (let c = 0; c < BOOTH.lifeSeeds; c++) {
          const h = hash(s.seed, Math.round(t * 100) * 8 + c, "kick"), side = BOOTH.lifeSide, half = side >> 1;
          const cx = half + (h % (W - side)), cy = half + ((h >>> 8) % (H - side));
          for (let q = 0; q < side * side; q++) if (hash(h, q, "cell") / 4294967296 < BOOTH.lifeFill) { const i = (cy + ((q / side) | 0) - half) * W + cx + (q % side) - half; L.cells[i] = 1; L.born[i] = 1; }
        }
      });
      hitsIn(s.lanes?.snare, a, b).forEach(([t]) => { const r = hash(s.seed, Math.round(t * 100), "snare") % H; L.cells.fill(0, r * W, (r + 1) * W); });
      const n = stepLife(L.cells, W, H);
      L.cells = n.cells; n.born.forEach((v, i) => { if (v) L.born[i] = 1; });
      for (let i = 0; i < L.born.length; i++) { L.born[i] *= 0.6; L.glow[i] = L.cells[i] ? 1 : L.glow[i] * BOOTH.lifeTrail; }
      L.at = b;
    }
    const img = this.ctx.getImageData(0, 0, W, H), d = img.data;
    for (let i = 0; i < W * H; i++) {
      const g = L.cells[i] ? 1 : L.glow[i] * 0.55;
      if (g < 0.02) continue;
      const w = L.cells[i] ? L.born[i] : 0;
      d[i * 4] = Math.round(255 * g * (col[0] * (1 - w) + w)); d[i * 4 + 1] = Math.round(255 * g * (col[1] * (1 - w) + w)); d[i * 4 + 2] = Math.round(255 * g * (col[2] * (1 - w) + w)); d[i * 4 + 3] = 255;
    }
    this.ctx.putImageData(img, 0, 0);
  }

  /** A build's countdown: the fill as it runs, pulsing on the beat (twice a beat in its last two bars), its last four
   *  bars counted down in the middle. */
  private countdown(f: BoothFrame, col: RGB): void {
    const ctx = this.ctx, W = this.W, H = this.H;
    const b = this.builds.find((x) => f.t >= x.t0 && f.t < x.t1) ?? this.builds.find((x) => x.t0 > f.t) ?? { t0: f.t, t1: f.t + 1, bars: 1 };
    const c = countdownAt(f.t, b);
    const ph = (f.beat * (c.double ? 2 : 1)) % 1, pulse = 0.45 + 0.55 * Math.exp(-6 * ph);
    ctx.fillStyle = css(col, pulse); ctx.fillRect(2, 4, Math.round((W - 4) * c.fill), H - 8);
    ctx.strokeStyle = css(col, 0.6); ctx.lineWidth = 1; ctx.strokeRect(1.5, 3.5, W - 3, H - 7);
    if (c.digit !== null) { ctx.fillStyle = "#fff"; ctx.font = "bold 26px Arial, sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(c.digit), W / 2, H / 2 + 1); }
  }

  /** The echo: the big wall's picture a bar ago, each lit LED drawn halfway to white by its own brightness (the dark
   *  stays dark: a flat whitening over the whole panel washed it pale, the first look in the show). */
  private echoDraw(f: BoothFrame, col: RGB): void {
    const bar = f.beatSeconds * 4 * BOOTH.echoBars;
    let pick = this.echo[0];
    for (const e of this.echo) if (e.t <= f.t - bar) pick = e;
    if (!pick) return;
    const img = new ImageData(new Uint8ClampedArray(pick.img.data), this.W, this.H), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(d[i], d[i + 1], d[i + 2]);
      d[i] = (d[i] + v) * 0.5; d[i + 1] = (d[i + 1] + v) * 0.5; d[i + 2] = (d[i + 2] + v) * 0.5;
    }
    this.ctx.putImageData(img, 0, 0);
    void col;
  }

  /** The title: the track's title stepping in a letter a beat from the stretch's start, the newest white; a title wider
   *  than the panel slides to keep the newest letter in view. */
  private title(f: BoothFrame, col: RGB, span: BoothSpan & { t0: number } | undefined): void {
    const ctx = this.ctx, W = this.W, H = this.H, text = this.src.title.toUpperCase();
    const beats = span ? Math.max(0, (f.t - span.t0) / f.beatSeconds) : f.beat;
    const n = Math.min(text.length, Math.floor(beats) + 1);
    ctx.font = TITLE_FONT; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    const x0 = titleX(ctx.measureText(text.slice(0, n)).width, ctx.measureText(text).width, W);
    ctx.fillStyle = css(col, 1); ctx.fillText(text.slice(0, n - 1), x0, H / 2 + 1);
    const before = ctx.measureText(text.slice(0, n - 1)).width;
    ctx.fillStyle = `rgba(255,255,255,${0.6 + 0.4 * Math.exp(-4 * (beats % 1))})`; ctx.fillText(text[n - 1] ?? "", x0 + before, H / 2 + 1);
  }
}
