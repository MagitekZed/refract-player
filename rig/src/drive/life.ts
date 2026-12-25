// The night drive's life (world phase 7, docs/DRIVE-WORLD-PLAN.md section 13). Here, steps 1 and 2: the traffic on the
// city grid's streets, driving life-plan.ts's lanes.
//   - Around the camera (within NEAR_R) the cars are driven one by one: keeping their lane, following the car ahead,
//     stopping at red and queuing, straight on or turning at the junctions, across the road where a cross street meets
//     it (stopped while the drive's car crosses on its downbeat). Each a few times a frame's worth of arithmetic: an
//     intelligent driver's (the IDM: speeding up to its street's limit, braking for what is ahead).
//   - New cars come only where the camera cannot see them (outside the picture, or out in the haze where the far flow
//     takes over) and leave only there, so none appears or vanishes in view. A seek (a jump in the song, a camera cut
//     far off) fills the streets around the new place at once and lets them run a few seconds.
//   - Within MODEL_R the seven traffic models with their variants (city.ts's traffic material); past it a dark box
//     with its lamps; the outlined looks' long exposure a streak behind each car's lamps.
//   - Past NEAR_R the far flow: the lamps' streaks running along every driven lane, drawn by the shader alone (each a
//     piece of lane, a car crossing it again and again), the city's streets streaming with light out to the haze.
import { BoxGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, Group, Frustum, AdditiveBlending, type Camera } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, vec3, float, fract, step, smoothstep, max, mix, length, normalize, abs, clamp, positionGeometry, cameraPosition } from "three/tsl";
import { TRAFFIC, chooseVariant, lampsOf, type CarModels, type Variant } from "./models.ts";
import { trafficGeometry, trafficMaterial, boxEdgeAt, TRAFFIC_LAMPS, type CityUniforms } from "./city.ts";
import { stream, type Route } from "./route.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";
import { laneAt, lightAt, crossingAt, STOP_AT, type LaneNet, type Seg } from "./life-plan.ts";
import type { StreetDraw } from "./streets-plan.ts";
import type { P } from "./grid-plan.ts";
import { leaveOutOfWater, PICTURE_ONLY } from "./ground.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The cars driven one by one within this of the camera (m); their lamps fading out over the last FADE of it as the
 *  far flow's fade in. */
export const NEAR_R = 380, FADE = 80;
/** Within this (m) a car is its model (each kind's MODEL_POOL nearest); past it a box with its lamps. */
const MODEL_R = 170, MODEL_POOL = 36, BOX_POOL = 900, MAX_CARS = 1000;
/** A car's length (m), the intelligent driver's: its top acceleration and its comfortable braking (m/s^2), the time
 *  it keeps behind the car ahead (s), the gap it stops at (m). */
const CAR_L = 4.6, ACC = 1.6, BRAKE = 2.4, HEADWAY = 1.1, GAP0 = 2.2;
/** Its speed through a junction (m/s): turning, and straight on where there are no signals. */
const V_TURN = 6, V_YIELD = 9;
const PX = 0.00082; // (about one pixel's angle at 1440p with the page's field of view)
const Y = 0.1;

interface Turn { p: [P, P, P, P]; len: number; s: number; to: number; lane: number }
interface Car {
  id: number; seg: number; lane: number; s: number; v: number; v0: number;
  /** the way on chosen at its segment's end (index into the segment's `next`; -1 none: it leaves there) */
  next: number;
  turn: Turn | null;
  x: number; z: number; dx: number; dz: number; d: number;
}

const bez = (q: [P, P, P, P], u: number): { p: P; d: P } => {
  const a = 1 - u;
  const p: P = [
    a * a * a * q[0][0] + 3 * a * a * u * q[1][0] + 3 * a * u * u * q[2][0] + u * u * u * q[3][0],
    a * a * a * q[0][1] + 3 * a * a * u * q[1][1] + 3 * a * u * u * q[2][1] + u * u * u * q[3][1],
  ];
  const dx = 3 * a * a * (q[1][0] - q[0][0]) + 6 * a * u * (q[2][0] - q[1][0]) + 3 * u * u * (q[3][0] - q[2][0]);
  const dz = 3 * a * a * (q[1][1] - q[0][1]) + 6 * a * u * (q[2][1] - q[1][1]) + 3 * u * u * (q[3][1] - q[2][1]);
  const l = Math.hypot(dx, dz) || 1;
  return { p, d: [dx / l, dz / l] };
};

