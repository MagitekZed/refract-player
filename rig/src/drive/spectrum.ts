// The song's spectrum, for the far city's equalizer (the owner, 2026-12-19: "having buildings in the distant background
// having sort of that 'equalizer' effect on them", then "what if the equalizer is more like a normal music eq and not
// based on specific music tracks?"): the mix itself, in EQ_BANDS bands from the bass to the treble, EQ_RATE times a
// second, worked out once from the song's audio while the drive loads (spectrum-worker.ts, off the page's thread), so any
// song has it without being imported again, and a seek lands on the same picture. Pure: the page's and the shaders' side
// is main.ts's and city.ts's.

/** The bands across, the lowest first, and the frequencies they run between (Hz), each the same step up in pitch. */
export const EQ_BANDS = 24, EQ_LOW = 40, EQ_HIGH = 14000;
/** How many times a second the spectrum is taken, and the samples each is taken over (a tenth of a second at 44.1 kHz:
 *  the lowest bands need it), centred on its moment. */
export const EQ_RATE = 30, EQ_WINDOW = 4096;
/** A bar from its bottom to its top (dB under the band's loudest), the curve between (over 1: the loud part of a song's
 *  bars further apart, or a full band's all stand near the top), how fast it falls (bars a second; it rises at once),
 *  and how long its peak is held (s) and how fast that falls. */
const RANGE_DB = 30, SHAPE = 1.6, FALL = 1.9, HOLD_S = 0.3, PEAK_FALL = 0.55;

/** The bars over a song: each frame's bands (0..255), the levels and the peaks held over them. And how loud the song itself
 *  is in each band (`heard`), as the game asks it (game-whoosh.ts): the band's root mean square in dB under full scale, and
 *  HEARD_0 more, whole numbers from 0. */
export interface Spectrum { frames: number; level: Uint8Array; peak: Uint8Array; heard?: Uint8Array }
export const HEARD_0 = 120;
export interface Pcm { rate: number; /** one channel, the others mixed into it */ mono: Float32Array }

/** A WAV file's samples (16, 24 or 32 bit whole numbers, or 32 bit floats), its channels mixed to one; null where it is
 *  no such file. */
export function readWav(buf: ArrayBuffer): Pcm | null {
  const v = new DataView(buf), id = (o: number) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (buf.byteLength < 44 || id(0) !== "RIFF" || id(8) !== "WAVE") return null;
  let format = 0, channels = 0, rate = 0, bits = 0;
  for (let o = 12; o + 8 <= buf.byteLength;) {
    const name = id(o), size = v.getUint32(o + 4, true), at = o + 8;
    if (name === "fmt ") {
      format = v.getUint16(at, true); channels = v.getUint16(at + 2, true); rate = v.getUint32(at + 4, true); bits = v.getUint16(at + 14, true);
      if (format === 0xfffe && size >= 26) format = v.getUint16(at + 24, true);
    } else if (name === "data") {
      const bytes = bits / 8, whole = format === 1 && (bits === 16 || bits === 24 || bits === 32), real = format === 3 && bits === 32;
      if (!channels || !rate || !(whole || real)) return null;
      const n = Math.floor(Math.min(size, buf.byteLength - at) / (bytes * channels)), mono = new Float32Array(n);
      if (bits === 16 && at % 2 === 0) {
        const s = new Int16Array(buf, at, n * channels), k = 1 / (32768 * channels);
        for (let i = 0, j = 0; i < n; i++) { let a = 0; for (let c = 0; c < channels; c++) a += s[j++]; mono[i] = a * k; }
      } else {
        const one = (p: number) => (real ? v.getFloat32(p, true) : bits === 16 ? v.getInt16(p, true) / 32768 : bits === 24 ? ((v.getUint8(p) | (v.getUint8(p + 1) << 8)) + v.getInt8(p + 2) * 65536) / 8388608 : v.getInt32(p, true) / 2147483648);
        for (let i = 0; i < n; i++) { let a = 0; for (let c = 0; c < channels; c++) a += one(at + (i * channels + c) * bytes); mono[i] = a / channels; }
      }
      return { rate, mono };
    }
    o = at + size + (size & 1);
  }
  return null;
}

