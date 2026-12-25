// The audit's three reading fixes (docs/AUDIT-2026-11-11.md): the kit's lanes against the drums stem (a carry through
// bars the lanes lose, and no kit on a faint kickless island), a chorus heard again a key up, and a sung chorus or
// verse returning at a lower bar where the melody repeats. Each on a synthetic song, so the rule is held on its own
// terms, and on the tracks the audit found it on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readSong, type ReadableMap, type Reading } from "./index.ts";
import { barFacts } from "./bars.ts";
import { musicSimilarity, KEY_UP, SAME_MUSIC, type BarSound } from "./sections.ts";
import { loadMap } from "./keys.ts";
import { synthMap } from "../test-map.ts";

/** A synthetic song for the kit's rules, two seconds a bar, with a drums stem envelope and a momentary loudness:
 *   0-7   the kit                        8-9   the lanes dark, the stem at the level it had (the kit carrying on)
 *  10-13  the kit                        14    the lanes dark, the stem up for two beats then silent (a hole)
 *  15-17  no kit                         18-20 two claps a bar, no kick, the stem 18 dB under the kit (an island)
 *  21-22  no kit                         23    one bar of the kit (a boom)        24  its ring: dark lanes, the stem up
 *  25     no kit                         26-31 the kit */
function kitSong(): ReadableMap {
  const lanes = (b: number) => b <= 7 || (b >= 10 && b <= 13) || (b >= 18 && b <= 20) || b === 23 || b >= 26;
  const claps = (b: number) => b >= 18 && b <= 20;
  const map = synthMap({
    bars: 32, bpm: 120, slug: "synth-kit",
    kitActive: lanes,
    kick: (b) => (claps(b) ? "none" : "8th"),
    hats: (b) => (claps(b) ? "none" : "8th"),
  }) as ReadableMap;
  const stem = (b: number, k: number) => (b <= 13 || b === 23 || b === 24 || b >= 26 ? (b === 24 ? -21 : -20) : claps(b) ? -38 : b === 14 ? (k < 10 ? -18.5 : -60) : -60);
  const loud = (b: number, k: number) => (b === 14 ? (k < 10 ? -12 : -40) : stem(b, k) > -30 ? -14 : -40);
  const drums: number[] = [], momentary: number[] = [];
  for (let b = 0; b < 32; b++) for (let k = 0; k < 20; k++) { drums.push(stem(b, k)); momentary.push(loud(b, k)); }
  map.envelopes = { hop_s: 0.1, db: { drums } };
  map.loudness = { hop_s: 0.1, momentary_lufs: momentary };
  for (const t of map.trajectory) t.loudness_lufs = t.i === 14 ? -14 : stem(t.i, 0) > -30 ? -14 : -40;
  return map;
}

test("the kit carries through bars its lanes lose while the drums stem plays on at the level it had", () => {
  const f = barFacts(kitSong());
  assert.ok(f[7].kit && f[10].kit, "the kit either side");
  for (const b of [8, 9]) {
    assert.ok(f[b].kit, `bar ${b}: the lanes are dark, the stem is at the kit's level: the kit carrying on`);
    assert.ok(f[b].kick && f[b].snare && f[b].hats, `bar ${b} carries the last heard bar's pieces`);
  }
});

test("the kit does not carry into a hole, past a single bar of it, or where the stem falls away", () => {
  const f = barFacts(kitSong());
  assert.ok(!f[14].kit, "bar 14 opens at the kit's level and falls silent for two beats: a hole, not the kit");
  assert.ok(f[23].kit, "bar 23 is the kit by its lanes");
  assert.ok(!f[24].kit, "bar 24 is one bar's ring at the stem's level: a boom is not a groove to carry");
  for (const b of [15, 16, 17, 21, 22, 25]) assert.ok(!f[b].kit, `bar ${b}: no lanes and no stem`);
});

