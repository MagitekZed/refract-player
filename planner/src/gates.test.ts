// Each gate is proven with teeth: a planned sheet passes, then the bug the gate guards is reintroduced by
// hand and the gate must go red on its own assertion (and no other gate's).
import { test } from "node:test";
import assert from "node:assert/strict";
import { plan } from "./plan.ts";
import { GATES, runGates, GateError } from "./gates.ts";
import type { Cue, CueSheet } from "./cues.ts";
import { synthMap } from "./test-map.ts";

const map = synthMap({
  bars: 32,
  sections: [
    { label: "verse", identity: "A", bar_start: 0, bar_end: 15, phraseStarts: [8], loud: -16 },
    { label: "chorus", identity: "B", bar_start: 16, bar_end: 31, phraseStarts: [24], loud: -10, up: [["aggressive, heavy, brutal music", 2]] },
  ],
  kick: (b) => (b >= 16 ? "16th" : "8th"),
});

const fresh = (): CueSheet => structuredClone(plan(map, 1));

function violations(sheet: CueSheet): string[] {
  try { runGates(sheet, map); return []; } catch (e) { if (e instanceof GateError) return e.violations; throw e; }
}
/** The named gate must go red on its own assertion (other gates may also object: the rules overlap on purpose,
 *  a pump at 2.5 hits a beat is both jitter and off the kit's pattern). */
function expectGate(sheet: CueSheet, gate: string) {
  const v = violations(sheet);
  assert.ok(v.some((m) => m.startsWith(gate + ":")), `expected the ${gate} gate to fail, got:\n${v.join("\n") || "(nothing)"}`);
}

test("a planned sheet passes every gate", () => {
  assert.deepEqual(violations(fresh()), []);
  assert.deepEqual(Object.keys(GATES), ["mirrored-pairs", "no-jitter", "beat-sacred", "lookahead", "motion-limits", "near-black", "kit"]);
});

test("mirrored pairs exact: a cue that addresses one side of a lane is refused", () => {
  const s = fresh();
  const aim = s.cues.find((c) => c.action === "aim" && c.params.preset !== true)!;
  aim.fixtures = ["truss:left"];
  expectGate(s, "mirrored-pairs");
  const s2 = fresh();
  s2.cues.find((c) => c.action === "intensity")!.params.left = 1;
  expectGate(s2, "mirrored-pairs");
});

test("no per-element jitter: a humanise param or a fractional pulse subdivision is refused", () => {
  const s = fresh();
  s.cues.find((c) => c.action === "pulse")!.params.jitter = 0.02;
  expectGate(s, "no-jitter");
  const s2 = fresh();
  s2.cues.find((c) => c.action === "pulse")!.params.subdivision = 2.5;
  expectGate(s2, "no-jitter");
  // two different values for the same class at the same beat
  const s3 = fresh();
  const i = s3.cues.find((c) => c.action === "intensity" && c.params.value === 1)!;
  s3.cues.push({ ...i, params: { value: 0.7 } });
  expectGate(s3, "no-jitter");
});

test("beat-sacred arrivals: a cue off the grid, past the bar's beats or on a bar with no grid is refused", () => {
  const s = fresh();
  s.cues.find((c) => c.action === "intensity")!.beat = 2.37;
  expectGate(s, "beat-sacred");
  const s2 = fresh();
  s2.cues.find((c) => c.action === "intensity")!.beat = 5;
  expectGate(s2, "beat-sacred");
  const s3 = fresh();
  s3.cues.find((c) => c.action === "colour")!.bar = 400;
  expectGate(s3, "beat-sacred");
});

