// The crowd's colours and the figure of its near rows (2026-11-20, a trial; the owner on the graphics' leftovers:
// "i think we can try this out", of "I'd vary heights, builds and shirt colours across the whole crowd, and give only
// the rows nearest the camera better figures, measured to stay inside the frame budget").
//
// The crowd was grey: a figure's clothes one albedo and its head another (crowd.ts placeFigures). Here each figure
// gets a colour for its shirt, its trousers, its skin and its hair, and a haircut (dressFigures): drawn from a stream
// of its own, so where each figure stands, how it is built and how it moves are the crowd the owner judged, and each
// colour at the level its grey was, so the crowd as a whole gives back the light it did (crowd-look.test.ts holds it
// to that in white light and in a red, a green and a blue one). The heights and the builds were varied already
// (1.51 to 1.91 m, a seventh either way in width) and are not touched: the beams' stop is solved on those frames.
//
// The near rows' figure (personGeometry): a person where the far figure is a pawn. Two legs in shoes, a trunk with a
// waist and shoulders, a neck, the arms hanging at its sides (a short sleeve, then the arm), a head with its hair on
// it as a shell of its own, long hair down the back for those who have it. It stands inside the far figure's shape
// to a few centimetres (the legs and the trunk inside it; the arms and hands up to 4 cm outside it, the toes 7), so a
// beam still stops where the beams' stop says: that is solved on the far figure's three surfaces (crowd.ts
// figuresHit), which nothing here changes.
import { BufferGeometry, Float32BufferAttribute } from "three";
import { FIGURE, ZONE, OPT, CROWD_SEED, rng, type Figure, type FigureLook, type Rgb } from "./crowd";

const srgb = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** An sRGB hex as a linear colour. */
export const linear = (hex: number): Rgb => [srgb(((hex >> 16) & 255) / 255), srgb(((hex >> 8) & 255) / 255), srgb((hex & 255) / 255)];
export const lumaOf = (c: readonly number[]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** The crowd's wardrobe. A list is [weight, hue]; a hue is an sRGB hex whose own lightness is not used (`tinted`
 *  levels it): 0x808080 is no hue at all. */
