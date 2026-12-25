// The show library (docs/SHOW-LANGUAGE.md section 7, decided 2026-11-09; the planner rebuild's step 2): the six
// judged target sheets distilled into looks, programmes and treatments that step 3's rules pick, adapt and sequence
// for a new song. Every entry is tagged by energy class, role and function, by the reading features it needs, and
// by where it came from (the sheet and the look or programme), and it is written against roles, never clusters:
// the scene's `cast` block says which clusters play each role (cast.ts).
import type { EnergyClass, SectionFn, Reading, ReadableMap } from "../reading/index.ts";

export type Cls = EnergyClass;
export type { SectionFn, Reading, ReadableMap };

/** The library's roles: what a fixture does in a show, not where it hangs. A scene's `cast` block maps each to its
 *  clusters in order (`house` on the house is its three trusses front to back). */
export const ROLES = [
  "frame", "wash", "pipes", "backlight", "upper", "legs", "shafts", "house", "house-shafts", "spot",
  "strobes", "blinders",
  "stage-lasers", "deck-lasers", "high-lasers", "house-lasers", "side-lasers", "rear-lasers", "bar-lasers",
  "centre-lasers", "pillar-lasers",
] as const;
export type Role = (typeof ROLES)[number];
export const LASER_ROLES: readonly Role[] = ["stage-lasers", "deck-lasers", "high-lasers", "house-lasers", "side-lasers", "rear-lasers", "bar-lasers", "centre-lasers", "pillar-lasers"];
export const HEAD_ROLES: readonly Role[] = ["frame", "wash", "pipes", "backlight", "upper", "legs", "shafts", "house", "house-shafts", "spot"];
/** What each role is for, for the docs and the rules (the house's cluster in brackets). */
export const ROLE_JOBS: Record<Role, string> = {
  frame: "the frame over the band: columns onto the stage, swung over the crowd, down on the deck (portal)",
  wash: "the wash on the band and the singer (portal-wash)",
  pipes: "the deck line: pipes rising behind the band, leaning out over the heads (deck-floor)",
  backlight: "the upstage truss: backlight through the portal toward the house (mid)",
  upper: "the high upstage truss: the sky, the canopy over the house (high)",
  legs: "the portal legs: low across the room (towers)",
  shafts: "narrow white shafts on the portal: the sky, across the room (portal-beam)",
  house: "the trusses over the crowd, front to back: answering at the stage, out over the heads, pools on the crowd (house-a, house-b, house-c)",
  "house-shafts": "narrow shafts across the house (house-beam)",
  spot: "the singer's spotlight from behind the audience (foh)",
  strobes: "the strobe bar and cells (strobe-portal, strobe-house)",
  blinders: "the blinders into the lens (blinder-portal, blinder-house)",
  "stage-lasers": "the stage-top projectors: fans and keys over the crowd, cones, windmills, stares (laser-top)",
  "deck-lasers": "the deck-edge Vs: keys low on the stage, sheets of light, horizons, pillars (laser-floor)",
  "high-lasers": "over the wall: the sky, a melody high over the house (laser-high)",
  "house-lasers": "under the house trusses toward the stage: the ceiling, single beams front to back (laser-house)",
  "side-lasers": "the side walls: the canopy across the house (laser-wall)",
  "rear-lasers": "behind the audience toward the stage (laser-foh)",
  "bar-lasers": "the bar along the deck front: walks, orbits, rises (laser-bar)",
  "centre-lasers": "the centre truss's row: fans straight ahead from stage height, out through the portal over the crowd (laser-mid)",
  "pillar-lasers": "the side pillars: fans across the stage from its sides, upright as a curtain or flat as a line (laser-pillar)",
};

/** A role as a fragment addresses it: the role, one cluster of an ordered role (`house#2`, 1-based), a member filter
 *  over the role's clusters (`stage-lasers:sides`), or one of the rig's own groups (`@spots`, `@lasers`, ...). */
export type MemberFilter = "sides" | "centre" | "even" | "odd" | "outer";
export type RoleRef = Role | `${Role}#${number}` | `${Role}:${MemberFilter}` | Group | "haze" | "wall";
export type Group = "@spots" | "@lasers" | "@beams" | "@washes" | "@strobes" | "@blinders";

