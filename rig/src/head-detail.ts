// A rebuilt player's head (src/figure-detail.ts): the owner, 2026-11-20: "simple faces, but lets make sure that they
// look good and stylized and not just simple because we're limited". So the face is not shapes stuck on a ball. The
// head is one surface cut from an outline (its width, its front and its back at each height), and the face is in that
// surface: the brow's ridge, the eyes' sockets under it, the nose from its bridge to its tip, the cheeks, the lips
// and the chin are its own rises and hollows, so the stage's light draws them. On it, a few plain marks: dark glossy
// eyes set in the sockets (a white, a coloured iris, a pupil, a light in it, a lash line) between an upper lid and a
// lower, brows that follow the ridge, lips a shade off the skin and a mouth that is the line between them and opens
// as the jaw drops. More head, larger eyes and a shorter jaw than life (HEAD_SCALE, FEATURES), as a drawn figure has.
//
// The owner, of the first faces shown (2026-11-20): "a little 'crash test dummy' or 'money for nothing'". What read
// so: a face narrow in front with long flat cheeks, small eyes in a lot of plain skin, one flat colour, and the
// mesh's own facets along the jaw. So: the head's rings are squarer through the face (a broad front that turns at
// the cheekbones) on a closer mesh; the eyes are a quarter taller and more open; and the skin is painted, point by point (shade
// in the sockets and under the nose, the lip and the jaw, warmth on the cheeks, the nose and the ears: `paint`).
//
// The hair is a body of its own with an edge: it starts at a hairline (a curve round the head, by its cut: CUTS) and
// stands off the skull by its own thickness, combed in shallow grooves. Long hair is parted, and goes on from that
// cap's edge down the back in locks; a tail is a cap pulled back and the tail. Both hang from the hair's two bones
// and swing.
//
// A woman's head differs in what a drawn one would: a narrower jaw and chin, a softer brow, a smaller nose, fuller
// lips, larger eyes under thinner, higher brows.
import { Matrix4, SphereGeometry, Vector3 } from "three";
import type { Skin, PersonMaterials, HairStyle } from "./figure-detail";

type V3 = [number, number, number];
type W = [number, number][];

/** how much larger than life the head is drawn (about the pose's head joint) */
export const HEAD_SCALE = 1.13;
/** The face's features in the head's own frame (metres before HEAD_SCALE; the head joint is at the eyes' height, y
 *  up, z the face's way). */
export const FEATURES = {
  /** an eye: where, its white's half width, height and depth, how far it is sunk; its iris' radius and its pupil's;
   *  how much of it the upper lid covers and the lower (the iris just cut by the upper: a face at ease), a lash
   *  line's width */
  eye: { x: 0.033, y: 0.002, w: 0.019, h: 0.011, d: 0.005, sink: 0.0022, iris: 0.0082, pupil: 0.0036, lid: 0.2, under: 0.12, lash: 0.0007 },
  /** a brow: from and to across the face, its height, how far its middle rises over its ends, half its thickness
   *  by the nose; the ridge it lies on. Close over the eye and nearly level: high and arched (0.0275 and 0.006,
   *  a woman's higher still) the faces looked "perpetually shocked" (the owner, 2026-11-20) */
  brow: { from: 0.011, to: 0.056, y: 0.0205, arch: 0.003, thick: 0.0044, ridge: 0.025 },
  nose: { top: 0.014, tip: -0.033, under: -0.043, out: 0.018, wide: 0.012 },
  /** the mouth: the lips' line, half its width, half the dark line's height, how far its ends turn up; the lips'
   *  heights, upper and lower */
  mouth: { y: -0.064, wide: 0.024, tall: 0.0015, smile: 0.0028, upper: 0.0048, lower: 0.0062 },
  ear: { y: -0.009, back: 0.012 },
  /** the jaw's hinge (figure-detail.ts FACE.hinge is this, scaled) */
  hinge: -0.03,
};
/** The head's outline from under the chin to the crown: (height, half its width, its front, its back). */
const OUTLINE: [number, number, number, number][] = [
  [-0.109, 0, 0.05, 0.05], [-0.1065, 0.016, 0.068, 0.03], [-0.098, 0.03, 0.081, 0.002], [-0.081, 0.045, 0.088, -0.034], [-0.057, 0.06, 0.092, -0.064],
  [-0.03, 0.071, 0.093, -0.088], [0.0, 0.075, 0.092, -0.1], [0.035, 0.077, 0.096, -0.104], [0.065, 0.074, 0.092, -0.102], [0.09, 0.065, 0.078, -0.094],
  [0.108, 0.049, 0.054, -0.078], [0.119, 0.028, 0.02, -0.052], [0.1235, 0, -0.018, -0.018],
];
const CROWN = OUTLINE[OUTLINE.length - 1][0];

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const smooth = (t: number) => { const u = clamp01(t); return u * u * (3 - 2 * u); };
const bump = (x: number, c: number, s: number) => Math.exp(-(((x - c) / s) ** 2));
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** the outline at a height, its rows joined in smooth curves */
function outlineAt(y: number): [number, number, number] {
  const O = OUTLINE, n = O.length;
  let k = 0;
  while (k < n - 2 && y > O[k + 1][0]) k++;
  const a = O[k], b = O[k + 1], h = b[0] - a[0], t = clamp01((y - a[0]) / h), t2 = t * t, t3 = t2 * t;
  const run = (i: number, j: number, c: number) => (O[j][c] - O[i][c]) / (O[j][0] - O[i][0]);
  const slope = (i: number, c: number) => (i === 0 ? run(0, 1, c) : i === n - 1 ? run(n - 2, n - 1, c) : (run(i - 1, i, c) + run(i, i + 1, c)) / 2);
  const at = (c: number) => (2 * t3 - 3 * t2 + 1) * a[c] + (t3 - 2 * t2 + t) * slope(k, c) * h + (-2 * t3 + 3 * t2) * b[c] + (t3 - t2) * slope(k + 1, c) * h;
  return [Math.max(0, at(1)), at(2), at(3)];
}

