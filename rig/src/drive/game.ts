// The night drive's game, the run (docs/DRIVE-GAME-PLAN.md): the player's steering, what they hit, what they dodged,
// and the autopilot's hands on the same wheel. Plain state in the song's time, with nothing drawn, no page and no sound:
// the page (main.ts) hands it the presses, steps it once a drawn frame and reads where the car is.
//
// Everything that happens is worked out at its own moment in the song and never at the frame's: a press at the time it was
// made, the crashes on a clock of their own (JUDGE) between the frames. So the same presses give the same run however
// fast the page draws, and a slow frame neither hides a crash nor makes one.
import type { Route } from "./route.ts";
import { FORGIVE, HERO_SIZE, KIND_SIZE, LANES, LANE_CHANGE, LANE_W, START_LANE, laneLat, onRoad, type GameCar, type GamePlan, type Move, type Shuts } from "./game-types.ts";
import { besideLane, inWorks, type Works } from "./game-works.ts";

/** The shortest and the longest one lane's change may be set to (s): the page's dial. */
export const CHANGE_MIN = 0.12, CHANGE_MAX = 0.35;
/** A turn back during a change takes no less than this share of a whole one: from any nearer the car would snap. */
export const TURN_LEAST = 0.6;
/** How far past an edge lane's middle the car may swing (m): its side stays within the road's shoulder. */
export const SWING = 0.4;
/** How long the car's past places are kept (s): the longest step (SEEK) and the look back for a dodge (RECENT), and more. */
const KEEP = 2;

/** After a crash (and at a run's start) nothing can hit the player for this long (s). */
export const SAFE = 1.5;
/** A jump forward of more than this (s) is a seek: the run starts afresh from there. */
export const SEEK = 0.5;
/** A clock that slips back by no more than this (s) is no seek: the page's own clock runs until the sound does, and the
 *  sound may start a little behind it. The run waits for the song to come past again. */
export const SLIP = 0.25;
/** The crashes are looked for every JUDGE seconds of the song, and as the player reaches each car. */
export const JUDGE = 0.005;
/** A car is dodged if the player was in its way within this long (s) before they reached it. */
export const RECENT = 0.6;
/** A car passed no farther off sideways than this (m, middle to middle) is passed right beside: in the next lane, or a little
 *  more with the player still on the way over. */
export const BESIDE = 1.25 * LANE_W;
/** Where the solver found no way on, it is asked again this long (s) after the spot, if nothing was hit there. */
const AGAIN = 0.25;

/** The car's place across the road: `lat` right of the road's middle (m), `v` its speed across (m/s, right is positive),
 *  `lane` the lane it is in or on its way to. */
export interface Place { lat: number; v: number; lane: number }

/** One movement: from `x0` at the speed `v0`, at the time `t0`, to rest at `x1` (a lane's middle) `len` seconds later. */
interface Movement { t0: number; len: number; x0: number; v0: number; x1: number; lane: number }

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** A movement's place `u` of the way through its time (0..1): a cubic Hermite, at rest at its end. */
const placeIn = (m: Movement, u: number): number => m.x1 + (m.x0 - m.x1) * (1 + u * u * (2 * u - 3)) + m.len * m.v0 * u * (1 - u) * (1 - u);
/** ... and its speed there (m/s). */
const speedIn = (m: Movement, u: number): number => (m.len > 0 ? (6 * (m.x0 - m.x1) * u * (u - 1)) / m.len + m.v0 * (1 - u) * (1 - 3 * u) : 0);

/** Where a movement turns: the place farthest from where it began before it settles (its end, if it runs straight in).
 *  The speed is (u - 1) times a straight line, so there is one turn at the most. */
function turnOf(m: Movement): number {
  const a = m.len * m.v0, u = a / (6 * (m.x0 - m.x1) + 3 * a);
  return u > 0 && u < 1 ? placeIn(m, u) : m.x1;
}

/** The wheel: one press, one lane, at once. The car's place is a curve in time, so it can be asked for at any moment,
 *  past ones too: a crash is judged between two frames, after the presses that fell between them. */
export class Steering {
  /** the last few movements, the oldest first; there is always one */
  private moves: Movement[] = [];
  private length = LANE_CHANGE;

