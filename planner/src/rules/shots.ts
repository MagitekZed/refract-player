// The band's shots (the owner, 2026-11-16: "lets add several new camera angles, showing the band from a couple angles
// and then we can do some closer up (but not super close up) shots of solo moments or drop moments or other times that
// we want to focus on the band for a few bars"; then "lets go ahead and add all of those new shots, but lets mostly
// focus on the lightshow as that was the original purpose, and the band is there to enhance the look of the
// "visualizer"", "lets aim for no more than 15% of the closest shots", and "lets say that wide gets at least 40%").
//
// A band shot is a few bars (SHOTS.least to SHOTS.most) on the band at one of its moments, cut in on a downbeat and
// back out to the shot it left (library/emit.ts bandShot). Its moments, the first the most wanted:
//   1. a solo: close on its player (the soloist: band.ts soloistOf, the one the performer steps forward for);
//   2. a drum break (bars the kit plays with no pitched part): close on the drummer;
//   3. a build's last two bars: close on what drives it, the DJ's hands going up, else the drummer's fill, where the
//      last of them is a real one (two hits of the kit a beat and more; the bar before may be his wait for it);
//   4. an instrumental passage (the band without the voice, no solo): the whole band, from the house's side and from
//      the stage's wing by turns (band-left, wing-right, band-right, wing-left);
//   5. a verse's first sung bars: close on the singer, or the singer from the pit, by turns;
//   6. where the guitar and the bass hammer one rhythm (BAND.unison): the band from the stage's wing, by turns;
//   7. where the band jumps into a loud chorus or a drop (band.cues.jumps), once the lights have landed: from over the
//      kit out to the crowd (`reverse`), the band's own view of the room;
//   8. glimpses (the owner's fifth camera proposal, 2026-11-21: short glimpses of the band, the light show first), two
//      bars each: a chorus's second phrase on the singer, close or from the pit by turns (its first phrase is the
//      lights'); and where the lead leads in the voice's rest, out of a solo and a lick (the lights' own statements),
//      its player close.
// Never in a drop's landing (SHOTS.landing bars: the lights' payoff) or the crowd camera's phrase; SHOTS.apart bars
// between two; one shot `repeat` times in any `per` seconds at the most (the owner, 2026-11-16, of Rush's 2112, twenty
// minutes long: "maybe 3 times per 10 minutes?"); the close shots `close` of the song's time at the most (the owner's 15 %, with room for the cuts the
// music moves), every band shot `band` (the light show first). The close shots are the rig's to place, from each
// player's mark on the set (rig/src/band-cameras.ts: `close-<role>`); the band angles are the house's (band-left,
// band-right, pit, wing-left, wing-right in rig/scenes/house.json); none of them answers the framing rule (emit.ts
// `framed`): a band shot frames the band.
import type { Reading, SectionFn } from "../reading/types.ts";
import { soloistOf, type Band, type Role } from "./band.ts";

export type ShotKind = "solo" | "break" | "build" | "instrumental" | "verse" | "unison" | "jump" | "glimpse";
/** A shot of the band: from `bar` for `bars`, its preset, why, and its rank (1 the most wanted: the order above). */
export interface BandShot { bar: number; bars: number; preset: string; kind: ShotKind; rank: number; note: string; /** on the singer */ singer?: true; /** where the camera may take it instead, in turn, if a passage's own stretch covers it (library/emit.ts) */ alts?: BandShot[] }

