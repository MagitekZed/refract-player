// Big designs: a phrase-long picture made by several laser mounts at once, mixing the roof's lasers with the centre
// truss's row (straight ahead from stage height) and the side pillars' (across the stage). The owner on the generated
// shows, 2026-11-10: "while the spinning top truss lasers that point at the camera are cool, i think we should come up
// with a couple more patterns there that are big and dynamic, but are different, cause that gets overused"; and "there
// are no laser emitters on the center truss nor the side pillar trusses, so the lasers only come from above or below,
// never straight ahead or from the sides of the stage". Prism had both (its upstage mid truss: "cones, ray bursts, or
// flat sheets toward the camera"; its tower heads up each portal leg, aimed across the stage).
//
// A design takes a whole phrase of a driven big passage (a chorus, a drop, an instrumental), in turn with the backing's
// own motions (a turn, a sway, a ripple, a nod): the look's own lasers step back to dark for the phrase and come back to
// their level after it, and the design's mounts come in set up and aimed, each doing one small motion at a time, one
// way, never still, and go out as the phrase ends. A design the roof carries is seen from the wide shot (the roof's
// emitters are out of frame in every other). The designs take turns across a song, the seed's order, never the one just
// played while another fits. Placed by the library's laser routine (passages.ts `placeDesign`) only where the rules
// drive a passage, so the tours are as they were.
import type { Cls, From, MemberFilter, ProgArgs, Role, Slot } from "./types.ts";

export interface DesignStep {
  at: number; prog: string; args?: Partial<ProgArgs>;
  /** placed on the whole mount rather than the part's members: a move of the whole row (the emitter keeps one move at
   *  a time on a mount, so a row whose members light in turn moves as one, its dark members travelling with it) */
  whole?: boolean;
}
/** One mount's part: where it is set up (a full laser pose, its colours as palette slots), the level it comes in at,
 *  and its steps, in beats from the phrase's downbeat (`len` is the phrase's beats). */
export interface DesignPart {
  role: Role;
  /** a member filter its steps address (the centre head of a row alone, then its sides) */
  members?: MemberFilter;
  level: number;
  /** the set-up pose, or one for each way round (`back`) */
  pose: Record<string, unknown> | ((back: boolean) => Record<string, unknown>);
  slots: Slot[];
  steps(cls: Cls, back: boolean, len: number): DesignStep[];
}
export interface Design {
  id: string;
  classes: Cls[];
  /** the mounts it cannot do without (the rest join where the scene casts them) */
  needs: Role[];
  parts: DesignPart[];
  /** the shot it is seen from (the roof's emitters are out of frame in every shot but the wide one) */
  camera?: "wide";
  /** the beats its mounts take to travel to their set-up pose in the dark before its phrase (2) */
  setup?: number;
  from: From[];
  note: string;
}

const FLAT = { ring: 0, roll: 0, roll_rate: 0, ripple: null, blade: 0, mask: "all", colour_rate: 0, fan: 0 };
/** A turn's rate (degrees a beat): a half turn every two bars in the mid class, a turn every two bars above it. */
const TURN: Record<Cls, number> = { still: 0, slow: 11.25, mid: 22.5, fast: 45, frantic: 45 };
const OUT = (len: number): DesignStep => ({ at: len - 2, prog: "laser-out", args: { beats: 2 } });

