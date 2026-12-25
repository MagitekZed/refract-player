// The air of the cars passed right beside (game-whoosh.ts): as loud as it takes to be heard over what the song has in its own
// range and no more, lower where they crowd, a razor's sharper, never out of bounds.
import test from "node:test";
import assert from "node:assert/strict";
import { CROWDED, KINDS, LOUDEST, LOUDEST_SHARP, NOISE, OVER, OVER_EXTRA, OVER_SHARP, QUIETEST, lasts, roomAt, through, whooshOf, type Air } from "./game-whoosh.ts";
import { EQ_BANDS, EQ_RATE, HEARD_0, bandEdge, spectrumOf, type Spectrum } from "./spectrum.ts";

const db = (x: number) => 20 * Math.log10(x);
const air = (o: Partial<Air> = {}): Air => ({ side: 1, kind: "sedan", long: 0.25, row: true, sharp: false, ...o });
/** A song as loud in each band as `at` says (dB under full scale), for ten seconds. */
const song = (at: (f: number, t: number) => number): Spectrum => {
  const frames = 10 * EQ_RATE, heard = new Uint8Array(frames * EQ_BANDS);
  for (let k = 0; k < frames; k++) for (let b = 0; b < EQ_BANDS; b++) heard[k * EQ_BANDS + b] = at(Math.sqrt(bandEdge(b) * bandEdge(b + 1)), k / EQ_RATE) + HEARD_0;
  return { frames, level: new Uint8Array(0), peak: new Uint8Array(0), heard };
};

test("it is weighed against the song where the song leaves it the most room, just then", () => {
  const flat = song(() => -40), gap = song((f) => (f > 1200 && f < 1700 ? -60 : -40)), later = song((_f, t) => (t < 5 ? -60 : -40));
  const a = roomAt(flat, 2, 1300, 0.8)!, b = roomAt(gap, 2, 1300, 0.8)!;
  assert.ok(a - b > 19 && a - b < 21, `${a} and ${b}: twenty less where one band is twenty lower`);
  // (a band lower where a whoosh has nothing to speak of is no room)
  assert.equal(roomAt(song((f) => (f < 200 || f > 9000 ? -90 : -40)), 2, 1300, 0.8), a);
  assert.ok(Math.abs(roomAt(later, 2, 1300, 0.8)! - (a - 20)) < 0.01 && Math.abs(roomAt(later, 7, 1300, 0.8)! - a) < 0.01);
  // (no spectrum, none of the song's own levels in it, and a moment the song has not)
  assert.deepEqual([roomAt(null, 2, 1300, 0.8), roomAt({ ...flat, heard: undefined }, 2, 1300, 0.8), roomAt(flat, 11, 1300, 0.8), roomAt(flat, -1, 1300, 0.8)], [null, null, null, null]);
});

test("a row's stands over an extra's and a razor's over both, by as much in a loud song as in a soft one, within bounds", () => {
  for (const room of [-34, -26]) {
    const at = (o: Partial<Air>) => db(whooshOf(air(o), () => room, Infinity).level) - room;
    assert.ok([at({}) - OVER, at({ row: false }) - OVER_EXTRA, at({ sharp: true }) - OVER_SHARP].every((x) => Math.abs(x) < 1e-9), `${at({})}`);
  }
  const loud = (o: Partial<Air>, room: number) => db(whooshOf(air(o), () => room, Infinity).level);
  assert.ok(Math.abs(loud({}, 0) - LOUDEST) < 1e-9 && Math.abs(loud({ sharp: true }, 0) - LOUDEST_SHARP) < 1e-9 && Math.abs(loud({}, -200) - QUIETEST) < 1e-9);
});

test("the closer they come one after another the lower they are, and two at once are each a little lower", () => {
  const at = (gap: number, twin = false) => db(whooshOf(air(), () => -30, gap, twin).level);
  assert.equal(at(0.5), at(Infinity));
  let last = at(0.5);
  for (const g of [0.4, 0.3, 0.2, 0.13]) { assert.ok(at(g) < last, `${g}`); last = at(g); }
  assert.ok(Math.abs(at(0.5) - at(0) - CROWDED) < 1e-9);
  assert.ok(Math.abs(at(1) - at(1, true) - 3) < 1e-9);
});

