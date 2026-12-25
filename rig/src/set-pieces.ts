// The rest of the stage's objects, rebuilt (the fidelity pass, 2026-11-20; the owner: "lets go ahead and build the
// rest!"): the keys and the synth, the grand, the mic stands and their mics, the stool, the decks the band stands on,
// the flown PA and the subs, the DJ's booth. As src/set-detail.ts's guitars and amps: the same pieces in the same
// places and sizes as src/stage.ts draws them, so the players' hands (performer.ts KEYS, DJ, the singer's mic), the
// layout, the booth's LEDs (booth-decks.ts DECKS, booth-screen.ts BOOTH) and what a laser stops on are unchanged.
//
//   the decks        black-painted boards with their seams and scuffs, an edge of aluminium, a pleated skirt; a cross
//                    of tape at each player's mark
//   a keyboard       a case on an X stand, its keys a bed with their picture (the gaps and the black keys painted,
//                    which a far shot reads) and the black keys standing on it up close, a panel of knobs and a small
//                    display, wheels at its low end; a synth a second, shorter one on arms over the first
//   the grand        a rim cut from its outline, hollow: inside it the gold frame and the strings; the lid open
//                    toward the house on its prop, the keys and their red felt, a music desk, three legs on casters,
//                    the pedals' lyre, a bench
//   a mic stand      a cast base, a tube with its clutch, a clip; a boom on a tripod with its arm and counterweight;
//                    the mic a tapered handle and a ball of steel mesh
//   the PA           each box narrower toward its back with a mesh face, hung in a curve from a frame on two hoists;
//                    the subs as cabinets with mesh
//   the booth        the table with its dark face (the LED screen is drawn on it), two players with their platters and
//                    screens, a mixer with its knobs and faders, a laptop, a pair of headphones
import { BoxGeometry, Group, Mesh, Shape, Vector2, type BufferGeometry, type Material, type Matrix4 } from "three";
import { Parts, frame, local, outline, type V3 } from "./prop-geo";
import { cab, tripod, type SetDetailMaterials } from "./set-detail";
import { micParts, SET, type Gear, type StageSet } from "./stage";

/** The mic's length from its back to its head's far side, and its head's radius. */
export const MIC_SIZE = { length: 0.15, head: 0.025 };
/** The decks: a board's picture a tile this wide, the skirt's pleats a tile this wide. */
export const DECK = { tile: 2.4, pleats: 0.5, top: 0.035 };

const scaleUv = (g: BufferGeometry, by: (u: number, v: number, i: number) => [number, number]): BufferGeometry => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const [u, v] = by(uv.getX(i), uv.getY(i), i); uv.setXY(i, u, v); } return g; };

/** A keyboard's keys in a frame whose +x is its low end and whose -z is its player's side, their tops at y 0.012:
 *  `whites` white keys along `len`, `deep` from front to back, the first white key the note `from` (0 a C to 6 a B).
 *  The bed carries their picture (`bed`); the black keys stand on it as small detail. */
export function keysBed(P: Parts, M: SetDetailMaterials, f: Matrix4, bed: Material, len: number, deep: number, whites: number, from: number): void {
  P.add(bed, scaleUv(new BoxGeometry(len, 0.012, deep), (u, v) => [1 - u, 1 - v]), f.clone().multiply(frame(0, 0.006, 0)));
  const w = len / whites;
  for (let j = 0; j + 1 < whites; j++) {
    if (![0, 1, 3, 4, 5].includes((from + j) % 7)) continue;   // a black key after a C, a D, an F, a G and an A
    P.box(M.black, f.clone().multiply(frame(len / 2 - (j + 1) * w, 0.0165, deep * 0.19)), w * 0.58, 0.009, deep * 0.62, { round: 0.002, fine: true });
  }
}
/** Which white keys of a keyboard have a black key after them (the picture's painter asks the same). */
export const blackAfter = (from: number, j: number): boolean => [0, 1, 3, 4, 5].includes((from + j) % 7);

