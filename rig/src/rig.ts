// The Refract virtual rig: fixtures composed on the centre axis, built from a scene file (rig/scenes/<name>.json,
// schema in rig/scenes/README.md) by scene-loader.ts. This module holds the types, the mutable containers the
// loader fills (PAIRS, HEADS, CLUSTERS, ...), the per-class tables, and the geometry helpers; it declares no
// fixture itself.
//
// A cluster is the unit (docs/RIG-DESIGN.md): a named group of one fixture class with a mirror rule and a list of
// jobs, the families of aims it exists for. A mirrored pair is ONE object whose right member's mount frame is the
// mirror image of the left's, so identical (pan, tilt) values give exactly mirrored beams by construction (the
// taste rule "mirrored pairs are exact" holds structurally, not by discipline). A centre head sits on the axis
// with its pan pinned to 0. Lasers are room fixtures: a mount anywhere in the volume with its own pan axis and
// aim, a beam count per fan and a beam width; per-beam colour is a cue parameter (`colours`).
//
// Six fixture classes: `spot` (the cone workhorse), `beam` (a narrow 2-4 degree sharp-edged shaft with a faster
// yoke and its own power: the white lines of floor-fans-red-white; a cone light to the haze like a spot, so it
// goes through the same froxel gather and the same emitter fallback), `wash`, `laser`, and the two of
// docs/SHOW-LANGUAGE.md section 6: `strobe` (a white cell with a narrow beam and a fast dimmer, lit by the strobe
// action alone) and `blinder` (a warm multi-cell unit with a cone of about 70 degrees, facing the house). Both
// are cone lights in the froxel pass with their own class rows and go through the per-tile cull like a spot.
import { Vector3 } from "three";
import { placeFigures, placeBalcony, figuresHit, stillMotion, type CrowdFigures, type CrowdMotion, type BalconyArea } from "./crowd";
import { dressFigures } from "./crowd-look";
import type { Solids, Bodies } from "./band-solids";

export type V3 = [number, number, number];
export type FixtureClass = "spot" | "beam" | "wash" | "laser" | "strobe" | "blinder";
export const FIXTURE_CLASSES: readonly FixtureClass[] = ["spot", "beam", "wash", "laser", "strobe", "blinder"];
/** A cluster's name: the scene file declares them (the spike called them lanes; cue sheets still say `lane:`). */
export type ClusterName = string;
export type LaneName = ClusterName;
/** The jobs a cluster can be asked for: families of aims (docs/RIG-DESIGN.md, "Jobs"), plus the two of
 *  docs/SHOW-LANGUAGE.md: `blinder` aims every head at the active camera's position (no family: the camera track
 *  decides), `focus` at a named point in the air the scene's `jobs` block declares as `focus:<name>` (a cue asks
 *  for `focus:<name>`; a cluster lists `focus` to say it may). */
export type Job = "at-stage" | "over-crowd" | "sky" | "cross-room" | "floor" | "blinder" | "focus";
export const JOBS: readonly Job[] = ["at-stage", "over-crowd", "sky", "cross-room", "floor", "blinder", "focus"];
/** The jobs that take an aim family in the scene file (the five of the design doc). */
export const FAMILY_JOBS: readonly Job[] = ["at-stage", "over-crowd", "sky", "cross-room", "floor"];
/** What a cue may ask for: a job, or a focus point by name. */
export type JobName = Job | `focus:${string}`;
/** The job behind a job name (`focus:air` is the `focus` job). */
export function jobOf(name: string): Job | undefined {
  if ((JOBS as readonly string[]).includes(name)) return name as Job;
  if (name.startsWith("focus:") && name.length > 6) return "focus";
  return undefined;
}
/** The focus points the loaded scene declares, by name (without the `focus:` prefix). */
export function focusPoints(): string[] { return Object.keys(JOB_FAMILIES).filter((k) => k.startsWith("focus:")).map((k) => k.slice(6)); }
/** The planner's fixture roles (planner/README.md): the abstract names its cue sheets address. A scene's `roles`
 *  block maps each to its own clusters, groups or classes (rig/scenes/README.md, "Roles"); a scene without the
 *  block binds a role by a cluster or class of the same name. `wall` is not a role here: the LED surface is
 *  addressed by the `wall` action, not bound. The list is the rig's half of the planner contract. */
export type Role = "truss" | "deck" | "floor" | "towers" | "wash" | "laser";
export const ROLE_NAMES: readonly Role[] = ["truss", "deck", "floor", "towers", "wash", "laser"];
/** The mirror rule of a cluster: every member is the left of a mirrored pair, every member sits on the axis,
 *  or the members are pairs with the last one on the axis. */
export type Mirror = "pairs" | "centre" | "pairs+centre";

/** A mount frame: `up` is the pan axis, `fwd` is the beam direction at pan 0 / tilt 90, `right` is the
 *  direction a positive pan turns the beam toward (always inward, toward the centre axis, for the left member). */
export interface Frame { right: V3; up: V3; fwd: V3 }

/** Laser fan parameters a mount carries: beams per fan and the beam radius (m) that the haze sees. */
export interface LaserSpec { beams: number; width: number }
/** The pose a pair holds before its first cue. */
export interface Home { pan: number; tilt: number; zoom: number }

/** A job's aim family: beams converge on a point, or run parallel along a direction. Both are given for the
 *  left member of a pair; the right member aims at the mirror image (x negated), exact by construction. */
export type JobFamily = { point: V3; direction?: undefined } | { direction: V3; point?: undefined };

export interface ClusterDef {
  name: ClusterName;
  cls: FixtureClass;
  mirror: Mirror;
  jobs: Job[];
  /** the cluster's own aim families, over the scene's (a back-of-house truss whose `over-crowd` runs toward the
   *  stage instead of converging on the house point beneath it) */
  families: Partial<Record<Job, JobFamily>>;
  pairs: PairDef[];
}

export interface PairDef {
  id: string;
  lane: ClusterName;        // the cluster's name
  cls: FixtureClass;
  index: number;            // 0 = outermost pair; a centre head is the last index of its cluster
  w: number;                // fan weight: outer pair 1, inward pairs smaller, centre 0
  centre: boolean;
  pos: V3;                  // left (or centre) member position; the right member is at (-x, y, z)
  frame: Frame;             // left member's frame; the right member's is mirrorFrame(frame)
  home: Home;
  laser?: LaserSpec;        // laser pairs only
  heads: number[];          // global head ids: [left, right] or [centre]
  /** the rig drives it itself (a cluster marked `own`: the band's follow spots); no group or class selects it */
  own?: boolean;
}

export interface HeadDef { id: number; pair: PairDef; side: 1 | -1 | 0; pos: V3; frame: Frame }

export interface Slew { pan: number; tilt: number; zoom: number; accelTime: number }
export interface Beam { minAngle: number; maxAngle: number; edge: number; power: number }

/** Per-class motion limits (degrees per second) and the time a move spends accelerating + decelerating.
 *  Large/heavy classes move slower ("mechanical honesty"); a beam fixture is a small light head and slews faster
 *  than a spot; lasers are galvo scanners, near-instant.
 *  A scene's `classes` block may override fields; SLEW is the live table, SLEW_DEFAULTS the code's. */
