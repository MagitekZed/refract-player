// The rebuilt player (src/figure-detail.ts, src/head-detail.ts, src/person-materials.ts): the skin bound at its rest
// and carried by the pose's joints, the jaw, the head's own shape, the hair, a woman's build, a character's tones.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Color, Material, Matrix4, Vector3, type Group, type Mesh, type SkinnedMesh } from "three";
import { fineFrom, FINE_REACH, PERSON_FINE } from "./prop-geo.ts";
import { buildFigureDetail, boneFrames, personLook, BONES, FINGER_NAMES, HAND, CURL, REST, FACE, GRIP, SPINE, STICK, STICK_LENGTH, SWING, HAIR_STYLES, type PersonMaterials, type PersonPose, type HairStyle } from "./figure-detail.ts";
import { BODY, planOf, poseAt } from "./drummer.ts";
import { headShape, hairHangs, FEATURES, HEAD_SCALE, HAIR, CUTS } from "./head-detail.ts";
import { coloursOf, personMaterials, PEOPLE } from "./person-materials.ts";
import { LightBuffer } from "./lights.ts";
import { newRoom } from "./shine.ts";
import { playerOf, playerPose, characterOf, CHARACTER, type Note } from "./performer.ts";

type V3 = [number, number, number];
const NAMES = ["skin", "shirt", "jeans", "boot", "belt", "hair", "eye", "iris", "white", "brow", "lip", "mouth", "strap", "metal", "stick", "nail", "trim", "stitch", "sole"];
const mats = (): PersonMaterials => Object.fromEntries(NAMES.map((n) => [n, Object.assign(new Material(), { name: n })])) as unknown as PersonMaterials;
const skins = (g: Group): SkinnedMesh[] => { const out: SkinnedMesh[] = []; g.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) out.push(o as SkinnedMesh); }); return out; };
const meshOf = (g: Group, name: string): SkinnedMesh => skins(g).find((m) => (m.material as Material).name === name)!;
const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<(typeof BONES)[number], number>;
/** a point of the skin where the bones have carried it (the sum three's skinning makes on the GPU) */
function carried(m: SkinnedMesh, i: number): Vector3 {
  const p = new Vector3().fromBufferAttribute(m.geometry.attributes.position, i), out = new Vector3(), si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
  for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w) out.addScaledVector(p.clone().applyMatrix4(m.skeleton.boneInverses[si.getComponent(i, k)]).applyMatrix4(m.skeleton.bones[si.getComponent(i, k)].matrix), w); }
  return out;
}
const built = (m: SkinnedMesh, i: number) => new Vector3().fromBufferAttribute(m.geometry.attributes.position, i);
/** a hand's bones: its own and its fingers' */
const handBones = (R: "R" | "L") => new Set<number>([B[`hand${R}`], ...FINGER_NAMES.flatMap((f) => [B[`${f}${R}1`], B[`${f}${R}2`]])]);
/** the rest with every finger straight: as the skin is bound */
const BOUND = { ...REST, fingers: { left: [0, 0, 0, 0, 0], right: [0, 0, 0, 0, 0] } } as PersonPose;
const count = (m: SkinnedMesh) => m.geometry.attributes.position.count;
const beats = Array.from({ length: 200 }, (_, i) => i * 0.5);
const riff: Note[] = Array.from({ length: 60 }, (_, i) => [1 + i * 0.2, 1.15 + i * 0.2, 40 + ((i * 7) % 30), 0.8] as Note);
const guitarist = playerOf({ role: "guitar", notes: riff, beats, intensity: () => 0.8 });
const H = REST.head, S = HEAD_SCALE;

test("the rebuilt player is bound at a standing rest: drawn at that rest every point of the skin is where it was built, whatever the build and the hair; a point is carried by two bones at the most, their shares one whole; a body of some twenty-odd thousand triangles on forty-one bones (twenty of them the fingers')", () => {
  assert.equal(BONES.length, 41);
  for (const build of ["m", "f"] as const) for (const hair of ["short", "long", "tied"] as HairStyle[]) {
    const f = buildFigureDetail(mats(), { build, hair, strap: true }), what = `${build} ${hair}`;
    assert.equal(f.bones.length, BONES.length);
    assert.ok(f.triangles > 15_000 && f.triangles < 32_000, `${what}: ${f.triangles} triangles`);
    f.draw(BOUND);
    assert.equal(skins(f.group).length, NAMES.length - 2 + 1, `${what}: a skinned mesh a material (the strap and the sticks are drawn apart; the small detail's belt loops are a second mesh in the jeans' own)`);
    for (const m of skins(f.group)) {
      const sw = m.geometry.attributes.skinWeight, name = (m.material as Material).name;
      for (let i = 0; i < count(m); i += 7) {
        assert.ok(Math.abs(sw.getX(i) + sw.getY(i) - 1) < 1e-6 && sw.getZ(i) === 0 && sw.getW(i) === 0, `${what} ${name}: a point's shares`);
        const d = carried(m, i).distanceTo(built(m, i));
        assert.ok(d < 1e-5, `${what} ${name}: point ${i} is ${d.toFixed(6)} m from where it was built`);
      }
    }
    // it stands on the floor, as tall as the pose's head and the hair on it, no wider than its hands
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of skins(f.group)) for (let i = 0; i < count(m); i++) { const p = built(m, i); lo.min(p); hi.max(p); }
    assert.ok(lo.y > 0 && lo.y < 0.03, `${what}: its soles on the floor (${lo.y.toFixed(3)})`);
    assert.ok(hi.y > H[1] + 0.12 && hi.y < H[1] + 0.17, `${what}: the hair's top ${(hi.y - H[1]).toFixed(3)} over the eyes`);
    assert.ok(hi.x < 0.45 && lo.x > -0.45 && Math.abs(hi.x + lo.x) < 0.01, `${what}: as wide as its hands, the same each side`);
  }
});

test("the bones go where the pose puts the joints: a limb's bone starts at its joint and, stretched to the pose's own length, ends at the next; no bone is twisted against the one it hangs from (the least turn from one to the other); the hand at the pose's hand", () => {
  const frames = BONES.map(() => new Matrix4()), restM = BONES.map(() => new Matrix4());
  const rest = boneFrames(REST, restM, null);
  const at = (name: (typeof BONES)[number]) => new Vector3().setFromMatrixPosition(frames[B[name]]);
  const end = (name: (typeof BONES)[number]) => new Vector3(0, rest.len[name], 0).applyMatrix4(frames[B[name]]);
  const turn = (a: Matrix4, b: Matrix4) => { const r = new Matrix4().extractRotation(b).multiply(new Matrix4().extractRotation(a).transpose()), e = r.elements; return Math.acos(Math.max(-1, Math.min(1, (e[0] + e[5] + e[10] - 1) / 2))); };
  const near = (a: Vector3, b: V3, what: string) => assert.ok(a.distanceTo(new Vector3(...b)) < 1e-6, `${what}: ${a.toArray().map((v) => v.toFixed(3))} for ${b.map((v) => v.toFixed(3))}`);
  let bent = 0;
  for (let t = 1; t < 12; t += 0.37) {
    const p = playerPose(guitarist, t) as PersonPose;
    boneFrames(p, frames, rest);
    for (const [h, R] of [["right", "R"], ["left", "L"]] as const) {
      const a = p.arm[h], l = p.leg[h], what = `at ${t.toFixed(2)} ${h}`;
      near(at(`upper${R}`), a.shoulder, `${what} upper arm`); near(end(`upper${R}`), a.elbow, `${what} upper arm's end`);
      near(at(`fore${R}`), a.elbow, `${what} forearm`); near(end(`fore${R}`), a.hand, `${what} forearm's end`);
      near(at(`hand${R}`), a.hand, `${what} hand`);
      near(at(`thigh${R}`), l.hip, `${what} thigh`); near(end(`thigh${R}`), l.knee, `${what} thigh's end`);
      near(at(`shin${R}`), l.knee, `${what} shin`); near(end(`shin${R}`), l.ankle, `${what} shin's end`);
      near(at(`foot${R}`), l.ankle, `${what} foot`);
      // the forearm from the upper arm, the shin from the thigh: turned by the angle between the two and no more
      for (const [one, two, j0, j1, j2] of [[`upper${R}`, `fore${R}`, a.shoulder, a.elbow, a.hand], [`thigh${R}`, `shin${R}`, l.hip, l.knee, l.ankle]] as const) {
        const d0 = new Vector3(...j1).sub(new Vector3(...j0)).normalize(), d1 = new Vector3(...j2).sub(new Vector3(...j1)).normalize(), bend = d0.angleTo(d1);
        assert.ok(Math.abs(turn(frames[B[one]], frames[B[two]]) - bend) < 1e-5, `${what}: ${two} turned ${turn(frames[B[one]], frames[B[two]]).toFixed(4)} for a bend of ${bend.toFixed(4)}`);
        bent = Math.max(bent, bend);
      }
    }
    near(at("pelvis"), p.pelvis, "the hips"); near(at("neck"), p.neck, "the neck"); near(at("head"), p.head, "the head");
  }
  assert.ok(bent > 1, `a guitarist's elbow bends (${bent.toFixed(2)} rad at the most seen)`);
  // a guitarist's hands are turned to the guitar: the fretting hand's palm up to the neck from under it, the other's
  // to the face of the body
  const p = playerPose(guitarist, 3) as PersonPose, g = p.guitar!;
  boneFrames(p, frames, rest);
  const axis = (name: (typeof BONES)[number], k: number) => new Vector3().setFromMatrixColumn(frames[B[name]], k).normalize();
  const u = new Vector3(...g.u).normalize(), f = new Vector3(...g.f).sub(u.clone().multiplyScalar(new Vector3(...g.f).dot(u))).normalize(), v = f.clone().cross(u);
  assert.ok(axis("handL", 2).dot(v) > 0.99 && axis("handL", 1).dot(f) > 0.99, "the fretting hand under the neck, its fingers out past it");
  assert.ok(axis("handR", 2).dot(f) < -0.99, "the strumming hand's palm to the strings");
});

