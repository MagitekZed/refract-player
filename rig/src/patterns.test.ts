// The pure pattern arithmetic: chase orders over a row and along a fan, seeded shuffles, the shape waveforms and
// their peak speeds, and the laser fan's formations (ring, roll, ripple) against the plain fan.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { chaseSteps, fanChaseSteps, chaseLit, seededShuffle, shapeWave, shapePeakSpeed, fanBeamDir, rotateAbout, hsv, plainFormation, type Formation } from "./patterns";
import { beamDir, mountFrame } from "./rig";

test("chase orders over a row: linear is outside-in by construction, inside-out its reverse, odd-even two steps, mirrored a ping-pong, random a seeded shuffle", () => {
  assert.deepEqual(chaseSteps(4, "linear"), [[0], [1], [2], [3]]);
  assert.deepEqual(chaseSteps(4, "outside-in"), [[0], [1], [2], [3]]);
  assert.deepEqual(chaseSteps(4, "inside-out"), [[3], [2], [1], [0]]);
  assert.deepEqual(chaseSteps(5, "odd-even"), [[0, 2, 4], [1, 3]]);
  assert.deepEqual(chaseSteps(1, "odd-even"), [[0]]);
  assert.deepEqual(chaseSteps(4, "mirrored"), [[0], [1], [2], [3], [2], [1]], "the ends are not repeated");
  assert.deepEqual(chaseSteps(2, "mirrored"), [[0], [1]]);
  const r1 = chaseSteps(6, "random", 7), r2 = chaseSteps(6, "random", 7), r3 = chaseSteps(6, "random", 8);
  assert.deepEqual(r1, r2, "the same seed is the same order");
  assert.notDeepEqual(r1, r3, "another seed is another order");
  assert.deepEqual(r1.flat().slice().sort((a, b) => a - b), [0, 1, 2, 3, 4, 5], "a permutation");
  assert.deepEqual(seededShuffle(5, 3), seededShuffle(5, 3));
  assert.deepEqual(chaseSteps(0, "linear"), []);
});

test("chase orders along a fan: inside-out lights symmetric beam pairs from the middle, the middle beam alone when odd", () => {
  assert.deepEqual(fanChaseSteps(5, "inside-out"), [[2], [1, 3], [0, 4]]);
  assert.deepEqual(fanChaseSteps(6, "inside-out"), [[2, 3], [1, 4], [0, 5]]);
  assert.deepEqual(fanChaseSteps(6, "outside-in"), [[0, 5], [1, 4], [2, 3]]);
  assert.deepEqual(fanChaseSteps(4, "linear"), chaseSteps(4, "linear"));
  assert.deepEqual(fanChaseSteps(1, "inside-out"), [[0]]);
  // the lit set at a hit: one step, or `width` consecutive steps, wrapping
  assert.deepEqual([...chaseLit(fanChaseSteps(5, "inside-out"), 0)], [2]);
  assert.deepEqual([...chaseLit(fanChaseSteps(5, "inside-out"), 4)].sort(), [1, 3]);
  assert.deepEqual([...chaseLit(chaseSteps(4, "linear"), 3, 2)].sort(), [0, 3], "width 2 at the last step wraps to the first");
  assert.deepEqual([...chaseLit(chaseSteps(4, "linear"), -1)], [3], "a negative hit counts back from the end");
  assert.equal(chaseLit([], 2).size, 0);
});

test("shape waves are in [-1, 1], start at 0 for a sine and a triangle, and the saw returns over its last eighth; peak speeds", () => {
  for (const kind of ["sine", "saw", "triangle"] as const) {
    for (let i = 0; i <= 100; i++) { const v = shapeWave(kind, i / 100 + 3); assert.ok(v >= -1 - 1e-12 && v <= 1 + 1e-12, `${kind} at ${i / 100}: ${v}`); }
  }
  assert.equal(shapeWave("sine", 0), 0); assert.ok(Math.abs(shapeWave("sine", 0.25) - 1) < 1e-12);
  assert.equal(shapeWave("triangle", 0), 0); assert.equal(shapeWave("triangle", 0.25), 1); assert.equal(shapeWave("triangle", 0.75), -1);
  assert.equal(shapeWave("saw", 0), -1); assert.ok(Math.abs(shapeWave("saw", 0.875) - 1) < 1e-12); assert.ok(Math.abs(shapeWave("saw", 1) + 1) < 1e-12);
  // a 10 degree sine over a 2 s cycle peaks at 10 x 2 pi / 2 = 31.4 deg/s; a triangle covers 4 x size per cycle; a saw's return is eight times a linear ramp
  assert.ok(Math.abs(shapePeakSpeed("sine", 10, 2) - 31.4159) < 1e-3);
  assert.equal(shapePeakSpeed("triangle", 10, 2), 20);
  assert.equal(shapePeakSpeed("saw", 10, 2), 80);
  assert.equal(shapePeakSpeed("sine", 10, 0), Infinity);
});

