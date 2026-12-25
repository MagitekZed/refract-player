// The vista: the night drive's shot down a cross street as the car crosses it (the city grid plan's phase G5,
// docs/DRIVE-GRID-PLAN.md section 7: "the view the grid exists to give"). Pure: the shot planner (route.ts) only asks for
// one; once the city grid is planned (grid-plan.ts) each ask finds its crossing here, a cross street each side of the road
// on one line, and the camera stands out along one of them and looks across the road and on down the other, the car
// crossing its picture VISTA_LEAD after the cut. Where the road is raised it stands high enough to see the car on the
// deck and the street go on beyond it; where it crosses at grade (the strip) it stands low, in the street. A cross street
// with no block across the road from it (the waterfront's water, a park's open ground) looks across the road at that. An
// ask with no crossing to give it (the outskirts, a stretch of the highway with none near) gets another shot.
import { frameAt, sAt, sectionAt, AERIAL_BACK, VISTA_LEAD, MIN_SHOT_S, type Route, type Shot, type ShotCue, type VistaCam } from "./route.ts";
import { inPoly, type GridPlan, type P } from "./grid-plan.ts";

/** How far out from the road's middle the camera stands (m), and how high: over the road's deck where it is raised (the
 *  car seen over its parapet, the street beyond seen past it) or over the street where it crosses at grade. */
export const VISTA_OUT = { under: 75, grade: 45 };
export const VISTA_UP = { under: 16, grade: 4.5 };
/** How far down the far street it looks (m from the road's middle, at most), and at what height over it. */
export const VISTA_LOOK = 360;
const AIM_UP = { under: 8, grade: 2.5 };
/** The two streets of a crossing may be this far apart along the road (m) and still read as one street across it. */
const ON_LINE = 3;
/** When the car may cross the picture (s after the cut): from SOONEST to LATEST, and at least LEAVE before the next cut
 *  (a fast song's two bars are under 3 s). */
const SOONEST = 0.4, LATEST = 3.4, LEAVE = 0.8;

/** A crossing the vista can look across: its place along the road, how its streets meet the road, and each side's
 *  street (-1 then +1): how far out it runs from the road's middle, its line, and whether a vista lot ends it; null, open
 *  across the road from the other (no block there). */
export interface VistaCrossing {
  s: number; meets: "under" | "grade";
  sides: [VistaSide | null, VistaSide | null];
}
export interface VistaSide { street: number; reach: number; line: { lat: number; x: number; z: number }[]; ends: boolean }

/** The crossings, by their place along the road. */
export function vistaCrossings(plan: GridPlan): VistaCrossing[] {
  // (the lots a street's view stops on: by the middle of their fronts)
  const stops: P[] = plan.lots.filter((l) => l.vista).map((l) => [(l.pts[0][0] + l.pts[1][0]) / 2, (l.pts[0][1] + l.pts[1][1]) / 2]);
  const sideOf = (i: number): VistaSide | null => {
    const st = plan.streets[i];
    const line = st.sl.map(([, lat], k) => ({ lat: Math.abs(lat), x: st.pts[k][0], z: st.pts[k][1] })).sort((a, b) => a.lat - b.lat);
    if (line.length < 2) return null;
    const end = line[line.length - 1];
    const ends = stops.some(([x, z]) => Math.hypot(x - end.x, z - end.z) < st.half + st.walk + 12);
    return { street: i, reach: end.lat, line, ends };
  };
  const out: VistaCrossing[] = [];
  const cross = plan.streets
    .map((st, i) => ({ st, i }))
    .filter(({ st }) => st.axis === "across" && st.side !== 0 && (st.meets === "under" || st.meets === "grade") && st.role !== "deck" && st.role !== "portal" && st.role !== "diagonal")
    .sort((a, b) => a.st.sl[0][0] - b.st.sl[0][0]);
  // (open across the road: no block of that side's at 40, 120 or 250 m out)
  const open = (s: number, side: number) => !plan.blocks.some((b) => b.side === side && [40, 120, 250].some((l) => inPoly(b.sl, s, side * l)));
  const paired = new Set<number>();
  for (const { st, i } of cross) {
    if (st.side > 0) continue;
    const s = st.sl[0][0];
    const o = cross.find(({ st: q }) => q.side > 0 && Math.abs(q.sl[0][0] - s) < ON_LINE && q.meets === st.meets);
    if (!o) continue;
    const a = sideOf(i), b = sideOf(o.i);
    if (!a || !b) continue;
    paired.add(i).add(o.i);
    out.push({ s: (s + o.st.sl[0][0]) / 2, meets: st.meets as "under" | "grade", sides: [a, b] });
  }
  for (const { st, i } of cross) {
    if (paired.has(i) || !open(st.sl[0][0], -st.side)) continue;
    const a = sideOf(i);
    if (a) out.push({ s: st.sl[0][0], meets: st.meets as "under" | "grade", sides: st.side < 0 ? [a, null] : [null, a] });
  }
  return out.sort((a, b) => a.s - b.s);
}

/** A point on a side's street this far out from the road's middle (m). */
function outAlong(side: VistaSide, lat: number): [number, number] {
  const l = side.line;
  for (let k = 0; k + 1 < l.length; k++) {
    if (lat > l[k + 1].lat && k + 2 < l.length) continue;
    const u = Math.max(0, Math.min(1, (lat - l[k].lat) / Math.max(1e-6, l[k + 1].lat - l[k].lat)));
    return [l[k].x + (l[k + 1].x - l[k].x) * u, l[k].z + (l[k + 1].z - l[k].z) * u];
  }
  return [l[0].x, l[0].z];
}