test("a right hand is a left hand's mirror (the owner, of the first cut's two left hands: \"the bassist and guitarist's right hands are backwards?\"): at the rest both thumbs are to the front; over the strings the strumming hand's thumb is on the neck's side and its fingers are curled in to the guitar, the back of the hand to the house", () => {
  const f = buildFigureDetail(mats(), { build: "m", hair: "short" }), skin = meshOf(f.group, "skin"), si = skin.geometry.attributes.skinIndex, sw = skin.geometry.attributes.skinWeight;
  const of = (bones: Set<number>) => { const out: number[] = []; for (let i = 0; i < count(skin); i++) if (bones.has(si.getX(i)) && sw.getX(i) === 1) out.push(i); return out; };
  f.draw(REST);
  for (const [h, bone] of [["right", handBones("R")], ["left", handBones("L")]] as const) {
    const at = REST.arm[h].hand, pts = of(bone).map((i) => carried(skin, i));
    assert.ok(pts.length > 500, `the ${h} hand's own points (${pts.length})`);
    const front = Math.max(...pts.map((p) => p.z - at[2])), back = Math.max(...pts.map((p) => at[2] - p.z));
    assert.ok(front > 0.05 && front > back + 0.01, `the ${h} hand's thumb to the front (${front.toFixed(3)} forward of the wrist, ${back.toFixed(3)} behind)`);
    // its palm in toward the body
    const inward = h === "right" ? 1 : -1, tips = Math.max(...pts.map((p) => (p.x - at[0]) * inward));
    assert.ok(tips > 0.025, `the ${h} hand's fingers curled in toward the leg (${tips.toFixed(3)})`);
  }
  // the two are one shape mirrored where they are built alike: the palms (the fingers' curl differs by what each holds)
  const mirror = (i: number) => { const p = built(skin, i); return `${Math.round(-p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`; }, same = (i: number) => { const p = built(skin, i); return `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`; };
  const left = new Set(of(handBones("L")).map(same)), mine = of(handBones("R")), shared = mine.filter((i) => left.has(mirror(i))).length;
  assert.ok(shared === mine.length && shared > 2000, `${shared} of the right hand's ${mine.length} points are the left's, mirrored`);
  // a guitarist: the strumming hand over the strings
  const p = playerPose(guitarist, 3) as PersonPose, g = p.guitar!;
  f.draw(p);
  const u = new Vector3(...g.u).normalize(), face = new Vector3(...g.f).sub(u.clone().multiplyScalar(new Vector3(...g.f).dot(u))).normalize(), wrist = new Vector3(...p.arm.right.hand);
  const pts = of(handBones("R")).map((i) => carried(skin, i).sub(wrist));
  // (across the hand, by its own bone: the thumb's side reaches further than the little finger's, and is the neck's)
  const across = new Vector3().setFromMatrixColumn(f.bones[B.handR].matrix, 0).normalize();
  const thumb = Math.max(...pts.map((q) => q.dot(across))), little = Math.max(...pts.map((q) => -q.dot(across)));
  assert.ok(thumb > little + 0.008 && across.dot(u) > 0.3, `its thumb on the neck's side (${thumb.toFixed(3)} across to the thumb, ${little.toFixed(3)} to the little finger; that side ${across.dot(u).toFixed(2)} along the neck)`);
  const inTo = Math.max(...pts.map((q) => -q.dot(face))), out = Math.max(...pts.map((q) => q.dot(face)));
  assert.ok(inTo > 0.03 && out < 0.025, `its fingers in to the guitar (${inTo.toFixed(3)}), the back of the hand to the house (${out.toFixed(3)})`);
});

test("a sung note drops the jaw about its hinge and the mouth opens with it: shut it is the line between the lips, open a shape as tall as the jaw has dropped, its upper edge still; an unsung pose leaves the jaw the head's", () => {
  const frames = BONES.map(() => new Matrix4()), restM = BONES.map(() => new Matrix4()), rest = boneFrames(REST, restM, null);
  boneFrames({ ...REST, mouth: 0 } as PersonPose, frames, rest);
  assert.ok(frames[B.jaw].equals(frames[B.head]), "not singing: the jaw is the head's");
  const chin = new Vector3(H[0], H[1] - 0.1 * S, H[2] + 0.085 * S), hinge = new Vector3(H[0] + FACE.hinge[0], H[1] + FACE.hinge[1], H[2] + FACE.hinge[2]);
  const drop = (mouth: number) => { boneFrames({ ...REST, mouth } as PersonPose, frames, rest); const m = frames[B.jaw].clone().multiply(restM[B.jaw].clone().invert()); return { chin: chin.clone().applyMatrix4(m), hinge: hinge.clone().applyMatrix4(m) }; };
  const full = drop(1), half = drop(0.5);
  assert.ok(full.hinge.distanceTo(hinge) < 1e-9, "the hinge stays");
  assert.ok(chin.y - full.chin.y > 0.02 && chin.y - full.chin.y < 0.04 && full.chin.z < chin.z, `the chin down ${(chin.y - full.chin.y).toFixed(3)} m and back`);
  assert.ok(Math.abs((chin.y - half.chin.y) / (chin.y - full.chin.y) - 0.5) < 0.1, "half a note, half the way");
  assert.ok(drop(3).chin.distanceTo(full.chin) < 1e-9, "no further than fully open");
  // the skin: the mouth's own mesh
  const f = buildFigureDetail(mats(), { build: "m", hair: "short" }), mouth = meshOf(f.group, "mouth"), lip = meshOf(f.group, "lip");
  const tall = (m: SkinnedMesh) => { let lo = Infinity, hi = -Infinity; for (let i = 0; i < count(m); i++) { const y = carried(m, i).y; lo = Math.min(lo, y); hi = Math.max(hi, y); } return { lo, hi }; };
  f.draw({ ...REST, mouth: 0 } as PersonPose);
  const shut = tall(mouth), lips = tall(lip);
  f.draw({ ...REST, mouth: 1 } as PersonPose);
  const open = tall(mouth), apart = tall(lip);
  assert.ok(shut.hi - shut.lo < 0.008, `shut: a line ${((shut.hi - shut.lo) * 1000).toFixed(1)} mm tall`);
  assert.ok(open.hi - open.lo > 0.018, `open: ${((open.hi - open.lo) * 1000).toFixed(1)} mm`);
  assert.ok(Math.abs(open.hi - shut.hi) < 0.001, "the upper lip's edge where it was");
  assert.ok(Math.abs(apart.hi - lips.hi) < 0.0005 && lips.lo - apart.lo > 0.015, "the upper lip the head's, the lower the jaw's");
  assert.ok(Math.abs(shut.hi - (H[1] + FEATURES.mouth.y * S)) < 0.006, "the mouth where the face has it");
});

test("the face is in the head's own surface: the same each side, the nose's tip the furthest forward and proud of the cheeks, the brow's ridge over the eyes' sockets, the lips out from the hollow under them; the upper lip the head's and the lower the jaw's, the back of the head none of the jaw's; a woman's jaw narrower, her brow softer and her nose smaller", () => {
  const m = headShape(0), w = headShape(1), F = FEATURES;
  for (const th of [0.2, 0.9, 1.6, 2.6]) for (const y of [-0.09, -0.03, 0.02, 0.08]) {
    const a = m.at(th, y), b = m.at(-th, y);
    assert.ok(Math.abs(a[0] + b[0]) < 1e-12 && a[1] === b[1] && Math.abs(a[2] - b[2]) < 1e-12, `the same each side at ${th}, ${y}`);
  }
  // down the middle of the face: the furthest forward is the nose's tip
  let far = -Infinity, at = 0;
  for (let y = -0.108; y < 0.12; y += 0.0005) { const z = m.at(0, y)[2]; if (z > far) { far = z; at = y; } }
  assert.ok(Math.abs(at - F.nose.tip) < 0.004, `the furthest forward at ${at.toFixed(4)}, the nose's tip at ${F.nose.tip}`);
  assert.ok(far - m.front(0.03, F.nose.tip).p[2] > 0.014, "the tip proud of the cheeks");
  assert.ok(m.front(0, F.nose.under - 0.004).p[2] < far - 0.012, "and of the lip under it");
  // the brow over the sockets; the eye looks out forward
  const socket = m.front(F.eye.x, F.eye.y), ridge = m.front(F.eye.x, F.brow.ridge);
  assert.ok(ridge.p[2] - socket.p[2] > 0.004, `the ridge ${((ridge.p[2] - socket.p[2]) * 1000).toFixed(1)} mm forward of the socket`);
  assert.ok(socket.n[2] > 0.8 && Math.abs(socket.p[0] - F.eye.x) < 1e-6, "an eye's place looks forward, where it was asked for");
  // the lips: out from the hollow under them, and from the line between them
  const z = (y: number) => m.at(0, y)[2];
  assert.ok(z(-0.0695) > z(-0.0795) + 0.002 && z(-0.0585) > z(F.mouth.y) && z(-0.0695) > z(F.mouth.y), "the lips out from their line and the hollow");
  // the jaw's share
  assert.ok(m.jaw(0, F.mouth.y + 0.003) < 0.01 && m.jaw(0, F.mouth.y - 0.003) > 0.99, "the lips' line parts the head from the jaw");
  assert.equal(m.jaw(2.4, -0.08), 0, "the back of the head is none of the jaw's");
  assert.ok(m.jaw(0, -0.1) === 1 && m.jaw(1.2, 0.02) < 0.01, "the chin all the jaw's, the temple none");
  // a woman's
  const wide = (s: ReturnType<typeof headShape>, y: number) => s.at(Math.PI / 2, y)[0];
  assert.ok(wide(w, -0.08) < wide(m, -0.08) * 0.96 && wide(w, 0.04) === wide(m, 0.04), "a narrower jaw under the same skull");
  assert.ok(w.front(0, F.nose.tip).p[2] < m.front(0, F.nose.tip).p[2] - 0.001, "a smaller nose");
  assert.ok(w.front(F.eye.x, F.brow.ridge).p[2] < m.front(F.eye.x, F.brow.ridge).p[2] - 0.001, "a softer brow");
  // a broad front to the face, turning at the cheekbones: at the eyes' outer ends the face has fallen back less than
  // an ellipse of the same width and depth would have (which comes to a prow, with long flat cheeks)
  // (from beside the nose to the eye's outer end, at the cheekbones' height)
  const near = 0.02, out = F.eye.x + F.eye.w * 0.9, y = -0.02, flat = m.front(near, y).p[2] - m.front(out, y).p[2];
  const wd = m.at(Math.PI / 2, y)[0], deep = (m.at(0, 0.07)[2] - m.at(Math.PI, 0.07)[2]) / 2, round = deep * (Math.sqrt(1 - (near / wd) ** 2) - Math.sqrt(1 - (out / wd) ** 2));
  assert.ok(wd > out && flat > 0 && flat < round * 0.7, `the face ${(flat * 1000).toFixed(1)} mm back at the eye's outer end, an ellipse ${(round * 1000).toFixed(1)}`);
});

test("the brows lie close over the eyes and nearly level (the owner, of brows a brow's own height higher and arched: \"the eyebrows make them look perpetually shocked\"): from an eye's upper lid to the brow over its middle is less than the eye is open, and a brow's middle rises little over its inner end; a man's and a woman's", () => {
  const F = FEATURES;
  for (const build of ["m", "f"] as const) {
    const f = buildFigureDetail(mats(), { build, hair: "short" }), brow = meshOf(f.group, "brow"), big = build === "f" ? 1.08 : 1;
    // (a brow is a sheet of eleven points along by three across, the two brows one after the other)
    assert.equal(count(brow), 66);
    const open = F.eye.h * big * (2 - 2 * F.eye.lid - 2 * F.eye.under) * S, lid = H[1] + (F.eye.y + F.eye.h * big * (1 - 2 * F.eye.lid)) * S;
    for (const [at, side] of [[0, -1], [33, 1]] as const) {
      const row = (j: number) => Array.from({ length: 11 }, (_, i) => built(brow, at + j * 11 + i));
      const under = row(0), mid = row(1);
      assert.ok(under.every((q) => q.x * side > 0) && Math.abs(mid[0].x) < Math.abs(mid[10].x), "a brow from by the nose out along its own side");
      const over = under.reduce((a, q) => (Math.abs(q.x - side * F.eye.x * S) < Math.abs(a.x - side * F.eye.x * S) ? q : a)), gap = over.y - lid;
      assert.ok(gap > open * 0.4 && gap < open * 0.95, `${build}: ${(gap * 1000).toFixed(1)} mm from the lid to the brow, the eye ${(open * 1000).toFixed(1)} mm open`);
      const rise = Math.max(...mid.map((q) => q.y)) - mid[0].y;
      assert.ok(rise > 0.001 && rise < 0.0038, `${build}: the brow's middle ${(rise * 1000).toFixed(1)} mm over its inner end`);
      assert.ok(mid[10].y < Math.max(...mid.map((q) => q.y)) - 0.002, "its outer end down a little");
    }
  }
});

