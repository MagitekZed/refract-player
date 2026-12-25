// The free camera (the owner, 2026-11-28: "the free camera ... should be built along with the camera menu, so that the
// user can select a camera to watch or go to free mode"; looking round while a mouse button is held, no pointer lock;
// built 2026-12-04: "lets do it"). It starts where the shot was and flies: W and S the way it looks, climbing or
// diving with it (the owner, 2026-12-04: "forward and back move in the direction you're looking including height"), A
// and D level to the sides, E up and Q down, Shift faster, a button held and dragged to look, the wheel to zoom. Its moves ease
// in and out (a camera that films well), and it is kept inside the hall: within its walls and under the house
// trusses, over the crowd's heads, off the balconies' slabs, and sliding along the stage's gear and the players (the
// solids the lasers stop on, band-solids.ts). The page writes its view into the camera preset `free` every frame, so
// everything that follows a held camera follows it.
import { Vector3 } from "three";

export type V3 = [number, number, number];

/** Where the free camera is and which way it looks: yaw about the vertical (0 looks down -z, to the stage), pitch up
 *  from level (radians), and its lens (degrees, vertical). */
export interface FreePose { pos: V3; yaw: number; pitch: number; fov: number }

/** A box it keeps out of. */
export interface Box { min: V3; max: V3 }

/** What it flies in: the box it stays inside, the lowest its eye goes where it is (over the crowd, over the stage),
 *  the boxes it keeps out of, and the solids it slides along. */
export interface FreeWorld {
  min: V3; max: V3;
  floor(x: number, z: number): number;
  boxes: Box[];
  solids?: { hit(o: Vector3, d: Vector3, tMax: number, nrm: Vector3): number } | null;
}

export const FREE = {
  /** metres a second, Shift's times, and up or down */
  speed: 4, fast: 3, rise: 2.5,
  /** how fast a move eases in and out (s, its time constant), and the look after the hand */
  ease: 0.22, lookEase: 0.06,
  /** degrees a pixel dragged (0.15 as built; doubled on the owner's word, 2026-12-04: "lets increase the look
   *  sensitivity"); the most it tilts up or down */
  turn: 0.3, pitchMax: 85,
  /** the lens's range (degrees) and how much a notch of the wheel changes it */
  fov: [20, 90] as [number, number], zoom: 0.0012,
  /** how near anything the eye comes (m) */
  radius: 0.35,
};

const toRad = Math.PI / 180;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

/** The pose of a camera at `pos` looking at `look`. */
export function poseFrom(pos: V3, look: V3, fov: number): FreePose {
  const d = [look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]], n = Math.hypot(d[0], d[1], d[2]) || 1;
  return { pos: [...pos], yaw: Math.atan2(d[0], -d[2]), pitch: Math.asin(clamp(d[1] / n, -1, 1)), fov: clamp(fov, FREE.fov[0], FREE.fov[1]) };
}

/** The point a pose looks at, `dist` metres out. */
export function lookOf(p: FreePose, dist = 10): V3 {
  const c = Math.cos(p.pitch);
  return [p.pos[0] + Math.sin(p.yaw) * c * dist, p.pos[1] + Math.sin(p.pitch) * dist, p.pos[2] - Math.cos(p.yaw) * c * dist];
}

const MOVES: Record<string, true> = { KeyW: true, KeyA: true, KeyS: true, KeyD: true, KeyQ: true, KeyE: true, ShiftLeft: true, ShiftRight: true };
/** Whether a key is one the free camera flies on. */
export const isFreeKey = (code: string): boolean => !!MOVES[code];

export class FreeFlight {
  pose: FreePose;
  /** the velocity it has now (m/s), easing toward what the keys ask */
  readonly vel: V3 = [0, 0, 0];
  private readonly keys = new Set<string>();
  /** where the hand has turned it: the pose's yaw and pitch ease after these */
  private aim: { yaw: number; pitch: number };
  private readonly o = new Vector3(); private readonly d = new Vector3(); private readonly n = new Vector3();