  constructor(lane = START_LANE, t = 0, change = LANE_CHANGE) {
    this.change = change;
    this.reset(t, lane);
  }

  /** How long one lane's change takes (s), for the presses from now on. */
  get change(): number { return this.length; }
  set change(s: number) { if (Number.isFinite(s)) this.length = clamp(s, CHANGE_MIN, CHANGE_MAX); }

  /** The lane the car is in or on its way to, after the last press. */
  get lane(): number { return this.moves[this.moves.length - 1].lane; }

  /** At rest in a lane from `t` on, and all that came before forgotten. */
  reset(t: number, lane: number): void {
    const x = laneLat(lane);
    this.moves = [{ t0: t, len: 0, x0: x, v0: 0, x1: x, lane }];
  }

  /** One lane to the left (-1) or the right (1), from the time `t` on, also in the middle of a change. False at the
   *  road's edge, where a press does nothing. */
  press(t: number, dir: -1 | 1): boolean {
    const last = this.moves[this.moves.length - 1], lane = last.lane + dir;
    if (lane < 0 || lane >= LANES) return false;
    // (the presses come in order: one stamped before the last takes effect with it)
    const t0 = Math.max(t, last.t0), { lat: x0, v: v0 } = this.at(t0), x1 = laneLat(lane);
    // a whole lane takes the change's length; two, 1.4 times it (their root: farther is faster, and never twice as long);
    // a turn back only what is left of the way, down to TURN_LEAST
    const way = Math.abs(x1 - x0) / LANE_W;
    const m: Movement = { t0, len: this.length * (way > 1 ? Math.sqrt(way) : Math.max(TURN_LEAST, way)), x0, v0, x1, lane };
    // turned round at full speed beside the road's edge the car would swing out over it: it turns harder there
    const edge = laneLat(LANES - 1) + SWING;
    while (Math.abs(turnOf(m)) > edge && m.len > 0.02) m.len *= 0.9;
    this.moves.push(m);
    while (this.moves.length > 1 && this.moves[1].t0 < t0 - KEEP) this.moves.shift();
    return true;
  }

  /** The presses after the time `t` taken back, as they were made (told together with what happened before them, they came
   *  first). */
  undo(t: number): { t: number; dir: -1 | 1 }[] {
    const out: { t: number; dir: -1 | 1 }[] = [];
    while (this.moves.length > 1 && this.moves[this.moves.length - 1].t0 > t) { const m = this.moves.pop()!; out.unshift({ t: m.t0, dir: m.lane < this.lane ? -1 : 1 }); }
    return out;
  }
  /** Pushed over into a lane at the time `t`, from wherever it is: roadworks give way to nobody. At once, and no slower than
   *  one lane's change. */
  push(t: number, lane: number): void {
    const { lat: x0 } = this.at(t);
    this.moves.push({ t0: t, len: Math.min(this.length, LANE_CHANGE), x0, v0: 0, x1: laneLat(lane), lane });
    while (this.moves.length > 1 && this.moves[1].t0 < t - KEEP) this.moves.shift();
  }

  /** Where the car is at `t`. */
  at(t: number): Place {
    let i = this.moves.length - 1;
    while (i > 0 && this.moves[i].t0 > t) i--;
    const m = this.moves[i], u = m.len > 0 ? clamp((t - m.t0) / m.len, 0, 1) : 1;
    return u >= 1 ? { lat: m.x1, v: 0, lane: m.lane } : { lat: placeIn(m, u), v: speedIn(m, u), lane: m.lane };
  }
}

/** How far apart sideways (m, middle to middle) the player and a car of this kind just miss each other. */
export const missAt = (c: GameCar): number => (HERO_SIZE[0] + KIND_SIZE[c.kind][0]) / 2 - FORGIVE;
/** Whether the player at `lat` is in a car's way. */
export const inWay = (c: GameCar, lat: number): boolean => Math.abs(lat - laneLat(c.lane)) < missAt(c);

/** The solver (game-plan.ts's `solve`): the presses that drive through these cars from the time `from` in the lane `lane`,
 *  keeping to the plan's own `way` where nothing else decides; `stuck` is where it found no way on (null: it reached
 *  the end). */
