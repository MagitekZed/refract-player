// The wardrobe's shapes (src/wardrobe.ts chooses; the owner, 2026-11-20: "lets add more, we can be creative and can
// layer thing potentially"). Every garment is built the way the rebuilt player's T-shirt and jeans are
// (src/figure-detail.ts): rings swept into tubes on the body's own bones, so it bends as the body under it does. A
// layer is the body's own rings grown by the cloth's thickness and what lies under it, bound by the body's own
// weights (not by its own, wider rings: two layers that weighed a shoulder differently slid over each other as an
// arm rose). What stands on the head is the head's own surface (src/head-detail.ts headShape) stood off it by the
// hair's thickness.
//
//   the top        long sleeves from the T-shirt's own (pushed up to the elbow or to the wrist); a sleeveless one: its
//                  shoulders cut in, the skin's own shoulders and upper arms under it; a buttoned shirt: a collar and
//                  long sleeves; a hoodie: a looser body over the hips, a hood lying on the back, a pocket, ribbing
//   over it        a jacket, a vest, a blazer, an open shirt: open down the front in a V (a blazer's and a jacket's
//                  wide at the collar), each with a collar, to its own hem
//   the bottom     shorts to above the knee; a skirt from the belt, or a dress's from the waist in the top's cloth,
//                  each half going with its own thigh; bare legs or tights under them
//   shoes          sneakers: the boot's own shape in canvas, a rubber sole and toe
//   a hat          a beanie with its cuff, a cap with its bill (to the front or the back), a brimmed hat
//   extras         shades, a scarf and its end, wristbands, a chain and its pendant, a tie, a shirt round the waist
import { BoxGeometry, CylinderGeometry, Matrix4, SphereGeometry, Vector3, type Material } from "three";
import type { Ring, Skin, PersonMaterials, HairStyle } from "./figure-detail";
import { headShape, CUTS, HAIR, HEAD_SCALE, FEATURES } from "./head-detail";
import type { Outfit } from "./wardrobe";

type V3 = [number, number, number];
const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** The wardrobe's measures (metres). */
export const WEAR = {
  /** how far a layer stands off what is under it: a top over the T-shirt's own rings, an over layer over the top */
  thick: { long: 0, sleeveless: 0, tee: 0, shirt: 0.003, hoodie: 0.013, jacket: 0.012, vest: 0.009, blazer: 0.011, open: 0.007 },
  /** where a layer ends (the belt is at 0.96 to 0.99, the hips' widest at 0.94) */
  hem: { hoodie: 0.925, jacket: 0.945, vest: 0.985, blazer: 0.86, open: 0.9 },
  /** how straight a layer hangs from the chest to its hem (0 the body's own waist, 1 a straight line) */
  loose: { hoodie: 0.85, jacket: 0.7, vest: 0.35, blazer: 0.6, open: 0.8 },
  /** half a vest's width over the shoulders (the T-shirt's is 0.246, out over the arm) */
  shoulder: 0.2,
  /** a sleeveless top's armholes: the rings of its body they are cut between (the eighth to the eleventh: 1.36 to
   *  1.44, the armpit to the shoulder's top), and the columns kept there, front and back (of 24: 6 the front's
   *  middle, 18 the back's) */
  armhole: { rings: [7, 8, 9], keep: [[3, 8], [15, 20]] as [number, number][] },
  /** an open layer's opening: the tube's 24 columns left out at the front (6 is the front's middle: a column either
   *  side of it, `gap` degrees each); and how many degrees more each edge is turned away from the middle at the
   *  collar than at `gapeFrom` and below (the rings' points between the edge and a sixth of a turn spread out to make
   *  room): a V, a jacket's and a blazer's wide, a vest's and an open shirt's a little. (The first cut left two more
   *  columns out from the chest up: a T, not a V.) */
  open: [5, 6] as number[], gap: 15, gape: { jacket: 26, blazer: 28, vest: 5, open: 7 } as Record<string, number>, gapeFrom: 1.0, gapeTo: 1.42,
  /** a sleeve pushed up: where it ends along the arm (1 the elbow, as figure-detail.ts's armRing counts) and its roll */
  rolled: 0.9, roll: 0.007,
  /** a skirt's hem and a dress's (the knee is at about 0.52), how far each stands out there, and how much of a
   *  thigh's turn its hem takes */
  skirt: { hem: 0.63, flare: 0.045 }, dress: { hem: 0.57, flare: 0.06 }, swing: 0.75,
  /** where shorts end along the leg (1 the knee) */
  shorts: 0.8,
  /** a hat over the hair: this much more than the hair's own thickness off the skull; a brimmed hat's crown, from its
   *  band up (the first cut, 92 mm, ended level with the hair under it: a cap with a brim) */
  hat: 0.004, crown: 0.112,
  /** a strap over an over layer lies this much further out (figure-detail.ts strapOf) */
  lift: { none: 0, jacket: 0.012, vest: 0.009, blazer: 0.011, open: 0.007 } as Record<string, number>,
};