test("the skin is not one flat colour (the owner, of the first faces: \"a little 'crash test dummy' or 'money for nothing'\"): the head's paint is shade over the eyes under the brow, under the nose and under the jaw, warmth on the cheeks and the nose's tip, and nothing on the forehead or the back of the head; under the eyes it is not shaded; the ears and the lids have their own; an eye has a coloured iris with a pupil in it and a light, each on the eye's own ball", () => {
  const F = FEATURES;
  for (const fem of [0, 1]) {
    const h = headShape(fem), at = (x: number, y: number) => h.paint(h.front(x, y).th, y);
    assert.ok(at(0, 0.055).every((v) => v > 0.999), "the forehead plain"); assert.deepEqual(h.paint(Math.PI, 0.03), [1, 1, 1], "the back of the head plain");
    const lid = at(F.eye.x, 0.014), under = at(F.eye.x, -0.012), cheek = at(0.044, -0.022), nose = at(0, -0.0445), jaw = h.paint(0.4, -0.107);
    assert.ok(lid[0] < 0.82 && lid[1] > lid[0] * 0.99, `shade over the eye, not warmth (${lid.map((v) => v.toFixed(2))})`);
    assert.ok(under[0] > 0.97, `none under it (${under[0].toFixed(2)})`);
    assert.ok(cheek[0] > 0.97 && cheek[1] < cheek[0] * 0.95 && cheek[2] < cheek[1], `a cheek warm: ${cheek.map((v) => v.toFixed(2))}`);
    assert.ok(nose[0] < 0.8 && jaw[0] < 0.8, "shade under the nose and under the jaw");
    for (let th = -3; th <= 3; th += 0.37) for (let y = -0.1; y < 0.12; y += 0.013) assert.ok(h.paint(th, y).every((v) => v > 0.5 && v <= 1), "a tint, never a light");
    if (fem) assert.ok(cheek[1] < headShape(0).paint(headShape(0).front(0.044, -0.022).th, -0.022)[1], "a woman's cheeks a little warmer");
  }
  // on the figure: the skin's points carry it; the iris, the pupil and the light are discs at the eyes
  const f = buildFigureDetail(mats(), { build: "m", hair: "short" }), skin = meshOf(f.group, "skin"), col = skin.geometry.attributes.color;
  let plain = 0, shaded = 0, warm = 0;
  for (let i = 0; i < count(skin); i++) { const r = col.getX(i), g = col.getY(i); if (r > 0.99 && g > 0.99) plain++; else if (g < r * 0.97) warm++; else shaded++; }
  assert.ok(plain > count(skin) * 0.6 && shaded > 300 && warm > 150, `${plain} points plain, ${shaded} shaded, ${warm} warm`);
  for (const name of ["shirt", "hair", "iris"]) { const c = meshOf(f.group, name).geometry.attributes.color; for (let i = 0; i < c.count; i += 11) assert.ok(c.getX(i) === 1 && c.getY(i) === 1 && c.getZ(i) === 1, `${name}: no paint`); }
  const disc = (name: string, side: number) => { const m = meshOf(f.group, name), pts: Vector3[] = []; for (let i = 0; i < count(m); i++) { const p = built(m, i); if (p.x * side > 0) pts.push(p); } const lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity); for (const p of pts) { lo.min(p); hi.max(p); } return { mid: lo.clone().add(hi).multiplyScalar(0.5), wide: hi.x - lo.x, tall: hi.y - lo.y, front: hi.z }; };
  for (const side of [-1, 1]) {
    const iris = disc("iris", side);
    assert.ok(Math.abs(iris.mid.x - side * F.eye.x * S) < 0.004 && Math.abs(iris.mid.y - (H[1] + F.eye.y * S)) < 0.003, "the iris at the eye");
    assert.ok(Math.abs(iris.tall - 2 * F.eye.iris * S) < 0.001 && iris.wide > iris.tall * 0.85 && iris.wide <= iris.tall + 1e-6, `as large as an iris is (${(iris.tall * 1000).toFixed(1)} mm)`);
    assert.ok(iris.front > H[2] + 0.08 * S, "on the front of the face");
  }
  assert.ok(F.eye.pupil < F.eye.iris * 0.5 && F.eye.iris < F.eye.h && F.eye.h < F.eye.w, "a pupil in an iris in an eye wider than tall");
});

test("the cuts (the owner: \"lets also add the wardrobe task to build more hairstyles too\"): every one builds on either build with the forehead and the eyes clear; the first three are the hair every player had; a buzz cut a few millimetres of it; a quiff up off the forehead; a mohawk's ridge over the head's middle from the forehead to the nape and the sides cropped; an afro standing well off the skull all round; a bob to the chin, a shag to the collar, shoulder-length hair between a bob and long hair, each hanging from the hair's bones; a bun a ball behind the head; a bald head no hair at all", () => {
  const rel = (p: Vector3): V3 => [(p.x - H[0]) / S, (p.y - H[1]) / S, (p.z - H[2]) / S];
  /** a cut's hair as built: its points about the head's joint (in the head's own measure), and how many hang */
  const hairOf = (hair: HairStyle, build: "m" | "f" = "m") => {
    const f = buildFigureDetail(mats(), { build, hair });
    const mesh = skins(f.group).find((x) => (x.material as Material).name === "hair");
    if (!mesh) return { pts: [] as V3[], hung: 0, f };
    const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, pts: V3[] = [];
    let hung = 0;
    for (let i = 0; i < count(mesh); i++) {
      pts.push(rel(built(mesh, i)));
      for (let k = 0; k < 2; k++) if (sw.getComponent(i, k) > 0 && (si.getComponent(i, k) === B.hair1 || si.getComponent(i, k) === B.hair2)) { hung++; break; }
    }
    return { pts, hung, f };
  };
  const top = (pts: V3[]) => Math.max(...pts.map((p) => p[1])), low = (pts: V3[]) => Math.min(...pts.map((p) => p[1])), back = (pts: V3[]) => Math.min(...pts.map((p) => p[2]));
  assert.deepEqual([...HAIR_STYLES].sort(), [...Object.keys(CUTS), "bald"].sort(), "a cut for every style but the bald head's");
  const all = Object.fromEntries(HAIR_STYLES.map((h) => [h, hairOf(h)])) as Record<HairStyle, ReturnType<typeof hairOf>>;
  for (const hair of HAIR_STYLES) for (const build of ["m", "f"] as const) {
    const { pts, hung } = build === "m" ? all[hair] : hairOf(hair, build);
    if (hair === "bald") { assert.equal(pts.length, 0, "a bald head: no hair"); assert.equal(hairHangs(hair), false); continue; }
    assert.ok(pts.length > 1000 && pts.every((p) => p.every(Number.isFinite)), `${hair} ${build}: built`);
    let eye = Infinity, brow = Infinity;
    for (const p of pts) {
      if (p[2] > 0.06 && Math.abs(p[0]) < 0.045) brow = Math.min(brow, p[1]);
      for (const s of [-1, 1]) eye = Math.min(eye, Math.hypot(p[0] - s * FEATURES.eye.x, p[1] - FEATURES.eye.y, p[2] - 0.085));
    }
    assert.ok(brow > 0.03, `${hair} ${build}: the forehead clear up to ${brow.toFixed(3)} over the eyes`);
    assert.ok(eye > 0.025, `${hair} ${build}: nothing of it within ${eye.toFixed(3)} m of an eye`);
    // what hangs: a curtain's or a tail's points on the hair's two bones, and only theirs
    assert.equal(hairHangs(hair), !!CUTS[hair].curtain || !!CUTS[hair].tail);
    if (hairHangs(hair)) assert.ok(hung > 30, `${hair}: ${hung} points hang`); else assert.equal(hung, 0, `${hair}: all the head's`);
  }
  // the first three are the cuts every player had: the head's own numbers
  assert.deepEqual([CUTS.short.thick, CUTS.short.edge, CUTS.short.sweep, CUTS.tied.thick, CUTS.long.thick, CUTS.long.curtain!.tip, CUTS.long.curtain!.locks, CUTS.long.curtain!.draw, CUTS.long.curtain!.back], [HAIR.thick.short, HAIR.edge.short, HAIR.sweep, HAIR.thick.tied, HAIR.thick.long, HAIR.long.tip, HAIR.long.locks, 1, 1]);
  assert.ok(CUTS.tied.tail && !CUTS.short.curtain && !CUTS.short.tail && !CUTS.short.ridge && !CUTS.long.tail);
  const crown = 0.1235, P = (h: HairStyle) => all[h].pts;
  // a buzz cut: next to the skull all over; short hair stands further off it
  assert.ok(top(P("buzz")) < crown + 0.006 && top(P("short")) > top(P("buzz")) + 0.004, `a buzz cut ${(top(P("buzz")) - crown).toFixed(4)} over the crown, short hair ${(top(P("short")) - crown).toFixed(4)}`);
  // a quiff: more of it over the forehead than short hair has, by a centimetre and more
  const front = (pts: V3[]) => Math.max(...pts.filter((p) => p[2] > 0.03).map((p) => Math.hypot(p[0], p[1] - 0.03, p[2])));
  assert.ok(front(P("quiff")) > front(P("short")) + 0.01, `the quiff ${(front(P("quiff")) - front(P("short"))).toFixed(3)} m further out over the forehead`);
  // a mohawk: over the head's middle a ridge of five centimetres, from the forehead over the crown to the nape; cropped an ear's width to the side
  const mid = P("mohawk").filter((p) => Math.abs(p[0]) < 0.006), side = P("mohawk").filter((p) => Math.abs(p[0]) > 0.05);
  assert.ok(top(mid) > crown + 0.05 && top(mid) < crown + 0.075, `the ridge ${(top(mid) - crown).toFixed(3)} m over the crown`);
  assert.ok(Math.max(...mid.filter((p) => p[2] > 0.05).map((p) => Math.hypot(p[1] - 0.03, p[2]))) > 0.13 && Math.max(...mid.filter((p) => p[2] < -0.05).map((p) => Math.hypot(p[1] - 0.03, p[2]))) > 0.14, "over the forehead and down the back of the head too");
  assert.ok(Math.max(...side.map((p) => Math.hypot(p[0], p[1] - 0.03, p[2]))) < Math.max(...P("buzz").filter((p) => Math.abs(p[0]) > 0.05).map((p) => Math.hypot(p[0], p[1] - 0.03, p[2]))) + 0.002, "the sides cropped as close as a buzz cut");
  // an afro: well off the skull over the top, at the sides and at the back; rounder than a cap (its widest above the ears)
  const wide = (pts: V3[]) => Math.max(...pts.map((p) => Math.abs(p[0])));
  assert.ok(top(P("afro")) > crown + 0.04 && wide(P("afro")) > wide(P("short")) + 0.025 && back(P("afro")) < back(P("short")) - 0.025, `an afro ${(top(P("afro")) - crown).toFixed(3)} over the crown, ${(wide(P("afro")) - wide(P("short"))).toFixed(3)} wider`);
  const widest = P("afro").reduce((a, p) => (Math.abs(p[0]) > Math.abs(a[0]) ? p : a));
  assert.ok(widest[1] > 0.02, `its widest ${widest[1].toFixed(3)} m over the head's joint: above the ears`);
  // what hangs, by its length: a bob to the chin, a shag to the collar, shoulder-length between those and long hair
  const ends = { bob: low(P("bob")), shag: low(P("shag")), shoulder: low(P("shoulder")), long: low(P("long")), short: low(P("short")) };
  assert.ok(ends.short > -0.09 && ends.bob < -0.1 && ends.bob > -0.17 && ends.shag < -0.1 && ends.shag > -0.18 && ends.shoulder < ends.bob - 0.06 && ends.long < ends.shoulder - 0.08, JSON.stringify(ends));
  // how far a curtain is drawn in round the neck: a bob hangs straight (its front edge beside the jaw), long hair is
  // drawn in behind the shoulders, shoulder-length hair between them
  const edge = (pts: V3[]) => Math.max(...pts.filter((p) => p[1] > -0.11 && p[1] < -0.09).map((p) => p[2]));
  assert.ok(edge(P("bob")) > edge(P("shoulder")) + 0.015 && edge(P("shoulder")) > edge(P("long")) + 0.015, `at the jaw's height a bob's front edge at ${edge(P("bob")).toFixed(3)}, shoulder-length hair's ${edge(P("shoulder")).toFixed(3)}, long hair's ${edge(P("long")).toFixed(3)}`);
  // a shag's fringe: lower over the forehead than long hair's parting
  const fringe = (pts: V3[]) => Math.min(...pts.filter((p) => p[2] > 0.06 && Math.abs(p[0]) < 0.03).map((p) => p[1]));
  assert.ok(fringe(P("shag")) < fringe(P("long")) - 0.015, `the fringe ${(fringe(P("long")) - fringe(P("shag"))).toFixed(3)} lower`);
  // a bun: tied hair with no tail, and a ball of hair behind the head and up (rigid on the head: the hair's mesh has it)
  assert.ok(CUTS.bun.bun && !CUTS.bun.tail && low(P("bun")) > low(P("tied")) + 0.15, "no tail");
  assert.ok(back(P("bun")) < back(P("short")) - 0.03, `the bun ${(back(P("short")) - back(P("bun"))).toFixed(3)} m behind the head`);
  const ball = P("bun").filter((p) => p[2] < back(P("short")) - 0.005);
  assert.ok(ball.length > 30 && ball.every((p) => p[1] > 0.02 && p[1] < 0.12 && Math.abs(p[0]) < 0.045), "up at the back, on the head's middle");
  // a player's look takes the character's cut, and its hair where it has none
  assert.equal(personLook("guitar", { fem: false, hair: "short", cut: "mohawk" }).hair, "mohawk");
  assert.equal(personLook("guitar", { fem: false, hair: "long" }).hair, "long");
});

