// The emitter: fragments written in roles become a cue sheet bound to one scene. Library looks resolve to rig looks
// with the song's colours (palette.ts), a formation per laser role (formations.ts) and a wall programme (walls.ts),
// all picked by the seed per look, so a look that returns resolves the same way; levels scale from the look's native
// class to the song's. Roles bind through the scene's cast (cast.ts) to cluster names, and nothing is written that a
// cluster cannot do: a look's role falls back to its `alt` job or goes dark there, a programme asking a job a cluster
// lacks skips it, and every such change is reported (the rig's test holds the house's report empty).
import type { Fragment, Song, LibLook, RoleLook, RoleRef, Role, Cls, Slot, RigProgramme, LookUse, FragCue, FragSection, Spend, Sheet, WallKind } from "./types.ts";
import { SHEET_CLASS, LASER_ROLES, ROLES, NO_SPEND, moves } from "./types.ts";
import type { Cast } from "./cast.ts";
import { bindRef, canDo, jobsAsked, roleOf, LATE } from "./cast.ts";
import { LOOK_BY_ID } from "./looks.ts";
import { FORMATIONS, LASER_RESET } from "./formations.ts";
import { WALLS, wallsFor, rareLooks, type Rare } from "./walls.ts";
import { hashKey, pick, chance } from "./rng.ts";
import { FAMILY } from "../reading/sections.ts";
import { lookKeysMask, voiceLineMask, VOICE_LINE } from "./song.ts";

export const LIBRARY_VERSION = "library-0.1";

/** How bright each class runs, relative to the fast class (a look written for Someone Like You is dim; used in a fast
 *  song it brightens, and the other way round). */
/** The rig's camera speed (m/s; rig/src/cues.ts CAMERA_SPEED): a creep never asks for more travel than its beats allow. */
export const CAMERA_SPEED = 1.5;
/** How far off level a drop lands (degrees; Prism's dutch roll, which its owner ratified at about this much): one way,
 *  then the other; the pull-back levels it. */
export const ROLL = 3;
export const LEVEL: Record<Cls, number> = { still: 0.6, slow: 0.75, mid: 0.85, fast: 1, frantic: 1 };
const LASER_POWER: Record<Cls, number> = { still: 3.5, slow: 5, mid: 5, fast: 6, frantic: 6 };
/** The looks a cut dissolves into in the mid class and up (the dark passages: Children's rule, hard cuts where the
 *  beat arrives); in the still and slow classes every cut dissolves (Someone Like You). */
const DISSOLVE_INTO = new Set(["dark-title", "columns", "candle", "night", "pools", "canopy", "gather", "bloom", "white-out"]);
/** The shots that look at the stage along one line of sight, only nearer or farther (the house's wide at 32 m and mid at
 *  24 m, both on the room's axis, their pitch 1.6 degrees apart; the low shot looks up 6.7 degrees from 2.2 m, another
 *  angle): a jump between two of them reads as a stutter (the owner, 2026-11-16: "i don't think we should ever do a
 *  jump cut between the two wide camera angles that are the exact same head on angle, just closer/further. jumping
 *  between those feels like a stutter ... it should be a very quick dissolve"), so it dissolves over QUICK_DISSOLVE. */
export const HEAD_ON = new Set(["wide", "mid"]);
/** seconds of the quick dissolve between two head-on shots (the quiet looks' dissolve is 0.35) */
export const QUICK_DISSOLVE = 0.2;
/** seconds of a quiet song's dissolve (every cut of a still or slow song, and a cut into a dark look) */
const SOFT = 0.35;
/** The camera's split over a generated show (the owner, 2026-11-16: "lets aim for no more than 15% of the closest
 *  shots", and of the wide shot "lets say that wide gets at least 40% instead"): the wide shot's share of the song's
 *  time at the least, with room for the cuts the music moves (rules/cuts.ts); a turn that breaks a long hold (HOLD) may
 *  spend half that room (`turns`). The close shots' cap is the rules' own (rules/shots.ts SHOTS.close), spent as they
 *  choose them. */
export const SPLIT = { wide: 0.42, turns: 0.41 };
/** The shots that take turns with the house's own on a generated show (the owner, 2026-11-16: "i think the side and
 *  aerial shots with all the changes will read better now as well"): every other section the middle shot would take
 *  goes to the side or the aerial shot by turns, where it frames the section's light about as well (`framed`); and
 *  every other section shot wide for the house's own lights (its trusses and lasers over the crowd) is seen from the
 *  stage instead, over the kit and out to the crowd (`reverse`), where that frames them better still. */
/** a cut the floor holds wide says so (a song-wide share: tests tell its moves from a passage's own) */
export const HELD = " (held wide: the wide shot's share)";
export const TURNS = { mid: ["side", "aerial"], wide: ["reverse"] };
/** The whole rig's shots (the owner's seventh camera proposal, 2026-11-21): the wide one and the side balconies'
 *  corners, each framing every emitter the wide shot frames (rig/scenes/README.md, "cameras"), counted together for the
 *  wide shot's floor (SPLIT: the owner's "wide at least 40%" of 2026-11-16, said when the wide one was the only shot of
 *  the whole rig). The corners take every other wide section the reverse does not (TURNS), where they frame its light
 *  as well; and they are turns (HOLD_TURNS) and returns (RETURNS). A cut from one corner to the other flips the room:
 *  never (MIRROR). */
export const WIDE = new Set(["wide", "corner-left", "corner-right"]);
export const CORNERS = ["corner-left", "corner-right"];
export const MIRROR: Record<string, string> = { "corner-left": "corner-right", "corner-right": "corner-left" };
/** The longest the camera holds one shot, in seconds, by class (the owner, 2026-11-17, of Yellow's two minutes on the
 *  wide shot with two creeps too slow to see: "the camera is static for like 2 minutes straight ... that's TOO still,
 *  even for a slow song"). A longer hold is broken by a turn: a phrase from another angle that frames the passage's
 *  light about as well (`HOLD_TURNS`), cut in on a phrase's downbeat as a band shot is, and back. A creep does not break
 *  a hold, nor a cut to the shot in force: the picture is the same shot. */
export const HOLD: Record<Cls, number> = { still: 30, slow: 30, mid: 24, fast: 20, frantic: 20 };
/** The caps as they were from 2026-11-17 to 2026-11-21 (the switch `travel` off): the owner, 2026-11-21, "i think we
 *  still end up staying on wide shots and such for too long ... we don't want to jump around TOO much so that we can
 *  still see the cool shows fully, but we also don't want to just sit on a static camera for 20-30 seconds"; on main
 *  then, 606 wide shots held 20 s and more over the library's 70 songs at three seeds, a third of all the shows' time,
 *  134 of them with no move at all. They picked two changes: these lower caps, and a shot that moves (STILL, TRAVEL). */
export const HOLD_BEFORE: Record<Cls, number> = { still: 45, slow: 45, mid: 36, fast: 30, frantic: 30 };
/** The longest a picture stands still, by class, in seconds: past it the camera travels (TRAVEL), the shot held. A
 *  concert's cameras are moving when the director cuts to them, and a wide is kept alive by a crane's or a dolly's slow
 *  move, not by a locked frame (the research of 2026-11-21: IMAG 101 at provideocoalition.com, the Chemical Brothers'
 *  Don't Think at lwlies.com); the house's straight push alone barely reads (the picture grows 1.7 % a second). */
export const STILL: Record<Cls, number> = { still: 16, slow: 16, mid: 14, fast: 12, frantic: 12 };
/** How a still picture travels: along the preset's dolly track (a swing round the rig, its trusses, beams and the
 *  crowd's heads sliding past each other) and up or down its crane, by turns, a phrase a move; a preset with neither
 *  pushes in and back out. `speed`: metres a second by class (a quiet song drifts, a loud one swings farther in a bar);
 *  `most`/`least`: a move's bars; `settle`: the bars after a cut before it moves (the shot settles first, as a creep
 *  does); `room`: the bars before the next cut it has arrived by (a cut moved onto the music, rules/cuts.ts, keeps clear
 *  of it); `faint`: metres under which a creep moves nothing you can see (Yellow's two creeps, 2026-11-17), so a move
 *  may take its place; `push`: how far in a push goes (the shots' own creep, as a fraction of the reach); `least_m`: a
 *  move shorter than this many metres is not made; `long`: seconds over which a bar (a beatless opening or a song's
 *  fading tail read as one bar: Hells Bells' first two, ten seconds each; Rooster's last, 35) is not spent settling or
 *  making room, and a move may be one bar. */
/** The release after a drop lands (the owner's sixth camera proposal, 2026-11-21: "build and release"; travelShots
 *  `reveal`): once the landing has pulled back, the camera goes on up its crane and out along its track (`track` of the
 *  way to one end, the seed's) over the next phrase, whatever the stillness, the whole rig and the crowd under it coming
 *  into the picture: the research's crane pull-back after the drop (the Chemical Brothers' Don't Think). */
export const REVEAL = { track: 0.6 };
/** A cutaway comes back somewhere new (returnSomewhereNew): the angles it may come back to, the seed choosing their order;
 *  `least`: the bars its picture runs at the least (a shorter one goes back to the shot it left) */
export const RETURNS = { angles: ["aerial", "side", "low", "wide", "mid", "corner-left", "corner-right"], least: 4 };
export const TRAVEL = { speed: { still: 0.25, slow: 0.3, mid: 0.45, fast: 0.6, frantic: 0.7 } as Record<Cls, number>, most: 8, least: 2, settle: 1, room: 1, faint: 1, push: 0.14, least_m: 0.8, long: 4 };
/** And where the band drives, less (the owner, 2026-11-18, of The Metal's bars 35 to 55: "this song is intense and the
 *  guitar and drums are driving. we shouldn't be sitting on the same shot so long"; its chorus had held the wide shot
 *  27.8 s, under HOLD's 30): in a fast or frantic song (`classes`) one shot holds `hold` seconds at the most over a
 *  stretch of bars the band drives (the kit in the bar, the bar at `level` of the song's range of loudness and more:
 *  the rules say which, EmitOptions.driving; the stretch running on over `gap` bars it eases in), broken by turns as
 *  any long hold is and under the same terms: never over a design seen wide, a landing's first bars or a build's
 *  push-in, and never taking the wide shot under its floor (SPLIT). */
export const DRIVE = { hold: 12, level: 0.8, gap: 2, classes: ["fast", "frantic"] as Cls[] };
/** the angles a turn may take, the seed choosing among the first four; the middle shot (along the wide one's line) last */
export const HOLD_TURNS = { angles: ["side", "aerial", "low", "reverse", "corner-left", "corner-right"], last: "mid" };
/** a turn's bars: a phrase at the most, four at the least (a turn shorter reads as a stutter, not a view); and the bars
 *  a long build keeps for its push-in, a turn coming before them */
const TURN_BARS = { most: 8, least: 4, push: 8 };
const r2 = (x: number) => Math.round(x * 100) / 100;

export interface EmitOptions {
  /** the part a passage's lead is handed to (song.ts `handedLead`), for the looks it wears */
  leadAt?: (bar: number, bars: number) => import("./types.ts").Part | undefined;
  track: string;
  /** the map the sheet is keyed to (maps/<slug>.json) */
  map: string;
  bars: [number, number];
  comment?: string;
  /** a tour's title in the rig's show picker (a sheet to judge the library by, not a show) */
  tour?: string;
  /** a sheet's own grid, when it carries one */
  grid?: unknown;
  /** a bar's length in seconds (from the reading), for what the camera can travel in it */
  secondsOf?: (bar: number) => number;
  /** the beats of a bar (4 where not given): the camera's creeps are counted in beats */
  beatsOf?: (bar: number) => number;
  /** the crowd camera's one shot (the rules spend it: the climax's middle phrase), cut in and back out */
  crowd?: { bar: number; bars: number };
  /** frame a section by what carries it (the rules', for the generated shows): the look's lit roles and the laser
   *  mounts its passage brings in or features (a sweep, a cycle, a motif, a design, a hand-over), each weighed by its
   *  level, its emitters and its share of the section, a moving mount twice. Unset: the look's own levels alone, as the
   *  tours were judged. */
  carriers?: boolean;
  /** the band's shots (the rules', rules/shots.ts): a few bars each on the band at its moments, the most wanted first by
   *  `rank`, cut in on their downbeat and back out to the shot they left (bandShot); exempt from the framing */
  bandShots?: BandShotAsked[];
  /** a generated show's camera: the turns (TURNS) and the wide shot's floor (SPLIT) */
  angles?: boolean;
  /** with the angles, a long hold broken by turns (HOLD) and a cut to the shot in force dissolved; false: as before */
  holds?: boolean;
  /** the bars the band drives (the rules' reading: the kit in the bar at the song's level, DRIVE.level): with the
   *  holds, a shot over them holds DRIVE.hold at the most; none given, HOLD alone as before 2026-11-18 */
  driving?: (bar: number) => boolean;
  /** with the angles and the holds, a still picture travels past STILL (TRAVEL) and the caps are HOLD's; false: no
   *  travel and the caps HOLD_BEFORE's, as before 2026-11-21 */
  travel?: boolean;
  /** with the angles and the holds, a cutaway comes back somewhere new (RETURNS); false: back to the shot it left, as
   *  before 2026-11-21 */
  returns?: boolean;
  /** with the travel, the reveal after a drop lands (REVEAL); false: none, as before 2026-11-21 */
  reveal?: boolean;
  /** with the angles, the balcony's corners (WIDE, CORNERS); false: none, as before 2026-11-21 */
  corners?: boolean;
}
/** A band shot as the rules ask for it (rules/shots.ts BandShot). */
export interface BandShotAsked { bar: number; bars: number; preset: string; rank: number; note: string; /** where it may go instead, in turn, if a passage's own stretch or the crowd camera's phrase covers it (the singer's own: rules/shots.ts) */ alts?: BandShotAsked[] }
export interface Emitted { sheet: Record<string, unknown>; report: string[]; spend: Spend }