export const DESIGNS: Design[] = [
  {
    id: "curtain", classes: ["mid", "fast", "frantic"], needs: ["house-lasers", "centre-lasers"], camera: "wide",
    parts: [
      {
        // the roof's fans lie flat over the heads toward the stage for a bar, then drop truss by truss from the stage
        // outward into a curtain hanging onto the crowd, the last landing as the centre row is open, and wave
        role: "house-lasers", level: 0.75, slots: ["primary", "white"],
        pose: { ...FLAT, job: "over-crowd", spread: 44, beams: 15 },
        steps: (cls, _back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 1 } },
          { at: 8, prog: "laser-pose", args: { pose: { job: "floor", fan: 0, stagger: cls === "mid" ? 1 : 0.5, stagger_order: "outside-in", stagger_end: true }, beats: 2 } },
          { at: 9, prog: "fan-ripple" },
          OUT(len),
        ],
      },
      {
        // the centre row: one line straight ahead out of the stage, fanning open as the curtain lands, then lifting
        role: "centre-lasers", level: 0.7, slots: ["white", "secondary"],
        pose: { ...FLAT, job: "over-crowd", spread: 4, beams: 10 },
        steps: (_cls, _back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 0 } },
          { at: 8, prog: "laser-pose", args: { pose: { spread: 50 }, beats: 4 } },
          { at: len - 2, prog: "rise", args: { job: "focus:air-back", fan: 0, beats: Math.max(2, len - 12) } },
          OUT(len),
        ],
      },
    ],
    from: [{ sheet: "prism", looks: ["TrussRain", "Downpour", "mid truss: flat sheets toward the camera"] }, { sheet: "children", looks: ["strings"], programmes: ["canopy-in"] }, { sheet: "becoming-insane", programmes: ["sheet-rise"] }],
    note: "a curtain dropping from the roof as the centre row fans out: the roof's fans flat over the heads fall truss by truss into a curtain onto the crowd and wave, while one line straight out of the stage opens into a wide fan and lifts",
  },
  {
    id: "crossfire", classes: ["mid", "fast", "frantic"], needs: ["pillar-lasers", "house-lasers"], camera: "wide",
    parts: [
      {
        // a canopy from the roof, flat over the heads toward the stage, rippling
        role: "house-lasers", level: 0.5, slots: ["secondary"],
        pose: { ...FLAT, job: "over-crowd", spread: 36, beams: 15 },
        steps: (_cls, _back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 2 } },
          { at: 2, prog: "fan-ripple" },
          OUT(len),
        ],
      },
      {
        // the pillars' fans stand upright across the stage and cross; their lit beams step on the kick, then they turn
        // one way under the canopy
        role: "pillar-lasers", level: 0.85, slots: ["primary", "white"],
        pose: { ...FLAT, job: "cross-room", spread: 34, beams: 9, roll: 90 },
        steps: (cls, back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 0 } },
          { at: 0, prog: "spoke-step", args: { steps: back ? "close" : "open" } },
          { at: 4, prog: "full-fan" },
          { at: 4, prog: "spin-slow", args: { value: (back ? -1 : 1) * TURN[cls] } },
          OUT(len),
        ],
      },
    ],
    from: [{ sheet: "prism", looks: ["Crossfire", "TowerLaser", "Canopy"] }, { sheet: "sandstorm", programmes: ["turn-slow", "canopy"] }, { sheet: "becoming-insane", programmes: ["sheet-spin"] }],
    note: "the pillars crossing under a roof canopy: the side pillars' fans stand upright across the stage and cross, their beams opening spoke by spoke on the kick, then turning one way, under a canopy of the roof's fans rippling over the heads",
  },
  {
    id: "web", classes: ["mid", "fast", "frantic"], needs: ["centre-lasers", "house-lasers"], camera: "wide",
    parts: [
      {
        role: "centre-lasers", level: 0.7, slots: ["primary"],
        pose: { ...FLAT, job: "focus:air-centre", spread: 26, beams: 10 },
        steps: (cls, back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 1 } },
          { at: 2, prog: "spin-slow", args: { value: (back ? -1 : 1) * TURN[cls] } },
          { at: 8, prog: "spin-slow", args: { value: (back ? -2 : 2) * TURN[cls] } },
          OUT(len),
        ],
      },
      {
        role: "house-lasers", level: 0.6, slots: ["secondary"],
        pose: { ...FLAT, job: "focus:air-centre", spread: 26, beams: 15 },
        steps: (cls, back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 1 } },
          { at: 2, prog: "spin-slow", args: { value: (back ? -1 : 1) * TURN[cls] } },
          { at: 8, prog: "spin-slow", args: { value: (back ? -2 : 2) * TURN[cls] } },
          OUT(len),
        ],
      },
      {
        role: "pillar-lasers", level: 0.6, slots: ["white"],
        pose: { ...FLAT, job: "focus:air-front", spread: 20, beams: 9 },
        steps: (cls, back, len) => [
          { at: 4, prog: "laser-in", args: { beats: 1 } },
          { at: 4, prog: "spin-slow", args: { value: (back ? -1 : 1) * TURN[cls] } },
          { at: 8, prog: "spin-slow", args: { value: (back ? -2 : 2) * TURN[cls] } },
          OUT(len),
        ],
      },
    ],
    from: [{ sheet: "prism", looks: ["Vault", "Converge", "Storm"] }, { sheet: "children", programmes: ["top-converge", "lattice-in"] }, { sheet: "becoming-insane", programmes: ["converge-centre", "sheet-spin"] }],
    note: "a web over the crowd: the centre row, the roof's fans and the pillars all meet over the heads and the whole web turns as one, every fan at one rate, faster from the phrase's middle",
  },
  {
    id: "orbit", classes: ["mid", "fast", "frantic"], needs: ["centre-lasers"],
    parts: [
      {
        // one beam circling the room: the centre head's single lit beam on a wide cone over the crowd, turning; the
        // row's other heads join a bar later, then the pillars
        role: "centre-lasers", members: "centre", level: 0.9, slots: ["white"],
        pose: { ...FLAT, job: "over-crowd", ring: 18, beams: 16, spread: 0, mask: 0, roll_rate: 0 },
        steps: (cls, back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 0 } },
          { at: 0, prog: "spin-slow", args: { value: (back ? -2 : 2) * TURN[cls] } },
          OUT(len),
        ],
      },
      {
        role: "centre-lasers", members: "sides", level: 0.75, slots: ["primary"],
        pose: { ...FLAT, job: "over-crowd", ring: 18, beams: 16, spread: 0, mask: 0, roll_rate: 0 },
        steps: (cls, back, len) => [
          { at: 4, prog: "laser-in", args: { beats: 0 } },
          { at: 4, prog: "spin-slow", args: { value: (back ? -2 : 2) * TURN[cls] } },
          OUT(len),
        ],
      },
      {
        role: "pillar-lasers", level: 0.75, slots: ["secondary"],
        pose: { ...FLAT, job: "cross-room", ring: 14, beams: 16, spread: 0, mask: 0, roll_rate: 0 },
        steps: (cls, back, len) => [
          { at: 8, prog: "laser-in", args: { beats: 0 } },
          { at: 8, prog: "spin-slow", args: { value: (back ? -2 : 2) * TURN[cls] } },
          OUT(len),
        ],
      },
    ],
    from: [{ sheet: "prism", looks: ["ClusterBeacon", "CornerBeacon", "Pin ring"] }, { sheet: "sk8er-boi", programmes: ["single-beam", "ring-spin"] }, { sheet: "sandstorm", programmes: ["cones"] }],
    note: "a single beam circling the room: the centre head's one lit beam sweeping a wide cone out over the crowd, the row's other heads joining in step a bar later, then the pillars' circling across the stage",
  },
];

