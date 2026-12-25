// The night drive's game, the air a car makes as it is passed right beside (docs/DRIVE-GAME-PLAN.md, step 6). There are about
// two such moments a second, all song long, so the owner: "it needs to be clear, but subtle or it will get annoying fast".
// Hence: noise and no note, so it is never out of tune; only as loud as it takes to be heard over what the song has in its
// own range just then; lower the closer they come one after another; no two alike; from the side the car is on. A razor's is
// sharper. What each sounds like is worked out here, apart from any page; game-sound.ts plays it.
import type { TrafficKind } from "./game-types.ts";
import type { Happened } from "./game.ts";
import { callOf } from "./game-score.ts";
import { EQ_BANDS, EQ_RATE, HEARD_0, bandEdge, type Spectrum } from "./spectrum.ts";

/** One to be heard: on which side of the player (0: neither, a gap jumped two lanes over), the car's kind, how long it is
 *  beside them (s), whether it is one of a row's (and not an extra's), and whether the row was a razor. */
export interface Air { side: -1 | 0 | 1; kind: TrafficKind; long: number; row: boolean; sharp: boolean }
/** The cars passed close by at one moment (`t`, s), for their sound. */
export interface Aired { t: number; cars: Air[] }
/** What is to be heard of a step's cars passed right beside, a moment at a time: a razor's sharper, and there too where its
 *  cars are two lanes off. */
export function airsOf({ passes, rows }: Pick<Happened, "passes" | "rows">): Aired[] {
  const at = new Map<number, Air[]>(), put = (t: number, a: Air): void => { const l = at.get(t); if (l) l.push(a); else at.set(t, [a]); };
  const sharp = new Set(rows.filter((r) => r.got && callOf(r.clear) === "razor").map((r) => r.t));
  for (const { t, car, side } of passes) put(t, { side, kind: car.kind, long: car.gone - car.t, row: car.role !== "extra", sharp: sharp.has(t) });
  for (const t of sharp) if (!at.has(t)) put(t, { side: 0, kind: "sedan", long: 0.2, row: true, sharp: true });
  return [...at].map(([t, cars]) => ({ t, cars }));
}
/** Those of one moment that are heard: one a side (two on the one side at once, a holder and the row's: the nearer to a razor). */
export function heardOf(cars: readonly Air[]): Air[] {
  return [...new Set(cars.map((c) => c.side))].map((side) => { const own = cars.filter((c) => c.side === side); return own.find((c) => c.sharp) ?? own.find((c) => c.row) ?? own[0]; });
}
/** Its sound: how loud (the level it comes to, as an amplitude's root mean square), the middle of its band as the car is
 *  reached and once it is gone (Hz), and at its height where it rises first (`over`), how narrow the band is, how soon it is
 *  there and how long it takes to go (s), and from where, at first and at the end (-1 the left, 1 the right). */
export interface Whoosh { level: number; from: number; over?: number; to: number; q: number; attack: number; fade: number; pan: readonly [number, number] }

/** How far it stands over the song (dB) at its peak in the one band where the song leaves it the most room: a row's, a razor's,
 *  an extra's. (Measured as the page plays them, over their first tenth of a second, in six songs from a ballad to metal: a
 *  row's comes to 3 dB under to 2 over the song there, half the time; level with it, it is heard, and no more. By the song's
 *  whole loudness, tried first, one 13 dB under it was 5 dB too low for The Metal, whose guitars fill the range, and 8 too
 *  high for Someone Like You's piano.) */
export const OVER = 5, OVER_SHARP = 10, OVER_EXTRA = 1;
/** ... and where the song's spectrum is not there (yet), how far under its loudness (dB) one level with it is taken to be. */
export const UNDER = 22;
/** No whoosh is louder than this, nor a razor's, nor any quieter (dB under full scale): the loudest song is not shouted over,
 *  and in a rest it neither stands alone at full strength nor goes with the last note. */
export const LOUDEST = -14, LOUDEST_SHARP = -12, QUIETEST = -44;
/** The song's loudness where nothing is known of it (LUFS). */
export const UNKNOWN = -14;
/** Moments nearer together than this (s) are lower, down to CROWDED (dB) at a quarter of it. */
export const APART = 0.5, CROWDED = 5;
/** How large a kind is: what is bigger is lower and longer. */
const SIZE: Record<TrafficKind, number> = { hatch: 0.92, coupe: 0.94, sedan: 1, suv: 1.14, pickup: 1.18, van: 1.25, truck: 1.6 };
export const KINDS = Object.keys(SIZE) as TrafficKind[];
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** The bands a whoosh is weighed in: those whose middle is between these (Hz). */
const RANGE = [500, 5000] as const, BANDS = Array.from({ length: EQ_BANDS }, (_, b) => b).filter((b) => { const m = Math.sqrt(bandEdge(b) * bandEdge(b + 1)); return m > RANGE[0] && m < RANGE[1]; });
/** How long the song is listened to for one (s, from the hit on): most of what is heard of it. */
const LISTEN = 0.2;
/** How loud a whoosh round `f` hertz may be to be level with the song at `t` in the one band where it stands out the most (dB
 *  under full scale); null where the song's spectrum does not say. */
