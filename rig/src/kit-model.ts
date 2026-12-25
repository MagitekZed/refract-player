// The drum kit as drawn: the drummer spike's kit (rig/drummer.html, 2026-11-16), shared with the stage (src/stage.ts).
// Its frame is the drummer's (src/drummer.ts KIT, KICK, HIHAT_PEDAL, BODY): the floor at y 0, the drummer on the
// throne facing +z, the kit in front of them. `poseKit` moves what a drummer moves (the pedals, the beater, the
// cymbals' sway); the page flashes the heads it is handed.
import { Group, Mesh, CylinderGeometry, SphereGeometry, BoxGeometry, Quaternion, Vector3, type Material } from "three";
import { KIT, KICK, HIHAT_PEDAL, BODY, type V3, type Piece, type Pose } from "./drummer";

export interface KitMaterials { shell: Material; head: Material; front: Material; hoop: Material; cymbal: Material; stand: Material; seat: Material }
export interface KitModel {
  group: Group;
  /** each drum's batter head (its own material where `flash` was asked: the page lights it on a hit) */
  heads: Partial<Record<Piece | "kick", Mesh>>;
  crash: Group; ride: Group; hatTop: Group;
  pedalPlate: Mesh; beater: Mesh; beaterHead: Mesh; hatPlate: Mesh;
  /** a kit that moves its own parts (src/kit-detail.ts: its footboards hinge at their heels): poseKit hands it the pose */
  pose?: (p: Pose | null) => void;
  /** its small detail, in a group a far camera hides (src/kit-detail.ts) */
  fine?: Group;
}

const UP = new Vector3(0, 1, 0), A = new Vector3(), B = new Vector3(), Q = new Quaternion();
const unitCyl = new CylinderGeometry(1, 1, 1, 14), unitSphere = new SphereGeometry(1, 16, 12);

/** A cylinder of radius `r` between two points. */
export function placeBone(m: Mesh, a: V3, b: V3): Mesh {
  A.set(a[0], a[1], a[2]); B.set(b[0], b[1], b[2]);
  const d = B.clone().sub(A), l = Math.max(1e-4, d.length());
  m.position.copy(A).addScaledVector(d, 0.5);
  m.quaternion.copy(Q.setFromUnitVectors(UP, d.divideScalar(l)));
  m.scale.set(m.userData.r, l, m.userData.r);
  return m;
}

