// The wall tour: the LED wall's third set and the album art's treatments one after another over a song that has art
// (One by default), for the owner to judge by eye (the owner, 2026-11-10: "i think that we need to have a lot more LED
// patterns"; the album art's decisions the same day). Each programme gets eight bars: a one-bar name card, then seven
// bars of the programme as the library writes it for the song (walls.ts, the song's colours and face), on a dark stage
// so the wall is the show. The programmes go where the song can drive them: a slot is given the next programme whose
// lanes play in it (the voice for the ribbon, the kick for the circuit, the sub for the booms...), the title card with
// the cover first opens it and the title with the cover beside the names closes it. Not a show: no show_version; the
// picker lists it under "library tours". The art itself never enters the sheet; the rig draws it from the work dir.
import type { Song, Slot, WallKind, Reading, ReadableMap } from "./types.ts";
import { WALLS } from "./walls.ts";
import { songOf } from "./song.ts";
import { notesOf } from "../reading/signal.ts";
import { LIBRARY_VERSION } from "./emit.ts";

const r2 = (x: number) => Math.round(x * 100) / 100;

/** A stop of the tour: its label, the library entry it shows, and what it changes in the entry's parameters. */
interface Stop { label: string; kind: WallKind; over?: Record<string, unknown>; /** a programme shown first, the stop's own cue arriving two bars later over it */ under?: WallKind }

/** The tour's stops, in the order they are offered to the song's slots (the quiet ones first). */
export const WALL_TOUR: Stop[] = [
  { label: "rose", kind: "rose" },
  { label: "constellation", kind: "constellation" },
  { label: "harp", kind: "harp" },
  { label: "contour", kind: "contour" },
  { label: "marquee", kind: "marquee" },
  { label: "byline", kind: "byline" },
  { label: "ribbon", kind: "ribbon" },
  { label: "tide", kind: "tide" },
  { label: "letters", kind: "letters", over: { every: 1 } },
  { label: "heartbeat", kind: "heartbeat" },
  { label: "shapes", kind: "shapes" },
  { label: "circuit", kind: "circuit" },
  { label: "twist", kind: "twist" },
  { label: "booms", kind: "booms" },
  { label: "echo", kind: "echo" },
  { label: "cover: push-in, sides blurred", kind: "cover-push", over: { sides: "blur" } },
  { label: "cover: push-in over the contour", kind: "cover-push", over: { sides: "continue" }, under: "contour" },
  { label: "cover: two-tone, mirrored sides", kind: "cover-push", over: { sides: "mirror", push: 1 } },
  { label: "cover-kaleido", kind: "cover-kaleido" },
  { label: "cover-tiles", kind: "cover-tiles" },
];

/** What plays in bars [a, b): the hits and notes each need asks for. */
function slotHas(map: ReadableMap, reading: Reading, song: Song, a: number, b: number): Set<string> {
  const t0 = reading.bars[a]?.start ?? 0, t1 = reading.bars[Math.min(b, reading.bars.length) - 1]?.end ?? t0;
  const n = (lane: string | undefined) => {
    if (!lane) return 0;
    const p = (map.parts as Record<string, { events?: number[][]; notes?: number[][] }> | undefined)?.[lane];
    const rows = p?.events ?? (p?.notes ? notesOf(map, lane) : []);
    return rows.filter((x) => x[0] >= t0 && x[0] < t1).length;
  };
  const has = new Set<string>();
  if (n("kick") >= 6) { has.add("kick"); has.add("kit"); }
  if (n("snare") >= 4) has.add("snare");
  if (n("hihat") >= 6) has.add("hats");
  if (n("bass") >= 4) has.add("bass");
  if (n("sub") >= 3) has.add("sub");
  if (n(song.voice?.lane) >= 6) has.add("voice");
  if (n(song.lead?.lane) >= 6) has.add("lead");
  if (song.cover) has.add("cover");
  return has;
}

/** The wall tour sheet for a song (with its art: the cover entries are shown whatever the work dir holds; the rig
 *  draws nothing for them on a track without art). */
