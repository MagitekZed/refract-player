import test from "node:test";
import assert from "node:assert/strict";
import { Box3, LatheGeometry, MeshBasicMaterial, Vector2, Vector3, type Material, type Mesh } from "three";
import { KIT, KICK, HIHAT_PEDAL, type Pose } from "./drummer.ts";
import { buildKit, poseKit } from "./kit-model.ts";
import { buildKitDetail, cymbalProfile, CYMBALS, DRUMS, RUG, BOARD, PORT, type KitDetailMaterials } from "./kit-detail.ts";
import { Parts, frame, local, under, type Profile } from "./prop-geo.ts";

const NAMES = ["wrap", "batter", "reso", "front", "chrome", "cymbal", "black", "rubber", "vinyl", "felt", "wood", "rug", "cable", "paper", "plastic", "cloth"] as const;
const mats = (): KitDetailMaterials => Object.fromEntries(NAMES.map((n) => { const m = new MeshBasicMaterial(); m.name = n; return [n, m]; })) as unknown as KitDetailMaterials;
const meshesOf = (o: { traverse(f: (x: unknown) => void): void }): Mesh[] => { const out: Mesh[] = []; o.traverse((x) => { if ((x as Mesh).isMesh) out.push(x as Mesh); }); return out; };
const trisOf = (m: Mesh) => (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
const pose = (o: Partial<Pose>): Pose => ({ pedal: 0, hatPedal: 0, cymbal: { crash: 0, ride: 0, hihat: 0 }, ...o } as Pose);

test("a turned profile looks outward when traced anticlockwise (up the outside, in along the top), and `under` turns it over at a depth without turning it inside out; a frame's local point is where the frame puts it", () => {
  const wall: Profile = [[0.2, 0], [0.2, 0.1], [0.1, 0.1]];
  const normals = (pts: Profile) => { const g = new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), 8); const n = g.attributes.normal; return pts.map((_, j) => [n.getX(j), n.getY(j), n.getZ(j)]); };
  // three turns a profile from the +z side (phi 0 is +z): the outside there is +z
  const up = normals(wall);
  assert.ok(up[0][2] > 0.9, `the wall's foot looks out (${up[0]})`);
  assert.ok(up[2][1] > 0.9, `the top's inner end looks up (${up[2]})`);
  const flipped = under(wall, 0.5);
  assert.deepEqual(flipped, [[0.1, -0.6], [0.2, -0.6], [0.2, -0.5]]);
  const down = normals(flipped);
  assert.ok(down[0][1] < -0.9, `turned over, the same face looks down (${down[0]})`);
  assert.ok(down[2][2] > 0.9, "and its wall still out");
  const f = frame(1, 2, 3, Math.PI / 2);
  const p = local(f, 0, 0, 1);
  assert.ok(Math.abs(p[0] - 2) < 1e-9 && Math.abs(p[1] - 2) < 1e-9 && Math.abs(p[2] - 3) < 1e-9, `a quarter turn about y puts the frame's z along x (${p})`);
});

test("Parts: a mesh a material, the fine detail in a group of its own, the triangles counted by tier", () => {
  const a = new MeshBasicMaterial(), b = new MeshBasicMaterial();
  const P = new Parts();
  P.tube(a, [0, 0, 0], [0, 1, 0], 0.1, { seg: 6 });
  P.tube(a, [1, 0, 0], [1, 1, 0], 0.1, { seg: 6, fine: true });
  P.box(b, frame(0, 2, 0), 1, 1, 1);
  P.box(b, frame(0, 4, 0), 1, 1, 1, { round: 0.1 });
  assert.equal(P.triangles.coarse, 24 + 12 + 300);
  assert.equal(P.triangles.fine, 24);
  assert.equal(P.geometry(a, "coarse")!.attributes.position.count, 72);
  const { coarse, fine } = P.build("thing");
  assert.equal(meshesOf(coarse).length, 2); assert.equal(meshesOf(fine).length, 1);
  assert.equal(coarse.name, "thing"); assert.equal(fine.name, "thing-fine");
  assert.deepEqual(Object.keys(meshesOf(coarse)[0].geometry.attributes).sort(), ["normal", "position", "uv"]);
});

