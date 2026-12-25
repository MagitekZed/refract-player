// The rig as geometry: the scene file's set pieces (floor, stage lip, LED wall or LED triangle, lattice trusses,
// the crowd mass, scenic panels) and the heads as four instanced meshes (base, yoke, head, lens). The floor, the
// crowd and the panels are lit by the same light buffer the fog reads, so a beam and its hit always agree;
// everything else only gets a dim hemisphere so the steel reads as a place without competing with the light
// ("near-black canvas; solid objects may be visible").
import {
  BoxGeometry, CylinderGeometry, CircleGeometry, PlaneGeometry, SphereGeometry, BufferGeometry, Float32BufferAttribute, InstancedMesh, Mesh, Scene, HemisphereLight,
  Matrix4, Vector3, Color, InstancedBufferAttribute, DoubleSide, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  type Texture,
} from "three";
import { MeshStandardNodeMaterial, MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, uniform, Loop, If, int, float, vec2, vec3, dot, max, clamp, exp, sqrt, pow, positionWorld, normalWorld, uv, sin, cos, fract, abs, mix, smoothstep, select, texture, positionLocal, cameraPosition, attribute, instancedBufferAttribute, positionGeometry, normalGeometry, normalLocal, normalize, mod, min, vertexStage } from "three/tsl";
import { ScreenUniforms, screenColour } from "./screen-nodes";
import { litByBeams as beamLit, shinyByBeams, type Room, type Surface } from "./shine";
import { trussGeometry, headModel, headModelBefore, wallFrame, ROOM } from "./room-detail";
import { buildHall, hallPlan, hallSolids, HALL, CLUB, type HallPlan } from "./hall";
import { litByRoom, litByReach, type RoomLight } from "./room-light";
import type { ShadowSource } from "./shadows";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { HEADS, HEAD_PIVOT, HEAD_LENS, CROWD, beamDir, tiltAxis, crowdLumps, crowdGrid, type FixtureClass } from "./rig";
import { figureGeometry, figureMatrix, armGeometry, heldGeometry, nearestFirst, FIGURE_DETAIL, ARM_DETAIL, ARM, ARM_ON, ZONE, OPT, MOVES, RAISE, HELD, PHONE, LIGHTER, GLOW_LEAST, HELD_PIECE, PHONE_RISE, type CrowdFigures, type CrowdMotion, type FigureDetail, type ArmDetail } from "./crowd";
import { personGeometry, lookOf, LOOK } from "./crowd-look";
import { placeStaff, staffPose, staffMatrices, staffBodies, staffColours, newJoints, LIMBS, JOINTS, STAFF_CAPSULES, type Staff, type StaffCues, type Joints } from "./staff";
import { Bodies, type Solids } from "./band-solids";

/** The near figures' tessellation, and how close to a camera (m, to the head) a figure wears it: at 8 segments a head
 *  shows its facets within a few metres of the low and crowd cameras; beyond 9 m it is about 30 px across at 1440p and
 *  the default detail holds. */
const NEAR_DETAIL: FigureDetail = { around: 14, domeRows: 4, headRows: 7 };
const NEAR_ARM_DETAIL: ArmDetail = { around: 10, capRows: 2 };
/** Floats per raiser in the arms' instance buffer (five vec4). */
const ARM_STRIDE = 28;
/** a figure's own numbers, one row of the crowd's instance buffer (scene.ts figures): six vec4s */
const FIG_STRIDE = 24;
const LOD_NEAR = 9;
/** The crowd's uniforms (Rig.crowdU). */
type CrowdUniforms = RigScene["crowdU"];
/** One crowd as drawn (RigScene figures: the floor's, the balcony's): its figures, its two meshes and every figure's
 *  rows for them, the cameras it was last shared out for and the order then, its raisers' arms and held lights, and
 *  how many of its figures and raisers are at each detail. */
interface CrowdDraw {
  c: CrowdFigures; near: InstancedMesh; far: InstancedMesh; all: { m: Float32Array; f: Float32Array }; cams: number[][];
  /** the figures' draw order at the last sharing out */
  order?: Uint32Array;
  arms: { near: Mesh; far: Mesh; figure: number[]; /** each figure's place among the raisers, -1 for none */ place: Int32Array; all: Float32Array; held: { phone: Mesh; lighter: Mesh } } | null;
  counts: [number, number]; armCounts: [number, number];
}
/** The club's people as drawn (RigScene staffMeshes): who they are, their two meshes, the joints posed into, the
 *  operator's cues, and their bodies as the beams meet them (posed with them every frame). */
