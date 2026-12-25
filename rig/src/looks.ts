// Looks and programmes in the cue sheet (docs/SHOW-LANGUAGE.md section 6, item 8). A sheet may define named
// `looks` (per selector a job, a fan, a zoom, a colour, a laser formation and mask, an intensity; plus a camera
// preset, a wall programme and the haze) and named `programmes` (a shape, a pulse, a chase, a strobe, a colour
// chase, a laser mask... any fixture action with its knobs), and a `sections` list that puts a look on a run of
// bars with a growth factor and a set of programmes per selector. expandSheet() turns the sections into today's
// flat cues at bind time, deterministically: the same sheet is the same cue list every time, and flat cues keep
// working beside them (a flat cue at the same beat as an expanded one wins, since it is sorted after it).
//
// Growth. A section's `growth` g (0 = as written, 1 = one step bigger, and so on, fractions allowed) scales:
//   - the look's spreads: `fan` and `spread` x (1 + g/4);
//   - the look's intensities: `intensity` x (1 + 0.15 g), capped at 1;
//   - the programmes' speed, in octaves so it stays on the beat grid: a shape's `speed` (beats per cycle), a chase's,
//     a laser mask chase's, a colour chase's and a colour-rate's `rate` and a rainbow's `speed` scale by the power of
//     two nearest 1 + g/4 (growth 1 leaves a four-beat wave at four beats, growth 2 takes it to two, growth 10 to
//     one), so a wave is never 3.2 beats long and a chase on eighths never 2.5 hits a beat; a strobe's `rate` (Hz)
//     and a laser `roll_rate` (a spin) scale by the plain 1 + g/4; pulse subdivisions are left alone;
//   - an aim programme's `fan` x (1 + g/4), like the look's spreads (a sweep inside a grown look keeps its width).
// Nothing else grows; the haze, the wall and the camera are the look's as written.
//
// Offsets. A section lists a programme as "name" (fires on the section's first bar, and every `every` bars from
// there) or "name@n" (fires n bars into the section, and every `every` bars from there), so a phrase-level event
// (an element entering on the second phrase, a sweep back on bar 5) is written where the ear puts it.
import type { Cue, CueSheet, BeatGrid } from "./cues";

/** What a look says about one selector: the aim (`job` + `fan`, `zoom` for heads, `spread` for lasers), the
 *  colour (`hex` or `colours`), the level, and the laser formation and mask; `transition` is the beats the aim and
 *  the fades take (default 2). Any key the aim/laser/colour/intensity actions know may appear. */
export type LookRole = Record<string, unknown>;
export interface Look {
  camera?: string | { preset: string; move?: "cut" | "creep"; toward?: number; beats?: number };
  haze?: Record<string, unknown>;
  wall?: Record<string, unknown>;
  roles?: Record<string, LookRole>;
  /** beats the look's aims take to arrive on the downbeat (default 2) */
  transition?: number;
  /** beats the look's intensity, colour, haze and wall fades take (default: the transition; 0 snaps, the drop) */
  fade?: number;
  note?: string;
}
/** A programme: a fixture action with its knobs; `duration_beats` absent = the section's length; `beat` where in
 *  the bar it fires (default 1); `every` repeats it every that many bars across the section (default once). */
export interface Programme { action: string; params: Record<string, unknown>; duration_beats?: number; beat?: number; every?: number; easing?: Cue["easing"]; note?: string }
export interface Section { bar: number; bars: number; look: string; growth?: number; programmes?: Record<string, string[]>; note?: string }

export interface SheetWithLooks extends CueSheet { looks?: Record<string, Look>; programmes?: Record<string, Programme>; sections?: Section[] }

/** A sheet whose looks, programmes or sections are wrong: every problem at once. */
export class LookError extends Error {
  constructor(public sheetName: string, public problems: string[]) {
    super(`cue sheet "${sheetName}": ${problems.length} problem${problems.length === 1 ? "" : "s"} in its looks, programmes or sections.\n${problems.map((p) => `  ${p}`).join("\n")}`);
    this.name = "LookError";
  }
}

/** the aim's shape along the row (cues.ts aimShapeParam): a look's entry may wear one as a cue may */
const SHAPE_KEYS = ["profile", "cycles", "phase", "seed", "twin", "tilt_fan", "tilt_profile"];
const LASER_KEYS = ["job", "fan", "spread", "intensity", "hex", "rgb", "colours", "colors", "beams", "width", "blade", "ring", "roll", "roll_rate", "ripple", "mask", "colour_rate", "pan", "tilt", "move_beats", ...SHAPE_KEYS];
const AIM_KEYS = ["job", "fan", "zoom", "spread", "angle", "pan", "tilt", ...SHAPE_KEYS];
const isLaserSelector = (sel: string, laserNames: Set<string>) => sel === "lasers" || sel === "laser" || sel === "class:laser" || laserNames.has(sel) || laserNames.has(sel.replace(/^cluster:/, "").split(":")[0]);
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const grow = (v: unknown, k: number): unknown => (typeof v === "number" ? v * k : v);

