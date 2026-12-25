// Cables on the deck (the owner, 2026-11-20: "followed by the stage upgrades after that"). The stage's gear stood on a
// swept floor: mics, wedges and amps with nothing leading to or from them, which is one of the things that made the
// set read as placed models and not as a stage in use.
//
// A stage runs its cables the same few ways, and these do: each mic stand's, each wedge's and each keyboard's cable
// goes to the nearer lane (along the platform's front, behind the wedges; along its back) and down that lane to a
// stage box at the platform's corner on its own side; an amp's, from its back, the same (the back lane). No cable crosses
// the middle of the stage, where the players stand and walk. Every run lies a little apart from its neighbours and
// wanders a little (seeded by where it starts, so a stage is the same every time), is taped down every couple of
// metres, and from each stage box a thicker snake goes over the platform's side to the floor.
//
// cableRuns is the layout (numbers only, so it can be tested without a GPU); buildCables draws it.
import { BufferGeometry, BoxGeometry, CatmullRomCurve3, TubeGeometry, Vector3, Matrix4, Quaternion, Euler, Mesh, Group, type Material } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Gear, GearKind, StageSet } from "./stage";

type V3 = [number, number, number];

export const CABLE = {
  /** a cable's radius and a snake's (metres), and the sides each is turned with */
  r: 0.006, snake: 0.016, sides: 6,
  /** the lanes: how far inside the platform's front and back edges they run, and how far apart two runs in a lane lie */
  front: 0.72, back: 0.3, apart: 0.035,
  /** a stage box: its size, and how far in from the platform's side it stands */
  box: [0.32, 0.11, 0.24] as V3, inset: 0.42,
  /** a run wanders this far to either side of its line (metres), a wave every `wave` or so */
  wander: 0.022, wave: 0.9,
  /** a strip of tape across a run every `taped` metres or so: its width along the cable and its length across it */
  taped: 2.2, tape: [0.05, 0.3] as [number, number],
  /** a curve is drawn a segment every this far */
  step: 0.1,
  /** what gets a cable to a lane, and the amps, whose cables go straight back */
  led: ["mic", "boom", "wedge", "keys", "synth"] as GearKind[], amps: ["combo", "bass-combo", "half-stack", "stack", "bass-rig"] as GearKind[],
};

/** A cable's run: the piece it serves, the points it lies through (on the deck, the last at its stage box or the
 *  platform's back edge), and its radius. */
export interface Run { kind: GearKind | "snake"; pts: V3[]; r: number }
export interface Cables { /** the stage boxes' places (their feet) */ boxes: V3[]; runs: Run[]; /** each strip of tape: its middle and the way its cable runs under it (radians about y) */ tapes: { at: V3; yaw: number }[]; /** the platform's top, its half width, its back and its front */ deck: { top: number; halfX: number; z0: number; z1: number } | null }

/** A number from a place, 0 to 1: the same stage wanders the same way every time. */
const hash = (x: number, z: number, k = 0) => { const v = Math.sin(x * 127.1 + z * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };

/** A piece's point in its own frame (lx along its x, lz along its z), on its deck. */
const local = (g: Gear, lx: number, lz: number): V3 => [g.at[0] + lx * Math.cos(g.yaw) + lz * Math.sin(g.yaw), g.at[1], g.at[2] - lx * Math.sin(g.yaw) + lz * Math.cos(g.yaw)];

/** The cables of a stage set: none without a band's platform (a DJ's booth has its own inside it). */
export function cableRuns(set: StageSet): Cables {
  const platform = set.items.find((g) => g.kind === "platform" && g.size);
  if (!platform?.size) return { boxes: [], runs: [], tapes: [], deck: null };
  const top = platform.size[1], halfX = platform.size[0] / 2, z0 = platform.at[2] - platform.size[2] / 2, z1 = platform.at[2] + platform.size[2] / 2;
  const mid = (z0 + z1) / 2, C = CABLE;
  // a stage box at each back corner, and at each side by the front lane
  const boxX = halfX - C.inset, zf = z1 - C.front, zb = z0 + C.back;
  const boxes: V3[] = [[-boxX, top, zb + 0.25], [boxX, top, zb + 0.25], [-boxX, top, zf - 0.1], [boxX, top, zf - 0.1]];
  const runs: Run[] = [], tapes: Cables["tapes"] = [];
  const inLane = { front: [0, 0], back: [0, 0] };
  const onDeck = (g: Gear) => Math.abs(g.at[1] - top) < 1e-6 && Math.abs(g.at[0]) < halfX && g.at[2] > z0 && g.at[2] < z1;
  for (const g of set.items) {
    if (!onDeck(g)) continue;
    const led = C.led.includes(g.kind), amp = C.amps.includes(g.kind);
    if (!led && !amp) continue;
    // where the cable leaves the piece: a wedge's and an amp's back, a keyboard's stand, a mic stand's foot
    const from = g.kind === "wedge" || amp ? local(g, 0, -g.foot[1] / 2 - 0.02) : g.kind === "keys" || g.kind === "synth" ? local(g, 0.3, -0.1) : g.at;
    const side = Math.abs(g.at[0]) > 0.3 ? Math.sign(g.at[0]) : hash(g.at[0], g.at[2]) < 0.5 ? -1 : 1, s = side < 0 ? 0 : 1;
    const front = g.at[2] > mid, which = front ? "front" : "back", k = inLane[which][s]++;
    const lane = front ? zf - k * C.apart : zb + k * C.apart, box = boxes[(front ? 2 : 0) + s];
    // to the lane the short way, along it, and in to the box
    const enter = from[0] + side * Math.min(0.5, Math.max(0.15, Math.abs(from[2] - lane) * 0.6));
    const pts: V3[] = [[from[0], top, from[2]]];
    if (Math.abs(from[2] - lane) > 0.08) pts.push([Math.abs(enter) < boxX - 0.6 ? enter : from[0], top, lane + (from[2] - lane) * 0.12]);
    if (Math.abs(pts[pts.length - 1][0] - side * (boxX - 0.5)) > 0.3) pts.push([side * (boxX - 0.5), top, lane]);
    pts.push([box[0], top, box[2]]);
    runs.push({ kind: g.kind, r: C.r, pts });
  }
  // the snakes: from each box that has a cable, over the platform's side and down to the floor
  boxes.forEach((b, i) => {
    const side = Math.sign(b[0]);
    if (!runs.some((r) => { const e = r.pts[r.pts.length - 1]; return Math.abs(e[0] - b[0]) < 1e-6 && Math.abs(e[2] - b[2]) < 1e-6; })) return;
    runs.push({ kind: "snake", r: C.snake, pts: [[b[0] + side * C.box[0] / 2, top, b[2]], [side * (halfX - 0.02), top, b[2] + (i < 2 ? 0.1 : -0.1)], [side * (halfX + C.snake + 0.01), top - 0.12, b[2] + (i < 2 ? 0.14 : -0.14)], [side * (halfX + C.snake + 0.012), 0.05, b[2] + (i < 2 ? 0.18 : -0.18)], [side * (halfX + 0.45), C.snake, b[2] + (i < 2 ? 0.5 : -0.5)]] });
  });
  // tape: across each run on the deck every couple of metres, never right at its ends
  for (const r of runs) {
    if (r.kind === "snake") continue;
    const path = lay(r);
    let along = 0, next = C.taped * (0.35 + 0.4 * hash(r.pts[0][0], r.pts[0][2], 3));
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], d = Math.hypot(b[0] - a[0], b[2] - a[2]);
      along += d;
      if (along >= next && i < path.length - 4 && i > 3) { tapes.push({ at: [(a[0] + b[0]) / 2, top, (a[2] + b[2]) / 2], yaw: Math.atan2(b[0] - a[0], b[2] - a[2]) }); next += C.taped; }
    }
  }
  return { boxes: boxes.filter((b) => runs.some((r) => { const e = r.pts[r.pts.length - 1]; return r.kind !== "snake" && Math.abs(e[0] - b[0]) < 1e-6 && Math.abs(e[2] - b[2]) < 1e-6; })), runs, tapes, deck: { top, halfX, z0, z1 } };
}