interface StaffDraw { group: Group; people: Staff[]; limbs: InstancedMesh; joints: InstancedMesh; j: Joints; cues: StaffCues; bodies: Bodies }
const DEG = Math.PI / 180;
/** A figure's moves on the GPU, as crowd.ts figureMotion makes them on the CPU (the beams' stop reads that): from its
 *  lag, its seed, its zeal and its hop, its drive (`d`), its beat into its bar (`b`), its bounce's weight (`wb`), the
 *  sway on the bar before the gain (`bar`), and its offset up (`dy`) and its sway about its feet (`ang`, radians). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function crowdMove(u: CrowdUniforms, lag: any, seed: any, zeal: any, hop: any) {
  const M = MOVES;
  const d = min(u.energy.mul(zeal.mul(M.drive[1]).add(M.drive[0])), M.driveTop);
  const a = fract(seed.mul(13.7)).mul(M.ampVar).add(M.amp);
  const b = u.beat.sub(lag).sub(u.barBeat);
  // the bounce: lowest just after the beat, on the toes half a bounce on
  const dip = cos(fract(b.div(u.pulseP)).sub(M.dipAt).mul(2 * Math.PI)).mul(0.5).add(0.5);
  const wb = smoothstep(M.bounce[0], M.bounce[1], d);
  const bounce = a.mul(wb).mul(float(1).sub(dip).mul(M.up).sub(dip.mul(M.down)));
  // the jump: on the ground (a crouch) from its landing, then in the air until the next
  const wj = smoothstep(M.jump[0], M.jump[1], d);
  const T = u.jumpP.mul(max(u.bl, 0.05));
  const air = min(T.mul(M.air), sqrt(hop.mul(8 / M.G)));
  const ground = float(1).sub(air.div(T));
  const q = fract(b.sub(M.landAt).div(u.jumpP));
  const uu = q.sub(ground).div(float(1).sub(ground));
  const jump = select(q.lessThan(ground), sin(q.div(ground).mul(Math.PI)).mul(a).mul(-M.crouch), air.mul(air).mul(M.G / 8).mul(uu.mul(float(1).sub(uu)).mul(4)));
  const dy = u.bob.mul(mix(bounce, jump, wj));
  // the sway on the bar, and the figure's own slow drift
  const on = smoothstep(M.swayOn[0], M.swayOn[1], u.energy);
  const size = float(1).sub(wb.mul(1 - M.swayKeep)).mul(fract(seed.mul(5.3)).mul(0.6).add(0.7)).mul(on).mul(M.swayDeg * DEG);
  const bar = size.mul(sin(b.div(u.barN).mul(2 * Math.PI).add(seed.sub(0.5).mul(M.spread))));
  const rate = fract(seed.mul(7.13)).mul(M.idle[1]).add(M.idle[0]);
  const idle = sin(u.t.mul(rate).mul(Math.PI * 2).add(seed.mul(Math.PI * 2))).mul(M.idleDeg * DEG);
  return { d, b, wb, bar, dy, ang: u.sway.mul(bar.add(idle)) };
}
/** How far up a raiser's arms are on the GPU (crowd.ts armUp, handsUp, clapUp, phoneUp): `rank` its place in the
 *  queue for hands up, `armR` and `armL` the arms it raises, `seed` its armSeed, `sway` its swaySeed (its phone's own
 *  while: crowd.ts phoneDelay); `rhoR` and `rhoL` each arm, `clap` how
 *  far into a clap, `phone` how far up its light (in its right where it raises that, crowd.ts phoneSide; its other
 *  arm comes down for it). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function crowdRaise(u: CrowdUniforms, rank: any, armR: any, armL: any, seed: any, sway: any) {
  // (crowd.ts moving: from one to the other after the call, the arm starting its own while after it)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const moving = (from: any, to: any, since: any, wait: any, up: number = RAISE.up, down: number = RAISE.down) => {
    const x = since.sub(wait).div(select(to.greaterThan(from), float(up), float(down))).clamp(0.0, 1.0);
    return mix(from, to, x.mul(x).mul(float(3).sub(x.mul(2))));
  };
  const both = armR.mul(armL).greaterThan(0.5), right = armR.greaterThan(0.5);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const on = (v: any) => select(v.greaterThan(0.0).and(rank.lessThanEqual(v)), float(1), float(0));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clapOn = (v: any) => select(both.and(v.greaterThanEqual(0.5)), float(1), float(0));
  // (the phones' queue: the hands' from its other end, crowd.ts phoneRank)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const phoneOn = (v: any) => select(v.greaterThan(0.0).and(float(1).sub(rank).lessThanEqual(v)), float(1), float(0));
  const stagger = seed.mul(RAISE.stagger);
  const hands = moving(on(u.handsFrom), on(u.handsTo), u.handsSince, stagger), clap = moving(clapOn(u.clapFrom), clapOn(u.clapTo), u.clapSince, stagger);
  // (a phone over a room's while: crowd.ts PHONE_RISE, phoneDelay)
  const pFrom = phoneOn(u.phonesFrom), pTo = phoneOn(u.phonesTo), delay = pow(fract(seed.mul(61.7).add(sway.mul(13.3))), PHONE_RISE.curve);
  const phone = moving(pFrom, pTo, u.phonesSince, delay.mul(select(pTo.greaterThan(pFrom), float(PHONE_RISE.spread), float(PHONE_RISE.downSpread))), PHONE_RISE.up, PHONE_RISE.down);
  const own = max(hands, clap), lit = max(own, phone), other = own.mul(float(1).sub(phone));
  return { rhoR: armR.mul(select(right, lit, other)), rhoL: armL.mul(select(right, other, lit)), clap, phone };
}
/** One of a raiser's arms posed on the GPU (crowd.ts armPose, armJoints), from the arms' rows (scene.ts arms: A to
 *  E), `side` 1 the right or -1 the left: its figure's moves (`mv`), how far up (`rho`), its light's (`wp`: none in
 *  the other arm), the hand's rock (`wave`), the turn about z then toward the stage for a point or a normal (`turn`
 *  with the upper arm's `c1`, `s1` or the forearm's `c2`, `s2`), and its joints in the unit frame. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function crowdArm(u: CrowdUniforms, A: any, B: any, C: any, D: any, E: any, side: any) {
  const deg = Math.PI / 180;
  const mv = crowdMove(u, A.z, A.w, B.x, B.y);
  const r = crowdRaise(u, B.z, C.w, D.w, E.w, A.w);
  const rho = select(side.greaterThan(0.0), r.rhoR, r.rhoL), wc = r.clap;
  const wp = select(side.mul(select(C.w.greaterThan(0.5), float(1), float(-1))).greaterThan(0.0), r.phone, float(0));
  // hands up, a fist pumped on the beat as the figure drives, a clap over the head, a light held up; hands held up
  // and lights sway with the room
  const ph = fract(mv.b.div(u.pulseP));
  const pc = cos(ph.sub(ARM.punchAt).mul(2 * Math.PI)).mul(0.5).add(0.5), punch = pc.mul(pc);
  const pw = select(B.w.greaterThan(0.5), smoothstep(0.3, 0.6, mv.d), float(0));
  const k1 = cos(ph.sub(ARM.clapAt).mul(2 * Math.PI)).mul(0.5).add(0.5), k2 = k1.mul(k1), shut = k2.mul(k2).mul(k2);
  const lighter = u.lighter.greaterThan(0.5), held = (a: number, b: number) => select(lighter, float(b), float(a));
  const upDeg = mix(mix(mix(float(ARM.vUp), punch.mul(ARM.pumpUpHigh - ARM.pumpUpLow).add(ARM.pumpUpLow), pw), shut.mul(ARM.clapShutUp - ARM.clapOpenUp).add(ARM.clapOpenUp), wc), held(HELD.phone.up, HELD.lighter.up), wp);
  const bendDeg = mix(mix(mix(float(ARM.vBend), punch.mul(ARM.pumpBendHigh - ARM.pumpBendLow).add(ARM.pumpBendLow), pw), shut.mul(ARM.clapShutBend - ARM.clapOpenBend).add(ARM.clapOpenBend), wc), held(HELD.phone.bend, HELD.lighter.bend), wp);
  const fwdDeg = mix(mix(float(ARM.forwardDeg), float(ARM.clapFwd), wc), held(HELD.phone.fwd, HELD.lighter.fwd), wp);
  const wave = rho.mul(mix(float(1).sub(pw).mul(float(1).sub(wc)).mul(ARM.wave), held(HELD.phone.wave, HELD.lighter.wave), wp)).mul(u.sway).mul(mv.bar);
  const alpha = rho.mul(upDeg).mul(deg).mul(side).add(wave), gamma = rho.mul(bendDeg).mul(deg).mul(side), beta = rho.mul(fwdDeg).mul(deg).negate();
  const cb = cos(beta), sb = sin(beta);
  // turned out about z by an angle, then toward the stage about x (crowd.ts armDir), for a point or a normal
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const turn = (q: any, ca: any, sa: any) => { const z1 = vec3(q.x.mul(ca).sub(q.y.mul(sa)), q.x.mul(sa).add(q.y.mul(ca)), q.z); return vec3(z1.x, z1.y.mul(cb).sub(z1.z.mul(sb)), z1.y.mul(sb).add(z1.z.mul(cb))); };
  const c1 = cos(alpha), s1 = sin(alpha), c2 = cos(alpha.add(gamma)), s2 = sin(alpha.add(gamma));
  // the joints (crowd.ts armJoints): the shoulder, the elbow along the upper arm, the fist's centre past the wrist
  const joint = vec3(side.mul(ARM.jx), ARM.jy, 0);
  const elbow = joint.add(turn(vec3(0, -1, 0), c1, s1).mul(ARM.upper));
  const fist = elbow.add(turn(vec3(0, -1, 0), c2, s2).mul(ARM.fore + ARM.fistAt));
  return { mv, rho, wp, wave, turn, c1, s1, c2, s2, joint, elbow, fist };
}
/** A point (or, `dir`, a normal) of a figure's unit frame in the world, moved as the figure moves (crowd.ts
 *  figureMotion: its sway about its feet, its lift), from its row's feet (A) and frame columns (C, D, E). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function figureWorld(A: any, C: any, D: any, E: any, floorY: number, mv: { dy: any; ang: any }, q: any, dir = false) {
  const cs = cos(mv.ang), sn = sin(mv.ang);
  if (dir) { const n = normalize(C.xyz.mul(q.x).add(D.xyz.mul(q.y)).add(E.xyz.mul(q.z))); return vec3(n.x.mul(cs).sub(n.y.mul(sn)), n.x.mul(sn).add(n.y.mul(cs)), n.z); }
  const p = vec3(A.x, floorY, A.y).add(C.xyz.mul(q.x)).add(D.xyz.mul(q.y)).add(E.xyz.mul(q.z));
  const rx = p.x.sub(A.x), ry = p.y.sub(floorY);
  return vec3(A.x.add(rx.mul(cs)).sub(ry.mul(sn)), ry.mul(cs).add(rx.mul(sn)).add(floorY).add(mv.dy), p.z);
}
import { type LightBuffer, type HitBuffer } from "./lights";
import { WallProgrammes } from "./wall";
import type { SceneFile, Piece } from "./scene-loader";
import { STAGE_SURFACES, type StageMaterials, type Role } from "./stage";
import type { FigureMaterials } from "./figure-model";
import { CLOTHES, BAND_COLOURS, type BandMaterials } from "./band-rig";

function lattice(length: number, axis: "x" | "y" | "z", size = 0.5, pitch = 1.0): BufferGeometry {
  const t = 0.05;
  const parts: BufferGeometry[] = [];
  const h = size / 2;
  for (const [a, b] of [[-h, -h], [h, -h], [-h, h], [h, h]]) parts.push(new BoxGeometry(length, t, t).translate(0, a, b));
  const n = Math.max(1, Math.round(length / pitch));
  const step = length / n;
  for (let i = 0; i < n; i++) {
    const x = -length / 2 + (i + 0.5) * step;
    const flip = i % 2 === 0 ? 1 : -1;
    parts.push(new BoxGeometry(t * 0.8, t * 0.8, Math.hypot(step, size)).rotateX(Math.atan2(size * flip, step)).rotateY(Math.PI / 2).translate(x, 0, -h));
    parts.push(new BoxGeometry(t * 0.8, t * 0.8, Math.hypot(step, size)).rotateX(Math.atan2(size * flip, step)).rotateY(Math.PI / 2).translate(x, 0, h));
    parts.push(new BoxGeometry(t * 0.8, size, t * 0.8).translate(x - step / 2, 0, -h));
    parts.push(new BoxGeometry(t * 0.8, size, t * 0.8).translate(x - step / 2, 0, h));
  }
  const g = mergeGeometries(parts, false)!;
  if (axis === "y") g.rotateZ(Math.PI / 2);
  if (axis === "z") g.rotateY(Math.PI / 2);
  return g;
}

/** A flat triangle in the plane z, base from -halfWidth to halfWidth at `bottom`, apex at `top`, uv (0..1, 0..1). */
function triangle(halfWidth: number, bottom: number, top: number, z: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([-halfWidth, bottom, z, halfWidth, bottom, z, 0, top, z], 3));
  g.setAttribute("normal", new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
  g.setIndex([0, 1, 2]);
  return g;
}

/** How much of the room's own light a metal's mirror gives back as a broad light (the rest of it is the lamps' own
 *  highlights, shine.ts). */
const STEEL = 0.3;
/** How much of the room's own light the crowd's figures take: the front rows in the stage's glow are plain shapes seen
 *  from the stage or from a camera beside it, drawn to be seen dark and from behind (at six tenths the nearest of
 *  them read as skittles in the band's shots). */
const CROWD_ROOM = 0.35;

/** LED pixels per metre of a wall piece when the scene gives no `pitch` (the spike's 112 x 36 on the 28 x 9 m
 *  wall; the house asks for 16, so a two-line title is legible from the wide camera). */
const LED_PITCH = 4;

/** The crowd mass: a lumpy dark surface over the house floor, `height` above it with +-`variation` of two-octave
 *  value noise at `cell` metres (deterministic: the same lumps every run), skirted down to the floor on all four
 *  sides so it reads as a mass with an edge at the pit rail, never as figures. One vertex per CROWD_STEP (0.4 m). The
 *  lumps and the grid are rig.ts's (crowdLumps, crowdGrid): the beams stop on this very surface (beamEnd). */
