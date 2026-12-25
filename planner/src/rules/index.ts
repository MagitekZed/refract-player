// The planner's rules (step 3 of the rebuild, 2026-11-09): read the song, choose and sequence show-library entries for
// the whole of it, budget the dosage, and write the show on the house. `generateShow(map, { seed })` is a pure,
// deterministic function of the map and the seed (the track's own hash by default): the same seed, the same show, so a
// verdict and the commit reproduce what was seen. The rig's dev server calls it when the owner picks a generated show;
// the CLI writes one to a file for the bench.
//
// The order (docs/SHOW-LANGUAGE.md section 4, top down): the reading (readSong); the passages (passages.ts); a
// treatment per passage and its layers (sequence.ts); what each wants to spend, from a first writing without a budget;
// the song's budget by class and length (budget.ts), granted by priority (the last drop, the first, the other drops,
// the last hit, the builds and holes, everything else in song order, then the level moments); a hole the budget cannot
// black out made a glimmer; the crowd camera on the climax (camera.ts); the show written with each passage's allowance.
import type { Cls, Spend, Song, Fragment, MoveOpts } from "../library/types.ts";
import { NO_SPEND, MOVES } from "../library/types.ts";
import { withRests } from "./rests.ts";
import { bandLightOf } from "./band-light.ts";
import { crowdOf } from "./crowd.ts";
import { withDrums } from "./drums.ts";
/** The bars a hand-over (reading/handover.ts) must run for the planner to give it a passage of its own: a phrase. */
export const HANDOVER_CUT = 8;
import type { Reading, ReadableMap } from "../reading/types.ts";
import { readSong } from "../reading/index.ts";
import { writeShow, songOf, fits, TREATMENT_BY_ID, type Placement, type Cast } from "../library/index.ts";
import { DRIVE } from "../library/emit.ts";
import { passagesOf, withLeadIn, leadInBars, type Passage } from "./passages.ts";
import { levelTrust, leanOf, climaxGain, SIZED } from "./size.ts";
import { ARRIVAL_BREATH, arrives, fragmentSize, endSize } from "./arrival.ts";
import { LOOK_BY_ID } from "../library/looks.ts";
import { sequence, layersFor, ctxOf, soloShare } from "./sequence.ts";
import { budgetFor, grant, add, KINDS } from "./budget.ts";
import { LEVEL_MOMENTS } from "./levels.ts";
import { crowdShot, climaxOf, CLIMAX_HIT } from "./camera.ts";
import { TITLE_CARD } from "./opening.ts";
import { PHRASE_COLOUR } from "./colour.ts";
import { MOTION_HEADS, driveOf } from "./motion.ts";
import { TRANSITION_WIND } from "./transition.ts";
import { KIT_ENTRY, DRUM_RUN, PULSE_KIT, SOLO_STABS, SOLO_FIGURES, HOLD_LASERS, HOLD_LASERS_KEEP, holdLayers, kitEntry, drumRuns } from "./kit.ts";
import { MOTION_LASERS } from "./motion.ts";
import { VOICE_GLIDE, sungShare } from "./voice.ts";
import { COVER_PUSH, coverPushAt } from "./cover.ts";
import { kitShare, share } from "../library/treatments/kit.ts";
import { GENERATED } from "../library/palette.ts";
import { dialCues, type Dials } from "./dials.ts";
import { vocalDesigns, vocalChorus } from "./vocals.ts";
import { onTheMusic } from "./cuts.ts";
import { carryKit } from "../kit-carry.ts";
import { bandOf } from "./band.ts";
import { bandShotsOf } from "./shots.ts";
import { playingSheet } from "../reading/playing.ts";
import { beamPlaces } from "./beams.ts";
import { LICK, LICK_STATEMENT, licksIn } from "./licks.ts";
import { bandStretches, stretchCuts, stepsOf } from "./steps.ts";
import { barFacts } from "../reading/bars.ts";

/** The rig's show format the generated sheets are written for (rig/src/shows.ts SHOW_VERSION; a rig test holds the
 *  two equal). */
export const GENERATED_SHOW_VERSION = 1;
export const RULES_VERSION = "rules-0.1";

export interface Plan {
  song: Song;
  reading: Reading;
  passages: Passage[];
  placements: Placement[];
  /** why each passage wears what it wears */
  why: string[];
  budget: Spend;
  /** what the show asked for before the budget, and what it spent */
  wanted: Spend;
  crowd: { bar: number; bars: number } | null;
  /** how far the song's level is believed in the size of its looks (size.ts `levelTrust`; 0 where the size rules are off) */
  trust: number;
}