test("lookahead per class: a move given less time than its slew needs, or starting before the previous arrival, is refused", () => {
  const s = fresh();
  const aims = s.cues.filter((c) => c.action === "aim" && c.params.preset !== true && c.fixtures[0] === "truss");
  assert.ok(aims.length >= 1, "the plan moves the truss at least once");
  // a 90 degree pan in one beat at 120 bpm: the spot class needs 0.45 s + 0.25 s, more than the 0.5 s it has
  const a = aims[0];
  a.params.fan = (a.params.fan as number) + 90;
  a.duration_beats = 1;
  const v = violations(s);
  assert.ok(v.some((m) => m.startsWith("lookahead:") && m.includes("needs")), v.join("\n"));
  // a second move that starts before the first one lands
  const s2 = fresh();
  const first = s2.cues.find((c) => c.action === "aim" && c.params.preset !== true)!;
  s2.cues.push({ ...first, params: { ...first.params, pose: "other", fan: (first.params.fan as number) + 10 }, beat: 2, duration_beats: 4 });
  const v2 = violations(s2);
  assert.ok(v2.some((m) => m.startsWith("lookahead:") && m.includes("previous arrival")), v2.join("\n"));
});

test("motion limits: a fan pump on sixteenths (a twitch), a spread outside its range, a pan or tilt, or a job the role never asks for is refused", () => {
  const s = fresh();
  // the chorus kick plays sixteenths, so the planner pumps brightness at 4 and leaves the fan alone; a fan pump there is a twitch
  s.cues.push({ bar: 16, beat: 1, fixtures: ["floor"], action: "pulse", params: { channel: "fan", subdivision: 4, depth: 3 }, duration_beats: 16, easing: "inout", layer: "pulse" });
  expectGate(s, "motion-limits");
  const s2 = fresh();
  s2.cues.find((c) => c.action === "aim")!.params.fan = 120;
  expectGate(s2, "motion-limits");
  // positions are the scene's: a pan or a tilt in an aim is refused
  const s3 = fresh();
  s3.cues.find((c) => c.action === "aim")!.params.tilt = 40;
  expectGate(s3, "motion-limits");
  // a job that is not one of the design doc's five, or one the role's clusters are never asked for
  const s4 = fresh();
  s4.cues.find((c) => c.action === "aim")!.params.job = "ceiling";
  expectGate(s4, "motion-limits");
  const s5 = fresh();
  s5.cues.find((c) => c.action === "aim" && c.fixtures[0] === "truss")!.params.job = "sky";
  expectGate(s5, "motion-limits");
});

test("near-black canvas: a bright wall, thick haze, a full wash or a flood of every class is refused", () => {
  const s = fresh();
  s.cues.find((c) => c.action === "wall")!.params.intensity = 0.8;
  expectGate(s, "near-black");
  const s2 = fresh();
  s2.cues.find((c) => c.action === "haze")!.params.density = 0.2;
  expectGate(s2, "near-black");
  const s3 = fresh();
  s3.cues.push({ bar: 18, beat: 3, fixtures: ["wash"], action: "intensity", params: { value: 1 }, duration_beats: 0, layer: "structure" });
  expectGate(s3, "near-black");
  const s4 = fresh();
  s4.cues.find((c) => c.action === "accent")!.params.gain = 1.2;
  expectGate(s4, "near-black");
});

test("the kit is honoured: a pump at the wrong subdivision, or any pump over a bar whose kit is out, is refused", () => {
  const s = fresh();
  const pump = s.cues.find((c) => c.action === "pulse" && c.params.channel !== "fan" && c.bar >= 16)!;
  assert.equal(pump.params.subdivision, 4, "the chorus pumps on the kick's sixteenths");
  pump.params.subdivision = 2;
  expectGate(s, "kit");

  const stillMap = synthMap({ bars: 16, kitActive: (b) => b < 8, kick: () => "8th" });
  const sheet = structuredClone(plan(stillMap, 0));
  assert.ok(sheet.cues.every((c) => c.layer !== "pulse" || c.bar < 8), "no pulse-layer cue on the still bars");
  const run = sheet.cues.find((c) => c.action === "pulse")!;
  run.duration_beats = 64;      // stretch the pump into the kit-less half
  const v = (() => { try { runGates(sheet, stillMap); return []; } catch (e) { return (e as GateError).violations; } })();
  assert.ok(v.length && v.every((m) => m.startsWith("kit:") && m.includes("kit is out")), v.join("\n"));
});
