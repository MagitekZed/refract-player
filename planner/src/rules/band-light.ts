// The band's light (the owner, 2026-11-22: "i'm running into a lot of dark points with the band in newly imported
// songs, where having them lit would be a good accent for the more subtle moments"; and of the spots for the band:
// "we will want to have them go dark before drops with the rest of the set, or strobe with various notes/hits for
// accent, or even change colors for effect, but then they can mostly light the band members").
//
// The house has a follow spot for each player (rig/src/band-spots.ts: seven on the first house truss, each aimed by
// the rig at its player wherever the player stands or walks). Until now the rig drove them alone: a fifth of their
// light while the song played, up on the camera's close shot of a player and through a solo, and dimmed with the
// rest of the rig below a level. Measured on six new songs (four seeds each), the guitarist and the bassist stood in
// that fifth alone for 40 to 65 % of a song and 60 to 98 % of its quiet passages: against the beams behind them, a
// silhouette. So the sheet now says what the spots do, passage by passage, and the rig keeps their aim:
//   - their level: highest where the music plays quietly (the rig is least there, and the band is the picture), lower
//     where it plays loud (the rig's own heads are on the band already); `quiet` to `loud` by the passage's level;
//   - dark with the set: a look that is black (the riser's hole before a drop) is black on the band too, and the
//     breath before an arrival (arrival.ts, the rig's `dip`) dips them with everything else;
//   - colour: a warm white, but on the big passages of the busy classes (a chorus, a drop, a build, an instrumental)
//     the passage's own colour, `tint` of the way, for effect;
//   - accents: on the loud big passages of the busy classes each player's spot flashes on that player's own hits
//     (the rig picks the hits that stand out of the part: band-spots.ts); the last bars of a build on the fast classes
//     strobe on them;
//   - the singer's lines, a solo and the camera's close shot of a player bring that player's spot up (the rig's).
// `bandlight: false` writes no band light: the rig drives the spots as it did.
import type { Reading } from "../reading/types.ts";
import type { Placement } from "../library/index.ts";
import type { Cls } from "../library/types.ts";

export const BAND_LIGHT = {
  /** the spots' level where the music plays at the song's quietest, and at its loudest (a passage's bars' mean
   *  `level`, 0 to 1 within the song's own range) */
  quiet: 0.65, loud: 0.4,
  /** the warm white they wear where no colour is taken (the old follow spots' colour) */
  white: "#ffe6c7",
  /** the share of a passage's colour they take, and the passages that give it, in the classes that do */
  tint: 0.65, coloured: ["chorus", "drop", "build", "instrumental"] as string[], colourClasses: ["mid", "fast", "frantic"] as Cls[],
  /** a flash on the players' own hits: its depth by class (a share of the way from the spot's level to full), in the
   *  passages that take it, where the passage's level is `hits` and more */
  flash: { mid: 0.35, fast: 0.45, frantic: 0.5 } as Partial<Record<Cls, number>>, flashFns: ["chorus", "drop", "instrumental"] as string[], hits: 0.45,
  /** a build's last `strobeBars` bars strobe on the players' hits, in these classes */
  strobe: ["fast", "frantic"] as Cls[], strobeBars: 2,
  /** beats a level or a colour fades over from a section's downbeat (an arrival and a black look snap) */
  fade: 1,
};

export interface BandLightAccent { style: "flash" | "strobe"; depth: number }
/** From its bar and beat until the next cue: the spots' level, their colour, and an accent or none. */
export interface BandLightCue { bar: number; beat: number; level: number; hex: string; fade_beats: number; accent?: BandLightAccent; note: string }
/** The breath before an arrival on the band: the level times `to` for `duration_beats`. */
export interface BandLightDip { bar: number; beat: number; duration_beats: number; to: number }
export interface BandLight { cues: BandLightCue[]; dips: BandLightDip[] }

interface SheetSection { bar: number; bars: number; look: string; programmes?: Record<string, string[]> }
interface SheetLook { roles?: Record<string, { intensity?: number; hex?: string }> }
interface SheetCue { bar: number; beat?: number; action: string; params?: Record<string, unknown>; duration_beats?: number }

/** A look that lights nothing (every role it names at 0, and no programme of its section bringing a row up). */
export function isBlack(look: SheetLook | undefined, section: SheetSection): boolean {
  const roles = Object.values(look?.roles ?? {});
  if (!roles.length || roles.some((r) => (r.intensity ?? 0) > 0)) return false;
  return !Object.values(section.programmes ?? {}).flat().some((p) => /^lit-|^snare-roll|^rise/.test(p));
}

const rgb = (hex: string): [number, number, number] => { const h = hex.replace("#", ""); return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16) / 255) as [number, number, number]; };
const hexOf = (c: readonly number[]): string => "#" + c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("");