export interface Generated { sheet: Record<string, unknown>; plan: Plan; spend: Spend; report: string[]; fragments: Fragment[]; /** each passage's dials (dials.ts), where the show has them */ dials?: Dials[] }

/** The generated shows' palette: drawn by the seed, lively (every look of the busy classes its own pair of hues,
 *  LIVELY_GAP apart; palette.ts GENERATED). */
const LIVELY = GENERATED;
/** The seconds the next look is given to travel from where a passage leaves its heads (Ctx.endRoom). */
export const END_ROOM = 2.5;

const EXTRA = [LICK_STATEMENT, LEVEL_MOMENTS, CLIMAX_HIT, TITLE_CARD, PHRASE_COLOUR, MOTION_HEADS, TRANSITION_WIND, KIT_ENTRY, DRUM_RUN, PULSE_KIT, SOLO_STABS, MOTION_LASERS, VOICE_GLIDE, COVER_PUSH, ARRIVAL_BREATH, SOLO_FIGURES, HOLD_LASERS, HOLD_LASERS_KEEP];

/** Which placements come first for the budget: the last drop (the climax), the first drop, the others, the last hit,
 *  the builds and the holes, then the rest in song order. */
function priority(p: Placement, drops: number): number {
  if (p.fn === "drop") return (p.nth ?? 0) === drops - 1 ? 0 : (p.nth ?? 0) === 0 ? 1 : 2;
  if (p.treatment === "outro.hit") return 3;
  if (p.fn === "build" || p.fn === "hole") return 4;
  return 5;
}

/** Each placement's own fragment (its passage's, not its layers') from a writing of the show, in the placements' order. */
function passageFragments(out: { fragments: Fragment[] }, placements: Placement[]): Fragment[] {
  const sorted = [...placements].sort((a, b) => a.bar - b.bar);
  const at = new Map<Placement, Fragment>();
  let i = 0;
  for (const p of sorted) { at.set(p, out.fragments[i]); i += 1 + (p.layers?.length ?? 0); }
  return placements.map((p) => at.get(p)!);
}

/** Each placement's spend from a writing of the show (the passage and its layers; the level moments apart). */
function spends(out: { fragments: Fragment[] }, placements: Placement[]): { main: Spend[]; levels: Spend[] } {
  const sorted = [...placements].sort((a, b) => a.bar - b.bar);
  const main: Spend[] = [], levels: Spend[] = [];
  let i = 0;
  for (const p of sorted) {
    let m = { ...NO_SPEND }, l = { ...NO_SPEND };
    for (let k = 0; k < 1 + (p.layers?.length ?? 0); k++, i++) {
      const f = out.fragments[i];
      if (f.treatment === "level.moments") l = add(l, f.spend); else m = add(m, f.spend);
    }
    main.push(m); levels.push(l);
  }
  // back to the placements' own order
  const at = new Map(sorted.map((p, k) => [p, k]));
  return { main: placements.map((p) => main[at.get(p)!]), levels: placements.map((p) => levels[at.get(p)!]) };
}