export class StreetCars {
  group = new Group();
  private cars: Car[] = [];
  private nextId = 1;
  private lastT = NaN;
  private rnd: () => number;
  private near: number[] = []; // pieces within NEAR_R
  private nearAt = new Vector3(1e9, 0, 0);
  private target = 0;
  private frustum = new Frustum();
  private pv = new Matrix4();
  private kinds: { mesh: InstancedMesh; lamps: ReturnType<typeof lampsOf>; n: number; paint: InstancedBufferAttribute; mask: InstancedBufferAttribute }[];
  private options: Set<number>[];
  private variants = new Map<number, Variant>();
  private boxes: InstancedMesh;
  private boxPaint: InstancedBufferAttribute;
  private boxFade: InstancedBufferAttribute;
  private trails: InstancedMesh | null = null;
  private trailCol: InstancedBufferAttribute | null = null;
  private flow: InstancedMesh;
  private lists = new Map<number, Car[]>();
  private m = new Matrix4(); private q = new Quaternion(); private at = new Vector3(); private sc = new Vector3();
  private hidden = new Matrix4().makeScale(0, 0, 0);
  private outlined: boolean;
  stats = { cars: 0, models: 0, boxes: 0, flow: 0, spawned: 0, resets: 0 };

  constructor(private r: Route, private U: CityUniforms, look: string, models: CarModels["traffic"], private draw: StreetDraw, private net: LaneNet) {
    this.rnd = stream(hashKey(r.seed, "drive:gridcars"));
    const outlined = (this.outlined = look === "synth" || look === "lines");
    // ---- the models
    const mat = trafficMaterial(U, outlined);
    this.options = [];
    const models3 = new Group();
    this.kinds = TRAFFIC.map((k) => {
      const { g, options, paint, mask } = trafficGeometry(models[k], MODEL_POOL);
      this.options.push(options);
      const mesh = new InstancedMesh(g, mat, MODEL_POOL);
      mesh.frustumCulled = false; mesh.count = 0; mesh.name = `gridcars-${k}`;
      models3.add(mesh);
      return { mesh, lamps: lampsOf(models[k]), n: 0, paint, mask };
    });
    leaveOutOfWater(models3);
    this.group.add(models3);
    // ---- the boxes: a dark body, its lamps at its ends, the outlined looks' edges
    const box = new BoxGeometry(1, 1, 1);
    this.boxPaint = new InstancedBufferAttribute(new Float32Array(BOX_POOL * 3), 3);
    this.boxFade = new InstancedBufferAttribute(new Float32Array(BOX_POOL), 1);
    box.setAttribute("bPaint", this.boxPaint);
    box.setAttribute("bFade", this.boxFade);
    const bm = new MeshBasicNodeMaterial();
    const [hc, tc] = outlined ? TRAFFIC_LAMPS.outlined : TRAFFIC_LAMPS.plain;
    bm.colorNode = Fn(() => {
      const g = positionGeometry as N, fade = attribute("bFade", "float") as N, paint = attribute("bPaint", "vec3") as N;
      // (its front -z, as the models': the headlights two rectangles low on the front, the tail lights on the back)
      const lampX = step(0.16, abs(g.x)).mul(step(abs(g.x), 0.44)).mul(step(-0.2, g.y)).mul(step(g.y, 0.02));
      const head = step(g.z, -0.49).mul(lampX), tail = step(0.49, g.z).mul(lampX);
      let col = paint.mul(0.06).add(vec3(...hc).mul(head).add(vec3(...tc).mul(tail)).mul(fade));
      if (outlined) col = col.add((U.secondary as N).mul(boxEdgeAt(1.2, 0, 0, 0, 0.5, 0.5, 0.5)).mul(0.4).mul(fade));
      return col;
    })();
    this.boxes = new InstancedMesh(box, bm, BOX_POOL);
    this.boxes.frustumCulled = false; this.boxes.count = 0; this.boxes.name = "gridcars-boxes";
    this.boxes.layers.set(PICTURE_ONLY);
    this.group.add(this.boxes);
    // ---- the long exposure's streaks (the outlined looks): one behind each car's lamps facing the camera
    if (outlined) {
      const trail = new BoxGeometry(1, 1, 1);
      this.trailCol = new InstancedBufferAttribute(new Float32Array(BOX_POOL * 3), 3);
      trail.setAttribute("tCol", this.trailCol);
      const tm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
      tm.colorNode = Fn(() => {
        const g = positionGeometry as N;
        return (attribute("tCol", "vec3") as N).mul(0.3).mul(float(0.5).sub(g.z).mul(0.8).add(0.2));
      })();
      this.trails = new InstancedMesh(trail, tm, BOX_POOL);
      this.trails.frustumCulled = false; this.trails.count = 0; this.trails.name = "gridcars-trails";
      this.trails.layers.set(PICTURE_ONLY);
      this.group.add(this.trails);
    }
    // ---- the far flow: each driven lane's pieces, a streak running along each again and again (the shader's)
    this.flow = this.buildFlow(hc, tc);
    this.group.add(this.flow);
    this.group.name = "gridcars";
  }

