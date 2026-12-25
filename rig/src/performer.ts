// The band's players as they move (the band spike, rig/band.html; the owner's stage spec, 2026-11-16: "they should all
// make small movements when they have parts that are playing, in time with the part", the figures "able to hold a
// guitar"). Each player is a pose as a function of the song's time, so a seek is exact and a test can ask any moment:
//   - the groove: a knee bounce and a nod on each beat (every other beat on a fast song), by the song's intensity (the
//     drummer's `feelOf`) and by how much the player's own part is playing; nearly still where it rests; the
//     drummer's head-banging bursts taken up by everyone (the owner, of the singer: "when the others are headbanging,
//     the singer should move and headbang too, even if they aren't singing");
//   - a guitarist or bassist: the instrument hung in front of the body, the strumming forearm over its upper edge;
//     each note (a chord's notes are one) a stroke across the strings through the onset, down, or down and up in turns
//     where the notes come fast (smaller the faster); the fretting hand round the neck, staying in its position while
//     the notes fall in its reach and moving to the next at a hand's speed, arriving on the note;
//   - keys, a synth, a grand: each hand to its notes' keys (the low notes the left hand's), gliding there at a hand's
//     speed (to a synth's upper tier and back with a lift), pressing on the onset and holding while the notes sound;
//     where the notes come faster than a hand can follow, the hand over the middle of them and the fingers' work
//     (KEYS.gather and on), the body with the hands' middle slowly;
//   - the singer: leaning into the mic through a sung phrase, a hand on it, the other lifting on a long note; grooving
//     through a loud stretch between phrases;
//   - the DJ: the hands on the decks and the mixer, trading places in a glide every two bars; the head nodding hard; in
//     the loud stretches a fist raised for two bars, pumping on the beat.
// Each player's frame is their mark's: the floor at y 0, facing +z (the house), their right hand at -x (as the drummer's).
import { reach, BODY, HEADBANG, v3, type V3, type Hand } from "./drummer";
import type { FigurePose, Hair } from "./figure-model";
import { micParts, NECK_LENGTH, type Band, type Role } from "./stage";
import { soloistOf } from "../../planner/src/rules/band.ts";
import { outfitOf, PLAIN_OUTFIT, type Outfit } from "./wardrobe";

/** A pitched lane's note: onset, end, MIDI pitch, velocity. */
export type Note = [number, number, number, number];
const { add, sub, mul, norm, cross, dot } = v3;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
const lerp3 = (a: V3, b: V3, u: number): V3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];

/** A standing player at rest: the pelvis, the spine and the neck's lengths, the shoulders' and hips' half widths, the
 *  feet's half stance (`wide` for a guitar or bass), the ankle's height. A seated player's pelvis at `bench` (a grand's
 *  bench) or `stool` (a still singer's stool). */
export const STAND = { pelvis: 0.94, spine: 0.52, neck: 0.17, shoulder: 0.19, shoulderDrop: 0.04, hip: 0.1, foot: 0.13, wide: 0.19, ankle: 0.08, bench: 0.56, stool: 0.74 };
/** The groove: the knee bounce and the nod on the beat (metres, at intensity 0 and 1), a slow sway (metres, over four
 *  beats), how the part's playing fades: full within `near` seconds of a note, in over `fadeIn` before the next, out
 *  over `fadeOut` after the last; `idle` of the sway in a long rest. Beats closer than `half` seconds are nodded every
 *  other one (the owner, of the DJ: "when it gets really fast, the head bob is too fast"), the pace the median beat over
 *  `window` beats either side, and every other beat kept until that is `whole` seconds and more: decided once for the
 *  song, switching only on a nodded beat (the owner, of Sk8er Boi's 170-180 s, its beats 0.38 to 0.42 s apart: "we can
 *  see the whole bands' heads jerking a little as if they aren't able to fully complete their animation before
 *  resetting"; the nod switched beat by beat, its phase jumping). A singer between phrases grooves as the song's
 *  intensity rises from `loud[0]` to `loud[1]`. */
export const GROOVE = { bounce: [0.008, 0.03] as [number, number], nod: [0.012, 0.035] as [number, number], sway: 0.018, near: 0.8, fadeIn: 0.4, fadeOut: 1.2, idle: 0.3, half: 0.42, whole: 0.46, window: 4, loud: [0.55, 0.85] as [number, number] };
/** A guitar (or bass) as held: its body's centre from the pelvis (in front of the belly, clear of it: the owner, "the
 *  bassist's shirt clips through the bass"), the neck toward the left shoulder; the joint of the neck `joint` from the
 *  body's centre and the nut `scale` past it; a stroke `strum` either side of the strings (a bass's `pluck`), down and
 *  up in turns where the notes come within `alt` seconds, crossing the strings over at most `swing` seconds, and a
 *  stroke whose neighbours come within `fast` seconds smaller, to `small` of a full one. The strumming elbow is drawn
 *  toward a point off the body's upper edge (`elbow`: along the face's up, along the neck, out of the face, from the
 *  lower bout's centre), so the forearm comes over the edge (the owner: "the right arm goes through the guitar").
 *  The owner then: "the bassist still looks a little off ... both guitar and bass could adjust their arm a little to
 *  have a better elbow angle", and "sitting guitar right arm looks wonky": the instrument hangs 4 cm lower, the hand
 *  rides further off the strings (`pick`), the elbow is drawn out toward the body's tail; measured, the elbow sits 17
 *  to 18 cm under the shoulder with the forearm 32 to 40 degrees off vertical (14 cm and 21 to 25 before), and seated
 *  10 cm under with the forearm at 55 degrees (2 cm over the shoulder and 19 before), only the hand on the strings.
 *  Seated (a still singer on a stool), on the right thigh, clear of it.
 *  `scale` is a real instrument's (src/stage.ts NECK_LENGTH: the one number every guitar drawn and every hand posed takes;
 *  2026-11-20, the rebuilt guitars showed it: at 0.62 and 0.86 the nut was 91 cm and 119 cm from the bridge). The
 *  nut is 64.8 cm from the bridge on a guitar and 86.4 cm on a bass, and the fretting arm is bent as a player's is. */
export const GUITAR = {
  body: [-0.09, 0.02, 0.23] as V3, neck: [0.9, 0.42, 0.16] as V3,
  seated: { body: [-0.1, 0.2, 0.25] as V3, neck: [0.9, 0.3, 0.2] as V3, elbow: [0.3, -0.15, -0.02] as V3, up: 0 },
  bout: { lower: 0.18, upper: 0.135, bassLower: 0.2, bassUpper: 0.16, at: -0.06, upperAt: 0.11, depth: 0.05 },
  joint: 0.18, scale: NECK_LENGTH as Record<string, number>, strum: 0.055, pluck: 0.022, alt: 0.24, swing: 0.045, fast: 0.22, small: 0.4,
  elbow: [0.3, -0.05, 0.06] as V3,
  /** the strumming hand's place: along the neck from the body's centre (a bass's further toward the bridge), out
   *  from the strings, up across them */
  pick: { along: -0.03, bassAlong: -0.07, out: 0.075, up: 0.05 },
};
/** The fretting hand: a position spans `span` of the neck (a quarter of the part's range of notes; on a guitar's
 *  neck 5.6 cm, two frets or so); a note inside it is played without moving, one outside moves the hand to it at `speed`
 *  metres a second along the neck (between `least` and `most` seconds), arriving on the note and leaving no sooner
 *  than `after` past the last; the notes' range (the part's 10th to 90th percentile pitch) lies from `from` to `to`
 *  of the neck (the nut 0, the body's joint 1: on a guitar between the first fret and the ninth). The owner:
 *  "when jumping up the neck for a single note, it definitely feels really fast and jerky". These are shares of the
 *  neck, so a shorter neck changes when the hand moves not at all, and how far it travels in proportion. */
export const FRET = { span: 0.16, speed: 1.4, least: 0.1, most: 0.4, after: 0.03, from: 0.15, to: 0.75 };
/** A keyboard before its player: its keys' top `y`, `z` in front, half its width, the MIDI notes at its two ends; a
 *  hand hovers `hover` over it and presses `press`; a synth's upper tier (`upper`) takes notes from `from` up. A grand's
 *  keyboard before its seated player (`grand`). A hand moves at `speed` metres a second (between `least` and `most`
 *  seconds), lifting `lift` on the way to the other tier (the owner: the synth is "a little jerky when going to the top
 *  keys"). */
export const KEYS = {
  stand: { y: 0.93, z: 0.47, half: 0.56, low: 36, high: 96 },
  grand: { y: 0.75, z: 0.49, half: 0.65, low: 21, high: 108 },
  upper: { y: 1.15, z: 0.66, from: 76 },
  hover: 0.035, press: 0.018, speed: 1.4, least: 0.08, most: 0.4, lift: 0.06,
  /** a hand's centre stays this far inside the keyboard's ends (the owner: "on the keys the left hand goes off the end of
   *  the keys just a little on the lowest notes, and the right off the top on the highest notes") */
  edge: 0.06,
  /** where a part's notes come faster than a hand can follow, the hand does not chase each one (the owner, 2026-11-18,
   *  of Rain's organ, 25 notes a second over five octaves as the analysis hears it: "the organ part is really fast and
   *  so the singer/keys is moving frantically"). A hand's place for a note is the centre of its notes within `gather`
   *  seconds either side, the nearer weighing more (a note with none that near is its own place: the hand over its
   *  key, as before); among notes that close it covers `span` semitones and stays where it is while the centre is
   *  inside them, the fingers doing the work (all of the span once the notes about it weigh two notes, less for
   *  fewer); and it goes no further from its last place than `fastest` metres a second reaches, or `drift` from a note
   *  less than `run` seconds before (there it travels the whole time between the two, evenly: no stop and go). In such a run a
   *  synth's hand changes tier only once the centre is `tier` semitones past the split; on any part no sooner than
   *  `dwell` seconds after its last change, and only where the time since its last note takes it there at that speed
   *  (the tiers `cross` metres apart, as the glide counts them). The hand stays down between notes closer than `run`
   *  seconds, each pressing less the sooner it follows the last. The body goes with the hands' middle as it is over
   *  `follow` seconds either side (the nearer moments weighing more), not with each move. */
  gather: 0.3, span: 8, fastest: 1.6, drift: 0.8, tier: 3, dwell: 0.5, cross: 0.3, run: 0.2, follow: 0.6,
};
/** The singer: the mic's head before them (at `head`; the hand's place on the mic, `hold`); a phrase's lean in over
 *  `in` seconds before it and out over `out` after; notes closer than `gap` are one phrase; a note of `long` seconds
 *  lifts the free hand. While singing, a head-bang `bang` of the band's. The mic's head is the stage set's (stage.ts
 *  MIC), before the mouth: the owner, "the singer's microphone is too high and clips into his forehead". */
export const VOICE = {
  head: [0, 1.54, 0.37] as V3, hold: [0.02, 1.47, 0.41] as V3, lean: 0.08, in: 0.5, out: 0.7, gap: 0.6, long: 0.8, bang: 0.2,
  /** phrases closer than `block` seconds are one block: the singer stays at the mic through it and it wears one move; a
   *  block shorter than `least` wears none; a raised or reaching arm stays out across long notes closer than `join`,
   *  `stay` seconds at the least, coming up over `armIn` and down over `armOut` (the owner: "around bar 29-35 in
   *  welcome to the black parade, the singer seems to jump between the different stances relatively quickly, we
   *  should have rules that prevent him from jerking around": a 1.2 s phrase wore one move and, 0.6 s on, a 9 s phrase
   *  another, its arm up and down on each long note) */
  block: 2.0, least: 2.5, join: 2.5, stay: 1.5, armIn: 0.8, armOut: 0.8,
  /** a loud phrase (the song's intensity `loud` and up at its middle) wears a move, in turn: both hands on the mic
   *  (`grip`: the other hand's place, leaning `gripLean` further in), the free arm up in the air on a long note (`up`),
   *  or the free hand out toward the house on a long note (`reach`, a quiet phrase's too); and the bounce `bounce` more
   *  (the owner, 2026-11-16: "for intense parts with vocals, they could bounce a little more, and they could sometimes
   *  raise an arm in the air or put two hands on the mic and lean into it") */
  loud: 0.65, grip: [-0.03, 1.42, 0.44] as V3, gripLean: 0.03, up: [-0.24, 2.02, 0.14] as V3, reach: [-0.32, 1.28, 0.3] as V3, bounce: 0.8,
};
export type VoiceMove = "grip" | "up" | "out";
/** The mouth (the owner, 2026-11-20: "whenever there is a note for the singer, we should have their mouth open, and we
 *  could vary the amount it's open, either by volume or pitch? and then have it close between notes. i noticed a few
 *  times that it stayed open between notes or didn't open during a note": the jaw had gone with the lean into the mic,
 *  open from half a second before a block of phrases to 0.7 s after it, through every rest of under two seconds, and
 *  shut through a line given to the crowd). Each of the voice's notes opens it, from `lead` seconds before the note
 *  over `in`, and it shuts over `out` from `tail` before the note's end: a rest of a tenth of a second and more shuts
 *  it, and two notes end to end (four in five of a transcribed voice's are) part with a dip between them, to under
 *  half. How far it opens: `least` at the least, the rest by how loud the voice's own stem is there (`loud` of it:
 *  from `under` dB under the song's sung level to `over` above it), how high in the singer's own range the note is
 *  (`high`) and how long it is held (`held`: a note of `long` seconds and more); a song without the stem's level, by
 *  the last two. And where the stem has fallen silent under a note the mouth shuts (open with the stem `quiet` dB
 *  under the sung level, shut at `silent`): a transcribed note runs on to the next one's start, past the end of the
 *  sound (the stem is 20 dB and more under the sung level for a tenth of Rooster's sung time, a fifth of Hells
 *  Bells'). The level is read `ahead` seconds on as well, the louder of the two: the envelope is a point every tenth
 *  of a second, and a note out of silence would open the mouth late by half of that. */
export const MOUTH = { lead: 0.02, in: 0.07, out: 0.1, tail: 0.05, least: 0.3, loud: 0.5, high: 0.3, held: 0.2, under: 8, over: 6, long: 0.6, quiet: 18, silent: 26, ahead: 0.05 };
/** The DJ: the decks either side and the mixer between them on the booth's table (`y`, `z` before them), the hands
 *  trading places every `swap` beats, the move over `move` beats with a `lift`; where the song is `pump` loud, a fist
 *  raised for `raise` beats of every `every`, pumping `beat` metres on each beat (the owner: "he sometimes raises his
 *  hand, but only for about a single beat and then it goes back to the deck. looks a little unnatural"; "his hands sort
 *  of 'teleport' between the two positions"); the nod `nod` times the band's. */
export const DJ = { y: 1.1, z: 0.5, deck: 0.55, mixer: 0.08, swap: 8, move: 1, lift: 0.06, pump: 0.75, raise: 8, every: 32, beat: 0.05, up: [-0.22, 1.95, 0.22] as V3, nod: 1.6 };

