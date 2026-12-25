import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { BufferGeometry } from "three";
import { TRUSS, HEAD, WALL_FRAME, ROOM, trussGeometry, headModel, headModelBefore, wallFrame } from "./room-detail.ts";
import { FIXTURE_CLASSES, HEAD_PIVOT, HEAD_LENS } from "./rig.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
type P = [number, number, number];
const points = (g: BufferGeometry): P[] => { const a = g.attributes.position.array as Float32Array, out: P[] = []; for (let i = 0; i < a.length; i += 3) out.push([a[i], a[i + 1], a[i + 2]]); return out; };
const normals = (g: BufferGeometry): P[] => { const a = g.attributes.normal.array as Float32Array, out: P[] = []; for (let i = 0; i < a.length; i += 3) out.push([a[i], a[i + 1], a[i + 2]]); return out; };
const triangles = (g: BufferGeometry) => (g.index ? g.index.count : g.attributes.position.count) / 3;
/** the middle of each of a shape's triangles */
function middles(g: BufferGeometry): P[] {
  const pts = points(g), idx = g.index ? Array.from(g.index.array as ArrayLike<number>) : pts.map((_, i) => i), out: P[] = [];
  for (let i = 0; i < idx.length; i += 3) { const a = pts[idx[i]], b = pts[idx[i + 1]], c = pts[idx[i + 2]]; out.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]); }
  return out;
}
const span = (pts: P[], k: 0 | 1 | 2): [number, number] => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))];
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

test("a truss is a box of round tubes: four chords its whole length, a zigzag of braces down each side and a frame at each end, nothing through its middle; along the axis asked", () => {
  const length = 28.5, size = 0.5, h = size / 2, g = trussGeometry(length, "x", size, 1), pts = points(g);
  const [x0, x1] = span(pts, 0), [y0, y1] = span(pts, 1), [z0, z1] = span(pts, 2);
  // (an end frame's tubes stand a little past the chords' ends: their own radius)
  assert.ok(x0 <= -length / 2 && x0 > -length / 2 - 0.03 && near(x0, -x1), `its length: ${x0} to ${x1}`);
  assert.ok(near(y1, h + TRUSS.chord, 1e-4) && near(y0, -y1) && near(z1, h + TRUSS.chord, 1e-4) && near(z0, -z1), "as wide as its chords' outsides");
  // the chords are round: on each corner's line, points all round it at the chord's radius
  for (const [cy, cz] of [[-h, -h], [h, -h], [h, h], [-h, h]]) {
    const ring = pts.filter((p) => near(Math.hypot(p[1] - cy, p[2] - cz), TRUSS.chord, 1e-4) && near(Math.abs(p[0]), length / 2, 1e-4));
    assert.ok(ring.length >= 2 * TRUSS.sides, `a chord's two ends at (${cy}, ${cz}): ${ring.length} points`);
  }
  // every tube runs in one of the box's four sides: no brace crosses the middle, where a head hangs and a beam passes
  assert.ok(pts.every((p) => Math.max(Math.abs(p[1]), Math.abs(p[2])) > h - TRUSS.chord - 1e-4), "nothing inside the box");
  // 29 bays: four chords (capped), 4 braces a bay and 8 for the end frames (open)
  const bays = Math.round(length / 1);
  assert.equal(triangles(g), 4 * (TRUSS.sides * 4) + (4 * bays + 8) * TRUSS.braceSides * 2);
  // the braces zigzag from chord to chord: at every joint between two bays eight brace ends meet (two a side: the
  // one that comes in and the one that goes out), each on a chord (a tube's points are its two ends' rings)
  const step = length / bays;
  for (let i = 1; i < bays; i++) {
    const x = -length / 2 + i * step, ends = pts.filter((p) => Math.abs(p[0] - x) < 0.03);
    assert.equal(ends.length, 8 * (TRUSS.braceSides + 1), `joint ${i}: eight brace ends`);
    assert.ok(ends.every((p) => Math.hypot(Math.abs(p[1]) - h, Math.abs(p[2]) - h) < TRUSS.brace * 1.6), `joint ${i}: each on a chord`);
    // and they meet end to end: a side's brace comes in to the chord the next one leaves by, so at a joint two
    // opposite chords carry all eight ends (four each: two sides meet at a chord) and the other two none, turn about
    const at = [[-h, -h], [h, -h], [h, h], [-h, h]].map(([cy, cz]) => ends.filter((p) => Math.hypot(p[1] - cy, p[2] - cz) < TRUSS.brace * 1.6).length / (TRUSS.braceSides + 1));
    assert.deepEqual(at, i % 2 === 1 ? [0, 4, 0, 4] : [4, 0, 4, 0], `joint ${i}: the zigzag's turn (${at})`);
  }
  assert.ok(TRUSS.chord > TRUSS.brace && TRUSS.brace >= 0.012, "a brace is thinner than a chord, and no thinner than the house cameras can hold");
  // along y and along z
  const up = points(trussGeometry(11, "y", size, 1)), deep = points(trussGeometry(8, "z", 0.35, 1));
  assert.ok(span(up, 1)[1] >= 5.5 && span(up, 0)[1] < 0.3 && span(up, 2)[1] < 0.3, "a tower stands along y");
  assert.ok(span(deep, 2)[1] >= 4 && span(deep, 0)[1] < 0.21 && span(deep, 1)[1] < 0.21, "and one along z, as wide as asked");
  // a short one still has a bay
  assert.ok(triangles(trussGeometry(0.3, "x")) === 4 * (TRUSS.sides * 4) + 12 * TRUSS.braceSides * 2);
});