test("the hair has an edge and a body: it stands off the skull, the forehead and the eyes clear of it; short hair is swept to a side and is all the head's; long hair and a tail hang from the hair's two bones down the back, and long hair's cap and its curtain are shaded as one surface where they meet", () => {
  const hairOf = (hair: HairStyle) => { const f = buildFigureDetail(mats(), { build: "m", hair }); return { f, m: meshOf(f.group, "hair") }; };
  const rel = (p: Vector3): V3 => [(p.x - H[0]) / S, (p.y - H[1]) / S, (p.z - H[2]) / S];
  for (const hair of ["short", "long", "tied"] as const) {
    const { m } = hairOf(hair), si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
    let top = -Infinity, low = Infinity, brow = Infinity, hung = 0, eye = Infinity;
    for (let i = 0; i < count(m); i++) {
      const p = rel(built(m, i));
      top = Math.max(top, p[1]); low = Math.min(low, p[1]);
      // (over the forehead: in front of the head's middle, between the eyes' outer ends)
      if (p[2] > 0.06 && Math.abs(p[0]) < 0.045) brow = Math.min(brow, p[1]);
      for (const s of [-1, 1]) eye = Math.min(eye, Math.hypot(p[0] - s * FEATURES.eye.x, p[1] - FEATURES.eye.y, p[2] - 0.085));
      for (let k = 0; k < 2; k++) if (sw.getComponent(i, k) > 0 && (si.getComponent(i, k) === B.hair1 || si.getComponent(i, k) === B.hair2)) { hung++; break; }
    }
    assert.ok(top > 0.1235 + HAIR.thick[hair] - 0.001 && top < 0.1235 + 0.03, `${hair}: over the crown by its thickness (${(top - 0.1235).toFixed(4)})`);
    assert.ok(brow > 0.04, `${hair}: the forehead clear up to ${brow.toFixed(3)} over the eyes`);
    assert.ok(eye > 0.03, `${hair}: nothing of it within ${eye.toFixed(3)} m of an eye`);
    if (hair === "short") { assert.equal(hung, 0, "short hair is all the head's"); assert.ok(low > -0.09, "and ends at the nape"); }
    else { assert.ok(hung > 60, `${hair}: ${hung} points hang from the hair's bones`); assert.ok(low < -0.26, `${hair}: down the back to ${low.toFixed(2)}`); }
  }
  // short hair swept to a side: its edge over the forehead higher on one side than the other
  const { m: short } = hairOf("short");
  const edge = (s: number) => { let lo = Infinity; for (let i = 0; i < count(short); i++) { const p = rel(built(short, i)); if (p[2] > 0.06 && Math.abs(p[0] - s * 0.035) < 0.008) lo = Math.min(lo, p[1]); } return lo; };
  assert.ok(Math.abs(edge(1) - edge(-1)) > 0.006, `swept: ${edge(1).toFixed(4)} one side, ${edge(-1).toFixed(4)} the other`);
  // long hair: the curtain starts on the cap's own edge, and the two share their normals there
  const { m: long } = hairOf("long"), nor = long.geometry.attributes.normal, seen = new Map<string, number[]>();
  for (let i = 0; i < count(long); i++) { const p = built(long, i), key = `${Math.round(p.x * 1e5)},${Math.round(p.y * 1e5)},${Math.round(p.z * 1e5)}`; seen.set(key, [...(seen.get(key) ?? []), i]); }
  let shared = 0;
  for (const l of seen.values()) {
    if (l.length < 2) continue;
    // (the cap's edge is at the join's height on the skull; out by the hair's thickness it is a millimetre or two lower)
    const y = rel(built(long, l[0]))[1];
    if (Math.abs(y - HAIR.long.join) > 0.003) continue;
    shared++;
    for (const i of l) assert.ok(new Vector3().fromBufferAttribute(nor, i).distanceTo(new Vector3().fromBufferAttribute(nor, l[0])) < 1e-6, "one normal where the cap and the curtain meet");
  }
  assert.equal(shared, HAIR.long.from * 2 + 1, "the curtain's whole first row lies on the cap's edge");
});

test("a woman's body is a body's own shape (the owner: \"we wouldn't just want like, circles tacked on\"): narrower through the waist and the neck and wider at the hips than a man's, and her chest the shirt's one drape, fullest in the middle and falling away to each side with no second rise; the shirt tucked into the jeans, a yoke out to the arms whatever the build", () => {
  const of = (build: "m" | "f") => { const f = buildFigureDetail(mats(), { build, hair: "short" }); return { shirt: meshOf(f.group, "shirt"), jeans: meshOf(f.group, "jeans"), skin: meshOf(f.group, "skin") }; };
  const m = of("m"), w = of("f");
  /** a mesh's ring at a height: its points there (the torso's rings are level) */
  const ring = (mesh: SkinnedMesh, y: number): Vector3[] => { const out: Vector3[] = []; for (let i = 0; i < count(mesh); i++) { const p = built(mesh, i); if (Math.abs(p.y - y) < 1e-6 && Math.abs(p.x) < 0.25 && Math.hypot(p.x, p.z) > 0.03) out.push(p); } return out; };
  const wide = (mesh: SkinnedMesh, y: number) => Math.max(...ring(mesh, y).map((p) => p.x)), front = (mesh: SkinnedMesh, y: number) => Math.max(...ring(mesh, y).map((p) => p.z));
  assert.ok(wide(w.shirt, 1.06) < wide(m.shirt, 1.06) - 0.015, "a narrower waist");
  assert.ok(wide(w.jeans, 0.94) > wide(m.jeans, 0.94) + 0.008, "wider hips");
  assert.ok(wide(w.skin, 1.5) < wide(m.skin, 1.5) - 0.004 && wide(w.skin, 1.5) > 0.035, "a slimmer neck");
  assert.ok(wide(w.shirt, 1.06) / wide(w.jeans, 0.94) < wide(m.shirt, 1.06) / wide(m.jeans, 0.94) - 0.1, "more of a waist to her hips");
  assert.ok(Math.abs(wide(w.shirt, 1.42) - wide(m.shirt, 1.42)) < 1e-9 && wide(w.shirt, 1.42) > REST.arm.left.shoulder[0] + 0.04, "the shirt's shoulders out over the arms' tops on both");
  // the chest: one drape
  const chest = ring(w.shirt, 1.3).filter((p) => p.z > 0).sort((a, b) => a.x - b.x);
  assert.ok(chest.length >= 9, "the chest's ring");
  const peak = chest.reduce((k, p, i) => (p.z > chest[k].z ? i : k), 0);
  assert.ok(Math.abs(chest[peak].x) < 0.02, `fullest in the middle (at ${chest[peak].x.toFixed(3)})`);
  for (let i = 1; i < chest.length; i++) assert.ok(i <= peak ? chest[i].z >= chest[i - 1].z - 1e-9 : chest[i].z <= chest[i - 1].z + 1e-9, `no second rise across the chest (at ${chest[i].x.toFixed(3)})`);
  const full = front(w.shirt, 1.3) - front(w.shirt, 1.06), flat = front(m.shirt, 1.3) - front(m.shirt, 1.06);
  assert.ok(full > flat + 0.02 && full < 0.07, `a drape of ${(full * 100).toFixed(1)} cm past the waist's front (a man's ${(flat * 100).toFixed(1)})`);
  // tucked in: the shirt ends inside the jeans' top
  for (const b of [m, w]) {
    const hem = Math.min(...Array.from({ length: count(b.shirt) }, (_, i) => built(b.shirt, i).y)), top = Math.max(...Array.from({ length: count(b.jeans) }, (_, i) => built(b.jeans, i).y));
    assert.ok(hem < top - 0.02 && hem > 0.93, `the shirt's end at ${hem.toFixed(3)} under the jeans' top at ${top.toFixed(3)}`);
    assert.ok(wide(b.shirt, hem) < wide(b.jeans, 0.94), "and inside them");
  }
});

test("a guitarist's strap is drawn from the guitar over the left shoulder and round the back, only where one is asked for and a guitar is held", () => {
  const strapOf = (g: Group): Mesh | undefined => { let out: Mesh | undefined; g.traverse((o) => { const m = o as Mesh; if (m.isMesh && !(m as unknown as SkinnedMesh).isSkinnedMesh && (m.material as Material).name === "strap") out = m; }); return out; };
  const bare = buildFigureDetail(mats(), { build: "m", hair: "short" });
  assert.equal(strapOf(bare.group), undefined, "none unless asked for");
  const f = buildFigureDetail(mats(), { build: "m", hair: "short", strap: true }), strap = strapOf(f.group)!;
  assert.ok(strap, "a strap of its own");
  const p = playerPose(guitarist, 3) as PersonPose;
  f.draw(p);
  const pos = strap.geometry.attributes.position, lo = new Vector3(Infinity, Infinity, Infinity), hi = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < pos.count; i++) { const v = new Vector3().fromBufferAttribute(pos, i); assert.ok(Number.isFinite(v.x + v.y + v.z), "a number"); lo.min(v); hi.max(v); }
  assert.ok(strap.visible && hi.y > p.arm.left.shoulder[1] - 0.03 && hi.y < p.arm.left.shoulder[1] + 0.1, `over the left shoulder (${hi.y.toFixed(3)} for ${p.arm.left.shoulder[1].toFixed(3)})`);
  assert.ok(lo.y < p.guitar!.at[1] + 0.05 && lo.z < p.neck[2] - 0.05, "down to the guitar, round behind the back");
  f.draw(REST);
  assert.equal(strap.visible, false, "no guitar held, no strap drawn");
});