/** `cover`: the track has album art (the command line looks in the work dir; nothing of the art enters the sheet).
 *  `size`: false writes the show without the size rules (size.ts): each look the size its treatment and its return
 *  count give it, as the shows were before 2026-11-11, for a comparison on the same seed.
 *  `line`: false writes a fast part as before 2026-11-12 (Song.line): every note a stab on its own beam, the stabs
 *  travelling the row at the notes' rate.
 *  `figures`: false writes the show as the line alone wrote it, before the figures of 2026-11-12 (Song.figures).
 *  `dials` (generateShow): false writes the show without the dials' cues (dials.ts): the haze by its look alone and
 *  the lasers' power, the bloom and the exposure one number for the song, as the shows were before 2026-11-15.
 *  `vocals`: false writes the show without the vocal designs (vocals.ts): a quiet song's choruses with their look's
 *  own lasers and the voice's stabs, as the shows were before them.
 *  `rock`: false reads the song's class without the rock rule (reading/energy.ts): a rock song the score calls slow
 *  is slow, as it was before 2026-11-15.
 *  `arrivals`: false reads a long climb whole, the section the band lands on with it (reading/sections.ts `climbs`):
 *  one build to its end, as before 2026-11-18.
 *  `fills`: false reads the song without its fills (reading/solos.ts `readFills`): the licks alone, as before
 *  2026-11-18, a fill's bar as its passage has it.
 *  `drive` (generateShow): false writes the camera without the tighter hold where the band drives (library/emit.ts
 *  DRIVE): no shot past its class's cap and no more, as before 2026-11-18.
 *  `handover` (generateShow, planShow): false reads the song with its lead never handed over (reading/handover.ts):
 *  one lead for the whole song, as before 2026-11-21.
 *  `held` (generateShow, planShow): false writes every break the reading makes as a passage of its own (a breath, a
 *  glimmer), as before 2026-11-29: not the passage before playing on through a break the music holds through
 *  (reading/sections.ts HOLDS, rules/passages.ts), nor a lit break where the band stops at the music's level
 *  (sequence.ts `belongs`, 2026-12-03).
 *  `singer` (generateShow, planShow): false reads the band's arrival by the main check alone, the singer over the
 *  drums before it an intro, as before 2026-12-03 (reading/sections.ts SINGER).
 *  `ending` (generateShow, planShow): false reads a climb whose top is the band's landing as before (dropped where the
 *  landing does not roll: reading/sections.ts `climbs`) and crowns the last chorus or drop however loud the end it
 *  builds to (camera.ts ENDING), as before 2026-12-03.
 *  `burst` (generateShow, planShow): false reads every short voiceless stretch of a sung song as a breakdown, however
 *  loud, as before 2026-12-03 (reading/sections.ts BURST).
 *  `singershot` (generateShow): false keeps the band's shots by their ranks alone, the singer's first among them, as
 *  before 2026-12-04 (rules/shots.ts `bandShotsOf` singerFirst).
 *  `rests` (generateShow): false writes every follow without its stand-ins (rests.ts): a light that follows a part
 *  dark or still through the part's rests, as before 2026-11-21.
 *  `travel` (generateShow): false writes the camera as before 2026-11-21: no still picture travelling along its track
 *  or up its crane (library/emit.ts STILL, TRAVEL), and the caps on one shot HOLD_BEFORE's (45, 36, 30 s by class).
 *  `returns` (generateShow): false writes a cutaway's cut back to the shot it left, as before 2026-11-21 (library/emit.ts
 *  RETURNS: back somewhere new).
 *  `reveal` (generateShow): false writes no reveal after a drop lands (library/emit.ts REVEAL); `snap`: false leaves a
 *  build no one's fill ends on its push-in, no pit shot over its last two bars (rules/shots.ts SHOTS.snap). Both as
 *  before 2026-11-21.
 *  `corners` (generateShow): false writes no shot from the balcony's corners (library/emit.ts WIDE, CORNERS), as before
 *  2026-11-21.
 *  `glimpses` (generateShow): false writes no glimpse of the band (rules/shots.ts, moment 8), as before 2026-11-21.
 *  `beams`: false writes the show without the beam designs (beams.ts): the beams where their looks have them
 *  throughout, as the shows were before them.
 *  `licks`: false writes the show without the licks' statements (licks.ts): a lick's bars as their passage has them.
 *  `steps`: false writes the show without the passage steps (steps.ts): a still song's stretch where the band comes in
 *  at the song's class, as the shows were before them.
 *  `cuts` (generateShow): false writes the show without the cuts on the music (cuts.ts): every cut on the grid's bar
 *  line where the grid is not trusted, as before 2026-11-16.
 *  `patterns`: false writes the show without the note patterns (Song.patterns, reading/playing.ts): every part played
 *  as the figures play it, as before 2026-11-16.
 *  `band` (generateShow): false writes the show without its band (band.ts): a bare stage, as before 2026-11-16.
 *  `carry` (generateShow): false reads the map as the analysis left it, without the kit carried through its gaps
 *  (kit-carry.ts), as before 2026-11-16.
 *  `voiceline`, `contour`, `stepline`, `phrases`, `lean`, `petals`, `breath`, `heard`, `slide`, `picking`: false writes the show without that move
 *  of the motion pass of 2026-11-21 (library/types.ts MOVES), as the shows were before it. */