test("a fixture's parts meet where the scene poses them: the base on its mount with its clamps toward the truss, the yoke from the base's top to the pivot, the head's glass where the beam leaves, the glass facing down the beam", () => {
  assert.ok(near(HEAD.lens, HEAD_LENS) && near(HEAD.baseTop, 0.1 - HEAD_PIVOT), "the scene's own numbers (rig.ts): the glass's place down the beam, the base's top under the pivot");
  for (const cls of FIXTURE_CLASSES) {
    const m = headModel(cls);
    assert.equal(headModel(cls), m, `${cls}: built once`);
    const base = points(m.base), yoke = points(m.yoke), head = points(m.head), lens = points(m.lens);
    // the base: a body 10 cm deep about its frame (5 cm off the mount), its clamps reaching back past the mount
    assert.ok(near(span(base, 1)[1], 0.05) && span(base, 1)[0] < -0.1 && span(base, 1)[0] > -0.13, `${cls}: the base's top and its clamps (${span(base, 1)})`);
    // the yoke: from the base's top out to the pivot's height, and clear of the head between its arms
    assert.ok(near(span(yoke, 1)[0], HEAD.baseTop, 1e-4) && span(yoke, 1)[1] >= 0.02, `${cls}: the yoke from the base to the pivot (${span(yoke, 1)})`);
    const headHalf = Math.max(...head.filter((p) => Math.abs(p[1]) > 0.06).map((p) => Math.abs(p[0])));
    const arms = yoke.filter((p) => p[1] > HEAD.bar + 1e-4);
    const inner = Math.min(...arms.map((p) => Math.abs(p[0])));
    assert.ok(inner >= headHalf - 1e-6, `${cls}: the arms (${inner}) stand outside the head (${headHalf})`);
    // the head: its glass's seat at HEAD.lens down the beam, nothing of it much past the glass
    assert.ok(span(head, 1)[1] >= HEAD.lens - 0.013 && span(head, 1)[1] <= HEAD.lens + 0.03, `${cls}: the head's front at the glass (${span(head, 1)[1]})`);
    // the glass: about the beam's axis, its rim in its own plane, turned down the beam
    const [lx0, lx1] = span(lens, 0), [lz0, lz1] = span(lens, 2);
    assert.ok(near(lx0, -lx1, 1e-4) && near(lz0, -lz1, 1e-4) && span(lens, 1)[0] >= -1e-6 && span(lens, 1)[1] < 0.04, `${cls}: the glass about the axis, on its plane`);
    assert.ok(normals(m.lens).every((n) => n[1] > 0.5), `${cls}: the glass faces down the beam`);
    // and no wider than the head that holds it
    assert.ok(lx1 <= Math.max(...head.map((p) => Math.abs(p[0]))) + 1e-6);
    for (const g of [m.base, m.yoke, m.head, m.lens]) assert.ok(points(g).every((p) => p.every(Number.isFinite)) && g.attributes.normal && g.attributes.uv, `${cls}: whole`);
  }
});