function crowdGeometry(halfW: number, zFrom: number, zTo: number, floorY: number, height: number, variation: number, cell: number): BufferGeometry {
  const [nx, nz] = crowdGrid(halfW, zFrom, zTo);
  const h = crowdLumps(floorY, height, variation, cell);
  const pos: number[] = [], idx: number[] = [];
  const top = (i: number, j: number) => i * (nz + 1) + j;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = -halfW + (i / nx) * halfW * 2, z = zFrom + (j / nz) * (zTo - zFrom);
    pos.push(x, h(x, z), z);
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = top(i, j), b = top(i + 1, j), c = top(i, j + 1), d = top(i + 1, j + 1);
    idx.push(a, c, b, b, c, d);
  }
  // skirts: each edge's top vertices again, and a row on the floor below them (their own vertices, so the
  // skirt's normals are the wall's, not the top's)
  const edge = (cells: number, at: (k: number) => [number, number]) => {
    const base = pos.length / 3;
    for (let k = 0; k <= cells; k++) { const [x, z] = at(k); pos.push(x, h(x, z), z, x, floorY, z); }
    for (let k = 0; k < cells; k++) { const a = base + k * 2, b = a + 1, c = a + 2, d = a + 3; idx.push(a, b, c, c, b, d); }
  };
  edge(nx, (k) => [-halfW + (k / nx) * halfW * 2, zFrom]);
  edge(nx, (k) => [-halfW + (k / nx) * halfW * 2, zTo]);
  edge(nz, (k) => [-halfW, zFrom + (k / nz) * (zTo - zFrom)]);
  edge(nz, (k) => [halfW, zFrom + (k / nz) * (zTo - zFrom)]);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A class of fixtures as drawn (every head, for the room as it was): its parts instanced, and each glass's colour. */
interface HeadSet { cls: FixtureClass | null; base: InstancedMesh; yoke: InstancedMesh; head: InstancedMesh; lens: InstancedMesh; colour: InstancedBufferAttribute }

export class RigScene {
  readonly scene = new Scene();
  /** `wallUseTex` 1 shows the programme texture (wall.ts) on the LED surface instead of the procedural pattern */
  readonly u = { wallIntensity: uniform(0.2), wallColour: uniform(new Color(1, 0.2, 0.1)), wallPattern: uniform(1), time: uniform(0), wallUseTex: uniform(0) };
  /** the big screens' look and their feed (src/screens.ts): the side screens show it, the LED wall takes it at `wall` */
  readonly screenU = new ScreenUniforms();
  /** the laser landings on the crowd (decision 12): the beam's own stripe over the heads it grazes, and the pool around where it lands */
  readonly hitU = { stripe: uniform(1), pool: uniform(1) };
  /** the figures' motion (crowd.ts CrowdMotion, set each frame by setCrowdMotion) and `near`: a figure whose head is
   *  within `near` m of the camera is not drawn (a camera held in the crowd) */
  readonly crowdU = { beat: uniform(0), barBeat: uniform(0), barN: uniform(4), bl: uniform(0.5), pulseP: uniform(1), jumpP: uniform(1), energy: uniform(0), handsFrom: uniform(0), handsTo: uniform(0), handsSince: uniform(100), clapFrom: uniform(0), clapTo: uniform(0), clapSince: uniform(100), phonesFrom: uniform(0), phonesTo: uniform(0), phonesSince: uniform(100), lighter: uniform(0), t: uniform(0), bob: uniform(1), sway: uniform(1), near: uniform(0.9) };
  /** the crowd's figures as drawn (a scene with a figures crowd): its two meshes, near and far */
  crowd: Group | null = null;
  /** the LED surface's programme renderer (null for a scene without an LED piece); its LED grid is `wallPixels` */
  readonly wall: WallProgrammes | null = null;
  readonly wallPixels: [number, number] = [0, 0];
  /** the fixtures as drawn: one set of instanced parts a class (the room rebuilt: src/room-detail.ts), or one set for
   *  every head (the room as it was); and each head's set and place in it */
  private readonly sets: HeadSet[] = [];
  private readonly where: { set: HeadSet; k: number }[] = [];
  /** the beams' light on a surface of the given albedo (the floor's, the gear's): kept for the stage set (stageMaterials) */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private lit: (albedo: number | any) => any = () => vec3(0);
  /** the hall as laid out round the rig (src/hall.ts), where the scene has one and it is drawn; in a club, what the
   *  beams stop on in it (hallSolids: the balcony and the stairs) */
  hall: { plan: HallPlan; triangles: number; solids: Solids | null } | null = null;
  private m = new Matrix4(); private x = new Vector3(); private y = new Vector3(); private z = new Vector3(); private p = new Vector3(); private up = new Vector3();

