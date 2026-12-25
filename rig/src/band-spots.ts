// The band's follow spots (the owner, 2026-11-16: "i think we should probably add some spots that are specifically for
// the band/dj"): a row of hanging spots on the first house truss (rig/scenes/house.json `band-spot`), the rig's to drive
// and never a sheet's. Each takes a player, the nearest along the row in the stage's order (no two beams crossing), and
// follows them about the stage, their chest as the band rig poses them (a wander, a walk to the middle); dim while the
// song plays, up full on the camera's close shot of that player (planner/src/rules/shots.ts) and through their solo (the
// one the performer steps forward for: band.ts soloistOf). They are the show's light like any other: they light the
// band, the floor and the haze as every spot does, and they dim with the room (the show's own heads and lasers), so a
// blackout stays black; a close shot keeps a little of its player lit through one.
//
// The sheet's band light (planner/src/rules/band-light.ts; the owner, 2026-11-22: "dark points with the band ... having
// them lit would be a good accent for the more subtle moments"), where the sheet has one, says the rest: the level
// every spot stands at, passage by passage (highest where the music is quiet), their colour, the darks (a black look,
// the breath before an arrival), and the accents: a flash on each player's own hits (the hits that stand out of the
// part: `accentHits`), a strobe on them at a build's end. Then the room no longer dims them: the sheet's darks do. The
// singer's lines bring the singer's spot up (`sing`), as a close shot and a solo bring a player's to its lead.
import { Vector3 } from "three";
import { HEAD_PIVOT, type HeadDef } from "./rig";
import type { Role, StageSet, Band } from "./stage";
import { soloistOf } from "../../planner/src/rules/band.ts";
import type { BandLightShow, LaneHits, LaneNotes } from "./cues";

type V3 = [number, number, number];

export const BAND_SPOT = {
  /** the house's cluster of them */
  cluster: "band-spot",
  /** a player's spot while the song plays, and on the camera's close shot of them or their solo */
  base: 0.22, lead: 0.75,
  /** the room's light (the summed levels of the show's own pairs, the strobes and blinders aside) at which the band's
   *  spots are at their level; under it they dim with it */
  room: 0.8,
  /** a close shot's spot through a dark room: this share of its level at the least */
  keep: 0.6,
  /** seconds a lead comes up before its moment, and goes down after it */
  up: 0.6, down: 1.2,
  /** the beam (degrees) and its colour, a warm white */
  zoom: 7, colour: [1, 0.9, 0.78] as V3,
  /** with the sheet's band light: the singer's spot while a line is sung (its level at the least), the gap (s) that
   *  ends a line, and its rise and fall (s) */
  sing: 0.6, line: 1.5, singUp: 0.3, singDown: 1,
  /** a flash: its fall (s); the hits it takes, those a `gap` (s) after the part's last or louder than `loud` of the
   *  part's own (a quantile of its velocities), never two nearer than `every` (s) */
  flashFall: 0.22, gap: 0.3, loud: 0.75, every: 0.3,
  /** a strobe: each hit on for `on` (s), white, never two nearer than `every`; between, the spot at `floor` of its
   *  level */
  strobe: { on: 0.05, every: 1 / 12, floor: 0.25 },
  /** the drummer's hits: the snare, the toms and the cymbals (the kick and the hats are the pulse, not an accent) */
  kit: ["snare", "toms", "cymbals", "crash", "ride"],
  /** the height over a player's mark the spot aims at without the players drawn (their chest), a seated one's */
  chest: 1.25, seated: 0.95,
};

/** Which head takes which player: the players in the stage's order across (x) matched to the heads in theirs, each
 *  player a head of its own, the least travel across in all (no two beams crossing); a head left over stays dark. */
