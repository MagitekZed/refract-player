// The night drive's game on film (scripts/export.mjs, `game`; main.ts: exportShow): a run given as its presses is driven again
// frame by frame on the export's clock, as any run is the same for the same presses. The page's own words over the
// picture, the score, "Razor", the cards, are its own elements and no part of the canvas that is filmed: so each frame is
// drawn on a canvas of the film's, and those elements over it, as they stand at that moment (the browser draws them
// itself, from a picture of the page's own markup and style). And the sound is made in one go: the song, turned down and
// heard through its wall at each crash, and the cars passed close by.
import type { GamePlan } from "./game-types.ts";
import type { Route } from "./route.ts";
import type { Spectrum } from "./spectrum.ts";
import { Run } from "./game.ts";
import { Power, STOP, tapeAt } from "./game-power.ts";
import { CLEARS, MUFFLED, SHUT, STAYS, WALL_GAIN, throughWall } from "./game-sound.ts";
import { UNDER, UNKNOWN, airsOf, heardOf, noiseOf, play, roomAt, whooshOf, type Aired } from "./game-whoosh.ts";

/** A run as the player drove it: each press, when (the song's time, s) and which way. */
export type Presses = readonly (readonly [t: number, dir: -1 | 1])[];

/** What is heard of a run besides the song: the cars passed close by, and when it hit something (s); and when its last light went
 *  out, which ends it (null: they never did). */
export interface HeardRun { airs: Aired[]; hits: number[]; out: number | null }
export function heardIn(route: Route, plan: GamePlan, presses: Presses, thick: number, change: number, fps = 60): HeardRun {
  const run = new Run(route, plan, { thick, change }), power = new Power(), airs: Aired[] = [], hits: number[] = [];
  let k = 0;
  for (let i = 0; i / fps < route.duration; i++) {
    const t = i / fps;
    while (k < presses.length && presses[k][0] <= t) { run.steer(...(presses[k] as [number, -1 | 1])); k++; }
    const h = run.step(t);
    power.take(h);
    const { out } = power, on = (at: number): boolean => out === null || at < out;
    airs.push(...airsOf(h).filter((a) => on(a.t)));
    // (the last one winds the song down, and is not heard through a wall)
    for (const c of h.crashes) if (on(c.t)) hits.push(c.t);
    if (out !== null) return { airs, hits, out };
  }
  return { airs, hits, out: null };
}
/** How long the card with the result stands on a film at the least (s). */
const CARD = 5;
/** When the film of a run is over (s): with the song's file, or as long after the card comes up, which it does half a second after
 *  the last sound (`end`; game-page.ts: say); or, its lights gone out, once the song has wound down. Past the file's end, where it must be. */
export const filmEnd = (duration: number, end: number, out: number | null): number => (out === null ? Math.max(duration, Math.min(end + 0.5, duration) + CARD) : out + STOP + CARD);

/** The song with that over it. (The song at its own level; where the sum would go over the top, it alone is turned down: `limited`.) */
export async function mixOf(song: { rate: number; channels: Float32Array[] }, { airs, hits, out }: Readonly<HeardRun>, o: { spectrum?: Spectrum | null; lufs?: (t: number) => number | null | undefined; share?: number } = {}): Promise<{ rate: number; channels: Float32Array[]; peak: number; down: number }> {
  // (a tape winding down is behind the song: it may sound past the file's own end)
  const ctx = new OfflineAudioContext(2, Math.max(song.channels[0].length, Math.ceil(((out ?? 0) + STOP) * song.rate)), song.rate), buffer = ctx.createBuffer(song.channels.length, song.channels[0].length, song.rate);
  song.channels.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  const src = ctx.createBufferSource(), own = ctx.createGain();
  src.buffer = buffer; src.connect(own).connect(ctx.destination);
  for (const t of hits) {
    own.gain.setValueAtTime(1, t); own.gain.linearRampToValueAtTime(0, t + SHUT);
    own.gain.setValueAtTime(0, t + SHUT + STAYS); own.gain.linearRampToValueAtTime(1, t + SHUT + STAYS + CLEARS);
    throughWall(ctx, buffer, ctx.destination, t, t, WALL_GAIN).stop(t + MUFFLED + 0.1);
  }
  src.start(0);
  if (out !== null) {
    // (as the page has it, main.ts's `tape`: the song's speed and its loudness)
    const n = 120, slow = Float32Array.from({ length: n + 1 }, (_, i) => tapeAt((i / n) * STOP));
    src.playbackRate.setValueCurveAtTime(slow, out, STOP);
    own.gain.cancelScheduledValues(out); own.gain.setValueAtTime(1, out); own.gain.setValueCurveAtTime(slow.map(Math.sqrt), out + 1e-4, STOP);
  }
  const noise = noiseOf(ctx), share = o.share ?? 1;
  let last = -Infinity;
  for (const { t, cars } of airs) {
    if (!(share > 0) || hits.some((h) => t >= h && t < h + MUFFLED)) continue;
    const heard = heardOf(cars), room = (f: number, q: number): number => roomAt(o.spectrum, t, f, q) ?? (o.lufs?.(t) ?? UNKNOWN) - UNDER;
    for (const a of heard) play(ctx, noise, ctx.destination, whooshOf(a, room, t - last, heard.length > 1, Math.random()), t, share);
    last = t;
  }
  const made = await ctx.startRendering(), channels = [0, 1].map((c) => made.getChannelData(c));
  return { rate: song.rate, channels, ...limited(channels, song.rate) };
}

/** Sound kept under `top` in place: turned down smoothly for the few hundredths of a second round a moment over it, and left
 *  alone everywhere else. The loudest it was, and the most it was turned down (dB). */
