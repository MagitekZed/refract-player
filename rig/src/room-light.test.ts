// The room's own light (src/room-light.ts): where a ray ends on the hall's box, a lamp's light gathered by the plan's
// cells (what its surface gives back from where it lands, what the haze scatters from the middle of the beam), the
// lasers' beams with them, the lamps that reach the hall listed, and the light a surface takes from the cells.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { Vector3, Vector4 } from "three";
import { LightBuffer } from "./lights.ts";
import { float } from "three/tsl";
import { RoomLight, ROOM_LIGHT, ZONES, zoneOf, boxEnd, cellOf, litByRoom, litByReach, type HallBox } from "./room-light.ts";

const box: HallBox = { halfW: 24, zFrom: -14, zTo: 42, floorY: 0, roofY: 20, crowd: { halfW: 22, zFrom: 4, zTo: 41 } };
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;
/** a lamp at `at` aimed along `dir`, its half-angle's tangent, its light toward any one direction in each colour */
function lamp(lights: LightBuffer, i: number, at: [number, number, number], dir: [number, number, number], tan: number, rgb: [number, number, number]) {
  const d = V(...dir).normalize();
  lights.data[i * 3].set(at[0], at[1], at[2], tan); lights.data[i * 3 + 1].set(d.x, d.y, d.z, 0.2); lights.data[i * 3 + 2].set(rgb[0], rgb[1], rgb[2], 0);
  lights.countNode.value = Math.max(lights.countNode.value as number, i + 1);
}
/** a light buffer with no lamp lit (the rig's own count is the scene's) */
const bare = () => { const l = new LightBuffer(); l.countNode.value = 0; return l; };
const solid = (tan: number) => 2 * Math.PI * (1 - 1 / Math.sqrt(1 + tan * tan));
const cells = (r: RoomLight) => Array.from({ length: r.count }, (_, c) => ({ at: r.data[c * 2].toArray().slice(0, 3), rgb: r.data[c * 2 + 1].toArray().slice(0, 3) }));
const lum = (c: number[]) => c[0] + c[1] + c[2];
/** every cell's light as metered, summed (before the room light's level and its ceiling) */
const metered = (r: RoomLight) => Array.from({ length: r.count }, (_, c) => r.metered(c)).reduce((s, m) => [s[0] + m[0], s[1] + m[1], s[2] + m[2]], [0, 0, 0]);

test("where a ray ends on the hall's box: the floor, the crowd's patch of it, a wall, the roof; the distance to it and the face's normal into the room", () => {
  const n = V(0, 0, 0);
  let e = boxEnd(V(0, 10, -5), V(0, -1, 0), box, n);
  assert.ok(e.face === "floor" && near(e.t, 10) && n.equals(V(0, 1, 0)), "straight down onto the deck");
  e = boxEnd(V(0, 10, 20), V(0, -1, 0), box, n);
  assert.ok(e.face === "crowd" && near(e.t, 10), "straight down onto the crowd");
  assert.equal(boxEnd(V(23, 10, 20), V(0, -1, 0), box).face, "floor", "the floor beside the crowd");
  assert.equal(boxEnd(V(0, 10, 20), V(0, -1, 0), { ...box, crowd: null }).face, "floor", "a hall with no crowd");
  e = boxEnd(V(0, 10, 0), V(0, 1, 0), box, n);
  assert.ok(e.face === "roof" && near(e.t, 10) && n.equals(V(0, -1, 0)), "up to the roof");
  for (const [d, t, nn] of [[V(1, 0, 0), 24, V(-1, 0, 0)], [V(-1, 0, 0), 24, V(1, 0, 0)], [V(0, 0, 1), 42, V(0, 0, -1)], [V(0, 0, -1), 14, V(0, 0, 1)]] as const) {
    e = boxEnd(V(0, 10, 0), d, box, n);
    assert.ok(e.face === "wall" && near(e.t, t) && n.equals(nn), `a wall along ${d.toArray()}`);
  }
  // the nearest face wins: a ray down and out meets the floor before the far wall, a shallow one the wall first
  assert.equal(boxEnd(V(0, 5, 0), V(1, -1, 0).normalize(), box).face, "floor");
  assert.equal(boxEnd(V(0, 5, 0), V(1, -0.1, 0).normalize(), box).face, "wall");
  // a ray with no face ahead of it (from outside the hall, heading away): no distance, not one behind it
  assert.equal(boxEnd(V(-30, 5, 0), V(-1, 0, 0), box).t, 0);
  assert.equal(boxEnd(V(0, 30, 0), V(0, 1, 0), box).t, 0);
  // written into what it is handed
  const out = { t: 0, face: "wall" as const };
  assert.equal(boxEnd(V(0, 10, 0), V(0, 1, 0), box, undefined, out), out);
});