// The centre row pointing down (the owner on the emitters tour, 2026-11-11: "i didn't see the center truss lasers pointing
// down very often, which could add more of another dimension. just something to consider as we build these out"). Measured
// over the twelve tracks' generated shows (rig/scripts/centre.ts), the row was lit 0 to 17 % of a song and never pointed
// down: the hand-over brought it in over the crowd and the designs aimed it ahead, up or at a point in the air. These two
// bring it down, onto the crowd and onto the deck, and they follow the owner's model from the same watch (the orbit at
// Children's 80 and 185, "a stand out, especially with where it hit in the song"): each grows over its phrase (one beam,
// then the row, then more) and takes a phrase where the song turns (passages.ts `downIn`: a fill into its downbeat, a
// surge, a part coming in), on top of the four above, which keep their places. The centre row stands on the mid upstage
// truss at 6.9 m, so a tilt of 90 is level toward the house: 98 lands on the back rows, 104 the middle, 112 the rail, 132
// the deck in front of the band (rig/scenes/house.json, `laser-mid`).

/** A pose for the centre row: the tilt below level toward the house (90 level), straight ahead (pan 0, the pairs
 *  parallel), with what else it changes. */
const DOWN = (tilt: number, rest: Record<string, unknown> = {}): Record<string, unknown> => ({ pan: 0, tilt, ...rest });
/** The cascade's landing line: the back rows, the middle of the house, the rail, the deck (tilts, from the row). */
const LINE = { back: 98, middle: 104, rail: 112, deck: 132 };