test("a cymbal's profile: a closed outline a millimetre and a half thick, its edge at the cymbal's radius, the bell's top over the middle, the bow falling to the edge", () => {
  for (const [name, shape] of Object.entries(CYMBALS)) {
    const R = KIT[name as "crash"].r, pts = cymbalProfile(R, shape);
    assert.deepEqual(pts[0], pts[pts.length - 1], `${name}: closed`);
    const top = pts.slice(1, 20);
    assert.equal(top[0][0], R); assert.ok(Math.abs(top[0][1] - (shape.foot - shape.bow)) < 1e-9, `${name}: the edge a bow under the bell's foot`);
    assert.ok(Math.abs(top[18][1] - (shape.foot + shape.dome)) < 1e-9, `${name}: the bell's top`);
    for (let i = 1; i < top.length; i++) { assert.ok(top[i][0] < top[i - 1][0], `${name}: inward`); assert.ok(top[i][1] >= top[i - 1][1], `${name}: rising to the bell`); }
    assert.ok(Math.abs(pts[1][1] - pts[0][1] - 0.0016) < 1e-9, `${name}: its thickness at the edge`);
  }
});

test("the detailed kit is the same kit to the drummer: each head where the stick lands on it, the cymbals at their places, the pedals under the feet, the same parts to pose", () => {
  const kit = buildKitDetail(mats(), { flash: true });
  kit.group.updateMatrixWorld(true);
  for (const name of ["snare", "tom1", "tom2", "floor"] as const) {
    const head = kit.heads[name]!, p = new Vector3().setFromMatrixPosition(head.matrixWorld);
    assert.ok(p.distanceTo(new Vector3(...KIT[name].at)) < 1e-9, `${name}: its head at the kit's place for it`);
    // the head's top is turned toward the drummer by the kit's tilt
    const up = new Vector3(0, 1, 0).transformDirection(head.matrixWorld);
    assert.ok(Math.abs(up.z + Math.sin(KIT[name].tilt)) < 1e-9 && up.y > 0, `${name}: turned to the drummer`);
    const box = new Box3().setFromObject(head);
    assert.ok(Math.abs((box.max.x - box.min.x) / 2 - (KIT[name].r + 0.002)) < 0.002, `${name}: as wide as the kit's ${KIT[name].r}`);
  }
  const kick = kit.heads.kick!, kp = new Vector3().setFromMatrixPosition(kick.matrixWorld);
  assert.ok(kp.distanceTo(new Vector3(...KICK.at)) < 1e-9, "the kick's batter head at the kick's place");
  assert.ok(new Vector3(0, 1, 0).transformDirection(kick.matrixWorld).z < -0.999, "facing the drummer");
  for (const name of ["crash", "ride"] as const) assert.deepEqual(kit[name].position.toArray(), KIT[name].body, `${name}: at its place`);
  assert.deepEqual(kit.hatTop.position.toArray(), KIT.hihat.body);
  // each head and cymbal its own material where a page flashes them
  assert.equal(new Set(Object.values(kit.heads).map((h) => h!.material)).size, 5);
  // the footboards: hinged behind the pedals' places
  assert.deepEqual(kit.pedalPlate.position.toArray(), [KICK.pedal[0], BOARD.hinge, KICK.pedal[2] - BOARD.back]);
  assert.deepEqual(kit.hatPlate.position.toArray(), [HIHAT_PEDAL[0], BOARD.hinge, HIHAT_PEDAL[2] - BOARD.back]);
});

test("the detailed kit stands on the floor and inside its rug: nothing under the floor, no number missing, the stands' feet and the shadows on the rug; its small detail in the fine group; a size a frame can carry", () => {
  const kit = buildKitDetail(mats());
  kit.group.updateMatrixWorld(true);
  const all = meshesOf(kit.group);
  let bad = 0;
  const whole = new Box3();
  for (const m of all) {
    const pos = m.geometry.attributes.position, nor = m.geometry.attributes.normal;
    for (let i = 0; i < pos.array.length; i++) if (!Number.isFinite(pos.array[i]) || !Number.isFinite(nor.array[i])) bad++;
    whole.union(new Box3().setFromObject(m));
  }
  assert.equal(bad, 0, "every position and normal a number");
  assert.ok(whole.min.y > -0.012, `nothing under the floor (${whole.min.y.toFixed(4)})`);
  // everything but the cable, which runs off the rug, stands on the rug
  const onRug = new Box3();
  for (const m of all) if ((m.material as Material).name !== "cable") onRug.union(new Box3().setFromObject(m));
  assert.ok(onRug.min.x >= RUG.x[0] - 1e-6 && onRug.max.x <= RUG.x[1] + 1e-6 && onRug.min.z >= RUG.z[0] - 1e-6 && onRug.max.z <= RUG.z[1] + 1e-6, `the kit on its rug (${onRug.min.toArray().map((v) => v.toFixed(2))} .. ${onRug.max.toArray().map((v) => v.toFixed(2))})`);
  for (const s of kit.shadows) assert.ok(s.x > RUG.x[0] && s.x < RUG.x[1] && s.z > RUG.z[0] && s.z < RUG.z[1] && s.k > 0 && s.k < 1 && s.r > 0, "a shadow on the rug");
  assert.ok(kit.shadows.length >= 20, "a shadow under each drum, stand and foot");
  // the tiers
  assert.ok(meshesOf(kit.fine).length >= 1 && kit.triangles.fine > 2000, "the rods and the lugs are fine detail");
  assert.ok(meshesOf(kit.fine).every((m) => (m.material as Material).name === "chrome"), "all of it hardware");
  const total = kit.triangles.coarse + kit.triangles.fine + kit.triangles.moving + kit.triangles.dress;
  assert.ok(total > 30_000 && total < 200_000, `${total} triangles`);
  assert.ok(all.length <= 40, `${all.length} meshes: a mesh a material, the moving parts their own`);
  // the dressing is its own group, there by default and left out where asked
  assert.equal(kit.dress.visible, true);
  assert.equal(buildKitDetail(mats(), { dress: false }).dress.visible, false);
  // the port in the kick's front head is inside the head
  assert.ok(Math.hypot(PORT.u - 0.5, PORT.v - 0.5) * 2 * (KICK.r - 0.006) + PORT.r < KICK.r - 0.02);
  assert.equal(DRUMS.kick.depth, 0.4);
});