  constructor(pose: FreePose, private readonly world: FreeWorld) {
    this.pose = { pos: [...pose.pos], yaw: pose.yaw, pitch: clamp(pose.pitch, -FREE.pitchMax * toRad, FREE.pitchMax * toRad), fov: clamp(pose.fov, FREE.fov[0], FREE.fov[1]) };
    this.aim = { yaw: this.pose.yaw, pitch: this.pose.pitch };
    this.keep();
  }

  /** A movement key down or up: whether it is one of the free camera's. */
  key(code: string, down: boolean): boolean {
    if (!isFreeKey(code)) return false;
    if (down) this.keys.add(code); else this.keys.delete(code);
    return true;
  }
  /** Every key let go (the page lost the focus). */
  release(): void { this.keys.clear(); }

  /** A drag of (dx, dy) pixels: right turns right, down tilts down. */
  turn(dx: number, dy: number): void {
    this.aim.yaw += dx * FREE.turn * toRad;
    this.aim.pitch = clamp(this.aim.pitch - dy * FREE.turn * toRad, -FREE.pitchMax * toRad, FREE.pitchMax * toRad);
  }
  /** The wheel: down widens the lens, up narrows it. */
  zoom(deltaY: number): void { this.pose.fov = clamp(this.pose.fov * Math.exp(deltaY * FREE.zoom), FREE.fov[0], FREE.fov[1]); }

  /** Still moving or turning: a paused show keeps drawing while it is. */
  moving(): boolean {
    return this.keys.size > 0 || Math.hypot(...this.vel) > 0.01 || Math.abs(this.aim.yaw - this.pose.yaw) > 1e-4 || Math.abs(this.aim.pitch - this.pose.pitch) > 1e-4;
  }

  /** `dt` seconds on: the look eased after the hand, the velocity after the keys, the move made and kept in the hall. */
  step(dt: number): void {
    if (!(dt > 0)) return;
    const kl = 1 - Math.exp(-dt / FREE.lookEase);
    this.pose.yaw += (this.aim.yaw - this.pose.yaw) * kl;
    this.pose.pitch += (this.aim.pitch - this.pose.pitch) * kl;
    const k = this.keys, f = (k.has("ShiftLeft") || k.has("ShiftRight") ? FREE.fast : 1);
    const fwd = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0), side = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0), up = (k.has("KeyE") ? 1 : 0) - (k.has("KeyQ") ? 1 : 0);
    const sy = Math.sin(this.pose.yaw), cy = Math.cos(this.pose.yaw), sp = Math.sin(this.pose.pitch), cp = Math.cos(this.pose.pitch);
    // along the view, its tilt and all, and level to its sides (a diagonal no faster than straight on); E and Q up and
    // down on top
    let mx = fwd * sy * cp + side * cy, my = fwd * sp, mz = -fwd * cy * cp + side * sy;
    const mn = Math.hypot(mx, my, mz);
    if (mn > 1) { mx /= mn; my /= mn; mz /= mn; }
    const want: V3 = [mx * FREE.speed * f, (my * FREE.speed + up * FREE.rise) * f, mz * FREE.speed * f];
    const kv = 1 - Math.exp(-dt / FREE.ease);
    for (let i = 0; i < 3; i++) this.vel[i] += (want[i] - this.vel[i]) * kv;
    this.move(this.vel[0] * dt, this.vel[1] * dt, this.vel[2] * dt);
    this.keep();
  }

  /** The view the page holds: where it is, what it looks at, its lens. */
  view(): { pos: V3; look: V3; fov: number } { return { pos: [...this.pose.pos], look: lookOf(this.pose), fov: this.pose.fov }; }

  /** A move, slid along whatever solid it meets: an axis at a time, each step looking straight ahead along its axis
   *  for a surface within the radius (a glancing move along a face would find it too late), stopped the radius off it
   *  and its velocity on that axis gone; the others go on, so the camera slides along. */
  private move(dx: number, dy: number, dz: number): void {
    const s = this.world.solids, p = this.pose.pos, step = [dx, dy, dz];
    for (let i = 0; i < 3; i++) {
      let m = step[i];
      if (Math.abs(m) < 1e-9) continue;
      if (s) {
        this.o.set(p[0], p[1], p[2]); this.d.set(i === 0 ? Math.sign(m) : 0, i === 1 ? Math.sign(m) : 0, i === 2 ? Math.sign(m) : 0);
        const t = s.hit(this.o, this.d, Math.abs(m) + FREE.radius, this.n);
        if (Number.isFinite(t) && t < Math.abs(m) + FREE.radius) { m = Math.sign(m) * Math.max(0, t - FREE.radius); this.vel[i] = 0; }
      }
      p[i] += m;
    }
  }

  /** Inside the hall, over the floor where it is, out of the boxes. */
  private keep(): void {
    const p = this.pose.pos, w = this.world, r = FREE.radius;
    for (let i = 0; i < 3; i++) p[i] = clamp(p[i], w.min[i] + r, w.max[i] - r);
    p[1] = Math.max(p[1], w.floor(p[0], p[2]));
    for (const b of w.boxes) {
      if (p[0] <= b.min[0] - r || p[0] >= b.max[0] + r || p[1] <= b.min[1] - r || p[1] >= b.max[1] + r || p[2] <= b.min[2] - r || p[2] >= b.max[2] + r) continue;
      // out by the nearest face
      let best = Infinity, axis = 0, to = 0;
      for (let i = 0; i < 3; i++) {
        const lo = p[i] - (b.min[i] - r), hi = b.max[i] + r - p[i];
        if (lo < best) { best = lo; axis = i; to = b.min[i] - r; }
        if (hi < best) { best = hi; axis = i; to = b.max[i] + r; }
      }
      p[axis] = to;
      if ((axis === 1 && to < p[1]) || this.vel[axis] * (to - p[axis]) < 0) this.vel[axis] = 0;
    }
  }
}

