// The building kit on the GPU (the world pass's phase 1, docs/DRIVE-WORLD-PLAN.md): every kind of piece one instanced
// mesh, all on one material, so a street of buildings is a few dozen draws (merging the pieces into one buffer was
// ruled out: about 500 MB for forty buildings).
//
// The material, in the synth look:
//   - the lines each triangle was made with (kit-geo.ts), a set width in pixels at any distance: the bright ones (a
//     building's corners, its top, its setbacks) thinning a little far off, the dim ones (window frames, mullions,
//     seams) gone by 500 m, both in the building's colour;
//   - the shell nearly black, a little of the sky's glow on its tops and a hint of its colour; the trim darker;
//   - glass by the window's cell (the piece's own frame: a bay and a floor), lit or dark by the building's seed and
//     its style (the glass tower by whole floors, Art Deco and the megablock window by window, the megablock's a TV's
//     flicker now and then), how many by the building's lit level, dark glass taking the sky's glow at a glancing
//     angle;
//   - light strips in the building's colour, a shop's glow (each its own colour and brightness, one in seven shut), a
//     lobby lit inside (brighter to its ceiling), a beacon blinking red.
//
// With the drive's music, the lead instrument's notes light whole floors of their own (KitMusic's `lead`), and the snare
// flashes the outlines up the buildings and along their tops (its `snap`).
//
// Per instance: `kInfo` (its building's seed, the floor + 256 x its building's floors, the column it stands on, and its style (0 glass, 1 Art
// Deco, 2 megablock) + 4 x its windows' colour (WINDOWS) + 16 x its lit level (0 to 3)), `kCol` (the building's
// colour).

import { BufferGeometry, Color, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, ShapeUtils, Sphere, Vector2, Vector3, DoubleSide, type Material, type Side } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, uniform, vec3, float, fwidth, smoothstep, step, max, mix, hash, floor, length, positionWorld, positionGeometry, cameraPosition, normalWorld, normalize, dot, abs, sin, fract, exp, min, vec2, positionLocal } from "three/tsl";
import { BAY, FLOOR, PART_ID } from "./kit-geo.ts";
/** How deep a lit window's room runs behind its glass (m): phase 6's interior mapping. */
const ROOM_D = 4;
import { PIECES, STYLES, type Piece } from "./kit-pieces.ts";
import type { Building } from "./kit-build.ts";

type N = any;

/** The windows' colours: warm white, paper, sodium, cool. */
export const WINDOWS = ["#ffd49a", "#ffe8c8", "#ffc27a", "#bfe3ff"];

/** The windows lit by style (STYLES' order: glass, deco, mega, brut, flats, strip, ind, retro): the share lit at level
 *  0 and what each level adds; whether whole floors light at once (offices) or windows one by one; whether some are a
 *  television's blue. */
const LIT = {
  base: [0.16, 0.05, 0.07, 0.12, 0.10, 0.14, 0.03, 0.16],
  step: [0.12, 0.06, 0.07, 0.10, 0.08, 0.08, 0.03, 0.12],
  rows: [1, 0, 0, 1, 0, 0, 0, 1],
  tv: [0, 0, 1, 0, 1, 0, 0, 0],
} as const;

export interface KitUniforms {
  time: N; horizon: N; windows: N; lines: N; debug?: string;
  /** the scene's fog (FogExp2's density and colour), for a material that hazes itself (kitMaterial's `haze`) */
  fog?: N; fogColor?: N;
  /** the drive's music (city.ts): the voice (the televisions' light), the red lights' blink, the snare's flash for a sign
   *  by its seed; without them (the gallery) each runs on a clock of its own */
  voice?: N; beacon?: N; snare?: (seed: N) => N;
}
export function kitUniforms(): KitUniforms {
  return { time: uniform(0), horizon: uniform(new Color(0.14, 0.03, 0.1)), windows: uniform(1), lines: uniform(1) };
}

/** The drive's music on the buildings (city.ts): `hit` the bright lines' gain at a place (the kick's rings, a drop, a
 *  build: 1 at rest), `meters` the four meters (the low end, the snare and the passage, the hats, the voice) that light
 *  most buildings' dim lines from the ground up, each building its meter and its reach. */
