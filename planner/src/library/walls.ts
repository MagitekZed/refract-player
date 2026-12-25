// The wall's content (docs/SHOW-LANGUAGE.md section 7, item 6): a programme per look, chosen from the look's pool by
// what the map carries and the seed, never dominating except where a passage's content is the display (decision 10).
// The levels follow the owner's rule from Someone Like You (TASTE.md): bright as a display, little light into the
// haze (intensity x light at most 0.25, far less in a still song). The chords programme is left out: the owner had it
// taken off Children's wall.
//
// The third set (2026-11-10, the owner: "i think that we need to have a lot more LED patterns"): seeded geometry
// (contour, halftone, twist, rose, circuit), the music drawn (shapes, ribbon, tide, constellation, booms, heartbeat,
// harp), the title's moments (letters, marquee, byline, echo) and the album art (title and title-end with the cover,
// cover-push, cover-kaleido, cover-tiles). Each entry is tagged with the classes it suits, the functions it is for and
// the lanes it needs; a look's pool keeps what the song can carry at its class. Two kinds are rare, like a motif
// (the owner on the album art, 2026-11-10): the cover's patterns and the title's moments are each worn by at most one
// look of a show (`rareLooks`), and only where the look's pool offers them; the cover's own moments are the title card
// at the start, the end, and at most one slow push-in during a breakdown (the rules' `cover.push`). The cover entries
// need the track's art (`Song.cover`); without it they do not fit, and nothing else changes.
import type { WallKind, From, Song, Slot, Cls, SectionFn } from "./types.ts";
import { hashKey } from "./rng.ts";
import { standout } from "./palette.ts";

/** What a wall entry may need of the song: its lanes, the voice or the lead, the album art. */
export type WallNeed = "kit" | "hats" | "kick" | "snare" | "voice" | "lead" | "bass" | "sub" | "cover";
/** The entries a show wears on one look at most: the cover's patterns, the title's moments. */
export type Rare = "cover" | "text";

export interface WallEntry {
  kind: WallKind;
  /** the lanes it reads (a pool entry whose lanes the map lacks is passed over) */
  needs: WallNeed[];
  /** the classes it suits (absent: every class); a pool entry outside the song's class is passed over */
  classes?: Cls[];
  /** the functions it is for (the looks whose pools hold it are for these; the library's test holds them together) */
  fns?: SectionFn[];
  /** worn by one look of a show at most */
  rare?: Rare;
  /** the songs it suits by their tags: the song must stand out by `at` (over the score most songs get, palette.ts
   *  `standout`) on one of `tags` (the owner, 2026-11-11, on the circuit: "won't fit some songs") */
  vibe?: { tags: string[]; at: number };
  /** taken out of the pools by the owner (why, and when): kept in the rig and the catalogue, never picked */
  rested?: string;
  /** a display that may lead its scene (decision 10): drawn brighter */
  leads?: boolean;
  /** the generative set: seeded designs (rig/src/wall.ts) */
  generative?: boolean;
  from: From[];
  note: string;
  make(song: Song, c: Record<Slot, string>, level: number, variant: number): Record<string, unknown>;
}

/** The title card's programme in the song's face (the look's title, the rules' title card, the beatless opening's
 *  second half): with the album art first where the track has it (the owner, 2026-11-10: straight on the title card
 *  at the start), `beside` for the end (the cover in the middle, the artist and the song either side). */
export function titleParams(song: Song, o: { cover?: "first" | "beside"; size?: number } = {}): Record<string, unknown> {
  const f = song.face;
  return { programme: "title", text: "$title", font: f.font, ...(f.weight ? { weight: f.weight } : {}), ...(f.style ? { style: f.style } : {}), size: o.size ?? 0.4, ...coverTitle(song, o.cover) };
}
/** The title's cover parameters where the track has art (none otherwise, so a song without art writes what it did). */
export function coverTitle(song: Song, mode: "first" | "beside" = "first"): Record<string, unknown> {
  return song.cover ? { cover: mode, ...(mode === "first" ? { cover_beats: 8 } : {}) } : {};
}
/** The tags a song reads electronic by (the tagger's vocabulary): Becoming Insane, Children and Sandstorm stand out
 *  by 0.14 to 0.46 on them, the rest by 0.05 at most (One's psytrance misreading 0.12). */