/** The Fourier transform in place, `re` and `im` a power of two long (its twiddles made once a length). */
const twiddles = new Map<number, { c: Float64Array; s: Float64Array; rev: Uint32Array }>();
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  let tw = twiddles.get(n);
  if (!tw) {
    const bits = Math.log2(n), c = new Float64Array(n / 2), s = new Float64Array(n / 2), rev = new Uint32Array(n);
    for (let k = 0; k < n / 2; k++) { c[k] = Math.cos((2 * Math.PI * k) / n); s[k] = -Math.sin((2 * Math.PI * k) / n); }
    for (let k = 0; k < n; k++) rev[k] = (rev[k >> 1] >> 1) | (k & 1 ? 1 << (bits - 1) : 0);
    twiddles.set(n, (tw = { c, s, rev }));
  }
  const { c, s, rev } = tw;
  for (let k = 0; k < n; k++) { const j = rev[k]; if (j > k) { const a = re[k], b = im[k]; re[k] = re[j]; im[k] = im[j]; re[j] = a; im[j] = b; } }
  for (let half = 1; half < n; half <<= 1) {
    const step = n / (half * 2);
    for (let i = 0; i < n; i += half * 2) for (let k = 0, t = 0; k < half; k++, t += step) {
      const p = i + k, q = p + half, xr = re[q] * c[t] - im[q] * s[t], xi = re[q] * s[t] + im[q] * c[t];
      re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
    }
  }
}

/** Where each band starts (Hz), and the last one's end. */
export const bandEdge = (b: number): number => EQ_LOW * (EQ_HIGH / EQ_LOW) ** (b / EQ_BANDS);

/** Each moment's bands in dB, `frames` x EQ_BANDS. (Two moments a transform, one in its real part and one in its
 *  imaginary: half the work.) */
export function bandsDb(pcm: Pcm): { frames: number; db: Float32Array } {
  const { rate, mono } = pcm, N = EQ_WINDOW, frames = Math.max(0, Math.floor((mono.length / rate) * EQ_RATE));
  const db = new Float32Array(frames * EQ_BANDS), win = new Float64Array(N);
  for (let k = 0; k < N; k++) win[k] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (k + 0.5)) / N);
  // each band's bins: at least the one nearest its middle
  const lo: number[] = [], hi: number[] = [];
  for (let b = 0; b < EQ_BANDS; b++) {
    const a = Math.round((bandEdge(b) * N) / rate), z = Math.round((bandEdge(b + 1) * N) / rate) - 1, mid = Math.round((Math.sqrt(bandEdge(b) * bandEdge(b + 1)) * N) / rate);
    lo.push(Math.max(1, z >= a ? a : mid)); hi.push(Math.min(N / 2 - 1, Math.max(1, z >= a ? z : mid)));
  }
  const re = new Float64Array(N), im = new Float64Array(N);
  const fill = (out: Float64Array, f: number) => {
    const from = Math.round((f / EQ_RATE) * rate) - N / 2;
    for (let k = 0; k < N; k++) { const i = from + k; out[k] = i >= 0 && i < mono.length ? mono[i] * win[k] : 0; }
  };
  for (let f = 0; f < frames; f += 2) {
    fill(re, f);
    if (f + 1 < frames) fill(im, f + 1); else im.fill(0);
    fft(re, im);
    for (let b = 0; b < EQ_BANDS; b++) {
      let p0 = 0, p1 = 0;
      for (let k = lo[b]; k <= hi[b]; k++) {
        const j = N - k, ar = (re[k] + re[j]) / 2, ai = (im[k] - im[j]) / 2, br = (im[k] + im[j]) / 2, bi = (re[j] - re[k]) / 2;
        p0 += ar * ar + ai * ai; p1 += br * br + bi * bi;
      }
      const n = hi[b] - lo[b] + 1;
      db[f * EQ_BANDS + b] = 10 * Math.log10(p0 / n + 1e-9);
      if (f + 1 < frames) db[(f + 1) * EQ_BANDS + b] = 10 * Math.log10(p1 / n + 1e-9);
    }
  }
  return { frames, db };
}