test("a moving head turns in its fork: its barrel is round about the beam, held by a boss at each arm, and its back clears the fork's cross bar however it tilts; a fixed lamp hangs in a bracket", () => {
  for (const cls of ["spot", "beam", "wash"] as const) {
    const m = headModel(cls), head = points(m.head), yoke = points(m.yoke);
    // the barrel is turned: a ring of points at its widest, the same radius all round
    const body = head.filter((p) => Math.abs(p[1]) > 0.06), widest = Math.max(...body.map((p) => Math.hypot(p[0], p[2])));
    const ring = body.filter((p) => near(Math.hypot(p[0], p[2]), widest, 1e-4));
    assert.ok(ring.length >= 16 && widest < HEAD.fork, `${cls}: a round barrel of ${widest} m inside the fork`);
    // a boss each side on the tilt's axis, reaching the arm
    for (const s of [-1, 1]) assert.ok(head.some((p) => s * p[0] >= HEAD.fork && Math.hypot(p[1], p[2]) <= 0.0501), `${cls}: a boss to the arm on side ${s}`);
    // the back of the head (what is behind the pivot or beside it) swings clear of the cross bar's top
    const swing = Math.max(...head.filter((p) => p[1] < 0.03 && Math.abs(p[0]) < HEAD.fork - 0.02).map((p) => Math.hypot(p[1], p[2])));
    assert.ok(swing < -HEAD.bar, `${cls}: its back swings ${swing} m about the tilt's axis, inside the bar's ${-HEAD.bar}`);
    // the fork: a turntable on the base, a bar, and two arms with round ends about the tilt's axis
    assert.ok(yoke.some((p) => near(p[1], HEAD.baseTop, 1e-4) && Math.hypot(p[0], p[2]) > 0.15), `${cls}: the turntable`);
    const ends = yoke.filter((p) => p[1] > 0.02);
    assert.ok(ends.length > 0 && ends.every((p) => Math.hypot(p[1], p[2]) <= 0.0751 && Math.abs(p[0]) >= HEAD.fork - 1e-6), `${cls}: the arms' round ends about the axis`);
  }
  // a wash is the widest and shortest of the three, a beam's glass the roundest
  const depth = (cls: "spot" | "beam" | "wash") => { const [a, b] = span(points(headModel(cls).head).filter((p) => Math.abs(p[0]) < 0.1), 1); return b - a; };
  const glassWide = (cls: "spot" | "beam" | "wash") => span(points(headModel(cls).lens), 0)[1];
  assert.ok(depth("wash") < depth("beam") && depth("beam") < depth("spot") && glassWide("wash") > glassWide("beam") && glassWide("beam") > glassWide("spot"));
  assert.ok(near(span(points(headModel("wash").lens), 1)[1], 0), "a wash's face is flat (its cells are the material's)");
  assert.ok(span(points(headModel("beam").lens), 1)[1] > span(points(headModel("spot").lens), 1)[1], "a beam's glass bulges more than a spot's");
  // the fixed lamps: a laser a box deeper than it is wide with a small window; a strobe a wide panel, its face a
  // rectangle; a blinder two cells side by side
  const laser = headModel("laser"), strobe = headModel("strobe"), blinder = headModel("blinder");
  const size = (g: BufferGeometry) => [0, 1, 2].map((k) => { const [a, b] = span(points(g), k as 0 | 1 | 2); return b - a; });
  assert.ok(size(laser.head)[1] > size(laser.head)[0] && size(laser.lens)[0] < 0.08, "a laser: a projector's box, a small window");
  assert.ok(size(strobe.head)[0] > 1.9 * size(strobe.head)[2] && size(strobe.lens)[0] > 2 * size(strobe.lens)[2] && points(strobe.lens).length === 4, "a strobe: a wide panel");
  const cells = points(blinder.lens);
  assert.ok(cells.some((p) => p[0] < -0.15) && cells.some((p) => p[0] > 0.15) && !cells.some((p) => Math.abs(p[0]) < 0.015), "a blinder: two cells, a gap between them");
  for (const m of [laser, strobe, blinder]) {
    const yoke = points(m.yoke), half = span(points(m.head), 0)[1];
    assert.ok(yoke.filter((p) => p[1] > HEAD.baseTop + 0.02).every((p) => Math.abs(p[0]) >= half - 1e-6), "the bracket's arms outside the lamp");
    // its flat arms come out to the pivot (their corners, wider than the knob on the axis)
    assert.ok(yoke.some((p) => p[1] > 0.02 && Math.abs(p[2]) > 0.03), "the bracket's arms reach the pivot");
    assert.equal(triangles(m.base), 3 * 12, "a fixed lamp's base: its body and two clamps, no handles");
  }
  for (const cls of ["spot", "beam", "wash"] as const) assert.equal(triangles(headModel(cls).base), 9 * 12, `${cls}: a moving head's base has its two handles (a bar and two posts each)`);
});