  /** `hits`: the laser landings the crowd is lit by (a scene with a crowd); `shadows`: the lamps' maps (src/shadows.ts),
   *  for the deck and the stage's own things: the band's shadows fall on them, and not on the crowd; `room`: the room
   *  rebuilt (src/room-detail.ts: its trusses and fixtures in the beams' light, with their highlights; the glow they
   *  mirror), or null for the room as it was; `roomLight`: the room's own light (src/room-light.ts), where the scene
   *  has a hall: the floor, the trusses and the fixtures take it (while it is on), and the hall is lit by it and by
   *  the lamps that reach it; `hall` false: the scene's hall not drawn */
  constructor(lights: LightBuffer, file: SceneFile, hits: HitBuffer | null = null, shadows: ShadowSource | null = null, room: Room | null = null, roomLight: RoomLight | null = null, hall = true, club = true, person = true) {
    const scene = this.scene;
    scene.background = new Color(0, 0, 0);
    scene.add(new HemisphereLight(0x303848, 0x000000, 0.5));

    // surfaces the beams hit: albedo x (sum of cone irradiance) as emissive, plus the dim hemisphere
    // (src/shine.ts, with the shiny surfaces' light beside it)
    const litByBeams = beamLit(lights);
    // The laser landings (decision 12): a beam that ends on the crowd lights the lumps it grazes on the way in (its own
    // stripe: the last metre and a half of the beam, 12 cm wide, on the faces turned toward it) and a soft pool around
    // where it lands (60 cm, the light scattered off whoever it hit), in its colour. The beam's cross-section is a few
    // centimetres, so its irradiance on a head is far above a spot's: the stripe carries the beam's colour at about
    // full strength, the pool a quarter. Only the crowd wears it; a scene without a crowd never fills the buffer.
    const STRIPE_LEN = 1.5, STRIPE_W = 0.12, POOL_R = 0.6, REACH2 = (STRIPE_LEN + 3 * STRIPE_W) ** 2;
    const litByHits = (h: HitBuffer) => Fn(() => {
      const p = positionWorld;
      const n = normalWorld;
      const acc = vec3(0).toVar();
      Loop({ start: int(0), end: h.countNode, type: "int", condition: "<" }, ({ i }) => {
        const b = i.mul(3);
        const H0 = h.node.element(b);
        const rel = p.sub(H0.xyz);
        const d2 = dot(rel, rel);
        If(d2.lessThan(REACH2), () => {
          const D = h.node.element(b.add(1)).xyz;
          const C = h.node.element(b.add(2)).xyz;
          const s = clamp(dot(rel, D).negate(), 0.0, STRIPE_LEN);          // metres back along the beam from its end
          const q = rel.add(D.mul(s));
          const stripe = exp(dot(q, q).mul(-1 / (STRIPE_W * STRIPE_W))).mul(max(dot(n, D).negate(), 0.0));
          const pool = exp(d2.mul(-1 / (POOL_R * POOL_R))).mul(0.25);
          acc.addAssign(C.mul(stripe.mul(this.hitU.stripe).add(pool.mul(this.hitU.pool))));
        });
      });
      return acc;
    })();
    const shaded = shadows ? beamLit(lights, shadows) : litByBeams;
    this.lit = shaded;
    // the room's own light on what stands in it (while it is on: `?ambient=0` leaves the floor and the steel as built)
    const ambient = roomLight?.enabled ? litByRoom(roomLight) : null;
    const floorMat = new MeshStandardNodeMaterial({ color: 0x1a1a1c, roughness: 0.92, metalness: 0.05 });
    floorMat.emissiveNode = ambient ? shaded(0.22).add(ambient(0.22)) : shaded(0.22);
    const dark = new MeshStandardNodeMaterial({ color: 0x111111, roughness: 0.9 });
    const frameMat = new MeshStandardNodeMaterial({ color: 0x0c0c0c, roughness: 0.9 });
    const steel = new MeshStandardNodeMaterial({ color: 0x4a4d52, roughness: 0.55, metalness: 0.7 });
    // the room rebuilt: what it is made of, in the beams' own light (a lamp that crosses a truss lights it)
    // (with the room's own light they take that, by where they stand, and mirror no glow that is the same the room
    // over: a truss at the back of a dark house is not lit by the stage's light as if it stood in it)
    const shiny = room ? shinyByBeams(lights, ambient ? { glow: uniform(new Vector3()), peak: room.peak, hold: room.hold } : room) : null;
    const made = (s: Surface, colour: number, rough: number, metal: number) => {
      const m = new MeshStandardNodeMaterial({ color: colour, roughness: rough, metalness: metal });
      // (the room's light on a metal: its matte share, and a little of its mirror's, as a rough metal gives a broad
      // light back: STEEL of it, so a truss is lit about as the floor under it is)
      const a = s.albedo as [number, number, number], k = s.metal ?? 0, t = (s.tint ?? [1, 1, 1]) as [number, number, number];
      m.emissiveNode = ambient ? shiny!(s).add(ambient(vec3(a[0] * (1 - k) + t[0] * k * STEEL, a[1] * (1 - k) + t[1] * k * STEEL, a[2] * (1 - k) + t[2] * k * STEEL))) : shiny!(s);
      return m;
    };
    const trussMat = shiny ? made(ROOM.aluminium, 0x4a4d52, 0.55, 0.7) : steel;

    // LED surfaces: a dim procedural programme (the spike's band and bars), or the programme texture (wall.ts) when a
    // cue names a programme; capped so it never dominates. `pixels` is the LED count across and up. The first LED
    // piece gets the programme renderer; the select keeps the procedural path's arithmetic exactly as it was.
    const u = this.u;
    const ledMaterial = (pixels: [number, number]) => {
      const mat = new MeshBasicNodeMaterial();
      if (!this.wall) { (this as { wall: WallProgrammes | null }).wall = new WallProgrammes(pixels[0], pixels[1]); this.wallPixels[0] = pixels[0]; this.wallPixels[1] = pixels[1]; }
      const tex = this.wall!.texture;
      mat.colorNode = Fn(() => {
        const uvw = uv();
        const px = fract(uvw.mul(vec2(pixels[0], pixels[1])));                       // LED pitch
        const pixel = smoothstep(0.0, 0.25, px.x).mul(smoothstep(1.0, 0.75, px.x)).mul(smoothstep(0.0, 0.25, px.y)).mul(smoothstep(1.0, 0.75, px.y));
        const band = sin(uvw.y.mul(6.0).sub(u.time.mul(0.6))).mul(0.5).add(0.5);
        const bars = abs(sin(uvw.x.mul(18.0).add(u.time.mul(0.25))));
        const content = mix(band, bars.mul(band), u.wallPattern.clamp(0, 1));
        const procedural = vec3(u.wallColour).mul(u.wallIntensity).mul(content.mul(0.85).add(0.15)).mul(pixel.mul(0.7).add(0.3));
        const programme = texture(tex, uvw).rgb.mul(u.wallIntensity).mul(pixel.mul(0.7).add(0.3));
        const shown = select(u.wallUseTex.greaterThan(0.5), programme, procedural);
        // the live feed (the big screens' camera, src/screens.ts) in a 16:9 window in the wall's middle, at its own LEDs,
        // the programme dimmed either side; crossfaded in by `screenU.wall` (0: the wall as it was)
        const win = Math.min(1, 16 / 9 / (pixels[0] / pixels[1]));
        const inWin = select(abs(uvw.x.sub(0.5)).lessThan(win / 2), float(1), float(0));
        const live = screenColour(this.screenU, vec2(uvw.x.sub(0.5).div(win).add(0.5), uvw.y), [Math.round(pixels[0] * win), pixels[1]]).mul(inWin).add(shown.mul(float(1).sub(inWin)).mul(0.3));
        return mix(shown, live, this.screenU.wall);
      })();
      return mat;
    };

    const add = (g: BufferGeometry, mat: MeshStandardNodeMaterial | MeshBasicNodeMaterial, x = 0, y = 0, z = 0) => { const m = new Mesh(g, mat); m.position.set(x, y, z); scene.add(m); };
    const piece = (p: Piece) => {
      switch (p.type) {
        case "floor": {
          const [cx, cz] = p.centre ?? [0, 0];
          add(new PlaneGeometry(p.size[0], p.size[1]).rotateX(-Math.PI / 2).translate(cx, file.stage.floorY, cz), floorMat);
          break;
        }
        case "lip":   // the stage edge: a lip along the apron so the deck reads as a deck
          add(new BoxGeometry(p.width, 0.25, 0.3).translate(0, 0.12, p.z + 0.15), dark);
          break;
        case "led-wall": {
          const h = p.top - p.bottom, mid = (p.top + p.bottom) / 2, pitch = p.pitch ?? LED_PITCH;
          add(new PlaneGeometry(p.halfWidth * 2, h).translate(0, mid, p.z), ledMaterial([Math.round(p.halfWidth * 2 * pitch), Math.round(h * pitch)]));
          if (shiny) add(wallFrame(p.halfWidth, p.bottom, p.top, p.z), made(ROOM.frame, 0x0c0c0c, 0.9, 0));
          else add(new BoxGeometry(p.halfWidth * 2 + 0.6, h + 0.6, 0.4).translate(0, mid, p.z - 0.25), frameMat);
          break;
        }
        case "led-triangle": {
          const pitch = p.pitch ?? LED_PITCH;
          add(triangle(p.halfWidth, p.bottom, p.top, p.z), ledMaterial([Math.round(p.halfWidth * 2 * pitch), Math.round((p.top - p.bottom) * pitch)]));
          break;
        }
        case "truss":
          add(shiny ? trussGeometry(p.length, p.axis, p.size ?? 0.5, p.pitch ?? 1.0) : lattice(p.length, p.axis, p.size ?? 0.5, p.pitch ?? 1.0), trussMat, p.at[0], p.at[1], p.at[2]);
          break;
        case "crowd": {
          // (the crowd in the room's own light too, the front rows in the stage's glow: worked out a vertex, not a
          // pixel: it changes slowly across a figure; what the figure gives back of it is told a pixel, as of the
          // lamps', so a colour's edge is as sharp in the room's light as in a beam)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const crowdLit = ambient ? (a: any) => litByBeams(a).add(vertexStage(ambient(1)).mul(a).mul(CROWD_ROOM)) : litByBeams;
          // (`person`: a crowd that has its looks has people in its near rows, crowd-look.ts; `?person=0` the far figure there)
          if (CROWD.figures) {
            this.crowd = this.figures(CROWD.figures, file.stage.floorY, crowdLit, hits ? litByHits(hits) : null, person && CROWD.figures.figures.some((f) => f.look));
            // the club's balcony's crowd (venue life), drawn as the floor's: where the hall is drawn as a club
            if (CROWD.balcony && hall && club) this.crowd.add(this.figures(CROWD.balcony, CROWD.balcony.floorY, crowdLit, hits ? litByHits(hits) : null, person && CROWD.balcony.figures.some((f) => f.look)));
            scene.add(this.crowd); break;
          }
          // the old mass: a dark surface (albedo 0.08: the washes and floor hits read on it, nothing else does) with the dim hemisphere
          const crowdMat = new MeshStandardNodeMaterial({ color: 0x0c0c0e, roughness: 1.0, metalness: 0.0 });
          crowdMat.emissiveNode = hits ? litByBeams(0.08).add(litByHits(hits)) : litByBeams(0.08);
          add(crowdGeometry(p.halfWidth, p.from, p.to, file.stage.floorY, p.height, p.variation ?? 0.3, p.cell ?? 0.8), crowdMat);
          break;
        }
        case "panel": {
          // a scenic cover: a flat quad in its print colour, lit by the beams that hit it (albedo 0.35) and faintly from within
          const colour = new Color(p.colour ?? "#3a3430");
          const panelMat = new MeshStandardNodeMaterial({ color: colour, roughness: 0.85, metalness: 0.0, side: DoubleSide });
          panelMat.emissiveNode = litByBeams(0.35).add(vec3(colour.r, colour.g, colour.b).mul((p.glow ?? 0.15) * 0.5));
          add(new PlaneGeometry(p.width, p.height).rotateX((-(p.tilt ?? 0) * Math.PI) / 180), panelMat, p.at[0], p.at[1], p.at[2]);
          break;
        }
      }
    };
    for (const p of file.pieces) piece(p);
    // the hall round the rig (src/hall.ts): one mesh, each part's albedo on its vertices, lit by the lamps that reach
    // the surface it is part of and by the room's own light; the wall behind the stage and its drape unlit; the
    // doors' signs lit from within
    const hallPiece = file.pieces.find((p): p is Extract<Piece, { type: "hall" }> => p.type === "hall");
    if (hallPiece && hall && roomLight) {
      // (`club`: the hall as a big club, its glossy parts taking a sheen of the lamps that reach them and a few of its
      // parts lit from within, each point its own colour: src/hall.ts CLUB; false: the shed as it was)
      const plan = hallPlan(hallPiece, file.pieces, file.stage.floorY), built = buildHall(plan, club);
      const hallMat = new MeshBasicNodeMaterial();
      const albedo = attribute("albedo", "float");
      hallMat.colorNode = litByReach(lights, roomLight)(albedo, attribute("zone", "float"), club ? { gloss: attribute("gloss", "float"), ...CLUB.shine } : null).mul(HALL.pool).add(litByRoom(roomLight)(albedo).mul(HALL.room));
      add(built.hall, hallMat);
      add(built.dark, new MeshBasicNodeMaterial({ color: 0x000000 }));
      const signMat = new MeshBasicNodeMaterial();
      signMat.color = new Color(...HALL.signLight);
      add(built.signs, signMat);
      if (built.glow) { const glowMat = new MeshBasicNodeMaterial(); glowMat.colorNode = attribute("color", "vec3"); add(built.glow, glowMat); }
      this.hall = { plan, triangles: built.triangles, solids: club ? hallSolids(built.parts) : null };
      // the club's people (venue life: src/staff.ts), lit as the crowd is, each with the light about it (the bar's
      // amber, the desk's cool)
      if (club && plan.crowd) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const lit = ambient ? (a: any) => litByBeams(a).add(vertexStage(ambient(1)).mul(a).mul(CROWD_ROOM)) : litByBeams;
        const people = placeStaff(plan, CROWD.figures, Object.values(file.cameras).map((c) => c.pos), HEADS.map((h) => h.pos));
        if (people.length) { this.staff = this.staffMeshes(people, lit, hits ? litByHits(hits) : null); scene.add(this.staff.group); }
      }
    }