export function planShow(map: ReadableMap, opts: { handover?: boolean; held?: boolean; singer?: boolean; ending?: boolean; burst?: boolean; seed?: number; reading?: Reading; cast?: Cast; cover?: boolean; size?: boolean; line?: boolean; figures?: boolean; vocals?: boolean; rock?: boolean; arrivals?: boolean; fills?: boolean; beams?: boolean; licks?: boolean; steps?: boolean; patterns?: boolean } & MoveOpts = {}): Plan {
  const read = opts.reading ?? readSong(map, { rock: opts.rock, arrivals: opts.arrivals, fills: opts.fills, handover: opts.handover, singer: opts.singer, ending: opts.ending, burst: opts.burst });
  // (`held` false: no break the music holds through or the band stops in, as before 2026-11-29)
  const reading = opts.held === false ? { ...read, sections: read.sections.map(({ holds: _h, stops: _s, ...x }) => x) } : read;
  const song = songOf(map, reading, { seed: opts.seed, palette: LIVELY, cover: opts.cover, line: opts.line, figures: opts.figures, patterns: opts.patterns, moves: opts });
  // the steps (steps.ts): a still song's band stretches, its passages cut where the band comes in and goes, written at
  // the class the stretch scores at; a slow song's passages that score above slow on their own bars, one class up
  const stepping = opts.steps !== false && (song.cls === "still" || song.cls === "slow");
  const facts = stepping ? barFacts(map) : [];
  const stretches = stepping ? bandStretches(map, reading, song.cls, facts) : [];
  // (a passage begins where the lead is handed over for a phrase and more, reading/handover.ts: a hand-over that starts
  // inside a passage gets a passage of its own; not where it ends, which cut Sandstorm's breakdown to a four-bar stub
  // too short for its lasers to travel, and a short one rides in the passage it falls in)
  const cuts = stretchCuts(reading.sections, stretches);
  for (const h of reading.lead.handovers ?? []) if (h.bars[1] - h.bars[0] + 1 >= HANDOVER_CUT) cuts.add(h.bars[0]);
  const passages = withLeadIn(passagesOf(reading, cuts, opts.held !== false), leadInBars(map));
  const steps = stepping ? stepsOf(map, reading, song.cls, passages, stretches, facts) : passages.map(() => undefined);
  const stepAt = (p: Passage) => steps[passages.indexOf(p)];
  const sized = opts.size !== false;
  const trust = sized ? levelTrust(reading) : 0;
  // (a stepped passage leans to the fuller looks as its class does: a still song's sized nothing)
  const choices = sequence(song, reading, map, passages, { lean: (p) => leanOf(p, stepAt(p)?.cls ?? song.cls, trust), clsOf: (p) => stepAt(p)?.cls });
  choices.forEach((c, i) => { const s = steps[i]; if (s) c.why += ` (${s.why})`; });
  // (a stepped chorus the vocal designs wear keeps its lasers for the voice: no big laser design is placed in it. With
  // the designs or without, so the switch changes the design alone)
  for (const p of choices.map((c) => c.placement)) if (p.stepped && vocalChorus(song, reading, map, p)) p.voiceFirst = true;
  const placements = choices.map((c) => c.placement);
  const climax = climaxOf(passages, reading, { ending: opts.ending });
  // the size (size.ts): the climax wears its look fully grown, whatever its return count
  const peak = sized && climax ? passages.indexOf(climax) : -1;
  const lifted = peak >= 0 && SIZED.includes(placements[peak].cls ?? song.cls);
  if (lifted) { placements[peak].lift = 2; choices[peak].why += " (the climax: fully grown)"; }
  // the album art's one push-in: the longest breakdown, where the track has art
  const push = song.cover ? coverPushAt(passages) : -1;
  placements.forEach((p, i) => {
    const hit = passages[i] === climax && song.cls !== "still" && song.cls !== "slow" ? ["climax.hit"] : [];
    // a song that starts with no intro: its first passage carries the title card
    const title = i === 0 && p.treatment !== "intro.title" && p.treatment !== "intro.beatless" ? ["title.card"] : [];
    const own = layersFor(song, reading, map, p, placements[i - 1]?.fn, placements[i + 1]?.fn);
    // the colour turns at the phrase, where the passage does not develop (layer.develop has its own flip)
    const colour = !own.includes("layer.develop") && PHRASE_COLOUR.tags.fns!.includes(p.fn) && PHRASE_COLOUR.tags.classes.includes(p.cls ?? song.cls) && p.bars >= 10 ? ["phrase.colour"] : [];
    // the motion scheme: the passage's drive, and its idle rows of heads shaped phrase by phrase
    const drive = driveOf(passages[i], p.cls ?? song.cls);
    if (drive !== undefined && p.fn !== "hole" && p.fn !== "break") p.drive = drive;
    // the voice's glide where the voice carries a ballad's passage (it takes the gentle shapes' place there)
    const glide = VOICE_GLIDE.tags.classes.includes(p.cls ?? song.cls) && VOICE_GLIDE.tags.fns!.includes(p.fn) && p.bars >= 4 && !!song.voice && sungShare(ctxOf(song, reading, map, passages[i], p.cls ?? song.cls)) >= 0.5 ? ["voice.glide"] : [];
    const heads = !glide.length && p.drive !== undefined && MOTION_HEADS.tags.fns!.includes(p.fn) && p.bars >= 4 ? ["motion.heads"] : [];
    // the wind into a moment: the passage before a hole or a break (not a build: the riser has its own way in)
    const next = placements[i + 1];
    const wind = next && (next.fn === "hole" || next.fn === "break") && !["build", "hole", "break"].includes(p.fn) && p.bars >= 2 && TRANSITION_WIND.tags.classes.includes(p.cls ?? song.cls) ? ["transition.wind"] : [];
    // the kit's own moments: its entry after a stretch without it, and its machine-gun runs (mid class and up)
    const busyCls = ["mid", "fast", "frantic"].includes(p.cls ?? song.cls);
    const pc = ctxOf(song, reading, map, passages[i], p.cls ?? song.cls);
    const entry = busyCls && (kitEntry(pc) ?? 0) > 0 ? ["kit.entry"] : [];
    const runs = busyCls && drumRuns(reading, map).some((r) => r.a < p.bar + p.bars && r.z >= p.bar) ? ["drum.run"] : [];
    // a solo: the floor stabs its notes
    // (the figures) a solo is a sequence of figures on the floor and the top, the one part drawn (the lead layer stands
    // down under it), and only where a solo is read or the lead leads for half the passage: a riff that only repeats
    // over the kit is not played as a solo (its lasers follow the kick: Frag.leadTurns)
    const soloHere = busyCls && p.treatment === "instrumental.lead" && p.fn === "instrumental";
    const leadShare = song.lead ? share(pc, (x) => x.leads) : 0;
    const solo = !soloHere ? [] : !song.figures ? ["solo.stabs"] : soloShare(reading, p) > 0 || leadShare >= 0.5 ? ["solo.figures"] : [];
    if (solo[0] === "solo.figures") p.solo = true;
    const mine = p.solo ? own.filter((l) => l !== "layer.keys") : own;
    // (the figures) a hold takes the lasers down with it, but for the lead's own line through a long hold it leads in
    const held = song.figures ? holdLayers(p, leadShare, mine) : [];
    const cover = i === push ? ["cover.push"] : [];
    // a lick (reading/solos.ts): its statement on every passage it has a bar in (licks.ts), the busy classes only
    const lick = opts.licks !== false && LICK.classes.includes(p.cls ?? song.cls) && licksIn(reading.licks, p).length ? ["lick.statement"] : [];
    if (lick.length) choices[i].why += " (a lick: its statement)";
    p.layers = [...title, ...mine, ...colour, ...heads, ...glide, ...hit, ...wind, ...entry, ...runs, ...solo, ...held, ...cover, ...lick, "level.moments"];
  });
  const minutes = (reading.bars.length ? reading.bars[reading.bars.length - 1].end - reading.bars[0].start : 0) / 60;
  const budget = budgetFor(song.cls, minutes);
  // (a passage written at a busier class brings that class's allowance for its minutes: steps.ts)
  for (const p of placements) {
    if (!p.cls || p.cls === song.cls || !p.stepped) continue;
    const r = reading.bars.find((b) => b.i === p.bar), q = reading.bars.find((b) => b.i === p.bar + p.bars - 1);
    const more = budgetFor(p.cls, r && q ? (q.end - r.start) / 60 : 0);
    for (const k of KINDS) if (k !== "extremeCamera") budget[k] += more[k];
  }
  // what each passage asks for with no budget
  const dry = writeShow(map, reading, placements, { seed: song.seed, cast: opts.cast, treatments: EXTRA, palette: LIVELY, endRoom: END_ROOM, cover: song.cover, line: song.line, figures: song.figures, moves: song.moves });
  const want = spends(dry, placements);
  // the climax's looks lifted toward the class's top (size.ts): from the look the first writing shows it wears
  // (each passage's own fragment of the first writing: read before any layer is added, the fragments are counted by them)
  const first = passageFragments(dry, placements);
  if (lifted) {
    const f = first[peak];
    const use = f?.sections[0] ? f.looks[f.sections[0].look] : undefined;
    const gain = climaxGain(use ? LOOK_BY_ID[use.look] : undefined, placements[peak].cls ?? song.cls);
    if (gain !== 1) { placements[peak].gain = gain; choices[peak].why += ` (its levels x${gain})`; }
  }
  // what the first writing shows each passage does: a driven passage whose treatment ran no laser routine gets the
  // rules' own (motion.lasers); a passage where the kit plays and nothing follows the kick gets its pulse (pulse.kit)
  // the breath before an arrival (arrival.ts): where a chorus, a drop or an instrumental arrives larger than what stood
  // before it, the passage before breathes on its last beat and the arriving look snaps in
  const breathes = new Set<number>();
  if (sized) for (let i = 1; i < placements.length; i++) {
    const prev = placements[i - 1], next = placements[i];
    if (!arrives(prev, next, endSize(prev, first[i - 1]), fragmentSize(first[i], "first", next.gain), next.cls ?? song.cls)) continue;
    breathes.add(i - 1);
    next.arrives = true;
    choices[i].why += " (arrives out of a breath)";
  }
  // the vocal designs (vocals.ts): a quiet song's big sung passages wear one in their lasers. The passage keeps its
  // treatment and its layers and is written as it would be without the design, which then takes its lasers (the
  // library's `wearDesign`): the heads, the wall and the camera's turn are what they were
  if (opts.vocals !== false) vocalDesigns(song, reading, map, placements, first).forEach((id, i) => {
    if (!id) return;
    placements[i].vocal = id;
    choices[i].why += ` (its lasers: the vocal design ${id})`;
  });
  // the beam designs (beams.ts): a big passage may wear one on its first phrase; which, and whether it has the room,
  // is settled as the show is written (the library's wearBeams)
  if (opts.beams !== false) beamPlaces(song, placements).forEach((ask, i) => {
    if (!ask) return;
    placements[i].beams = ask;
    choices[i].why += " (its first phrase is open to a beam design)";
  });
  first.forEach((f, i) => {
    const p = placements[i], cls = p.cls ?? song.cls;
    const extra: string[] = breathes.has(i) ? ["arrival.breath"] : [];
    if (p.drive !== undefined && !f.lasersMoving && MOTION_LASERS.tags.classes.includes(cls) && MOTION_LASERS.tags.fns!.includes(p.fn)) extra.push("motion.lasers");
    const follows = Object.values(f.programmes).some((x) => (x.action === "pulse" || x.action === "accent") && (x.params.follow === "kick" || x.params.follow === undefined && x.action === "pulse"))
      || f.cues.some((c) => (c.action === "pulse" || c.action === "accent") && c.params.follow === "kick");
    if (!follows && PULSE_KIT.tags.classes.includes(cls) && PULSE_KIT.tags.fns!.includes(p.fn) && song.lanes.has("kick") && kitShare(ctxOf(song, reading, map, passages[i], cls)) >= 0.5) extra.push("pulse.kit");
    if (extra.length) p.layers = [...(p.layers ?? []).filter((l) => l !== "level.moments"), ...extra, "level.moments"];
  });
  const wanted = [...want.main, ...want.levels].reduce(add, { ...NO_SPEND });
  // grant by priority; the level moments from what is left, in song order
  const left: Spend = { ...budget };
  left.extremeCamera = 0;                       // the crowd camera is the shot list's (below), not a treatment's
  const drops = placements.filter((p) => p.fn === "drop").length;
  const order = placements.map((p, i) => i).sort((a, b) => priority(placements[a], drops) - priority(placements[b], drops) || placements[a].bar - placements[b].bar);
  const allow: Spend[] = placements.map(() => ({ ...NO_SPEND }));
  for (const i of order) allow[i] = grant(want.main[i], left);
  placements.forEach((_, i) => { allow[i] = add(allow[i], grant(want.levels[i], left)); });
  placements.forEach((p, i) => {
    p.allow = allow[i];
    // where the riser has its own one-beat hole before the drop, granted from the budget, that is the arrival: no
    // breath on top of it
    if (breathes.has(i) && p.treatment === "build.riser" && placements[i + 1]?.fn === "drop" && (p.cls ?? song.cls) !== "mid" && allow[i].blackouts >= 1) p.layers = (p.layers ?? []).filter((l) => l !== "arrival.breath");
    // a hole the budget cannot black out: everything falls to a glimmer instead (or holds its breath, quiet classes)
    if (p.treatment === "moment.hole" && want.main[i].blackouts > allow[i].blackouts) {
      const ctx = ctxOf(song, reading, map, passages[i], p.cls ?? song.cls);
      p.treatment = fits(TREATMENT_BY_ID["break.glimmer"], ctx) ? "break.glimmer" : "moment.breath";
      choices[i].why += " (no blackout left: a glimmer)";
    }
  });
  const crowd = crowdShot(passages, song.cls, reading, { ending: opts.ending });
  // no stare into the lens in the passage the crowd camera looks up from (the stare follows the camera's cuts)
  if (crowd) placements.forEach((p) => { if (p.allow && crowd.bar >= p.bar && crowd.bar < p.bar + p.bars) { left.lens += p.allow.lens ?? 0; p.allow.lens = 0; } });
  return { song, reading, passages, placements, why: choices.map((c) => c.why), budget, wanted, crowd, trust };
}

