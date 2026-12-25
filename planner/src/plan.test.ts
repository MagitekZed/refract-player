// The planner's own promises: deterministic, seed-structural, pulse follows the kit, structure develops.
import { test } from "node:test";
import assert from "node:assert/strict";
import { plan } from "./plan.ts";
import { barPattern } from "./pulse.ts";
import { serializeSheet } from "./serialize.ts";
import { ELEMENTS, JOBS, JOBS_OF, POSES, type FixtureClass } from "./fixtures.ts";
import type { Cue, CueSheet } from "./cues.ts";
import { synthMap } from "./test-map.ts";

// intro (no kit) / verse / chorus / a quieter bridge / verse / chorus: the bridge keeps the verse off the
// song's floor, so the verse earns a vocabulary of its own
const inBridge = (b: number) => b >= 32 && b < 44;
const inChorus = (b: number) => (b >= 24 && b < 32) || b >= 60;
const song = () => synthMap({
  bars: 76,
  sections: [
    { label: "intro", identity: "A", bar_start: 0, bar_end: 7, loud: -22 },
    { label: "verse", identity: "B", bar_start: 8, bar_end: 23, phraseStarts: [16], loud: -16 },
    { label: "chorus", identity: "C", bar_start: 24, bar_end: 31, loud: -10, up: [["dense, wall-of-sound arrangement", 1.5]] },
    { label: "bridge", identity: "D", bar_start: 32, bar_end: 43, loud: -20 },
    { label: "verse", identity: "B", bar_start: 44, bar_end: 59, phraseStarts: [52], loud: -16 },
    { label: "chorus", identity: "C", bar_start: 60, bar_end: 75, phraseStarts: [68], loud: -9, up: [["dense, wall-of-sound arrangement", 1.5]] },
  ],
  kick: (b) => (b < 8 ? "none" : inChorus(b) ? "16th" : inBridge(b) ? "quarter" : "8th"),
  hats: (b) => (inBridge(b) ? "8th" : "16th"),
  kitActive: (b) => b >= 8,
});

const when = (c: Cue) => `${c.bar}:${c.beat}`;
/** The pump (intensity channel) running over a bar, if any. */
function pumpAt(sheet: CueSheet, bar: number): Cue | undefined {
  return sheet.cues.find((c) => c.action === "pulse" && c.params.channel !== "fan" && c.bar <= bar && c.bar + (c.duration_beats ?? 0) / 4 > bar);
}

test("the same map and seed give byte-identical sheets", () => {
  const a = serializeSheet(plan(song(), 7));
  const b = serializeSheet(plan(song(), 7));
  assert.equal(a, b);
});

test("the seed changes which element enters first and the palette variant, never when anything happens", () => {
  const sheets = [0, 1, 2, 3, 4, 5, 6, 7].map((s) => plan(song(), s));
  const times = (s: CueSheet) => JSON.stringify([...new Set([...s.cues, ...s.camera].map(when))].sort());
  const pulses = (s: CueSheet) => JSON.stringify(s.cues.filter((c) => c.layer === "pulse"));
  const intros = (s: CueSheet) => JSON.stringify(s.looks.map((l) => l.introductions.map((i) => i.bar)));
  for (const s of sheets) {
    assert.equal(times(s), times(sheets[0]), "every cue fires or arrives on the same beats whatever the seed");
    assert.equal(pulses(s), pulses(sheets[0]), "the pulse layer is seed-independent");
    assert.equal(intros(s), intros(sheets[0]), "introductions happen on the same bars whatever the seed");
  }
  const firsts = new Set(sheets.map((s) => s.looks[1].elements[0]));
  const variants = new Set(sheets.map((s) => `${s.looks[2].family}/${s.looks[2].variant}`));
  assert.ok(firsts.size > 1, `the seed should rotate which element enters first, got ${[...firsts]}`);
  assert.ok(variants.size > 1, `the seed should pick the palette variant, got ${[...variants]}`);
});

test("pulse: the kick's subdivision sets the pump rate, bar by bar; a bar without a kit goes still", () => {
  const map = song();
  const sheet = plan(map, 0);
  const pumps = sheet.cues.filter((c) => c.action === "pulse" && c.params.channel !== "fan");
  assert.ok(pumps.length > 0);
  for (const p of pumps) {
    let left = p.duration_beats ?? 0;
    for (let b = p.bar; left > 0; b++) { assert.equal(p.params.subdivision, barPattern(map, b).sub, `bar ${b}`); left -= 4; }
  }
  assert.equal(pumpAt(sheet, 26)?.params.subdivision, 4, "the chorus pumps on sixteenths");
  assert.equal(pumpAt(sheet, 12)?.params.subdivision, 2, "the verse pumps on eighths");
  assert.equal(pumpAt(sheet, 36)?.params.subdivision, 1, "the bridge pumps on quarters");
  assert.equal(pumpAt(sheet, 3), undefined, "the kit-less intro has no pump");
  assert.ok(sheet.cues.every((c) => c.layer !== "pulse" || c.bar >= 8), "nothing pumps, accents or textures the kit-less intro");
  // the fan pump is mechanical: only on eighths and quarters, never on sixteenths
  const fans = sheet.cues.filter((c) => c.action === "pulse" && c.params.channel === "fan");
  assert.ok(fans.length > 0);
  assert.ok(fans.every((f) => (f.params.subdivision as number) <= 2));
  assert.ok(fans.every((f) => f.bar < 24 || f.bar >= 32), "no fan pump under the sixteenth-note choruses");
  // snare accents on 2 and 4, their gain from the measured velocity
  const accents = sheet.cues.filter((c) => c.action === "accent");
  assert.ok(accents.length > 0);
  assert.ok(accents.every((a) => a.beat === 2 || a.beat === 4));
  assert.ok(accents.every((a) => a.params.gain === 0.5), `0.8 velocity earns a 0.5 gain, got ${[...new Set(accents.map((a) => a.params.gain))]}`);
  // hats set the texture rate on the wash where the wash is lit
  const tex = sheet.cues.filter((c) => c.action === "texture");
  for (const t of tex) assert.equal(t.params.rate, barPattern(map, t.bar).hatsRate);
});