/** The embellishments (the owner, 2026-11-16, of my suggestions: "i like all of the embellishment ideas you suggested,
 *  just need to make sure that they are smooth and don't jerk around to fit them in"). Each is eased in and out, held
 *  a least time, its moments joined where close:
 *  - STEP: a guitarist or bassist with a solo or a lick walks `side` toward the stage's middle and `forward` toward the
 *    house in two steps (one foot, then the other, each lifted `lift`; the hips `dip` lower mid-walk, so the back foot
 *    stays down), over `walk` seconds arriving as it starts, and back after it; moments closer than `join` are one, one shorter than `least` is not walked to;
 *  - NECK: at the end of a loud section the guitar's neck swings up `angle` radians from the last chord in the `look`
 *    seconds before it (rising over `up`, held to `hold` past the end, down over `down`);
 *  - JUMP: on a drop (and a loud chorus out of a build) everyone standing crouches `crouch` from `before` seconds before,
 *    takes off `takeoff` before the beat, flies `height` for `flight` seconds and lands over `land`;
 *  - FACE: through a solo of `least` seconds and more, the singer steps `back` from the mic and turns toward the
 *    soloist (`most` radians at the most) over `turn` seconds after it starts, and back over `ret` before it ends;
 *  - TILT: on a loud block's final note of `least` seconds and more, the singer takes the stand in both hands and tips
 *    it `angle` radians toward the house, leaning after the mic, over `in` and back over `out`. */
export const STEP = { side: 0.7, forward: 0.4, walk: 1.2, join: 4, least: 2.5, lift: 0.07, dip: 0.06 };
export const NECK = { angle: 0.5, look: 2.5, up: 0.35, hold: 0.2, down: 0.8 };
export const JUMP = { crouch: 0.08, before: 0.35, takeoff: 0.12, height: 0.2, flight: 0.4, land: 0.42 };
export const FACE = { least: 3, back: 0.3, most: 1.0, turn: 1.0, ret: 0.8 };
export const TILT = { least: 1.2, angle: 0.1, in: 0.8, out: 0.6 };

/** A player's own way of moving and looking, drawn from the show's seed and their role (characterOf), so the band reads
 *  as people and not copies (the owner, 2026-11-16, of my suggestion: "right now everyone nods with the identical shape
 *  and timing ... each player could get their own nod size and slight delay, nod on the kick or on the snare, and stand
 *  wider or narrower"; greenlit as "a character for each player"): the nod's and the bounce's size (times the
 *  groove's), how far behind the beat (`lag`, seconds), nodding on the backbeat where the nod goes every other beat,
 *  the stance's width, the sway's size and its length in beats, a lean and a look (the head down, + toward the
 *  instrument), how big the moves are (`energy`: the power stance's width), the weight shift's period and phase in a
 *  rest, the hair and a slimmer build. PLAIN is no character: the groove as it was. */
export interface Character {
  nod: number; bounce: number; lag: number; backbeat: boolean; stance: number; sway: number; swayBeats: number;
  lean: number; look: number; energy: number; shift: number; phase: number; hair: Hair; slim: boolean;
  /** the rebuilt player's cut (src/head-detail.ts CUTS): one of the cuts of the hair drawn above (CUTS_OF) */
  cut: Cut;
  /** what the rebuilt player wears (src/wardrobe.ts): drawn after the cut, by draws of its own */
  outfit: Outfit;
  /** the rebuilt player's own looks (src/figure-detail.ts, src/person-materials.ts): draws for the skin's tone and the
   *  hair's (0 to 1), and whether the body is a woman's (the singer's by their voice, the rest of the band by a draw) */
  tone: number; hairTone: number; fem: boolean;
}
export const PLAIN: Character = { nod: 1, bounce: 1, lag: 0, backbeat: false, stance: 1, sway: 1, swayBeats: 4, lean: 0, look: 0, energy: 0.8, shift: 8, phase: 0, hair: "short", slim: false, cut: "short", outfit: PLAIN_OUTFIT, tone: 0.3, hairTone: 0.3, fem: false };
/** The ranges characterOf draws from; the hair's odds for a woman's voice, a man's, and the rest of the band (the owner:
 *  "if we get it wrong on hairstyle sometimes... that's fine, men and women can have short and long hair"). */
export const CHARACTER = {
  nod: [0.7, 1.35], bounce: [0.6, 1.4], lag: [0, 0.05], backbeat: 0.35, stance: [0.88, 1.18], sway: [0.5, 1.6], lean: [-0.015, 0.03],
  look: [-0.04, 0.08], energy: [0.6, 1], shift: [6, 11],
  hair: { female: { long: 0.7, tied: 0.3, short: 0 }, male: { short: 0.8, long: 0.2, tied: 0 }, band: { short: 0.65, long: 0.25, tied: 0.1 } } as Record<string, Record<Hair, number>>,
  /** how often a player whose voice is not heard is a woman */
  fem: 0.3,
};
/** A player's cut (the owner, 2026-11-20: "lets also add the wardrobe task to build more hairstyles too"). A
 *  character's hair is drawn as it always was (short, long or tied: who has which is as it was); the cut is one of
 *  that hair's, by a draw of its own: a man's odds and a woman's (CUTS_OF), each cut's odds times what the kind of
 *  music makes of it (CUT_TILT, by the song's family as the finishes read it, src/finishes.ts; `rock` for a rock
 *  song in one of the show bands' families): metal wears it long or shaved, an electric band cropped or a mohawk,
 *  a disco band an afro, a ballad's singer a bob or a bun. */
export type Cut = "short" | "long" | "tied" | "buzz" | "bald" | "quiff" | "shag" | "bob" | "shoulder" | "afro" | "mohawk" | "bun";
export const CUTS_OF: Record<Hair, { m: Partial<Record<Cut, number>>; f: Partial<Record<Cut, number>> }> = {
  short: { m: { short: 0.4, buzz: 0.2, quiff: 0.13, shag: 0.13, bald: 0.06, afro: 0.04, mohawk: 0.04 }, f: { short: 0.35, bob: 0.4, shag: 0.25 } },
  long: { m: { long: 0.55, shoulder: 0.45 }, f: { long: 0.45, shoulder: 0.3, bob: 0.25 } },
  tied: { m: { tied: 0.8, bun: 0.2 }, f: { tied: 0.6, bun: 0.4 } },
};
export const CUT_TILT: Record<string, Partial<Record<Cut, number>>> = {
  blood: { long: 2, shag: 2, bald: 2, buzz: 1.5, mohawk: 1.5, quiff: 0.3, afro: 0.3, bob: 0.4, bun: 0.5 },
  uv: { buzz: 2, mohawk: 4, quiff: 1.3, shag: 0.6, bob: 1.5, bun: 1.3 },
  "night-candle": { shag: 2.5, shoulder: 1.5, buzz: 0.6, quiff: 0.6, mohawk: 0 },
  candle: { shoulder: 1.4, bob: 1.3, bun: 1.5, shag: 1.3, bald: 0.6, mohawk: 0 },
  dream: { bob: 1.6, bun: 1.5, shoulder: 1.3, buzz: 0.7, mohawk: 0 },
  hot: { buzz: 2, afro: 3, bald: 1.5, quiff: 1.2, mohawk: 0.5 },
  sand: { afro: 8, quiff: 1.5, bob: 1.8, buzz: 0.6, bald: 0.5, mohawk: 0 },
  rock: { mohawk: 5, quiff: 1.5, shag: 1.3, buzz: 1.2 },
};
/** What the kind of music is, for a cut: the song's family (null: none read) and whether it is a rock song. */
export interface MusicKind { family: string | null; rock: boolean }
/** The cut of a hair: `u` a draw (0 to 1). */
export function cutOf(hair: Hair, fem: boolean, u: number, kind: MusicKind | null = null): Cut {
  const odds = CUTS_OF[hair][fem ? "f" : "m"];
  // (a rock song in a show band's family is tilted as rock, not as that family)
  const tilt = !kind || !kind.family ? {} : kind.rock && (kind.family === "hot" || kind.family === "sand") ? CUT_TILT.rock : CUT_TILT[kind.family] ?? {};
  const cuts = Object.keys(odds) as Cut[], w = cuts.map((c) => odds[c]! * (tilt[c] ?? 1)), all = w.reduce((s, x) => s + x, 0);
  let x = Math.min(0.999999, Math.max(0, u)) * all;
  for (let i = 0; i < cuts.length; i++) { if (x < w[i]) return cuts[i]; x -= w[i]; }
  return hair;
}
/** The weight shift in a rest (the owner's greenlight, "weight shifts in rests: a slow shift from foot to foot instead
 *  of standing still"): the pelvis `x` metres over one foot, then the other, the free hip `hip` lower, each held
 *  `hold` of the character's period and moved over the rest of it. */
export const SHIFT = { x: 0.035, hip: 0.012, hold: 0.35 };
/** The glances (the owner's greenlight, "players look at the drummer in the bar before a section change, and the
 *  guitarist and bassist glance at each other now and then"): the head turns `head` radians at the most and the upper
 *  body (a guitar or bass with it) `twist` more, in over `in` and out over `out`; at the drummer from `before` seconds
 *  before a change to `after` before it, `gap` seconds apart at the least and one change in `skip` let pass; at each
 *  other for `look` seconds every `every` seconds or so (give or take `jitter`), clear of a drummer glance by `clear`. */
export const GLANCE = { head: 1.1, twist: 0.4, in: 0.4, out: 0.45, before: 1.8, after: 0.2, gap: 10, skip: 0.3, look: 1.3, every: 24, jitter: 8, clear: 4 };
/** The power stance (the owner's greenlight: "in the heaviest stretches of fast and frantic songs, feet wider and knees
 *  lower, eased in over a bar"): where the song is `level` intense for `least` seconds and more (dips under `bridge`
 *  bridged), a guitarist or bassist steps each foot `wide` further out (times the character's energy, one foot then
 *  the other, each lifted as it moves) over `in` seconds, the hips `drop` lower, and back over `out` after. */
export const POWER = { level: 0.82, least: 8, bridge: 3, wide: 0.11, drop: 0.05, in: 1.2, out: 1.2 };
/** The mic to the crowd (the owner's greenlight: "in a loud chorus ... the singer holds the mic out toward the audience
 *  for a sing-along"; then, of the first cut, which took the rests after a line: "at rooster 300s is exactly when the
 *  vocals pause, so there's no vocals there, same with hells bells, so the mic to the crowd is late?"): the crowd sings a
 *  line, the record's voice with them. A sung phrase of `least` to `most` seconds in a chorus after the song's first (the
 *  crowd knows it by then), loud there (VOICE.loud), with `before` seconds free of the voice before it and `after` after,
 *  `apart` seconds apart: the singer's hand goes to the mic in its clip (over `reach`, as the line before ends: the
 *  hand on the mic while singing) and carries it out toward the house (`out`, its head turned along `dir`, over
 *  `carry`, in the rest before the line) to be there as the line starts, the free arm up (`free`),
 *  the upper body turned `yaw` to one side of the house (in turn), leaning `lean`; and puts it back after the line. The
 *  singer does not lean into the mic for that line: it is the crowd's. */
export const CROWD = { least: 1.2, most: 6, before: 0.8, after: 0.8, apart: 20, reach: 0.55, carry: 0.7, out: [-0.33, 1.47, 0.5] as V3, dir: [-0.2, 0.25, 1] as V3, free: [0.4, 1.75, 0.2] as V3, yaw: 0.3, lean: 0.05 };
/** The walk (the owner, of the first cut: "the walking across the stage for the meet in the middle is really stiff":
 *  the body went only while a foot swung, the steps were short and quick, and the walk back ran the walk there
 *  backwards): steps of about `step` metres, each foot lifted `lift` as it swings; the body going steadily, setting off
 *  and stopping over `ease` of its time (the steps with it, so the body stays between the feet), the knees `dip` bent;
 *  the hips bobbing `bob` (lowest as a foot lands) and swaying `sway` over the
 *  standing foot, the body leaning `lean` into the walk and the shoulders turning `twist` against the stepping leg. */
export const WALK = { step: 0.55, lift: 0.09, ease: 0.15, bob: 0.022, dip: 0.02, sway: 0.03, lean: 0.06, twist: 0.08 };
/** The wander (the owner's greenlight: "in long instrumental passages that aren't solos, the singer drifts to one side
 *  of the stage and back"; then "the singer just shuffles over to stage right and stands there motionless until coming
 *  back", and "he moves to stage right, stands there, and then very slowly moves his arm up once ... maybe for the
 *  wander, it should be that he wanders between a few fixed points on the stage, staying at each for a few beats and
 *  then moving to the next ... with a return to home that always has enough time to get back. and it'll be more
 *  important to get back early than miss it"): through an instrumental of `least` seconds and more with no solo and no
 *  voice in it, the singer tours the stage's spots in turn (from one side, the guitarist's first, the next time the
 *  bassist's): beside the bandmate on that side (`side` metres out, `z` toward the house, turned toward them, `face`
 *  radians at the most), the front of the stage (`front`: either side of the wedge, facing the house), by the drummer
 *  (`drum` metres off the middle in front of the kit or its riser, turned toward it, `drumFace` at the most; not while
 *  the guitarist and the bassist meet in the middle), the front on the other side, the other bandmate. Each stay is
 *  `beats` beats (`stayLeast` seconds at the least), each walk (WALK) `speed` metres a second plus `settle`
 *  (`walkLeast` at the least); a stay is planned only where the walk home after it still ends `home` seconds before
 *  the instrumental does. At each spot the singer grooves with the band and, at the front and by the drummer, does
 *  something: a fist pumping on the beat where the song is `pump` intense (`fist`), else the arms open to the house
 *  (`open`), in and out over `ease`. Walking, the arms swing `swing` metres against the steps. */
export const WANDER = { least: 9, lead: 0.3, home: 1.5, beats: 8, stayLeast: 3, speed: 1.0, settle: 0.8, walkLeast: 1.4, side: 1.4, z: 0.25, front: [0.85, 0.8] as [number, number], drum: 0.6, face: 1.0, drumFace: 2.3, pump: 0.6, fist: [-0.24, 1.9, 0.24] as V3, open: [0.45, 1.3, 0.3] as V3, ease: 0.4, swing: 0.12 };
/** A still song (STILL): the head's nod while singing at `nod` of its size (the owner: "on a still song like someone
 *  like you, i think we should have the head bobbing be smaller. bobbing her head to the beat is fine, but it's too much
 *  motion to go along with singing, so we should just dampen it a little"). */
export const STILL = { nod: 0.45 };
/** The windmill (the owner's greenlight: "when the band stops dead on a ringing chord, the strumming arm swings a full
 *  circle into the hit"): a standing guitarist's chord of `chord` notes and more that rings `ring` seconds and more
 *  with nothing after it for `after`, the song `loud` there, no onset in the `gap` before it, `apart` seconds apart at
 *  the least and `most` a song, on a mid, fast or frantic song (`rock`): the strumming arm, nearly straight (`r` from the shoulder, `out` outside it), swings back, up over the
 *  top and down the front through the strings on the chord, over `lead` seconds, quickening into the hit; on through
 *  `over` radians past the strings over `follow`, back to them over `back`. */
export const WIND = { chord: 2, ring: 1.0, after: 1.2, loud: 0.6, gap: 0.2, apart: 30, most: 3, r: 0.6, out: 0.13, lead: 0.6, follow: 0.15, over: 0.45, back: 0.35 };
/** Meeting in the middle (the owner's greenlight: "where guitar and bass hammer the same rhythm, both walk to centre
 *  stage and play facing each other or back to back"): the guitar's and the bass's unisons (the band's cues) of
 *  `least` seconds and more, the longest first, `most` a song and `apart` seconds apart, none through a solo or a lick:
 *  each walks (WALK, over `walk` seconds) to `x` from the stage's middle, `z` behind their mark, and
 *  turns to face the other (`face` radians) or, the next time, back to back (`backX` from the middle, turned `back`
 *  away), there `hold` seconds at the most, then walks back to their mark (before the unison ends); a mid, fast or
 *  frantic song's only. */