/** the keys of an aim's shape along its row (rig/README.md, "Row patterns and beam sets") */
const SHAPE = ["profile", "cycles", "phase", "twin", "tilt_fan", "tilt_profile"];
const isLaserRole = (r: Role | null) => !!r && (LASER_ROLES as readonly string[]).includes(r);

/** A library look resolved for a song and a scene: the rig look, plus the programmes that bring in the roles it holds
 *  back (a role with `from` above the section's growth, or a role in the use's `enter`). */
interface Resolved { look: Record<string, unknown>; held: { ref: RoleRef; level: number; laser: boolean; from: number; at: number }[]; /** the look's own entries for the roles the use lends a beam design (LookUse.lent), by selector */ own?: Record<string, Record<string, unknown>> }

/** How a look's levels are scaled for a class: the class's level over that of the class the look was written at. */
export function lookScale(lib: LibLook, cls: Cls): number {
  const native = SHEET_CLASS[lib.tags.from.find((f): f is typeof f & { sheet: Sheet } => f.sheet !== "prism")?.sheet ?? "sk8er-boi"];
  return LEVEL[cls] / LEVEL[native];
}

/** What a use is to the wall: two uses of a look that say the same but for their gain and their snapping in wear one
 *  picture. */
export const wallKey = (use: LookUse): string => `${use.look}|${JSON.stringify({ ...use, look: undefined, gain: undefined, snap: undefined, keysFast: undefined })}`;

function resolveLook(lib: LibLook, use: LookUse, song: Song, cast: Cast, report: string[], rare: Partial<Record<Rare, string>> = {}, taken?: Set<WallKind>, kept?: Map<string, WallKind>): Resolved {
  // (a use's gain lifts the fixtures' levels, never the wall's: the wall keeps the class's scale)
  const classScale = lookScale(lib, song.cls), scale = classScale * (use.gain ?? 1);
  const group = FAMILY[lib.tags.fns?.[0] ?? "verse"] ?? "mid";
  const colours = song.palette.scene(lib.id, group);
  const roles: Record<string, Record<string, unknown>> = {};
  const held: Resolved["held"] = [];
  // general references first (a role), then the specific ones (a role's nth cluster) over them
  // the look's roles with the use's own over them (a treatment's or a layer's set-up of a role)
  const merged: Partial<Record<RoleRef, RoleLook>> = { ...lib.roles };
  // the song's variant of the look's geometry (the seed's pick, the same every time the look returns)
  const variant = lib.variants?.length ? lib.variants[hashKey(song.seed, `variant:${lib.id}`) % (lib.variants.length + 1) - 1] ?? {} : {};
  for (const [ref, over] of Object.entries(variant) as [RoleRef, Partial<RoleLook>][]) merged[ref] = { level: 0, ...(merged[ref] ?? {}), ...over } as RoleLook;
  for (const [ref, over] of Object.entries(use.roles ?? {}) as [RoleRef, Partial<RoleLook>][]) merged[ref] = { level: 0, ...(merged[ref] ?? {}), ...over } as RoleLook;
  const entries = (Object.entries(merged) as [RoleRef, RoleLook][]).sort(([a], [b]) => (a.includes("#") ? 1 : 0) - (b.includes("#") ? 1 : 0));
  const covered = new Set<string>();
  for (const [ref, rl] of entries) {
    const role = roleOf(ref);
    const laser = ref === "@lasers" || isLaserRole(role);
    const enterAt = use.enter?.[ref] ?? (role ? use.enter?.[role] : undefined);
    const level = Math.min(1, r2(rl.level * scale));
    const gated = (rl.from ?? 0) > 0 || enterAt !== undefined;
    if (gated && level > 0) held.push({ ref, level, laser, from: rl.from ?? 0, at: enterAt ?? 0 });
    for (const t of bindRef(cast, ref)) {
      covered.add(t.cluster?.name ?? t.selector);
      const e: Record<string, unknown> = {};
      let job = rl.job as string | undefined;
      // a formation may need a job of its own (a horizon lies across the stage)
      let form: Record<string, unknown> = {};
      if (laser && rl.formation?.length && role) {
        const kinds = rl.formation.filter((k) => FORMATIONS[k].roles.includes(role));
        const kind = pick(song.seed, `form:${lib.id}:${ref}`, kinds.length ? kinds : rl.formation);
        const f = FORMATIONS[kind];
        form = { ...LASER_RESET, ...pick(song.seed, `formv:${lib.id}:${ref}:${kind}`, f.variants) };
        if (f.job) job = f.job;
      }
      if (job && t.cluster && !canDo(cast, t.cluster, job)) {
        if (rl.alt && canDo(cast, t.cluster, rl.alt)) job = rl.alt;
        else { report.push(`look ${lib.id}: ${t.cluster.name} (${ref}) cannot do ${job}; left dark`); roles[t.selector] = { intensity: 0 }; continue; }
      }
      if (job) e.job = job;
      if (rl.fan !== undefined && form.fan === undefined) e.fan = rl.fan;
      if (rl.zoom !== undefined && !laser) e.zoom = rl.zoom;
      if (rl.tilt !== undefined) { delete e.job; e.pan = rl.pan ?? 0; e.tilt = rl.tilt; }
      // the aim's shape along the row (the rig's row patterns)
      if (rl.profile && rl.fan !== undefined) e.profile = rl.profile;
      if (rl.tiltFan) { e.tilt_fan = rl.tiltFan; if (rl.tiltProfile) e.tilt_profile = rl.tiltProfile; }
      Object.assign(e, form);
      if (laser) {
        const slots: Slot[] = rl.slots ?? (rl.slot ? [rl.slot] : []);
        if (slots.length > 1) e.colours = slots.map((s) => colours[s]); else if (slots.length) e.hex = colours[slots[0]];
        if (rl.keys) {
          const part = rl.keys === "voice" ? song.voice : song.lead;
          // (the motion pass, `voiceline`: the voice's held, sliding line, the whole range on each projector's own fan)
          if (part && rl.keys === "voice" && moves(song, "voiceline")) { e.mask = voiceLineMask(song, part); e.fan = 0; e.spread = VOICE_LINE.spread; e.beams = VOICE_LINE.beams; }
          else if (part) e.mask = lookKeysMask(song, lib.id, part, use.keysBy?.[rl.keys] ?? "pitch", use.keysFast?.[rl.keys]);
          else report.push(`look ${lib.id}: ${ref} plays the ${rl.keys}'s keys but the song has no ${rl.keys}; it keeps its formation`);
        }
      } else if (rl.slot) e.hex = colours[rl.slot];
      e.intensity = gated ? 0 : level;
      // a laser's look entry moves and fades together (the rig takes the look's fade for both): at most a bar, so a
      // short section before it (a breath, a glimmer) leaves the room its move needs
      if (laser && (lib.fade ?? lib.transition ?? 2) > 4 && !use.snap) e.fade = 4;
      // a look that snaps in (a drop, a strip): its light lands on the downbeat, and its fans travel there over the two
      // beats before instead of jumping (the owner, 2026-11-09: large groups of lasers snapping moved too fast)
      if (laser && (use.snap ? 0 : use.fade ?? lib.fade ?? lib.transition ?? 2) < 2) e.move_beats = 2;
      roles[t.selector] = { ...(roles[t.selector] ?? {}), ...e };
    }
  }
  // a frame look darkens every cast role it does not name (the blinders are aimed at the camera once, at the sheet's
  // start, and follow its cuts from then on: re-aiming them in every look would fight their following)
  if (lib.kind === "frame") {
    for (const role of ROLES) for (const t of bindRef(cast, role, true)) {
      if (covered.has(t.cluster!.name)) continue;
      roles[t.selector] = { intensity: 0 };
    }
  }
  const look: Record<string, unknown> = { roles };
  if (lib.haze !== undefined) look.haze = { density: lib.haze, structure: 0.6, scale: 7, wind: [0.5, 0.1, 0.3] };
  const pool = use.wall !== undefined ? use.wall : lib.wall;
  if (pool && pool.length) {
    // (what the song carries at its class; a rare entry only on the look the show chose for its kind: walls.ts)
    const fits = wallsFor(song, lib.id, pool, rare);
    if (fits.length) {
      // (a programme an earlier look of the show already wears is passed over where the pool offers another: two looks
      // of one song never show the same picture, the owner's "not repetitive and always the same ideas")
      const fresh = taken ? fits.filter((k) => !taken.has(k)) : fits;
      // (a use that differs from an earlier one only by its gain, the climax's, or by snapping in out of a breath keeps
      // that one's picture: the last chorus is the chorus, larger)
      const same = use.wallAs ?? wallKey(use), had = kept?.get(same);
      const kind = had && fits.includes(had) ? had : pick(song.seed, `wall:${lib.id}`, fresh.length ? fresh : fits);
      kept?.set(same, kind);
      taken?.add(kind);
      const w = WALLS[kind];
      const level = Math.min(1, (use.wallLevel ?? lib.wallLevel ?? 0.3) * (w.leads || kind === "title" ? 1 : classScale));
      look.wall = Object.fromEntries(Object.entries(w.make(song, colours, level, hashKey(song.seed, `wallv:${lib.id}`) % 3)).filter(([, v]) => v !== undefined));
    } else report.push(`look ${lib.id}: no wall programme in its pool fits the song (${pool.join(", ")})`);
  } else if (pool === null) { /* the wall is left as it is */ }
  look.transition = lib.transition ?? 2;
  look.fade = use.snap ? 0 : use.fade ?? lib.fade ?? look.transition;
  return { look, held };
}

/** A stable short hash of a value, for naming. */
const tag = (v: unknown) => hashKey(0, JSON.stringify(v)).toString(36).slice(0, 5);

