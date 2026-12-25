// The long climb and where it ends (reading/sections.ts `climbs`): a build leads somewhere, and the section the band
// lands on is not more of it. The sections here are the shapes of the songs the rule was read from, as the reading
// had them (their bars, their loudness, their level in the song's range, the kit, a roll at the end).
import { test } from "node:test";
import assert from "node:assert/strict";
import { climbs, ARRIVED, type Seg } from "./sections.ts";
import type { SectionFn } from "./types.ts";

const seg = (fn: SectionFn, L: number, lufs: number, level: number, o: Partial<Seg> = {}): Seg => ({
  a: 0, z: 0, L, level, lufs, kit: 1, kick: 1, voice: 1, density: 0.5, band: 0.5, roll: 0, rollEnd: 0, rollRate: 0, rollEndRate: 0,
  rise: 0, firstLufs: lufs, lastLufs: lufs, densityRise: 0, bandRise: 0, chroma: [], lanes: [], register: NaN, vocalsDb: NaN, low: NaN, firstLow: NaN, lastLow: NaN, vpb: 0, label: "", fn, ...o,
});
const read = (segs: Seg[], arrivals = true): string => { const s = segs.map((x) => ({ ...x })); climbs(s, true, arrivals); return s.map((x) => x.fn).join(" "); };

test("a climb ends where the band lands (the owner, of The Metal's bars 35 to 55: \"this song is intense and the guitar and drums are driving ... a lot of guitar and drums that we aren't hitting\"): a quiet interlude and then the full band 9 LU up, the music staying there, are a breakdown and an arrival, not one build; as before with `arrivals` off", () => {
  assert.equal(ARRIVED, 0.75);
  const metal = [
    seg("verse", 13, -7.4, 0.86), seg("chorus", 14, -7.2, 0.9),
    seg("breakdown", 9, -15.6, 0.07, { kit: 0, kick: 0 }),
    seg("drop", 8, -6.6, 0.93, { rollEnd: 2, rollEndRate: 3.7, firstLufs: -5.7, lastLufs: -6.9 }),
    seg("verse", 8, -6.8, 0.92, { firstLufs: -6.6 }), seg("chorus", 4, -7.3, 0.87),
  ];
  assert.equal(read(metal), "verse chorus breakdown drop verse chorus", "the interlude a breakdown, the riff the arrival");
  assert.equal(read(metal, false), "verse chorus build build verse chorus", "before: one build of seventeen bars");
  // Move Along's last chorus out of its quiet bridge (a build already by its own rise): the bridge stays the build
  const along = [seg("chorus", 16, -5, 0.95), seg("build", 8, -13, 0.23, { kit: 0, kick: 0 }), seg("drop", 8, -4.4, 0.94, { rollEnd: 2 }), seg("chorus", 8, -4.2, 0.97)];
  assert.equal(read(along), "chorus build drop chorus");
  assert.equal(read(along, false), "chorus build build chorus");
});

