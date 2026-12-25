// The club's staff and its regulars (staff.ts; venue life, 2026-12-07; the owner, of the lighting operator: "Plays
// the show").
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";
import { loadScene, type Piece } from "./scene-loader.ts";
import { HALL, CLUB, hallPlan, type HallPiece } from "./hall.ts";
import { CROWD, CAMERA_PRESETS, HEADS, VENUE, beamEnd } from "./rig.ts";
import { Bodies } from "./band-solids.ts";
import { placeStaff, staffPose, staffCues, staffBodies, newJoints, barWalk, limbMatrix, BODY, PLAY, BAR, SECURITY, STAFF_CAPSULES, type Staff, type StaffContext } from "./staff.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const scene = JSON.parse(fs.readFileSync(path.join(here, "..", "scenes", "house.json"), "utf-8"));
const file = loadScene(scene, "house", { balcony: CLUB.balcony });
const hall = file.pieces.find((p): p is Extract<Piece, { type: "hall" }> => p.type === "hall") as HallPiece;
const plan = hallPlan(hall, file.pieces, file.stage.floorY);
const cams = Object.values(CAMERA_PRESETS).map((c) => c.pos), lamps = HEADS.map((h) => h.pos);
const people = placeStaff(plan, CROWD.figures, cams, lamps);
const of = (role: Staff["role"]) => people.filter((p) => p.role === role);
const still = { beat: 10, energy: 0.5 };
const ctx = (t: number, cues = { taps: [] as number[], slams: [] as number[] }): StaffContext => ({ t, motion: still, cues });

test("the club's people: two bartenders behind each bar, a few regulars at its counter where the floor's crowd leaves room, the engineer and the operator behind their desks facing the stage, security along the barrier facing the crowd, out of the laser bar's fans and clear of the pit's camera, a tech in each wing; the same every run; none without a crowd", () => {
  const C = CLUB, R = C.bar, crowd = plan.crowd!;
  assert.equal(of("bartender").length, 4);
  assert.ok(of("regular").length >= 4 && of("regular").length <= 8 && [-1, 1].every((s) => of("regular").some((r) => Math.sign(r.x) === s)), `${of("regular").length} regulars, at both bars`);
  assert.equal(of("engineer").length, 1); assert.equal(of("operator").length, 1);
  assert.ok(of("security").length >= 4 && of("security").length <= 6);
  assert.equal(of("tech").length, 2);
  const halfW = plan.halfW;
  for (const b of of("bartender")) {
    const off = halfW - Math.abs(b.x);
    assert.ok(off > R.shelf && off < R.shelf + R.aisle, "in the aisle behind the counter");
    assert.ok(b.span && b.span[0] < b.span[1] && b.z >= b.span[0] && b.z <= b.span[1]);
  }
  for (const r of of("regular")) {
    const off = halfW - Math.abs(r.x);
    assert.ok(off > R.shelf + R.aisle + R.counter[0], "on the room's side of the counter");
    assert.ok(CROWD.figures!.figures.every((f) => Math.hypot(f.x - r.x, f.z - r.z) >= 0.48), "in a gap of the floor's crowd");
  }
  const F = C.foh, mz = plan.zTo - F.off - F.deep / 2;
  for (const d of [...of("engineer"), ...of("operator")]) {
    assert.ok(Math.abs(d.y - (plan.floorY + F.riser)) < 1e-9 && Math.abs(d.yaw - Math.PI) < 1e-9, "on the riser, facing the stage");
    assert.ok(d.z > mz + F.deskAt + F.desk[2] / 2 + 0.15 && d.z < plan.zTo - 0.15, "behind the desk, off the wall");
  }
  const barrier = crowd.zFrom - C.barrier.before - C.barrier.thick;
  // (the laser bar on the floor at the stage's foot: a guard before one of its heads stood in its whole fan)
  const low = HEADS.filter((h) => h.pos[1] < plan.floorY + 1 && h.pos[2] > plan.stage - 1.5 && h.pos[2] < barrier);
  assert.ok(low.length >= 6 && low.every((h) => h.pair.lane === "laser-bar"), "the laser bar at the stage's foot");
  for (const s of of("security")) {
    assert.ok(s.z > plan.stage + 0.3 && Math.abs(s.z - (barrier - SECURITY.back)) <= 0.05 && s.yaw === 0, "in the pit at the barrier, facing the crowd");
    assert.ok(cams.every((c) => c[1] > 3 || Math.hypot(c[0] - s.x, c[2] - s.z) >= 1.5), "clear of the pit's camera");
    assert.ok(low.every((h) => Math.abs(h.pos[0] - s.x) >= SECURITY.clear - SECURITY.jitter), `out of the laser bar's fans at x ${s.x.toFixed(2)}`);
  }
  // without the lamps, at their marks across the pit
  const bare = placeStaff(plan, CROWD.figures, cams).filter((p) => p.role === "security");
  assert.ok(bare.every((s) => SECURITY.at.some((x) => Math.abs(s.x - x) <= SECURITY.jitter)));
  for (const t of of("tech")) assert.ok(Math.abs(t.x) > 15 && t.z < plan.stage, "beside the stage");
  // nobody on the stairs
  const S = C.balcony.stair, z0 = plan.stage + C.balcony.from;
  for (const p of people) assert.ok(!(Math.abs(p.x) > halfW - S.off - S.wide - 0.3 && Math.abs(p.x) < halfW - S.off + 0.3 && p.z > z0 - 6 && p.z < z0 + 0.3), `${p.role} on the stairs`);
  // the same every run; none without the crowd's floor
  assert.deepEqual(placeStaff(plan, CROWD.figures, cams, lamps), people);
  assert.deepEqual(placeStaff({ ...plan, crowd: null }, null, cams, lamps), []);
  assert.ok(HALL.door[0] > 1);
});