test("the plan's cells: across then deep, a point outside held to the edge cell", () => {
  const [nx, nz] = ROOM_LIGHT.cells;
  assert.equal(cellOf(-23.9, -13.9, box), 0);
  assert.equal(cellOf(23.9, -13.9, box), nx - 1);
  assert.equal(cellOf(-23.9, 41.9, box), (nz - 1) * nx);
  assert.equal(cellOf(0, -5, box), Math.floor(nx / 2));
  assert.equal(cellOf(-99, 99, box), (nz - 1) * nx, "outside: the edge cell");
  assert.equal(cellOf(0, 14.001, box), 2 * nx + Math.floor(nx / 2), "the third row starts halfway down a hall four rows deep");
});

test("a lamp metered: its light gathered in the cell it lands in, from between the middle of its beam and its landing, in its colour; what the floor gives back and what the haze scatters; twice the lamp twice the light; switched off, dark", () => {
  const lights = bare(), room = new RoomLight(box, lights.capacity);
  const tan = 0.02;
  lamp(lights, 0, [0, 10, -5], [0, -1, 0], tan, [100, 50, 0]);
  room.meter(lights);
  const lit = cells(room).map((c, i) => ({ ...c, i })).filter((c) => lum(c.rgb) > 0);
  assert.equal(lit.length, 1, "one cell lit");
  assert.equal(lit[0].i, cellOf(0, -5, box), "the cell under the lamp");
  // a narrow beam straight down 10 m: the haze scatters 10 x air of it every way, the floor gives back its share of the rest upward
  const air = ROOM_LIGHT.air * 10, power = 100 * solid(tan);
  const want = power * (air / (4 * Math.PI) + ((1 - air) * ROOM_LIGHT.back.floor) / (2 * Math.PI)), got = room.metered(lit[0].i);
  assert.ok(Math.abs(got[0] / want - 1) < 0.01, `the light: ${got[0].toFixed(6)} for ${want.toFixed(6)}`);
  // on the surfaces: times the room light's level, eased toward a cell's ceiling (a little light is all there)
  const k = ROOM_LIGHT.gain / (1 + (0.2126 * got[0] + 0.7152 * got[1] + 0.0722 * got[2]) / ROOM_LIGHT.most);
  assert.ok(near(lit[0].rgb[0], got[0] * k, 1e-12) && near(lit[0].rgb[1], got[1] * k, 1e-12) && k > ROOM_LIGHT.gain * 0.999, "the level, and next to nothing off a small light");
  assert.ok(near(lit[0].rgb[1], lit[0].rgb[0] / 2, 1e-9) && lit[0].rgb[2] === 0, "in the lamp's colour");
  const wAir = air / (4 * Math.PI), wBack = ((1 - air) * ROOM_LIGHT.back.floor) / (2 * Math.PI), high = (wAir * 5 + wBack * ROOM_LIGHT.lift) / (wAir + wBack);
  assert.ok(near(lit[0].at[0], 0, 0.01) && near(lit[0].at[2], -5, 0.01) && near(lit[0].at[1], high, 0.01) && high > ROOM_LIGHT.lift + 0.2, `between the landing (lifted off the floor) and the beam's middle: ${lit[0].at[1].toFixed(2)} m up for ${high.toFixed(2)}`);
  assert.ok(room.reached === 0 && room.counts.every((c) => c === 0), "it reaches no wall");
  // twice the lamp
  lamp(lights, 0, [0, 10, -5], [0, -1, 0], tan, [200, 100, 0]);
  room.meter(lights);
  assert.ok(near(room.metered(lit[0].i)[0], got[0] * 2, 1e-12));
  // a room full of light: a cell's light held under its ceiling, its colour kept
  lamp(lights, 0, [0, 10, -5], [0, -1, 0], tan, [4e6, 2e6, 0]);
  room.meter(lights);
  const full = cells(room)[lit[0].i].rgb, raw = room.metered(lit[0].i);
  assert.ok(0.2126 * raw[0] + 0.7152 * raw[1] > ROOM_LIGHT.most * 3, "well past the ceiling as metered");
  assert.ok(0.2126 * full[0] + 0.7152 * full[1] < ROOM_LIGHT.most * ROOM_LIGHT.gain && 0.2126 * full[0] + 0.7152 * full[1] > ROOM_LIGHT.most * ROOM_LIGHT.gain * 0.7, "under it, and near it");
  assert.ok(near(full[1] / full[0], 0.5, 1e-9) && full[2] === 0, "its colour kept");
  // the same lamp over the crowd: the crowd gives back less than the deck
  lamp(lights, 0, [0, 10, 20], [0, -1, 0], tan, [100, 50, 0]);
  room.meter(lights);
  const over = cells(room)[cellOf(0, 20, box)].rgb[0];
  assert.ok(over < lit[0].rgb[0] && over > 0, `over the crowd ${over.toFixed(4)} against the deck's ${lit[0].rgb[0].toFixed(4)}`);
  assert.ok(lum(cells(room)[lit[0].i].rgb) === 0, "and the stage's cell dark again: each frame metered afresh");
  // a lamp that is dark is not metered; the room's light off: every cell dark
  lamp(lights, 0, [0, 10, 20], [0, -1, 0], tan, [0, 0, 0]);
  room.meter(lights);
  assert.ok(cells(room).every((c) => lum(c.rgb) === 0));
  lamp(lights, 0, [0, 10, 20], [0, -1, 0], tan, [100, 50, 0]);
  room.enabled = false; room.meter(lights);
  assert.ok(cells(room).every((c) => lum(c.rgb) === 0), "off");
});