export const MEET = { least: 12, most: 2, apart: 40, hold: 10, walk: 3.4, x: 0.9, z: -0.8, face: 1.0, backX: 0.38, back: 1.2 };
/** Leaning back on a bend (the owner's greenlight: "a held high note in a solo arches the body back with the neck
 *  up"): in a guitarist's or bassist's solo, a note at its `top` (the share of the solo's notes under it) held `held`
 *  seconds and more: the body leans back `lean`, the neck up `neck` radians and the head back `look`, over `in`, back
 *  over `out`; bends closer than `join` are one, the `most` held longest in a solo. */
export const BEND = { top: 0.8, held: 0.45, lean: 0.14, neck: 0.3, look: 0.25, in: 0.35, out: 0.45, join: 0.6, most: 3 };
/** The keys' flourish (the owner's greenlight: "the hand lifts off with a flourish after the last chord of a
 *  section"): a keyboard player's right hand's last chord (`chord` notes and more) before a section change, `near`
 *  seconds of it at the most, and no note of that hand for `rest` seconds after (`apart` seconds apart at the least): the hand lifts `up`, out `out` and
 *  back `back` along an arc over `in`, from `wait` after the chord, and comes down over `down` to be on time for its
 *  next note. */
export const FLOURISH = { chord: 2, near: 1.5, rest: 0.9, apart: 12, wait: 0.12, up: 0.22, out: 0.12, back: 0.06, in: 0.3, down: 0.35 };
/** The DJ's build and drop (the owner's greenlight: "through a build, one hand works a filter knob while the other rises
 *  slowly; both hands go up on the drop"): through a build of `least` seconds and more, the right hand at the mixer's
 *  filter knob (`knob`), turning it (a circle `turn` metres across each beat), the left rising from its deck to the
 *  air (`up`, mirrored from DJ.up) over the build's last `rise` share; on the drop (a jump within `near` seconds of the
 *  build's end) both hands up, the right from `lead` seconds before it, held `hold` beats pumping, down over `down`;
 *  only the builds a drop ends. And from the drop the DJ hops on the beat, `hops` beats (two bars), `hop` metres up
 *  mid-beat and landing on each beat, `crouch` deep (the owner: "if we could have them jump on the beat more than
 *  once, maybe for a bar or two on the beat, that would be cool"). */
export const DROP = { least: 4, knob: [-0.02, 1.13, 0.47] as V3, turn: 0.02, rise: 0.6, near: 2, lead: 0.4, hold: 8, down: 1.0, hops: 8, hop: 0.12, crouch: 0.07 };

/** A small seeded generator (mulberry32) and a string's hash, for characterOf. */
function rand(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function hashOf(seed: number, key: string): number {
  let h = (Math.floor(seed) ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}
/** A player's character from the show's seed and their role; the singer's hair by their voice (a woman's long or tied,
 *  a man's mostly short), the rest of the band's by the band's odds; `slim`, a woman's voice's build; `kind`, the
 *  kind of music, for the cut. */
export function characterOf(seed: number, role: Role, voice?: "female" | "male", opts: { slim?: boolean; kind?: MusicKind | null } = {}): Character {
  const next = rand(hashOf(seed, role));
  const r = ([a, z]: number[]) => a + (z - a) * next();
  const odds = CHARACTER.hair[voice ?? "band"];
  let u = next(), hair: Hair = "short";
  for (const h of ["short", "long", "tied"] as Hair[]) { if (u < odds[h]) { hair = h; break; } u -= odds[h]; }
  const ch = {
    nod: r(CHARACTER.nod), bounce: r(CHARACTER.bounce), lag: r(CHARACTER.lag), backbeat: next() < CHARACTER.backbeat, stance: r(CHARACTER.stance),
    sway: r(CHARACTER.sway), swayBeats: next() < 0.5 ? 4 : 8, lean: r(CHARACTER.lean), look: r(CHARACTER.look), energy: r(CHARACTER.energy),
    shift: r(CHARACTER.shift), phase: next(), hair, slim: voice === "female" && opts.slim !== false,
    // (drawn after everything a character had before, so those are as they were)
    tone: next(), hairTone: next(), fem: voice ? (next(), voice === "female") : next() < CHARACTER.fem,
  };
  // (and the cut after those, by a draw of its own; and what they wear after that, by its own)
  const cut = cutOf(hair, ch.fem, next(), opts.kind ?? null);
  return { ...ch, cut, outfit: outfitOf(next, role, ch.fem, cut, opts.kind ?? null) };
}

/** The arms' and legs' elbows and knees bend toward these. */
const ELBOW: Record<Hand, V3> = { right: [-1, -0.7, -0.3], left: [1, -0.7, -0.3] };

export interface PlayerInput {
  role: Role;
  /** the player's lane's notes (a chord's notes start together) */
  notes: Note[];
  /** the song's beats (seconds, in order) */
  beats: number[];
  /** the song's intensity, 0 to 1 (the drummer's `feelOf`) */
  intensity?: (t: number) => number;
  /** the band's head-bang at t, 0 to 1 (the drummer's `bangAt`) */
  bang?: (t: number) => number;
  /** a still song's player who sings: the voice's notes, for the lean to their boom */
  voice?: Note[];
  /** the voice's own stem's level at t, dB (the map's envelope: `levelOf`), for how far the mouth opens */
  level?: (t: number) => number;
  /** seated: at a grand's bench, or on a stool */
  seat?: "bench" | "stool";
  /** the moments this player answers (momentsOf): its solos and licks (a guitarist or bassist steps forward), the
   *  singer's facing of a soloist (where the soloist stands, in the singer's frame), the jumps, the loud sections' ends
   *  (a guitar's neck up), and which way along x the stage's middle is */
  steps?: [number, number][]; faces?: { start: number; end: number; at: V3 }[]; jumps?: number[]; ends?: number[]; toCentre?: number;
  /** the singer's mic stand: how far before the singer it stands */
  stand?: number;
  /** the player's character (characterOf; PLAIN when not given) */
  character?: Character;
  /** the glances: when, and where to (radians in the player's frame, + toward their left) */
  glances?: { start: number; end: number; yaw: number }[];
  /** a fast or frantic song's band: a guitarist or bassist takes the power stance in its heaviest stretches */
  power?: boolean;
  /** the song's choruses and instrumentals (the singer's mic to the crowd, their wander), and where the bandmates
   *  stand (the singer's frame: the wander turns toward the one on its side) */
  choruses?: [number, number][]; instrumentals?: [number, number][]; mates?: [number, number][];
  /** where the kit stands (the singer's frame) and whether it is raised; when the guitarist and the bassist are in the
   *  middle (the wander keeps clear of it); a still song (the nod dampened while singing, no wander) */
  kit?: { x: number; z: number; raised: boolean }; busy?: [number, number][]; calm?: boolean;
  /** this player's solos (a bend in one leans the body back) */
  solos?: [number, number][];
  /** a mid, fast or frantic song's guitarist: the windmill */
  rock?: boolean;
  /** where each section after the first starts (a keyboard player's flourish) */
  changes?: number[];
  /** the DJ's builds and the drops after them */
  builds?: { start: number; end: number; drop: number | null }[];
  /** meeting in the middle: when (held at the meeting place from `start` to `end`, the walks either side), where to (in
   *  the player's frame) and facing which way */
  meets?: { start: number; end: number; to: [number, number]; yaw: number }[];
}
interface Ev { t: number; end: number; pitch: number[]; vel: number }
export interface Player { input: PlayerInput; ch: Character; flourishes: [number, number][]; winds: number[]; bends: [number, number][]; powers: [number, number][]; crowds: { a: number; z: number; side: number; line: [number, number] }[]; stays: { a: number; z: number; kind: "side" | "front" | "drum"; loud: boolean }[]; legs: Leg[]; evs: Ev[]; times: number[]; low: number; high: number; nods: number[]; phrases: [number, number][]; blocks: [number, number][]; moves: VoiceMove[]; arms: [number, number][][]; hands: { left: number[]; right: number[] }; /** a keyboard player's hands, per event: the hand's place as a pitch (NaN where it plays none), a synth's upper tier, how full the press */ keys: { place: Record<Hand, number[]>; upper: Record<Hand, boolean[]>; stroke: Record<Hand, number[]>; /** the hands' middle (x) through the song, smoothed, for the body to go with: `middleOf` */ middle: { t0: number; step: number; xs: Float32Array } | null }; dirs: number[]; frets: number[]; walks: [number, number][]; tilts: [number, number][]; raises: [number, number][]; /** the voice's notes as the mouth takes them (MOUTH), by their starts: how high in the voice's range, how long held; the latest end of a note and those before it; the song's sung level (dB, null without the stem's) */ mouths: { a: number; z: number; high: number; held: number }[]; mouthEnd: number[]; sungLevel: number | null }
export interface PlayerPose extends FigurePose {
  /** how far the mouth is open, 0 shut to 1 (MOUTH: the voice's notes) */
  mouth: number;
  /** a held guitar's frame: its body's centre, along its neck, its face's normal */
  guitar?: { at: V3; u: V3; f: V3 };
  /** how much the player's part plays here (0 to 1), how far into a sung phrase, the head-bang taken */
  playing: number; sing: number; bang: number;
  /** how far each finger is closed (thumb, index, middle, ring, little; 0 flat to 1 closed), where the part moves
   *  them (FINGERS); a hand without is as its role holds it (src/figure-detail.ts) */
  fingers?: Partial<Record<Hand, number[]>>;
  /** the singer's mic stand tipped toward the house (radians, about its foot) */
  micTilt?: number;
  /** the singer's mic: its back and its head, in its clip or in the hand (`held` 1) */
  mic?: { back: V3; tip: V3; held: number };
}

/** The notes as events: notes starting within 40 ms of each other are one, its pitches, the loudest velocity. */
function eventsOf(notes: readonly Note[]): Ev[] {
  const out: Ev[] = [];
  for (const n of [...notes].sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && n[0] - last.t < 0.04) { last.pitch.push(n[2]); last.end = Math.max(last.end, n[1]); last.vel = Math.max(last.vel, n[3]); }
    else out.push({ t: n[0], end: Math.max(n[1], n[0] + 0.05), pitch: [n[2]], vel: n[3] });
  }
  return out;
}
/** The index of the last of `xs` at or before t (-1 before the first). */
function before(xs: readonly number[], t: number): number {
  let lo = 0, hi = xs.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] <= t) lo = m + 1; else hi = m; }
  return lo - 1;
}
/** 1 inside a span, easing in over `ein` before it and out over `eout` after it. */
function within(spans: readonly [number, number][], t: number, ein: number, eout: number): number {
  let best = 0;
  for (const [a, z] of spans) {
    if (t >= a && t <= z) return 1;
    if (t < a && a - t < ein) best = Math.max(best, smooth(1 - (a - t) / ein));
    if (t > z && t - z < eout) best = Math.max(best, smooth(1 - (t - z) / eout));
  }
  return best;
}
const pct = (xs: number[], f: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.floor(f * s.length))] : 60; };
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** The glide between two places a move of `dist` metres apart, from the event at `t0` to the one at `t1`: 0 until the
 *  move starts (as late as it can at `speed`, between `least` and `most` seconds, and no sooner than `after` past t0),
 *  1 on t1. */
function glide(t: number, t0: number, t1: number, dist: number, o: { speed: number; least: number; most: number; after?: number }): number {
  const T = Math.min(Math.max(dist / o.speed, o.least), o.most, Math.max(1e-3, t1 - t0 - (o.after ?? 0)));
  return smooth(1 - (t1 - t) / T);
}

/** A jump's heights at t, off rest: the pelvis's and the feet's (the crouch, the flight, the landing). */
export function jumpAt(jumps: readonly number[] | undefined, t: number): { pelvis: number; feet: number } {
  for (const T of jumps ?? []) {
    const t0 = T - JUMP.before, off = T - JUMP.takeoff, down = off + JUMP.flight, end = down + JUMP.land;
    if (t < t0 || t > end) continue;
    if (t < off) return { pelvis: -JUMP.crouch * smooth((t - t0) / (off - t0)), feet: 0 };
    if (t < down) {
      const s = (t - off) / JUMP.flight, feet = 4 * JUMP.height * s * (1 - s);
      return { pelvis: feet - JUMP.crouch * (1 - smooth(s * 3)) - 0.03 * smooth((s - 0.7) / 0.3), feet };
    }
    const v = (t - down) / JUMP.land;
    return { pelvis: -0.03 * (1 - v) - 0.07 * Math.sin(Math.PI * v), feet: 0 };
  }
  return { pelvis: 0, feet: 0 };
}

/** A two-step walk `w` of the way (0 to 1): the body that far, the right foot over the first half, the left over the
 *  second; each foot lifts, swings over the middle of its step and sets down (it never slides on the deck). */
function walkFeet(w: number): { right: number; left: number; liftR: number; liftL: number } {
  const r = smooth(w * 2), l = smooth(w * 2 - 1), swing = (x: number) => smooth((x - 0.15) / 0.7);
  return { right: swing(r), left: swing(l), liftR: STEP.lift * Math.sin(Math.PI * r), liftL: STEP.lift * Math.sin(Math.PI * l) };
}

/** A walk from one stand to another (the pelvis's place and facing in the mark's frame, `yaw` + toward the player's
 *  left), `u` of its time (0 to 1): steps of about WALK.step, one foot then the other, each lifted as it swings and
 *  turned the way the body faces where it lands (a turn on the spot is two steps in place); the body going steadily
 *  along the way (setting off and stopping over WALK.ease of it), turning toward the way it goes over the first fifth
 *  and to `to`'s facing over the last, bobbing and swaying over the standing foot, leaning into the walk, the
 *  shoulders turning against the stepping leg. The feet's half stance `stance`. */
export interface Stand { x: number; z: number; yaw: number }
export interface Leg { t0: number; t1: number; from: Stand; to: Stand }
export interface Walked { x: number; z: number; yaw: number; y: number; lean: number; twist: number; swing: number; feet: Record<Hand, { x: number; z: number; yaw: number; lift: number }> }
const turnTo = (a: number, b: number, u: number) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * u; };
export function pathAt(from: Stand, to: Stand, u: number, stance: number): Walked {
  const dx = to.x - from.x, dz = to.z - from.z, dist = Math.hypot(dx, dz);
  const steps = Math.max(2, 2 * Math.round((dist / WALK.step + 1) / 2));
  const go = dist > 1e-6 ? Math.atan2(dx, dz) : to.yaw;
  const heading = (f: number) => dist <= 1e-6 ? turnTo(from.yaw, to.yaw, smooth(f)) : f < 0.2 ? turnTo(from.yaw, go, smooth(f / 0.2)) : f > 0.8 ? turnTo(go, to.yaw, smooth((f - 0.8) / 0.2)) : go;
  const print = (f: number, sx: number) => { const h = f <= 0 ? from.yaw : f >= 1 ? to.yaw : heading(f); return { x: from.x + dx * f + sx * stance * Math.cos(h), z: from.z + dz * f - sx * stance * Math.sin(h), yaw: h }; };
  // each foot's share of the way after step j: the right foot leads (the odd steps), the left the even, the last closes
  const shareAfter = (foot: Hand, j: number) => { const own = foot === "right" ? (j >= 1 ? 2 * Math.floor((j + 1) / 2) - 1 : 0) : 2 * Math.floor(j / 2); return Math.min(1, own / (steps - 1)); };
  const swing = (x: number) => smooth((x - 0.1) / 0.8);
  // the time eased in and out (the steps and the body together)
  const e = WALK.ease, vmax = 1 / (1 - e), uu = clamp01(u);
  const U = uu < e ? (vmax * uu * uu) / (2 * e) : uu > 1 - e ? 1 - (vmax * (1 - uu) ** 2) / (2 * e) : vmax * (uu - e / 2);
  const j = Math.min(steps, Math.floor(U * steps) + 1), local = U >= 1 ? 1 : U * steps - (j - 1);
  const feet = {} as Walked["feet"];
  let movingRight = false;
  for (const foot of ["right", "left"] as Hand[]) {
    const sx = foot === "right" ? -1 : 1, moving = (j % 2 === 1) === (foot === "right");
    const a = shareAfter(foot, j - 1), z = shareAfter(foot, j);
    const pa = print(a, sx), pz = print(z, sx), w = moving ? swing(local) : 0;
    const lifts = moving && (a !== z || Math.abs(turnTo(pa.yaw, pz.yaw, 1) - pa.yaw) > 1e-6);
    feet[foot] = { x: pa.x + (pz.x - pa.x) * w, z: pa.z + (pz.z - pa.z) * w, yaw: turnTo(pa.yaw, pz.yaw, w), lift: lifts ? WALK.lift * Math.sin(Math.PI * local) : 0 };
    if (moving && foot === "right") movingRight = true;
  }
  // the body along the way at a steady pace, between the feet as each lands (midway after each step)
  const f = clamp01((U - 0.5 / steps) / (1 - 1 / steps));
  const yaw = U <= 0 ? from.yaw : U >= 1 ? to.yaw : heading(f);
  // the gait: on the way only (in over the first step, out over the last); none on a turn on the spot
  const on = dist > 1e-6 ? smooth(U * steps) * smooth((1 - U) * steps) : 0, beat = Math.sin(Math.PI * local);
  const towards = movingRight ? 1 : -1;   // (over the standing foot: the left while the right swings)
  const c = Math.cos(yaw), s = Math.sin(yaw), sway = WALK.sway * beat * towards * on;
  return { x: from.x + dx * f + sway * c, z: from.z + dz * f - sway * s, yaw, y: -(WALK.bob * (1 - beat) + WALK.dip) * on, lean: WALK.lean * on, twist: -towards * WALK.twist * beat * on, swing: towards * beat * on, feet };
}