test("their poses: every arm its own length from the shoulder through the elbow to the hand, every foot on the floor, at any time; the bartenders' hands on the counter at a stop, along their stretch of the bar; a regular's forearm on the counter; the desk's hands on the desks", () => {
  const j = newJoints();
  for (const p of people) for (const t of [0, 3.3, 7.9, 12.4, 40.2, 91.7]) {
    staffPose(p, ctx(t), j);
    for (const [s, e, h] of [[j.shoulderR, j.elbowR, j.handR], [j.shoulderL, j.elbowL, j.handL]]) {
      assert.ok(Math.abs(s.distanceTo(e) - BODY.upper * p.size) < 1e-6, `${p.role} at ${t}: the upper arm ${s.distanceTo(e).toFixed(3)}`);
      assert.ok(Math.abs(e.distanceTo(h) - BODY.fore * p.size) < 1e-6 + 0.002, `${p.role} at ${t}: the forearm ${e.distanceTo(h).toFixed(3)}`);
    }
    assert.ok(j.ankleR.y >= p.y && j.ankleL.y >= p.y && j.head.y > p.y + 1.4 * p.size, `${p.role} stands`);
  }
  // a bartender: along its stretch; at a stop facing the room, its hands on the counter's top
  const b = of("bartender")[0];
  let stops = 0;
  for (let t = 0; t < 120; t += 0.37) {
    const w = barWalk(b, t);
    assert.ok(w.z >= b.span![0] - 1e-9 && w.z <= b.span![1] + 1e-9);
    if (w.walking === 0 && !w.shelf) {
      staffPose(b, ctx(t), j);
      assert.ok(Math.abs(j.handR.y - b.counter!.y) < 0.06 && Math.abs(j.handL.y - b.counter!.y) < 0.06, `hands at the counter: ${j.handR.y.toFixed(2)} against ${b.counter!.y.toFixed(2)}`);
      stops++;
    }
  }
  assert.ok(stops > 20 && BAR.walk < 1.2);
  // a regular: one hand on the counter, out over it from the figure toward the wall
  for (const r of of("regular")) {
    staffPose(r, ctx(5), j);
    assert.ok([j.handR, j.handL].some((h) => Math.abs(h.y - r.counter!.y) < 0.06 && Math.abs(h.x) > Math.abs(r.x) + r.counter!.at), "a forearm on the counter, over its top");
  }
  // the desk: hands at its top
  for (const d of [...of("engineer"), ...of("operator")]) {
    staffPose(d, ctx(17), j);
    const rest = d.counter!.y + BODY.r.hand * d.size;
    assert.ok(Math.abs(j.handR.y - rest) < 0.01 && Math.abs(j.handL.y - rest) < 0.01 && j.handR.z < d.z - 0.3, `hands resting on the desk before it: ${j.handR.y.toFixed(3)} against ${rest.toFixed(3)}`);
    assert.ok(j.shoulderR.distanceTo(j.handR) < (BODY.upper + BODY.fore) * d.size - 0.03, "within the arm's reach, not at full stretch");
  }
});

