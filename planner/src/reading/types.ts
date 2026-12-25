// The song reading: what a show designer reads off a song, from a schema 1.0 song map alone
// (docs/SHOW-LANGUAGE.md, section 7, "Decided 2026-11-09"; decision 15). Times are seconds on the map's clock,
// bars are the map's 0-based bar indices. Section labels and identity letters are read as hints only: every
// field below comes from what plays (the lanes, the stems' envelopes, the loudness), bar by bar.
import type { SongMap, MapBar, MapTrajBar } from "../map.ts";

/** The slice of the map the reading needs beyond the planner's own (map.ts): envelopes, loudness, notes. */
export interface ReadableMap extends SongMap {
  grid: SongMap["grid"] & { bars: (MapBar & { confidence?: number })[]; meter_beats_per_bar?: number; median_beat_s?: number };
  trajectory: (MapTrajBar & { loudness_max_lufs?: number | null; mix_level_db?: number | null })[];
  envelopes?: { hop_s: number; db: Record<string, number[]> };
  loudness?: { integrated_lufs?: number | null; hop_s: number; momentary_lufs: (number | null)[] };
  harmony?: { chords?: [number, number, string, number][] } | null;
  provenance?: { absent_parts?: Record<string, unknown> };
  /** schema 1.2: whether the lead voice is a woman's (0..1), and each sung window's */
  voice?: { female: number; windows?: { start: number; female: number }[] } | null;
}

export type EnergyClass = "still" | "slow" | "mid" | "fast" | "frantic";
export const CLASSES: EnergyClass[] = ["still", "slow", "mid", "fast", "frantic"];

/** What a section does in the song. `break` is a one- or two-bar interruption that is not the hole before a drop
 *  (the drums alone, a stop, the turnaround); `instrumental` is the band at full without the voice in a sung song
 *  (a guitar break, a solo; the owner's first look, 2026-11-09); `bridge` is sung music heard once, after the second
 *  chorus and before a later one (the owner's second look); the rest are the grammar's (section 4). */
export type SectionFn = "intro" | "verse" | "chorus" | "bridge" | "build" | "hole" | "drop" | "breakdown" | "break" | "instrumental" | "outro";
export const FUNCTIONS: SectionFn[] = ["intro", "verse", "chorus", "bridge", "build", "hole", "drop", "breakdown", "break", "instrumental", "outro"];

/** One bar as the rules read it. */
export interface BarReading {
  i: number; start: number; end: number; beats: number;
  /** the kit plays: its lanes hit and the drums stem sits near the song's kit level (a ghost of the bass line in
   *  the kick lane, or a shaker thirty dB under the beat, is not the kit) */
  kit: boolean;
  kick: boolean; snare: boolean; hats: boolean;
  /** snare (and tom) hits per beat: a roll reads 2 and up */
  roll: number;
  /** the kit's hits in the bar, every piece, ghosts left out: what a drummer has to play, whether or not the reading
   *  takes the bar for the kit playing (`kit` asks a kick or a snare, and the drums stem at the kit's level) */
  strokes: number;
  /** "sings", "gap" (the song has a voice and this bar falls in its rest: two beats or more without a note), or
   *  "none" (no voice in the song) */
  voice: "sings" | "gap" | "none";
  /** the fraction of the bar a sung note sounds */
  sung: number;
  /** the lead instrument: "alone" (it plays and neither the kit nor the voice does), "under" (it plays under the
   *  band or the voice), "out" */
  lead: "alone" | "under" | "out";
  /** the lead leads here (exposed, or new material) rather than only repeating under something else */
  leads: boolean;
  /** attacks per beat over every lane, and that over the song's 95th percentile (0..1) */
  density: number; densityN: number;
  /** pitched lanes playing (the voice included) */
  voices: number;
  /** bar loudness (LUFS), that within the song's own range (0 at its 5th percentile, 1 at its 95th), and the slope
   *  of the loudness over the four bars ending here (LU per bar) */
  lufs: number; level: number; slope: number;
  /** the beat grid is not to be trusted in this bar (see `untrusted`) */
  trusted: boolean;
}

export interface Span { start: number; end: number; bars: [number, number] }