/** Where a route of walks puts a player at t: walking a leg, standing where the last one ended until the next sets
 *  off, or home (null). */
export function routeAt(legs: readonly Leg[], t: number, stance: number): Walked | null {
  for (let i = 0; i < legs.length; i++) {
    const g = legs[i];
    if (t >= g.t0 && t <= g.t1) return pathAt(g.from, g.to, (t - g.t0) / Math.max(1e-6, g.t1 - g.t0), stance);
    const next = legs[i + 1];
    const away = Math.abs(g.to.x) > 1e-6 || Math.abs(g.to.z) > 1e-6 || Math.abs(g.to.yaw) > 1e-6;
    if (t > g.t1 && (!next || t < next.t0) && away) return pathAt(g.to, g.to, 1, stance);
  }
  return null;
}

/** The DJ's hops from a drop: `count` beats from the beat at `drop`, landing on each (DROP): the pelvis's and the feet's
 *  heights off rest. */
export function hopAt(beats: readonly number[], drop: number, t: number, count = DROP.hops): { pelvis: number; feet: number } {
  const k0 = beats.findIndex((b) => b >= drop - 0.05);
  if (k0 < 0 || k0 + count >= beats.length) return { pelvis: 0, feet: 0 };
  const b0 = beats[k0], bz = beats[k0 + count];
  if (t < b0 - 0.25 || t > bz + 0.3) return { pelvis: 0, feet: 0 };
  if (t < b0) return { pelvis: -DROP.crouch * smooth((t - (b0 - 0.25)) / 0.25), feet: 0 };
  if (t >= bz) return { pelvis: -DROP.crouch * (1 - smooth((t - bz) / 0.3)), feet: 0 };
  const k = k0 + Math.max(0, beats.findIndex((b, i) => i > k0 && b > t) - 1 - k0);
  const u = (t - beats[k]) / Math.max(1e-3, beats[k + 1] - beats[k]);
  const feet = DROP.hop * Math.sin(Math.PI * clamp01((u - 0.15) / 0.7));
  return { pelvis: feet - DROP.crouch * (1 - Math.sin(Math.PI * u)), feet };
}

/** The windmill's strumming hand at t, on a circle about `centre` in the upright plane through it (the angle from
 *  straight down, + toward the house) that passes through the strings (`strings`, where the hand strums): its radius
 *  the strings' distance in that plane, the hand in to the strings' side near them; and how much of the hand it takes. */
function windAt(winds: readonly number[], t: number, centre: V3, strings: V3): { hand: V3; w: number } | null {
  const at0 = Math.atan2(strings[2] - centre[2], centre[1] - strings[1]);
  const r = Math.max(0.4, Math.min(WIND.r, Math.hypot(strings[1] - centre[1], strings[2] - centre[2])));
  for (const T of winds) {
    const t0 = T - WIND.lead, t2 = T + WIND.follow + WIND.back;
    if (t < t0 || t > t2) continue;
    let a: number;
    if (t <= T) { const u = (t - t0) / WIND.lead; a = at0 - 2 * Math.PI * Math.pow(u, 1.6); }
    else if (t <= T + WIND.follow) a = at0 - WIND.over * smooth((t - T) / WIND.follow);
    else a = at0 - WIND.over * (1 - smooth((t - T - WIND.follow) / WIND.back));
    const w = Math.min(smooth((t - t0) / 0.12), smooth((t2 - t) / 0.2));
    const near = Math.max(0, Math.cos(a - at0)) ** 2;
    return { hand: [centre[0] + (strings[0] - centre[0]) * near, centre[1] - r * Math.cos(a), centre[2] + r * Math.sin(a)], w };
  }
  return null;
}

/** The singer's mic to the crowd at t: how far the hand has gone to the clip (`reach`, 0 to 1), how far the mic is out
 *  toward the house (`out`, 0 to 1), whether it is in the hand, and which side of the house. */
function crowdAt(p: Player, t: number): { reach: number; out: number; held: boolean; side: number; from: number } {
  for (const c of p.crowds) {
    if (t < c.a || t > c.z) continue;
    const r1 = c.a + CROWD.reach, o1 = r1 + CROWD.carry, o2 = c.z - CROWD.reach - CROWD.carry, r2 = c.z - CROWD.reach;
    // (`from`: where the hands set off from, the moment's start for the way out and its end for the way back)
    const from = t < (c.a + c.z) / 2 ? c.a : c.z;
    if (t < r1) return { reach: smooth((t - c.a) / CROWD.reach), out: 0, held: false, side: c.side, from };
    if (t < o1) return { reach: 1, out: smooth((t - r1) / CROWD.carry), held: true, side: c.side, from };
    if (t < o2) return { reach: 1, out: 1, held: true, side: c.side, from };
    if (t < r2) return { reach: 1, out: 1 - smooth((t - o2) / CROWD.carry), held: true, side: c.side, from };
    return { reach: 1 - smooth((t - r2) / CROWD.reach), out: 0, held: false, side: c.side, from };
  }
  return { reach: 0, out: 0, held: false, side: 0, from: t };
}


