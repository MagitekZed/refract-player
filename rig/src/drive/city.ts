// The night drive's city (a spike, 2026-12-16): everything the route (route.ts) lays out, drawn once when the song loads,
// instanced and chunked along the road so the camera's frustum drops what is behind. The music moves it through a handful
// of uniforms the page sets each frame (CityUniforms): the kick flares the lamp the car is passing and the highway's
// barrier lights, the hi-hat steps their chasers, the snare flickers a third of the signs, the sub's booms light the sky,
// the voice lights the billboards and its own line of tubes, the passage's level lights the windows.
//
// Placeholder art on purpose (the owner's test: does it feel like driving to the song?): boxes with windows drawn by the
// shader, signs as neon outlines and made-up glyphs, lamps as poles with a glowing head and a pool of light on the road.
// One material samples the wet road's mirror (the road, the pavements and the ground together): two materials on one
// mirror would draw one into the mirror's own picture.
import { CylinderGeometry,
  BoxGeometry, PlaneGeometry, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4,
  DataTexture, RedFormat, UnsignedByteType, LinearFilter, RenderTarget, HalfFloatType, LinearMipmapLinearFilter,
  Quaternion, Vector2, Vector3, Vector4, Color, Group, Mesh, DoubleSide, AdditiveBlending, type Material, type Object3D, type Camera,
} from "three";
import { MeshBasicNodeMaterial, QuadMesh, RendererUtils } from "three/webgpu";
import {
  Fn, uniform, attribute, vec2, vec3, float, floor, fract, step, smoothstep, abs, exp, max, min, mix, clamp, hash,
  positionWorld, normalWorld, uv, cameraPosition, length, fwidth, normalize, reflector, mx_noise_float, sin,
  positionGeometry, atan, positionLocal, texture, log2, round, mod, faceDirection, uniformArray,
  cameraViewMatrix, cameraProjectionMatrix, vec4,
} from "three/tsl";
import { signWord, streetName, roofWord } from "./sign-words.ts";
import type { CoverArt } from "../wall-cover.ts";
import { BOARD, BOARD_GLYPHS, boardPlaces, type BoardSays } from "./game-boards.ts";
import { WorksDraw } from "./game-works-draw.ts";
import type { Works } from "./game-works.ts";
import { SlalomDraw } from "./game-slalom-draw.ts";
import { signFont, wordRow, fillSignFont, ATLAS_COLS, WORD_MAX, TABLE_COLS, LATIN_ASPECT, KANA_ASPECT, type SignFont } from "./sign-font.ts";
import {
  frameAt, frameOf, sectionAt, stream, sAt, vAt, ROAD_HALF, CAR_LANE, DS, type Route, type RouteSection, type District, type Frame,
} from "./route.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";
import { TRAFFIC, creasedCar, lampsOf, optionsIn, chooseVariant, type CarModels, type Variant } from "./models.ts";
import { building as kitBuild, type Building as KitBuilding } from "./kit-build.ts";
import { drawBuildings, kitMaterial, WINDOWS, type KitMusic, type Sited, type KitUniforms } from "./kit-draw.ts";
import { FLOOD_SPEED, LEAD_SLOTS, leadTint, signalOffset, STRUM_SPEED, TAPE_N, TAPE_S, WAVE_SPEED, wirePlace, type BandMusic } from "./music.ts";
import { EQ_BANDS } from "./spectrum.ts";
import { carLat, carS as gameCarS, indicatorOn, laneLat, onRoad, slid, trafficV, KIND_SIZE, LANE_W, SLIDE, type GameCar, type Slalom, type Weave } from "./game-types.ts";
import { FLOOR } from "./kit-geo.ts";
import { planLandmarks, planBridge, planRiver, buildLandmarks, LANDMARK_HAZE, type Landmarks, type LandmarkStats, type KeepOut } from "./landmarks.ts";
import { buildFreeway, planCrossings, planGantries, planExits, crossingPath, deckUnder, BARRIER_TOP, DECK_EDGE, type Crossing, type Gantry, type Exit, type FrontLot, type FreewayStats, type Span } from "./freeway.ts";
import type { Style as KitStyle } from "./kit-pieces.ts";
import { planWater, buildFloor, buildLand, buildWater, waterFrom, leaveOutOfWater, NOT_IN_WATER, MIRRORS_ONLY, PICTURE_ONLY, type Water } from "./ground.ts";
import { planShore, buildShore, type ShoreStats } from "./shore.ts";
import { pickLot, planLots, buildLots, type Lot, type LotStats } from "./lots.ts";
import { planOutskirts, planStreets, buildProps, staffAt, STAFF, type PropStats } from "./props.ts";
import { planPlaces, buildPlaces, type Places } from "./places.ts";
import { planGridSteps, inPoly, FAMILY_OF, type GridWorld, type GridPlan } from "./grid-plan.ts";
import { inBreaths } from "../pace.ts";
import { planLanes, CYCLE, CYCLE_T, ROAD_GREEN, type LaneNet } from "./life-plan.ts";
import { planStreetDraw, along, rot as rightOf, EXIT_FROM, LAMP_ARM, LAMP_LAT, GATE_LAT, roadMouths, standLamps, clearPlaces, atGrade, type StreetDraw } from "./streets-plan.ts";
import { buildStreets, type StreetsBuilt } from "./streets.ts";
import { planBlocks, GROUND_Y, DISTRICT_HEIGHT, type Recipe, type Tint, type BlocksStats } from "./blocks-plan.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** How the city is drawn (`?look=` on the page; the owner compared them on 2026-12-17 and chose the synth: "i think
 *  synth is the way we're going to go"): "synth" (the page's default) black boxes edged in neon over a glowing grid, a
 *  banded sun at the road's end, mountains round the horizon, the music running through all of it; "lines" (the runner-up)
 *  a black void, everything drawn only by its edges; "now" the first test's; "rain" that pushed (facades in the
 *  district's hues, twice the signs, coloured haze, a wetter road, rain). */
export type Look = "now" | "rain" | "synth" | "lines";

/** A box's edges in its geometry's own space (centre, half sizes), about `px` pixels wide on screen at any distance. */
export function boxEdgeAt(px: number | N, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): N {
  const g = positionGeometry as N;
  const dx = float(hx).sub(abs(g.x.sub(cx))), dy = float(hy).sub(abs(g.y.sub(cy))), dz = float(hz).sub(abs(g.z.sub(cz)));
  const near = (d: N) => float(1).sub(smoothstep(0, fwidth(d).mul(px).add(1e-5), d));
  // on a face its own axis is always "near": a second one near makes the edge
  return clamp(near(dx).add(near(dy)).add(near(dz)).sub(1), 0, 1);
}
/** The buildings' unit box (its base at 0). */
const boxEdge = (px: number | N): N => boxEdgeAt(px, 0, 0.5, 0, 0.5, 0.5, 0.5);

/** The kick's shock front (blast.ts): how far it runs for a kick of strength 1 and more (m), and how fast it slows (s):
 *  out fast, then settling, a shock front's (it ran out at a steady 150 m/s and crossed the city in half a second). */
export const RING_REACH = [14, 26] as const;
export const RING_TAU = 0.13;
/** The front's radius `age` seconds after a kick of strength `vel` (the CPU's and the shaders' alike). */
export const ringRadius = (age: number, vel: number): number => (RING_REACH[0] + RING_REACH[1] * Math.min(1.2, vel)) * (1 - Math.exp(-age / RING_TAU));
const ringRadiusN = (age: N, vel: N): N => float(RING_REACH[0]).add(min(vel, 1.2).mul(RING_REACH[1])).mul(float(1).sub(exp(age.div(-RING_TAU))));
/** The kick's rings at world point p: a soft band where the front runs, over the ground and up the city near the car,
 *  the last two blast moments' (the U.kickRing: their age and strength; route.ts, blastMoments). */
export function kickRings(U: CityUniforms, p: N): N {
  const d = length(p.xz.sub(U.carPos.xz));
  const one = (age: N, vel: N) => { const x = d.sub(ringRadiusN(age, vel)).div(6); return exp(x.mul(x).negate()).mul(exp(age.mul(-3))).mul(min(vel, 1.2)); };
  return one(U.kickRing.x, U.kickRing.y).add(one(U.kickRing.z, U.kickRing.w));
}
/** The blast on the ground (a colour): the shock front a crisp line, white-hot as it leaves and the section's accent as
 *  it slows; the ground lit inside it, fading toward the car; a dashed echo running behind it at 60 %, turning; and the
 *  road under the car flashing as it fires. Sparks, embers and the wall of light at the front are blast.ts's. */
export function blastGround(U: CityUniforms, p: N, lines: boolean): N {
  const rel = p.xz.sub(U.carPos.xz);
  const d = length(rel);
  const aa = fwidth(d).mul(1.5).add(0.02);
  const theta = atan(rel.y, rel.x);
  const one = (age: N, vel: N) => {
    const r = ringRadiusN(age, vel);
    const life = exp(age.mul(-3)).mul(min(vel, 1.2)).mul(step(0, age));
    const x = d.sub(r);
    const front = float(1).sub(smoothstep(aa, aa.mul(2).add(0.1), abs(x)));
    // (the wake a glow just inside the front, not a lit disc: at 0.32 it washed the lower frame on a drop; its power held
    // to the inside, x <= 0: outside, some tens to a few hundred metres past the ring by its size, the exp overflowed to
    // infinity, and that times the step's 0 is not a number, so the road and the ground past it drew black from the
    // drive's first version to 2026-12-17, the owner's "a hard horizontal line where the road turns from a road into a
    // blank black texture")
    const wake = exp(min(x, 0).div(r.mul(0.1).add(0.8))).mul(step(x, 0)).mul(0.1);
    const dash = step(0.45, fract(theta.mul(48 / (2 * Math.PI)).add(age.mul(3))));
    const echo = float(1).sub(smoothstep(aa, aa.mul(2).add(0.05), abs(d.sub(r.mul(0.6))))).mul(dash).mul(exp(age.mul(-5))).mul(0.5);
    const flash = exp(d.mul(d).div(-9)).mul(exp(age.div(-0.06))).mul(1.0);
    const hot = exp(age.div(-0.1));
    const white = lines ? vec3(0.9, 0.95, 1) : vec3(1, 0.93, 0.85);
    return mix(U.accent, white, hot.mul(0.55)).mul(front.mul(1.4)).add(U.accent.mul(wake.add(echo))).add(U.primary.mul(flash)).mul(life);
  };
  return one(U.kickRing.x, U.kickRing.y).add(one(U.kickRing.z, U.kickRing.w));
}
/** How hard the moment hits, for the outlined looks' lines: the blast's rings, a drop's first seconds (a build drains the
 *  picture instead: main.ts);
 *  never more than 2.6 times (the review of 2026-12-17: every line multiplied together washed the drop to white). */
export const hitOf = (U: CityUniforms, p: N): N => float(1).add(min(kickRings(U, p).mul(1.0).add(U.drop.mul(0.8)), 1.6));

export interface CityUniforms {
  time: N; carS: N; carLat: N; planeY: N;
  /** the game's: how much brighter what stays lit on the road is drawn (its lines, its cars, the headlights), for the whole
   *  picture to be turned down with the city's power (game-power.ts); 1 everywhere else */
  stay: N;
  kick: N; snare: N; hatStep: N; sub: N; voice: N; level: N;
  windowGain: N; signGain: N; lampGain: N; fogDensity: N; fogColor: N;
  primary: N; secondary: N; accent: N;
  /** the outlined looks' music: the car's place (the kick's rings run out from it); the last two kicks' age and
   *  strength (x, y the last's, z, w the one before); four meters (x the low end, y the snare and the passage, z the
   *  hats, w the voice: its pitch while it sings); a drop's first seconds (1 falling to 0); a build's way through (0..1);
   *  the beat's phase (0..1) */
  carPos: N; kickRing: N; meters: N; drop: N; build: N; beat: N;
  /** the sky's colour at the horizon (the page's), and the sun's direction: the far ground and the mountains glow into
   *  the one, the mountains part under the other */
  horizon: N; sunDir: N;
  /** the band's parts (music.ts): the lead's notes alight (LEAD_SLOTS of them) and how much it has been playing; the
   *  pads; the lamps' swell where there are no drums; the tape, the last TAPE_S seconds of the bass, the guitar, the
   *  kick and the snare, the newest first */
  lead: N; leadOn: N; leadCol: N; bassCol: N; pads: N; swell: N; tape: DataTexture;
  /** the song's spectrum now (spectrum.ts: a row of EQ_BANDS, each its level and its peak), and how much of it shows */
  eq: DataTexture; eqOn: N;
  /** the music's own clock (musicTime: what moves by itself in the city moves by it), the water's (it runs by the song's
   *  loudness) and the traffic signals'; how far the guitar's light has run; the hats' light; which snare this is; the red
   *  lights' blink (the snare's, or the bar's swell where there are no drums) */
  /** the kick on the street lamps; a drop's full power and how long ago it landed (music.ts's powerAt) */
  thump: N; power: N; dropAge: N;
  tm: N; flow: N; signalT: N; strummed: N; hats: N; snareN: N; beacon: N;
}

/** The bass's wave over the ground `d` metres from the road (0..1): what it played d / WAVE_SPEED ago, so each note runs
 *  out from the road either side, weaker as it goes. */
const tapeAt = (U: CityUniforms, age: N): N => (texture(U.tape, vec2(age.div(TAPE_S), 0.5)) as N).level(0);
const bassAt = (U: CityUniforms, d: N): N => tapeAt(U, d.div(WAVE_SPEED)).r;
/** The kick's light on a street lamp `d` metres from the car: every lamp at once, as it is heard, a little weaker far off;
 *  harder through a drop. */
const thumpAt = (U: CityUniforms, d: N): N => U.thump.mul(exp(d.div(-900))).mul(U.power.mul(0.5).add(1));
/** The snare on the buildings' outlines `d` metres from the car, all at once; where there are no drums, the lamps' soft
 *  swell on each bar. */
const snapAt = (U: CityUniforms, d: N): N => max(U.snare.mul(exp(d.div(-450))), U.swell.mul(0.5));
/** A drop on the city `d` metres from the car: the wave's front as it passes there (it runs out from the car at
 *  FLOOD_SPEED), and the full power behind it, held till the drop's part is over. */
export const floodAt = (U: CityUniforms, d: N): { front: N; on: N } => {
  const a = U.dropAge.sub(d.div(FLOOD_SPEED)), past = step(0, a);
  return { front: past.mul(exp(max(a, 0).mul(-3.2))).mul(U.power), on: past.mul(U.power) };
};
/** The far city's equalizer (the owner, 2026-12-19: "having buildings in the distant background having sort of that
 *  'equalizer' effect on them ... more like a normal music eq", "only on the buildings that are far enough away that they
 *  don't have the foreground treatment"): every building past EQ_FROM from the car, where the lead's floors have faded, is
 *  one bar of it, the bass at the picture's left edge and the treble at its right by where the building stands in it. Its
 *  own windows light, a floor at a time from the ground up as far as its band is loud, in the section's first colour and,
 *  over half way, its second, the peak a brighter floor held over them. (At first rows of light right across the walls,
 *  which had nothing to do with the windows on them: the owner, "they're just uniform bands of light ... a little too
 *  bright".) `c` the building's middle (x, z), `y` how high up it the middle of the window's floor is, of `H`.
 *  `light` a window's on that floor; `on` how far the building is in it: its other windows dim by EQ_DIM of that. */
const EQ_FROM = [320, 460] as const;
export const eqLight = (U: CityUniforms, c: N, y: N, H: N): { light: N; on: N } => {
  const on = smoothstep(EQ_FROM[0], EQ_FROM[1], length(c.sub(U.carPos.xz))).mul(U.eqOn);
  const v = (cameraViewMatrix as N).mul(vec4(c.x, U.carPos.y, c.y, 1));
  const at = clamp(v.x.div(max(v.z.negate(), 1)).mul((cameraProjectionMatrix as N).element(0).x).mul(0.5).add(0.5), 0, 1);
  const bar = (texture(U.eq, vec2(at.mul(EQ_BANDS - 1).add(0.5).div(EQ_BANDS), 0.5)) as N).level(0);
  // (the peak one floor of a low building, two of a tower)
  const under = step(y, bar.r.mul(H)), gap = bar.g.mul(H).sub(y), thick1 = step(45, H).add(1).mul(EQ_FLOOR);
  const peak = step(0, gap).mul(step(gap, thick1)).mul(step(0.03, bar.g));
  // (the section's colours deepened: a pale one's windows, thousands of them, came out a white haze; and a blue's as
  // bright to the eye as a green's)
  const deep = (c0: N): N => {
    const lo = min(min(c0.x, c0.y), c0.z).mul(0.85), hi = max(max(c0.x, c0.y), c0.z), d = c0.sub(lo).div(max(hi.sub(lo), 0.05));
    return d.mul(clamp(float(0.5).div(d.x.mul(0.21).add(d.y.mul(0.72)).add(d.z.mul(0.07)).add(0.15)), 0.85, 2));
  };
  const low = deep(U.primary), high = deep(U.secondary), col = mix(low, high, smoothstep(0.52, 0.66, y.div(max(H, 1))));
  // (through some of the haze, which takes a quarter of it at 500 m downtown and four fifths at 900)
  const air = length(c.sub((cameraPosition as N).xz)).mul(U.fogDensity), clear = min(exp(air.mul(air).mul(0.6)), 2.5);
  const light = mix(col.mul(under.mul(EQ_LIGHT[0])), mix(high, vec3(1), 0.12).mul(EQ_LIGHT[1]), peak).mul(on).mul(clear);
  return { light, on };
};
/** How bright its windows are, and its peaks'; how much a building's other windows dim under it; a floor (m). */
const EQ_LIGHT = [0.75, 1.15] as const, EQ_DIM = 0.75, EQ_FLOOR = 3.6;
/** A snare's flash on one of the city's signs: each hit lights four in ten of them up, others each time. */
const snarePick = (U: CityUniforms, seed: N): N => step(hash(seed.add(U.snareN.mul(613)).add(0.5)), 0.4).mul(U.snare);
export function bassWave(U: CityUniforms, d: N): N {
  return bassAt(U, d).mul(smoothstep(6, 14, d)).mul(exp(d.div(-130))).mul(step(d, WAVE_SPEED * TAPE_S * 0.98));
}

export function cityUniforms(): CityUniforms {
  const tape = new DataTexture(new Uint8Array(TAPE_N * 4), TAPE_N, 1);
  tape.minFilter = tape.magFilter = LinearFilter;
  tape.needsUpdate = true;
  const eq = new DataTexture(new Uint8Array(EQ_BANDS * 4), EQ_BANDS, 1);
  eq.minFilter = eq.magFilter = LinearFilter;
  eq.needsUpdate = true;
  return {
    time: uniform(0), carS: uniform(0), carLat: uniform(CAR_LANE), planeY: uniform(0), stay: uniform(1),
    kick: uniform(0), snare: uniform(0), hatStep: uniform(0), sub: uniform(0), voice: uniform(0), level: uniform(0.5),
    windowGain: uniform(1), signGain: uniform(1), lampGain: uniform(1), fogDensity: uniform(0.004), fogColor: uniform(new Color(0.03, 0.012, 0.04)),
    primary: uniform(new Color("#ff2a6d")), secondary: uniform(new Color("#05d9e8")), accent: uniform(new Color("#ffd0e0")),
    carPos: uniform(new Vector3()), kickRing: uniform(new Vector4(99, 0, 99, 0)), meters: uniform(new Vector4()),
    drop: uniform(0), build: uniform(0), beat: uniform(0),
    horizon: uniform(new Color(0.05, 0.02, 0.07)), sunDir: uniform(new Vector3(0, 0.13, -1)),
    lead: uniformArray(Array.from({ length: LEAD_SLOTS }, () => new Vector4())), leadOn: uniform(0), leadCol: uniform(new Color(1, 1, 1)), bassCol: uniform(new Color(1, 1, 1)), pads: uniform(0), swell: uniform(0), tape, eq, eqOn: uniform(0),
    thump: uniform(0), power: uniform(0), dropAge: uniform(999), tm: uniform(0), flow: uniform(0), signalT: uniform(0), strummed: uniform(0), hats: uniform(0), snareN: uniform(0), beacon: uniform(0),
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// placing things in the road's frame

const Y_AXIS = new Vector3(0, 1, 0);
const _m = new Matrix4(), _q = new Quaternion(), _p = new Vector3(), _sc = new Vector3();

/** A matrix in the road's frame at distance s: `side` metres right, `up` metres over `base`, turned `turn` (rad) about
 *  the up axis from the road's heading, scaled. Local -z runs along the road, local +x to its right. */
export function placed(r: Route, s: number, side: number, base: number, turn: number, sx: number, sy: number, sz: number): Matrix4 {
  const f = frameAt(r, s);
  _q.setFromAxisAngle(Y_AXIS, -f.heading + turn);
  _p.set(f.x + f.rx * side, base, f.z + f.rz * side);
  _sc.set(sx, sy, sz);
  return _m.compose(_p, _q, _sc);
}

/** The chunks along the road (m): each batch's instances and each of the kit's pieces a mesh a chunk, culled whole and
 *  the kit's rings chosen by them. 700 since 2026-12-17 (it was 350): a frame's time over the outskirts' kit went on its
 *  draws, not its triangles (moving the rings in changed nothing), and the longer chunks halved them: the bench's
 *  outskirts rows from 14-15 ms to 10.5-11.5 (median), 17.5 to 13.5-15.5 (p95). */
const CHUNK = 700;

/** Where an instance's values are (its chunk's, and its place in them), to be changed before the chunk is drawn. */
type Added = { v: Record<string, number[]>; i: number };
/** Instances gathered into chunks along the road, each its own InstancedMesh (culled by its bounding sphere), all on one
 *  material that reads the per-instance values by name. */
class Batch {
  private chunks = new Map<number | string, { m: number[]; v: Record<string, number[]> }>();
  constructor(private geo: BufferGeometry, private mat: Material, private sizes: Record<string, number>, private name: string) {}
  add(s: number, m: Matrix4, vals: Record<string, number[]>): Added { return this.addKey(Math.floor(s / CHUNK), m, vals); }
  /** One in a chunk of its own choosing (the city grid's lamps, by their cell in the world). */
  addKey(key: number | string, m: Matrix4, vals: Record<string, number[]>): Added {
    // (a building's box knows where its middle stands and how high its building is, its own top where that is all of it:
    // the far city's equalizer)
    if (this.sizes.bAt) vals = { ...vals, bAt: [m.elements[12], m.elements[14], vals.bHigh?.[0] ?? vals.bInfo[2]] };
    let c = this.chunks.get(key);
    if (!c) { c = { m: [], v: Object.fromEntries(Object.keys(this.sizes).map((k) => [k, []])) }; this.chunks.set(key, c); }
    c.m.push(...m.elements);
    for (const k of Object.keys(this.sizes)) c.v[k].push(...vals[k]);
    return { v: c.v, i: c.m.length / 16 - 1 };
  }
  get count(): number { let n = 0; for (const c of this.chunks.values()) n += c.m.length / 16; return n; }
  meshes(): InstancedMesh[] {
    const out: InstancedMesh[] = [];
    for (const [key, c] of this.chunks) {
      const n = c.m.length / 16;
      const g = this.geo.clone();
      for (const [k, size] of Object.entries(this.sizes)) g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(c.v[k]), size));
      const mesh = new InstancedMesh(g, this.mat, n);
      mesh.instanceMatrix.array.set(c.m);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.name = `${this.name}:${key}`;
      out.push(mesh);
    }
    return out;
  }
}

const col3 = (hex: string, k = 1): number[] => { const c = new Color(hex); return [c.r * k, c.g * k, c.b * k]; };

// ---------------------------------------------------------------------------------------------------------------------
// the materials

function buildingMaterial(): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  return m;
}

/** Windows on every wall in a grid the shader draws from the wall's own place (a few lit by the building's share), a
 *  band of the district's neon at the crown, the street's light spilling up the lowest floors. */
function setBuildingLook(m: MeshBasicNodeMaterial, U: CityUniforms, look: Look): void {
  const info = attribute("bInfo", "vec4") as N; // seed, lit share, top y, base y
  const tint = attribute("bTint", "vec4") as N; // window colour, crown on
  const crownCol = attribute("bCrown", "vec3") as N;
  m.colorNode = Fn(() => {
    const n = normalWorld as N, p = positionWorld as N;
    // the seed comes through the varyings a hair off its whole number: rounded, or a window's pixels hash apart
    const seed = floor(info.x.add(0.5));
    const side = float(1).sub(step(0.5, abs(n.y)));
    const u = p.x.mul(n.z.negate()).add(p.z.mul(n.x));
    const v = p.y.sub(info.w);
    const gu = u.div(3.2), gv = v.div(3.6);
    const fu = fract(gu), fv = fract(gv);
    // the window's edges smoothed over a pixel (the derivative of the grid's place)
    const wu = fwidth(gu).add(1e-4), wv = fwidth(gv).add(1e-4);
    // (a falling edge as 1 - smoothstep: smoothstep with its edges reversed is undefined in GLSL, the WebGL fallback's)
    const win = smoothstep(float(0.18).sub(wu), float(0.18).add(wu), fu).mul(float(1).sub(smoothstep(float(0.82).sub(wu), float(0.82).add(wu), fu)))
      .mul(smoothstep(float(0.26).sub(wv), float(0.26).add(wv), fv)).mul(float(1).sub(smoothstep(float(0.8).sub(wv), float(0.8).add(wv), fv)));
    const h1 = hash(floor(gu).add(60000).add(floor(gv).mul(131071)).add(seed));
    // (half the boxes lit a floor at a time, as the kit's offices are: a floor in the share mostly lit, the rest nearly
    // dark; the other half one by one; phase 6, so the far grid reads like the near one)
    // (a drop lights these too, its wave and its full power: the tunnels' blocks and every far box)
    const flood = look === "synth" ? floodAt(U, length(p.xz.sub(U.carPos.xz))) : null;
    const share = flood ? max(info.y.mul(U.windowGain), flood.on.mul(0.8).mul(step(0.001, info.y))) : info.y.mul(U.windowGain);
    const rowOn = step(hash(floor(gv).mul(17).add(seed.mul(3)).add(11.5)), share.mul(1.1));
    const lit = mix(step(h1, share), rowOn.mul(step(h1, 0.85)).add(float(1).sub(rowOn).mul(step(h1, 0.03))), step(hash(seed.add(71.5)), 0.5));
    const bright = hash(h1.mul(4096).add(11)).mul(0.65).add(0.35);
    const warmCool0 = mix(vec3(1, 0.78, 0.5), tint.rgb, step(0.25, hash(h1.mul(8192).add(5))));
    const warmCool = look === "rain" ? mix(warmCool0, crownCol, step(0.6, hash(h1.mul(512).add(17))).mul(0.7)) : warmCool0;
    const belowRoof = step(p.y, info.z.sub(1.6));
    const aboveStreet = step(4.2, v);
    const sharp = warmCool.mul(win.mul(lit).mul(bright).mul(belowRoof).mul(aboveStreet).mul(side));
    // far off, a wall's windows are less than a pixel: their average (a third of the wall is window) instead of a shimmer
    const dist = length(p.sub(cameraPosition));
    const avg = tint.rgb.mul(share.mul(0.24).mul(side).mul(belowRoof).mul(aboveStreet));
    const crowded = smoothstep(0.55, 1.3, max(wu, wv));
    const windows = mix(sharp, avg, max(smoothstep(700, 1600, dist), crowded));
    const crown = crownCol.mul(side.mul(smoothstep(info.z.sub(2.8), info.z.sub(2.2), p.y)).mul(step(p.y, info.z.sub(1.2))).mul(tint.a)).mul(2.2);
    const onGround = step(info.w, 0.5);
    const shop = crownCol.mul(side.mul(step(0.4, v)).mul(step(v, 3.4)).mul(step(0.45, hash(floor(gu.mul(0.5)).add(90000).add(seed)))).mul(step(0.001, info.y)).mul(onGround).mul(0.55));
    const spill = crownCol.mul(exp(v.negate().div(7)).mul(0.07).mul(side).mul(onGround));
    const facade = vec3(0.012, 0.013, 0.019).mul(float(0.55).add(abs(n.x).mul(0.45)));
    if (look === "synth" || look === "lines") {
      const synth = look === "synth";
      const hit = hitOf(U, p);
      // the floors: a line at each, most buildings a meter of the music lighting them from the ground up (which of the
      // four by its seed, how high by its own share), the meter's top floor brightest
      const H = max(info.z.sub(info.w), 1);
      const fl = v.div(3.6);
      const fd = fract(fl);
      const fw = fwidth(fl).add(1e-4);
      const floorLine = float(1).sub(smoothstep(0, fw.mul(1.1), min(fd, float(1).sub(fd))));
      const k = floor(hash(seed.add(31)).mul(4));
      const M = U.meters;
      const meter = mix(mix(mix(M.x, M.y, step(0.5, k)), M.z, step(1.5, k)), M.w, step(2.5, k));
      const metered = synth ? float(0) : step(hash(seed.add(91)), 0.72);
      const reach = meter.mul(hash(seed.add(57)).mul(0.7).add(0.45));
      const frac = v.div(H);
      const under = step(frac, reach).mul(metered);
      const hd = frac.sub(reach).mul(H).div(2.2);
      const head = exp(hd.mul(hd).negate()).mul(metered).mul(step(0.03, reach));
      const crowdF = float(1).sub(smoothstep(0.18, 0.5, fw));
      const floors = floorLine.mul(side).mul(belowRoof).mul(crowdF).mul(synth ? float(0.05).add(under.mul(0.6)).add(head.mul(1.2)) : float(0.05).add(under.mul(0.9)).add(head.mul(1.8)));
      // far off the lines go to the second colour (the lines look's depth); in the synth they thin and dim with distance
      // instead (the review: edges as bright at 300 m as at 20 m flattened the city), the near ones held under the hero's
      const edgeCol = synth ? crownCol : mix(crownCol, U.secondary.mul(0.7), smoothstep(150, 1100, dist));
      const far = smoothstep(60, 700, dist);
      const edges = synth
        ? edgeCol.mul(boxEdge(mix(2.6, 1.3, far)).mul(mix(1.7, 0.5, far)).mul(hit))
        : edgeCol.mul(boxEdge(1.8).mul(1.9).mul(hit));
      const lit = crownCol.mul(floors).mul(hit);
      // (in its windows, each a little its own brightness; far off, the share of the wall they are. Its antennas and the
      // piers, with no windows, take no part)
      const bAt = attribute("bAt", "vec3") as N, E = eqLight(U, bAt.xy, info.w.add(floor(gv).add(0.5).mul(3.6)), bAt.z);
      const panes = mix(win.mul(hash(h1.mul(2048).add(23)).mul(0.35).add(0.65)), float(0.3), max(smoothstep(700, 1600, dist), crowded));
      const eq = E.light.mul(panes).mul(side).mul(belowRoof).mul(aboveStreet).mul(step(0.001, info.y));
      const rest = float(1).sub(E.on.mul(EQ_DIM));
      if (flood) return vec3(0.003, 0.002, 0.006).add(eq).add(edges.mul(flood.front.mul(1.6).add(flood.on.mul(0.35)).add(1))).add(lit).add(crownCol.mul(length(windows).mul(0.04)).mul(rest))
        .add(windows.mul(flood.on.mul(0.9)).mul(rest)).add(crownCol.mul(side.mul(flood.front).mul(0.14))).add(crown.mul(0.35).mul(hit));
      return edges.add(lit);
    }
    if (look === "rain") return facade.mul(0.7).add(crownCol.mul(0.05)).add(windows).add(crown.mul(1.3)).add(shop.mul(2)).add(spill.mul(3));
    return facade.add(windows).add(crown).add(shop).add(spill);
  })();
}