export const LOOK = {
  /** no channel of an albedo over this */
  most: 0.85,
  /** how much of its hue a colour keeps (the rest is grey): cloth under a lamp is not paint, and the show's light has
   *  its own colour to give. Hair keeps least: the crowd's dark things are lighter than they are (black cloth gives
   *  back a twentieth here), and dark brown hair that light, in its own hue, was orange */
  vivid: { shirt: 0.6, legs: 0.6, skin: 0.8, hair: 0.35 },
  /** a figure's clothes (crowd.ts: 70 % dark, 22 % mid, 8 % light) are dark under `dark`, light from `mid` up */
  dark: 0.11, mid: 0.21,
  /** shirts. Dark: black and charcoal for half, then navy, maroon, bottle green, purple, brown, petrol. Mid: the
   *  colours a crowd wears. Light: white for most, then cream, pale blue, pale pink, yellow. */
  shirt: {
    dark: [[50, 0x808080], [11, 0x34487c], [9, 0x7c3034], [7, 0x346444], [6, 0x5a3c7c], [6, 0x6c5240], [7, 0x2c6068], [4, 0x74742c]],
    mid: [[14, 0x808080], [13, 0xb83030], [13, 0x3054b8], [9, 0x34904c], [8, 0xc89c30], [8, 0x7c40b4], [9, 0x30989c], [8, 0xd06c30], [8, 0xd0548c], [10, 0x5074a4]],
    light: [[58, 0x808080], [12, 0xf0e4c0], [10, 0xb8d0f0], [9, 0xf0c0cc], [5, 0xf0e070], [6, 0xc0e8c8]],
  } as Record<"dark" | "mid" | "light", [number, number][]>,
  /** trousers [weight, hue, the level from, to]: black, dark denim, mid denim, khaki, grey, olive, light denim */
  legs: [[30, 0x808080, 0.035, 0.06], [34, 0x3c5078, 0.04, 0.075], [14, 0x4c6c9c, 0.085, 0.13], [6, 0xa0906c, 0.12, 0.18], [7, 0x808080, 0.075, 0.115], [5, 0x586034, 0.05, 0.08], [4, 0x8ca4c4, 0.15, 0.2]] as [number, number, number, number][],
  /** skin [weight, tone, level]: the band's tones (person-materials.ts PEOPLE.skin), their levels set so the crowd's
   *  skin gives back on average what its bare arms did (crowd.ts: 0.09 to 0.17; a white shirt in the crowd gives back
   *  0.3, not 0.8, and skin is as much darker); a figure's own level within `skinSpread` of its tone's */
  skin: [[20, 0xf0c8a6, 0.19], [26, 0xe2ae88, 0.16], [22, 0xc98f66, 0.128], [14, 0xa87350, 0.1], [10, 0x7c5038, 0.077], [8, 0x573a2c, 0.063]] as [number, number, number][],
  skinSpread: 0.1,
  /** hair: dark under `fair` (crowd.ts: 85 %): black, dark brown, brown; fair: blond, ginger, grey, and a few dyed */
  fair: 0.12,
  hair: {
    dark: [[46, 0x847c74], [34, 0x6c4830], [20, 0x8c5c34]],
    fair: [[48, 0xc8a45c], [14, 0xb45c2c], [22, 0xa0a0a0], [5, 0xd050a0], [4, 0x4070d0], [3, 0x40b070], [4, 0x9050c8]],
  } as Record<"dark" | "fair", [number, number][]>,
  /** the haircuts: this share shaved, this share long (down the back), the rest short */
  shaved: 0.05, long: 0.34,
  /** this share bare-armed (a short sleeve, then skin), the rest in long sleeves: the share the arms' own rule had
   *  (crowd.ts placeFigures) */
  bare: 0.6,
  /** a shoe gives back this much, an eye this (crowd.ts ZONE: the near rows' figure) */
  shoe: 0.035, eye: 0.02,
} as const;

/** A colour of `hex`'s hue that gives back `y`: `vivid` of its hue kept (the rest the grey of its luminance), its
 *  lightness set so the mean of its luminance and of its three channels is `y` (by luminance alone a blue in full
 *  hue would give back four and a half times the blue a grey of its level does, and the crowd would be brighter in
 *  a blue wash than it was), no channel over LOOK.most. */
export function tinted(hex: number, y: number, vivid = 1): Rgb {
  const full = linear(hex), grey = lumaOf(full), t = full.map((c) => grey + (c - grey) * vivid);
  const k = y / (0.5 * lumaOf(t) + (t[0] + t[1] + t[2]) / 6);
  return [Math.min(LOOK.most, t[0] * k), Math.min(LOOK.most, t[1] * k), Math.min(LOOK.most, t[2] * k)];
}

/** One of a weighted list by a draw (0 to 1; a draw past either end is the first or the last). */
export function pick<T extends readonly [number, ...unknown[]]>(list: readonly T[], u: number): T {
  let total = 0;
  for (const e of list) total += e[0];
  let at = u * total;
  for (const e of list) { if (at < e[0]) return e; at -= e[0]; }
  return list[list.length - 1];
}

/** The draws a figure's look takes from the stream: more than it uses, so a later rule has draws to spend without
 *  moving every figure after it. */
export const LOOK_DRAWS = 10;

/** Give every figure its look (in place): the shirt in a hue for how light its clothes are, at its clothes' level; the
 *  trousers; the skin; the hair in a hue for how fair it is, at its hair's level; shaved, short or long; the arms bare
 *  (the skin's) for six in ten, in the shirt's for the rest (the looks' own draw: a look is the same whether the
 *  crowd raises its arms or not, `?arms=0`).
 *  Deterministic for a seed, and a stream of its own: nothing else of a figure is read from it or moved by it. */