test("the operator plays the show (the owner, 2026-12-07: \"Plays the show\"): a press with the lights' big flashes, one hand then the other, lifting just before and down on it; on a drop both hands up and slammed down on it, then a fist in the air; the cues: a moment a tenth of the rig's pairs accent at once, a drop the crowd's", () => {
  const op = of("operator")[0], j = newJoints();
  const cues = { taps: [20, 20.5, 21], slams: [30] };
  const y = (t: number, side: "R" | "L") => { staffPose(op, ctx(t, cues), j); return side === "R" ? j.handR.y : j.handL.y; };
  const desk = op.counter!.y + BODY.r.hand * op.size;
  // the first tap the right hand's, the second the left's
  assert.ok(y(20 - PLAY.press / 2, "R") > desk + PLAY.lift * 0.6 && Math.abs(y(20 - PLAY.press / 2, "L") - desk) < 0.05, "the right lifts before the first");
  assert.ok(Math.abs(y(20, "R") - desk) < 0.05, "and presses on it");
  assert.ok(y(20.5 - PLAY.press / 2, "L") > desk + PLAY.lift * 0.6 && Math.abs(y(20.5 - PLAY.press / 2, "R") - desk) < 0.05, "the left the second");
  // the slam: both up before it, both down on it, the right fist over the head after
  assert.ok(y(30 - PLAY.wind / 2, "R") > desk + PLAY.raise * 0.6 && y(30 - PLAY.wind / 2, "L") > desk + PLAY.raise * 0.6, "both hands up before the drop");
  assert.ok(Math.abs(y(30, "R") - desk) < 0.05 && Math.abs(y(30, "L") - desk) < 0.05, "down on it");
  staffPose(op, ctx(30 + PLAY.fist + 0.6, cues), j);
  assert.ok(j.handR.y > j.head.y + 0.2 && Math.abs(j.handL.y - desk) < 0.05, `a fist in the air: ${j.handR.y.toFixed(2)} over a head at ${j.head.y.toFixed(2)}`);
  staffPose(op, ctx(30 + PLAY.fist + PLAY.held + 0.6, cues), j);
  assert.ok(Math.abs(j.handR.y - desk) < 0.05, "and back on the desk");
  // the engineer does not play
  const eng = of("engineer")[0];
  staffPose(eng, ctx(30 - PLAY.wind / 2, cues), j);
  assert.ok(Math.abs(j.handR.y - eng.counter!.y - BODY.r.hand * eng.size) < 0.01);
  // the cues from the lights' accents: 20 pairs, three together a tenth of them or more is a press, one alone not;
  // a press near a drop is the drop's
  const pairs = Array.from({ length: 20 }, () => [] as { t0: number }[]);
  for (let p = 0; p < 3; p++) pairs[p].push({ t0: 10 + p * 0.01 }, { t0: 40.01 });
  pairs[7].push({ t0: 15 });
  const c = staffCues(pairs, [40]);
  assert.deepEqual(c, { taps: [10], slams: [40] });
  assert.equal(PLAY.share, 0.1);
});

