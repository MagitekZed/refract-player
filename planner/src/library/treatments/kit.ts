// What every treatment needs to write a passage: a fragment builder (looks, programmes, sections and cues in roles),
// the reading's bars inside the passage, its phrases, the voice's gaps, the lead's spans, the fills and the pickups,
// and the class's tables. Nothing here chooses by taste; the treatments do.
import type { Ctx, Fragment, FragCue, ProgArgs, RoleRef, Spend, LibLook, Cls, JobName, Order, FastLine } from "../types.ts";
import type { BarReading } from "../../reading/types.ts";
import { NO_SPEND, moves } from "../types.ts";
import { make } from "../programmes.ts";
import { LOOK_BY_ID } from "../looks.ts";
import { partByIn, partRateIn, stabChase, STAB_ORDERS, fastLine, walkChase, lookKeysMask, phrasesIn, phraseChases, PHRASE } from "../song.ts";
import { RESTED } from "../cast.ts";
import { LASER_ROLES } from "../types.ts";
import { hashKey, pick } from "../rng.ts";

/** A bar this many times the song's tempo and more runs at double time: a shape over it is measured on its own beats. */
export const DOUBLE_TIME = 1.5;
/** The shortest a move squeezed into its passage's first beats may take (seconds). */
export const SQUEEZED = 1.2;