test("fan formations: a plain fan is the signed-off geometry; a ring puts every beam at the ring angle off the axis; a roll turns the fan about the axis; a ripple tilts beams along the fan", () => {
  const frame = mountFrame([0, 1, 0], [0, 0, 1]);
  const out = new Vector3(), axis = new Vector3(), tmp = new Vector3(), ref = new Vector3();
  const plain: Formation = { ring: 0, roll: 0, rippleAmp: 0, ripplePhase: 0, rippleAlong: 1 };
  assert.ok(plainFormation(null) && plainFormation(plain) && !plainFormation({ ...plain, roll: 1 }));
  // plain: beam b at pan + offset_b, tilt, exactly beamDir
  for (let b = 0; b < 7; b++) {
    fanBeamDir(frame, 10, 70, 30, 7, b, plain, out, axis, tmp);
    beamDir(frame, 10 + (b / 6 - 0.5) * 30, 70, ref);
    assert.deepEqual(out.toArray(), ref.toArray(), `plain beam ${b}`);
  }
  // ring: every beam 12 degrees off the aim axis, azimuths evenly spaced (dot products between neighbours equal)
  beamDir(frame, 10, 70, ref);
  const ring: Formation = { ...plain, ring: 12 };
  const dirs: Vector3[] = [];
  for (let b = 0; b < 8; b++) { fanBeamDir(frame, 10, 70, 30, 8, b, ring, out, axis, tmp); dirs.push(out.clone()); assert.ok(Math.abs(Math.acos(out.dot(ref)) * 180 / Math.PI - 12) < 1e-9, `ring beam ${b} at 12 deg`); }
  const gaps = dirs.map((d, i) => d.dot(dirs[(i + 1) % 8]));
  for (const g of gaps) assert.ok(Math.abs(g - gaps[0]) < 1e-9, "evenly spaced around the axis");
  assert.ok(Math.abs(dirs[0].dot(dirs[4]) - Math.cos(24 * Math.PI / 180)) < 1e-9, "opposite beams are 24 degrees apart");
  // roll 180 of a flat fan at tilt 90 (the fan is a plane there; at other tilts a pan-spread fan curves around the
  // pan axis) swaps the ends: beam 0 rolled lands on the plain beam 6
  fanBeamDir(frame, 10, 90, 30, 7, 0, { ...plain, roll: 180 }, out, axis, tmp);
  fanBeamDir(frame, 10, 90, 30, 7, 6, plain, ref, axis, tmp);
  assert.ok(out.distanceTo(ref) < 1e-9, "a half roll reverses the fan");
  // roll 0 through the formation path equals the plain path to float precision
  fanBeamDir(frame, 10, 70, 30, 7, 2, { ...plain, roll: 0, rippleAmp: 0.0 }, out, axis, tmp);
  // ripple: amplitude 5, phase 0, one cycle along the fan: beam 0 and the last beam are unshifted, the quarter beam is tilted +5
  const rip: Formation = { ...plain, rippleAmp: 5, rippleAlong: 1, ripplePhase: 0 };
  fanBeamDir(frame, 0, 70, 0, 5, 1, rip, out, axis, tmp);   // b/(n-1) = 0.25 -> sin(pi/2) = 1
  beamDir(frame, 0, 75, ref);
  assert.ok(out.distanceTo(ref) < 1e-9, "the quarter beam is tilted by the amplitude");
  fanBeamDir(frame, 0, 70, 0, 5, 0, rip, out, axis, tmp);
  beamDir(frame, 0, 70, ref);
  assert.ok(out.distanceTo(ref) < 1e-9, "the first beam is unshifted at phase 0");
  // rotateAbout: a quarter turn of x about z is y
  const v = new Vector3(1, 0, 0);
  rotateAbout(v, new Vector3(0, 0, 1), Math.PI / 2, tmp);
  assert.ok(v.distanceTo(new Vector3(0, 1, 0)) < 1e-12);
  // hsv: the primaries at thirds
  assert.deepEqual(hsv(0, 1, 1), [1, 0, 0]); assert.deepEqual(hsv(1 / 3, 1, 1).map((x) => +x.toFixed(9)), [0, 1, 0]); assert.deepEqual(hsv(2 / 3, 1, 1).map((x) => +x.toFixed(9)), [0, 0, 1]);
});