export function emitSheet(frags: Fragment[], song: Song, cast: Cast, opt: EmitOptions): Emitted {
  const report: string[] = [];
  const looks: Record<string, Record<string, unknown>> = {};
  const programmes: Record<string, RigProgramme> = {};
  const sections: Record<string, unknown>[] = [];
  const cues: Record<string, unknown>[] = [];
  const spend: Spend = { ...NO_SPEND };
  const lookName = new Map<string, string>();     // fragment look key + use -> rig look name
  const resolved = new Map<string, Resolved>();

  /** A programme under a unique name: the same content keeps its name, a different one gets a suffix. */
  const name = (n: string, p: RigProgramme): string => {
    for (let k = 1; ; k++) {
      const cand = k === 1 ? n : `${n}~${k}`;
      const have = programmes[cand];
      if (!have) { programmes[cand] = p; return cand; }
      if (JSON.stringify(have) === JSON.stringify(p)) return cand;
    }
  };

  // The shot list (the owner on the second showcase: a cut just after the lights change reads as two jumps). The
  // camera cuts only when a section's shot differs from the one before; a cut is hard, on the downbeat with the lights,
  // except into a dark passage (or in a quiet song), where it dissolves and the wall's change waits for the dissolve to
  // end (Becoming Insane's first watch); a section that keeps the shot creeps on, in and back out by turns; a one-bar
  // section keeps the shot it found.
  const beatsOf = opt.beatsOf ?? (() => 4);
  // the wall's rare entries (the cover's patterns, the title's moments) go to one look of the show each (walls.ts)
  const worn = new Map<string, number>();
  for (const f of frags) for (const sec of f.sections) { const id = f.looks[sec.look]?.look; if (id) worn.set(id, (worn.get(id) ?? 0) + 1); }
  const takenWalls = new Set<WallKind>(), keptWalls = new Map<string, WallKind>();
  const rare = rareLooks(song, frags.flatMap((f) => Object.values(f.looks)).map((u) => ({ id: u.look, pool: u.wall !== undefined ? u.wall : LOOK_BY_ID[u.look]?.wall, count: worn.get(u.look) ?? 1 })));
  const shots = new Map<FragSection, { cut?: Record<string, unknown>; creeps: Record<string, unknown>[]; dissolve: boolean }>();
  /** the band's shots this show keeps (the rules' less any the floor or a passage's own stretch took back) */
  let bandShots: BandShotAsked[] = [];
  /** the turns that break a long hold (HOLD), cut in after the band's shots */
  let holdTurns: BandShotAsked[] = [];
  /** how far (a fraction of a preset's reach) the camera can creep between two bars (the shots' own measure, below) */
  let canCreep: (preset: string, from: number, to: number) => number = () => Infinity;
  /** how well a preset frames the light of the section a bar is in (as a turn asks it), for the returns (RETURNS) */
  let frameAt: (bar: number, preset: string) => number = () => 1;
  {
    // The camera's moves inside a shot (Prism's in-shot envelopes, 2026-11-09): through a build it pushes in the whole
    // way, to nearly a third of the distance; the passage a build pays off in, and every drop, lands close and pulls
    // back over its first two bars (a drop that keeps the build's shot opens out from where the push-in left it).
    // And the shot frames what is lit: where less than three fifths of a look's light comes from emitters inside
    // the picture and the wide shot holds more, the section is shot wide (the owner: the house's emitters are out of
    // frame in every other shot), unless the treatment chose its camera itself.
    const beats = (from: number, to: number) => { let n = 0; for (let k = from; k < to; k++) n += beatsOf(k); return n; };
    // the camera is mechanical too: how far (as a fraction of the preset's distance to what it looks at) it can creep
    // in so many beats at the rig's camera speed, with a tenth to spare
    // (the bars' own lengths where the reading gives them: a sheet's grid may not run at the song's nominal tempo)
    const seconds = (from: number, to: number) => { let t = 0; for (let k = from; k < to; k++) t += opt.secondsOf?.(k) ?? (beatsOf(k) * 60) / Math.max(40, song.tempo); return t; };
    const can = (preset: string, from: number, to: number) => (0.9 * CAMERA_SPEED * seconds(from, to)) / (cast.reach?.[preset] ?? 30);
    canCreep = can;
    const creep = (bar: number, preset: string, toward: number, dur: number, note: string) => ({ bar, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "creep", preset, toward }, duration_beats: dur, note });
    /** how much of a look's light the preset frames: its lit roles' clusters, weighed by level and size (and, for the
     *  generated shows, what else carries the section: `carriersOf`) */
    const framed = (lib: LibLook, use: LookUse, preset: string, s?: FragSection, f?: Fragment, lasers = false): number => {
      const frame = cast.frames?.[preset];
      if (!frame) return 1;
      const weight = new Map<string, { w: number; members: number; laser: boolean }>();
      const merged: Partial<Record<RoleRef, RoleLook>> = { ...lib.roles };
      for (const [ref, over] of Object.entries(use.roles ?? {}) as [RoleRef, Partial<RoleLook>][]) merged[ref] = { level: 0, ...(merged[ref] ?? {}), ...over } as RoleLook;
      for (const [ref, rl] of Object.entries(merged) as [RoleRef, RoleLook][]) {
        if (!(rl.level > 0) || ref.startsWith("@")) continue;
        for (const t of bindRef(cast, ref)) if (t.cluster) { const was = weight.get(t.cluster.name); weight.set(t.cluster.name, { w: (was?.w ?? 0) + rl.level, members: t.cluster.members, laser: t.cluster.cls === "laser" }); }
      }
      if (opt.carriers && s && f) for (const c of carriersOf(f, s)) {
        const was = weight.get(c.cluster)?.w ?? 0;
        weight.set(c.cluster, { w: Math.max(was, c.level * c.share) * (c.moving ? 2 : 1), members: c.members, laser: true });
      }
      let lit = 0, seen = 0;
      for (const [name, { w, members, laser }] of weight) { if (lasers && !laser) continue; lit += w * members; seen += w * members * (frame[name] ?? 1); }
      return lit ? seen / lit : 1;
    };
    /** The laser mounts a section's passage (and the layers riding on it) brings in or moves inside the section's bars,
     *  beyond its look: each mount's level (what a cue or a programme brings it in at), the share of the section from
     *  there on, and whether something moves it (a pose, a cone, a turn, a ripple, a lean, a way home, a shape). */
    const carriersOf = (f: Fragment, s: FragSection): { cluster: string; members: number; level: number; share: number; moving: boolean }[] => {
      const out = new Map<string, { cluster: string; members: number; level: number; share: number; moving: boolean }>();
      const MOVING = ["job", "pan", "tilt", "spread", "ring", "roll", "roll_rate", "fan", "restore"];
      const consider = (ref: RoleRef, p: { action: string; params: Record<string, unknown> }, at: number) => {
        if (ref.startsWith("@") || !isLaserRole(roleOf(ref))) return;
        const share = Math.max(0, Math.min(1, (s.bars - at) / Math.max(1, s.bars)));
        const level = typeof p.params.intensity === "number" ? p.params.intensity : 0;
        const moving = (p.action === "laser" && (MOVING.some((k) => p.params[k] !== undefined) || (p.params.ripple !== undefined && p.params.ripple !== null))) || p.action === "shape";
        for (const t of bindRef(cast, ref)) if (t.cluster) {
          const was = out.get(t.cluster.name) ?? { cluster: t.cluster.name, members: t.cluster.members, level: 0, share: 0, moving: false };
          if (level > 0) { was.level = Math.max(was.level, level); was.share = Math.max(was.share, share); }
          if (moving) was.moving = true;
          out.set(t.cluster.name, was);
        }
      };
      for (const [ref, names] of Object.entries(s.programmes) as [RoleRef, string[]][]) for (const n of names) {
        const m = /^(.*?)(?:@(\d+))?$/.exec(n)!;
        const p = f.programmes[m[1]];
        if (p) consider(ref, p, Number(m[2] ?? 0));
      }
      for (const fr of frags) for (const c of fr.cues) if (Array.isArray(c.roles) && c.bar >= s.bar && c.bar < s.bar + s.bars) for (const ref of c.roles) consider(ref, c, c.bar - s.bar);
      return [...out.values()];
    };
    const order = frags.flatMap((f) => f.sections.map((s) => ({ f, s }))).sort((a, b) => a.s.bar - b.s.bar);
    // the shot each section asks for (null: it keeps the one before, a hold or a one-bar section)
    const asked = new Map<FragSection, string | null>();
    {
      let any = false, opening = false;
      for (const { f, s } of order) {
        const use = f.looks[s.look];
        const lib = LOOK_BY_ID[use.look];
        const cam = use.camera ?? lib?.camera;
        if (!cam || (s.bars < 2 && any)) { asked.set(s, null); continue; }
        any = true;
        let preset: string = cam.preset;
        if (!use.camera && lib && preset !== "wide" && framed(lib, use, preset, s, f) < 0.6 && framed(lib, use, "wide", s, f) >= framed(lib, use, preset, s, f) + 0.1) preset = "wide";
        // (and the generated shows' lasers on their own: where the lasers that carry the section are mostly out of the
        // shot, the roof's in the main, it is shot wide; the heads alone outnumber them in every look)
        else if (opt.carriers && !use.camera && lib && preset !== "wide" && framed(lib, use, preset, s, f, true) < 0.6 && framed(lib, use, "wide", s, f, true) >= framed(lib, use, preset, s, f, true) + 0.1) preset = "wide";
        // (a generated show opens on the wide shot, the first section's whatever its look asks, a treatment's own choice
        // aside: the owner, 2026-11-21, "yes, keep the first section on the wide"; In Da Club opened on the middle shot)
        if (opt.angles && !opening && !use.camera) preset = "wide";
        opening = true;
        asked.set(s, preset);
      }
    }
    /** a treatment that chose its camera keeps it */
    const own = (f: Fragment, s: FragSection): boolean => !!f.looks[s.look].camera;
    frameAt = (bar, preset) => {
      const x = order.find(({ s }) => s.bar <= bar && bar < s.bar + s.bars);
      const use = x?.f.looks[x.s.look], lib = use && LOOK_BY_ID[use.look];
      return x && use && lib ? Math.min(framed(lib, use, preset, x.s, x.f), opt.carriers ? framed(lib, use, preset, x.s, x.f, true) : 1) : 1;
    };
    // the band's shots, less any over a passage's own stretch or the crowd camera's phrase
    const over = (a: { bar: number; bars: number }, b: { bar: number; bars: number }) => a.bar < b.bar + b.bars && b.bar < a.bar + a.bars;
    const passageShots = frags.flatMap((f) => f.shots ?? []).filter((sh) => !opt.crowd || sh.bar + sh.bars <= opt.crowd.bar || sh.bar >= opt.crowd.bar + opt.crowd.bars);
    // (a shot with somewhere else to go goes there: the first of its `alts` the passages' and the crowd's leave clear)
    const clear = (b: { bar: number; bars: number }) => ![...passageShots, ...(opt.crowd ? [opt.crowd] : [])].some((o) => over(b, o));
    bandShots = (opt.bandShots ?? []).flatMap((b) => (clear(b) ? [b] : (b.alts ?? []).filter(clear).slice(0, 1)));
    /** the sections the floor holds wide */
    const held = new Set<FragSection>();
    // the turns (TURNS): the side or the aerial shot for half the middle ones, the reverse for half the wide ones the
    // house's own lights carry; a section of four bars and more. Each section's turn is its own (the seed's and its bar's),
    // so a passage that changes its shot changes no other's
    if (opt.angles) {
      let before: string | null = null;
      for (const { f, s } of order) {
        const was = before;
        if (asked.get(s)) before = asked.get(s)!;
        const p = asked.get(s);
        const use = f.looks[s.look], lib = LOOK_BY_ID[use.look];
        // (the show opens on the shot its first section asks, the wide one: never turned; the owner, 2026-11-21, of
        // shows opening on a balcony's corner: "yes, keep the first section on the wide")
        if (!p || !lib || own(f, s) || s.bars < 4 || was === null || chance(song.seed, `turn@${s.bar}`) < 0.5) continue;
        const frames = (preset: string): number => Math.min(framed(lib, use, preset, s, f), opt.carriers ? framed(lib, use, preset, s, f, true) : 1);
        if (p === "mid") {
          const first = hashKey(song.seed, `turned@${s.bar}`) % TURNS.mid.length;
          for (let k = 0; k < TURNS.mid.length; k++) {
            const alt = TURNS.mid[(first + k) % TURNS.mid.length];
            if (frames(alt) >= Math.min(0.6, frames("mid")) - 0.02) { asked.set(s, alt); break; }
          }
        } else if (p === "wide" && frames("reverse") >= Math.max(0.6, frames("wide") + 0.1)) asked.set(s, TURNS.wide[0]);
        // and the others from a corner of the balconies where it frames the light as well (CORNERS): the seed's side,
        // the corner before it kept where the section before was the other one (no flip)
        else if (p === "wide" && opt.corners !== false) {
          let c = CORNERS[hashKey(song.seed, `corner@${s.bar}`) % CORNERS.length];
          if (was && MIRROR[was] === c) c = was;
          if (frames(c) >= frames("wide") - 0.02) asked.set(s, c);
        }
        if (asked.get(s)) before = asked.get(s)!;
      }
    }
    // the shot in force at each bar as framed and turned, with what cuts in over it (a passage's own stretch, the crowd
    // camera's phrase, the band's shots, the turns that break a long hold)
    const turns: BandShotAsked[] = [];
    const timeline = (): Map<number, string> => {
      const [b0, b1] = opt.bars;
      const starts = new Map(order.map(({ s }) => [s.bar, asked.get(s)] as const));
      const at = new Map<number, string>();
      let cur = "wide";
      for (let b = b0; b <= b1; b++) { const p = starts.get(b); if (p) cur = p; at.set(b, cur); }
      for (const o of [...passageShots, ...(opt.crowd ? [{ ...opt.crowd, preset: "crowd" }] : []), ...bandShots, ...turns]) for (let b = o.bar; b < o.bar + o.bars; b++) if (at.has(b)) at.set(b, o.preset);
      return at;
    };
    const wideShare = (): number => {
      let w = 0, all = 0;
      for (const [b, p] of timeline()) { const d = seconds(b, b + 1); all += d; if (WIDE.has(p)) w += d; }
      return all ? w / all : 1;
    };
    // the wide shot's floor (SPLIT): the song's time on each shot as framed and turned, with what cuts in over them.
    // Short of it, the longest sections not wide are held wide (their cut says so: a song-wide share moves with what
    // any passage's shot does, rules/vocals.test.ts), then the band's least wanted shots go
    if (opt.angles) {
      for (const { s } of order.filter(({ f, s }) => { const p = asked.get(s); return !!p && !WIDE.has(p) && !own(f, s); }).sort((x, y) => y.s.bars - x.s.bars || x.s.bar - y.s.bar)) {
        if (wideShare() >= SPLIT.wide) break;
        asked.set(s, "wide"); held.add(s);
      }
      while (bandShots.length && wideShare() < SPLIT.wide) bandShots.splice(bandShots.indexOf(bandShots.reduce((x, y) => (y.rank > x.rank || (y.rank === x.rank && y.bar > x.bar) ? y : x))), 1);
    }
    // no shot held past HOLD: a longer run on one of the house's shots is broken by turns, each from the latest phrase
    // downbeat that leaves the shot before it its cap (a section's own downbeat or every fourth bar into it, the eighth
    // preferred; none there, the first after it), for the rest of that section or a phrase, no longer than the cap, from the angle that frames the
    // passage's light about as well (`framed`; HOLD_TURNS in the seed's order, never the last turn's again), a phrase or
    // its four bars where the floor allows no more. Not over a build's push-in (its last section, or a long one's last
    // eight bars, the push-in then leaving after the turn), the first bars of a passage that lands (its pull-back), a
    // passage's own stretch (a design seen wide) or a section whose treatment chose its camera, and never taking the wide
    // shot under its floor. A run nothing can break is kept
    if (opt.angles && opt.holds !== false) {
      const classCap = (opt.travel === false ? HOLD_BEFORE : HOLD)[song.cls], [b0, b1] = opt.bars;
      // where the band drives, a tighter cap (DRIVE)
      const drives = opt.driving && DRIVE.classes.includes(song.cls) ? opt.driving : null;
      const house = new Set(Object.keys(cast.frames ?? {}).filter((p) => (p === "wide" || p === "mid" || [...HOLD_TURNS.angles].includes(p)) && !(opt.corners === false && CORNERS.includes(p))));
      const sectionAt = (bar: number) => order.find(({ s }) => s.bar <= bar && bar < s.bar + s.bars);
      // the bars no turn may cover
      const kept = new Set<number>();
      const lastOf = (x: { f: Fragment; s: FragSection }) => x.f.fn === "build" && x.s === x.f.sections[x.f.sections.length - 1];
      order.forEach(({ f, s }, i) => {
        const lib = LOOK_BY_ID[f.looks[s.look].look];
        const lands = s === f.sections[0] && (f.fn === "drop" || lib?.tags.fns?.[0] === "drop" || (i > 0 && lastOf(order[i - 1])));
        const push = lastOf({ f, s }) ? (s.bars >= TURN_BARS.push + TURN_BARS.least + 2 ? TURN_BARS.push : s.bars) : 0;
        if (own(f, s)) for (let b = s.bar; b < s.bar + s.bars; b++) kept.add(b);
        for (let b = s.bar + s.bars - push; b < s.bar + s.bars; b++) kept.add(b);
        if (lands) for (let b = s.bar; b < s.bar + Math.min(4, s.bars); b++) kept.add(b);
      });
      // and a passage's own stretch (a beam design seen wide: get-lucky's weave)
      for (const o of passageShots) for (let b = o.bar; b < o.bar + o.bars; b++) kept.add(b);
      const phrase = (bar: number, every: number) => { const x = sectionAt(bar); return !!x && (bar - x.s.bar) % every === 0 && !kept.has(bar); };
      // the runs as the plan stands with the turns so far: each of the house's shots over the bars it holds, and with
      // `driven` the stretches of them the band drives throughout
      const runsOf = (driven: boolean): { preset: string; from: number; to: number; cap: number }[] => {
        const out: { preset: string; from: number; to: number; cap: number }[] = [];
        const at = timeline();
        const cap = driven ? Math.min(classCap, DRIVE.hold) : classCap;
        const take = (preset: string, from: number, to: number) => { if (house.has(preset) && seconds(from, to) > cap) out.push({ preset, from, to, cap }); };
        let from = b0;
        for (let b = b0 + 1; b <= b1 + 1; b++) {
          if (b <= b1 && at.get(b) === at.get(from)) continue;
          if (!driven) take(at.get(from)!, from, b);
          // (a stretch runs on over a bar or two the band eases in: `gap`)
          else for (let x = from; x < b; x++) {
            if (!drives!(x)) continue;
            let y = x + 1;
            for (let j = y; j < b && j <= y + DRIVE.gap; j++) if (drives!(j)) y = j + 1;
            take(at.get(from)!, x, y); x = y;
          }
          from = b;
        }
        // (the longest first: where the floor binds, the worst hold has its turn)
        return out.sort((p, q) => seconds(q.from, q.to) - seconds(p.from, p.to));
      };
      let lastTurn = "";
      const breakUp = (run: { preset: string; from: number; to: number; cap: number }): void => {
        const cap = run.cap;
        let start = run.from;
        while (seconds(start, run.to) > cap) {
          // where: the latest downbeat that keeps the shot before it under its cap and a third of it at the least
          const at: number[] = [];
          for (let c = start + 1; c < run.to - TURN_BARS.least + 1 && seconds(start, c) <= cap; c++) if (seconds(start, c) >= cap / 3 && phrase(c, 4)) at.push(c);
          // (none in reach that takes a turn, past what a build, a landing or a passage's stretch keeps: the first
          // downbeat after the cap that does)
          const late: number[] = [];
          for (let c = start + 1; c < run.to - TURN_BARS.least + 1; c++) if (seconds(start, c) > cap && phrase(c, 4)) late.push(c);
          const order8 = [...at.filter((c) => phrase(c, 8)).reverse(), ...at.filter((c) => !phrase(c, 8)).reverse(), ...late];
          let placed: BandShotAsked | null = null;
          for (const c of order8) {
            const x = sectionAt(c)!;
            // how long: the rest of the section or a phrase, short of a kept bar, under the cap (where the band drives,
            // whole phrases of four bars: a turn comes back on a phrase's downbeat)
            let end = Math.min(x.s.bar + x.s.bars, c + TURN_BARS.most, run.to);
            for (let b = c; b < end; b++) if (kept.has(b)) { end = b; break; }
            while (end > c + TURN_BARS.least && seconds(c, end) > cap) end--;
            if (cap < classCap && run.to - end >= TURN_BARS.least) end = c + Math.floor((end - c) / 4) * 4;
            if (end - c < TURN_BARS.least) continue;
            const use = x.f.looks[x.s.look], lib = LOOK_BY_ID[use.look];
            if (!lib) continue;
            const frames = (p: string): number => Math.min(framed(lib, use, p, x.s, x.f), opt.carriers ? framed(lib, use, p, x.s, x.f, true) : 1);
            const k = hashKey(song.seed, `hold@${c}`) % HOLD_TURNS.angles.length;
            const angles = [...HOLD_TURNS.angles.slice(k), ...HOLD_TURNS.angles.slice(0, k)];
            const tries = (run.preset === "wide" ? [...angles, HOLD_TURNS.last] : ["wide", ...angles, HOLD_TURNS.last]).filter((p) => p !== run.preset && p !== lastTurn && p !== MIRROR[run.preset] && house.has(p));
            const want = Math.min(0.6, frames(run.preset)) - 0.02;
            // (a turn that reaches the shot's next cut, or comes within the bar of it a cut-in runs on over, is not
            // the shot that cut goes to: the two would be one hold)
            const line = timeline();
            for (const p of tries) {
              if (frames(p) < want) continue;
              for (let bars of [...new Set([end - c, TURN_BARS.least])]) {
                let cutAt = c + bars; while (cutAt <= b1 && line.get(cutAt) === run.preset) cutAt++;
                // (where the band drives, no scrap of the shot left between the turn and that cut: under a phrase of
                // it, the turn runs on to the cut where it may, a quarter over its cap at the most, or is not taken)
                if (cap < classCap && cutAt - (c + bars) > 1 && cutAt - (c + bars) < TURN_BARS.least) {
                  let free = seconds(c, cutAt) <= cap * 1.25;
                  for (let b = c + bars; b < cutAt; b++) if (kept.has(b)) free = false;
                  if (!free) continue;
                  bars = cutAt - c;
                }
                if (cutAt - (c + bars) <= 1 && p === line.get(cutAt)) continue;
                // (nor the mirror of the shot the cut after it goes to: a corner never flips to the other)
                if (MIRROR[p] && MIRROR[p] === line.get(cutAt)) continue;
                const turn: BandShotAsked = { bar: c, bars, preset: p, rank: 0, note: `the ${p} shot: the ${run.preset} shot had held ${Math.round(seconds(start, c))} s (${cap < classCap ? `the band driving: ${cap} s` : `HOLD ${cap} s`})` };
                turns.push(turn);
                if (WIDE.has(run.preset) && !WIDE.has(p) && wideShare() < SPLIT.turns) { turns.pop(); continue; }
                placed = turn; break;
              }
              if (placed) break;
            }
            if (placed) break;
          }
          if (!placed) break;
          lastTurn = placed.preset;
          start = placed.bar + placed.bars;
        }
      };
      // where the band drives first: what the wide shot's floor leaves for turns goes to the loud passages before the
      // quiet ones (The Metal's wide shot sits on its floor: a turn in its hushed interlude had left its chorus none);
      // then, with those turns in, the class's cap over everything (a song the band never drives is written as before)
      if (drives) for (const run of runsOf(true)) breakUp(run);
      for (const run of runsOf(false)) breakUp(run);
      holdTurns = turns;
    }
    let prev: string | null = null, toward = 0, pushed = false, landings = 0;
    for (const { f, s } of order) {
      const use = f.looks[s.look];
      const lib = LOOK_BY_ID[use.look];
      const cam = (use.camera ?? lib?.camera)!;
      const preset = asked.get(s);
      if (!preset) { shots.set(s, { creeps: [], dissolve: false }); continue; }   // a hold, or a one-bar section, keeps the shot
      const cut = preset !== prev;
      const dissolve = cut && prev !== null && (song.cls === "still" || song.cls === "slow" || DISSOLVE_INTO.has(use.look));
      const build = f.fn === "build" && s === f.sections[f.sections.length - 1];
      // (a drop by its passage's name or by the look it wears: a reading may call a drop a chorus)
      const payoff = (f.fn === "drop" || lib?.tags.fns?.[0] === "drop" || pushed) && s === f.sections[0] && s.bars >= 4 && !dissolve && cam.creep && (cut || pushed);
      const shot: { cut?: Record<string, unknown>; creeps: Record<string, unknown>[]; dissolve: boolean } = { creeps: [], dissolve };
      // (a pull-back covers what the camera can travel in two bars: it lands that close, or opens out that far)
      const back = payoff ? Math.floor(Math.min(0.2, can(preset, s.bar, s.bar + 2)) * 100) / 100 : 0;
      if (cut) shot.cut = { bar: s.bar, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "cut", preset, dissolve: dissolve ? SOFT : 0, ...(payoff ? { toward: back, roll: landings++ % 2 ? -ROLL : ROLL } : {}) }, duration_beats: 0, note: `shot: ${preset}${payoff ? ", landing close and a little off level" : ""}${held.has(s) ? HELD : ""}` };
      if (payoff) {
        // the pull-back: out toward the shot's own place over the first two bars, leaving on the downbeat with the lights
        toward = cut ? 0 : r2(Math.max(0, toward - back));
        shot.creeps.push({ ...creep(s.bar + 2, preset, toward, beats(s.bar, s.bar + 2), "pulling back and levelling as it lands"), params: { move: "creep", preset, toward, roll: 0 } });
        // (a long payoff creeps on in afterwards, from a bar after the pull-back)
        if (s.bars >= 10) { toward = r2(toward + 0.14); shot.creeps.push(creep(s.bar + s.bars - 1, preset, toward, beats(s.bar + 3, s.bar + s.bars - 1), "creeping in")); }
      } else if (build && cam.creep && s.bars >= 3) {
        // the push-in: the whole build, from a bar after its cut (from its downbeat where it keeps the shot), or from a
        // bar after the cut back from a turn that broke a long hold in it (HOLD)
        const after = Math.max(s.bar + (cut ? 1 : 0), ...holdTurns.filter((t) => t.bar >= s.bar && t.bar < s.bar + s.bars).map((t) => t.bar + t.bars + 1));
        const n = beats(after, s.bar + s.bars - 1);
        toward = Math.floor(Math.min(0.3, (cut ? 0 : toward) + can(preset, after, s.bar + s.bars - 1)) * 100) / 100;
        shot.creeps.push(creep(s.bar + s.bars - 1, preset, toward, n, "pushing in through the build"));
      } else {
        // a section that keeps the shot creeps on, in and back out by turns; the creep leaves a bar after the cut (the
        // shot settles first; a lead-in's bars are shorter than they count)
        const next = cut ? 0.12 : toward > 0.06 ? 0 : 0.14;
        if (cam.creep && s.bars >= 4) {
          // (as far as the camera can go in the bars: a shot farther from what it looks at, the aerial's, travels more
          // metres for the same share)
          const from = cut ? 0 : toward, room = Math.floor(can(preset, s.bar + 1, s.bar + s.bars - 1) * 100) / 100;
          toward = Math.abs(next - from) > room ? r2(from + Math.sign(next - from) * room) : next;
          shot.creeps.push(creep(s.bar + s.bars - 1, preset, toward, beats(s.bar + 1, s.bar + s.bars - 1), toward > from ? "creeping in" : "easing back out"));
        }
        else if (cut) toward = 0;
      }
      shots.set(s, shot);
      prev = preset;
      // a build's push-in is paid off by the next passage with room for it (a one-bar hole between keeps the shot)
      pushed = build && cam.creep === true && s.bars >= 3;
    }
  }
  const camera: Record<string, unknown>[] = [];
  /** the level each section's look gives the wall (for a lift over it) */
  const wallLevel = new Map<FragSection, number>();

  for (const f of frags) {
    for (const [k, v] of Object.entries(f.spend) as [keyof Spend, number][]) spend[k] += v;
    // the fragment's programmes, renamed into the sheet's namespace
    const local = new Map<string, string>();
    for (const [n, p] of Object.entries(f.programmes)) local.set(n, name(n, p));
    for (const s of f.sections) {
      const shot = shots.get(s)!;
      if (shot.cut) camera.push(shot.cut);
      camera.push(...shot.creeps);
      const own = f.looks[s.look];
      // (where the lead is handed over, reading/handover.ts: the look's lead keys play the part it is handed to)
      const handed = opt.leadAt?.(s.bar, s.bars);
      const use: LookUse = { ...own, camera: undefined, ...(handed ? { lead: handed.lane } : {}) };
      const songHere = handed ? { ...song, lead: handed } : song;
      const lib = LOOK_BY_ID[use.look];
      if (!lib) throw new Error(`${f.treatment}: no library look "${use.look}"`);
      const key = `${use.look}|${JSON.stringify({ ...use, look: undefined })}`;
      if (!lookName.has(key)) {
        const base = use.look + (Object.keys(use).length > 1 ? `.${tag(use)}` : "");
        lookName.set(key, base);
        const res = resolveLook(lib, use, songHere, cast, report, rare, takenWalls, keptWalls);
        // a use that lends rows to a beam design: the same look without the loan, resolved beside it (its wall picks
        // on copies, so nothing of the show's is taken twice), is what a restore or a relight gives those rows back
        if (use.lent?.length) {
          const roles = Object.fromEntries(Object.entries(use.roles ?? {}).filter(([ref]) => !use.lent!.includes(ref.split(/[#:]/)[0] as RoleRef)));
          const plain = resolveLook(lib, { ...use, roles, lent: undefined }, songHere, cast, [], { ...rare }, new Set(takenWalls), new Map(keptWalls)).look.roles as Record<string, Record<string, unknown>>;
          res.own = {};
          for (const ref of use.lent) for (const t of bindRef(cast, ref)) res.own[t.selector] = plain[t.selector] ?? { intensity: 0 };
        }
        resolved.set(key, res);
        looks[base] = { ...res.look, note: `${lib.id}: ${lib.tags.note} (from ${lib.tags.from.map((x) => `${x.sheet}${x.looks ? ` ${x.looks.join("/")}` : ""}`).join("; ")})` };
      }
      const res = resolved.get(key)!;
      const progs: Record<string, string[]> = {};
      const add = (sel: string, entry: string) => { (progs[sel] ??= []).push(entry); };
      // a dissolving cut: the look's wall changes on beat 2, once the dissolve is over
      let rigLook = lookName.get(key)!;
      if (shot.dissolve && res.look.wall) {
        const quiet = `${rigLook}.after`;
        if (!looks[quiet]) { const { wall: _w, ...rest } = looks[rigLook]; looks[quiet] = rest; }
        rigLook = quiet;
        add("wall", name(`wall-after-${lookName.get(key)}`, { action: "wall", params: res.look.wall as Record<string, unknown>, beat: 2, duration_beats: res.look.fade as number }));
      }
      // the roles the look holds back: in at their bar (`enter`) or once the growth reaches them (`from`)
      const growth = s.growth ?? 0;
      for (const h of res.held) {
        if (h.from > growth + 1e-9) continue;
        const kLevel = 1 + 0.15 * growth;
        const value = r2(Math.min(1, h.level * kLevel));
        const snap = !!use.snap || h.from > 0;
        const p: RigProgramme = h.laser ? { action: "laser", params: { intensity: value }, duration_beats: snap ? 0 : 2 } : { action: "intensity", params: { value }, duration_beats: snap ? 0 : 2 };
        const pn = name(`${h.laser ? "laser-enter" : "enter"}-${Math.round(value * 100)}${snap ? "-snap" : ""}`, p);
        if (h.at >= s.bars) continue;
        for (const t of bindRef(cast, h.ref)) add(t.selector, h.at ? `${pn}@${h.at}` : pn);
      }
      for (const [ref, list] of Object.entries(s.programmes) as [RoleRef, string[]][]) {
        for (const entry of list) {
          const m = /^(.*?)(@\d+)?$/.exec(entry)!;
          const pn = local.get(m[1]) ?? m[1];
          const prog = programmes[pn];
          const jobs = prog ? jobsAsked(prog.params).filter((j) => j !== "$look") : [];
          for (const t of bindRef(cast, ref)) {
            if (t.cluster && jobs.some((j) => !canDo(cast, t.cluster!, j))) { report.push(`${f.treatment} at bar ${s.bar}: ${t.cluster.name} (${ref}) cannot do ${jobs.join("/")} for ${pn}; skipped there`); continue; }
            // how many heads the cluster has (a pair is two): what a wipe's rate and a crossing front's step are set from
            const heads = t.cluster ? (t.cluster.mirror === "centre" ? t.cluster.members : t.cluster.mirror === "pairs+centre" ? t.cluster.members * 2 - 1 : t.cluster.members * 2) : 1;
            /** a front asked to cross the row in so many beats (`stagger_across`): its step, from the row's heads */
            const front = (params: Record<string, unknown>): Record<string, unknown> => {
              if (typeof params.stagger_across !== "number") return params;
              const { stagger_across, ...rest } = params as { stagger_across: number } & Record<string, unknown>;
              return { ...rest, stagger: r2(stagger_across / Math.max(1, heads - 1)) };
            };
            // a relight: the look's own level for this cluster, back after a design took the phrase (designs.ts)
            if (prog?.params.relight === true) {
              const entry = res.own?.[t.selector] ?? (looks[rigLook].roles as Record<string, Record<string, unknown>>)[t.selector];
              const level = typeof entry?.intensity === "number" ? entry.intensity : 0;
              if (!(level > 0)) continue;
              // (a row of heads: its level, and its colour where the look gives it one; the rig grows a look's level
              // with the section, so a row given back by a cue is given back grown)
              if (t.cluster && t.cluster.cls !== "laser") {
                const grown = r2(Math.min(1, level * (1 + 0.15 * (s.growth ?? 0))));
                add(t.selector, `${name(`relight-${Math.round(grown * 100)}`, { action: "intensity", params: { value: grown }, duration_beats: prog.duration_beats ?? 2, ...(prog.beat ? { beat: prog.beat } : {}) })}${m[2] ?? ""}`);
                if (typeof entry.hex === "string") add(t.selector, `${name(`recolour-${entry.hex.slice(1)}`, { action: "colour", params: { hex: entry.hex }, duration_beats: 0, ...(prog.beat ? { beat: prog.beat } : {}) })}${m[2] ?? ""}`);
                continue;
              }
              add(t.selector, `${name(`relight-${Math.round(level * 100)}`, { action: "laser", params: { intensity: level }, duration_beats: prog.duration_beats ?? 2, ...(prog.beat ? { beat: prog.beat } : {}) })}${m[2] ?? ""}`);
              continue;
            }
            // a restore: the look's own laser entry for this cluster, so a cycle or a motif comes home to the look (not its
            // mask: the mount backs with a stepping beam from the interval the restore lands in)
            if (prog?.params.restore === true) {
              const entry = res.own?.[t.selector] ?? (looks[rigLook].roles as Record<string, Record<string, unknown>>)[t.selector];
              if (!entry) continue;
              let params: Record<string, unknown> = {};
              const laser = t.cluster?.cls === "laser";
              // (a row of heads comes home in its aim alone, a fan with its formation; an entry with no fan of its own
              // comes home level, since the rig takes a missing fan as none)
              for (const k of laser ? ["job", "fan", "spread", "beams", "ring", "roll", "roll_rate", "ripple", "blade", "colours", "hex", "colour_rate", "pan", "tilt", ...SHAPE] : ["job", "fan", "pan", "tilt", ...SHAPE]) if (entry[k] !== undefined) params[k] = entry[k];
              // (a row a beam design opened comes home at the beam the restore names)
              if (!laser && typeof prog.params.angle === "number") params.angle = prog.params.angle;
              if (!Object.keys(params).length) continue;
              // (a staggered way home: the front's own parameters ride along)
              for (const k of ["stagger", "stagger_across", "stagger_order", "stagger_end", "seed"]) if (prog.params[k] !== undefined) params[k] = prog.params[k];
              params = front(params);
              add(t.selector, `${name(`restore-${rigLook}-${t.selector}${params.stagger !== undefined ? `-s${params.stagger}${String(params.stagger_order ?? "")}${params.stagger_end ? "e" : ""}` : ""}`, { action: laser ? "laser" : "aim", params, duration_beats: prog.duration_beats ?? 2, ...(prog.beat ? { beat: prog.beat } : {}) })}${m[2] ?? ""}`);
              continue;
            }
            // the library's other placeholders, each filled in for this cluster: a pose that keeps the mount where its
            // look put it (`job: "$look"`, so a sweep leans and crosses the fans without sending them elsewhere), a wipe
            // across the row in so many beats (`across`: the rate from its heads), a front crossing it (`stagger_across`)
            if (prog && (prog.params.job === "$look" || typeof prog.params.across === "number" || typeof prog.params.stagger_across === "number")) {
              let params: Record<string, unknown> = { ...prog.params };
              let suffix = "";
              if (params.job === "$look") {
                const job = (looks[rigLook].roles as Record<string, Record<string, unknown>>)[t.cluster?.name ?? t.selector]?.job;
                if (typeof job !== "string") continue;
                params.job = job; suffix += `-${job.replace(/[^a-z0-9]+/gi, "-")}`;
              }
              if (typeof params.across === "number") {
                const { across, ...rest } = params as { across: number } & Record<string, unknown>;
                params = { ...rest, rate: r2(heads / Math.max(0.25, across)) }; suffix += `-${heads}`;
              }
              if (typeof params.stagger_across === "number") { params = front(params); suffix += `-m${heads}`; }
              add(t.selector, `${name(`${pn}${suffix}`, { ...prog, params })}${m[2] ?? ""}`);
              continue;
            }
            add(t.selector, `${pn}${m[2] ?? ""}`);
          }
        }
      }
      sections.push({ bar: s.bar, bars: s.bars, look: rigLook, growth: s.growth ?? 0, label: s.label, ...(s.note ? { note: s.note } : {}), programmes: progs });
      const wl = (res.look.wall as { intensity?: number } | undefined)?.intensity;
      if (typeof wl === "number") wallLevel.set(s, wl);
    }
    for (const c of f.cues) {
      // a lift of the wall (`lift`: a fraction over the level its look gave it), back to that level over the cue's
      // beats from half a beat on: the look's own level is the emitter's to know. No wall in the look, no lift
      if (c.roles === "wall" && typeof c.params.lift === "number") {
        const sec = f.sections.find((x) => c.bar >= x.bar && c.bar < x.bar + x.bars);
        const level = sec ? wallLevel.get(sec) : undefined;
        if (level === undefined || !(level > 0)) continue;
        cues.push({ bar: c.bar, beat: c.beat, fixtures: ["wall"], action: "wall", params: { intensity: r2(Math.min(1, level * (1 + c.params.lift))) }, duration_beats: 0, ...(c.note ? { note: c.note } : {}) });
        cues.push({ bar: c.bar, beat: Math.min(c.beat + 0.5, beatsOf(c.bar) + 0.75), fixtures: ["wall"], action: "wall", params: { intensity: level }, duration_beats: c.duration_beats ?? 2 });
        continue;
      }
      cues.push(...bindCue(c, cast, report, f.treatment));
    }
  }
  sections.sort((a, b) => (a.bar as number) - (b.bar as number));
  // the blinders wait aimed at the camera from the first bar, dark, so every hit lands in the lens
  const blinders = bindRef(cast, "blinders").filter((t) => t.cluster && canDo(cast, t.cluster, "blinder")).map((t) => t.selector);
  if (blinders.length) cues.push({ bar: opt.bars[0], beat: 1, fixtures: blinders, action: "aim", params: { job: "blinder", fan: 0, preset: true }, duration_beats: 0, note: "the blinders wait aimed at the camera" });
  cues.sort((a, b) => (a.bar as number) - (b.bar as number) || (a.beat as number) - (b.beat as number));
  // the shots a passage asked for a stretch (a design the roof carries, seen wide), then the crowd camera's one shot
  for (const f of frags) for (const sh of f.shots ?? []) if (!opt.crowd || sh.bar + sh.bars <= opt.crowd.bar || sh.bar >= opt.crowd.bar + opt.crowd.bars) insertShot(camera, sh, beatsOf);
  if (opt.crowd) crowdShot(camera, opt.crowd, beatsOf, spend);
  // the band's shots (rules/shots.ts) over what the sections chose; a quiet song's cuts dissolve
  for (const sh of bandShots) bandShot(camera, sh, beatsOf, song.cls === "still" || song.cls === "slow", opt.bars[1], canCreep);
  // the turns that break a long hold (HOLD), cut in as the band's shots are
  for (const sh of holdTurns) bandShot(camera, sh, beatsOf, song.cls === "still" || song.cls === "slow", opt.bars[1], canCreep);
  camera.sort((a, b) => (a.bar as number) - (b.bar as number) || (a.beat as number) - (b.beat as number));
  const barSeconds = (b: number) => opt.secondsOf?.(b) ?? (beatsOf(b) * 60) / Math.max(40, song.tempo);
  // the whole rig's shots never under the owner's 40 % for a glimpse of the band, on the cuts as they stand
  if (opt.angles) glimpseFloor(camera, { bars: opt.bars, secondsOf: barSeconds, floor: 0.4 });
  // a cutaway comes back somewhere new (RETURNS), every cut in, before the travel (which moves the new shot)
  if (opt.angles && opt.holds !== false && opt.returns !== false) returnSomewhereNew(camera, { bars: opt.bars, secondsOf: barSeconds, seed: song.seed, frames: frameAt, house: Object.keys(cast.frames ?? {}).filter((p) => !(opt.corners === false && CORNERS.includes(p))), keep: frags.flatMap((f) => f.shots ?? []), floor: SPLIT.turns });
  // a still picture travels (STILL, TRAVEL), every cut in: along its track and up or down its crane, the middle shot in
  // and out; before the head-on pairs and the shots again are softened (below), which read where it has travelled
  if (opt.angles && opt.holds !== false && opt.travel !== false) {
    travelShots(camera, { bars: opt.bars, beatsOf, secondsOf: barSeconds, cls: song.cls, seed: song.seed, reach: cast.reach ?? {}, travel: cast.travel ?? {}, pushes: ["mid"], keep: frags.flatMap((f) => f.shots ?? []), reveal: opt.reveal !== false });
  }
  // no move asks for more travel than the camera's speed allows since it last arrived (fitSpeed)
  if (opt.angles && opt.holds !== false && opt.travel !== false) fitSpeed(camera, { bars: opt.bars, beatsOf, secondsOf: barSeconds, reach: cast.reach ?? {}, travel: cast.travel ?? {} });
  // no jump between two head-on shots: a cut from one to the other that would jump dissolves, quickly (HEAD_ON); and
  // a cut to the shot in force, which jumps back from where a creep had taken the camera along the same line (Yellow's
  // wide shot at 1:51, 2026-11-17)
  // (and where a still picture's travel had taken it along its track or up its crane: a creep names where it goes on
  // each, a move that does not name one keeps it; a cut lands on what it names, the preset's own place on the rest)
  let shot = "wide", toward = 0, track = 0, lift = 0;
  for (const c of camera) {
    const p = c.params as Record<string, unknown>;
    const n = (k: string, d: number) => (typeof p[k] === "number" ? (p[k] as number) : d);
    const to = String(p.preset), there = n("toward", 0);
    if (p.move !== "cut") { if (to === shot) { toward = there; track = n("track", track); lift = n("lift", lift); } continue; }
    if (!((p.dissolve as number) > 0)) {
      if (to === shot && opt.angles && opt.holds !== false && (Math.abs(there - toward) > 0.005 || Math.abs(n("track", 0) - track) > 0.005 || Math.abs(n("lift", 0) - lift) > 0.005)) { p.dissolve = QUICK_DISSOLVE; c.note = `${c.note ?? `shot: ${to}`} (a quick dissolve: the ${to} shot again, from where its creep had taken it)`; }
      else if (to !== shot && HEAD_ON.has(to) && HEAD_ON.has(shot)) { p.dissolve = QUICK_DISSOLVE; c.note = `${c.note ?? `shot: ${to}`} (a quick dissolve: ${shot} and ${to} look along one line)`; }
    }
    shot = to; toward = there; track = n("track", 0); lift = n("lift", 0);
  }
  // the library's own placeholders (a way home, a pose in the look's place, a wipe's span) were resolved per cluster
  // above; the unresolved originals are not the rig's to read
  for (const [n, p] of Object.entries(programmes)) if (p.params.restore === true || p.params.relight === true || p.params.job === "$look" || p.params.across !== undefined || p.params.stagger_across !== undefined) delete programmes[n];
  // the roles cast after the tours (cast.ts LATE): a sheet that never lights one carries no entry for it
  const late = LATE.flatMap((r) => bindRef(cast, r, true)).map((t) => t.cluster!.name);
  const mine = (sel: string) => late.find((c) => sel === c || sel === `cluster:${c}` || sel.startsWith(`cluster:${c}:`));
  const used = new Set<string>();
  for (const l of Object.values(looks)) for (const [sel, e] of Object.entries((l.roles ?? {}) as Record<string, Record<string, unknown>>)) { const c = mine(sel); if (c && Object.keys(e).some((k) => k !== "intensity" || (e.intensity as number) > 0)) used.add(c); }
  for (const s of sections) for (const sel of Object.keys(s.programmes as Record<string, string[]>)) { const c = mine(sel); if (c) used.add(c); }
  for (const c of cues) for (const sel of (c.fixtures as string[]) ?? []) { const m = mine(sel); if (m) used.add(m); }
  for (const l of Object.values(looks)) for (const sel of Object.keys((l.roles ?? {}) as Record<string, unknown>)) { const c = mine(sel); if (c && !used.has(c)) delete (l.roles as Record<string, unknown>)[sel]; }
  const sheet: Record<string, unknown> = {
    track: opt.track, map: opt.map, scene: cast.scene,
    ...(opt.tour ? { tour: opt.tour } : {}),
    planner: { name: "refract-library", version: LIBRARY_VERSION, seed: song.seed, class: song.cls, palette: song.palette.name },
    ...(opt.grid ? { grid: opt.grid } : {}),
    bars: opt.bars,
    comment: opt.comment ?? "",
    look: { haze: 0.03, haze_noise: { amount: 0.6, scale: 7, wind: [0.5, 0.1, 0.3] }, bloom: 0.5, exposure: 1, power: 40, laser_power: LASER_POWER[song.cls], phase_g: 0.3, dissolve: 0 },
    ledger: spend,
    looks, programmes, sections, cues, camera,
  };
  return { sheet, report, spend };
}

/** The crowd camera looking up at the full rig for a phrase (the rules choose where: the climax): a cut in on its
 *  downbeat and a cut back to the shot it left, at its own place, as it ends; the camera's moves that would travel
 *  inside it or after it in the same passage are dropped, so the shot holds until the next section's cut (a creep
 *  after it would drag whatever stares into the lens along with it: Sk8er Boi's last drop). A next cut a bar after
 *  its end takes it on to there, as a band shot's does: no shot is left a bar long (the Seatbelts' Rain, 2026-11-17:
 *  the cut back and the next section's cut a bar apart, that one moved onto the music half a bar sooner, a shot of
 *  0.8 s between). */
export function crowdShot(camera: Record<string, unknown>[], crowd: { bar: number; bars: number }, beatsOf: (bar: number) => number, spend: Spend): void {
  const phrase = crowd.bar + crowd.bars;
  const next = camera.filter((c) => (c.params as Record<string, unknown>).move === "cut" && (c.bar as number) >= phrase).sort((a, b) => (a.bar as number) - (b.bar as number) || (a.beat as number) - (b.beat as number))[0];
  const end = next && (next.bar as number) === phrase + 1 ? phrase + 1 : phrase;
  /** the bar a move leaves from: its arrival less its beats */
  const leaves = (c: Record<string, unknown>): number => { let bar = c.bar as number, beats = ((c.beat as number) - 1) - ((c.duration_beats as number) ?? 0); while (beats < 0) { bar--; beats += beatsOf(bar); } return bar; };
  camera.sort((a, b) => (a.bar as number) - (b.bar as number) || (a.beat as number) - (b.beat as number));
  const before = camera.filter((c) => (c.params as Record<string, unknown>).move === "cut" && (c.bar as number) <= crowd.bar).pop();
  const preset = (before?.params as Record<string, unknown> | undefined)?.preset ?? "wide";
  const cutAtEnd = camera.some((c) => (c.params as Record<string, unknown>).move === "cut" && c.bar === end);
  for (let i = camera.length - 1; i >= 0; i--) {
    const c = camera[i];
    const at = c.bar as number;
    const move = (c.params as Record<string, unknown>).move;
    const inside = move === "cut" ? at >= crowd.bar && at < end : leaves(c) < end && at >= crowd.bar;
    if (!inside) continue;
    camera.splice(i, 1);
  }
  camera.push({ bar: crowd.bar, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "cut", preset: "crowd", dissolve: 0 }, duration_beats: 0, note: "the crowd looks up at the full rig (the song's one extreme shot)" });
  if (!cutAtEnd) camera.push({ bar: end, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "cut", preset, dissolve: 0 }, duration_beats: 0, note: `back to the ${preset} shot` });
  spend.extremeCamera += 1;
}

/** A stretch a passage asked to be seen from another preset (a design the roof carries, seen wide): a cut in on its
 *  downbeat and a cut back to the shot it left as it ends, the camera's moves that would travel inside it dropped; no
 *  cut where the shot in force is already that preset, and the stretch ends at the next section's own cut. A section's
 *  cut on that downbeat gives way (its shot is the one cut back to). */
function insertShot(camera: Record<string, unknown>[], sh: { bar: number; bars: number; preset: string; note?: string }, beatsOf: (bar: number) => number): void {
  camera.sort((a, b) => (a.bar as number) - (b.bar as number) || (a.beat as number) - (b.beat as number));
  const cuts = camera.filter((c) => (c.params as Record<string, unknown>).move === "cut");
  const before = cuts.filter((c) => (c.bar as number) <= sh.bar).pop();
  const preset = (before?.params as Record<string, unknown> | undefined)?.preset ?? "wide";
  if (preset === sh.preset) return;
  // (a section's own cut on the stretch's downbeat: the stretch takes it, and cuts back to its shot)
  for (const c of cuts) if (c.bar === sh.bar && c.beat === 1) camera.splice(camera.indexOf(c), 1);
  const next = cuts.find((c) => (c.bar as number) > sh.bar);
  const end = Math.min(sh.bar + sh.bars, (next?.bar as number | undefined) ?? Infinity);
  if (end - sh.bar < 2) return;
  const leaves = (c: Record<string, unknown>): number => { let bar = c.bar as number, beats = ((c.beat as number) - 1) - ((c.duration_beats as number) ?? 0); while (beats < 0) { bar--; beats += beatsOf(bar); } return bar; };
  for (let i = camera.length - 1; i >= 0; i--) {
    const c = camera[i];
    if ((c.params as Record<string, unknown>).move === "cut") continue;
    if (leaves(c) < end && (c.bar as number) >= sh.bar) camera.splice(i, 1);
  }
  camera.push({ bar: sh.bar, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "cut", preset: sh.preset, dissolve: 0 }, duration_beats: 0, note: sh.note ?? `shot: ${sh.preset} for what carries the phrase` });
  if (!(next && next.bar === end)) camera.push({ bar: end, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "cut", preset, dissolve: 0 }, duration_beats: 0, note: `back to the ${preset} shot` });
}