export const SHOTS = {
  /** the close shots' share of the song's time at the most, and every band shot's */
  close: 0.13, band: 0.25,
  /** a shot's bars, the fewest and the most */
  least: 2, most: 4,
  /** bars between two band shots at the least */
  apart: 8,
  /** a drop's first bars, the lights' landing */
  landing: 4,
  /** a drum break's bars in a row at the least */
  breakBars: 2,
  /** a build's bars at the least, to end on what drives it */
  build: 4,
  /** the kit's hits a beat in a build's last bar at the least for the drummer's close shot there: a real fill
   *  (eighths through the bar, and busier) */
  fill: 2,
  /** a build's bars at the least for its snap: its last two bars from the pit where no one's fill ends it */
  snap: 8,
  /** the song's first bars, which take no band shot: the show opens on the wide one (the owner, 2026-11-21, "yes, keep
   *  the first section on the wide"; In Da Club opened on the singer from the pit, its verse sung from bar 0) */
  open: 4,
  /** the glimpses: a chorus's bars at the least for the singer's in its second phrase, the bars of a lead's riff in the
   *  voice's rest at the least, and the song's first bars, which take none (the show opens on the whole stage) */
  glimpse: { chorus: 8, riff: 2, open: 8 },
  /** times one shot is taken in any `per` seconds at the most */
  repeat: 3, per: 600,
};

/** A player's close shot (the rig places it from the player's mark). */
export const closeOf = (role: Role): string => `close-${role}`;
/** The house's band angles. */
export const BAND_ANGLES = ["band-left", "band-right", "pit", "wing-left", "wing-right", "reverse"] as const;
export const isClose = (preset: string): boolean => preset.startsWith("close-");
export const isBandShot = (preset: string): boolean => isClose(preset) || (BAND_ANGLES as readonly string[]).includes(preset);

/** The band's shots for a song: its moments ranked, kept apart and inside the budgets, in song order. `avoid`: spans
 *  the camera is spoken for in (the crowd camera's phrase); `seed`: which side the turns start on. */