  private buildFlow(hc: readonly number[], tc: readonly number[]): InstancedMesh {
    const { net, draw } = this;
    const rnd = stream(hashKey(this.r.seed, "drive:gridflow"));
    const A: number[] = [], I: number[] = [];
    for (const pc of net.pieces) {
      const g = net.segs[pc.seg];
      for (let lane = 0; lane < g.offs.length; lane++) {
        const len = pc.b - pc.a;
        const n = Math.floor(len * g.density * (0.6 + 0.8 * rnd()) + rnd());
        if (!n) continue;
        const a = laneAt(draw, g, lane, pc.a).p, b = laneAt(draw, g, lane, pc.b).p;
        for (let k = 0; k < n; k++) {
          A.push(a[0], a[1], b[0], b[1]);
          I.push(g.v0 * (0.8 + 0.2 * rnd()), rnd(), len, 0);
        }
      }
    }
    const count = Math.max(1, A.length / 4);
    const geo = new BoxGeometry(1, 1, 1);
    geo.setAttribute("fA", new InstancedBufferAttribute(new Float32Array(A.length ? A : [0, 0, 0, 0]), 4));
    geo.setAttribute("fI", new InstancedBufferAttribute(new Float32Array(I.length ? I : [0, 0, 1, 0]), 4));
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    const U = this.U, outlined = this.outlined;
    const fA = attribute("fA", "vec4") as N, fI = attribute("fI", "vec4") as N;
    const f = fract((U.time as N).mul(fI.x).div(fI.z).add(fI.y));
    const a2 = fA.xy, b2 = fA.zw, dir = normalize(b2.sub(a2));
    const P2 = mix(a2, b2, f);
    const cam2 = (cameraPosition as N).xz;
    const camD = length(cam2.sub(P2)).max(length((cameraPosition as N).sub(vec3(P2.x, 0.75, P2.y))));
    const show = smoothstep(NEAR_R - FADE, NEAR_R, camD);
    // (a line about a pixel and a half wide whatever the distance; its length a long exposure's, or the lamps' own)
    const w = max(float(0.3), camD.mul(PX * 1.4));
    const L = outlined ? fI.x.mul(0.22).add(3) : float(1.2);
    const g = positionGeometry as N;
    const right = vec3(dir.y.negate(), 0, dir.x), along = vec3(dir.x, 0, dir.y);
    const centre = vec3(P2.x, 0.75, P2.y).sub(along.mul(L.mul(0.5)));
    const pos = centre.add(right.mul(g.x.mul(w))).add(along.mul(g.z.mul(L))).add(vec3(0, g.y.mul(w).mul(0.6), 0));
    m.positionNode = pos.mul(step(0.001, show)).add(vec3(0, -50, 0).mul(float(1).sub(step(0.001, show))));
    m.colorNode = Fn(() => {
      const toCam = normalize(cam2.sub(P2));
      const facing = smoothstep(-0.25, 0.25, dir.dot(toCam));
      const ends = smoothstep(0, float(6).div(fI.z), f).mul(smoothstep(1, float(1).sub(float(6).div(fI.z)), f));
      // (the brighter the thinner: a line widened to keep a pixel holds the lamp's light, not more)
      const thin = clamp(float(0.45).div(w), 0.15, 1);
      return mix(vec3(...tc), vec3(...hc), facing).mul(outlined ? 0.3 : 0.5).mul(show).mul(ends).mul(thin.mul(0.6).add(0.4));
    })();
    const mesh = new InstancedMesh(geo, m, count);
    mesh.frustumCulled = false;
    mesh.name = "gridcars-flow";
    mesh.layers.set(PICTURE_ONLY);
    this.stats.flow = count;
    return mesh;
  }