/** A band shot (rules/shots.ts): a cut to its preset on its downbeat and a cut back to the shot it left as it ends,
 *  or sooner at the next cut (a shot of two bars at the least, or none). No shot between is left a bar long: a cut a bar
 *  before the band shot gives it that downbeat, and a next cut a bar after its end takes it on to there. A cut on the
 *  band shot's downbeat gives way (its shot is the one cut back to, its dissolve this one's); the camera's moves that
 *  would travel inside the shot are dropped, and one already travelling into it arrives as it starts, that much less far
 *  in; the first after the cut back goes only as far as it can from there (`can`: a fraction of the preset's reach between
 *  two bars). `soft`: a quiet song's cuts dissolve; `lastBar`: the song's last, where a cut back can still land.
 *  Whether it was cut in. */
export function bandShot(camera: Record<string, unknown>[], sh: BandShotAsked, beatsOf: (bar: number) => number, soft = false, lastBar = Infinity, can: (preset: string, from: number, to: number) => number = () => Infinity): boolean {
  const P = (c: Record<string, unknown>) => c.params as Record<string, unknown>;
  camera.sort((a, b) => (a.bar as number) - (b.bar as number) || (a.beat as number) - (b.beat as number));
  const cuts = camera.filter((c) => P(c).move === "cut");
  const last = cuts.filter((c) => (c.bar as number) < sh.bar).pop();
  const want = sh.bar + sh.bars;
  if (last && (last.bar as number) === sh.bar - 1 && last.beat === 1 && P(last).preset !== "crowd") sh = { ...sh, bar: sh.bar - 1 };
  const here = cuts.filter((c) => c.bar === sh.bar && c.beat === 1);
  const before = cuts.filter((c) => (c.bar as number) < sh.bar).pop();
  const next = cuts.find((c) => (c.bar as number) > sh.bar);
  const end = next && (next.bar as number) - want < 2 ? (next.bar as number) : want;
  const backTo = String(P(here[0] ?? before ?? { params: { preset: "wide" } }).preset ?? "wide");
  if (end - sh.bar < 2 || end > lastBar || backTo === sh.preset) return false;
  /** the beats from (bar, beat) back to a bar's downbeat, or on to it */
  const beatsBetween = (fromBar: number, fromBeat: number, toBar: number): number => { let n = -(fromBeat - 1); for (let b = fromBar; b < toBar; b++) n += beatsOf(b); return n; };
  const leaves = (c: Record<string, unknown>): [number, number] => { let bar = c.bar as number, beats = ((c.beat as number) - 1) - ((c.duration_beats as number) ?? 0); while (beats < 0) { bar--; beats += beatsOf(bar); } return [bar, beats + 1]; };
  for (let i = camera.length - 1; i >= 0; i--) {
    const c = camera[i];
    if (P(c).move === "cut") continue;
    const at = c.bar as number;
    if (at < sh.bar) continue;
    const [lb, lbeat] = leaves(c);
    if (lb >= end) continue;
    if (lb >= sh.bar) { camera.splice(i, 1); continue; }
    // travelling into the shot: it arrives as the shot starts, as far in as it got by then
    const was = (c.duration_beats as number) ?? 0, now = beatsBetween(lb, lbeat, sh.bar);
    if (now >= was) continue;
    if (now < 1) { camera.splice(i, 1); continue; }
    const toward = typeof P(c).toward === "number" ? (P(c).toward as number) : 0;
    camera[i] = { ...c, bar: sh.bar, beat: 1, duration_beats: now, params: { ...P(c), toward: Math.round(toward * (now / was) * 100) / 100 }, note: `${c.note ?? "a creep"} (cut short by the band's shot)` };
  }
  const dissolve = Math.max(soft ? SOFT : 0, ...here.map((c) => (P(c).dissolve as number) ?? 0));
  // back where the shot it left had got to: a landing's place (the cut given way) or the last creep's (a push-in
  // through a build its drop pulls back from)
  const moves = camera.filter((c) => (c.bar as number) <= sh.bar && !here.includes(c)).sort((a, b) => (a.bar as number) - (b.bar as number) || (a.beat as number) - (b.beat as number));
  const at = here[0] ?? moves[moves.length - 1];
  const place: Record<string, unknown> = at && typeof P(at).toward === "number" && (P(at).toward as number) > 0 ? { toward: P(at).toward, ...(here[0] && typeof P(here[0]).roll === "number" ? { roll: P(here[0]).roll } : {}) } : {};
  for (const c of here) camera.splice(camera.indexOf(c), 1);
  camera.push({ bar: sh.bar, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "cut", preset: sh.preset, dissolve }, duration_beats: 0, note: `shot: ${sh.note}` });
  if (!(next && next.bar === end)) {
    camera.push({ bar: end, beat: 1, fixtures: ["camera"], action: "camera", params: { move: "cut", preset: backTo, dissolve: soft ? SOFT : 0, ...place }, duration_beats: 0, note: `back to the ${backTo} shot` });
    // the first creep after it starts from there, and has only its own bars to travel in
    const after = camera.filter((c) => P(c).move !== "cut" && (c.bar as number) > end && (next === undefined || (c.bar as number) <= (next.bar as number))).sort((a, b) => (a.bar as number) - (b.bar as number))[0];
    if (after && P(after).preset === backTo && typeof P(after).toward === "number") {
      const from = typeof place.toward === "number" ? (place.toward as number) : 0, to = P(after).toward as number, room = can(backTo, Math.max(end, leaves(after)[0]), after.bar as number);
      if (Math.abs(to - from) > room) after.params = { ...P(after), toward: Math.round((from + Math.sign(to - from) * Math.floor(room * 100) / 100) * 100) / 100 };
    }
  }
  return true;
}