/** A keyboard: its case, its keys toward its player (-z), a panel behind them. `whites`/`from`: its keys. */
function keyboard(P: Parts, M: SetDetailMaterials, t: Matrix4, bed: Material, whites: number, from: number): void {
  P.box(M.keysCase, t.clone().multiply(frame(0, 0.05, 0)), 1.25, 0.1, 0.34, { round: 0.012 });
  keysBed(P, M, t.clone().multiply(frame(0, 0.1, -0.08)), bed, 1.12, 0.13, whites, from);
  P.box(M.steel, t.clone().multiply(frame(0, 0.1005, 0.075)), 1.2, 0.002, 0.17, {});
  // the panel: a small display, a row of knobs either side of it, sliders, the wheels at the low end
  P.box(M.lcd, t.clone().multiply(frame(0, 0.1025, 0.085)), 0.16, 0.002, 0.055, { fine: true });
  for (const s of [-1, 1]) for (let k = 0; k < 5; k++) { const x = s * (0.16 + k * 0.075); P.tube(M.knob, [x, 0.101, 0.1], [x, 0.116, 0.1], 0.011, { f: t, r2: 0.009, seg: 10, fine: true }); P.box(M.knob, t.clone().multiply(frame(x, 0.105, 0.04)), 0.012, 0.01, 0.022, { round: 0.002, fine: true }); }
  for (const dx of [0, 0.045]) P.tube(M.knob, [0.585 - dx - 0.012, 0.1, -0.085], [0.585 - dx + 0.012, 0.1, -0.085], 0.02, { f: t, seg: 12, fine: true });
}