const ELECTRONIC = ["electronic dance music", "electronic synthesizers", "psytrance, psychedelic trance"];
const face = (song: Song) => ({ font: song.face.font, ...(song.face.weight ? { weight: song.face.weight } : {}), ...(song.face.style ? { style: song.face.style } : {}) });

const LIGHT: Record<Cls, number> = { still: 0.06, slow: 0.06, mid: 0.05, fast: 0.3, frantic: 0.3 };
/** The light the wall throws: the class's, capped so intensity x light stays under 0.25 (0.12 in the quiet classes). */
function light(song: Song, level: number, scale = 1): number {
  const cap = song.cls === "still" || song.cls === "slow" ? 0.12 : 0.25;
  return Math.round(Math.min(LIGHT[song.cls] * scale, cap / Math.max(level, 0.05)) * 100) / 100;
}
const r2 = (x: number) => Math.round(x * 100) / 100;

export const WALLS: Record<WallKind, WallEntry> = {
  title: {
    kind: "title", needs: [], leads: true,
    from: [{ sheet: "someone-like-you", looks: ["intro", "outro"] }, { sheet: "sk8er-boi", looks: ["intro", "outro"] }, { sheet: "becoming-insane", programmes: ["wall-title-open", "wall-title-end"] }],
    note: "the artist and title in the face of the song's vibe, at the start and the end",
    make: (song, c, level) => ({ ...titleParams(song), intensity: r2(Math.max(0.85, level)), hex: c.secondary, light: light(song, 1, 0.4), in: 4, out: 6 }),
  },
  "title-end": {
    kind: "title-end", needs: [], leads: true, fns: ["outro"],
    from: [{ sheet: "someone-like-you", looks: ["outro"] }, { sheet: "sk8er-boi", looks: ["outro"] }, { sheet: "becoming-insane", programmes: ["wall-title-end"] }, { sheet: "sandstorm", looks: ["end"] }],
    note: "the title at the end; with the album art, the cover in the middle and the artist and the song either side (the owner, 2026-11-10: straight on the last hit at the end)",
    make: (song, c, level) => ({ ...titleParams(song, { cover: "beside" }), intensity: r2(Math.max(0.85, level)), hex: c.secondary, light: light(song, 1, 0.4), in: 4, out: 6 }),
  },
  frame: {
    kind: "frame", needs: [],
    from: [{ sheet: "someone-like-you", looks: ["verse", "pre", "bridge"] }, { sheet: "sk8er-boi", looks: ["riser"] }],
    note: "a dark wall with a lit frame, so the beams read against it",
    make: (song, c, level, v) => ({ programme: "mask", frame: v % 2 ? 3 : 2, intensity: r2(level * 0.6), hex: c.primary, light: 0, in: 4 }),
  },
  bars: {
    kind: "bars", needs: [],
    from: [{ sheet: "sk8er-boi", looks: ["verse"] }],
    note: "a faint scrolling grid of bars (plain geometry: sparingly, the owner found rings bland)",
    make: (song, c, level) => ({ programme: "geometric", design: "bars", speed: 8, scale: 24, intensity: r2(level * 0.3), hex: c.warm, light: 0, in: 4 }),
  },
  rings: {
    kind: "rings", needs: [],
    from: [{ sheet: "becoming-insane", looks: ["build"], programmes: ["wall-rings-fast"] }, { sheet: "sk8er-boi", looks: ["inst"] }],
    note: "rings rushing in from the middle: a build's riser",
    make: (song, c, level, v) => ({ programme: "geometric", design: "rings", speed: v % 2 ? 1 : 2, scale: 14, intensity: r2(level), hex: c.white, light: light(song, level, 0.3), in: 2 }),
  },
  eq: {
    kind: "eq", needs: [],
    from: [{ sheet: "sk8er-boi", looks: ["chorus"] }, { sheet: "becoming-insane", looks: ["drop"] }, { sheet: "children", looks: ["lift"] }],
    note: "the mix's levels as mirrored bars: the choruses and the drops",
    make: (song, c, level) => ({ programme: "eq", mirror: true, intensity: r2(level), hex: c.primary, top: c.secondary, light: light(song, level, 1.5), in: 2 }),
  },
  waveform: {
    kind: "waveform", needs: [], leads: true,
    from: [{ sheet: "sk8er-boi", looks: ["pre"] }, { sheet: "someone-like-you", looks: ["hush"] }, { sheet: "becoming-insane", looks: ["strip", "guitar"], programmes: ["wall-breakdown"] }],
    note: "the mix around the playhead: the wall leads where the passage is nearly bare",
    make: (song, c, level, v) => ({ programme: "waveform", seconds: v % 2 ? 3 : 2, gain: 1.4, intensity: r2(level), hex: c.primary, light: light(song, level, 0.5), in: 4 }),
  },
  kick: {
    kind: "kick", needs: ["kick"],
    from: [{ sheet: "sk8er-boi", looks: ["break"] }, { sheet: "becoming-insane", looks: ["groove"] }],
    note: "a field of cells flashing on the beat",
    make: (song, c, level) => ({ programme: "kick", subdivision: 1, cells: 0.15, cell: 4, intensity: r2(level * 0.8), hex: c.primary, light: light(song, level, 0.3), in: 2 }),
  },
  roll: {
    kind: "roll", needs: ["voice"],
    from: [{ sheet: "someone-like-you", looks: ["chorus"] }, { sheet: "becoming-insane", looks: ["riff", "lead"], programmes: ["wall-anthem"] }],
    note: "the song as a piano roll past a playhead: the voice as a line over the lead's notes",
    make: (song, c, level) => ({ programme: "roll", seconds: 8, at: 0.66, lo: Math.min(song.voice?.lo ?? 48, song.lead?.lo ?? 48) - 2, hi: Math.max(song.voice?.hi ?? 76, song.lead?.hi ?? 76) + 2, layers: [...(song.lead ? [{ lane: song.lead.lane, style: "dots", level: 0.45 }] : []), { lane: song.voice?.lane ?? "vocals", style: "line", level: 1, hex: c.warm }], intensity: r2(level), hex: c.primary, light: light(song, level, 0.3), in: 8 }),
  },
  "roll-lead": {
    kind: "roll-lead", needs: ["lead"],
    from: [{ sheet: "children", programmes: ["wall-roll-riff"], looks: ["outro"] }, { sheet: "becoming-insane", looks: ["outro"] }],
    note: "the lead's part as a piano roll of dots",
    make: (song, c, level) => ({ programme: "roll", seconds: 6, at: 0.62, lo: (song.lead?.lo ?? 48) - 2, hi: (song.lead?.hi ?? 76) + 2, layers: [{ lane: song.lead?.lane ?? "other", style: "dots", level: 0.85 }], intensity: r2(level), hex: c.secondary, light: light(song, level, 0.3), in: 8 }),
  },
  stars: {
    kind: "stars", needs: ["hats"],
    from: [{ sheet: "losing-my-religion", looks: ["verse"] }, { sheet: "children", looks: ["tide"] }],
    note: "a night sky drifting, the hats flaring stars, the kick lifting the field",
    make: (song, c, level, v) => ({ programme: "stars", lane: "hihat", pulse: song.lanes.has("kick") ? "kick" : song.lanes.has("bass") ? "bass" : undefined, count: v % 2 ? 260 : 240, drift: v % 2 ? 96 : 128, intensity: r2(level * 1.2), hex: c.warm, light: light(song, level, 0.4), in: 8 }),
  },
  aurora: {
    kind: "aurora", needs: [],
    from: [{ sheet: "losing-my-religion", looks: ["strings"] }, { sheet: "children", looks: ["strings"] }],
    note: "curtains of light rising and falling with the loudness",
    make: (song, c, level) => ({ programme: "aurora", follow: "loudness", speed: 16, ribbons: 3, intensity: r2(level * 0.8), hex: c.secondary, hex2: c.night, light: light(song, level, 0.5), in: 8 }),
  },
  ridge: {
    kind: "ridge", needs: [],
    from: [{ sheet: "losing-my-religion", looks: ["chorus"] }, { sheet: "children", looks: ["groove"] }],
    note: "the record sleeve's ridgeline: slices of the mix climbing the wall",
    make: (song, c, level) => ({ programme: "ridge", lines: 16, step: 0.5, window: 1.2, gain: 1.6, intensity: r2(level), hex: c.secondary, light: light(song, level, 0.6), in: 4 }),
  },
  rain: {
    kind: "rain", needs: ["lead"],
    from: [{ sheet: "losing-my-religion", looks: ["break"] }, { sheet: "children", looks: ["turn"] }],
    note: "the lead's notes falling onto a key line, landing as they sound",
    make: (song, c, level) => ({ programme: "rain", lo: song.lead?.lo ?? 52, hi: song.lead?.hi ?? 79, seconds: 2.5, layers: [{ lane: song.lead?.lane ?? "other", level: 1 }], intensity: r2(level), hex: c.white, light: light(song, level, 0.4), in: 4 }),
  },
  tunnel: {
    kind: "tunnel", needs: ["snare"],
    from: [{ sheet: "losing-my-religion", looks: ["climb"] }, { sheet: "children", looks: ["build"] }],
    note: "frames rushing out of a vanishing point, one born on each hit",
    make: (song, c, level) => ({ programme: "tunnel", lane: ["kick", "snare"].filter((l) => song.lanes.has(l)), life: 1.6, intensity: r2(level), hex: c.white, light: light(song, level, 0.4), in: 2 }),
  },
  drums: {
    kind: "drums", needs: ["kit"],
    from: [{ sheet: "children", looks: ["lead"] }],
    note: "the kit played on the wall: the kick's disc, the snare's bars, the hats across the top",
    make: (song, c, level) => ({ programme: "drums", decay: 0.3, rest: 0.06, kick_hex: c.primary, snare_hex: c.secondary, hats_hex: c.white, crash_hex: c.white, intensity: r2(level), hex: c.primary, light: light(song, level, 0.4), in: 4 }),
  },
  ripples: {
    kind: "ripples", needs: ["kick"],
    from: [{ sheet: "children", looks: ["beat"] }],
    note: "rain on a pond: the kick's big rings, the snare's small ones",
    make: (song, c, level) => ({ programme: "ripples", layers: [{ lane: "kick", size: 1, level: 1, hex: c.primary }, ...(song.lanes.has("snare") ? [{ lane: "snare", size: 0.5, level: 0.8, hex: c.secondary }] : [])], life: 1.6, intensity: r2(level), hex: c.primary, light: light(song, level, 0.4), in: 1 }),
  },
  scope: {
    kind: "scope", needs: [],
    from: [{ sheet: "children", looks: ["dawn"] }],
    note: "a circular oscilloscope breathing with the loudness: an opening's noise",
    make: (song, c, level) => ({ programme: "scope", seconds: 0.8, gain: 1.6, stretch: 2.2, spin: 48, intensity: r2(level * 0.7), hex: c.night, light: light(song, level, 0.3), in: 8 }),
  },
  kaleido: {
    kind: "kaleido", needs: ["kick"], generative: true,
    from: [{ sheet: "sandstorm", programmes: ["wall-kaleido", "wall-kaleido-storm", "wall-kaleido-final"] }],
    note: "the song's own mandala (seeded by the track): the kick its heart, a ring redrawn every phrase",
    make: (song, c, level, v) => ({ programme: "kaleido", variant: v, hex: c.primary, hex2: c.white, intensity: r2(level), light: light(song, level, 0.4), in: 2, phrase: 8, ...(song.lead ? { lead: song.lead.lane } : {}) }),
  },
  weave: {
    kind: "weave", needs: ["kick"], generative: true,
    from: [{ sheet: "sandstorm", programmes: ["wall-weave"] }],
    note: "the song's one carpet, a ring turned over on every kick",
    make: (song, c, level, v) => ({ programme: "weave", variant: v, hex: c.secondary, hex2: c.white, intensity: r2(level), light: light(song, level, 0.4), in: 2, phrase: 8 }),
  },
  spiro: {
    kind: "spiro", needs: [], generative: true,
    from: [{ sheet: "sandstorm", programmes: ["wall-spiro"] }],
    note: "a damped harmonograph turning a step on every downbeat: a breakdown's slow figure",
    make: (song, c, level, v) => ({ programme: "spiro", variant: v, hex: c.secondary, hex2: c.warm, intensity: r2(level * 0.8), light: light(song, level, 0.2), in: 6, phrase: 8 }),
  },
  warp: {
    kind: "warp", needs: ["snare"], generative: true,
    from: [{ sheet: "sandstorm", programmes: ["wall-warp-2", "wall-warp-3"], looks: ["build"] }],
    note: "hyperspace: bursts of streaks on every hit, a roll speeding them",
    make: (song, c, level, v) => ({ programme: "warp", variant: v, hex: c.white, hex2: c.primary, intensity: r2(level), light: light(song, level, 0.3), in: 2 }),
  },
  mosaic: {
    kind: "mosaic", needs: ["snare"], generative: true,
    from: [{ sheet: "sandstorm", programmes: ["wall-mosaic", "wall-mosaic-2", "wall-mosaic-3"] }],
    note: "a board of cells flashing one symmetric figure a hit: the rolls",
    make: (song, c, level, v) => ({ programme: "mosaic", variant: v, hex: c.accent, hex2: c.white, intensity: r2(level), light: light(song, level, 0.3), in: 0 }),
  },
  // --- the third set: seeded geometry (rig/src/wall-generative.ts) --------------------------------------------------
  contour: {
    kind: "contour", needs: [], generative: true, classes: ["slow", "mid", "fast"], fns: ["verse", "chorus", "breakdown", "instrumental", "bridge", "intro", "outro"],
    from: [], note: "the song's own topographic map: lines flowing out from the hills a quarter line a beat, the bass swelling them, the kick lighting the next line out",
    make: (song, c, level, v) => ({ programme: "contour", variant: v, levels: v % 2 ? 8 : 10, hex: c.primary, hex2: c.secondary, intensity: r2(level * 0.9), light: light(song, level, 0.3), in: 4, phrase: 8 }),
  },
  halftone: {
    kind: "halftone", needs: ["kick"], generative: true, classes: ["mid", "fast", "frantic"], fns: ["chorus", "drop", "verse", "instrumental", "build"],
    rested: "the owner, 2026-11-11, on the wall tour: \"not that great\"",
    from: [], note: "a field of dots in interfering waves stepping out on the beat, the kick sending a ring of swollen dots out from the middle",
    make: (song, c, level, v) => ({ programme: "halftone", variant: v, cell: v % 2 ? 8 : 9, hex: c.primary, hex2: c.white, intensity: r2(level * 0.7), light: light(song, level, 0.3), in: 2, phrase: 8 }),
  },
  twist: {
    kind: "twist", needs: [], generative: true, classes: ["slow", "mid", "fast", "frantic"], fns: ["chorus", "drop", "build", "instrumental", "bridge"],
    from: [], note: "three op-art whorls of nested polygons, the turn swinging on every downbeat, the kick's ring running inward",
    make: (song, c, level, v) => ({ programme: "twist", variant: v, steps: song.cls === "frantic" ? 2 : 1, hex: c.secondary, hex2: c.white, intensity: r2(level), light: light(song, level, 0.3), in: 2, phrase: 8 }),
  },
  rose: {
    kind: "rose", needs: [], generative: true, classes: ["still", "slow", "mid"], fns: ["breakdown", "bridge", "intro", "outro", "verse", "chorus"],
    from: [], note: "a Maurer rose's web drawn stroke by stroke by the hits, symmetric as it grows, its petals glowing through once whole",
    make: (song, c, level, v) => ({ programme: "rose", variant: v, per: song.cls === "still" ? 6 : 4, hex: c.secondary, hex2: c.warm, intensity: r2(level * 0.9), light: light(song, level, 0.2), in: 6, phrase: 8 }),
  },
  circuit: {
    kind: "circuit", needs: ["kick"], generative: true, classes: ["mid", "fast", "frantic"], fns: ["verse", "drop", "chorus", "instrumental", "build"],
    vibe: { tags: ELECTRONIC, at: 0.15 },
    from: [], note: "circuit traces out from the centre line, a pulse running out along them on each kick, the snare lighting the pads: electronic songs only (the owner, 2026-11-11: \"won't fit some songs\")",
    make: (song, c, level, v) => ({ programme: "circuit", variant: v, travel: song.cls === "frantic" ? 0.5 : 1, hex: c.primary, hex2: c.white, intensity: r2(level), light: light(song, level, 0.3), in: 2, phrase: 8 }),
  },
  // --- the music drawn (rig/src/wall-music.ts) -----------------------------------------------------------------------
  shapes: {
    kind: "shapes", needs: ["kit"], classes: ["mid", "fast", "frantic"], fns: ["verse", "chorus", "drop", "instrumental"],
    from: [], note: "each drum hit a shape: the kick a disc, the snare triangles, the hats diamonds, the toms hexagons, a crash a star",
    make: (song, c, level) => ({ programme: "shapes", hex: c.primary, hex2: c.secondary, intensity: r2(level), light: light(song, level, 0.3), in: 2 }),
  },
  ribbon: {
    kind: "ribbon", needs: ["voice"], fns: ["verse", "chorus", "bridge", "build", "breakdown"],
    from: [], note: "the voice as a twisting ribbon flowing out from the middle, its height the pitch, its width the voice's loudness",
    make: (song, c, level) => ({ programme: "ribbon", lane: song.voice?.lane ?? "vocals", lo: (song.voice?.lo ?? 48) - 3, hi: (song.voice?.hi ?? 76) + 3, seconds: song.cls === "still" || song.cls === "slow" ? 6 : 4, hex: c.primary, hex2: c.warm, intensity: r2(level), light: light(song, level, 0.3), in: 6 }),
  },
  tide: {
    kind: "tide", needs: ["bass"], classes: ["slow", "mid", "fast", "frantic"], fns: ["verse", "breakdown", "instrumental", "intro", "outro"],
    from: [], note: "the bass as the sea: its level the bass's loudness, swelling on each note, longer waves as the bass goes lower",
    make: (song, c, level) => ({ programme: "tide", hex: c.night, hex2: c.secondary, intensity: r2(level * 0.75), light: light(song, level, 0.3), in: 4 }),
  },
  constellation: {
    kind: "constellation", needs: ["lead"], classes: ["still", "slow", "mid", "fast"], fns: ["verse", "intro", "breakdown", "bridge", "instrumental", "chorus"],
    from: [], note: "the lead's notes as stars, a pitch its own star, each note drawing a line from the last: the riff draws its own figure",
    make: (song, c, level, v) => ({ programme: "constellation", variant: v, lane: song.lead?.lane ?? "other", lo: (song.lead?.lo ?? 48) - 2, hi: (song.lead?.hi ?? 84) + 2, trail: song.cls === "fast" ? 2.5 : 3.5, hex: c.secondary, hex2: c.white, intensity: r2(Math.min(1, level * 1.1)), light: light(song, level, 0.2), in: 6 }),
  },
  booms: {
    kind: "booms", needs: ["sub"], classes: ["mid", "fast", "frantic"], fns: ["drop", "chorus", "instrumental", "breakdown"],
    vibe: { tags: [...ELECTRONIC, "hip-hop, rap"], at: 0.15 },
    from: [], note: "the sub's strong booms as domes rising out of the floor, a horizon glowing with the sub: songs whose sub booms (electronic; hip-hop once the tagger reads it), as the owner found them too big and off the music on One's metal (2026-11-11)",
    make: (song, c, level) => ({ programme: "booms", life: song.cls === "frantic" ? 1.1 : 1.6, hex: c.primary, hex2: c.white, intensity: r2(level), light: light(song, level, 0.4), in: 2 }),
  },
  heartbeat: {
    kind: "heartbeat", needs: ["kick"], classes: ["mid", "fast", "frantic"], fns: ["verse", "breakdown", "build", "instrumental"],
    from: [], note: "the kick as a heart monitor's trace, out from the middle, a spike on each kick and a smaller one on the snare",
    make: (song, c, level) => ({ programme: "heartbeat", seconds: song.cls === "frantic" ? 2 : 3, hex: c.primary, hex2: c.white, intensity: r2(level), light: light(song, level, 0.2), in: 2 }),
  },
  harp: {
    kind: "harp", needs: ["lead"], classes: ["still", "slow", "mid", "fast"], fns: ["verse", "bridge", "instrumental", "breakdown", "chorus"],
    from: [], note: "the lead's notes plucking strings across the wall, a string a semitone, each swinging and dying away",
    make: (song, c, level) => ({ programme: "harp", lane: song.lead?.lane ?? "other", lo: (song.lead?.lo ?? 48) - 1, hi: (song.lead?.hi ?? 79) + 1, decay: song.cls === "still" || song.cls === "slow" ? 1.4 : 0.9, hex: c.secondary, hex2: c.white, intensity: r2(level), light: light(song, level, 0.2), in: 4 }),
  },
  // --- the title's moments (rig/src/wall-text.ts): the track's names only, never a sung word ------------------------
  letters: {
    kind: "letters", needs: [], rare: "text", fns: ["intro", "build"], leads: true,
    from: [{ sheet: "prism", programmes: ["letter-reveal"] }], note: "the song's name arriving a letter a beat (two in the slower classes), each landing on its beat, a light sweeping across it once it is whole",
    make: (song, c, level) => ({ programme: "letters", text: "$song", ...face(song), every: song.cls === "frantic" || song.cls === "fast" ? 1 : 2, hex: c.secondary, hex2: c.white, intensity: r2(Math.max(0.6, level)), light: light(song, level, 0.2), in: 1 }),
  },
  marquee: {
    kind: "marquee", needs: [], rare: "text", fns: ["bridge", "breakdown", "instrumental", "intro", "outro"],
    from: [{ sheet: "prism", programmes: ["marquee"] }], note: "the artist and the song scrolling past, struck twice in the two colours (Prism's marquee)",
    make: (song, c, level) => ({ programme: "marquee", ...face(song), size: 0.5, hex: c.primary, hex2: c.secondary, intensity: r2(level), light: light(song, level, 0.2), in: 2 }),
  },
  byline: {
    kind: "byline", needs: [], rare: "text", fns: ["intro", "outro", "bridge", "breakdown"], leads: true,
    from: [{ sheet: "prism", programmes: ["artist"] }], note: "the artist's name large, its letters spreading apart, the song under it",
    make: (song, c, level) => ({ programme: "byline", ...face(song), spread: 32, hex: c.secondary, hex2: c.warm, intensity: r2(Math.max(0.6, level)), light: light(song, level, 0.2), in: 4 }),
  },
  echo: {
    kind: "echo", needs: ["kick"], rare: "text", classes: ["mid", "fast", "frantic"], fns: ["chorus", "drop", "build"],
    from: [], note: "the song's name in the middle, an outline of it opening outward on each kick",
    make: (song, c, level) => ({ programme: "echo", text: "$song", ...face(song), hex: c.primary, hex2: c.secondary, intensity: r2(level), light: light(song, level, 0.3), in: 2 }),
  },
  // --- the album art (rig/src/wall-cover.ts) -------------------------------------------------------------------------
  "cover-push": {
    kind: "cover-push", needs: ["cover"], fns: ["breakdown"], leads: true,
    from: [], note: "the cover in the show's two colours pushing slowly in over a breakdown, its sides the cover's colours blurred outward or the programme it replaced going on (the rules' one push-in a show)",
    make: (song, c, level, v) => ({ programme: "cover", style: "duotone", push: 1.3, sides: v % 2 ? "continue" : "blur", hex: c.primary, hex2: c.secondary, intensity: r2(Math.min(0.7, level)), light: light(song, level, 0.15), in: 8 }),
  },
  "cover-kaleido": {
    kind: "cover-kaleido", needs: ["cover"], rare: "cover", generative: true, fns: ["chorus", "drop", "instrumental", "bridge"],
    from: [], note: "a kaleidoscope sampled from the cover in the show's two colours, turning behind its mirrors on the downbeat",
    make: (song, c, level, v) => ({ programme: "cover-kaleido", variant: v, steps: song.cls === "frantic" ? 2 : 1, hex: c.primary, hex2: c.secondary, intensity: r2(level * 0.55), light: light(song, level, 0.15), in: 4, phrase: 8 }),
  },
  "cover-tiles": {
    kind: "cover-tiles", needs: ["cover", "kick"], rare: "cover", classes: ["mid", "fast", "frantic"], fns: ["chorus", "drop", "instrumental"],
    from: [], note: "three covers cut into tiles in the two colours, a ring of tiles flipping over on each kick",
    make: (song, c, level, v) => ({ programme: "cover-tiles", variant: v, hex: c.primary, hex2: c.secondary, intensity: r2(level * 0.55), light: light(song, level, 0.15), in: 2 }),
  },
};

