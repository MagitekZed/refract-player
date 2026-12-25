// The drum kit, rebuilt (the fidelity pass's pilot, 2026-11-19; the owner: "the goal to make them look more realistic
// and detailed"). The same kit as src/kit-model.ts in the same frame (src/drummer.ts KIT, KICK, HIHAT_PEDAL, BODY: the
// floor at y 0, the drummer on the throne facing +z), so the drummer's sticks and feet land where they did, and the
// same `KitModel` to whoever poses it; what is new is how it is made:
//
//   the drums     a shell between two triple-flanged hoops, a coated batter head with its collar and a resonant head
//                 under it, lugs round the shell with their tension rods up to the hoops (a snare's tube lugs, its
//                 strainer), a badge and a vent; the kick on its side between two wooden hoops with their inlay, claws
//                 and T-rods, spurs out in front, a port in its front head, the toms on arms from its post; the floor
//                 tom on three legs
//   the cymbals   turned profiles (a bell, a bow, an edge, a millimetre and a half thick), on stands with a tripod of
//                 double-braced legs, a boom from a tilter, felts and a wing nut; the hi-hat a pair on a two-legged
//                 stand with its pull rod and clutch
//   the pedals    footboards hinged at their heels (toe up at rest, down on a stroke), a base plate, posts, an axle and
//                 its cam, the beater on a felt head
//   the throne    a cushion on a spindle and a tripod
//   the dressing  a rug under it all with the kit's contact shadows painted in (src/prop-textures.ts), a mic on a
//                 short stand at the kick's port with its cable, a stick bag on the floor tom, a set list and a bottle
//
// Small detail (rods, lugs, wing nuts, the badge) is in `fine`, which a far camera hides (src/prop-geo.ts).
import { CircleGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, SphereGeometry, Vector2, type Material, type Matrix4 } from "three";
import { KIT, KICK, HIHAT_PEDAL, BODY, type V3, type Pose } from "./drummer";
import { placeBone, type KitModel } from "./kit-model";
import { Parts, frame, local, under, type Profile } from "./prop-geo";

export interface KitDetailMaterials {
  /** the shells' finish, the batter heads (coated), the resonant heads, the kick's front head */
  wrap: Material; batter: Material; reso: Material; front: Material;
  /** the hardware, the cymbals' bronze, lacquered black (the kick's hoops, the pedals' plates) */
  chrome: Material; cymbal: Material; black: Material;
  rubber: Material; vinyl: Material; felt: Material; wood: Material;
  /** the dressing: the rug, a cable, the set list's paper, the bottle, the stick bag's cloth */
  rug: Material; cable: Material; paper: Material; plastic: Material; cloth: Material;
}

/** A soft shadow on the floor under a part of the kit (the kit's frame): how wide, and how dark at its middle. */
export interface Shadow { x: number; z: number; r: number; k: number; /** its reach along z against x (1 without) */ long?: number }

/** Each drum's depth (metres) and its lugs a hoop. */
export const DRUMS: Record<"snare" | "tom1" | "tom2" | "floor" | "kick", { depth: number; lugs: number }> = {
  snare: { depth: 0.14, lugs: 10 }, tom1: { depth: 0.2, lugs: 6 }, tom2: { depth: 0.22, lugs: 6 }, floor: { depth: 0.42, lugs: 8 }, kick: { depth: 0.4, lugs: 8 },
};
/** The rug: its edges across (x) and from the drummer's back to the front (z), and how thick. */
export const RUG = { x: [-1.2, 1.2] as [number, number], z: [-0.62, 1.42] as [number, number], thick: 0.008 };
/** The port in the kick's front head: where on the head (0 to 1 across and up, as its texture is drawn) and its radius. */
export const PORT = { u: 0.69, v: 0.33, r: 0.06 };
/** The footboards: hinged at the heel `back` behind the pedal's place, `long`, lifted `rest` radians at the toe. */
export const BOARD = { back: 0.13, long: 0.27, rest: 0.17, hinge: 0.012 };
/** Where the stands' posts stand and the booms leave them (the crash's and the ride's, as src/kit-model.ts had them). */
export const STANDS = { crash: [0.64, 1.05, 0.6] as V3, ride: [-0.76, 0.9, 0.56] as V3 };

