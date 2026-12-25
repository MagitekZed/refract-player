// The building kit's geometry (the world pass, docs/DRIVE-WORLD-PLAN.md): a piece is a soup of triangles, each with
// the class of line drawn along each of its edges, so the page draws exactly the lines a piece was made with (a
// building's corners and its top bright, a window's frame dim, the seams where two pieces meet none), a set number of
// pixels wide at any distance, on any shape, with no line geometry of its own.
//
// Every triangle carries:
//   - `bary`: its corners' barycentric coordinates ((1,0,0), (0,1,0), (0,0,1)): the distance to the edge opposite a
//     corner is that coordinate over its screen derivative;
//   - `lines`: the class of the edge opposite each corner (0 none, 1 dim, 2 bright), and fourth what the surface is
//     (PART_ID): the shell, its trim, glass (windows, lit by the cell they fall in: counted in the piece's own frame,
//     before its instance's move), a light strip, a shop's glow, a beacon, a lobby's lit inside, a sign's lit face (its
//     words are the signs' pass's). (One attribute for both: a pipeline takes
//     eight vertex buffers at most, and an instanced piece needs seven with its own.)
//
// The grid every piece snaps to: a bay 3 m across, a floor 3.6 m high.

import { BufferGeometry, Float32BufferAttribute } from "three";

export const BAY = 3;
export const FLOOR = 3.6;

export type Part = "shell" | "trim" | "glass" | "light" | "shop" | "beacon" | "lobby" | "sign";
export const PART_ID: Record<Part, number> = { shell: 0, trim: 1, glass: 2, light: 3, shop: 4, beacon: 5, lobby: 6, sign: 7 };

/** Line classes. */
export const NONE = 0, DIM = 1, BRIGHT = 2;

export type V3 = [number, number, number];
type EdgeOf = number | ((a: V3, b: V3) => number);

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

export class Soup {
  pos: number[] = []; nrm: number[] = []; bary: number[] = []; lines: number[] = []; part: number[] = [];

  /** A triangle a, b, c (counter-clockwise seen from its front); la is the class of the edge opposite a (b-c), lb
   *  opposite b (c-a), lc opposite c (a-b). */
  tri(a: V3, b: V3, c: V3, part: Part, la: number, lb: number, lc: number): this {
    const n = cross(sub(b, a), sub(c, a));
    const l = Math.hypot(n[0], n[1], n[2]);
    if (l < 1e-9) return this;
    const p = PART_ID[part];
    for (const [v, k] of [[a, 0], [b, 1], [c, 2]] as [V3, number][]) {
      this.pos.push(v[0], v[1], v[2]);
      this.nrm.push(n[0] / l, n[1] / l, n[2] / l);
      this.bary.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
      this.lines.push(la, lb, lc);
      this.part.push(p);
    }
    return this;
  }

  /** A quad a, b, c, d (counter-clockwise from its front) and its edges' classes ab, bc, cd, da. */
  quad(a: V3, b: V3, c: V3, d: V3, part: Part, ab: number, bc: number, cd: number, da: number): this {
    this.tri(a, b, c, part, bc, NONE, ab);
    this.tri(a, c, d, part, cd, da, NONE);
    return this;
  }