export interface KitMusic {
  hit: (p: N) => N; meters?: N; lead?: KitLead;
  /** the bass at the buildings' feet: how hard it sounds there, the road's height (the car's y), its colour */
  foot?: { bass: N; road: N; tint: N };
  /** the snare on the buildings' neon outlines, from above the street to their tops, brightest there: how hard, so many
   *  metres from the car */
  snap?: (d: N) => N;
  /** a drop, so many metres from the car: the front of its wave (every line and wall flaring as it passes) and the full
   *  power behind it (nearly every window lit, the outlines brighter, till the drop's part is over) */
  flood?: (d: N) => { front: N; on: N };
  /** the jolt (the owner's idea, at the blast's moments only: a drop, a chorus's first beat): the last two blasts' ages
   *  and strengths (city.ts's kickRing), and the car they run out from */
  jolt?: N; car?: N;
  /** the far city's equalizer (city.ts's eqLight), past the lead's reach: from a building's middle (x, z), how high up it
   *  a floor's middle is and its height, the light of that floor's windows and how far the building is in it (its other
   *  windows dim by `eqDim` of that). For the pieces only (drawBuildings gives each its building's middle, kAt) */
  eq?: (c: N, y: N, H: N) => { light: N; on: N }; eqDim?: number;
}
/** The jolt: how fast it runs out through the city (m/s), how far a building's top jumps (its share of the height, and the
 *  height past which it grows no more, m), and the least a roof ten metres up jumps besides (m: a low shed's seen too). */
const JOLT_SPEED = 260, JOLT = 0.1, JOLT_TOP = 60, JOLT_LOW = 2;
/** The lead instrument on the windows (music.ts): `slots` its notes alight (a pitch 0..1, a light, the note's own number),
 *  `count` of them; `on` how much it has been playing (the other windows dim under it); `car` where the car is (its y the
 *  road's: the lowest note on the first floor over it); `tint` its colour. */
export interface KitLead { slots: N; count: number; on: N; car: N; tint: N }
/** How much the rest of a building's windows dim under the lead's floors. */
const LEAD_DIM = 0.72;
/** The floors the lead's range spans, from the first over the road (about what the chase sees of a tower 60 m off); the
 *  least a building has to play at all; how far off it plays (m, full to the first, none from the second). */
const LEAD_FLOORS = 7, LEAD_LEAST = 3, LEAD_FAR = [220, 420] as const;

/** The kit's material. With `haze`, it takes no part in the scene's fog but hazes itself with the fog that much as
 *  thick (the landmarks': seen through the city's air from far off). */