export interface Untrusted extends Span {
  /** beatless: no beat or a dark grid; wobble: the bar tempo wanders off the song's; double: double (or half) time;
   *  meter: bars of an odd length among steady ones; splice: an odd bar or two between steady stretches */
  reason: "beatless" | "wobble" | "double" | "meter" | "splice";
}

export interface Phrase { bar: number; start: number; major: boolean }

export interface ReadSection extends Span {
  fn: SectionFn;
  /** a letter per music: sections with the same letter are the same music returning */
  music: string;
  /** how many times this music has been heard before (0 the first time): the growth of its look */
  ret: number;
  level: number; lufs: number;
  /** the map's own label for the stretch, a hint only */
  hint: string;
  why: string;
  /** a break where the music holds (sections.ts `HOLDS`): no pause, a bar or two of new material at the level of the
   *  music around it; the show plays the passage before on through it */
  holds?: true;
  /** a break where the band stops but the music does not drop (sections.ts `HOLDS`): as loud as the music around it,
   *  the kit and the bass playing, the notes thinned (the band's stabs, the drums alone); no dark moment */
  stops?: true;
}

export interface LevelMoment {
  /** surge / fall: the loudness jumps or drops by `value` LU into the bar; silence: near silence for `value` s;
   *  up / down: the loudness crosses the song's loud (or quiet) line and holds; enter / leave: a lane comes in or
   *  goes out and stays for two bars */
  type: "surge" | "fall" | "silence" | "up" | "down" | "enter" | "leave";
  time: number; bar: number; beat: number; lane?: string; value: number;
}

export interface LeadReading {
  lane: string | null;
  /** the lanes in the running, best first, with the score */
  ranked: { lane: string; score: number; coverage: number; exposed: number }[];
  /** spans where it leads (its part note by note) */
  leads: Span[];
  /** the sections where another part takes the lead (handover.ts): the voice out, the lead stuck, that part moving */
  handovers?: (Span & { lane: string; why: string })[];
}

/** A lick: a solo too short to be one, a fast loud run of a part over its own ceiling for three bars at the most
 *  (solos.ts `readLicks`). `start` and `end` are its first note over the ceiling and a beat past its last. */
export interface Lick extends Span {
  lane: string;
  /** its onsets over the part's ceiling, the most of them inside one beat, and its strongest bar's evidence */
  notes: number; burst: number; peak: number;
  /** a fill: a short high line in a gap of the voice, too small for a lick and played as one (solos.ts `readFills`) */
  fill?: boolean;
  why: string;
}

/** A solo: a pitched part's own line over the band where the voice is out (solos.ts). */
export interface Solo extends Span {
  lane: string;
  /** how sure, 0..1: the run's mean evidence (its register over the part's own under the voice, its range, its rate) */
  sure: number;
  /** semitones its top line sits over the part's register under the voice; its median range in a bar */
  lift: number; range: number;
  why: string;
}

export interface VoiceReading {
  lane: string | null;
  /** every rest of the voice from two beats up, the song's start and end included */
  gaps: (Span & { beats: number })[];
}

export interface Signature {
  what: string;
  lane: string;
  hits: { time: number; bar: number; beat: number; strength: number }[];
}

export interface EnergyReading {
  class: EnergyClass;
  /** the class is mid by a rule and not by the score, which says slow (energy.ts: a groove song, a rock song) */
  lifted?: "groove" | "rock";
  score: number;
  features: Record<string, number>;
  why: string;
}

export interface Reading {
  slug: string;
  version: string;
  tempo: number;
  energy: EnergyReading;
  bars: BarReading[];
  untrusted: Untrusted[];
  phrases: Phrase[];
  sections: ReadSection[];
  drops: number[];
  builds: Span[];
  holes: number[];
  voice: VoiceReading;
  lead: LeadReading;
  /** where the toms carry the groove (drums.ts), where there is any */
  drums?: { toms: import("./drums.ts").TomGroove[] };
  /** where a part plays a solo (its own line over the band, the voice out) */
  solos: Solo[];
  /** where a part throws in a lick (short, fast, loud): a statement the show answers (the rules' lick.statement) */
  licks: Lick[];
  levels: LevelMoment[];
  signature: Signature | null;
}
