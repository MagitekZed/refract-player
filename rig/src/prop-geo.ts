// The stage's objects as they are built (the fidelity pass, 2026-11-19): a piece is put together from turned
// profiles, rounded boxes, tubes and balls, each handed to `Parts` with its material, and comes out as one mesh a
// material. Two tiers: the piece itself, and its `fine` detail (a tension rod, a lug, a wing nut: things a centimetre
// or two across), which a far camera leaves out because a thing smaller than a pixel only shimmers.
import { BufferGeometry, BoxGeometry, CylinderGeometry, SphereGeometry, LatheGeometry, TubeGeometry, ExtrudeGeometry, Shape, CatmullRomCurve3, Float32BufferAttribute, Group, Matrix4, Mesh, Quaternion, Vector2, Vector3, Euler, type Material } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type V3 = [number, number, number];
/** A turned profile: (radius, height) points. Traced anticlockwise with the radius to the right (up the outside, in
 *  along the top, down the inside, out along the bottom), its faces look outward. */
export type Profile = [number, number][];

const Y = new Vector3(0, 1, 0);
/** How far a camera sees a piece's fine detail from (metres): past it a lug is under two pixels across at 1080p and
 *  the wide shots' field of view, and only shimmers. */
export const FINE_REACH = 14;
/** How far a camera sees a player's small detail from (src/figure-detail.ts: a nail, a seam, a lace, each a
 *  centimetre or so): the band's close shots stand 4 to 9.5 m off (src/band-cameras.ts), and at 10 m a centimetre is
 *  two pixels at 1080p in their field of view. */
export const PERSON_FINE = 10;
/** Whether a shot shows a piece's fine detail: decided once, by how far the camera is from the piece where the shot
 *  starts (`start`: the camera a cut lands on, a page's view as picked), and held through the shot's own moves, so a
 *  push-in or a pull-back never pops the detail in or out (the owner, 2026-11-19: "if there is a single camera angle
 *  with zoom in/out, it doesn't pop small details in or out, it's just by the starting distance of the camera
 *  angle"). */
export const fineFrom = (start: readonly number[], piece: readonly number[], reach = FINE_REACH): boolean => Math.hypot(start[0] - piece[0], start[1] - piece[1], start[2] - piece[2]) < reach;

/** A frame: at a point, turned about y (`yaw`), then tipped about its own x (`pitch`) and rolled about its own z. */
export const frame = (x = 0, y = 0, z = 0, yaw = 0, pitch = 0, roll = 0): Matrix4 => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, "YXZ")), new Vector3(1, 1, 1));
/** A point of a frame in the frame it stands in. */
export const local = (f: Matrix4, x: number, y: number, z: number): V3 => { const v = new Vector3(x, y, z).applyMatrix4(f); return [v.x, v.y, v.z]; };
/** A profile turned over at `depth` under it: (r, y) to (r, -depth - y), traced the other way so it still looks out. */
export const under = (pts: Profile, depth: number): Profile => pts.map(([r, y]) => [r, -depth - y] as [number, number]).reverse();

/** Only what every mesh of a piece carries: positions, normals, uvs; unindexed, so any two merge. */
function plain(g: BufferGeometry): BufferGeometry {
  const c = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(c.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") c.deleteAttribute(k);
  if (!c.attributes.uv) c.setAttribute("uv", new Float32BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2));
  return c;
}

export interface PartOpts { /** a small detail: left out by a far camera */ fine?: boolean; /** the frame it is built in (the piece's own without) */ f?: Matrix4 }

/** An outline in a plane: points, joined straight (`sharp`) or by a smooth line through them. */
export function outline(pts: readonly (readonly [number, number])[], sharp = false): Shape {
  const s = new Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  if (sharp) for (const q of pts.slice(1)) s.lineTo(q[0], q[1]);
  else s.splineThru(pts.slice(1).map((q) => new Vector2(q[0], q[1])));
  s.closePath();
  return s;
}

export class Parts {
  private readonly buckets = new Map<Material, { coarse: BufferGeometry[]; fine: BufferGeometry[] }>();
  /** triangles handed in, by tier */
  readonly triangles = { coarse: 0, fine: 0 };

  /** `shared`: the pieces of a set drawn as one. Each piece's own Parts hands its coarse geometry on to the shared
   *  one (a mesh a material for the whole set) and keeps its fine detail, which a shot shows or leaves out piece by
   *  piece. */
  constructor(private readonly shared?: Parts) {}

  /** A geometry, in the frame `m` (not kept: a copy is). */
  add(mat: Material, g: BufferGeometry, m?: Matrix4 | null, fine = false): void {
    if (!fine && this.shared) { this.shared.add(mat, g, m, false); return; }
    const c = plain(g);
    if (m) c.applyMatrix4(m);
    let b = this.buckets.get(mat);
    if (!b) this.buckets.set(mat, (b = { coarse: [], fine: [] }));
    (fine ? b.fine : b.coarse).push(c);
    this.triangles[fine ? "fine" : "coarse"] += c.attributes.position.count / 3;
    g.dispose();
  }