/** The house's hall as the free camera flies in it: its walls, under the house trusses (`ceiling`, over the floor), the
 *  eye over the crowd's heads in the house (`overCrowd` over the floor: the crowd camera's own eye is at 2.05) and a
 *  little over the stage's floor, and the balconies' slabs and fronts (a club), from the hall's and the crowd's pieces
 *  of the scene. */
export function houseWorld(o: {
  hall: { halfWidth: number; from: number; to: number; height: number };
  floorY: number; apronZ: number;
  /** where the crowd's floor begins (z): over it the eye keeps over the heads; before it, the stage and the pit */
  crowdFrom: number;
  balcony: { y: number; side: number; back: number; slab: number; front: number; thick: number; from: number } | null;
  solids?: FreeWorld["solids"];
}): FreeWorld {
  const { hall, floorY, apronZ, crowdFrom, balcony: bal } = o;
  const boxes: Box[] = [];
  if (bal) {
    const hw = hall.halfWidth, z0 = apronZ + bal.from, back = hall.to - bal.back;
    for (const s of [-1, 1]) {
      const inner = hw - bal.side;
      // a side's slab, and its front with the rail on it
      boxes.push({ min: [s < 0 ? -hw : inner, floorY + bal.y - bal.slab, z0], max: [s < 0 ? -inner : hw, floorY + bal.y, hall.to] });
      boxes.push({ min: [s < 0 ? -inner : inner - bal.thick, floorY + bal.y, z0], max: [s < 0 ? -inner + bal.thick : inner, floorY + bal.y + bal.front, back] });
    }
    // the back's slab and front
    boxes.push({ min: [-hw, floorY + bal.y - bal.slab, back], max: [hw, floorY + bal.y, hall.to] });
    boxes.push({ min: [-hw + bal.side, floorY + bal.y, back - bal.thick], max: [hw - bal.side, floorY + bal.y + bal.front, back] });
  }
  return {
    min: [-hall.halfWidth, floorY + 0.4, hall.from], max: [hall.halfWidth, floorY + HALL_CEILING, hall.to],
    floor: (_x, z) => floorY + (z >= crowdFrom ? OVER_CROWD : 0.6),
    boxes, solids: o.solids ?? null,
  };
}
/** Under the house trusses (14 m and up over the floor; the aerial camera's eye is at 12.6), and the eye over the
 *  crowd's heads. */
export const HALL_CEILING = 13, OVER_CROWD = 1.9;