  /** A box from (x0, y0, z0) to (x1, y1, z1); `edge` the class of each of its edges (a number, or one by its ends);
   *  `skip` the faces left out: "x0" "x1" "y0" "y1" "z0" "z1" (z1 the front, y1 the top). */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, part: Part, edge: EdgeOf = NONE, skip = ""): this {
    const e = (a: V3, b: V3) => (typeof edge === "number" ? edge : edge(a, b));
    const f = (a: V3, b: V3, c: V3, d: V3) => this.quad(a, b, c, d, part, e(a, b), e(b, c), e(c, d), e(d, a));
    const P = (x: number, y: number, z: number): V3 => [x, y, z];
    if (!skip.includes("z1")) f(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1));
    if (!skip.includes("z0")) f(P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0));
    if (!skip.includes("x1")) f(P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1));
    if (!skip.includes("x0")) f(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0));
    if (!skip.includes("y1")) f(P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0));
    if (!skip.includes("y0")) f(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1));
    return this;
  }

  /** A flat wall facing +z at depth z over [x0, x1] x [y0, y1], with rectangular holes: each hole has reveals back to
   *  `depth` behind the wall and a pane of `fill` at the back (none: open), a hole's own `depth` and `fill` over the
   *  wall's. The wall's own outline gets `outer`, the holes' rims `rim`. `flat`: no reveals, the panes in the wall's
   *  own plane (a piece's far version); `rows`: lines across the wall at these heights (between the holes); `left`
   *  its left side's line over `outer`. */
  wall(x0: number, y0: number, x1: number, y1: number, z: number, part: Part, holes: { x0: number; y0: number; x1: number; y1: number; depth?: number; fill?: Part | null }[], o: { depth?: number; fill?: Part | null; outer?: number; left?: number; rim?: number; reveal?: Part; back?: number; flat?: boolean; rows?: [number, number][] } = {}): this {
    const depth = o.depth ?? 0.12, outer = o.outer ?? NONE, rim = o.rim ?? DIM, reveal = o.reveal ?? "trim";
    const rows = o.rows ?? [];
    const xs = [...new Set([x0, x1, ...holes.flatMap((h) => [h.x0, h.x1])])].sort((a, b) => a - b);
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h.y0, h.y1]), ...rows.map(([y]) => y)])].sort((a, b) => a - b);
    const inHole = (x: number, y: number) => holes.some((h) => x > h.x0 && x < h.x1 && y > h.y0 && y < h.y1);
    // an edge's class: on the wall's outline `outer`, on a hole's rim `rim`, inside the wall none
    const cls = (ax: number, ay: number, bx: number, by: number) => {
      if (near(ax, bx) && near(ax, x0)) return o.left ?? outer;
      if (near(ax, bx) && near(ax, x1)) return outer;
      if (near(ay, by) && (near(ay, y0) || near(ay, y1))) return outer;
      for (const [y, k] of rows) if (near(ay, by) && near(ay, y)) return k;
      for (const h of holes) {
        if (near(ax, bx) && (near(ax, h.x0) || near(ax, h.x1)) && Math.min(ay, by) >= h.y0 - 1e-6 && Math.max(ay, by) <= h.y1 + 1e-6) return rim;
        if (near(ay, by) && (near(ay, h.y0) || near(ay, h.y1)) && Math.min(ax, bx) >= h.x0 - 1e-6 && Math.max(ax, bx) <= h.x1 + 1e-6) return rim;
      }
      return NONE;
    };
    // the wall between the holes, band by band; cells side by side in a band are one quad where their top and bottom
    // edges are drawn alike (the edges between them are none: a hole's side always has the hole on one hand)
    for (let j = 0; j + 1 < ys.length; j++) {
      const c = ys[j], d = ys[j + 1];
      for (let i = 0; i + 1 < xs.length;) {
        if (inHole((xs[i] + xs[i + 1]) / 2, (c + d) / 2)) { i++; continue; }
        const lo = cls(xs[i], c, xs[i + 1], c), hi = cls(xs[i + 1], d, xs[i], d);
        let k = i + 1;
        while (k + 1 < xs.length && !inHole((xs[k] + xs[k + 1]) / 2, (c + d) / 2) && cls(xs[k], c, xs[k + 1], c) === lo && cls(xs[k + 1], d, xs[k], d) === hi) k++;
        const a = xs[i], b = xs[k];
        this.quad([a, c, z], [b, c, z], [b, d, z], [a, d, z], part, lo, cls(b, c, b, d), hi, cls(a, d, a, c));
        i = k;
      }
    }
    for (const h of holes) {
      const fill0 = h.fill !== undefined ? h.fill : o.fill;
      if (o.flat) {
        if (fill0 !== null) this.quad([h.x0, h.y0, z], [h.x1, h.y0, z], [h.x1, h.y1, z], [h.x0, h.y1, z], fill0 ?? "glass", NONE, NONE, NONE, NONE);
        continue;
      }
      const zb = z - (h.depth ?? depth);
      // the reveals (their back rim dim where a pane sits, so the glass reads as set in)
      const back = o.back ?? NONE;
      // (each facing into the hole)
      this.quad([h.x1, h.y0, z], [h.x1, h.y0, zb], [h.x0, h.y0, zb], [h.x0, h.y0, z], reveal, NONE, back, NONE, NONE);
      this.quad([h.x0, h.y1, z], [h.x0, h.y1, zb], [h.x1, h.y1, zb], [h.x1, h.y1, z], reveal, NONE, back, NONE, NONE);
      this.quad([h.x0, h.y0, z], [h.x0, h.y0, zb], [h.x0, h.y1, zb], [h.x0, h.y1, z], reveal, NONE, back, NONE, NONE);
      this.quad([h.x1, h.y1, z], [h.x1, h.y1, zb], [h.x1, h.y0, zb], [h.x1, h.y0, z], reveal, NONE, back, NONE, NONE);
      const fill = h.fill !== undefined ? h.fill : o.fill;
      if (fill !== null) this.quad([h.x0, h.y0, zb], [h.x1, h.y0, zb], [h.x1, h.y1, zb], [h.x0, h.y1, zb], fill ?? "glass", NONE, NONE, NONE, NONE);
    }
    return this;
  }

  /** A solid of revolution about the y axis through (cx, cz): `profile` [radius, y] from the bottom up, `n` sides
   *  (rotated by `turn` radians); each ring's edge of class `ring(i)`, the edges along the profile `side`. Closed at
   *  the top and the bottom where the radius is not 0 (unless `open`). */
  lathe(cx: number, cz: number, profile: [number, number][], n: number, part: Part, ring: (i: number) => number, side = NONE, turn = 0, open = false): this {
    const at = (k: number, r: number, y: number): V3 => {
      const a = turn + (k / n) * Math.PI * 2;
      return [cx + Math.cos(a) * r, y, cz - Math.sin(a) * r];
    };
    for (let i = 0; i + 1 < profile.length; i++) {
      const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
      for (let k = 0; k < n; k++) {
        const a = at(k, r0, y0), b = at(k + 1, r0, y0), c = at(k + 1, r1, y1), d = at(k, r1, y1);
        // (outward: counter-clockwise seen from outside)
        this.quad(a, b, c, d, part, ring(i), side, ring(i + 1), side);
      }
    }
    if (!open) {
      const [rb, yb] = profile[0], [rt, yt] = profile[profile.length - 1];
      if (rb > 1e-6) for (let k = 0; k < n; k++) this.tri([cx, yb, cz], at(k + 1, rb, yb), at(k, rb, yb), part, ring(0), NONE, NONE);
      if (rt > 1e-6) for (let k = 0; k < n; k++) this.tri([cx, yt, cz], at(k, rt, yt), at(k + 1, rt, yt), part, ring(profile.length - 1), NONE, NONE);
    }
    return this;
  }

  /** Another soup's triangles, moved by (dx, dy, dz) and turned about y by `turn` (radians) first. */
  add(o: Soup, dx = 0, dy = 0, dz = 0, turn = 0): this {
    const c = Math.cos(turn), s = Math.sin(turn);
    for (let i = 0; i < o.pos.length; i += 3) {
      const x = o.pos[i], y = o.pos[i + 1], z = o.pos[i + 2];
      this.pos.push(x * c + z * s + dx, y + dy, -x * s + z * c + dz);
      const nx = o.nrm[i], ny = o.nrm[i + 1], nz = o.nrm[i + 2];
      this.nrm.push(nx * c + nz * s, ny, -nx * s + nz * c);
    }
    this.bary.push(...o.bary); this.lines.push(...o.lines); this.part.push(...o.part);
    return this;
  }

  get triangles(): number { return this.pos.length / 9; }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.nrm, 3));
    g.setAttribute("bary", new Float32BufferAttribute(this.bary, 3));
    const lp = new Float32Array(this.part.length * 4);
    for (let i = 0; i < this.part.length; i++) lp.set([this.lines[i * 3], this.lines[i * 3 + 1], this.lines[i * 3 + 2], this.part[i]], i * 4);
    g.setAttribute("lines", new Float32BufferAttribute(lp, 4));
    g.computeBoundingSphere();
    return g;
  }
}

/** An edge class by where the edge lies: `test` gets its two ends. */
export const edgeWhere = (test: (a: V3, b: V3) => boolean, yes: number, no = NONE) => (a: V3, b: V3) => (test(a, b) ? yes : no);
/** Both ends at x = v (and so on). */
export const atX = (v: number) => (a: V3, b: V3) => near(a[0], v) && near(b[0], v);
export const atY = (v: number) => (a: V3, b: V3) => near(a[1], v) && near(b[1], v);
export const atZ = (v: number) => (a: V3, b: V3) => near(a[2], v) && near(b[2], v);
/** A vertical edge (along y). */
export const vertical = (a: V3, b: V3) => near(a[0], b[0]) && near(a[2], b[2]);
