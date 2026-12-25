// A crash's sound (game-sound.ts): the song's file read by its bytes, how the muffling comes and goes, and that the song is
// turned down and back up whatever fails.
import test from "node:test";
import assert from "node:assert/strict";
import { MUFFLED, SHUT, STAYS, Sound, bytesOf, muffledAt, samplesOf, wavOf } from "./game-sound.ts";

/** A small WAV file: stereo, 1000 samples a second, a list before its samples as ffmpeg writes one. */
function wav(o: { bits?: number; format?: number } = {}): ArrayBuffer {
  const n = 4000, list = 11, b = new ArrayBuffer(12 + 24 + 8 + list + 1 + 8 + n * 4), v = new DataView(b), tag = (i: number, s: string) => [...s].forEach((c, k) => v.setUint8(i + k, c.charCodeAt(0)));
  tag(0, "RIFF"); tag(8, "WAVE"); tag(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, o.format ?? 1, true); v.setUint16(22, 2, true); v.setUint32(24, 1000, true); v.setUint16(34, o.bits ?? 16, true);
  tag(36, "LIST"); v.setUint32(40, list, true);
  tag(56, "data"); v.setUint32(60, n * 4, true);
  for (let i = 0; i < n; i++) { v.setInt16(64 + i * 4, i, true); v.setInt16(66 + i * 4, -i, true); }
  return b;
}

test("a file's head tells where its samples are, and one that is not 16-bit sound is left alone", () => {
  assert.deepEqual(wavOf(wav()), { rate: 1000, channels: 2, data: 64, bytes: 16000 });
  assert.equal(wavOf(wav({ bits: 24 })), null);
  assert.equal(wavOf(wav({ format: 3 })), null);
  assert.equal(wavOf(new ArrayBuffer(200)), null);
  assert.equal(wavOf(wav().slice(0, 50)), null);
});

test("a second of it is asked for by its bytes, whole samples of every channel, and what is asked for past the end is none", () => {
  const file = wav(), w = wavOf(file)!;
  const [from, to] = bytesOf(w, 1.5, 0.25)!, [l, r] = samplesOf(w, file.slice(from, to + 1));
  assert.deepEqual([from, to - from + 1, l.length], [64 + 6000, 1000, 250]);
  assert.ok(Math.abs(l[0] * 32768 - 1500) < 1e-6 && Math.abs(r[249] * 32768 + 1749) < 1e-6);
  assert.deepEqual(bytesOf(w, 3.9, 1), [64 + 15600, 64 + 15999]);
  assert.equal(bytesOf(w, 4, 1), null);
  assert.deepEqual(bytesOf(w, -1, 0.001), [64, 67]);
});

test("the muffling is there at once, stays, and clears without a step", () => {
  assert.deepEqual([muffledAt(-1), muffledAt(0), muffledAt(SHUT), muffledAt(SHUT + STAYS - 0.01), muffledAt(MUFFLED), muffledAt(Infinity)], [0, 0, 1, 1, 0, 0]);
  for (let a = 0; a < MUFFLED + 0.1; a += 0.005) assert.ok(Math.abs(muffledAt(a + 0.005) - muffledAt(a)) < 0.2);
});

test("with no copy of the second to be had the song is turned down and comes back all the same, and a pause ends it", async () => {
  let at = 1000;
  const real = performance.now.bind(performance);
  performance.now = () => at;
  try {
    const song = { muted: false, paused: false, currentTime: 20 }, s = new Sound("/x.wav", song as unknown as HTMLAudioElement);
    assert.equal(s.loud, 1);
    await s.hit();
    at += 200;
    assert.ok(s.loud > 0.2 && s.loud < 0.4, `${s.loud}`);
    at += 2000;
    assert.equal(s.loud, 1);
    await s.hit(); at += 200; s.quiet();
    assert.equal(s.loud, 1);
    // (nothing of it with the sound off)
    song.muted = true;
    await s.hit(); at += 200;
    assert.equal(s.loud, 1);
    // (nor in the player where it is turned right down, or the song is another view's by now)
    let volume = 0.5;
    const p = new Sound("/x.wav", { ...song, muted: false } as unknown as HTMLAudioElement, () => volume);
    await p.hit(); at += 200;
    assert.ok(p.loud < 0.4);
    volume = 0; at += 2000;
    await p.hit(); at += 200;
    assert.equal(p.loud, 1);
  } finally { performance.now = real; }
});