test("a player's own looks: the skin's and the hair's tones drawn from the seed (dark hair likelier), lips a shade from the skin towards red and a woman's further; a singer's build by their voice, the rest of the band's by a draw", () => {
  assert.equal(coloursOf(0, 0, 0x123456).skin, PEOPLE.skin[0]); assert.equal(coloursOf(0.9999, 0, 0x123456).skin, PEOPLE.skin[PEOPLE.skin.length - 1]);
  assert.equal(coloursOf(0.5, 0.5, 0x123456).shirt, 0x123456);
  let dark = 0;
  for (let i = 0; i < 1000; i++) if (PEOPLE.hair.indexOf(coloursOf(0.3, (i + 0.5) / 1000, 0).hair) < 3) dark++;
  assert.ok(dark > 650 && dark < 760, `${dark} of 1000 draws one of the three darkest`);
  const far = (a: number, b: number) => Math.hypot(((a >> 16) & 255) - ((b >> 16) & 255), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255));
  for (const tone of [0.05, 0.5, 0.95]) {
    const man = coloursOf(tone, 0.2, 0), woman = coloursOf(tone, 0.2, 0, true);
    assert.ok(far(man.lip, man.skin) > 5 && far(woman.lip, woman.skin) > far(man.lip, man.skin) * 2, "lips off the skin, a woman's further");
    assert.ok(far(woman.lip, PEOPLE.lip) < far(woman.skin, PEOPLE.lip), "towards the lips' red");
  }
  let women = 0;
  for (let seed = 1; seed <= 400; seed++) {
    assert.equal(characterOf(seed, "vocals", "female").fem, true); assert.equal(characterOf(seed, "vocals", "male").fem, false);
    const c = characterOf(seed, "guitar");
    assert.ok(c.tone >= 0 && c.tone < 1 && c.hairTone >= 0 && c.hairTone < 1);
    if (c.fem) women++;
  }
  assert.ok(Math.abs(women / 400 - CHARACTER.fem) < 0.07, `${women} of 400 players whose voice is not heard are women`);
});

// ---- the rest of the band: what each player's hands hold, a drummer's seat, the shoulders

const sung: Note[] = [[2, 6, 62, 0.8], [7, 10, 64, 0.8]];
const singer = playerOf({ role: "vocals", notes: sung, beats, intensity: () => 0.5 });
const keysPlayer = playerOf({ role: "keys", notes: riff, beats, intensity: () => 0.6 });
const drumming = poseAt(planOf({ kick: [[1, 0.8], [2, 0.8]], snare: [[1.5, 0.9], [2.5, 0.9]], hihat: [[1, 0.6], [1.25, 0.6], [1.5, 0.6], [1.75, 0.6]], toms: [], cymbals: [] }), 1.4) as unknown as PersonPose;
const framesOf = (p: PersonPose, play?: "guitar" | "mic" | "keys" | "sticks") => { const out = BONES.map(() => new Matrix4()), restM = BONES.map(() => new Matrix4()), rest = boneFrames(REST, restM, null); boneFrames(p, out, rest, undefined, play); return { out, rest, restM }; };
const axisOf = (m: Matrix4, k: number) => new Vector3().setFromMatrixColumn(m, k).normalize();
/** the middle of what a hand holds: on from its wrist along its fingers and off its palm */
const held = (m: Matrix4) => new Vector3().setFromMatrixPosition(m).addScaledVector(axisOf(m, 1), GRIP.along).addScaledVector(axisOf(m, 2), GRIP.off);

test("a player's look is their role's: a guitarist's and a bassist's hands for a guitar and a strap, a singer's for a mic, a drummer's for sticks as long as the kit's are, the keys', the piano's, the synth's and the DJ's flat; the build and the hair the character's", () => {
  const ch = { fem: true, hair: "tied" as HairStyle };
  assert.deepEqual(personLook("guitar", ch), { build: "f", hair: "tied", strap: true, play: "guitar", stick: undefined });
  assert.deepEqual(personLook("bass", { fem: false, hair: "short" }), { build: "m", hair: "short", strap: true, play: "guitar", stick: undefined });
  assert.equal(personLook("vocals", ch).play, "mic"); assert.equal(personLook("vocals", ch).strap, false);
  for (const role of ["keys", "piano", "synth", "dj"]) assert.equal(personLook(role, ch).play, "keys", role);
  assert.equal(personLook("drums", ch).play, "sticks"); assert.equal(personLook("drums", ch).stick, BODY.stick);
  assert.equal(STICK_LENGTH, BODY.stick, "a stick as long as the drummer's reach is planned with");
  // the hands are made for what they hold: a drummer's are fists, a keys player's nearly flat, a guitarist's fretting
  // hand more open than the strumming one (how far a hand's furthest point is from its wrist, down the arm at rest)
  const reach = (role: string, h: "right" | "left") => {
    const f = buildFigureDetail(mats(), personLook(role, { fem: false, hair: "short" })), skin = meshOf(f.group, "skin"), si = skin.geometry.attributes.skinIndex, sw = skin.geometry.attributes.skinWeight, bones = handBones(h === "right" ? "R" : "L");
    const at = new Vector3(...REST.arm[h].hand), d = at.clone().sub(new Vector3(...REST.arm[h].elbow)).normalize();
    f.draw(REST);
    let far = 0;
    for (let i = 0; i < count(skin); i++) if (bones.has(si.getX(i)) && sw.getX(i) === 1) far = Math.max(far, carried(skin, i).sub(at).dot(d));
    return far;
  };
  assert.ok(reach("keys", "left") > reach("drums", "left") + 0.03 && reach("keys", "right") > reach("drums", "right") + 0.03, `flat hands reach ${reach("keys", "left").toFixed(3)} m, fists ${reach("drums", "left").toFixed(3)}`);
  assert.ok(reach("guitar", "left") > reach("guitar", "right") + 0.008, "the fretting hand more open than the strumming one");
  assert.ok(reach("vocals", "left") < reach("keys", "left") - 0.03, "the mic's hand closed");
});

test("a band's players share the materials they have alike (the eyes' whites, the boots, a skin two of them drew the same) and have their own where they differ: one map handed to each player's call", () => {
  const lights = new LightBuffer(), room = newRoom(), made = new Map();
  const a = personMaterials(lights, room, coloursOf(0.1, 0.2, 0x202020), made), b = personMaterials(lights, room, coloursOf(0.1, 0.9, 0x802020), made), c = personMaterials(lights, room, coloursOf(0.9, 0.2, 0x202020, true), made);
  for (const k of ["white", "eye", "boot", "belt", "mouth", "strap", "metal", "stick"] as const) assert.ok(a[k] === b[k] && b[k] === c[k], `${k}: one for the band`);
  assert.ok(a.skin === b.skin && a.skin !== c.skin, "a skin by its tone");
  assert.ok(a.shirt !== b.shirt && a.shirt === c.shirt && a.hair !== b.hair && a.lip !== c.lip, "a shirt, hair and lips by their colours");
  assert.ok(new Set(Object.values(a)).size >= 13, "a player's own are different things from one another");
  // each call on its own map shares nothing
  assert.notEqual(personMaterials(lights, room, coloursOf(0.1, 0.2, 0x202020)).white, a.white);
});

test("a singer's hand closes round the mic: the mic runs through the middle of the fist, the thumb's side toward its head and the palm to it, and the forearm ends at the wrist that puts it there; a hand away from the mic is as the forearm brings it", () => {
  let gripped = 0, free = 0;
  for (let t = 2.6; t < 9.5; t += 0.31) {
    const p = playerPose(singer, t) as PersonPose, mic = p.mic!;
    assert.ok(mic, "a singer has a mic");
    const { out, rest } = framesOf(p, "mic"), back = new Vector3(...mic.back), m = new Vector3(...mic.tip).sub(back).normalize();
    for (const [h, R, thumb] of [["left", "L", -1], ["right", "R", 1]] as const) {
      const hand = new Vector3(...p.arm[h].hand), along = hand.clone().sub(back).dot(m), off = hand.clone().sub(back).addScaledVector(m, -along).length();
      const frame = out[B[`hand${R}`]], wrist = new Vector3().setFromMatrixPosition(frame);
      if (off < GRIP.reach - 0.01 && along > -0.1 && along < 0.15) {
        gripped++;
        const c = held(frame), d = c.clone().sub(back), fromAxis = d.clone().addScaledVector(m, -d.dot(m)).length();
        assert.ok(fromAxis < 1e-6, `at ${t.toFixed(2)} ${h}: the mic ${(fromAxis * 1000).toFixed(1)} mm from the fist's middle`);
        assert.ok(axisOf(frame, 0).dot(m) * thumb > 0.999, `at ${t.toFixed(2)} ${h}: the thumb's side toward the mic's head`);
        assert.ok(Math.abs(axisOf(frame, 2).dot(m)) < 1e-6, "the palm square to the mic");
      } else if (off > GRIP.reach + 0.02) { free++; assert.ok(wrist.distanceTo(hand) < 1e-9 && axisOf(frame, 1).dot(new Vector3(...p.arm[h].hand).sub(new Vector3(...p.arm[h].elbow)).normalize()) > 0.999, `at ${t.toFixed(2)} ${h}: a free hand as the forearm brings it`); }
      // the forearm to the wrist, wherever the grip put it
      const fore = out[B[`fore${R}`]];
      assert.ok(new Vector3(0, rest.len[`fore${R}`], 0).applyMatrix4(fore).distanceTo(wrist) < 1e-6, "the forearm ends at the wrist");
      assert.ok(wrist.distanceTo(hand) < 0.09, "the wrist a hand's length from where the pose has the hand at the most");
    }
  }
  assert.ok(gripped >= 10 && free >= 3, `${gripped} grips and ${free} free hands looked at`);
});