test("a wide lamp's light is spread over where it lands: a ring of rays round its axis, the cells either side lit too; two lamps in one cell gathered at the brighter one's side", () => {
  const lights = bare(), room = new RoomLight(box, lights.capacity);
  // a wash over the middle of the house, wide enough to cross the cells' edges
  lamp(lights, 0, [0, 14, 20], [0, -1, 0], Math.tan((55 * Math.PI) / 180), [10, 10, 10]);
  room.meter(lights);
  const lit = cells(room).filter((c) => lum(c.rgb) > 0).length;
  assert.ok(lit >= 5, `${lit} cells lit by one wide lamp`);
  const mid = cells(room)[cellOf(0, 20, box)], left = cells(room)[cellOf(-20, 20, box)], right = cells(room)[cellOf(20, 20, box)];
  assert.ok(lum(mid.rgb) > lum(left.rgb) && near(lum(left.rgb), lum(right.rgb), 1e-9) && lum(left.rgb) > 0, "the middle the most, the sides alike");
  // two narrow lamps in one cell: the cell's light stands nearer the brighter
  const two = bare(), r2 = new RoomLight(box, two.capacity);
  lamp(two, 0, [-4, 10, -8], [0, -1, 0], 0.02, [300, 300, 300]);
  lamp(two, 1, [4, 10, -8], [0, -1, 0], 0.02, [100, 100, 100]);
  r2.meter(two);
  const c = cells(r2)[cellOf(0, -8, box)];
  assert.ok(near(c.at[0], -2, 0.05), `the two gathered at x ${c.at[0].toFixed(2)}: three parts to one`);
});