/** The whole rig's shots never under the owner's 40 % (`floor`; WIDE: the wide one and the balcony's corners) for a glimpse
 *  of the band (rules/shots.ts, moment 8: the least wanted): on the cuts as they stand, every shot cut in (a band shot or
 *  a turn takes the bar before it or runs on to a cut a bar after it, no shot left a bar long, which the plan's own count
 *  does not see: Losing My Religion at one seed came to 36.8 %), the glimpses go, the latest first, each with its cut
 *  back, until the floor holds. Returns how many went. */
export function glimpseFloor(camera: Record<string, unknown>[], t: { bars: [number, number]; secondsOf: (bar: number) => number; floor: number }): number {
  const P = (c: Record<string, unknown>) => c.params as Record<string, unknown>;
  const [b0, b1] = t.bars;
  const at = new Map<number, number>();
  let secs = 0;
  for (let b = b0; b <= b1 + 1; b++) { at.set(b, secs); secs += t.secondsOf(b); }
  const timeOf = (bar: number) => at.get(Math.max(b0, Math.min(b1 + 1, bar)))!;
  const share = () => {
    const cuts = camera.filter((c) => P(c).move === "cut").sort((a, b) => (a.bar as number) - (b.bar as number) || ((a.beat as number) ?? 1) - ((b.beat as number) ?? 1));
    let wide = 0, preset = "wide", from = b0;
    for (const c of cuts) { const bar = c.bar as number; if (WIDE.has(preset)) wide += timeOf(bar) - timeOf(from); preset = String(P(c).preset); from = bar; }
    if (WIDE.has(preset)) wide += timeOf(b1 + 1) - timeOf(from);
    return wide / Math.max(1e-6, timeOf(b1 + 1) - timeOf(b0));
  };
  let gone = 0;
  while (share() < t.floor) {
    const cuts = camera.filter((c) => P(c).move === "cut").sort((a, b) => (a.bar as number) - (b.bar as number));
    const k = cuts.map((c, i) => [c, i] as const).filter(([c]) => /^shot: a glimpse/.test(String(c.note ?? ""))).pop()?.[1];
    if (k === undefined) break;
    // (its cut back carries the shot it cut away from, or, where it took a section's downbeat, that section's: the shot
    // goes on from the glimpse's bar, a cut there where it is another than the one before)
    const g = cuts[k], back = cuts[k + 1], before = k > 0 ? String(P(cuts[k - 1]).preset) : "wide";
    const returns = !!back && /^back to the /.test(String(back.note ?? ""));
    const to = returns ? String(P(back).preset) : before;
    camera.splice(camera.indexOf(g), 1);
    if (returns) camera.splice(camera.indexOf(back), 1);
    if (to !== before) camera.push({ bar: g.bar, beat: g.beat, fixtures: ["camera"], action: "camera", params: { ...P(back), preset: to }, duration_beats: 0, note: `shot: ${to}` });
    gone++;
  }
  return gone;
}