test("a drummer's sticks lie through their fists (out on the thumb's side, the wrist turned out, the palm down), drawn from behind the hand to the tip the way the pose holds them; the drummer's long seat is taken up at the waist (the chest hangs from the neck at its own size, the hips keep theirs), and the head nods with the neck where no face is given", () => {
  const p = drumming, { out, rest } = framesOf(p, "sticks");
  for (const [h, R, thumb] of [["right", "R", 1], ["left", "L", -1]] as const) {
    const dir = new Vector3(...p.arm[h].dir!).normalize(), hand = new Vector3(...p.arm[h].hand), frame = out[B[`hand${R}`]];
    assert.ok(held(frame).distanceTo(hand) < 1e-6, `${h}: the stick is held in the fist's middle`);
    const fingers = axisOf(frame, 1), side = axisOf(frame, 0), palm = axisOf(frame, 2);
    assert.ok(Math.abs(palm.dot(dir)) < 1e-6 && palm.y < -0.5, `${h}: the palm down, flat to the stick`);
    assert.ok(Math.abs(fingers.dot(dir) - Math.cos(GRIP.stick)) < 1e-6 && side.dot(dir) * thumb > 0.5, `${h}: the stick out on the thumb's side, ${GRIP.stick} off the fingers`);
    // (the fingers turn out, away from the body's middle: a right hand's to the right)
    assert.ok((fingers.x - dir.x * fingers.dot(dir)) * (h === "right" ? -1 : 1) > 0.1, `${h}: the wrist turned out`);
  }
  // the spine: 0.8 m, drawn in two halves of SPINE.most at the most
  const spine = new Vector3(...p.neck).distanceTo(new Vector3(...p.pelvis));
  assert.ok(spine > rest.len.pelvis * 1.4, `a seated drummer's spine is ${spine.toFixed(2)} m`);
  const yScale = (m: Matrix4) => new Vector3().setFromMatrixColumn(m, 1).length();
  assert.ok(Math.abs(yScale(out[B.chest]) - SPINE.most) < 1e-6 && Math.abs(yScale(out[B.pelvis]) - SPINE.most) < 1e-6, "neither half stretched past SPINE.most");
  const up = new Vector3(...p.neck).sub(new Vector3(...p.pelvis)).normalize();
  assert.ok(new Vector3(0, rest.len.chest / 2, 0).applyMatrix4(out[B.chest]).distanceTo(new Vector3(...p.neck)) < 1e-6, "the chest's top at the neck");
  assert.ok(new Vector3().setFromMatrixPosition(out[B.pelvis]).distanceTo(new Vector3(...p.pelvis)) < 1e-9, "the hips at the hips");
  assert.ok(new Vector3().setFromMatrixPosition(out[B.chest]).sub(new Vector3(...p.pelvis)).dot(up) > rest.len.pelvis * 0.5 * SPINE.most + 0.1, "the waist between them takes up the rest");
  // a standing player's spine is drawn as it is
  const g = playerPose(guitarist, 3) as PersonPose, gf = framesOf(g, "guitar");
  assert.ok(Math.abs(yScale(gf.out[B.chest]) - new Vector3(...g.neck).distanceTo(new Vector3(...g.pelvis)) / gf.rest.len.pelvis) < 1e-6, "a standing player's as it is");
  // the head: no face given, it looks the way the neck carries it
  assert.equal(p.face, undefined);
  const nd = new Vector3(...p.head).sub(new Vector3(...p.neck)).normalize();
  assert.ok(axisOf(out[B.head], 1).dot(nd) > 0.999999 && Math.abs(axisOf(out[B.head], 2).dot(nd)) < 1e-6 && axisOf(out[B.head], 2).z > 0.5, "the head on the neck's own line, facing the house");
  // on the figure: the sticks
  const f = buildFigureDetail(mats(), personLook("drums", { fem: false, hair: "short" }));
  const sticks: Mesh[] = []; f.group.traverse((o) => { const m = o as Mesh; if (m.isMesh && !(m as unknown as SkinnedMesh).isSkinnedMesh && (m.material as Material).name === "stick") sticks.push(m); });
  assert.equal(sticks.length, 4, "a shaft and a bead a hand");
  f.draw(p, 1.4); f.group.updateMatrixWorld(true);
  for (const h of ["right", "left"] as const) {
    const hand = new Vector3(...p.arm[h].hand), dir = new Vector3(...p.arm[h].dir!).normalize();
    let lo = Infinity, hi = -Infinity, off = 0, mine = 0;
    for (const m of sticks) { const pos = m.geometry.attributes.position; for (let i = 0; i < pos.count; i++) { const v = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).sub(hand), a = v.dot(dir), d = v.clone().addScaledVector(dir, -a).length(); if (d > 0.02) continue; mine++; lo = Math.min(lo, a); hi = Math.max(hi, a); off = Math.max(off, d); } }
    assert.ok(mine > 20 && Math.abs(lo + STICK.butt) < 1e-4 && hi > BODY.stick && hi < BODY.stick + 0.012 && off < 0.011, `${h}: a stick from ${lo.toFixed(3)} behind the hand to ${hi.toFixed(3)} past it, ${(off * 1000).toFixed(0)} mm thick at the most`);
  }
  f.draw(REST, 1.5);
  assert.ok(sticks.every((m) => !m.parent!.visible), "no way given, no stick drawn");
});

test("hands over keys lie flat: the palm down, the fingers on from the forearm and a little down; a hand raised over the head is as the arm brings it", () => {
  for (let t = 1.2; t < 8; t += 0.43) {
    const p = playerPose(keysPlayer, t) as PersonPose, { out } = framesOf(p, "keys");
    for (const [h, R] of [["left", "L"], ["right", "R"]] as const) {
      if (p.arm[h].hand[1] >= p.neck[1]) continue;
      const frame = out[B[`hand${R}`]], fore = new Vector3(...p.arm[h].hand).sub(new Vector3(...p.arm[h].elbow)).normalize();
      assert.ok(axisOf(frame, 2).y < -0.8, `at ${t.toFixed(2)} ${h}: the palm down (${axisOf(frame, 2).y.toFixed(2)})`);
      const f = axisOf(frame, 1);
      assert.ok(f.y < -0.05 && f.y > -0.6 && f.x * fore.x + f.z * fore.z > 0, `at ${t.toFixed(2)} ${h}: the fingers on and a little down`);
    }
  }
  const up = { ...REST, arm: { ...REST.arm, right: { shoulder: REST.arm.right.shoulder, elbow: [-0.3, 1.6, 0.1] as V3, hand: [-0.25, 1.9, 0.2] as V3 } } } as PersonPose, { out } = framesOf(up, "keys");
  assert.ok(axisOf(out[B.handR], 1).y > 0.9 && Math.abs(axisOf(out[B.handR], 2).y) < 0.3, "a raised hand: its fingers up the arm's way, its palm not down");
});

test("the shoulders are whole however the chest leans: the shirt's shoulder ends and the sleeves' tops go with the arms' joints (a bone of each shoulder's own, turned as the chest is), so a lean of the spine leaves no gap between them", () => {
  // a pose leaning well forward, the shoulders where a player's are: level with the neck, not turned with the chest
  const lean: PersonPose = { ...REST, neck: [0, 1.42, 0.2], head: [0, 1.58, 0.26], arm: { right: { shoulder: [-0.19, 1.38, 0.18], elbow: [-0.22, 1.08, 0.2], hand: [-0.2, 0.78, 0.3] }, left: { shoulder: [0.19, 1.38, 0.18], elbow: [0.22, 1.08, 0.2], hand: [0.2, 0.78, 0.3] } } };
  const { out, restM } = framesOf(lean);
  for (const [h, R] of [["right", "R"], ["left", "L"]] as const) {
    assert.ok(new Vector3().setFromMatrixPosition(out[B[`collar${R}`]]).distanceTo(new Vector3(...lean.arm[h].shoulder)) < 1e-9, `${h}: the shoulder's bone at the arm's joint`);
    assert.ok(axisOf(out[B[`collar${R}`]], 1).distanceTo(axisOf(out[B.chest], 1)) < 1e-9, "turned as the chest is");
    assert.ok(new Vector3().setFromMatrixPosition(restM[B[`collar${R}`]]).distanceTo(new Vector3(...REST.arm[h].shoulder)) < 1e-9, "bound at the rest's joint");
  }
  const f = buildFigureDetail(mats(), { build: "m", hair: "short" }), shirt = meshOf(f.group, "shirt");
  f.draw(lean);
  // the shirt's furthest points out each side (its shoulder ends), carried
  for (const [side, h] of [[-1, "right"], [1, "left"]] as const) {
    let far = -Infinity, at = 0;
    for (let i = 0; i < count(shirt); i++) { const b = built(shirt, i); if (Math.abs(b.y - 1.42) < 1e-6 && b.x * side > far && Math.abs(b.z) < 1e-6) { far = b.x * side; at = i; } }
    const end = carried(shirt, at), joint = new Vector3(...lean.arm[h].shoulder), was = built(shirt, at).sub(new Vector3(...REST.arm[h].shoulder));
    assert.ok(far > 0.24, `the shirt's shoulder end ${far.toFixed(3)} m out, past the joint`);
    assert.ok(end.clone().sub(joint).distanceTo(was.applyMatrix4(new Matrix4().extractRotation(f.bones[B.chest].matrix))) < 0.004, `${h}: the shoulder end ${(end.distanceTo(joint) * 100).toFixed(1)} cm from the arm's joint, as at rest`);
  }
});

test("hanging hair swings by the song's time: the same times draw the same hair, a step forward lets it swing behind a head that has moved, no time gone leaves it be, and a jump in time (a seek) hangs it straight under the nape again", () => {
  const moved: PersonPose = { ...REST, pelvis: [0.3, 0.94, 0], neck: [0.3, 1.46, 0], head: [0.3, 1.63, 0], arm: { right: { shoulder: [0.11, 1.42, 0], elbow: [0.02, 1.12, 0], hand: [-0.08, 0.8, 0] }, left: { shoulder: [0.49, 1.42, 0], elbow: [0.58, 1.12, 0], hand: [0.68, 0.8, 0] } }, leg: REST.leg };
  const tip = (f: ReturnType<typeof buildFigureDetail>) => new Vector3(0, 0.2, 0).applyMatrix4(f.bones[B.hair2].matrix);
  const run = () => { const f = buildFigureDetail(mats(), { build: "f", hair: "long" }); f.draw(REST, 10); f.draw(moved, 10.03); f.draw(moved, 10.06); return f; };
  const a = run(), b = run();
  assert.ok(tip(a).distanceTo(tip(b)) < 1e-12, "the same times, the same hair");
  const under = 0.3;   // (the head went 0.3 m to the side)
  assert.ok(tip(a).x < under - 0.05 && tip(a).x > 0.02, `the hair's end is behind the head that moved (${tip(a).x.toFixed(3)} for a head at ${under})`);
  const before = tip(a).clone();
  a.draw(moved, 10.06);
  assert.ok(tip(a).distanceTo(before) < 1e-12, "no time gone, no swing");
  a.draw(moved, 10.06 + SWING.jump + 0.1);
  assert.ok(Math.abs(tip(a).x - under) < 1e-6 && Math.abs(tip(a).z - (REST.head[2] + FACE.nape[2])) < 1e-6, "a jump in time: straight under the nape");
  a.draw(moved, 3);
  assert.ok(Math.abs(tip(a).x - under) < 1e-6, "a jump back, the same");
  // every cut: one that hangs (a curtain, a tail) swings so; any other's bones stay straight under the nape
  for (const hair of HAIR_STYLES) {
    const f = buildFigureDetail(mats(), { build: "m", hair }); f.draw(REST, 10); f.draw(moved, 10.03); f.draw(moved, 10.06);
    if (hairHangs(hair)) assert.ok(tip(f).x < under - 0.05, `${hair} swings behind the head`);
    else assert.ok(Math.abs(tip(f).x - under) < 1e-6, `${hair} does not swing`);
  }
});