export type JobName = "at-stage" | "over-crowd" | "sky" | "cross-room" | "floor" | "blinder" | "focus:air-front" | "focus:air-centre" | "focus:air-back" | "focus:air-knot";

/** The sheets the library is distilled from (rig/cues/target-<slug>-house.json). */
export const SHEETS = ["someone-like-you", "losing-my-religion", "children", "sk8er-boi", "sandstorm", "becoming-insane"] as const;
export type Sheet = (typeof SHEETS)[number];
export const SHEET_CLASS: Record<Sheet, Cls> = { "someone-like-you": "still", "losing-my-religion": "slow", children: "mid", "sk8er-boi": "fast", sandstorm: "fast", "becoming-insane": "frantic" };

/** Where an entry came from: the sheet, and the looks, programmes or sections (bars) it was distilled from; or Prism,
 *  the first app, whose laser vocabulary the owner found more varied (2026-11-09: its looks, recipes and gestures by
 *  name, in "Audio Player with Visualizer/src/renderer/src/visualizer"). */
export interface From { sheet: Sheet | "prism"; looks?: string[]; programmes?: string[]; bars?: [number, number][] }

/** What an entry needs the reading to say before the rules may use it. */
export type Need =
  | "kit" | "kick" | "snare" | "hats" | "toms" | "cymbals" | "bass" | "no-kit"
  | "voice" | "voice-gaps" | "lead" | "lead-leads" | "lead-repeats"
  | "beatless" | "signature" | "fills" | "roll" | "next-drop" | "drop"
  /** the passage runs twelve bars or more (long enough for what is on stage to change inside it) */
  | "long";
export const NEEDS: Need[] = ["kit", "kick", "snare", "hats", "toms", "cymbals", "bass", "no-kit", "voice", "voice-gaps", "lead", "lead-leads", "lead-repeats", "beatless", "signature", "fills", "roll", "next-drop", "drop", "long"];

export interface Tags {
  /** the energy classes it may be used in (section 5's feel table) */
  classes: Cls[];
  /** the section functions it serves (the reading's) */
  fns?: SectionFn[];
  needs?: Need[];
  from: From[];
  /** what it is, in a sentence */
  note: string;
}

/** A palette slot: the song's palette (palette.ts) gives each a colour per look. `white` and `warm` (warm white) are
 *  fixed; `night` is the dark passages' deep colour; the others come from the tags and the seed. */
export type Slot = "primary" | "secondary" | "accent" | "white" | "warm" | "night";

/** Formation kinds (formations.ts): what a laser role's beams draw. A look names the kinds it allows, the seed picks
 *  one per song and look, and its parameters. */
export type FormationKind =
  | "fan" | "fan-odd" | "keyboard" | "keys-low" | "cone" | "tunnel" | "sheets" | "horizon" | "pillars" | "canopy"
  | "lattice" | "wide-sheet" | "bundle" | "single" | "bar-fan" | "comb" | "spokes" | "needles" | "uprights" | "blades" | "gate";

/** Wall programme kinds (walls.ts). A look names a pool, the reading's lanes filter it, the seed picks. */
export type WallKind =
  | "title" | "frame" | "bars" | "rings" | "eq" | "waveform" | "kick" | "roll" | "roll-lead" | "stars" | "aurora"
  | "ridge" | "rain" | "tunnel" | "drums" | "ripples" | "scope" | "kaleido" | "weave" | "spiro" | "warp" | "mosaic"
  // the third set (2026-11-10): seeded geometry, the music drawn, the title's moments, the album art
  | "contour" | "halftone" | "twist" | "rose" | "circuit"
  | "shapes" | "ribbon" | "tide" | "constellation" | "booms" | "heartbeat" | "harp"
  | "letters" | "marquee" | "byline" | "echo"
  | "title-end" | "cover-push" | "cover-kaleido" | "cover-tiles";

/** Motion families: what programmes a look allows on its lit roles (the rules pick within them). */
export type Motion =
  | "pulse" | "accent" | "sway" | "wave" | "circle" | "can-can" | "scissors" | "ballyhoo" | "zip" | "sweep" | "converge"
  | "chase" | "colour" | "beam-step" | "beam-walk" | "keys" | "fill" | "spin" | "ripple" | "turn" | "stare" | "strobe" | "level"
  | "pattern" | "select";