export const SLEW_DEFAULTS: Readonly<Record<FixtureClass, Readonly<Slew>>> = {
  spot: { pan: 200, tilt: 160, zoom: 40, accelTime: 0.25 },
  beam: { pan: 300, tilt: 240, zoom: 80, accelTime: 0.18 },
  wash: { pan: 120, tilt: 100, zoom: 30, accelTime: 0.35 },
  laser: { pan: 1500, tilt: 1500, zoom: 1500, accelTime: 0.02 },
  // fixed units in practice: a strobe bar on a yoke-less bracket, a blinder unit on a heavy tilt bracket; a sheet
  // that aims them pays a wash's slew, and the blinder job is how they point at the camera
  strobe: { pan: 120, tilt: 100, zoom: 30, accelTime: 0.35 },
  blinder: { pan: 120, tilt: 100, zoom: 30, accelTime: 0.35 },
};
export const SLEW: Record<FixtureClass, Slew> = Object.fromEntries(FIXTURE_CLASSES.map((c) => [c, { ...SLEW_DEFAULTS[c] }])) as Record<FixtureClass, Slew>;

/** Beam angle (full cone, degrees) each class opens to, the soft-edge fraction of the cone, and power.
 *  The beam class is 2 to 4 degrees with a hard edge (0.9 of the cone is core; the froxel pass still softens the
 *  last two columns) at 1.2 of a spot's power: per steradian that is several times a 10 degree spot, a thin white
 *  shaft that reads over the spots without carrying their total light. */
export const BEAM_DEFAULTS: Readonly<Record<FixtureClass, Readonly<Beam>>> = {
  spot: { minAngle: 6, maxAngle: 30, edge: 0.75, power: 1.0 },
  beam: { minAngle: 2, maxAngle: 4, edge: 0.9, power: 1.2 },
  wash: { minAngle: 40, maxAngle: 60, edge: 0.35, power: 3.0 },
  laser: { minAngle: 0, maxAngle: 60, edge: 1, power: 0 },
  // a strobe cell: a 10 degree white beam at 2.5 of a spot's power (per steradian two and a half spots, for the
  // instant it is on); a blinder: a 70 degree warm cone at 4 of a spot's power (per steradian a twelfth of a 10
  // degree spot, over forty-seven times the solid angle: a broad wall of light, not a beam)
  strobe: { minAngle: 10, maxAngle: 10, edge: 0.6, power: 2.5 },
  blinder: { minAngle: 70, maxAngle: 70, edge: 0.3, power: 4.0 },
};
export const BEAM: Record<FixtureClass, Beam> = Object.fromEntries(FIXTURE_CLASSES.map((c) => [c, { ...BEAM_DEFAULTS[c] }])) as Record<FixtureClass, Beam>;

/** The pose a cluster holds before its first cue when the scene gives none. */
export const HOME_DEFAULTS: Readonly<Record<FixtureClass, Readonly<Home>>> = {
  spot: { pan: 0, tilt: 30, zoom: 10 },
  beam: { pan: 0, tilt: 30, zoom: 3 },
  wash: { pan: 0, tilt: 25, zoom: 50 },
  laser: { pan: 0, tilt: 80, zoom: 0 },
  strobe: { pan: 0, tilt: 75, zoom: 10 },
  blinder: { pan: 0, tilt: 70, zoom: 70 },
};

/** The most beams one laser fan can be asked for (sizes the shared beam buffer and the emitter mesh). */
export const LASER_MAX_BEAMS = 24;

/** The two analytic occluders the beams and the haze know: the floor plane and the LED wall's rectangle
 *  (`wallHalfW` < 0 = no wall), plus the apron line. Filled from the scene's `stage` block. */
export interface StageDef { floorY: number; apronZ: number; wallZ: number; wallHalfW: number; wallBottom: number; wallTop: number }
export const STAGE: StageDef = { floorY: 0, apronZ: 2, wallZ: -12, wallHalfW: 14, wallBottom: 0.6, wallTop: 9.6 };

/** The crowd, two ways. For the haze it is a box over the house floor, |x| < halfW, zFrom < z < zTo, floor < y < top,
 *  inside which nothing scatters. For a beam it is what is drawn. Since 2026-11-11 that is a sea of people (`style`
 *  "figures", crowd.ts: thousands of instanced low-poly figures; the owner on Get Lucky, 2026-11-10: "a more high
 *  fidelity crowd that looks more like a sea of people instead of like a bumpy landscape"): a beam stops on the figure
 *  it meets, as the vertex shader moves it this frame (`motion`), or on the floor between them (a landing in the crowd
 *  all the same), and the box's top is the figures' mean shoulder height. The old mass (`style` "lumps", `?crowd=lumps`
 *  for comparing): the `crowd` piece's lumpy top (`height` over the floor with +-`variation` of value noise at `cell`
 *  metres, sampled on the grid `field` holds, exactly the vertices scene.ts draws) skirted down to the floor at the
 *  box's four edges, the box's top its mean height. Until 2026-11-09 a beam stopped where it entered the box, as much
 *  as 0.22 m above a dip in the heads and with nothing drawn at its end, so a beam aimed down at the crowd looked cut
 *  off in mid-air (docs/SHOW-LANGUAGE.md decision 12). `on` false = no crowd (the default scene): the froxel kernel is
 *  compiled without the test. */
export type CrowdStyle = "figures" | "lumps";
export interface CrowdDef { on: boolean; style: CrowdStyle; halfW: number; zFrom: number; zTo: number; top: number; variation: number; cell: number; field: CrowdField | null; figures: CrowdFigures | null; motion: CrowdMotion;
  /** the club's balcony's crowd (2026-12-07, venue life: crowd.ts placeBalcony), moving with the floor's, a beam
   *  stopping on it as on the floor's; none without a club's balcony */
  balcony: CrowdFigures | null }
export const CROWD: CrowdDef = { on: false, style: "figures", halfW: 0, zFrom: 0, zTo: 0, top: 0, variation: 0, cell: 0, field: null, figures: null, motion: stillMotion(), balcony: null };

/** The crowd's drawn top as a grid: (nx + 1) x (nz + 1) vertex heights, index i * (nz + 1) + j for the vertex at
 *  x = -halfW + (i / nx) 2 halfW, z = zFrom + (j / nz) (zTo - zFrom); each cell is the two triangles (i,j)(i,j+1)(i+1,j)
 *  and (i+1,j)(i,j+1)(i+1,j+1), the mesh's own split. `maxTop` is the highest vertex. */
export interface CrowdField { halfW: number; zFrom: number; zTo: number; floorY: number; nx: number; nz: number; heights: Float64Array; maxTop: number }
/** The crowd mesh's vertex spacing (m). */
export const CROWD_STEP = 0.4;

/** The crowd's lumps: `height` over the floor with +-`variation` of two-octave value noise at `cell` metres,
 *  deterministic (the same lumps every run), sampled one vertex per CROWD_STEP. The mesh (scene.ts) and the beams'
 *  stop (beamEnd) both read this grid, so a beam ends on the drawn heads to the float. */