export function wallTourSheet(map: ReadableMap, reading: Reading, opts: { seed?: number; from?: number } = {}) {
  const song = songOf(map, reading, { seed: opts.seed, palette: { lively: true }, cover: true });
  const lastBar = reading.bars.length - 1;
  const start = opts.from ?? 0;
  const cues: Record<string, unknown>[] = [];
  const sections: Record<string, unknown>[] = [];
  const shown: string[] = [];
  const add = (bar: number, params: Record<string, unknown>, note: string) => cues.push({ bar, beat: 1, fixtures: ["wall"], action: "wall", params, duration_beats: 0, note });
  const colours = (key: string): Record<Slot, string> => song.palette.scene(`walltour-${key}`, "mid");
  const card = (bar: number, n: number, label: string) => add(bar, { programme: "title", text: `${n}  ${label}`, font: "Georgia, serif", style: "italic", size: 0.3, intensity: 0.55, hex: "#c0c8d8", light: 0, in: 1, out: 1, beats: 4 }, `the name card for ${label}`);
  const make = (kind: WallKind, key: string, v = 0) => { const p = WALLS[kind].make(song, colours(key), 0.85, v); return Object.fromEntries(Object.entries(p).filter(([, x]) => x !== undefined)); };
  // the opening: the title card with the cover first (eight bars)
  let bar = start;
  sections.push({ bar, bars: 8, look: "dark", label: "title: the cover first", programmes: {} });
  add(bar, { ...make("title", "title"), intensity: 0.9 }, "the title card: the album art first, then the title in the song's face");
  shown.push("title (cover first)");
  bar += 8;
  const left = [...WALL_TOUR];
  let n = 1;
  while (left.length && bar + 7 <= lastBar - 8) {
    const has = slotHas(map, reading, song, bar + 1, bar + 8);
    const i = Math.max(0, left.findIndex((s) => WALLS[s.kind].needs.every((x) => has.has(x))));
    const stop = left.splice(i, 1)[0];
    sections.push({ bar, bars: 8, look: "dark", label: stop.label, programmes: {} });
    card(bar, n++, stop.label);
    const p = { ...make(stop.kind, stop.label, 1), ...(stop.over ?? {}) };
    if (stop.under) {
      add(bar + 1, make(stop.under, stop.label, 0), `${stop.under} under the cover`);
      add(bar + 3, { ...p, beats: 5 * (reading.bars[bar + 3]?.beats ?? 4), out: 4 }, `${stop.label}: ${WALLS[stop.kind].note}`);
    } else add(bar + 1, stop.kind === "cover-push" ? { ...p, beats: 7 * (reading.bars[bar + 1]?.beats ?? 4), out: 4 } : p, `${stop.label}: ${WALLS[stop.kind].note}`);
    shown.push(stop.label);
    bar += 8;
  }
  // the end: the title with the cover beside the names
  const endBar = Math.min(bar, lastBar - 7);
  sections.push({ bar: endBar, bars: Math.max(1, Math.min(8, lastBar - endBar + 1)), look: "dark", label: "title-end: the cover beside the names", programmes: {} });
  add(endBar, { ...make("title-end", "title-end"), intensity: 0.9 }, "the end: the album art in the middle, the artist and the song either side");
  shown.push("title-end (cover beside)");
  const sheet = {
    track: map.track.slug, map: `maps/${map.track.slug}.json`, scene: "house", tour: "Library: the wall",
    planner: { name: "refract-library", version: LIBRARY_VERSION },
    bars: [start, endBar + 7 <= lastBar ? endBar + 7 : lastBar],
    comment: `The LED wall's third set and the album art one after another over ${map.track.title ?? map.track.slug} (planner/src/library/walltour.ts; node planner/src/library/cli.ts walls ${map.track.slug}): each programme as the library writes it for this song, eight bars each after a one-bar name card, on a dark stage, placed where the song plays what it reads. The owner, 2026-11-10: "i think that we need to have a lot more LED patterns", and the album art's four decisions the same day (local art only; straight on the title card and at the end, two-tone elsewhere or the source of a pattern; rare, like a motif; no palette steering). The cover is drawn from the work dir (rig/scripts/covers.ts); on a track without art its stops show a dark wall. Not a show: no show_version. Shown: ${shown.join(", ")}.${left.length ? ` Not placed (the song ran out): ${left.map((s) => s.label).join(", ")}.` : ""}`,
    look: { haze: 0.025, haze_noise: { amount: 0.6, scale: 7, wind: [0.5, 0.1, 0.3] }, bloom: 0.5, exposure: 1, power: 40, laser_power: 4, phase_g: 0.3, dissolve: 0 },
    looks: {
      dark: {
        note: "a dark stage so the wall is the show: a dim warm wash on the band, the frame's columns faint",
        camera: "mid", transition: 2, fade: 0,
        roles: { "portal-wash": { job: "at-stage", fan: 4, hex: "#ffc890", intensity: 0.12 }, portal: { job: "at-stage", fan: 4, zoom: 8, hex: song.palette.base.primary, intensity: r2(0.1) } },
      },
    },
    programmes: {},
    sections,
    cues,
  };
  return { sheet, song, shown, unplaced: left.map((s) => s.label) };
}
