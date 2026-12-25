// The crowd as a sea of people (docs/SHOW-LANGUAGE.md "Remaining questions" item 5; the owner on Get Lucky,
// 2026-11-10: "a more high fidelity crowd that looks more like a sea of people instead of like a bumpy landscape").
// Thousands of low-poly figures, one instanced mesh: each figure is a body (an elliptic frustum from the feet to the
// shoulder line), the shoulders (the upper half of an ellipsoid on that line) and a head (an ellipsoid), scaled,
// turned and leant per figure so the crowd never reads as a grid. No arms in this first pass (the owner, 2026-11-11:
// "lets make the base models without separate arms first, just to test and keep it simpler"): every vertex carries
// its part (`part`: 0 body, 1 shoulders, 2 head), so arms can come in later as parts 3 and 4 posed by the same
// per-figure motion, without touching the instancing.
//
// What is drawn and where a beam stops are one model: the drawn mesh is these three surfaces tessellated, and the
// beams' stop (figuresHit) solves the same three surfaces exactly in each figure's own frame, moved as the vertex
// shader moves it (the bounce and the jumps on the beat, the sway on the bar; figureMotion is the shader's formula on
// the CPU).
// The haze still treats the crowd as a box (the figures' mean shoulder height).
import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3, Euler, Quaternion } from "three";

/** The unit figure in metres (a figure's own scale multiplies it): feet at the origin, facing -z (the stage). */
export const FIGURE = {
  /** the body: an elliptic frustum from the feet (half-width r0) to the shoulder line at height S (half-width r1);
   *  its depth is K times its width all the way up, so in a frame squeezed by K it is a circular cone */
  S: 1.36, r0: 0.15, r1: 0.215, K: 0.58,
  /** the shoulders: the upper half of an ellipsoid on the shoulder line, its equator the body's top (r1 by K r1), domeH high */
  domeH: 0.1,
  /** the head: an ellipsoid sunk a centimetre into the shoulders (no neck shows from behind), a little forward of them */
  head: { y: 1.555, z: -0.02, rx: 0.083, ry: 0.105, rz: 0.096 },
  /** where the trousers end and the shirt begins, up the body (the body's surface is the same either side of it) */
  belt: 0.88,
  /** the face on the head: the vertices this far round to the front (the sine of their angle about the head, -1 the
   *  stage's way), no higher than this latitude (radians; the hair starts over it); the nape on the shoulders: the
   *  vertices this far round to the back, off the shoulder line (a figure with long hair wears its hair there) */
  face: { front: -0.5, top: 0.45 }, nape: 0.5,
} as const;
/** The unit figure's height (the top of the head). */
export const FIGURE_TOP = FIGURE.head.y + FIGURE.head.ry;

/** The figures' parts as the vertex attribute `part` carries them: the body, the shoulders, the head, and the arms
 *  (their own mesh, scene.ts: 3 the right arm, on +x in the unit frame, 4 the left). */
export const PART = { body: 0, shoulders: 1, head: 2, armRight: 3, armLeft: 4 } as const;

/** What a vertex of a figure is made of, as the vertex attribute `zone` carries it (the crowd's colours, 2026-11-20:
 *  crowd-look.ts gives each figure a colour for each): its trousers, its shirt, its skin (the face, the neck, a hand),
 *  its hair, the nape (the shirt's, or the hair's on a figure whose hair is long); and on the figure of the near rows
 *  (crowd-look.ts personGeometry) a short sleeve (the shirt's), the arm below it (the skin's, or the shirt's in long
 *  sleeves), a shoe and an eye. */
export const ZONE = { legs: 0, shirt: 1, skin: 2, hair: 3, nape: 4, sleeve: 5, arm: 6, shoe: 7, eye: 8 } as const;
/** What of a figure is drawn only for some, as the vertex attribute `opt` carries it (0 for what every figure has):
 *  an arm hanging at its side (the near rows' figure; gone while that arm is raised: the raised arm is the arms'
 *  mesh), long hair down its back, the hair on its head (not a shaved head's). */
export const OPT = { all: 0, hangRight: 1, hangLeft: 2, long: 3, hair: 4 } as const;
/** A colour as an albedo, linear. */
export type Rgb = [number, number, number];
/** A figure's colours and its hair (crowd-look.ts dressFigures): `bare` its arms bare below a short sleeve (`arm`
 *  the skin's then, the shirt's in long sleeves); `cut` -1 a shaved head, 0 short hair, 1 long. */
export interface FigureLook { shirt: Rgb; legs: Rgb; skin: Rgb; hair: Rgb; arm: Rgb; bare: boolean; cut: -1 | 0 | 1 }

/** The arms (2026-11-11; the owner, after the armless crowd's first watch: "lets try it, but be ready to revert. it looks
 *  quite good now, so if we get this right it'll be good, otherwise we won't keep it"). An arm is an upper arm (a capsule
 *  `upper` long, radius `upperR`) from its shoulder joint (+-`jx`, `jy`), a forearm (`fore`, `foreR`) from the elbow, and
 *  a fist (a sphere of `fistR`, `fistAt` past the wrist). Down, it hangs inside the body (the body is already as wide as a
 *  person with their arms at their sides), so it is neither drawn nor met by a beam: arms show only when they go up. On
 *  the drops a share of the crowd raise them (`armPose`): hands up, the upper arm `vUp` degrees from hanging and the
 *  forearm bent on by `vBend`, nearly straight up; or a fist pumped on each kick, the elbow out and the fist up between
 *  kicks (`pumpUpLow`, `pumpBendLow`), punched up straighter as the kick lands (`pumpUpHigh`, `pumpBendHigh`); every arm
 *  tilted `forwardDeg` toward the stage. A first pass of straight 62 cm tubes at 25 to 50 degrees from upright read as a
 *  heap of sticks in the captures and was reshaped before the owner saw it. */
export const ARM = {
  jx: 0.14, jy: 1.39, upper: 0.29, upperR: 0.046, fore: 0.27, foreR: 0.037, fistR: 0.046, fistAt: 0.025,
  vUp: 160, vBend: 8, pumpUpLow: 118, pumpUpHigh: 142, pumpBendLow: 46, pumpBendHigh: 18, forwardDeg: 12,
  /** the crowd's energy (2026-12-06): a fist punched highest `punchAt` beats after the beat; a clap over the head (both
   *  arms) from open (`clapOpenUp`, `clapOpenBend`) to shut (`clapShutUp`, `clapShutBend`: the fists meet over the
   *  head) on the beat (`clapAt`), the arms tilted `clapFwd` toward the stage; hands held up sway with the room,
   *  `wave` times its sway past the body's own */
  punchAt: 0.08, clapOpenUp: 166, clapOpenBend: 24, clapShutUp: 178.5, clapShutBend: 22, clapAt: 0, clapFwd: 24, wave: 3,
  /** a short sleeve on a raised arm: this far down the upper arm from the shoulder (a figure with a look,
   *  crowd-look.ts: the shirt's colour there, the arm's own below) */
  sleeve: 0.16,
} as const;
/** How far an arm reaches from its joint: to the far side of the fist. */
export const ARM_REACH = ARM.upper + ARM.fore + ARM.fistAt + ARM.fistR;
/** An arm's three pieces as the arm mesh's vertex attribute `seg` carries them. */
export const SEG = { upper: 0, fore: 1, fist: 2 } as const;

/** What the room holds up in a ballad's choruses (2026-12-06; the share and the kind are the sheet's:
 *  planner/src/rules/crowd.ts PHONES): a phone, or a lighter in a rock ballad, in one hand of a raiser (phoneSide),
 *  that arm posed `up`, `bend` and `fwd` degrees as ARM's (the phone high in front of the face, the lighter straight
 *  up), swaying `wave` times the room's sway as hands held up do (ARM.wave). Its other arm comes down (armUp). */
export const HELD = {
  phone: { up: 150, bend: 42, fwd: 32, wave: 2 },
  lighter: { up: 166, bend: 4, fwd: 10, wave: 5 },
} as const;
/** The phone (m): `w` by `h` by `d`, held upright with its centre `at` from the fist's centre (above it, and on the
 *  holder's side of it: the fingers behind, the screen toward the holder), rocking with the hand (the arm's wave); a
 *  `landscape` share of them on their side; the screen `bezel` in from the edges, `glow` bright (linear, a light: each
 *  phone `dim[0]` to `dim[1]` of it, a few of them warmer; brightest across its middle, the picture of a lit stage),
 *  lit as it comes up; a `torch` share with the torch on: a
 *  point of `torchGlow` on its back toward the stage, `torchAt` in from the top corner, `torchR` across. */
export const PHONE = {
  w: 0.072, h: 0.15, d: 0.009, at: [0, 0.065, 0.052] as const, landscape: 0.3,
  bezel: 0.004, glow: 1.15, dim: [0.45, 1] as const, albedo: 0.02,
  torch: 0.2, torchGlow: 50, torchAt: 0.012, torchR: 0.006,
} as const;
/** The lighter (m): a body `w` by `h` by `d` in the fist, its centre `at` over the fist's; its flame on top, `flameW`
 *  wide each side of it and `flameH` from its middle to its tip, `glow` bright (orange at the edge, a yellow white in
 *  the core), flickering by `flicker` (brightness and height). */
export const LIGHTER = { w: 0.024, h: 0.07, d: 0.013, at: 0.03, flameW: 0.008, flameH: 0.018, glow: 9, flicker: 0.15 } as const;
/** The least a light's glow (the torch, the flame) is drawn across: this angle of the view at its distance (radians:
 *  about two and a half pixels at 1440p, 50 degrees), its brightness spread over that so a far light neither vanishes nor
 *  twinkles as it slips between pixels. */
export const GLOW_LEAST = 0.0015;
/** The held lights' pieces, as their mesh's vertex attribute `held` carries them. */
export const HELD_PIECE = { case: 0, screen: 1, torch: 2, lighter: 3, flame: 4 } as const;

/** The tessellation of the unit figure: segments around, latitude rows on the shoulders (from the equator up) and
 *  on the head (between its poles). */
export interface FigureDetail { around: number; domeRows: number; headRows: number }
export const FIGURE_DETAIL: FigureDetail = { around: 8, domeRows: 3, headRows: 4 };

/** The unit figure as a mesh: positions, smooth normals per part, `part`, `zone` (what each vertex is made of: the
 *  body's ring at the belt is there twice, the trousers' and the shirt's, so the two colours meet on a line) and
 *  `opt` (0: every figure has all of this one), wound to face out. Its surfaces are the ones figuresHit solves, to
 *  the tessellation (the facets lie inside the true surface by at most 1.6 cm at 8 segments: r1 (1 - cos 22.5 deg)).
 *  136 triangles at the default detail. */
