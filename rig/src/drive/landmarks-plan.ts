// The night drive's landmarks, planned (the world plan's phase 4, docs/DRIVE-WORLD-PLAN.md section 2): a few set pieces
// a song, placed by its music, so each song has a skyline you could remember it by:
//   - a supertall the song's first drop drives toward (else its first chorus, else its loudest part);
//   - a stadium beside the outskirts or the highway, in about three songs in five;
//   - a suspension bridge carrying the road over the water, on a waterfront long enough to hold one.
// Plain data and functions (landmarks.test.ts); landmarks.ts builds them, city.ts keeps the buildings clear of them and
// freeway.ts takes the pylons out from under the bridge's span. And the river under the bridge (planRiver: a straight
// course of one width), which ground.ts's water, the shore, the grid and the exits all read.
import { frameAt, stream, ROAD_HALF, DS, type Route, type RouteSection } from "./route.ts";
import { DECK_EDGE } from "./freeway-plan.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";

/** A box the city's buildings keep out of: its centre, its heading (the road's: 0 runs toward -z), its half sizes across
 *  (its x) and along (its -z). */
export interface KeepOut { x: number; z: number; heading: number; hx: number; hz: number }

export type TowerStyle = "glass" | "deco" | "retro";
export interface Supertall {
  /** the road's place it is seen from (the moment's start) and the road's place it stands beside */
  from: number; s: number;
  x: number; z: number;
  /** turned about y so its front looks back at `from` (radians, as a placement's rot) */
  rot: number;
  /** its lot: w across and deep, h high (m) */
  w: number; h: number;
  style: TowerStyle; seed: number;
  /** the section whose moment it marks (its colour) */
  sec: RouteSection;
}
export interface Stadium {
  s: number; x: number; z: number; heading: number; side: -1 | 1;
  /** its length along the road and its width across (m, the outer wall's) */
  long: number; wide: number;
  /** a roof ring with its lights under it, or an open bowl with masts */
  roof: boolean; seed: number; sec: RouteSection;
}
export interface Bridge {
  /** along the road (m): the first anchorage, the two towers, the last anchorage */
  a0: number; a: number; b: number; b1: number;
  /** the towers' height over the deck (m) */
  top: number;
  sec: RouteSection;
}
export interface Landmarks { tower: Supertall | null; stadium: Stadium | null; bridge: Bridge | null; keep: KeepOut[] }

/** The bridge's cables and the towers' legs this far from the road's middle (m): the legs clear of the deck's edge. */
export const BRIDGE_LAT = DECK_EDGE + 1.6;
/** The main span's least and most (m), its side spans' share of it, the towers' height for a span, the cable's lowest
 *  height over the deck at the middle of the span. */
export const SPAN_LEAST = 180, SPAN_MOST = 620, SIDE_SHARE = 0.26, CABLE_LOW = 2.8, BRIDGE_END = 45;
/** The shortest waterfront that holds a bridge (m): its least span, its side spans and BRIDGE_END clear at each end. */
export const BRIDGE_SECTION = Math.ceil(SPAN_LEAST * (1 + 2 * SIDE_SHARE) + 2 * BRIDGE_END);
export const towerTop = (span: number): number => Math.max(58, Math.min(115, span / 5.2));

/** The main cable's height over the ground at distance s along the road (on the bridge): a parabola between the towers'
 *  tops, sagging to CABLE_LOW over the deck at the middle; in the side spans down to the anchorages, sagging a little. */
export function cableY(r: Route, br: Bridge, s: number): number {
  const ya = frameAt(r, br.a).y + br.top - 0.5, yb = frameAt(r, br.b).y + br.top - 0.5;
  if (s <= br.a) {
    const u = (s - br.a0) / (br.a - br.a0), y0 = frameAt(r, br.a0).y + 2.5;
    return y0 + (ya - y0) * u - (br.a - br.a0) * 0.035 * 4 * u * (1 - u);
  }
  if (s >= br.b) {
    const u = (s - br.b) / (br.b1 - br.b), y1 = frameAt(r, br.b1).y + 2.5;
    return yb + (y1 - yb) * u - (br.b1 - br.b) * 0.035 * 4 * u * (1 - u);
  }
  const u = (s - br.a) / (br.b - br.a), low = frameAt(r, (br.a + br.b) / 2).y + CABLE_LOW;
  const sag = (ya + yb) / 2 - low;
  return ya + (yb - ya) * u - sag * 4 * u * (1 - u);
}

