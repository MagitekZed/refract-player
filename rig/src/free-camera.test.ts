// The free camera (free-camera.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { FreeFlight, FREE, poseFrom, lookOf, houseWorld, isFreeKey, HALL_CEILING, OVER_CROWD, type FreeWorld } from "./free-camera.ts";

const near = (a: number, b: number, eps = 1e-6, what = "") => assert.ok(Math.abs(a - b) <= eps, `${what} ${a} vs ${b}`);
/** an open room, 100 m each way, the floor at 0 */
const open = (o: Partial<FreeWorld> = {}): FreeWorld => ({ min: [-50, 0, -50], max: [50, 50, 50], floor: () => 0, boxes: [], ...o });
/** seconds of flight in steps of 1/60 */
const fly = (f: FreeFlight, s: number) => { for (let k = 0; k < Math.round(s * 60); k++) f.step(1 / 60); };

test("a pose from a camera's place and aim, and back: the wide shot's", () => {
  const p = poseFrom([0, 6, 32], [0, 5.5, -4], 48);
  near(p.yaw, 0, 1e-9, "looking down -z");
  assert.ok(p.pitch < 0 && p.pitch > -0.05);
  const l = lookOf(p, 36.0035);
  near(l[0], 0); near(l[1], 5.5, 1e-3); near(l[2], -4, 1e-3);
  const side = poseFrom([-21, 5, 12], [3, 6, -4], 55);
  const back = poseFrom(side.pos, lookOf(side), side.fov);
  near(back.yaw, side.yaw, 1e-9); near(back.pitch, side.pitch, 1e-9);
});

test("W the way it looks, diving with its tilt; D level to the right, E up; the move eases in and out; Shift faster; only its keys taken", () => {
  const f = new FreeFlight({ pos: [0, 10, 0], yaw: 0, pitch: -0.3, fov: 48 }, open());
  assert.ok(f.key("KeyW", true) && !f.key("KeyG", true) && isFreeKey("ShiftLeft") && !isFreeKey("Space"));
  f.step(1 / 60);
  assert.ok(f.vel[2] < 0 && -f.vel[2] < FREE.speed * 0.2, "it eases in");
  fly(f, 2);
  near(f.vel[2], -FREE.speed * Math.cos(0.3), 0.01, "at speed, along the view"); near(f.vel[1], -FREE.speed * Math.sin(0.3), 0.01, "down with it");
  near(Math.hypot(...f.vel), FREE.speed, 0.01, "no faster for the tilt"); near(f.pose.pos[0], 0, 1e-9);
  assert.ok(f.pose.pos[1] < 8, `it went down: y ${f.pose.pos[1]}`);
  // S backs out the way it came, rising
  const s = new FreeFlight({ pos: [0, 10, 0], yaw: 0, pitch: -0.3, fov: 48 }, open());
  s.key("KeyS", true); fly(s, 2); assert.ok(s.vel[1] > 0 && s.vel[2] > 0, "S back and up");
  // A and D stay level, however it tilts
  const d = new FreeFlight({ pos: [0, 10, 0], yaw: 0, pitch: -0.6, fov: 48 }, open());
  d.key("KeyD", true); fly(d, 2); near(d.vel[0], FREE.speed, 0.01, "D to the right"); near(d.pose.pos[1], 10, 1e-9, "level");
  f.key("KeyW", false);
  const z = f.pose.pos[2]; f.step(1 / 60);
  assert.ok(f.pose.pos[2] < z, "it eases out: still moving a frame after");
  fly(f, 2);
  assert.ok(!f.moving(), "and stops");
  // turned a quarter right, D goes along +z; W and D together no faster than one
  const g = new FreeFlight({ pos: [0, 10, 0], yaw: Math.PI / 2, pitch: 0, fov: 48 }, open());
  g.key("KeyD", true); fly(g, 2); near(g.vel[2], FREE.speed, 0.01, "D to the right"); near(g.vel[0], 0, 0.01);
  g.key("KeyW", true); fly(g, 2); near(Math.hypot(g.vel[0], g.vel[2]), FREE.speed, 0.01, "a diagonal no faster");
  g.release(); g.key("KeyE", true); g.key("ShiftLeft", true); fly(g, 2); near(g.vel[1], FREE.rise * FREE.fast, 0.01, "up, faster");
});