/** The camera for a crossing: out along the side whose street is the shorter view, looking down the other (a vista lot
 *  at its end, then the longer; an open side the longest); null if neither side can hold the camera. */
export function vistaAt(r: Route, x: VistaCrossing): VistaCam | null {
  const out = VISTA_OUT[x.meets];
  const view = (sd: VistaSide | null) => (sd ? Math.min(sd.reach, VISTA_LOOK) + (sd.ends ? 200 : 0) : 1000);
  const order = view(x.sides[1]) >= view(x.sides[0]) ? [0, 1] : [1, 0];
  for (const [c, l] of [order, [order[1], order[0]]]) {
    const camSide = x.sides[c], lookSide = x.sides[l];
    if (!camSide || camSide.reach < out + 10 || (lookSide && lookSide.reach < 60)) continue;
    const y = frameAt(r, x.s).y;
    const [cx, cz] = outAlong(camSide, out);
    const f = frameAt(r, x.s), across = (l === 0 ? -1 : 1) * VISTA_LOOK;
    const [ax, az] = lookSide ? outAlong(lookSide, Math.min(lookSide.reach - 10, VISTA_LOOK)) : [f.x + f.rx * across, f.z + f.rz * across];
    const [rx, rz] = outAlong(camSide, out - 10);
    const n = Math.hypot(rx - cx, rz - cz) || 1;
    return {
      s: x.s,
      cam: [cx, (x.meets === "under" ? y : 0) + VISTA_UP[x.meets], cz],
      aim: [ax, AIM_UP[x.meets], az],
      push: [(rx - cx) / n, (rz - cz) / n],
    };
  }
  return null;
}

/** The vista for a cut at `t` (the next at `end`): the crossing the car reaches nearest VISTA_LEAD after it, from SOONEST
 *  to LATEST and LEAVE before the next, out of a tunnel, the longer view down it preferred. */
export function findVista(r: Route, xs: VistaCrossing[], t: number, end = t + 6): VistaCam | null {
  const late = Math.min(LATEST, end - t - LEAVE);
  if (late < SOONEST) return null;
  const s0 = sAt(r, t + SOONEST), s1 = sAt(r, t + late), want = sAt(r, t + Math.min(VISTA_LEAD, late));
  let lo = 0, hi = xs.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m].s < s0) lo = m + 1; else hi = m; }
  let best: VistaCam | null = null, score = -Infinity;
  for (let k = lo; k < xs.length && xs[k].s <= s1; k++) {
    const x = xs[k];
    if (sectionAt(r, x.s).district === "tunnel") continue;
    const v = vistaAt(r, x);
    if (!v) continue;
    const far = Math.max(...x.sides.map((sd) => (sd ? Math.min(sd.reach, VISTA_LOOK) / VISTA_LOOK + (sd.ends ? 0.5 : 0) : 1.2)));
    const sc = far - Math.abs(x.s - want) / Math.max(1, (s1 - s0) / 2);
    if (sc > score) { score = sc; best = v; }
  }
  return best;
}

/** The shots put in a vista's place where it has no crossing, the first that differs from the shots either side. */
const IN_PLACE: Shot[] = ["chase", "front", "high", "aerial"];
/** How far behind the car the high and aerial cameras stand (m; route.ts's tunnel rule): none of them in a tunnel. */
const BEHIND: Partial<Record<Shot, number>> = { high: 30, aerial: AERIAL_BACK };

/** The route's shots with each vista's crossing found, or another shot in its place; too short a while for one, the
 *  shot before runs on through it. `plan` null: no city grid, no vista. */
export function placeVistas(r: Route, plan: GridPlan | null): ShotCue[] {
  const xs = plan ? vistaCrossings(plan) : [];
  const out = r.shots.map((c) => ({ ...c }));
  for (let k = 0; k < out.length; k++) {
    const c = out[k];
    if (c.shot !== "vista") continue;
    const v = findVista(r, xs, c.t, out[k + 1]?.t ?? r.duration);
    if (v) { c.vista = v; continue; }
    // (the cut after it stays: it may be the one a new section's start gave way to, Once Upon A Time's at 277 s)
    // (a slot too short for a shot that isn't passing: the shot before runs on through it, and the one after it, if
    // the same, becomes another)
    if (k > 0 && out[k + 1] && out[k + 1].t - c.t < MIN_SHOT_S) {
      out.splice(k, 1);
      if (out[k].shot === out[k - 1].shot) out[k] = { ...out[k], shot: inPlace(r, out, k), why: `${out[k].why} (the vista before it gone)` };
      k--;
      continue;
    }
    out[k] = { t: c.t, shot: inPlace(r, out, k), bar: c.bar, why: `${c.why} (no crossing: no vista)` };
  }
  return out;
}

/** The shot for cut k in place of the one it was: the first of IN_PLACE that differs from the shots either side and
 *  whose camera stays out of a tunnel's block for the while it is on. */
function inPlace(r: Route, out: ShotCue[], k: number): Shot {
  const prev = out[k - 1]?.shot ?? null, next = out[k + 1]?.shot ?? null;
  const t0 = out[k].t, end = out[k + 1]?.t ?? r.duration;
  const clear = (sh: Shot) => {
    const back = BEHIND[sh];
    if (back === undefined) return true;
    for (let t = t0 + 0.05; t < end; t += 0.1) { const s = sAt(r, t); if (sectionAt(r, s).district === "tunnel" || sectionAt(r, s - back).district === "tunnel") return false; }
    return true;
  };
  return IN_PLACE.find((sh) => sh !== prev && sh !== next && clear(sh)) ?? "chase";
}