export function crowdLumps(floorY: number, height: number, variation: number, cell: number): (x: number, z: number) => number {
  const hash = (i: number, j: number) => { const x = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return x - Math.floor(x); };
  const smooth = (t: number) => t * t * (3 - 2 * t);
  const vnoise = (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z), fx = smooth(x - i), fz = smooth(z - j);
    return (hash(i, j) * (1 - fx) + hash(i + 1, j) * fx) * (1 - fz) + (hash(i, j + 1) * (1 - fx) + hash(i + 1, j + 1) * fx) * fz;
  };
  const h = (x: number, z: number) => {
    const n = (vnoise(x / cell, z / cell) - 0.5) * 1.4 + (vnoise((x / cell) * 2.3 + 7.1, (z / cell) * 2.3 + 3.7) - 0.5) * 0.6;
    return floorY + height + variation * Math.max(-1, Math.min(1, n));
  };
  return h;
}

/** The crowd mesh's grid size for a footprint: cells across and deep. */
export function crowdGrid(halfW: number, zFrom: number, zTo: number): [number, number] {
  return [Math.max(2, Math.round((halfW * 2) / CROWD_STEP)), Math.max(2, Math.round((zTo - zFrom) / CROWD_STEP))];
}

export function crowdField(halfW: number, zFrom: number, zTo: number, floorY: number, height: number, variation: number, cell: number): CrowdField {
  const [nx, nz] = crowdGrid(halfW, zFrom, zTo);
  const h = crowdLumps(floorY, height, variation, cell);
  const heights = new Float64Array((nx + 1) * (nz + 1));
  let maxTop = -Infinity;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
    const x = -halfW + (i / nx) * halfW * 2, z = zFrom + (j / nz) * (zTo - zFrom);
    const y = h(x, z);
    heights[i * (nz + 1) + j] = y;
    if (y > maxTop) maxTop = y;
  }
  return { halfW, zFrom, zTo, floorY, nx, nz, heights, maxTop };
}

/** The height of the crowd's drawn top at (x, z), on the mesh's triangles (NaN outside the footprint). */
export function crowdHeightAt(f: CrowdField, x: number, z: number): number {
  let gx = ((x + f.halfW) / (2 * f.halfW)) * f.nx, gz = ((z - f.zFrom) / (f.zTo - f.zFrom)) * f.nz;
  if (!(gx >= -1e-6 && gx <= f.nx + 1e-6 && gz >= -1e-6 && gz <= f.nz + 1e-6)) return NaN;
  gx = Math.max(0, Math.min(f.nx, gx)); gz = Math.max(0, Math.min(f.nz, gz));   // a point on an edge, to the float
  const i = Math.min(f.nx - 1, Math.floor(gx)), j = Math.min(f.nz - 1, Math.floor(gz));
  const u = gx - i, v = gz - j, H = f.heights, s = f.nz + 1;
  const ha = H[i * s + j], hb = H[(i + 1) * s + j], hc = H[i * s + j + 1], hd = H[(i + 1) * s + j + 1];
  return u + v <= 1 ? ha + (hb - ha) * u + (hc - ha) * v : hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
}

/** A camera preset: where it stands, what it looks at, how tall its picture is (degrees). And how it may travel (the
 *  owner, 2026-11-21, of wide shots held 20 to 30 s: "we don't want to jump around TOO much so that we can still see the
 *  cool shows fully, but we also don't want to just sit on a static camera"): `track`, the two ends of a dolly track it
 *  runs along (half a track from `pos` to each end; an end at `pos` is a half it does not have), and `crane`, how far
 *  it may rise (metres; below zero, how far it may come down). Its look stays on `look` wherever it travels: a move
 *  along the track swings the picture round what it looks at, a crane's tilts it. */
export interface CameraPreset { pos: V3; look: V3; fov?: number; track?: [V3, V3]; crane?: number }
/** The scene's camera presets by name (the cue sheet's `camera` cues and the number keys name them). */
export const CAMERA_PRESETS: Record<string, CameraPreset> = {};
/** Where a preset's camera stands `track` of the way along its dolly track (-1 the first end, 0 its own place, 1 the
 *  second), `lift` of the way up its crane (0 to 1), and from there `toward` of the way to what it looks at (a push in). */
export function cameraPlace(cam: CameraPreset, toward = 0, track = 0, lift = 0): V3 {
  const end = cam.track ? cam.track[track < 0 ? 0 : 1] : cam.pos, s = cam.track ? Math.min(1, Math.abs(track)) : 0;
  const base: V3 = [cam.pos[0] + s * (end[0] - cam.pos[0]), cam.pos[1] + s * (end[1] - cam.pos[1]) + Math.max(0, Math.min(1, lift)) * (cam.crane ?? 0), cam.pos[2] + s * (end[2] - cam.pos[2])];
  return [base[0] + toward * (cam.look[0] - base[0]), base[1] + toward * (cam.look[1] - base[1]), base[2] + toward * (cam.look[2] - base[2])];
}

// ---------------------------------------------------------------------------------------------------------
// The loaded rig. Filled in place by installRig() so every module that imported these arrays sees the scene.

export const RIG = { name: "" };
/** The band on the stage, what a beam stops on (band-solids.ts): set by the page once it has built the band, its players'
 *  bodies kept current each frame; none until then (a scene's load clears it). */
export const BAND: { solids: Solids | null } = { solids: null };
/** The club round the crowd, what a beam stops on there (venue life, 2026-12-07): the balcony's slabs, fronts and rails
 *  and the stairs (hall.ts hallSolids), and the club's people where they stand this frame (staff.ts staffBodies); set by
 *  the page once it has built the hall, none in the shed (a scene's load clears them). */
export const VENUE: { hall: Solids | null; people: Bodies | null } = { hall: null, people: null };
export const CLUSTERS = new Map<ClusterName, ClusterDef>();
export const PAIRS: PairDef[] = [];
export const HEADS: HeadDef[] = [];
export const LANE_PAIRS = new Map<ClusterName, PairDef[]>();
export const SPOT_HEADS: HeadDef[] = [];
export const BEAM_HEADS: HeadDef[] = [];
export const WASH_HEADS: HeadDef[] = [];
export const LASER_HEADS: HeadDef[] = [];
export const STROBE_HEADS: HeadDef[] = [];
export const BLINDER_HEADS: HeadDef[] = [];
/** The cone lights of the froxel pass: spots, then beams, then washes, then strobes, then blinders (lasers go in
 *  as cylinders, see lights.ts). A scene without the last two keeps the order it had. */
export const FOG_HEADS: HeadDef[] = [];
/** The scene's aim families by job (the five family jobs) and by focus point (`focus:<name>`). */
export const JOB_FAMILIES: Record<string, JobFamily> = {};
/** The scene's role map, resolved: each planner role to the pairs (and the clusters) it drives in this scene.
 *  Empty when the scene has no `roles` block (roles then bind by cluster and class names). */
export interface RoleDef { role: Role; entries: string[]; clusters: ClusterName[]; cls: FixtureClass; pairs: PairDef[] }
export const ROLE_MAP = new Map<Role, RoleDef>();

/** One cluster as the loader hands it over: validated, frames built, laser specs resolved per member. */
export interface MemberSpec { pos: V3; frame: Frame; laser?: LaserSpec }
export interface ClusterSpec {
  name: ClusterName; cls: FixtureClass; mirror: Mirror;
  /** left-member positions outer first (x < 0); for "pairs+centre" the centre member (x = 0) last;
   *  for "centre" every member on the axis */
  members: MemberSpec[];
  home: Home;
  jobs: Job[];
  /** the cluster's own aim families (optional; over the scene's for the jobs it lists) */
  families?: Partial<Record<Job, JobFamily>>;
  /** the rig drives it itself: no selector group or class takes it, only its name */
  own?: boolean;
}