/** A head's shape (`fem`: 0 a man's, 1 a woman's): its surface at an angle round it (0 the face's middle, a quarter
 *  turn the left ear) and a height; the face at a place across and up it, with the way it looks out there; how much
 *  of the jaw's a place on it is. */
export function headShape(fem: number) {
  const N = FEATURES.nose, k = 1 - 0.12 * fem;
  const nose = (x: number, y: number): number => {
    if (y > N.top + 0.02 || y < N.under) return 0;
    const t = clamp01((N.top - y) / (N.top - N.tip));
    let h = (0.0035 + (N.out - 0.0035) * t ** 1.25) * k;
    if (y > N.top) h *= 1 - smooth((y - N.top) / 0.02);
    if (y < N.tip) h *= 1 - smooth((N.tip - y) / (N.tip - N.under));
    const wide = (0.0062 + (N.wide - 0.0062) * smooth((t - 0.45) / 0.55)) * k;
    return h * Math.exp(-((Math.abs(x) / wide) ** 2.2));
  };
  /** the face's own rises and hollows, out of the head's plain surface (metres, the face's way) */
  const face = (x: number, y: number): number => {
    const ax = Math.abs(x);
    // the brow's ridge over the eyes, less between them; the sockets under it
    let z = (0.0038 - 0.0018 * fem) * bump(y, FEATURES.brow.ridge, 0.009) * (1 - 0.4 * bump(x, 0, 0.011)) * (1 - smooth((ax - 0.05) / 0.02));
    z -= 0.006 * Math.exp(-(((ax - 0.033) / 0.022) ** 2) - ((y - 0.004) / 0.013) ** 2);
    z += nose(x, y);
    // the cheeks; the mouth's mound, the upper lip, the lower, the hollow under it; the chin
    z += 0.003 * Math.exp(-(((ax - 0.04) / 0.02) ** 2) - ((y + 0.022) / 0.02) ** 2);
    z += 0.004 * Math.exp(-((x / 0.027) ** 2) - ((y + 0.062) / 0.016) ** 2);
    z += (0.0016 + 0.0007 * fem) * Math.exp(-((x / 0.019) ** 2) - ((y + 0.0585) / 0.0036) ** 2);
    z += (0.0024 + 0.0009 * fem) * Math.exp(-((x / 0.016) ** 2) - ((y + 0.0695) / 0.0045) ** 2);
    z -= 0.002 * Math.exp(-((x / 0.02) ** 2) - ((y + 0.0795) / 0.006) ** 2);
    z += (0.004 - 0.0018 * fem) * Math.exp(-((x / 0.02) ** 2) - ((y + 0.094) / 0.011) ** 2);
    return z;
  };
  /** how square a ring of the head is at a height and a turn (2 an ellipse; more, a rounded box): squarest through
   *  the face from the brow to the mouth, so the face has a broad front that turns at the cheekbones where an
   *  ellipse's comes to a prow with long flat cheeks; rounder over the skull, at the chin and behind */
  const square = (y: number, c: number): number => {
    const through = smooth((0.075 - y) / 0.05) * (0.15 + 0.85 * smooth((y + 0.09) / 0.05)), back = 2 + 0.2 * through;
    return back + (2 + (0.75 - 0.2 * fem) * through - back) * smooth((c + 0.3) / 0.6);
  };
  const at = (th: number, y: number): V3 => {
    const [w0, f, b] = outlineAt(y), s = Math.sin(th), c = Math.cos(th);
    // a woman's jaw is narrower
    const w = w0 * (1 - 0.07 * fem * smooth((-0.03 - y) / 0.06));
    const n = square(y, c), q = (Math.abs(s) ** n + Math.abs(c) ** n) ** (-1 / n);
    const x = w * s * q;
    return [x, y, (f + b) / 2 + ((f - b) / 2) * c * q + (c > 0 ? face(x, y) * smooth(c / 0.4) : 0)];
  };
  /** The skin's paint at a place (a tint on the skin's own colour, each of red, green and blue at most 1): shade
   *  where a face holds it (the sockets, under the nose, under the lower lip, under the jaw) and warmth where the
   *  blood shows (the cheeks, the nose's tip). A face of one flat colour is a dummy's. */
  const paint = (th: number, y: number): V3 => {
    const p = at(th, y), x = p[0], ax = Math.abs(x), front = smooth(Math.cos(th) / 0.4);
    // (the socket's shade is over the eye, under the brow: under the eye it is a tired face's)
    const shade = front * (0.26 * Math.exp(-(((ax - 0.033) / 0.024) ** 2) - ((y - 0.014) / 0.01) ** 2) * smooth((y - 0.001) / 0.008) + 0.26 * Math.exp(-((x / 0.014) ** 2) - ((y + 0.0445) / 0.006) ** 2) + 0.16 * Math.exp(-((x / 0.022) ** 2) - ((y + 0.0795) / 0.006) ** 2)) + 0.3 * smooth((-0.096 - y) / 0.012);
    const warm = front * ((0.38 + 0.2 * fem) * Math.exp(-(((ax - 0.044) / 0.02) ** 2) - ((y + 0.022) / 0.017) ** 2) + 0.35 * Math.exp(-((x / 0.012) ** 2) - ((y + 0.03) / 0.01) ** 2));
    const k = 1 - shade;
    return [k, k * (1 - 0.2 * warm), k * (1 - 0.25 * warm)];
  };
  const turnOf = (x: number, y: number): number => { let lo = -Math.PI / 2, hi = Math.PI / 2; for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (at(m, y)[0] < x) lo = m; else hi = m; } return (lo + hi) / 2; };
  const front = (x: number, y: number): { p: V3; n: V3; th: number } => {
    const e = 0.0015, th = turnOf(x, y), on = (dx: number, dy: number) => at(turnOf(x + dx, y + dy), y + dy);
    return { p: at(th, y), n: norm(cross(sub(on(e, 0), on(-e, 0)), sub(on(0, e), on(0, -e)))), th };
  };
  /** the jaw's share of a place: under the lips' line in front (the upper lip the head's, the lower the jaw's), the
   *  line rising to the hinge at the ear and the change wider there, none behind the ear */
  const jaw = (th: number, y: number): number => {
    const a = Math.abs(th), line = FEATURES.mouth.y + (FEATURES.hinge - FEATURES.mouth.y) * smooth((a - 0.3) / 1.25), band = 0.003 + 0.03 * smooth((a - 0.28) / 0.6);
    return smooth((line - y) / band + 0.5) * (1 - smooth((a - 1.5) / 0.5));
  };
  return { at, front, jaw, paint };
}
/** the paint on the face's own pieces: the ears, the lid over an eye and the lid under it */
export const PAINT = { ear: [1, 0.88, 0.85] as V3, lid: [0.9, 0.86, 0.86] as V3, under: [0.97, 0.93, 0.92] as V3 };

