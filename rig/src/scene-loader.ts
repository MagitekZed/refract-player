// The scene file (rig/scenes/<name>.json): the house and stage geometry, the set pieces, the fixture clusters
// with their jobs, the aim families, the camera presets. Schema and units in rig/scenes/README.md.
// validateScene() checks a parsed file field by field (errors name the cluster and the field);
// loadScene() validates and makes the scene the live rig (rig.ts containers), returning the file for the
// geometry (scene.ts) and the entry point (main.ts).
import {
  FIXTURE_CLASSES, JOBS, FAMILY_JOBS, ROLE_NAMES, SELECTOR_GROUPS, LASER_MAX_BEAMS, HOME_DEFAULTS, buildClusters, installRig, mountFrame,
  type V3, type FixtureClass, type Job, type JobFamily, type Mirror, type LaserSpec, type Home, type CameraPreset,
  type Slew, type Beam, type ClusterSpec, type MemberSpec, type Role,
} from "./rig";

export const SCENE_SCHEMA = "rig-scene-0.1";

export interface SceneWall { z: number; halfWidth: number; bottom: number; top: number }
export interface SceneStage { floorY: number; apronZ: number; wall: SceneWall | null }
export type Piece =
  | { type: "floor"; size: [number, number]; centre?: [number, number] }
  | { type: "lip"; width: number; z: number }
  | { type: "truss"; axis: "x" | "y" | "z"; length: number; at: V3; size?: number; pitch?: number }
  /** an LED surface; `pitch` is its LED density in pixels per metre (4 when absent: the spike's; the house asks
   *  for 16 so the wall's programmes can carry text) */
  | { type: "led-wall"; z: number; halfWidth: number; bottom: number; top: number; pitch?: number }
  | { type: "led-triangle"; z: number; halfWidth: number; bottom: number; top: number; pitch?: number }
  /** the crowd over |x| < halfWidth, from < z < to: by default a sea of people (`style` "figures", crowd.ts: thousands
   *  of low-poly figures, `seed` placing them); `style` "lumps" the old dark lumpy surface, about `height` (m) with
   *  +-`variation` of noise at `cell` metres; for the haze a box (one per scene) */
  | { type: "crowd"; style?: "figures" | "lumps"; halfWidth: number; from: number; to: number; height: number; variation?: number; cell?: number; seed?: number }
  /** a scenic cover: a flat panel `width` x `height` centred at `at`, facing the house (+z) and tilted `tilt`
   *  degrees back (top toward -z; 90 = flat, facing down), in `colour` with a faint `glow` from within */
  | { type: "panel"; at: V3; width: number; height: number; tilt?: number; colour?: string; glow?: number }
  /** the hall round the rig (src/hall.ts): its side walls at x = +-`halfWidth`, the wall behind the stage at
   *  z = `from` and the back wall at `to`, and `height` (m over the floor): the underside of the steel the rig
   *  hangs from. One a scene; a scene without one is a floor in a void, as every scene was. It is also the box
   *  the room's own light is metered in (src/room-light.ts) */
  | { type: "hall"; halfWidth: number; from: number; to: number; height: number };
export const PIECE_TYPES: readonly Piece["type"][] = ["floor", "lip", "truss", "led-wall", "led-triangle", "crowd", "panel", "hall"];
export interface SceneFrame { up: V3; fwd: V3 }
export interface SceneMember { pos: V3; frame?: SceneFrame; laser?: LaserSpec }
export interface SceneCluster {
  name: string; class: FixtureClass; mirror: Mirror;
  frame?: SceneFrame; members: SceneMember[];
  home?: Home; laser?: LaserSpec; jobs: Job[];
  /** the cluster's own aim families, over the scene's `jobs` block for the jobs named here */
  families?: Partial<Record<Job, JobFamily>>;
  note?: string;
  /** the rig drives it itself (the band's follow spots, src/band-spots.ts): no selector group, class or role takes it,
   *  only its own name */
  own?: boolean;
}
export interface SceneFile {
  schema: typeof SCENE_SCHEMA;
  name: string;
  /** the cue sheet (rig/cues/<sheet>.json) the dev server and the bench play for this scene unless told otherwise */
  sheet?: string;
  notes?: string;
  stage: SceneStage;
  pieces: Piece[];
  classes?: Partial<Record<FixtureClass, { slew?: Partial<Slew>; beam?: Partial<Beam> }>>;
  /** the aim family of each of the five family jobs this house offers, and its focus points as `focus:<name>`
   *  (a point each; `blinder` takes no family, it aims at the camera) */
  jobs: Record<string, JobFamily>;
  cameras: Record<string, CameraPreset>;
  clusters: SceneCluster[];
  /** the planner's roles mapped to this scene: each to a list of selectors (cluster names, `cluster:<name>`,
   *  class names, `class:<c>`, the groups) naming the clusters that play the role here */
  roles?: Partial<Record<Role, string[]>>;
  /** the show library's cast (planner/src/library/cast.ts): each library role to the clusters that play it here, in
   *  order (the house trusses front to back). The planner binds the library through it and writes cluster names, so
   *  the rig never resolves these names itself; it only holds the block to the contract (every entry a cluster of
   *  this scene, one class a role, a cluster in at most one role). */
  cast?: Record<string, string[]>;
}