const SEG = 48;
const v2 = ([r, y]: [number, number]) => new Vector2(Math.max(r, 0), y);
/** A triple-flanged hoop round a head of radius r, the head's plane at 0. */
const hoop = (r: number): Profile => [[r + 0.004, -0.016], [r + 0.01, -0.016], [r + 0.01, -0.013], [r + 0.0055, -0.011], [r + 0.0055, 0.006], [r + 0.0095, 0.009], [r + 0.0095, 0.0115], [r + 0.004, 0.0115], [r + 0.0025, 0.009], [r + 0.0025, -0.016], [r + 0.004, -0.016]];
/** A head: its collar up from the hoop, then flat to the middle. */
const headOf = (r: number): Profile => [[r + 0.002, -0.01], [r - 0.001, -0.002], [r - 0.008, 0.0015], [0.0005, 0.0015]];
/** The kick's wooden hoop, and the inlay round its outside. */
const woodHoop = (r: number): Profile => [[r - 0.004, -0.022], [r + 0.018, -0.022], [r + 0.02, -0.02], [r + 0.02, 0.01], [r + 0.018, 0.012], [r - 0.002, 0.012], [r - 0.004, 0.01], [r - 0.004, -0.022]];
const inlay = (r: number): Profile => [[r + 0.0206, -0.013], [r + 0.0206, 0.003]];
const kickHead = (r: number): Profile => [[r - 0.004, -0.004], [r - 0.006, 0.0015], [0.0005, 0.0015]];

/** A cymbal's profile: its edge at radius R, a bow rising `bow` to the bell's foot at radius `bell`, the bell `dome`
 *  high, `t` thick; the foot `foot` over the mesh's origin (the cymbal's middle as the drummer's kit places it). */
export function cymbalProfile(R: number, o: { bell: number; dome: number; bow: number; foot: number; t?: number }): Profile {
  const r0 = 0.006, t = o.t ?? 0.0016;
  const top = (r: number): number => o.foot + (r >= o.bell ? -o.bow * Math.pow((r - o.bell) / (R - o.bell), 1.5) : o.dome * Math.cos(((Math.PI / 2) * (r - r0)) / (o.bell - r0)));
  const radii: number[] = [];
  for (let i = 0; i <= 12; i++) radii.push(R - ((R - o.bell) * i) / 12);
  for (let i = 1; i <= 6; i++) radii.push(o.bell - ((o.bell - r0) * i) / 6);
  const up: Profile = radii.map((r) => [r, top(r)]);
  return [[R, top(R) - t], ...up, ...up.map(([r, y]) => [r, y - t] as [number, number]).reverse()];
}
/** The cymbals as turned: the crash, the ride, a hi-hat (the top one; the bottom is it turned over). */
export const CYMBALS = {
  crash: { bell: 0.055, dome: 0.028, bow: 0.026, foot: 0.009 },
  ride: { bell: 0.07, dome: 0.034, bow: 0.03, foot: 0.012 },
  hihat: { bell: 0.05, dome: 0.02, bow: 0.016, foot: 0.004 },
};

const unitCyl = new CylinderGeometry(1, 1, 1, 10), unitSphere = new SphereGeometry(1, 14, 10);

/** The kit, in the drummer's frame. `flash`: each drum head and cymbal its own material (a page lights it on a hit);
 *  `dress` false: without the rug and the things on it. */