/** The bar and beat `beats` beats after the downbeat of `bar`, on the grid (held at the grid's last beat past
 *  its end). */
export function arrivalAt(grid: BeatGrid, bar: number, beats: number): { bar: number; beat: number } {
  const t = grid.timeOfBeat(grid.beatOf(grid.timeAt(bar, 1)) + beats);
  const loc = grid.locate(Math.min(t, grid.bars[grid.bars.length - 1].end - 1e-6));
  if (!loc.bar) return { bar, beat: 1 };
  // a creep that runs to the grid's end is held a hair before it, which the rounding would carry to beat n + 1
  return { bar: loc.bar.i, beat: Math.min(loc.bar.beats.length + 0.999, Math.round((loc.beat + loc.beatFrac) * 1000) / 1000) };
}

/** The flat cues a sheet's sections expand to (empty when it has none). `laserNames` says which selectors address
 *  lasers (their look entries become `laser` cues, the others `aim` + `colour` + `intensity`); the grid gives the
 *  sections' lengths in beats. Throws LookError listing every problem. */
export function expandSections(sheet: SheetWithLooks, grid: BeatGrid, laserNames: Set<string>): Cue[] {
  const out: Cue[] = [];
  const sections = sheet.sections ?? [];
  if (!sections.length) return out;
  const looks = sheet.looks ?? {};
  const programmes = sheet.programmes ?? {};
  const problems: string[] = [];
  sections.forEach((s, i) => {
    const where = `sections[${i}] (bar ${s.bar})`;
    if (typeof s.bar !== "number" || typeof s.bars !== "number" || s.bars < 1) { problems.push(`${where}: needs bar and bars (>= 1)`); return; }
    const look = looks[s.look];
    if (!look) { problems.push(`${where}: no look "${s.look}" (looks: ${Object.keys(looks).join(", ") || "none"})`); return; }
    const g = num(s.growth) ?? 0;
    const kSpread = 1 + g / 4, kLevel = 1 + 0.15 * g, kSpeed = 1 + g / 4;
    // programme speeds and rates grow in octaves (the power of two nearest the plain factor) so they stay on the grid
    const kGrid = Math.pow(2, Math.round(Math.log2(kSpeed)));
    const transition = num(look.transition) ?? 2;
    const fade = num(look.fade) ?? transition;
    const note = `look ${s.look}${g ? ` (growth ${g})` : ""}`;
    let beats = 0;
    for (let b = s.bar; b < s.bar + s.bars; b++) {
      if (!grid.has(b)) { problems.push(`${where}: bar ${b} is outside the grid`); return; }
      beats += grid.bar(b).beats.length;
    }
    const first = i === 0;
    const cue = (fixtures: string[], action: string, params: Record<string, unknown>, extra: Partial<Cue> = {}): Cue => ({ bar: s.bar, beat: 1, fixtures, action, params, layer: "section", note, ...extra });
    // the camera: a cut on the downbeat, or a cut and a creep toward the look point that leaves at the cut and
    // arrives `beats` later (a creep is mechanical: its cue sits on its arrival)
    if (look.camera !== undefined) {
      const cam = typeof look.camera === "string" ? { preset: look.camera } : look.camera;
      out.push(cue(["camera"], "camera", { move: "cut", preset: cam.preset }));
      if (cam.move === "creep") {
        const creepBeats = cam.beats ?? beats;
        const arrive = arrivalAt(grid, s.bar, creepBeats);
        out.push(cue(["camera"], "camera", { move: "creep", preset: cam.preset, toward: cam.toward ?? 0.15 }, { bar: arrive.bar, beat: arrive.beat, duration_beats: creepBeats }));
      }
    }
    if (look.haze) out.push(cue(["haze"], "haze", { ...look.haze }, { duration_beats: fade }));
    if (look.wall) out.push(cue(["wall"], "wall", { ...look.wall }, { duration_beats: fade }));
    for (const [sel, role] of Object.entries(look.roles ?? {})) {
      const tr = num(role.transition) ?? transition;
      // a role's own transition sets its fades too unless it gives a fade of its own
      const fd = num(role.fade) ?? (num(role.transition) !== undefined ? tr : fade);
      if (isLaserSelector(sel, laserNames)) {
        const params: Record<string, unknown> = {};
        for (const k of LASER_KEYS) if (role[k] !== undefined) params[k] = role[k];
        if (params.spread !== undefined) params.spread = grow(params.spread, kSpread);
        if (params.fan !== undefined) params.fan = grow(params.fan, kSpread);
        if (typeof params.intensity === "number") params.intensity = Math.min(1, params.intensity * kLevel);
        if (typeof params.colour_rate === "number") params.colour_rate = params.colour_rate * kGrid;
        if (params.mask && typeof params.mask === "object" && typeof (params.mask as Record<string, unknown>).rate === "number") params.mask = { ...(params.mask as Record<string, unknown>), rate: ((params.mask as Record<string, unknown>).rate as number) * kGrid };
        if (first && params.job !== undefined) params.preset = true;
        if (first) delete params.move_beats;
        if (Object.keys(params).length) out.push(cue([sel], "laser", params, { duration_beats: first ? 0 : fd }));
      } else {
        const aim: Record<string, unknown> = {};
        for (const k of AIM_KEYS) if (role[k] !== undefined) aim[k === "zoom" ? "angle" : k] = role[k];
        if (aim.fan !== undefined) aim.fan = grow(aim.fan, kSpread);
        if (first && aim.job !== undefined) aim.preset = true;
        if (Object.keys(aim).length) out.push(cue([sel], "aim", aim, { duration_beats: tr }));
        const colour: Record<string, unknown> = {};
        for (const k of ["hex", "rgb", "chase", "rainbow"]) if (role[k] !== undefined) colour[k] = role[k];
        if (Object.keys(colour).length) out.push(cue([sel], "colour", colour, { duration_beats: first ? 0 : fd }));
        const level = num(role.intensity);
        if (level !== undefined) out.push(cue([sel], "intensity", { value: Math.min(1, level * kLevel) }, { duration_beats: first ? 0 : fd }));
      }
    }
    // the section's programmes per selector
    for (const [sel, names] of Object.entries(s.programmes ?? {})) {
      if (!Array.isArray(names)) { problems.push(`${where}: programmes.${sel} must be a list of programme names`); continue; }
      for (const entry of names) {
        // "name" fires on the section's first bar, "name@n" n bars into it
        const at = typeof entry === "string" ? /^(.*?)(?:@(\d+))?$/.exec(entry) : null;
        const name = at ? at[1] : String(entry);
        const offset = at && at[2] !== undefined ? Number(at[2]) : 0;
        const prog = programmes[name];
        if (!prog) { problems.push(`${where}: no programme "${name}" (programmes: ${Object.keys(programmes).join(", ") || "none"})`); continue; }
        if (typeof prog.action !== "string") { problems.push(`programmes.${name}: needs an action`); continue; }
        if (offset >= s.bars) { problems.push(`${where}: "${entry}" fires ${offset} bars into a section of ${s.bars}`); continue; }
        const params: Record<string, unknown> = { ...(prog.params ?? {}) };
        if (prog.action === "shape" && typeof params.speed === "number") params.speed = params.speed / kGrid;
        if (prog.action === "chase" && typeof params.rate === "number") params.rate = params.rate * kGrid;
        if (prog.action === "strobe" && typeof params.rate === "number") params.rate = params.rate * kSpeed;
        if (prog.action === "aim" && typeof params.fan === "number") params.fan = params.fan * kSpread;
        if (prog.action === "colour" && params.chase && typeof params.chase === "object" && typeof (params.chase as Record<string, unknown>).rate === "number") params.chase = { ...(params.chase as Record<string, unknown>), rate: ((params.chase as Record<string, unknown>).rate as number) * kGrid };
        if (prog.action === "colour" && params.rainbow && typeof params.rainbow === "object" && typeof (params.rainbow as Record<string, unknown>).speed === "number") params.rainbow = { ...(params.rainbow as Record<string, unknown>), speed: ((params.rainbow as Record<string, unknown>).speed as number) / kGrid };
        if (prog.action === "laser") {
          if (typeof params.colour_rate === "number") params.colour_rate = params.colour_rate * kGrid;
          if (params.mask && typeof params.mask === "object" && typeof (params.mask as Record<string, unknown>).rate === "number") params.mask = { ...(params.mask as Record<string, unknown>), rate: ((params.mask as Record<string, unknown>).rate as number) * kGrid };
          if (typeof params.roll_rate === "number") params.roll_rate = params.roll_rate * kSpeed;
        }
        const every = num(prog.every);
        const firstBar = s.bar + offset;
        const bars = every && every > 0 ? Array.from({ length: Math.ceil((s.bars - offset) / every) }, (_, k) => firstBar + k * every) : [firstBar];
        for (const bar of bars) {
          const beat = num(prog.beat) ?? 1;
          if (!grid.has(bar) || beat < 1 || beat > grid.bar(bar).beats.length + 0.999) { problems.push(`programmes.${name} at ${where}: bar ${bar} beat ${beat} is outside the grid`); continue; }
          let duration = prog.duration_beats;
          // no duration and no repeat: the programme runs from where it fires to the section's end
          if (duration === undefined && every === undefined) { duration = 0; for (let b = bar; b < s.bar + s.bars; b++) duration += grid.bar(b).beats.length; }
          out.push({ bar, beat, fixtures: [sel], action: prog.action, params, duration_beats: duration, easing: prog.easing, layer: "programme", note: `${entry} in ${note}` });
        }
      }
    }
  });
  if (problems.length) throw new LookError(sheet.track ?? "sheet", problems);
  return out;
}