/** A neon sign (phase 6: docs/DRIVE-WORLD-PLAN.md section 12): its word (sign-words.ts, drawn from the font's atlas:
 *  sign-font.ts) inside an outline tube, on a dark panel. Its kind (sInfo.y): 0 a board, 1 a blade (its word down it),
 *  2 a billboard, 3 a street's name plate, 4 a roof's letter, 5 a ticker (its word scrolling across), 6 a marquee (a
 *  border of bulbs chasing round it), 7 an arrow (pointing along it, its word in its shaft), 8 a disc. The snare
 *  flickers a third of them and the voice lights the billboards; one in nine buzzes, one in fourteen has a letter out.
 *  `rows`: the font's atlas's and table's heights (set once the font is made, after the signs).
 *  `live`: the game's boards (game-boards.ts), kind 11: what they say changes as it is driven. */
function signMaterial(U: CityUniforms, look: Look, font: SignFont, rows: { atlas: N; table: N }, art: { tex: DataTexture; has: N }, live?: LiveBoard): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  const info = attribute("sInfo", "vec4") as N; // seed, kind, width, height
  const col = attribute("sCol", "vec3") as N;
  const col2 = attribute("sCol2", "vec3") as N;
  const word = attribute("sWord", "vec4") as N; // its row in the font's table, its letters, its script (1 kana), down (1) or across
  const kindIs = (k: number) => step(k - 0.5, info.y).mul(step(info.y, k + 0.5));
  // (kind 10 the intro's title board: a billboard always showing the song's cover, buildCity's title)
  // (and 11 a board of the game's, a billboard while it has nothing to say)
  const titleK = kindIs(10), billboard = kindIs(2).add(titleK).add(kindIs(11)), plate = kindIs(3), letterK = kindIs(4), ticker = kindIs(5), marquee = kindIs(6), arrow = kindIs(7), disc = kindIs(8), holo = kindIs(9);
  const q = uv() as N;
  const seed = floor(info.x.add(0.5));
  const W = info.z, H = info.w;
  // (read the right way round from either side: a blade or a roof's board is seen from behind as often as not)
  const x = mix(float(1).sub(q.x), q.x, step(0, faceDirection)).mul(W), y = q.y.mul(H);
  // ---- its outline, as the distance in from it: a rectangle's, a disc's, or an arrow's (a shaft and a head, pointing
  // either way by its seed); the panel cut to it
  const flip = step(0.5, hash(seed.add(41))).mul(arrow);
  const ax = mix(x, W.sub(x), flip);
  const head = min(H.mul(0.9), W.mul(0.35)), shaftH = H.mul(0.62), sy0 = H.sub(shaftH).mul(0.5);
  const dRect = min(min(x, W.sub(x)), min(y, H.sub(y)));
  const R = min(W, H).mul(0.5);
  const dDisc = R.sub(length(vec2(x.sub(W.mul(0.5)), y.sub(H.mul(0.5)))));
  const dShaft = min(min(ax, W.sub(head).sub(ax)), min(y.sub(sy0), sy0.add(shaftH).sub(y)));
  const slope = H.mul(0.5).div(head);
  const dHead = min(ax.sub(W.sub(head)), W.sub(ax).mul(slope).sub(abs(y.sub(H.mul(0.5)))).div(slope.mul(slope).add(1).sqrt()));
  const dIn = mix(mix(dRect, dDisc, disc), max(dShaft, dHead), arrow);
  m.opacityNode = step(-0.005, dIn) as N;
  m.alphaTest = 0.5;
  // ---- a board of the game's: two lines, a large one over a small one, each letter's glyph a number of its own; nothing
  // on it, it is a billboard like the rest
  const boardLight = !live ? null : (): { light: N; on: N } => {
    const isBoard = kindIs(11), upper = step(H.mul(BOARD.split), y), line = float(1).sub(upper);
    const n = mix(live.n.x, live.n.y, line), box = mix(vec2(H.mul(BOARD.split), H.mul(1 - BOARD.top)), vec2(H.mul(BOARD.foot), H.mul(BOARD.split - BOARD.gap)), line);
    const hL = box.y.sub(box.x), wL = W.mul(0.9), lh = min(hL, wL.div(max(n, 1).mul(LATIN_ASPECT))), lw = lh.mul(LATIN_ASPECT);
    const c = x.sub(W.sub(lw.mul(n)).mul(0.5)).div(lw), v = y.sub(box.x).sub(hL.sub(lh).mul(0.5)).div(lh), k = floor(c), u = fract(c);
    const at = clamp(k, 0, BOARD.letters - 1).add(line.mul(BOARD.letters));
    const g = (live.glyphs.element(at.toInt()) as N).x, gi = max(g.sub(1), 0);
    const auv = vec2(mod(gi, ATLAS_COLS).add(float(0.5).add(u.sub(0.5).mul(LATIN_ASPECT))).div(ATLAS_COLS), floor(gi.div(ATLAS_COLS)).add(float(1).sub(v)).div(rows.atlas));
    const span = max(fwidth(c).mul(LATIN_ASPECT), fwidth(v)).mul(64), sd = texture(font.atlas, auv).level(log2(max(span, 1))).r;
    const e = max(fwidth(sd), 0.004), edge = float(0.5).sub(min(e.mul(0.9), 0.2));
    const inIt = step(0, k).mul(step(k, n.sub(0.5))).mul(step(0, v)).mul(step(v, 1)).mul(step(0.5, g));
    const glyph = smoothstep(edge.sub(e), edge.add(e), sd).mul(inIt), halo = smoothstep(0.14, 0.5, sd).mul(inIt).mul(float(1).sub(glyph));
    return { light: live.col.mul(glyph.add(halo.mul(0.35)).mul(live.glow)), on: isBoard.mul(step(0.5, live.n.x)) };
  };
  m.colorNode = Fn(() => {
    // (a street's name plate: a thin edge, its letters steady; a roof's letter: its letter alone)
    const thin = max(max(plate, letterK), holo);
    const inset = mix(min(W, H).mul(0.07).add(0.08), min(W, H).mul(0.06).add(0.015), thin);
    const tubeLine = float(1).sub(smoothstep(0.0, 0.07, abs(dIn.sub(inset))));
    // a marquee's bulbs in place of its tube: every 0.42 m round its edge, a third of them lit, chasing round
    const SP = 0.42;
    const exb = min(x, W.sub(x)), eyb = min(y, H.sub(y)), onTB = step(eyb, exb);
    const along = mix(y, x, onTB), across = mix(exb, eyb, onTB);
    const bulb = float(1).sub(smoothstep(0.06, 0.11, length(vec2(fract(along.div(SP)).sub(0.5).mul(SP), across.sub(inset)))));
    // (a step a hat: music.ts)
    const chase = step(fract(floor(along.div(SP)).add(onTB.mul(7)).add(U.hatStep).div(3).add(0.01)), 0.34);
    const bulbs = bulb.mul(mix(float(0.16), float(1), chase)).mul(marquee);
    // (the hats' home: a light running round the tube of one sign in two, a step a hat, while they play)
    const runs = step(hash(seed.add(61)), 0.5).mul(float(1).sub(plate)).mul(float(1).sub(billboard));
    const runner = step(fract(floor(along.div(0.55)).add(onTB.mul(5)).sub(U.hatStep).div(8).add(0.01)), 0.13).mul(runs).mul(U.hats);
    const tube = tubeLine.mul(runner.mul(2.2).add(1)).mul(float(1).sub(marquee)).mul(float(1).sub(letterK)).mul(mix(float(1), float(0.35), plate)).mul(mix(float(1), float(0.25), holo));
    // ---- the box its word is laid in: the inside; an arrow's shaft; a disc's square
    const pad = inset.mul(2.2), dh = R.mul(0.66);
    const X0 = mix(mix(pad, W.mul(0.5).sub(dh), disc), mix(pad, head.add(pad.mul(0.5)), flip), arrow);
    const X1 = mix(mix(W.sub(pad), W.mul(0.5).add(dh), disc), mix(W.sub(head).sub(pad.mul(0.5)), W.sub(pad), flip), arrow);
    const Y0 = mix(mix(pad, H.mul(0.5).sub(dh), disc), sy0.add(pad.mul(0.6)), arrow);
    const Y1 = mix(mix(H.sub(pad), H.mul(0.5).add(dh), disc), sy0.add(shaftH).sub(pad.mul(0.6)), arrow);
    const iw = max(X1.sub(X0), 0.01), ih = max(Y1.sub(Y0), 0.01), xt = x.sub(X0), yt = y.sub(Y0);
    const inner = step(0, xt).mul(step(xt, iw)).mul(step(0, yt)).mul(step(yt, ih));
    // ---- its word: the letters in cells across the box (or down a blade, or scrolling across a ticker), each from
    // the font's atlas
    const n = max(word.y, 1), aspect = mix(float(LATIN_ASPECT), float(KANA_ASPECT), word.z), down = word.w;
    // (across: as tall as the box, or less to fit the word; down: as wide, or less to fit it; a ticker's as tall as
    // its box, the word and a gap passing through it right to left)
    const lhA = min(ih, iw.div(n.mul(aspect))), lwA = lhA.mul(aspect);
    const cA = xt.sub(iw.sub(lwA.mul(n)).mul(0.5)).div(lwA), vA = yt.sub(ih.sub(lhA).mul(0.5)).div(lhA);
    const lwT = ih.mul(aspect);
    const cT = mod(xt.div(lwT).add(U.tm.mul(2.2)).add(hash(seed.add(43)).mul(20)), n.add(3)), vT = yt.div(ih);
    const cX = mix(cA, cT, ticker), vX = mix(vA, vT, ticker);
    const lwD = min(iw, ih.mul(aspect).div(n)), lhD = lwD.div(aspect);
    const cD = ih.add(lhD.mul(n)).mul(0.5).sub(yt).div(lhD), uD = xt.sub(iw.sub(lwD).mul(0.5)).div(lwD);
    const k = floor(mix(cX, cD, down)), u = mix(fract(cX), uD, down), v = mix(vX, float(1).sub(fract(cD)), down);
    const inWord = step(0, k).mul(step(k, n.sub(0.5))).mul(step(0, u)).mul(step(u, 1)).mul(step(0, v)).mul(step(v, 1)).mul(step(0.5, word.y));
    const tcol = mod(word.x, TABLE_COLS), trow = floor(word.x.div(TABLE_COLS).add(0.001));
    const cell = texture(font.table, vec2(tcol.mul(WORD_MAX).add(k).add(0.5).div(WORD_MAX * TABLE_COLS), trow.add(0.5).div(rows.table))).level(float(0));
    const g = round(cell.r.mul(255)).add(round(cell.g.mul(255)).mul(256));
    const gi = max(g.sub(1), 0);
    const auv = vec2(mod(gi, ATLAS_COLS).add(float(0.5).add(u.sub(0.5).mul(aspect))).div(ATLAS_COLS), floor(gi.div(ATLAS_COLS)).add(float(1).sub(v)).div(rows.atlas));
    // (its mip by how many of the atlas's texels a pixel spans: the cells' edges would ask for the smallest)
    const span = max(fwidth(mix(cX, uD, down)).mul(aspect), fwidth(mix(vX, cD, down))).mul(64);
    const sd = texture(font.atlas, auv).level(log2(max(span, 1))).r;
    const e = max(fwidth(sd), 0.004);
    // (never thinner than about a pixel and a fifth: the edge eased outward as the sign gets small)
    const edge = float(0.5).sub(min(e.mul(0.9), 0.2));
    // (one sign in fourteen with a letter out, back for a moment on the snare)
    const outK = step(hash(seed.add(29)), 0.07).mul(float(1).sub(plate)).mul(float(1).sub(billboard));
    const outLetter = floor(hash(seed.add(31)).mul(n));
    const sputter = step(0.25, U.snare);
    const letterOn = float(1).sub(outK.mul(step(abs(k.sub(outLetter)), 0.5)).mul(float(1).sub(sputter.mul(0.7))));
    const on = inWord.mul(step(0.5, g)).mul(letterOn);
    const glyph = smoothstep(edge.sub(e), edge.add(e), sd).mul(on).mul(inner);
    const halo = smoothstep(0.14, 0.5, sd).mul(on).mul(inner).mul(float(1).sub(glyph));
    // (the snare's home: each hit flashes four signs in ten, others each time; till 2026-12-19 a third of them went dark
    // on it, and one in nine buzzed at a pace of its own)
    const flash = snarePick(U, seed).mul(float(1).sub(plate)).mul(1.7).add(0.9);
    // a billboard: a loop of its two colours (bands scrolling, rings running out, chevrons), brighter while the voice
    // sings; or one in five the song's cover (phase 6's fourth step: the rig's rules, two-tone in the sign's colours, a
    // light cover as its negative), a square at its full height in its middle, once the page has it (setCover)
    const pat = hash(seed.add(53));
    // (their loops on the music's clock: a step a beat)
    const bands = sin(y.mul(0.9).sub(U.tm.mul(2.4)).add(x.mul(0.25)).add(seed.mul(0.001))).mul(0.5).add(0.5);
    const rings = sin(length(vec2(x.sub(W.mul(0.5)), y.sub(H.mul(0.5)))).mul(1.3).sub(U.tm.mul(3))).mul(0.5).add(0.5);
    const chev = smoothstep(0.35, 0.65, fract(abs(y.sub(H.mul(0.5))).mul(0.25).add(x.mul(0.18)).sub(U.tm.mul(1))));
    const loop = mix(col, col2, mix(mix(bands, rings, step(0.34, pat)), chev, step(0.67, pat))).mul(float(0.35).add(U.voice.mul(1.8)));
    const cu = x.sub(W.sub(H).mul(0.5)).div(H), inSq = step(0, cu).mul(step(cu, 1));
    const tone = texture(art.tex, vec2(cu, float(1).sub(q.y))).r;
    const toneC = mix(col.mul(min(tone.mul(2), 1).pow(1.4)), mix(col, col2, tone.sub(0.5).mul(2)), step(0.5, tone)).mul(inSq).mul(float(0.8).add(U.voice.mul(0.5)));
    const showCover = max(step(hash(seed.add(47)), 0.2), titleK).mul(art.has);
    const picture0 = mix(loop, toneC, showCover).mul(inner);
    // (drawn only in lines: its picture as a raster of them)
    const picture = look === "lines" ? picture0.mul(step(fract(y.mul(1.4)), 0.16)).mul(2) : picture0;
    const letters = col.mul(glyph.mul(look === "synth" ? 1.6 : 2.2).add(halo.mul(0.45))).add(vec3(1, 1, 1).mul(glyph.mul(0.35)));
    const bulbCol = vec3(1.0, 0.78, 0.45).mul(bulbs.mul(2.6));
    const plain = col.mul(tube.mul(look === "synth" ? 2.2 : 3.4)).add(letters).mul(flash).add(bulbCol);
    const lit = mix(plain, plain.mul(0.6).add(picture), billboard);
    const says = boardLight?.();
    // (a hologram, kind 9, drawn added to what is behind it: its scan lines running up with the beat, a glitch on the snare, its
    // field a faint glow of its colour)
    const scan = float(0.5).add(step(0.5, fract(y.mul(2.6).sub(U.tm.mul(1.6)))).mul(0.5));
    const glitch = float(1).sub(snarePick(U, seed.add(59)).mul(0.6));
    const holoCol = lit.mul(scan).mul(glitch).mul(3.2).add(col2.mul(0.07).mul(scan));
    const shown = mix(lit.mul(U.signGain).add(col.mul(look === "lines" ? 0 : 0.03)), holoCol.mul(U.signGain), holo);
    // (its frame lit with its letters, on black)
    return says ? mix(shown, says.light.add(live!.col.mul(tubeLine.mul(0.55).mul(live!.glow))).add(0.002), says.on) : shown;
  })();
  return m;
}

/** What the game's boards say just now: each letter's glyph (0 a space), BOARD.letters a line, in `x`; the letters in each of
 *  the two lines (none in the first: they are billboards like the rest); their colour, and how bright. */
interface LiveBoard { glyphs: N; n: N; col: N; glow: N }

/** A lamp's head (and a tunnel's ceiling bar, a far street lamp, a crossing's signal): its colour, and on the beat whose
 *  kick it stands for, a flare as the car passes under it. */
function lampMaterial(U: CityUniforms, look: Look): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  const info = attribute("lInfo", "vec4") as N; // beat time, hot, base brightness, kind (0 lamp, 1 far, 2 signal)
  const col = attribute("lCol", "vec3") as N;
  const flare = attribute("lFlare", "vec3") as N;
  m.colorNode = Fn(() => {
    const since = U.time.sub(info.x);
    // (a street's lamp, out in the city grid: -y how far from the road it stands)
    const street = step(info.y, -0.5);
    // (the kick's home: every lamp in the city at once, the road's own, info.y 1000 + where along it they stand, hardest;
    // the other looks' lamps flare as the car passes, on the beats with a kick)
    const onRoad = step(500, info.y);
    const thump = thumpAt(U, length((positionWorld as N).sub(U.carPos)));
    const burst = look === "synth" ? thump.mul(onRoad).mul(1.6) : step(0, since).mul(exp(since.negate().mul(4.5))).mul(max(info.y, 0));
    const lamp = col.mul(info.z).mul(U.lampGain).mul(mix(float(1).add(U.swell.mul(0.9)), float(0.6).add(thump.mul(2.6)), street)).add(flare.mul(burst.mul(look === "synth" ? 3.5 : 6)));
    // a crossing's signal turns green two seconds before the car crosses on the downbeat
    const signal = mix(vec3(3, 0.15, 0.1), vec3(0.15, 3, 0.8), step(-2, since));
    // a beacon on a tower's antenna: blinking with the snare, lit by a drop
    const beacon = col.mul(float(0.25).add(U.beacon.mul(3)).add(U.drop.mul(1)));
    // a signal's lamp (phase 7): x the junction's offset in the cycle (life-plan.ts's lightAt), y its way, z which lamp
    // (0 the green at the foot, 1 the amber, 2 the red); the road's crossroads' (kind 5) x the time the car crosses:
    // green from ROAD_GREEN before to 2 s after, amber 2 s more, red the rest (its cross traffic going, life-plan.ts)
    const p0 = mod((U.signalT as N).add(info.x).add(info.y.mul(CYCLE_T / 2)), CYCLE_T);
    const gGreen = step(p0, CYCLE.green), gAmber = step(CYCLE.green, p0).mul(step(p0, CYCLE.green + CYCLE.amber));
    const since2 = (U.time as N).sub(info.x);
    const rGreen = step(-ROAD_GREEN, since2).mul(step(since2, 2)), rAmber = step(2, since2).mul(step(since2, 4));
    const isRoad = step(4.5, info.w);
    const green = mix(gGreen, rGreen, isRoad), amber = mix(gAmber, rAmber, isRoad), red = float(1).sub(green).sub(amber);
    const slot = info.z;
    const on = step(slot, 0.5).mul(green).add(step(0.5, slot).mul(step(slot, 1.5)).mul(amber)).add(step(1.5, slot).mul(red));
    const hue = mix(mix(vec3(0.15, 3, 0.8), vec3(3, 1.3, 0.08), step(0.5, slot)), vec3(3, 0.15, 0.1), step(1.5, slot));
    const light = hue.mul(on.mul(0.97).add(0.03));
    return mix(mix(mix(lamp, signal, step(1.5, info.w)), beacon, step(2.5, info.w)), light, step(3.5, info.w));
  })();
  return m;
}

/** A gate over the road (the outlined looks, on the downbeats): a frame of neon brightening as the car comes to it,
 *  flaring as it passes under on its downbeat, strobing on the beat's halves through a build, all of them lit by a drop. */
function gateMaterial(U: CityUniforms): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  const info = attribute("gInfo", "vec4") as N; // downbeat time
  const col = attribute("gCol", "vec3") as N;
  m.colorNode = Fn(() => {
    const since = U.time.sub(info.x);
    const passing = step(0, since).mul(exp(since.mul(-2.2)));
    const coming = exp(info.x.sub(U.time).mul(-0.35)).mul(step(since, 0));
    const strobe = U.build.mul(step(fract(U.beat.mul(2)), 0.3));
    return col.mul(float(0.3).add(coming.mul(0.7)).add(passing.mul(1.3)).add(strobe.mul(1.2)).add(U.drop.mul(0.45)).add(kickRings(U, positionWorld as N).mul(0.6)));
  })();
  return m;
}

/** The pool of light under a lamp: additive, flaring with its head. */
function poolMaterial(U: CityUniforms, look: Look): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  const info = attribute("lInfo", "vec4") as N;
  const col = attribute("lCol", "vec3") as N;
  const flare = attribute("lFlare", "vec3") as N;
  m.colorNode = Fn(() => {
    const q = (uv() as N).sub(0.5).mul(2);
    const r2 = q.dot(q);
    const fall = clamp(float(1).sub(r2), 0, 1).pow(2.2);
    const since = U.time.sub(info.x);
    const burst = look === "synth" ? thumpAt(U, length((positionWorld as N).sub(U.carPos))).mul(step(500, info.y)) : step(0, since).mul(exp(since.negate().mul(4.5))).mul(info.y);
    const dist = length((positionWorld as N).sub(cameraPosition));
    const fog = exp(dist.mul(U.fogDensity).pow(2).negate());
    const k = look === "rain" ? 0.045 : look === "synth" ? 0.018 : 0.028;
    if (look === "synth") {
      // (the pool the kick throws, right across the road; the lamp's own at rest half as wide, as it was)
      const rest = clamp(float(1).sub(r2.mul(3.2)), 0, 1).pow(2.2);
      const hot = mix(flare, vec3(1), 0.1).mul(burst.mul(0.42)).mul(clamp(float(1).sub(r2), 0, 1).pow(2.4));
      return col.mul(info.z.mul(k).mul(U.lampGain).mul(float(1).add(U.swell.mul(1.6)))).mul(rest).add(hot).mul(fog);
    }
    return col.mul(info.z.mul(k).mul(U.lampGain).mul(float(1).add(U.swell.mul(1.6)))).add(flare.mul(burst.mul(0.3))).mul(fall).mul(fog);
  })();
  return m;
}

/** The kick's cone of light under each of the road's lamps (the synth's): from its head down to the road, there as the
 *  kick is heard and gone in a quarter of a second, soft at its edges, brightest at the top, its foot faded into the pool
 *  (or it ends in a ring on the road); nothing drawn between. Not
 *  on the lens: one the camera drives through fades as it comes. */
function coneMaterial(U: CityUniforms): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  const flare = attribute("lFlare", "vec3") as N;
  m.positionNode = mix(vec3(0, -5000, 0), positionLocal as N, step(0.02, U.thump));
  m.colorNode = Fn(() => {
    const p = positionWorld as N, v = (positionGeometry as N).y, dist = length(p.sub(cameraPosition));
    const edge = abs((normalWorld as N).dot(normalize((cameraPosition as N).sub(p)))).pow(1.4);
    const fog = exp(dist.mul(U.fogDensity).pow(2).negate()), lens = smoothstep(7, 18, dist).mul(exp(dist.div(-170)).mul(0.85).add(0.15));
    const hit = thumpAt(U, length(p.sub(U.carPos)));
    return mix(flare, vec3(1), 0.18).mul(edge.mul(v.mul(v).mul(0.6).add(0.4)).mul(smoothstep(0, 0.32, v)).mul(hit).mul(fog).mul(lens).mul(0.95));
  })();
  return m;
}

/** The melody's tubes: dim ahead, blazing while the note sounds, glowing on behind. On the power lines (side 0) nearly
 *  dark ahead and fading sooner behind, so what sounds now stands out on a line full of notes. */
function noteMaterial(U: CityUniforms, synth = false): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  const info = attribute("nInfo", "vec4") as N; // onset, offset, side, pitch
  const col = attribute("nCol", "vec3") as N;
  m.colorNode = Fn(() => {
    const t = U.time;
    const ahead = step(t, info.x);
    const sounding = step(info.x, t).mul(step(t, info.y));
    const after = step(info.y, t);
    const glow = ahead.mul(0.4).add(sounding.mul(2.5)).add(after.mul(exp(t.sub(info.y).negate().mul(0.8)).mul(1.2).add(0.35)));
    const wired = ahead.mul(0.04).add(sounding.mul(3.2)).add(after.mul(exp(t.sub(info.y).negate().mul(1.6)).mul(2).add(0.16)));
    // (beside the road in the synth: what sounds now well over what is coming and what has gone)
    const beside = synth ? ahead.mul(0.14).add(sounding.mul(1.9)).add(after.mul(exp(t.sub(info.y).negate().mul(5)).mul(0.9).add(0.07))) : glow;
    return col.mul(mix(wired, beside, step(0.5, abs(info.z))));
  })();
  return m;
}

// ---------------------------------------------------------------------------------------------------------------------
// the styles: what a section's music makes of its district

