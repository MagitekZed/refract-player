// The band on the stage (the owner's stage spec, 2026-11-15/16): who plays, read from the song's parts, and the gear
// the rig sets around them by the song's class. The rig draws it (rig/src/stage.ts); the planner only says who.
//
// The owner: "we can just include instruments that we think we detect. doesn't have to be perfect. like if we think
// it's a synth but its a guitar, whatever"; "for a still song, definitely still want a performer, for the instruments we
// detect. if it's JUST vocals and a single instrument, then we do just one performer, but if there's drums at all, then
// we could still have the kit"; "lets give them a small platform, with the drums on a second one on fast and frantic
// songs"; "yeah, raised up DJ booth" (a DJ booth with one producer instead of a band, on an electronic song); and of a
// song whose only instrument is the catch-all `other` stem, "yeah, synth sounds good, cause it _could_ be it".
//
// Who (BAND), over the bars the music sounds in:
//   - an electronic song (the tagger's electronic dance music or psytrance at `electronic`): a DJ, alone;
//   - the drums where the kit plays at all (`kit.least` bars and `kit.share` of the song);
//   - a still song: one performer, the singer playing the song's one instrument (the named lane, guitar or piano,
//     that covers the most of it at `plays`; else the catch-all as a synth), and the kit if there is one;
//   - a busier song: a singer where the voice sings `voice` of the bars; a guitarist, a bassist and a keyboard player
//     for the lanes that play `plays` of the song (a slow song's piano is a grand), and a guitarist or a keyboard player
//     for a named lane that plays a passage of `run` bars in a row (the owner, 2026-11-16: "i'm surprised that welcome
//     to the black parade doesn't have a piano? the first 25 seconds are a piano solo": its piano plays the first 23
//     bars, 15 % of the song), where it is its own part: over the song it plays without the other named lane (the
//     piano's other is the guitar, the guitar's the piano) in `alone[0]` to `alone[1]` of its bars, wherever that
//     other plays `other` of the song. Its playing alone in every bar is the transcriber splitting one part between
//     two lanes (the owner: "the new rule has the guitar part on according to you going to the keys, and the guitarist
//     isn't playing at all. on midnight runner, the guitarist does the first half and it seems like the keys does the
//     second half"; both 100 %); never alone, it is an echo of the other ("once upon a time and in this world don't
//     really need a guitarist added": 0 and 6 %). Amaranth's keys 18 %, Black Parade's 41 %, How Does a Duck Know's
//     keys and guitar 43 and 49 % ("amaranth looks good"; "how does a duck know is good i think"); a synth player for the catch-all
//     `other` stem where no named instrument plays, or where the tagger hears synthesizers (`synth`) and the stem
//     plays; and someone always plays (the lead lane, if nothing reached its mark).
// The lanes are named by the model that heard them (lead.ts: Losing My Religion's mandolin is in `guitar`,
// Apocalyptica's cellos too); the band is what the names say, but for two things the notes themselves tell:
//   - a lane named a guitar that is played with a keyboard player's hands is the keyboard's (BAND.hands; the owner,
//     2026-11-20, of Indica's A Way Away: "it has a singer/guitarist and drummer, but... it's mostly a piano song. so
//     it looks like it mismatched the guitar vs piano"). The transcriber had named one part an acoustic guitar for the
//     song's first 162 bars and an acoustic piano for its last 54, never both in a bar, and the band took the lane
//     that covers more. The piano's part is then both lanes, and no guitarist stands for that lane;
//   - a part the transcriber split between the two named lanes has one player, who plays both halves (`also`): the
//     lane that is alone in every bar it plays was no part of its own, and nobody played its notes.
import type { Cls } from "../library/types.ts";
import type { Reading, ReadableMap } from "../reading/types.ts";