export function figureGeometry(detail: FigureDetail = FIGURE_DETAIL): BufferGeometry {
  const { S, r0, r1, K, domeH, head } = FIGURE;
  const pos: number[] = [], nrm: number[] = [], part: number[] = [], zone: number[] = [], idx: number[] = [];
  const n = detail.around;
  const vert = (p: [number, number, number], q: [number, number, number], k: number, zn: number) => {
    const l = Math.hypot(q[0], q[1], q[2]) || 1;
    pos.push(...p); nrm.push(q[0] / l, q[1] / l, q[2] / l); part.push(k); zone.push(zn);
    return pos.length / 3 - 1;
  };
  // a band between two rings of n vertices, `lo` below `hi`, facing out (angles grow from +x toward +z)
  const band = (lo: number[], hi: number[]) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(lo[i], hi[i], lo[j], lo[j], hi[i], hi[j]); } };
  // the body: the feet's ring, the belt's (the trousers' and the shirt's) and the shoulder line's; the frustum's
  // normal at angle a is (S K c, -K dr, S s)
  const dr = r1 - r0;
  const body: number[][] = [];
  for (const [y, zn] of [[0, ZONE.legs], [FIGURE.belt, ZONE.legs], [FIGURE.belt, ZONE.shirt], [S, ZONE.shirt]] as const) {
    const row: number[] = [], r = r0 + (dr * y) / S;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      row.push(vert([r * c, y, K * r * s], [S * K * c, -K * dr, S * s], PART.body, zn));
    }
    body.push(row);
  }
  band(body[0], body[1]); band(body[2], body[3]);
  // an ellipsoid's ring at latitude `lat` (radians; pi/2 the top), its normal the ellipsoid's gradient; `zn` what a
  // vertex at angle a is made of
  const ring = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, lat: number, k: number, zn: (sinA: number) => number) => {
    const cl = Math.cos(lat), sl = Math.sin(lat), row: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = rx * cl * Math.cos(a), y = ry * sl, z = rz * cl * Math.sin(a);
      row.push(vert([cx + x, cy + y, cz + z], [x / (rx * rx), y / (ry * ry), z / (rz * rz)], k, zn(Math.sin(a))));
    }
    return row;
  };
  const capTop = (row: number[], top: number) => { for (let i = 0; i < n; i++) idx.push(row[i], top, row[(i + 1) % n]); };
  const capBottom = (row: number[], bottom: number) => { for (let i = 0; i < n; i++) idx.push(row[i], row[(i + 1) % n], bottom); };
  // the shoulders: the dome's upper half, from its equator (the body's top ring) to its pole
  {
    const ex = r1, ez = K * r1, rows: number[][] = [];
    for (let r = 0; r < detail.domeRows; r++) rows.push(ring(0, S, 0, ex, domeH, ez, ((Math.PI / 2) * r) / detail.domeRows, PART.shoulders, (sa) => (r > 0 && sa > FIGURE.nape - 1e-9 ? ZONE.nape : ZONE.shirt)));
    for (let r = 0; r + 1 < rows.length; r++) band(rows[r], rows[r + 1]);
    capTop(rows[rows.length - 1], vert([0, S + domeH, 0], [0, 1, 0], PART.shoulders, ZONE.shirt));
  }
  // the head: rows evenly spaced in latitude between its two poles
  {
    const rows: number[][] = [];
    for (let r = 0; r < detail.headRows; r++) {
      const lat = -Math.PI / 2 + (Math.PI * (r + 1)) / (detail.headRows + 1);
      rows.push(ring(0, head.y, head.z, head.rx, head.ry, head.rz, lat, PART.head, (sa) => (sa < FIGURE.face.front + 1e-9 && lat < FIGURE.face.top ? ZONE.skin : ZONE.hair)));
    }
    for (let r = 0; r + 1 < rows.length; r++) band(rows[r], rows[r + 1]);
    capTop(rows[rows.length - 1], vert([0, head.y + head.ry, head.z], [0, 1, 0], PART.head, ZONE.hair));
    capBottom(rows[0], vert([0, head.y - head.ry, head.z], [0, -1, 0], PART.head, ZONE.skin));
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nrm, 3));
  g.setAttribute("part", new Float32BufferAttribute(part, 1));
  g.setAttribute("zone", new Float32BufferAttribute(zone, 1));
  g.setAttribute("opt", new Float32BufferAttribute(new Float32Array(zone.length), 1));
  g.setIndex(idx);
  return g;
}

/** The arms' tessellation: segments around, and latitude rows on each end of a capsule (the fist has twice as many). */
export interface ArmDetail { around: number; capRows: number }
export const ARM_DETAIL: ArmDetail = { around: 6, capRows: 1 };

/** Both arms as a mesh, each piece in its own space (its joint at the origin, hanging along -y): the upper arm's capsule
 *  (`seg` 0) and the forearm's (1) from 0 to -length, the fist's sphere (2) about the origin; `part` 3 the right arm and
 *  4 the left, the same vertices. The vertex shader poses each piece about its joint (armPose, armJoints) and puts it on
 *  its figure. Wound to face out. */
export function armGeometry(detail: ArmDetail = ARM_DETAIL): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], part: number[] = [], seg: number[] = [], idx: number[] = [];
  const n = detail.around;
  // rings at [latitude, centre y] (latitude -pi/2 the bottom pole) between two poles, joined into bands
  const shape = (k: number, sg: number, r: number, lats: [number, number][], yBottom: number, yTop: number) => {
    const rows: number[][] = [];
    for (const [lat, cy] of lats) {
      const row: number[] = [], cl = Math.cos(lat), sl = Math.sin(lat);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pos.push(r * cl * Math.cos(a), cy + r * sl, r * cl * Math.sin(a)); nrm.push(cl * Math.cos(a), sl, cl * Math.sin(a)); part.push(k); seg.push(sg);
        row.push(pos.length / 3 - 1);
      }
      rows.push(row);
    }
    const pole = (y: number, ny: number) => { pos.push(0, y, 0); nrm.push(0, ny, 0); part.push(k); seg.push(sg); return pos.length / 3 - 1; };
    const bottom = pole(yBottom, -1), top = pole(yTop, 1);
    for (let q = 0; q + 1 < rows.length; q++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, lo = rows[q], hi = rows[q + 1];
      idx.push(lo[i], hi[i], lo[j], lo[j], hi[i], hi[j]);
    }
    const first = rows[0], last = rows[rows.length - 1];
    for (let i = 0; i < n; i++) { idx.push(first[i], first[(i + 1) % n], bottom); idx.push(last[i], top, last[(i + 1) % n]); }
  };
  const capsule = (k: number, sg: number, L: number, r: number) => {
    const lats: [number, number][] = [];
    for (let q = 1; q <= detail.capRows; q++) lats.push([-Math.PI / 2 + (Math.PI / 2) * (q / detail.capRows), -L]);
    for (let q = 0; q < detail.capRows; q++) lats.push([(Math.PI / 2) * (q / detail.capRows), 0]);
    shape(k, sg, r, lats, -L - r, r);
  };
  for (const k of [PART.armRight, PART.armLeft]) {
    capsule(k, SEG.upper, ARM.upper, ARM.upperR);
    capsule(k, SEG.fore, ARM.fore, ARM.foreR);
    const rows = 2 * detail.capRows + 1, lats: [number, number][] = [];
    for (let q = 1; q <= rows; q++) lats.push([-Math.PI / 2 + (Math.PI * q) / (rows + 1), 0]);
    shape(k, SEG.fist, ARM.fistR, lats, -ARM.fistR, ARM.fistR);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nrm, 3));
  g.setAttribute("part", new Float32BufferAttribute(part, 1));
  g.setAttribute("seg", new Float32BufferAttribute(seg, 1));
  g.setIndex(idx);
  return g;
}

/** A held light as a mesh (`kind` "phone": its case, its screen and its torch; "lighter": its body and its flame), in
 *  the hand's space (the fist's centre at the origin; the phone about its own centre, which the shader puts at
 *  PHONE.at): `held` the piece (HELD_PIECE), `corner` a glow's corner in metres from its centre (x, y; the shader
 *  turns it to the camera) and how near its core (z: 1 the middle, less to the edge), or where on the screen a
 *  screen's vertex is (x, y: -1..1 across and up the phone). Boxes face out with flat
 *  normals; the glows are fans, wound to face the camera as the shader turns them. */
export function heldGeometry(kind: "phone" | "lighter"): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], piece: number[] = [], corner: number[] = [], idx: number[] = [];
  const vert = (p: readonly number[], n: readonly number[], k: number, c: readonly number[] = [0, 0, 0]) => { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); piece.push(k); corner.push(c[0], c[1], c[2]); return pos.length / 3 - 1; };
  // a quad about c, wound so that u x v is its normal; `face` its corners (-1..1 across, up) in `corner` (a screen's)
  const quad = (c: readonly number[], n: readonly number[], uAx: readonly number[], vAx: readonly number[], hu: number, hv: number, k: number, face = false) => {
    const at = (a: number, b: number) => vert([0, 1, 2].map((i) => c[i] + uAx[i] * a * hu + vAx[i] * b * hv), n, k, face ? [a, b, 0] : [0, 0, 0]);
    const q = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
    idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
  };
  // a box about c: six faces, each wound so that u x v is its normal
  const box = (c: readonly number[], w: number, h: number, d: number, k: number) => {
    const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], neg = (a: number[]) => a.map((x) => -x);
    const half = [w / 2, h / 2, d / 2];
    for (const [n, u, v, a, hu, hv] of [[X, Y, Z, 0, half[1], half[2]], [neg(X), Z, Y, 0, half[2], half[1]], [Y, Z, X, 1, half[2], half[0]], [neg(Y), X, Z, 1, half[0], half[2]], [Z, X, Y, 2, half[0], half[1]], [neg(Z), Y, X, 2, half[1], half[0]]] as [number[], number[], number[], number, number, number][]) {
      quad([0, 1, 2].map((i) => c[i] + n[i] * half[a]), n, u, v, hu, hv, k);
    }
  };
  // a glow: a fan about its centre, `rim` its corners (m, counter-clockwise), `edge` how near the core the rim is
  const fan = (c: readonly number[], rim: readonly (readonly [number, number])[], edge: number, k: number) => {
    const mid = vert(c, [0, 0, 1], k, [0, 0, 1]);
    const ring = rim.map(([x, y]) => vert(c, [0, 0, 1], k, [x, y, edge]));
    ring.forEach((r, i) => idx.push(mid, r, ring[(i + 1) % ring.length]));
  };
  if (kind === "phone") {
    const { w, h, d, bezel, torchAt, torchR } = PHONE;
    box([0, 0, 0], w, h, d, HELD_PIECE.case);
    quad([0, 0, d / 2 + 0.0004], [0, 0, 1], [1, 0, 0], [0, 1, 0], w / 2 - bezel, h / 2 - bezel, HELD_PIECE.screen, true);
    fan([w / 2 - torchAt, h / 2 - torchAt, -d / 2 - 0.001], Array.from({ length: 6 }, (_, i) => [torchR * Math.cos((i * Math.PI) / 3), torchR * Math.sin((i * Math.PI) / 3)] as const), 0.35, HELD_PIECE.torch);
  } else {
    const { w, h, d, at, flameW, flameH } = LIGHTER;
    box([0, at, 0], w, h, d, HELD_PIECE.lighter);
    // a teardrop, its tip up
    const drop: [number, number][] = [[0, 1], [-0.38, 0.35], [-0.5, -0.15], [-0.35, -0.6], [0, -0.8], [0.35, -0.6], [0.5, -0.15], [0.38, 0.35]];
    fan([0, at + h / 2 + 0.8 * flameH + 0.002, 0], drop.map(([x, y]) => [x * 2 * flameW, y * flameH] as const), 0.3, HELD_PIECE.flame);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nrm, 3));
  g.setAttribute("held", new Float32BufferAttribute(piece, 1));
  g.setAttribute("corner", new Float32BufferAttribute(corner, 3));
  g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------------------------------------------------------
// The figures in the house: where each one stands, how it is built and how it moves.

/** One figure. `x`, `z` its feet; `yaw` turns it about its feet (0 faces -z, the stage); `sx`, `sy`, `sz` its width,
 *  height and depth against the unit figure; `leanX` (about z, sideways) and `leanZ` (about x, toward the stage)
 *  in radians; `lag` how far behind the beat it moves (beats, a little early to a little late: MOVES.lag); `zeal` how
 *  hard it goes for the room's energy (0..1: the front rows and a few patches most; MOVES.drive); `hop` the highest it
 *  jumps (m); `clothes` and `hair` the albedos of its body and its head; `swaySeed` its own slow drift's phase and its
 *  share of the sway. The arms: `armR` and `armL` 1 for an arm this figure raises (0 for most), `pump` 1 when it pumps
 *  a fist on the beat rather than holding its hands up, `armSeed` how soon it raises them, `rank` its place in the
 *  queue for hands up among the raisers (0..1: the keen and the quick first; 1 for the rest), `skin` the arms' albedo
 *  (bare arms, or its sleeves). `look` its colours and its hair (crowd-look.ts dressFigures); none: the greys above, as
 *  the crowd was until 2026-11-20. */
export interface Figure {
  x: number; z: number; yaw: number; sx: number; sy: number; sz: number; leanX: number; leanZ: number;
  lag: number; zeal: number; hop: number; clothes: number; hair: number; swaySeed: number;
  armR: number; armL: number; pump: number; armSeed: number; rank: number; skin: number;
  look: FigureLook | null;
}