test("as drawn: a limb's matrix takes the unit cylinder's ends to its joints and its radius out", () => {
  const out = new Float32Array(16), a = new Vector3(1, 2, 3), b = new Vector3(1.3, 2.8, 2.6);
  limbMatrix(a, b, 0.05, out, 0);
  const m = new Vector3();
  const top = m.set(0, 0.5, 0).applyMatrix4({ elements: out } as never).clone(), bottom = m.set(0, -0.5, 0).applyMatrix4({ elements: out } as never).clone(), side = m.set(1, 0, 0).applyMatrix4({ elements: out } as never).clone();
  assert.ok(top.distanceTo(b) < 1e-5 && bottom.distanceTo(a) < 1e-5);
  assert.ok(Math.abs(side.distanceTo(a.clone().add(b).multiplyScalar(0.5)) - 0.05) < 1e-5);
});

test("they stop the beams (the owner, 2026-12-07: \"lets fix those couple of issues\"): each one's torso, head, arms and legs as capsules on the limbs drawn, posed with them; a beam at a guard's chest ends on it, a crowd's landing; one over their heads goes on; the scene poses the bodies with the meshes and the page hands them to the beams", () => {
  const j = newJoints(), bodies = new Bodies(people.length, STAFF_CAPSULES);
  for (const t of [3.3, 40.2]) people.forEach((p, i) => {
    staffPose(p, ctx(t), j);
    const caps = bodies.people[i];
    staffBodies(p, j, caps);
    assert.equal(caps.length, STAFF_CAPSULES);
    assert.deepEqual([caps[0].a, caps[0].b, caps[1].a], [j.pelvis.toArray(), j.neck.toArray(), j.head.toArray()], "the torso and the head");
    assert.deepEqual([caps[3].a, caps[3].b, caps[9].b], [j.elbowR.toArray(), j.handR.toArray(), j.ankleL.toArray()], "a forearm, a shin");
    assert.ok(Math.abs(caps[0].r - BODY.r.belly * p.size) < 1e-12 && Math.abs(caps[1].r - BODY.r.hair * p.size) < 1e-12 && caps.every((c) => c.r > 0.03 && c.r < 0.2));
  });
  bodies.update();
  // a beam along the pit at a guard's chest, from the stage's side: on its back
  const g = of("security")[0], gi = people.indexOf(g);
  staffPose(g, ctx(40.2), j);
  const chest = j.pelvis.clone().lerp(j.neck, 0.6), from = (y: number) => new Vector3(chest.x, y, chest.z - 1.2), d = new Vector3(0, 0, 1);
  VENUE.people = bodies;
  try {
    const e = beamEnd(from(chest.y), d, 90);
    assert.ok(e.surface === "crowd" && e.len > 0.9 && e.len < 1.2 && e.normal.z < -0.5, `${e.surface} at ${e.len.toFixed(2)} m`);
    assert.ok(Math.abs(e.len - (1.2 - BODY.r.belly * g.size)) < 0.12, "on the torso's back");
    VENUE.people = null;
    assert.ok(beamEnd(from(chest.y), d, 90).len > 1.3, "without them, on past");
    VENUE.people = bodies;
    assert.ok(beamEnd(from(j.head.y + 0.25), d, 90).len > 1.3, "over the head, on");
  } finally { VENUE.people = null; }
  assert.ok(bodies.people[gi].length === STAFF_CAPSULES);
  const scene = fs.readFileSync(path.join(here, "scene.ts"), "utf-8"), main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.match(scene, /staffMatrices\(p, S\.j, L, J, i\); staffBodies\(p, S\.j, S\.bodies\.people\[i\]\); \}\);[\s\S]{0,120}S\.bodies\.update\(\);/);
  assert.match(scene, /placeStaff\(plan, CROWD\.figures, Object\.values\(file\.cameras\)\.map\(\(c\) => c\.pos\), HEADS\.map\(\(h\) => h\.pos\)\)/);
  assert.match(main, /if \(params\.get\("clip"\) !== "0"\) \{ VENUE\.hall = rig\.hall\?\.solids \?\? null; VENUE\.people = rig\.staff\?\.group\.visible \? rig\.staff\.bodies : null; \}/);
});