/** Whether the song carries what a wall programme reads, at its class. */
export function wallFits(song: Song, w: WallEntry): boolean {
  if (w.rested) return false;
  if (w.classes && !w.classes.includes(song.cls)) return false;
  if (w.vibe) { const st = standout(song.tags); if (!w.vibe.tags.some((t) => (st[t] ?? 0) >= w.vibe!.at)) return false; }
  return w.needs.every((n) => n === "kit" ? song.hasKit : n === "hats" ? song.lanes.has("hihat") : n === "voice" ? !!song.voice : n === "lead" ? !!song.lead : n === "cover" ? song.cover : song.lanes.has(n));
}

/** The looks of a show that may wear a rare entry, one for each kind: a seeded pick among the looks it wears whose pool
 *  holds a rare entry of that kind fitting the song, and that the show wears in few sections, so a returning look does
 *  not repeat the moment (`count`: how many sections wear the look). A title's moment goes only to a look worn once (no
 *  such look, no moment); the cover's patterns, a motif that may come back once, to a look worn at most twice (else the
 *  least worn). */
export function rareLooks(song: Song, uses: readonly { id: string; pool: readonly WallKind[] | null | undefined; count?: number }[]): Partial<Record<Rare, string>> {
  const out: Partial<Record<Rare, string>> = {};
  const worn = new Map<string, number>();
  for (const u of uses) worn.set(u.id, Math.max(worn.get(u.id) ?? 0, u.count ?? 1));
  for (const r of ["cover", "text"] as Rare[]) {
    const ids = [...new Set(uses.filter((u) => u.pool?.some((k) => WALLS[k].rare === r && wallFits(song, WALLS[k]))).map((u) => u.id))];
    if (!ids.length) continue;
    const most = r === "text" ? 1 : 2;
    let few = ids.filter((id) => (worn.get(id) ?? 1) <= most);
    if (!few.length && r === "cover") { const least = Math.min(...ids.map((id) => worn.get(id) ?? 1)); few = ids.filter((id) => (worn.get(id) ?? 1) === least); }
    if (few.length) out[r] = few[hashKey(song.seed, `rare:${r}`) % few.length];
  }
  return out;
}

/** A look's pool as the song may wear it: what the song carries at its class, and a rare entry only on the look chosen
 *  for its kind. */
export function wallsFor(song: Song, lookId: string, pool: readonly WallKind[], rare: Partial<Record<Rare, string>>): WallKind[] {
  return pool.filter((k) => wallFits(song, WALLS[k]) && (!WALLS[k].rare || rare[WALLS[k].rare!] === lookId));
}