export function dressFigures(figures: Figure[], seed = CROWD_SEED): void {
  const next = rng(seed * 104729 + 71);
  for (const f of figures) {
    const u: number[] = [];
    for (let k = 0; k < LOOK_DRAWS; k++) u.push(next());
    const cls = f.clothes < LOOK.dark ? "dark" : f.clothes < LOOK.mid ? "mid" : "light";
    const V = LOOK.vivid;
    const shirt = tinted(pick(LOOK.shirt[cls], u[0])[1], f.clothes, V.shirt);
    const lg = pick(LOOK.legs, u[1]), legs = tinted(lg[1], lg[2] + (lg[3] - lg[2]) * u[2], V.legs);
    const sk = pick(LOOK.skin, u[3]), skin = tinted(sk[1], sk[2] * (1 + LOOK.skinSpread * (2 * u[4] - 1)), V.skin);
    const hair = tinted(pick(LOOK.hair[f.hair < LOOK.fair ? "dark" : "fair"], u[5])[1], f.hair, V.hair);
    const cut = u[6] < LOOK.shaved ? -1 : u[6] < LOOK.shaved + LOOK.long ? 1 : 0;
    const bare = u[7] < LOOK.bare;
    f.look = { shirt, legs, skin, hair, arm: bare ? skin : shirt, bare, cut };
  }
}

/** A figure's look, or, for a figure that has none, the greys the crowd was: its clothes' grey on the shirt and the
 *  trousers, its hair's on the whole head, its arms' own, short hair. */
export function lookOf(f: Figure): FigureLook {
  if (f.look) return f.look;
  const g = (v: number): Rgb => [v, v, v];
  return { shirt: g(f.clothes), legs: g(f.clothes), skin: g(f.hair), hair: g(f.hair), arm: g(f.skin), bare: false, cut: 0 };
}

/** What a vertex of a figure gives back: the colour of what it is made of (crowd.ts ZONE), in the figure's look. The
 *  scene's shader works out exactly this a vertex (scene.ts figures: `made`). Hair is the skin's on a shaved head;
 *  the nape the hair's under long hair, the shirt's otherwise; a sleeve the shirt's; the arm under it the skin's
 *  where the arms are bare. */
export function zoneColour(zone: number, l: FigureLook): Rgb {
  switch (zone) {
    case ZONE.legs: return l.legs;
    case ZONE.shirt: case ZONE.sleeve: return l.shirt;
    case ZONE.skin: return l.skin;
    case ZONE.hair: return l.cut < 0 ? l.skin : l.hair;
    case ZONE.nape: return l.cut > 0 ? l.hair : l.shirt;
    case ZONE.arm: return l.bare ? l.skin : l.shirt;
    case ZONE.shoe: return [LOOK.shoe, LOOK.shoe, LOOK.shoe];
    default: return [LOOK.eye, LOOK.eye, LOOK.eye];
  }
}

/** Whether a part of a figure that only some have (crowd.ts OPT) is drawn: long hair on a figure whose hair is
 *  long, the hair's shell on a head that is not shaved, an arm at the side while that arm is not `up` (raised on a
 *  drop: then the arms' mesh draws it). The scene's shader collapses the rest (scene.ts figures: `gone`). */