export class SceneError extends Error {
  constructor(public scene: string, public path: string, detail: string) {
    super(`scene "${scene}": ${path}: ${detail}`);
    this.name = "SceneError";
  }
}

// --- validation ------------------------------------------------------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isV3 = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every(isNum);
const len2 = (v: V3) => v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
const list = (xs: readonly string[]) => xs.join(", ");

class Check {
  constructor(private scene: string) {}
  fail(path: string, detail: string): never { throw new SceneError(this.scene, path, detail); }
  obj(v: unknown, path: string): Obj { if (!isObj(v)) this.fail(path, "must be an object"); return v; }
  arr(v: unknown, path: string, min = 0): unknown[] {
    if (!Array.isArray(v)) this.fail(path, "must be a list");
    if (v.length < min) this.fail(path, `needs at least ${min} ${min === 1 ? "entry" : "entries"}`);
    return v;
  }
  str(v: unknown, path: string): string { if (typeof v !== "string" || !v) this.fail(path, "must be a non-empty string"); return v; }
  num(v: unknown, path: string): number { if (!isNum(v)) this.fail(path, "must be a number"); return v; }
  numOpt(v: unknown, path: string): number | undefined { return v === undefined ? undefined : this.num(v, path); }
  v3(v: unknown, path: string): V3 { if (!isV3(v)) this.fail(path, "must be [x, y, z] (three numbers)"); return [v[0], v[1], v[2]]; }
  oneOf<T extends string>(v: unknown, path: string, allowed: readonly T[]): T {
    if (typeof v !== "string" || !(allowed as readonly string[]).includes(v)) this.fail(path, `must be one of ${list(allowed)}${typeof v === "string" ? ` (got "${v}")` : ""}`);
    return v as T;
  }
  keys(o: Obj, path: string, allowed: readonly string[]): void {
    for (const k of Object.keys(o)) if (!allowed.includes(k)) this.fail(path, `unknown field "${k}" (fields: ${list(allowed)})`);
  }
}

function checkFrame(c: Check, v: unknown, path: string): SceneFrame {
  const o = c.obj(v, path);
  c.keys(o, path, ["up", "fwd"]);
  const up = c.v3(o.up, `${path}.up`), fwd = c.v3(o.fwd, `${path}.fwd`);
  if (len2(up) < 1e-12) c.fail(`${path}.up`, "must not be the zero vector");
  if (len2(fwd) < 1e-12) c.fail(`${path}.fwd`, "must not be the zero vector");
  const cx = up[1] * fwd[2] - up[2] * fwd[1], cy = up[2] * fwd[0] - up[0] * fwd[2], cz = up[0] * fwd[1] - up[1] * fwd[0];
  if (cx * cx + cy * cy + cz * cz < 1e-12 * len2(up) * len2(fwd)) c.fail(path, "up and fwd must not be parallel");
  return { up, fwd };
}

function checkLaser(c: Check, v: unknown, path: string): LaserSpec {
  const o = c.obj(v, path);
  c.keys(o, path, ["beams", "width"]);
  const beams = c.num(o.beams, `${path}.beams`), width = c.num(o.width, `${path}.width`);
  if (!Number.isInteger(beams) || beams < 1 || beams > LASER_MAX_BEAMS) c.fail(`${path}.beams`, `must be a whole number from 1 to ${LASER_MAX_BEAMS}`);
  if (width <= 0) c.fail(`${path}.width`, "must be a positive beam radius in metres");
  return { beams, width };
}

function checkHome(c: Check, v: unknown, path: string): Home {
  const o = c.obj(v, path);
  c.keys(o, path, ["pan", "tilt", "zoom"]);
  return { pan: c.num(o.pan, `${path}.pan`), tilt: c.num(o.tilt, `${path}.tilt`), zoom: c.num(o.zoom, `${path}.zoom`) };
}