function copyFamily(fam: JobFamily): JobFamily { return fam.point ? { point: [...fam.point] } : { direction: [...fam.direction] }; }

export interface RigBuild {
  clusters: ClusterDef[]; pairs: PairDef[]; heads: HeadDef[];
}

/** Build clusters, pairs and heads from specs (pure; installRig() makes the result the live rig). */
export function buildClusters(specs: ClusterSpec[]): RigBuild {
  const clusters: ClusterDef[] = [];
  const pairs: PairDef[] = [];
  const heads: HeadDef[] = [];
  for (const spec of specs) {
    const families: ClusterDef["families"] = {};
    for (const [job, fam] of Object.entries(spec.families ?? {})) if (fam) families[job as Job] = copyFamily(fam);
    const cluster: ClusterDef = { name: spec.name, cls: spec.cls, mirror: spec.mirror, jobs: [...spec.jobs], families, pairs: [] };
    const nSpread = spec.mirror === "pairs" ? spec.members.length : spec.mirror === "pairs+centre" ? spec.members.length - 1 : 0;
    spec.members.forEach((m, index) => {
      const centre = spec.mirror === "centre" || (spec.mirror === "pairs+centre" && index === spec.members.length - 1);
      const pair: PairDef = {
        id: `${spec.name}:${index}`, lane: spec.name, cls: spec.cls, index, centre,
        w: centre ? 0 : (nSpread - index) / nSpread,
        pos: m.pos, frame: m.frame, home: { ...spec.home }, laser: m.laser ? { ...m.laser } : undefined, heads: [],
        ...(spec.own ? { own: true } : {}),
      };
      if (centre) {
        pair.heads.push(heads.length);
        heads.push({ id: heads.length, pair, side: 0, pos: m.pos, frame: m.frame });
      } else {
        pair.heads.push(heads.length);
        heads.push({ id: heads.length, pair, side: 1, pos: m.pos, frame: m.frame });
        pair.heads.push(heads.length);
        heads.push({ id: heads.length, pair, side: -1, pos: [-m.pos[0], m.pos[1], m.pos[2]], frame: mirrorFrame(m.frame) });
      }
      cluster.pairs.push(pair);
      pairs.push(pair);
    });
    clusters.push(cluster);
  }
  return { clusters, pairs, heads };
}

export interface RigInstall {
  name: string;
  stage: StageDef;
  /** the crowd occluder, or null for none */
  crowd?: { style?: CrowdStyle; arms?: boolean; /** false: the grey crowd, as it was (`?variety=0`) */ variety?: boolean; halfW: number; zFrom: number; zTo: number; top: number; height: number; variation: number; cell: number; seed?: number } | null;
  /** the club's balcony, where the hall is a club's (scene-loader.ts): a crowd of its own stands on it */
  balcony?: BalconyArea | null;
  classes?: Partial<Record<FixtureClass, { slew?: Partial<Slew>; beam?: Partial<Beam> }>>;
  jobs: Record<string, JobFamily>;
  cameras: Record<string, CameraPreset>;
  /** the scene's role map: planner role -> selectors (cluster names, cluster:<name>, classes, class:<c>, groups),
   *  validated by the loader; resolved to pairs here once the clusters are installed */
  roles?: Partial<Record<Role, string[]>>;
  build: RigBuild;
}

/** Make a build the live rig: every exported container is emptied and refilled in place, the class tables reset
 *  to the code's defaults and overridden by the scene's, so a second install replaces the first completely. */
export function installRig(r: RigInstall): void {
  RIG.name = r.name;
  BAND.solids = null; VENUE.hall = null; VENUE.people = null;
  Object.assign(STAGE, r.stage);
  CROWD.motion = stillMotion();
  if (r.crowd && (r.crowd.style ?? "figures") === "figures") {
    const c = r.crowd;
    // nobody stands where a camera is held in the crowd (a preset inside the footprint below 3.2 m: the crowd and low
    // cameras): a figure there would fill the lens
    const clear = Object.values(r.cameras).filter((p) => Math.abs(p.pos[0]) < c.halfW && p.pos[2] > c.zFrom && p.pos[2] < c.zTo && p.pos[1] < r.stage.floorY + 3.2).map((p) => ({ x: p.pos[0], z: p.pos[2], r: 1.0 }));
    const figures = placeFigures(c.halfW, c.zFrom, c.zTo, r.stage.floorY, { seed: c.seed, clear, arms: c.arms });
    // each figure's colours and its hair, from a stream of their own (crowd-look.ts): the crowd's variety
    if (c.variety !== false) dressFigures(figures.figures, c.seed);
    // the balcony's crowd, clear of a camera that stands on the balcony (the side and corner cameras)
    let balcony: CrowdFigures | null = null;
    if (r.balcony) {
      const b = r.balcony, on = (p: { pos: number[] }) => p.pos[1] > b.y && p.pos[1] < b.y + 3 && (Math.abs(p.pos[0]) > b.halfW - b.side || p.pos[2] > b.zTo - b.back);
      // (a camera's platform: nobody within 1.6 m, nor within 5 m before it, 55 degrees either side of its way)
      const view = (p: { pos: number[]; look: number[] }) => { const dx = p.look[0] - p.pos[0], dz = p.look[2] - p.pos[2], l = Math.hypot(dx, dz) || 1; return { dx: dx / l, dz: dz / l, reach: 5, cos: Math.cos((55 * Math.PI) / 180) }; };
      balcony = placeBalcony(b, { seed: c.seed, clear: Object.values(r.cameras).filter(on).map((p) => ({ x: p.pos[0], z: p.pos[2], r: 1.6, view: view(p) })), arms: c.arms });
      if (c.variety !== false) dressFigures(balcony.figures, (c.seed ?? 7) * 31 + 5);
    }
    Object.assign(CROWD, { on: true, style: "figures", halfW: c.halfW, zFrom: c.zFrom, zTo: c.zTo, top: r.stage.floorY + figures.shoulder, variation: 0, cell: 0, field: null, figures, balcony });
  } else if (r.crowd) {
    const c = r.crowd;
    Object.assign(CROWD, { on: true, style: "lumps", halfW: c.halfW, zFrom: c.zFrom, zTo: c.zTo, top: c.top, variation: c.variation, cell: c.cell, field: crowdField(c.halfW, c.zFrom, c.zTo, r.stage.floorY, c.height, c.variation, c.cell), figures: null, balcony: null });
  } else Object.assign(CROWD, { on: false, style: "figures", halfW: 0, zFrom: 0, zTo: 0, top: 0, variation: 0, cell: 0, field: null, figures: null, balcony: null });
  for (const cls of FIXTURE_CLASSES) {
    Object.assign(SLEW[cls], SLEW_DEFAULTS[cls], r.classes?.[cls]?.slew ?? {});
    Object.assign(BEAM[cls], BEAM_DEFAULTS[cls], r.classes?.[cls]?.beam ?? {});
  }
  for (const k of Object.keys(JOB_FAMILIES)) delete JOB_FAMILIES[k];
  for (const [job, fam] of Object.entries(r.jobs)) if (fam) JOB_FAMILIES[job] = copyFamily(fam);
  for (const k of Object.keys(CAMERA_PRESETS)) delete CAMERA_PRESETS[k];
  for (const [name, p] of Object.entries(r.cameras)) CAMERA_PRESETS[name] = { pos: [...p.pos], look: [...p.look], fov: p.fov, ...(p.track ? { track: [[...p.track[0]], [...p.track[1]]] as [V3, V3] } : {}), ...(p.crane !== undefined ? { crane: p.crane } : {}) };
  CLUSTERS.clear(); LANE_PAIRS.clear();
  PAIRS.length = 0; HEADS.length = 0; SPOT_HEADS.length = 0; BEAM_HEADS.length = 0; WASH_HEADS.length = 0; LASER_HEADS.length = 0; STROBE_HEADS.length = 0; BLINDER_HEADS.length = 0; FOG_HEADS.length = 0;
  for (const c of r.build.clusters) { CLUSTERS.set(c.name, c); LANE_PAIRS.set(c.name, c.pairs); }
  PAIRS.push(...r.build.pairs);
  HEADS.push(...r.build.heads);
  SPOT_HEADS.push(...HEADS.filter((h) => h.pair.cls === "spot"));
  BEAM_HEADS.push(...HEADS.filter((h) => h.pair.cls === "beam"));
  WASH_HEADS.push(...HEADS.filter((h) => h.pair.cls === "wash"));
  LASER_HEADS.push(...HEADS.filter((h) => h.pair.cls === "laser"));
  STROBE_HEADS.push(...HEADS.filter((h) => h.pair.cls === "strobe"));
  BLINDER_HEADS.push(...HEADS.filter((h) => h.pair.cls === "blinder"));
  FOG_HEADS.push(...SPOT_HEADS, ...BEAM_HEADS, ...WASH_HEADS, ...STROBE_HEADS, ...BLINDER_HEADS);
  ROLE_MAP.clear();
  for (const role of ROLE_NAMES) {
    const entries = r.roles?.[role];
    if (!entries) continue;
    const pairs: PairDef[] = [];
    const clusters: ClusterName[] = [];
    // the loader has checked every entry names something in the scene and that one class serves the role
    for (const e of entries) for (const p of resolveSelector(e, { roles: false }).pairs) {
      if (pairs.includes(p)) continue;
      pairs.push(p);
      if (!clusters.includes(p.lane)) clusters.push(p.lane);
    }
    ROLE_MAP.set(role, { role, entries: [...entries], clusters, cls: pairs[0]?.cls ?? "spot", pairs });
  }
}

