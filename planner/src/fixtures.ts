// Abstract fixture classes: the planner's ROLES, lanes of the virtual rig by what they do, never by geometry. A
// scene file maps each role to its own clusters (rig/scenes/README.md, "Roles"); the planner never addresses a
// side, a pair or a head (mirrored pairs are exact by construction, so the planner has no way to break them),
// and never a position: an aim is a JOB plus a spread, and the rig turns it into pan and tilt per head.
import type { Palette } from "./cues.ts";

export const FIXTURE_CLASSES = ["truss", "deck", "floor", "towers", "wash", "laser", "wall"] as const;
export type FixtureClass = (typeof FIXTURE_CLASSES)[number];
/** Everything a cue may address: the fixture classes plus the two show parameters. */
export const TARGETS: ReadonlySet<string> = new Set([...FIXTURE_CLASSES, "haze", "camera"]);

export const ROLE_OF: Record<FixtureClass, string> = {
  truss: "the frame: overhead beams; the kick pumps their brightness",
  deck: "upstage beams over the heads toward the house, the money shot through haze; pumps with the kick",
  floor: "floor fans rising from the deck; the kick pumps fan width at slow patterns, brightness at fast ones",
  towers: "side beams crossing the stage; the snare accents them",
  wash: "the fill; the hats set its texture rate",
  laser: "fans over the crowd; a structure element, accented by the snare",
  wall: "the LED wall: the look's colour at low level, never dominates, never pumps",
};

/** Motion class per fixture class and the per-class limits (degrees per second; accel time in seconds).
 *  Large / heavy classes move slower; lasers are galvo scanners; the wall does not move. */
export type MotionClass = "spot" | "wash" | "laser" | "static";
export const MOTION_OF: Record<FixtureClass, MotionClass> = {
  truss: "spot", deck: "spot", floor: "spot", towers: "spot", wash: "wash", laser: "laser", wall: "static",
};
export const SLEW: Record<MotionClass, { pan: number; tilt: number; zoom: number; accelTime: number }> = {
  spot: { pan: 200, tilt: 160, zoom: 40, accelTime: 0.25 },
  wash: { pan: 120, tilt: 100, zoom: 30, accelTime: 0.35 },
  laser: { pan: 1500, tilt: 1500, zoom: 1500, accelTime: 0.02 },
  static: { pan: Infinity, tilt: Infinity, zoom: Infinity, accelTime: 0 },
};
/** Camera creep speed, metres per second: the camera is mechanical too. */
export const CAMERA_SPEED = 1.5;

/** The vocabulary in priority order: a section with n elements takes the first n. Entry order is seeded. */
export const ELEMENTS: FixtureClass[] = ["truss", "floor", "towers", "deck", "wash", "laser"];
/** What a section without a kit may use: the frame and the fill, nothing that wants a beat. */
export const STILL_ELEMENTS: FixtureClass[] = ["truss", "wash"];

/** Which classes each pulse-layer role reaches, when the class is present in the section's vocabulary. */
export const ROLES = {
  pump: ["truss", "deck", "floor"] as FixtureClass[],      // kick -> intensity pump
  fanPump: ["floor"] as FixtureClass[],                    // kick -> fan-width pump (mechanical, slow patterns only)
  accent: ["towers", "laser"] as FixtureClass[],           // snare -> accents
  texture: ["wash"] as FixtureClass[],                     // hats -> texture rate
};

/** Which palette slot each class wears. */
export const COLOUR_SLOT: Record<FixtureClass, keyof Palette> = {
  truss: "primary", deck: "secondary", floor: "accent", towers: "secondary", wash: "primary", laser: "accent", wall: "wall",
};

/** The jobs of docs/RIG-DESIGN.md: the five families of aims a scene's clusters offer. */
export const JOBS = ["at-stage", "over-crowd", "sky", "cross-room", "floor"] as const;
export type Job = (typeof JOBS)[number];

/** An aim as the planner asks for it: a `job` (the rig resolves it per pair against the scene's aim family for
 *  the cluster that plays the role), `fan`, a spread in degrees about the job's aim applied by each pair's weight
 *  (the outer pair moves by the full value; positive crosses the beams inward, negative opens them), and for lasers
 *  `spread`, the fan's width in degrees. No pan, no tilt: positions are the scene's. */
export interface Pose { name: string; job: Job; fan: number; spread?: number }

/** The poses per role, each a job plus a spread. A role's jobs here are the planner's half of the scene contract:
 *  a scene's role map puts the role on clusters that list every job the role asks for (rig/scenes/README.md); a
 *  cluster that cannot do one holds its aim and the rig warns. */