export function optShown(opt: number, l: FigureLook, up: { right: boolean; left: boolean }): boolean {
  switch (opt) {
    case OPT.hangRight: return !up.right;
    case OPT.hangLeft: return !up.left;
    case OPT.long: return l.cut > 0;
    case OPT.hair: return l.cut >= 0;
    default: return true;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The near rows' figure.

/** The person, in the unit figure's frame (crowd.ts FIGURE: metres, the feet at the origin, facing -z). Rings are
 *  [height, half-width, half-depth, how far forward (-) or back (+) their centre is]. */
export const PERSON = {
  /** segments round a limb, the trunk and the head, and the head's rows (the frame budget's: every vertex is lit by
   *  the room's lamps one by one, and from the low camera 600 figures wear this mesh) */
  around: 8, trunkAround: 10, headAround: 10, headRows: 5,
  /** the small things on the head (the nose, an ear, an eye): a ring of this many and a point each side (even, as
   *  every count round is: a figure's left is its right's mirror) */
  small: 6,
  /** a leg: its centre this far to its side; the ankle, the calf, the knee, the thigh, its top (inside the hips) */
  legX: 0.086,
  leg: [[0.07, 0.044, 0.05, 0], [0.3, 0.058, 0.064, 0.008], [0.5, 0.052, 0.058, 0], [0.72, 0.076, 0.086, 0], [0.86, 0.076, 0.09, 0]],
  /** a shoe: the upper half of an ellipsoid on the floor under the ankle, its centre this far forward */
  shoe: { rx: 0.05, ry: 0.08, rz: 0.115, z: -0.036, around: 6, rows: 2 },
  /** the trunk: the hips (trousers to `belt`), the waist, the chest, the shoulder line, the slope up to the collar */
  belt: 0.87,
  trunk: [[0.8, 0.148, 0.098, 0], [0.87, 0.158, 0.104, 0], [1.0, 0.15, 0.098, 0], [1.18, 0.16, 0.11, -0.004], [1.3, 0.162, 0.106, 0], [1.365, 0.165, 0.088, 0], [1.405, 0.112, 0.074, 0], [1.428, 0.068, 0.062, -0.006]],
  /** the neck: from the collar up into the head */
  neck: [[1.428, 0.054, 0.056, -0.008], [1.5, 0.05, 0.054, -0.012]],
  /** an arm hanging at the side: rings [height, how far out its centre is, forward or back, radius]; the short
   *  sleeve ends at `sleeve` (the arm under it is `cuff` thinner) */
  arm: [[1.385, 0.178, 0, 0.03], [1.355, 0.188, 0, 0.049], [1.29, 0.192, 0, 0.051], [1.17, 0.196, 0.004, 0.048], [1.07, 0.2, 0.008, 0.039], [0.96, 0.2, 0, 0.039], [0.83, 0.198, -0.01, 0.029]],
  sleeve: 1.17, cuff: 0.005,
  hand: { x: 0.197, y: 0.757, z: -0.016, rx: 0.024, ry: 0.07, rz: 0.04, around: 6, rows: 3 },
  /** the hair: a shell this much larger than the head (the shell's facets lie inside it, and the head's corners must
   *  not show through them), from the back of the head round to the hairline: `top`
   *  degrees from the back over the crown (the forehead), `side` at the temples, `nape` below; `rows` rings; its
   *  edge turned in to the skin */
  hair: { proud: 1.1, top: 138, side: 103, nape: 52, rows: 5, rim: 0.985 },
  /** an eye: a dark ellipsoid set in the face, this far to its side of the middle and above the head's centre, its
   *  centre this far inside the head's surface there */
  eye: { x: 0.031, y: 0.014, in: 0.002, rx: 0.011, ry: 0.0075, rz: 0.006 },
  /** the nose and an ear: small ellipsoids on the head (the ears show through short hair, as ears do) */
  nose: { y: -0.022, out: 0.004, rx: 0.012, ry: 0.022, rz: 0.017 },
  ear: { y: -0.008, z: 0.006, out: 0.003, rx: 0.013, ry: 0.028, rz: 0.017 },
  /** long hair: a sheet round the back of the head and down the back, `span` degrees wide, a touch outside the
   *  hair's shell (`proud`): rows [height, half-width, how far behind its centre, the centre] */
  long: { span: 200, cols: 5, rows: [[1.56, 0.0935, 0.108, -0.02], [1.47, 0.09, 0.102, -0.02], [1.4, 0.098, 0.102, -0.01], [1.3, 0.105, 0.118, 0], [1.23, 0.098, 0.121, 0], [1.2, 0.07, 0.118, 0]] },
} as const;

type V3 = [number, number, number];
interface Ring { c: V3; rx: number; rz: number; zone: number }

/** The mesh as it is built: positions, what each vertex is made of and whose it is, triangles turned to face away
 *  from a point inside their piece. */
class Build {
  pos: number[] = []; zone: number[] = []; opt: number[] = []; idx: number[] = [];
  v(p: V3, zone: number, opt: number): number { this.pos.push(p[0], p[1], p[2]); this.zone.push(zone); this.opt.push(opt); return this.zone.length - 1; }
  at(i: number): V3 { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; }
  /** a triangle, wound so it faces away from `ref`; nothing for one without area */
  tri(a: number, b: number, c: number, ref: V3): void {
    const A = this.at(a), B = this.at(b), C = this.at(c);
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (Math.hypot(nx, ny, nz) < 1e-12) return;
    const gx = (A[0] + B[0] + C[0]) / 3 - ref[0], gy = (A[1] + B[1] + C[1]) / 3 - ref[1], gz = (A[2] + B[2] + C[2]) / 3 - ref[2];
    if (nx * gx + ny * gy + nz * gz >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number, ref: V3): void { this.tri(a, b, c, ref); this.tri(a, c, d, ref); }
  /** a tube through level rings, bottom to top; two rings in one place (a colour's edge) are joined by nothing; a
   *  step at one height (a collar) faces up where the tube narrows and down where it widens */
  tube(rings: Ring[], n: number, opt: number, caps: { bottom?: boolean; top?: boolean } = {}): void {
    const rows = rings.map((r) => { const row: number[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; row.push(this.v([r.c[0] + r.rx * Math.cos(a), r.c[1], r.c[2] + r.rz * Math.sin(a)], r.zone, opt)); } return row; });
    for (let q = 0; q + 1 < rings.length; q++) {
      const lo = rings[q], hi = rings[q + 1];
      const level = Math.abs(hi.c[1] - lo.c[1]) < 1e-9;
      const ref: V3 = [(lo.c[0] + hi.c[0]) / 2, (lo.c[1] + hi.c[1]) / 2 + (level ? (hi.rx < lo.rx ? -0.05 : 0.05) : 0), (lo.c[2] + hi.c[2]) / 2];
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(rows[q][i], rows[q + 1][i], rows[q + 1][j], rows[q][j], ref); }
    }
    if (caps.bottom) { const r = rings[0], c = this.v(r.c, r.zone, opt); for (let i = 0; i < n; i++) this.tri(rows[0][i], rows[0][(i + 1) % n], c, [r.c[0], r.c[1] + 0.05, r.c[2]]); }
    if (caps.top) { const r = rings[rings.length - 1], last = rows[rows.length - 1], c = this.v(r.c, r.zone, opt); for (let i = 0; i < n; i++) this.tri(last[i], last[(i + 1) % n], c, [r.c[0], r.c[1] - 0.05, r.c[2]]); }
  }
  /** an ellipsoid (`dome`: its upper half, open below) */
  ball(c: V3, r: V3, n: number, rowCount: number, zone: number, opt: number, dome = false): void {
    const rows: number[][] = [];
    for (let q = 0; q < rowCount; q++) {
      const lat = dome ? ((Math.PI / 2) * q) / rowCount : -Math.PI / 2 + (Math.PI * (q + 1)) / (rowCount + 1);
      const cl = Math.cos(lat), sl = Math.sin(lat), row: number[] = [];
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; row.push(this.v([c[0] + r[0] * cl * Math.cos(a), c[1] + r[1] * sl, c[2] + r[2] * cl * Math.sin(a)], zone, opt)); }
      rows.push(row);
    }
    for (let q = 0; q + 1 < rows.length; q++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.quad(rows[q][i], rows[q + 1][i], rows[q + 1][j], rows[q][j], c); }
    const top = this.v([c[0], c[1] + r[1], c[2]], zone, opt), last = rows[rows.length - 1];
    for (let i = 0; i < n; i++) this.tri(last[i], top, last[(i + 1) % n], c);
    if (!dome) { const bottom = this.v([c[0], c[1] - r[1], c[2]], zone, opt); for (let i = 0; i < n; i++) this.tri(rows[0][i], rows[0][(i + 1) % n], bottom, c); }
  }
  /** the mesh: a vertex's normal the mean of the faces at its place (so a colour's edge, two rings in one place, is
   *  smooth across) */
  finish(): BufferGeometry {
    const key = (i: number) => `${Math.round(this.pos[i * 3] * 1e5)},${Math.round(this.pos[i * 3 + 1] * 1e5)},${Math.round(this.pos[i * 3 + 2] * 1e5)}`;
    const sum = new Map<string, V3>();
    for (let t = 0; t < this.idx.length; t += 3) {
      const [a, b, c] = [this.idx[t], this.idx[t + 1], this.idx[t + 2]], A = this.at(a), B = this.at(b), C = this.at(c);
      const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
      const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      for (const i of [a, b, c]) { const k = key(i), s = sum.get(k) ?? sum.set(k, [0, 0, 0]).get(k)!; s[0] += n[0]; s[1] += n[1]; s[2] += n[2]; }
    }
    const nrm: number[] = [];
    for (let i = 0; i < this.zone.length; i++) { const s = sum.get(key(i)) ?? [0, 1, 0], l = Math.hypot(s[0], s[1], s[2]) || 1; nrm.push(s[0] / l, s[1] / l, s[2] / l); }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(nrm, 3));
    g.setAttribute("zone", new Float32BufferAttribute(this.zone, 1));
    g.setAttribute("opt", new Float32BufferAttribute(this.opt, 1));
    g.setIndex(this.idx);
    return g;
  }
}