// ---------------------------------------------------------------------------------------------------------
// Selectors: what a cue's `fixtures` entry may name, resolved against the live scene (rig/scenes/README.md,
// "Binding"). A bare name is a group first, then a role of the scene's role map, then a cluster, then a class.

/** A fixture selector that names nothing in the loaded scene. */
export class UnknownFixtureError extends Error {
  constructor(public selector: string, detail: string) {
    super(`unknown fixture selector "${selector}": ${detail}`);
    this.name = "UnknownFixtureError";
  }
}

export const SELECTOR_GROUPS = ["all", "spots", "beams", "washes", "lasers", "strobes", "blinders"] as const;
export const SELECTOR_FORMS = "all | spots | beams | washes | lasers | strobes | blinders | <role> | <cluster> | <class> | role:<role> | cluster:<name>[:even|odd|outer|centre|sides] | pair:<cluster>:<i> | class:<class>";

/** What a selector resolved to: its pairs, and the role when it went through the scene's role map (a cluster of
 *  a role that cannot do a job asked of the role holds its aim with a warning instead of failing the sheet). */
export interface Selection { pairs: PairDef[]; role?: Role }

const describeNames = () => `scene "${RIG.name}" has ${ROLE_MAP.size ? `roles ${[...ROLE_MAP.keys()].join(", ")}; ` : "no role map; "}clusters ${[...CLUSTERS.keys()].join(", ")}; classes ${FIXTURE_CLASSES.join(", ")}`;

/** Expand a fixture selector against the loaded scene. Throws UnknownFixtureError for anything it cannot name.
 *  `roles: false` skips the role map (the loader resolving the map's own entries). */
export function resolveSelector(sel: string, opts: { roles?: boolean } = {}): Selection {
  const useRoles = opts.roles !== false;
  // (a group or a class: the sheet's pairs, never one the rig drives itself)
  const ofClass = (cls: FixtureClass) => PAIRS.filter((p) => p.cls === cls && !p.own);
  if (sel === "all" || sel === "spots") return { pairs: ofClass("spot") };
  if (sel === "beams") return { pairs: ofClass("beam") };
  if (sel === "washes") return { pairs: ofClass("wash") };
  if (sel === "lasers") return { pairs: ofClass("laser") };
  if (sel === "strobes") return { pairs: ofClass("strobe") };
  if (sel === "blinders") return { pairs: ofClass("blinder") };
  const parts = sel.split(":");
  if (parts.length === 1) {
    const role = useRoles ? ROLE_MAP.get(sel as Role) : undefined;
    if (role) return { pairs: role.pairs, role: role.role };
    const pairs = LANE_PAIRS.get(sel);
    if (pairs) return { pairs };
    if ((FIXTURE_CLASSES as readonly string[]).includes(sel)) return { pairs: ofClass(sel as FixtureClass) };
    const roleHint = (ROLE_NAMES as readonly string[]).includes(sel) ? ` (the planner's role "${sel}" is not in this scene's role map)` : "";
    throw new UnknownFixtureError(sel, `${describeNames()}; nothing is called "${sel}"${roleHint}`);
  }
  if (parts[0] === "role") {
    const role = ROLE_MAP.get(parts[1] as Role);
    if (!role) throw new UnknownFixtureError(sel, `${describeNames()}; no role "${parts[1]}"`);
    return { pairs: role.pairs, role: role.role };
  }
  if (parts[0] === "lane" || parts[0] === "cluster") {
    const pairs = LANE_PAIRS.get(parts[1]);
    if (!pairs) throw new UnknownFixtureError(sel, `scene "${RIG.name}" has no cluster "${parts[1]}"`);
    const f = parts[2];
    if (f === undefined || f === "") return { pairs };
    if (f === "even") return { pairs: pairs.filter((p) => p.index % 2 === 0) };
    if (f === "odd") return { pairs: pairs.filter((p) => p.index % 2 === 1) };
    if (f === "outer") return { pairs: pairs.filter((p) => p.index === 0) };
    if (f === "centre") return { pairs: pairs.filter((p) => p.centre) };
    if (f === "sides") return { pairs: pairs.filter((p) => !p.centre) };
    throw new UnknownFixtureError(sel, `unknown member filter "${f}" (even, odd, outer, centre, sides)`);
  }
  if (parts[0] === "pair") {
    const pairs = LANE_PAIRS.get(parts[1]);
    if (!pairs) throw new UnknownFixtureError(sel, `scene "${RIG.name}" has no cluster "${parts[1]}"`);
    const p = pairs.find((q) => q.index === Number(parts[2]));
    if (!p) throw new UnknownFixtureError(sel, `cluster "${parts[1]}" has pairs 0..${pairs.length - 1}`);
    return { pairs: [p] };
  }
  if (parts[0] === "class") {
    if (!(FIXTURE_CLASSES as readonly string[]).includes(parts[1])) throw new UnknownFixtureError(sel, `classes are ${FIXTURE_CLASSES.join(", ")}`);
    return { pairs: ofClass(parts[1] as FixtureClass) };
  }
  throw new UnknownFixtureError(sel, `not a selector form (${SELECTOR_FORMS})`);
}