test("the lamps that reach the hall are listed by the surface they reach (the roof, the wall at each side, the back wall): one aimed at the roof, one at a wall, one whose edge alone meets a wall, a wide one on several; not one that lands whole on the floor, a dark one, or one aimed at the wall behind the stage; no more to a surface than there is room for", () => {
  // which surface a face is, by its normal into the room
  assert.deepEqual([[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, -1], [0, 0, 1], [0, 1, 0]].map(([x, y, z]) => zoneOf({ x, y, z })), [0, 1, 2, 3, -1, -1]);
  assert.equal(ZONES, 4);
  const lights = bare(), room = new RoomLight(box, lights.capacity);
  lamp(lights, 0, [0, 10, -5], [0, -1, 0], 0.05, [5, 5, 5]);        // the floor
  lamp(lights, 1, [0, 10, 0], [0, 1, 0.2], 0.05, [1, 2, 3]);        // the roof
  lamp(lights, 2, [0, 10, 0], [1, -0.05, 0], 0.05, [4, 4, 4]);      // the wall at +x
  lamp(lights, 3, [-20, 6, 10], [-0.5, -1, 0], 0.15, [6, 6, 6]);    // the floor by the wall at -x: its edge alone on the wall (the ring that carries its light lands on the floor)
  lamp(lights, 4, [0, 10, 5], [0, 1, 0.1], 0.05, [0, 0, 0]);        // dark, and aimed at the roof
  lamp(lights, 5, [0, 6, 30], [0, 0.1, 1], 0.05, [2, 2, 2]);        // the back wall
  lamp(lights, 6, [0, 8, 0], [0, 0.05, -1], 0.05, [3, 3, 3]);       // the wall behind the stage
  lamp(lights, 7, [20, 17, 38], [0.3, 1, 0.3], 1.2, [1, 1, 1]);     // wide, high in the back corner: the roof and two walls
  lamp(lights, 8, [0, 10, 14], [0, 1, 0], 6, [1, 1, 1]);            // straight up and so wide its whole edge is on the walls: the roof by its axis alone
  room.meter(lights);
  assert.deepEqual([0, 1, 2, 3].map((z) => room.listed(z)), [[1, 7, 8], [3, 8], [2, 7, 8], [5, 7, 8]], "the roof's, the wall at -x's, the wall at +x's, the back wall's");
  assert.equal(room.reached, 6, "six lamps reach a surface of the hall");
  assert.deepEqual(room.counts, [3, 2, 3, 3, 0], "how many each has; a part that takes no pool, none");
  // (the edge alone: the lamp by the wall lands its own light on the floor)
  const byWall = new RoomLight(box, lights.capacity), one = bare();
  lamp(one, 0, [-20, 6, 10], [-0.5, -1, 0], 0.15, [6, 6, 6]);
  byWall.meter(one);
  assert.deepEqual([byWall.listed(1), byWall.reached], [[0], 1]);
  assert.equal(room.cap, lights.capacity);
  // the roof gives back its own share, from under the roof
  const up = cells(room)[cellOf(0, 2, box)];
  assert.ok(up.rgb[2] > up.rgb[0], "the roof's lamp's colour in the cell it lands in");
  // listed even with the room's light off (the hall still takes the lamps' own pools); afresh each frame
  room.enabled = false; room.meter(lights);
  assert.deepEqual([0, 1, 2, 3].map((z) => room.listed(z)), [[1, 7, 8], [3, 8], [2, 7, 8], [5, 7, 8]]);
  lamp(lights, 7, [20, 17, 38], [0.3, 1, 0.3], 1.2, [0, 0, 0]);
  room.meter(lights);
  assert.deepEqual([room.listed(0), room.reached], [[1, 8], 5]);
  // room for one a surface: one listed for each, the first it meets
  const small = new RoomLight(box, 1);
  lamp(lights, 7, [20, 17, 38], [0.3, 1, 0.3], 1.2, [1, 1, 1]);
  small.meter(lights);
  assert.deepEqual([0, 1, 2, 3].map((z) => small.listed(z)), [[1], [3], [2], [5]]);
  assert.equal(small.reach.length, ZONES);
});

test("the lasers' beams are metered with the lamps: a beam that ends on the crowd glows from there and from its middle, one that runs out of the room from the wall it meets; ROOM_LIGHT.laser of its power", () => {
  const lights = bare(), room = new RoomLight(box, lights.capacity);
  const beam = (o: [number, number, number], d: [number, number, number], len: number, rgb: [number, number, number]) => { const n = V(...d).normalize(); return [new Vector4(o[0], o[1], o[2], 0.02), new Vector4(n.x, n.y, n.z, len), new Vector4(rgb[0], rgb[1], rgb[2], 0)]; };
  // from the deck's front out over the crowd, ending on a head 20 m out
  const onCrowd = beam([0, 6, 1], [0, -0.2, 1], 20.4, [0, 9, 0]);
  room.meter(lights, { data: onCrowd, count: 1 });
  const lit = cells(room).filter((c) => lum(c.rgb) > 0);
  assert.ok(lit.length >= 1 && lit.every((c) => c.rgb[0] === 0 && c.rgb[2] === 0 && c.rgb[1] > 0), "in the beam's green");
  const air = ROOM_LIGHT.air * 20.4, want = 9 * ROOM_LIGHT.laser * (air / (4 * Math.PI) + ((1 - air) * ROOM_LIGHT.back.crowd) / (2 * Math.PI));
  assert.ok(Math.abs(metered(room)[1] / want - 1) < 1e-9, "what the haze scatters and the crowd gives back");
  // the same beam run on to the back wall: further, the wall's share
  const out = beam([0, 6, 1], [0, 0.05, 1], 80, [0, 9, 0]);
  room.meter(lights, { data: out, count: 1 });
  const far = cells(room).map((c, i) => ({ ...c, i })).filter((c) => lum(c.rgb) > 0);
  assert.ok(far.some((c) => c.i >= (ROOM_LIGHT.cells[1] - 1) * ROOM_LIGHT.cells[0]), "light in the hall's last row of cells: the back wall's");
  assert.ok(room.reached === 0 && [0, 1, 2, 3].every((z) => room.listed(z).length === 0), "a laser's beam is no lamp of the lists");
  // a beam the hall's length: the haze takes no more than its most of it
  const long = beam([-23, 3, -13], [46, 0, 54], 200, [0, 9, 0]), run = Math.hypot(46, 54);
  assert.ok(ROOM_LIGHT.air * run > ROOM_LIGHT.airMost, "long enough to pass the cap");
  room.meter(lights, { data: long, count: 1 });
  const capped = 9 * ROOM_LIGHT.laser * (ROOM_LIGHT.airMost / (4 * Math.PI) + ((1 - ROOM_LIGHT.airMost) * ROOM_LIGHT.back.wall) / (2 * Math.PI));
  assert.ok(Math.abs(metered(room)[1] / capped - 1) < 1e-9, "the haze's share capped, the wall's of the rest");
  // none given: none metered
  room.meter(lights, null);
  assert.ok(cells(room).every((c) => lum(c.rgb) === 0));
});