/** The generated show for a song: the plan written on the house, stamped for the show picker. */
/** the classes a build's snap is cut in (rules/shots.ts SHOTS.snap): a still or a slow song cuts less, and a ballad's
 *  build stays on its push-in */
export const SNAP_CLASSES: Cls[] = ["mid", "fast", "frantic"];
export function generateShow(raw: ReadableMap, opts: { seed?: number; reading?: Reading; cast?: Cast; cover?: boolean; size?: boolean; line?: boolean; figures?: boolean; dials?: boolean; vocals?: boolean; rock?: boolean; arrivals?: boolean; fills?: boolean; beams?: boolean; licks?: boolean; steps?: boolean; cuts?: boolean; patterns?: boolean; carry?: boolean; band?: boolean; shots?: boolean; holds?: boolean; drive?: boolean; travel?: boolean; returns?: boolean; reveal?: boolean; snap?: boolean; corners?: boolean; glimpses?: boolean; rests?: boolean; handover?: boolean; bandlight?: boolean; drums?: boolean; held?: boolean; singer?: boolean; ending?: boolean; burst?: boolean; singershot?: boolean; audience?: boolean; phones?: boolean } & MoveOpts = {}): Generated {
  // the kit carried through the gaps the analysis left (kit-carry.ts): the rig reads the lanes the same way
  // (rig/src/cues.ts gridFromMap), so the show is planned on the hits it plays on
  const map = opts.carry === false ? raw : carryKit(raw);
  const carried = (map.grid as { kit_carried?: { bars: [number, number] }[] }).kit_carried ?? [];
  const plan = planShow(map, opts);
  const { song, reading, placements } = plan;
  const title = (map.track as { title?: string }).title ?? map.track.slug;
  // the band on the stage (band.ts): who plays, the gear by the song's class; the rig draws the set, and the camera
  // answers its moments (shots.ts: the band's shots, the side and aerial shots in turn, the wide shot's floor)
  const band = opts.band !== false ? bandOf(map, reading, song.cls) : null;
  const shots = opts.shots !== false;
  const bandShots = band && shots ? bandShotsOf(band, reading, plan.passages, { avoid: plan.crowd ? [plan.crowd] : [], seed: song.seed, snap: opts.snap !== false && SNAP_CLASSES.includes(song.cls as Cls), glimpses: opts.glimpses !== false, singerFirst: opts.singershot !== false }) : [];
  const out = writeShow(map, reading, placements, {
    angles: shots, holds: opts.holds !== false, travel: opts.travel !== false, returns: opts.returns !== false, reveal: opts.reveal !== false, corners: opts.corners !== false, bandShots,
    // the bars the band drives: the kit in the bar, at the song's level (the camera holds a shot less there: DRIVE)
    driving: opts.drive === false ? undefined : (b) => { const x = reading.bars[b]?.i === b ? reading.bars[b] : reading.bars.find((y) => y.i === b); return !!x && x.kit && x.level >= DRIVE.level; },
    seed: song.seed, cast: opts.cast, treatments: EXTRA, crowd: plan.crowd ?? undefined, palette: LIVELY, endRoom: END_ROOM, carriers: true, cover: song.cover, line: song.line, figures: song.figures, moves: song.moves,
    bars: [Math.min(0, placements[0]?.bar ?? 0), reading.bars[reading.bars.length - 1]?.i ?? 0],
    comment: `A generated show (the planner's rules, ${RULES_VERSION}, on the show library ${"library-0.1"}): ${title} read by the planner (class ${song.cls}, ${plan.passages.length} passages), each passage given a library treatment by the rules, the seed ${song.seed}. Regenerated on demand, never edited by hand.`,
  });
  // the dials (dials.ts): the haze, the lasers' power, the bloom and the exposure by passage, as flat cues after the
  // show's own (a flat cue on a section's downbeat wins over its look's)
  const beats = new Map(reading.bars.map((b) => [b.i, b.beats]));
  const dial = opts.dials === false ? null : dialCues(out.sheet as never, plan.passages, placements, song.cls, levelTrust(reading), climaxOf(plan.passages, reading, { ending: opts.ending }), (bar) => beats.get(bar) ?? 4);
  const sheet: Record<string, unknown> = { ...out.sheet, ...(dial ? { cues: [...(out.sheet.cues as unknown[]), ...dial.cues] } : {}), show_version: GENERATED_SHOW_VERSION, generated: { rules: RULES_VERSION, seed: song.seed, class: song.cls as Cls, ...(song.cover ? { cover: true } : {}), ...(opts.size === false ? { size: false } : {}), ...(opts.line === false ? { line: false } : {}), ...(opts.line !== false && opts.figures === false ? { figures: false } : {}), ...(opts.dials === false ? { dials: false } : {}), ...(opts.vocals === false ? { vocals: false } : {}), ...(opts.rock === false ? { rock: false } : {}), ...(opts.arrivals === false ? { arrivals: false } : {}), ...(opts.licks !== false && opts.fills === false ? { fills: false } : {}), ...(opts.beams === false ? { beams: false } : {}), ...(opts.licks === false ? { licks: false } : {}), ...(opts.steps === false ? { steps: false } : {}), ...(opts.cuts === false ? { cuts: false } : {}), ...(opts.shots === false ? { shots: false } : {}), ...(opts.shots !== false && opts.holds === false ? { holds: false } : {}), ...(opts.shots !== false && opts.holds !== false && opts.drive === false ? { drive: false } : {}), ...(opts.shots !== false && opts.holds !== false && opts.travel === false ? { travel: false } : {}), ...(opts.shots !== false && opts.holds !== false && opts.returns === false ? { returns: false } : {}), ...(opts.shots !== false && opts.holds !== false && opts.travel !== false && opts.reveal === false ? { reveal: false } : {}), ...(opts.band !== false && opts.shots !== false && opts.snap === false ? { snap: false } : {}), ...(opts.shots !== false && opts.corners === false ? { corners: false } : {}), ...(opts.band !== false && opts.shots !== false && opts.glimpses === false ? { glimpses: false } : {}), ...(opts.rests === false ? { rests: false } : {}), ...(opts.handover === false ? { handover: false } : {}), ...(opts.band !== false && opts.bandlight === false ? { bandlight: false } : {}), ...(opts.audience === false ? { audience: false } : {}), ...(opts.audience !== false && opts.phones === false ? { phones: false } : {}), ...(opts.drums === false ? { drums: false } : {}), ...(opts.held === false ? { held: false } : {}), ...(opts.singer === false ? { singer: false } : {}), ...(opts.ending === false ? { ending: false } : {}), ...(opts.burst === false ? { burst: false } : {}), ...(opts.band !== false && opts.shots !== false && opts.singershot === false ? { singershot: false } : {}), ...(opts.line !== false && opts.figures !== false && opts.patterns === false ? { patterns: false } : {}), ...(opts.carry === false ? { carry: false } : carried.length ? { carried: carried.map((c) => c.bars) } : {}), ...Object.fromEntries(MOVES.filter((m) => opts.line !== false && opts.figures !== false && opts[m] === false).map((m) => [m, false])), budget: plan.budget, wanted: plan.wanted } };
  // the camera's cuts on the music where the grid is not trusted (cuts.ts): on the nearest chord change
  if (opts.cuts !== false) onTheMusic(sheet as never, map, reading);
  // the toms where they carry the groove (drums.ts): the kick's steps march on them, a thin kick's pump takes them, the
  // lit trusses lift on their big hits (before the stand-ins, which then see the march's lanes)
  if (opts.drums !== false) withDrums(sheet, reading, song.cls as Cls);
  // a light that follows a part plays on through its rests (rests.ts): every follow given its stand-ins
  if (opts.rests !== false) withRests(sheet, map, reading);
  // how each part is playing, bar by bar, for the rig's keys (reading/playing.ts): an arpeggio's notes ring on
  if (song.patterns) sheet.playing = playingSheet(map, reading);
  if (band) sheet.band = band;
  // the band's follow spots, passage by passage (band-light.ts): lit most where the music is quiet, dark with the set,
  // coloured and flashing on the big passages; the rig aims them
  if (band && opts.bandlight !== false) sheet.band_light = bandLightOf(sheet as never, placements, reading, song.cls as Cls);
  // the crowd's energy, passage by passage (crowd.ts): how hard the room moves on the beat, its hands, its claps; the
  // rig turns it into motion
  if (opts.audience !== false) sheet.crowd = crowdOf(plan.passages, placements, reading, song.cls as Cls, levelTrust(reading), climaxOf(plan.passages, reading, { ending: opts.ending }), { tags: song.tags, phones: opts.phones });
  // the order the picker and a reader expect: the show's identity first
  const ordered: Record<string, unknown> = {};
  for (const k of ["track", "map", "scene", "show_version", "generated", "planner"]) if (k in sheet) ordered[k] = sheet[k];
  for (const [k, v] of Object.entries(sheet)) if (!(k in ordered)) ordered[k] = v;
  ordered.sections = (ordered.sections as { label: string }[]).map((s, i) => s);
  return { sheet: ordered, plan, spend: out.spend, report: out.report, fragments: out.fragments, ...(dial ? { dials: dial.dials } : {}) };
}

export { passagesOf, sequence, layersFor, budgetFor, KINDS };