test("what is bigger is lower, each comes from its own side, and no two are alike", () => {
  const w = (o: Partial<Air>, rnd = 0.5) => whooshOf(air(o), () => -30, Infinity, false, rnd);
  assert.ok(w({ kind: "truck" }).from < w({}).from && w({}).from < w({ kind: "hatch" }).from);
  for (const sharp of [false, true]) for (const side of [-1, 0, 1] as const) for (const p of w({ side, sharp }).pan) assert.equal(Math.sign(p), side);
  assert.notEqual(w({}, 0).from, w({}, 1).from);
  // (each falls in pitch as the car goes by, and none hangs on: the stillest song's cars are beside for 0.65 s)
  for (const kind of KINDS) for (const long of [0.05, 0.25, 0.9]) { const x = w({ kind, long }); assert.ok(x.to < x.from && lasts(x) > 0.1 && lasts(x) < 0.5, `${kind} ${long}`); }
});

test("a razor's is a swish and no stroke of a drum: softly in, up and down again, longer than a car's and moving out to its side", () => {
  for (const kind of KINDS) for (const long of [0.05, 0.22, 0.6]) {
    const a = whooshOf(air({ kind, long }), () => -30, Infinity), r = whooshOf(air({ kind, long, sharp: true }), () => -30, Infinity);
    assert.ok(r.attack >= 0.06 && r.attack < 0.12 && r.attack > a.attack, `${kind}: there in ${r.attack} s`);
    assert.ok(r.over! > 1.8 * r.from && r.over! > 1.8 * r.to && r.over! < 3000, `${kind}: ${r.from} to ${r.over} to ${r.to} Hz`);
    assert.ok(lasts(r) > lasts(a) && lasts(r) < 0.5, `${kind} ${long}`);
    assert.ok(Math.abs(r.pan[1]) > Math.abs(r.pan[0]) + 0.4);
  }
});

test("as loud as asked for: what a band-pass lets through of white noise is what it is reckoned to be", () => {
  // (the filter as the browser has it: the cookbook's, its peak at 0 dB)
  const rate = 48000, f = 1500, q = 0.8, w0 = (2 * Math.PI * f) / rate, al = Math.sin(w0) / (2 * q), a0 = 1 + al, b0 = al / a0, a1 = (-2 * Math.cos(w0)) / a0, a2 = (1 - al) / a0;
  let z1 = 0, z2 = 0, sum = 0, seed = 7;
  const n = 200000, u = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed / 2147483648) * 2 - 1; };
  for (let i = 0; i < n; i++) { const x = u(), y = b0 * x + z1; z1 = z2 - a1 * y; z2 = -b0 * x - a2 * y; sum += y * y; }
  const got = Math.sqrt(sum / n), said = through(f, q, rate);
  assert.ok(Math.abs(db(got / said)) < 1, `${db(got).toFixed(1)} dB, reckoned ${db(said).toFixed(1)}`);
  assert.ok(said < NOISE);
});

test("the song's own level in a band is a tone's root mean square, whatever the file's rate", () => {
  for (const rate of [44100, 48000]) {
    const n = rate * 2, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), tag = (i: number, s: string) => [...s].forEach((c, k) => v.setUint8(i + k, c.charCodeAt(0)));
    tag(0, "RIFF"); tag(8, "WAVE"); tag(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint16(34, 16, true); tag(36, "data"); v.setUint32(40, n * 2, true);
    const f = Math.sqrt(bandEdge(14) * bandEdge(15));
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(3276.7 * Math.sin((2 * Math.PI * f * i) / rate)), true);
    const sp = spectrumOf(buf)!, at = 30 * EQ_BANDS + 14;
    // (a tenth of full scale: -20 dB at its peak, -23 its root mean square)
    assert.ok(Math.abs(sp.heard![at] - HEARD_0 + 23) <= 1, `${rate}: ${sp.heard![at] - HEARD_0}`);
    assert.ok(sp.heard![at - 6] < sp.heard![at] - 40);
  }
});