export function bandShotsOf(band: Band, reading: Reading, passages: readonly { fn: SectionFn; bar: number; bars: number }[], opts: { avoid?: readonly { bar: number; bars: number }[]; seed?: number; snap?: boolean; glimpses?: boolean; singerFirst?: boolean } = {}): BandShot[] {
  const bars = reading.bars;
  if (!bars.length) return [];
  const has = (r: Role) => band.members.some((m) => m.role === r);
  const index = new Map(bars.map((b, k) => [b.i, k]));
  const first = bars[0].i, last = bars[bars.length - 1].i;
  /** the bar a moment at `t` seconds is shot from: the one it falls in, the next where it falls late in its bar */
  const barAt = (t: number): number => {
    const b = bars.find((x) => t >= x.start && t < x.end) ?? (t < bars[0].start ? bars[0] : bars[bars.length - 1]);
    return (t - b.start) / Math.max(1e-6, b.end - b.start) > 0.6 && b.i < last ? b.i + 1 : b.i;
  };
  /** bars from `bar` up to `t` seconds */
  const barsTo = (bar: number, t: number): number => bars.filter((b) => b.i >= bar && b.start < t - 0.25 * (b.end - b.start)).length;
  const startOf = (bar: number): number => bars[index.get(bar) ?? 0].start;
  const seconds = (from: number, to: number): number => { let s = 0; for (let i = from; i < to; i++) { const k = index.get(i); if (k !== undefined) s += bars[k].end - bars[k].start; } return s; };
  const fit = (n: number) => Math.max(SHOTS.least, Math.min(SHOTS.most, n));
  const seed = opts.seed ?? 0;
  const cands: BandShot[] = [];
  const cues = band.cues;
  // 1. the solos, close on the soloist
  for (const s of cues?.solos ?? []) {
    const role = soloistOf(band.members, s.lane);
    if (!role) continue;
    const bar = barAt(s.start), n = barsTo(bar, s.end);
    if (n >= SHOTS.least) cands.push({ bar, bars: fit(n), preset: closeOf(role), kind: "solo", rank: 1, note: `the ${role}'s solo, close` });
  }
  // 2. the drum breaks, close on the drummer
  if (has("drums")) {
    for (let k = 0; k < bars.length; k++) {
      if (!(bars[k].kit && bars[k].voices === 0) || (k > 0 && bars[k - 1].kit && bars[k - 1].voices === 0)) continue;
      let n = 0;
      while (k + n < bars.length && bars[k + n].kit && bars[k + n].voices === 0) n++;
      if (n >= SHOTS.breakBars) cands.push({ bar: bars[k].i, bars: fit(n), preset: closeOf("drums"), kind: "break", rank: 2, note: "the kit alone, close on the drummer" });
    }
  }
  // 3. a build's last two bars, close on what drives it. The drummer's only where the last of the two is a real
  //    fill: SHOTS.fill hits of the kit a beat and more (the bar before may be his wait for it). The owner's eye, over
  //    2026-11-18 and 19. Of Move Along's bars 77-78: "the camera cuts to a close up on the drummer, and there is a
  //    drum fill as the music kicks up, but he didn't move" (the lanes had no hit there: the transcriber was back late
  //    from the rest, which the analysis now mends, songmap.py _late_returns). Of two shots of a bar's wait and then a
  //    roll, ten hits after one and nineteen after none: "the fills for black parade and nina gordon could come back,
  //    they were good use of the close up i think". Of Move Along's once its fill was back, five hits on the bar's
  //    last beat: "the move along one actually does still look kinda lame, since he only plays the four notes before
  //    the cut". Of two with three slow hits in the last bar: "hells bells and too close are okay, but they aren't
  //    super exciting either"; and to dropping every such shot under a real fill (five of the library's 71): "Yes,
  //    drop them". The 66 left have a median of 3.75 hits a beat there.
  const driver: Role | null = has("dj") ? "dj" : has("drums") ? "drums" : null;
  const fillAt = (bar: number): boolean => { const k = index.get(bar); return k !== undefined && bars[k].strokes / bars[k].beats >= SHOTS.fill; };
  if (driver) for (const p of passages) if (p.fn === "build" && p.bars >= SHOTS.build && (driver !== "drums" || fillAt(p.bar + p.bars - 1))) cands.push({ bar: p.bar + p.bars - 2, bars: 2, preset: closeOf(driver), kind: "build", rank: 3, note: driver === "dj" ? "the build's last bars on the DJ" : "the build's last bars on the drummer's fill" });
  //    And where no one's fill ends a build of SHOTS.snap bars and more, its last two bars from the pit, looking up at
  //    the rig as it peaks (the owner's sixth camera proposal, 2026-11-21, "build and release": the cuts quicken into
  //    the drop; the research's editors cut faster toward a climax). `snap: false` leaves such a build on its push-in.
  if (opts.snap !== false) for (const p of passages) if (p.fn === "build" && p.bars >= SHOTS.snap && !(driver && (driver !== "drums" || fillAt(p.bar + p.bars - 1)))) cands.push({ bar: p.bar + p.bars - 2, bars: 2, preset: "pit", kind: "build", rank: 3, note: "the build's last bars from the pit, looking up at the rig" });
  // 4. the instrumentals, the whole band from the house's side and the stage's wing by turns
  const WHOLE = ["band-left", "wing-right", "band-right", "wing-left"];
  let side = seed % WHOLE.length;
  if (band.members.length >= 2) for (const p of passages) if (p.fn === "instrumental" && p.bars >= SHOTS.least) {
    const preset = WHOLE[side++ % WHOLE.length];
    cands.push({ bar: p.bar, bars: fit(p.bars), preset, kind: "instrumental", rank: 4, note: `the band without the voice, from the ${preset.startsWith("wing") ? "stage's wing" : "house's side"}` });
  }
  // 5. a verse's first sung bars, close on the singer or from the pit by turns
  const singer: Role | null = has("vocals") ? "vocals" : band.members.find((m) => m.sings)?.role ?? null;
  let close = (seed >> 1) % 2;
  if (singer) for (const p of passages) if (p.fn === "verse") {
    const k0 = index.get(p.bar);
    if (k0 === undefined) continue;
    let k = k0;
    while (k < bars.length && k < k0 + p.bars && bars[k].voice !== "sings") k++;
    const left = k0 + p.bars - k;
    if (k >= bars.length || left < SHOTS.least) continue;
    const near = close++ % 2 === 0;
    cands.push({ bar: bars[k].i, bars: fit(left), preset: near ? closeOf(singer) : "pit", kind: "verse", rank: 5, note: near ? "the verse's voice, close on the singer" : "the verse's voice, the singer from the pit", singer: true });
  }
  // 6. the unisons, from the stage's wing by turns
  let wing = (seed >> 2) % 2;
  if (band.members.length >= 2) for (const [s, e] of cues?.unisons ?? []) {
    const bar = barAt(s), n = barsTo(bar, e);
    if (n >= SHOTS.least) cands.push({ bar, bars: fit(n), preset: wing++ % 2 ? "wing-right" : "wing-left", kind: "unison", rank: 6, note: "the guitar and the bass on one rhythm, from the wing" });
  }
  // 7. the jumps, once the lights have landed: the band's view of the room
  for (const t of cues?.jumps ?? []) {
    const bar = barAt(t) + SHOTS.landing;
    if (index.has(bar)) cands.push({ bar, bars: SHOTS.most, preset: "reverse", kind: "jump", rank: 7, note: "the band's view of the room as it jumps, over the kit" });
  }
  // 8. the glimpses, the least wanted: a chorus's second phrase on the singer, close or from the pit by turns
  if (opts.glimpses !== false) {
    if (singer) for (const p of passages) if (p.fn === "chorus" && p.bars >= SHOTS.glimpse.chorus && p.bar + 4 >= first + SHOTS.glimpse.open) {
      const k = index.get(p.bar + 4);
      if (k === undefined || bars[k].voice !== "sings") continue;
      const near = close++ % 2 === 0;
      cands.push({ bar: p.bar + 4, bars: 2, preset: near ? closeOf(singer) : "pit", kind: "glimpse", rank: 8, note: near ? "a glimpse: the chorus's voice, close on the singer" : "a glimpse: the chorus's voice from the pit", singer: true });
    }
    //    and the lead's riff in the voice's rest (it leads there), out of a solo and a lick: its player close
    const lead = reading.lead?.lane ? soloistOf(band.members, reading.lead.lane) : null;
    const theirs = [...(cues?.solos ?? []), ...(cues?.licks ?? [])];
    if (lead) for (let k = 0; k < bars.length; k++) {
      const riff = (j: number) => j < bars.length && bars[j].leads && bars[j].voice === "gap" && bars[j].lead !== "out" && !theirs.some((s) => s.start < bars[j].end && bars[j].start < s.end);
      if (!riff(k) || (k > 0 && riff(k - 1))) continue;
      let n = 0; while (riff(k + n)) n++;
      if (n >= SHOTS.glimpse.riff && bars[k].i >= first + SHOTS.glimpse.open) cands.push({ bar: bars[k].i, bars: 2, preset: closeOf(lead), kind: "glimpse", rank: 9, note: `a glimpse: the lead's riff in the voice's rest, close on the ${lead}` });
    }
  }
  // kept: the most wanted first, apart, out of the landings and the crowd's phrase, inside the budgets
  const total = seconds(first, last + 1);
  const landings = passages.filter((p) => p.fn === "drop").map((p) => ({ bar: p.bar, bars: SHOTS.landing }));
  const off = [...landings, ...(opts.avoid ?? [])];
  const meets = (a: { bar: number; bars: number }, b: { bar: number; bars: number }, gap = 0) => a.bar < b.bar + b.bars + gap && b.bar < a.bar + a.bars + gap;
  const keep = (list: BandShot[]): BandShot[] => {
    const kept: BandShot[] = [];
    let spentClose = 0, spent = 0;
    for (const c of [...list].sort((a, b) => a.rank - b.rank || a.bar - b.bar)) {
      if (c.bar < first + SHOTS.open || c.bar + c.bars > last) continue;   // (its cut back on a bar of the song's; none in the opening bars)
      if (off.some((o) => meets(c, o)) || kept.some((k) => meets(c, k, SHOTS.apart))) continue;
      // (no `repeat` + 1 of one shot inside `per` seconds)
      const when = [...kept.filter((k) => k.preset === c.preset), c].map((k) => startOf(k.bar)).sort((x, y) => x - y);
      if (when.some((t, k) => k + SHOTS.repeat < when.length && when[k + SHOTS.repeat] - t < SHOTS.per)) continue;
      const s = seconds(c.bar, c.bar + c.bars);
      if (isClose(c.preset) && spentClose + s > SHOTS.close * total) continue;
      if (spent + s > SHOTS.band * total) continue;
      kept.push(c);
      spent += s;
      if (isClose(c.preset)) spentClose += s;
    }
    return kept;
  };
  let kept = keep(cands);
  // the singer's shot (`singerFirst`; the owner on 2026-12-04, of Run Boy Run: "lets do just your suggestion for the
  // singer on camera"). A verse's first sung bars on the singer rank under an instrumental's view of the band, eight
  // bars apart, and where a song's verses sit beside its instrumentals the singer lost every time: Run Boy Run (the
  // voice in half its bars) never showed its singer (its one glimpse, from the pit at 2:12, went to the camera's own
  // low shot), nor did Amaranth or Blackstar (a drummer's fill into each verse, which outranks it). Where the shots
  // kept hold no verse on the singer (a glimpse, the least wanted and the first the camera lets go of, is none), the
  // singer's own: the earliest of the singer's that can be taken (after the opening, clear of a drop's landing and the
  // crowd camera, and eight bars clear of the shots that outrank it), a verse's before a chorus's glimpse, ranks under
  // the solos, the drums alone and the drummer's fills (a first cut that put it over them took Black Parade's fill at
  // 0:32 the owner had liked) and over everything else; a glimpse so taken is no glimpse any more (the camera's floor
  // for the whole rig's shots lets the glimpses go first: emit.ts glimpseFloor).
  if (opts.singerFirst !== false && !kept.some((k) => k.singer && k.kind === "verse")) {
    const over = kept.filter((k) => k.rank < SINGER_RANK);
    const can = cands.filter((c) => c.singer && c.bar >= first + SHOTS.open && c.bar + c.bars <= last && !off.some((o) => meets(c, o)) && !over.some((k) => meets(c, k, SHOTS.apart)));
    const own = [...can.filter((c) => c.kind === "verse"), ...can.filter((c) => c.kind !== "verse")].sort((a, b) => (a.kind === "verse" ? 0 : 1) - (b.kind === "verse" ? 0 : 1) || a.bar - b.bar)[0];
    if (own) {
      const mine: BandShot = { ...own, rank: SINGER_RANK, note: `the singer's own: ${own.note.replace(/^a glimpse: /, "")}` };
      kept = keep(cands.map((c) => (c === own ? mine : c)));
      // (and where it may go instead if a passage's own stretch for the whole rig covers it, a big design seen from the
      // wide shot, which the camera knows and this does not: Amaranth's chorus glimpse at 67 and Blackstar's at 51 were
      // so covered: each sung phrase of a verse or a chorus, two bars, eight clear of every other shot kept)
      const at = kept.find((k) => k.note === mine.note);
      if (at) {
        const alts: BandShot[] = [];
        for (const p of passages) {
          if (p.fn !== "verse" && p.fn !== "chorus") continue;
          for (let b = p.bar; b + 2 <= p.bar + p.bars; b += 4) {
            const k = index.get(b);
            if (b === at.bar || k === undefined || bars[k].voice !== "sings") continue;
            const c: BandShot = { bar: b, bars: 2, preset: at.preset, kind: "glimpse", rank: SINGER_RANK, note: `the singer's own: the voice, ${at.preset === "pit" ? "the singer from the pit" : "close on the singer"}`, singer: true };
            if (c.bar >= first + SHOTS.open && c.bar + c.bars <= last && !off.some((o) => meets(c, o)) && !kept.some((o) => o !== at && meets(c, o, SHOTS.apart))) alts.push(c);
          }
        }
        if (alts.length) at.alts = alts.sort((x, y) => x.bar - y.bar);
      }
    }
  }
  return kept.sort((a, b) => a.bar - b.bar);
}

/** The rank a song's own shot of its singer takes where the shots kept had none (`bandShotsOf` singerFirst): after the
 *  solos (1), the drums alone (2) and a build's last bars (3), before an instrumental's view of the band (4). */
export const SINGER_RANK = 3.5;