/** No camera move asks for more travel than the camera's speed (CAMERA_SPEED) allows since the camera last arrived (a
 *  cut, or the move before): the rig starts a move sooner where its beats are too few for its metres, and warns where
 *  that would be before the last arrival (a build's push-in on a balcony's corner, cut short by the drummer's close shot,
 *  asked 8 m in 3.8 s: Amaranth, 2026-11-21). Such a move goes as far as it can in that time, the same way. Returns how
 *  many it shortened. */
export function fitSpeed(camera: Record<string, unknown>[], t: { bars: [number, number]; beatsOf: (bar: number) => number; secondsOf: (bar: number) => number; reach: Record<string, number>; travel: Cast["travel"] }): number {
  const P = (c: Record<string, unknown>) => c.params as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === "number" ? v : d);
  const [b0, b1] = t.bars;
  const first = new Map<number, number>(), at = new Map<number, number>();
  let beats = 0, secs = 0;
  for (let b = b0; b <= b1 + 1; b++) { first.set(b, beats); at.set(b, secs); beats += t.beatsOf(b); secs += t.secondsOf(b); }
  const coord = (c: Record<string, unknown>) => (first.get(c.bar as number) ?? ((c.bar as number) < b0 ? 0 : beats)) + num(c.beat, 1) - 1;
  const secAt = (x: number) => { let bar = b0; for (let b = b0; b <= b1; b++) { if (first.get(b)! <= x + 1e-9) bar = b; else break; } return at.get(bar)! + ((x - first.get(bar)!) / t.beatsOf(bar)) * t.secondsOf(bar); };
  const order = [...camera].sort((a, b) => coord(a) - coord(b) || (P(a).move === "cut" ? 1 : 0) - (P(b).move === "cut" ? 1 : 0));
  let st = { preset: "wide", toward: 0, track: 0, lift: 0 }, last = -Infinity, fitted = 0;
  for (const c of order) {
    const p = P(c), arrive = secAt(coord(c));
    if (p.move === "cut") { st = { preset: String(p.preset), toward: num(p.toward, 0), track: num(p.track, 0), lift: num(p.lift, 0) }; last = arrive; continue; }
    const way = t.travel[String(p.preset)], reach = t.reach[String(p.preset)] ?? 30, C = Math.abs(way?.crane ?? 0);
    const along = (x: number) => (x < 0 ? x * (way?.track?.[0] ?? 0) : x * (way?.track?.[1] ?? 0));
    const same = String(p.preset) === st.preset;
    const from = same ? st : { preset: String(p.preset), toward: 0, track: 0, lift: 0 };
    const to = { preset: String(p.preset), toward: num(p.toward, from.toward), track: num(p.track, same ? from.track : 0), lift: num(p.lift, same ? from.lift : 0) };
    const metres = Math.hypot((to.toward - from.toward) * reach * (1 - Math.min(from.toward, to.toward)), along(to.track) - along(from.track), (to.lift - from.lift) * C);
    const room = arrive - last;
    if (metres > 0.05 && metres / CAMERA_SPEED > room) {
      const f = Math.max(0, (0.95 * CAMERA_SPEED * room) / metres);
      const r = (a: number, b: number) => Math.round((a + (b - a) * f) * 100) / 100;
      c.params = { ...p, toward: r(from.toward, to.toward), ...(p.track !== undefined ? { track: r(from.track, to.track) } : {}), ...(p.lift !== undefined ? { lift: r(from.lift, to.lift) } : {}) };
      c.note = `${c.note ?? "a creep"} (as far as the camera goes since it last arrived)`;
      to.toward = num(P(c).toward, to.toward); to.track = num(P(c).track, to.track); to.lift = num(P(c).lift, to.lift);
      fitted++;
    }
    st = to; last = arrive;
  }
  return fitted;
}