/** What the builder hands the tailor: the skins, the materials, the build's measures, a ring of the torso by the
 *  body's own weights, a woman's drape, the bones' numbers. */
export interface Tailor {
  skin: Skin; fine: Skin; M: PersonMaterials; o: Outfit; fem: boolean;
  b: { hip: number; waist: number; ribs: number; chest: number; shoulder: number; depth: number; seat: number; thigh: number; neck: number };
  yoke: number; torso: (y: number, w: number, d: number, o?: Partial<Ring>) => Ring; drape: (y: number) => number; B: Record<string, number>;
}
/** One side's: its arm's, leg's and boot's rings, its bones. */
export interface TailorSide { s: 1 | -1; armRing: (t: number, rx: number, rz: number) => Ring; legRing: (t: number, rx: number, rz: number) => Ring; bootRing: (t: number, rx: number, rz: number, lift?: number) => Ring; thigh: number }

interface Row { y: number; w: number; d: number; front?: number; back?: number }
/** The torso's rows as the T-shirt and the jeans' seat have them (figure-detail.ts), from under the hips to the neck. */
export function bodyRows(T: Pick<Tailor, "b" | "yoke" | "drape">): Row[] {
  const { b, yoke: Y, drape } = T;
  return [
    { y: 0.86, w: b.hip - 0.004, d: b.depth - 0.002, back: b.seat * 0.5 }, { y: 0.94, w: b.hip - 0.002, d: b.depth + b.seat * 0.2, back: b.seat },
    { y: 0.99, w: b.waist + 0.016, d: b.depth - 0.002 }, { y: 1.012, w: b.waist + 0.013, d: b.depth - 0.005 }, { y: 1.06, w: b.waist, d: b.depth - 0.012 },
    { y: 1.16, w: (b.waist + b.ribs) / 2, d: b.depth - 0.006, front: drape(1.16) }, { y: 1.23, w: b.ribs, d: b.depth, front: drape(1.23) }, { y: 1.3, w: b.chest, d: b.depth + 0.004, front: drape(1.3) },
    { y: 1.36, w: (b.chest + b.shoulder) / 2, d: b.depth, front: drape(1.36) },
    { y: 1.392, w: Y - 0.014, d: 0.104 }, { y: 1.42, w: Y, d: 0.098 }, { y: 1.44, w: Y - 0.018, d: 0.09 }, { y: 1.455, w: Y - 0.06, d: 0.082 }, { y: 1.467, w: 0.115, d: 0.07 }, { y: 1.476, w: 0.066, d: 0.062 },
  ];
}
/** The body's row at any height, between its rows. */
export function rowAt(rows: readonly Row[], y: number): Row {
  let k = 0;
  while (k < rows.length - 2 && y > rows[k + 1].y) k++;
  const a = rows[k], b = rows[k + 1], t = Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y))), mix = (p: number, q: number) => p + (q - p) * t;
  return { y, w: mix(a.w, b.w), d: mix(a.d, b.d), front: mix(a.front ?? 0, b.front ?? 0), back: mix(a.back ?? 0, b.back ?? 0) };
}
/** How far forward the body's front is at a height (its middle). */
export const frontOf = (rows: readonly Row[], y: number): number => { const r = rowAt(rows, y); return r.d + (r.front ?? 0); };

/** What an outfit comes to for the builder: how far its top stands off the T-shirt's rings, its over layer off
 *  those; which sleeves the top has and whether the T-shirt's own are built; whether the legs are bare. */
export function planOf(o: Outfit) {
  const top = WEAR.thick[o.top], over = o.over === "none" ? 0 : top + WEAR.thick[o.over];
  const overSleeves = o.over === "jacket" || o.over === "blazer" || o.over === "open";
  const topLong = o.top === "long" || o.top === "shirt" || o.top === "hoodie";
  return { top, over, most: Math.max(top, over), overSleeves, topLong, bare: o.bottom !== "jeans", teeSleeve: o.top !== "sleeveless", hem: !topLong && !overSleeves && o.top !== "sleeveless" };
}

/** Where a point of an open layer's ring at an angle is turned to: the edge of the opening (`gap` from the front's
 *  middle) to `h`, the points from there out to a sixth of a turn spread between, the rest where they were. */
export const openTurn = (h: number) => (a: number): number => {
  const d = a - Math.PI / 2, g = (WEAR.gap * Math.PI) / 180, far = Math.PI / 3, m = Math.abs(d);
  return m < g - 1e-9 || m > far ? a : Math.PI / 2 + Math.sign(d) * (h + ((m - g) * (far - h)) / (far - g));
};
/** How far from the front's middle an open layer's edge is at a height (radians): `gape` degrees more at the collar. */
export const gapeAt = (y: number, gape: number): number => ((WEAR.gap + gape * smooth((y - WEAR.gapeFrom) / (WEAR.gapeTo - WEAR.gapeFrom))) * Math.PI) / 180;