  // ---- the driving

  private segOf(c: Car): Seg { return this.net.segs[c.seg]; }
  private key(seg: number, lane: number): number { return seg * 4 + lane; }

  /** The signals' clock (the page's: music.ts's signalTime, so they turn on the bars), as their lamps run by. */
  signals: (t: number) => number = (t) => t;
  /** The light at a segment's end for its cars at time t: 2 go, 1 amber, 0 stop; -1 no lights (a junction without). */
  private lightFor(g: Seg, t: number): number {
    const e = g.end;
    if (e.kind === "junction") return e.signal ? lightAt(this.net.offset[e.j], e.axis, this.signals(t)) : -1;
    if (e.kind === "cross") return crossingAt(this.net.crossings[e.crossing], t);
    return -1;
  }

  private chooseNext(c: Car): void {
    const g = this.segOf(c);
    if (!g.next.length) { c.next = -1; return; }
    const h = ((Math.sin(c.id * 91.7 + c.seg * 12.3) * 43758.5453) % 1 + 1) % 1;
    const tot = g.next.reduce((m, n) => m + n.w, 0);
    let x = h * tot;
    c.next = g.next.length - 1;
    for (let k = 0; k < g.next.length; k++) { x -= g.next[k].w; if (x <= 0) { c.next = k; break; } }
  }

  private startTurn(c: Car): void {
    const g = this.segOf(c), nx = g.next[c.next], h = this.net.segs[nx.seg];
    const lane = h.offs.length < 2 ? 0 : nx.turn > 0 ? h.offs.length - 1 : nx.turn < 0 ? 0 : Math.min(c.lane, h.offs.length - 1);
    const A = laneAt(this.draw, g, c.lane, g.len), B = laneAt(this.draw, h, lane, 0);
    const k = Math.hypot(B.p[0] - A.p[0], B.p[1] - A.p[1]) * 0.42;
    const p: [P, P, P, P] = [A.p, [A.p[0] + A.d[0] * k, A.p[1] + A.d[1] * k], [B.p[0] - B.d[0] * k, B.p[1] - B.d[1] * k], B.p];
    let len = 0, prev = p[0];
    for (let i = 1; i <= 8; i++) { const q = bez(p, i / 8).p; len += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q; }
    c.turn = { p, len: Math.max(1, len), s: c.s - g.len, to: nx.seg, lane };
  }

  /** The cars on each lane (the cars turning onto it counted at minus the rest of their turn), nearest its start first. */
  private sortLanes(): void {
    for (const l of this.lists.values()) l.length = 0;
    for (const c of this.cars) {
      const k = c.turn ? this.key(c.turn.to, c.turn.lane) : this.key(c.seg, c.lane);
      let l = this.lists.get(k);
      if (!l) this.lists.set(k, (l = []));
      l.push(c);
    }
    const sOf = (c: Car) => (c.turn ? c.turn.s - c.turn.len : c.s);
    for (const l of this.lists.values()) if (l.length > 1) l.sort((a, b) => sOf(a) - sOf(b));
  }