/** the skin's own rows (heights: close through the lips and the face, wider over the skull) and columns (angles:
 *  close across the nose and the eyes, wider round the back) */
const ROWS = (() => {
  const r = [-0.109, -0.107, -0.103, -0.098, -0.093, -0.088];
  for (let i = 0; i < 16; i++) r.push(-0.083 + i * 0.002);
  for (let i = 0; i <= 28; i++) r.push(-0.05 + i * 0.0032);
  r.push(0.048, 0.057, 0.066, 0.076, 0.086, 0.095, 0.103, 0.11, 0.1155, 0.1195, 0.1222, CROWN);
  return r;
})();
const COLS = (() => {
  const half: number[] = [];
  for (let i = 1; i <= 8; i++) half.push(i * 0.036);
  for (let i = 0; i < 10; i++) half.push(0.33 + i * 0.058);
  // (close on round the cheek and the jaw to behind the ear: its facets showed along the jaw; wide behind)
  const from = half[half.length - 1], ear = 2.05;
  for (let i = 1; i <= 14; i++) half.push(from + ((ear - from) * i) / 14);
  for (let i = 1; i < 7; i++) half.push(ear + ((Math.PI - ear) * i) / 7);
  return [0, ...half, Math.PI, ...half.map((a) => -a).reverse()];
})();