/** A layer over the torso: the body's rows from `hem` to `top`, grown by `grow`, hanging by `loose`; `open`: the
 *  front's columns left out, its edges drawn apart toward the collar by `gape` degrees; `cap`: the shoulders cut in
 *  to this half width (a vest's). */
function bodyLayer(T: Tailor, mat: Material, grow: number, o: { hem: number; top: number; loose: number; open?: boolean; gape?: number; cap?: number }): void {
  const all = bodyRows(T), b = T.b;
  const ys = [o.hem, ...all.map((r) => r.y).filter((y) => y > o.hem + 0.012 && y <= o.top + 1e-6)];
  const rings = ys.map((y) => {
    const r = rowAt(all, y), k = o.loose * smooth((1.34 - y) / 0.2), line = b.hip + (b.chest - b.hip) * Math.max(0, Math.min(1, (y - 0.94) / 0.36));
    let w = r.w + Math.max(0, line - r.w) * k, d = r.d + Math.max(0, b.depth + 0.002 - r.d) * k;
    if (o.cap !== undefined && y > 1.33) w = Math.min(w, o.cap + (r.w - o.cap) * (1 - smooth((y - 1.33) / 0.04)));
    return T.torso(y, r.w, r.d, { rx: w + grow, rz: d + grow, front: (r.front ?? 0) * (1 - 0.5 * k), back: r.back, ...(o.open ? { turn: openTurn(gapeAt(y, o.gape ?? 0)) } : {}) });
  });
  T.skin.tube(mat, rings, { seg: 24, keep: o.open ? (_i: number, k: number) => !WEAR.open.includes(k) : undefined });
}

/** The collar of a layer: a band round the neck's opening, turned down, open at the front. */
function collar(T: Tailor, mat: Material, grow: number, tall = 1): void {
  const n = T.b.neck, g = grow;
  T.skin.tube(mat, [T.torso(1.452, 0.05, 0.05, { rx: 0.1 + g, rz: 0.084 + g }), T.torso(1.47 + 0.008 * tall, 0.05, 0.05, { rx: 0.078 + g, rz: 0.072 + g }), T.torso(1.492 + 0.012 * tall, 0.05, 0.05, { rx: 0.06 * n + g + 0.006, rz: 0.06 * n + g + 0.004 })], { seg: 24, keep: (_i, k) => !WEAR.open.includes(k) });
}

/** What hangs from the hips (a skirt, a shirt tied round the waist) at a height: bound to the pelvis at the hips and,
 *  below them, more and more to the thigh on its own side; its very middle, front and back (one column of the
 *  tube's), goes half as far, the cloth between the two legs. (A point can have two bones: bound to one thigh as
 *  much as its neighbours, the middle tore across as one knee bent; with a broad middle on the pelvis alone a knee
 *  came forward through the cloth, and on a seated player the middle stood up from the lap as a fin.) */
const hangs = (T: Tailor, y: number): Ring["w"] => {
  const k = WEAR.swing * smooth((0.93 - y) / 0.2);
  return k > 0 ? (a: number) => { const side = k * (0.5 + 0.5 * smooth((Math.abs(Math.cos(a)) - 0.02) / 0.22)); return [[T.B.pelvis, 1 - side], [Math.cos(a) > 0 ? T.B.thighL : T.B.thighR, side]]; } : [[T.B.pelvis, 1]];
};

/** A sleeve's rings along the arm (figure-detail.ts armRing: 0 the shoulder, 1 the elbow, 1.9 the wrist): the
 *  T-shirt's own to 0.5, and on to the wrist over the arm. */
const SLEEVE: [number, number, number][] = [[-0.032, 0.014, 0.014], [-0.018, 0.031, 0.031], [0.01, 0.045, 0.045], [0.07, 0.054, 0.053], [0.16, 0.057, 0.055], [0.42, 0.056, 0.054], [0.5, 0.057, 0.055], [0.6, 0.053, 0.051], [0.9, 0.047, 0.045], [1.0, 0.046, 0.044], [1.12, 0.047, 0.044], [1.35, 0.048, 0.044], [1.65, 0.041, 0.037], [1.84, 0.034, 0.029], [1.875, 0.033, 0.028]];
function sleeve(T: Tailor, S: TailorSide, mat: Material, grow: number, from: number, rolled: boolean): void {
  const to = rolled ? WEAR.rolled : 1.875, rows = SLEEVE.filter(([t]) => t >= from - 1e-6 && t <= to + 1e-6);
  const rings = rows.map(([t, rx, rz]) => S.armRing(t, rx + grow, rz + grow));
  // (pushed up: the cloth gathered in a roll over the elbow's upper side)
  if (rolled) { const [, rx, rz] = rows[rows.length - 1]; rings.push(S.armRing(to + 0.01, rx + grow + WEAR.roll, rz + grow + WEAR.roll), S.armRing(to + 0.07, rx + grow + WEAR.roll, rz + grow + WEAR.roll), S.armRing(to + 0.08, rx + grow - 0.004, rz + grow - 0.004)); }
  T.skin.tube(mat, rings, { seg: 14, start: from < 0 });
}