test("a climb that leads somewhere stands whole: its top rolling into a pause (Becoming Insane's anthem, thirty-one bars to the hold and the anti-drop), a pause and then the band, a surge into the next section, a roll stopping dead on the next downbeat", () => {
  const anthem = [
    seg("drop", 16, -7, 0.8),
    seg("breakdown", 4, -15.7, 0.13, { kit: 0.5 }), seg("breakdown", 4, -14.7, 0.21), seg("breakdown", 8, -12.6, 0.38), seg("build", 8, -10.4, 0.55),
    seg("drop", 7, -6.4, 0.89, { rollEnd: 2 }),
    seg("break", 1, -14, 0.2), seg("breakdown", 6, -11, 0.52, { kit: 0, kick: 0 }), seg("verse", 4, -9, 0.69), seg("build", 4, -6.4, 0.89), seg("drop", 16, -5.5, 1),
  ];
  const whole = "drop build build build build build break breakdown verse build drop";
  assert.equal(read(anthem), whole, "the roll runs into the hold: the top is the build's end");
  assert.equal(read(anthem, false), whole);
  // the top without a roll, a hole after it and then the band at about its level: still the build
  const paused = [seg("verse", 16, -8, 0.8), seg("breakdown", 8, -18, 0.1, { kit: 0 }), seg("verse", 8, -9, 0.8), seg("hole", 1, -24, 0), seg("drop", 16, -8.5, 0.85)];
  assert.equal(read(paused), "verse build build hole drop");
  // ... and then nothing of the kind (a hush after the hole): the top was the arrival
  const hushed = [seg("verse", 16, -8, 0.8), seg("breakdown", 8, -18, 0.1, { kit: 0 }), seg("verse", 8, -9, 0.8), seg("hole", 1, -24, 0), seg("breakdown", 16, -16, 0.2, { kit: 0 })];
  assert.equal(read(hushed), "verse breakdown verse hole breakdown");
  assert.equal(read(hushed, false), "verse build build hole breakdown");
  // a surge into the next section (no louder over all, or it would be the climb's top itself): its first bar 3.5 LU
  // over the top's last
  const surge = [seg("chorus", 16, -6, 0.95), seg("breakdown", 8, -18, 0.1, { kit: 0 }), seg("verse", 8, -7, 0.78, { rollEnd: 2, lastLufs: -9 }), seg("chorus", 16, -6.6, 0.9, { firstLufs: -5.5 })];
  assert.equal(read(surge), "chorus build build chorus");
  assert.equal(read(surge.map((x, k) => (k === 3 ? { ...x, firstLufs: -7 } : x))), "chorus breakdown verse chorus", "no surge: the verse was the arrival");
  // a real roll (six hits a second) stopping dead on the next section's downbeat
  const dead = [seg("chorus", 16, -6, 0.95), seg("breakdown", 8, -18, 0.1, { kit: 0 }), seg("verse", 8, -7, 0.9, { rollEnd: 4, rollEndRate: 8, rollRate: 3 }), seg("chorus", 16, -7.2, 0.9, { rollRate: 0.5 })];
  assert.equal(read(dead), "chorus build build chorus");
});

test("the rule takes from a climb, it makes none: sections that were no climb before are none now (Losing My Religion's hushed break and its four-bar climb into the third verse); a climb's own quiet steps stay its build (under ARRIVED, or with no kit); what is left of a climb is a build where it still rises by the song's climb, and its own sections again where it does not", () => {
  const lmr = [seg("chorus", 8, -9, 0.8), seg("breakdown", 4, -17, 0.22), seg("build", 3, -12, 0.66), seg("verse", 16, -9.5, 0.8)];
  assert.equal(read(lmr), "chorus breakdown build verse");
  assert.equal(read(lmr, false), "chorus breakdown build verse", "no roll at its top, no hole after: never a climb");
  // a top under ARRIVED with nothing after it: a build's own step, as before
  const quiet = [seg("chorus", 16, -6, 0.95), seg("breakdown", 8, -18, 0.1, { kit: 0 }), seg("verse", 8, -11, 0.6, { rollEnd: 2 }), seg("verse", 8, -10.8, 0.62)];
  assert.equal(read(quiet), "chorus build build verse");
  // a loud top with no kit in it is no landing of the band
  const bare = [seg("chorus", 16, -6, 0.95), seg("breakdown", 8, -18, 0.1, { kit: 0 }), seg("verse", 8, -7, 0.9, { rollEnd: 2, kit: 0.2 }), seg("verse", 8, -7.1, 0.9)];
  assert.equal(read(bare), "chorus build build verse");
  // 2112: two quiet sections rising 6 LU, then the band: the two are still the build into it
  const rush = [seg("chorus", 16, -8, 0.9), seg("breakdown", 10, -21.2, 0.06, { kit: 0 }), seg("breakdown", 10, -14.9, 0.48, { kit: 0 }), seg("drop", 8, -9.3, 0.85, { rollEnd: 2 }), seg("chorus", 16, -8.9, 0.93)];
  assert.equal(read(rush), "chorus build build drop chorus");
  assert.equal(read(rush, false), "chorus build build build chorus");
  // Thnks fr th Mmrs: verse, louder verse, a breath, verse, chorus: each "climb" one step up to the song's level and
  // nothing after it: verses and choruses again, where the whole song had been one build
  const thnks = [
    seg("intro", 4, -13, 0.1, { kit: 0 }), seg("verse", 8, -10.5, 0.51), seg("verse", 16, -5.6, 0.9, { rollEnd: 2 }), seg("breakdown", 4, -10, 0.46),
    seg("verse", 16, -8.3, 0.64), seg("chorus", 16, -5.5, 0.91, { rollEnd: 2 }), seg("breakdown", 8, -12, 0.12, { kit: 0.25 }), seg("outro", 4, -13, 0, { kit: 0 }),
  ];
  assert.equal(read(thnks), "intro verse verse breakdown verse chorus breakdown outro");
  assert.equal(read(thnks, false), "intro build build build build build breakdown outro");
});