export function kitMaterial(U: KitUniforms, music?: KitMusic, side: Side = DoubleSide, haze?: number): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ side });
  const own = haze !== undefined && !!U.fog && !!U.fogColor;
  if (own) m.fog = false;
  m.colorNode = Fn(() => {
    const bary = attribute("bary", "vec3") as N, lp = attribute("lines", "vec4") as N, L = lp.xyz, part = lp.w;
    const info = attribute("kInfo", "vec4") as N, col = attribute("kCol", "vec3") as N;
    // (the instance's whole numbers reach the pixel with a hair of rounding: round them before decoding, and give every
    // hash of them half a step of margin, or a pane flickers between two styles pixel by pixel)
    const wi = floor(info.w.add(0.5)), lvl = floor(wi.div(32).add(0.01)), rem = wi.sub(lvl.mul(32));
    const wk = floor(rem.div(8).add(0.03)), style = rem.sub(wk.mul(8));
    const wc = WINDOWS.map((h) => { const c = new Color(h); return vec3(c.r, c.g, c.b); });
    const win = mix(mix(mix(wc[0], wc[1], step(0.5, wk)), wc[2], step(1.5, wk)), wc[3], step(2.5, wk));
    const dist = length((positionWorld as N).sub(cameraPosition));
    const far = smoothstep(80, 900, dist);
    // ---- the lines: each edge's distance in pixels, the bright ones a little wider near, the dim ones a pixel
    const d = bary.div(max(fwidth(bary), vec3(1e-6)));
    const bright = step(1.5, L), dim = step(0.5, L).sub(bright);
    // (the snare on the outlines, music's `snap`: they thicken and flare with it, from above the street up and most along
    // the top, the last nine metres of the building's height)
    const flood = music?.flood && music.car ? music.flood(length((positionWorld as N).xz.sub(music.car.xz))) : null;
    let snap: N = float(0), top: N = float(0);
    if (music?.snap && music.car) {
      const p = positionWorld as N, floors = floor(floor(info.y.add(0.5)).div(256).add(0.001));
      top = smoothstep(-9, 0, p.y.sub(floors.mul(FLOOR)));
      snap = music.snap(length(p.xz.sub(music.car.xz))).mul(step(0.5, floors)).mul(max(smoothstep(4, 20, p.y.sub(music.car.y)), top));
    }
    const hw = mix(1.35, 0.8, far).add(snap.mul(mix(2.2, 0.9, far))).add(flood ? flood.front.mul(mix(2.6, 1.2, far)).add(flood.on.mul(0.35)) : 0);
    const lb = float(1).sub(smoothstep(hw.sub(0.7), hw.add(0.7), d)).mul(bright);
    const ld = float(1).sub(smoothstep(0.05, 1.15, d)).mul(dim);
    const lineB = max(max(lb.x, lb.y), lb.z).mul(mix(1.7, 0.75, far));
    const lineD = max(max(ld.x, ld.y), ld.z).mul(float(1).sub(smoothstep(150, 500, dist))).mul(0.5);
    let lines = col.mul(lineB.add(lineD).mul(U.lines));
    if (music && !music.meters) lines = col.mul(lineB.mul(music.hit(positionWorld as N)).add(lineD).mul(U.lines));
    else if (music) {
      // (as the boxes had it: a meter by the building's seed, its reach a share of a height of its own, its head glowing)
      const p = positionWorld as N, sd = floor(info.x.add(0.5));
      const k = floor(hash(sd.add(31.5)).mul(4)), M = music.meters;
      const meter = mix(mix(mix(M.x, M.y, step(0.5, k)), M.z, step(1.5, k)), M.w, step(2.5, k));
      const metered = step(hash(sd.add(91.5)), 0.72);
      const reach = meter.mul(hash(sd.add(57.5)).mul(0.7).add(0.45)).mul(hash(sd.add(13.5)).mul(45).add(25));
      const under = step(p.y, reach).mul(metered);
      const hd = p.y.sub(reach).div(1.8);
      const head = exp(hd.mul(hd).negate()).mul(metered).mul(step(0.03, meter));
      lines = col.mul(lineB.mul(music.hit(p)).add(lineD.mul(float(1).add(under.mul(2.2)).add(head.mul(3)))).mul(U.lines));
    }
    // ---- the parts
    const is = (k: number) => step(k - 0.5, part).mul(step(part, k + 0.5));
    const n = normalWorld as N;
    const shell = vec3(0.004, 0.0032, 0.008).add(U.horizon.mul(max(n.y, 0).mul(0.6).add(0.12)).mul(0.06)).add(col.mul(0.01));
    // glass: the window's cell, lit by the seed and the style
    const pg = positionGeometry as N;
    const seed = floor(info.x.add(0.5));
    // (a pane's edge on a floor's or a bay's line counts with the pane, not the cell past it)
    const rawY = floor(info.y.add(0.5)), tall = floor(rawY.div(256).add(0.001)), at0 = rawY.sub(tall.mul(256));
    const fl = at0.add(max(floor(pg.y.sub(0.01).div(FLOOR)), 0)), bay = floor(info.z.add(0.5)).add(max(floor(pg.x.sub(0.01).div(BAY)), 0));
    const h = hash(seed.add(fl.mul(131)).add(bay.mul(7919)).add(0.5));
    // (a shop's or a lobby's cell: its piece's own, the whole opening one colour)
    const hs = hash(seed.add(at0.mul(131)).add(floor(info.z.add(0.5)).mul(7919)).add(0.5));
    // a style's windows: offices lit a floor at a time (glass, brutalist, retro), the rest scattered; the share by the
    // style (LIT) and the building's level
    const byStyle = (vals: readonly number[]): N => { let v: N = float(vals[0]); for (let i = 1; i < vals.length; i++) v = mix(v, float(vals[i]), step(i - 0.5, style)); return v; };
    const share = byStyle(LIT.base).add(byStyle(LIT.step).mul(lvl));
    const row = step(hash(seed.mul(3).add(fl.mul(17)).add(11.5)), share);
    const litRows = row.mul(step(h, 0.85)).add(row.oneMinus().mul(step(h, 0.02)));
    const litRest = mix(step(h, share), litRows, byStyle(LIT.rows));
    const lit = flood ? max(litRest, step(h, 0.9).mul(flood.on)) : litRest;
    // (a quarter of a megablock's or a block of flats' lit windows a television's blue)
    const tv = byStyle(LIT.tv).mul(step(hash(h.mul(977).add(3)), 0.25));
    const flicker = U.voice ? U.voice.mul(0.55).add(0.6) : sin(U.time.mul(h.mul(9).add(4))).mul(0.25).add(sin(U.time.mul(h.mul(23).add(7))).mul(0.15)).add(0.75);
    const warm = win.mul(hash(h.mul(613).add(1)).mul(0.6).add(0.55));
    // (a drop turns them up too: lit at their evening's brightness, whole towers still read as dark walls)
    const litCol = mix(warm, vec3(0.3, 0.5, 1.0).mul(flicker), tv).mul(flood ? U.windows.mul(flood.on.mul(0.9).add(1)) : U.windows);
    const view = normalize(cameraPosition.sub(positionWorld as N));
    const glance = float(1).sub(abs(dot(n, view)));
    const dark = vec3(0.002, 0.003, 0.006).add(U.horizon.mul(glance.mul(glance).mul(glance).mul(0.35)));
    // ---- a lit window's room behind its glass (phase 6's sixth step: interior mapping): the view's ray turned into the
    // piece's own frame (its glass facing +z, its x along the wall: every turn the kit makes is about the vertical) and
    // met with a box the window's bay wide, its floor high and ROOM_D deep; its back wall, its side walls darker deeper
    // in, its floor, its ceiling with a light in it; one room in four with blinds down over the top of the glass, one in
    // seven with someone standing at the back. Near only (it fades to the plain lit pane by 260 m), and on walls only.
    const xA = vec3(n.z, 0, n.x.negate()), ray = normalize((positionWorld as N).sub(cameraPosition));
    const rx0 = dot(ray, xA), rz = dot(ray, n), ry0 = ray.y;
    const rx = mix(min(rx0, -1e-4), max(rx0, 1e-4), step(0, rx0)), ry = mix(min(ry0, -1e-4), max(ry0, 1e-4), step(0, ry0));
    const p0x = fract(pg.x.div(BAY)).mul(BAY), p0y = fract(pg.y.div(FLOOR)).mul(FLOOR);
    const tX = step(0, rx).mul(BAY).sub(p0x).div(rx), tY = step(0, ry).mul(FLOOR).sub(p0y).div(ry);
    const tZ = float(ROOM_D).div(max(rz.negate(), 1e-4));
    const tHit = min(min(tX, tY), tZ);
    const hx = p0x.add(rx.mul(tHit)), hy = p0y.add(ry.mul(tHit)), depth = tHit.mul(max(rz.negate(), 1e-4)), deep = depth.div(ROOM_D);
    const onBack = step(tZ, min(tX, tY)), onFlat = step(tY, tX).mul(float(1).sub(onBack)), onSide = float(1).sub(onBack).sub(onFlat);
    const onCeil = onFlat.mul(step(0, ry)), onFloor = onFlat.sub(onCeil);
    const figX = hash(h.mul(97).add(3)).mul(BAY - 1.2).add(0.6);
    const figure = step(hash(h.mul(311).add(7)), 0.14).mul(max(step(abs(hx.sub(figX)), 0.24).mul(step(hy, 1.45)), step(length(vec2(hx.sub(figX), hy.sub(1.62))), 0.15)));
    const ceilLight = step(abs(hx.sub(BAY / 2)), 0.55).mul(step(abs(depth.sub(ROOM_D * 0.5)), 0.9));
    const shade = onBack.mul(float(0.78).mul(float(1).sub(figure.mul(0.85))))
      .add(onSide.mul(float(0.64).sub(deep.mul(0.3))))
      .add(onFloor.mul(float(0.3).sub(deep.mul(0.12))))
      .add(onCeil.mul(float(0.45).add(ceilLight.mul(1.4))));
    const blind = step(hash(h.mul(53).add(11)), 0.25).mul(step(float(1).sub(hash(h.mul(71).add(5)).mul(0.7).add(0.2)), p0y.div(FLOOR)));
    const room = mix(shade, float(0.55).add(step(0.35, fract(p0y.mul(16))).mul(0.25)), blind);
    const inside = float(1).sub(smoothstep(120, 260, dist)).mul(step(abs(n.y), 0.5));
    let band: N = vec3(0);
    let glass: N = mix(dark, litCol.mul(mix(float(1), room.mul(1.25), inside)), lit);
    if (music?.lead) {
      // ---- the lead instrument: each of its notes lights one whole floor, higher the higher the note, right round every
      // building near the road tall enough to show it: one band of light at one height down both sides of the street,
      // moving with the melody (by the height in the world, every storey of the kit's FLOOR over the last; the walls
      // between the windows too). Till 2026-12-19 it was pairs of windows here and there along the floor, and among
      // hundreds of lit ones they read as rooms (the owner: "i'm not seeing anything on the buildings that obviously
      // matches up in the normal moments")
      const Ld = music.lead, p = positionWorld as N;
      const near = float(1).sub(smoothstep(LEAD_FAR[0], LEAD_FAR[1], length(p.xz.sub(Ld.car.xz)))).mul(step(LEAD_LEAST - 0.5, tall));
      const first = floor(Ld.car.y.add(2).div(FLOOR)).add(1);
      const hiF = min(tall.sub(1), first.add(LEAD_FLOORS - 1)), loF = max(min(first, hiF.sub(3)), 0);
      const storey = floor(p.y.sub(0.15).div(FLOOR));
      let on: N = float(0);
      for (let k = 0; k < Ld.count; k++) {
        const s = Ld.slots.element(k) as N;
        const row = floor(mix(loF, hiF, s.x).add(0.5));
        on = max(on, step(abs(storey.sub(row)), 0.5).mul(s.y));
      }
      on = on.mul(near).mul(step(abs(n.y), 0.5));
      band = Ld.tint.mul(on);
      glass = glass.mul(float(1).sub(Ld.on.mul(near).mul(flood ? mix(float(LEAD_DIM), float(0.2), flood.on) : LEAD_DIM))).mul(float(1).sub(on)).add(band.mul(mix(float(1), room.mul(0.5).add(0.6), inside)).mul(1.9));
    }
    if (music?.eq) {
      // (the far city's equalizer, in the building's own panes: every one of a lit floor's, each a little its own
      // brightness)
      const E = music.eq(attribute("kAt", "vec2") as N, fl.add(0.5).mul(FLOOR), tall.mul(FLOOR)), up = step(LEAD_LEAST - 0.5, tall);
      glass = glass.mul(float(1).sub(E.on.mul(up).mul(music.eqDim ?? 0.75))).add(E.light.mul(up).mul(hash(h.mul(2048).add(23)).mul(0.35).add(0.65)));
    }
    const light = col.mul(2.2).add(0.25);
    // a shop: warm, or the building's colour, or cool; one in seven shut, the rest each its own brightness
    const sh = hash(hs.mul(331).add(17));
    const shopTint = mix(mix(vec3(1.0, 0.55, 0.28), col.mul(1.2), step(0.6, sh)), vec3(0.55, 0.75, 1.0), step(0.85, sh));
    const shop = shopTint.mul(mix(0.06, 1.0, step(0.14, hash(hs.mul(53).add(9)))).mul(hash(hs.mul(97).add(5)).mul(0.6).add(0.6)));
    // a lobby: warm or cool by the building, brighter up to its ceiling (6.6 m), some bays a little dimmer
    const lobbyTint = mix(vec3(1.0, 0.84, 0.62), vec3(0.78, 0.9, 1.0), step(0.6, hash(seed.add(77.5))));
    const lobby = lobbyTint.mul(smoothstep(0, 6.6, pg.y).mul(0.55).add(0.4)).mul(hs.mul(0.3).add(0.75)).mul(U.windows);
    // a sign: the building's colour, a white tinted by it, or the windows' warm, each its own brightness; one in nine
    // dark, one in eight buzzing (its words are the signs' pass's)
    const sh2 = hash(hs.mul(271).add(29));
    const signTint = mix(mix(col.mul(1.5), mix(col, vec3(1), 0.55).mul(1.1), step(0.55, sh2)), win.mul(1.2), step(0.82, sh2));
    const buzz = U.snare ? U.snare(hs.mul(90000)).mul(1.7).add(0.9) : mix(float(1), step(0.25, fract(U.time.mul(hash(hs.add(3.5)).mul(3).add(1.5)))).mul(0.6).add(0.4), step(hash(hs.mul(19).add(41)), 0.125));
    const sign = signTint.mul(mix(0.05, 1.0, step(0.11, hash(hs.mul(37).add(13))))).mul(hash(hs.mul(59).add(7)).mul(0.5).add(0.75)).mul(buzz);
    const blink = U.beacon ? U.beacon : step(fract(U.time.mul(0.55).add(hash(seed.add(5.5)))), 0.14);
    const beacon = vec3(1.0, 0.06, 0.04).mul(blink.mul(4).add(0.3));
    const fill = shell.add(band.mul(0.55)).mul(is(PART_ID.shell)).add(shell.mul(0.7).add(band.mul(0.4)).mul(is(PART_ID.trim))).add(glass.mul(is(PART_ID.glass)))
      .add(light.mul(is(PART_ID.light))).add(shop.mul(is(PART_ID.shop))).add(beacon.mul(is(PART_ID.beacon))).add(lobby.mul(is(PART_ID.lobby)))
      .add(sign.mul(is(PART_ID.sign)));
    if (U.debug === "floor") return vec3(fract(fl.mul(0.137)), 0, 0);
    if (U.debug === "bay") return vec3(0, fract(bay.mul(0.137)), 0);
    if (U.debug === "seed") return vec3(0, 0, fract(seed.mul(0.0137)));
    if (U.debug === "h") return vec3(h);
    if (U.debug === "lit") return vec3(lit, row, 0);
    if (U.debug === "part") return vec3(is(PART_ID.glass), is(PART_ID.shell), is(PART_ID.trim));
    if (U.debug === "pg") return vec3(fract(pg.x.div(BAY)), fract(pg.y.div(FLOOR)), 0);
    if (music?.foot) {
      // (the bass rolling out under the deck and up the walls beside the road: a glow from the street, gone by 9 m up)
      const F = music.foot, p = positionWorld as N, up = max(p.y.sub(F.road.y), 0);
      const by = exp(up.div(-3)).mul(float(1).sub(smoothstep(60, 240, length(p.xz.sub(F.road.xz))))).mul(step(abs(n.y), 0.5)).mul(step(0.5, tall));
      lines = lines.add(F.tint.mul(by.mul(F.bass).mul(0.12)));
    }
    // (a drop: the outlines up behind its wave, every line and wall flaring at its front)
    if (flood) lines = lines.mul(flood.on.mul(0.45).add(1)).add(col.mul(flood.front.mul(lineB.mul(2.6).add(step(abs(n.y), 0.5).mul(0.16)))).mul(step(0.5, tall)));
    // (and a glow down the walls from the top)
    if (music?.snap) lines = lines.add(col.mul(lineB.mul(top.mul(1.2).add(1.8)).add(top.mul(top).mul(step(abs(n.y), 0.5)).mul(0.35))).mul(snap));
    if (own) return mix(fill.add(lines), U.fogColor!, float(1).sub(exp(dist.mul(U.fog!).mul(haze!).pow(2).negate())));
    return fill.add(lines);
  })();
  if (music?.jolt && music.car && !own) {
    const J = music.jolt, C = music.car;
    m.positionNode = Fn(() => {
      const p = positionLocal as N, tall = floor(floor((attribute("kInfo", "vec4") as N).y.add(0.5)).div(256).add(0.001));
      const d = length(p.xz.sub(C.xz));
      const one = (age: N, vel: N) => { const a = age.sub(d.div(JOLT_SPEED)); return step(0, a).mul(exp(max(a, 0).mul(-4.5))).mul(sin(max(a, 0).mul(14))).mul(min(vel, 1.2)); };
      const w = one(J.x, J.y).add(one(J.z, J.w)).mul(exp(d.div(-380))).mul(step(0.5, tall));
      return vec3(p.x, p.y.add(min(max(p.y, 0), JOLT_TOP).mul(JOLT).add(smoothstep(0, 10, p.y).mul(JOLT_LOW)).mul(w)), p.z);
    })();
  }
  return m;
}