test("a short run with no kick and the drums stem far under the kit's level is not the kit arriving", () => {
  const f = barFacts(kitSong());
  for (const b of [18, 19, 20]) {
    assert.equal(f[b].hits.snare, 2, "two claps a bar in the lanes");
    assert.ok(!f[b].kit && !f[b].snare, `bar ${b}: claps 18 dB under the beat with the kit out either side`);
  }
  // the same run with its kick in the lanes is the kit, however quiet its stem: the rule is about a kit with no kick
  const withKick = kitSong();
  for (const b of [18, 19, 20]) { const t = withKick.grid.bars[b].start; (withKick.parts.kick.events as [number, number][]).push([t, 0.9], [t + 1, 0.9]); }
  (withKick.parts.kick.events as [number, number][]).sort((a, b) => a[0] - b[0]);
  const g = barFacts(withKick);
  for (const b of [18, 19, 20]) assert.ok(g[b].kit, `bar ${b} with a kick in it is the kit`);
});

/** Eight bars of a progression, then the same eight `up` semitones higher (the melody with it), sung in the first
 *  `sungBars` bars of each. */
function twoStretches(up: number, sungBars = 8): BarSound[] {
  const roots = [0, 5, 7, 3, 8, 10, 2, 9];
  const at = (root: number, k: number): BarSound => {
    const chroma = new Array(12).fill(0), melody = new Array(12).fill(0), sung = k < sungBars;
    chroma[root % 12] = 1; chroma[(root + 7) % 12] = 0.5;
    const n = Math.hypot(...chroma);
    if (sung) melody[(root + 4) % 12] = 1;
    return { chroma: chroma.map((x) => x / n), melody, lanes: [1, 1, 1, 0.5, sung ? 1 : 0, 0.5, 0.5], lufs: -8 };
  };
  return [...roots.map((r, k) => at(r, k)), ...roots.map((r, k) => at(r + up + 12, k))];
}

test("a chorus heard again a key up is the same music; any other transposition is not", () => {
  const two = twoStretches(2);
  assert.ok(musicSimilarity(two, 0, 7, 8, 15) < SAME_MUSIC, "as it stands, two semitones apart reads as other music");
  const detail = { melody: 0 };
  assert.ok(musicSimilarity(two, 0, 7, 8, 15, KEY_UP, detail) > 0.99, "two semitones up: the same music");
  assert.ok(detail.melody > 0.99, "and its melody with it");
  assert.ok(musicSimilarity(twoStretches(0), 0, 7, 8, 15, KEY_UP) > 0.99, "untransposed: the same music still");
  assert.ok(musicSimilarity(twoStretches(5), 0, 7, 8, 15, KEY_UP) < SAME_MUSIC, "a fourth up is not a key change's lift");
  assert.ok(musicSimilarity(twoStretches(-2), 0, 7, 8, 15, KEY_UP) < SAME_MUSIC, "the later one lower is not one either");
});

test("the melody's likeness counts only where both stretches are sung through half their bars", () => {
  const detail = { melody: 1 };
  musicSimilarity(twoStretches(0, 0), 0, 7, 8, 15, KEY_UP, detail);
  assert.equal(detail.melody, 0, "two unsung stretches have no melody to repeat");
  musicSimilarity(twoStretches(0, 2), 0, 7, 8, 15, KEY_UP, detail);
  assert.equal(detail.melody, 0, "two sung bars of eight are a phrase, not a melody repeating");
  musicSimilarity(twoStretches(0, 4), 0, 7, 8, 15, KEY_UP, detail);
  assert.ok(detail.melody > 0.99, "sung through half: the melody counts, over the sung bars");
});

const at = (r: Reading, bar: number) => r.sections.find((s) => s.bars[0] === bar);
const inside = (r: Reading, bar: number) => r.sections.find((s) => bar >= s.bars[0] && bar <= s.bars[1])!;

test("Get Lucky: the intro's kit holds, the breakdown is without the kit, and the kit comes in on the band's return", (t) => {
  const map = loadMap("get-lucky");
  if (!map) return t.skip("maps/get-lucky.json not present");
  const r = readSong(map);
  for (const b of [3, 4]) assert.ok(r.bars[b].kit, `bar ${b}: the drums stem plays on where the lanes go dark`);
  for (let b = 76; b <= 86; b++) assert.ok(!r.bars[b].kit, `bar ${b}: the breakdown (claps 19.5 dB under the beat are not the kit)`);
  for (let b = 77; b <= 86; b++) assert.ok(!["chorus", "verse", "drop"].includes(inside(r, b).fn), `bar ${b} reads ${inside(r, b).fn}: no chorus inside the breakdown`);
  const kitIn = r.levels.filter((l) => l.type === "enter" && l.lane === "kit" && l.bar >= 76 && l.bar <= 90).map((l) => l.bar);
  assert.deepEqual(kitIn, [87], "the kit comes in once, on the fill into the band's return");
  assert.ok(!r.levels.some((l) => l.lane === "kit" && l.bar >= 1 && l.bar <= 8), "and never leaves in the intro");
});