test("what a surface takes of the room's light: more the nearer, falling off gently (a cell's light is the whole cell's), some of it round a surface turned from it and none on one turned right away; the shader's sum is the same", () => {
  const lights = bare(), room = new RoomLight(box, lights.capacity);
  lamp(lights, 0, [0, 10, -5], [0, -1, 0], 0.02, [1000, 1000, 1000]);
  room.meter(lights);
  const up = V(0, 1, 0);
  const at = (x: number, z: number, n = up) => room.at(V(x, 0, z), n).x;
  assert.ok(at(3, -5) > at(12, -5) && at(12, -5) > at(24, -5) && at(24, -5) > at(0, 40) && at(0, 40) > 0, "falling off with distance, never to nothing");
  assert.ok(at(3, -5) / at(24, -5) < 12, `gently: ${(at(3, -5) / at(24, -5)).toFixed(1)} times from 3 m to 24 m`);
  // a floor beside a low light: lit though the light is nearly level with it (the wrap); a ceiling above it lit more
  const light = V(...(cells(room)[cellOf(0, -5, box)].at as [number, number, number]));
  const beside = room.at(V(6, 0, -5), up).x, facing = room.at(V(6, 0, -5), light.clone().sub(V(6, 0, -5)).normalize()).x, away = room.at(V(6, 0, -5), V(6, 0, -5).sub(light).normalize()).x;
  assert.ok(facing > beside && beside > facing * 0.3 && away === 0, `facing ${facing.toFixed(5)}, level ${beside.toFixed(5)}, turned away ${away}`);
  const d2 = light.distanceToSquared(V(6, 0, -5));
  const whole = cells(room)[cellOf(0, -5, box)].rgb[0] / (d2 + ROOM_LIGHT.soft ** 2);
  assert.ok(Math.abs(facing / whole - 1) < 1e-4, `strength over the distance squared and the softening: ${facing} for ${whole}`);
  // the nodes are made, for a number's albedo and a node's
  assert.ok(litByRoom(room)(0.2) && litByReach(lights, room)(0.2, float(1)));
});

