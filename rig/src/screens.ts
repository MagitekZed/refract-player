// The big screens (the owner's list of 2026-12-03, "big screens with the live camera": side screens, and the wall
// taking the feed; 2026-12-08, "yeah, lets do those ... all the looks should match the music style. perhaps a small
// pool of options for each genre that is selected by the seed?"). An arena hangs a screen each side of the stage and
// shows the band on them as it plays, close: the singer while they sing, a soloist through the solo, the drummer on a
// run of fills, the band between; and at the big moments the wall behind the band takes the same picture.
//
//   the side screens   16:9, hung from the steel outside the stage (and outside the PA, where a song flies one), turned
//                      a little toward the room, every stage where there is a hall to hang them in
//   the feed           its own camera, cutting on the bars by what the music does (feedTakes): it follows the sheet's
//                      leads (the camera's close shots and the solos), else the voice while it sings, else the busiest
//                      player, else the band; never three takes alike in a row but a solo's; a slow push through each
//                      take and an operator's hands (film.ts driftAt)
//   the wall           takes the feed through a solo and the second half of each sung chorus, no more than a quarter
//                      of the song (the last chorus kept first), crossfading in and out; in a 16:9 window in its middle,
//                      the programme dimmed either side. A DJ's song (no singer, no solos) keeps its programmes
//   the looks          by the kind of music and the seed (as the finishes and the film look): the shot's own colour,
//                      black and white, two of the show's own colours across its greys, or its grey in the show's key
//
// `?screens=0` hangs none and the wall keeps its programmes; `?screenlook=<name>` any song in that look; `?wallfeed=0`
// the side screens without the wall. This file is the choosing and what can be tested without a GPU; the drawing is
// src/screen-nodes.ts.
import { familyFor, type Family } from "../../planner/src/library/palette.ts";
import { draw } from "./film";

export type ScreenLookName = "colour" | "mono" | "duotone" | "tint";
export interface ScreenLook {
  name: ScreenLookName;
  /** how much of the shot's own colour (1 all of it, 0 grey), of the show's two colours across its greys, of its grey
   *  in the show's key colour; the contrast (a power on its brightness); the LED rows' dark lines */
  colour: number; duo: number; tint: number; contrast: number; lines: number;
}
export const SCREEN_LOOKS: Record<ScreenLookName, ScreenLook> = {
  colour: { name: "colour", colour: 1, duo: 0, tint: 0, contrast: 1.1, lines: 0.12 },
  mono: { name: "mono", colour: 0, duo: 0, tint: 0, contrast: 1.35, lines: 0.18 },
  duotone: { name: "duotone", colour: 0, duo: 1, tint: 0, contrast: 1.25, lines: 0.2 },
  tint: { name: "tint", colour: 0, duo: 0, tint: 0.75, contrast: 1.15, lines: 0.14 },
};
export const SCREEN_LOOK_NAMES = Object.keys(SCREEN_LOOKS) as ScreenLookName[];

/** The looks each family's screens wear, and how often: metal and dark folk-rock mostly in black and white; the
 *  electric family in two of its colours; a warm ballad in colour; a dream tinted; hip-hop and disco in colour or two
 *  colours. */
export const FAMILY_SCREENS: Record<Family, [ScreenLookName, number][]> = {
  blood: [["mono", 0.6], ["colour", 0.4]],
  uv: [["duotone", 0.5], ["mono", 0.3], ["colour", 0.2]],
  "night-candle": [["mono", 0.5], ["tint", 0.3], ["colour", 0.2]],
  candle: [["colour", 0.5], ["tint", 0.3], ["mono", 0.2]],
  dream: [["tint", 0.5], ["colour", 0.3], ["duotone", 0.2]],
  hot: [["colour", 0.5], ["duotone", 0.3], ["mono", 0.2]],
  sand: [["colour", 0.4], ["duotone", 0.4], ["tint", 0.2]],
};
/** A rock song in a show band's family: a rock show's screens. */
export const ROCK_SCREENS: Partial<Record<Family, [ScreenLookName, number][]>> = {
  hot: [["mono", 0.5], ["colour", 0.5]],
  sand: [["mono", 0.5], ["colour", 0.5]],
};