/** As much of an AudioContext as a passing car's air asks of one: what was started, how loud and from which side. */
class Ctx {
  static made: Ctx[] = [];
  state = "running"; sampleRate = 48000; currentTime = 1; destination = {}; heard: { pan: number; peak: number; at: number; stopped: boolean; end: (() => void) | null }[] = [];
  constructor() { Ctx.made.push(this); }
  private param = (v = 0) => ({ value: v, top: 0, setValueAtTime(x: number) { this.value = x; this.top = Math.max(this.top, x); }, linearRampToValueAtTime(x: number) { this.top = Math.max(this.top, x); }, exponentialRampToValueAtTime() { /* */ }, setTargetAtTime() { /* */ } });
  private node = (o: object) => ({ connect<T>(to: T): T { return to; }, ...o });
  private last: { gain?: { top: number }; pan?: { value: number } } = {};
  createBuffer(_c: number, n: number) { return { duration: 1, getChannelData: () => new Float32Array(n) }; }
  createBiquadFilter() { return this.node({ type: "", Q: this.param(), frequency: this.param() }); }
  createGain() { const gain = this.param(); this.last.gain = gain; return this.node({ gain }); }
  createStereoPanner() { const pan = this.param(); this.last.pan = pan; return this.node({ pan }); }
  createBufferSource() {
    const l = (this.last = {} as Ctx["last"]), h = { pan: 0, peak: 0, at: 0, stopped: false, end: null as (() => void) | null };
    const src = this.node({ buffer: null, loop: false, start: (at: number) => { Object.assign(h, { pan: l.pan!.value, peak: l.gain!.top, at }); this.heard.push(h); }, stop: (at?: number) => { if (at === undefined) h.stopped = true; } });
    return Object.defineProperty(src, "onended", { set: (f: () => void) => { h.end = f; } });
  }
}

test("a car passed close by is heard from its side, over the song's own sound and by its volume; not muted, turned off, told too late, nor through a crash", async () => {
  const g = globalThis as unknown as { AudioContext?: unknown; fetch: unknown }, was = [g.AudioContext, g.fetch];
  g.AudioContext = Ctx; g.fetch = async () => { throw new Error("no file"); };
  try {
    const song = { muted: false, paused: false, currentTime: 20 };
    let volume = 1;
    const s = new Sound("/x.wav", song as unknown as HTMLAudioElement, () => volume), car = (side: -1 | 1, o = {}) => ({ side, kind: "sedan" as const, long: 0.2, row: true, sharp: false, ...o });
    const heard = (f: () => void) => { const h = Ctx.made[Ctx.made.length - 1]?.heard ?? [], n = h.length; f(); return h.slice(n); };
    // (no sound before a key or a press)
    s.pass([car(1)], 10, 10, { lufs: -10 }, 1);
    assert.equal(Ctx.made.length, 0);
    s.wake();
    const one = heard(() => s.pass([car(1)], 11, 11.01, { lufs: -10 }, 1));
    assert.ok(one.length === 1 && one[0].pan > 0 && one[0].peak > 0, JSON.stringify(one));
    const two = heard(() => s.pass([car(-1), car(1)], 13, 13, { lufs: -10 }, 1));
    assert.deepEqual(two.map((x) => Math.sign(x.pan)).sort(), [-1, 1]);
    // (two on one side at one moment are one)
    assert.equal(heard(() => s.pass([car(1), car(1, { row: false })], 15, 15, { lufs: -10 }, 1)).length, 1);
    // (a quieter song's are quieter, and so are those with the player's volume or the setting down)
    const at = (lufs: number | null, share = 1) => { let p = 0; for (let i = 0; i < 40; i++) p += heard(() => s.pass([car(1)], (t += 2), t, { lufs }, share))[0].peak / 40; return p; };
    let t = 20;
    const full = at(-10);
    assert.ok(at(-20) < full / 2.5 && at(null) > 0);
    assert.ok(Math.abs(at(-10, 0.5) / full - 0.5) < 0.05);
    volume = 0.25; assert.ok(Math.abs(at(-10) / full - 0.25) < 0.03); volume = 1;
    // none:
    assert.equal(heard(() => s.pass([car(1)], (t += 2), t, { lufs: -10 }, 0)).length, 0, "the setting off");
    assert.equal(heard(() => s.pass([car(1)], (t += 2), t + 0.3, { lufs: -10 }, 1)).length, 0, "a stutter's");
    song.muted = true; assert.equal(heard(() => s.pass([car(1)], (t += 2), t, { lufs: -10 }, 1)).length, 0, "muted"); song.muted = false;
    volume = 0; assert.equal(heard(() => s.pass([car(1)], (t += 2), t, { lufs: -10 }, 1)).length, 0, "another view's song"); volume = 1;
    const last = heard(() => s.pass([car(1)], (t += 2), t, { lufs: -10 }, 1))[0];
    // (the car beside, passed at the very moment of the crash: a browser's clock stands still between the two)
    const real = performance.now.bind(performance), still = real();
    performance.now = () => still;
    try { void s.hit(); assert.equal(heard(() => s.pass([car(1)], (t += 0.1), t, { lufs: -10 }, 1)).length, 0, "with the crash"); } finally { performance.now = real; }
    assert.equal(last.stopped, true, "a crash ends what is still heard");
    assert.equal(heard(() => s.pass([car(1)], (t += 0.2), t, { lufs: -10 }, 1)).length, 0, "through a crash's wall");
    s.quiet();
    assert.equal(heard(() => s.pass([car(1)], (t += 2), t, { lufs: -10 }, 1)).length, 1);
  } finally { [g.AudioContext, g.fetch] = was; }
});
