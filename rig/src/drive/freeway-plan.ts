// The night drive's freeway, planned (the world plan's phase 3, docs/DRIVE-WORLD-PLAN.md section 1): where its deck
// stands on pylons, where its gantries, exits and crossing decks go, and the made-up names on its signs. Plain data and
// functions (freeway.test.ts); freeway.ts builds the pieces, city.ts keeps the buildings clear of them.
import { frameAt, frameOf, sectionAt, stream, ROAD_HALF, type Route, type RouteSection, type District } from "./route.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";
import type { River } from "./landmarks-plan.ts";

/** The deck's slab: the fascia from the barrier's top (1.15 m over the road) down to its underside, DECK_SLAB under the
 *  road; a deck lower than DECK_SOLID stands on an embankment, its fascia down to the ground. */
export const DECK_SLAB = 1.7, DECK_SOLID = 4, DECK_EDGE = ROAD_HALF + 0.45, BARRIER_TOP = 1.15;
/** The deck's underside at road height y: the slab's, or the ground where the deck is an embankment (eased between). */
export const deckUnder = (y: number): number => (y <= DECK_SOLID ? 0 : Math.min(y - DECK_SLAB, (y - DECK_SOLID) * 3));
/** Where the deck stands on pylons: its underside this high or more. */
export const PYLON_LEAST = 2.5;

// ---------------------------------------------------------------------------------------------------------------------
// the crossings: planned before the city (city.ts keeps its buildings clear of them)

export interface Crossing {
  /** where it crosses the road (m along it), its height, its turn from square across the road (rad), its length (m) */
  s: number; y: number; turn: number; length: number;
  /** above the road or under it */
  above: boolean;
}

/** The decks crossing the highway (one in each highway section long enough, at a seeded place, above or under it), and
 *  a break's overpass. */
export function planCrossings(r: Route): Crossing[] {
  const out: Crossing[] = [];
  for (const sec of r.sections) {
    const rnd = stream(hashKey(sec.style, `drive:crossing:${sec.ret}`));
    const a = Math.max(0, sec.s0), b = Math.min(r.length, sec.s1);
    if (sec.district === "highway" && b - a > 500) {
      const s = a + (b - a) * (0.3 + rnd() * 0.4);
      const y = frameAt(r, s).y;
      const above = y < 18 || rnd() < 0.6;
      // (square across the road, or turned as a diagonal avenue of the city grid is, 34 to 51 degrees: the grid's square
      // cross streets meet a deck turned less at so slight an angle that their crossing runs on for a block; 2026-12-18)
      const yy = above ? y + 12.5 + rnd() * 3 : y - 10.5, u = rnd() - 0.5;
      const turn = Math.abs(u) < 0.2 ? 0 : Math.sign(u) * (0.6 + ((Math.abs(u) - 0.2) / 0.3) * 0.3);
      out.push({ s, y: yy, turn, length: 700, above });
    }
    if (sec.overpass) {
      // (25 m in, or half way along a short one; never in a tunnel)
      const s = Math.max(a, sec.s0) + Math.min(25, (b - a) / 2);
      if (sectionAt(r, s).district !== "tunnel") out.push({ s, y: frameAt(r, s).y + 12.5, turn: 0, length: 160, above: true });
    }
  }
  return out;
}