/** A song's screens' look: one of its family's by its seed (a stream of its own: not the film look's draw). */
export function screenFor(family: Family, seed: number, rock = false): ScreenLookName {
  const list = (rock && ROCK_SCREENS[family]) || FAMILY_SCREENS[family];
  let u = draw((seed | 0) ^ 0x5c4e3e);
  for (const [name, share] of list) { if (u < share) return name; u -= share; }
  return list[list.length - 1][0];
}

/** The look a show's screens wear: the one named, else the song's by its tags and seed; colour for a song with none. */
export function screenOf(asked: string | null, map: { character?: { song_tags?: Record<string, [string, number][]> } } | null | undefined, seed: number, rock = false): ScreenLook {
  if (asked && asked in SCREEN_LOOKS) return SCREEN_LOOKS[asked as ScreenLookName];
  const tags: Record<string, number> = {};
  for (const group of Object.values(map?.character?.song_tags ?? {})) for (const [t, s] of group) tags[t] = s;
  return Object.keys(tags).length ? SCREEN_LOOKS[screenFor(familyFor(tags).family, seed, rock)] : SCREEN_LOOKS.colour;
}

/** The show's two colours (linear RGB, 0 to 1) for the duotone and the tint: the two its looks name most, near-white
 *  ones aside; a cool pair where it names none. */