interface Style {
  height: number; spread: number; lit: number; window: string; crown: number; signs: number; hues: string[];
}
function styleOf(sec: RouteSection, look: Look): Style {
  const rnd = stream(sec.style);
  const c = sec.colours;
  const windows = ["#ffd49a", "#bfe3ff", "#ffe8c8", c.accent];
  // (the heights blocks-plan.ts's districtHeight draws alike, from the same first number)
  const [h, spread] = DISTRICT_HEIGHT[sec.district];
  const signs: Record<District, number> = { downtown: 1.3, strip: 3.2, ramp: 1, highway: 0.5, outskirts: 0.35, waterfront: 0.7, tunnel: 0 };
  return {
    height: h * (0.8 + rnd() * 0.5), spread, lit: 0.18 + rnd() * 0.22, window: windows[Math.floor(rnd() * windows.length)],
    crown: look === "synth" ? 0.85 : 0.25 + rnd() * 0.4, signs: signs[sec.district], hues: [c.primary, c.secondary, c.accent],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// the road's surfaces: one mesh, one material, the mirror


/** A calm mirror (the lighting pass, 2026-12-18; the owner: *"the road reflection has a lot of flickering"*): each frame
 *  the mirror's fresh picture blended into the last ones, `share` of it new, and the road reads the blend. The mirror is
 *  a reduced picture of a city of thin bright lines, read through a blurred mip: as the camera moves a line falls
 *  between its pixels on one frame and on them the next, and a small light crossing the mip's coarse texels steps in
 *  brightness; blended over a few frames the shimmer and the steps settle, and its lights' flashes ease. Not reprojected:
 *  over the two or three frames the blend reaches, the reflection's own motion is a smear along it, as a wet road's.
 *  (`stay`, the game's: the last pictures are of a scene drawn up by what that was then, and count as they were shown; or
 *  the cars' lamps, held over from a blackout, came back nine times too bright with the lights.) */
export function calmMirror(R: N, share: number, stay: N | null = null): void {
  if (share >= 1) return;
  const base = R.reflector as N;
  const own = base.updateBefore.bind(base);
  // (two pictures in turn, each read by its own blend: one blend reading the other's picture by a texture swapped each
  // frame was bound to the same picture on both of its reads)
  const hist = [0, 1].map(() => {
    const x = new RenderTarget(1, 1, { type: HalfFloatType });
    x.texture.minFilter = LinearMipmapLinearFilter;
    x.texture.generateMipmaps = true;
    return x;
  });
  const cur = texture(new DataTexture()) as N;
  const fresh = uniform(1), carry = uniform(1);
  let stayed = 1;
  const blends = hist.map((h) => {
    const m = new MeshBasicNodeMaterial();
    m.depthTest = false; m.depthWrite = false;
    const kept = (texture(h.texture) as N).sample(uv()) as N;
    m.colorNode = mix(stay ? kept.mul(carry) : kept, cur.sample(uv()), max(fresh, float(share)));
    return m;
  });
  const quad = new QuadMesh(blends[0]);
  let k = 0, main: object | null = null, state: N;
  const last = new Vector3(), look = new Vector3(), was = new Vector3(), at = new Vector3();
  base.updateBefore = (frame: N) => {
    // (the camera read first: the mirror's own drawing leaves the frame's camera at its own)
    const camera = frame.camera as Camera, renderer = frame.renderer;
    const out = own(frame);
    if (out === false || !base.hasOutput) return out;
    // (the page's own camera only: the first to draw the road)
    main ??= camera;
    if (camera !== main) return out;
    const rt = base.getRenderTarget(base.getVirtualCamera(camera)) as RenderTarget;
    // a fresh start on a resize, a jump or a cut: the last pictures are of another place
    camera.getWorldDirection(look);
    at.setFromMatrixPosition(camera.matrixWorld);
    const cut = at.distanceToSquared(last) > 36 || look.dot(was) < 0.985;
    last.copy(at); was.copy(look);
    fresh.value = cut ? 1 : 0;
    if (stay) { carry.value = (stay.value as number) / stayed; stayed = stay.value as number; }
    if (hist[0].width !== rt.width || hist[0].height !== rt.height) {
      for (const h of hist) h.setSize(rt.width, rt.height);
      fresh.value = 1;
    }
    cur.value = rt.texture;
    state = RendererUtils.resetRendererState(renderer, state);
    renderer.setRenderTarget(hist[1 - k]);
    quad.material = blends[k];
    quad.render(renderer);
    RendererUtils.restoreRendererState(renderer, state);
    base.textureNode.value = hist[1 - k].texture;
    k = 1 - k;
    return out;
  };
}

function surfaces(r: Route, U: CityUniforms, look: Look, fw = false, water: Water | null = null, reflectSamples = 4, mirror: { scale?: number; lod?: number; wet?: number; wobble?: number; calm?: number } = {}, alike = false): Mesh {
  const pos: number[] = [], surf: number[] = [], beat: number[] = [], idx: number[] = [];
  const beatF = (t: number): number => {
    const b = r.beatT;
    if (!b.length) return t * 2;
    let k = 0, hi = b.length - 1;
    if (t <= b[0]) return (t - b[0]) / Math.max(0.2, (b[1] ?? b[0] + 0.5) - b[0]);
    if (t >= b[hi]) return hi + (t - b[hi]) / Math.max(0.2, b[hi] - (b[hi - 1] ?? b[hi] - 0.5));
    while (k < hi) { const m = (k + hi + 1) >> 1; if (b[m] <= t) k = m; else hi = m - 1; }
    return k + (t - b[k]) / (b[k + 1] - b[k]);
  };
  const s0 = -400, s1 = r.length + 300;
  const n = Math.ceil((s1 - s0) / DS) + 1;
  // a band: two columns (lateral, height over the road or the ground) along the whole road
  const band = (latA: number, latB: number, kind: number, wet: number, yA: (y: number) => number, yB: (y: number) => number, withBeat: boolean, skip?: (s: number) => boolean) => {
    const first = pos.length / 3;
    for (let k = 0; k < n; k++) {
      const s = s0 + k * DS;
      const f = frameAt(r, s);
      const t = withBeat ? beatF(tAtFast(r, s)) : 0;
      for (const [lat, y] of [[latA, yA(f.y)], [latB, yB(f.y)]] as [number, number][]) {
        pos.push(f.x + f.rx * lat, y, f.z + f.rz * lat);
        surf.push(lat, s, kind, wet);
        beat.push(t);
      }
      if (k && !(skip && (skip(s) || skip(s - DS)))) { const a = first + (k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  };
  band(-ROAD_HALF, ROAD_HALF, 0, 1, (y) => y + 0.1, (y) => y + 0.1, true);
  // the deck's sides: down to the ground; with the freeway's kit to its underside, the underside drawn (under the
  // ground where the deck is an embankment), its fascia the barriers' (barriers())
  const foot = (y: number) => (fw ? deckUnder(y) : 0);
  band(-ROAD_HALF, -ROAD_HALF, 2, 0, (y) => y + 0.1, foot, false);
  band(ROAD_HALF, ROAD_HALF, 2, 0, foot, (y) => y + 0.1, false);
  if (fw) {
    const soffit = (y: number) => (deckUnder(y) > 0 ? deckUnder(y) : -0.05);
    band(DECK_EDGE, -DECK_EDGE, 2, 0, soffit, soffit, false);
  }
  // the pavements (none over water: the river under the bridge, ground.ts)
  band(-12, -ROAD_HALF - 0.05, 1, 0.6, () => 0.14, () => 0.14, false, water ? (s) => waterFrom(water, 0, s) <= 12 : undefined);
  band(ROAD_HALF + 0.05, 12, 1, 0.6, () => 0.14, () => 0.14, false, water ? (s) => waterFrom(water, 1, s) <= 12 : undefined);
  // the ground: one wide quad under everything
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let k = 0; k < r.x.length; k++) { minX = Math.min(minX, r.x[k]); maxX = Math.max(maxX, r.x[k]); minZ = Math.min(minZ, r.z[k]); maxZ = Math.max(maxZ, r.z[k]); }
  const M = 3500, g0 = pos.length / 3;
  for (const [x, z] of [[minX - M, minZ - M], [maxX + M, minZ - M], [minX - M, maxZ + M], [maxX + M, maxZ + M]]) { pos.push(x, 0, z); surf.push(0, 0, 3, 0.7); beat.push(0); }
  idx.push(g0, g0 + 2, g0 + 1, g0 + 1, g0 + 2, g0 + 3);

  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("surf", new Float32BufferAttribute(surf, 4));
  g.setAttribute("beatF", new Float32BufferAttribute(beat, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();

  // (multisampled, as the water's mirror: ground.ts)
  // (the calm mirror's blend builds the mips the road reads: the mirror's own picture is read whole, unmipped)
  const calm = mirror.calm ?? 0.4;
  const R = reflector({ resolutionScale: mirror.scale ?? 0.5, bounces: false, generateMipmaps: calm >= 1, samples: reflectSamples }) as N;
  R.target.rotateX(-Math.PI / 2);
  calmMirror(R, calm, alike ? U.stay : null);
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  const sf = attribute("surf", "vec4") as N;
  const bf = attribute("beatF", "float") as N;
  m.colorNode = Fn(() => {
    const lat = sf.x, s = sf.y, kind = sf.z;
    const p = positionWorld as N;
    const isRoad = step(kind, 0.5), isWalk = step(0.5, kind).mul(step(kind, 1.5)), isDeck = step(1.5, kind).mul(step(kind, 2.5)), isGround = step(2.5, kind);
    const aLat = abs(lat);
    const aa = fwidth(lat).mul(1.2).add(0.004);
    // (each line at least most of a pixel wide, as the buildings' are: far off its own 10-16 cm went under a pixel and
    // came and went as the road moved under it)
    const line = (c: number, w: number) => clamp(float(1).sub(abs(aLat.sub(c)).sub(max(float(w), fwidth(lat).mul(0.4))).div(aa)), 0, 1);
    const daa = fwidth(bf.mul(r.dash)).add(0.002);
    // (`r.dash` a beat: one about every ten metres, so the faster the car the more of them pass; the beat still keeps them)
    const df = fract(bf.mul(r.dash));
    // (far off, where a dash and its gap are under a pixel or two, their average: they went to nothing there, and the
    // lane lines stopped short of the road's far end)
    const dash = mix(smoothstep(0, daa, df).mul(float(1).sub(smoothstep(float(0.45).sub(daa), 0.45, df))), float(0.45), smoothstep(0.12, 0.35, daa));
    const marks = vec3(1, 0.55, 0.12).mul(line(0.16, 0.05).mul(0.5)).add(vec3(1).mul(line(3.5, 0.07).mul(dash).mul(0.55).add(line(7.0, 0.08).mul(0.4)))).mul(isRoad);
    // the car's headlights on the road ahead
    const ds = s.sub(U.carS);
    // (the spread kept off zero behind the car, where 0/0 is a NaN a zero weight does not clear; the square as x * x,
    // pow of a negative being undefined in WGSL)
    const spread = max(ds.mul(0.11).add(1.3), 0.5);
    const hx = lat.sub(U.carLat).div(spread);
    const hl = isRoad.mul(smoothstep(1.5, 5, ds)).mul(exp(max(ds.sub(5), 0).negate().div(30))).mul(exp(hx.mul(hx).negate()));
    const asphalt = vec3(0.009, 0.009, 0.012);
    const concrete = vec3(0.022, 0.022, 0.027);
    const groundCol = vec3(0.006, 0.006, 0.009);
    const baseCol = asphalt.mul(isRoad).add(concrete.mul(isWalk)).add(concrete.mul(0.7).mul(isDeck)).add(groundCol.mul(isGround));
    const kept = (x: N): N => (alike ? x.mul(U.stay) : x);
    const lit = alike ? baseCol.add(kept(baseCol.mul(hl.mul(14)))).add(kept(marks.mul(hl.mul(2.5).add(0.18)))) : baseCol.mul(hl.mul(14).add(1)).add(marks.mul(hl.mul(2.5).add(0.18)));
    // the wet road: the mirror streaked along the view's vertical, patchy where puddles are
    const puddle = smoothstep(-0.2, 0.5, mx_noise_float(p.xz.mul(0.09)) as N);
    // the wobble a ripple near the car, gone by 120 m (the review: far off it was a zigzag sliding at the road's speed)
    const camD = length(p.sub(cameraPosition));
    const wobble = (mx_noise_float(p.xz.mul(0.12)) as N).mul(0.0015 * (mirror.wobble ?? 1)).mul(float(1).sub(smoothstep(25, 120, camD)));
    const uv0 = (R.uvNode as N).add(vec2(wobble, 0));
    // the streak: looks up and down the mirror's picture at a blurred mip, spaced closer than its blur (a smear, not
    // copies, and no per-pixel jitter: that was a fixed screen-door the picture slid under), the far ones weaker
    const LOD = mirror.lod ?? 2.5;
    let acc: N = R.sample(uv0).level(LOD).rgb.mul(0.16);
    const TAPS = 8, REACH = 0.045;
    for (let k = 1; k <= TAPS; k++) {
      const d = ((k - 0.5) / TAPS) * REACH;
      const w = 0.84 * (1 - k / (TAPS + 1)) / (TAPS / 2) / 2;
      acc = acc.add(R.sample(uv0.add(vec2(0, d))).level(LOD).rgb.mul(w)).add(R.sample(uv0.sub(vec2(0, d))).level(LOD).rgb.mul(w));
    }
    const view = normalize(cameraPosition.sub(p) as N);
    const fres = float(0.3).add(float(1).sub(abs(view.y)).pow(3).mul(0.7));
    // the mirror is a plane at the road's height under the camera; the road and its pavements higher or lower take it as
    // long as the shift that makes in what they reflect (about twice the height between over the distance) is too small
    // to see in a picture this blurred (it cut off at half a metre: a road rising or falling ahead or behind went dark,
    // 28 % of the road within 600 m in Sandstorm; the owner on 2026-12-17: "the road lines and reflections aren't" there)
    const dy = abs(p.y.sub(U.planeY));
    const offPlane = float(1).sub(smoothstep(0.4, 2.5, dy));
    const shift = dy.mul(2).div(max(camD, 1));
    const onPlane = max(offPlane, float(1).sub(smoothstep(0.03, 0.08, shift)).mul(step(kind, 1.5)));
    const wet = sf.w.mul(mix(0.45, 1, puddle)).mul(onPlane).mul(fres).mul(float(1).sub(isDeck)).mul(mirror.wet ?? 1);
    if (look === "synth" || look === "lines") {
      const neon = look === "synth";
      const hit = hitOf(U, p);
      // the synth's edge lines swell with the bass, where its wave sets out from (music.ts): from a deck downtown the
      // ground is out of the chase's sight; the lines look's chaser steps on the hats, as the barriers'
      const chase = step(fract(floor(s.div(4)).add(U.hatStep).div(8)), 0.14);
      // the road's lines in the section's colours, the rest black
      // (the synth's under the car's: the review found the road's edge lines the brightest thing in a chase)
      const roadLines = U.secondary.mul(line(7.0, 0.08).mul(neon ? 1.0 : 1.0).mul(neon ? bassAt(U, float(7)).mul(2.5).add(0.35) : chase.mul(1.8).add(1)))
        // (the game's four lanes are all alike, `alike`: dashes down the middle too in place of the double line, and all
        // of them brighter, the lane a car is in being what is read)
        .add(alike ? U.accent.mul(line(0, 0.08).add(line(3.5, 0.08)).mul(dash).mul(0.9)) : U.primary.mul(line(0.16, 0.05).mul(neon ? 0.85 : 0.8)).add(U.accent.mul(line(3.5, 0.07).mul(dash).mul(0.5)))).mul(isRoad).mul(hit);
      // (the bass lights the road itself, from its edges in and over the pavements, all along it: from any camera the
      // largest thing in the picture; the owner, 2026-12-19, of the edge lines alone: "i honestly can't really see the bass")
      const shoulder = smoothstep(1.2, 7.2, aLat).pow(2).mul(isRoad).mul(bassAt(U, float(7))).add(isWalk.mul(bassAt(U, aLat)).mul(0.8));
      const bassGlow = neon ? U.bassCol.mul(shoulder.mul(0.55)) : vec3(0);
      const black = vec3(0.004, 0.003, 0.007).mul(isRoad.add(isWalk).add(isDeck)).mul(neon ? 1 : 0.3);
      const shine = black.mul(hl.mul(neon ? 6 : 2));
      const out = black.add(kept(shine)).add(kept(roadLines)).add(bassGlow).add(acc.mul(wet.mul(neon ? 0.8 : 0.45)));
      // the kick's blast on the ground (its sparks, embers and wall of light are blast.ts's)
      const rl = blastGround(U, p, !neon).mul(neon ? 1 : 1.1).mul(float(1).sub(isDeck));
      if (neon) {
        // the synth's ground: a grid of lines a set width in metres (0.10 m, every fifth 0.30 m; at least a pixel, and
        // dimmed by as much as a pixel is wider than the line, so they thin away into the distance and do not read as
        // graph paper), dimmer far off, flaring where a ring passes; the far ground into the horizon's glow (the review
        // of 2026-12-17, item 13)
        const fw = fwidth(p.xz) as N;
        const lineOf = (x: N, w: N, spacing: number, half: number) => {
          const dm = float(0.5).sub(abs(fract(x.div(spacing)).sub(0.5))).mul(spacing);
          const hw = max(float(half), w.mul(0.5));
          const cov = float(1).sub(smoothstep(hw.sub(w.mul(0.5)), hw.add(w.mul(0.5)), dm));
          const crowd = smoothstep(2.5, 6, float(spacing).div(w.add(1e-5)));
          return cov.mul(float(half).div(hw)).mul(crowd);
        };
        const minor = max(lineOf(p.x, fw.x, 10, 0.05), lineOf(p.z, fw.y, 10, 0.05));
        const major = max(lineOf(p.x, fw.x, 50, 0.15), lineOf(p.z, fw.y, 50, 0.15));
        const camG = length(p.xz.sub(cameraPosition.xz));
        const grid = max(minor.mul(0.2), major.mul(0.55)).mul(exp(camG.div(-700)));
        const glow = U.horizon.mul(0.3).mul(smoothstep(250, 900, camG));
        return out.add(rl).add(U.primary.mul(grid).mul(hit).add(glow).mul(isGround));
      }
      // the ground: a grid (the lines look's faint and wide), its lines flaring where a ring passes, fading where they crowd
      const cell = 25;
      const gp = p.xz.div(cell);
      const gd = vec2(0.5).sub(abs(fract(gp).sub(0.5)));
      const gw = fwidth(gp).mul(1.4).add(1e-5);
      const gl = max(float(1).sub(smoothstep(0, gw.x, gd.x)), float(1).sub(smoothstep(0, gw.y, gd.y)));
      const major = gp.div(5);
      const md = vec2(0.5).sub(abs(fract(major).sub(0.5)));
      const mw = fwidth(major).mul(1.6).add(1e-5);
      const ml = max(float(1).sub(smoothstep(0, mw.x, md.x)), float(1).sub(smoothstep(0, mw.y, md.y)));
      const fade = float(1).sub(smoothstep(0.12, 0.45, max(gw.x, gw.y)));
      const fadeM = float(1).sub(smoothstep(0.12, 0.45, max(mw.x, mw.y)));
      const grid = gl.mul(fade).mul(0.12).add(ml.mul(fadeM).mul(0.25));
      return out.add(rl).add(U.primary.mul(grid).mul(hit).mul(isGround.add(isWalk)));
    }
    if (look === "rain") return lit.add(acc.mul(wet.mul(1.3)));
    return lit.add(acc.mul(wet));
  })();
  const mesh = new Mesh(g, m);
  mesh.name = "surfaces";
  mesh.frustumCulled = false;
  mesh.add(R.target);
  (mesh as unknown as { reflectorTarget: Object3D }).reflectorTarget = R.target;
  (mesh as unknown as { reflectorNode: unknown }).reflectorNode = R.reflector;
  return mesh;
}

/** The time the car is at s, from the route's samples (a search over a Float64Array). */
function tAtFast(r: Route, s: number): number {
  const xs = r.s;
  if (s <= xs[0]) return (s - xs[0]) / r.v[0];
  let lo = 0, hi = xs.length - 1;
  if (s >= xs[hi]) return hi * 0.02 + (s - xs[hi]) / r.v[hi];
  while (lo < hi - 1) { const m = (lo + hi) >> 1; if (xs[m] <= s) lo = m; else hi = m; }
  return (lo + (s - xs[lo]) / Math.max(1e-6, xs[hi] - xs[lo])) * 0.02;
}

// ---------------------------------------------------------------------------------------------------------------------
// the highway's barriers and the tunnels' walls: strips along stretches of road

function stretches(r: Route, test: (s: number) => boolean, pad = 0): [number, number][] {
  const out: [number, number][] = [];
  let open: number | null = null;
  for (let s = -400; s <= r.length + 300; s += DS) {
    const on = test(s);
    if (on && open === null) open = s;
    if (!on && open !== null) { out.push([open - pad, s + pad]); open = null; }
  }
  if (open !== null) out.push([open - pad, r.length + 300]);
  return out;
}

/** The barriers along the raised road: their inner face (its light strip); with the freeway's kit (`fw`) their top and
 *  the deck's fascia down to its underside (freeway.ts's deckUnder, the ground where the deck is an embankment): a lit
 *  line along its foot, dim ones along its top and the road's level, its joints every JOINT metres. */
const JOINT = 24;
function barriers(r: Route, U: CityUniforms, look: Look, fw = false): Mesh {
  const pos: number[] = [], bar: number[] = [], idx: number[] = [];
  // a strip along the stretch: two columns (lateral, height) from the road's frame; `kind` 0 the inner face, 1 the top,
  // 2 the fascia; `h` the inner face's height share, the fascia's depth below the barrier's top (m), `foot` its depth
  const strip = (a: number, b: number, kind: number, col: (f: Frame) => [number, number, number, number][]) => {
    const first = pos.length / 3;
    const n = Math.ceil((b - a) / DS) + 1;
    for (let k = 0; k < n; k++) {
      const s = Math.min(b, a + k * DS);
      const f = frameAt(r, s);
      for (const [lat, y, h, foot] of col(f)) { pos.push(f.x + f.rx * lat, y, f.z + f.rz * lat); bar.push(s, Math.sign(lat), h, kind, foot); }
      if (k) { const q = first + (k - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    }
  };
  for (const [a, b] of stretches(r, (s) => frameAt(r, s).y > 1.2, 6)) {
    for (const side of [-1, 1]) {
      const lat = side * (ROAD_HALF - 0.05);
      strip(a, b, 0, (f) => [[lat, f.y + 0.1, 0, 0], [lat, f.y + 1.1, 1, 0]]);
      if (!fw) continue;
      const out = side * DECK_EDGE, top = (f: Frame) => f.y + BARRIER_TOP;
      strip(a, b, 1, (f) => [[lat, top(f), 0, 0], [out, top(f), 0, 0]]);
      strip(a, b, 2, (f) => { const d = top(f) - deckUnder(f.y); return [[out, top(f), 0, d], [out, deckUnder(f.y), d, d]]; });
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  const at = new Float32Array(bar.length / 5 * 4), ft = new Float32Array(bar.length / 5);
  for (let i = 0; i < ft.length; i++) { at.set(bar.slice(i * 5, i * 5 + 4), i * 4); ft[i] = bar[i * 5 + 4]; }
  g.setAttribute("bar", new Float32BufferAttribute(at, 4));
  g.setAttribute("foot", new Float32BufferAttribute(ft, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  const a = attribute("bar", "vec4") as N, ftA = attribute("foot", "float") as N;
  m.colorNode = Fn(() => {
    const h = a.z, s = a.x, kind = a.w;
    const led = smoothstep(0.72, 0.76, h).mul(float(1).sub(smoothstep(0.86, 0.9, h))).mul(step(kind, 0.5));
    const seg = floor(s.div(4));
    const chase = step(fract(seg.add(U.hatStep).div(8)), 0.12);
    const hit = hitOf(U, positionWorld as N);
    // (the guitar's home, in the synth: dashes of light running down the barrier away from the car as it plays, as bright
    // as it strums; dim and still when it rests)
    const ds = abs(s.sub(U.carS)), strum = tapeAt(U, ds.div(STRUM_SPEED)).g.mul(exp(ds.div(-260))).mul(step(ds, STRUM_SPEED * TAPE_S * 0.98));
    const run = smoothstep(0.35, 0.5, fract(s.sub(U.strummed.mul(26)).div(9))).mul(smoothstep(1, 0.9, fract(s.sub(U.strummed.mul(26)).div(9))));
    const glow = look === "synth" ? float(0.16).add(strum.mul(run.mul(1.9).add(0.35))).mul(hit)
      : look === "lines" ? float(0.3).add(U.kick.mul(1.2)).add(chase.mul(0.9)).mul(hit)
      : float(0.35).add(U.kick.mul(2.6)).add(chase.mul(1.6));
    const body = look === "synth" || look === "lines" ? vec3(0.002) : vec3(0.02, 0.02, 0.025);
    if (!fw) return body.add(U.accent.mul(led.mul(glow)));
    // the fascia's lines, a pixel or so wide: its foot bright, its top and the road's level dim, its joints dim
    const isF = step(1.5, kind);
    const fh = fwidth(h).add(1e-4), fs = fwidth(s).add(1e-4);
    const lineAt = (x: N, c: N, w: N) => float(1).sub(smoothstep(w.mul(0.6), w.mul(1.8), abs(x.sub(c))));
    const footL = float(1).sub(smoothstep(fh.mul(0.5), fh.mul(2.2), ftA.sub(h)));
    const topL = lineAt(h, float(0), fh);
    const roadL = lineAt(h, float(BARRIER_TOP + 0.1), fh).mul(step(BARRIER_TOP + 0.8, ftA));
    const jd = fract(s.div(JOINT)), joint = float(1).sub(smoothstep(fs.div(JOINT).mul(0.6), fs.div(JOINT).mul(1.8), min(jd, float(1).sub(jd))));
    const far = smoothstep(150, 500, length((positionWorld as N).sub(cameraPosition)));
    const dim = max(max(topL, roadL), joint.mul(float(1).sub(far))).mul(0.45);
    const lines = U.secondary.mul(footL.mul(1.4).mul(hit).add(dim)).mul(isF);
    return body.add(U.accent.mul(led.mul(glow))).add(lines);
  })();
  const mesh = new Mesh(g, m);
  mesh.name = "barriers";
  return mesh;
}

function tunnels(r: Route, U: CityUniforms, look: Look, leadOff = false): Mesh {
  const pos: number[] = [], tun: number[] = [], idx: number[] = [];
  const W = 9, H = 7.2;
  for (const [a, b] of stretches(r, (s) => sectionAt(r, s).district === "tunnel", 8)) {
    // the walls and the roof: a column of points across, run along the stretch
    const cols: [number, number, number][] = [[-W, 0, 0], [-W, H, 0], [W, H, 1], [W, 0, 0]];
    for (let c = 0; c < cols.length - 1; c++) {
      const first = pos.length / 3;
      const n = Math.ceil((b - a) / DS) + 1;
      for (let k = 0; k < n; k++) {
        const s = Math.min(b, a + k * DS);
        const f = frameAt(r, s);
        for (const [lat, up, roof] of [cols[c], cols[c + 1]]) { pos.push(f.x + f.rx * lat, f.y + up, f.z + f.rz * lat); tun.push(s, lat, up, c === 1 ? 1 : roof); }
        if (k) { const q = first + (k - 1) * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("tun", new Float32BufferAttribute(tun, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  const a = attribute("tun", "vec4") as N;
  m.colorNode = Fn(() => {
    const up = a.z, roof = a.w;
    const strip = smoothstep(0.95, 1.0, up).mul(float(1).sub(smoothstep(1.15, 1.2, up))).mul(float(1).sub(roof));
    const panels = step(0.06, fract(a.x.div(3))).mul(0.4).add(0.6);
    const led = U.primary.mul(strip.mul(look === "synth" ? bassAt(U, float(7)).mul(2.6).add(0.4) : float(0.6).add(U.kick.mul(2.4))));
    // (with no windows in a tunnel the lead plays its walls: a panel a note in five rows, higher the higher the note)
    let played: N = vec3(0);
    if (look === "synth" && !leadOff) {
      const row = floor(up.sub(1.5).div(1.05)), cell = floor(a.x.div(3)), near = float(1).sub(smoothstep(90, 200, abs(a.x.sub(U.carS))));
      const inRow = step(0, row).mul(step(row, 4.5)).mul(step(0.08, fract(up.sub(1.5).div(1.05)))).mul(step(0.05, fract(a.x.div(3))));
      let on: N = float(0);
      for (let k = 0; k < LEAD_SLOTS; k++) {
        const n = U.lead.element(k) as N;
        const mine = step(hash(cell.add(5000).mul(17).add(floor(n.z.add(0.5)).mul(7919)).add(step(0, a.y).mul(331)).add(0.5)), 0.3);
        on = max(on, step(abs(row.sub(floor(n.x.mul(4).add(0.5)))), 0.5).mul(mine).mul(n.y));
      }
      played = U.leadCol.mul(on.mul(inRow).mul(near).mul(float(1).sub(roof)).mul(1.5));
    }
    if (look === "synth" || look === "lines") {
      // the panels' seams as lines
      const sx = a.x.div(3), sd = fract(sx), sw = fwidth(sx).mul(1.3).add(1e-5);
      const seam = float(1).sub(smoothstep(0, sw, min(sd, float(1).sub(sd))));
      return vec3(0.002).add(U.secondary.mul(seam.mul(look === "synth" ? 0.6 : 0.35))).add(led).add(played);
    }
    return vec3(0.018, 0.018, 0.022).mul(panels).add(led);
  })();
  const mesh = new Mesh(g, m);
  mesh.name = "tunnels";
  return mesh;
}

// ---------------------------------------------------------------------------------------------------------------------
// the city

export interface CityStats { buildings: number; boards: number; signs: number; names: number; kitSigns: number; songNames: number; holograms: number; font: { words: number; glyphs: number; ms: number }; lamps: number; notes: number; meshes: number; kit: number; kitPieces: number; kitStyles: Partial<Record<KitStyle, number>>; freeway: FreewayStats | null; landmarks: LandmarkStats | null; shore: ShoreStats | null; lots: LotStats | null; props: PropStats | null; places: Places["stats"] | null; grid: (StreetsBuilt["stats"] & { gridMs: number; blocks: number; lots: number; filled: number; kit: number; open: number; furniture: number; blocksMs: number; built: BlocksStats | null }) | null; lanes: (LaneNet["stats"] & { ms: number }) | null }

/** A rooftop searchlight of a drop: where, when it is on, which way the road lies from it (a unit vector), its colour. */
export interface RoofLight { x: number; y: number; z: number; t0: number; t1: number; rx: number; rz: number; col: number[] }
const ROOF_EVERY = 95;
function roofLights(r: Route, lists: Iterable<Sited[]>, drops: { t: number; end: number }[]): RoofLight[] {
  const tops: { x: number; y: number; z: number }[] = [];
  if (drops.length) for (const l of lists) for (const s of l) { const e = s.at.elements; if (s.b.floors >= 4) tops.push({ x: e[12], y: e[13] + s.b.floors * FLOOR, z: e[14] }); }
  const out: RoofLight[] = [], used = new Set<object>();
  for (const d of drops) {
    const s0 = sAt(r, d.t), s1 = sAt(r, Math.min(d.end, r.duration)) + 500;
    for (let s = s0 + 20; s < s1; s += ROOF_EVERY) for (const side of [-1, 1]) {
      const f = frameAt(r, Math.min(r.length, s)), cx = f.x + f.rx * side * 70, cz = f.z + f.rz * side * 70;
      let best: (typeof tops)[number] | null = null, score = 0;
      for (const b of tops) { const q = Math.hypot(b.x - cx, b.z - cz); if (q < 48 && b.y * (1 - q / 160) > score && !used.has(b)) { score = b.y * (1 - q / 160); best = b; } }
      if (!best) continue;
      used.add(best);
      const sec = sectionAt(r, Math.min(r.length, s));
      out.push({ x: best.x, y: best.y + 1.2, z: best.z, t0: d.t, t1: d.end, rx: -f.rx * side, rz: -f.rz * side, col: col3(side < 0 ? sec.colours.secondary : sec.colours.primary) });
    }
  }
  return out;
}

export interface City {
  group: Group;
  U: CityUniforms;
  /** the mirror's plane: its height follows the road under the camera */
  mirror: Object3D;
  /** what shows the city mirrored (the road's surfaces, the water): drawing one draws the whole city once more, from
   *  under it */
  reflective: Object3D[];
  traffic: Traffic;
  stats: CityStats;
  /** Each frame, before drawing: the kit's chunks in full near the camera, their stand-in boxes beyond. */
  rings: (cam: Vector3) => void;
  /** The moving parts of the outskirts' places (pumpjacks, turbines), by the beats so far (places.ts). */
  move: (beats: number) => void;
  /** The roofs the drops' searchlights stand on (skylife.ts): the tallest building near the road every ROOF_EVERY metres
   *  either side along each drop's part. */
  roofs: (drops: { t: number; end: number }[]) => RoofLight[];
  /** what spans over the road (freeway.ts, and the bridge's towers; none without the freeway's kit) */
  spans: Span[];
  /** everything over the road's middle (the gates, the gantries, the strings of bulbs, what spans it): where along it and
   *  how far either way (m); the close's camera rises between them (main.ts) */
  overheads: { s: number; half: number }[];
  /** the city grid's plan (grid-plan.ts; null without it): the vista shots' crossings (vista.ts) */
  grid: GridPlan | null;
  /** its streets as drawn (streets-plan.ts) and their lanes (life-plan.ts): the traffic on them (life.ts) */
  streets: StreetDraw | null;
  lanes: LaneNet | null;
  /** the song's water (ground.ts; null without the ground) and its rail yards' tracks (the middle, the turn, the length):
   *  the boats' and the shunting engines' (movers.ts) */
  water: Water | null;
  yards: { x: number; z: number; rot: number; len: number }[];
  /** the landmarks' plan (the sky's searchlights stand on the stadium and the tallest tower) */
  landmarks: Landmarks;
  /** the refinery's columns' tops (props.ts: steam.ts's tall plumes) */
  stacks: { x: number; y: number; z: number }[];
  /** The song's cover for the billboards (phase 6), once the page has it (wall-cover.ts's loadCover; null: none). */
  setCover: (cover: CoverArt | null) => void;
  /** What the game's boards beside the road say from now on (null: nothing, billboards like the rest); null without the game. */
  board: ((says: BoardSays | null) => void) | null;
  /** The game's roadworks and its slaloms' arrows: another level's laid in place of these, how far the player is riding beside some (0..1), and the weave they came off (from when to when); null
   *  without the game. */
  works: { load(works: readonly Works[], slaloms: readonly Slalom[], weaves: readonly Weave[]): void; ride(x: number): void; off(weave: readonly [from: number, till: number] | null): void } | null;
  /** Before the first picture: the page's camera sees the layer the water's mirror leaves out (ground.ts), and the
   *  mirror's own camera is made from it. */
  forCamera: (camera: Camera) => void;
}
/** The road's surfaces' place in the drawing order (ground.ts's floor and water are 1). */
const SURFACES_ORDER = 2;

/** The building kit's rings, by how far a chunk's nearest end is from the camera: its walls in full within KIT_RINGS[0],
 *  as their flat versions (the windows in the same places, lit alike) within KIT_RINGS[1], and past that every building
 *  a stand-in box a roof (the boxes' own look, one draw a chunk). A chunk moves out a ring only KIT_HOLD past its edge,
 *  so one at the edge doesn't flicker. The bench of 2026-12-17: the kit drawn in full to 650 m cost the highway's high
 *  shot 11 ms where the boxes cost 5 (its far walls' reveals and sills smaller than a pixel); drawn flat to the end of
 *  the road, 35 ms (well over a thousand draws). The flat walls to 400 m since the city grid's blocks (2026-12-18; 700
 *  before): its downtown's kit drawn flat from 400 to 700 m cost Sandstorm's chase 5 ms more than its stand-ins, and
 *  the haze hides all but a little past 500. */
export const KIT_RINGS = [250, 400] as const, KIT_HOLD = 40;
/** The city grid's signals are drawn this near the camera (m): small, and dark but for their lamps, past it. */
const SIGNALS_SEEN = 450;
/** The city grid's lamps and its blocks' boxes gathered in cells this wide (m), a mesh a cell; and its signals in cells
 *  this wide, each cell's shown within SIGNALS_SEEN of the camera. (A cell's draw in each pass, not its instances, was
 *  the cost: at 400 m Sandstorm's grid lamps were 540 draws a frame; 2026-12-18) */
const GRID_CHUNK = 1200, SIGNAL_CELL = 400;
/** How far out from the road the grid's buildings carry their street-level signs (m), and the share of the farther
 *  ones with a board high on their front (by the district's signs; phase 6). */
const SIGNS_OUT = 260, FAR_SIGNS = 0.3;
/** The intro's title gantry (buildCity): this far down the road past the opening's camera (m), its panel's width and
 *  height (m), its foot this high over the road, its posts this far out from the road's middle (past its barriers). */
export const TITLE_AHEAD = 55, TITLE_PANEL: [number, number] = [22, 6], TITLE_UP = 5.4, TITLE_POST = 12;
/** How far out from the road a street's view may end on the song's names (m). */
const NAMES_OUT = 420;
/** The holograms: how far out from the road a plaza's may float, and how many of each kind a city has at most. */
const HOLO_OUT = 520, HOLO_MOST = 6;
/** A strip stall's board's middle, up its piece (kit-pieces.ts's stripBase: its opening's top less 0.425 m). */
const H_STALL = 2.725;
/** How far out from the road the grid's junctions carry their streets' names (m). */
const NAME_OUT = 320;
/** The city grid's street furniture: on its pavements within this of the road's middle (m), and how much of it by the
 *  district (props.ts's FURNISH for the road's own pavements, a little less: the grid has many more of them). */
const FURNISH_OUT = 260;
const GRID_FURNISH: Partial<Record<District, number>> = { strip: 1.2, downtown: 0.8, waterfront: 0.6, ramp: 0.25, highway: 0.15 };
/** The kit's styles a district builds in its front row and the row behind, and how often (the world plan's phases 2
 *  and 4, section 2's table; section 11's city by the song's family comes later): downtown glass and Art Deco with
 *  brutalist and megablock among them, the ramp and the highway brutalist and megablocks, the waterfront Deco, sheds
 *  and flats, the strip its narrow neon rows before flats and blocks, the outskirts sheds and flats; the
 *  retro-futurist rare anywhere. None in a tunnel: its block keeps its boxes. */
const KIT_STYLES: Partial<Record<District, { front: [KitStyle, number][]; back: [KitStyle, number][] }>> = {
  downtown: { front: [["glass", 0.38], ["deco", 0.3], ["brut", 0.12], ["mega", 0.1], ["retro", 0.1]], back: [["glass", 0.4], ["deco", 0.25], ["brut", 0.15], ["mega", 0.12], ["retro", 0.08]] },
  ramp: { front: [["brut", 0.35], ["glass", 0.25], ["mega", 0.25], ["deco", 0.1], ["retro", 0.05]], back: [["brut", 0.3], ["mega", 0.3], ["glass", 0.25], ["deco", 0.1], ["retro", 0.05]] },
  highway: { front: [["mega", 0.45], ["brut", 0.3], ["glass", 0.1], ["deco", 0.1], ["retro", 0.05]], back: [["mega", 0.4], ["brut", 0.25], ["glass", 0.2], ["deco", 0.1], ["retro", 0.05]] },
  waterfront: { front: [["deco", 0.35], ["ind", 0.3], ["flats", 0.15], ["glass", 0.15], ["retro", 0.05]], back: [["deco", 0.3], ["glass", 0.3], ["flats", 0.2], ["ind", 0.2]] },
  strip: { front: [["strip", 0.75], ["flats", 0.25]], back: [["flats", 0.4], ["mega", 0.35], ["strip", 0.25]] },
  outskirts: { front: [["ind", 0.5], ["flats", 0.4], ["retro", 0.1]], back: [["ind", 0.5], ["flats", 0.5]] },
};
/** How many floors a style's street level takes (a sign on its front goes over it). */
const KIT_BASE: Record<KitStyle, number> = { glass: 2, deco: 2, mega: 1, brut: 2, flats: 1, strip: 1, ind: 1, retro: 2 };

/** Whether a box (centre, heading, half sizes across and along) stands clear of every stretch of road nearby. */
export class RoadClearance {
  private cells = new Map<string, number[]>();
  constructor(private r: Route) {
    for (let k = 0; k < r.x.length; k += 3) {
      const key = `${Math.floor(r.x[k] / 40)},${Math.floor(r.z[k] / 40)}`;
      let c = this.cells.get(key);
      if (!c) this.cells.set(key, (c = []));
      c.push(k);
    }
  }
  private extra = new Map<string, [number, number][]>();
  /** Another line kept clear as the road is (a crossing deck's, an exit's): its points every few metres. */
  addPath(pts: [number, number][]): void {
    for (const p of pts) {
      const key = `${Math.floor(p[0] / 40)},${Math.floor(p[1] / 40)}`;
      let c = this.extra.get(key);
      if (!c) this.extra.set(key, (c = []));
      c.push(p);
    }
  }
  private streets = new Map<string, [number, number, number][]>();
  /** A street of the city grid kept clear (streets.ts): its middle line, `half` its carriageway and pavement. */
  addStreet(pts: [number, number][], half: number): void {
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 4));
      for (let i = 0; i <= n; i++) {
        const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, key = `${Math.floor(x / 40)},${Math.floor(z / 40)}`;
        let c = this.streets.get(key);
        if (!c) this.streets.set(key, (c = []));
        c.push([x, z, half]);
      }
    }
  }
  private boxes: KeepOut[] = [];
  /** A box kept clear of the buildings (a landmark's, the bridge's open water). */
  addBox(k: KeepOut): void { this.boxes.push(k); }
  /** Whether two boxes (centre, heading, half across, half along) overlap: no axis of either separates them. */
  static overlap(a: KeepOut, b: KeepOut): boolean {
    const ax = [Math.cos(a.heading), Math.sin(a.heading)], az = [Math.sin(a.heading), -Math.cos(a.heading)];
    const bx = [Math.cos(b.heading), Math.sin(b.heading)], bz = [Math.sin(b.heading), -Math.cos(b.heading)];
    const dx = b.x - a.x, dz = b.z - a.z;
    for (const n of [ax, az, bx, bz]) {
      const ra = a.hx * Math.abs(ax[0] * n[0] + ax[1] * n[1]) + a.hz * Math.abs(az[0] * n[0] + az[1] * n[1]);
      const rb = b.hx * Math.abs(bx[0] * n[0] + bx[1] * n[1]) + b.hz * Math.abs(bz[0] * n[0] + bz[1] * n[1]);
      if (Math.abs(dx * n[0] + dz * n[1]) > ra + rb) return false;
    }
    return true;
  }
  clear(cx: number, cz: number, heading: number, hx: number, hz: number, margin = ROAD_HALF + 2): boolean {
    if (this.boxes.length) {
      const me: KeepOut = { x: cx, z: cz, heading, hx, hz }, far = Math.hypot(hx, hz);
      for (const k of this.boxes) if (Math.abs(k.x - cx) < far + k.hx + k.hz && Math.abs(k.z - cz) < far + k.hx + k.hz && RoadClearance.overlap(k, me)) return false;
    }
    const reach = Math.hypot(hx, hz) + Math.max(margin, 25);
    const c0 = Math.floor((cx - reach) / 40), c1 = Math.floor((cx + reach) / 40), d0 = Math.floor((cz - reach) / 40), d1 = Math.floor((cz + reach) / 40);
    const fx = Math.sin(heading), fz = -Math.cos(heading), rx = -fz, rz = fx;
    for (let i = c0; i <= c1; i++) for (let j = d0; j <= d1; j++) {
      for (const k of this.cells.get(`${i},${j}`) ?? []) {
        const dx = this.r.x[k] - cx, dz = this.r.z[k] - cz;
        const across = dx * rx + dz * rz, along = dx * fx + dz * fz;
        if (Math.abs(across) < hx + margin && Math.abs(along) < hz + margin) return false;
      }
      for (const [x, z] of this.extra.get(`${i},${j}`) ?? []) {
        const dx = x - cx, dz = z - cz;
        const across = dx * rx + dz * rz, along = dx * fx + dz * fz;
        if (Math.abs(across) < hx + margin && Math.abs(along) < hz + margin) return false;
      }
      for (const [x, z, h] of this.streets.get(`${i},${j}`) ?? []) {
        const dx = x - cx, dz = z - cz;
        const across = dx * rx + dz * rz, along = dx * fx + dz * fz;
        if (Math.abs(across) < hx + h && Math.abs(along) < hz + h) return false;
      }
    }
    return true;
  }
}

export async function buildCity(r: Route, U: CityUniforms, look: Look, cars: CarModels["traffic"], opts: { kit?: boolean; freeway?: boolean; landmarks?: boolean; ground?: boolean; groundOff?: string[]; near?: number; mid?: number; reflectSamples?: number; mirror?: { scale?: number; lod?: number; wet?: number; wobble?: number; calm?: number }; grid?: boolean; gridFill?: boolean; kitOut?: number; gridReach?: number; names?: { artist: string; song: string } | null; music?: BandMusic; leadOff?: boolean; breathe?: () => Promise<void>; game?: { cars: readonly GameCar[]; works: readonly Works[]; slaloms: readonly Slalom[]; weaves: readonly Weave[] } } = {}): Promise<City> {
  // (`game`: the drive as a game, docs/DRIVE-GAME-PLAN.md: four lanes alike, its own cars in place of the drive's
  // traffic, and its camera 7 m up: nothing over the road between it and the cars)
  const lift = opts.game ? 4 : 0;
  const group = new Group();
  group.name = "city";
  // (the page given a turn wherever the build has had its thread a while: pace.ts's breather; under the player the
  // player's own controls and the show this one takes over from run on the same thread)
  const breathe = opts.breathe ?? (() => Promise.resolve());
  const clearance = new RoadClearance(r);
  // ---- the freeway's own kit (the world plan's phase 3, freeway.ts): in the outlined looks; `?freeway=0` the boxes'
  // piers and overpass, as before. Its crossings and exits planned first, so the city keeps clear of them.
  const fwOn = (look === "synth" || look === "lines") && opts.freeway !== false;
  const fwPlan = { crossings: [] as Crossing[], gantries: [] as Gantry[], exits: [] as Exit[] };
  if (fwOn) {
    fwPlan.crossings = planCrossings(r);
    fwPlan.gantries = planGantries(r);
    // (clear of the bridge's river, where the landmarks are on: the river is the bridge's)
    fwPlan.exits = planExits(r, fwPlan.gantries, opts.landmarks !== false ? planRiver(r, planBridge(r)) : null);
    // (planned all the same, the exits being placed by them)
    if (opts.game) fwPlan.gantries = [];
    for (const c of fwPlan.crossings) clearance.addPath(crossingPath(r, c));
    for (const e of fwPlan.exits) clearance.addPath(e.pts.map((q) => [q.x, q.z]));
  }
  // ---- the landmarks (the world plan's phase 4, landmarks.ts): with the freeway's kit; `?landmarks=0` none. Planned
  // before the city too, clear of the freeway's paths, and the city keeps out of them (and the bridge's open water).
  await breathe();
  const lmOn = fwOn && opts.landmarks !== false;
  const lm: Landmarks = lmOn
    ? planLandmarks(r, [...fwPlan.crossings.flatMap((c) => crossingPath(r, c)), ...fwPlan.exits.flatMap((e) => e.pts.map((q) => [q.x, q.z] as [number, number]))])
    : { tower: null, stadium: null, bridge: null, keep: [] };
  for (const k of lm.keep) clearance.addBox(k);
  // ---- the water (the world plan's phase 5, ground.ts): with the freeway's kit; the city keeps out of it too
  // (`?ground=0`: none of the phase's ground, water, shore, open lots or props, to compare and to measure)
  const groundOn = fwOn && opts.ground !== false;
  // (and part by part, `?groundoff=floor,water,shore,lots,props`, to measure each)
  const off = (part: string) => !!opts.groundOff?.includes(part);
  await breathe();
  const water = groundOn ? planWater(r, lm.bridge) : null;
  if (water) for (const k of water.keep) clearance.addBox(k);
  // ---- its shore (shore.ts): the sea walls, the piers, a port on a wide bay's far bank; the city keeps out of the port
  await breathe();
  const shore = water ? planShore(r, water) : null;
  if (shore) for (const k of shore.keep) clearance.addBox(k);
  // ---- the outskirts' pylons and refinery (props.ts): the city keeps out of them
  await breathe();
  const props = groundOn ? planOutskirts(r, (x, z, h, hx, hz) => clearance.clear(x, z, h, hx, hz)) : null;
  if (props) for (const k of props.keep) clearance.addBox(k);
  // the outskirts' places (places.ts), in place of the city's rows there, with the land (ground.ts's buildLand): the
  // synth's look (`?groundoff=places` the rows as before)
  await breathe();
  const places: Places | null = props && look === "synth" && !off("places") ? planPlaces(r, (x, z, h, hx, hz) => clearance.clear(x, z, h, hx, hz), r.shots[0]?.shot === "open" ? r.shots[0].plant : undefined) : null;
  if (places) for (const k of places.keep) clearance.addBox(k);
  // ---- the city grid (docs/DRIVE-GRID-PLAN.md; its streets drawn, the grid plan's phase G2: streets.ts): planned from
  // what it joins, as grid-plan.ts's planWorld; `?grid=0` without it, as before. Till its blocks are built (G3), the
  // buildings of the rows and the skyline keep off its streets.
  const gridOn = groundOn && !!water && opts.grid !== false;
  await breathe();
  const gridT0 = performance.now();
  const gridWorld: GridWorld | null = gridOn ? { crossings: fwPlan.crossings, exits: fwPlan.exits, landmarks: lm, water: water!, keep: shore?.keep ?? [] } : null;
  const gridPlan = gridWorld ? await inBreaths(planGridSteps(r, gridWorld, opts.gridReach), breathe) : null;
  await breathe();
  const gridDraw = gridPlan && gridWorld ? planStreetDraw(r, gridPlan, gridWorld) : null;
  // (what stands beside the road keeps out of the streets that meet it: its lamps, its gates, its signals)
  const inMouth = gridDraw ? roadMouths(r, gridDraw.streets) : null;
  // (the lanes the traffic drives on its streets: phase 7, life-plan.ts)
  await breathe();
  const lanes = gridPlan && gridDraw ? planLanes(r, gridPlan, gridDraw) : null;
  // (the signals turn on the bars: music.ts's signalTime, the junctions' offsets whole bars of it)
  if (lanes && opts.music) lanes.offset = lanes.offset.map((o) => (Number.isFinite(o) ? signalOffset(opts.music!, o, CYCLE_T) : o));
  const gridPlanMs = performance.now() - gridT0;
  const gridFillOn = opts.gridFill !== false;
  // ---- its blocks (the grid plan's phase G3, blocks-plan.ts): each lot's building by recipe, the lots left open, the
  // special blocks' fills; `?gridfill=0` none (its blocks empty, the rows as before the grid). Where it is, the rows and
  // the skyline give way to it.
  await breathe();
  const blocksT0 = performance.now();
  const blocksPlan = gridPlan && gridFillOn ? planBlocks(r, gridPlan, opts.kitOut) : null;
  const blocksMs = performance.now() - blocksT0;
  await breathe();
  const gridded = (sec: RouteSection) => !!(blocksPlan && FAMILY_OF[sec.district]);
  if (gridDraw) for (const st of gridDraw.streets) clearance.addStreet(st.pts, st.half + st.walk);
  const fronts = new Map<RouteSection, FrontLot[]>();
  // (where the rows' and the skyline's buildings stand: the grid's blocks filled round them, below)
  const taken = new Map<string, KeepOut[]>();
  const take = (k: KeepOut) => {
    const e = Math.hypot(k.hx, k.hz);
    for (let i = Math.floor((k.x - e) / 60); i <= Math.floor((k.x + e) / 60); i++) for (let j = Math.floor((k.z - e) / 60); j <= Math.floor((k.z + e) / 60); j++) {
      const key = `${i},${j}`;
      let c = taken.get(key);
      if (!c) taken.set(key, (c = []));
      c.push(k);
    }
  };
  const free = (k: KeepOut) => {
    const e = Math.hypot(k.hx, k.hz);
    for (let i = Math.floor((k.x - e) / 60); i <= Math.floor((k.x + e) / 60); i++) for (let j = Math.floor((k.z - e) / 60); j <= Math.floor((k.z + e) / 60); j++) for (const o of taken.get(`${i},${j}`) ?? []) if (RoadClearance.overlap(o, k)) return false;
    return true;
  };

  // ---- the materials and the batches
  const bMat = buildingMaterial(); setBuildingLook(bMat, U, look);
  const box = new BoxGeometry(1, 1, 1); box.translate(0, 0.5, 0);
  const buildings = new Batch(box, bMat, { bInfo: 4, bTint: 4, bCrown: 3, bAt: 3 }, "buildings");
  // (the signs' font: its words gathered as the signs are placed, made once they all are, below)
  const font = signFont(), fontRows = { atlas: uniform(1), table: uniform(1) };
  // (the song's cover for the billboards: a texel until the page has it, city.setCover)
  const art = { tex: new DataTexture(new Uint8Array(1), 1, 1, RedFormat, UnsignedByteType), has: uniform(0) };
  const live: LiveBoard | undefined = opts.game ? { glyphs: uniformArray(Array.from({ length: BOARD.letters * 2 }, () => new Vector4())), n: uniform(new Vector2()), col: uniform(new Color(1, 1, 1)), glow: uniform(1) } : undefined;
  const signs = new Batch(new PlaneGeometry(1, 1), signMaterial(U, look, font, fontRows, art, live), { sInfo: 4, sCol: 3, sCol2: 3, sWord: 4 }, "signs");
  /** The words on a kit building's own signs (phase 6's second step): over each lit panel of the strip's pieces a sign
   *  of the city's with its word, just in front of it: a wall's sign a short word (Japanese down it), a stall's board
   *  a short word across, a blade's two faces a word down them, a roof's row of letters a word of five, a letter a
   *  block. Each piece's panel as kit-pieces.ts draws it, in the piece's own frame. */
  const _pm = new Matrix4(), _lm = new Matrix4(), _pv = new Vector3(), _pq = new Quaternion(), _ps = new Vector3(), _Y = new Vector3(0, 1, 0);
  const kitSignWords = (kb: KitBuilding, at: Matrix4, key: number | string, hue: string, hues: string[], district: District) => {
    kb.placements.forEach((p, idx) => {
      if (p.piece !== "strip.sign" && p.piece !== "strip.stall" && p.piece !== "strip.blade" && p.piece !== "strip.letters" && p.piece !== "strip.billboard") return;
      _pm.compose(_pv.set(p.x, p.y, p.z), _pq.setFromAxisAngle(_Y, p.rot), _ps.set(p.sx, p.sy, p.sz)).premultiply(at);
      const seed = Math.abs((kb.seed * 31 + idx * 7919) % 900000);
      const hr = stream(seed + 13);
      const c1 = hr() < 0.5 ? hue : hues[Math.floor(hr() * hues.length)], c2 = hues[Math.floor(hr() * hues.length)];
      const put = (cx: number, cy: number, cz: number, turn: number, w: number, h: number, kind: number, word: number[]) => {
        // (its world size: the piece's scale on the panel's own width and height)
        const sw = Math.abs(turn) > 0.1 ? w * Math.abs(p.sz) : w * Math.abs(p.sx), sh = h * Math.abs(p.sy);
        _lm.compose(_pv.set(cx, cy, cz), _pq.setFromAxisAngle(_Y, turn), _ps.set(w, h, 1));
        signs.addKey(key, _pm.clone().multiply(_lm), { sInfo: [seed, kind, sw, sh], sCol: col3(c1), sCol2: col3(c2), sWord: word });
        nKitSigns++;
      };
      const short = (down: boolean) => {
        const w = signWord(r.seed, seed, district, 1);
        return [wordRow(font, w.text), Math.min(WORD_MAX, [...w.text].length), w.script === "kana" ? 1 : 0, down || w.script === "kana" ? 1 : 0];
      };
      if (p.piece === "strip.sign") put(1.5, 1.8, 0.235, 0, 2.76, 2.9, 0, short(false));
      else if (p.piece === "strip.stall") { const w = short(false); w[3] = 0; put(1.65, H_STALL, 0.335, 0, 2.5, 0.65, 0, w); }
      else if (p.piece === "strip.billboard") put(0, 4.5, 0.165, 0, 9, 4.2, 2, [0, 0, 0, 0]);
      else if (p.piece === "strip.blade") { const w = short(true); put(0.1, 0.5, 0.875, Math.PI / 2, 1.45, 1, 1, w); put(-0.1, 0.5, 0.875, -Math.PI / 2, 1.45, 1, 1, w); }
      else {
        const word = roofWord(r.seed, seed, district, 5);
        for (let k = 0; k < 5; k++) put(-4 + k * 1.65 + 0.675, 1.7, 0.16, 0, 1.35, 2.2, 4, [wordRow(font, word[k]), 1, 0, 0]);
      }
    });
  };
  /** What a sign says (sign-words.ts) as its row in the font's table, its letters, its script and whether down it. */
  const wordOf = (district: District, kind: number, seed: number, text?: string): number[] => {
    if (text) return [wordRow(font, text), Math.min(WORD_MAX, [...text].length), 0, 0];
    if (kind === 2) return [0, 0, 0, 0];
    // (an arrow's or a disc's word a short one, as a blade's; a ticker's and a marquee's a board's)
    const w = signWord(r.seed, seed, district, kind === 1 || kind === 7 || kind === 8 ? 1 : 0);
    return [wordRow(font, w.text), Math.min(WORD_MAX, [...w.text].length), w.script === "kana" ? 1 : 0, kind === 1 ? 1 : 0];
  };
  const lampMat = lampMaterial(U, look);
  const heads = new Batch(new BoxGeometry(1, 1, 1), lampMat, { lInfo: 4, lCol: 3, lFlare: 3 }, "heads");
  // (the signals' lamps, phase 7: the grid's by its signals' cells, the road's crossroads' by theirs, each cell's shown
  // as its signals are; made after the road's crossroads are placed)
  const sigLamps = new Batch(new BoxGeometry(1, 1, 1), lampMat, { lInfo: 4, lCol: 3, lFlare: 3 }, "siglamps");
  const SIG_HEADS = [[-3.0, 4.2], [0.0, 2.2]] as const;
  const signalLamps = (key: string, x: number, y: number, z: number, rot: number, info: (slot: number) => number[]) => {
    const q = new Quaternion().setFromAxisAngle(Y_AXIS, rot), v = new Vector3();
    for (const [hx, hy] of SIG_HEADS) for (let k = 0; k < 3; k++) {
      v.set(hx, hy + 0.22 + k * 0.33, -0.27).applyQuaternion(q);
      sigLamps.addKey(key, new Matrix4().compose(v.add(new Vector3(x, y, z)), q, new Vector3(0.24, 0.24, 0.04)), { lInfo: info(k), lCol: [0, 0, 0], lFlare: [0, 0, 0] });
    }
  };
  const flat = new PlaneGeometry(1, 1); flat.rotateX(-Math.PI / 2);
  const pools = new Batch(flat, poolMaterial(U, look), { lInfo: 4, lCol: 3, lFlare: 3 }, "pools");
  const coneGeo = new CylinderGeometry(0.07, 1, 1, 20, 1, true); coneGeo.translate(0, 0.5, 0);
  const cones = look === "synth" ? new Batch(coneGeo, coneMaterial(U), { lFlare: 3 }, "cones") : null;
  const poleGeo = new BoxGeometry(0.22, 9, 0.22); poleGeo.translate(0, 4.5, 0);
  const armGeo = new BoxGeometry(2.9, 0.16, 0.16); armGeo.translate(-1.45, 8.9, 0);
  const poleMat = new MeshBasicNodeMaterial({ color: look === "synth" ? new Color(0.002, 0.002, 0.004) : new Color(0.03, 0.03, 0.035), side: DoubleSide });
  const poles = new Batch(mergeBoxes([poleGeo, armGeo]), poleMat, {}, "poles");
  const notes = new Batch(new BoxGeometry(1, 1, 1), noteMaterial(U, look === "synth"), { nInfo: 4, nCol: 3 }, "notes");
  const outlined = look === "synth" || look === "lines";
  const gates = new Batch(box, gateMaterial(U), { gInfo: 4, gCol: 3 }, "gates");
  // the outlined looks' details, from a stream of their own (the city's layout stays the same)
  const detail = stream(hashKey(Math.round(r.length), "drive:detail"));

  let nB = 0, nS = 0, nNames = 0, nKitSigns = 0, nSongNames = 0, nHolos = 0;
  /** the boxes of the building in hand: each is told how high the whole of it is, once that is known (the far city's
   *  equalizer: one bar from the street to the roof) */
  const stack: Added[] = [];
  /** a building of the city at distance s, `lat` metres from the road's middle to its centre */
  const building = (sec: RouteSection, st: Style, rnd: () => number, s: number, lat: number, w: number, d: number, h: number, opts: { base?: number; lit?: number; crown?: boolean; exempt?: boolean } = {}): boolean => {
    const f = frameAt(r, s);
    const cx = f.x + f.rx * lat, cz = f.z + f.rz * lat;
    if (!opts.exempt && !clearance.clear(cx, cz, f.heading, d / 2, w / 2)) return false;
    if (!opts.exempt) take({ x: cx, z: cz, heading: f.heading, hx: d / 2, hz: w / 2 });
    const base = opts.base ?? 0;
    const crown = opts.crown ?? rnd() < st.crown;
    const hue = st.hues[Math.floor(rnd() * st.hues.length)];
    if (!opts.exempt) stack.length = 0;
    stack.push(buildings.add(s, placed(r, s, lat, base, 0, d, h, w), {
      bInfo: [Math.floor(rnd() * 900000), opts.lit ?? st.lit * (0.6 + rnd() * 0.8), base + h, base],
      bTint: [...col3(st.window), crown ? 1 : 0],
      bCrown: col3(hue),
    }));
    nB++;
    // a tall one in the outlined looks: stepped back once or twice, an antenna with a beacon on some
    if (outlined && !opts.exempt && h > 26 && detail() < 0.75) {
      let top = base + h, tw = w, td = d;
      for (let k = 0, n = detail() < 0.4 ? 2 : 1; k < n; k++) {
        tw *= 0.55 + detail() * 0.25; td *= 0.55 + detail() * 0.25;
        const th = h * (0.12 + detail() * 0.22);
        building(sec, st, detail, s, lat, tw, td, th, { base: top, exempt: true, crown: detail() < 0.6 });
        top += th;
      }
      for (const a of stack) a.v.bAt[a.i * 3 + 2] = top;
      if (detail() < 0.45) {
        const ah = 8 + detail() * 26;
        building(sec, st, detail, s, lat, 0.5, 0.5, ah, { base: top, exempt: true, lit: 0, crown: false });
        heads.add(s, placed(r, s, lat, top + ah, 0, 0.7, 0.7, 0.7), { lInfo: [0, 0, 1, 3], lCol: col3(detail() < 0.5 ? "#ff3048" : sec.colours.accent), lFlare: [0, 0, 0] });
      }
    }
    return true;
  };
  // ---- the building kit (the world plan's phase 2): the synth's front and middle rows built from pieces (kit-*.ts),
  // their walls drawn in full near the camera, flat further off, stand-in boxes beyond (KIT_RINGS); `?kit=0` boxes them
  // all, as before
  const kitOn = look === "synth" && opts.kit !== false;
  const kitSited = new Map<number, Sited[]>();
  const standins = new Batch(box, bMat, { bInfo: 4, bTint: 4, bCrown: 3, bAt: 3 }, "standins");
  let nK = 0;
  const kitStyles: Partial<Record<KitStyle, number>> = {};
  const _local = new Matrix4(), _lq = new Quaternion();
  /** A kit building on a lot (w along the road, d across, h high) at distance s, its centre `lat` from the road's
   *  middle, its front to the road: where its front and its sides stand and how high it is (for its signs), or null if
   *  it would stand in the road. (It draws from `rnd` what a box would, so the layout after it is the box city's.) */
  const kitBuilding = (st: Style, rnd: () => number, kr: () => number, styles: [KitStyle, number][], s: number, lat: number, w: number, d: number, h: number) => {
    const f = frameAt(r, s);
    const side = lat < 0 ? -1 : 1;
    let u = kr() * styles.reduce((a, [, k]) => a + k, 0), style = styles[styles.length - 1][0];
    for (const [sty, k] of styles) { if ((u -= k) < 0) { style = sty; break; } }
    const kb = kitBuild({ w, d, h, seed: Math.floor(kr() * 900000), style });
    if (!clearance.clear(f.x + f.rx * lat, f.z + f.rz * lat, f.heading, kb.extent[1], kb.extent[0])) return null;
    take({ x: f.x + f.rx * lat, z: f.z + f.rz * lat, heading: f.heading, hx: kb.extent[1], hz: kb.extent[0] });
    void (rnd() < st.crown);
    const hue = st.hues[Math.floor(rnd() * st.hues.length)];
    const seed = Math.floor(rnd() * 900000);
    const lit = st.lit * (0.6 + rnd() * 0.8);
    const at = placed(r, s, lat, 0, -side * Math.PI / 2, 1, 1, 1).clone();
    const key = Math.floor(s / CHUNK);
    let list = kitSited.get(key);
    if (!list) kitSited.set(key, (list = []));
    const wi = WINDOWS.indexOf(st.window);
    list.push({ b: kb, at, col: new Color(hue), win: wi >= 0 ? wi : 2, lit: Math.max(0, Math.min(3, Math.round((lit - 0.12) / 0.1))) });
    kitSignWords(kb, at, key, hue, st.hues, sectionAt(r, s).district);
    nK++;
    kitStyles[style] = (kitStyles[style] ?? 0) + 1;
    // its stand-ins for the far ring: a box a roof, from the ground to it
    for (const cap of kb.caps) {
      const xs = cap.pts.map((p) => p[0]), zs = cap.pts.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      _local.compose(_p.set((x0 + x1) / 2, 0, (z0 + z1) / 2), _lq.identity(), _sc.set(x1 - x0, cap.y, z1 - z0));
      standins.add(s, new Matrix4().multiplyMatrices(at, _local), { bInfo: [seed, lit, cap.y, 0], bTint: [...col3(st.window), 0], bCrown: col3(hue), bHigh: [kb.height] });
    }
    const front = Math.max(...kb.caps.flatMap((c) => c.pts.map((p) => p[1])));
    const width = 2 * Math.max(...kb.caps.flatMap((c) => c.pts.map((p) => Math.abs(p[0]))));
    return { front, width, height: kb.height, base: KIT_BASE[kb.style] * FLOOR };
  };
  const sign = (s: number, lat: number, up: number, turn: number, w: number, h: number, kind: number, c1: string, c2: string, seed: number) => {
    // fewer in the outlined looks (by the sign's own seed, so the city's layout is the same in every look)
    if ((look === "lines" && seed % 10 >= 5) || (look === "synth" && seed % 10 >= 8)) return;
    signs.add(s, placed(r, s, lat, up, turn, w, h, 1), { sInfo: [seed % 900000, kind, w, h], sCol: col3(c1, kind === 2 ? 1.2 : 1), sCol2: col3(c2), sWord: wordOf(sectionAt(r, s).district, kind, seed) });
    nS++;
  };

  // ---- the open lots (lots.ts): some front-row lots left without a building, on purpose (with the freeway's kit), and
  // rows of palms along stretches of the outskirts
  const lots: Lot[] = [];
  const palmRows: { s0: number; s1: number; side: number; sec: RouteSection; seed: number }[] = [];

  const bills: { s: number; side: number }[] = [];
  // ---- the districts, section by section
  for (const sec of r.sections) {
    await breathe();
    const st = styleOf(sec, look);
    const lotRnd = stream(hashKey(sec.style, `drive:lot:${sec.ret}`));
    const extra = stream(hashKey(sec.style, `drive:rain-signs:${sec.ret}`));
    const rnd = stream(hashKey(sec.style, `drive:place:${sec.ret}`));
    const kr = stream(hashKey(sec.style, `drive:kit:${sec.ret}`));
    const kitStyles = kitOn ? KIT_STYLES[sec.district] : undefined;
    const a = Math.max(sec.s0, -300), b = Math.min(sec.s1, r.length + 250);
    if (b <= a) continue;
    // the crossroads: a gap at every downbeat's lamp on the street
    const crossings = r.lamps.filter((l) => l.downbeat && l.s >= a && l.s < b).map((l) => l.s);
    const inCrossing = (s0: number, s1: number) => crossings.some((c) => s1 > c - 7 && s0 < c + 7);
    const onStreet = sec.district !== "highway" && sec.district !== "tunnel";

    if (sec.district === "tunnel") {
      // the tunnel runs through a block of the city: walls down to the ground, a roof over the road
      // (the last one cut at the tunnel's end: it hung up to 26 m over the open road past it)
      for (let s = a; s < b; s += 26) {
        const y = frameAt(r, s).y, len = Math.max(1, Math.min(26, b - s));
        const top = y + 7.3 + 18 + rnd() * 40;
        for (const side of [-1, 1]) building(sec, st, rnd, s + len / 2, side * (9.3 + 14), len, 28, top, { exempt: true, lit: st.lit * 1.2 });
        building(sec, st, rnd, s + len / 2, 0, len, 18.4, top - (y + 7.3), { base: y + 7.3, exempt: true, lit: st.lit * 1.2, crown: true });
      }
    }

    for (const side of [-1, 1] as const) {
      // the waterfront's left: open water to the skyline across it
      const open = sec.district === "waterfront" && side === -1;
      if (sec.district !== "tunnel" && !open && !gridded(sec) && !(places && sec.district === "outskirts")) {
        // the first row, on the street (or under the highway, its tops below and above the road)
        const front = sec.district === "outskirts" ? 20 : sec.district === "highway" ? 30 : sec.district === "strip" ? 11.5 : 12.5;
        let s = a + rnd() * 6;
        while (s < b) {
          const w = sec.district === "outskirts" ? 16 + rnd() * 26 : 9 + rnd() * 17;
          const gap = sec.district === "outskirts" ? 4 + rnd() * 22 : 0.6 + rnd() * 1.6;
          if (onStreet && inCrossing(s, s + w)) { s += 3; continue; }
          const d = sec.district === "outskirts" ? 14 + rnd() * 20 : 14 + rnd() * 16;
          const lat = side * (front + (sec.district === "outskirts" ? rnd() * 25 : rnd() * 1.5) + d / 2);
          // (under the highway the first row's roofs mostly below the road, a tower here and there)
          const h = sec.district === "highway" ? (rnd() < 0.15 ? 30 + rnd() * 50 : 6 + rnd() * 14) : Math.max(5, st.height * Math.exp((rnd() - 0.45) * st.spread));
          // (an open lot instead: if it stands clear)
          const lk = groundOn ? pickLot(sec.district, w, lotRnd) : null;
          if (lk) {
            const f = frameAt(r, s + w / 2);
            if (clearance.clear(f.x + f.rx * lat, f.z + f.rz * lat, f.heading, d / 2, w / 2)) {
              lots.push({ kind: lk, s: s + w / 2, w, d, lat, sec, seed: Math.floor(lotRnd() * 4e9) });
              s += w + gap;
              continue;
            }
          }
          const kb = kitStyles ? kitBuilding(st, rnd, kr, kitStyles.front, s + w / 2, lat, w, d, h) : null;
          const ok = kitStyles ? !!kb : building(sec, st, rnd, s + w / 2, lat, w, d, h);
          if (kb && fwOn) {
            let l = fronts.get(sec);
            if (!l) fronts.set(sec, (l = []));
            l.push({ s: s + w / 2, half: kb.width / 2, side, height: kb.height, face: Math.abs(lat) - kb.front });
          }
          // its signs, toward the road (on a kit building: on its front, over its street level)
          const kw = kb ? kb.width : w, lo = kb ? kb.base + 0.5 : 0;
          if (ok && onStreet && st.signs > 0) {
            const faceLat = side * (Math.abs(lat) - (kb ? kb.front : d / 2) - 0.12);
            const turn = side > 0 ? -Math.PI / 2 : Math.PI / 2;
            let k = st.signs * (0.5 + rnd());
            while (k > 0.5 || rnd() < k) {
              k -= 1;
              const roll = rnd();
              const c1 = st.hues[Math.floor(rnd() * st.hues.length)], c2 = st.hues[Math.floor(rnd() * st.hues.length)];
              const seed = Math.floor(rnd() * 900000);
              if (roll < 0.45) {
                // a board on the wall
                const sw = Math.min(kw - 1, 3 + rnd() * 9), sh = 1 + rnd() * 2.2;
                sign(s + w / 2 + (rnd() - 0.5) * (kw - sw), faceLat, Math.max(4, lo + sh / 2) + rnd() * Math.min(12, h - 6), turn, sw, sh, 0, c1, c2, seed);
              } else if (roll < 0.9) {
                // a blade standing out from the wall, read from up the street
                const bh = 3 + rnd() * 6;
                sign(s + w / 2 + (rnd() - 0.5) * (kw - 2), faceLat - side * 0.9, Math.max(3.5, lo + bh / 2) + rnd() * Math.max(1, Math.min(14, h - bh - 3)), 0, 1.1 + rnd() * 0.5, bh, 1, c1, c2, seed);
              } else if (h > 14) {
                // a board on the roof
                const sw = Math.min(kw, 8 + rnd() * 10), sh = 3 + rnd() * 2;
                sign(s + w / 2, faceLat + side * 2, (kb ? kb.height + 1.6 : h + 0.4) + sh / 2, turn, sw, sh, 0, c1, c2, seed);
              }
            }
          }
          if (ok && look === "rain") {
            const faceLat = side * (Math.abs(lat) - d / 2 - 0.12);
            const turn = side > 0 ? -Math.PI / 2 : Math.PI / 2;
            {
              let k2 = Math.max(st.signs, 0.9) * 1.4 * (0.5 + extra());
              while (k2 > 0.5 || extra() < k2) {
                k2 -= 1;
                const c1 = st.hues[Math.floor(extra() * 3)], c2 = st.hues[Math.floor(extra() * 3)];
                const seed = Math.floor(extra() * 900000);
                if (extra() < 0.4) {
                  const sw = Math.min(w - 1, 2 + extra() * 7), sh = 0.8 + extra() * 1.8;
                  const lo = onStreet ? 3.2 : Math.max(2, h - 9);
                  sign(s + w / 2 + (extra() - 0.5) * (w - sw), faceLat - side * 0.02, lo + extra() * Math.max(0.5, Math.min(16, h - lo - 2)), turn, sw, sh, 0, c1, c2, seed);
                } else {
                  const bh = 2.5 + extra() * 7;
                  const lo = onStreet ? 3 : Math.max(2, h - bh - 6);
                  sign(s + 1 + extra() * (w - 2), faceLat - side * 0.9, lo + extra() * Math.max(1, Math.min(16, h - bh - lo)), 0, 0.9 + extra() * 0.6, bh, 1, c1, c2, seed);
                }
              }
            }
          }
          s += w + gap;
        }
        // the second row, taller, behind
        if (sec.district !== "outskirts") {
          let s2 = a + rnd() * 20;
          while (s2 < b) {
            const w = 14 + rnd() * 22, d = 16 + rnd() * 20;
            const lat = side * (48 + rnd() * 30 + d / 2);
            const h = Math.max(8, st.height * 1.5 * Math.exp((rnd() - 0.4) * st.spread));
            if (!(onStreet && inCrossing(s2, s2 + w))) {
              const kitBack = kitStyles && kitStyles.back.length ? kitStyles.back : null;
              const kb = kitBack ? kitBuilding(st, rnd, kr, kitBack, s2 + w / 2, lat, w, d, h) : null;
              const ok = kitBack ? !!kb : building(sec, st, rnd, s2 + w / 2, lat, w, d, h);
              if (ok && h > 30 && rnd() < (look === "rain" ? 0.75 : 0.35)) sign(s2 + w / 2, side * (Math.abs(lat) - (kb ? kb.front : d / 2) - 0.2), (kb ? kb.height : h) * (0.55 + rnd() * 0.3), side > 0 ? -Math.PI / 2 : Math.PI / 2, Math.min((kb ? kb.width : w) - 2, 10 + rnd() * 8), 6 + rnd() * 4, 2, st.hues[0], st.hues[1], Math.floor(rnd() * 900000));
            }
            s2 += w + 4 + rnd() * 18;
          }
        }
      }
      // the outskirts' palms by the road, along a stretch of the section (one in three)
      if (groundOn && sec.district === "outskirts" && lotRnd() < 0.35 && b - a > 80) {
        const len = Math.min(b - a, 120 + lotRnd() * 140), s0 = a + lotRnd() * (b - a - len);
        palmRows.push({ s0, s1: s0 + len, side, sec, seed: Math.floor(lotRnd() * 4e9) });
      }
      // the outlined looks: a far skyline behind the skyline, the city going on to the mountains
      if (outlined && sec.district !== "tunnel") {
        let s4 = a + detail() * 60;
        while (s4 < b) {
          const w = 30 + detail() * 50, d = 30 + detail() * 50;
          const lat = side * (700 + detail() * 900), h = 50 + detail() * detail() * 190;
          // (where the city grid is, only past its reach)
          if (!(gridded(sec) && Math.abs(lat) < gridPlan!.reach + 40)) building(sec, st, detail, s4, lat, w, d, h, { lit: st.lit * 0.6 });
          s4 += 45 + detail() * 70;
        }
      }
      // the skyline: tall towers far off, every district (in the grid's districts, its blocks filled instead, below)
      let s3 = a + rnd() * 40;
      while (s3 < b && !gridded(sec) && !(places && sec.district === "outskirts")) {
        const w = 24 + rnd() * 40, d = 24 + rnd() * 40;
        const lat = side * ((open ? 260 : 150) + rnd() * 480);
        // (lower in the outlined looks: the mountains rise over the city's far side)
        const h = (60 + rnd() * rnd() * 240) * (outlined ? 0.65 : 1);
        const ok = building(sec, st, rnd, s3, lat, w, d, h, { crown: rnd() < 0.7, lit: st.lit * 0.8 });
        if (ok && rnd() < 0.3) sign(s3, side * (Math.abs(lat) - d / 2 - 0.3), h * (0.7 + rnd() * 0.2), side > 0 ? -Math.PI / 2 : Math.PI / 2, Math.min(w - 4, 18 + rnd() * 12), 9 + rnd() * 6, 2, st.hues[Math.floor(rnd() * 3)], st.hues[Math.floor(rnd() * 3)], Math.floor(rnd() * 900000));
        s3 += 30 + rnd() * 50;
      }
    }

    // the highway: billboards on poles beside it, piers under it on the bars
    // (where they stand, for the game's boards to keep out from behind them)
    if (sec.district === "highway") {
      let k = 0;
      for (const l of r.lamps) {
        if (l.s < a || l.s >= b || !l.downbeat) continue;
        const f = frameAt(r, l.s);
        if (f.y > 3 && !fwOn) building(sec, st, rnd, l.s, 0, 3, 5, f.y - 0.6, { exempt: true, lit: 0, crown: false });
        if (k++ % 3 === 1) {
          const side = rnd() < 0.5 ? -1 : 1;
          // (none where an exit leaves on its side)
          if (side > 0 && fwPlan.exits.some((e) => l.s + 40 > e.s - 30 && l.s + 40 < e.pts[e.pts.length - 1].s + 10)) { rnd(); rnd(); rnd(); continue; }
          bills.push({ s: l.s + 40, side });
          const bw = 12 + rnd() * 6, bh = 6 + rnd() * 3;
          // (beside the frontage street where the city grid is: on the pavement between it and the road)
          const bl = gridded(sec) ? 14 : 17;
          building(sec, st, rnd, l.s + 40, side * bl, 0.6, 0.6, f.y + 6, { exempt: true, lit: 0, crown: false });
          sign(l.s + 40, side * bl, f.y + 6 + bh / 2, side * -0.35, bw, bh, 2, st.hues[0], st.hues[1], Math.floor(rnd() * 900000));
        }
      }
    }
    // a break the band stops in: an overpass at its start (the freeway's: a crossing deck, freeway.ts)
    if (sec.overpass && !fwOn) {
      const s = Math.max(a, sec.s0) + 25;
      const y = frameAt(r, s).y;
      building(sec, st, rnd, s, 0, 14, 90, 4, { base: y + 8, exempt: true, lit: 0, crown: false });
      for (const side of [-1, 1]) building(sec, st, rnd, s, side * 12, 3, 3, y + 8, { exempt: true, lit: 0, crown: false });
    }
  }

  // ---- the title gantry (the intro, 2026-12-18; the owner chose "A sign in the world"): a sign hung over the road from
  // a truss on two posts TITLE_AHEAD past where the opening's camera stands (route.ts OPEN_..), the song's cover on a
  // square of it (the loop of its colours where there is none), the song's name and its artist's in neon beside it: the
  // car drives away from the camera and under it. The names only, from the library (never a sung word); no names, none.
  // (None in the game: its camera is as high as the sign, which hid the first cars and was flown through.)
  if (opts.names && !opts.game) {
    const at = r.shots[0]?.shot === "open" && r.shots[0].plant !== undefined ? r.shots[0].plant : sAt(r, Math.min(r.duration, r.sound.first + 8));
    const s = at + TITLE_AHEAD, sec = sectionAt(r, s), st = styleOf(sec, look), f = frameAt(r, s);
    const PH = TITLE_PANEL[1], side = PH;
    // (each line's letters as tall as its share of the panel and the width beside the cover allow)
    const room = TITLE_PANEL[0] - side - 0.8;
    const lines = [opts.names.song, opts.names.artist].map((w0, k) => {
      const w = w0.toUpperCase().slice(0, WORD_MAX), n = Math.max(1, [...w].length);
      const letter = Math.min(k === 0 ? 2.6 : 1.4, (room - 1.2) / (n * LATIN_ASPECT));
      return { text: w, w: n * LATIN_ASPECT * letter + 1.2, h: letter + 0.6 };
    });
    const wide = side + 0.8 + Math.max(lines[0].w, lines[1].w);
    const foot = f.y + TITLE_UP, mid = foot + PH / 2;
    const m0 = placed(r, s, 0, mid, 0, 1, 1, 1).clone();
    const at3 = (dx: number, dy: number, w: number, h: number) => m0.clone().multiply(new Matrix4().compose(new Vector3(dx, dy, 0), new Quaternion(), new Vector3(w, h, 1)));
    const key = Math.floor(s / CHUNK), seed = hashKey(r.seed, "drive:title") % 900000;
    signs.addKey(key, at3(-wide / 2 + side / 2, 0, side, side), { sInfo: [seed, 10, side, side], sCol: col3(st.hues[0], 1.2), sCol2: col3(st.hues[1]), sWord: [0, 0, 0, 0] });
    const x0 = -wide / 2 + side + 0.8, gap = (PH - lines[0].h - lines[1].h) / 3;
    signs.addKey(key, at3(x0 + lines[0].w / 2, PH / 2 - gap - lines[0].h / 2, lines[0].w, lines[0].h), { sInfo: [seed + 1, 0, lines[0].w, lines[0].h], sCol: col3(st.hues[0], 1.2), sCol2: col3(st.hues[1]), sWord: wordOf(sec.district, 0, 0, lines[0].text) });
    signs.addKey(key, at3(x0 + lines[1].w / 2, -PH / 2 + gap + lines[1].h / 2, lines[1].w, lines[1].h), { sInfo: [seed + 2, 0, lines[1].w, lines[1].h], sCol: col3(st.hues[1], 1.1), sCol2: col3(st.hues[0]), sWord: wordOf(sec.district, 0, 0, lines[1].text) });
    nSongNames += 2;
    // its truss over the panel, from post to post, and the posts beside the road, from the ground
    const rnd = stream(seed), top = foot + PH + 0.3;
    building(sec, st, rnd, s, 0, 0.9, 2 * TITLE_POST + 0.9, 0.9, { base: top, exempt: true, lit: 0, crown: false });
    for (const sd of [-1, 1]) building(sec, st, rnd, s, sd * TITLE_POST, 0.9, 0.9, top + 0.9, { exempt: true, lit: 0, crown: false });
  }

  // the places' words (places.ts): MOTEL down its blade, VACANCY, the diner's
  for (const lb of places?.labels ?? []) {
    const m = new Matrix4().compose(new Vector3(lb.x, GROUND_Y + lb.y, lb.z), new Quaternion().setFromAxisAngle(Y_AXIS, lb.rot), new Vector3(lb.w, lb.h, 1));
    const text = lb.text.slice(0, WORD_MAX);
    signs.addKey(Math.floor(lb.s / CHUNK), m, { sInfo: [hashKey(r.seed, `drive:label:${Math.round(lb.s)}`) % 900000, lb.down ? 1 : 0, lb.w, lb.h], sCol: col3(lb.col, 1.15), sCol2: col3(lb.col2), sWord: [wordRow(font, text), [...text].length, 0, lb.down ? 1 : 0] });
    nS++;
  }

  // ---- the city grid's blocks built (the grid plan's phase G3, blocks-plan.ts): each lot's building by its recipe,
  // from the kit within KIT_OUT of the road (in the synth: its chunks and rings, its stand-ins, as the rows' were), past
  // it, and in the other looks, a box of its massing (podium and tower, setbacks, twins, a row, a shed, a plant room on
  // the roof) in cells of the world; its signs toward its street; downtown's front row the skybridges' (freeway.ts). The
  // lots left open go to lots.ts with the rows' own, the special blocks' fills after them (below).
  let nFill = 0, nGridKit = 0, nGridOpen = 0;
  if (blocksPlan) {
    const q = new Quaternion(), at = new Vector3(), sc = new Vector3(), one = new Vector3(1, 1, 1);
    const styles = new Map<RouteSection, Style>();
    const styleAt = (sec: RouteSection) => { let st = styles.get(sec); if (!st) styles.set(sec, (st = styleOf(sec, look))); return st; };
    /** a sign in the world (sign()'s, by a matrix of its own): `rot` its turn, its face toward (sin, cos) of it */
    const signW = (key: number, x: number, y: number, z: number, rot: number, w: number, h: number, kind: number, c1: string, c2: string, seed: number, district: District) => {
      if ((look === "lines" && seed % 10 >= 5) || (look === "synth" && seed % 10 >= 8)) return;
      signs.addKey(key, new Matrix4().compose(at.set(x, y, z), q.setFromAxisAngle(Y_AXIS, rot), sc.set(w, h, 1)), { sInfo: [seed % 900000, kind, w, h], sCol: col3(c1, kind === 2 ? 1.2 : 1), sCol2: col3(c2), sWord: wordOf(district, kind, seed) });
      nS++;
    };
    /** a building's signs on its front, toward its street: boards on the wall, blades standing out, a board on the
     *  roof, and on a tall one a big one up its face (as the rows' were), fewer off the road (but on the strip) */
    const signsOf = (rc: Recipe, st: Style, rnd: () => number, cx: number, cz: number, front: number, back: number, width: number, height: number, lo: number) => {
      if (st.signs <= 0) return;
      const tx = rc.kit.tx, tz = rc.kit.tz, ux = tz, uz = -tx, rot = Math.atan2(tx, tz);
      const key = Math.floor(rc.s / CHUNK);
      const at2 = (off: number, out: number): [number, number] => [cx + tx * (front + out) + ux * off, cz + tz * (front + out) + uz * off];
      // (the song's names, phase 6's fourth step: the artist's or the song's on a board high on the front of a building a
      // street's view ends on, now and then: the names only, from the library, never a sung word)
      if (opts.names && rc.vista && rc.out < NAMES_OUT && height > 12 && rnd() < 0.4) {
        const text = (rnd() < 0.5 ? opts.names.artist : opts.names.song).toUpperCase().slice(0, WORD_MAX);
        const sw = Math.min(width - 2, 6 + text.length * 1.1), sh = Math.max(1.6, Math.min(4.5, sw / (text.length * LATIN_ASPECT) + 0.6));
        if (text.length && sw > 4) {
          const [x, z] = at2(0, 0.45);
          signs.addKey(key, new Matrix4().compose(new Vector3(x, GROUND_Y + Math.max(lo + 2 + sh / 2, height - sh / 2 - 1.5), z), new Quaternion().setFromAxisAngle(Y_AXIS, rot), new Vector3(sw, sh, 1)),
            { sInfo: [Math.floor(rnd() * 900000), 0, sw, sh], sCol: col3(st.hues[0], 1.1), sCol2: col3(st.hues[1]), sWord: wordOf(rc.sec.district, 0, 0, text) });
          nSongNames++;
        }
      }
      // (the far city, past the street-level signs' reach: a board high on a front now and then, so that the grid's far
      // blocks glow where the aerial and the vistas see them; phase 6)
      if (rc.out > SIGNS_OUT) {
        if (height < 9 || rnd() > FAR_SIGNS * Math.min(1.5, st.signs) * (rc.family === "strip" || rc.family === "downtown" ? 1 : 0.5)) return;
        const sw = Math.min(width - 2, 5 + rnd() * 8), sh = 1.4 + rnd() * 1.6;
        if (sw < 3) return;
        const [x, z] = at2((rnd() - 0.5) * Math.max(0, width - sw), 0.2);
        const roof = rnd() < 0.35;
        signW(key, x, GROUND_Y + (roof ? height + 1 + sh / 2 : height * (0.55 + rnd() * 0.3)), z, rot, sw, sh, 0, st.hues[Math.floor(rnd() * 3)], st.hues[Math.floor(rnd() * 3)], Math.floor(rnd() * 900000), rc.sec.district);
        return;
      }
      // (the strip's corners the busiest: its crossroads the brightest, phase 6)
      let k = st.signs * (rc.road ? 1 : rc.family === "strip" ? 0.75 : 0.35) * (0.5 + rnd()) * (rc.corner && rc.family === "strip" ? 1.6 : 1);
      while (k > 0.5 || rnd() < k) {
        k -= 1;
        const roll = rnd();
        const c1 = st.hues[Math.floor(rnd() * st.hues.length)], c2 = st.hues[Math.floor(rnd() * st.hues.length)];
        const seed = Math.floor(rnd() * 900000);
        if (roll < 0.45) {
          let sw = Math.min(width - 1, 3 + rnd() * 9), sh = 1 + rnd() * 2.2;
          // (its kind, phase 6's shapes and motion by the district: the strip's marquees with chasing bulbs, arrows and
          // discs; downtown's tickers across a front; an arrow or a disc now and then elsewhere)
          const v = rnd(), disc = () => { sw = sh = Math.min(width - 1, 1.8 + rnd() * 1.4); return 8; };
          let kind = 0;
          if (rc.family === "strip") kind = v < 0.2 && sw >= 3.5 ? 6 : v < 0.3 && sw / sh >= 1.8 ? 7 : v < 0.38 ? disc() : 0;
          else if (rc.family === "downtown") {
            if (v < 0.18 && width > 9) { kind = 5; sw = Math.min(width - 1.5, 8 + rnd() * 8); sh = 0.8 + rnd() * 0.5; }
            else if (v < 0.24) kind = disc();
          } else kind = v < 0.06 && sw / sh >= 1.8 ? 7 : v < 0.1 ? disc() : 0;
          // (each board its own depth off the wall: two overlapping at one would fight, phase 6's z-fight)
          const [x, z] = at2((rnd() - 0.5) * Math.max(0, width - sw), 0.12 + rnd() * 0.3);
          signW(key, x, GROUND_Y + Math.max(4, lo + sh / 2) + rnd() * Math.max(0, Math.min(12, height - 6)), z, rot, sw, sh, kind, c1, c2, seed, rc.sec.district);
        } else if (roll < 0.9) {
          const bh = 3 + rnd() * 6;
          const [x, z] = at2((rnd() - 0.5) * Math.max(0, width - 2), 0.9);
          signW(key, x, GROUND_Y + Math.max(3.5, lo + bh / 2) + rnd() * Math.max(1, Math.min(14, height - bh - 3)), z, rot + Math.PI / 2, 1.1 + rnd() * 0.5, bh, 1, c1, c2, seed, rc.sec.district);
        } else if (height > 14) {
          const sw = Math.min(width, 8 + rnd() * 10), sh = 3 + rnd() * 2;
          const [x, z] = at2(0, -2);
          signW(key, x, GROUND_Y + height + 1.6 + sh / 2, z, rot, sw, sh, 0, c1, c2, seed, rc.sec.district);
        }
      }
      if (height > 30 && rnd() < (look === "rain" ? 0.75 : 0.3)) {
        const [x, z] = at2(0, 0.2);
        signW(key, x, GROUND_Y + height * (0.55 + rnd() * 0.3), z, rot, Math.min(width - 2, 10 + rnd() * 8), 6 + rnd() * 4, 2, st.hues[0], st.hues[1], Math.floor(rnd() * 900000), rc.sec.district);
      }
      // (phase 6, for the grid's city: the views now look down the cross streets and from above, so a corner's
      // building signs its side on the other street too, and the taller ones carry a name on the roof the aerial reads)
      const depth = front - back;
      if (rc.corner && gridPlan && rc.block >= 0 && depth > 6) {
        const blk = gridPlan.blocks[rc.block];
        for (const sd of [-1, 1]) {
          const [px, pz] = at2(sd * (width / 2 + 7), -depth / 2);
          if (inPoly(blk.pts, px, pz) || rnd() > Math.min(1, st.signs)) continue;
          const srot = Math.atan2(sd * ux, sd * uz);
          const c1 = st.hues[Math.floor(rnd() * st.hues.length)], c2 = st.hues[Math.floor(rnd() * st.hues.length)];
          // a board along the side, and a blade at its front corner out over the other street
          const sw = Math.min(depth - 2, 3 + rnd() * 7), sh = 1 + rnd() * 1.8;
          const [bx, bz] = at2(sd * (width / 2 + 0.12 + rnd() * 0.3), -(1 + (depth - 2 - sw) * rnd()) - sw / 2);
          signW(key, bx, GROUND_Y + Math.max(4, lo + sh / 2) + rnd() * Math.max(0, Math.min(10, height - 6)), bz, srot, sw, sh, 0, c1, c2, Math.floor(rnd() * 900000), rc.sec.district);
          if (rnd() < 0.7) {
            const bh = 3 + rnd() * 5;
            const [qx, qz] = at2(sd * (width / 2 + 0.9), -1.2);
            signW(key, qx, GROUND_Y + Math.max(3.5, lo + bh / 2) + rnd() * Math.max(1, Math.min(10, height - bh - 3)), qz, srot + Math.PI / 2, 1.1 + rnd() * 0.5, bh, 1, c2, c1, Math.floor(rnd() * 900000), rc.sec.district);
          }
        }
      }
      if (height > 20 && (rc.family === "downtown" || rc.family === "strip") && rnd() < 0.3 * Math.min(1, st.signs)) {
        const sw = Math.min(width - 2, 8 + rnd() * 8), sh = 2.4 + rnd() * 1.6;
        const [x, z] = at2(0, -Math.min(depth * 0.3, 4));
        signW(key, x, GROUND_Y + height + 1.2 + sh / 2, z, rot, sw, sh, 0, st.hues[Math.floor(rnd() * 3)], st.hues[Math.floor(rnd() * 3)], Math.floor(rnd() * 900000), rc.sec.district);
      }
    };
    // (nearest the road first: in each chunk's meshes their instances go in that order, and a camera on the road then
    // draws the buildings in front before the ones they hide)
    const recipes = [...blocksPlan.recipes, ...blocksPlan.fills.flatMap((f) => f.builds)].sort((a, b) => a.out - b.out);
    for (const rc of recipes) {
      await breathe();
      const st = styleAt(rc.sec);
      const rnd = stream(rc.seed + 7);
      const hue = st.hues[Math.floor(rnd() * st.hues.length)];
      const lit = st.lit * (0.6 + rnd() * 0.8) * (rc.family === "highway" ? 0.7 : 1);
      if (rc.kind === "open") {
        // (to lots.ts: its frame the lot's, its ground the blocks' paving)
        lots.push({ kind: rc.open!, s: rc.s, w: rc.kit.w, d: rc.kit.d, lat: (rc.lot >= 0 ? Math.sign(gridPlan!.blocks[rc.block].side) || 1 : 1) * rc.out, sec: rc.sec, seed: rc.seed * 4099 + 17, frame: { x: rc.kit.x, z: rc.kit.z, nx: -rc.kit.tx, nz: -rc.kit.tz }, y0: GROUND_Y });
        nGridOpen++;
        continue;
      }
      const tx = rc.kit.tx, tz = rc.kit.tz, rot = Math.atan2(tx, tz);
      if (rc.kind === "kit" && kitOn) {
        const kb = kitBuild({ w: rc.kit.w, d: rc.kit.d, h: rc.h, seed: rc.seed, style: rc.style, top: rc.top, corner: rc.corner });
        // (within its lot across: the kit leaves a metre at its sides, but for what stands out of them)
        if (kb.extent[0] <= rc.kit.w / 2 + 0.6) {
          const atM = new Matrix4().compose(at.set(rc.kit.x, GROUND_Y, rc.kit.z), q.setFromAxisAngle(Y_AXIS, rot), one);
          const key = Math.floor(rc.s / CHUNK);
          let list = kitSited.get(key);
          if (!list) kitSited.set(key, (list = []));
          const wi = WINDOWS.indexOf(st.window);
          const lv = Math.max(0, Math.min(3, Math.round((lit - 0.12) / 0.1)));
          list.push({ b: kb, at: atM, col: new Color(hue), win: wi >= 0 ? wi : 2, lit: lv });
          kitSignWords(kb, atM, key, hue, st.hues, rc.sec.district);
          nK++; nGridKit++;
          kitStyles[kb.style] = (kitStyles[kb.style] ?? 0) + 1;
          const seed = Math.floor(rnd() * 900000);
          for (const cap of kb.caps) {
            const xs = cap.pts.map((p) => p[0]), zs = cap.pts.map((p) => p[1]);
            const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
            _local.compose(_p.set((x0 + x1) / 2, 0, (z0 + z1) / 2), _lq.identity(), _sc.set(x1 - x0, cap.y, z1 - z0));
            standins.addKey(key, new Matrix4().multiplyMatrices(atM, _local), { bInfo: [seed, lit, cap.y + GROUND_Y, GROUND_Y], bTint: [...col3(st.window), 0], bCrown: col3(hue), bHigh: [GROUND_Y + kb.height] });
          }
          take({ x: rc.kit.x, z: rc.kit.z, heading: Math.atan2(-tz, -tx), hx: kb.extent[1], hz: kb.extent[0] });
          const front = Math.max(...kb.caps.flatMap((c) => c.pts.map((p) => p[1])));
          const width = 2 * Math.max(...kb.caps.flatMap((c) => c.pts.map((p) => Math.abs(p[0]))));
          const back = Math.min(...kb.caps.flatMap((c) => c.pts.map((p) => p[1])));
          signsOf(rc, st, rnd, rc.kit.x, rc.kit.z, front, back, width, kb.height, KIT_BASE[kb.style] * FLOOR + 0.5);
          // (downtown's front row facing the road: the skybridges' ends, freeway.ts)
          if (fwOn && rc.road && rc.lot >= 0 && rc.sec.district === "downtown") {
            const fo = frameOf(r, rc.kit.x, rc.kit.z, rc.s);
            let l = fronts.get(rc.sec);
            if (!l) fronts.set(rc.sec, (l = []));
            l.push({ s: fo.s, half: width / 2, side: fo.lat < 0 ? -1 : 1, height: kb.height, face: Math.abs(fo.lat) - front });
          }
          continue;
        }
      }
      // ---- a box of its massing (the box's x along the street, z toward it)
      const b = rc.box, ux = tz, uz = -tx;
      const key = `g${Math.floor(b.x / GRID_CHUNK)},${Math.floor(b.z / GRID_CHUNK)}`;
      const seed = Math.floor(rnd() * 900000);
      // (a crown's neon on the taller ones; on a low shed or a shopfront row now and then)
      const crown = rnd() < st.crown * (rc.h > 30 ? 1 : 0.35);
      q.setFromAxisAngle(Y_AXIS, rot);
      /** a box `du` along the street and `dv` back from the centre, `base` up, bh high, bw wide, bd deep */
      const box3 = (du: number, dv: number, base: number, bh: number, bw: number, bd: number, cr: boolean) =>
        void stack.push(buildings.addKey(key, new Matrix4().compose(at.set(b.x + ux * du - tx * dv, GROUND_Y + base, b.z + uz * du - tz * dv), q, sc.set(bw, bh, bd)), { bInfo: [seed, lit, GROUND_Y + base + bh, GROUND_Y + base], bTint: [...col3(st.window), cr ? 1 : 0], bCrown: col3(hue) }));
      const h = rc.h, w = b.w, d = b.d;
      let top = h;
      stack.length = 0;
      if (rc.massing === "podium") {
        const p = 6 + rnd() * 6, tw = w * (0.5 + rnd() * 0.2), td = d * (0.5 + rnd() * 0.2);
        box3(0, 0, 0, p, w, d, false);
        box3(0, d * 0.1, p, h - p, tw, td, crown);
      } else if (rc.massing === "twin") {
        const p = 8 + rnd() * 4, tw = w * 0.36, td = d * 0.6, h2 = (h - p) * (0.7 + rnd() * 0.25);
        box3(0, 0, 0, p, w, d, false);
        box3(-w * 0.27, 0, p, h - p, tw, td, crown);
        box3(w * 0.27, 0, p, h2, tw, td, crown);
      } else if (rc.massing === "row") {
        // narrow buildings across the lot, each its own height
        const n = Math.max(2, Math.min(3, Math.floor(w / 6))), each = w / n;
        for (let k = 0; k < n; k++) box3(-w / 2 + each * (k + 0.5), 0, 0, Math.max(5, h * (0.7 + rnd() * 0.6)), each - 0.3, d * (0.85 + rnd() * 0.15), crown && rnd() < 0.5);
      } else if (rc.massing === "shed") {
        // a low shed, its office at a front corner, a roof light along it
        box3(0, 0, 0, h, w, d, false);
        box3(w * (rnd() < 0.5 ? -0.32 : 0.32), -d * 0.38, 0, h + 3, w * 0.3, d * 0.22, crown);
        box3(0, 0, h, 1.6, w * 0.8, d * 0.12, false);
      } else {
        box3(0, 0, 0, h, w, d, crown);
        // (stepped back once or twice, in the outlined looks)
        if (rc.massing === "stepped" && outlined) {
          let tw = w, td = d;
          for (let t = 0, n = rnd() < 0.4 ? 2 : 1; t < n; t++) {
            tw *= 0.6 + rnd() * 0.2; td *= 0.6 + rnd() * 0.2;
            const th = h * (0.12 + rnd() * 0.2);
            box3(0, 0, top, th, tw, td, rnd() < 0.6);
            top += th;
          }
        }
      }
      // a plant room on a plain one's roof now and then
      if (rc.massing === "plain" && h > 14 && rnd() < 0.5) {
        const pw = Math.min(w * 0.3, 9), pd = Math.min(d * 0.3, 9);
        box3((rnd() - 0.5) * (w - pw), (rnd() - 0.5) * (d - pd), top, 3, pw, pd, false);
      }
      // (one building, but for a row's)
      if (rc.massing !== "row") for (const a of stack) a.v.bAt[a.i * 3 + 2] = GROUND_Y + top;
      signsOf(rc, st, rnd, b.x, b.z, d / 2, -d / 2, w, rc.h, 0.5);
      take({ x: b.x, z: b.z, heading: Math.atan2(-tz, -tx), hx: d / 2, hz: w / 2 });
      nFill++;
      nB++;
    }
  }

  // ---- the lamps: one on each lamp's beat, its kind by its district
  const warm = "#ffb062", cool = "#d6ecff";
  // (none on the near side from the opening's camera to its title gantry, nor a gate across the road there: their posts
  // crossed the title and the car driving under it)
  const openAt = r.shots[0]?.shot === "open" ? r.shots[0].plant : undefined;
  const openSight = (s: number) => openAt !== undefined && s > openAt - 2 && s < openAt + TITLE_AHEAD + 4;
  const lampAt = inMouth ? standLamps(r, inMouth) : null;
  for (let li = 0; li < r.lamps.length; li++) {
    await breathe();
    const l = lampAt ? { ...r.lamps[li], s: lampAt[li] } : r.lamps[li];
    // (no room for it on either corner of the street it would stand in)
    if (!Number.isFinite(l.s)) continue;
    const sec = sectionAt(r, l.s);
    const f = frameAt(r, l.s);
    const lampCol0 = sec.district === "outskirts" || sec.district === "waterfront" ? warm : sec.district === "strip" ? sec.colours.accent : cool;
    const lampCol = look === "synth" ? sec.colours.secondary : look === "lines" ? cool : lampCol0;
    const flare = l.snare && !l.kick ? sec.colours.secondary : sec.colours.primary;
    const hot = look === "synth" ? 1000 + l.s : l.kick ? 1 : l.snare ? 0.6 : 0;
    const vals = { lInfo: [l.t, hot, l.steady ? 2.2 : 2.6, 0], lCol: col3(lampCol), lFlare: col3(flare) };
    if (sec.district === "tunnel") {
      heads.add(l.s, placed(r, l.s, 0, f.y + 7.0, 0, 12, 0.12, 0.7), vals);
      if (look !== "lines") pools.add(l.s, placed(r, l.s, 0, f.y + 0.13, 0, 16, 1, 9), { ...vals, lInfo: [l.t, hot, 2.0, 0] });
      continue;
    }
    const high = f.y > 1.2;
    for (const side of [-1, 1]) {
      if (side > 0 && openSight(l.s)) continue;
      const poleLat = side * (high ? ROAD_HALF - 0.4 : LAMP_LAT);
      if (look !== "lines") poles.add(l.s, placed(r, l.s, poleLat, f.y + (high ? 0.1 : 0.14), 0, side, 1, 1), {});
      const headLat = poleLat - side * 2.85;
      heads.add(l.s, placed(r, l.s, headLat, f.y + 8.85, 0, 0.55, 0.14, 1.1), vals);
      const pool = high ? 8 : 13;
      if (look === "synth") {
        // (across its half of the road and along it; on the deck no further out than the barrier)
        pools.add(l.s, placed(r, l.s, side * (high ? 3.9 : 5.5), f.y + 0.135, 0, high ? 7.8 : 13, 1, 13), vals);
        cones!.add(l.s, placed(r, l.s, headLat, f.y + 0.15, 0, high ? 3.3 : 4.2, 8.7, 4.2), { lFlare: col3(sec.colours.primary) });
      } else if (look !== "lines") pools.add(l.s, placed(r, l.s, headLat + (high ? 0 : side * 0.6), f.y + 0.135, 0, pool, 1, pool), vals);
    }
    // a crossroads on the downbeat (on the street, or under the deck downtown): lamps down the cross street, a signal on
    // the corner
    if (l.downbeat && (!high || (fwOn && sec.district === "downtown")) && sec.district !== "outskirts" && !gridDraw) {
      for (const side of [-1, 1]) {
        for (const along of [-6.5, 6.5]) for (let d = 24; d <= 140; d += 29) heads.add(l.s, placed(r, l.s + along, side * d, 7, 0, 0.4, 0.12, 0.4), { lInfo: [l.t, 0, 1.6, 1], lCol: col3(lampCol), lFlare: col3(lampCol) });
        heads.add(l.s, placed(r, l.s - 8, side * (ROAD_HALF + 1.2), 5.2, 0, 0.3, 0.3, 0.3), { lInfo: [l.t, 0, 1, 2], lCol: [0, 0, 0], lFlare: [0, 0, 0] });
      }
    }
  }

  // ---- the countdown to a drop (the owner's idea, 2026-12-17: "having them pass by in a countdown with one number each"):
  // 4, 3, 2, 1, one a bar, each a neon number hung in a gate over the road on its downbeat
  const overheads: { s: number; half: number }[] = [];
  const counts = new Map<number, number>();
  // (a gate whose legs would stand in a side street: at its nearer corner, its number with it)
  const gateAt = (s: number) => (inMouth && atGrade(r, s) ? clearPlaces(inMouth, s, [-GATE_LAT, GATE_LAT])[0] ?? s : s);
  if (opts.music && look === "synth") for (const c of opts.music.countdown) {
    const s0 = sAt(r, c.t);
    if (openSight(s0)) continue;
    const l = r.lamps.reduce((a, b) => (Math.abs(b.s - s0) < Math.abs(a.s - s0) ? b : a), r.lamps[0]);
    const s = l && Math.abs(l.s - s0) < 3 ? s0 + gateAt(l.s) - l.s : s0;
    const sec = sectionAt(r, s), f = frameAt(r, s), tunnel = sec.district === "tunnel";
    const h = tunnel ? (opts.game ? 1.4 : 2.5) : 5, w = h * 0.86, mid = f.y + (tunnel ? (opts.game ? 6.3 : 5.5) : 5.2 + lift + h / 2);
    if (l && Math.abs(l.s - s0) < 3 && !tunnel) counts.set(l.s, c.n);
    const col = c.n === 1 ? sec.colours.secondary : sec.colours.accent;
    signs.add(s, placed(r, s, 0, mid, 0, w, h, 1).clone(), { sInfo: [(hashKey(r.seed, "drive:count") + c.n) % 900000, 3, w, h], sCol: col3(col, 2.4), sCol2: col3(col), sWord: [wordRow(font, String(c.n)), 1, 0, 0] });
    overheads.push({ s, half: 3 });
  }

  // ---- the gates over the road, on the downbeats (the outlined looks): every bar on the highway and its ramps, every
  // other on the streets, every fourth out of town; none in a tunnel
  // (in the game a gate under a deck over the road stays low: lifted, it stood in the deck)
  const underDeck = (s: number) => fwPlan.crossings.some((c) => c.above && Math.abs(s - c.s) < (DECK_EDGE + 0.5) / Math.max(0.3, Math.cos(c.turn)) + (ROAD_HALF + 1) * Math.abs(Math.tan(c.turn)));
  if (outlined) {
    for (const l of r.lamps) {
      if (!l.downbeat) continue;
      const sec = sectionAt(r, l.s);
      if (sec.district === "tunnel") continue;
      const every = sec.district === "highway" || sec.district === "ramp" ? 1 : sec.district === "outskirts" || sec.district === "waterfront" ? 4 : 2;
      const count = counts.has(l.s);
      if ((l.bar % every && !count) || openSight(l.s)) continue;
      // (4 m either way: a gate's legs and beam close by fill the picture)
      const gs = gateAt(l.s);
      overheads.push({ s: gs, half: 4 });
      const f = frameAt(r, gs);
      const high = f.y > 1.2;
      const half = high ? (fwOn ? ROAD_HALF + 0.2 : ROAD_HALF + 0.5) : GATE_LAT;
      const top = f.y + (count ? 10.7 : 9.6) + (lift && !count && underDeck(gs) ? 0 : lift);
      const vals = { gInfo: [l.t, 0, 0, 0], gCol: col3(l.bar % 2 ? sec.colours.secondary : sec.colours.primary) };
      // (up on a deck its legs stand on the barriers; without the freeway's kit they run down to the ground)
      const foot = high ? (fwOn ? f.y + BARRIER_TOP : 0) : f.y;
      for (const side of [-1, 1]) gates.add(gs, placed(r, gs, side * half, foot, 0, 0.24, top - foot, 0.24), vals);
      // (across the road, post to post: till 2026-12-19 its length was given along the road, so every gate was two posts and
      // a bar floating over the middle line, the owner's "flying lanes ... those aren't attached to anything in the world")
      gates.add(gs, placed(r, gs, 0, top, 0, half * 2 + 0.24, 0.24, 0.24), vals);
    }
  }

  // ---- the melody beside the road
  for (const nt of r.notes) {
    await breathe();
    const sec = sectionAt(r, nt.s0);
    // saturated, against the windows' white: the voice in the section's second colour, a solo or a lick in its first
    const colour = nt.side < 0 ? sec.colours.secondary : sec.colours.primary;
    // a long note in pieces of 10 m or less, so it follows the bend
    const pieces = Math.max(1, Math.ceil((nt.s1 - nt.s0) / 10));
    for (let k = 0; k < pieces; k++) {
      const p0 = nt.s0 + ((nt.s1 - nt.s0) * k) / pieces, p1 = nt.s0 + ((nt.s1 - nt.s0) * (k + 1)) / pieces;
      const sm = (p0 + p1) / 2;
      const f = frameAt(r, sm);
      // over the pavement, low enough to stay in the chase camera's view (over the barrier on the highway)
      const low = f.y > 1.2 || sec.district === "tunnel";
      const up = low ? 1.4 + nt.pitch * 3.6 : 1.1 + nt.pitch * 5.5;
      const lat = nt.side * (look === "synth" && f.y > 1.2 ? (ROAD_HALF + DECK_EDGE) / 2 : low ? ROAD_HALF + 0.5 : ROAD_HALF + 1.5);
      const len = Math.max(0.35, p1 - p0 - (k === pieces - 1 ? 0.35 : 0));
      notes.add(sm, placed(r, sm, lat, f.y + up - 0.17, 0, 0.34, 0.34, len), { nInfo: [nt.t0, nt.t1, nt.side, nt.pitch], nCol: col3(colour) });
      // (in the synth each tube stands on posts, out of the barrier's top or the pavement, lit faintly with it: nothing in
      // the world hangs in the air: the owner, 2026-12-19)
      if (look !== "synth") continue;
      for (const s of k === pieces - 1 && len > 2.5 ? [p0 + 0.2, p1 - 0.55] : [p0 + 0.2]) {
        const g = frameAt(r, s), foot = g.y > 1.2 ? BARRIER_TOP : 0.1, top = f.y + up - g.y - 0.1;
        if (top > foot) notes.add(s, placed(r, s, lat, g.y + foot, 0, 0.09, top - foot, 0.09), { nInfo: [nt.t0, nt.t1, nt.side, nt.pitch], nCol: col3(colour, 0.3) });
      }
    }
  }

  // ---- the lead instrument on the power lines (music.ts): where the outskirts have them, each of its notes a light on
  // the staff of wires, higher the higher the note, hung where the chase looks as it sounds
  let move: ((beats: number) => void) | undefined;
  const wireNotes = new Batch(new BoxGeometry(1, 1, 1), noteMaterial(U), { nInfo: 4, nCol: 3 }, "wirenotes");
  if (opts.music && props?.spans?.length && look === "synth") {
    const spans = props.spans, top = STAFF.length - 1, a = new Vector3(), b = new Vector3(), q = new Quaternion(), fwd = new Vector3(0, 0, 1), sc = new Vector3();
    const tints = new Map<RouteSection, [number, number, number]>();
    const tintAt = (s: number) => { const sec = sectionAt(r, Math.min(r.length, s)); let c = tints.get(sec); if (!c) tints.set(sec, (c = leadTint(col3(sec.colours.primary) as [number, number, number], col3(sec.colours.secondary) as [number, number, number]))); return c; };
    for (const n of opts.music.lead) {
      const s = wirePlace(r, n.t0), w = spans.find((x) => s >= x.s0 && s < x.s1);
      if (!w) continue;
      const h = Math.round(n.pitch * top * 2) / 2, len = Math.max(2, Math.min(12, (sAt(r, n.t1) - sAt(r, n.t0)) * 0.8)) / (w.s1 - w.s0);
      const u0 = (s - w.s0) / (w.s1 - w.s0), u1 = Math.min(1, u0 + len);
      a.set(...staffAt(w, u0, h)); b.set(...staffAt(w, u1, h));
      const d = a.distanceTo(b);
      if (d < 0.4) continue;
      q.setFromUnitVectors(fwd, b.clone().sub(a).divideScalar(d));
      wireNotes.add(s, new Matrix4().compose(a.add(b).multiplyScalar(0.5), q, sc.set(0.75, 0.75, d)), { nInfo: [n.t0, n.t1, 0, n.pitch], nCol: tintAt(s).map((c) => c * (0.5 + 0.5 * n.gain)) });
    }
  }

  await breathe();
  // ---- together
  const surf = surfaces(r, U, look, fwOn, water, opts.reflectSamples ?? 4, opts.mirror, !!opts.game);
  // (the road, its pavements and the ground under everything drawn after the rest: what stands on them hides most of
  // them, and the city's floor and the water come first where they cover the ground)
  surf.renderOrder = SURFACES_ORDER;
  group.add(surf, barriers(r, U, look, fwOn), tunnels(r, U, look, opts.leadOff));
  await breathe();
  // the city's floor and the water (ground.ts)
  let wm: ReturnType<typeof buildWater> | null = null;
  if (water) {
    if (!off("floor")) group.add(buildFloor(r, U, water, { neon: look === "synth", grid: !!gridDraw }));
    // the outskirts' land (ground.ts; `?groundoff=land` the plain grid as before)
    if (!off("land") && look === "synth") { const lm = buildLand(r, U, water); if (lm) group.add(lm); }
    await breathe();
    if (!off("water")) {
      wm = buildWater(r, U, water, { neon: look === "synth", samples: opts.reflectSamples, calm: opts.mirror?.calm });
      for (const m of wm.meshes) group.add(m);
      if (wm.target) group.add(wm.target);
    }
  }
  // the kit's materials, shared; the lines lit by the music as the boxes' are
  const kitU: KitUniforms = { time: U.time, horizon: U.horizon, windows: U.windowGain, lines: uniform(1), fog: U.fogDensity, fogColor: U.fogColor, ...(look === "synth" ? { voice: U.voice, beacon: U.beacon, snare: (seed: N) => snarePick(U, seed) } : {}) };
  // (the synth's windows play the lead; the lines look keeps the four meters the buildings' floors rose to)
  const music: KitMusic = look === "synth" ? { hit: (p: N) => hitOf(U, p), foot: { bass: bassAt(U, float(18)), road: U.carPos, tint: U.bassCol }, snap: (d: N) => snapAt(U, d), flood: (d: N) => floodAt(U, d), jolt: U.kickRing, car: U.carPos, lead: opts.leadOff ? undefined : { slots: U.lead, count: LEAD_SLOTS, on: U.leadOn, car: U.carPos, tint: U.leadCol }, eq: (c: N, y: N, H: N) => eqLight(U, c, y, H), eqDim: EQ_DIM } : { hit: (p: N) => hitOf(U, p), meters: U.meters };
  const kitMats = { pieces: kitMaterial(kitU, music), caps: kitMaterial(kitU, { ...music, eq: undefined }) };
  // ---- the city grid's streets and blocks (streets.ts), its lamps (as the road's) and its signals (props.ts's)
  let streetsBuilt: StreetsBuilt | null = null;
  let nFurnish = 0;
  const signalCells: { g: Object3D; x: number; z: number }[] = [];
  if (gridPlan && gridDraw) {
    await breathe();
    streetsBuilt = await inBreaths(buildStreets(r, gridPlan, gridDraw, U, { neon: look === "synth" }, (s) => sectionAt(r, s).colours), breathe);
    leaveOutOfWater(streetsBuilt.group);
    group.add(streetsBuilt.group);
    await breathe();
    const q = new Quaternion(), at = new Vector3(), sc = new Vector3();
    for (const l of streetsBuilt.lamps) {
      const key = `g${Math.floor(l.x / GRID_CHUNK)},${Math.floor(l.z / GRID_CHUNK)}`;
      q.setFromAxisAngle(Y_AXIS, Math.atan2(-l.oz, l.ox));
      poles.addKey(key, new Matrix4().compose(at.set(l.x, 0.15, l.z), q, sc.set(1, 1, 1)), {});
      heads.addKey(key, new Matrix4().compose(at.set(l.x - l.ox * LAMP_ARM, 8.85, l.z - l.oz * LAMP_ARM), q, sc.set(0.55, 0.14, 1.1)), { lInfo: [0, look === "synth" ? -Math.max(1, l.far) : 0, 2.2, 0], lCol: col3(l.col), lFlare: [0, 0, 0] });
    }
    const byCell = new Map<string, { p: { piece: string; x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number; floor: number; bay: number }; col: string }[]>();
    for (const sg of streetsBuilt.signals) {
      const key = `${Math.floor(sg.x / SIGNAL_CELL)},${Math.floor(sg.z / SIGNAL_CELL)}`;
      let l = byCell.get(key);
      if (!l) byCell.set(key, (l = []));
      // (its lamps the city's, cycling: phase 7; the piece's own lamp dark under them)
      l.push({ p: { piece: "sf.signal", x: sg.x, y: 0.15, z: sg.z, rot: sg.rot, sx: 1, sy: 1, sz: 1, floor: 0, bay: 0 }, col: lanes ? "#101010" : sg.go ? "#46ff9a" : "#ff3a4a" });
      if (lanes) { const off = lanes.offset[sg.junction] || 0; signalLamps(key, sg.x, 0.15, sg.z, sg.rot, (k) => [off, sg.go ? 0 : 1, k, 4]); }
    }
    // the streets' names (phase 6, for the grid's city): at each junction within NAME_OUT of the road, a post on one
    // corner with a plate for each street (made-up names: sign-words.ts), each plate along its street, read from the
    // street crossing it; along from the signal's post on that corner. And where a cross street meets the road itself
    // (the strip's, at grade), a post at its corner with its name, read from the road.
    const namePost = (x: number, z: number, sec: RouteSection, plates: { name: string; along: [number, number] }[]) => {
      const key = `${Math.floor(x / SIGNAL_CELL)},${Math.floor(z / SIGNAL_CELL)}`;
      let l = byCell.get(key);
      if (!l) byCell.set(key, (l = []));
      l.push({ p: { piece: "sf.post", x, y: GROUND_Y, z, rot: 0, sx: 1, sy: 1, sz: 1, floor: 0, bay: 0 }, col: "#9fb4c8" });
      const ink = sec.colours.secondary;
      plates.forEach(({ name, along }, i) => {
        const m = rightOf(along), h = 0.5, w = h * 0.6 * LATIN_ASPECT * name.length + 0.35;
        // (the plate's middle at the post, its plane along its street: the lower one the cross street's)
        signs.addKey(`n${key}`, new Matrix4().compose(at.set(x, GROUND_Y + 4.55 - i * 0.62, z), q.setFromAxisAngle(Y_AXIS, Math.atan2(m[0], m[1])), sc.set(w, h, 1)),
          { sInfo: [0, 3, w, h], sCol: col3(ink, 0.9), sCol2: col3(ink), sWord: wordOf(sec.district, 3, 0, name) });
        nNames++;
      });
    };
    for (const d of gridDraw.streets) {
      if (d.road !== "crossing" || d.id < 0 || d.pts.length < 2) continue;
      const [a, b] = d.pts, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 4) continue;
      const dir: [number, number] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len], n = rightOf(dir), o = d.half + 0.8;
      namePost(a[0] + n[0] * o + dir[0] * 1.6, a[1] + n[1] * o + dir[1] * 1.6, sectionAt(r, Math.max(0, Math.min(r.length, d.s))), [{ name: streetName(r.seed, d.id, gridPlan.streets[d.id].kind), along: dir }]);
    }
    for (const J of gridDraw.junctions) {
      const named = J.arms.filter((A) => { const d = gridDraw.streets[A.street]; return d.id >= 0 && d.kind !== "alley"; });
      if (!named.length) continue;
      const P = gridPlan.streets[gridDraw.streets[named[0].street].id];
      let best = 0, bd = Infinity;
      P.pts.forEach((q, i) => { const d = (q[0] - J.x) ** 2 + (q[1] - J.z) ** 2; if (d < bd) { bd = d; best = i; } });
      const [js, jl] = P.sl[best];
      if (Math.abs(jl) > NAME_OUT || js < 0 || js > r.length) continue;
      const A = named[0];
      // (the cross street: the named arm most square to the first)
      const B = named.slice(1).reduce<typeof A | null>((b, X) => (Math.abs(X.dir[0] * A.dir[0] + X.dir[1] * A.dir[1]) < 0.5 && (!b || Math.abs(X.dir[0] * A.dir[0] + X.dir[1] * A.dir[1]) < Math.abs(b.dir[0] * A.dir[0] + b.dir[1] * A.dir[1])) ? X : b), null);
      const n = rightOf(A.dir), o = A.half + 0.8;
      const plates = [A, B].filter((X): X is typeof A => !!X).map((X) => { const d = gridDraw.streets[X.street]; return { name: streetName(r.seed, d.id, gridPlan.streets[d.id].kind), along: X.dir }; });
      namePost(A.cut[0] + n[0] * o + A.dir[0] * 3.4, A.cut[1] + n[1] * o + A.dir[1] * 3.4, sectionAt(r, js), plates);
    }
    // the street furniture along its pavements (props.ts's pieces; the grid plan's phase G3), where its buildings say
    // people are: the pavements within FURNISH_OUT of the road, each district its share (the strip the most, the
    // highway's yards and sheds next to none), clear of the junctions and the lamps; a shelter now and then, benches,
    // bins, hydrants at the kerb, phone booths, vending machines, news stands. With the signals, in their cells.
    if (blocksPlan) {
      const lampsOf = new Map<number, number[]>();
      gridDraw.lamps.forEach((l) => { const a = lampsOf.get(l.link) ?? []; a.push(l.x, l.z); lampsOf.set(l.link, a); });
      const add = (piece: string, x: number, z: number, rot: number, col: string, floor = 0) => {
        const key = `${Math.floor(x / SIGNAL_CELL)},${Math.floor(z / SIGNAL_CELL)}`;
        let l = byCell.get(key);
        if (!l) byCell.set(key, (l = []));
        l.push({ p: { piece, x, y: GROUND_Y, z, rot, sx: 1, sy: 1, sz: 1, floor, bay: 0 }, col });
        nFurnish++;
      };
      gridDraw.links.forEach((ln, li) => {
        const st = gridDraw.streets[ln.street];
        if (st.kind === "alley" || st.kind === "exit" || st.walk < 3 || ln.b - ln.a < 34) return;
        const mid = along(st, (ln.a + ln.b) / 2).p;
        const fo = frameOf(r, mid[0], mid[1], st.s);
        if (Math.abs(fo.lat) - (ln.b - ln.a) / 2 > FURNISH_OUT) return;
        const sec = sectionAt(r, Math.max(0, Math.min(r.length, fo.s)));
        const share = GRID_FURNISH[sec.district] ?? 0;
        if (!share) return;
        const rnd = stream(hashKey(sec.style, `drive:gridfurniture:${li}`));
        const c = sec.colours, lamps = lampsOf.get(li) ?? [];
        for (const side of [-1, 1]) {
          for (let u = ln.a + 14 + rnd() * 10; u < ln.b - 14; u += 9 + (rnd() * 30) / share) {
            const { p, t } = along(st, u), n = rightOf(t);
            const nx = n[0] * side, nz = n[1] * side;
            const at = (k: number): [number, number] => [p[0] + nx * (st.half + k), p[1] + nz * (st.half + k)];
            const [x, z] = at(1.3);
            let near = false;
            for (let i = 0; i < lamps.length; i += 2) if (Math.hypot(lamps[i] - x, lamps[i + 1] - z) < 3) { near = true; break; }
            if (near) continue;
            // (each piece's -x to the street)
            const face = Math.atan2(-nz, nx), uu = rnd();
            if (uu < 0.14 && st.kind === "avenue") add("sf.shelter", ...at(1.6), face, c.secondary, 60 + Math.floor(rnd() * 20));
            else if (uu < 0.3) add("sf.bench", x, z, face, c.secondary);
            else if (uu < 0.48) add("sf.bin", x, z, 0, c.primary);
            else if (uu < 0.6) add("sf.hydrant", ...at(0.5), 0, "#ff5a4a");
            else if (uu < 0.72) add("sf.phone", x, z, face, c.accent, 90 + Math.floor(rnd() * 20));
            else if (uu < 0.86) add("sf.vend", x, z, face, rnd() < 0.5 ? c.primary : c.secondary, 100 + Math.floor(rnd() * 20));
            else add("sf.news", ...at(1.5), face, c.accent, 110 + Math.floor(rnd() * 20));
          }
        }
      });
    }
    for (const [key, puts] of byCell) {
      await breathe();
      const g = buildProps({ puts, wires: [], keep: [], stats: { furniture: 0, signals: puts.length, strings: 0, pylons: 0, refinery: false } }, kitU, kitMats, "#b8b0ff");
      g.name = `grid:signals:${key}`;
      leaveOutOfWater(g);
      group.add(g);
      const [cx, cz] = key.split(",").map(Number);
      signalCells.push({ g, x: (cx + 0.5) * SIGNAL_CELL, z: (cz + 0.5) * SIGNAL_CELL });
    }
  }
  // ---- the holograms (phase 6's fifth step): a few huge words floating over the grid's plazas (the song's names, or
  // made-up ones without them) and over the strip's and downtown's avenue junctions near the road (made-up names), two
  // planes crossed, turning slowly (rings, each frame), drawn added to the night: for the aerial and down the vistas
  const holoMat = signMaterial(U, look, font, fontRows, art);
  holoMat.transparent = true; holoMat.blending = AdditiveBlending; holoMat.depthWrite = false;
  const holos: { mesh: InstancedMesh; speed: number; phase: number }[] = [];
  const holoAt = (x: number, y: number, z: number, text: string, c1: string, c2: string, seed: number) => {
    const n = [...text].length, kana = /[\u3040-\u30ff\u3400-\u9fff]/.test(text);
    if (!n) return;
    const lh = Math.max(5, Math.min(11, 64 / n)), sw = n * lh * (kana ? KANA_ASPECT : LATIN_ASPECT) + lh * 0.8, sh = lh * 1.45;
    const g = new PlaneGeometry(1, 1);
    const mesh = new InstancedMesh(g, holoMat, 2);
    const info = new Float32Array(8), ca = new Float32Array(6), cb = new Float32Array(6), wd = new Float32Array(8);
    const w = [wordRow(font, text), Math.min(WORD_MAX, n), kana ? 1 : 0, 0];
    for (let i = 0; i < 2; i++) {
      mesh.setMatrixAt(i, new Matrix4().compose(new Vector3(), new Quaternion().setFromAxisAngle(Y_AXIS, (i * Math.PI) / 2), new Vector3(sw, sh, 1)));
      info.set([seed % 900000, 9, sw, sh], i * 4); ca.set(col3(c1), i * 3); cb.set(col3(c2), i * 3); wd.set(w, i * 4);
    }
    g.setAttribute("sInfo", new InstancedBufferAttribute(info, 4)); g.setAttribute("sCol", new InstancedBufferAttribute(ca, 3));
    g.setAttribute("sCol2", new InstancedBufferAttribute(cb, 3)); g.setAttribute("sWord", new InstancedBufferAttribute(wd, 4));
    mesh.position.set(x, y, z);
    mesh.computeBoundingSphere();
    mesh.name = "hologram";
    mesh.renderOrder = 5;
    group.add(mesh);
    const hr = stream(seed + 61);
    holos.push({ mesh, speed: (hr() < 0.5 ? -1 : 1) * (0.1 + hr() * 0.12), phase: hr() * Math.PI * 2 });
  };
  if (blocksPlan) {
    let k = 0;
    for (const f of blocksPlan.fills) {
      if (f.use !== "plaza" || f.out > HOLO_OUT || k >= HOLO_MOST) continue;
      const it = f.items.find((i) => i.piece === "pl.ring" || i.piece === "pl.spire" || i.piece === "pl.cubes");
      if (!it) continue;
      const hr = stream(f.block * 7919 + 3);
      const text = opts.names ? (k % 2 === 0 ? opts.names.artist : opts.names.song).toUpperCase().slice(0, WORD_MAX) : signWord(r.seed, f.block * 31 + 7, f.sec.district, 2).text;
      holoAt(it.x, GROUND_Y + 22 + hr() * 10, it.z, text, f.sec.colours.accent, f.sec.colours.secondary, f.block * 131 + 17);
      k++;
    }
  }
  if (gridPlan && gridDraw) {
    let k = 0;
    gridDraw.junctions.forEach((J, ji) => {
      if (!J.signals || k >= HOLO_MOST || stream(ji * 977 + 5)() > 0.3) return;
      const d0 = gridDraw.streets[J.arms[0].street];
      if (d0.id < 0) return;
      const P = gridPlan.streets[d0.id];
      let best = 0, bd = Infinity;
      P.pts.forEach((q2, i) => { const d = (q2[0] - J.x) ** 2 + (q2[1] - J.z) ** 2; if (d < bd) { bd = d; best = i; } });
      const [js, jl] = P.sl[best];
      if (Math.abs(jl) > 250 || js < 0 || js > r.length) return;
      const sec = sectionAt(r, js);
      if (sec.district !== "strip" && sec.district !== "downtown") return;
      holoAt(J.x, GROUND_Y + 30 + stream(ji * 31 + 9)() * 12, J.z, signWord(r.seed, ji * 53 + 11, sec.district, 2).text, sec.colours.accent, sec.colours.primary, ji * 389 + 23);
      k++;
    });
  }
  nHolos = holos.length;
  await breathe();
  // ---- the game's boards (game-boards.ts): on a post each beside the road, over the pavement, half way between two lamps;
  // none where an exit leaves on its side, a street comes in, a deck crosses over, there is water under it, or a billboard of
  // the highway's would hide it
  let nBoards = 0;
  if (live) {
    wordRow(font, BOARD_GLYPHS);
    const rnd = stream(hashKey(r.seed, "drive:boards"));
    const clear = (s: number, side: -1 | 1) => !(side > 0 && fwPlan.exits.some((e) => s > e.s - 30 && s < e.pts[e.pts.length - 1].s + 10))
      && !fwPlan.crossings.some((c) => Math.abs(s - c.s) < 22) && !overheads.some((o) => Math.abs(s - o.s) < o.half + 2)
      && !(side < 0 && sectionAt(r, s).district === "waterfront") && !(lm?.bridge && s > lm.bridge.a - 40 && s < lm.bridge.b + 40)
      && !(inMouth && atGrade(r, s) && inMouth(s, side * BOARD.lat)) && !bills.some((b) => b.side === side && s > b.s - 5 && s < b.s + 45);
    for (const { s, side } of boardPlaces(r, clear)) {
      const sec = sectionAt(r, s), st = styleOf(sec, look), f = frameAt(r, s), foot = f.y + BOARD.up;
      building(sec, st, rnd, s, side * BOARD.lat, 0.4, 0.4, foot, { exempt: true, lit: 0, crown: false });
      // (always there, in every look: `sign` leaves some out)
      signs.add(s, placed(r, s, side * BOARD.lat, foot + BOARD.high / 2, side * -BOARD.turn, BOARD.wide, BOARD.high, 1), { sInfo: [Math.floor(rnd() * 900000), 11, BOARD.wide, BOARD.high], sCol: col3(st.hues[0], 1.2), sCol2: col3(st.hues[1]), sWord: [0, 0, 0, 0] });
      nBoards++;
    }
  }
  // the signs' font, made for their words now they are all placed (sign-font.ts)
  fillSignFont(font);
  fontRows.atlas.value = font.atlasRows;
  fontRows.table.value = font.tableRows;
  const lists = [buildings, signs, heads, pools, poles, notes, wireNotes, gates, ...(cones ? [cones] : [])].map((b) => b.meshes());
  for (const l of lists) for (const m of l) group.add(m);
  // the kit's chunks, each with its stand-ins
  let fwStats: FreewayStats | null = null;
  let spans: Span[] = [];
  if (fwOn) {
    const grid = gridPlan && gridDraw ? {
      under: gridPlan.streets.filter((st) => st.meets === "under").map((st) => st.sl[0][0]),
      // (each joined exit's street the grid's from where it is full width: streets-plan.ts's drawnStreets)
      exitStop: new Map(gridPlan.joins.map((j) => [j.exit, fwPlan.exits[j.exit].street + EXIT_FROM] as [number, number])),
      // (each joined exit's gantry sign names the grid's street it comes down to: phase 6)
      exitNames: new Map(gridPlan.joins.map((j) => [j.exit, streetName(r.seed, j.street, gridPlan.streets[j.street].kind)] as [number, string])),
    } : undefined;
    const fw = buildFreeway(r, { ...fwPlan, bridge: lm.bridge, grid }, fronts, kitU, kitMats, { synth: look === "synth" });
    group.add(fw.group);
    fwStats = fw.stats;
    spans = fw.spans;
    // (and the bridge's towers' beams over the road: the one half way up and the one at the top, its beacons over it)
    if (lm.bridge) for (const bs of [lm.bridge.a, lm.bridge.b]) {
      const y = frameAt(r, bs).y, top = lm.bridge.top;
      spans.push({ s: bs, under: y + top * 0.5 - 0.5, over: y + top * 0.5 + 3.1 }, { s: bs, under: y + top - 5, over: y + top + 6 });
    }
  }
  await breathe();
  if (shore && !off("shore")) group.add(buildShore(shore, kitU, kitMats));
  // the street furniture and the strip's strings of bulbs (props.ts), clear of the exits (a margin for their width only:
  // they stand on the pavement beside the road)
  if (props && !off("props")) {
    props.signalsAt = [];
    planStreets(r, props, (x, z, h, hx, hz) => clearance.clear(x, z, h, hx, hz, 7), (i, s) => (water ? waterFrom(water, i, s) <= 12 : false),
      inMouth ? (s, lat, way) => (atGrade(r, s) ? clearPlaces(inMouth, s, [lat], way)[0] ?? s : s) : undefined);
    // (the strip's strings of bulbs hang at 5.6 to 7 m: across the game's camera)
    if (opts.game) { props.puts = props.puts.filter((u) => u.p.piece !== "st.bulbs"); props.strings = []; }
    for (const sg of props.signalsAt) signalLamps(`${Math.floor(sg.x / SIGNAL_CELL)},${Math.floor(sg.z / SIGNAL_CELL)}`, sg.x, 0.14, sg.z, sg.rot, (k) => [sg.t, 0, k, 5]);
    const pg = buildProps(props, kitU, kitMats, "#b8b0ff");
    leaveOutOfWater(pg);
    group.add(pg);
    await breathe();
    if (places) { const pp = buildPlaces(places, kitU, kitMats); leaveOutOfWater(pp); group.add(pp); move = pp.userData.move as typeof move; move?.(0); }
  }
  // the signals' lamps (phase 7), each cell's shown with its signals
  for (const m of sigLamps.meshes()) {
    leaveOutOfWater(m);
    group.add(m);
    const [cx, cz] = m.name.slice("siglamps:".length).split(",").map(Number);
    signalCells.push({ g: m, x: (cx + 0.5) * SIGNAL_CELL, z: (cz + 0.5) * SIGNAL_CELL });
  }
  let lotStats: LotStats | null = null;
  let lotsNear: ((cam: Vector3) => void) | null = null;
  if (groundOn) {
    await breathe();
    // (the places' truck stops' gas stations among them)
    if (places) for (const pl of places.lots) lots.push({ kind: "gas", s: pl.s, w: pl.w, d: pl.d, lat: pl.lat, sec: pl.sec, seed: pl.seed });
    const plan = planLots(r, lots, palmRows, (x, z, heading) => clearance.clear(x, z, heading, 1, 1));
    // the city grid's special blocks' fills (blocks-plan.ts): their pieces and their parked trucks with the lots'
    if (blocksPlan) {
      const q = new Quaternion(), one = new Vector3(1, 1, 1);
      for (const f of blocksPlan.fills) {
        const c = f.sec.colours;
        const boxCols = [c.primary, c.secondary, c.accent, "#ff8a3d"];
        const tint = (t: Tint): string => t === "primary" ? c.primary : t === "secondary" ? c.secondary : t === "accent" ? c.accent : t === "lamp" ? "#ffd9a8" : t === "white" ? "#d8dcff" : boxCols[Number(t.slice(3))];
        for (const it of f.items) plan.puts.push({ p: { piece: it.piece, x: it.x, y: it.y, z: it.z, rot: it.rot, sx: it.sx, sy: it.sy, sz: it.sz, floor: 0, bay: 0 }, col: tint(it.tint) });
        for (const pk of f.parked) plan.parked.push({ kind: pk.kind, m: new Matrix4().compose(new Vector3(pk.x, GROUND_Y, pk.z), q.setFromAxisAngle(Y_AXIS, pk.rot), one), seed: pk.seed });
      }
    }
    await breathe();
    const built = await inBreaths(buildLots(plan, U, kitU, kitMats, off("parked") ? null : cars, outlined), breathe);
    leaveOutOfWater(built.group);
    if (!off("lots")) { group.add(built.group); lotsNear = built.near; }
    lotStats = plan.stats;
  }
  let lmStats: LandmarkStats | null = null;
  if (lmOn) {
    await breathe();
    // (their own materials: the fog a third as thick on them, so the supertall stands out of the haze from far off)
    // (the landmarks take no part in the far city's equalizer: each a shape of its own, seen from far off)
    const lmMusic: KitMusic = { ...music, eq: undefined };
    const lmMats = { pieces: kitMaterial(kitU, lmMusic, undefined, LANDMARK_HAZE), caps: kitMaterial(kitU, lmMusic, undefined, LANDMARK_HAZE) };
    const built = buildLandmarks(r, lm, kitU, lmMats, { synth: look === "synth" });
    group.add(built.group);
    lmStats = built.stats;
  }
  const standinOf = new Map(standins.meshes().map((m) => [Number(m.name.split(":").pop()), m]));
  const chunks: { near: Object3D[]; mid: Object3D[]; both: Object3D[]; standin?: Object3D; x: number; z: number; ring: number }[] = [];
  let kitPieces = 0;
  for (const [key, list] of [...kitSited].sort((a, b) => a[0] - b[0])) {
    await breathe();
    const { group: g, stats } = drawBuildings(list, kitU, kitMats, true);
    g.name = `kit:${key}`;
    group.add(g);
    kitPieces += stats.pieces;
    const f = frameAt(r, Math.max(0, Math.min(r.length, (key + 0.5) * CHUNK)));
    // (every chunk starts in the far ring: its stand-ins)
    const ring = (k: string) => g.children.filter((m) => m.userData.ring === k);
    const c = { near: ring("near"), mid: ring("far"), both: ring("both"), standin: standinOf.get(key), x: f.x, z: f.z, ring: 2 };
    for (const m of g.children) m.visible = false;
    if (c.standin) group.add(c.standin);
    chunks.push(c);
  }
  const edges = [opts.near ?? KIT_RINGS[0], opts.mid ?? KIT_RINGS[1]];
  const rings = (cam: Vector3) => {
    wm?.update(cam, U.fogDensity.value as number);
    lotsNear?.(cam);
    // (the holograms turning, each its own way and pace, by the song's time)
    for (const h of holos) h.mesh.rotation.y = h.phase + (U.tm.value as number) * h.speed;
    for (const c of signalCells) c.g.visible = Math.hypot(cam.x - c.x, cam.z - c.z) < SIGNALS_SEEN + SIGNAL_CELL / 2;
    for (const c of chunks) {
      const d = Math.hypot(cam.x - c.x, cam.z - c.z) - CHUNK / 2;
      // (the ring by distance, held KIT_HOLD past an edge on the way out)
      let ring = d < edges[0] ? 0 : d < edges[1] ? 1 : 2;
      if (ring > c.ring && d < edges[ring - 1] + KIT_HOLD) ring = c.ring;
      if (ring === c.ring) continue;
      c.ring = ring;
      // (the picture: the walls in full, then flat, then the stand-ins; the mirrors a ring coarser, the flat walls
      // near, the stand-ins past them: a mirror's picture of the city is a second one, and the full walls in it cost as
      // much as the picture's; 2026-12-18, the city grid's blocks)
      for (const m of c.near) { m.visible = ring === 0; m.layers.set(PICTURE_ONLY); }
      for (const m of c.mid) { m.visible = ring < 2; m.layers.set(ring === 0 ? MIRRORS_ONLY : PICTURE_ONLY); }
      for (const m of c.both) { m.visible = ring < 2; m.layers.set(ring === 0 ? 0 : PICTURE_ONLY); }
      if (c.standin) { c.standin.visible = ring > 0; c.standin.layers.set(ring === 1 ? MIRRORS_ONLY : 0); }
    }
  };
  await breathe();
  const traffic = new Traffic(r, U, look, cars, opts.game);
  if (water) leaveOutOfWater(traffic.group);
  group.add(traffic.group);
  // the game's roadworks (game-works-draw.ts)
  const ride = uniform(0), works = opts.game ? new WorksDraw(r, { time: U.time, beats: opts.music ? (U.tm as N).div(opts.music.beat) : U.tm, stay: U.stay, carPos: U.carPos, ride }, SURFACES_ORDER + 1) : null;
  // (and its slaloms' arrows: game-slalom-draw.ts)
  const offU = uniform(new Vector2(-9, -9)), arrows = works ? new SlalomDraw(r, { time: U.time, stay: U.stay, off: offU }, SURFACES_ORDER + 1) : null;
  const layWorks = (list: readonly Works[], slaloms: readonly Slalom[], weaves: readonly Weave[]) => { works!.load(list); arrows!.load([...slaloms, ...weaves]); if (water) for (const g of [works!.group, arrows!.group]) leaveOutOfWater(g); };
  if (works) { layWorks(opts.game!.works, opts.game!.slaloms, opts.game!.weaves); group.add(works.group, arrows!.group); }
  // (what else is over the road: the gantries, the spans (a deck 13 m along it, a skybridge, the bridge's beams), the
  // strip's strings of bulbs)
  if (fwOn) for (const gt of fwPlan.gantries) overheads.push({ s: gt.s, half: 1.5 });
  for (const sp of spans) overheads.push({ s: sp.s, half: 8 });
  for (const s of props?.strings ?? []) overheads.push({ s, half: 0.6 });

  return {
    forCamera: (camera: Camera) => {
      // the page's camera: what the water's mirror leaves out, and what only the picture draws (not what only the
      // mirrors do); the road's mirror's camera (made here, before its first picture: the reflector makes its own copy
      // then) what the water's leaves out and what only the mirrors draw
      camera.layers.enable(NOT_IN_WATER); camera.layers.enable(PICTURE_ONLY); camera.layers.disable(MIRRORS_ONLY);
      const rn = (surf as unknown as { reflectorNode?: { virtualCameras: { set: (c: Camera, v: Camera) => void } } }).reflectorNode;
      if (rn) {
        const vc = camera.clone();
        vc.layers.set(0); vc.layers.enable(NOT_IN_WATER); vc.layers.enable(MIRRORS_ONLY);
        rn.virtualCameras.set(camera, vc);
      }
      wm?.forCamera(camera);
    },
    group, U, mirror: (surf as unknown as { reflectorTarget: Object3D }).reflectorTarget, reflective: [surf, ...(wm?.meshes ?? [])], traffic, rings, move: (beats) => move?.(beats), roofs: (drops) => roofLights(r, kitSited.values(), drops), spans, overheads, grid: gridPlan, streets: gridDraw, lanes, water, landmarks: lm,
    stacks: props ? props.puts.filter((u) => u.p.piece === "ol.column").map((u) => ({ x: u.p.x, y: 44.6 * u.p.sy, z: u.p.z })) : [],
    // (a yard's longest track: its shunting engine's)
    yards: blocksPlan ? blocksPlan.fills.flatMap((f) => {
      const tr = f.items.filter((i) => i.piece === "ry.track").sort((a, b) => b.sz - a.sz)[0];
      return tr ? [{ x: tr.x, z: tr.z, rot: tr.rot, len: tr.sz }] : [];
    }) : [],
    works: !works ? null : { load: layWorks, ride: (x) => { ride.value = x; }, off: (w) => { (offU.value as Vector2).set(...(w ?? [-9, -9])); } },
    board: !live ? null : (says) => {
      live.n.value.set(says ? says.big.length : 0, says ? says.small.length : 0);
      if (!says) return;
      const L = live.glyphs.array as Vector4[];
      [says.big, says.small].forEach((line, k) => { for (let i = 0; i < BOARD.letters; i++) L[k * BOARD.letters + i].x = (font.glyphs.get(line[i] ?? " ") ?? -1) + 1; });
      live.col.value.setRGB(...says.colour); live.glow.value = says.glow;
    },
    setCover: (cover) => {
      // (its tone, two-tone's source: the luma, or a light cover's negative; the rig's rules, wall-cover.ts)
      if (!cover) { art.has.value = 0; return; }
      const n = cover.size, px = new Uint8Array(n * n);
      for (let i = 0; i < n * n; i++) px[i] = Math.max(0, Math.min(255, Math.round(cover.tone[i] * 255)));
      art.tex.image = { data: px, width: n, height: n };
      art.tex.minFilter = LinearFilter; art.tex.magFilter = LinearFilter; art.tex.generateMipmaps = false; art.tex.flipY = false;
      art.tex.needsUpdate = true;
      art.has.value = 1;
    },
    stats: { buildings: nB, boards: nBoards, signs: nS, names: nNames, kitSigns: nKitSigns, songNames: nSongNames, holograms: nHolos, font: { words: font.index.size, glyphs: font.glyphs.size, ms: Math.round(font.ms) }, lamps: r.lamps.length, notes: notes.count, meshes: group.children.length, kit: nK, kitPieces, kitStyles, freeway: fwStats, landmarks: lmStats, shore: shore?.stats ?? null, lots: lotStats, props: props?.stats ?? null, places: places?.stats ?? null, grid: streetsBuilt && gridPlan ? { ...streetsBuilt.stats, gridMs: gridPlanMs, blocks: gridPlan.blocks.length, lots: gridPlan.lots.length, filled: nFill, kit: nGridKit, open: nGridOpen, furniture: nFurnish, blocksMs, built: blocksPlan?.stats ?? null } : null, lanes: lanes ? { ...lanes.stats, ms: Math.round(lanes.ms) } : null },
  };
}

/** Boxes merged into one geometry (positions, normals and uvs; no index sharing). */
function mergeBoxes(geos: BufferGeometry[]): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uvs: number[] = [];
  for (const g of geos) {
    const ng = g.index ? g.toNonIndexed() : g;
    pos.push(...(ng.getAttribute("position").array as Float32Array));
    nor.push(...(ng.getAttribute("normal").array as Float32Array));
    uvs.push(...(ng.getAttribute("uv").array as Float32Array));
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  out.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// the traffic: cars coming the other way met on the snare, cars overtaken on the verses' downbeats; the three cars modelled
// in Blender (models.ts), each one instanced mesh, its lamps lit, and in the outlined looks its design lines drawn by its
// own shader (the creases models.ts marks: an InstancedMesh draws no LineSegments)

/** How many cars can be drawn at once (the nearest the camera when more are in sight). */
const DRIVE_POOL = 64;
/** ... and in the game, whose every car is on the music. */
const GAME_POOL = 128;
/** How far ahead the game's cars are drawn (m); how dim one is before its lights come on, and how long they take (s). */
const GAME_REACH = 650, UNLIT = 0.1, LIGHT_UP = 0.08;
/** The glow of a car's brake lights on the road behind it in the game (m): the lane it is in, seen from above. */
const BEAM_LONG = 7, BEAM_WIDE = 2.7;
/** A car that is to pull ahead beside the player, and so hold its lane till just before the beat: its brakes are off, and its
 *  lamps and the light behind it this blue where the others' are red; so much brighter as it goes. Steady, where a lane
 *  changer's blink. */
const PULL = [0.22, 0.85, 2.7] as const, PULLING = 0.9, BRAKE = [2.2, 0.1, 0.06] as const;
/** A car about to change lanes: how many can signal at once, the arrows its indicator throws on the road beside it, in the
 *  lane it is coming to (m: across and along: seen from 60 m off and 7 m up, 4 m along was a line), the amber of them, how
 *  brightly its body flashes with them, and the most it turns its nose as it goes over. */
const SIGNALS = 16, ARROWS_WIDE = 3.2, ARROWS_LONG = 11, AMBER = [2.6, 1.05, 0.08] as const, FLASH = 4.5, NOSE = 0.3;
/** The farthest a car is drawn from the camera (m); nearer where the air is thicker: past 2.3 / the fog's density it
 *  shows under half a percent of itself. (It was a window about the car, 40 m behind it to 420-520 m ahead: from the
 *  cameras looking back the cars vanished 40 m past the car, the owner on 2026-12-17: "cars going the other way disappear
 *  well before they get out of range".) */
const TRAFFIC_REACH = 1000;

/** How wide the traffic's lines are on the screen (pixels). */
const LINE_PX = 1.5;

/** The traffic's lamps (headlights, tail lights, indicators), linear: the outlined looks' held under the hero's. */
export const TRAFFIC_LAMPS = {
  plain: [[7, 6.6, 6], [5, 0.25, 0.15], [2.6, 1.0, 0.12]],
  outlined: [[2.2, 2.1, 1.9], [2.6, 0.13, 0.08], [1.4, 0.55, 0.07]],
} as const;

/** The traffic's material: each car its own options (by its `mask`) and its own `paint`, the lamps lit, and in the
 *  outlined looks its design lines in `U.secondary` (its wheels' in `U.accent`). Its geometry: trafficGeometry. */
export function trafficMaterial(U: { primary: N; secondary: N; accent: N; stay?: N }, outlined: boolean, glows = false): MeshBasicNodeMaterial {
  // (`glows`: the game's, each car's own light by its paint's fourth number: a dim shape far off, full once its brake
  // lights are on. In with the paint, as a ninth vertex buffer is one more than a card need take)
  // (under 0 for one that is to pull ahead: PULL)
  const glow = glows ? abs((attribute("paint", "vec4") as N).w) : float(1);
  const mat = new MeshBasicNodeMaterial();
  // (each car only its own options: an option's vertices (`optScale` 2^-(id+1)) shown where its bit of the car's mask
  // is set, the rest drawn to a point; `optScale` 0 for what every car has)
  const optScale = attribute("optScale", "float") as N, mask = attribute("mask", "float") as N;
  const shown = max(step(optScale, 0), step(0.5, fract(mask.mul(optScale))));
  mat.positionNode = (positionLocal as N).mul(shown);
  mat.colorNode = Fn(() => {
    const part = attribute("part", "float") as N, bary = attribute("bary", "vec3") as N, crease = attribute("crease", "vec3") as N;
    const is = (k: number) => step(abs(part.sub(k)), 0.5);
    // the distance to the nearest crease, in pixels (an edge that is no crease far away)
    const d = bary.div(fwidth(bary).add(1e-6));
    const far = float(1e4);
    const near = min(min(mix(far, d.x, crease.x), mix(far, d.y, crease.y)), mix(far, d.z, crease.z));
    const line = float(1).sub(smoothstep(LINE_PX * 0.5, LINE_PX * 0.5 + 1, near));
    const n = normalWorld as N;
    const view = normalize((cameraPosition as N).sub(positionWorld));
    const rim = float(1).sub(abs(n.dot(view)));
    // the paint its car's own, dim (the night's, lit from above and catching the light at its edges); the trim black,
    // the glass a little blue at its edges, the tyres black; the lamps' own light, the number plate's dimmer, a taxi's
    // sign warm; the seams the lines' colour (a dark gap without the outlines)
    const bodyK = is(0), shell = bodyK.add(is(2)), glassK = is(1), tyre = is(3), rimK = is(4), seamK = is(8).add(is(9));
    const dark = outlined ? vec3(0.002, 0.002, 0.004) : vec3(0.012, 0.012, 0.016);
    const paint = glows ? (attribute("paint", "vec4") as N).xyz : (attribute("paint", "vec3") as N);
    // (bright enough to tell a red car from a black one through the picture's grade, which takes the low end down; the
    // lower body darker than the top; and over it the clear coat's band where the paint reflects the horizon's glow, as a
    // car's side does at night, its colour the city's first)
    const lit = float(0.07).add(clamp(n.y, -0.5, 1).mul(0.2)).add(rim.pow(2).mul(0.22)).mul(outlined ? 1 : 1.3);
    const ry = view.negate().reflect(n).y;
    const band = exp(ry.mul(ry).mul(-30)).mul(float(0.25).add(rim.mul(0.75)));
    const coat = mix(vec3(0.5, 0.45, 0.55), U.primary, 0.5).mul(band.mul(0.05));
    let col = dark.mul(is(2).add(tyre).add(rimK).add(seamK)).add(paint.mul(lit).max(dark).add(coat).mul(bodyK))
      .add(vec3(0.004, 0.006, 0.012).add(vec3(0.02, 0.03, 0.05).mul(rim.pow(3))).mul(glassK));
    col = col.add(vec3(0.5, 0.48, 0.42).mul(is(11))).add(vec3(1.5, 1.05, 0.3).mul(is(12)));
    // (the outlined looks' under the hero's own, the review's ceiling: at 7 an oncoming car's headlights were white discs)
    const [hc, tc, ac] = outlined ? TRAFFIC_LAMPS.outlined : TRAFFIC_LAMPS.plain;
    col = col.add(vec3(...hc).mul(is(5)).mul(glow)).add((glows ? mix(vec3(...tc), vec3(...PULL), step((attribute("paint", "vec4") as N).w, 0)) : vec3(...tc)).mul(is(6)).mul(glow)).add(vec3(...ac).mul(is(10)).mul(glow));
    if (outlined) {
      // (outlined: the edges in the city's second colour, the rims' in its accent; half the hero's, 2026-12-17: at its
      // strength every car was the same wire drawing in the one colour, its paint lost in the lines' glow, and the
      // traffic as bright as the car it is not to outshine; the owner: "none of them should be as COOL as the main car")
      col = col.add(U.secondary.mul(line.mul(shell.add(glassK)).mul(0.55).add(seamK.mul(0.45)))).add(U.accent.mul(line.mul(rimK.mul(0.6).add(tyre.mul(0.2)))));
      if (glows) col = col.mul(min(glow, 1).mul(0.75).add(0.25));
    }
    // (the game's cars stay as they are when the city goes dark round them)
    if (glows && U.stay) col = col.mul(U.stay);
    return col;
  })();
  return mat;
}

/** A traffic kind's geometry for `pool` instances: creasedCar's, each vertex's option as `optScale` (2^-(id+1), 0 for
 *  none), and the instances' `paint` and `mask` to fill (the options it has: `options`). */
export function trafficGeometry(model: Object3D, pool: number): { g: BufferGeometry; options: Set<number>; paint: InstancedBufferAttribute; mask: InstancedBufferAttribute } {
  const g = creasedCar(model, 20);
  const opt = g.getAttribute("opt");
  const scale = new Float32Array(opt.count);
  for (let i = 0; i < opt.count; i++) scale[i] = opt.getX(i) > 0 ? 2 ** -(opt.getX(i) + 1) : 0;
  g.setAttribute("optScale", new Float32BufferAttribute(scale, 1));
  const paint = new InstancedBufferAttribute(new Float32Array(pool * 3), 3), mask = new InstancedBufferAttribute(new Float32Array(pool), 1);
  g.setAttribute("paint", paint);
  g.setAttribute("mask", mask);
  return { g, options: optionsIn(g), paint, mask };
}

/** The light on the road behind a car, its brakes' red or the blue of one that is to pull ahead, a flat patch lying on it: two soft beams, fading. */
function beamsOf(pool: number, U: CityUniforms): InstancedMesh {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5], 3));
  g.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("bCol", new InstancedBufferAttribute(new Float32Array(pool * 3), 3));
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  m.colorNode = Fn(() => {
    const q = uv() as N, x = abs(q.x.sub(0.5)).mul(2);
    // (uv.y 0 at the car, 1 at the light's far end)
    const two = exp(x.sub(0.42).mul(3.2).pow(2).negate()), along = q.y.oneMinus().pow(1.6).mul(smoothstep(0, 0.06, q.y));
    return (attribute("bCol", "vec3") as N).mul(two.mul(along).mul(smoothstep(1, 0.7, x)).mul(0.3)).mul(U.stay);
  })();
  const mesh = new InstancedMesh(g, m, pool);
  mesh.frustumCulled = false;
  mesh.name = "traffic-beams";
  // (over the road, under the cars)
  mesh.renderOrder = SURFACES_ORDER + 1;
  return mesh;
}
/** The arrows on the road beside a car that is about to change lanes: two chevrons, pointing the way it goes (uv.x). */
function signalsOf(U: CityUniforms): InstancedMesh {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute([-0.5, 0, 0.5, 0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, -0.5], 3));
  g.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  m.colorNode = Fn(() => {
    const q = uv() as N, y = abs(q.y.sub(0.5)).mul(2);
    const at = q.x.mul(3).add(y.mul(0.8)), k = fract(at);
    // (each chevron whole: none begun outside the patch)
    const whole = step(1, at).mul(step(at, 3));
    return vec3(...AMBER).mul(1.5).mul(U.stay).mul(smoothstep(0.3, 0.42, k).mul(smoothstep(0.95, 0.83, k)).mul(whole).mul(smoothstep(1, 0.9, y)));
  })();
  const mesh = new InstancedMesh(g, m, SIGNALS);
  mesh.frustumCulled = false;
  mesh.name = "traffic-signals";
  mesh.renderOrder = SURFACES_ORDER + 1;
  return mesh;
}
const _bx = new Vector3(), _by = new Vector3(), _bz = new Vector3(), _bm = new Matrix4();
/** That patch, its middle at `s`, lying along the road's slope: its uv.y end toward the player (smaller s). */
function beamAt(r: Route, s: number, lat: number): Matrix4 {
  const a = frameAt(r, s - BEAM_LONG / 2), b = frameAt(r, s + BEAM_LONG / 2);
  _bz.set(b.x + b.rx * lat - a.x - a.rx * lat, b.y - a.y, b.z + b.rz * lat - a.z - a.rz * lat);
  _bx.set(a.rx + b.rx, 0, a.rz + b.rz).normalize();
  _by.crossVectors(_bz, _bx).normalize();
  _bm.makeBasis(_bx.multiplyScalar(BEAM_WIDE), _by, _bz);
  _bm.setPosition((a.x + a.rx * lat + b.x + b.rx * lat) / 2, (a.y + b.y) / 2 + 0.16, (a.z + a.rz * lat + b.z + b.rz * lat) / 2);
  return _bm;
}

/** Something lying along the road's slope at `s`, `side` metres right and `up` over it, turned as a car going the road's way,
 *  `half` metres of road either way giving the slope; its nose `turn` to the right. */
function lying(r: Route, s: number, side: number, up: number, half: number, sx: number, sy: number, sz: number, turn = 0): Matrix4 {
  const a = frameAt(r, s - half), b = frameAt(r, s + half), m = frameAt(r, s);
  _bz.set(a.x + a.rx * side - b.x - b.rx * side, a.y - b.y, a.z + a.rz * side - b.z - b.rz * side).normalize();
  _bx.set(m.rx, 0, m.rz);
  _by.crossVectors(_bz, _bx).normalize();
  _bx.crossVectors(_by, _bz);
  if (turn) {
    const c = Math.cos(turn), n = Math.sin(turn), x = _bx.x, y = _bx.y, z = _bx.z;
    _bx.multiplyScalar(c).addScaledVector(_bz, n);
    _bz.set(_bz.x * c - x * n, _bz.y * c - y * n, _bz.z * c - z * n);
  }
  _bm.makeBasis(_bx.multiplyScalar(sx), _by.clone().multiplyScalar(sy), _bz.multiplyScalar(sz));
  return _bm.setPosition(m.x + m.rx * side + _by.x * up, m.y + _by.y * up, m.z + m.rz * side + _by.z * up);
}

export class Traffic {
  group = new Group();
  /** the game's cars (game-types.ts), in place of the drive's own: how many of the extras are on the road (`thick`), those
   *  gone since they were hit, and how long after it has gone by a car is still drawn (`back`, s) */
  game: { cars: readonly GameCar[]; thick: number; hit: ReadonlySet<number>; back: number } | null;
  private pool: number;
  private beams: InstancedMesh | null = null;
  private signals: InstancedMesh | null = null;
  private kinds: { mesh: InstancedMesh; lamps: ReturnType<typeof lampsOf>; n: number; paint: InstancedBufferAttribute; mask: InstancedBufferAttribute }[];
  /** each car's look by its id (chooseVariant: its kind, paint and options), from the song's seed */
  private variants = new Map<number, Variant>();
  private options: Set<number>[];
  private trails: InstancedMesh | null = null;
  private hidden = new Matrix4().makeScale(0, 0, 0);
  private f: Frame = { x: 0, z: 0, heading: 0, fx: 0, fz: 0, rx: 0, rz: 0, y: 0 };
  private lampCols: readonly (readonly [number, number, number])[];
  constructor(private r: Route, U: CityUniforms, look: Look, models: CarModels["traffic"], game?: { cars: readonly GameCar[] }) {
    this.game = game ? { ...game, thick: 0.5, hit: new Set(), back: 1 } : null;
    const POOL = (this.pool = game ? GAME_POOL : DRIVE_POOL);
    const gaps = Array.from(r.beatT.slice(1), (b, i) => b - r.beatT[i]).sort((a, b) => a - b);
    this.pulse = gaps[gaps.length >> 1] || 0.5;
    const outlined = look === "synth" || look === "lines";
    this.lampCols = outlined ? TRAFFIC_LAMPS.outlined : TRAFFIC_LAMPS.plain;
    const mat = trafficMaterial(U, outlined, !!game);
    this.options = [];
    this.kinds = TRAFFIC.map((k) => {
      const made = trafficGeometry(models[k], POOL), { g, options, mask: maskA } = made;
      const paint = game ? new InstancedBufferAttribute(new Float32Array(POOL * 4).fill(1), 4) : made.paint;
      if (game) g.setAttribute("paint", paint);
      this.options.push(options);
      const mesh = new InstancedMesh(g, mat, POOL);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.name = `traffic-${k}`;
      this.group.add(mesh);
      return { mesh, lamps: lampsOf(models[k]), n: 0, paint, mask: maskA };
    });
    if (game) this.group.add((this.beams = beamsOf(POOL, U)), (this.signals = signalsOf(U)));
    if (outlined) {
      // the lights' trails: a long exposure's streak behind each, a third as bright
      const trail = new BoxGeometry(1, 1, 1);
      trail.setAttribute("tCol", new InstancedBufferAttribute(new Float32Array(POOL * 2 * 3), 3));
      const trailMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
      // (faded within a few metres of the lens: a trail there was a slab across the picture)
      trailMat.colorNode = Fn(() => {
        const q = uv() as N;
        const near = smoothstep(4, 12, length((positionWorld as N).sub(cameraPosition)));
        const col = (attribute("tCol", "vec3") as N).mul(0.3).mul(q.y.mul(0.8).add(0.2)).mul(near);
        return game ? col.mul(U.stay) : col;
      })();
      this.trails = new InstancedMesh(trail, trailMat, POOL * 2);
      this.trails.frustumCulled = false;
      this.group.add(this.trails);
    }
    this.group.name = "traffic";
  }
  private seen: { id: number; s: number; lat: number; toward: boolean; speed: number; d: number; kind?: number; glow?: number; car?: GameCar }[] = [];
  /** the song's usual beat (s), for the indicators */
  private pulse: number;
  /** half each kind's length (m), for where its light on the road starts */
  private halves = TRAFFIC.map((k) => KIND_SIZE[k][1] / 2);
  /** Another set of the game's cars (another level). */
  load(cars: readonly GameCar[]): void {
    if (!this.game) return;
    this.game = { ...this.game, cars, hit: new Set() };
    this.variants.clear();
  }
  /** Place the cars in sight at time t: those the air has not hidden from the camera at `cam` (the car's place without
   *  one), by the fog's density `fog`; none within a few metres of the camera (the route keeps the overtakes clear of its
   *  own low and flyby shots: this is for a camera held by hand). */
  update(t: number, cam?: Vector3, fog = 0.0026): number {
    const r = this.r, carS = sAt(r, t);
    let n = 0;
    const f = this.f;
    for (const k of this.kinds) k.n = 0;
    const tcol = this.trails ? (this.trails.geometry.getAttribute("tCol") as InstancedBufferAttribute) : null;
    const reach = Math.min(this.game ? GAME_REACH : TRAFFIC_REACH, 2.3 / Math.max(fog, 1e-4));
    // (the cars on the road within the reach of the camera, the nearest first when there are more than the pool holds)
    const seen = this.seen;
    seen.length = 0;
    const consider = (id: number, s: number, lat: number, toward: boolean, speed: number) => {
      if (s < -400 || s > r.length + 300 || Math.abs(s - carS) > reach + 200) return;
      frameAt(r, s, f);
      const d = cam ? Math.hypot(f.x + f.rx * lat - cam.x, f.z + f.rz * lat - cam.z) : Math.abs(s - carS);
      if (d < reach) seen.push({ id, s, lat, toward, speed, d });
    };
    const game = this.game, pool = this.pool;
    if (game) {
      // (the game's, by the time each passes, so by how near it is: from those just gone by to the reach or the pool's end)
      const list = game.cars, speed = trafficV(vAt(r, t));
      let k = 0, hi = list.length;
      while (k < hi) { const m = (k + hi) >> 1; if (list[m].t < t - game.back) k = m + 1; else hi = m; }
      for (; k < list.length; k++) {
        const c = list[k];
        if (!onRoad(c, game.thick) || game.hit.has(c.id) || (c.out !== undefined && t < c.out)) continue;
        const s = gameCarS(r, c, t);
        if (s > carS + reach) break;
        consider(c.id, s, carLat(c, t), false, speed);
        const q = seen[seen.length - 1];
        // (its lights: out, then on within a frame or few, a touch over their full at first)
        if (q?.id === c.id) { q.kind = TRAFFIC.indexOf(c.kind); q.car = c; q.glow = t < c.lit ? UNLIT : UNLIT + (1 - UNLIT) * Math.min(1, (t - c.lit) / LIGHT_UP) + 0.8 * Math.exp(-(t - c.lit) / 0.14) * Math.min(1, (t - c.lit) / LIGHT_UP); }
      }
    } else {
      r.meetings.forEach((m, i) => consider(i, sAt(r, m.t) + m.speed * (m.t - t), m.lane, true, m.speed));
      r.overtakes.forEach((o, i) => consider(100003 + i, sAt(r, o.t) + o.speed * (t - o.t), 5.25, false, o.speed));
    }
    if (seen.length > pool) seen.sort((a, b) => a.d - b.d);
    // (the game's lane changers: signalling from their indicator's first beat until they are over)
    const blink = game ? indicatorOn(r.beatT, this.pulse, t) : false;
    let signals = 0;
    const put = (id: number, s: number, lat: number, toward: boolean, speed: number, as = -1, glow = 1, car?: GameCar) => {
      if (n >= pool) return;
      let v = this.variants.get(id);
      if (!v) this.variants.set(id, (v = chooseVariant(stream(hashKey(r.seed, `drive:car:${id}`)), this.options, as)));
      const kind = this.kinds[v.kind];
      frameAt(r, s, f);
      if (cam) {
        const dx = f.x + f.rx * lat - cam.x, dz = f.z + f.rz * lat - cam.z;
        if (dx * dx + dz * dz < 16 && Math.abs(f.y + 0.8 - cam.y) < 3) return;
      }
      const turn = toward ? Math.PI : 0;
      const slide = car?.slide, on = !!slide && blink && t >= slide.blink && t < slide.t + SLIDE, way = slide ? Math.sign(car!.lane - slide.from) : 0;
      let nose = 0;
      if (slide && t > slide.t && t < slide.t + SLIDE) nose = way * Math.min(NOSE, Math.atan2(((slid(car!, t + 0.01) - slid(car!, t - 0.01)) / 0.02) * LANE_W, speed));
      // (its body flashes amber with them: far off the arrows on the road are a line)
      if (on) kind.paint.setXYZ(kind.n, AMBER[0] * FLASH, AMBER[1] * FLASH, AMBER[2] * FLASH);
      else kind.paint.setXYZ(kind.n, v.paint[0], v.paint[1], v.paint[2]);
      if (on && this.signals && signals < SIGNALS) this.signals.setMatrixAt(signals++, lying(r, s, laneLat(car!.lane), 0.17, ARROWS_LONG / 2, way * ARROWS_WIDE, 1, ARROWS_LONG));
      kind.mask.setX(kind.n, v.mask);
      // (one that is to pull ahead: blue where the others are red, and brighter while it does)
      const pulls = !!car?.rush, push = pulls && t > car!.t ? 1 + PULLING * Math.sin(Math.PI * Math.min(1, (t - car!.t) / (car!.gone - car!.t))) : 1;
      if (game) kind.paint.setW(kind.n, pulls ? -glow * push : glow);
      if (this.beams) { const [x, y, z] = pulls ? PULL : BRAKE; (this.beams.geometry.getAttribute("bCol") as InstancedBufferAttribute).setXYZ(n, x * push, y * push, z * push); }
      if (this.beams) this.beams.setMatrixAt(n, glow > 0.5 ? beamAt(r, s - this.halves[v.kind] - BEAM_LONG / 2 + 0.6, lat - this.halves[v.kind] * Math.sin(nose)) : this.hidden);
      // (the game's cars lie on the road as the player's does: level on a ramp, a truck met them with its nose half a metre
      // off it)
      kind.mesh.setMatrixAt(kind.n++, game ? lying(r, s, lat, 0.1, this.halves[v.kind], 1, 1, 1, nose) : placed(r, s, lat, f.y + 0.1, turn, 1, 1, 1));
      if (this.trails && tcol) {
        // the lamps facing the car (an oncoming car's headlights, a car ahead's tail lights), a streak behind each as it
        // moves: an oncoming car's toward +s, a car ahead's toward -s
        const lamp = toward ? kind.lamps.head : kind.lamps.tail;
        const end = Math.abs(lamp.z), c = toward ? this.lampCols[0] : this.lampCols[1];
        const len = 3 + Math.abs(speed) * 0.22;
        const mid = toward ? s - end + len / 2 : s - end - len / 2;
        for (const k of [0, 1]) {
          // (its tail the other way from its nose as it goes over)
          const side = lat + (k ? lamp.x : -lamp.x) * Math.cos(nose) - (toward ? 0 : end * Math.sin(nose));
          this.trails.setMatrixAt(n * 2 + k, game ? lying(r, mid, side, 0.1 + lamp.y, len / 2, 0.1, 0.06, len) : placed(r, mid, side, f.y + 0.1 + lamp.y, 0, 0.1, 0.06, len));
          // (the game's a third as long a streak's light: dozens of cars at once)
          const dim = this.game ? 0.35 * Math.min(1, glow) : 1;
          const own = on && k === (way > 0 ? 1 : 0) ? AMBER : pulls ? PULL : c;
          tcol.setXYZ(n * 2 + k, own[0] * dim, own[1] * dim, own[2] * dim);
        }
      }
      n++;
    };
    // (coming the other way: beside the car at the meeting's time; overtaken: passed at the overtake's)
    for (const c of seen) put(c.id, c.s, c.lat, c.toward, c.speed, c.kind, c.glow, c.car);
    for (const k of this.kinds) {
      // (never none: a car's pipeline is built the first time it is drawn, so one hidden car of each kind is drawn from the
      // page's first frames on, and the first van to come into view is no hitch)
      if (k.n === 0) { k.mask.setX(0, 0); k.mesh.setMatrixAt(k.n++, this.hidden); }
      k.mesh.count = k.n; k.mesh.instanceMatrix.needsUpdate = true;
      k.paint.needsUpdate = true; k.mask.needsUpdate = true;
    }
    if (this.signals) { this.signals.count = Math.max(1, signals); if (!signals) this.signals.setMatrixAt(0, this.hidden); this.signals.instanceMatrix.needsUpdate = true; }
    if (this.beams) { this.beams.count = Math.max(1, n); if (!n) this.beams.setMatrixAt(0, this.hidden); this.beams.instanceMatrix.needsUpdate = true; (this.beams.geometry.getAttribute("bCol") as InstancedBufferAttribute).needsUpdate = true; }
    if (this.trails && tcol) {
      for (let k = n; k < pool; k++) { this.trails.setMatrixAt(k * 2, this.hidden); this.trails.setMatrixAt(k * 2 + 1, this.hidden); }
      this.trails.instanceMatrix.needsUpdate = true; tcol.needsUpdate = true;
    }
    return n;
  }
}