export class Frag {
  f: Fragment;
  private sec: { look: string; bar: number; bars: number; growth: number; programmes: Partial<Record<RoleRef, string[]>>; label: string; note?: string } | null = null;
  ctx: Ctx;
  constructor(ctx: Ctx, treatment: string) {
    this.ctx = ctx;
    this.f = { treatment, fn: ctx.fn, looks: {}, programmes: {}, sections: [], cues: [], spend: { ...NO_SPEND } };
  }
  /** Take up a written fragment's section again (a design placed on a passage after its treatment wrote it):
   *  programmes placed through `on` go into that section, under the same two rules, and `done()` puts it back where
   *  it was. */
  static resume(f: Fragment, ctx: Ctx, i = 0): Frag {
    const s = f.sections[i];
    if (!s) throw new Error(`${f.treatment}: no section ${i} to take up`);
    const b = new Frag(ctx, f.treatment);
    b.f = f;
    f.sections.splice(i, 1);
    b.sec = { look: s.look, bar: s.bar, bars: s.bars, growth: s.growth ?? 0, programmes: s.programmes, label: s.label, note: s.note };
    b.resumed = i;
    return b;
  }
  private resumed: number | undefined;
  /** Wear a library look for bars [bar, bar + bars) at a growth; returns this for chaining programme calls. */
  wear(look: string, bar = this.ctx.bar, bars = this.ctx.bars, growth = growthOf(this.ctx), over: Partial<Fragment["looks"][string]> = {}, note?: string): this {
    this.close();
    this.moves = new Map();
    // (a look that plays a part as keys plays it by time where the part cycles a few notes over these bars)
    const lib = LOOK_BY_ID[look];
    const keysBy: { lead?: "time"; voice?: "time" } = {};
    // (the motion pass, `voiceline`: the voice's line is one held beam on every projector of its mount, never by time
    // and never one projector at a time)
    const line = moves(this.ctx.song, "voiceline");
    if (lib) for (const r of Object.values(lib.roles)) if (r?.keys && !keysBy[r.keys] && !(line && r.keys === "voice")) { const part = r.keys === "voice" ? this.ctx.song.voice : this.ctx.song.lead; if (part && partByIn(this.ctx.map, this.ctx.reading, part, bar, bars) === "time") keysBy[r.keys] = "time"; }
    if (Object.keys(keysBy).length) over = { ...over, keysBy };
    // (and as a line on one projector where the part is fast over these bars: song.ts `fastLine`)
    const keysFast: { lead?: FastLine; voice?: FastLine } = {};
    if (lib) for (const r of Object.values(lib.roles)) if (r?.keys && !keysFast[r.keys] && !(line && r.keys === "voice")) { const part = r.keys === "voice" ? this.ctx.song.voice : this.ctx.song.lead; const fast = part ? fastLine(this.ctx.map, this.ctx.reading, this.ctx.song, part, bar, bars) : null; if (fast) keysFast[r.keys] = fast; }
    if (Object.keys(keysFast).length) over = { ...over, keysFast };
    // (the passage's gain on its looks' levels: the rules' size)
    if (this.ctx.gain !== undefined && this.ctx.gain !== 1) over = { ...over, gain: this.ctx.gain };
    // (a passage that arrives out of a breath: its first look snaps in on the downbeat, the rules' arrival)
    if (this.ctx.arrives && !this.f.sections.length) over = { ...over, snap: true };
    const key = Object.keys(over).length ? `${look}~${hashKey(0, JSON.stringify(over)).toString(36)}` : look;
    this.f.looks[key] = { look, ...over };
    this.sec = { look: key, bar, bars, growth: round2(growth), programmes: {}, label: `${this.f.treatment} (${this.ctx.cls}${this.ctx.ret ? `, return ${this.ctx.ret}` : ""}${this.ctx.gain !== undefined && this.ctx.gain !== 1 ? `, lifted x${this.ctx.gain}` : ""})`, note };
    // (the keys played by time are single stabs travelling the stage: the member chase, phrase by phrase)
    if (lib) for (const [ref, r] of Object.entries(lib.roles) as [RoleRef, { keys?: "lead" | "voice"; level: number }][]) if (r.keys && (keysBy[r.keys] || keysFast[r.keys]) && r.level > 0) this.stabs(ref, r.keys === "voice" ? this.ctx.song.voice! : this.ctx.song.lead!, 0);
    if (lib) this.leadTurns(lib, bar, bars, keysBy.lead ?? "pitch", keysFast.lead);
    return this;
  }
  /** (the figures) In the busy classes a look's keys play the lead where it leads; where it only repeats over the kit
   *  the role's beam steps on the kick instead, and the part comes back with its next leading bar (reading/lead.ts:
   *  "where it only repeats under the voice, or the same figure runs on under the kit past a phrase, the show follows
   *  the voice or the kick instead"; the lead layer does this for its own mount, a look's own keys did not). A solo's
   *  bars are the part's; a passage a solo's layer plays (Ctx.solo) is left to it. */
  private leadTurns(lib: LibLook, bar: number, bars: number, by: "pitch" | "time", fast?: FastLine): void {
    const lead = this.ctx.song.lead;
    if (!lead || !this.ctx.song.figures || this.ctx.solo || !["mid", "fast", "frantic"].includes(this.ctx.cls)) return;
    const refs = (Object.entries(lib.roles) as [RoleRef, { keys?: string; level: number }][]).filter(([, r]) => r.keys === "lead" && r.level > 0).map(([ref]) => ref);
    if (!refs.length) return;
    let stepping = false;
    for (let k = bar; k < bar + bars; k++) {
      const b = this.ctx.reading.bars[k];
      const solo = this.ctx.reading.solos?.some((x) => k >= x.bars[0] && k <= x.bars[1]);
      const step = !!b && b.i === k && b.lead === "under" && !b.leads && b.kit && !solo;
      if (step === stepping) continue;
      stepping = step;
      this.cue(step
        ? { bar: k, beat: 1, roles: refs, action: "laser", params: { mask: { pattern: "chase", follow: "kick", order: rotation(this.ctx, "keys-turn", STEP_ORDERS, k - bar), width: 1, depth: 0.88 } }, duration_beats: 0, note: "the lead only repeats: its lasers step on the kick" }
        : { bar: k, beat: 1, roles: refs, action: "laser", params: { mask: lookKeysMask(this.ctx.song, lib.id, lead, by, fast) }, duration_beats: 0, note: "the lead leads again: its part note by note" });
    }
  }
  /** A part's stabs on a laser role from bar `from` of the section: the member chase at the part's note rate, its order
   *  turning about every phrase (the beams themselves step on the notes: the time mask). */
  stabs(ref: RoleRef, part: import("../types.ts").Part, from = 0): this {
    if (!this.sec) return this;
    // a fast part: one projector plays its line, and the playing walks the row a neighbour at a time
    const fast = fastLine(this.ctx.map, this.ctx.reading, this.ctx.song, part, this.sec.bar + from, this.sec.bars - from);
    // (the motion pass, `phrases`: a projector plays a phrase, and the playing is handed to its neighbour at the breath)
    if (moves(this.ctx.song, "phrases")) {
      const quiet = this.ctx.cls === "still" || this.ctx.cls === "slow";
      for (const c of phraseChases(phrasesIn(this.ctx.map, this.ctx.reading, part, this.sec.bar + from, this.sec.bars - from, quiet ? PHRASE.max.quiet : PHRASE.max.busy), walkFrom(this.ctx))) {
        const name = `note-phrase-${c.params.order}-p${c.params.start}-${c.duration_beats}b${c.beat !== 1 ? `-at${c.beat}` : ""}`;
        this.f.programmes[name] = { action: c.action, params: c.params, duration_beats: c.duration_beats, ...(c.beat !== 1 ? { beat: c.beat } : {}) };
        (this.sec.programmes[ref] ??= []).push(from + c.k ? `${name}@${from + c.k}` : name);
      }
      return this;
    }
    if (fast) {
      let beats = 0; for (let j = from; j < this.sec.bars; j++) beats += this.ctx.reading.bars[this.sec.bar + j]?.beats ?? 4;
      const c = walkChase(fast.step, beats, walkFrom(this.ctx));
      const name = `note-walk-${c.params.order}-s${fast.step}-${beats}b`;
      this.f.programmes[name] = c;
      (this.sec.programmes[ref] ??= []).push(from ? `${name}@${from}` : name);
      return this;
    }
    const rate = partRateIn(this.ctx.map, this.ctx.reading, part, this.sec.bar, this.sec.bars, this.ctx.song.line);
    for (let k = from, p = 0; k < this.sec.bars; k += 4, p++) {
      const order: string = STAB_ORDERS[(hashKey(this.ctx.song.seed, `stabs:${this.sec.bar}`) + p) % STAB_ORDERS.length];
      let beats = 0; for (let j = k; j < Math.min(this.sec.bars, k + 4); j++) beats += this.ctx.reading.bars[this.sec.bar + j]?.beats ?? 4;
      const c = stabChase(rate, order, beats);
      const name = `note-run-${order}-r${rate}-${beats}b`;
      this.f.programmes[name] = c;
      (this.sec.programmes[ref] ??= []).push(k ? `${name}@${k}` : name);
    }
    return this;
  }
  /** A programme on roles, `at` bars into the current section; args fill the class and the tempo. Two of the rig's
   *  rules are kept here, so no treatment can break them: a move (an aim, a laser's job, lean, spread, cone or roll)
   *  arrives on its beat and leaves `duration` beats earlier, so it never sits on the section's downbeat (the look
   *  arrives there) and never leaves before it (its travel is clamped to fit); and an accent that follows a lane needs
   *  a hit of that lane in its window, a pulse a lane the map carries. */
  /** Whether the last `on` placed its programme anywhere (a move may be left out where another is travelling). */
  placed = false;
  on(roles: RoleRef | RoleRef[], id: string, args: Partial<ProgArgs> = {}, at = 0): this {
    this.placed = false;
    if (!this.sec) throw new Error(`${this.f.treatment}: a programme before any look`);
    if (at >= this.sec.bars || at < 0) return this;
    let a = args;
    // (the keys of a part that is fast from here to the section's end: its line on one projector, song.ts `fastLine`)
    if (id === "keys" && a.lane && !a.sustain && !a.fast) {
      const part = [this.ctx.song.lead, this.ctx.song.voice].find((x) => x?.lane === a.lane);
      const fast = part ? fastLine(this.ctx.map, this.ctx.reading, this.ctx.song, part, this.sec.bar + at, this.sec.bars - at) : null;
      if (fast) a = { ...a, fast };
    }
    // (the motion pass, `contour`: the keys played by time walk the tune)
    if (id === "keys" && a.lane && a.by === "time" && !(a.fast && !a.sustain) && moves(this.ctx.song, "contour")) a = { ...a, contour: true };
    // (and a beam stepping along a fan on a pitched part's notes walks it too; on the kit it steps in its order)
    if (id === "beam-step" && a.lane && moves(this.ctx.song, "contour")) a = { ...a, contour: true };
    let probe = make(id, { cls: this.ctx.cls, tempo: this.ctx.song.tempo, ...a });
    // the hand-over (the rules'): a move in the passage's last bar leaves the next look too little time to travel where
    // that bar is short (One's chorus converging over the pit, then its columns: 2.5 s of travel in a 1.9 s bar); it
    // arrives a bar earlier
    if (this.ctx.endRoom && isMove(probe) && at >= 2 && this.sec.bar + at === this.ctx.bar + this.ctx.bars - 1) {
      const x = this.ctx.reading.bars[this.sec.bar + at];
      if (x && x.end - x.start < this.ctx.endRoom) at -= 1;
    }
    // a beat past a short bar's last (beat 4 of a three-beat bar) lands on its last, as a flat cue's does
    const nb = this.ctx.reading.bars[this.sec.bar + at]?.beats ?? 4;
    if ((probe.beat ?? 1) >= nb + 1) { a = { ...a, beat: nb }; probe = make(id, { cls: this.ctx.cls, tempo: this.ctx.song.tempo, ...a }); }
    let list = Array.isArray(roles) ? roles : [roles];
    const fire = this.beatsBetween(this.sec.bar, this.sec.bar + at) + ((probe.beat ?? 1) - 1);
    const ballyhoo = probe.action === "shape" && probe.params.kind === "ballyhoo";
    if (isMove(probe) || ballyhoo) {
      if (at === 0 && !ballyhoo) return this;
      let dur = probe.duration_beats ?? 0;
      // a walk among places ends two beats before the section does (the next look's own move leaves from there)
      if (ballyhoo) {
        const room = this.beatsBetween(this.sec.bar, this.sec.bar + this.sec.bars) - fire - 2;
        if (room < 4) return this;
        if (dur > room) { dur = room; a = { ...a, duration: dur }; }
      }
      if (!ballyhoo && dur > fire) {
        // a move squeezed into the beats its passage has before it: under SQUEEZED seconds it would snap where it was
        // meant to travel (and outrun the heads at a fast tempo: One's three-beat bars at its end), so it is left out
        let s = 0; for (let b = this.sec.bar, left = fire; left > 0 && b <= this.sec.bar + at; b++) { const x = this.ctx.reading.bars[b]; const n = x?.beats ?? 4; const take = Math.min(n, left); s += x ? ((x.end - x.start) * take) / n : (take * 60) / Math.max(40, this.ctx.song.tempo); left -= take; }
        if (s < SQUEEZED) return this;
        dur = fire; a = { ...a, duration: dur };
      }
      // one move at a time on a fixture: a move whose travel overlaps another's on the same role is left out there
      // (a staggered front takes up to three more steps: after its beat, or before it when it ends there)
      // (a front crossing the stage runs member by member, up to eight heads: seven steps; or the beats it was asked
      // to cross in)
      const across = probe.params.stagger_order === "left-right" || probe.params.stagger_order === "right-left";
      const tail = typeof probe.params.stagger_across === "number" ? probe.params.stagger_across : typeof probe.params.stagger === "number" ? (across ? 7 : 3) * probe.params.stagger : 0;
      const span: [number, number] = ballyhoo ? [fire, fire + dur] : probe.params.stagger_end === true ? [fire - dur - tail, fire] : [fire - dur, fire + tail];
      if (!ballyhoo && span[0] < 0) return this;
      list = list.filter((r) => {
        const keys = moveKeys(r);
        if (keys.some((k) => (this.moves.get(k) ?? []).some(([l, e]) => span[0] < e + 1e-6 && span[1] > l - 1e-6))) return false;
        for (const k of keys) (this.moves.get(k) ?? this.moves.set(k, []).get(k)!).push(span);
        return true;
      });
      if (!list.length) return this;
    }
    // a shape the class cannot follow at this section's growth (the rig grows its speed in octaves) is slowed by
    // octaves until it can: the slew gate warns, it never clips
    let slower = 1;
    if (probe.action === "shape" && probe.params.kind !== "ballyhoo") {
      const kGrid = Math.pow(2, Math.round(Math.log2(1 + this.sec.growth / 4)));
      const limit = list.reduce((m, r) => Math.min(m, slewOf(r)), Infinity);
      // (on the beats of the bars it runs over where the grid runs at double time there: One's 150-153, where a
      // can-can at the climax's growth asked the heads for 242 degrees a second)
      let tempo = this.ctx.song.tempo;
      for (let k = at, n = Math.max(1, Math.ceil((probe.duration_beats ?? 4) / 4)); k < Math.min(this.sec.bars, at + n); k++) {
        const x = this.ctx.reading.bars[this.sec.bar + k];
        const here = x && x.beats > 0 && x.end > x.start ? (60 * x.beats) / (x.end - x.start) : 0;
        if (here >= DOUBLE_TIME * this.ctx.song.tempo) tempo = Math.max(tempo, here);
      }
      // (and never past the class's slew on any beat it runs over: the rig turns a cycle every `speed` beats of the
      // map's grid however long each beat is, so one short beat in a bar of the song's tempo is where it moves fastest:
      // Boston's Smokin' at 152, a 0.2 s beat among 0.34 s ones, where a scissors at the drop's growth asked for 251)
      const beat = probe.beat ?? 1;
      const left = this.beatsBetween(this.sec.bar + at, this.sec.bar + this.sec.bars) - (beat - 1);
      const run = probe.every !== undefined ? left + (probe.duration_beats ?? 0) : probe.duration_beats ?? left;
      const shortest = 60 / shortestBeat(this.ctx.map, this.sec.bar + at, beat, run);
      while (slower < 8 && (shapePeak(probe.params, tempo, kGrid / slower) > limit * 0.95 || list.some((r) => overSlew(probe.params, shortest, kGrid / slower, slewsOf(r))))) slower *= 2;
    }
    const follow = typeof probe.params.follow === "string" ? (probe.params.follow as string) : null;
    if (follow && probe.action === "pulse" && !laneHits(this.ctx, follow).length) return this;
    if (follow && probe.action === "accent") {
      const t0 = this.ctx.reading.bars[this.sec.bar + at]?.start, last = this.ctx.reading.bars[this.sec.bar + this.sec.bars - 1];
      const dur = probe.duration_beats;
      const t1 = dur !== undefined && dur > 0 && last ? Math.min(last.end, t0 + dur * this.beatLen()) : last?.end;
      if (t0 === undefined || t1 === undefined || !laneHitIn(this.ctx, follow, t0, t1)) return this;
    }
    const name = this.prog(id, a, slower);
    for (const r of list) (this.sec.programmes[r] ??= []).push(at ? `${name}@${at}` : name);
    this.placed = true;
    // (a part played by time on the keys programme: its stabs travel the stage)
    if (id === "keys" && a.lane && (a.fast || a.by === "time")) { const part = [this.ctx.song.lead, this.ctx.song.voice].find((x) => x?.lane === a.lane); if (part) for (const r of list) this.stabs(r, part, at); }
    return this;
  }
  private moves = new Map<string, [number, number][]>();
  private beatsBetween(b0: number, b1: number): number { let n = 0; for (let b = b0; b < b1; b++) n += this.ctx.reading.bars[b]?.beats ?? 4; return n; }
  private beatLen(): number { return 60 / Math.max(40, this.ctx.song.tempo); }
  /** The laser roles the current section's look lights at its growth (with the use's overrides; a role that enters
   *  later counts), split into those that play a part as keys and the rest. */
  lasers(): { lit: RoleRef[]; keys: RoleRef[] } {
    if (!this.sec) return { lit: [], keys: [] };
    const use = this.f.looks[this.sec.look];
    const lib = LOOK_BY_ID[use.look];
    const roles: Record<string, { level: number; from?: number; keys?: string }> = { ...(lib?.roles ?? {}) } as never;
    for (const [r, o] of Object.entries(use.roles ?? {})) roles[r] = Object.assign({ level: 0 }, roles[r] ?? {}, o) as never;
    const lit: RoleRef[] = [], keys: RoleRef[] = [];
    for (const [ref, r] of Object.entries(roles)) {
      if (!(LASER_ROLES as readonly string[]).includes(ref.split(/[#:]/)[0]) || (RESTED as readonly string[]).includes(ref.split(/[#:]/)[0])) continue;
      if (!(r.level > 0) || (r.from ?? 0) > this.sec.growth + 1e-9) continue;
      (r.keys ? keys : lit).push(ref as RoleRef);
    }
    return { lit, keys };
  }
  /** The library look the current section wears (its palette is the section's colours). */
  lookId(): string { return this.sec ? this.f.looks[this.sec.look].look : ""; }
  /** Add to the current section's label (the transport shows it: the motif a chorus opens with). */
  tag(text: string): this { if (this.sec) this.sec.label += ` - ${text}`; return this; }
  /** A layer's note for the passage's label: what it did at a bar (the transport names it as it plays). */
  mark(bar: number, text: string): this { (this.f.marks ??= []).push({ bar, text }); return this; }
  /** Ask the passage's look (a layer's request) to set up a free role: merged into every look this fragment wears. */
  setUp(ref: RoleRef, rl: Partial<import("../types.ts").RoleLook>): this { (this.f.lookRoles ??= {})[ref] = { ...(this.f.lookRoles[ref] ?? {}), ...rl }; return this; }
  /** Make (or reuse) a named programme; `slower` stretches a shape's cycle by that factor. */
  prog(id: string, args: Partial<ProgArgs> = {}, slower = 1): string {
    const a: ProgArgs = { cls: this.ctx.cls, tempo: this.ctx.song.tempo, ...args };
    const p = make(id, a);
    if (slower > 1 && typeof p.params.speed === "number") p.params = { ...p.params, speed: p.params.speed * slower };
    const name = progName(id, args) + (slower > 1 ? `-x${slower}` : "");
    this.f.programmes[name] = p;
    return name;
  }
  /** A flat cue from a library programme at a bar and beat (layers write these; they wear no look). */
  cueProg(roles: RoleRef[] | "wall" | "haze", bar: number, beat: number, id: string, args: Partial<ProgArgs> = {}): this {
    const p = make(id, { cls: this.ctx.cls, tempo: this.ctx.song.tempo, ...args });
    return this.cue({ bar, beat: beat + ((p.beat ?? 1) - 1), roles, action: p.action, params: p.params, duration_beats: p.duration_beats ?? 0, note: p.note });
  }
  /** A flat cue; a beat past the bar's last (a pickup on beat 4 of a three-beat bar) lands on its last beat. */
  cue(c: FragCue): this {
    const n = this.ctx.reading.bars[c.bar]?.beats ?? 4;
    this.f.cues.push(c.beat >= n + 1 ? { ...c, beat: n } : c);
    return this;
  }
  /** Whether the passage may spend `n` more of `kind`: its allowance (`ctx.allow`, the rules' budget) less what it has
   *  spent so far. No allowance, no limit. */
  may(kind: keyof Spend, n = 1): boolean { const a = this.ctx.allow?.[kind]; return a === undefined || this.f.spend[kind] + n <= a + 1e-9; }
  spend(s: Partial<Spend>): this { for (const [k, v] of Object.entries(s)) (this.f.spend as unknown as Record<string, number>)[k] += v as number; return this; }
  private close(): void {
    if (!this.sec) return;
    const s = this.sec;
    const written = { bar: s.bar, bars: s.bars, look: s.look, growth: s.growth, programmes: s.programmes, label: s.label, ...(s.note ? { note: s.note } : {}) };
    if (this.resumed !== undefined) { this.f.sections.splice(this.resumed, 0, written); this.resumed = undefined; }
    else this.f.sections.push(written);
    this.sec = null;
  }
  done(): Fragment { this.close(); return this.f; }
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** A programme that moves something mechanical (it arrives on its beat): an aim, or a laser cue that changes its job,
 *  its lean, its spread, its cone or its roll. Intensities, masks, colours, spins and shapes fire on the beat. */
export function isMove(p: { action: string; params: Record<string, unknown> }): boolean {
  if (p.action === "aim") return true;
  if (p.action !== "laser") return false;
  if (p.params.restore === true) return true;
  return ["job", "pan", "tilt", "spread", "ring", "roll", "fan"].some((k) => p.params[k] !== undefined);
}

/** The fixtures a role reference moves, for keeping one move at a time: an ordered role's members one by one. */
function moveKeys(r: RoleRef): string[] {
  const role = r.split(/[#:]/)[0];
  if (r.includes("#")) return [r];
  if (role === "house") return ["house#1", "house#2", "house#3"];
  return [role];
}
/** The slews (degrees a second on pan, tilt and zoom) of the fixture classes the roles are cast on: the rig's
 *  (rig/src/rig.ts SLEW_DEFAULTS; a rig test holds the two together). */
export type Slews = { pan: number; tilt: number; zoom: number };
export const CLASS_SLEW: Record<"spot" | "beam" | "wash" | "laser" | "strobe" | "blinder", Slews> = {
  spot: { pan: 200, tilt: 160, zoom: 40 },
  beam: { pan: 300, tilt: 240, zoom: 80 },
  wash: { pan: 120, tilt: 100, zoom: 30 },
  laser: { pan: 1500, tilt: 1500, zoom: 1500 },
  strobe: { pan: 120, tilt: 100, zoom: 30 },
  blinder: { pan: 120, tilt: 100, zoom: 30 },
};
/** The slews of the class a role's fixtures are. */
export function slewsOf(r: RoleRef): Slews {
  const role = r.split(/[#:]/)[0];
  if (role.endsWith("lasers")) return CLASS_SLEW.laser;
  if (role === "wash") return CLASS_SLEW.wash;
  if (role === "shafts" || role === "house-shafts") return CLASS_SLEW.beam;
  if (role === "strobes") return CLASS_SLEW.strobe;
  if (role === "blinders") return CLASS_SLEW.blinder;
  return CLASS_SLEW.spot;
}
/** The slowest axis (degrees a second) of the class a role's fixtures are. */
function slewOf(r: RoleRef): number {
  const s = slewsOf(r);
  return Math.min(s.pan, s.tilt);
}
/** Whether a shape asks more than a class's slew of any channel it moves (as the rig's gate reads it: a circle moves
 *  pan by `size` and tilt by `size_tilt`, a can-can tilt, the rest their `channel`, tilt by default), at a tempo, its
 *  cycle shortened by `k`. */
export function overSlew(p: Record<string, unknown>, tempo: number, k: number, slews: Slews): boolean {
  const secs = (Number(p.speed ?? 4) / k) * (60 / tempo);
  const per = p.kind === "triangle" ? 4 : p.kind === "saw" ? 16 : 2 * Math.PI;
  const size = Math.abs(Number(p.size ?? (p.channel === "intensity" ? 0 : 10)));
  const moves: [keyof Slews, number][] = p.kind === "circle" ? [["pan", size], ["tilt", Math.abs(Number(p.size_tilt ?? size))]]
    : p.kind === "can-can" ? [["tilt", size]]
    : p.channel === "intensity" ? []
    : [[p.channel === "pan" || p.channel === "zoom" ? p.channel : "tilt", size]];
  return moves.some(([ch, amp]) => (per * amp) / secs > slews[ch]);
}
/** The map's beats as the rig plays them (rig/src/cues.ts BeatGrid): every bar's beat times in order, then the last
 *  bar's end; and where each bar's first beat sits in that list. */
const BEAT_TIMES = new WeakMap<object, { times: number[]; first: Map<number, number> }>();
function beatTimes(map: Ctx["map"]): { times: number[]; first: Map<number, number> } {
  let g = BEAT_TIMES.get(map);
  if (!g) {
    const bars = map.grid.bars.filter((b) => Array.isArray(b.beats) && b.beats.length > 0);
    const times: number[] = [], first = new Map<number, number>();
    for (const b of bars) { first.set(b.i, times.length); times.push(...b.beats); }
    if (bars.length) times.push(bars[bars.length - 1].end);
    g = { times, first };
    BEAT_TIMES.set(map, g);
  }
  return g;
}
/** The shortest beat (seconds) on the map's grid over `beats` beats from beat `beat` (1-based) of bar `bar`; Infinity
 *  where the grid has no such bar. */
export function shortestBeat(map: Ctx["map"], bar: number, beat: number, beats: number): number {
  const { times, first } = beatTimes(map);
  const k0 = first.get(bar);
  if (k0 === undefined) return Infinity;
  let s = Infinity;
  for (let i = k0 + Math.max(0, Math.floor(beat - 1)), n = 0; n < Math.max(1, Math.ceil(beats)) && i + 1 < times.length; i++, n++) s = Math.min(s, times[i + 1] - times[i]);
  return s;
}
/** A shape's peak angular speed (degrees a second) at a tempo, its cycle shortened by `k` (the growth's octave). */
export function shapePeak(p: Record<string, unknown>, tempo: number, k: number): number {
  const speed = Number(p.speed ?? 4) / k, secs = speed * (60 / tempo);
  if (p.channel === "intensity") return 0;
  const size = Math.max(Number(p.size ?? 0), Number(p.size_tilt ?? 0));
  if (p.kind === "triangle") return (4 * size) / secs;
  if (p.kind === "saw") return (16 * size) / secs;
  return (2 * Math.PI * size) / secs;
}

/** A lane's hits on the map's clock, as the rig hands them to `follow`: a kit lane's events, a pitched lane's onsets. */
/** Whether a lane has a hit from `t0` to before `t1` (seconds): what an accent that follows it needs in its window (the
 *  rig warns of one with nothing to follow). */
export function laneHitIn(ctx: Ctx, lane: string, t0: number, t1: number): boolean {
  return laneHits(ctx, lane).some(([t]) => t >= t0 - 1e-6 && t < t1);
}

export function laneHits(ctx: Ctx, lane: string): [number, number][] {
  const part = ctx.map.parts?.[lane];
  if (!part) return [];
  if (part.events?.length) return part.events as [number, number][];
  return (part.notes ?? []).map((n) => [n[0], n[3] ?? 1] as [number, number]);
}

/** A readable, deterministic programme name from its library id and the arguments that make it differ. */
/** The side of the stage a fast part's playing starts its walk from in a passage (the seed's; every laser that plays
 *  the part there starts from the same side, so the floor and the top play as one player). */
export function walkFrom(ctx: Pick<Ctx, "song" | "bar">): "left" | "right" { return hashKey(ctx.song.seed, `walk:${ctx.bar}`) % 2 ? "right" : "left"; }

export function progName(id: string, a: Partial<ProgArgs>): string {
  const parts: string[] = [id];
  if (a.lane) parts.push(a.lane);
  if (a.order) parts.push(a.order);
  if (a.steps) parts.push(a.steps);
  if (a.job) parts.push(a.job.replace("focus:", ""));
  if (a.jobs) parts.push(a.jobs.map((j) => j[0]).join(""));
  if (a.value !== undefined) parts.push(`v${Math.round(a.value * 100)}`);
  if (a.fan !== undefined) parts.push(`f${a.fan}`);
  if (a.width !== undefined) parts.push(`w${a.width}`);
  if (a.lo !== undefined) parts.push(`${a.lo}-${a.hi}`);
  if (a.fast) parts.push(`fast-${a.fast.by}-${a.fast.lo}-${a.fast.hi}-r${Math.round(a.fast.release * 100)}${a.fast.swell ? "-s" : ""}${a.fast.glide ? `-g${Math.round(a.fast.glide * 100)}` : ""}`);
  if (a.hex) parts.push(a.hex.slice(1));
  if (a.colours) parts.push(a.colours.map((c) => c.slice(1, 4)).join(""));
  if (a.beats !== undefined) parts.push(`${a.beats}b`);
  if (a.beat !== undefined) parts.push(`at${a.beat}`);
  if (a.every !== undefined) parts.push(`e${a.every}`);
  if (a.duration !== undefined) parts.push(`d${a.duration}`);
  if (a.seed !== undefined) parts.push(`s${a.seed}`);
  if (a.pose) parts.push(hashKey(0, JSON.stringify(a.pose)).toString(36).slice(0, 6));
  return parts.join("-");
}

/** The growth a passage wears: its return count, scaled by what returns grow (the choruses and drops a whole step a
 *  return, the verses three quarters, the rest half), two steps at most; and never under the passage's lift (the
 *  rules' size, rules/size.ts: the climax fully grown). */
export function growthOf(ctx: Ctx): number {
  const k = ctx.fn === "chorus" || ctx.fn === "drop" ? 1 : ctx.fn === "verse" ? 0.75 : 0.5;
  return Math.min(2, Math.max(Math.min(2, ctx.ret) * k, ctx.lift ?? 0));
}

/** The reading's bars in the passage (missing bars, outside the map's grid, are skipped). */
export function barsIn(ctx: Ctx): (BarReading & { k: number })[] {
  const out: (BarReading & { k: number })[] = [];
  for (let k = 0; k < ctx.bars; k++) { const b = ctx.reading.bars[ctx.bar + k]; if (b && b.i === ctx.bar + k) out.push({ ...b, k }); }
  return out;
}
export const share = (ctx: Ctx, f: (b: BarReading) => boolean): number => { const bs = barsIn(ctx); return bs.length ? bs.filter(f).length / bs.length : 0; };
export const kitShare = (ctx: Ctx) => share(ctx, (b) => b.kit);

/** Phrase starts inside the passage, as offsets: every `len` bars from its first. */
export function phrases(ctx: Ctx, len = 4): number[] { const out: number[] = []; for (let k = 0; k < ctx.bars; k += len) out.push(k); return out; }

/** The voice's gaps that open inside the passage: the bar offset, the beat (on the half beat), the beats they last. */
export function gapsIn(ctx: Ctx): { k: number; beat: number; beats: number }[] {
  const out: { k: number; beat: number; beats: number }[] = [];
  for (const g of ctx.reading.voice.gaps) {
    const b = ctx.reading.bars.find((x) => g.start >= x.start - 1e-6 && g.start < x.end - 1e-6);
    if (!b || b.i < ctx.bar || b.i >= ctx.bar + ctx.bars) continue;
    const beatLen = (b.end - b.start) / Math.max(1, b.beats);
    const beat = Math.max(1, Math.min(b.beats, 1 + Math.round(((g.start - b.start) / beatLen) * 2) / 2));
    out.push({ k: b.i - ctx.bar, beat, beats: g.beats });
  }
  return out;
}

/** Bars of a fill: a snare or tom roll of one and a half hits a beat or more that is not part of a longer roll
 *  (three rolling bars running are a build's roll, not a fill). Offsets in the passage. */
export function fillsIn(ctx: Ctx): number[] {
  const bars = ctx.reading.bars;
  const rolling = (i: number) => (bars[i]?.roll ?? 0) >= 1.5;
  const out: number[] = [];
  for (let k = 0; k < ctx.bars; k++) {
    const i = ctx.bar + k;
    if (!rolling(i) || !bars[i]?.kit) continue;
    if ((rolling(i - 1) && rolling(i - 2)) || (rolling(i - 1) && rolling(i + 1)) || (rolling(i + 1) && rolling(i + 2))) continue;
    out.push(k);
  }
  return out;
}
/** Bars whose last beat carries an isolated tom pickup (Losing My Religion's runs). Offsets in the passage. */
export function pickupsIn(ctx: Ctx): number[] {
  const toms = (ctx.map.parts?.toms?.events ?? []) as [number, number][];
  if (!toms.length) return [];
  const bars = ctx.reading.bars;
  const hasLastBeat = (i: number) => { const b = bars[i]; if (!b) return false; const beatLen = (b.end - b.start) / Math.max(1, b.beats); return toms.some(([t]) => t >= b.end - beatLen - 0.03 && t < b.end + 0.02); };
  const hasAny = (i: number) => { const b = bars[i]; return !!b && toms.some(([t]) => t >= b.start && t < b.end); };
  const out: number[] = [];
  for (let k = 0; k < ctx.bars; k++) { const i = ctx.bar + k; if (bars[i]?.kit && hasLastBeat(i) && !hasAny(i - 1) && !hasAny(i + 1)) out.push(k); }
  return out;
}

/** The lead's state over the passage: offsets of the bars where it leads (exposed, new) and where it only repeats. */
export function leadBars(ctx: Ctx): { leads: number[]; repeats: number[]; alone: number[] } {
  const leads: number[] = [], repeats: number[] = [], alone: number[] = [];
  for (const b of barsIn(ctx)) {
    if (b.lead === "out") continue;
    if (b.leads) leads.push(b.k); else repeats.push(b.k);
    if (b.lead === "alone") alone.push(b.k);
  }
  return { leads, repeats, alone };
}

/** Runs of consecutive offsets: [first, last] each. */
export function runs(ks: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const k of [...ks].sort((a, b) => a - b)) { const last = out[out.length - 1]; if (last && k === last[1] + 1) last[1] = k; else out.push([k, k]); }
  return out;
}

/** The class's dosage of motion: how many laser and head roles change programme each phrase (Sandstorm's middle
 *  ground: one or two mounts moving at a time, in turn by phrase; everything at once is too much). */
export const MOVERS: Record<Cls, { lasers: number; heads: number }> = { still: { lasers: 0, heads: 1 }, slow: { lasers: 1, heads: 1 }, mid: { lasers: 1, heads: 2 }, fast: { lasers: 2, heads: 2 }, frantic: { lasers: 2, heads: 3 } };

/** A seeded pick for this passage and a purpose (the same passage, the same purpose, the same pick). */
export function choose<T>(ctx: Ctx, purpose: string, items: readonly T[]): T { return pick(ctx.song.seed, `${ctx.fn}:${ctx.bar}:${purpose}`, items); }
/** A seeded rotation start: phrase p takes items[(start + p) % n], so neighbours always differ. */
export function rotation<T>(ctx: Ctx, purpose: string, items: readonly T[], p: number): T { const s = hashKey(ctx.song.seed, `${ctx.fn}:${ctx.ret}:${purpose}`) % items.length; return items[(s + p) % items.length]; }

/** Laser roles a look lights (its laser entries with a level, at this growth). */
export function litLasers(look: LibLook | undefined, growth: number): RoleRef[] {
  if (!look) return [];
  return (Object.entries(look.roles) as [RoleRef, { level: number; from?: number; formation?: unknown }][])
    .filter(([ref, r]) => r.formation !== undefined && r.level > 0 && (r.from ?? 0) <= growth && !ref.startsWith("@"))
    .map(([ref]) => ref);
}

/** The orders a beam step walks, one per phrase (Losing My Religion: along the fan, in from the edges, a seeded hop,
 *  out from the middle for the turn). */
export const STEP_ORDERS: Order[] = ["outside-in", "random", "inside-out", "linear", "mirrored"];
/** The orders the hats run across a cluster, one per phrase. */
export const RUN_ORDERS: Order[] = ["left-right", "right-left", "inside-out", "mirrored"];
/** The places a ballyhoo walks among, for a truss that can go to the sky and one that cannot. */
export const BALLY_SKY: JobName[] = ["over-crowd", "sky", "at-stage"];
export const BALLY_HOUSE: JobName[] = ["over-crowd", "at-stage", "floor"];