test("the detailed kit poses itself: a footboard's toe up at rest and down on a stroke, about its heel; the beater onto the head on a kick; a struck cymbal sways; poseKit hands it the pose, and the old kit is posed as it always was", () => {
  const kit = buildKitDetail(mats());
  const toe = (m: Mesh) => { m.updateMatrixWorld(true); return new Vector3(0, 0, BOARD.long).applyMatrix4(m.matrixWorld); };
  poseKit(kit, null);
  const rest = toe(kit.pedalPlate), hinge = kit.pedalPlate.position.clone();
  assert.ok(rest.y > BOARD.hinge + 0.03, `at rest the toe is up (${rest.y.toFixed(3)})`);
  // the drummer's toe rests 6 cm ahead of the pedal's place, its sole 4 cm under the foot's bone: the board is there
  const under = (m: Mesh, press: number) => { m.updateMatrixWorld(true); const at = new Vector3(0, 0.0035, BOARD.back + 0.06).applyMatrix4(m.matrixWorld); return at.y - (0.04 + 0.05 - press * 0.04 - 0.04); };
  assert.ok(Math.abs(under(kit.pedalPlate, 0)) < 0.012, `the board under the foot at rest (${under(kit.pedalPlate, 0).toFixed(3)})`);
  const beaterRest = kit.beaterHead.position.clone();
  poseKit(kit, pose({ pedal: 1, hatPedal: 1, cymbal: { crash: 1, ride: 1, hihat: 1 } }));
  const down = toe(kit.pedalPlate);
  assert.ok(Math.abs(down.y - BOARD.hinge) < 1e-9, "pressed, the board is flat");
  assert.ok(Math.abs(under(kit.pedalPlate, 1)) < 0.012, `and still under the foot (${under(kit.pedalPlate, 1).toFixed(3)})`);
  assert.ok(kit.pedalPlate.position.equals(hinge), "about its heel");
  assert.ok(toe(kit.hatPlate).y - BOARD.hinge < 1e-9);
  assert.ok(kit.beaterHead.position.z > beaterRest.z + 0.1 && kit.beaterHead.position.z < KICK.at[2], "the beater forward, short of going through the head");
  assert.ok(Math.abs(kit.crash.rotation.x - (-KIT.crash.tilt + 0.18)) < 1e-9 && kit.crash.rotation.z > 0, "the crash sways");
  assert.ok(Math.abs(kit.hatTop.rotation.x - 0.05) < 1e-9);
  // the old kit: no pose of its own, moved by poseKit as before
  const old = buildKit({ shell: new MeshBasicMaterial(), head: new MeshBasicMaterial(), front: new MeshBasicMaterial(), hoop: new MeshBasicMaterial(), cymbal: new MeshBasicMaterial(), stand: new MeshBasicMaterial(), seat: new MeshBasicMaterial() });
  assert.equal(old.pose, undefined);
  poseKit(old, pose({ pedal: 1 }));
  assert.ok(Math.abs(old.pedalPlate.rotation.x - 0.05) < 1e-9);
  assert.ok(meshesOf(old.group).reduce((n, m) => n + trisOf(m), 0) < kit.triangles.coarse, "and far fewer triangles");
});
