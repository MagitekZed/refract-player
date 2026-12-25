// The night drive's game, its slaloms drawn (docs/DRIVE-GAME-PLAN.md, step 6; game-slalom.ts says where they are): arrows painted on
// the road, one at each step in the lane it goes to, pointing on across; so the three make a line from edge to edge that
// is to be seen from far off. Each lights up with its row's lamps, one after another in the run's own rhythm about a bar ahead, and flashes
// on its note.
//
// A weave's are the sun's gold, for what they are worth: star power. The arrows of one the player has come off
// go out, and are plain paint.
//
// They are paint on the road, so they are built once for a level and never moved.
import { AdditiveBlending, BoxGeometry, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, abs, attribute, clamp, exp, float, fract, fwidth, max, mix, normalLocal, sign, smoothstep, step, uv, vec3 } from "three/tsl";
import { frameAt, sAt, type Route } from "./route.ts";
import { HERO_SIZE, laneLat, type Slalom, type Weave } from "./game-types.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** (`off`: from when to when the rows are of a weave the player has come off, whose arrows go out, s) */
export interface SlalomUniforms { time: N; stay: N; off: N }

/** An arrow's width and length (m), in how many pieces it follows the road, and how long before its note the player's nose is at its
 *  middle (s): about where the change of lane begins. */
const WIDE = 3, LONG = 10, PIECES = 4, BEFORE = 0.14;

/** (`way`: which way it points; `gold`: a weave's) */
export interface ArrowPiece { m: Matrix4; t: number; lit: number; way: number; gold: boolean; k: number }

/** Every piece of one's arrows, in the world. (Apart from the drawing, for the tests.) */
export function arrowsOf(r: Route, x: Slalom | Weave): ArrowPiece[] {
  const out: ArrowPiece[] = [], long = LONG / PIECES;
  x.ts.forEach((t, j) => {
    const mid = sAt(r, t - BEFORE) + HERO_SIZE[1] / 2, gold = "lanes" in x, to = gold ? x.lanes[j] : x.from + (j + 1) * x.way, way = gold ? to - (j ? x.lanes[j - 1] : x.from) : x.way, lat = laneLat(to);
    for (let k = 0; k < PIECES; k++) {
      const s = mid + (k + 0.5 - PIECES / 2) * long, a = frameAt(r, s - 1), b = frameAt(r, s + 1), f = frameAt(r, s);
      const right = new Vector3(f.rx, 0, f.rz), back = new Vector3(a.x - b.x, a.y - b.y, a.z - b.z).normalize(), up = new Vector3().crossVectors(back, right).normalize();
      right.crossVectors(up, back);
      const at = new Matrix4().makeBasis(right, up, back).setPosition(f.x + f.rx * lat, f.y + 0.12, f.z + f.rz * lat);
      out.push({ m: at.multiply(new Matrix4().compose(new Vector3(), new Quaternion().setFromEuler(new Euler()), new Vector3(WIDE, 0.01, long + 0.01))), t, lit: x.lit + t - x.ts[0], way, gold, k });
    }
  });
  return out;
}

export class SlalomDraw {
  group = new Group();
  private readonly mat: MeshBasicNodeMaterial;
  /** `order`: over the road's surfaces, under the cars */
  constructor(private readonly r: Route, U: SlalomUniforms, private readonly order: number) {
    this.group.name = "slaloms";
    const info = attribute("aInfo", "vec4") as N, q = uv() as N, t = U.time;
    this.mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    this.mat.colorNode = Fn(() => {
      // (across the way it points, 0 to 1; along the road from its middle, 0 to 1 at either end: a piece's near end is its v = 0)
      const gold = step(1.5, abs(info.z)), x = q.x.sub(0.5).mul(sign(info.z)).add(0.5), y = abs(info.w.add(q.y).div(PIECES).mul(2).sub(1));
      // two chevrons, their points toward the next lane
      const c = x.mul(2.5).add(y.mul(0.85)).sub(0.62), w = fwidth(c).add(1e-4), at = fract(c);
      const arm = smoothstep(float(0.12).sub(w), float(0.12).add(w), at).mul(float(1).sub(smoothstep(float(0.62).sub(w), float(0.62).add(w), at))).mul(step(0, c)).mul(step(c, 2)).mul(step(y, 0.96));
      // paint till its row's lamps are lit, then light: a flash as it comes on, another on its note, and out behind the player
      const on = smoothstep(info.y.sub(0.03), info.y.add(0.03), t), since = max(t.sub(info.y), 0), note = max(t.sub(info.x), 0), hit = step(info.x, t);
      const glow = float(0.1).add(on.mul(float(0.42).add(exp(clamp(since, 0, 9).mul(-5)).mul(0.6)))).add(hit.mul(exp(clamp(note, 0, 9).mul(-6)).mul(0.7)));
      const dead = step(U.off.x.sub(0.01), info.x).mul(step(info.x, U.off.y.add(0.01)));
      return mix(vec3(0.86, 0.95, 1), vec3(1, 0.62, 0.14), gold.mul(float(1).sub(dead))).mul(arm).mul(mix(glow, float(0.16), dead)).mul(step(0.5, (normalLocal as N).y)).mul(U.stay);
    })();
  }

  /** The slaloms and the weaves of a level, in place of the last one's. */
  load(slaloms: readonly (Slalom | Weave)[]): void {
    for (const m of this.group.children as InstancedMesh[]) { m.geometry.dispose(); m.dispose(); }
    this.group.clear();
    // (never none: its pipeline is made with the page's others)
    const all = slaloms.flatMap((x) => arrowsOf(this.r, x)), n = Math.max(1, all.length), g = new BoxGeometry(1, 1, 1), info = new Float32Array(n * 4), mesh = new InstancedMesh(g, this.mat, n);
    if (!all.length) mesh.setMatrixAt(0, new Matrix4().makeScale(0, 0, 0));
    all.forEach((p, i) => { mesh.setMatrixAt(i, p.m); info.set([p.t, p.lit, p.way * (p.gold ? 2 : 1), p.k], i * 4); });
    g.setAttribute("aInfo", new InstancedBufferAttribute(info, 4));
    mesh.frustumCulled = false;
    mesh.name = "slalom-arrows";
    mesh.renderOrder = this.order;
    this.group.add(mesh);
  }
}