export function showHues(looks: Record<string, { roles?: Record<string, { hex?: string }> }> | null | undefined): [[number, number, number], [number, number, number]] {
  const count = new Map<string, number>();
  for (const look of Object.values(looks ?? {})) for (const r of Object.values(look.roles ?? {})) {
    const hex = r.hex?.toLowerCase();
    if (!hex || !/^#[0-9a-f]{6}$/.test(hex)) continue;
    const [R, G, B] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    if (Math.max(R, G, B) - Math.min(R, G, B) < 0.25) continue;   // a white or a grey: no colour
    count.set(hex, (count.get(hex) ?? 0) + 1);
  }
  const lin = (hex: string): [number, number, number] => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  const top = [...count.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([h]) => h);
  const a = top[0] ?? "#3070ff", b = top[1] ?? (top[0] ? "#f0f0ff" : "#60e0ff");
  return [lin(a), lin(b)];
}

/** Where the side screens hang: 16:9, `wide` across, its bottom `bottom` over the floor, its middle `x` out from the
 *  stage's (the PA hangs at 16.2, a box 1.2 wide: the screen's inner edge clear of it) and `z` along the room (the
 *  balcony's sides begin 2.5 m past the lip, at 4.5: the screen's outer edge stops short of it), turned `yaw` degrees
 *  toward the room's middle; at least `wall` m from the side wall; a frame `frame` deep round it, hung on two rods
 *  `rods` m either side of its middle. */
export const SIDE = { x: 20.2, z: 0.6, bottom: 5.0, wide: 6.4, yaw: 20, wall: 1.1, frame: 0.12, deep: 0.22, rods: 2.2 };

export interface ScreenPlace { at: [number, number, number]; yaw: number; w: number; h: number }
/** The two side screens in a hall `halfW` either side of the middle (none in a hall too narrow for one). */
export function sidePlaces(halfW: number): ScreenPlace[] {
  const yaw = (SIDE.yaw * Math.PI) / 180, w = SIDE.wide, h = (w * 9) / 16;
  const x = Math.min(SIDE.x, halfW - SIDE.wall - (w / 2) * Math.cos(yaw));
  if (x - (w / 2) * Math.cos(yaw) < 15) return [];
  // the left screen (the audience's left, x < 0) turned toward +x, the right toward -x
  return [-1, 1].map((s) => ({ at: [s * x, SIDE.bottom + h / 2, SIDE.z] as [number, number, number], yaw: -s * yaw, w, h }));
}

/** The screens' own light in the room (the owner, 2026-12-09, of the screens: "lets fix that they don't emit light. we
 *  could do is simple where we take the average brightness of the screen and just emit a little light based on
 *  that"): each screen a soft light of its own (room-light.ts, a slot each) `out` m before its face, of its mean light
 *  (the look's, read back from the feed: screen-nodes.ts ScreenMeter) times the screens' level, its area, and
 *  `share` (a face gives its light to the half of the room before it: half of it toward any one direction; the rest
 *  of `share` keeping it a little). */
export const SCREEN_GLOW = { out: 1.0, share: 0.5 };
export function screenGlows(places: readonly ScreenPlace[], mean: readonly [number, number, number], level: number): { at: [number, number, number]; rgb: [number, number, number] }[] {
  return places.map((p) => {
    const k = level * p.w * p.h * 0.5 * SCREEN_GLOW.share;
    return { at: [p.at[0] + Math.sin(p.yaw) * SCREEN_GLOW.out, p.at[1], p.at[2] + Math.cos(p.yaw) * SCREEN_GLOW.out], rgb: [mean[0] * k, mean[1] * k, mean[2] * k] };
  });
}

/** The wall's mean colour (what its own lights are coloured by: lights.ts setWall) while it takes the feed: toward
 *  the feed's mean in its window (`win` of its width) and the programme dimmed either side, by the wall's share. */
export function wallWithFeed(programme: readonly [number, number, number], feed: readonly [number, number, number], share: number, win: number): [number, number, number] {
  return [0, 1, 2].map((k) => programme[k] + (feed[k] * win + programme[k] * 0.3 * (1 - win) - programme[k]) * share) as [number, number, number];
}

export interface Take { t0: number; t1: number; shot: string; lead: string | null }
export interface FeedInput {
  /** the show's window and its bars' starts (seconds) */
  start: number; end: number; bars: number[];
  /** the voice's notes ([onset, offset]), where the band has a singer */
  vocals: [number, number][] | null;
  /** each player's onsets (the drummer's hits among them, `drums`), and how many a bar make them the busiest (FEED.busy
   *  where none is given: a drummer's beat is many hits a bar, a fill many more) */
  parts: { role: string; onsets: number[]; busy?: number }[];
  /** the sheet's leads: the camera's close shots and the solos (band-spots.ts leadsOf) */
  leads: Map<string, [number, number][]>;
  /** the shots there are (camera presets' names) */
  shots: ReadonlySet<string>;
}

/** The band shots the feed cuts away to, in turn. */
export const BAND_SHOTS = ["band-left", "pit", "band-right"];
/** How the feed decides: a take `bars` long (`slow`: a bar of `slowBar` seconds or more takes `bars[0]`); a lead
 *  holds when it covers `lead` of a take; the voice when it sounds through `voice` of it; a player when they play
 *  `busy` notes a bar; the same shot at most `same` takes in a row (but a lead's). */
export const FEED = { bars: [2, 4] as [number, number], slowBar: 2.4, lead: 0.5, voice: 0.35, busy: 2, drums: 7, same: 2 };
/** The feed's camera through a take: a push in of `push` of its field of view, and an operator's hands (degrees, as
 *  film.ts driftAt, on a long lens). */
export const FEED_CAMERA = { push: 0.08, drift: 0.3 };

const overlap = (spans: readonly (readonly [number, number])[], a: number, b: number): number => spans.reduce((s, [x, y]) => s + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

/** The feed's takes through the show: cut on the bars, each the shot the music asks for (see the head of the file). */
export function feedTakes(f: FeedInput): Take[] {
  const bars = f.bars.filter((t) => t < f.end).sort((a, b) => a - b);
  if (!bars.length) return [];
  const lens = bars.slice(1).map((t, i) => t - bars[i]).sort((a, b) => a - b);
  const barLen = lens.length ? lens[lens.length >> 1] : 2;
  const per = barLen >= FEED.slowBar ? FEED.bars[0] : FEED.bars[1];
  const out: Take[] = [];
  let band = 0, run = 0;
  for (let i = 0; i < bars.length; i += per) {
    const a = Math.max(f.start, bars[i]), b = Math.min(f.end, bars[i + per] ?? f.end);
    if (b - a < 0.5) continue;
    const span = b - a;
    let lead: string | null = null, held = false;
    // a lead the sheet names (a close shot or a solo) through most of the take
    let best = 0;
    for (const [role, spans] of f.leads) { const c = overlap(spans, a, b); if (c >= FEED.lead * span && c > best && f.shots.has(`close-${role}`)) { best = c; lead = role; held = true; } }
    // the voice while it sings
    if (!lead && f.vocals && f.shots.has("close-vocals") && overlap(f.vocals, a, b) >= FEED.voice * span) lead = "vocals";
    // the busiest player
    if (!lead) {
      let most = 0;
      for (const p of f.parts) {
        if (!f.shots.has(`close-${p.role}`)) continue;
        const need = ((p.busy ?? FEED.busy) * span) / barLen, n = p.onsets.filter((t) => t >= a && t < b).length;
        if (n >= need && n / need > most) { most = n / need; lead = p.role; }
      }
    }
    let shot = lead ? `close-${lead}` : "";
    const last = out[out.length - 1];
    if (shot && !held && last?.shot === shot && run >= FEED.same) shot = "";
    if (!shot) { const bands = BAND_SHOTS.filter((s) => f.shots.has(s)); shot = bands.length ? bands[band++ % bands.length] : last?.shot ?? "pit"; lead = null; }
    run = last?.shot === shot ? run + 1 : 1;
    if (last && last.shot === shot && Math.abs(last.t1 - a) < 1e-6) last.t1 = b;
    else out.push({ t0: a, t1: b, shot, lead });
  }
  return out;
}

/** The take at a time (the first before the show starts, the last after it ends). */
export function takeAt(takes: readonly Take[], t: number): Take | null {
  if (!takes.length) return null;
  let lo = 0, hi = takes.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (takes[mid].t0 <= t) lo = mid; else hi = mid - 1; }
  return takes[lo];
}

/** When the wall takes the feed: each solo whole and each sung chorus's second half, at most `most` of the song (the
 *  spans kept from the last back: the last chorus first); none where nobody sings and nobody solos. */
export function wallSpans(cues: { solos?: { start: number; end: number }[]; choruses?: [number, number][] } | null | undefined, singer: boolean, length: number, most = 0.25): [number, number][] {
  const spans: [number, number][] = [];
  for (const s of cues?.solos ?? []) if (s.end > s.start) spans.push([s.start, s.end]);
  if (singer) for (const [a, b] of cues?.choruses ?? []) if (b - a >= 4) spans.push([(a + b) / 2, b]);
  spans.sort((x, y) => x[0] - y[0]);
  const kept: [number, number][] = [];
  let total = 0;
  for (let i = spans.length - 1; i >= 0; i--) {
    const [a, b] = spans[i];
    if (total + (b - a) > most * length) continue;
    if (kept.some(([x, y]) => a < y && b > x)) continue;
    kept.push([a, b]); total += b - a;
  }
  return kept.sort((x, y) => x[0] - y[0]);
}

/** How much the wall shows the feed at `t`: up over `fade` seconds into a span, down over it after. */
export function wallLevel(spans: readonly [number, number][], t: number, fade = 0.8): number {
  let v = 0;
  for (const [a, b] of spans) {
    const up = Math.min(1, Math.max(0, (t - a) / fade)), down = Math.min(1, Math.max(0, (b + fade - t) / fade));
    v = Math.max(v, Math.min(up, down));
  }
  return v * v * (3 - 2 * v);
}