/** One role in a look: where it points, how bright, what colour, and for a laser the formation kinds it may wear. */
export interface RoleLook {
  /** the lit level at the look's native class (0 = dark); the emitter scales it to the song's class */
  level: number;
  job?: JobName;
  fan?: number;
  zoom?: number;
  slot?: Slot;
  /** lasers: colours along the fan */
  slots?: Slot[];
  /** lit only from this growth on: what the first return holds back (0 = always) */
  from?: number;
  formation?: FormationKind[];
  /** lasers: play this part note by note (the keys mask) */
  keys?: "lead" | "voice";
  /** where a cluster of the role cannot do `job` */
  alt?: JobName;
  /** lasers: a lean outright (degrees), for the deck's skims over the heads, where a job would end in the crowd */
  tilt?: number;
  /** with `tilt`: the turn it leans in (degrees; 0 where not given). A hanging row at -90 leans along its own truss,
   *  each side outward: the beams' crown (beams.ts) */
  pan?: number;
  /** how the `fan` is laid along the row (the rig's `profile`: a criss-cross, its other phase, a wave), and a tilt
   *  profile (`tiltFan` degrees as a dome, a ridge or a ripple) */
  profile?: "zig" | "weave" | "wave";
  tiltFan?: number;
  tiltProfile?: "dome" | "ridge" | "ripple";
}

export interface LibLook {
  id: string;
  /** frame: every role it does not list goes dark; hold: only the listed roles change (a breath, a glimmer, a hole) */
  kind: "frame" | "hold";
  tags: Tags;
  roles: Partial<Record<RoleRef, RoleLook>>;
  camera?: { preset: "wide" | "mid" | "low" | "crowd"; creep?: boolean; beats?: number };
  haze?: number;
  /** alternative positions for some of its roles, one picked by the seed per song (the first, empty, is the look as
   *  written): the same frame drawn another way on another song, each variant a geometry another sheet used */
  variants?: Partial<Record<RoleRef, Partial<RoleLook>>>[];
  /** the wall's pool (null: the wall is left as it is) */
  wall?: WallKind[] | null;
  /** the wall's intensity at its native class */
  wallLevel?: number;
  transition?: number;
  fade?: number;
  motion: Motion[];
}

/** A rig programme (rig/src/looks.ts `Programme`). */
export interface RigProgramme { action: string; params: Record<string, unknown>; duration_beats?: number; beat?: number; every?: number; easing?: string; note?: string }

export type Order = "linear" | "inside-out" | "outside-in" | "odd-even" | "mirrored" | "random" | "left-right" | "right-left" | "sides" | "to-and-fro" | "fro-and-to";

/** The motion pass of 2026-11-21 (the owner, of how a part's notes move on the lasers: "it looks pretty good, but i
 *  think we could make it better. lets look at the way it plays the melody (guitar/piano/etc) and the vocals"). Each
 *  is a switch of its own, on top of the line and the figures (a show asked for without those is written without
 *  these, so the older switches keep their references):
 *    voiceline  the voice's own line is one beam held while the note is sung and sliding to the next, the whole
 *               range on each fan of its mount (it was a beam a note that faded, the row one keyboard)
 *    contour    a beam that steps on a part's notes goes the way the tune goes, as far as the step is of the range
 *               played in the section (it stepped one place in a fixed order whatever the note)
 *    stepline   a beam stepping along the deck on a lead that plays fast is the lead's line on one projector at a
 *               time (it stepped on every note on every projector at once)
 *    phrases    a part's stabs stay on one projector for a phrase and are handed to its neighbour at the breath (the
 *               projector changed on a count of beats)
 *    lean       the heads' glide goes with each note of the voice as it is sung, with a short look ahead, and does
 *               not park (it headed for the coming two beats at one speed)
 *    petals     the bloom's pairs of beams fade in and out (they switched)
 *    breath     the halo's ring widens as the tune climbs and narrows as it falls (its size was the phrase's)
 *    heard      a part is played as it is heard: without the short, weak notes the transcriber wrote into another
 *               note's sounding (reading/signal.ts `heardNotes`; every note of the lane was played)
 *    slide      a part played as a line note by note reaches a note a small step from the one before, in a bar of a
 *               single line, by its light travelling there (the rig's SLIDE; it appeared on its key)
 *    picking    a guitar's picked bars are played a note an onset, a stack's lowest, the string picked (reading/
 *               signal.ts `pickedNotes`; a line took a stack's top, keys every note of it). The owner, of Wonderboy's
 *               guitar against a tab: "i think we're still getting some extra notes in the lane for some melodies" */