/** The least distance from (x, z) to the road (every third point) and to the other paths kept clear. */
function nearest(r: Route, avoid: [number, number][], x: number, z: number): number {
  let d2 = Infinity;
  for (let k = 0; k < r.x.length; k += 3) { const dx = r.x[k] - x, dz = r.z[k] - z; if (dx * dx + dz * dz < d2) d2 = dx * dx + dz * dz; }
  for (const [px, pz] of avoid) { const dx = px - x, dz = pz - z; if (dx * dx + dz * dz < d2) d2 = dx * dx + dz * dz; }
  return Math.sqrt(d2);
}
/** Whether a tunnel's block is within `reach` m (along the road) of s: the tunnels' buildings stand where they must. */
const nearTunnel = (r: Route, s: number, reach: number): boolean => r.sections.some((q) => q.district === "tunnel" && q.s1 > s - reach && q.s0 < s + reach);
/** Whether a point is inside a keep-out box (grown by `grow`). */
export function inKeep(k: KeepOut, x: number, z: number, grow = 0): boolean {
  const fx = Math.sin(k.heading), fz = -Math.cos(k.heading), dx = x - k.x, dz = z - k.z;
  return Math.abs(dx * -fz + dz * fx) < k.hx + grow && Math.abs(dx * fx + dz * fz) < k.hz + grow;
}

/** The song's landmarks, from its route and the other paths kept clear (the freeway's crossing decks and exits). */
export function planLandmarks(r: Route, avoid: [number, number][] = []): Landmarks {
  const keep: KeepOut[] = [];
  const bridge = planBridge(r);
  if (bridge) {
    // (open water either side of it: no building within 130 m of its road)
    for (let s = bridge.a0 - 30; s <= bridge.b1 + 30; s += 30) {
      const f = frameAt(r, s);
      keep.push({ x: f.x, z: f.z, heading: f.heading, hx: 130, hz: 21 });
    }
  }
  // (and off the river, out to its ends: ground.ts's water)
  const river = planRiver(r, bridge);
  const clearOfKeep = (x: number, z: number, grow: number) => !keep.some((k) => inKeep(k, x, z, grow)) && !inRiver(river, x, z, grow + 10);
  const tower = planTower(r, avoid, clearOfKeep);
  if (tower) keep.push({ x: tower.x, z: tower.z, heading: -tower.rot, hx: tower.w / 2 + 10, hz: tower.w / 2 + 10 });
  const stadium = planStadium(r, avoid, clearOfKeep);
  if (stadium) keep.push({ x: stadium.x, z: stadium.z, heading: stadium.heading, hx: stadium.wide / 2 + 14, hz: stadium.long / 2 + 14 });
  return { tower, stadium, bridge, keep };
}

// ---------------------------------------------------------------------------------------------------------------------
// the supertall

/** The moment the supertall marks: the first drop, else the first chorus, else the loudest part past the song's first
 *  fifth (none in a song too short or too even to have one). */
export function towerMoment(r: Route): RouteSection | null {
  const drop = r.sections.find((s) => s.fn === "drop") ?? r.sections.find((s) => s.fn === "chorus");
  if (drop) return drop;
  const later = r.sections.filter((s) => s.s0 > r.length * 0.2 && s.district !== "tunnel");
  if (!later.length) return null;
  return later.reduce((a, b) => (b.level > a.level ? b : a));
}

/** Where the supertall stands: 450 to 1000 m ahead of the moment's start and within 19 degrees of straight ahead from
 *  it, beside the road (70 to 145 m off it), clear of the road, the paths and the tunnels; the side the seed likes
 *  first, then the place nearest the middle of the view at about 680 m. */
