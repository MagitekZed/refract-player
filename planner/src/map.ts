// The slice of the song map (docs/SONG-MAP-SCHEMA.md, schema 1.0) the planner reads. Consumers must ignore
// fields they do not know, so this is deliberately narrower than the viewer's mirror of the schema.

export interface MapBar {
  i: number; start: number; end: number; beats: number[]; n_beats: number;
  tempo_bpm?: number | null; has_grid: boolean; pickup?: boolean; kit_active?: boolean;
}
export interface MapSpan { start: number; end: number; reason?: string; bars?: number[] }
export interface MapSection {
  i: number; label: string; start: number; end: number; bar_start: number; bar_end: number;
  identity?: string; phrases?: number[];
  tags?: Record<string, [string, number]>;
  tags_relative?: { up: [string, number][]; down: [string, number][] };
}
export interface MapPartTraj { n: number; density: number; subdivision: string; subdivision_fit?: number; active: boolean }
export interface MapTrajBar {
  i: number; start: number; end: number; parts: Record<string, MapPartTraj>;
  loudness_lufs?: number | null; drum_density: number; drum_events?: number; kit_active: boolean; novelty?: number;
}
export interface MapPart { kind: string; source?: string; tier?: string; events?: [number, number][]; notes?: number[][] }
export interface SongMap {
  schema_version: string;
  track: { slug: string; title: string; duration_s: number; source_sha256?: string };
  grid: { bars: MapBar[]; no_grid_spans: MapSpan[]; no_kit_spans?: MapSpan[]; kit_absent?: boolean; tempo_global_bpm?: number | null };
  structure: { sections: MapSection[]; phrases: MapSection[] };
  parts: Record<string, MapPart>;
  trajectory: MapTrajBar[];
  character?: { song_tags: Record<string, [string, number][]> } | null;
}

/** Hits per beat for a trajectory subdivision; null where the lane has no pattern (none, sparse, free). */
export function hitsPerBeat(subdivision: string | undefined): number | null {
  switch (subdivision) {
    case "quarter": return 1;
    case "8th": return 2;
    case "16th": return 4;
    case "8th-triplet": return 3;
    case "16th-triplet": return 6;
    default: return null;
  }
}

/** Whether the kit plays in bar i: the bar's own flag, outside every pulse-without-kit span, on a usable grid. */
export function kitActive(map: SongMap, i: number): boolean {
  const bar = map.grid.bars[i];
  if (!bar || !bar.has_grid || !bar.beats?.length) return false;
  if (map.grid.kit_absent) return false;
  const flag = bar.kit_active ?? map.trajectory[i]?.kit_active ?? false;
  if (!flag) return false;
  for (const s of map.grid.no_kit_spans ?? []) {
    if (s.bars && s.bars.length === 2 && i >= s.bars[0] && i <= s.bars[1]) return false;
    if (!s.bars && bar.start < s.end && bar.end > s.start) return false;
  }
  return true;
}

export function trajOf(map: SongMap, i: number): MapTrajBar | undefined {
  const t = map.trajectory[i];
  return t && t.i === i ? t : map.trajectory.find((b) => b.i === i);
}
