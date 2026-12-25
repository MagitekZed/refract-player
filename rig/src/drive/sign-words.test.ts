// The night drive's signs' words (sign-words.ts: docs/DRIVE-WORLD-PLAN.md section 12, phase 6's first step): the
// same words for the same song and sign every time; made-up names that are names (capitals, four to nine letters) and
// never a brand; every sign's word short enough for its sign; Japanese more often on the strip than by the highway and
// on a blade than a board; the grid's streets' names a name or a number and the street's kind, numbered rightly.
import test from "node:test";
import assert from "node:assert/strict";
import { stream } from "./route.ts";
import { signWord, madeUpName, madeUpKana, streetName, roofWord, glyphsOf, placeOf, NOUNS, NOUNS_JP, NOT_NAMES, NOT_IN_NAMES } from "./sign-words.ts";
import { signFont, wordRow, WORD_MAX } from "./sign-font.ts";

const DISTRICTS = ["outskirts", "downtown", "ramp", "highway", "tunnel", "waterfront", "strip"] as const;

test("a sign's word is the same every time for its song and its seed, and not the same for every sign", () => {
  for (const d of DISTRICTS) for (const kind of [0, 1, 2]) for (let seed = 0; seed < 40; seed++) {
    assert.deepEqual(signWord(1234, seed, d, kind), signWord(1234, seed, d, kind));
  }
  const words = new Set(Array.from({ length: 200 }, (_, i) => signWord(99, i, "strip", 0).text));
  assert.ok(words.size > 120, `${words.size} different words on 200 boards`);
  assert.notDeepEqual(Array.from({ length: 20 }, (_, i) => signWord(1, i, "strip", 0).text), Array.from({ length: 20 }, (_, i) => signWord(2, i, "strip", 0).text));
});

test("a made-up name is capitals, four to nine letters, and never a brand", () => {
  const rnd = stream(77);
  for (let i = 0; i < 5000; i++) {
    const w = madeUpName(rnd);
    assert.match(w, /^[A-Z]{4,9}$/);
    assert.ok(!NOT_NAMES.has(w) && !NOT_IN_NAMES.test(w), w);
  }
  const kana = stream(78);
  for (let i = 0; i < 2000; i++) {
    const w = madeUpKana(kana);
    assert.ok(w.length >= 2 && w.length <= 4 && !w.startsWith("ー") && !w.includes("ーー"), w);
  }
});

test("every sign's word fits its sign: a board's 16 letters, a blade's 7, a billboard's a name", () => {
  for (const d of DISTRICTS) for (let seed = 0; seed < 400; seed++) {
    const b = signWord(5, seed, d, 0), bl = signWord(5, seed, d, 1), bb = signWord(5, seed, d, 2);
    assert.ok([...b.text].length <= 16 && b.text.trim() === b.text && b.text.length > 0, b.text);
    assert.ok([...bl.text].length <= 7 && !bl.text.includes(" ") || bl.script === "kana", bl.text);
    assert.ok(bb.script === "kana" || /^[A-Z]{4,9}$/.test(bb.text), bb.text);
    // (a Latin word is the bank's: a made-up name, a noun of its place, or the two)
    if (b.script === "latin") {
      const nouns = NOUNS[placeOf(d)];
      assert.ok(nouns.includes(b.text) || /^[A-Z]{4,9}$/.test(b.text) || nouns.some((n) => b.text.endsWith(` ${n}`)), b.text);
    } else assert.ok([...b.text].every((ch) => /[\u3040-\u30ff\u3400-\u9fff]/.test(ch)), b.text);
  }
});

test("Japanese more often on the strip than by the highway, and on a blade than on a board", () => {
  const share = (d: (typeof DISTRICTS)[number], kind: number) => Array.from({ length: 2000 }, (_, i) => signWord(11, i, d, kind)).filter((w) => w.script === "kana").length / 2000;
  assert.ok(share("strip", 0) > share("highway", 0) + 0.15, `${share("strip", 0)} on the strip, ${share("highway", 0)} by the highway`);
  assert.ok(share("strip", 1) > share("strip", 0) + 0.1, `${share("strip", 1)} on blades, ${share("strip", 0)} on boards`);
  assert.ok(NOUNS_JP.length >= 15);
});

test("a street's name is a name or a number and its kind's word, numbered rightly", () => {
  const seen = new Set<string>();
  for (let id = 0; id < 600; id++) for (const kind of ["avenue", "local", "frontage", "bank"]) {
    const n = streetName(3, id, kind);
    assert.equal(n, streetName(3, id, kind));
    seen.add(n);
    const m = n.match(/^(?:([A-Z]{4,9})|(\d+)(ST|ND|RD|TH)) (AVE|BLVD|ST|WAY|PL|RD|QUAY)$/);
    assert.ok(m, n);
    if (m![2]) {
      const k = Number(m![2]), th = k % 100 >= 11 && k % 100 <= 13 ? "TH" : k % 10 === 1 ? "ST" : k % 10 === 2 ? "ND" : k % 10 === 3 ? "RD" : "TH";
      assert.equal(m![3], th, n);
      assert.equal(kind, "local", n);
    }
    if (kind === "avenue") assert.match(n, / (AVE|BLVD)$/);
  }
  assert.ok(seen.size > 1500, `${seen.size} names for 2400 streets`);
});

test("the font's words: a row each, the same text the same row, cut to the table's width; the glyphs they use", () => {
  const font = signFont();
  const a = wordRow(font, "KORVEX MOTEL"), b = wordRow(font, "ラーメン"), c = wordRow(font, "KORVEX MOTEL");
  assert.equal(a, c);
  assert.notEqual(a, b);
  const long = wordRow(font, "ABCDEFGHIJKLMNOPQRSTUVWXYZ ABCDEFGHIJKLMNOPQRSTUVWXYZ");
  assert.equal([...font.index.keys()][long].length, WORD_MAX);
  assert.deepEqual(glyphsOf(["AB A", "ラー"]), ["A", "B", "ラ", "ー"].sort());
});

test("a roof's row of letters: a word of exactly its letters, capitals, the same every time", () => {
  for (const d of DISTRICTS) for (let seed = 0; seed < 300; seed++) for (const n of [4, 5, 6]) {
    const w = roofWord(8, seed, d, n);
    assert.equal(w, roofWord(8, seed, d, n));
    assert.match(w, new RegExp(`^[A-Z]{${n}}$`));
    assert.ok(!NOT_IN_NAMES.test(w), w);
  }
});