function checkPiece(c: Check, v: unknown, path: string): Piece {
  const o = c.obj(v, path);
  const type = c.oneOf(o.type, `${path}.type`, PIECE_TYPES);
  const p = `${path} (${type})`;
  switch (type) {
    case "floor": {
      c.keys(o, p, ["type", "size", "centre"]);
      const size = c.arr(o.size, `${p}.size`);
      if (size.length !== 2 || !size.every(isNum) || (size[0] as number) <= 0 || (size[1] as number) <= 0) c.fail(`${p}.size`, "must be [width, depth] in metres");
      let centre: [number, number] | undefined;
      if (o.centre !== undefined) {
        const ce = c.arr(o.centre, `${p}.centre`);
        if (ce.length !== 2 || !ce.every(isNum)) c.fail(`${p}.centre`, "must be [x, z]");
        centre = [ce[0] as number, ce[1] as number];
      }
      return { type, size: [size[0] as number, size[1] as number], centre };
    }
    case "lip":
      c.keys(o, p, ["type", "width", "z"]);
      return { type, width: c.num(o.width, `${p}.width`), z: c.num(o.z, `${p}.z`) };
    case "truss": {
      c.keys(o, p, ["type", "axis", "length", "at", "size", "pitch"]);
      const length = c.num(o.length, `${p}.length`);
      if (length <= 0) c.fail(`${p}.length`, "must be positive");
      const size = c.numOpt(o.size, `${p}.size`), pitch = c.numOpt(o.pitch, `${p}.pitch`);
      if (size !== undefined && size <= 0) c.fail(`${p}.size`, "must be positive");
      if (pitch !== undefined && pitch <= 0) c.fail(`${p}.pitch`, "must be positive");
      return { type, axis: c.oneOf(o.axis, `${p}.axis`, ["x", "y", "z"] as const), length, at: c.v3(o.at, `${p}.at`), size, pitch };
    }
    case "led-wall": case "led-triangle": {
      c.keys(o, p, ["type", "z", "halfWidth", "bottom", "top", "pitch"]);
      const r = { z: c.num(o.z, `${p}.z`), halfWidth: c.num(o.halfWidth, `${p}.halfWidth`), bottom: c.num(o.bottom, `${p}.bottom`), top: c.num(o.top, `${p}.top`), pitch: c.numOpt(o.pitch, `${p}.pitch`) };
      if (r.halfWidth <= 0) c.fail(`${p}.halfWidth`, "must be positive");
      if (r.top <= r.bottom) c.fail(`${p}.top`, "must be above bottom");
      if (r.pitch !== undefined && (r.pitch <= 0 || r.pitch > 64)) c.fail(`${p}.pitch`, "is the LED density in pixels per metre, 0 < pitch <= 64");
      return { type, ...r };
    }
    case "crowd": {
      c.keys(o, p, ["type", "style", "halfWidth", "from", "to", "height", "variation", "cell", "seed"]);
      if (o.style !== undefined && o.style !== "figures" && o.style !== "lumps") c.fail(`${p}.style`, `must be "figures" (a sea of people, the default) or "lumps" (the old mass)`);
      const r = { style: o.style as "figures" | "lumps" | undefined, halfWidth: c.num(o.halfWidth, `${p}.halfWidth`), from: c.num(o.from, `${p}.from`), to: c.num(o.to, `${p}.to`), height: c.num(o.height, `${p}.height`), variation: c.numOpt(o.variation, `${p}.variation`), cell: c.numOpt(o.cell, `${p}.cell`), seed: c.numOpt(o.seed, `${p}.seed`) };
      if (r.halfWidth <= 0) c.fail(`${p}.halfWidth`, "must be positive");
      if (r.to <= r.from) c.fail(`${p}.to`, "must be deeper into the house than from (z grows toward the house)");
      if (r.height <= 0) c.fail(`${p}.height`, "must be a positive height in metres above the floor");
      if (r.variation !== undefined && (r.variation < 0 || r.variation >= r.height)) c.fail(`${p}.variation`, "must be >= 0 and less than the height");
      if (r.cell !== undefined && r.cell <= 0) c.fail(`${p}.cell`, "must be a positive size in metres");
      return { type, ...r };
    }
    case "panel": {
      c.keys(o, p, ["type", "at", "width", "height", "tilt", "colour", "glow"]);
      const r = { at: c.v3(o.at, `${p}.at`), width: c.num(o.width, `${p}.width`), height: c.num(o.height, `${p}.height`), tilt: c.numOpt(o.tilt, `${p}.tilt`), glow: c.numOpt(o.glow, `${p}.glow`) };
      if (r.width <= 0 || r.height <= 0) c.fail(`${p}.width`, "width and height must be positive");
      if (r.glow !== undefined && (r.glow < 0 || r.glow > 1)) c.fail(`${p}.glow`, "is the lit-from-within level, 0..1");
      let colour: string | undefined;
      if (o.colour !== undefined) {
        if (typeof o.colour !== "string" || !/^#[0-9a-fA-F]{6}$/.test(o.colour)) c.fail(`${p}.colour`, "must be a hex colour like #4a3020");
        colour = o.colour;
      }
      return { type, ...r, colour };
    }
    case "hall": {
      c.keys(o, p, ["type", "halfWidth", "from", "to", "height"]);
      const r = { halfWidth: c.num(o.halfWidth, `${p}.halfWidth`), from: c.num(o.from, `${p}.from`), to: c.num(o.to, `${p}.to`), height: c.num(o.height, `${p}.height`) };
      if (r.halfWidth <= 0) c.fail(`${p}.halfWidth`, "must be positive");
      if (r.to <= r.from) c.fail(`${p}.to`, "must be deeper into the house than from (z grows toward the house)");
      if (r.height <= 0) c.fail(`${p}.height`, "must be a positive height in metres above the floor: the underside of the steel the rig hangs from");
      return { type, ...r };
    }
  }
}

function checkFamily(c: Check, v: unknown, path: string): JobFamily {
  const f = c.obj(v, path);
  c.keys(f, path, ["point", "direction"]);
  if ((f.point === undefined) === (f.direction === undefined)) c.fail(path, "must give exactly one of point [x, y, z] or direction [x, y, z]");
  if (f.point !== undefined) return { point: c.v3(f.point, `${path}.point`) };
  const d = c.v3(f.direction, `${path}.direction`);
  if (len2(d) < 1e-12) c.fail(`${path}.direction`, "must not be the zero vector");
  return { direction: d };
}

/** Check a parsed scene file. Throws SceneError naming the field (and the cluster) at the first problem. */
export function validateScene(json: unknown, id = "scene"): SceneFile {
  const c0 = new Check(id);
  const o = c0.obj(json, "file");
  const name = typeof o.name === "string" && o.name ? o.name : id;
  const c = new Check(name);
  c.keys(o, "file", ["schema", "name", "sheet", "notes", "stage", "pieces", "classes", "jobs", "cameras", "roles", "cast", "clusters"]);
  if (o.schema !== SCENE_SCHEMA) c.fail("schema", `must be "${SCENE_SCHEMA}"${typeof o.schema === "string" ? ` (got "${o.schema}")` : ""}`);
  c.str(o.name, "name");
  if (o.sheet !== undefined) c.str(o.sheet, "sheet");
  if (o.notes !== undefined && typeof o.notes !== "string") c.fail("notes", "must be a string");

  // stage
  const st = c.obj(o.stage, "stage");
  c.keys(st, "stage", ["floorY", "apronZ", "wall"]);
  let wall: SceneWall | null = null;
  if (!("wall" in st) || st.wall === undefined) c.fail("stage.wall", "missing: give the LED wall's rectangle { z, halfWidth, bottom, top } or null");
  if (st.wall !== null) {
    const w = c.obj(st.wall, "stage.wall");
    c.keys(w, "stage.wall", ["z", "halfWidth", "bottom", "top"]);
    wall = { z: c.num(w.z, "stage.wall.z"), halfWidth: c.num(w.halfWidth, "stage.wall.halfWidth"), bottom: c.num(w.bottom, "stage.wall.bottom"), top: c.num(w.top, "stage.wall.top") };
    if (wall.halfWidth <= 0) c.fail("stage.wall.halfWidth", "must be positive (or set wall to null for no wall)");
    if (wall.top <= wall.bottom) c.fail("stage.wall.top", "must be above bottom");
  }
  const stage: SceneStage = { floorY: c.num(st.floorY, "stage.floorY"), apronZ: c.num(st.apronZ, "stage.apronZ"), wall };

  // pieces
  const pieces = c.arr(o.pieces, "pieces").map((p, i) => checkPiece(c, p, `pieces[${i}]`));
  if (pieces.filter((p) => p.type === "crowd").length > 1) c.fail("pieces", "more than one crowd piece (the crowd is one occluder box; give it the whole house floor)");
  if (pieces.filter((p) => p.type === "hall").length > 1) c.fail("pieces", "more than one hall piece (a scene stands in one room)");

  // classes
  let classes: SceneFile["classes"];
  if (o.classes !== undefined) {
    const co = c.obj(o.classes, "classes");
    c.keys(co, "classes", FIXTURE_CLASSES);
    classes = {};
    for (const cls of FIXTURE_CLASSES) {
      if (co[cls] === undefined) continue;
      const e = c.obj(co[cls], `classes.${cls}`);
      c.keys(e, `classes.${cls}`, ["slew", "beam"]);
      const entry: { slew?: Partial<Slew>; beam?: Partial<Beam> } = {};
      if (e.slew !== undefined) {
        const s = c.obj(e.slew, `classes.${cls}.slew`);
        c.keys(s, `classes.${cls}.slew`, ["pan", "tilt", "zoom", "accelTime"]);
        entry.slew = {};
        for (const k of ["pan", "tilt", "zoom", "accelTime"] as const) {
          if (s[k] === undefined) continue;
          const v = c.num(s[k], `classes.${cls}.slew.${k}`);
          if (v < 0 || (k !== "accelTime" && v === 0)) c.fail(`classes.${cls}.slew.${k}`, k === "accelTime" ? "must be >= 0 seconds" : "must be a positive rate in degrees per second");
          entry.slew[k] = v;
        }
      }
      if (e.beam !== undefined) {
        const b = c.obj(e.beam, `classes.${cls}.beam`);
        c.keys(b, `classes.${cls}.beam`, ["minAngle", "maxAngle", "edge", "power"]);
        entry.beam = {};
        for (const k of ["minAngle", "maxAngle", "edge", "power"] as const) {
          if (b[k] === undefined) continue;
          const v = c.num(b[k], `classes.${cls}.beam.${k}`);
          if (v < 0) c.fail(`classes.${cls}.beam.${k}`, "must be >= 0");
          entry.beam[k] = v;
        }
        if (entry.beam.edge !== undefined && entry.beam.edge > 1) c.fail(`classes.${cls}.beam.edge`, "is a fraction of the cone, 0..1");
      }
      classes[cls] = entry;
    }
  }

  // jobs: the five family jobs, and focus points as focus:<name> (a point each)
  const jo = c.obj(o.jobs, "jobs");
  const jobs: SceneFile["jobs"] = {};
  for (const k of Object.keys(jo)) {
    if ((FAMILY_JOBS as readonly string[]).includes(k)) { jobs[k] = checkFamily(c, jo[k], `jobs.${k}`); continue; }
    if (k.startsWith("focus:") && k.length > 6) {
      const fam = checkFamily(c, jo[k], `jobs.${k}`);
      if (!fam.point) c.fail(`jobs.${k}`, "a focus point converges: give point [x, y, z], not a direction");
      jobs[k] = fam;
      continue;
    }
    if (k === "blinder") c.fail("jobs.blinder", "the blinder job aims at the active camera and takes no family");
    if (k === "focus") c.fail("jobs.focus", "name the focus point: \"focus:<name>\": { \"point\": [x, y, z] }");
    c.fail("jobs", `unknown field "${k}" (fields: ${list(FAMILY_JOBS)}, focus:<name>)`);
  }
  const focusNames = Object.keys(jobs).filter((k) => k.startsWith("focus:"));

  // cameras
  const cam = c.obj(o.cameras, "cameras");
  const cameras: Record<string, CameraPreset> = {};
  for (const [k, v] of Object.entries(cam)) {
    const p = c.obj(v, `cameras.${k}`);
    c.keys(p, `cameras.${k}`, ["pos", "look", "fov", "track", "crane"]);
    const fov = c.numOpt(p.fov, `cameras.${k}.fov`);
    if (fov !== undefined && (fov <= 0 || fov >= 180)) c.fail(`cameras.${k}.fov`, "must be a vertical field of view in degrees, 0 < fov < 180");
    cameras[k] = { pos: c.v3(p.pos, `cameras.${k}.pos`), look: c.v3(p.look, `cameras.${k}.look`), fov };
    // how it may travel (rig.ts CameraPreset): a dolly track's two ends, a crane's rise
    if (p.track !== undefined) {
      const ends = c.arr(p.track, `cameras.${k}.track`);
      if (ends.length !== 2) c.fail(`cameras.${k}.track`, "must be the track's two ends, [[x, y, z], [x, y, z]]");
      cameras[k].track = [c.v3(ends[0], `cameras.${k}.track[0]`), c.v3(ends[1], `cameras.${k}.track[1]`)];
    }
    const crane = c.numOpt(p.crane, `cameras.${k}.crane`);
    if (crane !== undefined && (crane === 0 || Math.abs(crane) > 8)) c.fail(`cameras.${k}.crane`, "must be the metres the camera may rise (below zero: come down), at most 8 either way");
    if (crane !== undefined) cameras[k].crane = crane;
  }
  if (!cameras.wide) c.fail("cameras", 'must include "wide" (the preset a show starts on)');

  // clusters
  const seen = new Set<string>();
  const clusters = c.arr(o.clusters, "clusters", 1).map((v, i) => {
    const co = c.obj(v, `clusters[${i}]`);
    const cname = typeof co.name === "string" && co.name ? co.name : `#${i}`;
    const p = `cluster "${cname}"`;
    c.keys(co, p, ["name", "class", "mirror", "frame", "members", "home", "laser", "jobs", "families", "note", "own"]);
    if (co.own !== undefined && typeof co.own !== "boolean") c.fail(`${p}.own`, "must be true or false");
    c.str(co.name, `${p}.name`);
    if (cname.includes(":")) c.fail(`${p}.name`, "must not contain \":\" (selectors split on it)");
    // a name that is also a selector group (the default scene's `lasers`) is legal: the bare name means the group,
    // the cluster is reached as cluster:<name> (rig/scenes/README.md, "Binding")
    if (seen.has(cname)) c.fail(`${p}.name`, "duplicate cluster name");
    seen.add(cname);
    const cls = c.oneOf(co.class, `${p}.class`, FIXTURE_CLASSES);
    const mirror = c.oneOf(co.mirror, `${p}.mirror`, ["pairs", "centre", "pairs+centre"] as const);
    const frame = co.frame === undefined ? undefined : checkFrame(c, co.frame, `${p}.frame`);
    const home = co.home === undefined ? undefined : checkHome(c, co.home, `${p}.home`);
    const laser = co.laser === undefined ? undefined : checkLaser(c, co.laser, `${p}.laser`);
    if (laser && cls !== "laser") c.fail(`${p}.laser`, `a laser spec on a ${cls} cluster`);
    if (co.note !== undefined && typeof co.note !== "string") c.fail(`${p}.note`, "must be a string");
    const jobsList = c.arr(co.jobs, `${p}.jobs`).map((j, k) => c.oneOf(j, `${p}.jobs[${k}]`, JOBS));
    if (new Set(jobsList).size !== jobsList.length) c.fail(`${p}.jobs`, "lists a job twice");
    let families: SceneCluster["families"];
    if (co.families !== undefined) {
      const fo = c.obj(co.families, `${p}.families`);
      c.keys(fo, `${p}.families`, FAMILY_JOBS);
      families = {};
      for (const job of FAMILY_JOBS) {
        if (fo[job] === undefined) continue;
        if (!jobsList.includes(job)) c.fail(`${p}.families.${job}`, `the cluster does not list the job "${job}" (its jobs: ${jobsList.join(", ") || "none"})`);
        families[job] = checkFamily(c, fo[job], `${p}.families.${job}`);
      }
    }
    for (const j of jobsList) {
      if (j === "blinder") continue;
      if (j === "focus") { if (!focusNames.length) c.fail(`${p}.jobs`, `lists "focus" but the scene's jobs block declares no focus point (focus:<name>)`); continue; }
      if (!jobs[j] && !families?.[j]) c.fail(`${p}.jobs`, `lists "${j}" but neither the scene's jobs block nor the cluster's families define a "${j}" family`);
    }
    const members = c.arr(co.members, `${p}.members`, mirror === "pairs+centre" ? 2 : 1).map((m, k) => {
      const mp = `${p} members[${k}]`;
      const mo = c.obj(m, mp);
      c.keys(mo, mp, ["pos", "frame", "laser"]);
      const pos = c.v3(mo.pos, `${mp}.pos`);
      const mframe = mo.frame === undefined ? frame : checkFrame(c, mo.frame, `${mp}.frame`);
      if (!mframe) c.fail(`${mp}.frame`, "missing: give the member a frame { up, fwd } or the cluster a default frame");
      const mlaser = mo.laser === undefined ? laser : checkLaser(c, mo.laser, `${mp}.laser`);
      if (mo.laser !== undefined && cls !== "laser") c.fail(`${mp}.laser`, `a laser spec on a ${cls} cluster`);
      if (cls === "laser" && !mlaser) c.fail(`${mp}.laser`, "missing: a laser cluster needs a laser spec { beams, width } on the cluster or on every member");
      const centre = mirror === "centre" || (mirror === "pairs+centre" && k === (co.members as unknown[]).length - 1);
      if (centre && pos[0] !== 0) c.fail(`${mp}.pos`, `a centre member sits on the axis (x = 0), got x = ${pos[0]}`);
      if (!centre && !(pos[0] < 0)) c.fail(`${mp}.pos`, `a pair member is the left member (x < 0; the right is its mirror), got x = ${pos[0]}`);
      return { pos, frame: mframe, laser: mlaser } as SceneMember;
    });
    const cluster: SceneCluster = { name: cname, class: cls, mirror, frame, members, home, laser, jobs: jobsList };
    if (families) cluster.families = families;
    if (typeof co.note === "string") cluster.note = co.note;
    if (co.own === true) cluster.own = true;
    return cluster;
  });

  // roles (optional): the planner's roles on this scene's clusters. Every entry must name something in the
  // scene, one fixture class serves a role, and a cluster plays at most one role (two roles writing one
  // cluster's channels would fight over them).
  let roles: SceneFile["roles"];
  if (o.roles !== undefined) {
    const ro = c.obj(o.roles, "roles");
    c.keys(ro, "roles", ROLE_NAMES);
    roles = {};
    const owner = new Map<string, Role>();
    const byName = new Map(clusters.map((cl) => [cl.name, cl]));
    for (const role of ROLE_NAMES) {
      if (ro[role] === undefined) continue;
      const entries = c.arr(ro[role], `roles.${role}`, 1).map((e, k) => c.str(e, `roles.${role}[${k}]`));
      const named: SceneCluster[] = [];
      entries.forEach((e, k) => {
        const p = `roles.${role}[${k}]`;
        const parts = e.split(":");
        let found: SceneCluster[] = [];
        if (parts.length === 1) {
          const groupClass: Record<string, FixtureClass> = { all: "spot", spots: "spot", beams: "beam", washes: "wash", lasers: "laser", strobes: "strobe", blinders: "blinder" };
          if (groupClass[e]) found = clusters.filter((cl) => cl.class === groupClass[e]);
          else if (byName.has(e)) found = [byName.get(e)!];
          else if ((FIXTURE_CLASSES as readonly string[]).includes(e)) found = clusters.filter((cl) => cl.class === e);
          else c.fail(p, `"${e}" names no cluster, class or group of this scene (clusters: ${list([...byName.keys()])}; classes: ${list(FIXTURE_CLASSES)}; groups: ${list(SELECTOR_GROUPS)})`);
        } else if (parts[0] === "cluster" && parts.length === 2) {
          if (!byName.has(parts[1])) c.fail(p, `no cluster "${parts[1]}" (clusters: ${list([...byName.keys()])})`);
          found = [byName.get(parts[1])!];
        } else if (parts[0] === "class" && parts.length === 2) {
          if (!(FIXTURE_CLASSES as readonly string[]).includes(parts[1])) c.fail(p, `no class "${parts[1]}" (classes: ${list(FIXTURE_CLASSES)})`);
          found = clusters.filter((cl) => cl.class === parts[1]);
        } else c.fail(p, `"${e}" is not a role entry (a cluster name, cluster:<name>, a class, class:<class>, or one of ${list(SELECTOR_GROUPS)}; a role addresses whole clusters, never a pair)`);
        if (!found.length) c.fail(p, `"${e}" names no cluster of this scene`);
        for (const cl of found) if (!named.includes(cl)) named.push(cl);
      });
      const classesHere = [...new Set(named.map((cl) => cl.class))];
      if (classesHere.length > 1) c.fail(`roles.${role}`, `mixes fixture classes (${named.map((cl) => `${cl.name}: ${cl.class}`).join(", ")}); one class serves a role`);
      for (const cl of named) {
        const other = owner.get(cl.name);
        if (other && other !== role) c.fail(`roles.${role}`, `cluster "${cl.name}" already plays role "${other}"; a cluster serves one role`);
        owner.set(cl.name, role);
      }
      roles[role] = entries;
    }
  }

  // cast (optional): the show library's roles on this scene's clusters, each an ordered list of cluster names (the
  // order is the library's: front to back, outer to inner). Its own namespace beside `roles`: a cluster may play a
  // planner role and a library role, since one sheet is written against one of the two.
  let cast: SceneFile["cast"];
  if (o.cast !== undefined) {
    const co = c.obj(o.cast, "cast");
    cast = {};
    const owner = new Map<string, string>();
    const byName = new Map(clusters.map((cl) => [cl.name, cl]));
    for (const [role, v] of Object.entries(co)) {
      if (!/^[a-z][a-z0-9-]*$/.test(role)) c.fail(`cast.${role}`, `a cast role is a lower-case name (letters, digits, hyphens)`);
      const entries = c.arr(v, `cast.${role}`, 1).map((e, k) => c.str(e, `cast.${role}[${k}]`));
      const named = entries.map((e, k) => {
        const cl = byName.get(e);
        if (!cl) c.fail(`cast.${role}[${k}]`, `"${e}" is not a cluster of this scene (clusters: ${list([...byName.keys()])}); the cast names clusters outright, in order`);
        return cl!;
      });
      const classesHere = [...new Set(named.map((cl) => cl.class))];
      if (classesHere.length > 1) c.fail(`cast.${role}`, `mixes fixture classes (${named.map((cl) => `${cl.name}: ${cl.class}`).join(", ")}); one class serves a role`);
      for (const cl of named) {
        const other = owner.get(cl.name);
        if (other && other !== role) c.fail(`cast.${role}`, `cluster "${cl.name}" already plays cast role "${other}"; a cluster serves one role`);
        owner.set(cl.name, role);
      }
      cast[role] = entries;
    }
  }

  const scene: SceneFile = { schema: SCENE_SCHEMA, name, stage, pieces, jobs, cameras, clusters };
  if (typeof o.sheet === "string") scene.sheet = o.sheet;
  if (typeof o.notes === "string") scene.notes = o.notes;
  if (classes) scene.classes = classes;
  if (roles) scene.roles = roles;
  if (cast) scene.cast = cast;
  return scene;
}

// --- building ---------------------------------------------------------------------------------------------

/** The validated clusters as rig specs: frames built from up/fwd, laser specs resolved per member. */
export function clusterSpecs(scene: SceneFile): ClusterSpec[] {
  return scene.clusters.map((c) => ({
    name: c.name, cls: c.class, mirror: c.mirror, jobs: [...c.jobs], families: c.families, ...(c.own ? { own: true } : {}),
    home: c.home ? { ...c.home } : { ...HOME_DEFAULTS[c.class] },
    members: c.members.map((m): MemberSpec => {
      const f = m.frame ?? c.frame!;
      const laser = m.laser ?? c.laser;
      return { pos: [...m.pos], frame: mountFrame(f.up, f.fwd), laser: laser ? { ...laser } : undefined };
    }),
  }));
}

/** Validate a parsed scene file and make it the live rig. `crowd` overrides the crowd piece's style (the page's
 *  `?crowd=lumps` shows the old mass for comparing); `arms` false keeps the figures' arms down (`?arms=0`);
 *  `balcony` the club's balcony (hall.ts CLUB.balcony: the page passes it where it builds the hall as a club) for a
 *  scene with a hall and a crowd: laid out as hall.ts lays it out (from the stage's lip), a crowd stands on it. */
export function loadScene(json: unknown, id = "scene", opts: { crowd?: "figures" | "lumps"; arms?: boolean; variety?: boolean; balcony?: { y: number; side: number; back: number; thick: number; from: number; stair?: { off: number; wide: number } } } = {}): SceneFile {
  const scene = validateScene(json, id);
  const w = scene.stage.wall;
  const crowd = scene.pieces.find((p): p is Extract<Piece, { type: "crowd" }> => p.type === "crowd");
  const hall = scene.pieces.find((p): p is Extract<Piece, { type: "hall" }> => p.type === "hall");
  // (hall.ts hallPlan's stage: the farthest lip, no nearer than the hall's own front)
  const lip = Math.max(...scene.pieces.filter((p): p is Extract<Piece, { type: "lip" }> => p.type === "lip").map((p) => p.z), hall?.from ?? -Infinity);
  const b = opts.balcony;
  installRig({
    name: scene.name,
    stage: { floorY: scene.stage.floorY, apronZ: scene.stage.apronZ, wallZ: w?.z ?? 0, wallHalfW: w ? w.halfWidth : -1, wallBottom: w?.bottom ?? 0, wallTop: w?.top ?? 0 },
    // the crowd: the figures (placed by rig.ts from the footprint, the haze's box at their shoulders) or the old lumps (the
    // haze's box at the mesh's mean height, the drawn lumps where a beam stops)
    crowd: crowd ? { style: opts.crowd ?? crowd.style ?? "figures", arms: opts.arms, variety: opts.variety, halfW: crowd.halfWidth, zFrom: crowd.from, zTo: crowd.to, top: scene.stage.floorY + crowd.height, height: crowd.height, variation: crowd.variation ?? 0.3, cell: crowd.cell ?? 0.8, seed: crowd.seed } : null,
    balcony: b && hall && crowd ? { y: scene.stage.floorY + b.y, halfW: hall.halfWidth, z0: lip + b.from, zTo: hall.to, side: b.side, back: b.back, front: b.thick, ...(b.stair ? { stair: { off: b.stair.off, wide: b.stair.wide } } : {}) } : null,
    classes: scene.classes,
    jobs: scene.jobs,
    cameras: scene.cameras,
    roles: scene.roles,
    build: buildClusters(clusterSpecs(scene)),
  });
  return scene;
}