export function buildKitDetail(M: KitDetailMaterials, opts: { flash?: boolean; dress?: boolean } = {}): KitModel & { fine: Group; dress: Group; shadows: Shadow[]; triangles: { coarse: number; fine: number; moving: number; dress: number } } {
  const group = new Group();
  const P = new Parts();
  const shadows: Shadow[] = [];
  const heads: KitModel["heads"] = {};
  let moving = 0;
  const own = (m: Material) => (opts.flash ? m.clone() : m);
  const mesh = (geo: LatheGeometry | CircleGeometry, mat: Material, f?: Matrix4): Mesh => { const m = new Mesh(geo, mat); if (f) m.applyMatrix4(f); moving += (geo.index ? geo.index.count : geo.attributes.position.count) / 3; return m; };
  /** `n` places round a drum's frame: each a frame of its own whose z points out from the axis and whose y is the axis */
  const around = (F: Matrix4, n: number, phase: number, each: (G: Matrix4, deg: number) => void) => { for (let k = 0; k < n; k++) { const deg = phase + (360 * k) / n; each(F.clone().multiply(frame(0, 0, 0, Math.PI / 2 - (deg * Math.PI) / 180)), deg); } };

  // ---- a drum: the head's middle at `at`, turned toward the drummer by `tilt` (the kick lies on its side: a quarter turn)
  const drum = (name: "snare" | "tom1" | "tom2" | "floor" | "kick", at: V3, r: number, tilt: number, phase: number): Matrix4 => {
    const { depth, lugs } = DRUMS[name], F = frame(at[0], at[1], at[2], 0, -tilt), rs = r - 0.003, kick = name === "kick";
    P.add(M.wrap, new CylinderGeometry(rs, rs, depth - 0.016, SEG, 1, true).translate(0, -depth / 2, 0), F);
    const head = mesh(new LatheGeometry((kick ? kickHead(r) : headOf(r)).map(v2), SEG), own(M.batter), F);
    group.add(head); heads[name] = head;
    if (kick) {
      for (const pts of [woodHoop(r), under(woodHoop(r), depth)]) P.lathe(M.black, F, pts, { seg: SEG });
      for (const pts of [inlay(r), under(inlay(r), depth)]) P.lathe(M.wrap, F, pts, { seg: SEG });
      // its claws over the hoops and their T-rods down to the lugs, at each end
      around(F, lugs, 22.5, (G) => {
        for (const end of [1, -1]) {
          const y = (v: number) => (end > 0 ? v : -depth - v), out = r + 0.026;
          P.box(M.chrome, G.clone().multiply(frame(0, y(-0.004), out)), 0.016, 0.036, 0.013, { round: 0.004, fine: true });
          P.tube(M.chrome, [0, y(0.03), out], [0, y(-0.11), out], 0.003, { f: G, fine: true, seg: 6 });
          P.tube(M.chrome, [-0.016, y(0.03), out], [0.016, y(0.03), out], 0.0032, { f: G, fine: true, seg: 6 });
          P.box(M.chrome, G.clone().multiply(frame(0, y(-0.115), rs + 0.016)), 0.022, 0.052, 0.034, { round: 0.006, fine: true });
        }
      });
    } else {
      P.lathe(M.reso, F, under(headOf(r), depth), { seg: SEG });
      for (const pts of [hoop(r), under(hoop(r), depth)]) P.lathe(M.chrome, F, pts, { seg: SEG });
      const rod = r + 0.0075, tube = depth < 0.16;
      around(F, lugs, phase, (G) => {
        // a snare's tube lug runs the shell's height on two posts; a deeper drum has a lug under each hoop
        if (tube) {
          P.tube(M.chrome, [0, -0.03, rod], [0, -depth + 0.03, rod], 0.0048, { f: G, fine: true, seg: 8 });
          for (const y of [-0.045, -depth + 0.045]) P.box(M.chrome, G.clone().multiply(frame(0, y, rs + 0.005)), 0.012, 0.014, 0.012, { round: 0.003, fine: true });
        } else for (const y of [-0.05, -depth + 0.05]) P.box(M.chrome, G.clone().multiply(frame(0, y, rs + 0.006)), 0.02, 0.038, 0.014, { round: 0.005, fine: true });
        const from = tube ? 0.03 : 0.034;
        for (const end of [1, -1]) {
          const y = (v: number) => (end > 0 ? v : -depth - v);
          P.tube(M.chrome, [0, y(-from), rod], [0, y(0.0165), rod], 0.0026, { f: G, fine: true, seg: 6 });
          P.tube(M.chrome, [0, y(0.0115), rod], [0, y(0.019), rod], 0.005, { f: G, fine: true, seg: 6 });
        }
      });
    }
    return F;
  };
  const at = (F: Matrix4, deg: number): Matrix4 => F.clone().multiply(frame(0, 0, 0, Math.PI / 2 - (deg * Math.PI) / 180));
  /** a badge and its vent on a shell, at an angle between two lugs */
  const badge = (F: Matrix4, deg: number, rs: number, depth: number) => {
    const G = at(F, deg);
    P.box(M.chrome, G.clone().multiply(frame(0, -depth / 2, rs + 0.001)), 0.036, 0.028, 0.004, { round: 0.0015, fine: true });
    P.tube(M.chrome, [0, -depth / 2 + 0.03, rs - 0.001], [0, -depth / 2 + 0.03, rs + 0.004], 0.0065, { f: G, fine: true, seg: 10 });
  };

  // the snare, on its stand's basket
  {
    const k = KIT.snare, d = DRUMS.snare.depth, rs = k.r - 0.003;
    const F = drum("snare", k.at, k.r, k.tilt, 18);
    badge(F, 126, rs, d);
    // the strainer and its lever on the hi-hat's side, the butt plate across from it
    P.box(M.chrome, at(F, 0).multiply(frame(0, -d / 2, rs + 0.011)), 0.03, 0.075, 0.022, { round: 0.005, fine: true });
    P.tube(M.chrome, [0, -d / 2 + 0.03, rs + 0.02], [0.012, -d / 2 + 0.085, rs + 0.03], 0.004, { f: at(F, 0), fine: true, seg: 6 });
    P.box(M.chrome, at(F, 180).multiply(frame(0, -d / 2 - 0.02, rs + 0.006)), 0.03, 0.035, 0.012, { round: 0.004, fine: true });
    // the basket: a hub under the drum, three arms out to the bottom hoop with a rubber grip on each
    const hub = local(F, 0, -d - 0.075, 0);
    around(F, 3, 90, (G) => {
      const reach = k.r + 0.014;
      P.rod(M.chrome, [hub, local(G, 0, -d - 0.02, reach), local(G, 0, -d + 0.014, reach)], 0.006, { seg: 8 });
      P.box(M.rubber, G.clone().multiply(frame(0, -d + 0.004, reach - 0.004)), 0.022, 0.03, 0.014, { round: 0.004 });
    });
    const base: V3 = [hub[0], 0, hub[2]];
    P.ball(M.chrome, hub, 0.024);
    P.tube(M.chrome, [base[0], 0.24, base[2]], hub, 0.011, { seg: 12 });
    P.tube(M.chrome, [base[0], 0.08, base[2]], [base[0], 0.27, base[2]], 0.0135, { seg: 12 });
    tripod(base[0], base[2], 0.25, 0.2, [90, 215, 325]);
    shadows.push({ x: k.at[0], z: k.at[2], r: 0.24, k: 0.35 });
  }

  // the rack toms, on their arms from the kick's post
  const post: V3 = [0.015, KICK.at[1] + KICK.r - 0.004, KICK.at[2] + 0.12];
  for (const name of ["tom1", "tom2"] as const) {
    const k = KIT[name], d = DRUMS[name].depth, rs = k.r - 0.003;
    const F = drum(name, k.at, k.r, k.tilt, 0);
    badge(F, name === "tom1" ? 30 : 150, rs, d);
    // its bracket on the side turned to the house, and the arm to it
    const G = at(F, 90), B = local(G, 0, -d / 2, rs + 0.016), side = Math.sign(k.at[0] - post[0]) || 1;
    P.box(M.chrome, G.clone().multiply(frame(0, -d / 2, rs + 0.012)), 0.046, 0.056, 0.026, { round: 0.007 });
    const elbow: V3 = [post[0] + (k.at[0] - post[0]) * 0.78, 0.835, post[2] - 0.05];
    P.rod(M.chrome, [[post[0] + side * 0.02, 0.8, post[2]], elbow, B], 0.0085, { seg: 8 });
    P.ball(M.chrome, elbow, 0.017);
  }
  P.box(M.chrome, frame(post[0], post[1] + 0.006, post[2]), 0.075, 0.014, 0.095, { round: 0.005 });
  P.tube(M.chrome, post, [post[0], 0.8, post[2]], 0.0115, { seg: 12 });
  P.box(M.chrome, frame(post[0], 0.8, post[2]), 0.072, 0.046, 0.046, { round: 0.009 });
  P.tube(M.chrome, [post[0] + 0.036, 0.8, post[2]], [post[0] + 0.062, 0.8, post[2]], 0.004, { fine: true, seg: 6 });

  // the floor tom, on three legs
  {
    const k = KIT.floor, d = DRUMS.floor.depth, rs = k.r - 0.003;
    const F = drum("floor", k.at, k.r, k.tilt, 22.5);
    badge(F, 135, rs, d);
    around(F, 3, 90, (G, deg) => {
      const out = rs + 0.02, a = (deg * Math.PI) / 180;
      P.box(M.chrome, G.clone().multiply(frame(0, -d * 0.62, rs + 0.01)), 0.034, 0.05, 0.024, { round: 0.006 });
      const knee = local(G, 0, -d - 0.07, out), foot: V3 = [knee[0] + Math.cos(a) * 0.07, 0.016, knee[2] + Math.sin(a) * 0.07];
      P.rod(M.chrome, [local(G, 0, -d * 0.3, out), knee, foot], 0.0055, { seg: 8 });
      P.ball(M.rubber, foot, 0.017, { squash: 0.85 });
      shadows.push({ x: foot[0], z: foot[2], r: 0.05, k: 0.6 });
    });
    shadows.push({ x: k.at[0], z: k.at[2] + 0.02, r: 0.27, k: 0.45 });
  }

  // the kick, on its side: its batter head to the drummer, the port in its front head, its spurs
  {
    const r = KICK.r, d = DRUMS.kick.depth, rs = r - 0.003, zFront = KICK.at[2] + d;
    const F = drum("kick", KICK.at, r, Math.PI / 2, 22.5);
    badge(F, 60, rs, d);
    P.add(M.front, new CircleGeometry(r - 0.006, SEG), frame(KICK.at[0], KICK.at[1], zFront + 0.0015));
    const reach = (r - 0.006) * 2;
    P.lathe(M.chrome, frame(KICK.at[0] + (PORT.u - 0.5) * reach, KICK.at[1] + (PORT.v - 0.5) * reach, zFront + 0.002, 0, Math.PI / 2), [[PORT.r - 0.002, 0], [PORT.r + 0.007, 0], [PORT.r + 0.007, 0.003], [PORT.r - 0.002, 0.003], [PORT.r - 0.002, 0]], { seg: 28 });
    for (const s of [-1, 1]) {
      const top: V3 = [KICK.at[0] + s * 0.25, 0.19, zFront - 0.1], foot: V3 = [KICK.at[0] + s * 0.41, 0.016, zFront + 0.05];
      P.box(M.chrome, frame(top[0] - s * 0.004, top[1], top[2], 0, 0, s * 0.42), 0.03, 0.05, 0.04, { round: 0.007 });
      P.tube(M.chrome, top, foot, 0.0065, { seg: 8 });
      P.ball(M.rubber, foot, 0.016, { squash: 0.85 });
      shadows.push({ x: foot[0], z: foot[2], r: 0.045, k: 0.6 });
    }
    shadows.push({ x: KICK.at[0], z: KICK.at[2] + d / 2, r: 0.2, k: 0.8, long: 1.35 });
  }

  // ---- the stands' legs: a tripod of double-braced legs about (x, z), its collar at `hub`
  function tripod(x: number, z: number, hub: number, R: number, angles: number[]): void {
    const low = hub * 0.4;
    for (const deg of angles) {
      const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const foot: V3 = [x + c * R, 0.016, z + s * R];
      for (const side of [-1, 1]) { const ox = -s * 0.0075 * side, oz = c * 0.0075 * side; P.tube(M.chrome, [x + c * 0.018 + ox, hub, z + s * 0.018 + oz], [foot[0] + ox, foot[1], foot[2] + oz], 0.0045, { seg: 6 }); }
      P.tube(M.chrome, [x + c * 0.016, low, z + s * 0.016], [x + c * R * 0.55, hub + (0.016 - hub) * 0.55, z + s * R * 0.55], 0.004, { seg: 6 });
      P.ball(M.rubber, foot, 0.018, { squash: 0.8 });
      shadows.push({ x: foot[0], z: foot[2], r: 0.05, k: 0.6 });
    }
    P.tube(M.chrome, [x, hub - 0.028, z], [x, hub + 0.028, z], 0.021, { seg: 14 });
    P.tube(M.chrome, [x, low - 0.014, z], [x, low + 0.014, z], 0.018, { seg: 14 });
    shadows.push({ x, z, r: R * 0.75, k: 0.22 });
  }
  /** a wing bolt on a collar at a point: the collar round the tube, the bolt out to the side */
  const collar = (p: V3, r: number) => {
    P.tube(M.chrome, [p[0], p[1] - 0.016, p[2]], [p[0], p[1] + 0.016, p[2]], r + 0.006, { seg: 12 });
    P.tube(M.chrome, [p[0] + r, p[1], p[2]], [p[0] + r + 0.03, p[1], p[2]], 0.004, { fine: true, seg: 6 });
    P.box(M.chrome, frame(p[0] + r + 0.034, p[1], p[2]), 0.006, 0.02, 0.026, { round: 0.002, fine: true });
  };

  // ---- a cymbal on its stand: the legs, the tubes up to the tilter, the boom to under the cymbal, the post through it
  const cymbal = (name: "crash" | "ride", joint: V3, legs: number[]): Group => {
    const k = KIT[name], C = k.body!, shape = CYMBALS[name], bellTop = shape.foot + shape.dome;
    const axis: V3 = [0, Math.cos(k.tilt), -Math.sin(k.tilt)];
    const along = (v: number): V3 => [C[0] + axis[0] * v, C[1] + axis[1] * v, C[2] + axis[2] * v];
    const g = new Group();
    g.userData.tilt = k.tilt;
    g.add(mesh(new LatheGeometry(cymbalProfile(k.r, shape).map(v2), 64), own(M.cymbal)));
    // on top of it, moving with it: a felt and the wing nut
    const T = new Parts();
    T.tube(M.felt, [0, bellTop, 0], [0, bellTop + 0.012, 0], 0.019, { seg: 14 });
    T.tube(M.chrome, [0, bellTop + 0.012, 0], [0, bellTop + 0.02, 0], 0.008, { seg: 8 });
    T.box(M.chrome, frame(0, bellTop + 0.024, 0), 0.034, 0.008, 0.007, { round: 0.002 });
    for (const m of T.materials()) { const geo = T.geometry(m); if (geo) g.add(new Mesh(geo, m)); }
    g.position.set(C[0], C[1], C[2]); g.rotation.x = -k.tilt; group.add(g);
    // under it, on the stand: the bottom felt on its seat, the post through the cymbal's hole
    const under0 = along(bellTop - 0.085);
    P.tube(M.chrome, under0, along(bellTop + 0.034), 0.004, { seg: 8 });
    P.tube(M.felt, along(bellTop - 0.016), along(bellTop - 0.003), 0.019, { seg: 14 });
    P.tube(M.chrome, along(bellTop - 0.024), along(bellTop - 0.016), 0.014, { seg: 12 });
    // the boom: from past the tilter, through it, to under the cymbal
    const dir: V3 = [under0[0] - joint[0], under0[1] - joint[1], under0[2] - joint[2]], len = Math.hypot(...dir);
    P.tube(M.chrome, [joint[0] - (dir[0] / len) * 0.1, joint[1] - (dir[1] / len) * 0.1, joint[2] - (dir[2] / len) * 0.1], under0, 0.0075, { seg: 10 });
    P.ball(M.chrome, under0, 0.012);
    P.box(M.chrome, frame(joint[0], joint[1], joint[2]), 0.04, 0.048, 0.036, { round: 0.008 });
    P.tube(M.chrome, [joint[0] + 0.02, joint[1], joint[2]], [joint[0] + 0.05, joint[1], joint[2]], 0.004, { fine: true, seg: 6 });
    P.box(M.chrome, frame(joint[0] + 0.054, joint[1], joint[2]), 0.006, 0.022, 0.028, { round: 0.002, fine: true });
    // the tubes, telescoped, on the tripod
    const hub = 0.34, mid = joint[1] * 0.6;
    P.tube(M.chrome, [joint[0], 0.07, joint[2]], [joint[0], mid, joint[2]], 0.0135, { seg: 12 });
    P.tube(M.chrome, [joint[0], mid, joint[2]], [joint[0], joint[1], joint[2]], 0.0105, { seg: 12 });
    collar([joint[0], mid, joint[2]], 0.0135);
    P.ball(M.rubber, [joint[0], 0.07, joint[2]], 0.016, { squash: 0.6 });
    tripod(joint[0], joint[2], hub, 0.3, legs);
    return g;
  };
  const crash = cymbal("crash", STANDS.crash, [60, 180, 300]);
  const ride = cymbal("ride", STANDS.ride, [90, 210, 330]);

  // ---- the hi-hat: the pair on a two-legged stand (the pedal's frame is its third foot), the pull rod, the clutch
  const HAT = KIT.hihat.body!, hat = CYMBALS.hihat, hatProfile = cymbalProfile(KIT.hihat.r, hat);
  const hatTop = new Group();
  {
    hatTop.userData.tilt = 0;
    hatTop.add(mesh(new LatheGeometry(hatProfile.map(v2), 64), own(M.cymbal)));
    const T = new Parts(), top = hat.foot + hat.dome;
    T.tube(M.chrome, [0, top - 0.004, 0], [0, top + 0.034, 0], 0.013, { seg: 12 });
    T.tube(M.felt, [0, top - 0.012, 0], [0, top - 0.002, 0], 0.017, { seg: 12 });
    T.tube(M.chrome, [0.013, top + 0.018, 0], [0.036, top + 0.018, 0], 0.0035, { seg: 6 });
    for (const m of T.materials()) { const geo = T.geometry(m); if (geo) hatTop.add(new Mesh(geo, m)); }
    hatTop.position.set(HAT[0], HAT[1], HAT[2]); group.add(hatTop);
    // the bottom cymbal turned over under it, a gap between their edges; on its cup
    const low = HAT[1] - 0.03;
    P.add(M.cymbal, new LatheGeometry(hatProfile.map(([r, y]) => [r, -y] as [number, number]).reverse().map(v2), 64), frame(HAT[0], low, HAT[2]));
    const seat = low - (hat.foot + hat.dome);
    P.tube(M.felt, [HAT[0], seat - 0.012, HAT[2]], [HAT[0], seat, HAT[2]], 0.02, { seg: 12 });
    P.tube(M.chrome, [HAT[0], seat - 0.03, HAT[2]], [HAT[0], seat - 0.012, HAT[2]], 0.024, { r2: 0.03, seg: 14 });
    P.tube(M.chrome, [HAT[0], seat - 0.03, HAT[2]], [HAT[0], HAT[1] + hat.foot + hat.dome + 0.07, HAT[2]], 0.0035, { seg: 8 });
    const mid = 0.52;
    P.tube(M.chrome, [HAT[0], 0.05, HAT[2]], [HAT[0], mid, HAT[2]], 0.0135, { seg: 12 });
    P.tube(M.chrome, [HAT[0], mid, HAT[2]], [HAT[0], seat - 0.03, HAT[2]], 0.0105, { seg: 12 });
    collar([HAT[0], mid, HAT[2]], 0.0135);
    tripod(HAT[0], HAT[2], 0.3, 0.27, [-52, 52]);
  }

  // ---- the pedals: a base plate and a heel plate, the footboard hinged at the heel; the kick's posts, axle and cam
  const footboard = (): Mesh => {
    const B = new Parts();
    B.box(M.chrome, frame(0, 0, BOARD.long / 2), 0.082, 0.007, BOARD.long, { round: 0.003 });
    for (const s of [-1, 1]) B.box(M.chrome, frame(s * 0.037, 0.005, BOARD.long / 2), 0.007, 0.012, BOARD.long - 0.02, { round: 0.003 });
    B.box(M.chrome, frame(0, 0.009, BOARD.long - 0.008), 0.07, 0.014, 0.008, { round: 0.003 });
    const geo = B.geometry(M.chrome)!;
    moving += geo.attributes.position.count / 3;
    const m = new Mesh(geo, M.chrome);
    group.add(m);
    return m;
  };
  const pedalBase = (p: V3, long: number) => {
    P.box(M.black, frame(p[0], 0.004, p[2] + long / 2 - BOARD.back - 0.03), 0.1, 0.006, long, { round: 0.002 });
    P.box(M.black, frame(p[0], 0.013, p[2] - BOARD.back - 0.035), 0.086, 0.022, 0.07, { round: 0.005 });
    shadows.push({ x: p[0], z: p[2] + 0.02, r: 0.1, k: 0.5, long: 1.8 });
  };
  const pedalPlate = footboard(), hatPlate = footboard();
  pedalPlate.position.set(KICK.pedal[0], BOARD.hinge, KICK.pedal[2] - BOARD.back);
  hatPlate.position.set(HIHAT_PEDAL[0], BOARD.hinge, HIHAT_PEDAL[2] - BOARD.back);
  pedalBase(KICK.pedal, 0.4); pedalBase(HIHAT_PEDAL, 0.34);
  const pivot: V3 = [KICK.pedal[0], 0.12, KICK.pedal[2] + 0.14];
  for (const s of [-1, 1]) P.box(M.chrome, frame(pivot[0] + s * 0.056, 0.07, pivot[2]), 0.012, 0.13, 0.022, { round: 0.004 });
  P.tube(M.chrome, [pivot[0] - 0.066, pivot[1], pivot[2]], [pivot[0] + 0.066, pivot[1], pivot[2]], 0.006, { seg: 8 });
  P.tube(M.chrome, [pivot[0] - 0.012, pivot[1], pivot[2]], [pivot[0] + 0.012, pivot[1], pivot[2]], 0.024, { seg: 14 });
  P.tube(M.chrome, [pivot[0] - 0.072, 0.02, pivot[2]], [pivot[0] - 0.072, pivot[1] - 0.01, pivot[2]], 0.007, { fine: true, seg: 8 });
  P.box(M.black, frame(pivot[0], 0.03, KICK.at[2] - 0.03), 0.07, 0.03, 0.06, { round: 0.006 });
  // the hi-hat pedal's frame up to the stand's tube
  P.rod(M.chrome, [[HIHAT_PEDAL[0], 0.02, HIHAT_PEDAL[2] + 0.13], [HAT[0] - 0.01, 0.07, HAT[2] + 0.05], [HAT[0], 0.1, HAT[2]]], 0.006, { seg: 8 });
  const beater = new Mesh(unitCyl, M.chrome); beater.userData.r = 0.004; group.add(beater);
  const beaterHead = new Mesh(unitSphere, M.felt); beaterHead.scale.set(0.027, 0.03, 0.022); group.add(beaterHead);

  // ---- the throne: a cushion on a spindle and a tripod
  {
    const x = BODY.pelvis[0], z = BODY.pelvis[2] - 0.02, top = BODY.pelvis[1] - 0.055;
    P.lathe(M.vinyl, frame(x, top, z), [[0.001, -0.083], [0.15, -0.083], [0.172, -0.073], [0.18, -0.048], [0.176, -0.023], [0.155, -0.006], [0.1, 0], [0.001, 0]], { seg: 36 });
    P.tube(M.chrome, [x, top - 0.1, z], [x, top - 0.083, z], 0.07, { seg: 16 });
    P.tube(M.chrome, [x, 0.22, z], [x, top - 0.1, z], 0.012, { seg: 12 });
    P.tube(M.chrome, [x, 0.07, z], [x, 0.26, z], 0.0145, { seg: 12 });
    tripod(x, z, 0.24, 0.27, [30, 150, 270]);
    shadows.push({ x, z, r: 0.26, k: 0.45 });
  }

  // ---- the dressing: the rug, a mic at the kick's port and its cable, a stick bag, a set list, a bottle
  const D = new Parts();
  {
    const w = RUG.x[1] - RUG.x[0], dz = RUG.z[1] - RUG.z[0];
    D.box(M.rug, frame((RUG.x[0] + RUG.x[1]) / 2, RUG.thick / 2, (RUG.z[0] + RUG.z[1]) / 2), w, RUG.thick, dz);
    const zFront = KICK.at[2] + DRUMS.kick.depth, reach = (KICK.r - 0.006) * 2;
    const port: V3 = [KICK.at[0] + (PORT.u - 0.5) * reach, KICK.at[1] + (PORT.v - 0.5) * reach, zFront];
    const foot: V3 = [port[0] + 0.2, 0.012, zFront + 0.26], topOf: V3 = [foot[0], 0.2, foot[2]], back: V3 = [port[0] + 0.03, port[1] + 0.012, zFront + 0.13];
    D.tube(M.rubber, [foot[0], RUG.thick, foot[2]], [foot[0], RUG.thick + 0.014, foot[2]], 0.085, { seg: 20 });
    D.tube(M.chrome, foot, topOf, 0.008, { seg: 8 });
    D.tube(M.chrome, topOf, back, 0.006, { seg: 8 });
    D.ball(M.chrome, topOf, 0.012);
    D.tube(M.black, back, [port[0], port[1], zFront + 0.02], 0.02, { r2: 0.024, seg: 12 });
    D.ball(M.black, [port[0], port[1], zFront + 0.012], 0.027);
    const y = RUG.thick + 0.005;
    D.line(M.cable, [[back[0] + 0.01, back[1] - 0.01, back[2] + 0.01], [foot[0] + 0.02, 0.1, foot[2] + 0.03], [foot[0] + 0.12, y, foot[2] + 0.08], [0.72, y, 1.36], [1.02, y, 1.18], [1.16, y, 0.86], [1.3, 0.005, 0.5], [1.55, 0.005, 0.1]], 0.004);
    // the stick bag hanging on the floor tom's far side, three sticks' ends out of it
    const ft = KIT.floor, bag = frame(ft.at[0] - ft.r - 0.035, ft.at[1] - 0.22, ft.at[2], Math.PI / 2);
    D.box(M.cloth, bag, 0.2, 0.4, 0.035, { round: 0.012 });
    for (const [dx, up] of [[-0.05, 0.05], [0.0, 0.08], [0.05, 0.06]]) D.tube(M.wood, local(bag, dx, 0.15, 0), local(bag, dx * 1.3, 0.2 + up, 0), 0.007, { seg: 6 });
    D.rod(M.cloth, [local(bag, -0.06, 0.2, 0), [ft.at[0] - ft.r + 0.01, ft.at[1] - 0.02, ft.at[2] - 0.06]], 0.004);
    D.rod(M.cloth, [local(bag, 0.06, 0.2, 0), [ft.at[0] - ft.r + 0.01, ft.at[1] - 0.02, ft.at[2] + 0.06]], 0.004);
    // a set list taped down by the hi-hat, a bottle beside it
    const list = frame(0.84, RUG.thick + 0.0008, 0.02, 0.35);
    D.box(M.paper, list, 0.21, 0.0012, 0.297);
    for (const [dx, dz2] of [[-0.09, -0.135], [0.09, -0.135], [-0.09, 0.135], [0.09, 0.135]]) D.box(M.black, list.clone().multiply(frame(dx, 0.001, dz2, 0.6)), 0.05, 0.0012, 0.022);
    D.lathe(M.plastic, frame(0.98, RUG.thick, -0.28), [[0.001, 0], [0.03, 0], [0.033, 0.006], [0.033, 0.15], [0.026, 0.178], [0.013, 0.19], [0.013, 0.205], [0.001, 0.205]], { seg: 16 });
    D.tube(M.black, [0.98, RUG.thick + 0.2, -0.28], [0.98, RUG.thick + 0.218, -0.28], 0.0145, { seg: 12 });
    shadows.push({ x: foot[0], z: foot[2], r: 0.11, k: 0.45 }, { x: 0.98, z: -0.28, r: 0.05, k: 0.5 }, { x: ft.at[0] - ft.r - 0.03, z: ft.at[2], r: 0.12, k: 0.25 });
  }

  const tris = { coarse: P.triangles.coarse, fine: P.triangles.fine, moving, dress: D.triangles.coarse + D.triangles.fine };
  const built = P.build("kit"), dressed = D.build("kit-dressing");
  group.add(built.coarse, built.fine);
  const dress = new Group();
  dress.add(dressed.coarse, dressed.fine);
  dress.visible = opts.dress !== false;
  group.add(dress);

  const kit = {
    group, heads, crash, ride, hatTop, pedalPlate, beater, beaterHead, hatPlate, fine: built.fine, dress, shadows, triangles: tris,
    /** what a drummer moves, at a pose (null: at rest): the footboards about their heels, the beater, the cymbals */
    pose(p: Pose | null): void {
      const press = p?.pedal ?? 0, hatPress = p?.hatPedal ?? 0;
      pedalPlate.rotation.x = -BOARD.rest * (1 - press);
      hatPlate.rotation.x = -BOARD.rest * (1 - hatPress);
      const ang = -0.9 + press * 0.95;   // back off the head, forward onto it on a kick (as src/kit-model.ts)
      const end: V3 = [pivot[0], pivot[1] + Math.cos(ang) * 0.24, pivot[2] + Math.sin(ang) * 0.24 + 0.05];
      placeBone(beater, pivot, end); beaterHead.position.set(end[0], end[1], end[2]);
      crash.rotation.set(-crash.userData.tilt + (p?.cymbal.crash ?? 0) * 0.18, 0, (p?.cymbal.crash ?? 0) * 0.06);
      ride.rotation.set(-ride.userData.tilt + (p?.cymbal.ride ?? 0) * 0.08, 0, 0);
      hatTop.rotation.set((p?.cymbal.hihat ?? 0) * 0.05, 0, 0);
    },
  };
  kit.pose(null);
  return kit;
}