/** The kit, built into its own group in the drummer's frame. `flash`: each drum head gets its own material. */
export function buildKit(M: KitMaterials, opts: { flash?: boolean } = {}): KitModel {
  const group = new Group();
  const add = <T extends Mesh | Group>(o: T): T => { group.add(o); return o; };
  const bone = (material: Material, r: number): Mesh => { const m = new Mesh(unitCyl, material); m.userData.r = r; return add(m); };
  const ball = (material: Material, r: number): Mesh => { const m = new Mesh(unitSphere, material); m.scale.setScalar(r); return add(m); };
  const headMat = () => (opts.flash ? M.head.clone() : M.head);
  /** a drum: its shell below the head (the head turned toward the drummer by `tilt` radians) */
  const drum = (p: V3, r: number, depth: number, tilt: number, toFloor: boolean): Mesh => {
    const g = new Group();
    const shell = new Mesh(new CylinderGeometry(r, r, depth, 28, 1, true), M.shell); shell.position.y = -depth / 2; g.add(shell);
    const head = new Mesh(new CylinderGeometry(r, r, 0.01, 28), headMat()); g.add(head);
    const hoop = new Mesh(new CylinderGeometry(r + 0.01, r + 0.01, 0.025, 28, 1, true), M.hoop); g.add(hoop);
    g.position.set(p[0], p[1], p[2]); g.rotation.x = -tilt; add(g);
    if (toFloor) placeBone(bone(M.stand, 0.012), [p[0], p[1] - depth, p[2] - 0.05], [p[0], 0, p[2] - 0.1]);
    return head;
  };
  const heads: KitModel["heads"] = {};
  heads.snare = drum(KIT.snare.at, KIT.snare.r, 0.14, KIT.snare.tilt, true);
  heads.tom1 = drum(KIT.tom1.at, KIT.tom1.r, 0.2, KIT.tom1.tilt, false);
  heads.tom2 = drum(KIT.tom2.at, KIT.tom2.r, 0.22, KIT.tom2.tilt, false);
  heads.floor = drum(KIT.floor.at, KIT.floor.r, 0.42, KIT.floor.tilt, true);
  // the toms' mount on the kick
  for (const t of [KIT.tom1.at, KIT.tom2.at]) placeBone(bone(M.stand, 0.014), [t[0], t[1] - 0.2, t[2] + 0.06], [KICK.at[0] + (t[0] - KICK.at[0]) * 0.3, KICK.at[1] + KICK.r, KICK.at[2] + 0.1]);
  // the kick: lying along z, its batter head toward the drummer, the beater on the pedal
  {
    const g = new Group();
    const shell = new Mesh(new CylinderGeometry(KICK.r, KICK.r, 0.4, 32, 1, true), M.shell); shell.rotation.x = Math.PI / 2; g.add(shell);
    const front = new Mesh(new CylinderGeometry(KICK.r, KICK.r, 0.01, 32), M.front); front.rotation.x = Math.PI / 2; front.position.z = 0.2; g.add(front);
    const batter = new Mesh(new CylinderGeometry(KICK.r, KICK.r, 0.01, 32), headMat()); batter.rotation.x = Math.PI / 2; batter.position.z = -0.2; g.add(batter);
    for (const z of [-0.2, 0.2]) { const hoop = new Mesh(new CylinderGeometry(KICK.r + 0.012, KICK.r + 0.012, 0.03, 32, 1, true), M.hoop); hoop.rotation.x = Math.PI / 2; hoop.position.z = z; g.add(hoop); }
    g.position.set(KICK.at[0], KICK.at[1], KICK.at[2] + 0.2); add(g);
    heads.kick = batter;
  }
  const pedalPlate = add(new Mesh(new BoxGeometry(0.09, 0.015, 0.26), M.stand));
  const beater = bone(M.stand, 0.008), beaterHead = ball(M.front, 0.03);
  const hatPlate = add(new Mesh(new BoxGeometry(0.08, 0.015, 0.24), M.stand)); hatPlate.position.set(HIHAT_PEDAL[0], 0.03, HIHAT_PEDAL[2]);
  /** a cymbal: a shallow cone on a stand, turned toward the drummer by `tilt` */
  const cymbal = (p: V3, r: number, stand: V3, tilt = 0): Group => {
    const g = new Group();
    g.userData.tilt = tilt;
    const disc = new Mesh(new CylinderGeometry(0.02, r, 0.035, 32, 1, true), opts.flash ? M.cymbal.clone() : M.cymbal); g.add(disc);
    const bell = new Mesh(new SphereGeometry(0.035, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.cymbal); bell.position.y = 0.012; g.add(bell);
    g.position.set(p[0], p[1], p[2]); g.rotation.x = -tilt; add(g);
    placeBone(bone(M.stand, 0.01), [p[0], p[1] - 0.02, p[2]], stand);
    placeBone(bone(M.stand, 0.012), stand, [stand[0], 0, stand[2]]);
    return g;
  };
  const crash = cymbal(KIT.crash.body!, KIT.crash.r, [0.64, 1.05, 0.6], KIT.crash.tilt);
  const ride = cymbal(KIT.ride.body!, KIT.ride.r, [-0.76, 0.9, 0.56], KIT.ride.tilt);
  const HAT = KIT.hihat.body!;
  const hatTop = cymbal(HAT, KIT.hihat.r, [HAT[0], HAT[1] - 0.03, HAT[2]]);
  const hatBottom = add(new Mesh(new CylinderGeometry(KIT.hihat.r, 0.02, 0.03, 32, 1, true), M.cymbal)); hatBottom.position.set(HAT[0], HAT[1] - 0.025, HAT[2]);
  // the throne
  { const seat = add(new Mesh(new CylinderGeometry(0.19, 0.17, 0.08, 24), M.seat)); seat.position.set(BODY.pelvis[0], BODY.pelvis[1] - 0.1, BODY.pelvis[2] - 0.02); placeBone(bone(M.stand, 0.02), [BODY.pelvis[0], BODY.pelvis[1] - 0.14, BODY.pelvis[2] - 0.02], [BODY.pelvis[0], 0, BODY.pelvis[2] - 0.02]); }
  const kit: KitModel = { group, heads, crash, ride, hatTop, pedalPlate, beater, beaterHead, hatPlate };
  poseKit(kit, null);
  return kit;
}

/** The kit as a drummer moves it at a pose (null: at rest): the kick pedal and its beater, the cymbals' sway, the hi-hat
 *  pedal. */
export function poseKit(kit: KitModel, p: Pose | null): void {
  if (kit.pose) { kit.pose(p); return; }
  const press = p?.pedal ?? 0;
  kit.pedalPlate.position.set(KICK.pedal[0], 0.04 - press * 0.02, KICK.pedal[2]); kit.pedalPlate.rotation.x = 0.35 - press * 0.3;
  const pivot: V3 = [KICK.pedal[0], 0.12, KICK.pedal[2] + 0.14];
  const ang = -0.9 + press * 0.95;   // back off the head, forward onto it on a kick
  const end: V3 = [pivot[0], pivot[1] + Math.cos(ang) * 0.24, pivot[2] + Math.sin(ang) * 0.24 + 0.05];
  placeBone(kit.beater, pivot, end); kit.beaterHead.position.set(end[0], end[1], end[2]);
  kit.crash.rotation.set(-kit.crash.userData.tilt + (p?.cymbal.crash ?? 0) * 0.18, 0, (p?.cymbal.crash ?? 0) * 0.06);
  kit.ride.rotation.set(-kit.ride.userData.tilt + (p?.cymbal.ride ?? 0) * 0.08, 0, 0);
  kit.hatTop.rotation.set((p?.cymbal.hihat ?? 0) * 0.05, 0, 0);
  const hat = p?.hatPedal ?? 0;
  kit.hatPlate.position.y = 0.04 - hat * 0.02; kit.hatPlate.rotation.x = 0.35 - hat * 0.3;
}