  /** A tube of radius `r` from a to b (`r2` at b), its ends closed. */
  tube(mat: Material, a: V3, b: V3, r: number, o: PartOpts & { r2?: number; seg?: number; open?: boolean } = {}): void {
    const A = new Vector3(...a), B = new Vector3(...b), d = B.clone().sub(A), l = d.length();
    if (l < 1e-5) return;
    const m = new Matrix4().compose(A.clone().addScaledVector(d, 0.5), new Quaternion().setFromUnitVectors(Y, d.normalize()), new Vector3(1, 1, 1));
    this.add(mat, new CylinderGeometry(o.r2 ?? r, r, l, o.seg ?? 10, 1, o.open ?? false), o.f ? o.f.clone().multiply(m) : m, o.fine);
  }

  /** A run of tubes through points (a bent rod), a ball at each bend. */
  rod(mat: Material, pts: V3[], r: number, o: PartOpts & { seg?: number } = {}): void {
    for (let i = 0; i + 1 < pts.length; i++) this.tube(mat, pts[i], pts[i + 1], r, o);
    for (let i = 1; i + 1 < pts.length; i++) this.ball(mat, pts[i], r, o);
  }

  /** A box of (w, h, d) about the frame's origin, its edges rounded by `round` (0: sharp). */
  box(mat: Material, f: Matrix4, w: number, h: number, d: number, o: { round?: number; fine?: boolean } = {}): void {
    const round = Math.min(o.round ?? 0, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
    this.add(mat, round > 0 ? new RoundedBoxGeometry(w, h, d, 2, round) : new BoxGeometry(w, h, d), f, o.fine);
  }

  /** A profile turned about the frame's y axis. */
  lathe(mat: Material, f: Matrix4 | null, pts: Profile, o: { seg?: number; fine?: boolean } = {}): void {
    this.add(mat, new LatheGeometry(pts.map(([r, y]) => new Vector2(Math.max(r, 0), y)), o.seg ?? 32), f, o.fine);
  }

  /** A ball (`squash`: its height against its width). */
  ball(mat: Material, at: V3, r: number, o: PartOpts & { squash?: number } = {}): void {
    const m = new Matrix4().compose(new Vector3(...at), new Quaternion(), new Vector3(1, o.squash ?? 1, 1));
    this.add(mat, new SphereGeometry(r, 12, 8), o.f ? o.f.clone().multiply(m) : m, o.fine);
  }

  /** A cable or a hose: a tube of radius `r` along a smooth line through the points. */
  line(mat: Material, pts: V3[], r: number, o: PartOpts & { seg?: number } = {}): void {
    const curve = new CatmullRomCurve3(pts.map((p) => new Vector3(...p)), false, "centripetal");
    this.add(mat, new TubeGeometry(curve, Math.max(8, pts.length * 10), r, o.seg ?? 6, false), o.f ?? null, o.fine);
  }

  /** An outline in the frame's xy plane, `depth` thick about z = 0, its edges rounded by `bevel` (within the depth).
   *  `uv`: its faces' uvs spread 0 to 1 over the box given (x0, y0, x1, y1), for a picture painted on the outline. */
  extrude(mat: Material, f: Matrix4 | null, shape: Shape, depth: number, o: { bevel?: number; curve?: number; fine?: boolean; uv?: [number, number, number, number] } = {}): void {
    const bevel = Math.min(o.bevel ?? 0, depth / 2 - 1e-4);
    const g = new ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, bevelOffset: -bevel, curveSegments: o.curve ?? 6 });
    g.translate(0, 0, -(depth - 2 * bevel) / 2);
    if (o.uv) {
      const [x0, y0, x1, y1] = o.uv, uv = g.attributes.uv, pos = g.attributes.position;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - x0) / (x1 - x0), (pos.getY(i) - y0) / (y1 - y0));
    }
    this.add(mat, g, f, o.fine);
  }

  /** One material's pieces as one geometry (for a part that moves on its own), or null. */
  geometry(mat: Material, tier: "coarse" | "fine" | "both" = "both"): BufferGeometry | null {
    const b = this.buckets.get(mat);
    const list = b ? (tier === "both" ? [...b.coarse, ...b.fine] : b[tier]) : [];
    return list.length ? mergeGeometries(list, false) : null;
  }

  /** The materials handed in. */
  materials(): Material[] { return [...this.buckets.keys()]; }

  /** The piece: a mesh a material, its fine detail in a group of its own. */
  build(name: string): { coarse: Group; fine: Group } {
    const coarse = new Group(), fine = new Group();
    coarse.name = name; fine.name = `${name}-fine`;
    for (const [mat, b] of this.buckets) for (const [list, group] of [[b.coarse, coarse], [b.fine, fine]] as const) {
      if (!list.length) continue;
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      merged.computeBoundingSphere();
      group.add(new Mesh(merged, mat));
    }
    this.buckets.clear();
    return { coarse, fine };
  }
}