export function limited(channels: readonly Float32Array[], rate: number, top = 0.98): { peak: number; down: number } {
  const block = Math.max(1, Math.round(rate / 1000)), n = channels[0].length, blocks = Math.ceil(n / block) + 1, WIDE = 12;
  const need = new Float32Array(blocks).fill(1);
  let peak = 0;
  for (const c of channels) for (let i = 0; i < n; i++) { const a = Math.abs(c[i]), b = (i / block) | 0; if (a > peak) peak = a; if (a > top && top / a < need[b]) need[b] = top / a; }
  if (peak <= top) return { peak, down: 0 };
  // (the least of each block's surroundings, then the mean over as many: never over what any sample asks, with no step in it)
  const least = need.map((_, b) => { let m = 1; for (let k = Math.max(0, b - WIDE); k <= Math.min(blocks - 1, b + WIDE); k++) m = Math.min(m, need[k]); return m; });
  const gain = least.map((_, b) => { let sum = 0, k = 0; for (let j = Math.max(0, b - WIDE + 1); j <= Math.min(blocks - 1, b + WIDE - 1); j++) { sum += least[j]; k++; } return sum / k; });
  let low = 1;
  for (let i = 0; i < n; i++) {
    const b = (i / block) | 0, f = i / block - b, g = gain[b] + (gain[Math.min(blocks - 1, b + 1)] - gain[b]) * f;
    if (g < low) low = g;
    if (g < 1) for (const c of channels) c[i] *= g;
  }
  return { peak, down: -20 * Math.log10(low) };
}

/** Sound as a 16-bit WAV file. */
export function wavFile({ rate, channels }: { rate: number; channels: readonly Float32Array[] }): Uint8Array {
  const n = channels[0].length, c = channels.length, b = new ArrayBuffer(44 + n * c * 2), v = new DataView(b), tag = (i: number, s: string) => { for (let k = 0; k < s.length; k++) v.setUint8(i + k, s.charCodeAt(k)); };
  tag(0, "RIFF"); v.setUint32(4, 36 + n * c * 2, true); tag(8, "WAVE"); tag(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, c, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * c * 2, true); v.setUint16(32, c * 2, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, n * c * 2, true);
  const out = new Int16Array(b, 44);
  for (let k = 0; k < c; k++) for (let i = 0, j = k; i < n; i++, j += c) out[j] = Math.max(-32768, Math.min(32767, Math.round(channels[k][i] * 32767)));
  return new Uint8Array(b);
}

/** What stands over the picture at a moment (game-page.ts: `moving`), by the wall's clock (ms), and where the call is on it (0..1). */
export interface Over { now: number; call: string | null; way: number; at: number; long: number; flash: number; x: number; y: number }
/** How long the red at the picture's edges takes to go (ms; game-page.ts: flash). */
const FLASH_MS = 450;

/** The film's own canvas: the drawn frame, and the page's words over it. */
export class Film {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly css: string;
  /** the last picture of the words, and what it was of */
  private words: { of: string; img: HTMLImageElement } | null = null;
  private red: HTMLImageElement | null = null;
  constructor(private readonly w: number, private readonly h: number) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = w; this.canvas.height = h;
    this.ctx = this.canvas.getContext("2d", { alpha: false })!;
    this.css = [...document.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n");
  }
  /** A picture of this markup by the page's own style, as large as the film. */
  private async picture(inside: string, style = ""): Promise<HTMLImageElement> {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}"><foreignObject width="${this.w}" height="${this.h}"><body xmlns="http://www.w3.org/1999/xhtml" class="game bare"><style><![CDATA[${this.css}
      html, body { background: transparent !important; } body { display: block !important; width: ${this.w}px; height: ${this.h}px; } #gamehud { visibility: visible !important; } ${style}]]></style>${inside}</body></foreignObject></svg>`;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    return img;
  }
  private markup(id: string, change?: (el: HTMLElement) => void): string {
    const el = document.getElementById(id)?.cloneNode(true) as HTMLElement | undefined;
    if (!el) return "";
    change?.(el);
    return new XMLSerializer().serializeToString(el);
  }
  /** One frame: `drawn` as it is this moment, and the words over it. */
  async draw(drawn: HTMLCanvasElement, o: Over): Promise<void> {
    this.ctx.drawImage(drawn, 0, 0, this.w, this.h);
    const age = o.call ? o.now - o.at : Infinity, called = age >= 0 && age < o.long;
    const hud = this.markup("gamehud");
    const of = `${hud}|${called ? `${o.call} ${o.way} ${age.toFixed(1)} ${o.x.toFixed(4)} ${o.y.toFixed(4)}` : ""}`;
    if (this.words?.of !== of) {
      const call = !called ? "" : this.markup("gamecall", (el) => { el.className = o.call!; el.setAttribute("style", `--way: ${o.way}; left: ${(o.x * this.w).toFixed(1)}px; top: ${(o.y * this.h).toFixed(1)}px`); });
      this.words = { of, img: await this.picture(hud + call, `#gamecall * { animation-play-state: paused !important; animation-delay: -${Math.max(0, age === Infinity ? 0 : age).toFixed(1)}ms !important; }`) };
    }
    const f = (o.now - o.flash) / FLASH_MS;
    if (f >= 0 && f < 1) {
      this.red ??= await this.picture('<div id="gameflash" style="opacity: 1"></div>');
      this.ctx.globalAlpha = 0.5 * (1 - f) ** 2;
      this.ctx.drawImage(this.red, 0, 0);
      this.ctx.globalAlpha = 1;
    }
    this.ctx.drawImage(this.words.img, 0, 0);
  }
}