export type Role = "vocals" | "guitar" | "bass" | "keys" | "piano" | "synth" | "drums" | "dj";
export interface Member {
  role: Role;
  /** the map's lane the part is heard in (the rig moves a performer on its hits) */
  lane: string;
  /** the map's other lanes the same part is heard in: a part the transcriber split between two named lanes (the
   *  player moves on those lanes' hits too) */
  also?: string[];
  /** a still song's one performer sings too */
  sings?: boolean;
  /** the singer's voice, a woman's or a man's (the map's `voice`, schema 1.2): the rig's figure takes its hair from it
   *  (the owner, 2026-11-16: "if we get it wrong on hairstyle sometimes... that's fine, men and women can have short
   *  and long hair, just a nice touch") */
  voice?: "female" | "male";
}
/** The moments the players answer (the owner, 2026-11-16, of my suggestions, "i like all of the embellishment ideas you
 *  suggested, just need to make sure that they are smooth and don't jerk around to fit them in"): each solo and lick by
 *  its lane (its player steps forward; the singer turns to them), the jumps (a drop's first beat, a loud chorus out of
 *  a build: the band hops), the ends (a loud section's last moments before a quieter one: a guitar's neck goes up).
 *  Seconds. */
export interface BandCues {
  solos: { lane: string; start: number; end: number }[]; licks: { lane: string; start: number; end: number }[]; jumps: number[]; ends: number[];
  /** where each section after the first starts (the players glance at the drummer the bar before) */
  changes?: number[];
  /** the choruses, the instrumentals (the band without the voice in a sung song) and the builds, as spans */
  choruses?: [number, number][]; instrumentals?: [number, number][]; builds?: [number, number][];
  /** where the guitar and the bass hammer the same rhythm (BAND.unison) */
  unisons?: [number, number][];
}
/** The band as the sheet carries it: the gear's class, a DJ booth instead of a band, the drums on a riser, who plays,
 *  the moments they answer. */
export interface Band { layout: Cls; electronic: boolean; riser: boolean; members: Member[]; cues?: BandCues }

export const BAND = {
  electronic: 0.3,
  kit: { least: 4, share: 0.03 },
  voice: 0.12,
  plays: 0.3,
  run: 8,
  alone: [0.1, 0.95] as [number, number],
  other: 0.2,
  /** the tagger's synthesizers a synth player needs beside a named instrument; where no keys or piano are on the stage,
   *  `synthNoKeys` (J-E-N-O-V-A, 2026-11-17: 0.26, the other stem twice the guitar's notes, The Black Mages' keyboard
   *  player; the owner: "the former should probably have a synth or keys i think") */
  synth: 0.3,
  synthNoKeys: 0.25,
  riser: ["fast", "frantic"] as Cls[],
  /** the cues: jumps `jumpGap` seconds apart at the least, a chorus jumped where it is `jumpLevel` loud out of a build;
   *  an end where a section `endLevel` loud gives way to one `endDrop` quieter, `endGap` seconds apart at the least */
  jumpGap: 30, jumpLevel: 0.7, endLevel: 0.6, endDrop: 0.15, endGap: 20,
  /** a unison: bars where the guitar and the bass each strike `notes` onsets and more and `share` of them land together
   *  (within `within` seconds), the bar `level` loud, `least` bars and more in a row (a bar's gap bridged) */
  unison: { notes: 3, share: 0.6, within: 0.05, level: 0.55, least: 8 },
  /** the singer's voice is a woman's where the map's `voice.female` is this and up */
  female: 0.5,
  /** a keyboard player's hands (leftHand): of a lane's chords of `notes` notes and more (notes that start within
   *  `together` seconds), the share whose lowest note lies `under` semitones and more below the next: a left hand's
   *  bass note under the right hand's chord, where a guitar's chord is strung close. Of the 61 guitar lanes of the
   *  library's and the repo's songs, 56 have it in 17 % of their chords and under, Spirit in the Sky's (a guitar) in
   *  27 %, Sandstorm's (a DJ's song) in 33 %; and three more: A Way Away's 72 %, Midnight Runner's 70 % (its notes
   *  go a seventh under a guitar's lowest string) and the Vagrant Story opening's 45 % (an orchestra's). The 23
   *  piano lanes: 19 to 97 %, and A Way Away's own 3 %: the measure tells a keyboard in a guitar's lane, not a
   *  guitar in a piano's. A guitar lane with `keyed` of it and up, over `least` chords at the least, is a keyboard's
   *  part */
  hands: { notes: 3, together: 0.03, under: 12, keyed: 0.4, least: 30 },
};