/** The hair: how many columns round the head; how far it stands off the skull at its edge and over the head, by
 *  style; where "out" is measured from; long hair: the column its curtain starts at (counted from the back), the
 *  height it goes free of the head, its locks and where they end. */
export const HAIR = {
  round: 96, edge: { short: 0.0045, tied: 0.0035, long: 0.0045 }, thick: { short: 0.011, tied: 0.0095, long: 0.012 }, middle: [0, 0.03, -0.004] as V3, sweep: 0.008,
  long: { from: 31, join: 0.02, free: -0.03, locks: 3.5, tip: -0.33 },
};
/** A cut (the owner, 2026-11-20: "lets also add the wardrobe task to build more hairstyles too"): the hair's cap by
 *  one of three rules (a short cut's: swept to a side, combed, more of it over the forehead; a tied one's: plain; a
 *  long one's: parted, its edge from the temple back as thick as the hair, where its curtain goes on), with its own
 *  hairline, how far it stands off the skull at its edge and over the head, the sweep of its edge over the forehead,
 *  its quiff and its comb's grooves; and what only some have: `lumps` (m: tousled hair), `round` (the hair's body
 *  filling out over this much of the way up from its edge, where every other cut's has by three tenths: a ball of
 *  it), a `ridge` over the head's middle from the forehead to the nape (its height, its half-width in metres: a
 *  mohawk), a `curtain` hanging
 *  from the cap's edge (where its locks end, how far it is drawn in round the neck and back onto the shoulders, of a
 *  long head of hair's; how many locks), a `tail` from a band at the back, a `bun` there. A bald head has no cut. */
export interface Cut {
  cap: "short" | "tied" | "long"; line: [number, number][]; edge: number; thick: number; sweep: number; quiff: number; comb: number;
  lumps?: number; round?: number; ridge?: [number, number]; curtain?: { tip: number; draw: number; back: number; locks: number }; tail?: boolean; bun?: boolean;
}
const turnAt = (i: number) => -Math.PI + (i / HAIR.round) * Math.PI * 2;
/** A style's hairline: the hair's lower edge at an angle from the face's middle (0) to the back (pi), as knots joined
 *  smoothly: the forehead, the temple, a sideburn before the ear, over the ear, down to the nape. Long hair falls
 *  from its parting over the forehead's corners, and from the temple back its edge is where its curtain goes on. */