/** A look's colour: the hue its lit roles wear most (by their level), a white one passed over; null where it has none. */
export function lookColour(look: SheetLook | undefined): string | null {
  const by = new Map<string, number>();
  for (const r of Object.values(look?.roles ?? {})) {
    if (!r.hex || !((r.intensity ?? 0) > 0)) continue;
    const [a, b, c] = rgb(r.hex), hi = Math.max(a, b, c), lo = Math.min(a, b, c);
    if (hi <= 0 || (hi - lo) / hi < 0.25) continue;   // a white, or near it
    by.set(r.hex.toLowerCase(), (by.get(r.hex.toLowerCase()) ?? 0) + (r.intensity ?? 0));
  }
  let best: string | null = null, w = 0;
  for (const [h, x] of by) if (x > w) { best = h; w = x; }
  return best;
}

/** `tint` of the way from the warm white to `hex`, kept as bright as the brighter of the two. */
export function tinted(hex: string, tint = BAND_LIGHT.tint): string {
  const w = rgb(BAND_LIGHT.white), c = rgb(hex);
  const m = w.map((x, k) => x + (c[k] - x) * tint);
  const top = Math.max(...m) || 1;
  return hexOf(m.map((x) => x / top));
}

/** The band's light for a generated sheet: a cue a section, the strobes of the builds' ends, and the breaths. */
export function bandLightOf(sheet: { sections: SheetSection[]; looks: Record<string, SheetLook>; cues?: SheetCue[] }, placements: readonly Placement[], reading: Pick<Reading, "bars">, cls: Cls): BandLight {
  const L = BAND_LIGHT;
  const levelOf = new Map(reading.bars.map((b) => [b.i, b.level]));
  const placed = [...placements].sort((a, b) => a.bar - b.bar);
  const placementAt = (bar: number) => placed.find((p) => p.bar <= bar && bar < p.bar + p.bars);
  const cues: BandLightCue[] = [];
  let wasBlack = false;
  for (const s of [...sheet.sections].sort((a, b) => a.bar - b.bar)) {
    const p = placementAt(s.bar), fn = p?.fn ?? "verse";
    const look = sheet.looks[s.look];
    const black = isBlack(look, s);
    const lv = [...Array(Math.max(1, s.bars)).keys()].map((k) => levelOf.get(s.bar + k)).filter((x): x is number => typeof x === "number");
    const level = lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : 0.5;
    const colour = L.colourClasses.includes(cls) && L.coloured.includes(fn) ? lookColour(look) : null;
    const depth = L.flash[cls];
    const accent: BandLightAccent | undefined = !black && depth && L.flashFns.includes(fn) && level >= L.hits ? { style: "flash", depth } : undefined;
    const snap = black || wasBlack || !!(p?.arrives && p.bar === s.bar);
    const on = +(L.loud + (L.quiet - L.loud) * (1 - Math.max(0, Math.min(1, level)))).toFixed(3);
    cues.push({
      bar: s.bar, beat: 1, level: black ? 0 : on, hex: colour ? tinted(colour) : L.white, fade_beats: snap ? 0 : L.fade, ...(accent ? { accent } : {}),
      note: black ? `${fn}: the look is black, and the band with it` : `${fn} at level ${level.toFixed(2)}: the spots at ${on}${colour ? `, the passage's colour ${colour}` : ""}${accent ? `, flashing on the players' hits` : ""}`,
    });
    wasBlack = black;
  }
  // a build's last bars strobe on the players' hits (fast and frantic), until the next section's cue
  if (L.strobe.includes(cls)) for (const p of placed) {
    if (p.fn !== "build" || p.bars < L.strobeBars + 1) continue;
    const bar = p.bar + p.bars - L.strobeBars;
    const before = [...cues].reverse().find((c) => c.bar <= bar);
    if (!before || before.level <= 0) continue;
    cues.push({ ...before, bar, beat: 1, fade_beats: 0, accent: { style: "strobe", depth: 1 }, note: `the build's last ${L.strobeBars} bars: the spots strobe on the players' hits` });
  }
  cues.sort((a, b) => a.bar - b.bar || a.beat - b.beat);
  // the breaths (the rig's `dip` the arrival writes on the spots, the beams and the lasers): the band dips with them
  const seen = new Set<string>();
  const dips: BandLightDip[] = [];
  for (const c of sheet.cues ?? []) {
    if (c.action !== "dip" || typeof c.params?.to !== "number" || !(c.duration_beats! > 0)) continue;
    const key = `${c.bar}:${c.beat ?? 1}`;
    if (seen.has(key)) continue;
    seen.add(key);
    dips.push({ bar: c.bar, beat: c.beat ?? 1, duration_beats: c.duration_beats!, to: c.params.to as number });
  }
  return { cues, dips };
}