/** The bars from the bands: each band against its own loudest over the song (a song's treble is far under its bass, and
 *  would hardly leave the ground), but one the song has next to nothing in left low; up at once, down at FALL; the peak
 *  over it held, then falling slower. */
export function barsOf(frames: number, db: Float32Array): Spectrum {
  const level = new Uint8Array(frames * EQ_BANDS), peak = new Uint8Array(frames * EQ_BANDS);
  if (!frames) return { frames, level, peak };
  const top: number[] = [];
  for (let b = 0; b < EQ_BANDS; b++) {
    const v = new Float32Array(frames);
    for (let f = 0; f < frames; f++) v[f] = db[f * EQ_BANDS + b];
    v.sort();
    top.push(v[Math.floor((frames - 1) * 0.98)]);
  }
  // (the song's own slope: a straight line through the bands' tops; a band more than 6 dB under it is measured by it)
  const n = EQ_BANDS, mx = (n - 1) / 2, my = top.reduce((a, x) => a + x, 0) / n;
  let sxy = 0, sxx = 0;
  for (let b = 0; b < n; b++) { sxy += (b - mx) * (top[b] - my); sxx += (b - mx) ** 2; }
  for (let b = 0; b < n; b++) {
    const ref = Math.max(top[b], my + (sxy / sxx) * (b - mx) - 6, -50);
    let now = 0, held = 0, since = 0;
    for (let f = 0; f < frames; f++) {
      const x = Math.max(0, Math.min(1, (db[f * n + b] - ref + RANGE_DB) / RANGE_DB)) ** SHAPE;
      now = Math.max(x, now - FALL / EQ_RATE);
      if (now >= held) { held = now; since = 0; } else if (++since > HOLD_S * EQ_RATE) held = Math.max(now, held - PEAK_FALL / EQ_RATE);
      level[f * n + b] = Math.round(now * 255); peak[f * n + b] = Math.round(held * 255);
    }
  }
  return { frames, level, peak };
}

/** Each band's own loudness: bandsDb's mean of its bins made the whole band's (the window's own share of the power, 3/8,
 *  taken out). */
export function heardOf(frames: number, db: Float32Array, rate: number): Uint8Array {
  const out = new Uint8Array(frames * EQ_BANDS);
  const own = Array.from({ length: EQ_BANDS }, (_, b) => 10 * Math.log10((2 * (bandEdge(b + 1) - bandEdge(b))) / (rate * EQ_WINDOW * 0.375)));
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, Math.min(255, Math.round(db[i] + own[i % EQ_BANDS] + HEARD_0)));
  return out;
}

export function spectrumOf(wav: ArrayBuffer): Spectrum | null {
  const pcm = readWav(wav);
  if (!pcm) return null;
  const { frames, db } = bandsDb(pcm);
  return { ...barsOf(frames, db), heard: heardOf(frames, db, pcm.rate) };
}

/** The bars at `t` (s) into `out`, EQ_BANDS x 4 bytes (a texture's row): the level and the peak, between the two moments
 *  t falls between; all down outside the song. */
export function writeBars(sp: Spectrum, t: number, out: Uint8Array): void {
  const at = t * EQ_RATE, f0 = Math.floor(at), k = at - f0;
  const v = (a: Uint8Array, f: number, b: number) => (f >= 0 && f < sp.frames ? a[f * EQ_BANDS + b] : 0);
  for (let b = 0; b < EQ_BANDS; b++) {
    out[b * 4] = v(sp.level, f0, b) * (1 - k) + v(sp.level, f0 + 1, b) * k;
    out[b * 4 + 1] = v(sp.peak, f0, b) * (1 - k) + v(sp.peak, f0 + 1, b) * k;
  }
}