/** The figures with what the beams' stop needs: each one's inverse frame (unit space from the world, 3 x 4, row
 *  major), its bounding radius in plan and its top, and a bucket grid over the footprint (`cell` m: the figures
 *  that reach into each cell). The figures are sorted front to back from the house (z descending), the draw order. */
export interface CrowdFigures {
  halfW: number; zFrom: number; zTo: number; floorY: number;
  figures: Figure[];
  inv: Float64Array;
  /** per figure: the centre of its bounding circle in plan (between its feet and its leant head), the circle's radius
   *  (m) and its top (m above the floor), with room for the motion */
  cx: Float64Array; cz: Float64Array; radius: Float64Array; top: Float64Array;
  /** the bounding radius in plan of the body alone (`radius` covers a raiser's arms at any pose) */
  bodyRadius: Float64Array;
  /** how many figures raise an arm on the drops */
  raisers: number;
  maxTop: number; maxRadius: number;
  /** the haze's box top for this crowd: the figures' mean shoulder height above the floor */
  shoulder: number;
  cell: number; nx: number; nz: number; x0: number; z0: number;
  /** figure indices per cell: cellStart[c] .. cellStart[c + 1] in cellItems */
  cellStart: Int32Array; cellItems: Int32Array;
  /** scratch: the last ray that tested each figure (so a figure in several cells is tested once per ray) */
  stamp: Int32Array; ray: number;
  /** scratch: each figure's motion this frame (dy, and the sway's cosine and sine), worked out the first time a ray
   *  meets it after the motion changed (`epoch` counts the motions seen, `motionKey` the last one) */
  moveDy: Float64Array; moveCos: Float64Array; moveSin: Float64Array; moveUp: Float64Array; moveEpoch: Int32Array; epoch: number; motionKey: Float64Array;
}

/** The crowd's motion this frame (main.ts fills it each frame, CrowdMusic.motionAt; the vertex shader reads the same
 *  numbers as uniforms): `beat` the beat grid's continuous beat now, `barBeat` the beat its bar began on and `barN` its
 *  beats, `bl` the bar's beat (s); `pulseP` the beats a bounce takes and `jumpP` a jump (pulsesOf: the song's own pace,
 *  where the grid's beats run at twice it or more); `energy` 0..1 how hard the room moves (the
 *  sheet's `crowd`, planner/src/rules/crowd.ts); the hands asked, as the last call: from the share `handsFrom` to the
 *  share `handsTo` of the raisers with their hands up, `handsSince` seconds ago (RAISE: each arm goes up or down on its
 *  own after it, and stays); the claps the same way (`clapFrom`, `clapTo`, `clapSince`: 1 the raisers with both arms
 *  clap over their heads on the beat); the phones the same way (`phonesFrom`, `phonesTo`, `phonesSince`: the share of
 *  the raisers holding up a light, HELD), `lighter` 1 where they are lighters; `t` the song time (each figure's own
 *  slow drift); `bob` and `sway` the gains (1 = as built, 0 = still). */
export interface CrowdMotion { beat: number; barBeat: number; barN: number; bl: number; pulseP: number; jumpP: number; energy: number; handsFrom: number; handsTo: number; handsSince: number; clapFrom: number; clapTo: number; clapSince: number; phonesFrom: number; phonesTo: number; phonesSince: number; lighter: number; t: number; bob: number; sway: number }
export const stillMotion = (): CrowdMotion => ({ beat: 0, barBeat: 0, barN: 4, bl: 0.5, pulseP: 1, jumpP: 1, energy: 0, handsFrom: 0, handsTo: 0, handsSince: 100, clapFrom: 0, clapTo: 0, clapSince: 100, phonesFrom: 0, phonesTo: 0, phonesSince: 100, lighter: 0, t: 0, bob: 1, sway: 1 });
/** A motion with the hands, the claps and the phones settled at a share (the call long past). */
export const settled = (m: CrowdMotion, hands: number, clap = 0, phones = 0): CrowdMotion => Object.assign(m, { handsFrom: hands, handsTo: hands, handsSince: 100, clapFrom: clap, clapTo: clap, clapSince: 100, phonesFrom: phones, phonesTo: phones, phonesSince: 100 });

/** The moves (the owner, 2026-12-06: "while we want to increase the energy, we definitely still want to tie it to the
 *  beat so that the crowd is _mostly_ in sync with a little variation to look organic"). A figure's drive is the
 *  room's energy times `drive[0] + drive[1] * zeal`; from it, every move on the beat grid, the figure `lag` beats late
 *  (a little early for some) and its own size (`amp` + `ampVar` times a hash of its seed), each counted from its bar's
 *  first beat:
 *   - the bounce on every beat (every `pulseP` beats): down `down` m `dipAt` of a bounce after it, up on the toes `up`
 *     m half a bounce on; from a drive of `bounce[0]`, all of it from `bounce[1]`;
 *   - the jump, from a drive of `jump[0]`, all of it from `jump[1]`: it lands `landAt` beats after the beat (every
 *     `jumpP` beats), crouches up to `crouch` m on the ground, and flies at most `air` of the cycle and no higher than
 *     the figure's `hop`, as a body falls (G);
 *   - the sway on the bar: one side to the other and back over the bar, up to `swayDeg` (times 0.7 to 1.3 by the
 *     figure), its phase spread `spread` radians across the room; a bouncing figure keeps `swayKeep` of it; on from an
 *     energy of `swayOn[0]`, all of it from `swayOn[1]`;
 *   - and each figure's own slow drift, `idleDeg`, always (MOVES.idle Hz, never two neighbours together). */
export const MOVES = {
  drive: [0.55, 0.9] as const, driveTop: 1.25,
  amp: 0.8, ampVar: 0.4,
  down: 0.05, up: 0.015, dipAt: 0.1, bounce: [0.15, 0.55] as const,
  landAt: 0, crouch: 0.07, air: 0.7, jump: [0.68, 0.92] as const, G: 9.81,
  swayDeg: 3, spread: 0.6, swayKeep: 0.25, swayOn: [0.02, 0.15] as const,
  idleDeg: 0.5, idle: [0.15, 0.2] as const,
  /** a figure's lag: `lag[0]` beats plus up to `lag[1]` (at 120 bpm, 10 ms early to 25 ms late) */
  lag: [-0.02, 0.07] as const,
  /** a figure's highest jump: `hop[0]` m plus up to `hop[1]` by its zeal */
  hop: [0.1, 0.2] as const,
  /** the beat a song jumps on every other beat below (s: 167 bpm) */
  halfTime: 0.36,
  /** a bar whose beats run quicker than the song's own (a grid at twice the pace, a section in double time) bounces
   *  every other beat (or every fourth) while that stays within `stretch` of the song's beat (`least` s at the least) */
  stretch: 1.45, least: 0.4,
} as const;
/** The beats a bounce takes in a bar of `n` beats of `len` s, and a jump (pulseP and jumpP): the song's own pace
 *  (`typical`, its beat) kept where the grid runs at twice it or more; a jump every other bounce where a bounce is
 *  quicker than MOVES.halfTime. Each divides the bar, so every bar starts on a bounce. */
export function pulsesOf(len: number, n: number, typical: number): { pulse: number; jump: number } {
  const target = Math.max(typical, MOVES.least) * MOVES.stretch;
  let pulse = 1;
  while (pulse < 4 && len * pulse * 2 <= target && n % (pulse * 2) === 0) pulse *= 2;
  const jump = len * pulse < MOVES.halfTime && n % (pulse * 2) === 0 ? pulse * 2 : pulse;
  return { pulse, jump };
}
/** The deepest a figure goes under the floor line (a bounce or a jump's crouch at its largest), and the farthest it
 *  leans (radians): the beams' box and each figure's reach. */
export const MOVE_DOWN = Math.max(MOVES.down, MOVES.crouch) * (MOVES.amp + MOVES.ampVar);
export const MOVE_LEAN = ((MOVES.swayDeg * 1.3 + MOVES.idleDeg) * Math.PI) / 180;
/** Kept for the shader and older callers: the bounce's depth and the sway's size. */
export const BOB_DEPTH = MOVES.down, SWAY_DEG = MOVES.swayDeg;
const DEG = Math.PI / 180;

const fract = (x: number) => x - Math.floor(x);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A figure's drive: the room's energy by its zeal. */
export const driveOf = (f: Pick<Figure, "zeal">, m: CrowdMotion) => Math.min(MOVES.driveTop, m.energy * (MOVES.drive[0] + MOVES.drive[1] * f.zeal));
/** A figure's own size of move, from its seed. */
export const ampOf = (seed: number) => MOVES.amp + MOVES.ampVar * fract(seed * 13.7);
/** The sway on the bar for a figure now (radians, before the gain): `wb` its bounce's weight. */
function barSway(f: Figure, m: CrowdMotion, wb: number): number {
  const on = smooth(MOVES.swayOn[0], MOVES.swayOn[1], m.energy);
  const size = MOVES.swayDeg * DEG * (1 - (1 - MOVES.swayKeep) * wb) * (0.7 + 0.6 * fract(f.swaySeed * 5.3)) * on;
  return size * Math.sin((2 * Math.PI * (m.beat - f.lag - m.barBeat)) / m.barN + (f.swaySeed - 0.5) * MOVES.spread);
}

/** A figure's motion now: its vertical offset (m) and its sideways sway (radians, about its feet). The vertex shader
 *  (scene.ts crowdMove) computes exactly this. */
export function figureMotion(f: Figure, m: CrowdMotion, out: { dy: number; sway: number }): { dy: number; sway: number } {
  const M = MOVES, d = driveOf(f, m), a = ampOf(f.swaySeed), b = m.beat - f.lag - m.barBeat;
  // the bounce: lowest just after the beat, on the toes half a bounce on
  const dip = 0.5 + 0.5 * Math.cos(2 * Math.PI * (fract(b / m.pulseP) - M.dipAt));
  const wb = smooth(M.bounce[0], M.bounce[1], d);
  const bounce = a * wb * (M.up * (1 - dip) - M.down * dip);
  // the jump: on the ground (a crouch) from its landing, then in the air until the next
  const wj = smooth(M.jump[0], M.jump[1], d);
  let jump = 0;
  if (wj > 0) {
    const T = m.jumpP * Math.max(0.05, m.bl), air = Math.min(M.air * T, Math.sqrt((8 * f.hop) / M.G)), ground = 1 - air / T;
    const q = fract((b - M.landAt) / m.jumpP);
    if (q < ground) jump = -M.crouch * a * Math.sin((Math.PI * q) / ground);
    else { const u = (q - ground) / (1 - ground); jump = ((M.G * air * air) / 8) * 4 * u * (1 - u); }
  }
  out.dy = m.bob * ((1 - wj) * bounce + wj * jump);
  out.sway = m.sway * (barSway(f, m, wb) + M.idleDeg * DEG * Math.sin(m.t * swayRate(f.swaySeed) * Math.PI * 2 + f.swaySeed * Math.PI * 2));
  return out;
}
/** Each figure's own slow drift's rate (Hz) from its seed: 0.15 to 0.35, so neighbours never drift together. */
export const swayRate = (seed: number) => MOVES.idle[0] + MOVES.idle[1] * ((seed * 7.13) % 1);

/** A seeded generator (mulberry32), so the crowd is the same every run and every capture repeats. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function vnoise(seed: number) {
  const hash = (i: number, j: number) => { const x = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return x - Math.floor(x); };
  const sm = (t: number) => t * t * (3 - 2 * t);
  return (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z), fx = sm(x - i), fz = sm(z - j);
    return (hash(i, j) * (1 - fx) + hash(i + 1, j) * fx) * (1 - fz) + (hash(i, j + 1) * (1 - fx) + hash(i + 1, j + 1) * fx) * fz;
  };
}

/** Where nobody stands: a low camera's own spot (a camera in the crowd is held there), radius in metres; and, for a
 *  camera standing among them (the balcony's), what it looks at: nobody within `view.reach` m of it inside the cone
 *  about its way (`dx`, `dz`, unit) whose half angle's cosine is `view.cos`. */