test("a drag turns it, eased after the hand; the tilt stops short of straight up or down; the wheel zooms within the lens's range", () => {
  const f = new FreeFlight({ pos: [0, 10, 0], yaw: 0, pitch: 0, fov: 48 }, open());
  f.turn(100, 0);
  f.step(1 / 60);
  assert.ok(f.pose.yaw > 0 && f.pose.yaw < 100 * FREE.turn * Math.PI / 180, "eased");
  assert.ok(f.moving());
  fly(f, 1);
  near(f.pose.yaw, 100 * FREE.turn * Math.PI / 180, 1e-6, "arrived");
  f.turn(0, -100000); fly(f, 1);
  near(f.pose.pitch, FREE.pitchMax * Math.PI / 180, 1e-6, "no further up than the most");
  f.zoom(-100000); near(f.pose.fov, FREE.fov[0], 1e-9); f.zoom(100000); near(f.pose.fov, FREE.fov[1], 1e-9);
});

test("kept in the hall: inside its walls and under its ceiling, over the floor where it is, out of a box by its nearest face", () => {
  const box = { min: [-1, 0, -1] as [number, number, number], max: [1, 5, 1] as [number, number, number] };
  const w = open({ min: [-10, 0, -10], max: [10, 8, 10], floor: (_x, z) => (z > 0 ? 2 : 0.5), boxes: [box] });
  const f = new FreeFlight({ pos: [0, 7, 5], yaw: Math.PI, pitch: 0, fov: 48 }, w);
  f.key("KeyW", true); fly(f, 5);
  near(f.pose.pos[2], 10 - FREE.radius, 1e-9, "the back wall");
  f.release(); f.key("KeyE", true); fly(f, 5);
  near(f.pose.pos[1], 8 - FREE.radius, 1e-9, "the ceiling");
  f.release(); f.key("KeyQ", true); fly(f, 5);
  near(f.pose.pos[1], 2, 1e-9, "the floor over the house");
  // started inside the box: out by the nearest face
  const g = new FreeFlight({ pos: [0.9, 3, 0], yaw: 0, pitch: 0, fov: 48 }, w);
  near(g.pose.pos[0], 1 + FREE.radius, 1e-9);
});

test("a solid in the way: the camera stops short of it and slides along it", () => {
  // a wall across z = -5, its face to +z
  const solids = { hit: (o: Vector3, d: Vector3, tMax: number, nrm: Vector3) => { if (d.z >= 0) return Infinity; const t = (o.z - -5) / -d.z; if (t < 0 || t > tMax) return Infinity; nrm.set(0, 0, 1); return t; } };
  const f = new FreeFlight({ pos: [0, 5, 0], yaw: Math.atan2(1, 1), pitch: 0, fov: 48 }, open({ solids }));
  f.key("KeyW", true); fly(f, 4);
  assert.ok(f.pose.pos[2] >= -5 + FREE.radius - 1e-6, `not through it: z ${f.pose.pos[2]}`);
  assert.ok(f.pose.pos[0] > 5, `along it: x ${f.pose.pos[0]}`);
});

test("the house: its walls, under the trusses, over the crowd's heads and the stage's floor, off the balconies' slabs", () => {
  const w = houseWorld({ hall: { halfWidth: 24.3, from: -14.3, to: 42.3, height: 18 }, floorY: 0, apronZ: 2, crowdFrom: 4, balcony: { y: 3.25, side: 4.3, back: 3.2, slab: 0.26, front: 1.05, thick: 0.14, from: 2.5 } });
  assert.deepEqual([w.min, w.max], [[-24.3, 0.4, -14.3], [24.3, HALL_CEILING, 42.3]]);
  assert.equal(w.floor(0, 20), OVER_CROWD);
  assert.equal(w.floor(0, -3), 0.6);
  // in a side balcony's slab: out of it, over the deck or under it
  const f = new FreeFlight({ pos: [-22, 3.15, 20], yaw: 0, pitch: 0, fov: 48 }, w);
  assert.ok(f.pose.pos[1] >= 3.25 + FREE.radius - 1e-9 || f.pose.pos[1] <= 3.25 - 0.26 - FREE.radius + 1e-9, `y ${f.pose.pos[1]}`);
  // every house camera stands where the free camera may
  for (const [name, pos] of Object.entries({ wide: [0, 6, 32], mid: [0, 4.8, 24], low: [0, 2.2, 22], crowd: [2.5, 2.05, 17], aerial: [0, 12.6, 33.5], side: [-21, 5, 12], "corner-left": [-21, 5, 34], pit: [0, 1.6, 3.6], reverse: [0, 4.6, -9.5], "wing-left": [-9.5, 2.6, -1.5] } as Record<string, [number, number, number]>)) {
    const g = new FreeFlight({ pos: [...pos], yaw: 0, pitch: 0, fov: 48 }, w);
    assert.deepEqual(g.pose.pos.map((x) => +x.toFixed(6)), pos, name);
  }
});