/** A player from their part. */
export function playerOf(input: PlayerInput): Player {
  const evs = eventsOf(input.notes);
  const pitches = input.notes.map((n) => n[2]);
  const low = pct(pitches, 0.1), high = Math.max(pct(pitches, 0.9), low + 1);
  const voiceNotes = input.role === "vocals" ? input.notes : input.voice ?? [];
  const phrases: [number, number][] = [];
  for (const n of [...voiceNotes].sort((a, b) => a[0] - b[0])) {
    const last = phrases[phrases.length - 1];
    if (last && n[0] - last[1] < VOICE.gap) last[1] = Math.max(last[1], n[1]); else phrases.push([n[0], n[1]]);
  }
  // the mouth (MOUTH): each of the voice's notes with how high it is in the voice's own range and how long it is
  // held, and the song's sung level (the stem's at the middle of a note, the median)
  const sungPitches = voiceNotes.map((n) => n[2]), sungLow = pct(sungPitches, 0.1), sungHigh = Math.max(pct(sungPitches, 0.9), sungLow + 1);
  const mouths = [...voiceNotes].sort((a, b) => a[0] - b[0]).map((n) => ({ a: n[0], z: Math.max(n[1], n[0] + MOUTH.in), high: clamp01((n[2] - sungLow) / (sungHigh - sungLow)), held: clamp01((n[1] - n[0]) / MOUTH.long) }));
  let reach = -Infinity;
  const mouthEnd = mouths.map((m) => (reach = Math.max(reach, m.z)));
  const sungLevel = input.level && mouths.length ? pct(mouths.map((m) => input.level!((m.a + m.z) / 2)), 0.5) : null;
  // a keyboard player's hands: for each event, the mean key of the notes each hand plays (NaN where it plays none): the
  // notes under the split (60, or the widest gap in a chord that spans it) to the left hand
  const left: number[] = [], right: number[] = [];
  for (const e of evs) {
    const ps = [...e.pitch].sort((a, b) => a - b);
    let split = 60;
    if (ps[0] < 60 && ps[ps.length - 1] >= 60 && ps.length > 1) { let g = 0; for (let k = 1; k < ps.length; k++) if (ps[k] - ps[k - 1] > g) { g = ps[k] - ps[k - 1]; split = (ps[k] + ps[k - 1]) / 2; } }
    const lo = ps.filter((p) => p < split), hi = ps.filter((p) => p >= split);
    left.push(lo.length ? mean(lo) : NaN);
    right.push(hi.length ? mean(hi) : NaN);
  }
  // where each hand is for each of its notes (as a pitch: KEYS.gather, KEYS.fastest), on which of a synth's tiers
  // (KEYS.tier, KEYS.dwell), and how full each press is (KEYS.run)
  const keys: Player["keys"] = { place: { left: [], right: [] }, upper: { left: [], right: [] }, stroke: { left: [], right: [] }, middle: null };
  if (input.role === "keys" || input.role === "synth" || input.role === "piano") {
    const kb = input.role === "piano" ? KEYS.grand : KEYS.stand;
    const perSemi = (2 * kb.half) / (kb.high - kb.low), edge = KEYS.edge / perSemi;
    for (const [hand, marks] of [["left", left], ["right", right]] as const) {
      const mine = marks.map((m, i) => (Number.isFinite(m) ? i : -1)).filter((i) => i >= 0);
      const place = new Array<number>(marks.length).fill(NaN), upper = new Array<boolean>(marks.length).fill(false), stroke = new Array<number>(marks.length).fill(1);
      let lo = 0, last = NaN, lastT = -Infinity, up = false, changed = -Infinity;
      mine.forEach((i, n) => {
        const t = evs[i].t;
        while (evs[mine[lo]].t <= t - KEYS.gather) lo++;
        let sum = 0, weights = 0;
        for (let m = lo; m < mine.length && evs[mine[m]].t < t + KEYS.gather; m++) { const w = 1 - Math.abs(evs[mine[m]].t - t) / KEYS.gather; sum += w * marks[mine[m]]; weights += w; }
        const centre = Math.max(kb.low + edge, Math.min(kb.high - edge, sum / weights));
        const free = Math.max(0, t - lastT - 0.03), reach = (t - lastT < KEYS.run ? KEYS.drift * (t - lastT) : KEYS.fastest * free) / perSemi;
        const goal = Number.isFinite(last) && Math.abs(centre - last) <= (KEYS.span / 2) * clamp01(weights - 1) ? last : centre;
        const at = Number.isFinite(last) ? last + Math.max(-reach, Math.min(reach, goal - last)) : centre;
        if (input.role === "synth") {
          const margin = weights > 1 + 1e-9 ? KEYS.tier : 0;
          const want = up ? at >= KEYS.upper.from - margin : at >= KEYS.upper.from + margin;
          if (n === 0) up = at >= KEYS.upper.from;
          else if (want !== up && t - changed >= KEYS.dwell && free >= KEYS.cross / KEYS.fastest) { up = want; changed = t; }
        }
        place[i] = at; upper[i] = up; stroke[i] = clamp01((t - lastT) / KEYS.run);
        last = at; lastT = t;
      });
      keys.place[hand] = place; keys.upper[hand] = upper; keys.stroke[hand] = stroke;
    }
  }
  // a guitar's strokes: down (1), or down and up in turns where the notes come within GUITAR.alt (a bass's fingers always)
  const dirs: number[] = [];
  evs.forEach((e, i) => { dirs.push(i === 0 ? 1 : input.role === "bass" || e.t - evs[i - 1].t < GUITAR.alt ? -dirs[i - 1] : 1); });
  // the fretting hand's position for each event: kept while the note is within its span, else moved to the note
  const frets: number[] = [];
  let hand = NaN;
  for (const e of evs) {
    const q = FRET.from + (FRET.to - FRET.from) * clamp01((mean(e.pitch) - low) / (high - low));
    if (!Number.isFinite(hand) || Math.abs(q - hand) > FRET.span / 2) hand = q;
    frets.push(hand);
  }
  // the mic to the crowd: a sung line in a chorus after the first, the crowd's (out of the singer's blocks below)
  const crowds: Player["crowds"] = [];
  if (input.role === "vocals" && !input.seat) {
    const later = (input.choruses ?? []).slice(1);
    phrases.forEach(([a, z], i) => {
      const prev = phrases[i - 1], next = phrases[i + 1];
      if (z - a < CROWD.least || z - a > CROWD.most || !later.some(([s, e]) => a >= s && a <= e)) return;
      if ((prev && a - prev[1] < CROWD.before) || (next && next[0] - z < CROWD.after) || (input.intensity?.((a + z) / 2) ?? 0) < VOICE.loud) return;
      const c0 = a - CROWD.reach - CROWD.carry, c1 = z + CROWD.carry + CROWD.reach;
      if (crowds.length && c0 - crowds[crowds.length - 1].z < CROWD.apart) return;
      crowds.push({ a: c0, z: c1, side: crowds.length % 2 ? 1 : -1, line: [a, z] });
    });
  }
  const sung = phrases.filter(([a]) => !crowds.some((c) => c.line[0] === a));
  // the phrases' blocks, each block's move (the loud and long enough ones in turn: grip, up, out; the rest out), and
  // where in it an arm is out: its long notes, joined where close, each held VOICE.stay at the least
  const blocks: [number, number][] = [];
  for (const [a, z] of sung) { const last = blocks[blocks.length - 1]; if (last && a - last[1] < VOICE.block) last[1] = z; else blocks.push([a, z]); }
  let loudN = 0;
  const moves: VoiceMove[] = blocks.map(([a, z]) => (z - a >= VOICE.least && (input.intensity?.((a + z) / 2) ?? 0) >= VOICE.loud ? (["grip", "up", "out"] as VoiceMove[])[loudN++ % 3] : "out"));
  // the mic tipped on a loud block's final held note
  const tilts: [number, number][] = [];
  const tiltOf = blocks.map(([a, z]) => {
    const last = [...voiceNotes].filter((n) => n[0] >= a && n[0] <= z).sort((x, y) => x[0] - y[0]).pop();
    if (!last || last[1] - last[0] < TILT.least || (input.intensity?.((last[0] + last[1]) / 2) ?? 0) < VOICE.loud) return Infinity;
    // (not into the crowd's line: the hands go to the mic in its clip meanwhile)
    if (crowds.some((c) => last[1] + TILT.out > c.a - 0.1 && last[0] < c.z)) return Infinity;
    tilts.push([last[0], last[1]]);
    return last[0];
  });
  const longs = [...voiceNotes].filter((n) => n[1] - n[0] >= VOICE.long).sort((x, y) => x[0] - y[0]);
  const arms = blocks.map(([a, z], i) => {
    const spans: [number, number][] = [];
    for (const n of longs) {
      if (n[0] < a || n[0] > z) continue;
      const last = spans[spans.length - 1];
      if (last && n[0] - last[1] < VOICE.join) last[1] = Math.max(last[1], n[1]); else spans.push([n[0], n[1]]);
    }
    // held VOICE.stay at the least, down by the block's end, and down to the pole for a tipped stand's note
    const stop = Math.min(z, tiltOf[i]);
    return spans.filter(([s]) => s < stop).map(([s, e]) => [s, Math.min(Math.max(e, s + VOICE.stay), stop)] as [number, number]);
  });
  // the walks to a solo or a lick (joined where close, too short ones dropped)
  const walks: [number, number][] = [];
  for (const [a, z] of [...(input.steps ?? [])].sort((x, y) => x[0] - y[0])) { const last = walks[walks.length - 1]; if (last && a - last[1] < STEP.join) last[1] = Math.max(last[1], z); else walks.push([a, z]); }
  const walked = walks.filter(([a, z]) => z - a >= STEP.least);
  // the neck up: from the last chord in the NECK.look seconds before a loud section's end, to just past it
  const raises: [number, number][] = (input.ends ?? []).map((e) => { const k = before(evs.map((x) => x.t), e); const t0 = k >= 0 && e - evs[k].t <= NECK.look ? evs[k].t : e - 1; return [t0 + NECK.up, e + NECK.hold] as [number, number]; });
  const ch = input.character ?? PLAIN;
  // the power stance: the song's heaviest stretches, read every half second over the beats
  const powers: [number, number][] = [];
  if (input.power && (input.role === "guitar" || input.role === "bass") && !input.seat && input.intensity && input.beats.length > 1) {
    const t0 = input.beats[0], t1 = input.beats[input.beats.length - 1];
    let run: [number, number] | null = null;
    for (let t = t0; t <= t1; t += 0.5) {
      if (input.intensity(t) < POWER.level) continue;
      if (run && t - run[1] <= POWER.bridge) run[1] = t; else { if (run) powers.push(run); run = [t, t]; }
    }
    if (run) powers.push(run);
    for (let i = powers.length - 1; i >= 0; i--) if (powers[i][1] - powers[i][0] < POWER.least) powers.splice(i, 1);
  }
  // the flourishes: a keyboard player's right hand's last chord before a section change
  const flourishes: [number, number][] = [];
  if (input.role === "keys" || input.role === "synth" || input.role === "piano") {
    const mine = evs.map((e, i) => ({ e, i })).filter(({ i }) => Number.isFinite(right[i]));
    for (const c of input.changes ?? []) {
      const k = mine.filter(({ e }) => e.t <= c && c - e.t <= FLOURISH.near).pop();
      if (!k || k.e.pitch.filter((q) => q >= 60).length < FLOURISH.chord) continue;
      const next = mine.find(({ e }) => e.t > k.e.t);
      const free = (next ? next.e.t : Infinity) - k.e.t;
      if (free < FLOURISH.wait + FLOURISH.in + FLOURISH.rest || (flourishes.length && k.e.t - flourishes[flourishes.length - 1][0] < FLOURISH.apart)) continue;
      flourishes.push([k.e.t + FLOURISH.wait + FLOURISH.in, Math.min(k.e.t + FLOURISH.wait + FLOURISH.in + 0.25, k.e.t + free - FLOURISH.down - 0.05)]);
    }
  }
  // the windmills: a big chord the band stops on, a standing guitarist's
  const winds: number[] = [];
  if (input.role === "guitar" && !input.seat && input.rock) {
    evs.forEach((e, i) => {
      const next = evs[i + 1], prev = evs[i - 1];
      if (e.pitch.length < WIND.chord || e.end - e.t < WIND.ring || (next && next.t - e.t < WIND.ring + WIND.after)) return;
      if ((prev && e.t - prev.t < WIND.gap) || (input.intensity?.(e.t - 0.5) ?? 0) < WIND.loud) return;
      if ((winds.length && e.t - winds[winds.length - 1] < WIND.apart) || winds.length >= WIND.most) return;
      winds.push(e.t);
    });
  }
  // the bends: a held note at the top of the player's solo
  const bends: [number, number][] = [];
  if (input.role === "guitar" || input.role === "bass") {
    for (const [s0, s1] of input.solos ?? []) {
      const inSolo = evs.filter((e) => e.t >= s0 && e.t <= s1);
      if (inSolo.length < 4) continue;
      const top = pct(inSolo.map((e) => Math.max(...e.pitch)), BEND.top);
      const mine: [number, number][] = [];
      for (const e of inSolo) {
        if (Math.max(...e.pitch) < top || e.end - e.t < BEND.held) continue;
        const last = mine[mine.length - 1];
        if (last && e.t - last[1] < BEND.join) last[1] = Math.max(last[1], e.end); else mine.push([e.t, e.end]);
      }
      bends.push(...mine.sort((x, y) => (y[1] - y[0]) - (x[1] - x[0])).slice(0, BEND.most).sort((x, y) => x[0] - y[0]));
    }
  }
  // the wander: an instrumental with no voice and no solo in it, a tour of the stage's spots, home in good time
  const stays: Player["stays"] = [], legs: Leg[] = [];
  const home: Stand = { x: 0, z: 0, yaw: 0 };
  if (input.role === "vocals" && !input.seat && !input.calm) {
    const clampYaw = (y: number, most: number) => Math.max(-most, Math.min(most, y));
    const sideSpot = (sd: number): { kind: "side"; at: Stand } => {
      const x = sd * WANDER.side, z = WANDER.z, mate = (input.mates ?? []).filter((m) => Math.sign(m[0]) === sd).sort((m, n) => Math.abs(m[0]) - Math.abs(n[0]))[0];
      return { kind: "side", at: { x, z, yaw: clampYaw(mate ? Math.atan2(mate[0] - x, mate[1] - z) : sd * Math.PI / 2, WANDER.face) } };
    };
    const frontSpot = (sd: number): { kind: "front"; at: Stand } => ({ kind: "front", at: { x: sd * WANDER.front[0], z: WANDER.front[1], yaw: sd * 0.2 } });
    const kit = input.kit;
    const drumSpot = (sd: number): { kind: "drum"; at: Stand } | null => {
      if (!kit) return null;
      const x = kit.x + sd * WANDER.drum, z = kit.z + (kit.raised ? 2.15 : 1.5);
      return { kind: "drum", at: { x, z, yaw: clampYaw(Math.atan2(kit.x - x, kit.z - z), WANDER.drumFace) } };
    };
    const walkTime = (a: Stand, z: Stand) => Math.max(WANDER.walkLeast, Math.hypot(z.x - a.x, z.z - a.z) / WANDER.speed + WANDER.settle);
    const beatNear = (t: number) => { const k = before(input.beats, t); const g = k >= 0 && k + 1 < input.beats.length ? input.beats[k + 1] - input.beats[k] : 0.5; return Math.max(0.25, Math.min(1.2, g)); };
    let n = 0;
    for (const [s, e] of input.instrumentals ?? []) {
      if (e - s < WANDER.least) continue;
      if (phrases.some(([p0, p1]) => p1 > s - VOICE.out && p0 < e + VOICE.in)) continue;
      if ((input.faces ?? []).some((f) => f.end > s && f.start < e)) continue;
      const sd = n % 2 ? 1 : -1;
      const tour = [() => sideSpot(sd), () => frontSpot(sd), () => drumSpot(-sd), () => frontSpot(-sd), () => sideSpot(-sd)];
      const endBy = e - WANDER.home, mine: Leg[] = [], mineStays: Player["stays"] = [];
      let t = s + WANDER.lead, at = home;
      for (let k = 0; k < tour.length * 2; k++) {
        const spot = tour[k % tour.length]();
        if (!spot) continue;
        const go = walkTime(at, spot.at), stay = Math.max(WANDER.stayLeast, WANDER.beats * beatNear(t + go)), back = walkTime(spot.at, home);
        if (t + go + stay + back > endBy) break;
        if (spot.kind === "drum" && (input.busy ?? []).some(([a, z]) => a < t + go + stay + back && z > t)) continue;
        mine.push({ t0: t, t1: t + go, from: at, to: spot.at });
        mineStays.push({ a: t + go, z: t + go + stay, kind: spot.kind, loud: (input.intensity?.(t + go + stay / 2) ?? 0) >= WANDER.pump });
        t += go + stay; at = spot.at;
      }
      if (!mine.length) continue;
      mine.push({ t0: t, t1: t + walkTime(at, home), from: at, to: home });
      legs.push(...mine); stays.push(...mineStays); n++;
    }
  }
  // meeting in the middle: the walk there, the stand, the walk back (forward, both ways)
  for (const m of input.meets ?? []) {
    const there: Stand = { x: m.to[0], z: m.to[1], yaw: m.yaw };
    legs.push({ t0: m.start - MEET.walk, t1: m.start, from: home, to: there }, { t0: m.end, t1: m.end + MEET.walk, from: there, to: home });
  }
  legs.sort((x, y) => x.t0 - y.t0);
  const player: Player = { input, ch, flourishes, winds, bends, powers, crowds, stays, legs, evs, times: evs.map((e) => e.t), nods: nodsOf(input.beats, ch.backbeat ? 1 : 0), low, high, phrases, blocks, moves, arms, hands: { left, right }, keys, dirs, frets, walks: walked, tilts, raises, mouths, mouthEnd, sungLevel };
  if (input.role === "keys" || input.role === "synth" || input.role === "piano") keys.middle = middleOf(player);
  return player;
}

/** How much the part plays at t (0 to 1). */
export function playingAt(p: Player, t: number): number {
  if (p.input.role === "vocals") return within(p.blocks, t, GROOVE.fadeIn, GROOVE.fadeOut);
  const k = before(p.times, t), prev = p.evs[k], next = p.evs[k + 1];
  const since = prev ? t - Math.max(prev.t, prev.end) : Infinity, to = next ? next.t - t : Infinity;
  const out = since <= GROOVE.near ? 1 : Math.exp(-(since - GROOVE.near) / GROOVE.fadeOut);
  const inn = to <= GROOVE.fadeIn ? smooth(1 - to / GROOVE.fadeIn) : 0;
  return clamp01(Math.max(out, inn));
}

/** The beat at t: its index, how far through it (0 on the beat), its length; past either end of the grid, its edge
 *  beat's length carried on (a fixed phase there made the groove jump where the grid starts and ends). */
function beatAt(beats: readonly number[], t: number): { k: number; phase: number; period: number } {
  const n = beats.length;
  if (n < 2) return { k: 0, phase: 0.5, period: 0.5 };
  const k = before(beats, t);
  if (k >= 0 && k < n - 1) { const period = Math.max(1e-3, beats[k + 1] - beats[k]); return { k, phase: (t - beats[k]) / period, period }; }
  const [i, period] = k < 0 ? [0, Math.max(1e-3, beats[1] - beats[0])] : [n - 1, Math.max(1e-3, beats[n - 1] - beats[n - 2])];
  const x = (t - beats[i]) / period, whole = Math.floor(x);
  return { k: i + whole, phase: x - whole, period };
}

/** The beats nodded on: every beat, or every other one where the beats come closer than GROOVE.half (the median beat
 *  over GROOVE.window beats either side), kept so until that is GROOVE.whole and more; into every other beat only on
 *  an even beat, so the nods fall on the bar's first and third (`parity` 1: on the odd beats, the backbeat). */
export function nodsOf(beats: readonly number[], parity = 0): number[] {
  const n = beats.length;
  if (n < 2) return [...beats];
  const gaps = beats.slice(1).map((b, i) => b - beats[i]);
  const pace = (i: number) => { const w = gaps.slice(Math.max(0, i - GROOVE.window), i + GROOVE.window + 1).sort((a, b) => a - b); return w[w.length >> 1]; };
  const nods = [beats[0]];
  let halved = false;
  for (let i = 0; i < n - 1; ) {
    const p = pace(i);
    halved = halved ? p < GROOVE.whole : p < GROOVE.half && i % 2 === parity;
    i += halved && i + 2 < n ? 2 : 1;
    nods.push(beats[i]);
  }
  return nods;
}

/** The weight over one foot or the other at t (-1 to 1): held SHIFT.hold of the period on each, moved between. */
function weightAt(ch: Character, t: number): number {
  const x = (t / ch.shift + ch.phase) % 1, h = SHIFT.hold, m = 0.5 - h;
  if (x < h) return -1;
  if (x < 0.5) return -1 + 2 * smooth((x - h) / m);
  if (x < 0.5 + h) return 1;
  return 1 - 2 * smooth((x - 0.5 - h) / m);
}

/** How far through the nod at t (0 on a nodded beat); past either end, the edge nods' spacing carried on. */
function nodPhase(nods: readonly number[], t: number): number {
  const n = nods.length;
  if (n < 2) return 0.5;
  const k = before(nods, t);
  const [from, gap] = k >= 0 && k < n - 1 ? [nods[k], nods[k + 1] - nods[k]] : k < 0 ? [nods[0], nods[1] - nods[0]] : [nods[n - 1], nods[n - 1] - nods[n - 2]];
  const x = (t - from) / Math.max(1e-3, gap);
  return x - Math.floor(x);
}

/** A keyboard hand at t: its place for the note it last played and for the one it plays next (as pitches, NaN for none:
 *  the note's own key, or in a fast run the centre of the notes about it, `Player.keys`), on which of a synth's tiers
 *  each is, how far it has glided from the one to the other (its keys `keyX` apart), and how pressed it is: down over
 *  30 ms before an onset, held while sounding (easing up a little), up over 80 ms after; down throughout between the
 *  notes of a run, each pressing less the sooner it follows the last (KEYS.run). */
function keyHand(p: Player, hand: Hand, t: number, keyX: (pitch: number) => number, rest: number): { from: number; to: number; fromUp: boolean; toUp: boolean; w: number; press: number; restX: number } {
  const marks = p.hands[hand], place = p.keys.place[hand], upper = p.keys.upper[hand], stroke = p.keys.stroke[hand];
  const k = before(p.times, t);
  let a = k; while (a >= 0 && !Number.isFinite(marks[a])) a--;
  let b = k + 1; while (b < marks.length && !Number.isFinite(marks[b])) b++;
  const from = a >= 0 ? place[a] : NaN, to = b < marks.length ? place[b] : NaN;
  const fromUp = a >= 0 && upper[a], toUp = b < marks.length ? upper[b] : fromUp;
  let w = 0;
  if (Number.isFinite(to)) {
    const x0 = Number.isFinite(from) ? keyX(from) : rest, x1 = keyX(to);
    // (in a run, from place to place evenly through the time between: a glide there would stop and go on every note)
    w = a >= 0 && p.evs[b].t - p.evs[a].t < KEYS.run ? clamp01((t - p.evs[a].t) / (p.evs[b].t - p.evs[a].t))
      : glide(t, a >= 0 ? p.evs[a].t : -Infinity, p.evs[b].t, Math.abs(x1 - x0) + (fromUp !== toUp ? KEYS.cross : 0), { ...KEYS, after: 0.03 });
  }
  let press = 0;
  if (a >= 0) {
    const e = p.evs[a], full = stroke[a];
    press = t <= e.end ? 0.7 + 0.3 * full - 0.3 * full * clamp01((t - e.t) / 0.3) : Math.max(0, 0.7 * (1 - (t - e.end) / 0.08));
    if (b < marks.length && p.evs[b].t - e.t < KEYS.run) press = Math.max(press, 0.7);
  }
  if (b < marks.length) press = Math.max(press, (0.7 + 0.3 * stroke[b]) * clamp01(1 - (p.evs[b].t - t) / 0.03));
  // a hand with nothing to play for two seconds drifts back toward its rest
  let restX = NaN;
  if (a >= 0 && t - p.evs[a].end > 2 && !(b < marks.length && p.evs[b].t - t < 1)) restX = smooth((t - p.evs[a].end - 2) / 1.5);
  return { from, to, fromUp, toUp, w, press, restX: Number.isFinite(restX) ? restX * 1 : 0 };
}