/** The pairs a selector names (resolveSelector without the role). */
export function selectPairs(sel: string): PairDef[] { return resolveSelector(sel).pairs; }

// ---------------------------------------------------------------------------------------------------------
// Frames and beams.

export function mirrorFrame(f: Frame): Frame {
  return {
    right: [-f.right[0], f.right[1], f.right[2]],
    up: [-f.up[0], f.up[1], f.up[2]],
    fwd: [-f.fwd[0], f.fwd[1], f.fwd[2]],
  };
}

/** A mount frame for a left-side fixture anywhere in the room, from its pan axis and its beam direction at
 *  pan 0 / tilt 90 (`fwd` is made orthogonal to `up`). `right` is `up x fwd` flipped so that a positive pan turns
 *  inward (toward +x for the left member); when `right` has no x component (a mount whose pan sweeps in a plane
 *  across the axis, like a head on a portal leg) the flip makes its first non-zero component positive instead,
 *  so positive pan turns up for a leg mount. The right member's frame is the mirror image as for every pair. */
export function mountFrame(up: V3, fwd: V3): Frame {
  const u = new Vector3(...up).normalize();
  const f = new Vector3(...fwd);
  f.sub(u.clone().multiplyScalar(f.dot(u))).normalize();
  const r = new Vector3().crossVectors(u, f);
  const lead = r.x !== 0 ? r.x : r.y !== 0 ? r.y : r.z;
  if (lead < 0) r.negate();
  return { right: [r.x, r.y, r.z], up: [u.x, u.y, u.z], fwd: [f.x, f.y, f.z] };
}

const DEG = Math.PI / 180;

/** Beam direction for a frame: local (sin t sin p, cos t, sin t cos p) mapped through (right, up, fwd).
 *  tilt 0 = along the pan axis (straight up for a standing head, straight down for a hanging one),
 *  tilt 90 / pan 0 = along `fwd`, positive pan turns toward `right` (inward). */
export function beamDir(frame: Frame, panDeg: number, tiltDeg: number, out: Vector3): Vector3 {
  const p = panDeg * DEG, t = tiltDeg * DEG;
  const lx = Math.sin(t) * Math.sin(p), ly = Math.cos(t), lz = Math.sin(t) * Math.cos(p);
  return out.set(
    frame.right[0] * lx + frame.up[0] * ly + frame.fwd[0] * lz,
    frame.right[1] * lx + frame.up[1] * ly + frame.fwd[1] * lz,
    frame.right[2] * lx + frame.up[2] * ly + frame.fwd[2] * lz,
  );
}

/** The drawn fixture (scene.ts): the yoke's pivot sits HEAD_PIVOT metres from the mount point along the mount's up
 *  axis, and the lens HEAD_LENS metres from the pivot along the beam. */
export const HEAD_PIVOT = 0.36, HEAD_LENS = 0.235;

/** Where a head's light leaves it: the centre of its lens, `pos + up * HEAD_PIVOT + dir * HEAD_LENS` for the aim
 *  direction `dir`. Every beam starts here (the haze cones, the froxel lights, the laser cores), so a beam leaves
 *  the drawn lens at any pan and tilt. (Until 2026-11-08 the beams started at the mount point itself, 0.36 m behind
 *  the pivot, so a beam aimed sideways left its fixture a third of a metre off the lens: below the standing
 *  portal-top lasers, above the hanging upstage spots; the owner saw it on the Becoming Insane target show.) */
export function emitterPos(head: { pos: readonly number[]; frame: Frame }, dir: Vector3, out: Vector3): Vector3 {
  const u = head.frame.up;
  return out.set(
    head.pos[0] + u[0] * HEAD_PIVOT + dir.x * HEAD_LENS,
    head.pos[1] + u[1] * HEAD_PIVOT + dir.y * HEAD_LENS,
    head.pos[2] + u[2] * HEAD_PIVOT + dir.z * HEAD_LENS,
  );
}

/** The yoke's tilt axis after a pan: right*cos(p) - fwd*sin(p). */
export function tiltAxis(frame: Frame, panDeg: number, out: Vector3): Vector3 {
  const p = panDeg * DEG, c = Math.cos(p), s = Math.sin(p);
  return out.set(
    frame.right[0] * c - frame.fwd[0] * s,
    frame.right[1] * c - frame.fwd[1] * s,
    frame.right[2] * c - frame.fwd[2] * s,
  );
}

/** What a beam ends on: the floor, the LED wall, the crowd (a figure, or the floor among them; the old mass's drawn surface;
 *  the club's people), the band and its set, the club's balcony and its stairs (`hall`), or nothing in reach (`none`: it
 *  runs to the length cap, out of the room). `normal` is the surface's at the end (zero for `none`). */
export type BeamSurface = "floor" | "wall" | "crowd" | "band" | "hall" | "none";
export interface BeamEnd { len: number; surface: BeamSurface; normal: Vector3 }

/** Where a ray from `origin` along `dir` meets the floor, the LED wall (the wall's rectangle only: a beam aimed over
 *  the wall or past its edge keeps going, there is sky above the portal), the crowd's drawn surface (its figures, or
 *  the old mass's lumpy top or the skirt at its edge, crowdHit), the band and its set, or the club's balcony, its stairs
 *  and its people (VENUE), capped at `maxLen`. Writes `out` and returns it. */
export function beamEnd(origin: Vector3, dir: Vector3, maxLen = 80, out: BeamEnd = { len: 0, surface: "none", normal: new Vector3() }): BeamEnd {
  let len = maxLen;
  let surface: BeamSurface = "none";
  out.normal.set(0, 0, 0);
  if (dir.y < -1e-4) {
    const t = (STAGE.floorY - origin.y) / dir.y;
    if (t < len) { len = t; surface = "floor"; out.normal.set(0, 1, 0); }
  }
  if (dir.z < -1e-4) {
    const t = (STAGE.wallZ - origin.z) / dir.z;
    if (t < len) {
      const y = origin.y + dir.y * t, x = origin.x + dir.x * t;
      if (y <= STAGE.wallTop + 0.3 && Math.abs(x) <= STAGE.wallHalfW + 0.3) { len = t; surface = "wall"; out.normal.set(0, 0, 1); }
    }
  }
  if (CROWD.on && CROWD.figures) {
    // the figures as drawn this frame; a beam that passes between them to the floor lands among their feet, in the crowd
    const t = figuresHit(CROWD.figures, CROWD.motion, origin, dir, len, out.normal);
    if (t < len) { len = t; surface = "crowd"; }
    else if (surface === "floor") {
      const x = origin.x + dir.x * len, z = origin.z + dir.z * len;
      if (Math.abs(x) <= CROWD.halfW && z >= CROWD.zFrom && z <= CROWD.zTo) surface = "crowd";
    }
    // the balcony's crowd as drawn this frame
    if (CROWD.balcony) {
      const tb = figuresHit(CROWD.balcony, CROWD.motion, origin, dir, len, SCRATCH_N);
      if (tb < len) { len = tb; surface = "crowd"; out.normal.copy(SCRATCH_N); }
    }
  } else if (CROWD.on && CROWD.field) {
    const t = crowdHit(CROWD.field, origin, dir, len, out.normal);
    if (t < len) { len = t; surface = "crowd"; }
  }
  // the band and its gear (band-solids.ts): the set's pieces and the players' bodies, where the page has a band
  if (BAND.solids) {
    const t = BAND.solids.hit(origin, dir, len, SCRATCH_N);
    if (t < len) { len = t; surface = "band"; out.normal.copy(SCRATCH_N); }
  }
  // the club's balcony (its slabs, its fronts and their rails) and the stairs up to it, and the club's people
  if (VENUE.hall) {
    const t = VENUE.hall.hit(origin, dir, len, SCRATCH_N);
    if (t < len) { len = t; surface = "hall"; out.normal.copy(SCRATCH_N); }
  }
  if (VENUE.people) {
    const t = VENUE.people.hit(origin, dir, len, SCRATCH_N);
    if (t < len) { len = t; surface = "crowd"; out.normal.copy(SCRATCH_N); }
  }
  if (len < 0.1) len = 0.1;
  out.len = len; out.surface = surface;
  return out;
}