/** A keyboard player's left hand in a lane's notes (BAND.hands): the share of its chords with a bass note an octave
 *  and more under the rest, and how many chords it has. */
export function leftHand(notes: readonly (readonly number[])[]): { share: number; chords: number } {
  const H = BAND.hands, ns = notes.filter((n) => n.length >= 3).sort((a, b) => a[0] - b[0]);
  let chords = 0, low = 0, k = 0;
  while (k < ns.length) {
    let z = k;
    while (z + 1 < ns.length && ns[z + 1][0] - ns[k][0] <= H.together) z++;
    if (z - k + 1 >= H.notes) { const p = ns.slice(k, z + 1).map((n) => n[2]).sort((a, b) => a - b); chords++; if (p[1] - p[0] >= H.under) low++; }
    k = z + 1;
  }
  return { share: chords ? low / chords : 0, chords };
}

/** Who plays a solo or a lick heard in `lane`: the player of that lane (the singer, the drummer and a DJ play none), else (the catch-all `other`, a lane nobody
 *  holds) the first on the stage of a synth, a guitar, keys, a piano and a bass; null where none is. The performer steps
 *  forward on it (rig/src/performer.ts momentsOf) and the camera goes close on it (shots.ts). */
export function soloistOf(members: readonly Member[], lane: string): Role | null {
  const players = members.filter((m) => m.role !== "vocals" && m.role !== "drums" && m.role !== "dj");
  return players.find((m) => m.lane === lane || m.also?.includes(lane))?.role ?? (["synth", "guitar", "keys", "piano", "bass"] as Role[]).find((r) => players.some((m) => m.role === r)) ?? null;
}

/** Where the guitar and the bass hammer the same rhythm (BAND.unison), from the map's lanes. */
export function unisonsOf(map: ReadableMap, reading: Reading): [number, number][] {
  const U = BAND.unison;
  const onsets = (lane: string) => [...new Set((map.parts?.[lane]?.notes ?? []).map((n) => Math.round(n[0] * 100) / 100))].sort((x, y) => x - y);
  const g = onsets("guitar"), b = onsets("bass");
  if (!g.length || !b.length) return [];
  const inBar = (xs: number[], s: number, e: number) => xs.filter((t) => t >= s && t < e);
  const hit = reading.bars.map((bar) => {
    const gs = inBar(g, bar.start, bar.end), bs = inBar(b, bar.start, bar.end);
    if (gs.length < U.notes || bs.length < U.notes || bar.level < U.level) return false;
    const together = gs.filter((t) => bs.some((u) => Math.abs(u - t) <= U.within)).length;
    return together / Math.max(gs.length, bs.length) >= U.share;
  });
  const out: [number, number][] = [];
  let k = 0;
  while (k < hit.length) {
    if (!hit[k]) { k++; continue; }
    let z = k;
    while (z + 1 < hit.length && (hit[z + 1] || (z + 2 < hit.length && hit[z + 2]))) z++;
    if (z - k + 1 >= U.least) out.push([reading.bars[k].start, reading.bars[z].end]);
    k = z + 1;
  }
  return out;
}