/** A building where it stands: its lot's place and turn, its colours, how many of its windows are lit (0 to 3; by its
 *  seed if not given). */
export interface Sited { b: Building; at: Matrix4; col: Color; win: number; lit?: number }
const litOf = (s: Sited): number => s.lit ?? (Math.imul(s.b.seed | 0, 0x2c1b3c6d) >>> 29) % 4;
const infoW = (s: Sited): number => STYLES.indexOf(s.b.style) + 8 * s.win + 32 * Math.max(0, Math.min(3, Math.round(litOf(s))));

export interface KitStats { buildings: number; pieces: number; triangles: number; draws: number }

/** Pieces drawn only in the near ring though they are no roof's clutter: small things on a building's front. */
const SMALL = new Set(["strip.blade"]);

const geoCache = new Map<string, BufferGeometry>();
function pieceGeometry(name: string, flat = false, cat: Record<string, Piece> = PIECES): BufferGeometry {
  const key = flat ? `${name}~flat` : name;
  let g = geoCache.get(key);
  if (!g) { const p = cat[name]; g = (flat ? p.flat!() : p.make()).geometry(); geoCache.set(key, g); }
  return g;
}

/** Which ring a mesh of drawBuildings' draws in (its userData.ring): "near" (a wall's or a base's full piece), "far"
 *  (its flat version, the same instances), or "both" (everything else). */
