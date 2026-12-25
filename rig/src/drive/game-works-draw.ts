// The night drive's game, its roadworks drawn (docs/DRIVE-GAME-PLAN.md, step 6; game-works.ts says where they are): a board
// of chevrons across the lane, a line of striped barriers down its open side with a lamp on every other one, work lights
// and a digger behind them, the ground hatched, and two small boards ahead of it all by the road. The lamps shine for as
// long as the note is held. Along the barriers' foot runs a line of the power's own light (the meter's cyan): beside it is
// where the power is.
//
// All of it stands on the road, so it is built once for a level and never moved: two meshes of boxes, one solid and one of
// light alone.
import { AdditiveBlending, BoxGeometry, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, abs, attribute, clamp, exp, float, floor, fract, fwidth, length, max, min, mix, normalLocal, positionWorld, smoothstep, step, uv, vec2, vec3 } from "three/tsl";
import { frameAt, type Route } from "./route.ts";
import { laneLat } from "./game-types.ts";
import { WORKS_WIDE, worksSpan, type Works } from "./game-works.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** What it needs of the city's (city.ts: CityUniforms; `beats`: the music's clock, a beat a whole number), and how far the player
 *  is riding beside them (0..1). */
export interface WorksUniforms { time: N; beats: N; stay: N; carPos: N; ride: N }

/** What a box is: a dark body, a lamp, a board of chevrons (pointing left or right), a striped barrier; and of light alone, the ground's hatching and
 *  the line of power. */
const K = { body: 0, lamp: 1, left: 2, right: 3, stripes: 4, light: 5, hatch: 6, power: 7 } as const;
/** A barrier's length and the gap to the next (m), and how often there is a work light behind them (m). */
const BARRIER = 2.7, GAP = 0.3, LIGHTS = 26;

export interface WorksBox { m: Matrix4; size: [number, number, number]; kind: number; t: number; gone: number; seed: number }

/** Every box of one of them, in the world. (Apart from the drawing, for the tests.) */
export function worksBoxes(r: Route, w: Works): WorksBox[] {
  const out: WorksBox[] = [], [s0, s1] = worksSpan(r, w), mid = laneLat(w.lane), open = w.lane === 0 ? 1 : -1, edge = mid + (open * WORKS_WIDE) / 2;
  const q = new Quaternion(), e = new Euler(), p = new Vector3(), one = new Vector3(1, 1, 1), local = new Matrix4(), at = new Matrix4();
  /** `along` the road from s (m, forward), `side` right of its middle, `up` its middle over the road; `tip` how far it leans back (rad) */
  const box = (s: number, side: number, up: number, size: [number, number, number], kind: number, o: { tip?: number; along?: number; turn?: number } = {}) => {
    const a = frameAt(r, s - 1), b = frameAt(r, s + 1), f = frameAt(r, s);
    e.set(Math.atan2(b.y - a.y, 2), -f.heading, 0, "YXZ");
    // (the road's frame: local -z along it, +x to its right)
    const right = new Vector3(f.rx, 0, f.rz), back = new Vector3(a.x - b.x, a.y - b.y, a.z - b.z).normalize(), top = new Vector3().crossVectors(back, right).normalize();
    right.crossVectors(top, back);
    at.makeBasis(right, top, back).setPosition(f.x + f.rx * side, f.y + 0.1, f.z + f.rz * side);
    local.compose(p.set(0, up, -(o.along ?? 0)), q.setFromEuler(new Euler(o.tip ?? 0, o.turn ?? 0, 0)), one.set(...size));
    out.push({ m: at.clone().multiply(local), size, kind, t: w.t, gone: w.gone, seed: Math.round(s) % 97 });
  };
  const way = open > 0 ? K.right : K.left;
  // the front: a barrier across the lane, the board of chevrons on its two legs over it, a lamp at either end
  box(s0 + 0.35, mid, 0.42, [WORKS_WIDE, 0.84, 0.5], K.stripes);
  box(s0 + 0.55, mid, 2.15, [WORKS_WIDE + 0.3, 1.8, 0.12], way);
  for (const x of [-1, 1]) { box(s0 + 0.6, mid + x * 0.95, 0.65, [0.1, 1.3, 0.1], K.body); box(s0 + 0.5, mid + x * (WORKS_WIDE / 2), 3.25, [0.36, 0.36, 0.36], K.lamp); }
  // the barriers down the open side, the power's line at their foot, the ground behind them hatched
  const n = Math.max(1, Math.floor((s1 - s0 - 1.2) / (BARRIER + GAP)));
  for (let i = 0; i < n; i++) {
    const s = s0 + 1.2 + (i + 0.5) * (BARRIER + GAP);
    box(s, edge - open * 0.16, 0.4, [0.32, 0.8, BARRIER], K.stripes);
    if (i % 2 === 0) box(s, edge - open * 0.16, 0.93, [0.2, 0.24, 0.2], K.lamp);
    box(s, edge + open * 0.13, 0.03, [0.2, 0.01, BARRIER + GAP], K.power);
    box(s, mid - open * 0.12, 0.02, [WORKS_WIDE - 0.55, 0.01, BARRIER + GAP], K.hatch);
  }
  // behind them: work lights on their masts, turned on the ground, and in longer ones a digger
  const dig = s1 - s0 > 52 ? s0 + (s1 - s0) * 0.55 : Infinity;
  for (let at = s0 + 9; at < s1 - 5; at += LIGHTS) {
    // (beside the digger and not through it)
    const s = at > dig - 2.5 && at < dig + 5 ? dig - 2.5 : at;
    box(s, mid - open * 0.75, 1.7, [0.09, 3.4, 0.09], K.body);
    box(s, mid - open * 0.7, 3.45, [1.1, 0.3, 0.16], K.light, { tip: -0.5 });
  }
  if (dig < Infinity) {
    const s = dig, x = mid - open * 0.12;
    for (const d of [-0.72, 0.72]) box(s, x + d, 0.36, [0.42, 0.72, 3], K.body);
    box(s, x, 1.15, [1.7, 0.8, 2.2], K.body, { along: -0.2 });
    box(s, x - 0.4, 2.05, [0.85, 1.05, 1.1], K.body, { along: 0.25 });
    box(s, x + 0.4, 2.5, [0.3, 0.34, 2.9], K.body, { along: 1.7, tip: 0.72 });
    box(s, x + 0.4, 2.35, [0.24, 0.26, 2], K.body, { along: 3.2, tip: -0.95 });
    box(s, x + 0.4, 1.35, [0.75, 0.6, 0.6], K.body, { along: 3.75 });
    box(s, x - 0.4, 2.75, [0.18, 0.2, 0.18], K.lamp, { along: 0.25 });
  }
  // the end, and two small boards ahead of it all, off the road's edge
  box(s1 - 0.3, mid, 0.42, [WORKS_WIDE, 0.84, 0.4], K.stripes);
  for (const d of [60, 120]) if (s0 - d > 0) { const x = mid - open * 2.75; box(s0 - d, x, 1.2, [0.09, 2.4, 0.09], K.body); box(s0 - d - 0.1, x, 2.9, [1.5, 1.1, 0.08], way); }
  return out;
}