test("the fingers move (the owner: \"lets do the fingers\"): each finger has two bones, turned toward the palm at its two joints by how far the pose closes it, a closed finger's tip in at the palm and a flat one's out past the knuckles; the thumb comes in along the first finger as it closes; a grip (a mic, a stick) closes the fingers whatever the pose says, and a hand the pose says nothing of is as its role holds it", () => {
  const frames = BONES.map(() => new Matrix4()), restM = BONES.map(() => new Matrix4()), rest = boneFrames(REST, restM, null, undefined, undefined, true);
  const tipOf = (name: string, R: "R" | "L", l: number) => new Vector3(0, l, 0).applyMatrix4(frames[B[`${name}${R}2` as keyof typeof B]]);
  const inHand = (R: "R" | "L", p: Vector3) => p.clone().applyMatrix4(frames[B[`hand${R}`]].clone().invert());
  // the bind: every finger straight along the hand, a right hand's first finger on the other side from a left's
  for (const [R, side] of [["R", -1], ["L", 1]] as const) {
    frames.forEach((m, i) => m.copy(restM[i]));
    HAND.finger.forEach((f, i) => {
      const tip = inHand(R, tipOf(FINGER_NAMES[i + 1], R, f.l[1]));
      assert.ok(Math.abs(tip.x - side * f.x) < 1e-9 && Math.abs(tip.y - (HAND.knuckle + f.y + f.l[0] + f.l[1])) < 1e-9 && Math.abs(tip.z) < 1e-9, `${FINGER_NAMES[i + 1]}${R}: straight at the bind`);
    });
    assert.ok(inHand(R, tipOf("thumb", R, HAND.thumb.l[1])).x * side < -0.06, `the ${R} thumb out to its own side`);
  }
  // closed by the pose: the first finger shut, the others flat
  const pose = { ...REST, fingers: { right: [0, 1, 0, 0, 0], left: [1, 0.5, 0, 0, 0] } } as PersonPose;
  boneFrames(pose, frames, rest);
  const shut = inHand("R", tipOf("index", "R", HAND.finger[0].l[1])), flat = inHand("R", tipOf("middle", "R", HAND.finger[1].l[1]));
  assert.ok(shut.z > 0.02 && shut.y < HAND.knuckle + 0.02, `a closed finger's tip in at the palm (${shut.toArray().map((v) => v.toFixed(3))})`);
  assert.ok(Math.abs(flat.z) < 1e-9 && flat.y > HAND.knuckle + 0.08, "a flat one's out past the knuckles");
  const turnOf = (a: Matrix4, b: Matrix4) => new Vector3().setFromMatrixColumn(a, 1).normalize().angleTo(new Vector3().setFromMatrixColumn(b, 1).normalize());
  assert.ok(Math.abs(turnOf(frames[B.handR], frames[B.indexR1]) - HAND.bend[0]) < 1e-6 && Math.abs(turnOf(frames[B.indexR1], frames[B.indexR2]) - HAND.bend[1]) < 1e-6, "by HAND.bend at its two joints");
  assert.ok(Math.abs(turnOf(frames[B.handL], frames[B.indexL1]) - HAND.bend[0] * 0.5) < 1e-6, "half closed, half the turn");
  // the thumb: closed, it lies in nearer the first finger than open
  const closedThumb = inHand("L", tipOf("thumb", "L", HAND.thumb.l[1]));
  boneFrames({ ...REST, fingers: { left: [0, 0, 0, 0, 0] } } as PersonPose, frames, rest);
  const openThumb = inHand("L", tipOf("thumb", "L", HAND.thumb.l[1]));
  assert.ok(Math.abs(closedThumb.x) < Math.abs(openThumb.x) - 0.015 && closedThumb.z > openThumb.z + 0.01, "a closed thumb comes in and round to the palm");
  // (its own turn in the hand's plane, whatever it has closed by: HAND.thumb.splay, open and closed)
  const splayOf = () => { const d = new Vector3().setFromMatrixColumn(frames[B.thumbL1], 1).transformDirection(frames[B.handL].clone().invert()); return Math.atan2(Math.abs(d.x), d.y); };
  assert.ok(Math.abs(splayOf() - HAND.thumb.splay[0]) < 1e-6, `an open thumb stands ${HAND.thumb.splay[0]} out from the fingers' way`);
  boneFrames({ ...REST, fingers: { left: [1, 0, 0, 0, 0] } } as PersonPose, frames, rest);
  assert.ok(Math.abs(splayOf() - HAND.thumb.splay[1]) < 1e-6, `a closed one ${HAND.thumb.splay[1]}`);
  // a grip closes them whatever the pose says: a singer's hand on the mic
  let seen = 0;
  for (let t = 2.6; t < 9.5; t += 0.31) {
    const p = { ...(playerPose(singer, t) as PersonPose), fingers: { left: [0, 0, 0, 0, 0], right: [0, 0, 0, 0, 0] } };
    boneFrames(p, frames, rest, undefined, "mic");
    const back = new Vector3(...p.mic!.back), m = new Vector3(...p.mic!.tip).sub(back).normalize(), hand = new Vector3(...p.arm.left.hand), off = hand.clone().sub(back).addScaledVector(m, -hand.clone().sub(back).dot(m)).length();
    if (off > GRIP.reach - 0.01) continue;
    seen++;
    assert.ok(Math.abs(turnOf(frames[B.handL], frames[B.middleL1]) - HAND.bend[0] * GRIP.closed) < 1e-6, `at ${t.toFixed(2)}: the fingers closed round the mic`);
  }
  assert.ok(seen >= 5);
  // sticks too; and nothing said: as the role holds them
  boneFrames(drumming, frames, rest, undefined, "sticks");
  assert.ok(Math.abs(turnOf(frames[B.handR], frames[B.ringR1]) - HAND.bend[0] * GRIP.closed) < 1e-6, "closed round a stick");
  boneFrames(REST, frames, rest, undefined, "keys");
  assert.ok(Math.abs(turnOf(frames[B.handR], frames[B.ringR1]) - HAND.bend[0] * CURL.keys[1]) < 1e-6, "a key player's as flat as the role has them");
  boneFrames(REST, frames, rest, undefined, "guitar");
  assert.ok(Math.abs(turnOf(frames[B.handL], frames[B.ringL1]) - HAND.bend[0] * CURL.guitar[0]) < 1e-6 && Math.abs(turnOf(frames[B.handR], frames[B.ringR1]) - HAND.bend[0] * CURL.guitar[1]) < 1e-6, "a guitarist's two hands each their own");
});