test("the room's triangles: a fixture is some hundreds, the house's hundred and sixty-five well under a quarter of a million; the fixtures as they were are the one box, fork and can", () => {
  const of = (cls: (typeof FIXTURE_CLASSES)[number]) => { const m = headModel(cls); return triangles(m.base) + triangles(m.yoke) + triangles(m.head) + triangles(m.lens); };
  for (const cls of FIXTURE_CLASSES) assert.ok(of(cls) > 80 && of(cls) < 1100, `${cls}: ${of(cls)} triangles`);
  // the house: 79 spots, 16 beams, 8 washes, 40 lasers, 14 strobes, 8 blinders
  const house = 79 * of("spot") + 16 * of("beam") + 8 * of("wash") + 40 * of("laser") + 14 * of("strobe") + 8 * of("blinder");
  assert.ok(house < 160000, `the house's fixtures: ${house} triangles`);
  const was = headModelBefore();
  assert.deepEqual([triangles(was.base), triangles(was.yoke), triangles(was.head), triangles(was.lens)], [12, 36, 80, 20]);
  assert.ok(near(span(points(was.head), 1)[0], -0.23, 1e-6) && near(span(points(was.head), 1)[1], 0.23, 1e-6));
});

test("the LED wall's frame: a bezel round the face and proud of it, never over it; a back behind it; legs to the floor where the wall's foot is off it", () => {
  const half = 14, bottom = 0.6, top = 9.6, z = -12, pts = points(wallFrame(half, bottom, top, z)), F = WALL_FRAME;
  // (the legs' feet apart: they lie on the floor under the wall, and reach in front of it)
  const up = pts.filter((p) => p[1] > F.foot[1] + 1e-6);
  const front = up.filter((p) => p[2] > z - 1e-6);
  assert.ok(front.length > 0 && near(Math.max(...up.map((p) => p[2])), z + F.proud, 1e-5), "the bezel stands proud of the face");
  // what stands in front of the face's plane is outside the face (by its faces' middles: a bar's corners are all on
  // the face's edge lines, wherever the bar lies)
  const over = middles(wallFrame(half, bottom, top, z)).filter((c) => c[2] > z - 1e-4 && c[1] > F.foot[1] + 0.01 && Math.abs(c[0]) < half - 1e-4 && c[1] < top - 1e-4 && c[1] > bottom + 1e-4);
  assert.equal(over.length, 0, "nothing over the LEDs");
  assert.ok(front.every((p) => Math.abs(p[0]) >= half - 1e-6 || p[1] >= top - 1e-6 || p[1] <= bottom + 1e-6));
  assert.ok(near(span(up, 0)[1], half + F.bezel, 1e-5) && near(span(up, 0)[0], -half - F.bezel, 1e-5) && near(span(pts, 1)[1], top + F.bezel, 1e-5), "the bezel's width round it");
  // a back across the whole face, behind it
  const back = pts.filter((p) => Math.abs(p[0]) <= half + 1e-6 && p[1] >= bottom - 1e-6 && p[1] <= top + 1e-6 && p[2] < z - 0.2);
  assert.ok(back.some((p) => near(p[0], -half, 1e-5) && near(p[1], bottom, 1e-5)) && back.some((p) => near(p[0], half, 1e-5) && near(p[1], top, 1e-5)), "the back's corners");
  assert.ok(near(span(up, 2)[0], z - F.deep, 1e-5));
  // legs: from the floor, one every few metres, the outermost under the wall's ends
  assert.ok(near(span(pts, 1)[0], 0, 1e-6), "the legs stand on the floor");
  const feet = [...new Set(pts.filter((p) => p[1] < 1e-6).map((p) => Math.round(p[0] * 10) / 10))];
  assert.ok(feet.some((x) => x < -half + 0.5) && feet.some((x) => x > half - 0.5) && feet.length >= 2 * Math.round((2 * half) / F.legs), `feet along it (${feet.length} corners' places)`);
  // a wall that stands on the floor has none
  assert.ok(span(points(wallFrame(half, 0.1, top, z)), 1)[0] > -0.05 && triangles(wallFrame(half, 0.1, top, z)) === 5 * 12, "a wall on the floor: the bezel and the back, no legs");
});