    // heads: a set of instanced parts a class, each class its own shapes (the room rebuilt), or one set of the one
    // shape for every head (the room as it was)
    const body = shiny ? made(ROOM.housing, 0x1c1c1e, 0.5, 0.6) : new MeshStandardNodeMaterial({ color: 0x1c1c1e, roughness: 0.5, metalness: 0.6 });
    const lensMat = new MeshBasicNodeMaterial({ color: 0xffffff });
    // (a wash's face: its LED cells behind the glass, bright rounds with the dark of the face between them)
    const cellsMat = new MeshBasicNodeMaterial({ color: 0xffffff });
    cellsMat.colorNode = Fn(() => {
      const q = uv().sub(0.5).mul(2 / ROOM.cells);
      const s = vec2(1, 1.7320508), h = s.mul(0.5);
      const a = mod(q, s).sub(h), b = mod(q.sub(h), s).sub(h);
      const d = min(dot(a, a), dot(b, b));
      return vec3(smoothstep(0.2, 0.1, d).mul(1 - ROOM.between).add(ROOM.between));
    })();
    const classes: (FixtureClass | null)[] = shiny ? [...new Set(HEADS.map((h) => h.pair.cls))] : [null];
    for (const cls of classes) {
      const ids = HEADS.map((_, i) => i).filter((i) => cls === null || HEADS[i].pair.cls === cls), n = ids.length;
      const m = cls === null ? headModelBefore() : headModel(cls);
      const colour = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
      const set: HeadSet = { cls, base: new InstancedMesh(m.base, body, n), yoke: new InstancedMesh(m.yoke, body, n), head: new InstancedMesh(m.head, body, n), lens: new InstancedMesh(m.lens, cls === "wash" ? cellsMat : lensMat, n), colour };
      set.lens.instanceColor = colour;
      for (const mesh of [set.base, set.yoke, set.head, set.lens]) { mesh.frustumCulled = false; scene.add(mesh); }
      ids.forEach((i, k) => { this.where[i] = { set, k }; });
      this.sets.push(set);
    }
  }

  /** The crowd as a sea of people (crowd.ts): the unit figure instanced twice, finely tessellated for the figures within
   *  LOD_NEAR m of a camera and at the beams' default detail beyond (crowdLod shares them out when a camera moves), each
   *  instance its figure's frame (scale, yaw, lean, feet), drawn front to back from the house (the figures' order) and
   *  before everything else, so the floor and the figures behind are rejected by depth before they are shaded. The vertex
   *  shader moves each figure as figureMotion does on the CPU (the beams' stop reads that): the bounce and the jumps on
   *  the beat, the sway on the bar about its feet (crowdMove). Lit like the old mass by the light buffer and the landings, at each figure's own
   *  colours (crowd-look.ts: its shirt, its trousers, its skin, its hair, each where the mesh's `zone` says; a figure
   *  without a look is the grey it was). `person`: the figures near a camera are the near rows' figure
   *  (crowd-look.ts personGeometry), not the far one finely tessellated; what only some of them have (the mesh's
   *  `opt`) is not drawn for the rest: long hair, the hair of a shaved head, an arm hanging at the side while the
   *  arms' mesh has it raised. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private figures(c: CrowdFigures, floorY: number, litByBeams: (albedo: any) => any, hitsLight: any, person: boolean): Group {
    const n = c.figures.length;
    // every figure's frame and numbers once; the two meshes take their share of them in crowdLod. A figure's row:
    // [feet x, feet z, lag, sway seed] [zeal, hop, right arm raised, left] [shirt, haircut]
    // [trousers, how soon it raises them] [skin, its arms bare] [hair, its place in the queue for hands up]
    const all = { m: new Float32Array(n * 16), f: new Float32Array(n * FIG_STRIDE) };
    const m4 = new Matrix4();
    c.figures.forEach((f, k) => {
      figureMatrix(f, floorY, m4).toArray(all.m, k * 16);
      const l = lookOf(f);
      all.f.set([f.x, f.z, f.lag, f.swaySeed, f.zeal, f.hop, f.armR, f.armL, ...l.shirt, l.cut, ...l.legs, f.armSeed, ...l.skin, l.bare ? 1 : 0, ...l.hair, f.rank], k * FIG_STRIDE);
    });
    const A = attribute("figA", "vec4"), B = attribute("figB", "vec4"), C = attribute("figC", "vec4"), D = attribute("figD", "vec4"), E = attribute("figE", "vec4"), F = attribute("figF", "vec4");
    const zone = attribute("zone", "float"), opt = attribute("opt", "float");
    const u = this.crowdU;
    const mat = new MeshStandardNodeMaterial({ color: 0x0c0c0e, roughness: 1.0, metalness: 0.0 });
    mat.positionNode = Fn(() => {
      const p = positionLocal;   // the instance's frame applied: the world (the mesh sits at the origin)
      // the bounce, the jumps, the sway (crowd.ts figureMotion)
      const { dy, ang } = crowdMove(u, A.z, A.w, B.x, B.y);
      const cs = cos(ang), sn = sin(ang);
      const rx = p.x.sub(A.x), ry = p.y.sub(floorY);
      const moved = vec3(A.x.add(rx.mul(cs)).sub(ry.mul(sn)), ry.mul(cs).add(rx.mul(sn)).add(floorY).add(dy), p.z);
      // a figure at the lens is not drawn (collapsed to a point under the floor); nor is what this figure has not got:
      // an arm at its side while it is up (as the arms' mesh shows it: crowd.ts armRaise, ARM_ON), long hair on a
      // figure without it, the hair of a shaved head
      const near = cameraPosition.sub(vec3(A.x, floorY + 1.6, A.y)).length().lessThan(u.near);
      const raise = crowdRaise(u, F.w, B.z, B.w, D.w, A.w);
      const up = select(opt.lessThan(OPT.hangRight + 0.5), raise.rhoR, raise.rhoL).greaterThan(ARM_ON);
      const gone = select(opt.lessThan(OPT.all + 0.5), float(0), select(opt.lessThan(OPT.hangLeft + 0.5), select(up, float(1), float(0)),
        select(opt.lessThan(OPT.long + 0.5), select(C.w.greaterThan(0.5), float(0), float(1)), select(C.w.lessThan(-0.5), float(1), float(0)))));
      return select(near.or(gone.greaterThan(0.5)), vec3(0, floorY - 100, 0), moved);
    })();
    // what a vertex is made of (crowd.ts ZONE): worked out a vertex and carried to the pixel, so two colours meet where
    // the mesh has a ring for each (the belt, a sleeve's end, the collar) and run into each other over a facet elsewhere
    // (the far figure's hairline). Hair is the skin's on a shaved head; the nape the hair's under long hair.
    const hair = select(C.w.lessThan(-0.5), E.xyz, F.xyz), nape = select(C.w.greaterThan(0.5), F.xyz, C.xyz);
    const made = select(zone.lessThan(ZONE.legs + 0.5), D.xyz, select(zone.lessThan(ZONE.shirt + 0.5), C.xyz, select(zone.lessThan(ZONE.skin + 0.5), E.xyz,
      select(zone.lessThan(ZONE.hair + 0.5), hair, select(zone.lessThan(ZONE.nape + 0.5), nape, select(zone.lessThan(ZONE.sleeve + 0.5), C.xyz,
        select(zone.lessThan(ZONE.arm + 0.5), select(E.w.greaterThan(0.5), E.xyz, C.xyz), select(zone.lessThan(ZONE.shoe + 0.5), vec3(LOOK.shoe), vec3(LOOK.eye)))))))));
    const albedo = vertexStage(made);
    mat.emissiveNode = hitsLight ? litByBeams(albedo).add(hitsLight) : litByBeams(albedo);
    const group = new Group();
    const lod = (geo: BufferGeometry) => {
      const buf = new InstancedInterleavedBuffer(new Float32Array(n * FIG_STRIDE), FIG_STRIDE, 1);
      ["figA", "figB", "figC", "figD", "figE", "figF"].forEach((name, q) => geo.setAttribute(name, new InterleavedBufferAttribute(buf, 4, q * 4)));
      const mesh = new InstancedMesh(geo, mat, n);
      mesh.userData.figBuffer = buf;
      mesh.frustumCulled = false;
      mesh.renderOrder = -1;   // first: the figures are the nearest thing to every house camera
      mesh.count = 0;
      group.add(mesh);
      return mesh;
    };
    const draw: CrowdDraw = { c, near: lod(person ? personGeometry() : figureGeometry(NEAR_DETAIL)), far: lod(figureGeometry(FIGURE_DETAIL)), all, cams: [[1e9, 1e9, 1e9]], arms: c.raisers ? this.arms(c, floorY, litByBeams, hitsLight, group) : null, counts: [0, 0], armCounts: [0, 0] };
    this.draws.push(draw);
    // until a camera is given, every figure at the far detail
    this.shareOut(draw, []);
    return group;
  }

  /** The arms (crowd.ts ARM): one instance per figure that raises an arm, its two arms posed in the vertex shader as
   *  armPose poses them on the CPU (the beams' stop reads that): turned out from hanging by the share of hands up or a
   *  clap (each figure at its own threshold), a pumping fist on the beat, a clap over the head, hands held up swaying
   *  with the room, tilted toward the stage, then put on the figure's frame and moved with it. An arm still down is inside the body and is collapsed (not drawn). Two meshes,
   *  near and far, shared out with the bodies (crowdLod). `figure` lists the raisers' figure indices. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private arms(c: CrowdFigures, floorY: number, litByBeams: (albedo: any) => any, hitsLight: any, group: Group) {
    const figure = c.figures.map((f, k) => (f.armR || f.armL ? k : -1)).filter((k) => k >= 0);
    const n = figure.length;
    // per raiser, twenty-eight floats in one interleaved instance buffer (a vertex buffer of its own each would pass
    // WebGPU's eight): [feet x, feet z, lag, sway seed] [zeal, hop, place for hands up, pump], the frame's three columns with
    // [right arm up, left arm up, how soon] in their w, [the arms' colour, -] and [its short sleeve's, -] (a figure
    // without a look has no sleeve: the arm's own colour again)
    const all = new Float32Array(n * ARM_STRIDE);
    const m4 = new Matrix4();
    figure.forEach((k, i) => {
      const f = c.figures[k], e = figureMatrix(f, floorY, m4).elements;
      all.set([f.x, f.z, f.lag, f.swaySeed, f.zeal, f.hop, f.rank, f.pump, e[0], e[1], e[2], f.armR, e[4], e[5], e[6], f.armL, e[8], e[9], e[10], f.armSeed, ...lookOf(f).arm, 0, ...(f.look ? f.look.shirt : lookOf(f).arm), 0], i * ARM_STRIDE);
    });
    const A = attribute("armA", "vec4"), B = attribute("armB", "vec4"), C = attribute("armC", "vec4"), D = attribute("armD", "vec4"), E = attribute("armE", "vec4"), F = attribute("armF", "vec4"), G = attribute("armG", "vec4");
    const u = this.crowdU;
    const mat = new MeshStandardNodeMaterial({ color: 0x0c0c0e, roughness: 1.0, metalness: 0.0 });
    mat.positionNode = Fn(() => {
      const side = select(attribute("part", "float").lessThan(3.5), float(1), float(-1));
      // the figure's moves (as the body's), how far up (crowd.ts armUp) and the pose (crowd.ts armPose): hands up, a
      // fist pumped on the beat as the figure drives, a clap over the head, a light held up, swaying with the room
      const arm = crowdArm(u, A, B, C, D, E, side);
      const { turn, c1, s1, c2, s2 } = arm;
      // each piece about its own joint: the upper arm with the raise, the forearm and the fist with the raise and the bend
      const seg = attribute("seg", "float"), onUpper = seg.lessThan(0.5);
      const pg = positionGeometry, ng = normalGeometry;
      const pu = select(onUpper, arm.joint.add(turn(pg, c1, s1)), select(seg.lessThan(1.5), arm.elbow, arm.fist).add(turn(pg, c2, s2)));
      const nu = select(onUpper, turn(ng, c1, s1), turn(ng, c2, s2));
      // on the figure (its frame's columns, its feet), moved as the body is
      const moved = figureWorld(A, C, D, E, floorY, arm.mv, pu);
      normalLocal.assign(figureWorld(A, C, D, E, floorY, arm.mv, nu, true));
      // down (inside the body: an arm it never raises is never up) or at the lens: not drawn
      const shown = arm.rho.greaterThan(ARM_ON).and(cameraPosition.sub(vec3(A.x, floorY + 1.6, A.y)).length().greaterThanEqual(u.near));
      return select(shown, moved, vec3(0, floorY - 100, 0));
    })();
    // (the sleeve: the upper arm's first stretch from the shoulder, told a pixel so its end is a line)
    const armAlbedo = select(attribute("seg", "float").lessThan(0.5).and(positionGeometry.y.greaterThan(-ARM.sleeve)), G.xyz, F.xyz);
    mat.emissiveNode = hitsLight ? litByBeams(armAlbedo).add(hitsLight) : litByBeams(armAlbedo);
    const lod = (detail: ArmDetail) => {
      const geo = new InstancedBufferGeometry().copy(armGeometry(detail) as unknown as InstancedBufferGeometry);
      const buf = new InstancedInterleavedBuffer(new Float32Array(n * ARM_STRIDE), ARM_STRIDE, 1);
      ["armA", "armB", "armC", "armD", "armE", "armF", "armG"].forEach((name, q) => geo.setAttribute(name, new InterleavedBufferAttribute(buf, 4, q * 4)));
      geo.instanceCount = 0;
      const mesh = new Mesh(geo, mat);
      mesh.userData.armBuffer = buf;
      mesh.frustumCulled = false;
      mesh.renderOrder = -1;
      group.add(mesh);
      return mesh;
    };
    const place = new Int32Array(c.figures.length).fill(-1);
    figure.forEach((k, i) => { place[k] = i; });
    return { near: lod(NEAR_ARM_DETAIL), far: lod(ARM_DETAIL), figure, place, all, held: this.heldLights(n, all, floorY, litByBeams, hitsLight, group) };
  }

  /** The lights the raisers hold up in a ballad's choruses (crowd.ts HELD, PHONE, LIGHTER; the sheet's phones): an
   *  instance for every raiser (any of them may hold one: phoneUp's share), the light in the hand it raises first
   *  (crowd.ts phoneSide), that arm posed as the arms' mesh poses it (crowdArm) and the light where crowd.ts heldAt
   *  puts it. The phone upright, rocking with the hand, a share of them on their side, the screen toward the holder
   *  and lit as it comes up, a share with the torch on toward the stage; the lighter's flame flickering. The glows (the
   *  torch, the flame) face the camera, no smaller than GLOW_LEAST of the view, their light spread over it. Two meshes,
   *  the phones' and the lighters', one shown by the sheet's `lights`, and neither while none is asked for
   *  (setCrowdMotion). They stop no beam. `rows` are the arms' rows (ARM_STRIDE), every raiser's. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private heldLights(n: number, rows: Float32Array, floorY: number, litByBeams: (albedo: any) => any, hitsLight: any, group: Group): { phone: Mesh; lighter: Mesh } {
    const buf = new InstancedInterleavedBuffer(rows, ARM_STRIDE, 1);
    const A = attribute("heldA", "vec4"), B = attribute("heldB", "vec4"), C = attribute("heldC", "vec4"), D = attribute("heldD", "vec4"), E = attribute("heldE", "vec4");
    const u = this.crowdU;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const is = (x: any, k: number) => x.greaterThan(k - 0.5).and(x.lessThan(k + 0.5));
    const make = (kind: "phone" | "lighter") => {
      const phone = kind === "phone";
      const piece = attribute("held", "float"), corner = attribute("corner", "vec3");
      // the arm it holds its light in, posed (crowd.ts armPose), and the hand's rock
      const arm = crowdArm(u, A, B, C, D, E, select(C.w.greaterThan(0.5), float(1), float(-1)));
      const cw = cos(arm.wave), sw = sin(arm.wave);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rock = (q: any) => vec3(q.x.mul(cw).sub(q.y.mul(sw)), q.x.mul(sw).add(q.y.mul(cw)), q.z);
      // a phone on its side for some: a quarter turn about its face
      const flat = fract(E.w.mul(91.7)).lessThan(PHONE.landscape);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const turned = (q: any) => (phone ? select(flat, vec3(q.y.negate(), q.x, q.z), q) : q);
      const local = arm.fist.add(rock(phone ? vec3(...PHONE.at).add(turned(positionGeometry)) : positionGeometry));
      const at = figureWorld(A, C, D, E, floorY, arm.mv, local);
      // a glow toward the camera (right and up across the view), no smaller than GLOW_LEAST of it
      const glow = phone ? is(piece, HELD_PIECE.torch) : is(piece, HELD_PIECE.flame);
      const toCam = cameraPosition.sub(at), dist = max(toCam.length(), 1e-4), tc = toCam.div(dist);
      const right = vec3(tc.z, 0, tc.x.negate()).div(max(sqrt(tc.x.mul(tc.x).add(tc.z.mul(tc.z))), 1e-3));
      const across = vec3(tc.y.mul(right.z), tc.z.mul(right.x).sub(tc.x.mul(right.z)), tc.y.mul(right.x).negate());
      const grow = max(float(1), dist.mul(GLOW_LEAST).div(phone ? PHONE.torchR : LIGHTER.flameW));
      // (the flame flickers: its height and its light)
      const flick = sin(u.t.mul(13.0).add(A.w.mul(29.0))).mul(0.6).add(sin(u.t.mul(31.0).add(A.w.mul(53.0))).mul(0.4)).mul(LIGHTER.flicker).add(1);
      const tall = phone ? corner.y : select(corner.y.greaterThan(0.0), corner.y.mul(flick), corner.y);
      const pos = select(glow, at.add(right.mul(corner.x.mul(grow))).add(across.mul(tall.mul(grow))), at);
      const nrm = select(glow, tc, figureWorld(A, C, D, E, floorY, arm.mv, rock(turned(normalGeometry)), true));
      // shown while the light is up (the torch only on a phone that has it on), never at the lens
      const torchOn = fract(E.w.mul(53.3).add(A.w.mul(7.1))).lessThan(PHONE.torch);
      const shown = arm.wp.greaterThan(ARM_ON).and(cameraPosition.sub(vec3(A.x, floorY + 1.6, A.y)).length().greaterThanEqual(u.near)).and(phone ? is(piece, HELD_PIECE.torch).not().or(torchOn) : float(1).greaterThan(0.0));
      const mat = new MeshStandardNodeMaterial({ color: 0x0c0c0e, roughness: 1.0, metalness: 0.0 });
      mat.positionNode = Fn(() => {
        normalLocal.assign(nrm);
        return select(shown, pos, vec3(0, floorY - 100, 0));
      })();
      // the light: on as it comes up; a far glow's spread over its drawn size
      const on = smoothstep(0.35, 0.85, arm.wp), spread = float(1).div(grow.mul(grow));
      let light, albedo;
      if (phone) {
        // the screen a cool white, each phone its own brightness, a few warmer (the stage in their picture); the torch
        // toward the stage, seen from the front
        const cool = vec3(0.62, 0.74, 1.0), warm = vec3(1.0, 0.78, 0.55);
        const screen = mix(cool, warm, select(fract(A.w.mul(17.3)).lessThan(0.2), float(0.5), float(0))).mul(mix(float(PHONE.dim[0]), float(PHONE.dim[1]), fract(E.w.mul(37.1)))).mul(PHONE.glow);
        const back = figureWorld(A, C, D, E, floorY, arm.mv, rock(turned(vec3(0, 0, -1))), true);
        const torch = vec3(1.0, 0.96, 0.88).mul(PHONE.torchGlow).mul(corner.z).mul(smoothstep(0.05, 0.4, dot(tc, back))).mul(spread);
        light = select(is(piece, HELD_PIECE.screen), screen, select(is(piece, HELD_PIECE.torch), torch, vec3(0))).mul(on);
        albedo = select(is(piece, HELD_PIECE.case), vec3(PHONE.albedo), vec3(0));
      } else {
        // the flame orange at its edge, a yellow white in its core; the lighter's body a plastic colour
        const flame = mix(vec3(1.0, 0.35, 0.06), vec3(1.0, 0.86, 0.6), corner.z).mul(LIGHTER.glow).mul(flick).mul(spread);
        light = select(is(piece, HELD_PIECE.flame), flame, vec3(0)).mul(on);
        const hue = fract(E.w.mul(23.9));
        albedo = select(is(piece, HELD_PIECE.lighter), select(hue.lessThan(0.3), vec3(0.3, 0.03, 0.02), select(hue.lessThan(0.55), vec3(0.03, 0.08, 0.3), select(hue.lessThan(0.75), vec3(0.32, 0.25, 0.03), vec3(0.02)))), vec3(0));
      }
      const lit = hitsLight ? litByBeams(albedo).add(hitsLight) : litByBeams(albedo);
      // (a screen brightest across its middle, the picture of a lit stage: told a pixel, from where on it the pixel is)
      const picture = phone ? select(is(piece, HELD_PIECE.screen), exp(corner.y.sub(0.1).mul(corner.y.sub(0.1)).mul(-3.0)).mul(0.5).add(0.5).mul(float(1).sub(corner.x.mul(corner.x).mul(0.2))), float(1)) : float(1);
      mat.emissiveNode = lit.add(vertexStage(light).mul(picture));
      const geo = new InstancedBufferGeometry().copy(heldGeometry(kind) as unknown as InstancedBufferGeometry);
      ["heldA", "heldB", "heldC", "heldD", "heldE"].forEach((name, q) => geo.setAttribute(name, new InterleavedBufferAttribute(buf, 4, q * 4)));
      geo.instanceCount = n;
      const mesh = new Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      group.add(mesh);
      return mesh;
    };
    return { phone: make("phone"), lighter: make("lighter") };
  }

  /** The figures' detail for this frame's cameras (`cams`: one, or two while a cut dissolves): a figure whose head is
   *  within LOD_NEAR m of any of them wears the fine mesh, the rest the default; both are filled nearest first from
   *  the camera that stays (the last given: crowd.ts nearestFirst), so the figures behind are rejected by depth
   *  before they are shaded, from the stage as from the house. Re-shared only when a camera has moved more than
   *  half a metre since the last time. */
  crowdLod(cams: readonly (readonly number[])[]): void {
    for (const d of this.draws) this.shareOut(d, cams);
    this.lodCounts = [0, 1].map((i) => this.draws.reduce((a, d) => a + d.counts[i], 0)) as [number, number];
    this.armCounts = [0, 1].map((i) => this.draws.reduce((a, d) => a + d.armCounts[i], 0)) as [number, number];
  }
  /** One crowd's share of its figures between its two meshes (crowdLod). */
  private shareOut(L: CrowdDraw, cams: readonly (readonly number[])[]): void {
    const c = L.c;
    const moved = cams.length !== L.cams.length || cams.some((p, i) => Math.hypot(p[0] - L.cams[i][0], p[1] - L.cams[i][1], p[2] - L.cams[i][2]) > 0.5);
    if (!moved) return;
    L.cams = cams.map((p) => [p[0], p[1], p[2]]);
    const n = c.figures.length, R2 = LOD_NEAR * LOD_NEAR, y = c.floorY + 1.6;
    const near = L.near, far = L.far;
    const nm = near.instanceMatrix.array as Float32Array, fm = far.instanceMatrix.array as Float32Array;
    const nRows = near.userData.figBuffer as InstancedInterleavedBuffer, fRows = far.userData.figBuffer as InstancedInterleavedBuffer;
    const order = (L.order = nearestFirst(c.figures, cams.length ? cams[cams.length - 1] : null, L.order));
    let ni = 0, fi = 0;
    for (let q = 0; q < n; q++) {
      const k = order[q], f = c.figures[k];
      let close = false;
      for (const p of cams) { const dx = p[0] - f.x, dy = p[1] - y, dz = p[2] - f.z; if (dx * dx + dy * dy + dz * dz < R2) { close = true; break; } }
      const [m, rows, i] = close ? [nm, nRows, ni++] : [fm, fRows, fi++];
      m.set(L.all.m.subarray(k * 16, k * 16 + 16), i * 16);
      (rows.array as Float32Array).set(L.all.f.subarray(k * FIG_STRIDE, (k + 1) * FIG_STRIDE), i * FIG_STRIDE);
    }
    for (const [mesh, rows, count] of [[near, nRows, ni], [far, fRows, fi]] as const) {
      mesh.count = count;
      mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, Math.max(1, count) * 16); mesh.instanceMatrix.needsUpdate = true;
      rows.clearUpdateRanges(); rows.addUpdateRange(0, Math.max(1, count) * FIG_STRIDE); rows.needsUpdate = true;
    }
    L.counts = [ni, fi];
    // the arms: the same split, over the raisers
    if (L.arms) {
      const R = L.arms, nb = R.near.userData.armBuffer as InstancedInterleavedBuffer, fb = R.far.userData.armBuffer as InstancedInterleavedBuffer;
      let an = 0, af = 0;
      for (let q = 0; q < n; q++) {
        // (the raisers in the figures' order: each figure's place among them, none for one that raises no arm)
        const i = R.place[order[q]];
        if (i < 0) continue;
        const f = c.figures[R.figure[i]];
        let close = false;
        for (const p of cams) { const dx = p[0] - f.x, dy = p[1] - y, dz = p[2] - f.z; if (dx * dx + dy * dy + dz * dz < R2) { close = true; break; } }
        const [buf, j] = close ? [nb, an++] : [fb, af++];
        (buf.array as Float32Array).set(R.all.subarray(i * ARM_STRIDE, (i + 1) * ARM_STRIDE), j * ARM_STRIDE);
      }
      for (const [mesh, buf, count] of [[R.near, nb, an], [R.far, fb, af]] as const) {
        (mesh.geometry as InstancedBufferGeometry).instanceCount = count;
        buf.clearUpdateRanges(); buf.addUpdateRange(0, Math.max(1, count) * ARM_STRIDE); buf.needsUpdate = true;
      }
      L.armCounts = [an, af];
    }
  }
  /** the raisers at each detail after the last crowdLod: [near, far] */
  armCounts: [number, number] = [0, 0];
  /** the figures at each detail after the last crowdLod: [near, far] */
  lodCounts: [number, number] = [0, 0];
  /** the crowds as drawn: the floor's, and the balcony's where the hall is a club's */
  private draws: CrowdDraw[] = [];

  /** The club's people (src/staff.ts) as drawn: every limb of every figure one instanced cylinder, every joint and
   *  head one instanced sphere, each its colour (the shirt, the skin, the trousers, the shoes, the hair) lit as the
   *  crowd is, and the light about it (`fill`: the bar's amber, the desk's cool) on it. Posed every frame
   *  (setStaff). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private staffMeshes(people: Staff[], litByBeams: (albedo: any) => any, hitsLight: any): StaffDraw {
    const group = new Group(), n = people.length;
    const make = (geo: BufferGeometry, per: number, colours: (p: Staff) => [number, number, number][]) => {
      const col = new Float32Array(n * per * 3), fill = new Float32Array(n * per * 3);
      people.forEach((p, i) => colours(p).forEach((c, q) => { col.set(c, (i * per + q) * 3); fill.set(p.fill, (i * per + q) * 3); }));
      const albedo = instancedBufferAttribute(new InstancedBufferAttribute(col, 3)), about = instancedBufferAttribute(new InstancedBufferAttribute(fill, 3));
      const mat = new MeshStandardNodeMaterial({ color: 0x0c0c0e, roughness: 1.0, metalness: 0.0 });
      mat.emissiveNode = (hitsLight ? litByBeams(albedo).add(hitsLight) : litByBeams(albedo)).add(albedo.mul(about).mul(8));
      const mesh = new InstancedMesh(geo, mat, n * per);
      mesh.frustumCulled = false;
      group.add(mesh);
      return mesh;
    };
    const limbs = make(new CylinderGeometry(1, 1, 1, 10), LIMBS.length, (p) => staffColours(p).limbs);
    const joints = make(new SphereGeometry(1, 12, 8), JOINTS.length, (p) => staffColours(p).joints);
    return { group, people, limbs, joints, j: newJoints(), cues: { taps: [], slams: [] }, bodies: new Bodies(n, STAFF_CAPSULES) };
  }
  /** the club's people as drawn, where the hall is a club's with a crowd (staffMeshes) */
  staff: StaffDraw | null = null;
  /** The operator's cues for the show (src/staff.ts staffCues). */
  setStaffCues(c: StaffCues): void { if (this.staff) this.staff.cues = c; }
  /** Pose the club's people for song time t and the room's motion. */
  setStaff(t: number, m: CrowdMotion): void {
    const S = this.staff;
    if (!S || !S.group.visible) return;
    const L = S.limbs.instanceMatrix.array as Float32Array, J = S.joints.instanceMatrix.array as Float32Array;
    const ctx = { t, motion: m, cues: S.cues };
    S.people.forEach((p, i) => { staffPose(p, ctx, S.j); staffMatrices(p, S.j, L, J, i); staffBodies(p, S.j, S.bodies.people[i]); });
    S.limbs.instanceMatrix.needsUpdate = true; S.joints.instanceMatrix.needsUpdate = true;
    S.bodies.update();
  }

  /** This frame's crowd motion into the figures' shader. */
  /** The stage set's materials (src/stage.ts): lit by the show's own beams and nothing else, as the floor is (the owner,
   *  2026-11-16: "lets just do the show's light to start"); each an albedo by channel, dark cloth to white keys. */
  stageMaterials(): StageMaterials {
    return Object.fromEntries((Object.keys(STAGE_SURFACES) as (keyof StageMaterials)[]).map((k) => { const s = STAGE_SURFACES[k]; return [k, this.litMaterial(s.albedo, s.colour, s)]; })) as unknown as StageMaterials;
  }

  /** A material lit by the show's beams and nothing else, as the floor is: an albedo by channel (linear), the base
   *  colour for the hemisphere's faint fill. */
  litMaterial(albedo: [number, number, number], colour: number, opts: { rough?: number; metal?: number; both?: boolean } = {}): MeshStandardNodeMaterial {
    const mat = new MeshStandardNodeMaterial({ color: colour, roughness: opts.rough ?? 0.8, metalness: opts.metal ?? 0, side: opts.both ? DoubleSide : undefined });
    mat.emissiveNode = this.lit(vec3(albedo[0], albedo[1], albedo[2]));
    return mat;
  }

  /** The DJ booth's LED screen (src/booth-screen.ts): its canvas texture, or the room feed's target where `u.feed` is 1,
   *  at `u.level`, each LED a dot with a dark gap round it as the big wall's are; unlit, so it is a light in the dark.
   *  `res` the LEDs across and up; `u.flip` turns the feed's rows over where its target is stored top row first. */
  boothScreenMaterial(tex: Texture, feed: Texture | null, res: [number, number], u: { level: { value: number }; feed: { value: number }; flip: { value: number } }): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial();
    mat.colorNode = Fn(() => {
      const uvw = uv();
      const px = fract(uvw.mul(vec2(res[0], res[1])));
      const dot = smoothstep(0.0, 0.25, px.x).mul(smoothstep(1.0, 0.75, px.x)).mul(smoothstep(0.0, 0.25, px.y)).mul(smoothstep(1.0, 0.75, px.y));
      const drawn = texture(tex, uvw).rgb;
      const room = feed ? texture(feed, vec2(uvw.x, mix(uvw.y, float(1).sub(uvw.y), (u.flip as never)))).rgb : vec3(0);
      return mix(drawn, room, (u.feed as never)).mul(u.level as never).mul(dot.mul(0.75).add(0.25)).mul(1.3);
    })();
    return mat;
  }

  /** The DJ's gear's LEDs (src/booth-decks.ts): unlit, each instance its own colour, bright enough to bloom (through
   *  the follow spot's pool on the table: at 2.2 they read grey there, the first look in the show). */
  boothLedMaterial(): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial();
    mat.color = new Color(8, 8, 8);
    return mat;
  }

  /** The laptop's screen (src/booth-decks.ts): its small texture, unlit. */
  boothLaptopMaterial(tex: Texture): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial();
    mat.colorNode = texture(tex, uv()).rgb.mul(1.3);
    return mat;
  }

  /** The band's materials (src/band-rig.ts) in the show's own light: the set's, each role's clothes, the guitars; one
   *  material a colour (the clothes share many), each colour's albedo its own (sRGB to linear) at `shade` of it, the
   *  figures a little darker than the gear so they read as figures in the beams. */
  bandMaterials(set: StageMaterials, shade = 0.85): BandMaterials {
    const cache = new Map<string, MeshStandardNodeMaterial>();
    const of = (hex: number, rough: number, metal = 0) => {
      const key = `${hex}/${rough}/${metal}`;
      let mat = cache.get(key);
      if (!mat) { const c = new Color(hex); mat = this.litMaterial([c.r * shade, c.g * shade, c.b * shade], hex, { rough, metal }); cache.set(key, mat); }
      return mat;
    };
    const figure = (role: Role): FigureMaterials => {
      const [shirt, pants, hair] = CLOTHES[role];
      return { shirt: of(shirt, 0.85), skin: of(BAND_COLOURS.skin, 0.7), pants: of(pants, 0.9), shoe: of(BAND_COLOURS.shoe, 0.6), hair: of(hair, 0.9), stick: of(BAND_COLOURS.stick, 0.55) };
    };
    const guitar = (bass: boolean) => ({ body: of(bass ? BAND_COLOURS.bass : BAND_COLOURS.guitar, 0.3, 0.1), wood: of(BAND_COLOURS.wood, 0.6), light: of(BAND_COLOURS.light, 0.5) });
    return { set, figure, guitar };
  }

  setCrowdMotion(m: CrowdMotion): void {
    const u = this.crowdU;
    u.beat.value = m.beat; u.barBeat.value = m.barBeat; u.barN.value = m.barN; u.bl.value = m.bl; u.pulseP.value = m.pulseP; u.jumpP.value = m.jumpP; u.energy.value = m.energy; u.t.value = m.t; u.bob.value = m.bob; u.sway.value = m.sway;
    u.handsFrom.value = m.handsFrom; u.handsTo.value = m.handsTo; u.handsSince.value = m.handsSince; u.clapFrom.value = m.clapFrom; u.clapTo.value = m.clapTo; u.clapSince.value = m.clapSince;
    u.phonesFrom.value = m.phonesFrom; u.phonesTo.value = m.phonesTo; u.phonesSince.value = m.phonesSince; u.lighter.value = m.lighter;
    // the held lights drawn only while some are up or coming down (every raiser's light runs the arm's pose)
    const any = m.phonesTo > 0 || (m.phonesFrom > 0 && m.phonesSince < PHONE_RISE.downSpread + PHONE_RISE.down + 0.1);
    for (const d of this.draws) if (d.arms) { d.arms.held.phone.visible = any && m.lighter < 0.5; d.arms.held.lighter.visible = any && m.lighter >= 0.5; }
  }

  /** Pose head i (global head id) from its pair's pan/tilt and light its lens. */
  setHead(i: number, pan: number, tilt: number, intensity: number, colour: [number, number, number]): void {
    const h = HEADS[i];
    const f = h.frame;
    this.up.set(f.up[0], f.up[1], f.up[2]);
    this.p.set(h.pos[0], h.pos[1], h.pos[2]);
    // base: the mount frame
    this.x.set(f.right[0], f.right[1], f.right[2]); this.y.copy(this.up); this.z.crossVectors(this.x, this.y);
    this.m.makeBasis(this.x, this.y, this.z).setPosition(this.p.x + this.up.x * 0.05, this.p.y + this.up.y * 0.05, this.p.z + this.up.z * 0.05);
    const { set, k: at } = this.where[i];
    set.base.setMatrixAt(at, this.m);
    // yoke: panned about the mount's up axis
    tiltAxis(f, pan, this.x); this.y.copy(this.up); this.z.crossVectors(this.x, this.y);
    this.m.makeBasis(this.x, this.y, this.z).setPosition(this.p.x + this.up.x * HEAD_PIVOT, this.p.y + this.up.y * HEAD_PIVOT, this.p.z + this.up.z * HEAD_PIVOT);
    set.yoke.setMatrixAt(at, this.m);
    // head: its +Y is the beam
    beamDir(f, pan, tilt, this.y); tiltAxis(f, pan, this.x); this.z.crossVectors(this.x, this.y);
    this.m.makeBasis(this.x, this.y, this.z).setPosition(this.p.x + this.up.x * HEAD_PIVOT, this.p.y + this.up.y * HEAD_PIVOT, this.p.z + this.up.z * HEAD_PIVOT);
    set.head.setMatrixAt(at, this.m);
    // the lens: where every beam starts (rig.ts emitterPos)
    this.m.setPosition(this.p.x + this.up.x * HEAD_PIVOT + this.y.x * HEAD_LENS, this.p.y + this.up.y * HEAD_PIVOT + this.y.y * HEAD_LENS, this.p.z + this.up.z * HEAD_PIVOT + this.y.z * HEAD_LENS);
    set.lens.setMatrixAt(at, this.m);
    const k = 0.04 + intensity * 6;
    set.colour.setXYZ(at, colour[0] * k, colour[1] * k, colour[2] * k);
  }

  commit(): void {
    for (const s of this.sets) {
      s.base.instanceMatrix.needsUpdate = true; s.yoke.instanceMatrix.needsUpdate = true;
      s.head.instanceMatrix.needsUpdate = true; s.lens.instanceMatrix.needsUpdate = true;
      s.colour.needsUpdate = true;
    }
  }
}