  private idm(v: number, v0: number, gap: number, dv: number): number {
    const sStar = GAP0 + Math.max(0, v * HEADWAY + (v * dv) / (2 * Math.sqrt(ACC * BRAKE)));
    return ACC * (1 - (v / Math.max(0.5, v0)) ** 4 - (sStar / Math.max(0.1, gap)) ** 2);
  }

  private step(t: number, dt: number): void {
    this.sortLanes();
    const sOf = (c: Car) => (c.turn ? c.turn.s - c.turn.len : c.s);
    const gone = new Set<Car>();
    for (const c of this.cars) {
      const g = this.segOf(c);
      let acc: number;
      if (c.turn) {
        const nx = g.next[c.next];
        const v0 = nx && nx.turn !== 0 ? V_TURN : Math.min(c.v0, 10);
        const l = this.lists.get(this.key(c.turn.to, c.turn.lane))!;
        const i = l.indexOf(c), ahead = l[i + 1];
        acc = ahead ? this.idm(c.v, v0, sOf(ahead) - sOf(c) - CAR_L, c.v - ahead.v) : this.idm(c.v, v0, 1e3, 0);
      } else {
        const l = this.lists.get(this.key(c.seg, c.lane))!;
        const i = l.indexOf(c), ahead = l[i + 1];
        const toEnd = g.len - c.s;
        let v0 = c.v0;
        // (slowing for the junction: to turn, or to look where there are no signals)
        if (c.next >= 0 && g.end.kind === "junction" && toEnd < 30) {
          const nx = g.next[c.next];
          v0 = Math.min(v0, nx.turn !== 0 ? V_TURN + toEnd * 0.25 : g.end.signal ? v0 : V_YIELD + toEnd * 0.15);
        }
        acc = ahead ? this.idm(c.v, v0, ahead.s - c.s - CAR_L, c.v - ahead.v) : this.idm(c.v, v0, 1e3, 0);
        if (!ahead && c.next >= 0) {
          // (the last car on the lane its way on leads to)
          const nx = g.next[c.next];
          const l2 = this.lists.get(this.key(nx.seg, Math.min(c.lane, this.net.segs[nx.seg].offs.length - 1)));
          const first = l2?.[0];
          if (first && first !== c) acc = Math.min(acc, this.idm(c.v, v0, toEnd + 12 + sOf(first) - CAR_L, c.v - first.v));
        }
        // (the stop line: red, or amber with room to stop)
        const light = this.lightFor(g, t);
        const toLine = toEnd - STOP_AT;
        if ((light === 0 || (light === 1 && toLine > (c.v * c.v) / (2 * BRAKE) + 1)) && toLine > -1) acc = Math.min(acc, this.idm(c.v, v0, toLine + GAP0 * 0.5, c.v));
      }
      acc = Math.max(-9, acc);
      const v1 = Math.max(0, c.v + acc * dt);
      const ds = Math.max(0, (c.v + v1) * 0.5 * dt);
      c.v = v1;
      if (c.turn) {
        c.turn.s += ds;
        if (c.turn.s >= c.turn.len) {
          c.s = c.turn.s - c.turn.len; c.seg = c.turn.to; c.lane = c.turn.lane; c.turn = null;
          c.v0 = this.net.segs[c.seg].v0 * (0.85 + 0.25 * (((c.id * 0.618) % 1)));
          this.chooseNext(c);
        }
      } else {
        c.s += ds;
        if (c.s >= g.len) {
          if (c.next < 0) { gone.add(c); continue; }
          this.startTurn(c);
        }
      }
    }
    if (gone.size) this.cars = this.cars.filter((c) => !gone.has(c));
  }

  private place(c: Car): void {
    if (c.turn) {
      const { p, d } = bez(c.turn.p, Math.min(1, c.turn.s / c.turn.len));
      c.x = p[0]; c.z = p[1]; c.dx = d[0]; c.dz = d[1];
    } else {
      const { p, d } = laneAt(this.draw, this.segOf(c), c.lane, Math.min(c.s, this.segOf(c).len));
      c.x = p[0]; c.z = p[1]; c.dx = d[0]; c.dz = d[1];
    }
  }

  // ---- the population around the camera