function planTower(r: Route, avoid: [number, number][], clearOfKeep: (x: number, z: number, grow: number) => boolean): Supertall | null {
  const sec = towerMoment(r);
  if (!sec) return null;
  const rnd = stream(hashKey(r.seed, "drive:supertall"));
  const style: TowerStyle = rnd() < 0.5 ? "glass" : rnd() < 0.6 ? "deco" : "retro";
  const w = 38 + rnd() * 12, h = 380 + rnd() * 100 + r.pace * 60;
  const like = rnd() < 0.5 ? -1 : 1, seed = Math.floor(rnd() * 900000);
  const v = frameAt(r, sec.s0);
  let best: Supertall | null = null, score = Infinity;
  for (let d = 450; d <= 1000; d += 25) {
    const s = sec.s0 + d;
    if (s > r.length + 150 || nearTunnel(r, s, 160)) continue;
    const f = frameAt(r, s);
    for (const lat of [70, 90, 115, 145]) for (const side of [like, -like]) {
      const x = f.x + f.rx * lat * side, z = f.z + f.rz * lat * side;
      const dx = x - v.x, dz = z - v.z, along = dx * v.fx + dz * v.fz, across = dx * v.rx + dz * v.rz;
      if (along < 400) continue;
      const angle = Math.atan2(Math.abs(across), along);
      if (angle > 0.33) continue;
      const sc = angle + Math.abs(along - 680) / 3000 + (side === like ? 0 : 0.08);
      if (sc >= score) continue;
      if (nearest(r, avoid, x, z) < (w / 2) * Math.SQRT2 + ROAD_HALF + 14 || !clearOfKeep(x, z, (w / 2) * Math.SQRT2 + 8)) continue;
      score = sc;
      best = { from: sec.s0, s, x, z, rot: Math.atan2(v.x - x, v.z - z), w, h, style, seed, sec };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------------------------------
// the stadium

/** A stadium in about three songs in five: beside an outskirts or highway section 450 m long or more (the sections in a
 *  seeded order, the outskirts first), 250 m or more into the road and short of its end, its long side along the road, 40 to 60 m off it, its wall clear of the road and
 *  the paths by 10 m. */
function planStadium(r: Route, avoid: [number, number][], clearOfKeep: (x: number, z: number, grow: number) => boolean): Stadium | null {
  const rnd = stream(hashKey(r.seed, "drive:stadium"));
  if (rnd() >= 0.6) return null;
  const long = 185 + rnd() * 35, wide = long * 0.78, roof = rnd() < 0.5, like: -1 | 1 = rnd() < 0.5 ? -1 : 1, seed = Math.floor(rnd() * 900000);
  const gap = 42 + rnd() * 18;
  const secs = r.sections
    .filter((q) => (q.district === "outskirts" || q.district === "highway") && q.s1 - q.s0 >= 450 && q.s0 < r.length)
    .map((q) => ({ q, k: (q.district === "outskirts" ? 0 : 1) + rnd() }))
    .sort((a, b) => a.k - b.k)
    .map((e) => e.q);
  const hx = wide / 2, hz = long / 2;
  for (const sec of secs) {
    const mid = (sec.s0 + Math.min(sec.s1, r.length)) / 2, half = (Math.min(sec.s1, r.length) - sec.s0) / 2 - 150;
    for (let o = 0; o <= half; o += 40) for (const s of o ? [mid + o, mid - o] : [mid]) {
      // (not before the song's start or right at its end: the car passes it in the show)
      if (s < 250 || s > r.length - 250 || nearTunnel(r, s, 220)) continue;
      const f = frameAt(r, s);
      for (const side of [like, -like as -1 | 1]) {
        const lat = (hx + gap) * side, x = f.x + f.rx * lat, z = f.z + f.rz * lat;
        if (!clearOfKeep(x, z, hz + 10)) continue;
        // (every point of the road and the paths outside the wall's ellipse grown by the road's half and 10 m)
        const fx = f.fx, fz = f.fz;
        const outside = (px: number, pz: number) => {
          const dx = px - x, dz = pz - z, a = (dx * -fz + dz * fx) / (hx + ROAD_HALF + 10), b = (dx * fx + dz * fz) / (hz + ROAD_HALF + 10);
          return a * a + b * b > 1;
        };
        let ok = true;
        for (let k = 0; k < r.x.length && ok; k += 3) if (Math.abs(r.x[k] - x) < hz + 30 && Math.abs(r.z[k] - z) < hz + 30) ok = outside(r.x[k], r.z[k]);
        for (const [px, pz] of avoid) if (ok) ok = outside(px, pz);
        if (ok) return { s, x, z, heading: f.heading, side, long, wide, roof, seed, sec };
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// the bridge

/** A suspension bridge on the longest waterfront section that holds one (BRIDGE_SECTION, 364 m, or more): its main span
 *  180 to 620 m, side spans a quarter of it to the anchorages, BRIDGE_END clear of the section's ends; where the road is straightest and
 *  level (it turns less than 0.7 rad and rises or falls less than 2 m over the whole bridge). */
export function planBridge(r: Route): Bridge | null {
  const secs = r.sections.filter((q) => q.district === "waterfront" && Math.min(q.s1, r.length) - q.s0 >= BRIDGE_SECTION).sort((a, b) => b.s1 - b.s0 - (a.s1 - a.s0));
  for (const sec of secs) {
    const lo = sec.s0 + BRIDGE_END, hi = Math.min(sec.s1, r.length) - BRIDGE_END;
    for (let span = Math.min(SPAN_MOST, ((hi - lo) / (1 + 2 * SIDE_SHARE)) * 1.0); span >= SPAN_LEAST; span *= 0.88) {
      const total = span * (1 + 2 * SIDE_SHARE);
      if (total > hi - lo) continue;
      let best = -1, turn = Infinity;
      for (let c = lo + total / 2; c <= hi - total / 2 + 0.01; c += 20) {
        let h0 = Infinity, h1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (let s = c - total / 2; s <= c + total / 2; s += DS) {
          const k = Math.min(r.heading.length - 1, Math.round(s / DS));
          h0 = Math.min(h0, r.heading[k]); h1 = Math.max(h1, r.heading[k]); y0 = Math.min(y0, r.y[k]); y1 = Math.max(y1, r.y[k]);
        }
        if (y1 - y0 < 2 && h1 - h0 < turn) { turn = h1 - h0; best = c; }
      }
      if (best >= 0 && turn < 0.7) {
        const a = best - span / 2, b = best + span / 2, side = span * SIDE_SHARE;
        return { a0: a - side, a, b, b1: b + side, top: towerTop(span), sec };
      }
    }
  }
  return null;
}

/** Whether the road at s is on the bridge (between its anchorages), and in its main span (between its towers). */
export const onBridge = (br: Bridge | null, s: number, margin = 0): boolean => !!br && s > br.a0 - margin && s < br.b1 + margin;
export const inSpan = (br: Bridge | null, s: number, margin = 0): boolean => !!br && s > br.a + margin && s < br.b - margin;

// ---------------------------------------------------------------------------------------------------------------------
// the river under the bridge

/** How far the river runs out each side of the road (m): past the grid's reach (grid-plan.ts, 800 m) and the water's
 *  draw distance (ground.ts, 1400 m), so from the bridge it goes off into the haze, not a pond with city past its end
 *  (the owner, 2026-12-18: "widen the rivers"). */
export const RIVER_MOST = 1500;
/** How near the river comes to another stretch of the road (m from its middle): the old clearance's box and margin. */
const RIVER_CLEAR = ROAD_HALF + 10;

/** The river under the bridge: a straight course of one width (the owner, 2026-12-18), not the road's frame (lines out
 *  square to the road, which fanned out on a bend's outside and folded on its inside). Its axis the line square to the
 *  road at the middle of its span, its banks parallel to it through the road's middle at the span's ends (a third of the
 *  way out along each side span: the anchorages on its banks). In the world, a point's `t` is across the river (along
 *  the road's forward at the axis) and its `u` along it (the road's right there: negative on the left). */
export interface River {
  /** its span along the road (m) */
  s0: number; s1: number;
  /** the axis's origin (the road's middle at the span's middle), its way out (unit, the right) and across (the forward) */
  ox: number; oz: number; nx: number; nz: number; tx: number; tz: number;
  /** its banks, across it (m of t) */
  t0: number; t1: number;
  /** how far it runs out on the left and the right (m of u, each positive): RIVER_MOST, or short of another stretch */
  end: [number, number];
}

/** A point of the world (x, z) in the river's terms: across it (t) and along it (u). */
export const riverTU = (rv: River, x: number, z: number): { t: number; u: number } => {
  const dx = x - rv.ox, dz = z - rv.oz;
  return { t: dx * rv.tx + dz * rv.tz, u: dx * rv.nx + dz * rv.nz };
};
/** The river's place (t across, u along) in the world. */
export const riverXZ = (rv: River, t: number, u: number): [number, number] => [rv.ox + rv.tx * t + rv.nx * u, rv.oz + rv.tz * t + rv.nz * u];
/** Whether a point is on the river's water, or within `pad` m of it (its banks and its ends). */
export const inRiver = (rv: River | null, x: number, z: number, pad = 0): boolean => {
  if (!rv) return false;
  const { t, u } = riverTU(rv, x, z);
  return t > rv.t0 - pad && t < rv.t1 + pad && u > -rv.end[0] - pad && u < rv.end[1] + pad;
};

/** The bridge's river: its span (as the water had it), its axis and banks, how far it runs out each side. It stops short
 *  of any other stretch of the road that comes within its width (RIVER_CLEAR from its banks or its end); near the
 *  bridge the road itself counts only where it comes back inside its banks (beyond them, it leaves the river). */
export function planRiver(r: Route, br: Bridge | null): River | null {
  if (!br) return null;
  const s0 = br.a - (br.a - br.a0) * 0.65, s1 = br.b + (br.b1 - br.b) * 0.65;
  const m = frameAt(r, (s0 + s1) / 2), a = frameAt(r, s0), b = frameAt(r, s1);
  const rv: River = { s0, s1, ox: m.x, oz: m.z, nx: m.rx, nz: m.rz, tx: m.fx, tz: m.fz, t0: 0, t1: 0, end: [RIVER_MOST, RIVER_MOST] };
  rv.t0 = riverTU(rv, a.x, a.z).t;
  rv.t1 = riverTU(rv, b.x, b.z).t;
  for (let k = 0; k < r.x.length; k += 2) {
    const s = k * DS;
    if (s >= s0 - 4 && s <= s1 + 4) continue;
    // (the road just off the bridge runs on from its banks: only back inside them, well in, does it stop the river)
    const own = s > s0 - 300 && s < s1 + 300, pad = own ? -RIVER_CLEAR : RIVER_CLEAR;
    const { t, u } = riverTU(rv, r.x[k], r.z[k]);
    if (t < rv.t0 - pad || t > rv.t1 + pad) continue;
    const i = u < 0 ? 0 : 1;
    rv.end[i] = Math.max(0, Math.min(rv.end[i], Math.abs(u) - RIVER_CLEAR));
  }
  return rv;
}

/** Where a line out from the road at s on a side (0 left, 1 right) crosses the river: from `lo` to `hi` m out (lo from 0),
 *  and whether it leaves by a bank (`bank`: land beyond) or the river's end; null where it misses. */
export function riverOn(r: Route, rv: River, s: number, i: 0 | 1): { lo: number; hi: number; bank: boolean } | null {
  const f = frameAt(r, s), sd = i ? 1 : -1;
  const { t, u } = riverTU(rv, f.x, f.z);
  const dt = sd * (f.rx * rv.tx + f.rz * rv.tz), du = sd * (f.rx * rv.nx + f.rz * rv.nz);
  let lo = 0, hi = Infinity, bank = false;
  // (each bound a + b L >= 0 along the line, L metres out)
  const bound = (a: number, b: number, isBank: boolean) => {
    if (Math.abs(b) < 1e-9) { if (a < 0) lo = Infinity; return; }
    const L = -a / b;
    if (b > 0) lo = Math.max(lo, L);
    else if (L < hi) { hi = L; bank = isBank; }
  };
  bound(t - rv.t0, dt, true);
  bound(rv.t1 - t, -dt, true);
  bound(u + rv.end[0], du, false);
  bound(rv.end[1] - u, -du, false);
  return lo < hi ? { lo, hi, bank } : null;
}