export const MOVES = ["voiceline", "contour", "stepline", "phrases", "lean", "petals", "breath", "heard", "slide", "picking"] as const;
export type Move = (typeof MOVES)[number];
export type MoveOpts = Partial<Record<Move, boolean>>;
/** Whether a song is written with a move (Song.moves). */
export const moves = (song: { moves?: MoveOpts } | undefined, m: Move): boolean => song?.moves?.[m] === true;

/** What a programme is made with: the class and the tempo always, the rest per programme. */
export interface ProgArgs {
  cls: Cls; tempo: number;
  lane?: string; order?: Order; /** a named sequence of beam selections (spoke-step) */ steps?: string; seed?: number; lo?: number; hi?: number; width?: number;
  hex?: string; colours?: string[];
  /** keys: play the part by pitch or by time (Part.by) */
  by?: "pitch" | "time";
  /** keys by time: the beam walks the tune's contour (the motion pass's `contour`; Frag.on says so) */
  contour?: boolean;
  /** beam-step: steps a beat, on the grid, where no lane is followed */
  rate?: number;
  /** keys: the part is fast over these bars and plays as a line on one projector (song.ts `fastLine`) */
  fast?: FastLine;
  sustain?: boolean;
  /** a laser pose: the laser parameters one step of a cycle or a motif takes */
  pose?: Record<string, unknown>;
  job?: JobName; jobs?: JobName[]; fan?: number; value?: number; beats?: number; beat?: number; every?: number; duration?: number;
}

/** What a programme may run on. */
export type Kind = "heads" | "wash" | "lasers" | "strobes" | "blinders" | "wall" | "haze";

export interface LibProgramme {
  id: string;
  family: Motion;
  on: Kind[];
  tags: Tags;
  make(a: ProgArgs): RigProgramme;
}

/** What a song gives every entry: derived once from the map and the reading (song.ts). */
/** A pitched part the lasers may play: its lane, its range, and how (by pitch: each note its own beam across the fan,
 *  where the part varies; by time: a beam stepping across the fans on each note, where it cycles a few notes, the
 *  owner on Someone Like You, 2026-11-10), from how many notes a bar it plays for each pitch it plays (`repeats`). */
export interface Part { lane: string; lo: number; hi: number; by?: "pitch" | "time"; repeats?: number }
/** A part played fast over a passage (song.ts `fastLine`): its line on one projector at a time. `by`, `lo` and `hi`
 *  are the line's own over those bars (the keyboard is one fan: it spans what is played there), `release` the beats a
 *  note takes to fade (it is at half when the next starts), `step` the beats one projector plays before the playing
 *  moves to its neighbour. */
export interface FastLine {
  by: "pitch" | "time"; lo: number; hi: number; release: number; step: number;
  /** (the figures, Song.figures) beats a note is held before it opens the fan */
  swell?: number;
  /** (the figures) a run too fast to read note by note is one beam gliding on its contour: the beats of age over which
   *  a note weighs in where the beam is */
  glide?: number;
  /** (the note patterns, Song.patterns) how the part is playing here, where it moved how it is played: a run or a
   *  trill glides from FAST_LINE onsets a second (reading/playing.ts) */
  playing?: import("../reading/playing.ts").PlayKind;
  /** (the motion pass, Song.moves `contour`) played by time, its beam walks the tune's contour */
  contour?: boolean;
}
export interface Song {
  slug: string;
  tempo: number;
  cls: Cls;
  seed: number;
  /** the map's song-level tags, each with its score */
  tags: Record<string, number>;
  palette: import("./palette.ts").SongPalette;
  face: { font: string; weight?: string; style?: string };
  lead: Part | null;
  voice: Part | null;
  /** the lanes the map carries hits or notes for */
  lanes: Set<string>;
  hasKit: boolean;
  /** the track has album art in the work dir (the planner's command line looks; a test says so outright): the cover's
   *  wall entries fit only then (walls.ts) */
  cover: boolean;
  /** a fast part is played as a line on one projector at a time (song.ts `fastLine`; the owner, 2026-11-12: at a
   *  solo's speed the stabs "really just look like strobes ... with each laser being on a fully different emitter").
   *  False writes every passage as the shows were before, for a comparison on the same seed. */
  line: boolean;
  /** the figures of 2026-11-12, on top of the line (the owner: "lets do the leftovers and the rest of the earlier
   *  list"): a solo is a sequence of figures changing by the phrase, the one part drawn; a held note opens the fan and
   *  the fastest runs glide; in the busy classes a lead's lasers follow the kick where it only repeats; a hold takes
   *  the lasers down with it. False writes the show as the line alone wrote it, for a comparison on the same seed. */
  figures: boolean;
  /** the note patterns of 2026-11-16, on top of the figures (the owner, of a pattern for each way a part plays: "lets
   *  try it out"; reading/playing.ts): an arpeggio's notes ring on as strings (the rig, from the sheet's `playing`), a
   *  run or a trill glides as one beam from FAST_LINE onsets a second, a riff of two bars walks the row a repeat a
   *  projector. False (or unset) writes the show as the figures alone wrote it, for a comparison on the same seed. */
  patterns?: boolean;
  /** the motion pass of 2026-11-21 (MOVES): which of its moves the show is written with */
  moves?: MoveOpts;
}