/** A crossing's line: points every `step` metres along it (world x, z). */
export function crossingPath(r: Route, c: Crossing, step = 4): [number, number][] {
  // (its line the road's right turned toward the road's forward by `turn`, as a piece placed at -heading + turn)
  const f = frameAt(r, c.s);
  const dx = Math.cos(c.turn) * f.rx + Math.sin(c.turn) * f.fx, dz = Math.cos(c.turn) * f.rz + Math.sin(c.turn) * f.fz;
  const out: [number, number][] = [];
  for (let u = -c.length / 2; u <= c.length / 2; u += step) out.push([f.x + dx * u, f.z + dz * u]);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// the gantries and the exits: planned before the city too

export interface Gantry { s: number; sec: RouteSection; next: RouteSection; dist: number }

/** A gantry before every change of district, 140 to 320 m before it (six seconds at the car's speed), half way between
 *  two beats (the lamps stand on them); none in a tunnel or in the first 200 m. */
export function planGantries(r: Route): Gantry[] {
  const out: Gantry[] = [];
  r.sections.forEach((sec, i) => {
    if (i === 0) return;
    const prev = r.sections[i - 1];
    if (sec.district === prev.district || sec.s0 < 200) return;
    const v = Math.max(15, (sec.s0 - prev.s0) / Math.max(1, sec.start - prev.start));
    let s = sec.s0 - Math.max(140, Math.min(320, v * 6));
    s = Math.max(s, prev.s0 + 60);
    const k = r.beats.findIndex((bt) => bt.s >= s);
    if (k > 0) s = (r.beats[k - 1].s + r.beats[k].s) / 2;
    if (s >= sec.s0 - 40 || sectionAt(r, s).district === "tunnel") return;
    out.push({ s, sec: prev, next: sec, dist: sec.s0 - s });
  });
  return out;
}

/** An exit: a one-lane ramp leaving the deck's right edge past a gantry and curving off and down into the city, then
 *  on as a street at ground level, turning away from the road and running out into the city until the haze has it
 *  (the owner, 2026-12-18: "the off ramps kinda just go off to nothing"). Its middle line every EXIT_STEP metres: where
 *  it is (x, z), how high, and how far it is from the road's middle (the street's points: the landing's s, their lat
 *  their distance from the road's nearest point); `street` the index of the street's first point. */
export interface Exit {
  s: number; pts: { x: number; z: number; y: number; lat: number; s: number }[]; street: number;
  /** the road's place whose square across it the street runs along once it has turned (grid-plan.ts's cross street
   *  there: the exit's street a street of the city's grid) */
  cross: number;
}
export const EXIT_STEP = 6, EXIT_HALF = 2.6;
/** The street after a ramp: the turn's radius, as far as it may run from the landing, and how close it may come to the
 *  road (on a bend that turns toward it) or another exit. */
const STREET_TURN = 50, STREET_LONG = 560, STREET_CLEAR = 30;
/** How far an exit keeps from the river's water (m from its middle): its half, and the river's quay, bank street and
 *  pavement (grid-plan.ts's RIVER_EDGE), so that it lands among the city's blocks, not on the water or its bank street. */
export const EXIT_RIVER = EXIT_HALF + 14;
/** Whether a point is within `pad` m of the river's water (landmarks-plan.ts's inRiver, here without importing it). */
export const nearRiverOf = (rv: River | null, x: number, z: number, pad: number): boolean => {
  if (!rv) return false;
  const dx = x - rv.ox, dz = z - rv.oz, t = dx * rv.tx + dz * rv.tz, u = dx * rv.nx + dz * rv.nz;
  return t > rv.t0 - pad && t < rv.t1 + pad && u > -rv.end[0] - pad && u < rv.end[1] + pad;
};
/** The exits, one past each gantry where it can be; none whose ramp or street would come within EXIT_RIVER of the
 *  river under the bridge (`river`, landmarks-plan.ts's planRiver: planned from the road alone, before the exits): a ramp
 *  down into the water, or a street out along it, has nothing of the city to land in (two did, on Get Lucky and Once
 *  Upon a Time, 2026-12-18). */
export function planExits(r: Route, gantries: Gantry[], river: River | null = null): Exit[] {
  const out: Exit[] = [];
  // the road's middle every 10 m, to keep the streets off it
  const mid: [number, number][] = [];
  for (let s = 0; s <= r.length; s += 10) { const f = frameAt(r, s); mid.push([f.x, f.z]); }
  const fromRoad = (x: number, z: number) => { let b = Infinity; for (const [mx, mz] of mid) b = Math.min(b, (mx - x) ** 2 + (mz - z) ** 2); return Math.sqrt(b); };
  for (const g of gantries) {
    const s0 = g.s + 45;
    const y0 = frameAt(r, s0).y;
    if (y0 < 6 || sectionAt(r, s0).district === "tunnel") continue;
    const L = Math.min(420, Math.max(160, y0 * 18));
    if (s0 + L > r.length) continue;
    // (never two at once: a ramp leaving before the last one has landed would cross it)
    if (out.length && s0 < out[out.length - 1].pts[out[out.length - 1].street].s + 40) continue;
    const pts: Exit["pts"] = [];
    for (let u = 0; u <= L + 1e-6; u += EXIT_STEP) {
      const f = frameAt(r, s0 + u);
      const k = u / L, ease = k * k * (3 - 2 * k);
      const lat = DECK_EDGE + 0.35 + EXIT_HALF + 0.0006 * u * u;
      // (never above the road beside it, and never climbing where the road does)
      const y = Math.min(f.y, y0 * (1 - ease), pts.length ? pts[pts.length - 1].y : Infinity);
      pts.push({ x: f.x + f.rx * lat, z: f.z + f.rz * lat, y, lat, s: s0 + u });
    }
    // the street: from the landing, turning to the road's right on an arc, then straight on square to the road at the
    // place it has come to (the city's grid's cross street there, grid-plan.ts: the arc's aim kept on the square across
    // the road from wherever it is, so on a bend it ends on that line, not on the landing's)
    const street = pts.length - 1, land = pts[street], prev = pts[street - 1];
    let h = Math.atan2(land.z - prev.z, land.x - prev.x);
    const wrap = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
    const dh = EXIT_STEP / STREET_TURN;
    let x = land.x, z = land.z, run = 0, at = land.s, cross = NaN;
    const others = out.flatMap((e) => e.pts);
    while (run < STREET_LONG) {
      if (isNaN(cross)) {
        at = frameOf(r, x, z, at).s;
        const f = frameAt(r, at), want = Math.atan2(f.rz, f.rx), turn = wrap(want - h);
        if (Math.abs(turn) <= dh) { h = want; cross = at; } else h += dh * Math.sign(turn);
      }
      const nx = x + Math.cos(h) * EXIT_STEP, nz = z + Math.sin(h) * EXIT_STEP;
      const away = fromRoad(nx, nz);
      if (run > 40 && away < STREET_CLEAR) break;
      if (others.some((q) => (q.x - nx) ** 2 + (q.z - nz) ** 2 < 24 ** 2)) break;
      x = nx; z = nz; run += EXIT_STEP;
      pts.push({ x, z, y: 0, lat: away, s: land.s });
    }
    // (a street stopped before it had turned: the square across the road through its end)
    if (isNaN(cross)) cross = frameOf(r, x, z, at).s;
    if (pts.some((q) => nearRiverOf(river, q.x, q.z, EXIT_RIVER))) continue;
    out.push({ s: s0, pts, street, cross });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// the names on the signs: made up, from the seed and the section's music (the same music, the same place)

const NAMES = {
  first: ["Halvard", "Meridian", "Calder", "Vantage", "Orin", "Sterling", "Corvane", "Ashby", "Lumen", "Tessaly", "Marlowe", "Kestrel", "Juniper", "Brannock", "Delphine", "Arden", "Solace", "Crane", "Ivory", "Larkin"],
  downtown: ["Center", "Heights", "Row", "Plaza", "Square", "Towers", "Exchange", "Commons"],
  waterfront: ["Quay", "Harbor", "Basin", "Wharf", "Marina", "Docks", "Landing"],
  strip: ["Market", "Mile", "Arcade", "Bazaar", "Lanes", "Promenade"],
  stripFirst: ["Lantern", "Jade", "Copper", "Silk", "Paper", "Mercado", "Ember", "Vermilion"],
  outskirts: ["Flats", "Yards", "Junction", "Fields", "Reach", "Works"],
  highway: ["Skyway", "Orbital", "Express", "Loop", "Causeway"],
  tunnel: ["Tunnel", "Underpass", "Bore"],
};
const KIND: Record<District, string> = { downtown: "City Center", waterfront: "Waterfront", strip: "Market District", outskirts: "Outer Districts", highway: "Elevated", ramp: "Elevated", tunnel: "Tunnel" };

/** A district's name on the signs: from the seed and the section's music, so a returning verse returns to the same
 *  place. */
export function districtName(seed: number, sec: RouteSection): { name: string; kind: string } {
  const rnd = stream(hashKey(seed, `drive:name:${sec.district}:${sec.music}`));
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const d = sec.district;
  if (d === "highway" || d === "ramp") return { name: `${pick(NAMES.highway)} ${2 + Math.floor(rnd() * 88)}`, kind: KIND[d] };
  if (d === "tunnel") return { name: `${pick(NAMES.first)} ${pick(NAMES.tunnel)}`, kind: KIND[d] };
  if (d === "strip") return { name: `${pick(NAMES.stripFirst)} ${pick(NAMES.strip)}`, kind: KIND[d] };
  return { name: `${pick(NAMES.first)} ${pick(NAMES[d])}`, kind: KIND[d] };
}
