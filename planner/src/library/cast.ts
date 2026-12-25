// The cast: the library's roles on a scene's clusters, read from the scene file's `cast` block (rig/scenes/README.md,
// "cast"). The library is written against roles; the planner binds a fragment through the cast and writes cluster
// names, so a sheet is bound to one scene while the library is not. The binder knows each cluster's jobs, so it never
// writes a job a cluster cannot do: a look falls back to the role's `alt` job or leaves that cluster dark, a programme
// that asks for a job skips it, and both are reported (the house's report is empty, which the rig's test holds).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Role, RoleRef, JobName, MemberFilter } from "./types.ts";
import { ROLES } from "./types.ts";

export interface CastCluster { name: string; cls: string; jobs: string[]; members: number; mirror: string; beams: number }
export interface Cast {
  scene: string;
  roles: Partial<Record<Role, CastCluster[]>>;
  /** what each of the scene's camera presets frames: per preset, per cluster, the fraction of its emitters inside
   *  the picture (16:9). The house: every shot frames the whole stage rig, and only the wide one any of the house's
   *  trusses (the owner, 2026-11-09: "the very high emitters are basically out of frame in all but camera angle 1") */
  frames: Record<string, Record<string, number>>;
  /** how far each camera preset stands from the point it looks at (m): what a creep's fraction is a fraction of */
  reach: Record<string, number>;
  /** how far each camera preset may travel (rig/src/rig.ts CameraPreset): along its dolly track, the metres from its
   *  own place to each end (`track`: a move's -1 and 1), and its crane (`crane`, metres up, below zero down: a move's
   *  lift 1) */
  travel: Record<string, { track?: [number, number]; crane?: number }>;
  /** the scene's focus points (`air-front`, ...) */
  focus: string[];
}

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

interface SceneJson {
  name?: string;
  jobs?: Record<string, unknown>;
  cast?: Record<string, string[]>;
  cameras?: Record<string, { pos?: number[]; look?: number[]; fov?: number; track?: number[][]; crane?: number }>;
  clusters: { name: string; class: string; jobs?: string[]; members: { pos?: number[]; laser?: { beams?: number } }[]; mirror: string; laser?: { beams?: number } }[];
}

/** Whether a point is inside a camera preset's picture (a pinhole at `pos` looking at `look`, `fov` degrees tall, 16:9). */
export function inFrame(cam: { pos: number[]; look: number[]; fov?: number }, p: number[]): boolean {
  const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: number[]) => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
  const f = unit(sub(cam.look, cam.pos)), r = unit(cross(f, [0, 1, 0])), u = cross(r, f);
  const d = sub(p, cam.pos), z = dot(d, f);
  if (z <= 0.1) return false;
  const t = Math.tan(((cam.fov ?? 48) * Math.PI) / 360);
  return Math.abs(dot(d, u) / z) <= t && Math.abs(dot(d, r) / z) <= (t * 16) / 9;
}

/** The cast of a parsed scene file. A scene without a `cast` block casts nothing (every fragment binds to nothing). */
export function castFromScene(scene: SceneJson): Cast {
  const byName = new Map(scene.clusters.map((c) => [c.name, c]));
  const roles: Cast["roles"] = {};
  for (const [role, names] of Object.entries(scene.cast ?? {})) {
    if (!(ROLES as readonly string[]).includes(role)) throw new Error(`scene "${scene.name}": cast role "${role}" is not a library role (${ROLES.join(", ")})`);
    roles[role as Role] = names.map((n) => {
      const c = byName.get(n);
      if (!c) throw new Error(`scene "${scene.name}": cast.${role} names "${n}", not a cluster`);
      return { name: c.name, cls: c.class, jobs: [...(c.jobs ?? [])], members: c.members.length, mirror: c.mirror, beams: c.laser?.beams ?? c.members[0]?.laser?.beams ?? 0 };
    });
  }
  const focus = Object.keys(scene.jobs ?? {}).filter((k) => k.startsWith("focus:")).map((k) => k.slice(6));
  const frames: Cast["frames"] = {};
  const reach: Cast["reach"] = {};
  const travel: Cast["travel"] = {};
  for (const [preset, cam] of Object.entries(scene.cameras ?? {})) {
    if (!Array.isArray(cam.pos) || !Array.isArray(cam.look)) continue;
    frames[preset] = {};
    reach[preset] = Math.hypot(cam.look[0] - cam.pos[0], cam.look[1] - cam.pos[1], cam.look[2] - cam.pos[2]);
    const p = cam.pos, far = (e: number[]) => Math.hypot(e[0] - p[0], e[1] - p[1], e[2] - p[2]);
    if (Array.isArray(cam.track) || typeof cam.crane === "number") travel[preset] = { ...(Array.isArray(cam.track) ? { track: [far(cam.track[0]), far(cam.track[1])] as [number, number] } : {}), ...(typeof cam.crane === "number" ? { crane: cam.crane } : {}) };
    for (const c of scene.clusters) {
      // a pair's emitter and its mirror image; a centre member alone
      const pts = c.members.filter((m) => Array.isArray(m.pos)).flatMap((m) => (c.mirror !== "centre" && m.pos![0] !== 0 ? [m.pos!, [-m.pos![0], m.pos![1], m.pos![2]]] : [m.pos!]));
      frames[preset][c.name] = pts.length ? pts.filter((p) => inFrame(cam as { pos: number[]; look: number[]; fov?: number }, p)).length / pts.length : 1;
    }
  }
  return { scene: scene.name ?? "scene", roles, focus, frames, reach, travel };
}