export type Solver = (r: Route, cars: Shuts[], o: { from: number; lane: number; end: number; way: GamePlan["way"]; along?: readonly (readonly [from: number, till: number])[] }) => { moves: Move[]; stuck: number | null };

/** A crash: when, and into which car, or into which roadworks. */
export type Crash = { t: number; car: GameCar; works?: undefined } | { t: number; works: Works; car?: undefined };
/** A row of cars, those met on one hit (the plan's dodges and blocks; no extra, nor a car that only holds a gap), told as the
 *  player reaches it, on the hit itself. */
export interface Row {
  t: number;
  /** the player got by it: in none of its cars, and hit by nothing since the row before */
  got: boolean;
  /** how long they had been out of the way of the last of its cars they were in the way of (s, up to RECENT); null for none:
   *  they had nothing to do here */
  clear: number | null;
  /** the lane they were in as they reached it, or the nearest to where they were */
  lane: number;
}
/** A car passed right beside, told as the player reaches it: on which side of them, whether they had to dodge anything or not. */
export interface Pass { t: number; car: GameCar; side: -1 | 1 }
/** What happened since the last step. `beside`: how long the player drove in the lane beside roadworks (in JUDGEs, whole ones:
 *  no sum of small times). `fresh`: the run began, or began again after a seek. */
export interface Happened { crashes: Crash[]; rows: Row[]; passes: Pass[]; beside: number; fresh: boolean }

export interface RunState extends Place {
  /** the autopilot is driving; `tookOver`: when the player took the wheel from it (null: they did not) */
  auto: boolean; tookOver: number | null;
  crashes: number;
  /** the rows of cars the player got by, and those since the last crash */
  rows: number; streak: number;
  /** nothing can hit the player before this (s) */
  safeUntil: number;
  /** the last crash's time (s), null before the first */
  lastCrash: number | null;
  /** the ids of the cars that were hit, which are gone from the road: one set for the run's whole life, emptied by a seek */
  hit: ReadonlySet<number>;
}

export interface RunOptions {
  /** what the autopilot asks for its way: without one it cannot be switched on */
  solve?: Solver;
  /** the autopilot drives from the start (false) */
  auto?: boolean;
  /** the traffic's thickness, 0..1 (1: every car planned), and one lane's change (s) */
  thick?: number; change?: number;
}

export class Run {
  readonly route: Route;
  readonly plan: GamePlan;
  readonly steering: Steering;
  private readonly solve: Solver | undefined;
  private thickness: number;

  /** the song time stepped to (null: not begun), the next moment to judge (in JUDGEs), the next car to arrive */
  private now: number | null = null;
  /** begun since the last step, which has yet to say so (a press or the autopilot's switch may begin it too) */
  private begun = false;
  private tick = 0;
  private next = 0;
  /** the cars beside the player now */
  private beside: GameCar[] = [];
  /** the row being reached: how long the player had been clear of it (`Row.clear`), or in it (`through`); null between two */
  private row: { t: number; clear: number; through: boolean; lane: number } | null = null;
  /** hit by something since the last row */
  private spoilt = false;

  private driving = false;
  private tookOver: number | null = null;
  /** the autopilot's presses still to come, the lane it holds, whether it must ask again, and when it asks again anyway */
  private presses: Move[] = [];
  private held = START_LANE;
  private stale = false;
  private again = Infinity;

  private crashes = 0;
  private rows = 0;
  private streak = 0;
  private safeUntil = 0;
  private lastCrash: number | null = null;
  private readonly hit = new Set<number>();
  /** in roadworks since a moment nothing could hit them: they are being pushed out, and it stays no crash till they are */
  private through = false;
  /** pushed out of roadworks they had not pressed to leave: when, and which way. Their own press for that, just too late, is the
   *  same move and not one more. */
  private shoved: { t: number; dir: -1 | 1 } | null = null;

  constructor(route: Route, plan: GamePlan, o: RunOptions = {}) {
    this.route = route;
    this.plan = plan;
    this.solve = o.solve;
    this.thickness = clamp(o.thick ?? 1, 0, 1);
    this.steering = new Steering(START_LANE, 0, o.change);
    if (o.auto) { this.needSolver(); this.driving = true; }
  }