/** One of the rest of the set's pieces, into `P` (a kind this does not draw: nothing). */
export function restPiece(P: Parts, M: SetDetailMaterials, g: Gear, set: StageSet): void {
  const f = frame(g.at[0], g.at[1], g.at[2], g.yaw);
  switch (g.kind) {
    case "platform": case "riser": case "booth-riser": {
      const [w, h, d] = g.size!, skirtH = h - DECK.top;
      // the skirt: its pleats a tile every half metre round it; the boards on it, a tile every DECK.tile; the edge
      const skirt = new BoxGeometry(w, skirtH, d), n = skirt.attributes.normal;
      P.add(M.skirt, scaleUv(skirt, (u, v, i) => [u * ((Math.abs(n.getZ(i)) > 0.5 ? w : d) / DECK.pleats), v]), f.clone().multiply(frame(0, skirtH / 2, 0)));
      P.add(M.deck, scaleUv(new BoxGeometry(w + 0.02, DECK.top, d + 0.02), (u, v) => [(u * (w + 0.02)) / DECK.tile, (v * (d + 0.02)) / DECK.tile]), f.clone().multiply(frame(0, h - DECK.top / 2, 0)));
      for (const s of [-1, 1]) {
        P.box(M.steel, f.clone().multiply(frame(0, h - 0.02, s * (d / 2 + 0.012))), w + 0.03, 0.042, 0.005, { fine: true });
        P.box(M.steel, f.clone().multiply(frame(s * (w / 2 + 0.012), h - 0.02, 0)), 0.005, 0.042, d + 0.03, { fine: true });
      }
      // a cross of tape at each player's mark on it
      for (const m of Object.values(set.marks)) {
        if (!m || Math.abs(m.at[1] - (g.at[1] + h)) > 1e-6 || Math.abs(m.at[0] - g.at[0]) > w / 2 || Math.abs(m.at[2] - g.at[2]) > d / 2) continue;
        for (const turn of [Math.PI / 4, -Math.PI / 4]) P.box(M.tape, frame(m.at[0], m.at[1] + 0.0008, m.at[2] - 0.12, turn), 0.13, 0.0012, 0.024, { fine: true });
      }
      break;
    }
    case "mic": case "boom": {
      const aim: V3 = g.aim ?? [0, 1.54, -0.07], { top, end } = micParts(aim, g.kind);
      if (g.kind === "mic") {
        // a cast base, the tube in two with its clutch, the clip's arm to the mic's back
        P.lathe(M.tolex, f, [[0.001, 0], [0.13, 0], [0.135, 0.006], [0.125, 0.016], [0.05, 0.028], [0.02, 0.034], [0.001, 0.034]], { seg: 24 });
        P.tube(M.chrome, [0, 0.03, 0], [0, top[1] * 0.56, 0], 0.011, { f, seg: 10 });
        P.tube(M.chrome, [0, top[1] * 0.56, 0], top, 0.008, { f, seg: 10 });
        P.tube(M.black, [0, top[1] * 0.56 - 0.03, 0], [0, top[1] * 0.56 + 0.03, 0], 0.0165, { f, seg: 12, fine: true });
      } else {
        // a tripod, the tube, a clutch at its top, the boom through it with its counterweight behind
        tripod(P, M, f, 0.3, 0.3);
        P.tube(M.chrome, [0, 0.06, 0], [0, top[1] * 0.6, 0], 0.0115, { f, seg: 10 });
        P.tube(M.chrome, [0, top[1] * 0.6, 0], top, 0.0085, { f, seg: 10 });
        P.tube(M.black, [0, top[1] * 0.6 - 0.025, 0], [0, top[1] * 0.6 + 0.025, 0], 0.017, { f, seg: 12, fine: true });
        const d = [end[0] - top[0], end[1] - top[1], end[2] - top[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, back: V3 = [top[0] - (d[0] / l) * 0.24, top[1] - (d[1] / l) * 0.24, top[2] - (d[2] / l) * 0.24];
        P.tube(M.chrome, back, end, 0.0075, { f, seg: 8 });
        P.tube(M.black, back, [top[0] - (d[0] / l) * 0.16, top[1] - (d[1] / l) * 0.16, top[2] - (d[2] / l) * 0.16], 0.016, { f, seg: 10 });
      }
      P.ball(M.black, top, 0.017, { f });
      P.tube(M.black, top, end, 0.006, { f, seg: 8 });
      if (!g.bare) micInto(P, M, end, aim, f);
      break;
    }
    case "keys": case "synth": {
      // an X stand: two crossed tubes on a pivot, a foot bar and an arm under the board at each end
      for (const s of [-1, 1]) {
        P.tube(M.black, [s * -0.43, 0.03, 0], [s * 0.43, 0.8, 0], 0.014, { f, seg: 8 });
        P.tube(M.black, [s * 0.43, 0.03, -0.24], [s * 0.43, 0.03, 0.24], 0.014, { f, seg: 8 });
        P.tube(M.black, [s * 0.43, 0.8, -0.17], [s * 0.43, 0.8, 0.17], 0.014, { f, seg: 8 });
        for (const z of [-0.24, 0.24]) P.ball(M.rubber, [s * 0.43, 0.03, z], 0.019, { f });
        for (const z of [-0.13, 0.13]) P.box(M.rubber, f.clone().multiply(frame(s * 0.43, 0.816, z)), 0.05, 0.01, 0.05, { round: 0.003, fine: true });
      }
      P.tube(M.chrome, [0, 0.415, -0.02], [0, 0.415, 0.02], 0.022, { f, seg: 12, fine: true });
      keyboard(P, M, f.clone().multiply(frame(0, 0.82, 0)), M.keys76, 45, 2);
      if (g.kind === "synth") {
        for (const s of [-1, 1]) P.rod(M.black, [[s * 0.5, 0.86, 0.12], [s * 0.5, 1.0, 0.2], [s * 0.5, 1.1, 0.22]], 0.013, { f, seg: 8 });
        keyboard(P, M, f.clone().multiply(frame(0, 1.08, 0.22, 0, -0.35)), M.keys61, 36, 0);
      }
      break;
    }
    case "grand": {
      // (its case, lid, legs, desk and bench in the grand's own material: a finish's, src/finishes.ts)
      // the rim: the piano's outline (its straight side upstage, the keys at its -x end), hollow, on its side panels
      const bend: [number, number][] = [[2.0, 0.25], [1.85, 0.6], [1.45, 0.95], [1.1, 1.3], [0.6, 1.5]];
      const path = (inset: number): Shape => {
        const s = new Shape();
        s.moveTo(inset, inset); s.lineTo(1.95 - inset * 0.5, inset);
        s.splineThru(bend.map(([u, v], k) => new Vector2(u - inset * (k < 3 ? 1.1 : 0.4), v - inset * (k < 2 ? 0.2 : 1))));
        s.lineTo(inset, 1.5 - inset); s.closePath();
        return s;
      };
      const flat = (y: number): Matrix4 => f.clone().multiply(frame(-1, y, -0.75, 0, Math.PI / 2));
      const rim = path(0);
      rim.holes.push(path(0.045));
      P.extrude(M.grandCase, flat(0.85), rim, 0.3, { bevel: 0.006, curve: 5 });
      P.extrude(M.grandCase, flat(0.705), path(0.01), 0.02, { curve: 5 });
      // inside it: the frame and the strings, a hand under the rim
      P.extrude(M.harp, flat(0.925), path(0.045), 0.012, { curve: 5, uv: [0, 0, 2, 1.5] });
      // the lid, hinged along the straight side and open toward the house, on its prop
      const lid = f.clone().multiply(frame(0, 1.012, -0.75, 0, -0.55));
      P.extrude(M.grandCase, lid.clone().multiply(frame(-1, 0, 0, 0, Math.PI / 2)), path(-0.012), 0.022, { bevel: 0.005, curve: 5 });
      P.tube(M.grandCase, local(f, 0.52, 1.0, 0.16), local(lid, 0.4, -0.014, 0.93), 0.008, { seg: 8 });
      // the keys (their low end upstage, the pianist's left), the red felt behind them, the fallboard, the cheeks
      const keys = f.clone().multiply(frame(-1.06, 0.738, 0, Math.PI / 2));
      keysBed(P, M, keys, M.keys88, 1.3, 0.16, 52, 5);
      P.box(M.redfelt, keys.clone().multiply(frame(0, 0.014, 0.083)), 1.3, 0.004, 0.008, { fine: true });
      P.box(M.grandCase, f.clone().multiply(frame(-1.04, 0.705, 0)), 0.22, 0.066, 1.44, { round: 0.008 });
      P.box(M.grandCase, f.clone().multiply(frame(-0.965, 0.82, 0)), 0.022, 0.14, 1.34, { round: 0.004 });
      P.box(M.gold, f.clone().multiply(frame(-0.977, 0.79, 0)), 0.002, 0.006, 1.2, { fine: true });
      for (const s of [-1, 1]) P.box(M.grandCase, f.clone().multiply(frame(-1.05, 0.79, s * 0.685)), 0.2, 0.1, 0.07, { round: 0.008 });
      // the music desk, the legs on their casters, the pedals' lyre, the bench
      P.box(M.grandCase, f.clone().multiply(frame(-0.82, 1.12, 0, 0, 0, 0.18)), 0.012, 0.24, 0.62, { round: 0.004 });
      for (const [x, z] of [[-0.85, -0.6], [-0.85, 0.6], [0.85, -0.5]]) {
        P.tube(M.grandCase, [x, 0.07, z], [x, 0.7, z], 0.036, { f, r2: 0.055, seg: 8 });
        P.tube(M.gold, [x, 0.035, z], [x, 0.07, z], 0.024, { f, seg: 10, fine: true });
        P.ball(M.gold, [x, 0.024, z], 0.024, { f });
      }
      P.box(M.grandCase, f.clone().multiply(frame(-0.93, 0.43, 0)), 0.05, 0.5, 0.16, { round: 0.008 });
      P.box(M.grandCase, f.clone().multiply(frame(-0.95, 0.16, 0)), 0.13, 0.07, 0.3, { round: 0.012 });
      for (const z of [-0.085, 0, 0.085]) P.box(M.gold, f.clone().multiply(frame(-1.05, 0.11, z)), 0.11, 0.012, 0.034, { round: 0.005, fine: true });
      P.box(M.vinyl, f.clone().multiply(frame(-1.55, 0.445, 0)), 0.36, 0.07, 0.74, { round: 0.02 });
      P.box(M.grandCase, f.clone().multiply(frame(-1.55, 0.385, 0)), 0.34, 0.05, 0.72, { round: 0.006 });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.box(M.grandCase, f.clone().multiply(frame(-1.55 + sx * 0.145, 0.18, sz * 0.33)), 0.04, 0.36, 0.04, { round: 0.006 });
      break;
    }
    case "stool": {
      // a cushion on a column, a ring for the feet, a turned base
      P.lathe(M.vinyl, f, [[0.001, 0.62], [0.14, 0.62], [0.165, 0.63], [0.172, 0.655], [0.165, 0.675], [0.13, 0.684], [0.001, 0.684]], { seg: 28 });
      P.tube(M.chrome, [0, 0.03, 0], [0, 0.62, 0], 0.02, { f, seg: 12 });
      P.lathe(M.chrome, f, [[0.001, 0], [0.18, 0], [0.185, 0.008], [0.16, 0.02], [0.05, 0.034], [0.022, 0.05], [0.001, 0.05]], { seg: 28 });
      P.lathe(M.chrome, f, Array.from({ length: 9 }, (_, k) => { const a = (-k / 8) * Math.PI * 2; return [0.155 + Math.cos(a) * 0.008, 0.3 + Math.sin(a) * 0.008] as [number, number]; }).reverse(), { seg: 28, fine: true });
      for (const deg of [0, 120, 240]) { const a = (deg * Math.PI) / 180; P.tube(M.chrome, [Math.cos(a) * 0.02, 0.3, Math.sin(a) * 0.02], [Math.cos(a) * 0.155, 0.3, Math.sin(a) * 0.155], 0.005, { f, seg: 6, fine: true }); }
      break;
    }
    case "pa": {
      // a line array: `n` boxes hung from a frame, each a little more tilted toward the house below the last; each
      // narrower toward its back, steel mesh on its face; two hoists up to the roof
      const n = g.n ?? 10, top = SET.pa.top, h = 0.32;
      const box: [number, number][] = [[-0.525, 0.31], [-0.4, -0.31], [0.4, -0.31], [0.525, 0.31]];
      let y = top, ang = 0;
      for (let k = 0; k < n; k++) {
        ang += k < 4 ? 0.01 : 0.05;
        const t = f.clone().multiply(frame(0, y, 0, 0, ang));
        P.extrude(M.tolex, t.clone().multiply(frame(0, -h / 2, 0, 0, Math.PI / 2)), outline(box, true), h - 0.012, { bevel: 0.008 });
        P.add(M.mesh, scaleUv(new BoxGeometry(0.98, h - 0.05, 0.008), (u, v) => [u * 9.8, v * (h - 0.05) * 10]), t.clone().multiply(frame(0, -h / 2, 0.312)));
        for (const s of [-1, 1]) P.box(M.steel, t.clone().multiply(frame(s * 0.5, -h / 2, 0.16)), 0.012, h + 0.02, 0.1, { fine: true });
        y -= h * Math.cos(ang);
      }
      const bar = top + 0.05;
      for (const s of [-1, 1]) { P.box(M.steel, f.clone().multiply(frame(s * 0.5, bar, 0)), 0.05, 0.08, 0.72, { round: 0.006 }); P.box(M.steel, f.clone().multiply(frame(0, bar, s * 0.3)), 1.2, 0.06, 0.05, { round: 0.006 }); }
      for (const s of [-1, 1]) {
        P.tube(M.steel, [s * 0.45, bar + 0.04, 0], [s * 0.45, bar + 2.6, 0], 0.009, { f, seg: 6 });
        P.box(M.tolex, f.clone().multiply(frame(s * 0.45, bar + 0.75, 0)), 0.16, 0.3, 0.2, { round: 0.02 });
      }
      break;
    }
    case "subs":
      for (let k = 0; k < (g.n ?? 2); k++) cab(P, M, f, 1.2, 0.6, 0.8, { y: k * 0.6, tiles: [1, 1], grille: "mesh", handles: "sides", piping: false, margin: [0.05, 0.05, 0.05] });
      break;
    case "booth": {
      // the table: its body, its dark face (the LED screen is drawn over it: booth-screen.ts), its top
      P.box(M.boothBody, f.clone().multiply(frame(0, 0.475, -0.004)), 2.4, 0.95, 0.79, { round: 0.008 });
      P.box(M.black, f.clone().multiply(frame(0, 0.475, 0.4)), 2.3, 0.85, 0.01, {});
      P.box(M.black, f.clone().multiply(frame(0, 0.965, 0)), 2.44, 0.03, 0.84, { round: 0.006 });
      P.box(M.steel, f.clone().multiply(frame(0, 0.965, 0.421)), 2.44, 0.012, 0.004, { fine: true });
      // two players: a body, its platter inside the ring of LEDs, a screen tipped toward the DJ, its buttons
      for (const s of [-1, 1]) {
        const x = s * 0.55;
        P.box(M.black, f.clone().multiply(frame(x, 1.03, -0.1)), 0.34, 0.1, 0.42, { round: 0.012 });
        P.lathe(M.steel, f.clone().multiply(frame(x, 1.08, -0.13)), [[0.001, 0], [0.112, 0], [0.116, 0.004], [0.116, 0.012], [0.108, 0.016], [0.001, 0.016]], { seg: 32 });
        P.lathe(M.black, f.clone().multiply(frame(x, 1.0962, -0.13)), [[0.001, 0], [0.062, 0], [0.06, 0.002], [0.001, 0.002]], { seg: 24, fine: true });
        P.box(M.lcd, f.clone().multiply(frame(x, 1.094, -0.275, 0, 0.5)), 0.2, 0.004, 0.056, { fine: true });
        P.box(M.black, f.clone().multiply(frame(x, 1.088, -0.28, 0, 0.5)), 0.23, 0.014, 0.075, { round: 0.004 });
        for (const z of [-0.03, -0.08]) P.tube(M.knob, [x - 0.145, 1.08, z], [x - 0.145, 1.087, z], 0.015, { f, seg: 12, fine: true });
        P.box(M.steel, f.clone().multiply(frame(x + 0.145, 1.082, -0.1)), 0.012, 0.004, 0.14, { fine: true });
        P.box(M.knob, f.clone().multiply(frame(x + 0.145, 1.088, -0.08)), 0.022, 0.012, 0.012, { round: 0.003, fine: true });
      }
      // the mixer: knobs down either side of its meters, the faders, the crossfader
      P.box(M.black, f.clone().multiply(frame(0, 1.03, -0.1)), 0.34, 0.1, 0.42, { round: 0.01 });
      P.box(M.steel, f.clone().multiply(frame(0, 1.0805, -0.1)), 0.32, 0.002, 0.4, {});
      for (const x of [-0.125, 0.125]) for (let k = 0; k < 5; k++) P.tube(M.knob, [x, 1.081, -0.275 + k * 0.045], [x, 1.094, -0.275 + k * 0.045], 0.009, { f, r2: 0.0075, seg: 10, fine: true });
      for (const x of [-0.125, -0.045, 0.045, 0.125]) { P.box(M.black, f.clone().multiply(frame(x, 1.0818, 0.02)), 0.006, 0.002, 0.08, { fine: true }); P.box(M.knob, f.clone().multiply(frame(x, 1.089, 0.02 + x * 0.12)), 0.018, 0.012, 0.011, { round: 0.002, fine: true }); }
      P.box(M.black, f.clone().multiply(frame(0, 1.0818, 0.09)), 0.1, 0.002, 0.006, { fine: true });
      P.box(M.knob, f.clone().multiply(frame(0.012, 1.089, 0.09)), 0.011, 0.012, 0.018, { round: 0.002, fine: true });
      // the laptop (its screen's picture is booth-decks.ts's, on the lid's inside), and a pair of headphones
      P.box(M.tolex, f.clone().multiply(frame(0.95, 0.989, -0.12)), 0.34, 0.018, 0.24, { round: 0.006 });
      P.box(M.black, f.clone().multiply(frame(0.95, 0.9985, -0.13)), 0.29, 0.002, 0.11, { fine: true });
      P.box(M.tolex, f.clone().multiply(frame(0.95, 1.0, 0, 0, -0.35)).multiply(frame(0, 0.115, 0.003)), 0.34, 0.23, 0.008, { round: 0.004 });
      for (const s of [-1, 1]) { P.tube(M.black, [-0.98 + s * 0.07, 0.98, 0.16], [-0.98 + s * 0.07, 1.012, 0.16], 0.045, { f, seg: 14 }); P.tube(M.steel, [-0.98 + s * 0.07, 1.012, 0.16], [-0.98 + s * 0.07, 1.016, 0.16], 0.03, { f, seg: 12, fine: true }); }
      P.rod(M.black, [[-1.05, 1.0, 0.16], [-1.04, 1.0, 0.07], [-0.98, 1.0, 0.03], [-0.92, 1.0, 0.07], [-0.91, 1.0, 0.16]], 0.008, { f, seg: 6 });
      break;
    }
    default: break;
  }
}

/** A mic from its back to its head at `tip`: a tapered handle, a ring, a ball of steel mesh. */
export function micInto(P: Parts, M: SetDetailMaterials, back: V3, tip: V3, f?: Matrix4): void {
  const d = [tip[0] - back[0], tip[1] - back[1], tip[2] - back[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, u = d.map((x) => x / l);
  const at = (k: number): V3 => [back[0] + u[0] * k, back[1] + u[1] * k, back[2] + u[2] * k];
  P.tube(M.black, back, at(l - MIC_SIZE.head * 1.5), 0.011, { f, r2: 0.017, seg: 10 });
  P.tube(M.chrome, at(l - MIC_SIZE.head * 1.5), at(l - MIC_SIZE.head * 1.25), 0.019, { f, seg: 10, fine: true });
  P.ball(M.steel, at(l - MIC_SIZE.head * 0.75), MIC_SIZE.head, { f });
}

/** A mic to carry (the singer's): along its own y, its middle at the origin, MIC_SIZE.length long; whoever holds it
 *  stretches it between its back and its head (`userData`: its radius' scale and its length). */
export function micDetail(M: SetDetailMaterials): Group {
  const P = new Parts(), l = MIC_SIZE.length;
  micInto(P, M, [0, -l / 2, 0], [0, l / 2 + MIC_SIZE.head * 0.25, 0]);
  const built = P.build("mic"), g = new Group();
  g.add(built.coarse, built.fine);
  g.userData.r = 1; g.userData.len = l;
  return g;
}
/** A mic's stand without its mic, about its own foot (the singer's, which they tip). */
export function standDetail(M: SetDetailMaterials, g: Gear, set: StageSet): Group {
  const P = new Parts();
  restPiece(P, M, { ...g, at: [0, 0, 0], bare: true }, set);
  const built = P.build("stand"), out = new Group();
  out.add(built.coarse, built.fine);
  return out;
}
/** The meshes of a group. */
export const meshesIn = (g: Group): Mesh[] => { const out: Mesh[] = []; g.traverse((o) => { if ((o as Mesh).isMesh) out.push(o as Mesh); }); return out; };