/** beamEnd's length alone. */
export function beamLength(origin: Vector3, dir: Vector3, maxLen = 80): number { return beamEnd(origin, dir, maxLen, SCRATCH_END).len; }
const SCRATCH_END: BeamEnd = { len: 0, surface: "none", normal: new Vector3() };
const SCRATCH_N = new Vector3();

/** The first t in (0, tMax) where the ray o + d t meets the crowd's drawn surface, or Infinity; on a hit the surface
 *  normal goes to `nrm` (the triangle's face normal on the top, the skirt's outward normal on an edge). The ray is
 *  clipped to the footprint's box up to the highest lump, then walks the grid's cells (a 2D DDA in x, z), and in each
 *  cell, on each side of the cell's diagonal, solves where its height meets the triangle's plane: exact on the mesh.
 *  A ray entering through an edge below the surface there hits the skirt. A ray starting under the surface inside the
 *  footprint is left alone (no head stands in the crowd). */
export function crowdHit(f: CrowdField, o: Vector3, d: Vector3, tMax: number, nrm: Vector3): number {
  let t0 = 0, t1 = tMax, entry = -1;   // entry: the slab that set t0 (0 x, 1 y, 2 z)
  const slab = (axis: number, oc: number, dc: number, lo: number, hi: number) => {
    if (Math.abs(dc) < 1e-12) { if (oc < lo || oc > hi) t0 = Infinity; return; }
    let a = (lo - oc) / dc, b = (hi - oc) / dc;
    if (a > b) [a, b] = [b, a];
    if (a > t0) { t0 = a; entry = axis; }
    if (b < t1) t1 = b;
  };
  slab(0, o.x, d.x, -f.halfW, f.halfW);
  slab(1, o.y, d.y, f.floorY, f.maxTop);
  slab(2, o.z, d.z, f.zFrom, f.zTo);
  if (!(t0 <= t1) || t0 >= tMax) return Infinity;
  const s = f.nz + 1, H = f.heights;
  const sx = f.nx / (2 * f.halfW), sz = f.nz / (f.zTo - f.zFrom);
  const gx0 = (o.x + f.halfW) * sx, gz0 = (o.z - f.zFrom) * sz, dgx = d.x * sx, dgz = d.z * sz;
  const surfAt = (t: number) => crowdHeightAt(f, o.x + d.x * t, o.z + d.z * t);
  if (t0 <= 0) { if (o.y < surfAt(0)) return Infinity; }                  // starts inside the footprint: under the heads, left alone
  else if (entry !== 1 && o.y + d.y * t0 < surfAt(t0)) {                    // enters through an edge below the surface: the skirt
    if (entry === 0) nrm.set(o.x + d.x * t0 < 0 ? -1 : 1, 0, 0); else nrm.set(0, 0, o.z + d.z * t0 < (f.zFrom + f.zTo) / 2 ? -1 : 1);
    return t0;
  }
  // the DDA over the cells the segment [t0, t1] crosses
  let ta = Math.max(t0, 0);
  const tIn = ta + Math.min(1e-6, (t1 - ta) / 2);   // the cell just inside the segment's start
  let i = Math.max(0, Math.min(f.nx - 1, Math.floor(gx0 + dgx * tIn))), j = Math.max(0, Math.min(f.nz - 1, Math.floor(gz0 + dgz * tIn)));
  const stepI = dgx > 0 ? 1 : -1, stepJ = dgz > 0 ? 1 : -1;
  const nextT = (g0: number, dg: number, cell: number, step: number) => (Math.abs(dg) < 1e-12 ? Infinity : ((step > 0 ? cell + 1 : cell) - g0) / dg);
  for (let guard = 0; guard < 4 * (f.nx + f.nz) + 8; guard++) {
    const tb = Math.min(t1, nextT(gx0, dgx, i, stepI), nextT(gz0, dgz, j, stepJ));
    // the cell's triangles: u + v <= 1 is (a, c, b), the rest (b, c, d); split [ta, tb] where the ray crosses u + v = 1
    const ha = H[i * s + j], hb = H[(i + 1) * s + j], hc = H[i * s + j + 1], hd = H[(i + 1) * s + j + 1];
    const u0 = gx0 - i, v0 = gz0 - j;                                       // u(t) = u0 + dgx t, v(t) = v0 + dgz t
    const k = dgx + dgz, tDiag = Math.abs(k) < 1e-12 ? Infinity : (1 - u0 - v0) / k;
    const cuts = tDiag > ta && tDiag < tb ? [ta, tDiag, tb] : [ta, tb];
    for (let c = 0; c + 1 < cuts.length; c++) {
      const sa = cuts[c], sb = cuts[c + 1], sm = (sa + sb) / 2;
      const lower = u0 + dgx * sm + v0 + dgz * sm <= 1;
      const plane = (t: number) => { const u = u0 + dgx * t, v = v0 + dgz * t; return lower ? ha + (hb - ha) * u + (hc - ha) * v : hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v); };
      const fa = o.y + d.y * sa - plane(sa), fb = o.y + d.y * sb - plane(sb);
      if (fa > 0 && fb <= 0) {
        const t = sa + (fa / (fa - fb)) * (sb - sa);
        const ddx = lower ? (hb - ha) * sx : -(hc - hd) * sx, ddz = lower ? (hc - ha) * sz : -(hb - hd) * sz;
        nrm.set(-ddx, 1, -ddz).normalize();
        return t;
      }
    }
    if (tb >= t1) break;
    ta = tb;
    const tI = nextT(gx0, dgx, i, stepI), tJ = nextT(gz0, dgz, j, stepJ);
    if (tI <= tJ) i += stepI; else j += stepJ;
    if (i < 0 || i >= f.nx || j < 0 || j >= f.nz) break;
  }
  return Infinity;
}

// ---------------------------------------------------------------------------------------------------------
// Jobs: a job plus a spread resolved into a (pan, tilt) per pair, the first version (rig/scenes/README.md).

export interface Aim { pan: number; tilt: number }

/** The (pan, tilt) that points the LEFT member of `pair` along a family's aim: at the family's point from the
 *  member's position, or along its direction. The right member gets the mirrored beam from the same values.
 *  A centre head keeps pan 0 (it is the axis) and takes only the family's tilt. `spread` is the fan value in
 *  degrees applied by the pair's weight as the `fan` cue parameter is (positive crosses inward). Nothing is
 *  clamped: the cluster's job list is the guard against aims a mount cannot reach. */