/** The passage a treatment writes. */
export interface Ctx {
  song: Song;
  reading: Reading;
  map: ReadableMap;
  /** the class to write at (the song's, unless a showcase asks otherwise) */
  cls: Cls;
  fn: SectionFn;
  bar: number;
  bars: number;
  /** how many times this music has been heard before: the growth of its look */
  ret: number;
  prev?: SectionFn;
  next?: SectionFn;
  /** the nth drop (or build) of the song, 0-based: each drop its own treatment */
  nth: number;
  /** a layer: the library look the passage under it wears (so it knows which lasers are lit) */
  under?: string;
  /** how many of the song's big passages (a chorus, a drop, an instrumental) came before this one: what takes turns
   *  across a song (the sweeps) starts from here, so two big passages in a row never open the same way */
  turn?: number;
  /** what the song's passages so far left for the next (written in the order they play): the last sweep played, so
   *  the next big passage takes another */
  memo?: {
    sweep?: string; drops?: string[]; lens?: number; /** the big designs played so far, in order (designs.ts) */ designs?: string[];
    /** the down designs played so far (designs.ts DOWN_DESIGNS), and how many passages the hand-over brought the centre
     *  row into (the rules' motion.lasers: where it is aimed takes turns) */
    downs?: string[]; centre?: number;
    /** the beam designs worn so far (beams.ts; the next passage asked takes the next of its order), and the bar from
     *  which the rows a design left opened are due back at the class's own beam */
    beams?: number; beamZoom?: number;
    /** the bar whose look takes the rows of a design that had its section whole: they must be out before its aims leave */
    beamOut?: number;
  };
  /** a drop identity asked for outright (drops.ts); else the song's next */
  identity?: string;
  /** the passage keeps its lasers for a vocal design (a stepped chorus the vocal rule wears: rules/steps.ts): no big
   *  laser design is placed in it */
  voiceFirst?: boolean;
  /** what the passage (with its layers) may still spend of the song's dosage budget (the rules' ledger, step 3); a
   *  gesture that would spend past it is left out (`Frag.may`). Undefined: no budget (the tours, the coverage). */
  allow?: Partial<Spend>;
  /** the seconds the next look needs to travel from where this passage leaves its heads (the rules' hand-over, the
   *  generated shows'): a move meant for the passage's last bar arrives a bar earlier where that bar is shorter.
   *  Undefined: the moves stay where the treatment put them (the tours, the coverage). */
  endRoom?: number;
  /** how much the passage moves (0..1; the rules' motion scheme, the owner on the generated shows, 2026-11-09: "most of
   *  the song is relatively static as far as rotation and motion goes"): more laser mounts featuring at once on quicker
   *  clocks, every backing fan turning or rippling while its beams step, more rows of heads running shapes, the sweeps
   *  at every fourth bar. Undefined: the library as the tours show it. */
  drive?: number;
  /** the growth the passage wears at least, whatever its return count (the rules' size: the climax fully grown;
   *  rules/size.ts). Undefined: the return count alone (the tours, the showcases). */
  lift?: number;
  /** a gain on the levels of the looks the passage wears (the rules' size: the climax lifted toward the class's top).
   *  Undefined: the looks as written. */
  gain?: number;
  /** the passage arrives out of a breath (the rules' arrival.ts): its first look snaps in on the downbeat */
  arrives?: boolean;
  /** a solo's layer plays the part on the lasers here (the rules' solo.figures): the passage leaves the lead's lasers
   *  to it */
  solo?: boolean;
  /** a layer: what the passage under it does itself, so the layer leaves it alone: the roles whose level it changes
   *  inside its bars, the roles it moves or runs a shape on, and whether it wears one look for all its bars */
  touched?: RoleRef[];
  shaped?: RoleRef[];
  /** ... and the roles it recolours */
  coloured?: RoleRef[];
  oneLook?: boolean;
}