export const POSES: Record<FixtureClass, Pose[]> = {
  truss: [
    { name: "down", job: "floor", fan: 0 },              // the frame straight down onto the deck (and the crowd, from house trusses)
    { name: "house", job: "over-crowd", fan: 0 },        // the money shot: converging over the heads on the house point
    { name: "stage", job: "at-stage", fan: 10 },         // onto the performer, a little crossed
    { name: "open", job: "over-crowd", fan: -18 },       // over the heads, opened outward: the wide fan
  ],
  deck: [
    { name: "over-heads", job: "over-crowd", fan: 0 },   // over the heads toward the back of the house
    { name: "sky", job: "sky", fan: 0 },                 // leaving the frame upward
    { name: "wide", job: "over-crowd", fan: -14 },       // over the heads, opened
  ],
  floor: [
    { name: "rise", job: "sky", fan: 0 },                // parallel fans rising from the deck
    { name: "wide", job: "sky", fan: -24 },              // the fans opened outward
    { name: "low", job: "over-crowd", fan: 0 },          // low over the heads
    { name: "cross", job: "sky", fan: 28 },              // the fans crossed inward: the V
  ],
  towers: [
    { name: "level", job: "cross-room", fan: 0 },        // across the stage, level
    { name: "stage", job: "at-stage", fan: 0 },          // converging on the performer from the legs
    { name: "lift", job: "cross-room", fan: 12 },        // across the stage, the high heads lifted (positive pan lifts on a leg)
  ],
  wash: [
    { name: "stage", job: "at-stage", fan: 0 },
    { name: "floor", job: "floor", fan: 0 },
  ],
  laser: [
    { name: "fan", job: "over-crowd", fan: 0, spread: 36 },      // fans over the crowd
    { name: "sweep", job: "at-stage", fan: 0, spread: 24 },      // converging on the stage, narrower
    { name: "ceiling", job: "over-crowd", fan: 14, spread: 50 }, // wide fans over the crowd, crossed: a ceiling
  ],
  wall: [],
};

/** The jobs each role asks for (every pose's job, in order of first use): what a scene's role map must cover. */
export const JOBS_OF: Record<FixtureClass, Job[]> = Object.fromEntries(
  FIXTURE_CLASSES.map((cls) => [cls, [...new Set(POSES[cls].map((p) => p.job))]]),
) as Record<FixtureClass, Job[]>;

/** Range limits (degrees): a spread outside them is a planner bug, not a rig problem. */
export const POSE_LIMITS = { fan: 90, spread: [0, 60] as [number, number] };

export function poseFromParams(p: Record<string, unknown>): Pose {
  const num = (v: unknown) => (typeof v === "number" ? v : undefined);
  return { name: String(p.pose ?? ""), job: String(p.job ?? "") as Job, fan: num(p.fan) ?? 0, spread: num(p.spread) };
}

/** A job change is taken as this many degrees of yoke travel: the planner does not know the scene's geometry (the
 *  rig measures the real move against the class slew and warns if the sheet gave it too little time). */
export const JOB_CHANGE_DEG = 90;

/** Seconds a class needs to travel between two poses: the slowest axis plus the accel time. A change of job is a
 *  quarter turn on the tilt axis; the fan delta moves the pan axis (the outer pair moves by the full value); the
 *  spread delta the laser's zoom. From the home pose (no previous aim) every job counts as a change. */
export function travelSeconds(cls: FixtureClass, from: Pose | null, to: Pose): number {
  const slew = SLEW[MOTION_OF[cls] ?? "static"];
  if (!isFinite(slew.pan)) return 0;
  const dTilt = !from || from.job !== to.job ? JOB_CHANGE_DEG : 0;
  const dPan = Math.abs(to.fan - (from?.fan ?? 0));
  const dZoom = Math.abs((to.spread ?? 0) - (from?.spread ?? to.spread ?? 0));
  const axis = Math.max(dPan / slew.pan, dTilt / slew.tilt, dZoom / slew.zoom);
  return axis + slew.accelTime;
}

/** Camera presets as the planner estimates them (editorial: front-on, creep and cut only), in the spike's metres.
 *  The sheet names presets, never positions: the scene's presets decide where the camera is (rig/scenes/README.md,
 *  "cameras"); these are only the planner's guess of the creep distances for the lookahead gate. */
export const CAMERA_PRESETS: Record<string, { pos: [number, number, number]; look: [number, number, number]; fov: number }> = {
  wide: { pos: [0, 5.5, 32], look: [0, 5.5, -4], fov: 48 },
  mid: { pos: [0, 4.5, 24], look: [0, 5.2, -5], fov: 48 },
  low: { pos: [0, 1.6, 26], look: [0, 5.5, -6], fov: 50 },
};
/** How far a creep goes: this fraction of the way from the preset toward its look point. */
export const CREEP_TOWARD = 0.12;
