// The cue sheet the planner emits. One cue is { bar, beat, fixtures, action, params, duration_beats, easing }
// keyed to the song map's own bar indices and 1-based beats, the shape rig/src/cues.ts already executes.
// Mechanical actions (aim, laser, camera creep) ARRIVE on their beat: the move starts duration_beats earlier.
// Electronic actions (intensity, colour, pulse, accent, texture, wall, haze, camera cut) FIRE on their beat.

export type Easing = "linear" | "inout" | "in" | "out";
export type CueLayer = "structure" | "pulse" | "camera";

export type CueAction =
  | "aim"        // mechanical: a job + fan spread of a fixture class (fixtures.ts, Pose); never a pan or a tilt
  | "laser"      // mechanical: the laser class's aim (job, fan, spread), as the rig names it
  | "intensity"  // electronic: level 0..1 of a class (snap when duration_beats is 0)
  | "colour"     // electronic: { hex } of a class
  | "pulse"      // electronic: the beat pump, { subdivision, depth, decay, channel? } over duration_beats
  | "accent"     // electronic: a snare hit, { gain }: the class's lit level x (1 + gain), released over duration_beats
  | "texture"    // electronic: the hats' texture rate on a class, { rate, depth } over duration_beats
  | "wall"       // electronic: the LED wall { intensity, hex, pattern }
  | "haze"       // electronic: haze density { density }, faded over duration_beats
  | "camera";    // { move: "cut" | "creep", preset, toward? }: a creep goes `toward` of the way from the preset to its look point; mechanical

export interface Cue {
  bar: number;
  beat: number;                       // 1-based; fractional on the 16th / triplet grid
  fixtures: string[];                 // abstract fixture classes (fixtures.ts), never rig geometry
  action: CueAction;
  params: Record<string, unknown>;
  duration_beats?: number;
  easing?: Easing;
  note?: string;
  layer?: CueLayer;                   // which planner layer wrote it (viewer colouring, tests)
}

export interface Palette { primary: string; secondary: string; accent: string; wall: string }

/** One per section: what the structure layer decided for it. */
export interface LookBlock {
  section: number;
  label: string;
  identity: string | null;
  bar_start: number;
  bar_end: number;
  weight: number;                     // 0..1 measured intensity of the section against the song
  still: boolean;                     // the kit is out: no pumps, metal stays put
  slow: boolean;                      // relative tags say calm / slow: no fan pumps, shallower pumps
  family: string;                     // palette family (palette.ts)
  variant: number;                    // which variant of the family (seeded)
  palette: Palette;
  elements: string[];                 // the section's vocabulary in order of entry (seeded rotation)
  introductions: { bar: number; element: string }[];
  variations: { bar: number; element: string; pose: string }[];
  haze: number;
  camera: string;                     // the camera preset the section cuts to (or holds)
}

export interface CueSheet {
  schema_version: "cues-0.1";
  track: string;                      // the map's slug
  map: string;                        // the map file the sheet is keyed to (maps/<slug>.json)
  map_schema: string;
  map_sha256: string | null;
  planner: { name: string; version: string; seed: number };
  bars: [number, number];             // first and last map bar index the sheet covers (inclusive)
  fixture_classes: string[];
  /** the rig's render knobs: haze density, bloom, exposure, spot power, laser power per beam, the phase function's g */
  look: { haze: number; bloom: number; exposure: number; power: number; laser_power: number; phase_g: number };
  looks: LookBlock[];
  camera: Cue[];                      // the camera track (creep / cut only), kept apart from the fixture cues
  cues: Cue[];                        // sorted by time
  warnings: string[];
}

export const MECHANICAL_ACTIONS: ReadonlySet<string> = new Set(["aim", "laser"]);
export function isMechanical(c: Cue): boolean {
  return MECHANICAL_ACTIONS.has(c.action) || (c.action === "camera" && c.params.move === "creep");
}