/** The moments the band answers in a song (BandCues); with the map, the guitar's and the bass's unisons too. */
export function cuesOf(reading: Reading, map?: ReadableMap): BandCues {
  const at = (i: number) => reading.bars.find((b) => b.i === i)?.start ?? NaN;
  const secs = reading.sections ?? [];
  const jumps: number[] = [];
  const cand = [...(reading.drops ?? []).map(at), ...secs.filter((s, k) => k > 0 && secs[k - 1].fn === "build" && s.fn === "chorus" && s.level >= BAND.jumpLevel).map((s) => s.start)].filter(Number.isFinite).sort((x, y) => x - y);
  for (const t of cand) if (!jumps.length || t - jumps[jumps.length - 1] >= BAND.jumpGap) jumps.push(t);
  const ends: number[] = [];
  secs.forEach((s, k) => {
    const next = secs[k + 1];
    if (s.level >= BAND.endLevel && (!next || next.level <= s.level - BAND.endDrop) && (!ends.length || s.end - ends[ends.length - 1] >= BAND.endGap)) ends.push(s.end);
  });
  return {
    solos: (reading.solos ?? []).map((s) => ({ lane: s.lane, start: s.start, end: s.end })),
    licks: (reading.licks ?? []).map((s) => ({ lane: s.lane, start: s.start, end: s.end })),
    jumps, ends,
    changes: secs.slice(1).map((s) => s.start),
    choruses: secs.filter((s) => s.fn === "chorus").map((s) => [s.start, s.end] as [number, number]),
    instrumentals: secs.filter((s) => s.fn === "instrumental").map((s) => [s.start, s.end] as [number, number]),
    builds: secs.filter((s) => s.fn === "build").map((s) => [s.start, s.end] as [number, number]),
    unisons: map ? unisonsOf(map, reading) : [],
  };
}