export function aimFor(pair: PairDef, family: JobFamily, spread = 0, shape?: AimShape): Aim {
  const d = new Vector3();
  if (family.point) d.set(family.point[0] - pair.pos[0], family.point[1] - pair.pos[1], family.point[2] - pair.pos[2]);
  else d.set(family.direction[0], family.direction[1], family.direction[2]);
  if (d.lengthSq() < 1e-12) return { pan: 0, tilt: 90 };
  d.normalize();
  const f = pair.frame;
  const lx = d.x * f.right[0] + d.y * f.right[1] + d.z * f.right[2];
  const ly = d.x * f.up[0] + d.y * f.up[1] + d.z * f.up[2];
  const lz = d.x * f.fwd[0] + d.y * f.fwd[1] + d.z * f.fwd[2];
  // A centre head keeps pan 0, so its aim is the direction projected into the (up, fwd) plane with a signed tilt:
  // negative tilt points the other way through the pan axis (a hanging truss head reaching upstage at tilt -29
  // instead of pan 180 / tilt 29, which the pinned pan forbids and the slew would pay for).
  const lift = shape?.tiltFan ? shape.tiltFan * tiltWeight(pair, shape) : 0;
  if (pair.centre) return { pan: 0, tilt: Math.atan2(lz, ly) / DEG + lift };
  const tilt = Math.acos(Math.max(-1, Math.min(1, ly))) / DEG;
  const pan = Math.atan2(lx, lz) / DEG;
  return { pan: pan + spread * fanWeight(pair, shape), tilt: tilt + lift };
}

/** How a `fan` is laid along a cluster's row of pairs (the old app's comb, serpent and frozen scatter; the owner,
 *  2026-11-09: its patterns were the more varied). `linear`, the default, weights each pair by its place, the outer
 *  most: a plain spread. `zig` leans neighbouring pairs opposite ways by the whole fan (the outer pair inward for a
 *  positive fan): a criss-cross; `weave` is its other phase, so stepping zig, weave, zig throws every beam through
 *  its neighbour. `wave` lays `cycles` of a sine along each half of the row, a serpent; `phase` (in cycles) moves it
 *  along the row, so stepping the phase is a travelling wave. `scatter` is a frozen chaos: each pair a lean of 0.35
 *  to 1 of the fan in a seeded order, the sign alternating so the row never gathers on one point; another `seed` is
 *  another scatter, and every pair snaps to it together. A pair is one object, so every profile is mirrored by
 *  construction; a centre head stays on the axis.
 *  The tilt takes a profile of its own: `tiltFan` degrees laid as a `dome` (the middle of the row most), a `ridge`
 *  (the edges most) or a `ripple` (`cycles` of a cosine along each half).
 *  `twin` (metres) splits a focus point in two: each side of the row gathers on its own point, that far off the
 *  axis (two mirrored knots; 0 = the one point). */
export type FanProfile = "linear" | "zig" | "weave" | "wave" | "scatter";
export const FAN_PROFILES: readonly FanProfile[] = ["linear", "zig", "weave", "wave", "scatter"];
export type TiltProfile = "dome" | "ridge" | "ripple";
export const TILT_PROFILES: readonly TiltProfile[] = ["dome", "ridge", "ripple"];
export interface AimShape { profile: FanProfile; cycles: number; phase: number; seed: number; twin: number; tiltFan: number; tiltProfile: TiltProfile }

/** How many pairs of a cluster spread (the centre head does not), and a pair's place along its half of the row: near 1
 *  at the outer edge, near 0 at the axis, half a step in from both, so no pair sits on a wave's zero. */
function rowPlace(pair: PairDef): { n: number; u: number } {
  const n = Math.max(1, (LANE_PAIRS.get(pair.lane) ?? []).filter((q) => !q.centre).length);
  return { n, u: pair.centre ? 0 : (n - pair.index - 0.5) / n };
}
/** The weight a pair's pan takes of the fan under a profile (-1..1; `linear`: its own weight). */
export function fanWeight(pair: PairDef, shape?: AimShape): number {
  if (pair.centre) return 0;
  if (!shape || shape.profile === "linear") return pair.w;
  const alt = pair.index % 2 === 0 ? 1 : -1;
  switch (shape.profile) {
    case "zig": return alt;
    case "weave": return -alt;
    case "wave": return Math.sin(2 * Math.PI * (shape.cycles * rowPlace(pair).u + shape.phase));
    case "scatter": return alt * (0.35 + 0.65 * hash01(shape.seed, pair.index));
  }
}
/** A number in [0, 1) from a seed and an index: the same every play. */
function hash01(seed: number, i: number): number {
  let x = (Math.imul(Math.floor(seed) | 0, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b)) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d) >>> 0; x ^= x >>> 12; x = Math.imul(x, 0x297a2d39) >>> 0; x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}
/** The weight a pair's tilt takes of the tilt fan under a tilt profile (0 with no tilt fan). */
export function tiltWeight(pair: PairDef, shape?: AimShape): number {
  if (!shape || !shape.tiltFan) return 0;
  const { u } = rowPlace(pair);
  return shape.tiltProfile === "ridge" ? u : shape.tiltProfile === "ripple" ? Math.cos(2 * Math.PI * shape.cycles * u) : 1 - u;
}

/** aimFor() against the live scene: the pair's cluster must list the job, and the cluster's own family for it
 *  (if any) wins over the scene's. `blinder` aims at `cameraPos` (the active camera at the cue's time; the right
 *  member at its mirror image, exact by construction); `focus:<name>` at the scene's focus point. */
export function jobAim(pair: PairDef, name: JobName, spread = 0, cameraPos?: V3, shape?: AimShape): Aim {
  const cluster = CLUSTERS.get(pair.lane);
  if (!cluster) throw new Error(`pair ${pair.id} belongs to no cluster of scene "${RIG.name}"`);
  const job = jobOf(name);
  if (!job) throw new Error(`"${name}" is not a job (${JOBS.join(", ")}) or a focus point (focus:<name>)`);
  if (!cluster.jobs.includes(job)) throw new Error(`cluster "${cluster.name}" does not do job "${job}" (its jobs: ${cluster.jobs.join(", ") || "none"})`);
  if (job === "blinder") {
    if (!cameraPos) throw new Error(`the blinder job needs the camera's position`);
    return aimFor(pair, { point: cameraPos }, spread, shape);
  }
  if (job === "focus" && name === "focus") throw new Error(`the focus job names its point: focus:<name> (scene "${RIG.name}" has ${focusPoints().join(", ") || "none"})`);
  const family = cluster.families[job] ?? JOB_FAMILIES[name];
  if (!family) throw new Error(job === "focus" ? `scene "${RIG.name}" has no focus point "${name.slice(6)}" (it has ${focusPoints().join(", ") || "none"})` : `scene "${RIG.name}" defines no aim family for job "${job}"`);
  // a twin focus: the left members gather `twin` metres left of the point (the right at its mirror image)
  if (shape?.twin && job === "focus" && family.point && !pair.centre) return aimFor(pair, { point: [family.point[0] - shape.twin, family.point[1], family.point[2]] }, spread, shape);
  return aimFor(pair, family, spread, shape);
}