test("a player's small detail (the owner's go-ahead on the graphics' leftovers): nails, the collar's rib and the sleeves' hems, belt loops, the jeans' seams and hems, the boots' soles and laces, in a group of its own on the body's own bones, which a shot shows or leaves out; the body is whole without it", () => {
  for (const build of ["m", "f"] as const) {
    const fig = buildFigureDetail(mats(), { build, hair: "short", play: "guitar" });
    const fine = fig.fine, all = skins(fig.group), small = skins(fine), body = all.filter((m) => !small.includes(m));
    assert.equal(fine.name, "small-detail"); assert.equal(fine.parent, fig.group, `${build}: in the figure's own group`);
    assert.deepEqual(small.map((m) => (m.material as Material).name).sort(), ["jeans", "nail", "sole", "stitch", "trim"], `${build}: its five materials`);
    assert.ok(small.every((m) => m.skeleton === body[0].skeleton) && body.every((m) => m.skeleton === body[0].skeleton), `${build}: on the one skeleton`);
    assert.equal(small.reduce((n, m) => n + m.geometry.index!.count / 3, 0), fig.fineTriangles);
    assert.ok(fig.fineTriangles > 600 && fig.fineTriangles < 1600 && fig.fineTriangles < fig.triangles * 0.08, `${build}: small beside the body (${fig.fineTriangles} of ${fig.triangles} triangles)`);
    // the body does not need it: none of its materials is the small detail's, and it has every part it had
    for (const name of ["skin", "shirt", "jeans", "boot", "belt", "hair", "metal"]) assert.ok(body.some((m) => (m.material as Material).name === name), `${build}: the body's ${name}`);
    assert.ok(!body.some((m) => ["nail", "trim", "stitch", "sole"].includes((m.material as Material).name)));
    const of = (name: string) => small.find((m) => (m.material as Material).name === name)!;
    const bonesOf = (m: SkinnedMesh) => { const s = new Set<number>(), si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; for (let i = 0; i < count(m); i++) for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > 0) s.add(si.getComponent(i, k)); return s; };
    /** the bone that carries most of a point, and whether it carries it whole */
    const lead = (m: SkinnedMesh, i: number) => { const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; return sw.getComponent(i, 0) >= sw.getComponent(i, 1) ? si.getComponent(i, 0) : si.getComponent(i, 1); };
    const whole = (m: SkinnedMesh, i: number) => { const sw = m.geometry.attributes.skinWeight; return Math.max(sw.getComponent(i, 0), sw.getComponent(i, 1)) === 1; };

    // ---- the nails: one a finger, each carried whole by its finger's last bone, on the fingertip's back
    const nail = of("nail"), tips = (["R", "L"] as const).flatMap((s) => FINGER_NAMES.map((f) => B[`${f}${s}2`]));
    assert.deepEqual([...bonesOf(nail)].sort((a, b) => a - b), [...tips].sort((a, b) => a - b), `${build}: a nail on each of the ten fingertips' bones and nowhere else`);
    const per = count(nail) / 10;
    for (const bone of tips) {
      const mine: number[] = []; for (let i = 0; i < count(nail); i++) if (lead(nail, i) === bone) mine.push(i);
      assert.equal(mine.length, per, `${build}: the same nail on every finger`);
      assert.ok(mine.every((i) => whole(nail, i)), "carried whole by the one bone");
      // in its finger's own frame: behind the finger's middle line (the palm is +z), near the tip, no wider than the finger
      const inv = nail.skeleton.boneInverses[bone], f = FINGER_NAMES.indexOf(nail.skeleton.bones[bone].name.slice(0, -2) as never), m = f === 0 ? HAND.thumb : HAND.finger[f - 1], r = m.r * 0.92, l = m.l[1] - r;
      const pts = mine.map((i) => built(nail, i).applyMatrix4(inv));
      const mid = pts.reduce((a, p) => a.add(p), new Vector3()).multiplyScalar(1 / pts.length);
      assert.ok(mid.z < -r * 0.7 && mid.z > -r * 1.1, `${build}: on the back of the finger, a hair proud of it (${(mid.z / r).toFixed(2)} radii)`);
      assert.ok(mid.y > l - r && mid.y < l + r * 0.4, `${build}: at the fingertip (${mid.y.toFixed(4)} along a last length of ${l.toFixed(4)})`);
      assert.ok(pts.every((p) => Math.abs(p.x) <= r * 0.7 && p.y < l + r), `${build}: no wider than its finger, not past its tip`);
    }

    // ---- the shirt's ribbing: a rib round the neck's opening on the chest's bone, a hem round each sleeve's end on the arm's
    const trim = of("trim"), tb = bonesOf(trim);
    assert.ok(tb.has(B.chest) && tb.has(B.upperR) && tb.has(B.upperL) && [...tb].every((b) => [B.chest, B.upperR, B.upperL, B.foreR, B.foreL, B.collarR, B.collarL].includes(b)), `${build}: the ribbing's bones`);
    const rib: Vector3[] = [], hems: Vector3[] = [];
    for (let i = 0; i < count(trim); i++) (lead(trim, i) === B.chest && whole(trim, i) ? rib : hems).push(built(trim, i));
    assert.ok(rib.length >= 48 && rib.every((p) => p.y > 1.47 && p.y < 1.49), `${build}: the rib round the neck's opening`);
    assert.ok(rib.every((p) => Math.hypot(p.x, p.z) > 0.046 && Math.hypot(p.x, p.z) < 0.075), `${build}: outside the neck, inside the shoulders`);
    const shirt = meshOf(fig.group, "shirt");
    for (const s of [-1, 1]) {
      const hem = hems.filter((p) => p.x * s > 0), sh = REST.arm[s < 0 ? "right" : "left"], ud = new Vector3(...sh.elbow).sub(new Vector3(...sh.shoulder)).normalize();
      const alongArm = (p: Vector3) => p.clone().sub(new Vector3(...sh.shoulder)).dot(ud), off = (p: Vector3) => { const v = p.clone().sub(new Vector3(...sh.shoulder)); return v.sub(ud.clone().multiplyScalar(v.dot(ud))).length(); };
      assert.ok(hem.length >= 28 && hem.every((p) => alongArm(p) > 0.14 && alongArm(p) < 0.17), `${build}: a hem at the sleeve's end (${Math.min(...hem.map(alongArm)).toFixed(3)} to ${Math.max(...hem.map(alongArm)).toFixed(3)} m down the arm)`);
      // proud of the sleeve it goes round: at the sleeve's very end, the hem's ring stands off the arm's line further than the sleeve's own
      const end = (p: Vector3) => alongArm(p) > 0.158 && alongArm(p) < 0.161, mean = (l: number[]) => l.reduce((a, v) => a + v, 0) / l.length;
      const sleeve: number[] = []; for (let i = 0; i < count(shirt); i++) { const p = built(shirt, i); if (lead(shirt, i) === (s < 0 ? B.upperR : B.upperL) && end(p)) sleeve.push(off(p)); }
      const ring = hem.filter(end).map(off);
      assert.ok(sleeve.length >= 14 && ring.length >= 14 && mean(ring) > mean(sleeve) + 0.0015, `${build}: proud of the sleeve (${mean(ring).toFixed(4)} and ${mean(sleeve).toFixed(4)})`);
    }

    // ---- the belt's loops: five, on the hips' bone, round the belt and outside it
    const loops = small.find((m) => (m.material as Material).name === "jeans")!;
    assert.deepEqual([...bonesOf(loops)], [B.pelvis]);
    const belt = meshOf(fig.group, "belt");
    let beltR = 0; for (let i = 0; i < count(belt); i++) { const p = built(belt, i); beltR = Math.max(beltR, Math.abs(p.z)); }
    const lp = Array.from({ length: count(loops) }, (_, i) => built(loops, i));
    assert.ok(lp.every((p) => p.y > 0.95 && p.y < 1.005), `${build}: at the belt's height`);
    const turns = new Set(lp.map((p) => Math.round((Math.atan2(p.z, p.x) / Math.PI) * 6)));
    assert.ok(turns.size >= 5 && lp.some((p) => p.z > 0.08 && p.x > 0.03) && lp.some((p) => p.z > 0.08 && p.x < -0.03) && lp.some((p) => p.z < -0.08 && Math.abs(p.x) < 0.02), `${build}: two in front, either side of the buckle, one behind, one at each side`);
    assert.ok(Math.max(...lp.map((p) => Math.abs(p.z))) > beltR, `${build}: outside the belt`);

    // ---- the jeans' thread: the outer seam down each leg, the hem round each ankle, the fly
    const stitch = of("stitch"), tri = stitch.geometry.index!, used = new Set<number>(Array.from(tri.array as Uint16Array));
    const sp = [...used].map((i) => built(stitch, i));
    const fly = sp.filter((p) => Math.abs(p.x) < 0.03 && p.y >= 0.86), legs = sp.filter((p) => !fly.includes(p));
    assert.ok(fly.length >= 6 && fly.every((p) => p.z > 0.08 && Math.abs(p.x) < 0.012 && p.y < 0.962), `${build}: the fly: a thin line down the front under the belt`);
    for (const s of [-1, 1]) {
      const mine = legs.filter((p) => p.x * s > 0), seam = mine.filter((p) => p.y > 0.16), cuff = mine.filter((p) => p.y <= 0.16);
      assert.ok(seam.length >= 16 && seam.every((p) => p.x * s > 0.1 + 0.04 && Math.abs(p.z) < 0.02), `${build}: the seam down the outside of the leg, away from the other`);
      assert.ok(Math.min(...seam.map((p) => p.y)) < 0.2 && Math.max(...seam.map((p) => p.y)) > 0.9, "from the hip to the ankle");
      assert.ok(cuff.length >= 32 && cuff.every((p) => p.y > 0.12 && p.y < 0.14), `${build}: the hem's stitching round the ankle`);
    }

    // ---- the boots: a sole under each foot and four laces across its instep, on the foot's own bone
    const sole = of("sole");
    assert.deepEqual([...bonesOf(sole)].sort((a, b) => a - b), [B.footR, B.footL].sort((a, b) => a - b));
    const boot = meshOf(fig.group, "boot");
    for (const [s, foot] of [[-1, B.footR], [1, B.footL]] as const) {
      const G = REST.leg[s < 0 ? "right" : "left"], used2 = new Set<number>(Array.from(sole.geometry.index!.array as Uint16Array));
      const mine = [...used2].filter((i) => lead(sole, i) === foot).map((i) => built(sole, i));
      // (a boot's rings are across the foot's own line: their front, `down`, is the foot's underside; the laces are on the other side of the line)
      const ankle = new Vector3(...G.ankle), line = new Vector3(...G.toe).sub(ankle).normalize(), down = new Vector3(1, 0, 0).cross(line), below = (p: Vector3) => p.clone().sub(ankle).dot(down);
      const under = mine.filter((p) => below(p) > 0), laces = mine.filter((p) => below(p) <= 0);
      let low = Infinity, top = -Infinity; for (let i = 0; i < count(boot); i++) { const p = built(boot, i); if (p.x * s > 0 && lead(boot, i) === foot) { low = Math.min(low, p.y); if (p.z > G.ankle[2] + 0.05) top = Math.max(top, p.y); } }
      assert.ok(under.length >= 20 && Math.min(...under.map((p) => p.y)) < low, `${build}: a sole under the boot (${Math.min(...under.map((p) => p.y)).toFixed(4)} under ${low.toFixed(4)})`);
      assert.ok(laces.every((p) => p.z > G.ankle[2] + 0.04 && p.z < G.ankle[2] + 0.15), `${build}: the laces along the instep`);
      assert.equal(laces.length, 4 * 36, `${build}: four of them (a bar's thirty-six corners each)`);
      assert.ok(Math.max(...laces.map((p) => p.y)) > top - 0.012, `${build}: on top of the foot`);
      // and the boot's shaft goes up inside the jeans' leg (it stood round it as a jagged collar)
      const jeans = meshOf(fig.group, "jeans"), from = (p: Vector3) => Math.hypot(p.x - G.ankle[0], p.z - G.ankle[2]);
      let shaft = 0, leg = Infinity;
      for (let i = 0; i < count(boot); i++) { const p = built(boot, i); if (p.x * s > 0 && p.y > 0.17) shaft = Math.max(shaft, from(p)); }
      for (let i = 0; i < count(jeans); i++) { const p = built(jeans, i); if (p.x * s > 0 && p.y > 0.17 && p.y < 0.2) leg = Math.min(leg, from(p)); }
      assert.ok(shaft > 0.03 && shaft < leg, `${build}: the shaft's top (${shaft.toFixed(4)}) inside the leg (${leg.toFixed(4)})`);
    }

    // ---- it moves with the body: a closed hand's nails are at its fingertips, a bent leg's seam on the leg
    const pose = { ...playerPose(guitarist, 3), fingers: { left: [1, 1, 1, 1, 1], right: [1, 1, 1, 1, 1] } } as PersonPose;
    fig.draw(pose, 0);
    const tip = B.indexL2, i0 = Array.from({ length: count(nail) }, (_, i) => i).find((i) => lead(nail, i) === tip)!;
    const there = carried(nail, i0), bone = new Vector3().setFromMatrixPosition(nail.skeleton.bones[tip].matrix);
    assert.ok(there.distanceTo(bone) < 0.05, `${build}: the nail goes where its finger's last bone goes`);
    // hidden: nothing of the body goes with it
    fine.visible = false;
    assert.ok(body.every((m) => m.visible && m.parent === fig.group));
  }
});

test("how far a player's small detail is seen from: PERSON_FINE, the band's close shots' distance, nearer than a piece's own; a shot's start decides it, as a piece's; `small=0` on the show's page, the band's and the drummer's draws none", () => {
  assert.ok(PERSON_FINE < FINE_REACH && PERSON_FINE >= 9.5, `${PERSON_FINE} m: every close shot of the band (4 to 9.5 m off) has it`);
  const chest = [0, 1.6, -2.7];
  assert.ok(fineFrom([0, 2, 5], chest, PERSON_FINE) && !fineFrom([0, 4, 9], chest, PERSON_FINE), "a close shot shows it; the middle shot does not");
  assert.ok(fineFrom([0, 4, 9], chest), "where a piece's own detail still shows");
  const here = path.dirname(fileURLToPath(import.meta.url)), read = (f: string) => fs.readFileSync(path.join(here, f), "utf-8");
  const main = read("main.ts"), band = read("band-page.ts"), drummer = read("drummer-page.ts");
  for (const [name, page] of [["the show's", main], ["the band's", band]] as const) {
    assert.ok(page.includes('const small = params.get("small") !== "0";'), `${name} page: the switch`);
    assert.ok(page.includes("const smallOf = (fine: { visible: boolean } | undefined, at: readonly number[] | undefined, up: number) => { if (!fine) return; if (small && at) fines.push({ fine, at: [at[0], at[1] + up, at[2]], reach: PERSON_FINE }); else fine.visible = false; };"), `${name} page: shown by the shot from a player's reach, or never`);
    assert.ok(page.includes("for (const s of bandRig.seats) smallOf(s.figure.fine, set.marks[s.role]?.at, 1.1);") && page.includes("smallOf(bandRig.drummer?.figure.fine, drums?.at, 0.9);"), `${name} page: every player's, the drummer's too`);
  }
  // (a flying camera keeps every piece's detail: src/free-camera.ts)
  assert.ok(main.includes("for (const k of fines) k.fine.visible = flyingNow || fineFrom(from, k.at, k.reach);"));
  assert.ok(band.includes("for (const f of fines) f.fine.visible = fineFrom(viewStart, f.at, f.reach);"));
  assert.ok(drummer.includes('if (figure.fine) figure.fine.visible = params.get("small") !== "0" && fineFrom(viewStart, [0, 0.9, 0], PERSON_FINE);'));
});

test("the small detail's colours are the player's own: a nail the skin's toward a pale pink, the jeans' thread their own colour toward tan, the shirt's ribbing the shirt's a shade darker, one sole for every boot", () => {
  const lights = new LightBuffer(), room = newRoom(), made = new Map();
  const a = coloursOf(0.1, 0.2, 0xd8d4cc, false), b = coloursOf(0.9, 0.7, 0x1c1c22, true);
  const A = personMaterials(lights, room, a, made), Bm = personMaterials(lights, room, b, made);
  const hex = (m: unknown) => (m as { color: Color }).color.getHex(), lum = (h: number) => { const c = new Color(h); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };
  for (const [M, c] of [[A, a], [Bm, b]] as const) {
    assert.ok(lum(hex(M.nail)) > lum(c.skin), "a nail is paler than the skin it is on");
    assert.equal(hex(M.nail), new Color(c.skin).lerp(new Color(PEOPLE.nail), PEOPLE.nails).getHex());
    assert.equal(hex(M.stitch), new Color(c.jeans).lerp(new Color(PEOPLE.thread), PEOPLE.threads).getHex());
    assert.equal(hex(M.trim), c.shirt, "the ribbing is the shirt's own colour");
    assert.notEqual(M.trim, M.shirt, "a shade of its own");
  }
  assert.ok(PEOPLE.trim < 1 && PEOPLE.trim > 0.6 && PEOPLE.threads > 0.15 && PEOPLE.threads < 0.5, "quiet: a rib a shade darker, a thread a little off the cloth");
  assert.equal(A.sole, Bm.sole, "the band's boots share one sole");
  assert.notEqual(A.nail, Bm.nail);
});