const JOIN = Math.PI - HAIR.long.from * ((Math.PI * 2) / HAIR.round);
const HAIRLINE: Record<"short" | "tied" | "long" | "fringe", [number, number][]> = {
  short: [[0, 0.071], [0.75, 0.066], [1.08, 0.03], [1.27, -0.012], [1.42, -0.012], [1.56, 0.017], [1.86, 0.017], [2.25, -0.066], [Math.PI, -0.072]],
  tied: [[0, 0.066], [0.75, 0.06], [1.1, 0.03], [1.3, 0.006], [1.42, 0.006], [1.56, 0.02], [1.86, 0.02], [2.25, -0.058], [Math.PI, -0.064]],
  long: [[0, 0.079], [0.5, 0.064], [0.85, 0.04], [JOIN, HAIR.long.join], [Math.PI, HAIR.long.join]],
  // (a fringe: the hair down over the forehead to above the brows, and from the temple back as long hair's)
  fringe: [[0, 0.05], [0.5, 0.046], [0.85, 0.034], [JOIN, HAIR.long.join], [Math.PI, HAIR.long.join]],
};
const SHORT: Cut = { cap: "short", line: HAIRLINE.short, edge: HAIR.edge.short, thick: HAIR.thick.short, sweep: HAIR.sweep, quiff: 0.008, comb: 0.0014 };
const TIED: Cut = { cap: "tied", line: HAIRLINE.tied, edge: HAIR.edge.tied, thick: HAIR.thick.tied, sweep: 0, quiff: 0, comb: 0.0014 };
const LONG: Cut = { cap: "long", line: HAIRLINE.long, edge: HAIR.edge.long, thick: HAIR.thick.long, sweep: 0, quiff: 0, comb: 0 };
/** The cuts. The first three are every player's hair as it was, to the number. */
export const CUTS: Record<Exclude<HairStyle, "bald">, Cut> = {
  short: SHORT,
  tied: { ...TIED, tail: true },
  long: { ...LONG, curtain: { tip: HAIR.long.tip, draw: 1, back: 1, locks: HAIR.long.locks } },
  // cropped close all over: a few millimetres of it, no sweep, no comb
  buzz: { ...TIED, line: HAIRLINE.short, edge: 0.002, thick: 0.0042, comb: 0 },
  // short at the sides and a tall wave of it up and back off the forehead
  quiff: { ...SHORT, thick: 0.0125, quiff: 0.03 },
  // a mop: a fringe, tousled, over the ears and down to the collar
  shag: { ...LONG, line: HAIRLINE.fringe, thick: 0.016, lumps: 0.0045, curtain: { tip: -0.125, draw: 0.3, back: 0.45, locks: 5 } },
  // straight to the chin, hardly drawn in at all
  bob: { ...LONG, thick: 0.0125, curtain: { tip: -0.118, draw: 0.12, back: 0.3, locks: 2 } },
  // to the shoulders
  shoulder: { ...LONG, curtain: { tip: -0.215, draw: 0.7, back: 0.8, locks: 3 } },
  // a round head of curls, standing well off the skull all over (no curl is drawn: the head's mesh is too coarse
  // for one)
  afro: { ...TIED, edge: 0.012, thick: 0.05, comb: 0, round: 0.62 },
  // the sides cropped to the skin and a ridge over the middle, forehead to nape
  mohawk: { ...TIED, line: HAIRLINE.short, edge: 0.0018, thick: 0.003, comb: 0, ridge: [0.062, 0.017] },
  // tied up and wound into a ball at the back of the head
  bun: { ...TIED, bun: true },
};
/** Whether a head of hair hangs from the hair's two bones (and swings as the head moves): a curtain, or a tail. */
export const hairHangs = (style: HairStyle): boolean => style !== "bald" && (!!CUTS[style].curtain || !!CUTS[style].tail);
/** (short hair is swept to a side: its edge over the forehead is higher on one and lower on the other) */
const hairlineOf = (cut: Cut) => (th: number): number => {
  const k = cut.line, a = Math.abs(th);
  let i = 0;
  while (i < k.length - 2 && a > k[i + 1][0]) i++;
  return k[i][1] + (k[i + 1][1] - k[i][1]) * smooth((a - k[i][0]) / (k[i + 1][0] - k[i][0])) + (cut.cap === "short" ? cut.sweep * Math.sin(th * 1.7) * bump(th, 0, 0.95) : 0);
};

const place = (p: V3, yaw = 0, pitch = 0, roll = 0) => new Matrix4().makeTranslation(p[0], p[1], p[2]).multiply(new Matrix4().makeRotationY(yaw)).multiply(new Matrix4().makeRotationX(pitch)).multiply(new Matrix4().makeRotationZ(roll));
const sized = (x: number, y: number, z: number) => new Matrix4().makeScale(x * HEAD_SCALE, y * HEAD_SCALE, z * HEAD_SCALE);