/** A cutaway comes back somewhere new (RETURNS; the owner, 2026-11-21, of the fourth of seven proposals, "lets do 4
 *  next, come back somewhere new"). A director uses a cutaway (the band, the crowd) to change the angle: back from it the
 *  camera goes to another of the house's shots that frames the light as well, not straight back to the one it left
 *  (A, B, C rather than A, B, A: on main then, 683 of 1033 returns went back to the shot they left, 495 of them to the
 *  wide one, which then held again). A return is a cut back (`back to the ...`) after a band shot, the crowd camera's
 *  phrase or a turn (a long hold's break); it goes somewhere new where its picture runs RETURNS.least bars and more,
 *  carries no place of the shot's own (a landing's pull-back, a build's push-in: such a creep on the shot it left
 *  between it and the next cut, or a landing's roll), and crosses no big design's own stretch (`keep`, aimed for the
 *  shot it left). The new shot: one of RETURNS.angles in the seed's order, never the one it left (nor its line of sight,
 *  the wide and the middle shots: HEAD_ON), the cutaway's, the next cut's or the last return's, framing the light at
 *  least as well as a turn must (`frames`: how well a preset frames the light of a bar's section), in the song's order,
 *  and never the wide shot under `floor` of the song's time. The shot it left's creeps in the picture go (the
 *  still picture travels on the new shot, travelShots). Returns how many went somewhere new. */
export function returnSomewhereNew(camera: Record<string, unknown>[], t: { bars: [number, number]; secondsOf: (bar: number) => number; seed: number; frames: (bar: number, preset: string) => number; house: readonly string[]; keep?: readonly { bar: number; bars: number }[]; floor: number }): number {
  const P = (c: Record<string, unknown>) => c.params as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === "number" ? v : d);
  const [b0, b1] = t.bars;
  const at = new Map<number, number>();
  let secs = 0;
  for (let b = b0; b <= b1 + 1; b++) { at.set(b, secs); secs += t.secondsOf(b); }
  const timeOf = (bar: number) => at.get(Math.max(b0, Math.min(b1 + 1, bar)))!;
  camera.sort((a, b) => (a.bar as number) - (b.bar as number) || num(a.beat, 1) - num(b.beat, 1) || (P(a).move === "cut" ? 1 : 0) - (P(b).move === "cut" ? 1 : 0));
  const cuts = camera.filter((c) => P(c).move === "cut");
  const cutaway = (c: Record<string, unknown>) => { const p = String(P(c).preset); return /^close-/.test(p) || ["band-left", "band-right", "pit", "wing-left", "wing-right", "reverse", "crowd"].includes(p) || /had held/.test(String(c.note ?? "")); };
  /** the wide shot's share of the song's time as the cuts stand */
  const wideShare = () => {
    let wide = 0, preset = "wide", from = b0;
    for (const c of cuts) { const bar = c.bar as number; if (WIDE.has(preset)) wide += timeOf(bar) - timeOf(from); preset = String(P(c).preset); from = bar; }
    if (WIDE.has(preset)) wide += timeOf(b1 + 1) - timeOf(from);
    return wide / Math.max(1e-6, timeOf(b1 + 1) - timeOf(b0));
  };
  const keep = t.keep ?? [];
  type Ret = { c: Record<string, unknown>; i: number; left: string; away: string; next: string | null; from: number; to: number };
  const rets: Ret[] = [];
  cuts.forEach((c, i) => {
    if (!/^back to the /.test(String(c.note ?? "")) || i === 0 || !cutaway(cuts[i - 1])) return;
    const left = i >= 2 ? String(P(cuts[i - 2]).preset) : "wide";
    if (String(P(c).preset) !== left || !t.house.includes(left)) return;
    const from = c.bar as number, to = i + 1 < cuts.length ? (cuts[i + 1].bar as number) : b1 + 1;
    // (a cut back pushed in from a creep before the cutaway is no place of its own: the new shot lands on its own)
    if (to - from < RETURNS.least || P(c).roll !== undefined) return;
    // (a place of the shot's own in the picture: a build's push-in, a landing's pull-back; or a design's own stretch)
    if (camera.some((m) => P(m).move !== "cut" && (m.bar as number) > from && (m.bar as number) <= to && P(m).preset === left && /pushing in through the build|pulling back|landing/.test(String(m.note ?? "")))) return;
    if (keep.some((k) => k.bar < to && from < k.bar + k.bars)) return;
    rets.push({ c, i, left, away: String(P(cuts[i - 1]).preset), next: i + 1 < cuts.length ? String(P(cuts[i + 1]).preset) : null, from, to });
  });
  const chosen = new Map<number, string>();
  let moved = 0;
  // (in the song's order: a return whose shot before the cutaway went somewhere new itself may be new already)
  for (const r of rets) {
    r.left = r.i >= 2 ? String(P(cuts[r.i - 2]).preset) : "wide";
    if (String(P(r.c).preset) !== r.left) continue;
    // how well it frames the picture's light: its first bar and every fourth after it
    const bars: number[] = []; for (let b = r.from; b < r.to; b += 4) bars.push(b);
    const want = Math.min(0.6, Math.min(...bars.map((b) => t.frames(b, r.left)))) - 0.02;
    const lastBefore = [...chosen.values()].pop();
    const k = hashKey(t.seed, `return@${r.from}`) % RETURNS.angles.length;
    const tries = [...RETURNS.angles.slice(k), ...RETURNS.angles.slice(0, k)].filter((p) => t.house.includes(p) && p !== r.left && p !== r.away && p !== r.next && p !== lastBefore && p !== MIRROR[r.left] && p !== MIRROR[r.away] && (r.next === null || p !== MIRROR[r.next]) && !(HEAD_ON.has(r.left) && HEAD_ON.has(p)));
    for (const p of tries) {
      if (Math.min(...bars.map((b) => t.frames(b, p))) < want) continue;
      const was = { ...P(r.c) };
      r.c.params = { move: "cut", preset: p, dissolve: num(was.dissolve, 0) };
      if (WIDE.has(r.left) && !WIDE.has(p) && wideShare() < t.floor) { r.c.params = was; continue; }
      r.c.note = `back somewhere new: the ${p} shot (the ${r.left} shot before the ${r.away === "crowd" ? "crowd's" : /^close-/.test(r.away) ? "close" : r.away} one)`;
      // the shot it left's own creeps in the picture go: the new shot travels on its own (travelShots)
      for (let j = camera.length - 1; j >= 0; j--) { const m = camera[j]; if (P(m).move !== "cut" && P(m).preset === r.left && (m.bar as number) > r.from && (m.bar as number) <= r.to) camera.splice(j, 1); }
      chosen.set(r.from, p); moved++;
      break;
    }
  }
  return moved;
}

/** A still picture travels (STILL, TRAVEL; the owner, 2026-11-21: "we don't want to jump around TOO much so that we can
 *  still see the cool shows fully, but we also don't want to just sit on a static camera for 20-30 seconds"). Over every
 *  picture on a preset the scene lets travel (a dolly track, a crane: rig/src/rig.ts CameraPreset) or one in `pushes`
 *  (the middle shot, which pushes in and back out), a stretch no visible move covers (a creep of under TRAVEL.faint
 *  metres is still, and gives way to the moves) that runs past STILL seconds is filled with moves of a phrase each,
 *  from a bar after the cut (or on from the move before) to a bar before the next cut: along the track toward its
 *  farther end and up or down the crane by turns (the seed picks which comes first), as far as the class's speed
 *  carries it in the move's bars. Each move names where the camera is on all three (`toward`, `track`, `lift`), so a
 *  push in after it keeps where it travelled. A passage's own stretch (`keep`: a big design seen from the shot, aimed
 *  for its own place) takes no move, and the camera is back on its own place by its first bar. Returns how many moves
 *  it made. */