test("what the room is made of: a dull aluminium (mostly a grey thing in the light, a little a mirror), a near-black housing, a wash's face of cells; and the scene draws it so unless `?room=0`", () => {
  assert.ok((ROOM.aluminium.metal ?? 0) <= 0.4 && (ROOM.aluminium.rough as number) >= 0.5, "a truss is no mirror: at metal 1 every truss glowed the room's grey from end to end");
  assert.ok((ROOM.housing.albedo as number[]).every((v) => v < 0.05) && ROOM.cells > 0.2 && ROOM.cells < 0.5 && ROOM.between < 0.3);
  const scene = fs.readFileSync(path.join(here, "scene.ts"), "utf-8"), main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.match(main, /const roomBuilt = params\.get\("room"\) !== "0";/);
  assert.match(main, /new RigScene\(lights, sceneFile, hitBuf, shadows, roomBuilt \? shineRoom : null, roomLight, params\.get\(\"hall\"\) !== \"0\", params\.get\(\"club\"\) !== \"0\", params\.get\(\"person\"\) !== \"0\"\);/);
  assert.match(main, /if \(roomBuilt \|\| fines\.length \|\| \(people && bandRig\)\) roomGlow\(lights, shineRoom\);/);
  // the room rebuilt: its shapes and their light; as it was without
  assert.match(scene, /const shiny = room \? shinyByBeams\(lights, ambient \? \{ glow: uniform\(new Vector3\(\)\), peak: room\.peak, hold: room\.hold \} : room\) : null;/);
  assert.match(scene, /const trussMat = shiny \? made\(ROOM\.aluminium, 0x4a4d52, 0\.55, 0\.7\) : steel;/);
  assert.match(scene, /add\(shiny \? trussGeometry\(p\.length, p\.axis, p\.size \?\? 0\.5, p\.pitch \?\? 1\.0\) : lattice\(p\.length, p\.axis, p\.size \?\? 0\.5, p\.pitch \?\? 1\.0\), trussMat, /);
  assert.match(scene, /if \(shiny\) add\(wallFrame\(p\.halfWidth, p\.bottom, p\.top, p\.z\), made\(ROOM\.frame, 0x0c0c0c, 0\.9, 0\)\);\n\s*else add\(new BoxGeometry\(p\.halfWidth \* 2 \+ 0\.6, h \+ 0\.6, 0\.4\)\.translate\(0, mid, p\.z - 0\.25\), frameMat\);/);
  // a set of instanced parts a class, each head in its class's set; one set of the one shape for the room as it was
  assert.match(scene, /const classes: \(FixtureClass \| null\)\[\] = shiny \? \[\.\.\.new Set\(HEADS\.map\(\(h\) => h\.pair\.cls\)\)\] : \[null\];/);
  assert.match(scene, /const ids = HEADS\.map\(\(_, i\) => i\)\.filter\(\(i\) => cls === null \|\| HEADS\[i\]\.pair\.cls === cls\), n = ids\.length;/);
  assert.match(scene, /const m = cls === null \? headModelBefore\(\) : headModel\(cls\);/);
  assert.match(scene, /lens: new InstancedMesh\(m\.lens, cls === "wash" \? cellsMat : lensMat, n\)/);
  assert.match(scene, /ids\.forEach\(\(i, k\) => \{ this\.where\[i\] = \{ set, k \}; \}\);/);
  assert.match(scene, /const \{ set, k: at \} = this\.where\[i\];\n\s*set\.base\.setMatrixAt\(at, this\.m\);/);
  assert.match(scene, /set\.colour\.setXYZ\(at, colour\[0\] \* k, colour\[1\] \* k, colour\[2\] \* k\);/);
  assert.match(scene, /for \(const s of this\.sets\) \{\n\s*s\.base\.instanceMatrix\.needsUpdate = true;/);
});
