// The far city's equalizer (spectrum.ts): a tone lights its own band and no other, the bars rise at once and fall in
// time, the peaks stay over them, and a WAV file's samples are read whatever their width.
import test from "node:test";
import assert from "node:assert/strict";
import { readWav, fft, bandsDb, barsOf, spectrumOf, writeBars, bandEdge, EQ_BANDS, EQ_LOW, EQ_HIGH, EQ_RATE } from "./spectrum.ts";

const RATE = 44100;
/** A WAV file of `f` (a sample by its time, per channel). */
function wav(seconds: number, f: (t: number, ch: number) => number, o: { bits?: 16 | 24 | 32; float?: boolean; channels?: number; extra?: boolean } = {}): ArrayBuffer {
  const { bits = 16, float = false, channels = 2, extra = true } = o, n = Math.round(seconds * RATE), bytes = bits / 8, size = n * channels * bytes;
  const list = extra ? 8 + 10 : 0, buf = new ArrayBuffer(44 + list + size), v = new DataView(buf);
  const str = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, buf.byteLength - 8, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true);
  v.setUint16(20, float ? 3 : 1, true); v.setUint16(22, channels, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * channels * bytes, true); v.setUint16(32, channels * bytes, true); v.setUint16(34, bits, true);
  let at = 36;
  if (extra) { str(at, "LIST"); v.setUint32(at + 4, 10, true); at += 18; }
  str(at, "data"); v.setUint32(at + 4, size, true); at += 8;
  for (let i = 0; i < n; i++) for (let c = 0; c < channels; c++, at += bytes) {
    const x = f(i / RATE, c);
    if (float) v.setFloat32(at, x, true);
    else if (bits === 16) v.setInt16(at, Math.round(x * 32767), true);
    else if (bits === 24) { const s = Math.round(x * 8388607); v.setUint8(at, s & 255); v.setUint8(at + 1, (s >> 8) & 255); v.setInt8(at + 2, s >> 16); }
    else v.setInt32(at, Math.round(x * 2147483647), true);
  }
  return buf;
}
const tone = (hz: number) => (t: number) => 0.5 * Math.sin(2 * Math.PI * hz * t);

test("a WAV file's samples, whatever their width, its channels mixed to one, other chunks passed over", () => {
  for (const o of [{}, { bits: 24 as const }, { bits: 32 as const }, { bits: 32 as const, float: true }, { channels: 1 }, { extra: false }]) {
    const p = readWav(wav(0.1, (t, c) => (c ? 0.5 : 0.25) * Math.sin(2 * Math.PI * 100 * t), o))!;
    assert.ok(p && p.rate === RATE && p.mono.length === 4410, JSON.stringify(o));
    const amp = o.channels === 1 ? 0.25 : 0.375;
    for (let i = 0; i < p.mono.length; i += 37) assert.ok(Math.abs(p.mono[i] - amp * Math.sin((2 * Math.PI * 100 * i) / RATE)) < 1e-3, JSON.stringify(o));
  }
  assert.equal(readWav(new ArrayBuffer(100)), null);
  assert.equal(spectrumOf(new TextEncoder().encode("<!doctype html>".repeat(10)).buffer as ArrayBuffer), null, "a page in its place is no audio");
});

test("the transform against the sum it stands for", () => {
  const n = 64, re = Float64Array.from({ length: n }, (_, k) => Math.sin(k * 1.7) + (k % 5)), im = Float64Array.from({ length: n }, (_, k) => Math.cos(k * 0.3));
  const r0 = re.slice(), i0 = im.slice();
  fft(re, im);
  for (let k = 0; k < n; k++) {
    let a = 0, b = 0;
    for (let j = 0; j < n; j++) { const w = (-2 * Math.PI * j * k) / n; a += r0[j] * Math.cos(w) - i0[j] * Math.sin(w); b += r0[j] * Math.sin(w) + i0[j] * Math.cos(w); }
    assert.ok(Math.abs(a - re[k]) < 1e-9 && Math.abs(b - im[k]) < 1e-9);
  }
});

test("a tone is loudest in its own band, at every moment, from the bass to the treble", () => {
  assert.ok(Math.abs(bandEdge(0) - EQ_LOW) < 1e-9 && Math.abs(bandEdge(EQ_BANDS) - EQ_HIGH) < 1e-6);
  for (const b of [0, 3, 8, 15, 23]) {
    const hz = Math.sqrt(bandEdge(b) * bandEdge(b + 1)), { frames, db } = bandsDb(readWav(wav(1, tone(hz)))!);
    assert.equal(frames, EQ_RATE);
    for (let f = 3; f < frames - 3; f++) {
      const row = [...db.subarray(f * EQ_BANDS, (f + 1) * EQ_BANDS)], best = row.indexOf(Math.max(...row));
      assert.ok(Math.abs(best - b) <= (b < 4 ? 1 : 0), `${hz.toFixed(0)} Hz (band ${b}) loudest in band ${best} at ${f}`);
    }
  }
});

test("the bars: up at once, down in about half a second, the peak over them and slower; a silent song's all down", () => {
  // noise of every band, half a second on and one and a half off
  let seed = 7;
  const noise = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32) * 0.6 - 0.3;
  const sp = spectrumOf(wav(8, (t) => (t % 2 < 0.5 ? noise() : 0), { channels: 1 }))!;
  assert.equal(sp.frames, 8 * EQ_RATE);
  const at = (t: number) => { const o = new Uint8Array(EQ_BANDS * 4); writeBars(sp, t, o); return o; };
  const mean = (o: Uint8Array, k: number) => { let a = 0; for (let b = 0; b < EQ_BANDS; b++) a += o[b * 4 + k]; return a / EQ_BANDS / 255; };
  assert.ok(mean(at(2.2), 0) > 0.6, `up while it sounds (${mean(at(2.2), 0).toFixed(2)})`);
  assert.ok(mean(at(2.1), 0) > 0.55, "within a tenth of a second");
  assert.ok(mean(at(3.3), 0) < 0.02, "down after it");
  assert.ok(mean(at(2.75), 1) > mean(at(2.75), 0) + 0.15, "the peak held over it");
  for (let k = 0; k < sp.level.length; k++) assert.ok(sp.peak[k] >= sp.level[k]);
  assert.equal(mean(at(-1), 0), 0);
  assert.equal(mean(at(99), 0), 0);
  const quiet = spectrumOf(wav(1, () => 0))!;
  assert.ok(quiet.level.every((v) => v === 0), "silence");
  assert.equal(barsOf(0, new Float32Array(0)).frames, 0);
});