export interface ClearZone { x: number; z: number; r: number; view?: { dx: number; dz: number; reach: number; cos: number } }
/** Whether (x, z) is in a clear zone. */
export const inClear = (c: ClearZone, x: number, z: number): boolean => {
  const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
  return d < c.r || (!!c.view && d < c.view.reach && (dx * c.view.dx + dz * c.view.dz) / d > c.view.cos);
};

export interface FigureOptions {
  /** the mean spacing at the pit rail and at the back of the house (m); the front is packed, the back looser */
  spacingFront?: number; spacingBack?: number;
  seed?: number;
  clear?: ClearZone[];
  /** false: nobody raises an arm (the armless crowd, `?arms=0`) */
  arms?: boolean;
}
/** The seed a crowd is placed by when none is given. */
export const CROWD_SEED = 7;
/** The share of the room that raises an arm (their hands, their fists, their claps). */
export const RAISERS = 0.45;
/** A raiser's place in the queue for hands up, before it is made a share (Figure.rank): the keen and the quick first. */
const queueOf = (f: Figure) => 0.6 * f.armSeed + 0.4 * (1 - f.zeal);

/** Place the crowd over |x| < halfW, zFrom < z < zTo: rows from the pit rail back, the front row packed against the
 *  rail, the spacing growing toward the back and the sides and breathing with a slow noise (patches of denser and
 *  looser crowd), every figure jittered off its row and pushed apart from its neighbours, its build drawn from
 *  adult proportions. Deterministic for a seed. */
export function placeFigures(halfW: number, zFrom: number, zTo: number, floorY: number, opts: FigureOptions = {}): CrowdFigures {
  const front = opts.spacingFront ?? 0.54, back = opts.spacingBack ?? 0.82, seed = opts.seed ?? CROWD_SEED;
  const rand = rng(seed), noise = vnoise(seed);
  const gauss = () => { let u = 0; for (let k = 0; k < 4; k++) u += rand(); return (u - 2) / Math.sqrt(4 / 12); };   // ~N(0, 1)
  const depth = zTo - zFrom;
  const spacing = (x: number, z: number) => {
    const w = Math.min(1, Math.max(0, (z - zFrom) / depth));
    const base = front + (back - front) * Math.pow(w, 0.85);
    const patch = 1 + 0.45 * (noise(x / 4.5, z / 4.5) - 0.5);
    const side = Math.abs(x) > halfW - 5 ? 1 + 0.35 * ((Math.abs(x) - (halfW - 5)) / 5) : 1;
    return base * patch * side;
  };
  const pts: [number, number][] = [];
  // the front row against the pit rail
  for (let x = -halfW + 0.3 + rand() * 0.2; x < halfW - 0.25; x += 0.46 + rand() * 0.12) pts.push([x, zFrom + 0.22 + rand() * 0.08]);
  for (let z = zFrom + 0.75; z < zTo - 0.15;) {
    const s = spacing(0, z);
    for (let x = -halfW + rand() * s * 0.6; x < halfW - 0.2;) {
      const sl = spacing(x, z);
      pts.push([x + (rand() - 0.5) * 0.5 * sl, z + (rand() - 0.5) * 0.6 * sl]);
      x += sl * (0.8 + 0.4 * rand());
    }
    z += s * (0.82 + 0.16 * rand());
  }
  // push apart: two figures closer than a body's width side by side or its depth front to back move away from each
  // other (three passes over a 1 m grid of neighbours)
  const WX = 0.44, WZ = 0.33;
  for (let pass = 0; pass < 3; pass++) {
    const grid = new Map<number, number[]>();
    const key = (i: number, j: number) => i * 10007 + j;
    pts.forEach((p, k) => { const kk = key(Math.floor(p[0]), Math.floor(p[1])); (grid.get(kk) ?? grid.set(kk, []).get(kk)!).push(k); });
    pts.forEach((p, k) => {
      const i0 = Math.floor(p[0]), j0 = Math.floor(p[1]);
      for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const q of grid.get(key(i, j)) ?? []) {
        if (q <= k) continue;
        const o = pts[q], dx = (o[0] - p[0]) / WX, dz = (o[1] - p[1]) / WZ, d = Math.hypot(dx, dz);
        if (d >= 1 || d < 1e-9) continue;
        const push = (1 - d) * 0.5;
        p[0] -= (dx / d) * push * WX; p[1] -= (dz / d) * push * WZ; o[0] += (dx / d) * push * WX; o[1] += (dz / d) * push * WZ;
      }
    });
    for (const p of pts) { p[0] = Math.max(-halfW + 0.25, Math.min(halfW - 0.25, p[0])); p[1] = Math.max(zFrom + 0.2, Math.min(zTo - 0.2, p[1])); }
  }
  const clear = opts.clear ?? [];
  const kept = pts.filter(([x, z]) => !clear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r));
  // each figure's build and manner; how hard it goes: the front rows most, and patches of keener people
  const STAGE_Z = -4;
  const keen = vnoise(seed + 101);
  const figures: Figure[] = kept.map(([x, z]) => {
    const front = 1 - Math.min(1, Math.max(0, (z - zFrom) / depth));
    const sy = Math.max(0.91, Math.min(1.15, 1.03 + 0.045 * gauss()));   // 1.51 to 1.91 m, 1.71 on average
    const sx = Math.max(0.88, Math.min(1.16, 1.0 + 0.06 * gauss() + (sy - 1.03) * 0.6));
    const sz = sx * (0.92 + 0.18 * rand());
    const clothesPick = rand();
    return {
      x, z, sx, sy, sz,
      // facing the stage's middle, give or take
      yaw: Math.atan2(x, z - STAGE_Z) + (rand() - 0.5) * 0.6,
      leanX: (rand() - 0.5) * 0.08, leanZ: (rand() - 0.35) * 0.09,
      lag: MOVES.lag[0] + MOVES.lag[1] * rand(),
      zeal: Math.min(1, Math.max(0, 0.15 + 0.55 * rand() + 0.35 * front ** 1.5 + 0.3 * (keen(x / 3, z / 3) - 0.5))),
      hop: 0,
      // mostly dark clothes, some mid, a few light (a white shirt catches a wash); hair dark, now and then fair
      clothes: clothesPick < 0.7 ? 0.05 + 0.05 * rand() : clothesPick < 0.92 ? 0.12 + 0.08 * rand() : 0.25 + 0.12 * rand(),
      hair: rand() < 0.85 ? 0.05 + 0.06 * rand() : 0.16 + 0.1 * rand(),
      swaySeed: rand(),
      armR: 0, armL: 0, pump: 0, armSeed: 0, rank: 1, skin: 0, look: null,
    };
  });
  for (const f of figures) f.hop = MOVES.hop[0] + MOVES.hop[1] * f.zeal * (0.5 + 0.5 * rand());
  figures.sort((a, b) => b.z - a.z || a.x - b.x);
  // the arms from a stream of their own, so the crowd without them is the crowd the owner judged (2026-11-11): RAISERS
  // of the room raise an arm (three in ten until the crowd's energy, 2026-12-06); of them 35 % both hands up, the rest
  // a fist on the beat (the right, the left, or both); bare arms for most, a little lighter than the clothes, sleeves
  // for the rest
  if (opts.arms !== false) giveArms(figures, seed);
  return indexFigures(figures, halfW, zFrom, zTo, floorY);
}

/** A crowd's arms from `seed`'s own stream (placeFigures): RAISERS of them raise an arm, each its kind, its quickness,
 *  its skin; the raisers queued for hands up (Figure.rank). */
function giveArms(figures: Figure[], seed: number): void {
  const ar = rng(seed * 7919 + 13);
  for (const f of figures) {
    const raiser = ar() < RAISERS, kind = ar();
    f.armSeed = ar();
    f.skin = ar() < 0.6 ? 0.09 + 0.08 * ar() : f.clothes;
    if (!raiser) continue;
    if (kind < 0.35) { f.armR = 1; f.armL = 1; }
    else if (kind < 0.75) { f.armR = 1; f.pump = 1; }
    else if (kind < 0.87) { f.armL = 1; f.pump = 1; }
    else { f.armR = 1; f.armL = 1; f.pump = 1; }
  }
  // the queue for hands up: the raisers by their keenness and their quickness, a share of hands then that share of them
  const raisers = figures.filter((f) => f.armR || f.armL).sort((a, b) => queueOf(a) - queueOf(b));
  raisers.forEach((f, i) => { f.rank = (i + 0.5) / raisers.length; });
}

/** The club's balcony as its crowd stands on it (hall.ts CLUB.balcony, laid out round the scene's hall by
 *  scene-loader.ts): its deck's top `y` over the floor; each side `side` m deep from the wall at |x| = `halfW`, from
 *  its stage end at `z0` to the back wall at `zTo`; the back `back` m deep across; its front `front` m thick (a
 *  side's face to the room at |x| = halfW - side, the back's at z = zTo - back, the stage end's at z = z0). */
export interface BalconyArea { y: number; halfW: number; z0: number; zTo: number; side: number; back: number; front: number; /** the stairs' opening at each side's stage end (`off` m from the wall, `wide`): its landing kept clear */ stair?: { off: number; wide: number } }
/** The balcony's crowd (the owner, 2026-12-07, asked how full: "Packed" — two or three deep along the rail all the way
 *  round, thinner behind): rows along the front, each `off` m in from the front's inside, a figure every `step` m
 *  give or take, `fill` of the places taken; behind them a looser scatter from `behind.from` m to `wall` m off the
 *  wall, every `behind.step` m, `behind.fill` taken; each figure jittered `jitter` m and pushed off its neighbours as
 *  the floor's are. Keener at the rail (`zeal`). Its own seed's stream: the floor's crowd is as it was. */
export const BALCONY = {
  rows: [{ off: 0.3, step: 0.58, fill: 1 }, { off: 0.82, step: 0.62, fill: 0.92 }, { off: 1.34, step: 0.66, fill: 0.55 }],
  behind: { from: 1.9, step: 1.1, fill: 0.32 }, wall: 0.35, end: 0.35, jitter: 0.1, zeal: [0.1, 0.55, 0.25] as const,
} as const;