export type Ring = "near" | "far" | "both";

/** The buildings as one group: an instanced mesh a kind of piece, the roofs' caps one mesh (on a material of its own:
 *  its values are the vertices', not an instance's). `mats` shares the two materials between groups (the drive's
 *  chunks), made here if not given. With `rings`, a wall's or a base's far version too, a mesh of its own on the same
 *  instances (hidden: the caller shows one ring or the other, by userData.ring). */
export function drawBuildings(list: Sited[], U: KitUniforms, mats?: { pieces: Material; caps: Material }, rings = false, cat: Record<string, Piece> = PIECES): { group: Group; stats: KitStats } {
  const mat = mats?.pieces ?? kitMaterial(U);
  const group = new Group();
  group.name = "kit";
  // (by piece: each instance's building and its placement, side by side, not an object a piece: a city grid's million
  // and a half of them, 2026-12-18)
  const byPiece = new Map<string, { s: Sited[]; p: Building["placements"] }>();
  for (const s of list) for (const p of s.b.placements) {
    let l = byPiece.get(p.piece);
    if (!l) byPiece.set(p.piece, (l = { s: [], p: [] }));
    l.s.push(s); l.p.push(p);
  }
  let triangles = 0, pieces = 0, draws = 0;
  const atScale = list.reduce((a, s) => Math.max(a, s.at.getMaxScaleOnAxis()), 1);
  for (const [name, items] of byPiece) {
    const g = pieceGeometry(name, false, cat).clone();
    const n = items.p.length;
    const info = new Float32Array(n * 4), col = new Float32Array(n * 3), mid = new Float32Array(n * 2);
    // (made empty and given its matrices: made with n, it fills n of them with the identity first)
    const mesh = new InstancedMesh(g, mat, 0);
    mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(n * 16), 16);
    mesh.count = n;
    // (each instance's matrix written straight into the buffer: its building's matrix times its own turn about the
    // vertical, its scale and its place, the columns of the turned and scaled one worked out by hand. compose() and a
    // multiply each were a third of the city grid's building time: 2026-12-18)
    const arr = mesh.instanceMatrix.array as Float32Array;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, most = 0;
    // (a building's own values once for its run of pieces, and a turn's cosine and sine once for a run of the same
    // turn: a building's pieces come together, most of them square to it)
    let last: Sited | null = null, e = list[0]?.at.elements ?? [], seed = 0, iw = 0, cr = 0, cg = 0, cb = 0, lastRot = NaN, c = 1, sn = 0, tall = 0;
    for (let i = 0; i < n; i++) {
      const s = items.s[i], p = items.p[i], o = i * 16;
      if (s !== last) { last = s; e = s.at.elements; seed = s.b.seed % 50000; iw = infoW(s); tall = Math.max(0, Math.min(255, Math.round(s.b.floors))); cr = s.col.r; cg = s.col.g; cb = s.col.b; }
      if (p.rot !== lastRot) { lastRot = p.rot; c = Math.cos(p.rot); sn = Math.sin(p.rot); }
      const ax = c * p.sx, az = -sn * p.sx, cx = sn * p.sz, cz = c * p.sz, px = p.x, py = p.y, pz = p.z, sy = p.sy;
      arr[o] = e[0] * ax + e[8] * az; arr[o + 1] = e[1] * ax + e[9] * az; arr[o + 2] = e[2] * ax + e[10] * az; arr[o + 3] = e[3] * ax + e[11] * az;
      arr[o + 4] = e[4] * sy; arr[o + 5] = e[5] * sy; arr[o + 6] = e[6] * sy; arr[o + 7] = e[7] * sy;
      arr[o + 8] = e[0] * cx + e[8] * cz; arr[o + 9] = e[1] * cx + e[9] * cz; arr[o + 10] = e[2] * cx + e[10] * cz; arr[o + 11] = e[3] * cx + e[11] * cz;
      const tx = e[0] * px + e[4] * py + e[8] * pz + e[12], ty = e[1] * px + e[5] * py + e[9] * pz + e[13], tz = e[2] * px + e[6] * py + e[10] * pz + e[14];
      arr[o + 12] = tx; arr[o + 13] = ty; arr[o + 14] = tz; arr[o + 15] = e[3] * px + e[7] * py + e[11] * pz + e[15];
      info[i * 4] = seed; info[i * 4 + 1] = Math.max(0, p.floor) + 256 * tall; info[i * 4 + 2] = p.bay; info[i * 4 + 3] = iw;
      col[i * 3] = cr; col[i * 3 + 1] = cg; col[i * 3 + 2] = cb;
      mid[i * 2] = e[12]; mid[i * 2 + 1] = e[14];
      if (tx < x0) x0 = tx; if (tx > x1) x1 = tx; if (ty < y0) y0 = ty; if (ty > y1) y1 = ty; if (tz < z0) z0 = tz; if (tz > z1) z1 = tz;
      const sm = Math.max(Math.abs(p.sx), Math.abs(sy), Math.abs(p.sz));
      if (sm > most) most = sm;
    }
    const kInfo = new InstancedBufferAttribute(info, 4), kCol = new InstancedBufferAttribute(col, 3), kAt = new InstancedBufferAttribute(mid, 2);
    g.setAttribute("kInfo", kInfo);
    g.setAttribute("kCol", kCol);
    g.setAttribute("kAt", kAt);
    mesh.instanceMatrix.needsUpdate = true;
    // (its bounds from its instances' places and the piece's own, at the most any is scaled, its buildings' matrices
    // turning and moving them only: InstancedMesh's own goes through every instance's matrix, a tenth of the grid's
    // building time)
    if (!g.boundingSphere) g.computeBoundingSphere();
    const gs = g.boundingSphere!, reach = (gs.center.length() + gs.radius) * most * atScale;
    mesh.boundingSphere = new Sphere(new Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + reach);
    mesh.name = `kit:${name}`;
    group.add(mesh);
    triangles += (g.attributes.position.count / 3) * n; pieces += n; draws++;
    // (with rings: the roofs' clutter and the small things on fronts only in the near ring: a few pixels past it, and a
    // draw each in every chunk of the far one, which the frame's time went on: 2026-12-17, the outskirts' kit)
    mesh.userData.ring = (rings && (cat[name].role === "roof" || SMALL.has(name)) ? "near" : "both") as Ring;
    if (rings && cat[name].flat) {
      // the far version: its own geometry, the same instances (their matrices and values shared, not copied)
      const gf = pieceGeometry(name, true, cat).clone();
      gf.setAttribute("kInfo", kInfo);
      gf.setAttribute("kCol", kCol);
      gf.setAttribute("kAt", kAt);
      const far = new InstancedMesh(gf, mat, 0);
      far.instanceMatrix = mesh.instanceMatrix;
      far.count = n;
      far.boundingSphere = mesh.boundingSphere;
      far.name = `kit:${name}~flat`;
      mesh.userData.ring = "near" as Ring; far.userData.ring = "far" as Ring;
      far.visible = false;
      group.add(far);
    }
  }
  // the roofs: each cap's outline filled, at its height
  const P: number[] = [], Nn: number[] = [], B: number[] = [], Ln: number[] = [], I: number[] = [], C: number[] = [];
  const v = new Vector3();
  for (const s of list) for (const cap of s.b.caps) {
    const contour = cap.pts.map(([x, z]) => new Vector2(x, z));
    const tris = ShapeUtils.triangulateShape(contour, []);
    for (const t of tris) {
      for (let k = 0; k < 3; k++) {
        const [x, z] = cap.pts[t[k]];
        v.set(x, cap.y, z).applyMatrix4(s.at);
        P.push(v.x, v.y, v.z); Nn.push(0, 1, 0); B.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0); Ln.push(0, 0, 0, PART_ID.shell);
        I.push(s.b.seed % 50000, 256 * Math.max(0, Math.min(255, Math.round(s.b.floors))), 0, infoW(s)); C.push(s.col.r, s.col.g, s.col.b);
      }
    }
  }
  if (P.length) {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(P, 3)); g.setAttribute("normal", new Float32BufferAttribute(Nn, 3));
    g.setAttribute("bary", new Float32BufferAttribute(B, 3)); g.setAttribute("lines", new Float32BufferAttribute(Ln, 4));
    g.setAttribute("kInfo", new Float32BufferAttribute(I, 4)); g.setAttribute("kCol", new Float32BufferAttribute(C, 3));
    g.computeBoundingSphere();
    const caps = new Mesh(g, mats?.caps ?? kitMaterial(U));
    caps.name = "kit:caps";
    // (in every ring but the stand-ins': drawn as the walls are. Till 2026-12-18 it had none, and the drive's chunks
    // never showed their roofs)
    caps.userData.ring = "both" as Ring;
    group.add(caps);
    triangles += P.length / 9; draws++;
  }
  return { group, stats: { buildings: list.length, pieces, triangles: Math.round(triangles), draws } };
}