/** The band for a song of class `cls`. */
export function bandOf(map: ReadableMap, reading: Reading, cls: Cls): Band {
  const music = reading.bars.filter((b) => b.level > 0.05 || b.voices > 0);
  const n = Math.max(1, music.length);
  const kitBars = music.filter((b) => b.kit).length;
  const drums = kitBars >= BAND.kit.least && kitBars / n >= BAND.kit.share;
  const sings = music.filter((b) => b.voice === "sings").length / n >= BAND.voice;
  const cov = (lane: string) => reading.lead.ranked.find((r) => r.lane === lane)?.coverage ?? 0;
  // a named lane's longest passage: bars in a row it plays two notes and more in
  const runOf = (lane: string): number => {
    const onsets = (map.parts?.[lane]?.notes ?? []).map((n) => n[0]).sort((x, y) => x - y);
    let best = 0, run = 0, k = 0;
    for (const bar of reading.bars) {
      while (k < onsets.length && onsets[k] < bar.start) k++;
      let n = 0; for (let j = k; j < onsets.length && onsets[j] < bar.end; j++) n++;
      run = n >= 2 ? run + 1 : 0; best = Math.max(best, run);
    }
    return best;
  };
  // over the song, the share of a lane's bars it plays without another lane
  const onIn = (lane: string) => {
    const onsets = (map.parts?.[lane]?.notes ?? []).map((n) => n[0]).sort((x, y) => x - y);
    let k = 0;
    return reading.bars.map((bar) => { while (k < onsets.length && onsets[k] < bar.start) k++; let n = 0; for (let j = k; j < onsets.length && onsets[j] < bar.end; j++) n++; return n >= 2; });
  };
  const otherOf = (lane: string) => (lane === "piano" ? "guitar" : "piano");
  /** the share of a lane's bars it plays without the other named lane */
  const aloneIn = (lane: string): number => {
    const a = onIn(lane), b = onIn(otherOf(lane)), mine = a.filter(Boolean).length;
    return mine ? a.filter((x, i) => x && !b[i]).length / mine : 0;
  };
  const ownPart = (lane: string): boolean => {
    if (cov(otherOf(lane)) < BAND.other) return true;
    const alone = aloneIn(lane);
    return alone >= BAND.alone[0] && alone <= BAND.alone[1];
  };
  const playsLane = (lane: string) => cov(lane) >= BAND.plays || (runOf(lane) >= BAND.run && ownPart(lane));
  // a lane named a guitar that is played with a keyboard player's hands (BAND.hands): the keyboard's part, the piano's
  // own lane with it (the one that covers the most first); no guitarist stands for it
  const hands = leftHand(map.parts?.guitar?.notes ?? []), keyed = hands.chords >= BAND.hands.least && hands.share >= BAND.hands.keyed;
  const sounding = (lane: string) => (map.parts?.[lane]?.notes ?? []).length > 0;
  const keyedLanes = keyed ? ["guitar", "piano"].filter(sounding).sort((a, b) => cov(b) - cov(a)) : [];
  const plays = (lane: string) => (keyed ? lane === "piano" && keyedLanes.some((l) => cov(l) >= BAND.plays || runOf(l) >= BAND.run) : playsLane(lane));
  /** a named instrument's player: its lane, and the other named lane where the part is split between the two (a
   *  keyboard's part heard in the guitar's lane; or the other lane playing a passage of its own that is alone in
   *  every bar, no part of its own: its notes are this player's) */
  const playerOf = (lane: "guitar" | "piano", role: Role): Member => {
    if (keyed) return { role, lane: keyedLanes[0], ...(keyedLanes.length > 1 ? { also: keyedLanes.slice(1) } : {}) };
    const other = otherOf(lane), split = !playsLane(other) && runOf(other) >= BAND.run && aloneIn(other) > BAND.alone[1];
    return { role, lane, ...(split ? { also: [other] } : {}) };
  };
  const tags = map.character?.song_tags ?? {};
  const tag = (group: string, name: string) => (tags[group] ?? []).find((t) => t[0].startsWith(name))?.[1] ?? 0;
  const electronic = Math.max(tag("genre", "electronic dance music"), tag("genre", "psytrance")) >= BAND.electronic;
  // the one who sings wears the voice's (a woman's from BAND.female up)
  const female = map.voice?.female;
  const voiced = (m: Member): Member => (Number.isFinite(female) && (m.role === "vocals" || m.sings) ? { ...m, voice: (female as number) >= BAND.female ? "female" : "male" } : m);
  const done = (members: Member[]): Band => ({ layout: cls, electronic, riser: !electronic && BAND.riser.includes(cls) && members.some((m) => m.role === "drums"), members: members.map(voiced), cues: cuesOf(reading, map) });

  if (electronic) return done([{ role: "dj", lane: reading.lead.lane ?? "other" }]);
  const kit: Member[] = drums ? [{ role: "drums", lane: "kick" }] : [];
  if (cls === "still") {
    const named = (["guitar", "piano"] as const).filter(plays).sort((a, b) => cov(b) - cov(a))[0];
    const one: Member | null = named ? playerOf(named, named === "piano" ? "piano" : "guitar") : cov("other") >= BAND.plays ? { role: "synth", lane: "other" } : null;
    if (one) return done([{ ...one, ...(sings ? { sings: true } : {}) }, ...kit]);
    return done([...(sings ? [{ role: "vocals" as Role, lane: "vocals" }] : []), ...kit]);
  }
  const members: Member[] = [];
  if (sings) members.push({ role: "vocals", lane: "vocals" });
  if (plays("guitar")) members.push(playerOf("guitar", "guitar"));
  if (cov("bass") >= BAND.plays) members.push({ role: "bass", lane: "bass" });
  if (plays("piano")) members.push(playerOf("piano", cls === "slow" ? "piano" : "keys"));
  const named = members.some((m) => m.role === "guitar" || m.role === "keys" || m.role === "piano");
  const keys = members.some((m) => m.role === "keys" || m.role === "piano");
  if (cov("other") >= BAND.plays && (!named || tag("texture", "electronic synthesizers") >= (keys ? BAND.synth : BAND.synthNoKeys))) members.push({ role: "synth", lane: "other" });
  members.push(...kit);
  if (!members.length) {
    const lane = reading.lead.lane ?? "other";
    members.push({ role: lane === "piano" ? (cls === "slow" ? "piano" : "keys") : lane === "guitar" ? "guitar" : lane === "bass" ? "bass" : "synth", lane });
  }
  return done(members);
}