/** The cast of rig/scenes/<name>.json. */
export function loadCast(name = "house"): Cast {
  return castFromScene(JSON.parse(fs.readFileSync(path.join(REPO, "rig", "scenes", `${name}.json`), "utf-8")) as SceneJson);
}

/** Roles the library rests: cast in the scene, kept in every look and entry, bound to nothing, so they stay dark.
 *  The side walls' lasers, on the owner's word (2026-11-09, after the sweep tour: the lasers crossing the screen from
 *  the sides "feel pretty chaotic and obscure a lot of what's going on"; decided the same day: "we'll keep the side-wall
 *  lasers off"). No look names them any more; this is the guard that keeps any entry that still does from lighting
 *  them. Empty the list to bring them back. */
export const RESTED: readonly Role[] = ["side-lasers"];

/** Roles cast after the library's tours were committed (the centre truss's row and the side pillars' lasers, the
 *  owner's, 2026-11-10: "there are no laser emitters on the center truss nor the side pillar trusses"). A sheet that
 *  never lights one carries no entry for it at all (a frame look darkens it only in a sheet that lights it somewhere), so
 *  the tours and every sheet written before them stay as they were, byte for byte. */
export const LATE: readonly Role[] = ["centre-lasers", "pillar-lasers"];

const GROUPS: Record<string, string> = { "@spots": "spots", "@lasers": "lasers", "@beams": "beams", "@washes": "washes", "@strobes": "strobes", "@blinders": "blinders" };

/** One bound target of a role reference: the selector the sheet writes and the cluster behind it (null for a group). */
export interface Bound { selector: string; cluster: CastCluster | null }

/** A role reference bound to selectors: a role to its clusters, `role#n` to its nth cluster (none if the scene has
 *  fewer), `role:sides` to each cluster's member filter, a group to the rig's group. */
export function bindRef(cast: Cast, ref: RoleRef, rested = false): Bound[] {
  if (ref === "haze" || ref === "wall") return [{ selector: ref, cluster: null }];
  // a rested role binds to nothing (`rested`: bind it all the same, to say it is dark)
  if (!rested && !ref.startsWith("@") && (RESTED as readonly string[]).includes(ref.split(/[#:]/)[0])) return [];
  if (ref.startsWith("@")) { const g = GROUPS[ref]; if (!g) throw new Error(`unknown group ${ref}`); return [{ selector: g, cluster: null }]; }
  const hash = ref.indexOf("#");
  const colon = ref.indexOf(":");
  const role = (hash >= 0 ? ref.slice(0, hash) : colon >= 0 ? ref.slice(0, colon) : ref) as Role;
  if (!(ROLES as readonly string[]).includes(role)) throw new Error(`unknown role in ${ref}`);
  const clusters = cast.roles[role] ?? [];
  if (hash >= 0) { const c = clusters[Number(ref.slice(hash + 1)) - 1]; return c ? [{ selector: c.name, cluster: c }] : []; }
  if (colon >= 0) {
    const f = ref.slice(colon + 1) as MemberFilter;
    return clusters.filter((c) => f !== "sides" || c.mirror !== "centre").map((c) => ({ selector: `cluster:${c.name}:${f}`, cluster: c }));
  }
  return clusters.map((c) => ({ selector: c.name, cluster: c }));
}

/** The role a reference names (null for a group). */
export function roleOf(ref: RoleRef): Role | null {
  if (ref.startsWith("@") || ref === "haze" || ref === "wall") return null;
  return ref.split(/[#:]/)[0] as Role;
}

/** Whether a cluster can do a job (a focus job needs the cluster's `focus` and the scene's point). */
export function canDo(cast: Cast, c: CastCluster, job: JobName | string): boolean {
  if (job.startsWith("focus:")) return c.jobs.includes("focus") && cast.focus.includes(job.slice(6));
  return c.jobs.includes(job);
}

/** The jobs a rig programme asks of its fixtures: an aim's or a laser's `job`, a ballyhoo's `jobs`. */
export function jobsAsked(params: Record<string, unknown>): string[] {
  const out: string[] = [];
  if (typeof params.job === "string") out.push(params.job);
  if (Array.isArray(params.jobs)) for (const j of params.jobs) if (typeof j === "string") out.push(j);
  return out;
}