test("structure: every section has a look, a louder section earns more elements, phrases introduce one each", () => {
  const sheet = plan(song(), 0);
  assert.equal(sheet.looks.length, 6);
  const [intro, verse, chorus, bridge] = sheet.looks;
  assert.ok(intro.still, "an intro without a kit is still");
  assert.ok(intro.elements.every((e) => e === "truss" || e === "wash"), "a still section uses only the frame and the fill");
  assert.ok(chorus.elements.length > verse.elements.length, `chorus ${chorus.elements.length} > verse ${verse.elements.length}`);
  assert.ok(verse.elements.length > bridge.elements.length, `verse ${verse.elements.length} > bridge ${bridge.elements.length}`);
  assert.ok(verse.elements.length >= 3, `the verse earns a vocabulary of its own, got ${verse.elements}`);
  // the verse has two phrases: the first introduces at the section start, the second at its phrase start
  assert.deepEqual(verse.introductions.map((i) => i.bar).slice(0, 2), [8, 16]);
  // every introduction is a snap to full (or the wash's fill level) on beat 1, with an aim landing on the same beat
  for (const l of sheet.looks) for (const i of l.introductions) {
    const on = sheet.cues.find((c) => c.action === "intensity" && c.bar === i.bar && c.beat === 1 && c.fixtures[0] === i.element);
    assert.ok(on && (on.params.value === 1 || on.params.value === 0.5), `${i.element} enters at bar ${i.bar}`);
  }
});

test("structure: identity letters repeat the frame (element order) and vary the content (palette variant)", () => {
  const sheet = plan(song(), 3);
  const [, v1, c1, , v2, c2] = sheet.looks;
  assert.deepEqual(v2.elements, v1.elements, "the second verse keeps the first verse's element order");
  assert.equal(c2.elements.length >= c1.elements.length, true);
  assert.equal(c2.family, c1.family);
  assert.notEqual(c2.variant, c1.variant, "the second chorus wears the next palette variant");
});

test("structure: a long section keeps introducing (or varying) every eight bars", () => {
  const map = synthMap({ bars: 48, sections: [{ label: "inst", identity: "A", bar_start: 0, bar_end: 47, loud: -10 }], kick: () => "8th" });
  const sheet = plan(map, 0);
  const look = sheet.looks[0];
  const points = [...look.introductions.map((i) => i.bar), ...look.variations.map((v) => v.bar)].sort((a, b) => a - b);
  assert.ok(points.length >= 5, `48 bars with one phrase should develop at least five times, got ${points}`);
  for (let k = 1; k < points.length; k++) assert.ok(points[k] - points[k - 1] <= 8, `no gap longer than eight bars: ${points}`);
  assert.ok(look.elements.length <= ELEMENTS.length);
});

test("aims are jobs and spreads, never positions: every aim names a job its role asks for, a fan, a pose name; the first per class is a preset; creeps name a preset and a fraction", () => {
  const sheet = plan(song(), 2);
  const aims = sheet.cues.filter((c) => c.action === "aim" || c.action === "laser");
  assert.ok(aims.length >= 6, `the plan moves things, got ${aims.length} aims`);
  const seen = new Set<string>();
  for (const a of aims) {
    const cls = a.fixtures[0] as FixtureClass;
    assert.equal(a.fixtures.length, 1);
    assert.ok((JOBS as readonly string[]).includes(a.params.job as string), `${a.bar}: job ${String(a.params.job)}`);
    assert.ok(JOBS_OF[cls].includes(a.params.job as never), `${cls} asked for ${String(a.params.job)}, its jobs are ${JOBS_OF[cls]}`);
    assert.equal(typeof a.params.fan, "number");
    assert.equal(a.params.pan, undefined); assert.equal(a.params.tilt, undefined);
    assert.ok(POSES[cls].some((p) => p.name === a.params.pose && p.job === a.params.job && p.fan === a.params.fan), `${cls} pose ${String(a.params.pose)} is one of its poses`);
    if (cls === "laser") assert.equal(typeof a.params.spread, "number", "a laser aim carries its fan width");
    // a preset (the pose the rig takes before the song) is only ever a class's first aim, when it has no room to travel
    if (a.params.preset === true) assert.ok(!seen.has(cls), `${cls} presets after it has moved`);
    seen.add(cls);
  }
  assert.ok(aims.some((a) => a.params.preset === true), "the first look lands on bar 0 with no room to travel: a preset");
  const creeps = sheet.camera.filter((c) => c.params.move === "creep");
  assert.ok(creeps.length >= 1);
  for (const c of creeps) {
    assert.equal(typeof c.params.preset, "string");
    assert.equal(c.params.toward, 0.12);
    assert.equal(c.params.to, undefined, "a creep names no position: the scene's preset decides");
  }
  assert.equal(sheet.look.laser_power, 12);
});

test("a map with no kit at all is still from end to end", () => {
  const map = synthMap({ bars: 16, kitActive: () => false });
  map.grid.kit_absent = true;
  const sheet = plan(map, 0);
  assert.ok(sheet.cues.every((c) => c.layer !== "pulse"));
  assert.ok(sheet.looks.every((l) => l.still));
});
