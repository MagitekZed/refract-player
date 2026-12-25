// A synthetic song map for the tests: 4/4 bars at a fixed tempo, sections and phrases by bar, a kit pattern
// per bar. Only the fields the planner reads; everything is on a clean grid so expectations are exact.
import type { SongMap, MapBar, MapSection, MapTrajBar, MapPartTraj } from "./map.ts";

export interface SynthSection {
  label: string; identity?: string; bar_start: number; bar_end: number;
  /** phrase boundaries as bar starts inside the section (the section start is always one) */
  phraseStarts?: number[];
  up?: [string, number][]; down?: [string, number][];
  loud?: number;
}
export interface SynthOptions {
  bars?: number;
  bpm?: number;
  sections?: SynthSection[];
  /** kick subdivision per bar: "16th" | "8th" | "quarter" | "none" | "sparse" (default 8th) */
  kick?: (bar: number) => string;
  hats?: (bar: number) => string;
  /** which bars have the kit (default: every bar) */
  kitActive?: (bar: number) => boolean;
  /** snare hits per bar as 1-based beat positions with velocities (default beats 2 and 4 at 0.8) */
  snare?: (bar: number) => [number, number][];
  slug?: string;
}

const hitsOf = (sub: string) => (sub === "16th" ? 4 : sub === "8th" ? 2 : sub === "quarter" ? 1 : sub === "sparse" ? 0.5 : 0);

export function synthMap(o: SynthOptions = {}): SongMap {
  const nBars = o.bars ?? 32;
  const bpm = o.bpm ?? 120;
  const beat = 60 / bpm;
  const kick = o.kick ?? (() => "8th");
  const hats = o.hats ?? (() => "8th");
  const kit = o.kitActive ?? (() => true);
  const snareOf = o.snare ?? (() => [[2, 0.8], [4, 0.8]]);
  const bars: MapBar[] = [];
  const traj: MapTrajBar[] = [];
  const kickEv: [number, number][] = [], snareEv: [number, number][] = [], hatEv: [number, number][] = [];
  const sections = o.sections ?? [{ label: "verse", identity: "A", bar_start: 0, bar_end: nBars - 1 }];
  const loudOf = (i: number) => sections.find((s) => i >= s.bar_start && i <= s.bar_end)?.loud ?? -14;

  for (let i = 0; i < nBars; i++) {
    const start = i * 4 * beat;
    const beats = [0, 1, 2, 3].map((k) => +(start + k * beat).toFixed(4));
    const active = kit(i);
    const ks = active ? kick(i) : "none", hs = active ? hats(i) : "none";
    const kh = hitsOf(ks), hh = hitsOf(hs);
    const sn = active ? snareOf(i) : [];
    bars.push({ i, start: +start.toFixed(4), end: +(start + 4 * beat).toFixed(4), beats, n_beats: 4, tempo_bpm: bpm, has_grid: true, pickup: false, kit_active: active });
    for (let k = 0; k < 4 * kh; k++) kickEv.push([+(start + k * beat / kh).toFixed(4), 0.9]);
    for (let k = 0; k < 4 * hh; k++) hatEv.push([+(start + k * beat / hh).toFixed(4), 0.6]);
    for (const [b, v] of sn) snareEv.push([+(start + (b - 1) * beat).toFixed(4), v]);
    const part = (n: number, sub: string): MapPartTraj => ({ n, density: n / 4, subdivision: n === 0 ? "none" : sub, subdivision_fit: 1, active: n > 0 });
    const parts: Record<string, MapPartTraj> = {
      kick: part(Math.round(4 * kh), ks === "sparse" ? "sparse" : ks),
      snare: part(sn.length, sn.length > 2 ? "8th" : "quarter"),
      hihat: part(Math.round(4 * hh), hs),
    };
    const drum = parts.kick.n + parts.snare.n + parts.hihat.n;
    traj.push({ i, start: bars[i].start, end: bars[i].end, parts, loudness_lufs: active ? loudOf(i) : -30, drum_density: drum / 4, drum_events: drum, kit_active: active });
  }
  // no-kit spans from runs of inactive bars
  const no_kit_spans: SongMap["grid"]["no_kit_spans"] = [];
  for (let i = 0; i < nBars; i++) {
    if (kit(i)) continue;
    let j = i; while (j + 1 < nBars && !kit(j + 1)) j++;
    no_kit_spans.push({ start: bars[i].start, end: bars[j].end, bars: [i, j], reason: "pulse without kit" });
    i = j;
  }
  const phrases: MapSection[] = [];
  const secs: MapSection[] = sections.map((s, si) => {
    const starts = [s.bar_start, ...(s.phraseStarts ?? [])].sort((a, b) => a - b);
    const ids: number[] = [];
    starts.forEach((b, k) => {
      const e = k + 1 < starts.length ? starts[k + 1] - 1 : s.bar_end;
      ids.push(phrases.length);
      phrases.push({ i: phrases.length, label: s.label, identity: s.identity, start: bars[b].start, end: bars[e].end, bar_start: b, bar_end: e });
    });
    return {
      i: si, label: s.label, identity: s.identity, start: bars[s.bar_start].start, end: bars[s.bar_end].end,
      bar_start: s.bar_start, bar_end: s.bar_end, phrases: ids,
      tags_relative: { up: s.up ?? [], down: s.down ?? [] },
    };
  });
  return {
    schema_version: "1.0",
    track: { slug: o.slug ?? "synth", title: "Synthetic", duration_s: bars[nBars - 1].end, source_sha256: "0".repeat(64) },
    grid: { bars, no_grid_spans: [], no_kit_spans, kit_absent: false, tempo_global_bpm: bpm },
    structure: { sections: secs, phrases },
    parts: {
      kick: { kind: "percussive", source: "synth", tier: "measured", events: kickEv },
      snare: { kind: "percussive", source: "synth", tier: "measured", events: snareEv },
      hihat: { kind: "percussive", source: "synth", tier: "measured", events: hatEv },
    },
    trajectory: traj,
    character: { song_tags: { genre: [["alternative rock", 0.5]] } },
  };
}