test("Once Upon a Time: the kit holds through the opening where its lanes come and go", (t) => {
  const map = loadMap("once-upon-a-time");
  if (!map) return t.skip("maps/once-upon-a-time.json not present");
  const r = readSong(map);
  const out = r.bars.filter((b) => b.i >= 5 && b.i <= 46 && !b.kit).map((b) => b.i);
  assert.deepEqual(out, [], "the drums stem never leaves its level from bar 5 to 46");
});

test("Sandstorm and Becoming Insane: a boom's ring and a hole are not the kit carrying on", (t) => {
  const ss = loadMap("sandstorm"), bi = loadMap("becoming-insane");
  if (!ss || !bi) return t.skip("maps not present");
  const r = readSong(ss);
  assert.ok(r.bars[72].kit && !r.bars[73].kit, "Sandstorm 72 is a boom in the lanes, 73 its ring");
  for (let b = 66; b <= 71; b++) assert.ok(!r.bars[b].kit, `Sandstorm ${b}: the breakdown`);
  assert.deepEqual(readSong(bi).holes, [80], "Becoming Insane keeps its hole at 80: two silent beats in a bar that opens on a hit");
});

test("Amaranth: the last choruses are the chorus a key up, and the last one is its third return", (t) => {
  const map = loadMap("amaranth");
  if (!map) return t.skip("maps/amaranth.json not present");
  const r = readSong(map);
  const [c1, c2, drop, last] = [38, 62, 102, 110].map((b) => at(r, b));
  assert.ok(c1 && c2 && drop && last, "the choruses at 38, 62, 102 and 110");
  assert.equal(c2!.music, c1!.music);
  assert.equal(drop!.music, c1!.music, "the chorus arriving as the drop, two semitones up");
  assert.equal(last!.music, c1!.music, "and the last chorus");
  assert.deepEqual([c1!.ret, c2!.ret, drop!.ret, last!.ret], [0, 1, 2, 3], "each return counted: the last is the fullest");
});

test("One: its three choruses are one chorus growing, its two verses one verse", (t) => {
  const map = loadMap("one");
  if (!map) return t.skip("maps/one.json not present");
  const r = readSong(map);
  const ch = [54, 77, 96].map((b) => at(r, b)), vs = [39, 64].map((b) => at(r, b));
  assert.ok(ch.every((s) => s?.fn === "chorus") && vs.every((s) => s?.fn === "verse"));
  assert.deepEqual(ch.map((s) => s!.music), [ch[0]!.music, ch[0]!.music, ch[0]!.music], "one chorus");
  assert.deepEqual(ch.map((s) => s!.ret), [0, 1, 2], "growing");
  assert.equal(vs[1]!.music, vs[0]!.music, "one verse");
});

test("One: a return the wider rules find leaves the later letters their names (the planner's draws are keyed by them)", (t) => {
  const map = loadMap("one");
  if (!map) return t.skip("maps/one.json not present");
  const r = readSong(map);
  // the letters the reading gave these sections before the audit: finding that the choruses at 77 and 96 and the verse
  // at 64 are returns must not rename them, or every look after bar 64 would be drawn again
  const names: [number, string][] = [[85, "J"], [104, "M"], [124, "O"], [140, "Q"], [162, "R"], [183, "S"], [192, "T"]];
  for (const [bar, music] of names) assert.equal(at(r, bar)?.music, music, `the section at ${bar} keeps its letter`);
});

test("In Da Club: stretches that share their chords and not their melody are not one chorus", (t) => {
  const map = loadMap("in-da-club");
  if (!map) return t.skip("maps/in-da-club.json not present");
  const r = readSong(map);
  const hook = at(r, 6), rapped = at(r, 14), back = at(r, 54);
  assert.ok(hook && rapped && back);
  assert.notEqual(rapped!.music, hook!.music, "14-21 is rapped over the hook's chords: another music");
  assert.equal(back!.music, hook!.music, "the hook itself returns at 54");
});