test("the room's light on the page and in the scene: metered after the lights are written, the lasers with them; a scene's hall its box; the floor gives back its own albedo; the floor, the crowd, the steel and the hall take it unless `?ambient=0`, the hall drawn unless `?hall=0`", () => {
  const main = fs.readFileSync(new URL("./main.ts", import.meta.url), "utf-8"), scene = fs.readFileSync(new URL("./scene.ts", import.meta.url), "utf-8");
  assert.match(main, /const roomLight = hallPiece \? new RoomLight\(hallBox\(hallPiece, sceneFile\.stage\.floorY, CROWD\.on \? \{ halfW: CROWD\.halfW, zFrom: CROWD\.zFrom, zTo: CROWD\.zTo \} : null\), lights\.capacity, params\.get\("screens"\) !== "0" && params\.get\("screenglow"\) !== "0" \? 2 : 0\) : null;/);
  assert.match(main, /if \(roomLight\) roomLight\.enabled = params\.get\("ambient"\) !== "0";/);
  assert.match(main, /lights\.commit\(\);\n[^\n]*\n\s*roomLight\?\.meter\(lights, laserBuf\.enabled \? laserBuf : null(, screenMeter [^\n]*)?\);/);
  // (`?cam=<preset>`: the show from one of the scene's cameras throughout, for the bench)
  assert.ok(main.includes('manualCamera: (params.get("cam") && params.get("cam")! in sceneFile.cameras ? params.get("cam") : null) as string | null'));
  // the deck: its albedo is what the floor gives back
  const deck = /floorMat\.emissiveNode = ambient \? shaded\(([0-9.]+)\)\.add\(ambient\(\1\)\) : shaded\(\1\);/.exec(scene);
  assert.ok(deck && Number(deck[1]) === ROOM_LIGHT.back.floor, "the deck's albedo");
  assert.match(scene, /const ambient = roomLight\?\.enabled \? litByRoom\(roomLight\) : null;/);
  assert.match(scene, /const crowdLit = ambient \? \(a: any\) => litByBeams\(a\)\.add\(vertexStage\(ambient\(1\)\)\.mul\(a\)\.mul\(CROWD_ROOM\)\) : litByBeams;\n[^\n]*\n\s*if \(CROWD\.figures\) \{\n\s*this\.crowd = this\.figures\(CROWD\.figures, file\.stage\.floorY, crowdLit,/);
  // the steel: the room's light by where it stands, and no glow that is the same the room over
  assert.match(scene, /shinyByBeams\(lights, ambient \? \{ glow: uniform\(new Vector3\(\)\), peak: room\.peak, hold: room\.hold \} : room\)/);
  assert.match(scene, /m\.emissiveNode = ambient \? shiny!\(s\)\.add\(ambient\(vec3\(/);
  // the hall: the lamps that reach it and the room's light
  assert.match(scene, /if \(hallPiece && hall && roomLight\) \{/);
  assert.match(scene, /hallMat\.colorNode = litByReach\(lights, roomLight\)\(albedo, attribute\(\"zone\", \"float\"\), club \? \{ gloss: attribute\(\"gloss\", \"float\"\), \.\.\.CLUB\.shine \} : null\)\.mul\(HALL\.pool\)\.add\(litByRoom\(roomLight\)\(albedo\)\.mul\(HALL\.room\)\);/);
  assert.match(scene, /add\(built\.dark, new MeshBasicNodeMaterial\(\{ color: 0x000000 \}\)\);/, "the wall behind the stage and its drape: unlit");
});

test("a light that shines itself (a big screen: src/screens.ts screenGlows) gets a slot of its own after the cells: at its place, its strength under the room's gain and ceiling; a slot with none dark; the cells as they were", () => {
  const lights = bare();
  lamp(lights, 0, [0, 10, -5], [0, -1, 0], 0.02, [100, 50, 0]);
  const plain = new RoomLight(box, lights.capacity), glowing = new RoomLight(box, lights.capacity, 2);
  assert.equal(plain.count, plain.cells);
  assert.equal(glowing.count, glowing.cells + 2);
  plain.meter(lights);
  glowing.meter(lights, null, [{ at: [-19, 6.8, 1.5], rgb: [0.4, 0.6, 1] }]);
  for (let c = 0; c < plain.cells * 2; c++) assert.deepEqual(glowing.data[c].toArray(), plain.data[c].toArray(), `cell row ${c}`);
  const at = glowing.data[glowing.cells * 2], rgb = glowing.data[glowing.cells * 2 + 1];
  assert.deepEqual([at.x, at.y, at.z], [-19, 6.8, 1.5]);
  const k = ROOM_LIGHT.gain / (1 + (0.2126 * 0.4 + 0.7152 * 0.6 + 0.0722) / ROOM_LIGHT.most);
  assert.ok(Math.abs(rgb.x - 0.4 * k) < 1e-9 && Math.abs(rgb.z - 1 * k) < 1e-9);
  assert.deepEqual(glowing.data[(glowing.cells + 1) * 2 + 1].toArray(), [0, 0, 0, 0], "the second slot: no light");
  // the room's light at the wall beside the screen is more with it than without
  const n = new Vector3(-1, 0, 0), p = new Vector3(24, 6, 2);
  assert.ok(glowing.at(p.clone().setX(-24), n.clone().setX(1)).length() > plain.at(p.clone().setX(-24), n.clone().setX(1)).length());
  // the room light off: dark
  glowing.enabled = false; glowing.meter(lights, null, [{ at: [-19, 6.8, 1.5], rgb: [0.4, 0.6, 1] }]);
  assert.deepEqual(glowing.data[glowing.cells * 2 + 1].toArray(), [0, 0, 0, 0]);
});