/** A thin strip lying on the body's front, down its middle: `at(v)` its height and half width from its top (0) to
 *  its end (1), `off` how far it stands off the body's own front; `x`: its middle across. */
function frontStrip(T: Tailor, mat: Material, into: Skin, off: number, at: (v: number) => [number, number], rowsN: number, x = 0): void {
  const all = bodyRows(T);
  into.sheet(mat, 3, rowsN, (i, j) => {
    const [y, half] = at(j / (rowsN - 1)), px = x + (i - 1) * half;
    return { p: [px, y, frontOf(all, y) * Math.sqrt(Math.max(0.2, 1 - (px / (rowAt(all, y).w + 0.05)) ** 2)) + off], w: T.torso(y, 0.05, 0.05).w as [number, number][] };
  }, { mid: [x, 1.25, 0] });
}

/** The torso's own pieces where the outfit is not the T-shirt, the jeans and the belt: called in place of them. */
export function wearTorso(T: Tailor): void {
  const { skin, M, o, b, yoke: Y } = T, n = b.neck, all = bodyRows(T);
  if (o.top === "sleeveless") {
    // the T-shirt's own body with an armhole cut in each side of it from the armpit to the shoulder's top (the
    // tube's columns there left out); the skin's own shoulders under it
    const chestShape = (y: number) => (a: number) => 1 + (Math.sin(a) > 0 ? 0.06 * Math.sin(a) ** 2 * Math.cos(a) ** 2 * (T.drape(y) > 0 ? 3 : 0) : 0);
    skin.tube(M.shirt, [
      T.torso(0.95, b.hip - 0.012, b.depth - 0.012), T.torso(0.992, b.waist + 0.006, b.depth - 0.012), T.torso(1.012, b.waist + 0.013, b.depth - 0.005), T.torso(1.06, b.waist, b.depth - 0.012), T.torso(1.16, (b.waist + b.ribs) / 2, b.depth - 0.006, { front: T.drape(1.16) }),
      T.torso(1.23, b.ribs, b.depth, { front: T.drape(1.23), shape: chestShape(1.23) }), T.torso(1.3, b.chest, b.depth + 0.004, { front: T.drape(1.3), shape: chestShape(1.3) }), T.torso(1.36, (b.chest + b.shoulder) / 2, b.depth, { front: T.drape(1.36) }),
      T.torso(1.392, Y - 0.014, 0.104), T.torso(1.42, Y, 0.098), T.torso(1.44, Y - 0.018, 0.09), T.torso(1.455, Y - 0.06, 0.082), T.torso(1.467, 0.115, 0.07), T.torso(1.476, 0.066, 0.062), T.torso(1.48, 0.058 * n, 0.058 * n),
    ], { seg: 24, start: true, keep: (i, k) => !WEAR.armhole.rings.includes(i) || WEAR.armhole.keep.some(([a, z]) => k >= a && k <= z) });
    skin.tube(M.skin, all.filter((r) => r.y >= 1.3).map((r) => T.torso(r.y, r.w, r.d, { rx: r.w - 0.003, rz: r.d - 0.003, front: r.front })), { seg: 24 });
  }
  if (o.bottom !== "jeans") {
    // the seat: the shorts' own, or what a skirt hides (the legs' own stuff); the belt but on a dress
    const seat = o.bottom === "shorts" ? M.bottom : M.legs;
    skin.tube(seat, [T.torso(0.99, b.waist + 0.012, b.depth - 0.006), T.torso(0.94, b.hip - 0.002, b.depth + b.seat * 0.2, { back: b.seat }), T.torso(0.875, b.hip - 0.006, b.depth - 0.004, { back: b.seat * 0.5 }), T.torso(0.84, b.hip * 0.72, b.depth * 0.8)], { seg: 24, end: true });
    if (o.bottom !== "dress") {
      skin.tube(M.belt, [T.torso(0.994, b.waist + 0.016, b.depth - 0.002), T.torso(0.962, b.hip + 0.001, b.depth + 0.004)], { seg: 24 });
      if (o.bottom === "shorts") skin.rigid(M.metal, new BoxGeometry(0.044, 0.034, 0.008), T.B.pelvis, new Matrix4().makeTranslation(0, 0.978, b.depth + 0.002));
    }
    if (o.bottom !== "shorts") {
      // the skirt: from the belt (a dress's from the waist, in the top's cloth) out to its hem; below the hips each
      // half goes with its own thigh
      const S = o.bottom === "dress" ? WEAR.dress : WEAR.skirt, g = o.bottom === "dress" ? 0.004 : 0.006;
      const ring = (y: number, w: number, d: number, back = 0): Ring => ({ ...T.torso(y, w, d, { back }), w: hangs(T, y) });
      skin.tube(o.bottom === "dress" ? M.shirt : M.bottom, [
        ...(o.bottom === "dress" ? [ring(1.03, b.waist + 0.012 + g, b.depth - 0.004 + g)] : []),
        ring(0.995, b.waist + 0.016 + g, b.depth + g), ring(0.94, b.hip + g + 0.012, b.depth + b.seat * 0.2 + g + 0.016, b.seat), ring(0.86, b.hip + g + 0.03, b.depth + g + 0.034, b.seat * 0.6),
        ring((0.86 + S.hem) / 2, b.hip + g + 0.03 + S.flare * 0.6, b.depth + g + 0.034 + S.flare * 0.6, b.seat * 0.3), ring(S.hem, b.hip + g + 0.03 + S.flare, b.depth + g + 0.034 + S.flare),
      ], { seg: 24 });
    }
  }
}