/** A keyboard player's two hands on their keys at t (before a flourish), in the player's frame. */
function keyHandsAt(p: Player, t: number): Record<Hand, V3> {
  const role = p.input.role, kb = role === "piano" ? KEYS.grand : KEYS.stand;
  const keyX = (pitch: number) => Math.max(KEYS.edge - kb.half, Math.min(kb.half - KEYS.edge, kb.half - ((pitch - kb.low) / (kb.high - kb.low)) * 2 * kb.half));
  const keyAt = (pitch: number, press: number, up: boolean): V3 => up ? [keyX(pitch), KEYS.upper.y + KEYS.hover - KEYS.press * press, KEYS.upper.z - 0.04] : [keyX(pitch), kb.y + KEYS.hover - KEYS.press * press, kb.z - 0.04];
  const handAt = (h: ReturnType<typeof keyHand>, rest: number): V3 => {
    const restAt: V3 = [rest, kb.y + KEYS.hover, kb.z - 0.04];
    const a = Number.isFinite(h.from) ? keyAt(h.from, h.press, h.fromUp) : restAt, b = Number.isFinite(h.to) ? keyAt(h.to, h.press, h.toUp) : a;
    // on the way: lifted a little, more between the tiers
    const lift = (Number.isFinite(h.from) && Number.isFinite(h.to) && h.fromUp !== h.toUp ? KEYS.lift : KEYS.lift * 0.4 * clamp01(Math.abs(b[0] - a[0]) / 0.3)) * Math.sin(Math.PI * h.w);
    const at = add(lerp3(a, b, h.w), [0, lift, 0]);
    return lerp3(at, restAt, h.restX);
  };
  return { left: handAt(keyHand(p, "left", t, keyX, 0.18), 0.18), right: handAt(keyHand(p, "right", t, keyX, -0.18), -0.18) };
}

/** The middle of a keyboard player's hands (x) through the song, for the body to go with: as it is over KEYS.follow
 *  either side of each moment, the nearer weighing more; a sample every `step` seconds from before the first note to
 *  past the last (the hands at rest beyond either end). */
function middleOf(p: Player): Player["keys"]["middle"] {
  if (!p.evs.length) return null;
  const step = 0.02, t0 = p.evs[0].t - 1 - KEYS.follow, n = Math.ceil((p.evs[p.evs.length - 1].end + 4 + KEYS.follow - t0) / step) + 1;
  const raw = new Float32Array(n);
  for (let k = 0; k < n; k++) { const h = keyHandsAt(p, t0 + k * step); raw[k] = (h.left[0] + h.right[0]) / 2; }
  const half = Math.round(KEYS.follow / step), xs = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    let sum = 0, weights = 0;
    for (let j = -half; j <= half; j++) { const w = half + 1 - Math.abs(j); sum += w * raw[Math.max(0, Math.min(n - 1, k + j))]; weights += w; }
    xs[k] = sum / weights;
  }
  return { t0, step, xs };
}
function middleAt(m: NonNullable<Player["keys"]["middle"]>, t: number): number {
  const u = Math.max(0, Math.min(m.xs.length - 1, (t - m.t0) / m.step)), k = Math.max(0, Math.min(m.xs.length - 2, Math.floor(u)));
  return m.xs.length < 2 ? m.xs[0] ?? 0 : m.xs[k] + (m.xs[k + 1] - m.xs[k]) * (u - k);
}

/** A stem's level at t (dB) from the map's envelope: `db` every `hop` seconds, a gap in it silence. */
export function levelOf(db: readonly (number | null)[], hop: number): (t: number) => number {
  const at = (i: number) => db[Math.max(0, Math.min(db.length - 1, i))] ?? -120;
  return (t) => { const x = t / hop, i = Math.floor(x), f = x - i; return at(i) * (1 - f) + at(i + 1) * f; };
}

/** How far the mouth is open at t, 0 shut to 1 (MOUTH): the widest of the notes that sound, open or shut round t. */
export function mouthAt(p: Player, t: number): number {
  const ms = p.mouths;
  // the last note begun by t (its lead with it), then back through those that may still sound
  let lo = 0, hi = ms.length - 1, k = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (ms[mid].a - MOUTH.lead <= t) { k = mid; lo = mid + 1; } else hi = mid - 1; }
  if (k < 0) return 0;
  const level = p.sungLevel !== null && p.input.level ? p.input.level(t) - p.sungLevel : null;
  const loud = level === null ? null : clamp01((level + MOUTH.under) / (MOUTH.under + MOUTH.over));
  // (the stem silent under the note: shut)
  const heard = level === null ? 1 : smooth((Math.max(level, p.input.level!(t + MOUTH.ahead) - p.sungLevel!) + MOUTH.silent) / (MOUTH.silent - MOUTH.quiet));
  if (heard <= 0) return 0;
  // (how far open: the notes' own, shared out by how far in each is; how far of that: the furthest in of them, so
  // between two notes end to end the mouth dips whichever of them is the wider)
  let gate = 0, sum = 0, wide = 0;
  for (let i = k; i >= 0 && p.mouthEnd[i] - MOUTH.tail + MOUTH.out > t; i--) {
    const m = ms[i];
    const e = smooth(Math.min((t - (m.a - MOUTH.lead)) / MOUTH.in, (m.z - MOUTH.tail + MOUTH.out - t) / MOUTH.out));
    if (e <= 0) continue;
    const how = loud === null ? (MOUTH.high * m.high + MOUTH.held * m.held) / (MOUTH.high + MOUTH.held) : MOUTH.loud * loud + MOUTH.high * m.high + MOUTH.held * m.held;
    gate = Math.max(gate, e); sum += e; wide += e * (MOUTH.least + (1 - MOUTH.least) * clamp01(how));
  }
  return sum > 0 ? gate * heard * (wide / sum) : 0;
}