const SOLID = new Set<number>([K.body, K.lamp, K.left, K.right, K.stripes, K.light]);
const ORANGE = [1.0, 0.27, 0.03] as const, WARM = [1.0, 0.62, 0.2] as const, AMBER = [1.0, 0.36, 0.02] as const, POWER = [0.2, 0.9, 1.0] as const;

export class WorksDraw {
  group = new Group();
  private readonly solid: MeshBasicNodeMaterial;
  private readonly glow: MeshBasicNodeMaterial;
  private readonly r: Route;
  /** `order`: over the road's surfaces, under the cars */
  constructor(r: Route, U: WorksUniforms, private readonly order: number) {
    this.r = r;
    this.group.name = "works";
    const info = attribute("wInfo", "vec4") as N, size = attribute("wSize", "vec3") as N, is = (k: number): N => step(abs(info.z.sub(k)), 0.5);
    // (how its lamps burn: low as it is come up on, full while the note is held, dying away after; the time since its end held
    // at 0 till then: half a minute before, the exponent's power is past what the card's numbers go to, and that times 0 is none)
    const t = U.time, held = step(info.x, t).mul(step(t, info.y)), lit = float(0.7).add(held.mul(1.5)).add(step(info.y, t).mul(exp(max(t.sub(info.y), 0).mul(-3)).mul(1.5).sub(0.4)));
    // (and round the car as it rides beside them)
    const near = exp(length((positionWorld as N).sub(U.carPos)).div(-14)).mul(U.ride);
    // a face's own measure in metres, by which way it looks
    const n = abs(normalLocal as N), q = uv() as N, face = mix(mix(vec2(size.x, size.y), vec2(size.x, size.z), step(0.5, n.y)), vec2(size.z, size.y), step(0.5, n.x)), xy = q.mul(face);
    const edgeIn = min(min(xy.x, face.x.sub(xy.x)), min(xy.y, face.y.sub(xy.y))), px = max(fwidth(edgeIn), 1e-4), edge = float(1).sub(smoothstep(px.mul(0.75), px.mul(1.75), edgeIn));

    this.solid = new MeshBasicNodeMaterial();
    this.solid.colorNode = Fn(() => {
      const orange = vec3(...ORANGE), warm = vec3(...WARM);
      const body = vec3(0.004, 0.003, 0.003).add(orange.mul(edge.mul(0.75)));
      const lamp = mix(warm, vec3(1), near.mul(0.6)).mul(lit.mul(1.5).add(near.mul(2.5)));
      const work = vec3(1, 0.93, 0.8).mul(lit.mul(1.1));
      // (stripes at 45 degrees, 0.45 m each)
      const d = xy.x.add(xy.y).div(0.9), sw = fwidth(d).add(1e-4), band = smoothstep(float(0.5).sub(sw), float(0.5), fract(d)).mul(float(1).sub(smoothstep(float(1).sub(sw), float(1), fract(d))));
      const stripes = mix(vec3(0.012, 0.01, 0.01), orange.mul(0.62), band).add(orange.mul(edge.mul(0.5))).add(orange.mul(near.mul(band).mul(0.8)));
      // three chevrons, one after another as the beats go, all of them while the note is held
      const x = mix(face.x.sub(xy.x), xy.x, is(K.right)).div(face.x).mul(3), y = abs(xy.y.div(face.y).sub(0.5)).mul(2), c = x.add(y.mul(0.62)).sub(0.32), at = fract(c), cell = floor(c);
      const cw = fwidth(c).add(1e-4), arm = smoothstep(float(0.3).sub(cw), float(0.3), at).mul(float(1).sub(smoothstep(float(0.66), float(0.66).add(cw), at))).mul(step(0, c)).mul(step(c, 3)).mul(step(y, 0.86));
      const turn = step(abs(cell.sub(floor(fract(U.beats.div(4)).mul(4)))), 0.5), on = max(turn, held);
      // (deep enough a colour to stay amber as bright as it is)
      const board = vec3(0.004, 0.003, 0.003).add(vec3(...AMBER).mul(arm.mul(on.mul(1.35).add(0.12)))).add(orange.mul(edge));
      const front = step(0.5, abs(normalLocal as N).z);
      return body.mul(is(K.body)).add(lamp.mul(is(K.lamp))).add(work.mul(is(K.light))).add(stripes.mul(is(K.stripes))).add(mix(body, board, front).mul(is(K.left).add(is(K.right)))).mul(U.stay);
    })();

    this.glow = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    this.glow.colorNode = Fn(() => {
      const d = xy.x.add(xy.y).div(1.5), sw = fwidth(d).add(1e-4), line = float(1).sub(smoothstep(float(0.1), float(0.1).add(sw), abs(fract(d).sub(0.5)))).mul(clamp(float(0.7).sub(sw), 0, 1));
      const hatch = vec3(...ORANGE).mul(line.mul(0.16).mul(lit.mul(0.5).add(0.6)));
      const power = vec3(...POWER).mul(float(0.3).add(held.mul(0.55)).add(near.mul(2.2))).mul(step(U.time, info.y.add(0.3)));
      // (their upper faces alone: with the lower ones the hatching crossed itself)
      return hatch.mul(is(K.hatch)).add(power.mul(is(K.power))).mul(step(0.5, (normalLocal as N).y)).mul(U.stay);
    })();
  }