/** A head built into a skin: at `H` (the rest's head joint), on the bones given. */
export function buildHead(skin: Skin, M: PersonMaterials, look: { fem: boolean; hair: HairStyle }, H: V3, bone: { head: number; jaw: number; hair1: number; hair2: number }): void {
  const fem = look.fem ? 1 : 0, S = headShape(fem), F = FEATURES;
  const P = (v: V3): V3 => [H[0] + v[0] * HEAD_SCALE, H[1] + v[1] * HEAD_SCALE, H[2] + v[2] * HEAD_SCALE];
  const mid = P(HAIR.middle), head: W = [[bone.head, 1]];

  // ---- the skull and the face in it
  skin.sheet(M.skin, COLS.length, ROWS.length, (i, j) => { const w = S.jaw(COLS[i], ROWS[j]); return { p: P(S.at(COLS[i], ROWS[j])), w: [[bone.head, 1 - w], [bone.jaw, w]], c: S.paint(COLS[i], ROWS[j]) }; }, { loop: true, mid });

  for (const s of [-1, 1]) {
    // an ear, its top leaning back
    const e = S.at((s * Math.PI) / 2, F.ear.y);
    skin.rigid(M.skin, new SphereGeometry(1, 12, 10), bone.head, place(P([e[0] + s * 0.001, e[1], e[2] - F.ear.back]), s * 0.32, -0.16).multiply(sized(0.0075, 0.022, 0.0135)), PAINT.ear);
    // an eye sunk in its socket, in layers on one ball: its white; on the white's own surface, each a little
    // further out than the one under it, a coloured glossy iris, a pupil, the light in it (a small bright spot up
    // and to one side of the pupil, the same side in both eyes); the ball's top the upper lid and its bottom the
    // lower, cut straight across; a dark lash line along the upper lid's edge
    const E = F.eye, big = 1 + 0.08 * fem, eye = S.front(s * E.x, E.y), yaw = Math.atan2(eye.n[0], eye.n[2]), pitch = -Math.asin(eye.n[1]), c = add(eye.p, eye.n, -E.sink);
    const frame = place(P(c), yaw, pitch), Wd = E.w * big, Ht = E.h * big, behind = P(add(c, eye.n, -0.03));
    const inEye = (x: number, y: number, z: number): V3 => { const v = new Vector3(x * HEAD_SCALE, y * HEAD_SCALE, z * HEAD_SCALE).applyMatrix4(frame); return [v.x, v.y, v.z]; };
    const onBall = (x: number, y: number, k: number): V3 => inEye(x, y, E.d * k * Math.sqrt(Math.max(0, 1 - (x / Wd) ** 2 - (y / Ht) ** 2)));
    skin.rigid(M.white, new SphereGeometry(1, 16, 10), bone.head, frame.clone().multiply(sized(Wd, Ht, E.d)));
    const disc = (mat: PersonMaterials[keyof PersonMaterials], r: number, k: number, x = 0, y = 0) => skin.sheet(mat, 16, 4, (i, j) => { const t = (i / 16) * Math.PI * 2, q = (r * j) / 3; return { p: onBall(x + q * Math.cos(t), y + q * Math.sin(t), k), w: head }; }, { loop: true, mid: behind });
    disc(M.iris, E.iris * big, 1.04); disc(M.eye, E.pupil * big, 1.07); disc(M.white, 0.0017, 1.1, E.iris * 0.36 * big, E.iris * 0.4 * big);
    // (a band of the ball between two heights, as shares of its own: 1 its top, -1 its bottom)
    const band = (mat: PersonMaterials[keyof PersonMaterials], from: number, to: number, k: number, tint?: V3) => skin.sheet(mat, 13, 6, (i, j) => { const v = from + ((to - from) * j) / 5, r = Math.sqrt(Math.max(0, 1 - v * v)), t = (i / 12) * Math.PI; return { p: inEye(Wd * k * r * Math.cos(t), Ht * k * v, E.d * k * r * Math.sin(t)), w: head, c: tint }; }, { mid: behind });
    const edge = 1 - 2 * E.lid, lash = (E.lash * (1 + 0.7 * fem)) / E.h;
    band(M.skin, edge, 1, 1.14, PAINT.lid); band(M.skin, -1, -(1 - 2 * E.under), 1.14, PAINT.under); band(M.eye, edge - lash, edge + 0.1, 1.18);
    // a brow along the ridge: thick by the nose, thin at its end, raised a little in its middle
    const Bq = F.brow, nb = 11, thick = Bq.thick * (1 - 0.25 * fem), arch = Bq.arch + 0.0008 * fem, lift = 0.0008 * fem;
    skin.sheet(M.brow, nb, 3, (i, j) => {
      const u = i / (nb - 1), x = s * (Bq.from + (Bq.to - Bq.from) * u), yc = Bq.y + lift + arch * Math.sin(Math.PI * (0.1 + 0.75 * u)) - 0.003 * u * u;
      const f = S.front(x, yc + (j - 1) * thick * (1 - 0.72 * u) * Math.min(1, 0.35 + 3 * u));
      return { p: P(add(f.p, f.n, j === 1 ? 0.0017 : 0.0002)), w: head };
    }, { mid });
  }

  // ---- the mouth: the line between the lips, its upper edge the head's and its lower the jaw's, so it opens as the
  // jaw drops (its ends go with the skin they lie on)
  const Mo = F.mouth, nm = 17, wide = Mo.wide * (1 - 0.06 * fem), lineAt = (u: number) => Mo.y + Mo.smile * u * u;
  const jawAt = (f: { th: number; p: V3 }, own: number, u: number): W => { const w = own + (S.jaw(f.th, f.p[1]) - own) * u ** 4; return [[bone.head, 1 - w], [bone.jaw, w]]; };
  skin.sheet(M.mouth, nm, 3, (i, j) => {
    const u = (i / (nm - 1)) * 2 - 1, f = S.front(u * wide, lineAt(u) + (1 - j) * (Mo.tall * (1 - u * u) ** 0.6 + 0.0002));
    return { p: P(add(f.p, f.n, j === 1 ? 0.0011 : 0.0006)), w: jawAt(f, j / 2, u) };
  }, { mid });
  // the lips, a shade off the skin: the upper (a dip in its middle) the head's, the lower the jaw's
  for (const [way, tall] of [[1, Mo.upper * (1 + 0.3 * fem)], [-1, Mo.lower * (1 + 0.25 * fem)]]) skin.sheet(M.lip, nm, 3, (i, j) => {
    const u = (i / (nm - 1)) * 2 - 1, h = tall * (1 - u * u) ** 0.75 * (way > 0 ? 1 - 0.16 * bump(u, 0, 0.22) : 1);
    const f = S.front(u * wide * 0.96, lineAt(u) + way * (j / 2) * h);
    return { p: P(add(f.p, f.n, j === 1 ? 0.0005 : 0.0002)), w: jawAt(f, way > 0 ? 0 : 1, u) };
  }, { mid });

  // ---- the hair: from its hairline up to the crown, standing off the skull (out from the head's middle) by its
  // thickness; its first row is under the skin, so its edge has a body
  // (a bald head: none)
  if (look.hair === "bald") return;
  const cut = CUTS[look.hair], kind = cut.cap, line = hairlineOf(cut), nh = HAIR.round, rise = [0, 0, 0.05, 0.12, 0.22, 0.34, 0.48, 0.62, 0.75, 0.86, 0.94, 0.985, 1], L = HAIR.long;
  const off = (p: V3, t: number): V3 => add(p, norm(sub(p, HAIR.middle)), t);
  const T = cut.thick;
  const thickAt = (a: number, s: number): number => {
    // short hair: more of it over the forehead, less at the sides; long hair: a parting from the forehead to the crown
    if (kind === "long") return T - 0.005 * bump(a, 0, 0.07) * (1 - smooth((s - 0.75) / 0.25));
    return T - (kind === "short" ? 0.003 * smooth((a - 0.9) / 0.5) * (1 - s) : 0);
  };
  // (short hair has more of itself over the forehead, on the side it is swept to)
  const quiff = (th: number, s: number) => (kind === "short" ? cut.quiff * bump(th, 0.35, 0.8) * bump(s, 0.3, 0.3) * (1 - s) : 0);
  // (a ridge over the head's middle, of one width from the forehead over the crown to the nape: by how far a point
  // of the skull is from the head's middle plane; lower at its two ends)
  const ridge = (x: number, s: number) => (cut.ridge ? cut.ridge[0] * bump(x, 0, cut.ridge[1]) * (0.5 + 0.5 * smooth(s / 0.3)) : 0);
  // (how far up from its edge the hair's body has filled out)
  const full = cut.round ?? 0.3;
  // (tousled hair, a curl's: lumps all over it)
  const lumps = (th: number, s: number) => (cut.lumps ? cut.lumps * (Math.sin(7 * th + 9 * s + 1.3) * Math.sin(5 * th - 13 * s) + 0.6 * Math.sin(17 * th + 5 * s)) * smooth(s / 0.12) : 0);
  // (long hair's edge, from the temple back, is as thick as the hair: its curtain goes on from there)
  const joins = (a: number) => kind === "long" && a >= Math.PI - (L.from + 0.5) * ((Math.PI * 2) / nh);
  const edgeAt = (a: number) => cut.edge + (kind === "long" ? (T - cut.edge) * smooth((a - 0.95) / 0.16) : 0);
  skin.sheet(M.hair, nh, rise.length, (i, j) => {
    const th = turnAt(i), a = Math.abs(th), s = rise[j], y = line(th) + (CROWN - line(th)) * s, E = edgeAt(a);
    const comb = kind === "long" ? 0 : cut.comb * Math.sin(12 * th + 4 * s) * smooth(s / 0.15) * (1 - smooth((s - 0.8) / 0.2));
    const at = S.at(th, y);
    return { p: P(off(at, j === 0 && !joins(a) ? -0.003 : E + (thickAt(a, s) - E) * smooth(s / full) + quiff(th, s) + comb + ridge(at[0], s) + lumps(th, s))), w: head };
  }, { loop: true, mid, join: "hair" });

  /** hanging hair's bones at a height: the head's down to under the ear, then the hair's first, then its second */
  const hang = (y: number, from = -0.07): W => {
    const a = smooth((from - y) / 0.08), b = smooth((-0.17 - y) / 0.1);
    return b > 0 ? [[bone.hair1, 1 - b], [bone.hair2, b]] : [[bone.head, 1 - a], [bone.hair1, a]];
  };
  if (cut.curtain) {
    const C = cut.curtain;
    // the curtain: on from the cap's edge round the back of the head (the same places, so the two are one surface),
    // down the head, then free of it: drawn in behind the shoulders and onto the back, parting into locks that end
    // each at its own length. A body with an outside and an inside, closed at its ends.
    const na = L.from * 2 + 1, vs = [0, 0.06, 0.12, 0.18, 0.24, 0.32, 0.4, 0.48, 0.56, 0.64, 0.72, 0.8, 0.88, 0.95, 1];
    const lockOf = (c: number) => 0.5 + 0.5 * Math.cos(2 * Math.PI * C.locks * c);
    const tipOf = (c: number) => C.tip + 0.028 * (1 - lockOf(c)) + 0.012 * Math.sin(Math.round(c * C.locks) * 12.9898 + 4.1);
    const fall = (th: number, y: number, t: number): V3 => {
      if (y >= L.free) return off(S.at(th, y), t);
      const q = 1 - 0.55 * C.draw * smooth((L.free - 0.01 - y) / 0.13), p = off(S.at(Math.sign(th) * (Math.PI - (Math.PI - Math.abs(th)) * q), L.free), t);
      return [p[0] * (1 - 0.18 * C.back * smooth((-0.2 - y) / 0.14)), y, p[2] - 0.026 * C.back * smooth((L.free - y) / 0.15) - 0.012 * C.back * smooth((-0.18 - y) / 0.15)];
    };
    skin.sheet(M.hair, na * 2, vs.length, (i, j) => {
      const inner = i >= na, k = inner ? L.from - (i - na) : i - L.from, th = turnAt(k <= 0 ? -k : nh - k), c = k / L.from, v = vs[j], y = L.join + (tipOf(c) - L.join) * v;
      const body = 0.013 - 0.005 * smooth((-0.1 - y) / 0.2), out = T + 0.0045 * smooth((L.join - y) / 0.12) * (lockOf(c) - 0.6);
      return { p: P(fall(th, y, j === vs.length - 1 ? out - body / 2 : inner ? out - body : out)), w: hang(y) };
    }, { loop: true, mid: P([0, -0.15, -0.06]), join: "hair" });
  }
  if (cut.tail) {
    // the tail: from its band at the back of the head, out and down
    const path: [V3, number][] = [[[0, 0.045, -0.108], 0.012], [[0, 0.04, -0.132], 0.02], [[0, 0.01, -0.15], 0.027], [[0, -0.05, -0.152], 0.028], [[0, -0.12, -0.146], 0.025], [[0, -0.19, -0.14], 0.02], [[0, -0.25, -0.137], 0.013], [[0, -0.285, -0.136], 0.005], [[0, -0.292, -0.136], 0]];
    const nt = 14;
    skin.sheet(M.hair, nt, path.length, (i, j) => {
      const [c, r] = path[j], d = norm(sub(path[Math.min(path.length - 1, j + 1)][0], path[Math.max(0, j - 1)][0])), back = norm(cross([1, 0, 0], d)), a = (i / nt) * Math.PI * 2;
      return { p: P(add(add(c, [1, 0, 0], Math.cos(a) * r), back, Math.sin(a) * r * (1 + 0.06 * Math.sin(a * 5)))), w: hang(c[1], -0.02) };
    }, { loop: true, mid: P([0, -0.1, -0.14]) });
    skin.rigid(M.belt, new SphereGeometry(1, 12, 8), bone.head, place(P([0, 0.043, -0.121]), 0, 0.2).multiply(sized(0.022, 0.022, 0.008)));
  }
  if (cut.bun) {
    // the bun: a ball of hair on its band, at the back of the head and a little up
    skin.rigid(M.hair, new SphereGeometry(1, 16, 12), bone.head, place(P([0, 0.07, -0.118]), 0, 0.5).multiply(sized(0.037, 0.034, 0.033)));
    skin.rigid(M.belt, new SphereGeometry(1, 12, 8), bone.head, place(P([0, 0.062, -0.1]), 0, 0.5).multiply(sized(0.024, 0.024, 0.008)));
  }
}