/** A run as it lies: a smooth line through its points, a point every CABLE.step or so, wandering a little to either
 *  side between its ends (a snake does not: it hangs), its height the deck's and the cable's own radius. */
export function lay(r: Run): V3[] {
  const curve = new CatmullRomCurve3(r.pts.map((p) => new Vector3(p[0], p[1], p[2])), false, "centripetal");
  const n = Math.max(4, Math.ceil(curve.getLength() / CABLE.step)), out: V3[] = [];
  const seed = hash(r.pts[0][0], r.pts[0][2], 1) * 40, T = new Vector3();
  let along = 0, prev: Vector3 | null = null;
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = curve.getPointAt(u);
    if (prev) along += p.distanceTo(prev);
    prev = p.clone();
    curve.getTangentAt(u, T);
    // (no wander at the ends: a cable leaves its plug and reaches its box where they are)
    const w = r.kind === "snake" ? 0 : CABLE.wander * Math.sin(Math.PI * u) ** 0.5 * (Math.sin((along / CABLE.wave) * Math.PI * 2 + seed) + 0.5 * Math.sin((along / CABLE.wave) * Math.PI * 4.6 + seed * 1.7));
    out.push([p.x + T.z * w, p.y + r.r, p.z - T.x * w]);
  }
  return out;
}

/** What the cables are drawn with. */
export interface CableMaterials { cable: Material; box: Material; tape: Material }

/** The cables drawn: every run a tube along its line, the stage boxes, the tape; one mesh a material. */
export function buildCables(set: StageSet, M: CableMaterials): { group: Group; cables: Cables; triangles: number } {
  const c = cableRuns(set), group = new Group(), C = CABLE;
  group.name = "cables";
  const tubes: BufferGeometry[] = [];
  for (const r of c.runs) {
    const path = lay(r).map((p) => new Vector3(p[0], p[1], p[2]));
    tubes.push(new TubeGeometry(new CatmullRomCurve3(path, false, "centripetal"), path.length - 1, r.r, C.sides, false));
  }
  const boxes = c.boxes.map((b) => new BoxGeometry(C.box[0], C.box[1], C.box[2]).translate(b[0], b[1] + C.box[1] / 2, b[2]));
  const tapes = c.tapes.map((t) => new BoxGeometry(C.tape[1], 0.002, C.tape[0]).applyMatrix4(new Matrix4().compose(new Vector3(t.at[0], t.at[1] + C.r * 2 + 0.001, t.at[2]), new Quaternion().setFromEuler(new Euler(0, t.yaw, 0)), new Vector3(1, 1, 1))));
  let triangles = 0;
  for (const [parts, mat, name] of [[tubes, M.cable, "runs"], [boxes, M.box, "boxes"], [tapes, M.tape, "tape"]] as const) {
    if (!parts.length) continue;
    const g = mergeGeometries(parts as BufferGeometry[], false)!;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
    const mesh = new Mesh(g, mat);
    mesh.name = `cables-${name}`;
    group.add(mesh);
  }
  return { group, cables: c, triangles };
}