/** How far round from the back of the head the hair reaches, at an angle about the head's front-to-back line (0 over
 *  the crown, pi under the nape), radians. */
export function hairReach(about: number): number {
  const { top, side, nape } = PERSON.hair;
  const a = (top + nape) / 4 + side / 2, b = (top - nape) / 2, c = (top + nape) / 4 - side / 2;
  return ((a + b * Math.cos(about) + c * Math.cos(2 * about)) * Math.PI) / 180;
}

/** The near rows' figure as a mesh: positions, smooth normals, `zone` (what each vertex is made of: crowd.ts ZONE)
 *  and `opt` (what only some figures have, or have only some of the time: crowd.ts OPT), wound to face out.
 *  Its parts are in the order they are drawn, what covers before what it covers: the hair before the head, the
 *  arms before the trunk, the trunk before the legs. A pixel of the crowd is dear (every lamp is asked about it),
 *  and a head drawn before its hair is paid for and then painted over: in the order the parts were first written
 *  (the legs up) the near rows cost a millisecond of the GPU's a frame from the low camera. */
export function personGeometry(): BufferGeometry {
  const P = PERSON, H = FIGURE.head, b = new Build();
  const ring = (r: readonly number[], zone: number, x = 0): Ring => ({ c: [x, r[0], r[3]], rx: r[1], rz: r[2], zone });
  const hc: V3 = [0, H.y, H.z];
  // long hair: a sheet round the back of the head and down the back
  {
    const L = P.long, half = ((L.span / 2) * Math.PI) / 180, rows: number[][] = [];
    for (const r of L.rows) {
      const row: number[] = [];
      for (let i = 0; i <= L.cols; i++) { const a = -half + (2 * half * i) / L.cols; row.push(b.v([r[1] * Math.sin(a), r[0], r[3] + r[2] * Math.cos(a)], ZONE.hair, OPT.long)); }
      rows.push(row);
    }
    for (let q = 0; q + 1 < rows.length; q++) for (let i = 0; i < L.cols; i++) b.quad(rows[q][i], rows[q + 1][i], rows[q + 1][i + 1], rows[q][i + 1], [0, (L.rows[q][0] + L.rows[q + 1][0]) / 2, (L.rows[q][3] + L.rows[q + 1][3]) / 2]);
  }
  // the hair: a shell from the back of the head round to the hairline, its edge turned in to the skin
  {
    const n = P.headAround, R = P.hair.rows, k = P.hair.proud;
    const on = (th: number, ph: number, s: number): V3 => [hc[0] + H.rx * s * Math.sin(th) * Math.sin(ph), hc[1] + H.ry * s * Math.sin(th) * Math.cos(ph), hc[2] + H.rz * s * Math.cos(th)];
    const pole = b.v(on(0, 0, k), ZONE.hair, OPT.hair), rows: number[][] = [];
    for (let q = 1; q <= R + 1; q++) {
      const row: number[] = [];
      for (let i = 0; i < n; i++) { const ph = (i / n) * Math.PI * 2; row.push(b.v(q <= R ? on((hairReach(ph) * q) / R, ph, k) : on(hairReach(ph), ph, P.hair.rim), ZONE.hair, OPT.hair)); }
      rows.push(row);
    }
    for (let i = 0; i < n; i++) b.tri(pole, rows[0][i], rows[0][(i + 1) % n], hc);
    for (let q = 0; q + 1 < rows.length; q++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ph = ((i + 0.5) / n) * Math.PI * 2;
      // (the shell faces away from the head; its edge away from the hair behind it)
      b.quad(rows[q][i], rows[q + 1][i], rows[q + 1][j], rows[q][j], q + 1 < R ? hc : on(hairReach(ph) * 0.8, ph, (k + 1) / 2));
    }
  }
  // the face's small things, then the head: the far figure's own, in skin
  b.ball([0, H.y + P.nose.y, H.z - H.rz - P.nose.out], [P.nose.rx, P.nose.ry, P.nose.rz], P.small, 1, ZONE.skin, OPT.all);
  for (const side of [1, -1]) {
    b.ball([side * (H.rx + P.ear.out), H.y + P.ear.y, H.z + P.ear.z], [P.ear.rx, P.ear.ry, P.ear.rz], P.small, 1, ZONE.skin, OPT.all);
    // (the head's surface at the eye: its front, at the eye's x and y)
    const ex = side * P.eye.x, ey = P.eye.y, front = H.rz * Math.sqrt(Math.max(0, 1 - (ex / H.rx) ** 2 - (ey / H.ry) ** 2));
    b.ball([ex, H.y + ey, H.z - front + P.eye.in], [P.eye.rx, P.eye.ry, P.eye.rz], P.small, 1, ZONE.eye, OPT.all);
  }
  b.ball(hc, [H.rx, H.ry, H.rz], P.headAround, P.headRows, ZONE.skin, OPT.all);
  // the arms at the sides: the sleeve to its end, the arm from there (its ring twice, the arm's thinner), the hand
  for (const side of [1, -1]) {
    const opt = side > 0 ? OPT.hangRight : OPT.hangLeft, arm: Ring[] = [];
    for (const r of P.arm) {
      const c: V3 = [side * r[1], r[0], r[2]];
      if (r[0] >= P.sleeve - 1e-9) arm.push({ c, rx: r[3], rz: r[3], zone: ZONE.sleeve });
      if (r[0] <= P.sleeve + 1e-9) { const t = r[0] > P.sleeve - 1e-9 ? r[3] - P.cuff : r[3]; arm.push({ c, rx: t, rz: t, zone: ZONE.arm }); }
    }
    b.tube(arm.reverse(), P.around, opt, { bottom: true, top: true });
    b.ball([side * P.hand.x, P.hand.y, P.hand.z], [P.hand.rx, P.hand.ry, P.hand.rz], P.hand.around, P.hand.rows, ZONE.skin, opt);
  }
  // the trunk: trousers to the belt, the shirt from it (the belt's ring twice), the collar, the neck
  const trunk: Ring[] = [];
  for (const r of P.trunk) {
    if (r[0] <= P.belt + 1e-9) trunk.push(ring(r, ZONE.legs));
    if (r[0] >= P.belt - 1e-9) trunk.push(ring(r, ZONE.shirt));
  }
  for (const r of P.neck) trunk.push(ring(r, ZONE.skin));
  b.tube(trunk, P.trunkAround, OPT.all, { bottom: true });
  // the legs and the shoes
  for (const side of [1, -1]) {
    b.tube(P.leg.map((r) => ring(r, ZONE.legs, side * P.legX)), P.around, OPT.all, { bottom: true });
    b.ball([side * P.legX, 0, P.shoe.z], [P.shoe.rx, P.shoe.ry, P.shoe.rz], P.shoe.around, P.shoe.rows, ZONE.shoe, OPT.all, true);
  }
  return b.finish();
}