  /** How thick the traffic is (0..1): the cars planned as thicker than this are not on the road, and hit nobody. Turned
   *  up, it may bring one out right on top of the player: nothing hits them for the first moments then, as after a seek. */
  get thick(): number { return this.thickness; }
  set thick(x: number) {
    if (!Number.isFinite(x) || clamp(x, 0, 1) === this.thickness) return;
    if (x > this.thickness) this.grace();
    this.thickness = clamp(x, 0, 1);
    this.stale = true;
  }

  /** How long one lane's change takes (s), for the presses from now on. */
  get change(): number { return this.steering.change; }
  set change(s: number) {
    const was = this.steering.change;
    this.steering.change = s;
    if (this.steering.change !== was) this.stale = true;
  }

  /** The player's press at the song's time `t`, one lane left (-1) or right (1). The first one takes the wheel from the
   *  autopilot. False where it did nothing: at the road's edge. */
  steer(t: number, dir: -1 | 1): boolean {
    if (this.now === null || this.jumped(t)) this.begin(t);
    if (this.driving) { this.letGo(t); this.tookOver = t; }
    const s = this.shoved;
    this.shoved = null;
    if (s && dir === s.dir && t >= s.t && t < s.t + LANE_CHANGE) return true;
    return this.steering.press(t, dir);
  }

  /** The autopilot on or off, from the song's time `t`. Handed the wheel in the middle of a change it may have no way
   *  left, so nothing hits it for the first moments. */
  auto(on: boolean, t: number): void {
    if (on === this.driving) return;
    if (!on) { this.letGo(t); return; }
    this.needSolver();
    this.driving = true;
    this.tookOver = null;
    if (this.now === null || this.jumped(t)) { this.begin(t); return; }
    if (this.steering.at(t).v !== 0) this.grace();
    this.ask(Math.max(t, this.now));
  }

  /** On to the song's time `t`: what happened since the last step. */
  step(t: number): Happened {
    if (this.now === null || this.jumped(t)) this.begin(t);
    const out: Happened = { crashes: [], rows: [], passes: [], beside: 0, fresh: this.begun };
    this.begun = false;
    if (t <= this.now!) return out;
    // (the lane is not the one the autopilot left it in: someone else pressed)
    if (this.driving && (this.stale || this.steering.lane !== this.held)) this.ask(this.now!);
    // everything between the two frames in its own order: the autopilot's presses, the cars reached and the judge's clock
    const cars = this.plan.cars;
    for (;;) {
      const press = this.presses.length ? this.presses[0].t : Infinity;
      const meets = this.next < cars.length ? cars[this.next].t : Infinity;
      const at = Math.min(press, meets, this.tick * JUDGE);
      if (at > t) break;
      if (press === at) { this.pressNext(); continue; }
      if (meets === at) this.meet(cars[this.next++], out); else this.tick++;
      this.judge(at, out);
      // (the last of the cars met on this hit)
      if (this.row && !(this.next < cars.length && cars[this.next].t === this.row.t)) this.settle(out);
      if (this.driving && at >= this.again) this.ask(at);
    }
    this.now = t;
    return out;
  }

  /** The run as it stands, and where the car is at `t`. */
  state(t: number): RunState {
    return {
      ...this.steering.at(t), auto: this.driving, tookOver: this.tookOver, crashes: this.crashes, rows: this.rows, streak: this.streak,
      safeUntil: this.safeUntil, lastCrash: this.lastCrash, hit: this.hit,
    };
  }

  /** A seek to `t`, however near: the run afresh from there. */
  seek(t: number): void { this.begin(t); }

  /** The song went on to `t` with nothing drawn since the last step (a stutter): on from there with the counts and the lane
   *  as they are. The cars that came by unseen neither hit nor count, and nothing hits for the first moments. */
  skip(t: number): void {
    if (this.now === null || t <= this.now) return;
    if (this.driving) this.presses = [];
    this.now = t;
    this.tick = Math.floor(t / JUDGE) + 1;
    this.next = this.after(t);
    this.beside = [];
    this.row = null;
    this.grace();
    this.stale = true;
  }