/** Place the balcony's crowd (BALCONY) over `area`, facing the stage, clear of any camera that stands on it. */
export function placeBalcony(area: BalconyArea, opts: { seed?: number; clear?: ClearZone[]; arms?: boolean } = {}): CrowdFigures {
  const seed = (opts.seed ?? CROWD_SEED) * 31 + 5, rand = rng(seed), B = BALCONY, { halfW, z0, zTo, side, back, front } = area;
  const pts: [number, number, number][] = [];   // x, z, how near the rail (1 the first row, 0 the back)
  const along = (from: number, to: number, step: number, fill: number, at: (u: number) => [number, number], rail: number) => {
    for (let u = from + rand() * step * 0.5; u < to; u += step * (0.85 + 0.3 * rand())) {
      if (rand() > fill) continue;
      const [x, z] = at(u);
      pts.push([x + (rand() - 0.5) * 2 * B.jitter, z + (rand() - 0.5) * 2 * B.jitter, rail]);
    }
  };
  const inner = halfW - side + front;   // a side's deck from the front's inside to the wall
  B.rows.forEach((r, i) => {
    const rail = 1 - i / B.rows.length;
    // each side, along the hall from the stage end to the back wall
    for (const s of [-1, 1]) along(z0 + front + B.end, zTo - B.end, r.step, r.fill, (z) => [s * (inner + r.off), z], rail);
    // the back, across between the sides' fronts
    along(-(halfW - side) + B.end, halfW - side - B.end, r.step, r.fill, (x) => [x, zTo - back + front + r.off], rail);
  });
  for (let off = B.behind.from; off <= side - front - B.wall; off += B.behind.step)
    for (const s of [-1, 1]) along(z0 + front + B.end, zTo - B.end, B.behind.step, B.behind.fill, (z) => [s * (inner + off), z], 0);
  for (let off = B.behind.from; off <= back - front - B.wall; off += B.behind.step) along(-(halfW - side) + B.end, halfW - side - B.end, B.behind.step, B.behind.fill, (x) => [x, zTo - back + front + off], 0);
  // pushed off their neighbours (as the floor's), then kept on the deck: off the front, the wall and the stage end
  const WX = 0.44, WZ = 0.4;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const p = pts[i], o = pts[j], dx = (o[0] - p[0]) / WX, dz = (o[1] - p[1]) / WZ, d = Math.hypot(dx, dz);
      if (d >= 1 || d < 1e-9) continue;
      const push = (1 - d) * 0.5;
      p[0] -= (dx / d) * push * WX; p[1] -= (dz / d) * push * WZ; o[0] += (dx / d) * push * WX; o[1] += (dz / d) * push * WZ;
    }
    for (const p of pts) {
      const onSide = Math.abs(p[0]) > halfW - side;
      if (onSide) { const sx = Math.sign(p[0]); p[0] = sx * Math.max(inner + 0.22, Math.min(halfW - 0.25, Math.abs(p[0]))); p[1] = Math.max(z0 + front + 0.22, Math.min(zTo - 0.25, p[1])); }
      else { p[1] = Math.max(zTo - back + front + 0.22, Math.min(zTo - 0.25, p[1])); p[0] = Math.max(-(halfW - side) + 0.22, Math.min(halfW - side - 0.22, p[0])); }
    }
  }
  const clear = [...(opts.clear ?? [])];
  if (area.stair) for (const s of [-1, 1]) clear.push({ x: s * (halfW - area.stair.off - area.stair.wide / 2), z: z0 + front + 0.45, r: area.stair.wide * 0.75 });
  const kept = pts.filter(([x, z]) => !clear.some((c) => inClear(c, x, z)));
  const STAGE_Z = -4;
  const gauss = () => { let u = 0; for (let k = 0; k < 4; k++) u += rand(); return (u - 2) / Math.sqrt(4 / 12); };
  const figures: Figure[] = kept.map(([x, z, rail]) => {
    const sy = Math.max(0.91, Math.min(1.15, 1.03 + 0.045 * gauss()));
    const sx = Math.max(0.88, Math.min(1.16, 1.0 + 0.06 * gauss() + (sy - 1.03) * 0.6));
    const sz = sx * (0.92 + 0.18 * rand());
    const clothesPick = rand();
    return {
      x, z, sx, sy, sz,
      yaw: Math.atan2(x, z - STAGE_Z) + (rand() - 0.5) * 0.6,
      leanX: (rand() - 0.5) * 0.08, leanZ: (rand() - 0.35) * 0.09,
      lag: MOVES.lag[0] + MOVES.lag[1] * rand(),
      zeal: Math.min(1, Math.max(0, B.zeal[0] + B.zeal[1] * rand() + B.zeal[2] * rail)),
      hop: 0,
      clothes: clothesPick < 0.7 ? 0.05 + 0.05 * rand() : clothesPick < 0.92 ? 0.12 + 0.08 * rand() : 0.25 + 0.12 * rand(),
      hair: rand() < 0.85 ? 0.05 + 0.06 * rand() : 0.16 + 0.1 * rand(),
      swaySeed: rand(),
      armR: 0, armL: 0, pump: 0, armSeed: 0, rank: 1, skin: 0, look: null,
    };
  });
  for (const f of figures) f.hop = MOVES.hop[0] + MOVES.hop[1] * f.zeal * (0.5 + 0.5 * rand());
  figures.sort((a, b) => b.z - a.z || a.x - b.x);
  if (opts.arms !== false) giveArms(figures, seed);
  return indexFigures(figures, halfW, z0, zTo, area.y);
}

/** A figure's frame: the unit figure scaled, turned to its yaw, leant about its feet and stood at (x, floor, z). */
export function figureMatrix(f: Figure, floorY: number, out = new Matrix4()): Matrix4 {
  // leanZ > 0 tips the head toward the stage (-z), leanX > 0 toward +x
  const q = new Quaternion().setFromEuler(new Euler(-f.leanZ, 0, -f.leanX, "XYZ"));
  const yaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), f.yaw);
  q.multiply(yaw);
  return out.compose(new Vector3(f.x, floorY, f.z), q, new Vector3(f.sx, f.sy, f.sz));
}

/** The order to draw the figures in from a camera at `cam` (its x and z are read): the nearest first, so a figure is
 *  drawn before the ones it hides and those are rejected by depth before they are shaded. `out` is written and
 *  returned (a new list without one). No camera: the figures' own order, front to back from the house.
 *  The figures' own order was every camera's until 2026-11-20. From the house it is nearly this one; from the stage
 *  it is the reverse, every figure painted over the ones behind it: of the 8.0 ms the picture took from the camera
 *  that looks back at the house (Sk8er Boi's bars 52 to 55, 1440p), 4.8 were that. */
export function nearestFirst(figures: readonly { x: number; z: number }[], cam: readonly number[] | null, out?: Uint32Array): Uint32Array {
  const n = figures.length, order = out && out.length === n ? out : new Uint32Array(n);
  if (!cam) { for (let k = 0; k < n; k++) order[k] = k; return order; }
  // (each figure's distance, to a quarter of a metre squared, and its own number after it in one sortable number)
  const keys = new Float64Array(n), base = 2 ** Math.ceil(Math.log2(Math.max(2, n)));
  for (let k = 0; k < n; k++) { const dx = figures[k].x - cam[0], dz = figures[k].z - cam[2]; keys[k] = Math.floor((dx * dx + dz * dz) * 4) * base + k; }
  keys.sort();
  for (let i = 0; i < n; i++) order[i] = keys[i] % base;
  return order;
}