export function assignSpots(heads: readonly { pos: readonly number[] }[], players: readonly { role: Role; x: number }[]): Map<Role, number> {
  const P = [...players].sort((a, b) => a.x - b.x), H = heads.map((h, k) => ({ k, x: h.pos[0] })).sort((a, b) => a.x - b.x);
  const n = Math.min(P.length, H.length), m = H.length;
  // cost[i][j]: the first i players on heads among the first j, in order
  const cost: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity));
  for (let j = 0; j <= m; j++) cost[0][j] = 0;
  for (let i = 1; i <= n; i++) for (let j = i; j <= m; j++) cost[i][j] = Math.min(cost[i][j - 1], cost[i - 1][j - 1] + Math.abs(P[i - 1].x - H[j - 1].x));
  const out = new Map<Role, number>();
  for (let i = n, j = m; i > 0; j--) if (cost[i][j] !== cost[i][j - 1]) { out.set(P[i - 1].role, H[j - 1].k); i--; }
  return out;
}

/** The pan and tilt that point a head at a point (its own frame: the right member of a pair is the mirror image). */
export function aimAt(head: { pos: readonly number[]; frame: HeadDef["frame"] }, at: V3): { pan: number; tilt: number } {
  const f = head.frame, u = f.up;
  const d = new Vector3(at[0] - (head.pos[0] + u[0] * HEAD_PIVOT), at[1] - (head.pos[1] + u[1] * HEAD_PIVOT), at[2] - (head.pos[2] + u[2] * HEAD_PIVOT)).normalize();
  const lx = d.x * f.right[0] + d.y * f.right[1] + d.z * f.right[2];
  const ly = d.x * f.up[0] + d.y * f.up[1] + d.z * f.up[2];
  const lz = d.x * f.fwd[0] + d.y * f.fwd[1] + d.z * f.fwd[2];
  return { pan: (Math.atan2(lx, lz) * 180) / Math.PI, tilt: (Math.acos(Math.max(-1, Math.min(1, ly))) * 180) / Math.PI };
}

/** The spans each player leads: the camera's close shots of them (a cut to `close-<role>` until the next cut) and their
 *  solos. `camera`: the sheet's camera cues; `timeAt`: a bar and beat's time (the show's grid). */
export function leadsOf(camera: readonly { bar: number; beat?: number; params?: Record<string, unknown> }[], timeAt: (bar: number, beat: number) => number, band: Band): Map<Role, [number, number][]> {
  const out = new Map<Role, [number, number][]>();
  const add = (role: Role | null, a: number, b: number) => { if (!role || !(b > a)) return; const l = out.get(role) ?? []; l.push([a, b]); out.set(role, l); };
  const cuts = camera.filter((c) => c.params?.move === "cut").map((c) => { let t = NaN; try { t = timeAt(c.bar, c.beat ?? 1); } catch { /* off the grid */ } return { t, preset: String(c.params?.preset ?? "") }; }).filter((c) => Number.isFinite(c.t)).sort((a, b) => a.t - b.t);
  cuts.forEach((c, k) => { if (c.preset.startsWith("close-")) add(c.preset.slice(6) as Role, c.t, cuts[k + 1]?.t ?? c.t + 8); });
  for (const s of band.cues?.solos ?? []) add(soloistOf(band.members, s.lane), s.start, s.end);
  return out;
}

/** How far into a lead a time is (0 to 1): up over `up` seconds before a span, down over `down` after it. */
export function leadAt(spans: readonly [number, number][] | undefined, t: number): number {
  let v = 0;
  for (const [a, b] of spans ?? []) {
    const e = t < a ? 1 - (a - t) / BAND_SPOT.up : t > b ? 1 - (t - b) / BAND_SPOT.down : 1;
    if (e > v) v = e;
  }
  return Math.max(0, Math.min(1, v));
}

/** The hits a player's flash takes, from its parts' hits ([time, velocity], sorted): those that stand out of the
 *  part (a `gap` after the one before, or louder than its `loud` quantile), never two nearer than `every`; each with
 *  its strength (its velocity over the part's loudest, half at the least). */