/** The dosage a fragment spends (section 4's ledger). */
export interface Spend { strobes: number; beamStrobes: number; blinders: number; blackouts: number; fullLaser: number; extremeCamera: number; sweeps: number; lens: number }
export const NO_SPEND: Spend = { strobes: 0, beamStrobes: 0, blinders: 0, blackouts: 0, fullLaser: 0, extremeCamera: 0, sweeps: 0, lens: 0 };

export interface LookUse { /** the part the lead is handed to in this passage (reading/handover.ts; emit.ts sets it): the look's lead keys play it */ lead?: string; /** the parts the look's keys play by time in this passage (by pitch where not named) */ keysBy?: { lead?: "time"; voice?: "time" }; /** the parts the look's keys play as a fast line in this passage (song.ts `fastLine`) */ keysFast?: { lead?: FastLine; voice?: FastLine }; /** a gain on the look's levels in this use (Ctx.gain) */ gain?: number; look: string; camera?: LibLook["camera"]; wall?: WallKind[] | null; wallLevel?: number; enter?: Partial<Record<RoleRef, number>>; snap?: boolean; fade?: number; roles?: Partial<Record<RoleRef, Partial<RoleLook>>>; /** what the use was to the wall before a vocal design took its lasers (emit.ts `wallKey`): the wall keeps the picture it would have had */ wallAs?: string; /** roles whose entries here are a beam design's, lent for the passage's first phrase (beams.ts `wearBeams`): a `restore` or a `relight` on one gives back the look's own entry, not the loan */ lent?: RoleRef[] }
export interface FragSection { bar: number; bars: number; look: string; growth?: number; programmes: Partial<Record<RoleRef, string[]>>; label: string; note?: string }
export interface FragCue { bar: number; beat: number; roles: RoleRef[] | "wall" | "haze" | "camera"; action: string; params: Record<string, unknown>; duration_beats?: number; easing?: string; note?: string }

/** What a treatment writes for its passage, in roles; emit.ts binds it to a scene. */
export interface Fragment {
  /** the passage runs the library's laser motion (laserMotion): the rules add their own laser layer where it does not */
  lasersMoving?: boolean;
  treatment: string;
  /** the function of the passage it writes (the shot list pushes in through a build and pulls back on a drop) */
  fn?: SectionFn;
  /** a layer's notes for the passage's label (the transport shows it): what it did, at which bar */
  marks?: { bar: number; text: string }[];
  /** library look ids, with a per-use override of the camera or the wall pool, and the roles that enter n bars into
   *  the section rather than with the look (the lasers mount by mount as a chorus starts), snapped in or faded */
  looks: Record<string, LookUse>;
  programmes: Record<string, RigProgramme>;
  sections: FragSection[];
  cues: FragCue[];
  spend: Spend;
  /** a layer's request to the passage under it: roles to set up in its look (a free laser made ready for the layer's
   *  sequences), so the move happens with the look's own arrival rather than as a cue on top of it */
  lookRoles?: Partial<Record<RoleRef, Partial<RoleLook>>>;
  /** shots asked for a stretch inside the passage (a big design carried by the roof's lasers is seen from the wide
   *  shot, the owner, 2026-11-10: "we should time camera 1 to go with those when they are the main focus"): the
   *  emitter cuts to the preset on the stretch's downbeat and back to the shot it left as it ends */
  shots?: { bar: number; bars: number; preset: "wide" | "mid" | "low"; note?: string }[];
}

export interface Treatment {
  id: string;
  /** passage: wears a look over its bars; layer: rides on top of another passage; moment: one event */
  kind: "passage" | "layer" | "moment";
  tags: Tags;
  write(ctx: Ctx): Fragment;
}
