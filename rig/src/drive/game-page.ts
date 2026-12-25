// The night drive's game on its page (`drive.html?game=1`; docs/DRIVE-GAME-PLAN.md, steps 1 to 5): the traffic planned from
// the song (game-plan.ts), the run (game.ts) and its score (game-score.ts), the keys, the game's own camera, the dials to
// try its feel with, and what stands over the picture: a card before the song and after it, the score while it plays. And
// the city's power (game-power.ts): how much light main.ts is to leave the city, and the end of a run that has none left.
// main.ts asks it where the car and the camera are, and steps it once a frame. In the player (step 7) it is the same page
// on the player's song: the player's own controls set it (`set`, `now`), and its keys come through there.
import type { DriveSong } from "./song.ts";
import type { BandMusic } from "./music.ts";
import type { City, Traffic } from "./city.ts";
import type { Route } from "./route.ts";
import { DIAL_STEPS, planGame, solve } from "./game-plan.ts";
import { Run, CHANGE_MIN, CHANGE_MAX, type Happened } from "./game.ts";
import { CALLS, CAUSES, CAUSE_WORDS, STAR, Tally, starAt, timesAt, type Call } from "./game-score.ts";
import { airsOf, type Aired } from "./game-whoosh.ts";
import { LOW, Power, STOP, flicker, lastLight, lastPicture, lightOf, lights, tapeAt } from "./game-power.ts";
import { LANE_CHANGE, carLat, laneLat, START_LANE, type GamePlan } from "./game-types.ts";
import { DIALS_STORE, FIRST_LEVEL, LEVELS, airSays, dialsKept, isLevel, levelName, type Dials, type Level } from "./game-level.ts";
import { Bests } from "./game-bests.ts";
import { boardSays, type BoardSays } from "./game-boards.ts";
import type { DialRange, GameNow } from "../show-view.ts";

/** The game's camera: how far behind the car and how high over the road (m), how far ahead it looks for each metre of
 *  height (the road's far end in the picture's upper part whatever the height), how high under a tunnel's roof (7.2 m)
 *  and how gently it comes down to it (m); at HIGH_MAX it still clears the countdown's numbers and the decks, at HIGH_MIN the trucks; the share of the car's way across the road it follows, and how soon (s). */
const HIGH = 7, HIGH_MIN = 4.25, HIGH_MAX = 9, TUNNEL_UP = 4.8, DUCK = 60, FOLLOW = 0.5, FOLLOW_S = 0.35;
/** The dials' first settings: the plan's. */
const FIRST: Readonly<Dials> = { level: FIRST_LEVEL, thick: 0.5, change: LANE_CHANGE, up: HIGH, practice: false, air: 1, rumble: true, pic: 1 };
/** How far the ones that slide go. */
export const DIALS: Record<"thick" | "up" | "change" | "air" | "pic", DialRange> = {
  thick: { min: 0, max: 1, step: 1 / DIAL_STEPS }, up: { min: HIGH_MIN, max: HIGH_MAX, step: 0.25 }, change: { min: CHANGE_MIN, max: CHANGE_MAX, step: 0.01 },
  air: { min: 0, max: 2, step: 0.1 }, pic: { min: 0.5, max: 1, step: 0.05 },
};
/** What a gamepad's buttons are called where the cards name the keys; null with none there. */
export type PadNames = { go: string; next: string } | null;
/** How long a "Razor" or a "Close" stands by the car (ms): as long as they are drawn moving (drive.html's `.rz` and `.cl`). */
const CALL_MS = { razor: 760, close: 500, slalom: 820, star: 1500 } as const;
/** What is called out by the car: how a row was left, a slalom driven whole, or a weave, which is star power. */
type Says = keyof typeof CALL_MS;
/** How far the page's clock may slip back without a seek (s): on from a pause it runs by itself until the sound is there, and
 *  the sound may be a while. The run waits for the song to come past again; it had begun afresh, its score gone, over 0.25. */
