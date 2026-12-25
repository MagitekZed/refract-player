// The pulse layer, from the kit lanes and the per-bar trajectory: the kick pumps brightness (and fan width on
// slow patterns) at the bar's subdivision, the snare accents, the hats set the texture rate. It is a pure
// function of the kit: every role's classes get their cues whether or not the structure layer has lit them
// (a pump or an accent on a dark class is nothing, so what shows is the structure layer's choice and the
// timing never depends on the seed). A bar whose kit is out (kit_active false, inside a pulse-without-kit
// span, off the grid) gets nothing: it goes still.
import type { Cue } from "./cues.ts";
import { hitsPerBeat, kitActive, trajOf, type SongMap } from "./map.ts";
import type { BeatGrid } from "./grid.ts";
import { ROLES } from "./fixtures.ts";

export interface BarPattern {
  active: boolean;
  /** kick hits per beat: the pump's subdivision (null: no pattern to pump to) */
  sub: number | null;
  depth: number;
  decay: number;
  /** hats hits per beat: the texture rate (null: no hats pattern) */
  hatsRate: number | null;
}

const DEPTH: Record<number, number> = { 1: 0.35, 2: 0.45, 3: 0.45, 4: 0.55, 6: 0.6 };
const DECAY: Record<number, number> = { 1: 3, 2: 4, 3: 4, 4: 5, 6: 6 };
const FAN_DEPTH: Record<number, number> = { 1: 5, 2: 3 };
export const ACCENT_RELEASE_BEATS = 0.5;
export const ACCENT_GAIN = { min: 0.2, max: 0.6 };
export const TEXTURE_DEPTH = 0.3;

/** What bar i asks of the pulse layer. Pure in the map: the gates recompute it to check the sheet. */
export function barPattern(map: SongMap, i: number, slow = false): BarPattern {
  const still: BarPattern = { active: false, sub: null, depth: 0, decay: 0, hatsRate: null };
  if (!kitActive(map, i)) return still;
  const t = trajOf(map, i);
  if (!t) return still;
  const kick = t.parts.kick, hats = t.parts.hihat;
  let sub = kick?.active ? hitsPerBeat(kick.subdivision) : null;
  if (sub === null && hats?.active) sub = hitsPerBeat(hats.subdivision);
  if (sub === null) {
    const dd = t.drum_density ?? 0;
    sub = dd >= 3 ? 4 : dd >= 1.5 ? 2 : dd > 0 ? 1 : null;
  }
  const depth = sub === null ? 0 : Math.round((slow ? 0.7 : 1) * DEPTH[sub] * 100) / 100;
  const decay = sub === null ? 0 : DECAY[sub];
  const hatsRate = hats?.active ? hitsPerBeat(hats.subdivision) : null;
  return { active: true, sub, depth, decay, hatsRate };
}

/** The accent a snare hit of this velocity earns: a gain on the class's lit level, released over half a beat. */
export function accentGain(vel: number): number {
  const v = Math.min(1, Math.max(0, vel));
  return Math.round((ACCENT_GAIN.min + (ACCENT_GAIN.max - ACCENT_GAIN.min) * v) * 20) / 20;
}

interface Run { key: string; startBar: number; beats: number; cue: Omit<Cue, "bar" | "beat" | "duration_beats"> }

export function planPulse(map: SongMap, grid: BeatGrid, slowBars: Set<number>): { cues: Cue[] } {
  const cues: Cue[] = [];
  const runs: Record<"pump" | "fan" | "texture", Run | null> = { pump: null, fan: null, texture: null };
  const flush = (ch: keyof typeof runs) => {
    const r = runs[ch];
    if (!r) return;
    cues.push({ ...r.cue, bar: r.startBar, beat: 1, duration_beats: r.beats });
    runs[ch] = null;
  };
  const extend = (ch: keyof typeof runs, key: string | null, bar: number, beats: number, make: () => Run["cue"]) => {
    const r = runs[ch];
    if (key === null) { flush(ch); return; }
    if (r && r.key === key) { r.beats += beats; return; }
    flush(ch);
    runs[ch] = { key, startBar: bar, beats, cue: make() };
  };
  const snare = map.parts.snare?.events ?? [];
  let si = 0;

  let prevBar = -2;
  for (const bar of map.grid.bars) {
    const i = bar.i;
    if (!grid.has(i) || i !== prevBar + 1) { flush("pump"); flush("fan"); flush("texture"); }
    prevBar = i;
    if (!grid.has(i)) continue;
    const slow = slowBars.has(i);
    const p = barPattern(map, i, slow);
    const beats = bar.beats.length;

    extend("pump", p.active && p.sub !== null ? `${p.sub}|${p.depth}|${p.decay}` : null, i, beats,
      () => ({ fixtures: [...ROLES.pump], action: "pulse", params: { subdivision: p.sub, depth: p.depth, decay: p.decay }, layer: "pulse" }));

    // the fan pump is mechanical: it breathes only on slow patterns (never a twitch), and not in slow sections
    extend("fan", p.active && p.sub !== null && p.sub <= 2 && !slow ? `${p.sub}` : null, i, beats,
      () => ({ fixtures: [...ROLES.fanPump], action: "pulse", params: { channel: "fan", subdivision: p.sub, depth: FAN_DEPTH[p.sub!] }, easing: "inout", layer: "pulse" }));

    extend("texture", p.active && p.hatsRate !== null ? `${p.hatsRate}` : null, i, beats,
      () => ({ fixtures: [...ROLES.texture], action: "texture", params: { rate: p.hatsRate, depth: TEXTURE_DEPTH }, layer: "pulse" }));

    // snare accents: every hit quantised to the bar's 8th grid (whole beats only when the snare runs denser
    // than two a beat), one accent per slot, its gain from the measured velocity
    while (si < snare.length && snare[si][0] < bar.start) si++;
    if (p.active) {
      const dens = trajOf(map, i)?.parts.snare?.density ?? 0;
      const slots = new Map<number, number>();
      for (let k = si; k < snare.length && snare[k][0] < bar.end; k++) {
        const [t, vel] = snare[k];
        const x = grid.coordOfTime(t) - grid.coord(i, 1);
        const q = Math.max(0, Math.round(x * 2) / 2);
        if (q >= beats) continue;
        if (dens > 2 && q !== Math.floor(q)) continue;
        slots.set(q, Math.max(slots.get(q) ?? 0, accentGain(vel)));
      }
      for (const [q, gain] of [...slots].sort((a, b) => a[0] - b[0])) {
        cues.push({ bar: i, beat: q + 1, fixtures: [...ROLES.accent], action: "accent", params: { gain }, duration_beats: ACCENT_RELEASE_BEATS, easing: "out", layer: "pulse" });
      }
    }
  }
  flush("pump"); flush("fan"); flush("texture");
  return { cues };
}