/** What goes on over the torso: the top's own layer, the over layer, and the extras that lie on the body. */
export function wearBody(T: Tailor): void {
  const { skin, fine, M, o, b } = T, P = planOf(o), all = bodyRows(T);
  if (o.top === "shirt") collar(T, M.shirt, P.top, 0.6);
  if (o.top === "hoodie") {
    const g = P.top;
    bodyLayer(T, M.shirt, g, { hem: WEAR.hem.hoodie, top: 1.467, loose: WEAR.loose.hoodie });
    // its ribbed hem, its pocket on the belly, the hood: its rim round the neck and its body lying on the back
    bodyLayer(T, M.trim, g + 0.0025, { hem: WEAR.hem.hoodie - 0.004, top: WEAR.hem.hoodie + 0.04, loose: WEAR.loose.hoodie });
    const pocket = [1.0, 1.06, 1.12].map((y) => { const r = rowAt(all, y), line = b.hip + (b.chest - b.hip) * Math.max(0, Math.min(1, (y - 0.94) / 0.36)), k = WEAR.loose.hoodie; return T.torso(y, r.w, r.d, { rx: r.w + Math.max(0, line - r.w) * k + g + 0.004, rz: r.d + Math.max(0, b.depth + 0.002 - r.d) * k + g + 0.004 }); });
    skin.tube(M.trim, pocket, { seg: 24, keep: (_i, k) => k >= 4 && k <= 7 });
    skin.tube(M.shirt, [T.torso(1.452, 0.05, 0.05, { rx: 0.118 + g, rz: 0.086 + g }), T.torso(1.476, 0.05, 0.05, { rx: 0.106 + g, rz: 0.092 + g, back: 0.012 }), T.torso(1.502, 0.05, 0.05, { rx: 0.086, rz: 0.08, back: 0.014 }), T.torso(1.512, 0.05, 0.05, { rx: 0.068, rz: 0.066 })], { seg: 24 });
    skin.rigid(M.shirt, new SphereGeometry(1, 16, 10).scale(0.108, 0.082, 0.05), T.B.chest, new Matrix4().makeTranslation(0, 1.43, -(0.104 + g + 0.012)));
  }
  if (o.over !== "none") {
    // (it hangs no closer to the body than what is under it: a vest over a hoodie hugged the waist the hoodie
    // hangs straight past, and the hoodie came through it)
    const g = P.over, kind = o.over, loose = Math.max(WEAR.loose[kind], o.top === "hoodie" ? WEAR.loose.hoodie : 0);
    bodyLayer(T, M.over, g, { hem: WEAR.hem[kind], top: 1.455, loose, open: true, gape: WEAR.gape[kind], cap: kind === "vest" ? WEAR.shoulder : undefined });
    if (o.top !== "hoodie") collar(T, M.over, g, kind === "blazer" ? 0.4 : 1);
  }
  // ---- the extras on the body
  if (o.extras.includes("tie")) {
    // a knot under the collar, the blade widening to a point over the belt
    frontStrip(T, M.accent, skin, P.top + 0.005, (v) => { const y = 1.462 - v * 0.4; return [y, v < 0.06 ? 0.017 : v > 0.9 ? 0.034 * (1 - (v - 0.9) / 0.1) : 0.019 + 0.015 * smooth((v - 0.06) / 0.84)]; }, 9);
  }
  if (o.extras.includes("scarf")) {
    // wound once round the neck over whatever collar is there, an end down the front to one side
    const g = P.most * 0.7;
    skin.tube(M.accent, [T.torso(1.448, 0.05, 0.05, { rx: 0.09 + g, rz: 0.084 + g }), T.torso(1.474, 0.05, 0.05, { rx: 0.102 + g, rz: 0.096 + g }), T.torso(1.502, 0.05, 0.05, { rx: 0.094 + g, rz: 0.09 + g }), T.torso(1.526, 0.05, 0.05, { rx: 0.07, rz: 0.069 })], { seg: 24 });
    frontStrip(T, M.accent, skin, P.most + 0.012, (v) => [1.47 - v * 0.3, 0.034 + 0.004 * v], 6, 0.05);
  }
  if (o.extras.includes("chain")) {
    // a chain lying on the chest from the neck's sides to a pendant: a ribbon along the top's own surface
    const g = P.top + 0.0035, N = 21, yOf = (s: number) => 1.452 - 0.115 * Math.sin(Math.PI * s) ** 0.8;
    const on = (s: number, dy: number): V3 => { const y = yOf(s) + dy, a = Math.PI / 2 + (s - 0.5) * 1.9, r = rowAt(all, y), sn = Math.sin(a); return [Math.cos(a) * (r.w + g), y, sn * (r.d + g) + sn * sn * (r.front ?? 0)]; };
    fine.sheet(M.gold, N, 2, (i, j) => ({ p: on(i / (N - 1), j ? 0.0028 : -0.0028), w: T.torso(yOf(i / (N - 1)), 0.05, 0.05).w as [number, number][] }), { mid: [0, 1.3, 0] });
    const low = on(0.5, 0);
    fine.rigid(M.gold, new CylinderGeometry(0.013, 0.013, 0.003, 14).rotateX(Math.PI / 2), T.B.chest, new Matrix4().makeTranslation(0, low[1] - 0.014, low[2] + 0.002));
  }
  if (o.extras.includes("waist")) {
    // a shirt tied round the hips: its band over the belt, its knot at the front, its body hanging behind
    const g = (o.top === "hoodie" ? P.top : 0) + 0.008;
    skin.tube(M.waist, [T.torso(1.004, b.waist + 0.016, b.depth - 0.002, { rx: b.waist + 0.02 + g, rz: b.depth + 0.004 + g }), T.torso(0.972, b.hip, b.depth, { rx: b.hip + 0.006 + g, rz: b.depth + 0.008 + g, back: b.seat * 0.6 }), T.torso(0.936, b.hip, b.depth, { rx: b.hip + 0.004 + g, rz: b.depth + 0.006 + g, back: b.seat })], { seg: 24 });
    skin.rigid(M.waist, new SphereGeometry(1, 12, 8).scale(0.046, 0.03, 0.026), T.B.pelvis, new Matrix4().makeTranslation(0, 0.968, b.depth + g + 0.022));
    const hang = (y: number, grow: number): Ring => ({ ...T.torso(y, b.hip, b.depth, { rx: b.hip + grow + g, rz: b.depth + grow + g, back: b.seat * 0.8 }), w: hangs(T, y) });
    skin.tube(M.waist, [hang(0.95, 0.008), hang(0.86, 0.022), hang(0.76, 0.034), hang(0.7, 0.036)], { seg: 24, keep: (_i, k) => k >= 14 && k <= 21 });
  }
}