/** A step `x` beats into a sixteen-beat phrase, on a phrase of `len` beats (a phrase of three-beat bars is shorter):
 *  to the nearest half beat. */
const at16 = (x: number, len: number) => Math.round(((x * len) / 16) * 2) / 2;

export const DOWN_DESIGNS: Design[] = [
  {
    id: "cascade", classes: ["mid", "fast", "frantic"], needs: ["centre-lasers"], setup: 1.5,
    parts: [
      {
        // one beam straight out over the heads from the centre head tips down onto the back of the house; the row joins
        // there, and the landing line walks forward through the crowd a step a bar, the fans opening as it comes, to the
        // rail and down onto the deck in front of the band for the phrase's last bar (on every other use the other way:
        // one beam on the deck, the row joining at the rail, out to the back of the house and up over the heads)
        role: "centre-lasers", members: "centre", level: 0.9, slots: ["white"],
        pose: (back) => ({ ...FLAT, ...(back ? DOWN(LINE.deck) : { job: "over-crowd" }), spread: 0, beams: 10, mask: 0 }),
        steps: (cls, back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 0 } },
          ...cascadeRow(cls, back, len),
        ],
      },
      {
        // (the sides travel with the row in the dark and come in where the centre beam landed)
        role: "centre-lasers", members: "sides", level: 0.75, slots: ["primary"],
        pose: { ...FLAT, job: "over-crowd", spread: 0, beams: 10, mask: 0 },
        steps: (cls, back, len) => [
          { at: at16(3, len), prog: "laser-in", args: { beats: 1 } },
          { at: at16(12, len), prog: "spin-slow", args: { value: (back ? -1 : 1) * TURN[cls] } },
          OUT(len),
        ],
      },
    ],
    from: [{ sheet: "prism", looks: ["CrowdScan", "FloorScan", "TrussRain"] }, { sheet: "children", programmes: ["descend", "dip-crowd"] }, { sheet: "becoming-insane", programmes: ["deck-scan"] }],
    note: "a waterfall from the centre truss: one beam straight out over the heads tips down onto the back of the house, the row joins it there, and the landing line walks forward through the crowd, the fans opening as it comes, to the rail and down onto the deck as the phrase turns (from the deck out to the back and up over the heads on every other use)",
  },
  {
    id: "fountain", classes: ["mid", "fast", "frantic"], needs: ["centre-lasers"], setup: 1.5,
    parts: [
      {
        // the centre head pours a fan onto the deck in front of the band and turns it there like a wheel; the row joins,
        // every fan crossing at the one point over the deck, then the pillars pour in from the sides; on the last bar the
        // row opens out across the deck and turns faster into the turn of the phrase
        role: "centre-lasers", members: "centre", level: 0.9, slots: ["white"],
        pose: { ...FLAT, job: "at-stage", spread: 26, beams: 10 },
        steps: (cls, back, len) => [
          { at: 0, prog: "laser-in", args: { beats: 0 } },
          { at: 2, prog: "spin-slow", args: { value: (back ? -1 : 1) * TURN[cls] } },
          // (the last bar: the row opens out across the deck, its pairs splaying apart, and turns faster)
          { at: at16(11.5, len), prog: "laser-pose", args: { pose: { job: "at-stage", fan: -18 }, beats: at16(2, len) }, whole: true },
          { at: at16(12, len), prog: "spin-slow", args: { value: (back ? -2 : 2) * TURN[cls] } },
          OUT(len),
        ],
      },
      {
        role: "centre-lasers", members: "sides", level: 0.75, slots: ["primary"],
        pose: { ...FLAT, job: "at-stage", spread: 26, beams: 10 },
        steps: (cls, back, len) => [
          { at: at16(4, len), prog: "laser-in", args: { beats: 1 } },
          { at: at16(4, len), prog: "spin-slow", args: { value: (back ? -1 : 1) * TURN[cls] } },
          { at: at16(12, len), prog: "spin-slow", args: { value: (back ? -2 : 2) * TURN[cls] } },
          OUT(len),
        ],
      },
      {
        // the pillars' fans across the stage, poured onto the same point from the sides
        role: "pillar-lasers", level: 0.7, slots: ["secondary"],
        pose: { ...FLAT, job: "at-stage", spread: 22, beams: 9 },
        steps: (cls, back, len) => [
          { at: at16(8, len), prog: "laser-in", args: { beats: 1 } },
          { at: at16(8, len), prog: "spin-slow", args: { value: (back ? 1 : -1) * TURN[cls] } },
          OUT(len),
        ],
      },
    ],
    from: [{ sheet: "prism", looks: ["Fountain", "TwinFountain", "Converge"] }, { sheet: "losing-my-religion", programmes: ["deck-floorlight"] }, { sheet: "children", programmes: ["gather-centre"] }],
    note: "a fountain onto the deck: the centre head pours a fan onto the deck in front of the band and turns it like a wheel, the row joins crossing at one point over the deck, the pillars pour in from the sides, and on the last bar the row opens out across the deck and turns faster",
  },
];