  /** The roadworks of a level, in place of the last one's. */
  load(works: readonly Works[]): void {
    for (const m of this.group.children as InstancedMesh[]) { m.geometry.dispose(); m.dispose(); }
    this.group.clear();
    const all = works.flatMap((w) => worksBoxes(this.r, w));
    for (const [mat, list, name] of [[this.solid, all.filter((b) => SOLID.has(b.kind)), "works-solid"], [this.glow, all.filter((b) => !SOLID.has(b.kind)), "works-light"]] as const) {
      // (never none: its pipeline is made with the page's others, not as another level's first come into view)
      const n = Math.max(1, list.length), g = new BoxGeometry(1, 1, 1), info = new Float32Array(n * 4), size = new Float32Array(n * 3);
      const mesh = new InstancedMesh(g, mat, n);
      if (!list.length) mesh.setMatrixAt(0, new Matrix4().makeScale(0, 0, 0));
      list.forEach((b, i) => { mesh.setMatrixAt(i, b.m); info.set([b.t, b.gone, b.kind, b.seed], i * 4); size.set(b.size, i * 3); });
      g.setAttribute("wInfo", new InstancedBufferAttribute(info, 4));
      g.setAttribute("wSize", new InstancedBufferAttribute(size, 3));
      mesh.frustumCulled = false;
      mesh.name = name;
      if (mat === this.glow) mesh.renderOrder = this.order;
      this.group.add(mesh);
    }
  }
}