  private refreshNear(cam: Vector3): void {
    if (Math.hypot(cam.x - this.nearAt.x, cam.z - this.nearAt.z) < 30) return;
    this.nearAt.copy(cam);
    const { pieces, segs } = this.net;
    this.near.length = 0;
    let want = 0;
    const R2 = NEAR_R * NEAR_R;
    for (let i = 0; i < pieces.length; i++) {
      const p = pieces[i], dx = p.x - cam.x, dz = p.z - cam.z;
      if (dx * dx + dz * dz > R2) continue;
      this.near.push(i);
      const g = segs[p.seg];
      want += (p.b - p.a) * g.density * g.offs.length;
    }
    this.target = Math.min(MAX_CARS, Math.round(want));
  }

  /** A car on a free stretch of a near piece, where the camera cannot see it come (or anywhere, filling the streets). */
  private spawn(cam: Vector3, anywhere: boolean): boolean {
    if (!this.near.length) return false;
    const pc = this.net.pieces[this.near[Math.floor(this.rnd() * this.near.length)]];
    const g = this.net.segs[pc.seg];
    // (each piece as likely as its length and its district's traffic: the strip's busier than the highway's yards)
    if (this.rnd() > g.density * 42) return false;
    const lane = Math.floor(this.rnd() * g.offs.length);
    const s = pc.a + this.rnd() * (pc.b - pc.a);
    if (s > g.len - STOP_AT - 3) return false;
    const { p } = laneAt(this.draw, g, lane, s);
    const d = Math.hypot(p[0] - cam.x, p[1] - cam.z);
    if (d > NEAR_R) return false;
    if (!anywhere) {
      if (d < 30) return false;
      this.at.set(p[0], 1, p[1]);
      if (d < NEAR_R - FADE * 0.6 && this.frustum.containsPoint(this.at)) return false;
    }
    const l = this.lists.get(this.key(pc.seg, lane));
    if (l) for (const o of l) if (!o.turn && Math.abs(o.s - s) < 16) return false;
    const id = this.nextId++;
    const v0 = g.v0 * (0.85 + 0.25 * ((id * 0.618) % 1));
    const c: Car = { id, seg: pc.seg, lane, s, v: v0 * 0.7, v0, next: -1, turn: null, x: p[0], z: p[1], dx: 0, dz: 0, d };
    this.chooseNext(c);
    this.cars.push(c);
    if (!l) this.lists.set(this.key(pc.seg, lane), [c]); else l.push(c);
    this.stats.spawned++;
    return true;
  }

  private reset(t: number, cam: Vector3): void {
    this.cars.length = 0;
    this.lists.clear();
    this.rnd = stream(hashKey(this.r.seed, `drive:gridcars:${Math.round(t * 10)}`));
    this.nearAt.set(1e9, 0, 0);
    this.refreshNear(cam);
    for (let k = 0; k < this.target * 6 && this.cars.length < this.target; k++) this.spawn(cam, true);
    // (and a few seconds' driving, so the queues at the lights are there)
    for (let k = 0; k < 24; k++) this.step(t - 6 + k * 0.25, 0.25);
    this.stats.resets++;
  }

  /** Each frame, at time t, for the page's camera: drive the cars, keep their number around the camera, and draw. */
  update(t: number, camera: Camera, on = true): void {
    this.group.visible = on;
    if (!on) return;
    const cam = camera.position;
    camera.updateMatrixWorld();
    this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    const dt = t - this.lastT;
    const jumped = !(dt >= 0 && dt < 1.5) || Math.hypot(cam.x - this.nearAt.x, cam.z - this.nearAt.z) > 130;
    this.lastT = t;
    if (jumped) this.reset(t, cam);
    else if (dt > 0) {
      const n = Math.ceil(dt / 0.1);
      for (let k = 1; k <= n; k++) this.step(t - dt + (dt * k) / n, dt / n);
    }
    this.refreshNear(cam);
    // (the cars out past the near ring leave; new ones come out of sight, a few a frame)
    this.cars = this.cars.filter((c) => { this.place(c); c.d = Math.hypot(c.x - cam.x, c.z - cam.z); return c.d < NEAR_R + 30; });
    if (!jumped) {
      this.sortLanes();
      for (let k = 0, made = 0; k < 60 && made < 24 && this.cars.length < this.target; k++) if (this.spawn(cam, false)) made++;
    }
    this.drawCars(cam);
  }