/** The player's pose at t. */
export function playerPose(p: Player, t: number): PlayerPose {
  const { role } = p.input;
  const ch = p.ch;
  const I = clamp01(p.input.intensity?.(t) ?? 0.5);
  const play = playingAt(p, t);
  const sing = role === "vocals" || p.input.voice ? within(p.blocks, t, VOICE.in, VOICE.out) : 0;
  const { k: beat, phase } = beatAt(p.input.beats, t);
  // the groove on the nodded beats (every other one on a fast stretch)
  const down = (1 + Math.cos(2 * Math.PI * nodPhase(p.nods, t - ch.lag))) / 2;
  const seated = p.input.seat;
  // a DJ moves with the song, not a part; a singer a little less than the band while singing, and with the song's
  // loudness between phrases
  const loud = clamp01((I - GROOVE.loud[0]) / (GROOVE.loud[1] - GROOVE.loud[0]));
  // (the singer wandering grooves with the band)
  const stay = role === "vocals" && p.stays.length ? Math.max(0, ...p.stays.map((w) => within([[w.a, w.z]], t, 0.6, 0.6))) : 0;
  const groove = role === "dj" ? 0.6 + 0.4 * I : role === "vocals" ? Math.max(0.8 * play, loud, stay) : play;
  const bounce = ch.bounce * (GROOVE.bounce[0] + (GROOVE.bounce[1] - GROOVE.bounce[0]) * I) * groove * down * (seated ? 0.3 : 1) * (role === "vocals" ? 1 + VOICE.bounce * loud * sing : 1);
  // (a still song: the nod dampened while singing)
  const nod = ch.nod * (GROOVE.nod[0] + (GROOVE.nod[1] - GROOVE.nod[0]) * I) * groove * down * (role === "dj" ? DJ.nod : 1) * (p.input.calm ? 1 - (1 - STILL.nod) * sing : 1);
  const sway = ch.sway * GROOVE.sway * Math.max(GROOVE.idle, groove) * Math.sin((2 * Math.PI * (beat + phase)) / ch.swayBeats);
  // in a rest, the weight from foot to foot (none seated, nor at the DJ's decks)
  const rest = seated || role === "dj" ? 0 : 1 - groove, weight = weightAt(ch, t) * rest;
  // the power stance: each foot a step further out, the hips lower
  const power = p.powers.length ? within(p.powers, t, POWER.in, POWER.out) * (1 - (p.input.meets ?? []).reduce((m, x) => Math.max(m, within([[x.start, x.end]], t, MEET.walk + POWER.out, MEET.walk + POWER.in)), 0)) : 0, powerFeet = walkFeet(power);
  // a glance: the head (and a guitar's or bass's upper body) toward a bandmate; never while singing
  let glance = 0, glanceYaw = 0;
  for (const g of p.input.glances ?? []) {
    const w = within([[g.start + GLANCE.in, g.end - GLANCE.out]], t, GLANCE.in, GLANCE.out);
    if (w > glance) { glance = w; glanceYaw = g.yaw; }
  }
  // (never while singing, nor while meeting the bassist or the guitarist in the middle: they face each other already)
  glance *= (1 - sing) * (1 - (p.input.meets ?? []).reduce((m, x) => Math.max(m, within([[x.start, x.end]], t, MEET.walk, MEET.walk)), 0));
  const strings = role === "guitar" || role === "bass";
  const headYaw = Math.max(-GLANCE.head, Math.min(GLANCE.head, glanceYaw)) * glance;
  const twist = strings && !seated ? Math.max(-GLANCE.twist, Math.min(GLANCE.twist, glanceYaw - headYaw / Math.max(glance, 1e-6))) * glance : 0;
  // the band's head-bang, a singer at the mic taking little of it
  const bang = (p.input.bang?.(t) ?? 0) * (role === "vocals" ? 1 - (1 - VOICE.bang) * sing : 1) * (seated ? 0.6 : 1);

  // the walks: a solo's step forward (a guitarist or bassist), the singer's step back from the mic to face a soloist
  let walk = 0, walkTo: V3 = [0, 0, 0], yaw = 0;
  if ((role === "guitar" || role === "bass") && !seated && p.walks.length) {
    walk = within(p.walks, t, STEP.walk, STEP.walk);
    walkTo = [(p.input.toCentre ?? 0) * STEP.side, 0, STEP.forward];
  }
  if (role === "vocals" && p.input.faces?.length) {
    for (const f of p.input.faces) {
      if (f.end - f.start < FACE.least) continue;
      const w = within([[f.start + FACE.turn, f.end - FACE.ret]], t, FACE.turn, FACE.ret);
      if (w <= walk) continue;
      walk = w; walkTo = [0, 0, -FACE.back];
      yaw = Math.max(-FACE.most, Math.min(FACE.most, Math.atan2(f.at[0], f.at[2] + FACE.back))) * w;
    }
  }
  let jump = seated || role === "drums" ? { pelvis: 0, feet: 0 } : jumpAt(p.input.jumps, t);
  // the DJ's hops on the beat from a drop
  if (role === "dj") for (const x of p.input.builds ?? []) if (x.drop !== null) { const h = hopAt(p.input.beats, x.drop, t); if (h.feet > jump.feet || h.pelvis < jump.pelvis) jump = h; }
  const feet = walkFeet(walk);
  const crowd = role === "vocals" ? crowdAt(p, t) : { reach: 0, out: 0, held: false, side: 0, from: t };
  // a route (meeting in the middle, the singer's wander): the walks and the stands; nothing else moves the feet meanwhile
  const meet = (p.input.meets ?? []).reduce((m, x) => Math.max(m, within([[x.start, x.end]], t, MEET.walk, MEET.walk)), 0);
  const path = p.legs.length && !seated ? routeAt(p.legs, t, (strings ? STAND.wide : STAND.foot) * ch.stance) : null;
  // the bend: the body back, the neck up, the head back
  const bend = p.bends.length ? within(p.bends, t, BEND.in, BEND.out) : 0;

  // what the role asks of the body: how far forward it leans, how far it shifts toward the hands
  let shift = 0, lean = 0.02;
  let keyHands: Record<Hand, V3> | null = null;
  if (role === "guitar" || role === "bass") lean = 0.03 + 0.03 * play;
  else if (role === "keys" || role === "synth" || role === "piano") {
    const plain = keyHandsAt(p, t);
    // the flourish: the right hand up off the keys along an arc, out and back, and down for its next note
    const fl = p.flourishes.length ? within(p.flourishes, t, FLOURISH.in, FLOURISH.down) : 0;
    const out = fl ? -FLOURISH.out * Math.sin(Math.PI * 0.5 * fl) : 0;
    keyHands = fl ? { left: plain.left, right: add(plain.right, [out, FLOURISH.up * fl, -FLOURISH.back * Math.sin(Math.PI * fl)]) } : plain;
    // the body goes with the hands' middle as it is over a while (KEYS.follow: a hand's every move is not the body's),
    // and with the flourish, a slow move of its own
    shift = 0.6 * ((p.keys.middle ? middleAt(p.keys.middle, t) : (plain.left[0] + plain.right[0]) / 2) + out / 2);
    lean = (role === "piano" ? 0.12 : 0.11) + 0.04 * sing;
  } else if (role === "vocals") {
    const bi = p.blocks.findIndex(([a, z]) => t >= a - VOICE.in && t <= z + VOICE.out);
    lean = 0.02 + VOICE.lean * sing + (bi >= 0 && p.moves[bi] === "grip" ? VOICE.gripLean * sing : 0);
  }
  else if (role === "dj") lean = 0.06;
  lean += ch.lean + CROWD.lean * crowd.out - BEND.lean * bend + (path ? path.lean : 0);

  // the torso
  const pelvis0: V3 = seated ? [0, seated === "bench" ? STAND.bench : STAND.stool, -0.04] : [0, STAND.pelvis, 0];
  // the mic tipped toward the house on a held final note: the singer leans after it
  const tilt = role === "vocals" ? TILT.angle * within(p.tilts, t, TILT.in, TILT.out) : 0;
  const stand = p.input.stand ?? 0.4;
  const tipped = (q: V3): V3 => { const y = q[1], z = q[2] - stand; return [q[0], y * Math.cos(tilt) - z * Math.sin(tilt), stand + z * Math.cos(tilt) + y * Math.sin(tilt)]; };
  if (tilt) lean += (tipped(VOICE.head)[2] - VOICE.head[2]) * 0.9;
  const pelvis: V3 = [pelvis0[0] + shift + sway + walkTo[0] * walk + SHIFT.x * weight * (path ? 0 : 1) + (path ? path.x : 0), pelvis0[1] + (path ? path.y : 0) - bounce + jump.pelvis - STEP.dip * Math.sin(Math.PI * walk) - POWER.drop * smooth(power) - STEP.dip * 0.5 * Math.sin(Math.PI * power), pelvis0[2] + lean * 0.3 + walkTo[2] * walk + (path ? path.z : 0)];
  const spine = mul(norm([sway * 0.8 + shift * 0.15, 1, lean + 0.04]), STAND.spine);
  const neck = add(add(pelvis, spine), [0, -bang * 0.03, bang * 0.05]);
  const tip = 0.18 + nod * 4 + ch.look + (role === "vocals" ? 0.1 * sing : 0) - BEND.look * bend;
  const headDir = norm([0, 1, tip]);
  // the head's offset from the neck, turned by a glance about the upright
  const off0 = add(mul(headDir, STAND.neck), [0, -nod * 0.4 - bang * HEADBANG.drop, nod + bang * HEADBANG.reach]);
  const cy = Math.cos(headYaw), sy = Math.sin(headYaw);
  const head = add(neck, [off0[0] * cy + off0[2] * sy, off0[1], -off0[0] * sy + off0[2] * cy]);
  const face = norm([sy, -0.35 * tip - bang * 0.6, cy]);
  const shoulderOf = (h: Hand): V3 => add(neck, [h === "right" ? -STAND.shoulder : STAND.shoulder, -STAND.shoulderDrop, -0.02]);

  // the hands, and where each elbow is drawn
  let hands: Record<Hand, V3>;
  let mic: PlayerPose["mic"];
  const poles: Record<Hand, V3> = { ...ELBOW };
  let guitar: PlayerPose["guitar"];
  if (role === "guitar" || role === "bass") {
    const held = seated ? GUITAR.seated : GUITAR;
    const u0 = norm(held.neck), f0: V3 = [0, 0, 1];
    const f = norm(sub(f0, mul(u0, dot(f0, u0)))), v0 = cross(f, u0);
    // the neck swung up at a loud section's end
    const raise = Math.max(NECK.angle * within(p.raises, t, NECK.up, NECK.down), BEND.neck * bend);
    const u = add(mul(u0, Math.cos(raise)), mul(v0, Math.sin(raise))), v = sub(mul(v0, Math.cos(raise)), mul(u0, Math.sin(raise)));
    const body = add(pelvis, held.body);
    guitar = { at: body, u, f };
    const bass = role === "bass", scale = GUITAR.scale[bass ? "bass" : "guitar"];
    // the stroke: through each onset, crossing the strings; down, or in turns where the notes come fast, and smaller then
    const k = before(p.times, t), e = p.evs[k], n = p.evs[k + 1];
    const dirOf = (i: number): number => p.dirs[i] ?? 1;
    const gapAt = (i: number) => Math.min(i > 0 ? p.evs[i].t - p.evs[i - 1].t : Infinity, i + 1 < p.evs.length ? p.evs[i + 1].t - p.evs[i].t : Infinity);
    const near = e ?? n;
    const ampOf = (i: number, vel: number) => (bass ? GUITAR.pluck : GUITAR.strum) * (0.6 + 0.4 * Math.min(1, vel)) * (GUITAR.small + (1 - GUITAR.small) * clamp01(gapAt(i) / GUITAR.fast));
    const amp = near ? ampOf(e ? k : k + 1, near.vel) : (bass ? GUITAR.pluck : GUITAR.strum);
    let s = amp, off = 0.0;
    const half = (i: number) => Math.min(GUITAR.swing, 0.35 * gapAt(i));
    if (e && t - e.t < half(k)) { const d = dirOf(k), w = (t - e.t) / half(k); s = d * amp * -w; }
    else if (n && n.t - t < half(k + 1)) { const d = dirOf(k + 1), w = (n.t - t) / half(k + 1); s = d * ampOf(k + 1, n.vel) * w; }
    else if (e && n) {
      // between strokes: from where the last ended to where the next starts, lifted off the strings on the way
      const d0 = dirOf(k), d1 = dirOf(k + 1), a0 = e.t + half(k), a1 = n.t - half(k + 1), w = smooth((t - a0) / Math.max(1e-3, a1 - a0));
      const amp1 = ampOf(k + 1, n.vel);
      s = -d0 * amp + (d1 * amp1 + d0 * amp) * w; off = d0 === d1 ? 0.025 * Math.sin(Math.PI * w) : 0;
    } else if (e) s = -dirOf(k) * amp;
    if (!e && !n) s = 0;
    // (the strumming hand and its elbow keep to the guitar's resting frame: a raised neck swings the neck, not the arm)
    const strumAt = add(add(add(body, mul(u0, bass ? GUITAR.pick.bassAlong : GUITAR.pick.along)), mul(f, GUITAR.pick.out + off)), mul(v0, seated ? GUITAR.seated.up : GUITAR.pick.up));
    let right = add(strumAt, mul(v0, s * play + amp * 0.3 * (1 - play)));
    // the windmill: the arm round a circle from the shoulder, through the strings on the chord
    const sh = shoulderOf("right"), centre: V3 = [sh[0] - WIND.out, sh[1], sh[2]];
    const wind = p.winds.length ? windAt(p.winds, t, centre, strumAt) : null;
    if (wind) right = lerp3(right, wind.hand, wind.w);
    // the fretting hand: its position on the neck (the nut 0, the joint 1), moving to the next at a hand's speed
    let q = e ? p.frets[k] : n ? p.frets[k + 1] : 0.5;
    if (e && n && p.frets[k + 1] !== q) q = q + (p.frets[k + 1] - q) * glide(t, e.t, n.t, Math.abs(p.frets[k + 1] - q) * scale, FRET);
    const neckAt = add(body, mul(u, GUITAR.joint + scale * (1 - q)));
    // round the neck from under it: the palm below, the fingers over the fretboard
    const left = add(add(neckAt, mul(v, -0.045)), mul(f, 0.005));
    hands = { right, left };
    // the strumming elbow toward a point off the body's upper edge, behind its face
    const lower = add(body, mul(u0, GUITAR.bout.at));
    const pull = seated ? GUITAR.seated.elbow : GUITAR.elbow;
    poles.right = sub(add(add(add(lower, mul(v0, pull[0])), mul(u0, pull[1])), mul(f, pull[2])), shoulderOf("right"));
    // (round the windmill the elbow out to the side)
    if (wind) poles.right = lerp3(poles.right, [-1, 0, 0], wind.w);
  } else if (keyHands) {
    hands = keyHands;
  } else if (role === "vocals") {
    // the left hand on the mic while singing; the right by the phrase's move: on the mic too, up in the air or out
    // toward the house on a long note
    // (the arm on its own clock, not the walk to the mic's: the two together had the hand at 4 m/s)
    const body: V3 = [walkTo[0] * walk + (path ? path.x : 0), 0, walkTo[2] * walk + (path ? path.z : 0)];
    const handsAt = (tt: number): Record<Hand, V3> => {
      const sg = within(p.blocks, tt, VOICE.in, VOICE.out), tl = TILT.angle * within(p.tilts, tt, TILT.in, TILT.out);
      const bi = p.blocks.findIndex(([a, z]) => tt >= a - Math.max(VOICE.in, VOICE.armIn) && tt <= z + Math.max(VOICE.out, VOICE.armOut)), move = bi >= 0 ? p.moves[bi] : "out";
      const arm = bi >= 0 ? within(p.arms[bi], tt, VOICE.armIn, VOICE.armOut) : 0;
      // (the hands at rest and an arm up or out go with the body as it walks; the mic's places stay on the stand)
      // (walking, the arms swing against the steps)
      const sw = path ? WANDER.swing * path.swing : 0;
      const restL = add([0.25, 0.86, 0.04 + sw], body), restR = add([-0.25, 0.86, 0.04 - sw], body);
      const right = move === "grip" ? lerp3(restR, VOICE.grip, sg) : lerp3(restR, add(move === "up" ? VOICE.up : VOICE.reach, body), arm);
      const out = { left: lerp3(restL, VOICE.hold, sg), right };
      // tipping the stand: the left hand at the mic, the right on the pole below it
      if (!tl) return out;
      const k = tl / TILT.angle, tip = (q: V3): V3 => { const y = q[1], z = q[2] - stand; return [q[0], y * Math.cos(tl) - z * Math.sin(tl), stand + z * Math.cos(tl) + y * Math.sin(tl)]; };
      return { left: lerp3(out.left, tip(VOICE.hold), k), right: lerp3(out.right, tip([-0.03, 1.12, stand]), k) };
    };
    hands = handsAt(t);
    // the wander's stays at the front and by the drummer: a fist pumping on the beat where the song is loud, else the
    // arms open to the house; decided once for the stay, in and out over WANDER.ease
    for (const w of p.stays) {
      if (w.kind === "side" || t < w.a - WANDER.ease || t > w.z + WANDER.ease) continue;
      const g = within([[w.a + WANDER.ease, w.z - WANDER.ease]], t, WANDER.ease, WANDER.ease), beatDip = (1 + Math.cos(2 * Math.PI * phase)) / 2;
      if (w.loud) hands = { ...hands, right: lerp3(hands.right, add(add(WANDER.fist, body), [0, -DJ.beat * beatDip, 0]), g) };
      else { const o = WANDER.open; hands = { left: lerp3(hands.left, add([o[0], o[1] - 0.02 * beatDip, o[2]], body), g), right: lerp3(hands.right, add([-o[0], o[1] - 0.02 * beatDip, o[2]], body), g) }; }
    }
    // the mic to the crowd: the hand to the clip, the mic out toward the house and back, the free arm up; from where
    // the hands were as it began, back to where they are as it ends (the singer letting go of the stand or coming back
    // to it meanwhile had the hand at 2.7 m/s)
    const clip = micParts([VOICE.head[0], VOICE.head[1], VOICE.head[2] - stand], "mic"), back: V3 = [clip.end[0], clip.end[1], clip.end[2] + stand];
    if (crowd.reach > 0) {
      const base = handsAt(crowd.from);
      hands = { left: lerp3(lerp3(hands.left, base.left, crowd.reach), CROWD.free, crowd.out), right: lerp3(lerp3(base.right, back, crowd.reach), CROWD.out, crowd.out) };
    }
    const clipDir = norm(sub(VOICE.head, back)), len0 = Math.hypot(...sub(VOICE.head, back));
    if (crowd.held) {
      const d = norm(lerp3(clipDir, norm(CROWD.dir), crowd.out));
      mic = { back: hands.right, tip: add(hands.right, mul(d, len0)), held: 1 };
    } else mic = { back: tipped(back), tip: tipped(VOICE.head), held: 0 };
  } else if (role === "dj") {
    const pos = beat + phase;
    // the hands on the decks and the mixer, trading places every DJ.swap beats in a glide over DJ.move beats
    const seg = Math.floor(pos / DJ.swap), local = pos - seg * DJ.swap;
    const w = smooth((local - (DJ.swap - DJ.move)) / DJ.move);
    const jog = 0.012 * Math.sin((2 * Math.PI * pos) / 2);
    const place = (side: number, h: Hand): V3 => h === "right" ? (side ? [-DJ.mixer, DJ.y, DJ.z] : [-DJ.deck + jog, DJ.y, DJ.z]) : (side ? [DJ.deck - jog, DJ.y, DJ.z] : [DJ.mixer, DJ.y, DJ.z]);
    const at = (h: Hand): V3 => add(lerp3(place(seg % 2, h), place((seg + 1) % 2, h), w), [0, DJ.lift * Math.sin(Math.PI * w), 0]);
    // a fist raised for DJ.raise beats of every DJ.every where the song is loud, pumping on each beat
    const win = Math.floor(pos / DJ.every), inWin = pos - win * DJ.every;
    const winLoud = (p.input.intensity?.(p.input.beats[Math.min(p.input.beats.length - 1, win * DJ.every)] ?? t) ?? I) >= DJ.pump;
    const pump = -DJ.beat * (1 + Math.cos(2 * Math.PI * phase)) / 2;
    const fist = add(DJ.up, [0, pump, 0]), fistL: V3 = [-DJ.up[0], DJ.up[1] + pump, DJ.up[2]];
    // the build: the right hand on the filter knob, turning it, the left rising; the drop: both up, pumping
    const bd = (p.input.builds ?? []).find((x) => t >= x.start - 1 && t <= (x.drop ?? x.end) + (x.drop === null ? 1 : DROP.hold * 0.5 + DROP.down + 0.5));
    const raise = bd ? 0 : winLoud ? smooth(inWin) * smooth(DJ.raise - inWin) : 0;
    hands = { left: at("left"), right: lerp3(at("right"), fist, raise) };
    if (bd) {
      const knob = add(DROP.knob, [DROP.turn * 0.5 * Math.cos(2 * Math.PI * phase), 0, DROP.turn * 0.5 * Math.sin(2 * Math.PI * phase)]);
      const onKnob = within([[bd.start, bd.drop ?? bd.end]], t, 0.8, bd.drop === null ? 0.8 : DROP.lead);
      const rising = smooth((t - (bd.end - (bd.end - bd.start) * DROP.rise)) / ((bd.end - bd.start) * DROP.rise));
      const dropW = bd.drop === null ? 0 : within([[bd.drop, bd.drop + DROP.hold * 0.5]], t, DROP.lead, DROP.down);
      const leftUp = Math.max(t <= (bd.drop ?? bd.end) ? rising * onKnob : 0, dropW);
      hands = { left: lerp3(hands.left, fistL, leftUp), right: lerp3(lerp3(hands.right, knob, onKnob), fist, dropW) };
    }
  } else {
    hands = { left: [0.25, 0.86, 0.04], right: [-0.25, 0.86, 0.04] };
  }

  const arm = {} as PlayerPose["arm"];
  for (const h of ["right", "left"] as Hand[]) {
    const sh = shoulderOf(h);
    const r = reach(sh, hands[h], BODY.upper, BODY.fore, poles[h]);
    arm[h] = { shoulder: sh, elbow: r.mid, hand: r.end };
  }
  // the legs: standing, the feet planted and the knees taking the bounce; seated, the thighs forward to the feet
  const leg = {} as PlayerPose["leg"];
  const stance = (role === "guitar" || role === "bass" ? STAND.wide : STAND.foot) * ch.stance;
  for (const h of ["right", "left"] as Hand[]) {
    const sx = h === "right" ? -1 : 1;
    // (the free hip a little lower: the weight is on the other foot)
    const hip: V3 = add(pelvis, [sx * STAND.hip, -0.02 - SHIFT.hip * Math.max(0, -sx * weight), 0]);
    const stepped = h === "right" ? feet.right : feet.left, lift = Math.max(h === "right" ? feet.liftR : feet.liftL, h === "right" ? powerFeet.liftR : powerFeet.liftL);
    const out = POWER.wide * ch.energy * (h === "right" ? powerFeet.right : powerFeet.left);
    const ankle: V3 = seated ? [sx * 0.15, STAND.ankle, seated === "bench" ? 0.42 : 0.28] : [sx * (stance + out) + walkTo[0] * stepped, STAND.ankle + jump.feet + lift, walkTo[2] * stepped];
    const r = reach(hip, ankle, BODY.thigh, BODY.shin, seated ? [0, 1, 1] : [sx * 0.15, 0, 1]);
    leg[h] = { hip, knee: r.mid, ankle: r.end, toe: add(r.end, [sx * 0.01, -0.05, 0.14]) };
  }
  // a route: the legs from the walk's footprints, the hips turned with the body, the heel up as a foot swings
  if (path) {
    const c = Math.cos(path.yaw), s = Math.sin(path.yaw), rot = (v: V3): V3 => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
    for (const h of ["right", "left"] as Hand[]) {
      const sx = h === "right" ? -1 : 1, f = path.feet[h], fc = Math.cos(f.yaw), fs = Math.sin(f.yaw);
      const hip = add(pelvis, rot([sx * STAND.hip, -0.02, 0]));
      const ankle: V3 = [f.x, STAND.ankle + jump.feet + f.lift, f.z];
      const r = reach(hip, ankle, BODY.thigh, BODY.shin, [sx * 0.15 * fc + fs, 0, -sx * 0.15 * fs + fc]);
      const toe: V3 = [sx * 0.01 * fc + 0.14 * fs, -0.05 - 0.5 * f.lift, -sx * 0.01 * fs + 0.14 * fc];
      leg[h] = { hip, knee: r.mid, ankle: r.end, toe: add(r.end, toe) };
    }
  }
  const fingers = fingersAt(p, t, arm, neck);
  let pose: PlayerPose = { pelvis, neck, head, face, arm, leg, guitar, playing: play, sing, mouth: mouthAt(p, t), bang, ...(fingers ? { fingers } : {}), ...(role === "vocals" ? { micTilt: tilt, mic } : {}) };
  // a glance's twist, the wander's and the crowd's turn: the upper body (and what it holds) about the pelvis's upright,
  // the legs where they stand
  const upper = twist * (1 - meet) + crowd.side * CROWD.yaw * crowd.out + (path ? path.yaw + path.twist : 0);
  if (upper) pose = turned(pose, upper, false);
  // the singer turned toward a soloist: the whole body about the pelvis's upright
  return yaw ? turned(pose, yaw) : pose;
}