/** The cascade's row (the whole mount, so its dark sides travel with the centre beam): the first beam tipping down,
 *  then the landing line walking a step a bar, the fans opening as it comes, the last bar on the deck (on every other
 *  use from the deck out to the back and up over the heads). Each step one glide, arriving on its beat. */
function cascadeRow(cls: Cls, back: boolean, len: number): DesignStep[] {
  const x = (b: number) => at16(b, len);
  const places = back ? [DOWN(LINE.rail), DOWN(LINE.middle), DOWN(LINE.back), { job: "over-crowd" }] : [DOWN(LINE.back), DOWN(LINE.middle), DOWN(LINE.rail), DOWN(LINE.deck)];
  // (each glide a half beat clear of the next: the emitter keeps one move at a time; the last lands before the phrase's
  // last bar, which a passage's closing phrase keeps free for the next look's travel)
  const arrive = [x(2.5), x(7), x(9.5), x(11.5)], glide = [2, 3, 2, 1.5];
  const pose = (i: number, p: Record<string, unknown>): DesignStep => ({ at: arrive[i], prog: "laser-pose", args: { pose: p, beats: Math.min(x(glide[i]), arrive[i] - (i ? arrive[i - 1] : 0) - 0.5) }, whole: true });
  return [
    pose(0, places[0]),
    pose(1, { ...places[1], spread: 18, mask: "all" }),
    pose(2, { ...places[2], spread: 36 }),
    pose(3, { ...places[3], spread: 44 }),
    // (the last bar: the fans turn slowly where they landed)
    { at: x(12), prog: "spin-slow", args: { value: (back ? -1 : 1) * TURN[cls] } },
    OUT(len),
  ];
}

export const DESIGN_BY_ID: Record<string, Design> = Object.fromEntries([...DESIGNS, ...DOWN_DESIGNS].map((d) => [d.id, d]));
/** The passages a design may take a phrase of (the big ones, as the sweeps). */
export const DESIGN_FNS = ["chorus", "drop", "instrumental"];
/** The drive a passage needs before a design takes a phrase of it (the hard-driven big passages). */
export const DESIGN_DRIVE = 0.6;
/** How much a phrase's downbeat must turn before a down design takes it (passages.ts `turnAt`). */
export const DOWN_TURN = 2;