  private drawCars(cam: Vector3): void {
    const { m, q, at, sc } = this;
    for (const k of this.kinds) k.n = 0;
    let nb = 0, nt = 0, nm = 0;
    const cars = this.cars.slice().sort((a, b) => a.d - b.d);
    const tcol = this.trailCol;
    const [hc, tc] = this.outlined ? TRAFFIC_LAMPS.outlined : TRAFFIC_LAMPS.plain;
    for (const c of cars) {
      this.place(c);
      const turn = Math.atan2(-c.dx, -c.dz);
      q.setFromAxisAngle(UP, turn);
      let v = this.variants.get(c.id);
      if (!v) this.variants.set(c.id, (v = chooseVariant(stream(hashKey(this.r.seed, `drive:gridcar:${c.id}`)), this.options)));
      const kind = this.kinds[v.kind];
      const fade = 1 - Math.max(0, Math.min(1, (c.d - (NEAR_R - FADE)) / FADE));
      let half = 2.3, lx = 0.62, ly = 0.75;
      if (c.d < MODEL_R && kind.n < MODEL_POOL) {
        kind.paint.setXYZ(kind.n, v.paint[0], v.paint[1], v.paint[2]);
        kind.mask.setX(kind.n, v.mask);
        kind.mesh.setMatrixAt(kind.n++, m.compose(at.set(c.x, Y, c.z), q, sc.set(1, 1, 1)));
        half = kind.lamps.half; lx = kind.lamps.head.x; ly = kind.lamps.head.y;
        nm++;
      } else if (nb < BOX_POOL) {
        this.boxPaint.setXYZ(nb, v.paint[0], v.paint[1], v.paint[2]);
        this.boxFade.setX(nb, fade);
        this.boxes.setMatrixAt(nb++, m.compose(at.set(c.x, Y + 0.72, c.z), q, sc.set(1.85, 1.4, 4.5)));
      }
      if (this.trails && tcol && c.v > 2 && nt < BOX_POOL) {
        // (the lamps facing the camera: coming, its headlights; going, its tail lights; the streak behind them)
        const coming = (cam.x - c.x) * c.dx + (cam.z - c.z) * c.dz > 0;
        // (in the car's own frame its front is -z: the streak from the lamp's end of it back along +z, behind where it goes)
        const L = c.v * 0.22 + 1;
        const zc = (coming ? -half : half) + L / 2;
        const col = coming ? hc : tc;
        at.set(c.x - c.dx * zc, Y + ly, c.z - c.dz * zc);
        this.trails.setMatrixAt(nt, m.compose(at, q, sc.set(lx * 2 + 0.2, 0.08, L)));
        tcol.setXYZ(nt++, col[0] * fade, col[1] * fade, col[2] * fade);
      }
    }
    for (const k of this.kinds) {
      // (never none: a pipeline is built the first time a mesh is drawn, so one hidden of each from the first frame)
      if (k.n === 0) { k.mask.setX(0, 0); k.mesh.setMatrixAt(k.n++, this.hidden); }
      k.mesh.count = k.n; k.mesh.instanceMatrix.needsUpdate = true; k.paint.needsUpdate = true; k.mask.needsUpdate = true;
    }
    if (nb === 0) this.boxes.setMatrixAt(nb++, this.hidden);
    this.boxes.count = nb; this.boxes.instanceMatrix.needsUpdate = true; this.boxPaint.needsUpdate = true; this.boxFade.needsUpdate = true;
    if (this.trails && tcol) {
      if (nt === 0) this.trails.setMatrixAt(nt++, this.hidden);
      this.trails.count = nt; this.trails.instanceMatrix.needsUpdate = true; tcol.needsUpdate = true;
    }
    this.stats.cars = this.cars.length; this.stats.models = nm; this.stats.boxes = nb;
  }
}

const UP = new Vector3(0, 1, 0);