export function accentHits(hits: LaneHits, every = BAND_SPOT.every): [number, number][] {
  if (!hits.length) return [];
  const vs = hits.map((h) => h[1]).sort((a, b) => a - b), loud = vs[Math.floor(BAND_SPOT.loud * (vs.length - 1))], top = vs[vs.length - 1] || 1;
  const out: [number, number][] = [];
  let prev = -Infinity, last = -Infinity;
  for (const [t, v] of hits) {
    if ((t - prev >= BAND_SPOT.gap || v > loud) && t - last >= every) { out.push([t, Math.max(0.5, Math.min(1, v / top))]); last = t; }
    prev = t;
  }
  return out;
}

/** Every hit's time, never two nearer than `every` (a strobe's). */
export function strobeHits(hits: LaneHits, every = BAND_SPOT.strobe.every): number[] {
  const out: number[] = [];
  for (const [t] of hits) if (!out.length || t - out[out.length - 1] >= every) out.push(t);
  return out;
}

/** The spans a singer sings: the voice's notes ([onset, end, ...], sorted), joined over gaps under `gap` seconds. */
export function linesOf(notes: LaneNotes | undefined, gap = BAND_SPOT.line): [number, number][] {
  const out: [number, number][] = [];
  for (const n of notes ?? []) {
    const last = out[out.length - 1];
    if (last && n[0] - last[1] < gap) last[1] = Math.max(last[1], n[1]); else out.push([n[0], Math.max(n[0], n[1])]);
  }
  return out;
}

/** The index of the last of sorted times at or before t, or -1. */
function lastAt(ts: readonly number[], t: number): number {
  let lo = 0, hi = ts.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m] <= t) { k = m; lo = m + 1; } else hi = m - 1; }
  return k;
}

/** How far into a span a time is (0 to 1), up over `up` before it and down over `down` after it (leadAt's, for many
 *  sorted spans). */
export function spanAt(spans: readonly [number, number][], starts: readonly number[], t: number, up: number, down: number): number {
  const k = lastAt(starts, t + up);
  let v = 0;
  for (let i = Math.max(0, k - 2); i <= k && i < spans.length; i++) {
    const [a, b] = spans[i];
    const e = t < a ? 1 - (a - t) / up : t > b ? 1 - (t - b) / down : 1;
    if (e > v) v = e;
  }
  return Math.max(0, Math.min(1, v));
}

/** The parts a player's hits are taken from: the drummer's snare, toms and cymbals (the kick where it has none);
 *  anyone else's own lanes. */
export function playerLanes(role: Role, member: { lane: string; also?: string[] }, lanes: Record<string, LaneHits>): string[] {
  if (role === "drums") { const kit = BAND_SPOT.kit.filter((l) => lanes[l]?.length); return kit.length ? kit : [member.lane]; }
  return [member.lane, ...(member.also ?? [])].filter((l) => lanes[l]?.length);
}

const WHITE: V3 = [1, 1, 1];

export class BandSpots {
  /** each head's player (heads with none stay dark) */
  readonly seats = new Map<HeadDef, Role>();
  private readonly marks: Map<Role, V3>;
  /** with the sheet's band light: each player's flash hits (times, strengths) and strobe hits; the singer's lines */
  private readonly flashes = new Map<Role, { t: number[]; s: number[] }>();
  private readonly strobes = new Map<Role, number[]>();
  private readonly lines: [number, number][] = [];
  private readonly lineStarts: number[] = [];