/** A side's own pieces where the outfit is not the T-shirt's sleeve, the jeans' leg and the boot. */
export function wearSide(T: Tailor, S: TailorSide): void {
  const { skin, M, o, b } = T, P = planOf(o);
  // ---- the arm
  if (o.top === "sleeveless") skin.tube(M.skin, ([[-0.032, 0.013, 0.013], [-0.018, 0.029, 0.029], [0.01, 0.043, 0.043], [0.07, 0.049, 0.048], [0.16, 0.0495, 0.048], [0.3, 0.0462, 0.0462]] as [number, number, number][]).map(([t, rx, rz]) => S.armRing(t, rx, rz)), { seg: 14, start: true });
  if (o.top === "long" || o.top === "shirt") sleeve(T, S, M.shirt, 0.001, 0.42, o.rolled);
  if (o.top === "hoodie") { sleeve(T, S, M.shirt, P.top - 0.004, -0.032, false); skin.tube(M.trim, [S.armRing(1.79, 0.0375 + P.top - 0.002, 0.033 + P.top - 0.002), S.armRing(1.88, 0.0345 + P.top - 0.002, 0.0295 + P.top - 0.002)], { seg: 14 }); }
  if (P.overSleeves) sleeve(T, S, M.over, P.over - 0.003, -0.032, false);
  if (o.extras.includes("wristbands")) skin.tube(M.belt, ([[1.68, 0.0388, 0.0345], [1.7, 0.0394, 0.0351], [1.78, 0.0364, 0.0317], [1.8, 0.035, 0.0302]] as [number, number, number][]).map(([t, rx, rz]) => S.armRing(t, rx, rz)), { seg: 14 });
  // ---- the leg under shorts, a skirt or a dress: bare or in tights, and the shorts' own
  if (o.bottom !== "jeans") {
    const from = o.bottom === "shorts" ? 0.5 : -0.12;
    const LEG: [number, number, number][] = [[-0.12, 0.044, 0.044], [-0.04, b.thigh - 0.012, b.thigh - 0.008], [0.2, b.thigh - 0.01, b.thigh - 0.004], [0.5, 0.0705, 0.0745], [0.6, 0.066, 0.07], [0.92, 0.056, 0.059], [1.0, 0.054, 0.057], [1.1, 0.052, 0.055], [1.3, 0.053, 0.058], [1.5, 0.047, 0.05], [1.75, 0.039, 0.041], [1.9, 0.037, 0.039], [1.93, 0.037, 0.039]];
    skin.tube(M.legs, LEG.filter(([t]) => t >= from - 1e-6).map(([t, rx, rz]) => S.legRing(t, rx - (o.bottom === "shorts" && t < 0.9 ? 0.004 : 0), rz - (o.bottom === "shorts" && t < 0.9 ? 0.004 : 0))), { seg: 16, start: true, end: true });
    if (o.bottom === "shorts") skin.tube(M.bottom, [S.legRing(-0.12, 0.05, 0.05), S.legRing(-0.04, b.thigh, b.thigh + 0.006), S.legRing(0.2, b.thigh - 0.004, b.thigh + 0.004), S.legRing(0.6, 0.07, 0.074), S.legRing(WEAR.shorts, 0.0685, 0.0725)], { seg: 16, start: true });
  }
  // ---- sneakers: the boot's own shape in canvas, a rubber sole round its edge and over its toe
  if (o.shoes === "sneakers") {
    const BOOT: [number, number, number, number][] = [[-0.075, 0.03, 0.02, -0.012], [-0.06, 0.042, 0.036, -0.004], [0, 0.045, 0.043, 0], [0.07, 0.047, 0.036, -0.004], [0.13, 0.046, 0.03, -0.006], [0.17, 0.04, 0.026, -0.008], [0.195, 0.026, 0.02, -0.01]];
    skin.tube(M.shoe, BOOT.map(([t, rx, rz, lift]) => S.bootRing(t, rx, rz, lift)), { seg: 14, start: true, end: true });
    skin.tube(M.rubber, BOOT.map(([t, rx, rz, lift]) => S.bootRing(t, rx + 0.003, rz + 0.003, lift)), { seg: 14, start: true, end: true, keep: (_r, k) => k >= 1 && k <= 5 });
    skin.tube(M.rubber, BOOT.slice(4).map(([t, rx, rz, lift]) => S.bootRing(t, rx + 0.002, rz + 0.002, lift)), { seg: 14, end: true });
  }
}