export function roomAt(sp: Spectrum | null | undefined, t: number, f: number, q: number): number | null {
  const f0 = Math.round(t * EQ_RATE), f1 = Math.min(sp?.frames ?? 0, Math.round((t + LISTEN) * EQ_RATE) + 1);
  if (!sp?.heard || f0 < 0 || f1 <= f0) return null;
  let room = Infinity;
  for (const b of BANDS) {
    let sum = 0;
    for (let k = f0; k < f1; k++) sum += sp.heard[k * EQ_BANDS + b];
    // (the share of the whoosh that is in this band)
    const lo = bandEdge(b), hi = bandEdge(b + 1), m = Math.sqrt(lo * hi), share = (hi - lo) / (1 + (q * (m / f - f / m)) ** 2) / ((Math.PI / 2) * (f / q));
    room = Math.min(room, sum / (f1 - f0) - HEARD_0 - 10 * Math.log10(share));
  }
  return room;
}

/** The whoosh of a car: `room` how loud one of a pitch may be there (roomAt), `gap` how long since the last moment with one
 *  (s), `twin` whether another is passed on the other side with it, `rnd` 0..1, a new one each time. */
export function whooshOf(a: Air, room: (f: number, q: number) => number, gap: number, twin = false, rnd = 0.5): Whoosh {
  const size = SIZE[a.kind] * (0.93 + 0.14 * rnd), crowd = CROWDED * clamp((1 - gap / APART) / 0.75, 0, 1);
  const level = (f: number, q: number, over: number, most: number): number => 10 ** ((clamp(room(f, q) + over, QUIETEST, most) - crowd - (twin ? 3 : 0)) / 20);
  if (a.sharp) {
    // a blade's: in softly, up and down again, from in front to the side. (At first it was there in 12 ms, high, and gone in a
    // tenth of a second; the owner: "it's a little harsh, and almost sounds like a percussion instrument, but isn't")
    const over = 2300 / size, q = 1.1;
    return { level: level(over * 0.9, q, OVER_SHARP, LOUDEST_SHARP), from: over * 0.4, over, to: over * 0.38, q, attack: 0.075, fade: clamp(a.long * 1.25, 0.26, 0.42), pan: [a.side * 0.25, a.side * 0.9] };
  }
  const from = 1500 / size, q = 0.8;
  return { level: level(from * 0.85, q, a.row ? OVER : OVER_EXTRA, LOUDEST), from, to: from * 0.42, q, attack: 0.035, fade: clamp(a.long, 0.16, 0.42), pan: [a.side * 0.7, a.side * 0.7] };
}

/** How long one is heard (s). */
export const lasts = (w: Whoosh): number => w.attack + w.fade;
/** White noise to make them from: a second of it, its root mean square NOISE. */
export const NOISE = 1 / Math.sqrt(3);
export function noiseOf(ctx: BaseAudioContext): AudioBuffer {
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), x = b.getChannelData(0);
  for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
  return b;
}
/** What is left of the noise's root mean square in a band: a band-pass filter lets through (pi / 2) f / Q hertz of it. */
export const through = (f: number, q: number, rate: number): number => NOISE * Math.sqrt(Math.min(1, (Math.PI * f) / q / rate));

/** One played into `out` at the context's time `at`, `late` seconds of it over already. */
export function play(ctx: BaseAudioContext, noise: AudioBuffer, out: AudioNode, w: Whoosh, at: number, volume: number, late = 0): AudioBufferSourceNode {
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
  src.buffer = noise; src.loop = true;
  band.type = "bandpass"; band.Q.value = w.q;
  // (as loud at its peak as asked for, by what the band lets through there)
  const peak = (w.level * volume) / through(w.over ?? w.from, w.q, ctx.sampleRate), there = at + Math.max(0.006, w.attack - late), end = there + w.fade;
  band.frequency.setValueAtTime(w.from, at);
  if (w.over) band.frequency.exponentialRampToValueAtTime(w.over, there);
  band.frequency.exponentialRampToValueAtTime(w.to, end);
  gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(peak, there);
  gain.gain.setTargetAtTime(0, there, w.fade / 3);
  pan.pan.setValueAtTime(w.pan[0], at); pan.pan.linearRampToValueAtTime(w.pan[1], end);
  src.connect(band).connect(gain).connect(pan).connect(out);
  src.start(at, Math.random() * noise.duration); src.stop(there + w.fade * 1.7);
  return src;
}