  /** The first car the player reaches after `t`. */
  private after(t: number): number {
    const { cars } = this.plan;
    let lo = 0, hi = cars.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cars[m].t <= t) lo = m + 1; else hi = m; }
    return lo;
  }

  /** Nothing hits the player for the next SAFE seconds. */
  private grace(): void { if (this.now !== null) this.safeUntil = Math.max(this.safeUntil, this.now + SAFE); }

  private needSolver(): void { if (!this.solve) throw new Error("the autopilot needs a solver (RunOptions.solve)"); }

  private jumped(t: number): boolean { return this.now !== null && (t > this.now + SEEK || t < this.now - SLIP); }

  /** Afresh from `t`: nothing counted, no car hit, in the lane the planned way has there, and safe for the first moments
   *  (a seek may land inside a car). Who drives stays as it was. */
  private begin(t: number): void {
    const { way } = this.plan;
    this.now = t;
    this.begun = true;
    this.tick = Math.floor(t / JUDGE) + 1;
    this.next = this.after(t);
    this.beside = [];
    this.row = null;
    this.spoilt = false;
    this.crashes = this.rows = this.streak = 0;
    this.through = false;
    this.shoved = null;
    this.safeUntil = t + SAFE;
    this.lastCrash = null;
    this.tookOver = null;
    this.hit.clear();
    let lane = way.length ? way[0].lane : START_LANE;
    for (const w of way) { if (w.t > t) break; lane = w.lane; }
    this.steering.reset(t, lane);
    this.presses = [];
    if (this.driving) this.ask(t);
  }

  /** The player has reached a car: whether it is right beside them; and if it is one of a row's, how long they had been out of
   *  its way. Their own track is walked back from there, and the moment they left found between two of its steps. */
  private meet(car: GameCar, out: Happened): void {
    this.beside.push(car);
    if (!onRoad(car, this.thickness)) return;
    const { lat } = this.steering.at(car.t), off = laneLat(car.lane) - lat;
    if (!inWay(car, lat) && Math.abs(off) < BESIDE) out.passes.push({ t: car.t, car, side: off < 0 ? -1 : 1 });
    if (car.role === "extra" || car.holds) return;
    let clear = Infinity;
    const inIt = (back: number): boolean => inWay(car, this.steering.at(car.t - back).lat);
    for (let back = 0; back <= RECENT; back += JUDGE) {
      if (!inIt(back)) continue;
      let lo = Math.max(0, back - JUDGE), hi = back;
      for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (inIt(m)) hi = m; else lo = m; }
      clear = hi;
      break;
    }
    this.row ??= { t: car.t, clear: Infinity, through: false, lane: Math.max(0, Math.min(LANES - 1, Math.round((lat - laneLat(0)) / LANE_W))) };
    this.row.clear = Math.min(this.row.clear, clear);
    if (inIt(0)) this.row.through = true;
  }

  /** All of a row's cars are met, and any crash into them found. */
  private settle(out: Happened): void {
    const { t, clear, through, lane } = this.row!, got = !through && !this.spoilt;
    if (got) { this.rows++; this.streak++; }
    out.rows.push({ t, got, clear: clear <= RECENT ? clear : null, lane });
    this.row = null;
    this.spoilt = false;
  }

  /** The roadworks the player is at at the moment `t`, if any. */
  worksAt(t: number): Works | null { return this.plan.works.find((w) => w.t <= t && t <= w.gone) ?? null; }
  /** Whether they are driving beside them, as it counts: in the open lane next to them, and not blinking after a crash. */
  riding(t: number): boolean {
    const w = this.worksAt(t), { lat } = this.steering.at(t);
    return !!w && t >= this.safeUntil && !inWorks(w, lat) && Math.abs(lat - laneLat(besideLane(w))) < LANE_W * 0.4;
  }
  /** Roadworks at the moment `at`: driven into, they stay where they are and the player is pushed back out into the open lane,
   *  also one nothing can hit just then (who does not see that as a crash). */
  private judgeWorks(w: Works, at: number, out: Happened): void {
    if (this.riding(at)) out.beside++;
    if (!inWorks(w, this.steering.at(at).lat)) { this.through = false; return; }
    if (at < this.safeUntil) this.through = true;
    // (as the lane was then: a press later in this same frame has been told already, and is made again after the push)
    const later = this.steering.undo(at), into = this.steering.lane === w.lane;
    if (!this.through) {
      this.crashed(at);
      out.crashes.push({ t: at, works: w });
    }
    if (!this.through || into) {
      this.steering.push(at, besideLane(w));
      this.shoved = into && !this.driving ? { t: at, dir: w.lane === 0 ? 1 : -1 } : null;
    }
    for (const p of later) this.steer(p.t, p.dir);
    if (this.driving && (!this.through || into)) this.ask(at);
  }
  /** Hit by something. */
  private crashed(at: number): void {
    this.crashes++;
    this.streak = 0;
    this.spoilt = true;
    this.lastCrash = at;
    this.safeUntil = at + SAFE;
  }

  /** The cars beside the player at the moment `at`: hit, gone by, or still there. */
  private judge(at: number, out: Happened): void {
    const works = this.worksAt(at);
    if (works) this.judgeWorks(works, at, out);
    if (!this.beside.length) return;
    const { lat } = this.steering.at(at);
    let crashed = false;
    this.beside = this.beside.filter((car) => {
      if (at > car.gone) return false;
      if (!onRoad(car, this.thickness) || !inWay(car, lat)) return true;
      // (one driven through while safe is done with: it does not turn solid round the player as the time runs out)
      if (at < this.safeUntil) return false;
      this.hit.add(car.id);
      this.crashed(at);
      out.crashes.push({ t: at, car });
      crashed = true;
      return false;
    });
    if (crashed && this.driving) this.ask(at);
  }

  /** The autopilot's way from `t` on, round every car that can still hit it. The solver reckons with changes of
   *  LANE_CHANGE, to within a step of 0.02 s: where the dial makes them longer or shorter, each press comes earlier or
   *  later by half the difference, so the car is halfway over, out of one lane and into the other, when the solver has
   *  it there. (Earlier by the whole difference, it ran into the backs of cars still leaving the lane it went to:
   *  the library's 70 songs on Normal, 2026-12-23, changes of 0.35 s, 519 crashes, and none by half.) The solver's
   *  first moment is moved by as much, either way, so a press can be made at once. (With a shorter change it began at `t`,
   *  its first press 0.03 s after: asked again at every frame, as a slider is dragged, it put each press off for ever.) */
  /** The slaloms' and the weaves' lines, which the autopilot drives too: from a little before the first row to the last. */
  private get lines(): (readonly [number, number])[] { return [...this.plan.slaloms, ...this.plan.weaves].map((x) => [x.ts[0] - 0.3, x.ts[x.ts.length - 1] + 0.1] as const); }
  private ask(t: number): void {
    const early = (this.steering.change - LANE_CHANGE) / 2, from = Math.max(t, this.safeUntil);
    const cars: Shuts[] = [...this.beside, ...this.plan.cars.slice(this.next)].filter((c) => c.gone > from && onRoad(c, this.thickness));
    // (roadworks from now on and not from when it can be hit again: they push it out till then too)
    cars.push(...this.plan.works.filter((w) => w.gone > t));
    const { moves, stuck } = this.solve!(this.route, cars, { from: t + early, lane: this.steering.lane, end: this.plan.end, way: this.plan.way, along: this.lines });
    this.presses = moves.map((m) => ({ t: Math.max(t, m.t - early), to: m.to }));
    this.held = this.steering.lane;
    this.stale = false;
    this.again = stuck === null ? Infinity : Math.max(stuck, t) + AGAIN;
  }

  /** The autopilot's next press, at its own time. */
  private pressNext(): void {
    const { t, to } = this.presses.shift()!, by = to - this.steering.lane;
    if (by) this.steering.press(t, by < 0 ? -1 : 1);
    this.held = this.steering.lane;
  }

  /** The autopilot's hands off the wheel at `t`, once the presses due before then are made. */
  private letGo(t: number): void {
    while (this.presses.length && this.presses[0].t <= t) this.pressNext();
    this.presses = [];
    this.again = Infinity;
    this.driving = false;
  }
}