const HOLD = 3;
/** How soon the city's lights follow its power (s). */
const FOLLOWS = 0.35;
/** ... and how soon the lamps of roadworks take to the player riding beside them (s). */
const RIDES = 0.12;
const thousands = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
const percent = (x: number): string => `${Math.floor(x * 100 + 1e-9)} %`;
const plain = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
const smooth = (x: number): number => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export class GamePage {
  plan: GamePlan;
  run: Run;
  private dials: Dials;
  private traffic: Traffic | null = null;
  private works: City["works"] = null;
  /** which plan's roadworks are on the road */
  private laid: GamePlan | null = null;
  /** how far the player is riding beside roadworks, up and down with it (0..1) */
  riding = 0;
  /** the camera's place across the road, and the time it was last asked for */
  private camLat = laneLat(START_LANE) * FOLLOW;
  private camT = 0;
  /** the song's time as the run has it (the page's clock may slip back a few milliseconds between two frames) */
  private t = 0;
  /** the song was sought since the last frame (and before the first one): the run begins afresh where it is now */
  private sought = true;
  /** the score since the run last started afresh, and the city's power */
  tally: Tally;
  power = new Power();
  /** the city's light by its power, following it; and when the last of it went and the song began to wind down
   *  (`performance.now()`, s) */
  private glow = 1;
  /** when the streak's multiplier last rose (the song's time, s) */
  private rose = -Infinity;
  private stopAt: number | null = null;
  /** the song's time then: in practice the lights may have gone out before (`Power.out`) */
  private endedAt = 0;
  /** the crashes the page has yet to show and sound: when, and on which side of the car (-1 left, 1 right, 0 ahead) */
  readonly struck: { t: number; side: -1 | 0 | 1 }[] = [];
  /** the cars passed right beside that it has yet to sound */
  readonly aired: Aired[] = [];
  /** why the run would not be kept as a best one: it began in the middle, the autopilot drove, or a dial that makes it easier or
   *  harder was moved */
  private unkept = "";
  /** the song is over; and whether its run was the best yet (null: not kept) */
  private over = false;
  private newBest: boolean | null = null;
  private text = "";
  private playing = false;
  /** the plans made so far, and each level's difficulty (`rate`) */
  private plans = new Map<Level, GamePlan>();
  /** until when a call stands by the car (by `performance.now()`) */
  private calledTill = 0;
  /** the song after this one, by name, where there is one to go on to (the player's play queue) */
  next: () => string | null = () => null;
  /** the clock on the wall (ms), for what goes by it and not by the song; a film's own on one (main.ts: exportShow) */
  wall: () => number = () => performance.now();
  /** what is shown moving over the picture, for a film to draw: the last call, which way it was cut, and when; and when the
   *  picture's edges last flashed red (by `wall`) */
  readonly moving: { call: Says | null; way: number; at: number; long: number; flash: number } = { call: null, way: 1, at: -Infinity, long: 0, flash: -Infinity };
  /** the picture's size was changed: the page draws it anew (main.ts) */
  sized?: () => void;
  /** the gamepad, where there is one */
  pad: () => PadNames = () => null;

  constructor(private song: DriveSong, private band: BandMusic, private bar: HTMLElement, private hud: HTMLElement, private names: { song: string; artist: string }, private bests = new Bests(song.route.slug)) {
    this.dials = this.kept();
    this.plan = this.planOf(this.dials.level);
    this.run = this.newRun(false);
    this.tally = new Tally(this.plan);
    this.controls();
    hud.onclick = (e) => {
      const on = (e.target as HTMLElement).closest?.("[data-level], [data-do]"), l = on?.getAttribute("data-level"), what = on?.getAttribute("data-do");
      if (isLevel(l)) this.set({ level: l });
      if (what === "go") this.go?.();
      if (what === "next") this.skip?.();
    };
  }

  private planOf(level: Level): GamePlan {
    let p = this.plans.get(level);
    if (!p) this.plans.set(level, (p = planGame({ ...this.song, band: this.band }, level)));
    return p;
  }
  /** Every level's difficulty for the card, one at a time and none while the song plays: planning one may take a few frames. */
  async rate(wait = (): Promise<void> => new Promise((r) => setTimeout(r, 250))): Promise<void> {
    for (const l of LEVELS) {
      do await wait(); while (this.playing);
      if (this.plans.has(l)) continue;
      this.planOf(l);
      this.changed?.();
    }
  }
  /** The library's best runs brought in (game-bests.ts). */
  async known(): Promise<void> { if (await this.bests.load()) this.changed?.(); }

  private newRun(auto: boolean): Run {
    return new Run(this.song.route, this.plan, { solve, auto, thick: this.dials.thick, change: this.dials.change });
  }

  // ---- the dials, kept from one load to the next

  private kept(): Dials {
    const asked = new URLSearchParams(location.search).get("level");
    const d = dialsKept();
    const num = (x: unknown, lo: number, hi: number, first: number): number => (typeof x === "number" && Number.isFinite(x) ? clamp(x, lo, hi) : first);
    return {
      level: isLevel(asked) ? asked : isLevel(d.level) ? d.level : FIRST.level,
      thick: num(d.thick, 0, 1, FIRST.thick), change: num(d.change, CHANGE_MIN, CHANGE_MAX, FIRST.change), up: num(d.up, HIGH_MIN, HIGH_MAX, FIRST.up), practice: d.practice === true,
      air: num(d.air, DIALS.air.min, DIALS.air.max, FIRST.air), rumble: d.rumble !== false, pic: num(d.pic, DIALS.pic.min, DIALS.pic.max, FIRST.pic),
    };
  }
  private keep(): void { try { localStorage.setItem(DIALS_STORE, JSON.stringify(this.dials)); } catch { /* not kept */ } }

  private controls(): void {
    const slides = (k: keyof typeof DIALS): string => `min="${DIALS[k].min}" max="${DIALS[k].max}" step="${DIALS[k].step}"`;
    this.bar.innerHTML = `
      <label>level <select id="g-level">${LEVELS.map((l) => `<option value="${l}">${levelName(l)}</option>`).join("")}</select></label>
      <label>traffic <input id="g-thick" type="range" ${slides("thick")} /> <output id="g-thick-o"></output></label>
      <label>camera height <input id="g-up" type="range" ${slides("up")} /> <output id="g-up-o"></output></label>
      <label>lane change <input id="g-change" type="range" ${slides("change")} /> <output id="g-change-o"></output></label>
      <label><input id="g-auto" type="checkbox" /> autopilot</label>
      <label title="Crashes drain the city's power, but never end the run"><input id="g-practice" type="checkbox" /> practice</label>
      <label title="How loud the air of a car is as you pass right beside it">whoosh <input id="g-air" type="range" ${slides("air")} /> <output id="g-air-o"></output></label>
      <label title="How large the picture is drawn, each way: smaller is quicker on a slower graphics card, and softer">picture <input id="g-pic" type="range" ${slides("pic")} /> <output id="g-pic-o"></output></label>
      <label title="A gamepad shakes on a crash, and lightly with the kick"><input id="g-rumble" type="checkbox" /> rumble</label>
      <button id="g-reset">reset dials</button>
      <span class="keys">left/right or A/D steer, space play, B autopilot, R restart, H hide</span>`;
    const el = <T extends HTMLElement>(id: string): T => this.bar.querySelector(`#${id}`) as T;
    const level = el<HTMLSelectElement>("g-level"), auto = el<HTMLInputElement>("g-auto");
    level.onchange = () => { if (isLevel(level.value)) this.set({ level: level.value }); level.blur(); };
    auto.onchange = () => { this.set({ auto: auto.checked }); auto.blur(); };
    const practice = el<HTMLInputElement>("g-practice");
    practice.onchange = () => { this.set({ practice: practice.checked }); practice.blur(); };
    const rumble = el<HTMLInputElement>("g-rumble");
    rumble.onchange = () => { this.set({ rumble: rumble.checked }); rumble.blur(); };
    for (const id of ["thick", "up", "change", "air", "pic"] as const) {
      const input = el<HTMLInputElement>(`g-${id}`);
      input.oninput = () => this.set({ [id]: Number(input.value) });
      input.onchange = () => input.blur();
    }
    el<HTMLButtonElement>("g-reset").onclick = (e) => { this.reset(); (e.currentTarget as HTMLElement).blur(); };
    this.shown();
  }

  /** A setting changed, a level chosen, the autopilot on or off: by this page's controls, its cards or the player's. */
  set(d: Partial<Dials> & { auto?: boolean }): void {
    // (the one it is on already is no change, but for a song that is over: that is played again)
    if (isLevel(d.level) && (d.level !== this.plan.level || this.over)) this.choose(d.level);
    if (typeof d.auto === "boolean") this.autopilot(d.auto);
    if (typeof d.practice === "boolean") this.dials.practice = d.practice;
    if (typeof d.rumble === "boolean") this.dials.rumble = d.rumble;
    const pic = this.dials.pic;
    for (const k of ["thick", "up", "change", "air", "pic"] as const) { const v = d[k]; if (typeof v === "number" && Number.isFinite(v)) this.dials[k] = clamp(v, DIALS[k].min, DIALS[k].max); }
    // (the camera's height is read each frame)
    this.run.thick = this.dials.thick; this.run.change = this.dials.change;
    if (this.traffic?.game) this.traffic.game.thick = this.dials.thick;
    if (this.dials.pic !== pic) this.sized?.();
    this.helped(); this.keep(); this.shown();
    this.changed?.();
  }
  /** The game's own settings again; the level, practice, the passing cars' sound, the rumble and the picture's size stay as they were chosen. */
  reset(): void { const { thick, up, change } = FIRST; this.set({ thick, up, change }); }
  /** What the player shows of it. */
  now(): GameNow {
    return { dials: this.dials, auto: this.run.state(this.t).auto, levels: LEVELS.map((id) => ({ id, stars: this.plans.get(id)?.stars ?? null, best: this.bests.of(id) })), moved: this.moved, over: this.over, ranges: DIALS, pad: this.pad() !== null };
  }
  /** The controls as the dials stand. */
  private shown(): void {
    const el = <T extends HTMLElement>(id: string): T => this.bar.querySelector(`#${id}`) as T;
    const { level, thick, up, change, air, pic } = this.dials;
    el<HTMLSelectElement>("g-level").value = level;
    el<HTMLInputElement>("g-practice").checked = this.dials.practice;
    el<HTMLInputElement>("g-rumble").checked = this.dials.rumble;
    for (const [id, v, text] of [["thick", thick, `${Math.round(thick * 100)} %`], ["up", up, `${up} m`], ["change", change, `${change.toFixed(2)} s`], ["air", air, airSays(air)], ["pic", pic, `${Math.round(pic * 100)} %`]] as const) {
      el<HTMLInputElement>(`g-${id}`).value = String(v);
      el(`g-${id}-o`).textContent = text;
    }
  }

  /** Another level: its traffic, and a run of its own from where the song is; from its start where the song was over. */
  private choose(level: Level): void {
    this.dials.level = level;
    this.levelled?.();
    const auto = this.run.state(this.t).auto, over = this.over;
    this.plan = this.planOf(level);
    this.run = this.newRun(auto);
    this.afresh();
    this.seek();
    if (this.traffic) this.show(this.traffic);
    if (over) this.home?.();
  }

  /** Nothing scored yet, and every light on. */
  private afresh(): void {
    this.tally = new Tally(this.plan);
    this.power = new Power();
    this.glow = 1;
    this.rose = -Infinity;
    this.riding = 0;
    this.stopAt = null;
    this.struck.length = this.aired.length = 0;
    if (!this.over) return;
    this.over = false;
    this.changed?.();
  }

  // ---- the best runs

  /** The song is over: its run kept, if it is one to keep and none was better. */
  private finish(): void {
    if (this.power.out !== null) this.unkept ||= "the lights went out on the way";
    const { score, timing, crashed: crashes, longest, calls } = this.tally, of = this.tally;
    if (this.unkept) { this.newBest = null; return; }
    const { best, saved: kept } = this.bests.keep(this.plan.level, { score, timing, crashes, longest, ...calls, stars: this.plan.stars, seed: this.song.seed });
    this.newBest = best;
    void kept.then((how) => {
      if (how === "kept" || this.tally !== of) return;
      // (driven better since, on another machine; or there is nowhere to keep it)
      this.newBest = how === "beaten" ? false : null;
      if (how === "lost") this.unkept = "neither the library nor the browser would store it";
      this.changed?.();
    });
  }
  /** Whether a dial that makes it easier or harder stands where the game has not put it. */
  private get moved(): boolean { return this.dials.thick !== FIRST.thick || this.dials.change !== FIRST.change; }
  /** The run marked as one not to keep once it has had help, and not for what was put right before its first car. */
  private helped(): void {
    if (this.t < this.plan.start) return;
    if (this.run.state(this.t).auto) this.unkept = "the autopilot drove";
    if (this.moved) this.unkept ||= "the traffic or the lane change was not the game's own";
  }
  private autopilot(on: boolean): void {
    this.run.auto(on, this.t);
    this.helped();
    this.changed?.();
  }

  /** A run driven for a film (main.ts: exportShow): never kept as a best one, and it says why. */
  filmed(): void { this.unkept = "a run on film"; }

  // ---- what the page draws by

  /** The city's traffic, which draws the plan's cars: how thick, and without those the player has hit; and its roadworks. */
  show(traffic: Traffic, works = this.works): void {
    this.traffic = traffic;
    this.works = works;
    if (works && this.laid !== this.plan) { works.load(this.plan.works, this.plan.slaloms, this.plan.weaves); this.laid = this.plan; }
    // (the level may have been changed while the city was being built, or since)
    if (traffic.game && traffic.game.cars !== this.plan.cars) traffic.load(this.plan.cars);
    if (traffic.game) { traffic.game.thick = this.dials.thick; traffic.game.hit = this.run.state(this.t).hit; }
  }

  /** Where the car is across the road at time `t`, and how fast it is moving across (m, m/s). */
  at(t: number): { lat: number; v: number } { return this.run.steering.at(t); }

  /** The car blinks while nothing can hit it after a crash; not as it rolls to its stop, where the song's time all but stands. */
  carShown(t: number): boolean {
    if (this.stopping !== null) return true;
    const s = this.run.state(t);
    return s.lastCrash === null || t >= s.safeUntil || t < s.lastCrash || Math.floor((t - s.lastCrash) / 0.09) % 2 === 1;
  }

  /** The camera at time `t`: how far behind the car, how high, how far across the road, how far ahead it looks (m) and
   *  its angle. It widens with the speed as the chase's does, and comes down under a tunnel's roof. */
  camera(r: Route, s: number, v: number, t: number, jump: boolean): { back: number; up: number; lat: number; ahead: number; fov: number } {
    const to = this.at(t).lat * FOLLOW, dt = Math.max(0, Math.min(0.1, t - this.camT));
    this.camLat = jump ? to : this.camLat + (to - this.camLat) * (1 - Math.exp(-dt / (FOLLOW_S / 2.3)));
    this.camT = t;
    const back = 6 + this.dials.up, here = s - back;
    // (how far the nearest tunnel is from the camera along the road: down over the last DUCK metres to it)
    let near = Infinity;
    for (const sec of r.sections) if (sec.district === "tunnel") near = Math.min(near, Math.max(sec.s0 - here, here - sec.s1, 0));
    const k = smooth(1 - near / DUCK), up = this.dials.up * (1 - k) + Math.min(this.dials.up, TUNNEL_UP) * k;
    return { back, up, lat: this.camLat, ahead: 12 + 2 * this.dials.up, fov: clamp(54 + v * 0.26, 58, 74) };
  }
  // ---- the run

  /** The page has moved the song's place, however little (the seek bar, a restart): not the song's own going on. */
  seek(): void { this.sought = true; this.stopAt = null; }

  // ---- out of power: the song winds down like a tape, and the car, whose place on the road is the song's, with it

  /** How long ago that began (s), null while it has not. */
  private get stopping(): number | null { return this.stopAt === null ? null : this.wall() / 1000 - this.stopAt; }
  /** How fast the page is to run the song: 1, down to 0 as it stops. */
  get pace(): number { const age = this.stopping; return age === null ? 1 : tapeAt(age); }
  /** Winding down: its result comes up by the clock on the wall, the song standing still or not. */
  get winding(): boolean { return this.stopAt !== null && !this.over; }
  /** The song is over, one way or the other, and its result is up. */
  get finished(): boolean { return this.over; }
  /** What is left of the whole picture (1 but at such an end). */
  get picture(): number { const age = this.stopping; return age === null ? 1 : lastPicture(age); }
  /** What the boards beside the road say at `t`; nothing before the song's first car, nor as it winds down. */
  says(t: number): BoardSays | null { return this.stopAt !== null ? null : boardSays(this.tally.streak, t, this.rose, this.tally.star(t)); }
  /** How much star power there is at `t` (0..1): the city shines with it; and the weave the player came off, whose arrows go out. */
  star(t: number): number { return this.stopAt !== null ? 0 : starAt(this.tally.star(t), t); }
  get off(): readonly [from: number, till: number] | null { const w = this.tally.off; return w && [w.ts[0], w.ts[w.ts.length - 1]]; }
  /** What the picture is drawn by at `t`, the bloom's threshold at `knee` with the lights on (game-power.ts): the city as bright
   *  as its power, out for a moment at a crash. */
  lights(t: number, knee: number): ReturnType<typeof lights> {
    const age = this.stopping, { lastCrash } = this.run.state(this.t);
    // (star power has all the lights on, whatever power there is)
    return lights(Math.max(this.glow, this.star(t)) * (age !== null ? lastLight(age) : lastCrash === null ? 1 : flicker(Math.max(t, this.t) - lastCrash)), knee);
  }

  /** The run brought to where the song is, where that is not a frame's step on: afresh after a seek; after a stutter as it
   *  was, less what went by unseen. */
  private follow(t: number, playing: boolean): void {
    if (this.sought) this.run.seek(t);
    else if (playing && t - this.t > 0.4) this.run.skip(t);
    else return;
    this.sought = false;
    this.t = t;
  }

  /** On to the song's time `t`: driven only while it plays, and put where it is after a seek. */
  step(t: number, playing: boolean): void {
    // (every move of the song's place comes with `seek`: this is the clock's own slip)
    if (!this.sought && t < this.t && this.t - t < HOLD) t = this.t;
    if (this.stopAt !== null) {
      // (the run is over: the car rolls on in its lane, and nothing hits it in the moments after its last crash)
      if (playing) { this.follow(t, true); this.t = t; this.run.step(t); }
      this.playing = playing;
      this.say(t, playing);
      return;
    }
    // (the song's file is over, which stops the page's clock: the run goes there with it, or a stutter just then left it short)
    const sought = this.sought, ended = this.playing && !playing && t >= this.last;
    this.follow(t, playing || ended);
    this.playing = playing;
    if (!playing && !sought && !ended) { this.say(t, playing); return; }
    const dt = Math.max(0, t - this.t);
    this.t = t;
    const what = this.run.step(t), s = this.run.state(t);
    if (what.fresh) {
      this.afresh();
      this.unkept = t < this.plan.start ? "" : "started part way through";
      if (this.traffic?.game) this.traffic.game.hit = s.hit;
    }
    this.helped();
    this.riding += (Number(this.run.riding(t)) - this.riding) * (1 - Math.exp(-dt / RIDES));
    const by = timesAt(this.tally.streak), whole = this.tally.slaloms, won = this.tally.weaves, calls = this.tally.take(what, t);
    if (timesAt(this.tally.streak) > by) this.rose = t;
    if (this.tally.weaves > won) this.call("star", what);
    else if (this.tally.slaloms > whole) this.call("slalom", what);
    else if (calls.length) this.call(calls[calls.length - 1], what);
    this.air(what);
    this.power.take(what);
    if (this.dials.practice) this.power.spare();
    const light = lightOf(this.power.level);
    this.glow = what.crashes.length ? light : this.glow + (light - this.glow) * (1 - Math.exp(-dt / FOLLOWS));
    if (what.crashes.length) this.flash();
    for (const c of what.crashes) {
      const off = (c.car ? carLat(c.car, c.t) : laneLat(c.works.lane)) - this.run.steering.at(c.t).lat;
      this.struck.push({ t: c.t, side: Math.abs(off) < 0.9 ? 0 : off < 0 ? -1 : 1 });
    }
    if (!this.power.level) { this.riding = 0; this.stopAt = this.wall() / 1000; this.endedAt = what.crashes[what.crashes.length - 1]?.t ?? t; }
    this.say(t, playing);
  }

  /** What is to be heard of the cars passed right beside. */
  private air(h: Happened): void { for (const a of airsOf(h)) this.aired.push(a); }

  /** A key of the game's: true if it was. `t` is the song's time as it was pressed. */
  key(e: Pick<KeyboardEvent, "code" | "ctrlKey" | "metaKey" | "altKey"> & { repeat?: boolean }, t: number, playing: boolean): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (this.stopping !== null && !this.over && e.code !== "KeyR") {
      // (the song winding down: nothing to steer any more, and Space does not wait for it)
      if (e.code === "Space") { if (!e.repeat) this.stopAt = -Infinity; return true; }
      if (/^(Arrow(Left|Right)|Key[ADB])$/.test(e.code)) return true;
    }
    const dir = e.code === "ArrowLeft" || e.code === "KeyA" ? -1 : e.code === "ArrowRight" || e.code === "KeyD" ? 1 : 0;
    if (dir) {
      if (!e.repeat && playing) {
        const auto = this.run.state(this.t).auto;
        this.follow(t, playing);
        // (a gamepad's push is told once a frame, with its own time: later than the frame before, as this is)
        this.run.steer(Math.max(t, this.t), dir);
        if (auto) this.changed?.();
      }
      return true;
    }
    if (e.code === "KeyB") { if (!e.repeat) this.autopilot(!this.run.state(this.t).auto); return true; }
    if (e.code === "KeyR" || (e.code === "Space" && this.over)) { if (!e.repeat) this.restart?.(); return true; }
    return false;
  }
  /** Set by the page: the song from its start, playing or waiting there; and what it does when another level is chosen. */
  restart: (() => void) | null = null;
  home: (() => void) | null = null;
  levelled: (() => void) | null = null;
  /** And what the cards' own buttons do: on with it (the song started, or from its start again), and to the next song. */
  go: (() => void) | null = null;
  skip: (() => void) | null = null;
  /** Something shown has changed by other than a frame: the picture may be at rest, and the player shows some of it too. */
  changed: (() => void) | null = null;

  /** The picture's edges red for a moment: a crash. (The city's blackout, the sparks and the sound of it are main.ts's, by
   *  `lights` and `struck`.) */
  private flash(): void {
    this.moving.flash = this.wall();
    document.getElementById("gameflash")?.animate([{ opacity: 0.5 }, { opacity: 0 }], { duration: 450, easing: "ease-out" });
  }

  /** The file's end (s), less a hair: where the page's clock stops. */
  private get last(): number { return this.song.route.duration - 0.05; }

  /** "Razor" or "Close" by the car, on the hit, and "Slalom" or "Star power" at the end of one driven whole; a row got by in good time goes without a word. (The words and how they move are
   *  drive.html's; begun again at each, however soon.) */
  private call(call: Call | Says, { passes, rows }: Happened): void {
    const el = call === "clean" ? null : document.getElementById("gamecall");
    if (call === "clean" || !el) return;
    // (a close one does not wipe a slalom's word off before it has gone: the next row comes 0.6 s after it at the soonest; nothing does
    // the star power's)
    if (this.calling && ((call === "close" && this.moving.call === "slalom") || (this.moving.call === "star" && call !== "star"))) return;
    // (cut the way the player went: away from the car just dodged)
    // (a slalom's the way it went)
    const run = call === "slalom" ? this.plan.slaloms.find((s) => rows.some((r) => r.t === s.ts[2])) : undefined, way = run?.way ?? -(passes[passes.length - 1]?.side ?? 1);
    el.style.setProperty("--way", String(way));
    el.className = "";
    void el.offsetWidth;
    el.className = call;
    this.calledTill = this.wall() + CALL_MS[call];
    Object.assign(this.moving, { call, way, at: this.wall(), long: CALL_MS[call] });
  }
  /** Whether a call stands by the car just now, and where that is on the picture (CSS pixels). */
  get calling(): boolean { return this.wall() < this.calledTill; }
  place(x: number, y: number): void { const el = document.getElementById("gamecall"); if (el) { el.style.left = `${x.toFixed(1)}px`; el.style.top = `${y.toFixed(1)}px`; } }

  private say(t: number, playing: boolean): void {
    const s = this.run.state(t);
    const auto = this.bar.querySelector("#g-auto") as HTMLInputElement | null;
    if (auto && auto.checked !== s.auto) auto.checked = s.auto;
    // (said half a second after the last sound: the picture has faded by then, and a file can run on for seconds more. By the
    // run's own time, not the frame's: the page draws frames from all over the song as it loads)
    // (or once the song has wound down, out of power)
    const over = this.tally.begun && (this.stopping === null ? this.t >= Math.min(this.plan.end + 0.5, this.last) : this.stopping >= STOP);
    const was = this.over;
    if (over && !was) this.finish();
    this.over = over;
    if (over !== was) this.changed?.();
    const text = over ? this.after() : !playing && this.t < this.plan.start ? this.before() : this.during(playing, s.auto);
    if (text !== this.text) { this.text = text; this.hud.innerHTML = text; }
  }

  /** The score while it plays: small, along the top. */
  private during(playing: boolean, auto: boolean): string {
    const { score, streak, crashed } = this.tally, star = this.stopping === null ? this.tally.star(this.t) : null, by = timesAt(streak) * (star ? STAR : 1);
    const { level } = this.power, bar = `<div class="power${level <= LOW ? " low" : ""}${playing && this.run.riding(this.t) ? " fed" : ""}"><i style="width:${Math.round(level)}%"></i></div>`;
    const say = this.stopping !== null ? "The lights are out" : !playing ? `Paused. Space${this.or("go")} to go on, R${this.pad() ? " or Back" : ""} to start again` : auto ? "Autopilot: steer to take over" : "";
    // (what is left of the star power runs out along the box's top)
    const left = star && `<div class="star"><i style="width:${((100 * (star.till - this.t)) / (star.till - star.from)).toFixed(1)}%"></i></div>`;
    return `<div class="box${star ? " starry" : ""}"><span class="n">${thousands(score)}</span><span class="by by${star ? 8 : by}">x${by}</span><span class="n">${streak}</span>in a row<span class="n">${crashed}</span>${crashed === 1 ? "crash" : "crashes"}${bar}${say ? `<div class="say">${say}</div>` : ""}${left ?? ""}</div>`;
  }

  /** The song and its artist, and the levels to choose from: how hard each is, and the best run of it. */
  private head(under: string): string { return `<div class="song">${plain(this.names.song)}</div><div class="under">${plain(under)}</div>`; }
  private levels(): string {
    return `<div class="levels">${LEVELS.map((l) => {
      const best = this.bests.of(l), stars = this.plans.get(l)?.stars;
      return `<div class="level${l === this.dials.level ? " on" : ""}" role="button" data-level="${l}"><b>${levelName(l)}</b><span>${stars === undefined ? "..." : stars.toFixed(1)}</span><i>${best ? `best ${thousands(best.score)}` : "not played"}</i></div>`;
    }).join("")}</div>`;
  }
  /** ... and a gamepad's button, where there is one, after the key that does the same. */
  private or(what: "go" | "next"): string { const pad = this.pad(); return pad ? ` or ${pad[what]}` : ""; }
  private before(): string {
    return `<div class="card">${this.head(this.names.artist)}${this.levels()}<div class="acts"><div class="go" role="button" data-do="go">Space${this.or("go")} to start</div></div><div class="tip">Left and right${this.pad() ? ", the stick or the shoulders" : ", or A and D"}, to steer. The later you leave a lane, the more it scores. Crashes drain the city's lights: when they are out, so are you.</div>${this.moved ? `<div class="tip">The traffic or the lane change is moved from the game's own: this run will not be kept as a best.</div>` : ""}</div>`;
  }
  private after(): string {
    const { score, timing, calls, longest, crashes, crashed, slaloms, weaves } = this.tally, best = this.bests.of(this.plan.level), next = this.next();
    const hits = CAUSES.filter((c) => crashes[c]).sort((a, b) => crashes[b]! - crashes[a]!).map((c) => `${crashes[c]} ${CAUSE_WORDS[c][crashes[c] === 1 ? 0 : 1]}`);
    const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
    const kept = this.stopping !== null ? `The lights went out at ${clock(this.endedAt)} of ${clock(this.plan.end)}` : this.newBest ? "Your best yet" : this.newBest === null ? `Not kept: ${this.unkept}` : best ? `Your best: ${thousands(best.score)}, ${percent(best.timing)} timing` : "";
    return `<div class="card">${this.head(`${levelName(this.plan.level)}, ${this.plan.stars.toFixed(1)} of 10`)}<div class="score">${thousands(score)}</div><div class="kept${this.newBest ? " new" : ""}">${kept}</div>`
      + `<div class="facts"><div><b>${percent(timing)}</b>timing</div>${CALLS.map((c) => `<div class="${c}"><b>${calls[c]}</b>${c}</div>`).join("")}${this.plan.slaloms.length ? `<div class="slalom"><b>${slaloms}/${this.plan.slaloms.length}</b>slaloms</div>` : ""}${this.plan.weaves.length ? `<div class="slalom"><b>${weaves}/${this.plan.weaves.length}</b>star power</div>` : ""}<div><b>${longest}</b>longest streak</div><div><b>${crashed}</b>${crashed === 1 ? "crash" : "crashes"}</div></div>`
      + `<div class="hits">${hits.length ? `Hit: ${hits.join(", ")}` : "Nothing hit you"}</div>${this.levels()}<div class="acts"><div class="go" role="button" data-do="go">Space${this.or("go")} to play it again</div>${next ? `<div class="go next" role="button" data-do="next">N${this.or("next")} for ${plain(next)}</div>` : ""}</div></div>`;
  }

  /** For the page's checks (`__drive.game`). */
  get dial(): Readonly<Dials> { return this.dials; }
}