  /** `light`: the sheet's band light (null: the rig's own, dimmed by the room); `music`: the show's lanes and notes,
   *  the players' hits and the singer's lines (with the band light) */
  constructor(readonly heads: readonly HeadDef[], set: StageSet, private readonly leads: Map<Role, [number, number][]>, private readonly light: BandLightShow | null = null, music: { lanes: Record<string, LaneHits>; notes: Record<string, LaneNotes> } | null = null) {
    const players = (Object.entries(set.marks) as [Role, { at: V3 }][]).filter(([role]) => set.band.members.some((m) => m.role === role));
    const byHead = assignSpots(heads, players.map(([role, m]) => ({ role, x: m.at[0] })));
    for (const [role, k] of byHead) this.seats.set(heads[k], role);
    this.marks = new Map(players.map(([role, m]) => [role, [m.at[0], m.at[1] + (role === "piano" || role === "drums" ? BAND_SPOT.seated : BAND_SPOT.chest), m.at[2]] as V3]));
    if (light && music) {
      const merged = (ls: string[]): LaneHits => ls.flatMap((l) => music.lanes[l] ?? []).sort((a, b) => a[0] - b[0]);
      for (const m of set.band.members) {
        // the singer's spot is steady on a line: no flash; in a strobe it takes the drummer's hits
        const own = m.role === "vocals" ? [] : playerLanes(m.role, m, music.lanes);
        const hits = accentHits(merged(own));
        this.flashes.set(m.role, { t: hits.map((h) => h[0]), s: hits.map((h) => h[1]) });
        this.strobes.set(m.role, strobeHits(merged(own.length ? own : playerLanes("drums", { lane: "snare" }, music.lanes))));
      }
      if (set.band.members.some((m) => m.role === "vocals")) { this.lines.push(...linesOf(music.notes.vocals)); this.lineStarts.push(...this.lines.map((s) => s[0])); }
    }
  }

  /** A player's level at t as the sheet's band light has it (before the breaths), and whether a strobe's hit has it
   *  white. `e`: how far into one of its leads (a close shot, a solo). */
  level(role: Role, t: number, e: number): { v: number; white: boolean } {
    const L = this.light;
    if (!L) return { v: BAND_SPOT.base + (BAND_SPOT.lead - BAND_SPOT.base) * e, white: false };
    const base = L.level.valueAt(t);
    // dark with the set: only a close shot keeps a little of its player, as it did in a dark room
    if (base <= 1e-3) return { v: BAND_SPOT.lead * BAND_SPOT.keep * e, white: false };
    let v = base;
    if (role === "vocals" && this.lines.length && BAND_SPOT.sing > v) v += (BAND_SPOT.sing - v) * spanAt(this.lines, this.lineStarts, t, BAND_SPOT.singUp, BAND_SPOT.singDown);
    if (e > 0 && BAND_SPOT.lead > v) v += (BAND_SPOT.lead - v) * e;
    const acc = L.accents.find((a) => a.t0 <= t && t < a.t1);
    if (acc?.style === "flash") {
      const f = this.flashes.get(role);
      const k = f ? lastAt(f.t, t) : -1;
      if (k >= 0 && f!.t[k] >= acc.t0) { const x = 1 - (t - f!.t[k]) / BAND_SPOT.flashFall; if (x > 0) v += (1 - v) * acc.depth * f!.s[k] * x * x; }
    } else if (acc?.style === "strobe") {
      const st = this.strobes.get(role) ?? [];
      const k = lastAt(st, t);
      if (k >= 0 && st[k] >= acc.t0 && t - st[k] < BAND_SPOT.strobe.on) return { v: 1, white: true };
      v *= BAND_SPOT.strobe.floor;
    }
    return { v: Math.min(1, v), white: false };
  }

  /** Every head's aim, level and colour at t: `where` the players' chests now (BandRig.where; their marks without the
   *  players drawn), `room` the room's light (it dims them where the sheet has no band light). */
  at(t: number, where: Map<Role, V3> | null, room: number, put: (head: HeadDef, pan: number, tilt: number, intensity: number, colour: V3) => void): void {
    const dim = Math.max(0, Math.min(1, room / BAND_SPOT.room));
    const colour = this.light ? (this.light.colour.valueAt(t) as V3) : BAND_SPOT.colour;
    const dip = this.light ? this.light.dips.gainAt(t) : 1;
    for (const head of this.heads) {
      const role = this.seats.get(head);
      const at = role ? where?.get(role) ?? this.marks.get(role) : undefined;
      if (!role || !at) { put(head, 0, 40, 0, colour); continue; }
      const e = leadAt(this.leads.get(role), t);
      const { pan, tilt } = aimAt(head, at);
      const { v, white } = this.level(role, t, e);
      put(head, pan, tilt, this.light ? v * dip : v * Math.max(dim, BAND_SPOT.keep * e), white ? WHITE : colour);
    }
  }
}
