// The night drive's game, what a crash does to the sound (docs/DRIVE-GAME-PLAN.md, step 5): for a second the song is heard as
// through a wall. The song's own sound is only turned down for it, and never sent through a filter: the page's clock is
// that sound's, and anything between the two would put the cars off the beat. What is heard meanwhile is a copy of that
// second, read from the same file, through a low-pass filter that opens again. And the air of the cars passed right beside
// (step 6), which game-whoosh.ts makes, over the song.
import { UNDER, UNKNOWN, heardOf, lasts, noiseOf, play, roomAt, whooshOf, type Air } from "./game-whoosh.ts";
import type { Spectrum } from "./spectrum.ts";

/** What a WAV file's head says: samples a second, channels, and where its 16-bit samples begin (bytes). */
export interface Wav { rate: number; channels: number; data: number; bytes: number }

/** The head of a 16-bit WAV file read; null for anything else. */
export function wavOf(head: ArrayBuffer): Wav | null {
  const v = new DataView(head), tag = (i: number): string => String.fromCharCode(v.getUint8(i), v.getUint8(i + 1), v.getUint8(i + 2), v.getUint8(i + 3));
  if (v.byteLength < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
  let fmt: { rate: number; channels: number } | null = null;
  for (let i = 12; i + 8 <= v.byteLength;) {
    const size = v.getUint32(i + 4, true), at = i + 8;
    if (tag(i) === "fmt ") {
      if (at + 16 > v.byteLength || v.getUint16(at, true) !== 1 || v.getUint16(at + 14, true) !== 16) return null;
      fmt = { channels: v.getUint16(at + 2, true), rate: v.getUint32(at + 4, true) };
    }
    if (tag(i) === "data") return fmt && fmt.channels > 0 && fmt.rate > 0 ? { ...fmt, data: at, bytes: size } : null;
    i = at + size + (size & 1);
  }
  return null;
}
/** Which bytes of the file hold `long` seconds from `t` on (the last included); null past its end. */
export function bytesOf(w: Wav, t: number, long: number): [from: number, to: number] | null {
  const block = w.channels * 2, from = Math.max(0, Math.floor(t * w.rate)) * block, to = Math.min(w.bytes, from + Math.ceil(long * w.rate) * block);
  return to - from < block ? null : [w.data + from, w.data + to - 1];
}
/** Those bytes as samples, a list for each channel (-1..1). */
export function samplesOf(w: Wav, raw: ArrayBuffer): Float32Array[] {
  const n = Math.floor(raw.byteLength / 2 / w.channels), v = new DataView(raw);
  return Array.from({ length: w.channels }, (_, c) => { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = v.getInt16((i * w.channels + c) * 2, true) / 32768; return x; });
}

/** The muffling: how soon it is there, how long it stays and how long it takes to clear (s). */
export const SHUT = 0.03, STAYS = 0.5, CLEARS = 0.55, MUFFLED = SHUT + STAYS + CLEARS;
/** How much of it there is `age` seconds after a crash (0..1). */
export const muffledAt = (age: number): number => (age < 0 || age >= MUFFLED ? 0 : age < SHUT ? age / SHUT : age < SHUT + STAYS ? 1 : 1 - (age - SHUT - STAYS) / CLEARS);
/** The filter shut and open again (Hz), and how far the song is only turned down where its copy did not come in time. */
const WALL = 320, OPEN = 7000, DUCK = 0.7, LATE = 0.25;
/** A car's air told of later than this after it was reached (s) is not played: a stutter's. */
const STALE = 0.12;

/** A copy of the song from `offset` in `buffer` on, heard through a wall from the context's time `at`, `age` seconds of it over
 *  already, `full` as loud at its loudest. */
export function throughWall(ctx: BaseAudioContext, buffer: AudioBuffer, out: AudioNode, at: number, offset: number, full: number, age = 0): AudioBufferSourceNode {
  const src = ctx.createBufferSource(), low = ctx.createBiquadFilter(), gain = ctx.createGain(), clears = at + SHUT + STAYS - age;
  src.buffer = buffer; low.type = "lowpass"; low.Q.value = 0.8;
  low.frequency.setValueAtTime(WALL, at); low.frequency.setValueAtTime(WALL, clears); low.frequency.exponentialRampToValueAtTime(OPEN, clears + CLEARS);
  gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(full, at + SHUT); gain.gain.setValueAtTime(full, clears); gain.gain.linearRampToValueAtTime(0, clears + CLEARS);
  src.connect(low).connect(gain).connect(out);
  src.start(at, offset);
  return src;
}
/** How much louder than the song that copy is, for what the wall takes of it. */
export const WALL_GAIN = 1.15;

export class Sound {
  private ctx: AudioContext | null = null;
  private wav: Promise<Wav | null> | null = null;
  /** the crash whose muffling is under way: when (`performance.now()`), and its copy once it sounds */
  private since = -Infinity;
  private copy: AudioBufferSourceNode | null = null;
  /** the noise the cars' air is made of, those still heard, and when the last ones were (the song's time, s) */
  private noise: AudioBuffer | null = null;
  private airs = new Set<AudioBufferSourceNode>();
  private aired = -Infinity;
  /** (`volume`: how loud the song is to be when nothing turns it down, the player's own volume where it plays there) */
  constructor(private readonly url: string, private readonly song: HTMLAudioElement, private readonly volume: () => number = () => 1) {}

  /** From a key or a press of the player's: browsers let no page sound before one. */
  wake(): void {
    if (this.ctx) { if (this.ctx.state === "suspended") void this.ctx.resume().catch(() => { /* the song is turned down alone */ }); return; }
    try { this.ctx = new AudioContext({ latencyHint: "interactive" }); } catch { return; }
    this.wav = this.read(0, 8191).then(wavOf).catch(() => null);
  }
  private async read(from: number, to: number): Promise<ArrayBuffer> {
    const r = await fetch(this.url, { headers: { range: `bytes=${from}-${to}` } });
    // (a server that sends the whole file for a part of it: not for this)
    if (r.status !== 206) { void r.body?.cancel(); throw new Error(`${r.status}`); }
    return r.arrayBuffer();
  }

  /** A crash. */
  async hit(): Promise<void> {
    this.quiet();
    if (this.song.muted || !this.volume()) return;
    const since = (this.since = performance.now()), { ctx } = this;
    if (!ctx || ctx.state !== "running") return;
    const from = this.song.currentTime;
    try {
      const wav = await this.wav, part = wav && bytesOf(wav, from, MUFFLED + 0.2);
      if (!wav || !part) return;
      const x = samplesOf(wav, await this.read(...part)), age = (performance.now() - since) / 1000;
      // (over by now, come too late to be worth the change, or another crash's)
      if (this.since !== since || age > LATE || this.song.paused || this.song.muted) return;
      const buffer = ctx.createBuffer(wav.channels, x[0].length, wav.rate);
      x.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
      // (from where the song is as this is heard: a sound of the context's comes out this much after its time)
      const src = throughWall(ctx, buffer, ctx.destination, ctx.currentTime + 0.005, Math.max(0, this.song.currentTime - from + 0.005 + ctx.baseLatency + (ctx.outputLatency || 0)), WALL_GAIN * this.volume(), age);
      this.copy = src;
      src.onended = () => { if (this.copy === src) this.copy = null; };
    } catch { /* the song is turned down alone */ }
  }

  /** Cars passed right beside the player at the song's time `t`, told of at `now`: their air, `share` of its own loudness, by
   *  what the song has there: its spectrum, or where that is not to be had `lufs`, how loud it is (LUFS). None through a
   *  crash's muffling, nor where the sound is off. */
  pass(cars: readonly Air[], t: number, now: number, song: { spectrum?: Spectrum | null; lufs?: number | null }, share: number): void {
    const { ctx } = this, volume = this.volume() * share, gap = t - this.aired;
    if (!cars.length || !(volume > 0) || this.song.muted || !ctx || ctx.state !== "running" || now - t > STALE || performance.now() - this.since < MUFFLED * 1000) return;
    this.aired = t;
    this.noise ??= noiseOf(ctx);
    const heard = heardOf(cars), room = (f: number, q: number): number => roomAt(song.spectrum, t, f, q) ?? (song.lufs ?? UNKNOWN) - UNDER;
    for (const a of heard) {
      const w = whooshOf(a, room, gap < 0 ? Infinity : gap, heard.length > 1, Math.random());
      const src = play(ctx, this.noise, ctx.destination, w, ctx.currentTime, volume, Math.min(lasts(w), Math.max(0, now - t)));
      this.airs.add(src);
      src.onended = () => { this.airs.delete(src); };
    }
  }

  /** How loud the song itself is to be just now (0..1). */
  get loud(): number { return 1 - muffledAt((performance.now() - this.since) / 1000) * (this.copy ? 1 : DUCK); }

  /** Whatever muffling there is ended at once: the song paused, or its place moved. */
  quiet(): void {
    this.since = -Infinity;
    for (const src of this.airs) { try { src.stop(); } catch { /* not begun */ } }
    this.airs.clear();
    if (!this.copy) return;
    this.copy.onended = null;
    try { this.copy.stop(); } catch { /* not begun */ }
    this.copy = null;
  }
}