/** The fingers as a part is played (the owner, 2026-11-20: "lets do the fingers"): each 0 flat to 1 closed.
 *   a fretting hand   its fingers over the strings (`over`), the ones on the notes down (`down`): a note's finger is
 *                     where its fret lies in the hand's span, the first finger toward the nut; down `on` seconds
 *                     before the note, up `off` after it ends
 *   a bass's right    the first two fingers pluck in turn (`pull`), the others curled
 *   a guitar's right  closed on the pick
 *   keys              the fingers over the keys, a note's finger down while it sounds: `step` semitones a finger from
 *                     the hand's place, the thumb toward the body's middle
 *   a DJ              flat on the decks, a fist as the hand goes up over the shoulders
 *  The other players' hands are as they hold what they hold. */
export const FINGERS = {
  rest: 0.42,
  fret: { over: 0.4, down: 0.7, thumb: 0.3, on: 0.05, off: 0.1, idle: 1.5 },
  pick: 0.72,
  pluck: { rest: 0.5, pull: 0.9, curled: 0.74, thumb: 0.35, on: 0.04, off: 0.12 },
  key: { over: 0.18, down: 0.46, thumb: 0.12, thumbDown: 0.34, on: 0.035, off: 0.1, step: 2 },
  flat: 0.3, fist: 0.92, raise: 0.25,
};
function fingersAt(p: Player, t: number, arm: PlayerPose["arm"], neck: V3): PlayerPose["fingers"] {
  const role = p.input.role, F = FINGERS, k = before(p.times, t);
  /** how far down a finger is for a note from a to z: there by the note, held through it, up after */
  const press = (a: number, z: number, on: number, off: number) => smooth((t - a + on) / on) * (1 - smooth((t - z) / off));
  if (role === "guitar" || role === "bass") {
    const left = [F.fret.thumb, F.fret.over, F.fret.over, F.fret.over, F.fret.over];
    let near = Infinity;
    for (const i of [k, k + 1]) {
      const e = p.evs[i];
      if (!e) continue;
      near = Math.min(near, Math.abs(t - e.t), t > e.t && t < e.end ? 0 : Math.abs(t - e.end));
      const w = press(e.t, Math.min(e.end, p.evs[i + 1]?.t ?? Infinity), F.fret.on, F.fret.off);
      if (w <= 0) continue;
      for (const pitch of e.pitch) {
        const q = FRET.from + (FRET.to - FRET.from) * clamp01((pitch - p.low) / (p.high - p.low));
        const f = 1 + Math.max(0, Math.min(3, Math.round(1.5 + (1.5 * (q - p.frets[i])) / (FRET.span / 2))));
        left[f] = Math.max(left[f], F.fret.over + (F.fret.down - F.fret.over) * w);
      }
    }
    // (a hand with nothing to play for a while lets its fingers rest)
    const idle = smooth((near - F.fret.idle) / 0.5);
    for (let f = 1; f < 5; f++) left[f] += (F.rest - left[f]) * idle;
    if (role === "guitar") return { left, right: [0.55, F.pick, F.pick, F.pick, F.pick] };
    const right = [F.pluck.thumb, F.pluck.rest, F.pluck.rest, F.pluck.curled, F.pluck.curled];
    for (const i of [k, k + 1]) {
      const e = p.evs[i];
      if (!e) continue;
      const w = smooth((t - e.t + F.pluck.on) / F.pluck.on) * (1 - smooth((t - e.t) / F.pluck.off)), f = i % 2 === 0 ? 1 : 2;
      right[f] = Math.max(right[f], F.pluck.rest + (F.pluck.pull - F.pluck.rest) * w);
    }
    return { left, right };
  }
  if (role === "keys" || role === "piano" || role === "synth") {
    const out: Record<Hand, number[]> = { left: [], right: [] };
    for (const h of ["left", "right"] as Hand[]) {
      const cur = [F.key.thumb, F.key.over, F.key.over, F.key.over, F.key.over], marks = p.hands[h], place = p.keys.place[h];
      // this hand's notes still sounding (a few events back: the other hand's lie between, and a rolled chord's
      // overlap) and its next
      const mine: number[] = [];
      for (let i = k; i >= 0 && i > k - 16; i--) if (Number.isFinite(marks[i]) && p.evs[i].end + F.key.off > t) mine.push(i);
      for (let i = k + 1; i < p.evs.length && i < k + 12; i++) if (Number.isFinite(marks[i])) { mine.push(i); break; }
      for (const i of mine) {
        const e = p.evs[i];
        const w = press(e.t, e.end, F.key.on, F.key.off);
        if (w <= 0) continue;
        // the hand's own notes of the event: the side of its middle the hand's mark is on
        const mid = Number.isFinite(p.hands.left[i]) && Number.isFinite(p.hands.right[i]) ? (p.hands.left[i] + p.hands.right[i]) / 2 : h === "left" ? Infinity : -Infinity;
        for (const pitch of e.pitch) {
          if (h === "left" ? pitch >= mid : pitch < mid) continue;
          const d = (pitch - place[i]) / F.key.step, f = Math.max(0, Math.min(4, Math.round(h === "right" ? d : -d) + 2));
          const [up, down] = f === 0 ? [F.key.thumb, F.key.thumbDown] : [F.key.over, F.key.down];
          cur[f] = Math.max(cur[f], up + (down - up) * w);
        }
      }
      out[h] = cur;
    }
    return out;
  }
  if (role === "dj") {
    // flat on the decks; a fist as the hand goes up over the shoulders
    const of = (h: Hand) => { const up = smooth((arm[h].hand[1] - (neck[1] - 0.05)) / F.raise), c = F.flat + (F.fist - F.flat) * up; return [c * 0.8, c, c, c, c]; };
    return { left: of("left"), right: of("right") };
  }
  return undefined;
}

/** A pose turned `yaw` radians about the upright through its pelvis (+ toward the player's left, as a mark's yaw); with
 *  `legs` false, the upper body alone (and the instrument it holds), the legs where they stand. */
function turned(q: PlayerPose, yaw: number, legs = true): PlayerPose {
  const c = Math.cos(yaw), s = Math.sin(yaw), cx = q.pelvis[0], cz = q.pelvis[2];
  const r = (x: V3): V3 => { const dx = x[0] - cx, dz = x[2] - cz; return [cx + dx * c + dz * s, x[1], cz - dx * s + dz * c]; };
  const d = (x: V3): V3 => [x[0] * c + x[2] * s, x[1], -x[0] * s + x[2] * c];
  const arm = {} as PlayerPose["arm"], leg = {} as PlayerPose["leg"];
  for (const h of ["right", "left"] as Hand[]) {
    const a = q.arm[h], l = q.leg[h];
    arm[h] = { shoulder: r(a.shoulder), elbow: r(a.elbow), hand: r(a.hand) };
    leg[h] = legs ? { hip: r(l.hip), knee: r(l.knee), ankle: r(l.ankle), toe: r(l.toe) } : l;
  }
  // (a mic in its clip stays on the stand; one in the hand goes with it)
  const mic = q.mic && q.mic.held ? { back: r(q.mic.back), tip: r(q.mic.tip), held: q.mic.held } : q.mic;
  return { ...q, pelvis: q.pelvis, neck: r(q.neck), head: r(q.head), ...(q.face ? { face: d(q.face) } : {}), arm, leg, ...(q.guitar ? { guitar: { at: r(q.guitar.at), u: d(q.guitar.u), f: d(q.guitar.f) } } : {}), ...(mic ? { mic } : {}) };
}

/** The singer's mic's tip with the stand tipped `tilt` radians toward the house about its foot, `stand` before them. */
export function micTip(tilt: number, stand = 0.4): V3 {
  const y = VOICE.head[1], z = VOICE.head[2] - stand;
  return [VOICE.head[0], y * Math.cos(tilt) - z * Math.sin(tilt), stand + z * Math.cos(tilt) + y * Math.sin(tilt)];
}

/** A player's moments from the band's cues (Band.cues): a solo or a lick to its player (the member whose lane it is;
 *  else, the catch-all stem's solo, the synth, the guitarist, the keys or the bassist, the first the band has), a
 *  guitarist's or bassist's steps; the singer's facing of each solo's player; the jumps for everyone standing; the
 *  loud sections' ends for a guitar's neck; which way the stage's middle is; the glances (seeded by `seed`, the
 *  show's); the power stance on a fast or frantic song. `marks`: the set's (stage.ts). */
type Moments = Pick<PlayerInput, "steps" | "faces" | "jumps" | "ends" | "toCentre" | "glances" | "power" | "choruses" | "instrumentals" | "mates" | "kit" | "busy" | "calm" | "solos" | "meets" | "rock" | "changes" | "builds">;
export function momentsOf(band: Band, marks: Partial<Record<Role, { at: V3; yaw: number }>>, role: Role, seed = 0): Moments {
  const cues = band.cues;
  if (!cues) return {};
  const soloist = (lane: string): Role | null => soloistOf(band.members, lane);
  const mine = (spans: { lane: string; start: number; end: number }[]) => spans.filter((s) => soloist(s.lane) === role).map((s) => [s.start, s.end] as [number, number]);
  const me = marks[role];
  const strings = role === "guitar" || role === "bass";
  const out: Moments = {
    jumps: role === "piano" || role === "drums" ? [] : cues.jumps,
    ends: strings ? cues.ends : [],
    steps: strings ? [...mine(cues.solos), ...mine(cues.licks)] : [],
    toCentre: me ? -Math.sign(me.at[0]) : 0,
    power: strings && (band.layout === "fast" || band.layout === "frantic"),
    calm: band.layout === "still",
    glances: [],
  };
  // the glances: an instrument's player at the drummer the bar before a section change (GLANCE.gap apart, one in
  // GLANCE.skip let pass); the guitarist and the bassist at each other now and then, at once (one seed for the two)
  const yawTo = (at: V3): number => {
    const dx = at[0] - me!.at[0], dz = at[2] - me!.at[2], c = Math.cos(me!.yaw), s = Math.sin(me!.yaw);
    return Math.atan2(dx * c - dz * s, dx * s + dz * c);
  };
  const changes = cues.changes ?? [];
  if (me && marks.drums && (strings || role === "keys" || role === "synth" || role === "piano")) {
    const next = rand(hashOf(seed, `${role}/glance`)), yaw = yawTo(marks.drums.at);
    let last = -Infinity;
    for (const c of changes) {
      if (c - last < GLANCE.gap || next() < GLANCE.skip) continue;
      out.glances!.push({ start: c - GLANCE.before, end: c - GLANCE.after, yaw });
      last = c;
    }
  }
  const other = role === "guitar" ? marks.bass : role === "bass" ? marks.guitar : undefined;
  if (me && other && band.members.some((m) => m.role === "guitar") && band.members.some((m) => m.role === "bass")) {
    const next = rand(hashOf(seed, "guitar-bass")), yaw = yawTo(other.at);
    const end = Math.max(0, ...changes, ...cues.ends) + 20;
    for (let t = 15 + next() * GLANCE.jitter; t < end; t += GLANCE.every + (2 * next() - 1) * GLANCE.jitter) {
      if (changes.some((c) => Math.abs(c - t) < GLANCE.clear)) continue;
      out.glances!.push({ start: t, end: t + GLANCE.look, yaw });
    }
  }
  if (role === "vocals") {
    out.choruses = cues.choruses ?? []; out.instrumentals = cues.instrumentals ?? [];
    if (me) out.mates = (["guitar", "bass", "keys", "synth"] as Role[]).flatMap((r) => (marks[r] ? [[marks[r]!.at[0] - me.at[0], marks[r]!.at[2] - me.at[2]] as [number, number]] : []));
    if (me && marks.drums) out.kit = { x: marks.drums.at[0] - me.at[0], z: marks.drums.at[2] - me.at[2], raised: marks.drums.at[1] > 0.8 };
  }
  const rock = band.layout === "mid" || band.layout === "fast" || band.layout === "frantic";
  if (strings) { out.solos = mine(cues.solos); out.rock = rock; }
  if (role === "keys" || role === "synth" || role === "piano") out.changes = cues.changes ?? [];
  // (the builds a drop ends: a build that drifts on into the next is the knob's no more than the music's)
  if (role === "dj") {
    out.builds = (cues.builds ?? []).filter(([a, z]) => z - a >= DROP.least).map(([a, z]) => ({ start: a, end: z, drop: cues.jumps.find((j) => Math.abs(j - z) <= DROP.near) ?? null })).filter((x) => x.drop !== null);
    // (a drop the DJ hops on is no single jump)
    out.jumps = (out.jumps ?? []).filter((j) => !out.builds!.some((x) => x.drop === j));
  }
  // meeting in the middle: the guitarist and the bassist, at the longest unisons clear of solos and licks (the singer
  // keeps out of the middle meanwhile)
  const mate = role === "guitar" ? marks.bass : role === "bass" ? marks.guitar : undefined;
  const pair = rock && band.members.some((m) => m.role === "guitar") && band.members.some((m) => m.role === "bass");
  const picked: [number, number][] = [];
  if (pair) {
    const busy = [...cues.solos, ...cues.licks];
    for (const u of [...(cues.unisons ?? [])].sort((a, z) => (z[1] - z[0]) - (a[1] - a[0]))) {
      if (u[1] - u[0] < MEET.least || picked.length >= MEET.most) continue;
      if (busy.some((s) => s.end > u[0] && s.start < u[1]) || picked.some((x) => Math.abs(x[0] - u[0]) < MEET.apart)) continue;
      picked.push(u);
    }
    picked.sort((a, z) => a[0] - z[0]);
  }
  const leaveOf = (u: [number, number]) => Math.max(u[0], ...cues.jumps.filter((j) => j >= u[0] - 1 && j <= u[0] + MEET.walk + 1).map((j) => j + JUMP.land + 0.5));
  if (role === "vocals") out.busy = picked.map((u) => [leaveOf(u) - 0.5, Math.min(u[1] - MEET.walk, leaveOf(u) + MEET.walk + MEET.hold) + MEET.walk + 0.5] as [number, number]);
  if (me && mate && pair) {
    const side = Math.sign(me.at[0]) || -1;   // (the guitarist stands at -x, the bassist at +x)
    // (a jump as they would set off: they go once it has landed)
    out.meets = picked.map((u, i) => {
      const faceOff = i % 2 === 0, x = (faceOff ? MEET.x : MEET.backX) * side;
      const leave = leaveOf(u);
      return { start: leave + MEET.walk, end: Math.min(u[1] - MEET.walk, leave + MEET.walk + MEET.hold), to: [x - me.at[0], MEET.z] as [number, number], yaw: (faceOff ? -side * MEET.face : side * MEET.back) };
    }).filter((m) => m.end - m.start >= 3);
  }
  if (role === "vocals" && me) {
    out.faces = cues.solos.flatMap((s) => {
      const r = soloist(s.lane), m = r ? marks[r] : undefined;
      return m ? [{ start: s.start, end: s.end, at: [m.at[0] - me.at[0], 0, m.at[2] - me.at[2]] as V3 }] : [];
    });
  }
  return out;
}