export function travelShots(camera: Record<string, unknown>[], t: { bars: [number, number]; beatsOf: (bar: number) => number; secondsOf: (bar: number) => number; cls: Cls; seed: number; reach: Record<string, number>; travel: Cast["travel"]; pushes?: readonly string[]; keep?: readonly { bar: number; bars: number }[]; reveal?: boolean }): number {
  const P = (c: Record<string, unknown>) => c.params as Record<string, unknown>;
  const num = (v: unknown, d: number) => (typeof v === "number" ? v : d);
  const [b0, b1] = t.bars;
  // the beats from the window's first downbeat, and the seconds at each bar's
  const first = new Map<number, number>(), at = new Map<number, number>();
  let beats = 0, secs = 0;
  for (let b = b0; b <= b1 + 1; b++) { first.set(b, beats); at.set(b, secs); beats += t.beatsOf(b); secs += t.secondsOf(b); }
  const end = first.get(b1 + 1)!;
  const coord = (c: Record<string, unknown>) => (first.get(c.bar as number) ?? (((c.bar as number) < b0) ? 0 : end)) + num(c.beat, 1) - 1;
  const barOf = (x: number) => { let bar = b0; for (let b = b0; b <= b1 + 1; b++) { if (first.get(b)! <= x + 1e-9) bar = b; else break; } return bar; };
  const secAt = (x: number) => { const bar = Math.min(b1, barOf(x)); return at.get(bar)! + ((x - first.get(bar)!) / t.beatsOf(bar)) * t.secondsOf(bar); };
  camera.sort((a, b) => (a.bar as number) - (b.bar as number) || num(a.beat, 1) - num(b.beat, 1));
  const cuts = camera.filter((c) => P(c).move === "cut");
  const drop = new Set<Record<string, unknown>>(), add: Record<string, unknown>[] = [];
  for (const [i, cut] of cuts.entries()) {
    const preset = String(P(cut).preset), way = t.travel[preset], reach = t.reach[preset] ?? 30;
    const kinds = [...(way?.track && way.track[0] + way.track[1] > 0 ? ["track"] : []), ...(way?.crane ? ["lift"] : [])];
    if (!kinds.length && (t.pushes ?? []).includes(preset)) kinds.push("push");
    if (!kinds.length) continue;
    const x0 = coord(cut), x1 = i + 1 < cuts.length ? coord(cuts[i + 1]) : end;
    if (x1 <= x0) continue;
    // where the camera is: a fraction of the way in, along the track (metres from its own place, signed), up the crane
    const [L0, L1] = way?.track ?? [0, 0], C = Math.abs(way?.crane ?? 0);
    const metres = (track: number) => (track < 0 ? track * L0 : track * L1);
    let st = { toward: num(P(cut).toward, 0), track: num(P(cut).track, 0), lift: num(P(cut).lift, 0) };
    const after = (s: typeof st, c: Record<string, unknown>) => ({ toward: num(P(c).toward, s.toward), track: num(P(c).track, s.track), lift: num(P(c).lift, s.lift) });
    const apart = (a: typeof st, b: typeof st) => Math.hypot((a.toward - b.toward) * reach, metres(a.track) - metres(b.track), (a.lift - b.lift) * C);
    const creeps = camera.filter((c) => P(c).move !== "cut" && P(c).preset === preset && coord(c) > x0 + 1e-9 && coord(c) <= x1 + 1e-9).map((c) => ({ c, arrive: coord(c), leave: coord(c) - num(c.duration_beats, 0) }));
    // each creep's travel from where the one before left the camera: under TRAVEL.faint metres, it is still
    // (and a creep the rig lengthens to the camera's speed, a push-in written faster than the camera goes, leaves sooner
    // than its beats say: the stretch before it ends there, or the travel would leave it no room: Amaranth's build at
    // bar 80 on the corner, 2026-11-21)
    { let s = st; for (const k of creeps) {
      const n = after(s, k.c), m = apart(s, n);
      (k as { faint?: boolean }).faint = m < TRAVEL.faint;
      const need = (1.1 * m) / CAMERA_SPEED;
      let lv = k.leave; while (secAt(k.arrive) - secAt(lv) < need && lv > x0) lv -= 0.25;
      k.leave = Math.max(x0, lv);
      s = n;
    } }
    // the bars a passage keeps for a big design of its own seen from the shot (`keep`: its stretch, the beams aimed for
    // the shot's own place, every lit shaft 2.5 m from the lens at the least, rig/src/generated.test.ts; Children's tent
    // passed 0.9 m from the wide shot 3.5 m along its track): no move there, and the camera back on its own place along
    // the track and the crane by the stretch's first bar
    const endBar = Math.min(barOf(x1 + 1e-9), b1 + 1);
    const kept = (b: number) => (t.keep ?? []).some((k) => b >= k.bar && b < k.bar + k.bars);
    const keptFrom = (b: number) => { for (let x = b; x < endBar; x++) if (kept(x)) return true; return false; };
    /** the moves over a run of bars no design keeps, from `s0`; `homeBy`: the run ends home (a design's stretch after it) */
    const run = (sb: number, eb: number, s0: typeof st, homeBy: boolean, reveal = false): { s: typeof st; made: number } | null => {
      const n = eb - sb;
      let longest = 0; for (let x = sb; x < eb; x++) longest = Math.max(longest, t.secondsOf(x));
      if (n < (longest > TRAVEL.long ? 1 : TRAVEL.least)) return null;
      const count = Math.ceil(n / TRAVEL.most);
      let s = s0, bar = sb;
      const mine: { cue: Record<string, unknown>; from: typeof st; seconds: number }[] = [];
      const k0 = hashKey(t.seed, `travel@${sb}`) % kinds.length;
      for (let q = 0; q < count; q++) {
        const len = Math.floor(n / count) + (q < n % count ? 1 : 0), a = bar, b = bar + len;
        bar = b;
        let seconds = 0; for (let x = a; x < b; x++) seconds += t.secondsOf(x);
        // (a move to the show's end arrives on the last bar's last beat: a beat less to travel in)
        if (b > b1) seconds -= t.secondsOf(b1) / t.beatsOf(b1);
        const budget = Math.min(TRAVEL.speed[t.cls], 0.9 * CAMERA_SPEED) * seconds;
        let dur = 0; for (let x = a; x < b; x++) dur += t.beatsOf(x);
        // (a move that runs to the show's end arrives on the last bar's last beat)
        const last = b > b1, arrive = last ? { bar: b1, beat: t.beatsOf(b1) } : { bar: b, beat: 1 };
        const make = (next: typeof st, note: string) => { mine.push({ cue: { ...arrive, fixtures: ["camera"], action: "camera", params: { move: "creep", preset, toward: next.toward, track: next.track, lift: next.lift }, duration_beats: last ? dur - 1 : dur, note: `${note} (a still picture travels: STILL ${STILL[t.cls]} s)` }, from: s, seconds }); s = next; };
        // the reveal (REVEAL): up the crane and out along the track at once, as far as the budget goes
        if (reveal && q === 0) {
          const side = hashKey(t.seed, `reveal@${a}`) % 2 ? 1 : -1, end = side > 0 ? (L1 > 0 ? 1 : -1) : (L0 > 0 ? -1 : 1);
          const goal = { ...s, lift: C > 0 ? 1 : s.lift, track: L0 + L1 > 0 ? end * REVEAL.track : s.track };
          const d = apart(s, goal), f = d > budget ? budget / d : 1;
          const next = { ...s, lift: r2(s.lift + (goal.lift - s.lift) * f), track: r2(s.track + (goal.track - s.track) * f) };
          if (apart(s, next) >= TRAVEL.least_m) { make(next, C > 0 ? "craning up and out as the drop lands, the reveal" : "swinging out as the drop lands, the reveal"); continue; }
        }
        for (let j = 0; j < kinds.length; j++) {
          const kind = kinds[(k0 + q + j) % kinds.length];
          let next = s, note = "";
          if (kind === "track") {
            // toward the track's farther end from where it stands, as far as the budget goes
            const m = metres(s.track), lo = -L0, hi = L1, dir = m - lo >= hi - m ? -1 : 1, goal = dir < 0 ? lo : hi;
            const m2 = m + dir * Math.min(budget, Math.abs(goal - m));
            next = { ...s, track: r2(m2 < 0 ? m2 / Math.max(1e-6, L0) : m2 / Math.max(1e-6, L1)) };
            note = `travelling ${dir < 0 ? "left" : "right"} along its track`;
          } else if (kind === "lift") {
            // toward the crane's far end from where it stands (up the crane's rise; down where it comes down)
            const out = s.lift <= 0.5;
            next = { ...s, lift: r2(out ? Math.min(1, s.lift + budget / C) : Math.max(0, s.lift - budget / C)) };
            note = (out ? 1 : -1) * Math.sign(way!.crane!) > 0 ? "craning up" : "craning down";
          } else {
            const inward = s.toward <= 0.06;
            next = { ...s, toward: r2(inward ? Math.min(TRAVEL.push, s.toward + budget / reach) : Math.max(0, s.toward - budget / reach)) };
            note = inward ? "creeping in" : "easing back out";
          }
          if (apart(s, next) < TRAVEL.least_m) continue;
          make(next, note);
          break;
        }
      }
      // a design's stretch after it: the last move comes home instead, as fast as the camera may go in its bars, or
      // the run makes none
      if (homeBy && (s.track !== 0 || s.lift !== 0)) {
        const lastMove = mine[mine.length - 1], back = { ...lastMove.from, track: 0, lift: 0 };
        if (apart(lastMove.from, back) < 0.05) { mine.pop(); s = lastMove.from; }
        else if (apart(lastMove.from, back) <= 0.9 * CAMERA_SPEED * lastMove.seconds) {
          const p = lastMove.cue.params as Record<string, unknown>;
          lastMove.cue.params = { ...p, track: 0, lift: 0 };
          lastMove.cue.note = `travelling back to its own place for the design after it (a still picture travels: STILL ${STILL[t.cls]} s)`;
          s = back;
        } else return null;
      }
      add.push(...mine.map((m) => m.cue));
      return mine.length ? { s, made: mine.length } : null;
    };
    const fill = (from: number, to: number, atCut: boolean, toCut: boolean, reveal = false): typeof st | null => {
      let sb = barOf(from - 1e-9); if (first.get(sb)! < from - 1e-9) sb++;
      if (atCut && t.secondsOf(sb) <= TRAVEL.long) sb += TRAVEL.settle;
      let eb = Math.min(barOf(to + 1e-9), b1 + 1); if (toCut && t.secondsOf(eb - 1) <= TRAVEL.long) eb -= TRAVEL.room;
      let s = st, made = 0;
      // over each run of bars no design keeps
      for (let ra = sb; ra < eb;) {
        if (kept(ra)) { ra++; continue; }
        let rb = ra; while (rb < eb && !kept(rb)) rb++;
        const r = run(ra, rb, s, keptFrom(rb), reveal && ra === sb);
        if (r) { s = r.s; made += r.made; }
        ra = rb;
      }
      return made ? s : null;
    };
    let cursor = x0, landed = false;
    const visible = creeps.filter((k) => !(k as { faint?: boolean }).faint);
    for (const ev of [...visible, null]) {
      const gapEnd = ev ? ev.leave : x1;
      const faintIn = creeps.filter((k) => (k as { faint?: boolean }).faint && k.arrive > cursor + 1e-9 && k.arrive <= gapEnd + 1e-9);
      // (right after a drop's landing has pulled back, the reveal, however long the stretch: REVEAL)
      const reveal = !!t.reveal && landed && (C > 0 || L0 + L1 > 0);
      const filled = gapEnd > cursor && (reveal || secAt(gapEnd) - secAt(cursor) > STILL[t.cls]) ? fill(cursor, gapEnd, cursor === x0, ev === null && i + 1 < cuts.length, reveal) : null;
      if (filled) { for (const k of faintIn) drop.add(k.c); st = filled; }
      else for (const k of faintIn) st = after(st, k.c);
      if (ev) { st = after(st, ev.c); cursor = Math.max(cursor, ev.arrive); }
      landed = !!ev && /pulling back and levelling as it lands/.test(String(ev.c.note ?? ""));
    }
  }
  for (let i = camera.length - 1; i >= 0; i--) if (drop.has(camera[i])) camera.splice(i, 1);
  camera.push(...add);
  // (a move that arrives as a cut lands is the shot's before it, and goes before the cut: the rig plays the camera's
  // cues of one moment in the sheet's order, and a move after the cut would carry the new shot back to the old one's place)
  camera.sort((a, b) => (a.bar as number) - (b.bar as number) || num(a.beat, 1) - num(b.beat, 1) || (P(a).move === "cut" ? 1 : 0) - (P(b).move === "cut" ? 1 : 0));
  return add.length;
}

function bindCue(c: FragCue, cast: Cast, report: string[], who: string): Record<string, unknown>[] {
  const base = { bar: c.bar, beat: c.beat, action: c.action, params: c.params, duration_beats: c.duration_beats ?? 0, ...(c.easing ? { easing: c.easing } : {}), ...(c.note ? { note: c.note } : {}) };
  if (c.roles === "wall" || c.roles === "haze" || c.roles === "camera") return [{ ...base, fixtures: [c.roles] }];
  const jobs = jobsAsked(c.params);
  const sels: string[] = [];
  for (const ref of c.roles) for (const t of bindRef(cast, ref)) {
    if (t.cluster && jobs.some((j) => !canDo(cast, t.cluster!, j))) { report.push(`${who} at bar ${c.bar}: ${t.cluster.name} (${ref}) cannot do ${jobs.join("/")}; skipped there`); continue; }
    if (!sels.includes(t.selector)) sels.push(t.selector);
  }
  return sels.length ? [{ ...base, fixtures: sels }] : [];
}