/** The beams' index over a list of figures: inverse frames, bounds and the bucket grid. */
export function indexFigures(figures: Figure[], halfW: number, zFrom: number, zTo: number, floorY: number, cell = 1.0): CrowdFigures {
  const n = figures.length;
  const inv = new Float64Array(n * 12), radius = new Float64Array(n), top = new Float64Array(n), cx = new Float64Array(n), cz = new Float64Array(n), bodyRadius = new Float64Array(n);
  let raisers = 0;
  const m = new Matrix4(), mi = new Matrix4(), head = new Vector3();
  let maxTop = 0, maxRadius = 0, shoulder = 0;
  figures.forEach((f, k) => {
    figureMatrix(f, floorY, m);
    mi.copy(m).invert();
    const e = mi.elements;   // column major
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) inv[k * 12 + r * 4 + c] = e[c * 4 + r];
    const h = FIGURE_TOP * f.sy;
    // in plan: a circle half way between the feet and the leant head, as wide as the widest part plus half the lean,
    // the sway at the top of the head and a centimetre; up to the head over its highest jump
    head.set(0, FIGURE_TOP, 0).applyMatrix4(m);
    const lx = head.x - f.x, lz = head.z - f.z;
    cx[k] = f.x + lx / 2; cz[k] = f.z + lz / 2;
    bodyRadius[k] = radius[k] = FIGURE.r1 * Math.max(f.sx, f.sz) + Math.hypot(lx, lz) / 2 + h * MOVE_LEAN + 0.01;
    top[k] = h + Math.max(f.hop, MOVES.up * (MOVES.amp + MOVES.ampVar)) + 0.01;
    if (f.armR || f.armL) {
      // a raised arm reaches out (level, on its way up) as far as the joint plus its length, and up as high
      raisers++;
      const reach = ARM.jx + ARM_REACH;
      radius[k] = reach * Math.max(f.sx, f.sz) + Math.hypot(lx, lz) / 2 + (ARM.jy + ARM_REACH) * f.sy * MOVE_LEAN + 0.01;
      top[k] = Math.max(top[k], (ARM.jy + ARM_REACH) * f.sy * 1.03 + f.hop + 0.01);
    }
    maxTop = Math.max(maxTop, top[k]); maxRadius = Math.max(maxRadius, radius[k]);
    shoulder += (FIGURE.S + 0.6 * FIGURE.domeH) * f.sy;
  });
  shoulder = n ? shoulder / n : 0;
  // the buckets
  const x0 = -halfW - maxRadius, z0 = zFrom - maxRadius;
  const nx = Math.max(1, Math.ceil((2 * halfW + 2 * maxRadius) / cell)), nz = Math.max(1, Math.ceil((zTo - zFrom + 2 * maxRadius) / cell));
  const counts = new Int32Array(nx * nz + 1);
  const span = (k: number) => {
    const r = radius[k];
    return [Math.max(0, Math.floor((cx[k] - r - x0) / cell)), Math.min(nx - 1, Math.floor((cx[k] + r - x0) / cell)), Math.max(0, Math.floor((cz[k] - r - z0) / cell)), Math.min(nz - 1, Math.floor((cz[k] + r - z0) / cell))];
  };
  for (let k = 0; k < n; k++) { const [i0, i1, j0, j1] = span(k); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) counts[i * nz + j + 1]++; }
  for (let c = 1; c <= nx * nz; c++) counts[c] += counts[c - 1];
  const cellStart = counts.slice();
  const fill = counts.slice(0, nx * nz);
  const cellItems = new Int32Array(cellStart[nx * nz]);
  for (let k = 0; k < n; k++) { const [i0, i1, j0, j1] = span(k); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) cellItems[fill[i * nz + j]++] = k; }
  return {
    halfW, zFrom, zTo, floorY, figures, inv, cx, cz, radius, top, bodyRadius, raisers, maxTop, maxRadius, shoulder, cell, nx, nz, x0, z0, cellStart, cellItems, stamp: new Int32Array(n).fill(-1), ray: 0,
    moveDy: new Float64Array(n), moveCos: new Float64Array(n), moveSin: new Float64Array(n), moveUp: new Float64Array(n), moveEpoch: new Int32Array(n).fill(-1), epoch: 0, motionKey: new Float64Array(Object.keys(stillMotion()).length).fill(NaN),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The beams' stop on the figures.

const MOVE = { dy: 0, sway: 0 };
const EPS = 1e-7;
/** Every number of a motion (a new one since the last ray: each figure's motion is worked out again). */
const MOTION_KEYS = Object.keys(stillMotion()) as (keyof CrowdMotion)[];

/** The first t in (0, tMax) where the ray o + d t meets a figure (as drawn this frame, moved by `motion`), or
 *  Infinity; on a hit the surface normal goes to `nrm`. The ray is clipped to the crowd's box, walks the bucket
 *  grid cell by cell (a 2D DDA in x, z), and each figure reaching into a cell is tested once: the ray is taken into
 *  the figure's own unit frame (its motion undone, then its inverse frame), where the body is a circular cone after
 *  squeezing z by K and the shoulders and the head are spheres after scaling, and the nearest entering hit wins. */
export function figuresHit(c: CrowdFigures, motion: CrowdMotion, o: Vector3, d: Vector3, tMax: number, nrm: Vector3): number {
  // the box: the footprint with the figures' reach, from just under the floor (a bob dips the feet) to the highest head
  let t0 = 0, t1 = tMax;
  const slab = (oc: number, dc: number, lo: number, hi: number) => {
    if (Math.abs(dc) < 1e-12) { if (oc < lo || oc > hi) t0 = Infinity; return; }
    let a = (lo - oc) / dc, b = (hi - oc) / dc;
    if (a > b) { const s = a; a = b; b = s; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
  };
  slab(o.x, d.x, c.x0, c.x0 + c.nx * c.cell);
  slab(o.y, d.y, c.floorY - MOVE_DOWN - 0.01, c.floorY + c.maxTop);
  slab(o.z, d.z, c.z0, c.z0 + c.nz * c.cell);
  if (!(t0 <= t1) || t0 >= tMax) return Infinity;
  const ray = ++c.ray;
  // a new motion since the last ray: every figure's motion is worked out again the first time a ray meets it
  const key = c.motionKey;
  let changed = false;
  for (let i = 0; i < MOTION_KEYS.length; i++) if (key[i] !== motion[MOTION_KEYS[i]]) { key[i] = motion[MOTION_KEYS[i]]; changed = true; }
  if (changed) {
    c.epoch++;
  }
  let best = Infinity, bestK = -1, bestPart = -1;
  const bestN = HIT_N;
  // the DDA over the cells the segment [t0, t1] crosses
  const gx0 = (o.x - c.x0) / c.cell, gz0 = (o.z - c.z0) / c.cell, dgx = d.x / c.cell, dgz = d.z / c.cell;
  const tIn = t0 + Math.min(1e-6, (t1 - t0) / 2);
  let i = Math.max(0, Math.min(c.nx - 1, Math.floor(gx0 + dgx * tIn))), j = Math.max(0, Math.min(c.nz - 1, Math.floor(gz0 + dgz * tIn)));
  const stepI = dgx > 0 ? 1 : -1, stepJ = dgz > 0 ? 1 : -1;
  const nextT = (g0: number, dg: number, cl: number, step: number) => (Math.abs(dg) < 1e-12 ? Infinity : ((step > 0 ? cl + 1 : cl) - g0) / dg);
  for (let guard = 0; guard < 4 * (c.nx + c.nz) + 8; guard++) {
    const tExit = Math.min(t1, nextT(gx0, dgx, i, stepI), nextT(gz0, dgz, j, stepJ));
    const cl = i * c.nz + j;
    for (let q = c.cellStart[cl]; q < c.cellStart[cl + 1]; q++) {
      const k = c.cellItems[q];
      if (c.stamp[k] === ray) continue;
      c.stamp[k] = ray;
      // in plan, the ray's closest approach to the centre of the figure's bounding circle
      const px = o.x - c.cx[k], pz = o.z - c.cz[k], dd = d.x * d.x + d.z * d.z;
      const tc = dd > 1e-12 ? -(px * d.x + pz * d.z) / dd : 0;
      moved(c, k, motion);
      const ax = px + d.x * tc, az = pz + d.z * tc, R = c.moveUp[k] > ARM_ON ? c.radius[k] : c.bodyRadius[k];
      if (ax * ax + az * az > R * R) continue;
      const t = figureHit(c, k, motion, o, d, Math.min(best, tMax), HIT_TMP);
      if (t < best) { best = t; bestK = k; bestPart = HIT_TMP.part; bestN.copy(HIT_TMP.n); }
    }
    if (best <= tExit || tExit >= t1) break;
    const tI = nextT(gx0, dgx, i, stepI), tJ = nextT(gz0, dgz, j, stepJ);
    if (tI <= tJ) i += stepI; else j += stepJ;
    if (i < 0 || i >= c.nx || j < 0 || j >= c.nz) break;
  }
  if (bestK < 0) return Infinity;
  nrm.copy(bestN);
  LAST_HIT.figure = bestK; LAST_HIT.part = bestPart;
  return best;
}
const HIT_N = new Vector3();
const HIT_TMP = { n: new Vector3(), part: -1 };
/** The figure and the part the last figuresHit landed on (for the tests and the overlay). */
export const LAST_HIT = { figure: -1, part: -1 };

/** Figure k's motion for this epoch's motion, worked out once: its lift, its sway's cosine and sine, its arms' raise. */
function moved(c: CrowdFigures, k: number, motion: CrowdMotion): void {
  if (c.moveEpoch[k] === c.epoch) return;
  const f = c.figures[k];
  figureMotion(f, motion, MOVE);
  c.moveDy[k] = MOVE.dy; c.moveCos[k] = Math.cos(MOVE.sway); c.moveSin[k] = Math.sin(MOVE.sway);
  c.moveUp[k] = f.armR || f.armL ? armRaise(f, motion) : 0;
  c.moveEpoch[k] = c.epoch;
}
/** One figure against a ray: the nearest entering hit before tMax on its body, shoulders or head, or Infinity. */
export function figureHit(c: CrowdFigures, k: number, motion: CrowdMotion, o: Vector3, d: Vector3, tMax: number, out: { n: Vector3; part: number }): number {
  const f = c.figures[k];
  moved(c, k, motion);
  const mdy = c.moveDy[k], c2 = c.moveCos[k], s2 = c.moveSin[k];
  // undo the motion: the lift, then the sway about the feet (a rotation in x, y by minus the sway)
  const cs = c2, sn = -s2;
  const rx = o.x - f.x, ry = o.y - mdy - c.floorY;
  const ox = f.x + rx * cs - ry * sn, oy = c.floorY + rx * sn + ry * cs, oz = o.z;
  const dx = d.x * cs - d.y * sn, dy = d.x * sn + d.y * cs, dz = d.z;
  // into the unit frame
  const M = c.inv, b = k * 12;
  const ux = M[b] * ox + M[b + 1] * oy + M[b + 2] * oz + M[b + 3];
  const uy = M[b + 4] * ox + M[b + 5] * oy + M[b + 6] * oz + M[b + 7];
  const uz = M[b + 8] * ox + M[b + 9] * oy + M[b + 10] * oz + M[b + 11];
  const vx = M[b] * dx + M[b + 1] * dy + M[b + 2] * dz;
  const vy = M[b + 4] * dx + M[b + 5] * dy + M[b + 6] * dz;
  const vz = M[b + 8] * dx + M[b + 9] * dy + M[b + 10] * dz;
  const { S, r0, r1, K, domeH, head } = FIGURE;
  let best = tMax, part = -1, gx = 0, gy = 0, gz = 0;
  // the body: x^2 + (z/K)^2 = (r0 + g y)^2 for 0 <= y <= S, entering hits only
  {
    const g = (r1 - r0) / S, wz = uz / K, ez = vz / K;
    const rho = r0 + g * uy, sig = g * vy;
    const A = vx * vx + ez * ez - sig * sig, B = 2 * (ux * vx + wz * ez - rho * sig), C = ux * ux + wz * wz - rho * rho;
    for (const t of roots(A, B, C)) {
      if (t <= EPS || t >= best) continue;
      const y = uy + vy * t;
      if (y < 0 || y > S) continue;
      const x = ux + vx * t, z = uz + vz * t, r = r0 + g * y;
      const nx = x, ny = -r * g, nz = z / (K * K);
      if (nx * vx + ny * vy + nz * vz >= 0) continue;   // leaving, not entering
      best = t; part = PART.body; gx = nx; gy = ny; gz = nz;
      break;
    }
  }
  // the shoulders: the upper half of the ellipsoid (r1, domeH, K r1) on the shoulder line
  {
    const ex = r1, ey = domeH, ez = K * r1;
    const t = sphereEntry(ux / ex, (uy - S) / ey, uz / ez, vx / ex, vy / ey, vz / ez);
    if (t > EPS && t < best && uy + vy * t >= S) {
      best = t; part = PART.shoulders;
      gx = (ux + vx * t) / (ex * ex); gy = (uy + vy * t - S) / (ey * ey); gz = (uz + vz * t) / (ez * ez);
    }
  }
  // the head
  {
    const t = sphereEntry(ux / head.rx, (uy - head.y) / head.ry, (uz - head.z) / head.rz, vx / head.rx, vy / head.ry, vz / head.rz);
    if (t > EPS && t < best) {
      best = t; part = PART.head;
      gx = (ux + vx * t) / (head.rx * head.rx); gy = (uy + vy * t - head.y) / (head.ry * head.ry); gz = (uz + vz * t - head.z) / (head.rz * head.rz);
    }
  }
  // the arms, while they are up: the upper arm's and the forearm's capsules and the fist's sphere, posed as the shader
  // poses them
  if (f.armR || f.armL) for (const side of [1, -1] as const) {
    if (!armPose(f, motion, side, POSE)) continue;
    armJoints(side, POSE, ARM_J, ARM_E, ARM_W, ARM_F);
    const len = Math.hypot(vx, vy, vz), wx = vx / len, wy = vy / len, wz = vz / len;
    const pieces: [number, Vector3, Vector3, number][] = [[capsuleEntry(ux, uy, uz, wx, wy, wz, ARM_J, ARM_E, ARM.upperR) / len, ARM_J, ARM_E, ARM.upperR], [capsuleEntry(ux, uy, uz, wx, wy, wz, ARM_E, ARM_W, ARM.foreR) / len, ARM_E, ARM_W, ARM.foreR]];
    const fr = ARM.fistR;
    pieces.push([sphereEntry((ux - ARM_F.x) / fr, (uy - ARM_F.y) / fr, (uz - ARM_F.z) / fr, vx / fr, vy / fr, vz / fr), ARM_F, ARM_F, fr]);
    for (const [t, a, b] of pieces) {
      if (!(t > EPS && t < best)) continue;
      best = t; part = side > 0 ? PART.armRight : PART.armLeft;
      // the normal: from the piece's axis (or the fist's centre) out through the hit
      const hx = ux + vx * t, hy = uy + vy * t, hz = uz + vz * t;
      const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, bb = bx * bx + by * by + bz * bz;
      const w = bb > 0 ? Math.max(0, Math.min(1, ((hx - a.x) * bx + (hy - a.y) * by + (hz - a.z) * bz) / bb)) : 0;
      gx = hx - (a.x + bx * w); gy = hy - (a.y + by * w); gz = hz - (a.z + bz * w);
    }
  }
  if (part < 0) return Infinity;
  // the normal back in the world: the inverse frame's transpose, then the sway
  const wx = M[b] * gx + M[b + 4] * gy + M[b + 8] * gz, wy = M[b + 1] * gx + M[b + 5] * gy + M[b + 9] * gz, wz = M[b + 2] * gx + M[b + 6] * gy + M[b + 10] * gz;
  out.n.set(wx * c2 - wy * s2, wx * s2 + wy * c2, wz).normalize();
  out.part = part;
  return best;
}

/** The entering t of a ray (o + v t) into the unit sphere, or -1. */
function sphereEntry(ox: number, oy: number, oz: number, vx: number, vy: number, vz: number): number {
  const A = vx * vx + vy * vy + vz * vz, B = 2 * (ox * vx + oy * vy + oz * vz), C = ox * ox + oy * oy + oz * oz - 1;
  const disc = B * B - 4 * A * C;
  if (disc < 0 || A < 1e-18) return -1;
  return (-B - Math.sqrt(disc)) / (2 * A);
}
/** Whether a figure's arms are up at all under this motion (the beams' stop widens its circle for them). */
export function armsUp(f: Figure, m: CrowdMotion): boolean {
  return (f.armR > 0 || f.armL > 0) && armRaise(f, m) > ARM_ON;
}
/** The arms going up and coming down (2026-12-06: a share of hands held at a level left a part of the room with its arms
 *  half up, out to the side, for a whole chorus): a raiser's arms are up or down, never held between; a call (a new
 *  share of hands, a clap) ripples through the room, each arm starting `stagger` s times its armSeed after it and
 *  taking `up` s to go up, `down` to come down. */
export const RAISE = { up: 0.45, down: 0.35, stagger: 0.7 } as const;
/** A raiser's place in the queue for hands up (Figure.rank): a share of hands puts up every raiser at or under it. */
export const handRank = (f: Pick<Figure, "rank">) => f.rank;
/** The phones coming up and going down the way a room does (the owner, 2026-12-07, of the first: "they all come up
 *  really fast, relative to how long it would actually take a group in a concert to get there"; they came up as hands
 *  do, all within a second of the chorus): each holder starts its own while after the call, `spread` s times its
 *  phoneDelay (a few at once, half of them by about four seconds, the last by `spread`), `downSpread` going down; its
 *  arm takes `up` s to go up and `down` to come down. A light that is up stays up through a call for more. */
export const PHONE_RISE = { up: 1.1, down: 0.8, spread: 10, downSpread: 5, curve: 1.2 } as const;
/** A raiser's own while before its phone comes up or goes down, 0..1 of PHONE_RISE's spread: a hash of its seeds
 *  (none of the hands' order: the keen and the late among the holders alike), bent toward the early (`curve`). The
 *  vertex shaders (scene.ts crowdRaise) compute exactly this. */
export const phoneDelay = (f: Pick<Figure, "armSeed" | "swaySeed">) => Math.pow(fract(f.armSeed * 61.7 + f.swaySeed * 13.3), PHONE_RISE.curve);
/** From `from` to `to` (0 or 1) as an arm moves after a call `since` s ago: starting `wait` s after it, taking `up`
 *  s to go up and `down` to come down. */
function moving(from: number, to: number, since: number, wait: number, up: number = RAISE.up, down: number = RAISE.down): number {
  if (from === to) return to;
  const x = Math.min(1, Math.max(0, (since - wait) / (to > from ? up : down)));
  return from + (to - from) * x * x * (3 - 2 * x);
}
/** How far up a raiser's hands are (0..1) for the share asked. */
export function handsUp(f: Figure, m: CrowdMotion): number {
  return moving(m.handsFrom > 0 && f.rank <= m.handsFrom ? 1 : 0, m.handsTo > 0 && f.rank <= m.handsTo ? 1 : 0, m.handsSince, RAISE.stagger * f.armSeed);
}
/** How far into a clap a raiser with both arms is (0..1; none for one arm). */
export function clapUp(f: Figure, m: CrowdMotion): number {
  if (!(f.armR && f.armL)) return 0;
  return moving(m.clapFrom >= 0.5 ? 1 : 0, m.clapTo >= 0.5 ? 1 : 0, m.clapSince, RAISE.stagger * f.armSeed);
}
/** A raiser's place in the queue for a phone: the hands' queue from its other end (the keen put their hands up, the
 *  rest film), so a share of phones is that share of the raisers exactly. */
export const phoneRank = (f: Pick<Figure, "rank">) => 1 - f.rank;
/** The arm a raiser holds its light up in: its right, or its left where only that one goes up. */
export const phoneSide = (f: Pick<Figure, "armR">): 1 | -1 => (f.armR ? 1 : -1);
/** How far up a raiser's light is (0..1) for the share of phones asked (PHONE_RISE: over a room's while). */
export function phoneUp(f: Figure, m: CrowdMotion): number {
  if (!(f.armR || f.armL)) return 0;
  const r = phoneRank(f), from = m.phonesFrom > 0 && r <= m.phonesFrom ? 1 : 0, to = m.phonesTo > 0 && r <= m.phonesTo ? 1 : 0, P = PHONE_RISE;
  return moving(from, to, m.phonesSince, (to > from ? P.spread : P.downSpread) * phoneDelay(f), P.up, P.down);
}
/** How far up one of a raiser's arms is, 0..1 (side 1 the right, -1 the left; 0 for an arm it never raises): its
 *  hands or its clap; the arm it holds a light in goes up with the light, and its other arm comes down for it. The
 *  vertex shaders (scene.ts crowdRaise) compute exactly this. */
export function armUp(f: Figure, m: CrowdMotion, side: 1 | -1): number {
  if (!(side > 0 ? f.armR : f.armL)) return 0;
  const own = Math.max(handsUp(f, m), clapUp(f, m)), wp = phoneUp(f, m);
  return side === phoneSide(f) ? Math.max(own, wp) : own * (1 - wp);
}
/** How far up a raiser's arms are, 0..1: the higher of the two. */
export function armRaise(f: Figure, m: CrowdMotion): number {
  return Math.max(armUp(f, m, 1), armUp(f, m, -1));
}
/** Below this raise an arm is still inside the body: not drawn, not met. */
export const ARM_ON = 0.02;
const POSE = { alpha: 0, gamma: 0, beta: 0, wave: 0 };
const ARM_J = new Vector3(), ARM_E = new Vector3(), ARM_W = new Vector3(), ARM_F = new Vector3();
/** An arm's pose: `alpha` the upper arm's raise from hanging, outward (radians), `gamma` the forearm's bend on from it,
 *  the same way, `beta` the whole arm's tilt toward the stage, `wave` a turn of both arms the same way about the
 *  figure's front (radians, + toward its -x, as the body's sway). */
export interface ArmPose { alpha: number; gamma: number; beta: number; wave?: number }
/** One arm's pose now (side 1 the right, -1 the left), or false while it is down. Hands up in a V; a pumping fist on
 *  the beat as the figure drives (punched up straighter `punchAt` beats after it, back to the elbow out and the fist up
 *  between; held up like a pair of hands while it barely drives); a clap over the head on the beat for a figure with
 *  both arms; hands held up sway with the room. The vertex shader (scene.ts) computes exactly this. */
export function armPose(f: Figure, m: CrowdMotion, side: 1 | -1, out: ArmPose): boolean {
  if (!(side > 0 ? f.armR : f.armL)) return false;
  const rho = armUp(f, m, side);
  if (rho <= ARM_ON) return false;
  const d = driveOf(f, m), ph = fract((m.beat - f.lag - m.barBeat) / m.pulseP);
  const c = 0.5 + 0.5 * Math.cos(2 * Math.PI * (ph - ARM.punchAt)), punch = c * c;
  const pw = f.pump ? smooth(0.3, 0.6, d) : 0;
  let up: number = ARM.vUp + (ARM.pumpUpLow + (ARM.pumpUpHigh - ARM.pumpUpLow) * punch - ARM.vUp) * pw;
  let bend: number = ARM.vBend + (ARM.pumpBendLow + (ARM.pumpBendHigh - ARM.pumpBendLow) * punch - ARM.vBend) * pw;
  let beta: number = ARM.forwardDeg;
  const wc = clapUp(f, m);
  if (wc > 0) {
    const k1 = 0.5 + 0.5 * Math.cos(2 * Math.PI * (ph - ARM.clapAt)), k2 = k1 * k1, shut = k2 * k2 * k2;
    up += (ARM.clapOpenUp + (ARM.clapShutUp - ARM.clapOpenUp) * shut - up) * wc;
    bend += (ARM.clapOpenBend + (ARM.clapShutBend - ARM.clapOpenBend) * shut - bend) * wc;
    beta += (ARM.clapFwd - beta) * wc;
  }
  // the arm with a light in it: the light's pose, swaying with the room
  let wave = ARM.wave * (1 - pw) * (1 - wc);
  const wp = side === phoneSide(f) ? phoneUp(f, m) : 0;
  if (wp > 0) {
    const P = m.lighter > 0.5 ? HELD.lighter : HELD.phone;
    up += (P.up - up) * wp; bend += (P.bend - bend) * wp; beta += (P.fwd - beta) * wp; wave += (P.wave - wave) * wp;
  }
  const wb = smooth(MOVES.bounce[0], MOVES.bounce[1], d);
  out.alpha = rho * up * DEG; out.gamma = rho * bend * DEG; out.beta = rho * beta * DEG;
  out.wave = rho * wave * m.sway * barSway(f, m, wb);
  return true;
}
/** A direction from hanging (0, -1, 0): turned out about z by `al` (signed: + toward +x), then toward the stage (-z)
 *  about x by `be`. */
function armDir(al: number, be: number, out: Vector3): Vector3 {
  const ca = Math.cos(al), sa = Math.sin(al), cb = Math.cos(-be), sb = Math.sin(-be);
  // Rz(al) (0, -1, 0) = (sin al, -cos al, 0); then Rx(-be): (x, y cb - z sb, y sb + z cb)
  return out.set(sa, -ca * cb, -ca * sb);
}
const DIR = new Vector3();
/** The posed arm in the unit frame: its shoulder joint `j`, elbow `e`, wrist `w` and the fist's centre `fc`. */
export function armJoints(side: 1 | -1, pose: ArmPose, j: Vector3, e: Vector3, w: Vector3, fc: Vector3): void {
  const wave = pose.wave ?? 0;
  j.set(side * ARM.jx, ARM.jy, 0);
  e.copy(j).addScaledVector(armDir(side * pose.alpha + wave, pose.beta, DIR), ARM.upper);
  armDir(side * (pose.alpha + pose.gamma) + wave, pose.beta, DIR);
  w.copy(e).addScaledVector(DIR, ARM.fore);
  fc.copy(w).addScaledVector(DIR, ARM.fistAt);
}
/** Where a raiser's held light is now, in its unit frame (its motion not yet applied): the phone's centre, or the
 *  middle of the lighter's flame; and the hand's rock (`wave`, radians); false while it holds none up. The held
 *  lights' vertex shader (scene.ts held) puts them there. They stop no beam: a light the size of a hand, the fist
 *  that holds it does. */
export function heldAt(f: Figure, m: CrowdMotion, out: Vector3): { wave: number } | false {
  const side = phoneSide(f);
  if (phoneUp(f, m) <= ARM_ON || !armPose(f, m, side, POSE)) return false;
  armJoints(side, POSE, ARM_J, ARM_E, ARM_W, ARM_F);
  const w = POSE.wave, c = Math.cos(w), s = Math.sin(w);
  const a = m.lighter > 0.5 ? [0, LIGHTER.at + LIGHTER.h / 2 + 0.8 * LIGHTER.flameH + 0.002, 0] : PHONE.at;
  out.set(ARM_F.x + a[0] * c - a[1] * s, ARM_F.y + a[0] * s + a[1] * c, ARM_F.z + a[2]);
  return { wave: w };
}
/** The entering distance of a ray (o + v s, |v| = 1) into the capsule a-b of radius r, or -1. */
function capsuleEntry(ox: number, oy: number, oz: number, vx: number, vy: number, vz: number, a: Vector3, b: Vector3, r: number): number {
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z, oax = ox - a.x, oay = oy - a.y, oaz = oz - a.z;
  const baba = bax * bax + bay * bay + baz * baz, bard = bax * vx + bay * vy + baz * vz, baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = vx * oax + vy * oay + vz * oaz, oaoa = oax * oax + oay * oay + oaz * oaz;
  const A = baba - bard * bard, B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba;
  let cap: 0 | 1;
  if (A > 1e-12) {
    const h = B * B - A * C;
    if (h < 0) return -1;
    const t = (-B - Math.sqrt(h)) / A, y = baoa + t * bard;
    if (y > 0 && y < baba) return t;
    cap = y <= 0 ? 0 : 1;
  } else cap = bard > 0 ? 0 : 1;   // along the axis: in through the end it meets first
  const cx = cap === 0 ? oax : ox - b.x, cy = cap === 0 ? oay : oy - b.y, cz = cap === 0 ? oaz : oz - b.z;
  const bb = vx * cx + vy * cy + vz * cz, cc = cx * cx + cy * cy + cz * cz - r * r, h = bb * bb - cc;
  return h > 0 ? -bb - Math.sqrt(h) : -1;
}
const ROOTS: number[] = [];
/** The real roots of A t^2 + B t + C, ascending. */
function roots(A: number, B: number, C: number): number[] {
  ROOTS.length = 0;
  if (Math.abs(A) < 1e-14) { if (Math.abs(B) > 1e-14) ROOTS.push(-C / B); return ROOTS; }
  const disc = B * B - 4 * A * C;
  if (disc < 0) return ROOTS;
  const sq = Math.sqrt(disc), a = (-B - sq) / (2 * A), b = (-B + sq) / (2 * A);
  if (a <= b) ROOTS.push(a, b); else ROOTS.push(b, a);
  return ROOTS;
}

// ---------------------------------------------------------------------------------------------------------------
// The motion from the music: the beat grid, the sheet's crowd energy (or, without it, the kick lane and the loudness).

const CALL = { from: 0, to: 0, since: 0 };
/** A song's typical beat (s): the middle of its grid's beat lengths (0.5 for a grid without beats). */
export function typicalBeat(bars: readonly { beats: readonly number[]; end: number }[]): number {
  const lens: number[] = [];
  for (const b of bars) for (let k = 0; k < b.beats.length; k++) { const next = k + 1 < b.beats.length ? b.beats[k + 1] : b.end; if (next > b.beats[k]) lens.push(next - b.beats[k]); }
  if (!lens.length) return 0.5;
  lens.sort((a, b) => a - b);
  return lens[Math.floor(lens.length / 2)];
}
/** A call to the room over time: from each step's time, its value (the share of hands, a clap), held until the next.
 *  `at` gives the call in force at t: the value before it, its own, and how long ago it came. */
export class Calls {
  readonly steps: { t: number; v: number }[] = [];
  constructor(steps: readonly { t: number; v: number }[], readonly initial = 0) {
    let v = initial;
    for (const s of [...steps].sort((a, b) => a.t - b.t)) if (s.v !== v) { this.steps.push({ t: s.t, v: s.v }); v = s.v; }
  }
  at(t: number, out: { from: number; to: number; since: number }): { from: number; to: number; since: number } {
    const S = this.steps;
    let lo = 0, hi = S.length - 1, k = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (S[mid].t <= t) { k = mid; lo = mid + 1; } else hi = mid - 1; }
    if (k < 0) { out.from = out.to = this.initial; out.since = 100; return out; }
    out.from = k > 0 ? S[k - 1].v : this.initial; out.to = S[k].v; out.since = t - S[k].t;
    return out;
  }
}
/** What the crowd's music reads of the show: its beat grid, and the sheet's crowd energy (cues.ts crowdShowOf: the
 *  energy a track, the hands, the claps and the phones calls, `lighters` what the phones are; none for a sheet
 *  without it). */
export interface CrowdGrid { beatOf(t: number): number; timeOfBeat(b: number): number; locate(t: number): { bar: { start: number; end: number; beats: readonly number[] } | null; beat: number; beatFrac: number } }
export interface CrowdTracks { energy: { valueAt(t: number): number }; hands: Calls; clap: Calls; phones?: Calls; lighters?: boolean }
/** A sheet without the crowd's energy (a hand-written show, `audience=0`): where the kick is steady, `steady` and up to
 *  `steady + loud` at the song's loudest for itself (the old lift); elsewhere `rest`. */
export const FALLBACK = { rest: 0.12, steady: 0.45, loud: 0.5 } as const;

/** The crowd's music: the kick's hits ([time, velocity], sorted) and, where the sheet has no crowd energy, the drops'
 *  lift over time (0..1 per `hop` s) and the kick's steadiness. The lift is where the song is at its loudest for itself
 *  (the loudness's rank within the song, so a loud master and a quiet one read alike) while the kick is steady: from
 *  the 80th percentile up to full at the 95th, and only with at least four kicks in the last two seconds; it rises over
 *  half a second and falls over a second. `opts.grid` the beat grid the moves keep to (none: 120 bpm from 0),
 *  `opts.crowd` the sheet's energy, `opts.beat` the song's typical beat (s: a jump every other beat under
 *  MOVES.halfTime), `opts.opening` the song's first sound (the room comes up from it over a second). */
export class CrowdMusic {
  private lift: Float32Array | null = null;
  private steady: Float32Array | null = null;
  /** without the sheet's: hands up where the lift is past a half (down again under a quarter) */
  private liftHands: Calls | null = null;
  /** the song's typical beat (s) */
  readonly typical: number;
  private readonly grid: CrowdGrid | null;
  private readonly crowd: CrowdTracks | null;
  private readonly opening: number;
  constructor(readonly kick: readonly [number, number][], loudness: readonly number[] | null, readonly hop = 0.1, opts: { grid?: CrowdGrid | null; crowd?: CrowdTracks | null; beat?: number; opening?: number } = {}) {
    this.grid = opts.grid ?? null;
    this.crowd = opts.crowd ?? null;
    this.opening = opts.opening ?? -Infinity;
    this.typical = opts.beat ?? 0.5;
    // rise over 0.5 s, fall over 1 s
    const ease = (raw: Float32Array) => { const out = new Float32Array(raw.length); let v = 0; for (let i = 0; i < raw.length; i++) { v = raw[i] > v ? Math.min(raw[i], v + hop / 0.5) : Math.max(raw[i], v - hop / 1.0); out[i] = v; } return out; };
    if (kick.length) {
      const n = Math.ceil((kick[kick.length - 1][0] + 2) / hop) + 1, raw = new Float32Array(Math.max(n, loudness?.length ?? 0));
      for (let i = 0; i < raw.length; i++) raw[i] = this.hitsBetween(i * hop - 2, i * hop) >= 4 ? 1 : 0;
      this.steady = ease(raw);
    }
    if (loudness && loudness.length && kick.length) {
      const voiced = loudness.filter((v) => v > -70).slice().sort((a, b) => a - b);
      if (voiced.length > 10) {
        const p80 = voiced[Math.floor(0.8 * (voiced.length - 1))], p95 = voiced[Math.floor(0.95 * (voiced.length - 1))];
        const raw = new Float32Array(loudness.length);
        for (let i = 0; i < loudness.length; i++) raw[i] = (this.hitsBetween(i * hop - 2, i * hop) >= 4 ? 1 : 0) * Math.min(1, Math.max(0, (loudness[i] - p80) / Math.max(0.3, p95 - p80)));
        this.lift = ease(raw);
        const steps: { t: number; v: number }[] = [];
        let on = false;
        this.lift.forEach((v, i) => { if (!on && v > 0.5) { on = true; steps.push({ t: i * hop, v: 1 }); } else if (on && v < 0.25) { on = false; steps.push({ t: i * hop, v: 0 }); } });
        this.liftHands = new Calls(steps);
      }
    }
  }
  /** the index of the last hit at or before t, or -1 */
  private lastHit(t: number): number {
    const k = this.kick;
    let lo = 0, hi = k.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (k[mid][0] <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans;
  }
  hitsBetween(a: number, b: number): number { return Math.max(0, this.lastHit(b) - this.lastHit(a)); }
  private sample(L: Float32Array | null, t: number): number {
    if (!L || !L.length) return 0;
    const x = t / this.hop, i = Math.floor(x);
    if (i < 0) return L[0];
    if (i >= L.length - 1) return L[L.length - 1];
    return L[i] + (L[i + 1] - L[i]) * (x - i);
  }
  /** the drops' lift at t (0 where the map has no loudness or no kick) */
  liftAt(t: number): number { return this.sample(this.lift, t); }
  /** the room's energy at t without the sheet's: a sway where the kick is not steady, a bounce where it is, jumps
   *  where the song is at its loudest */
  fallbackAt(t: number): number { return FALLBACK.rest + (FALLBACK.steady - FALLBACK.rest) * this.sample(this.steady, t) + FALLBACK.loud * this.liftAt(t); }
  /** Fill `m` for song time t (the bob and sway gains are left as they are). */
  motionAt(t: number, m: CrowdMotion): CrowdMotion {
    m.t = t;
    const b = this.grid ? this.grid.beatOf(t) : t / 0.5, at = this.grid?.locate(t);
    m.beat = b;
    if (at?.bar) {
      const n = Math.max(1, at.bar.beats.length);
      m.barBeat = b - (at.beat - 1 + at.beatFrac); m.barN = n; m.bl = Math.min(1.5, Math.max(0.05, (at.bar.end - at.bar.start) / n));
    } else { m.barBeat = 4 * Math.floor(b / 4); m.barN = 4; m.bl = this.grid ? Math.min(1.5, Math.max(0.05, this.grid.timeOfBeat(Math.floor(b) + 1) - this.grid.timeOfBeat(Math.floor(b)))) : 0.5; }
    const p = pulsesOf(m.bl, m.barN, this.typical);
    m.pulseP = p.pulse; m.jumpP = p.jump;
    // the room comes up from the song's first sound
    const x = Math.min(1, Math.max(0, t - this.opening)), up = x * x * (3 - 2 * x);
    m.energy = (this.crowd ? this.crowd.energy.valueAt(t) : Math.min(1, this.fallbackAt(t))) * up;
    const hands = this.crowd?.hands ?? this.liftHands, clap = this.crowd?.clap ?? null;
    if (hands && t >= this.opening) { hands.at(t, CALL); m.handsFrom = CALL.from; m.handsTo = CALL.to; m.handsSince = CALL.since; } else { m.handsFrom = m.handsTo = 0; m.handsSince = 100; }
    if (clap && t >= this.opening) { clap.at(t, CALL); m.clapFrom = CALL.from; m.clapTo = CALL.to; m.clapSince = CALL.since; } else { m.clapFrom = m.clapTo = 0; m.clapSince = 100; }
    const phones = this.crowd?.phones ?? null;
    if (phones && t >= this.opening) { phones.at(t, CALL); m.phonesFrom = CALL.from; m.phonesTo = CALL.to; m.phonesSince = CALL.since; } else { m.phonesFrom = m.phonesTo = 0; m.phonesSince = 100; }
    m.lighter = this.crowd?.lighters ? 1 : 0;
    return m;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Geometry checks (the tests): a world point against a figure as drawn this frame.

/** The point p in figure k's unit frame, its motion undone (writes `out`). */
export function toFigureFrame(c: CrowdFigures, k: number, motion: CrowdMotion, p: Vector3, out: Vector3): Vector3 {
  const f = c.figures[k];
  figureMotion(f, motion, MOVE);
  const cs = Math.cos(-MOVE.sway), sn = Math.sin(-MOVE.sway);
  const rx = p.x - f.x, ry = p.y - MOVE.dy - c.floorY;
  const ox = f.x + rx * cs - ry * sn, oy = c.floorY + rx * sn + ry * cs, oz = p.z;
  const M = c.inv, b = k * 12;
  return out.set(M[b] * ox + M[b + 1] * oy + M[b + 2] * oz + M[b + 3], M[b + 4] * ox + M[b + 5] * oy + M[b + 6] * oz + M[b + 7], M[b + 8] * ox + M[b + 9] * oy + M[b + 10] * oz + M[b + 11]);
}
const UP = new Vector3();
/** Whether p is inside figure k as drawn (its body, its shoulders' dome or its head). */
export function insideFigure(c: CrowdFigures, k: number, motion: CrowdMotion, p: Vector3): boolean {
  const u = toFigureFrame(c, k, motion, p, UP);
  const { S, r0, r1, K, domeH, head } = FIGURE;
  for (const side of [1, -1] as const) if (armPose(c.figures[k], motion, side, POSE)) {
    armJoints(side, POSE, ARM_J, ARM_E, ARM_W, ARM_F);
    if (segmentDistance(u, ARM_J, ARM_E) <= ARM.upperR || segmentDistance(u, ARM_E, ARM_W) <= ARM.foreR || u.distanceTo(ARM_F) <= ARM.fistR) return true;
  }
  if (u.y >= 0 && u.y <= S) { const r = r0 + ((r1 - r0) * u.y) / S; if (u.x * u.x + (u.z / K) ** 2 <= r * r) return true; }
  if (u.y >= S && (u.x / r1) ** 2 + ((u.y - S) / domeH) ** 2 + (u.z / (K * r1)) ** 2 <= 1) return true;
  return ((u.x / head.rx) ** 2 + ((u.y - head.y) / head.ry) ** 2 + ((u.z - head.z) / head.rz) ** 2) <= 1;
}
/** Which part's surface p lies on, to within `tol` (in the unit frame, about metres), or -1. */
export function onFigure(c: CrowdFigures, k: number, motion: CrowdMotion, p: Vector3, tol = 1e-6): number {
  const u = toFigureFrame(c, k, motion, p, UP);
  const { S, r0, r1, K, domeH, head } = FIGURE;
  if (u.y >= -tol && u.y <= S + tol) { const r = r0 + ((r1 - r0) * u.y) / S; if (Math.abs(Math.hypot(u.x, u.z / K) - r) < tol) return PART.body; }
  const ell = (x: number, y: number, z: number, a: number, b: number, cc: number) => Math.abs(Math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / cc) ** 2) - 1) * Math.min(a, b, cc);
  if (u.y >= S - tol && ell(u.x, u.y - S, u.z, r1, domeH, K * r1) < tol) return PART.shoulders;
  if (ell(u.x, u.y - head.y, u.z - head.z, head.rx, head.ry, head.rz) < tol) return PART.head;
  for (const side of [1, -1] as const) if (armPose(c.figures[k], motion, side, POSE)) {
    armJoints(side, POSE, ARM_J, ARM_E, ARM_W, ARM_F);
    const du = segmentDistance(u, ARM_J, ARM_E) - ARM.upperR, df = segmentDistance(u, ARM_E, ARM_W) - ARM.foreR, dh = u.distanceTo(ARM_F) - ARM.fistR;
    // on the surface of the arm's union: on one piece and inside none
    if ((Math.abs(du) < tol || Math.abs(df) < tol || Math.abs(dh) < tol) && du > -tol && df > -tol && dh > -tol) return side > 0 ? PART.armRight : PART.armLeft;
  }
  return -1;
}

/** The distance from p to the segment a-b. */
export function segmentDistance(p: Vector3, a: Vector3, b: Vector3): number {
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z;
  const bb = bx * bx + by * by + bz * bz;
  const w = bb > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * bx + (p.y - a.y) * by + (p.z - a.z) * bz) / bb)) : 0;
  return Math.hypot(p.x - a.x - bx * w, p.y - a.y - by * w, p.z - a.z - bz * w);
}