/** What stands on the head: a hat over the hair, shades. `H`: the rest's head joint; `head`: its bone. */
export function wearHead(T: Tailor, H: V3, head: number, hair: HairStyle): void {
  const { skin, M, o } = T;
  if (o.hat === "none" && !o.extras.includes("shades")) return;
  const S = headShape(T.fem ? 1 : 0), W: [number, number][] = [[head, 1]];
  const P = (v: V3): V3 => [H[0] + v[0] * HEAD_SCALE, H[1] + v[1] * HEAD_SCALE, H[2] + v[2] * HEAD_SCALE];
  const mid = P(HAIR.middle), CROWN = 0.1235;
  const cut = hair === "bald" ? null : CUTS[hair], off = (cut ? cut.thick + cut.quiff + (cut.lumps ?? 0) : 0) + WEAR.hat;
  /** the head's surface at a turn and a height, stood off it (out from the head's middle) */
  const surf = (th: number, y: number, t: number): V3 => { const p = S.at(th, y); return add(p, norm(sub(p, HAIR.middle)), t); };
  const wrap = (th: number) => Math.atan2(Math.sin(th), Math.cos(th));
  const N = 24, turnOf = (i: number) => -Math.PI + (i / N) * Math.PI * 2;
  if (o.hat === "beanie") {
    // pulled down to over the brows in front and the nape behind, slouching back a little at its top; its cuff
    const rim = (th: number) => 0.05 - 0.066 * smooth(Math.abs(wrap(th)) / 2.4), rise = [0, 0.12, 0.28, 0.46, 0.64, 0.8, 0.93, 1];
    skin.sheet(M.hat, N, rise.length, (i, j) => { const th = turnOf(i), y = rim(th) + (CROWN - rim(th)) * rise[j], s = smooth((rise[j] - 0.45) / 0.55); return { p: P(add(surf(th, y, off + 0.002), [0, 0.014 * s, -0.012 * s])), w: W }; }, { loop: true, mid });
    skin.sheet(M.hat, N, 3, (i, j) => { const th = turnOf(i); return { p: P(surf(th, rim(th) - 0.003 + j * 0.016, off + 0.0065 - (j === 2 ? 0.003 : 0))), w: W }; }, { loop: true, mid });
  }
  if (o.hat === "cap" || o.hat === "back-cap") {
    // a crown close on the head, and a bill: to the front, or (worn backwards) to the back
    const turn = o.hat === "back-cap" ? Math.PI : 0, rim = (th: number) => 0.056 - 0.062 * smooth(Math.abs(wrap(th + turn)) / 2.5), rise = [0, 0.14, 0.32, 0.52, 0.72, 0.88, 1];
    skin.sheet(M.hat, N, rise.length, (i, j) => { const th = turnOf(i), y = rim(th) + (CROWN - rim(th)) * rise[j]; return { p: P(surf(th, y, off + 0.002 + 0.004 * Math.sin(Math.PI * rise[j]))), w: W }; }, { loop: true, mid });
    const B = 9, reach = 0.085, dir = turn ? -1 : 1;
    skin.sheet(M.hat, B, 4, (i, j) => {
      const a = -0.8 + (i / (B - 1)) * 1.6, th = a + turn, inner = surf(th, rim(th) + 0.004, off + 0.003), r = j / 3, out = reach * Math.sqrt(Math.max(0, 1 - (a / 0.8) ** 2));
      return { p: P([inner[0] * (1 + 0.1 * r), inner[1] - 0.004 * r - 0.012 * r * r, inner[2] + dir * out * r]), w: W };
    }, { mid: P([0, -0.2, 0]) });
  }
  if (o.hat === "brim") {
    // a crown standing straight up from a level band to a flat top, a brim all round, dipped a little front and back
    const rim = (th: number) => 0.052 - 0.036 * smooth(Math.abs(wrap(th)) / 2.6), tall = WEAR.crown, rise = [0, 0.3, 0.65, 0.92, 1];
    const base = (th: number): V3 => surf(th, rim(th), off + 0.003), axis: V3 = [0, 0, HAIR.middle[2] - 0.004];
    const ring = (th: number, up: number, inK: number): V3 => { const p = base(th); return [axis[0] + (p[0] - axis[0]) * inK, p[1] + up, axis[2] + (p[2] - axis[2]) * inK]; };
    skin.sheet(M.hat, N, rise.length + 1, (i, j) => { const th = turnOf(i); return { p: P(j === rise.length ? [axis[0], rim(0) + tall - 0.004, axis[2]] : ring(th, tall * rise[j] - (rim(th) - rim(0)) * rise[j], 1 - 0.1 * rise[j] - (j === rise.length - 1 ? 0.06 : 0))), w: W }; }, { loop: true, mid });
    skin.sheet(M.hat, N, 3, (i, j) => { const th = turnOf(i), out = 1 + j * 0.34, dip = 0.012 * (j / 2) ** 2 * Math.cos(th) ** 2; return { p: P(ring(th, 0.004 - 0.003 * j - dip, out)), w: W }; }, { loop: true, mid: P([0, -0.3, 0]) });
  }
  if (o.extras.includes("shades")) {
    // two dark lenses before the eyes, a bridge over the nose, an arm back to each ear
    const E = FEATURES.eye, k = HEAD_SCALE, y = E.y + 0.002;
    const lens = (s: number) => { const f = S.front(s * E.x, y); return { c: add(f.p, [0, 0, 1], 0.011), yaw: s * 0.16 }; };
    for (const s of [-1, 1]) {
      const L = lens(s), c = P([L.c[0] + s * 0.002, L.c[1], L.c[2]]);
      skin.rigid(M.shades, new SphereGeometry(1, 14, 8).scale(0.0235 * k, 0.0165 * k, 0.0028 * k), head, new Matrix4().makeTranslation(c[0], c[1], c[2]).multiply(new Matrix4().makeRotationY(L.yaw)));
      // the arm: from the lens' outer edge back to over the ear
      const from = P([L.c[0] + s * 0.024, L.c[1] + 0.004, L.c[2] - 0.004]), ear = S.at((s * Math.PI) / 2, 0.012), to = P([ear[0] + s * 0.004, ear[1], ear[2] - 0.004]);
      const d = new Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]), len = d.length(), z = d.clone().normalize(), x = new Vector3(0, 1, 0).cross(z).normalize(), up = z.clone().cross(x);
      skin.rigid(M.shades, new BoxGeometry(0.0022, 0.005, len), head, new Matrix4().makeBasis(x, up, z).setPosition((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2));
    }
    const a = lens(-1).c, bridge = P([0, a[1] + 0.004, a[2] + 0.001]);
    skin.rigid(M.shades, new BoxGeometry(0.022 * k, 0.004 * k, 0.003 * k), head, new Matrix4().makeTranslation(bridge[0], bridge[1], bridge[2]));
  }
}
