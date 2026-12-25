// Mirror of docs/SONG-MAP-SCHEMA.md (schema_version 1.0) plus the viewer-only sidecar and the verdict file.
export type Tier = "measured" | "prior";

export interface Bar {
  i: number; start: number; end: number; beats: number[]; n_beats: number;
  tempo_bpm: number | null; confidence: number; has_grid: boolean; pickup: boolean;
  kit_active?: boolean; phase_shift_ms?: number | null;
  beat_phase_corr?: number; beat_phase_concentration?: number; downbeat_moved?: boolean;
}
export interface Span { start: number; end: number; reason: string; bars?: number[] }
export interface Grid {
  beats: number[]; downbeats: number[]; beat_confidence: number[]; bars: Bar[];
  no_grid_spans: Span[]; no_kit_spans: Span[]; kit_absent: boolean;
  tempo_global_bpm: number | null; meter_beats_per_bar: number | null; meter_histogram: Record<string, number>; median_beat_s: number;
  downbeat_smoothing?: { method: string; bar_length_histogram: Record<string, number>; raw_downbeats_kept: number; raw_downbeats_total: number } | null;
  phase_refinement?: { applied: boolean; method?: string; bars_shifted?: number; bars_total?: number; median_abs_shift_ms?: number; max_abs_shift_ms?: number; reason?: string };
  // the grid's self-checks (report section 10): doubled beats, beat phase against the snare, bar phase by vote
  beat_cleanup?: { applied: boolean; dropped?: number; inserted?: number; respaced?: number; dropped_times?: number[]; inserted_times?: number[]; method?: string; reason?: string };
  beat_phase_correction?: { applied: boolean; bars_shifted?: number; bars_total?: number; median_shift_beats?: number; max_shift_beats?: number; spans?: [number, number, number][]; method?: string; reason?: string };
  bar_phase_vote?: { applied: boolean; downbeats_moved?: number; bars_total?: number; bar_lengths_before?: Record<string, number>; bar_lengths_after?: Record<string, number>; spans?: [number, number, boolean][]; evidence_counts?: Record<string, number>; method?: string; reason?: string };
}
export interface Section {
  i: number; label: string; start: number; end: number; bar_start: number; bar_end: number;
  identity?: string; tags?: Record<string, [string, number]>; phrases?: number[];
  tags_relative?: { up: [string, number][]; down: [string, number][] };
}
export type PercEvent = [number, number];                 // time, velocity 0..1
export type Note = [number, number, number, number];      // onset, offset, midi pitch, velocity 0..1 (1.0 when not measured)
export interface Splice { section: string; start: number; end: number; source: string }
export interface Part {
  kind: "percussive" | "pitched"; source: string; tier: Tier; events?: PercEvent[]; notes?: Note[];
  grid_agreement?: number; stem_below_mix_db?: number; selection_reason?: string;
  instruments?: Record<string, number>; velocity_measured?: boolean;
  /** the sub lane (schema 1.1): how long each event rings, parallel to `events` */
  ring_s?: number[]; band_hz?: [number, number];
  verdicts?: VerdictSummary; splices?: Splice[];
}
export interface PartTraj {
  n: number; density: number; rate_hz: number; subdivision: string; subdivision_fit: number;
  ioi_min_beats: number | null; level_db: number | null; level_max_db: number | null;
  n_notes?: number; register?: number; pitch_lo?: number; pitch_hi?: number; active: boolean;
}
export interface TrajBar {
  i: number; start: number; end: number; parts: Record<string, PartTraj>;
  loudness_lufs?: number; loudness_max_lufs?: number; mix_level_db?: number | null; low_weight_db?: number;
  novelty?: number; drum_events: number; drum_density: number; kit_active: boolean;
}
export interface Moment { type: string; part: string | null; bar: number; time: number; detail?: any; section?: string | null; confidence: number }
export interface LayerProv { stage: string; status: string; model?: any; device?: string; runtime_s?: number; error?: string; fallback_from_cuda?: string; variant?: string }
export interface VerdictSummary { ok?: string[]; bad?: string[]; orphaned?: string[] }
export interface Provenance {
  generator: string; generated_at: string; machine: string; layers: Record<string, LayerProv>;
  kit_source_selection: Record<string, { chosen: string; scores: Record<string, any> }>;
  note_source_selection: Record<string, any>;
  absent_parts: Record<string, string>;
  muscriptor: { primary_variant: string | null; timing_corrections: Record<string, any>; instruments: Record<string, number> };
  verdicts: { file: string; lanes: Record<string, VerdictSummary>; source_overrides: Record<string, string>; splices: Record<string, string[]> } | null;
}
export interface SongMap {
  schema_version: string;
  track: { slug: string; title: string; duration_s: number; sample_rate: number; source_sha256: string; source_file: string; analysis_profile: string; generator: string };
  tiers: { grid: Tier; structure: Record<string, Tier>; parts: Record<string, Tier>; trajectory: Tier; moments: Tier; harmony: Tier; character: Record<string, Tier> };
  provenance: Provenance;
  grid: Grid;
  structure: { sections: Section[]; phrases: Section[]; source: string | null; label_set: string[]; note?: string; verdicts?: VerdictSummary };
  parts: Record<string, Part>;
  trajectory: TrajBar[];
  moments: Moment[];
  envelopes: { hop_s: number; db: Record<string, number[]> } | null;
  loudness: { integrated_lufs: number; hop_s: number; momentary_lufs: number[] } | null;
  harmony: { key: { tonic: string; mode: string; score: number; runner_up: string }; chords: [number, number, string, number][]; method: string } | null;
  character: { song_tags: Record<string, [string, number][]> } | null;
}

/** maps/<slug>.eval.json: what the assembler did not pick. Only the viewer reads it. */
export interface AltPart { kind: "percussive" | "pitched"; events?: PercEvent[]; notes?: (number[])[]; grid_agreement?: number; instruments?: string[] }
export interface EvalSidecar {
  schema_version: string; slug: string; analysis_profile: string; source_sha256: string; generated_at: string;
  alternates: Record<string, AltPart>;
  grid: { downbeats_raw?: number[]; downbeat_probability?: number[] | null; beats_unrefined?: number[]; beats_raw?: number[] };
  note_instruments: Record<string, { instruments: string[]; index: number[] }>;
  character_sections: any[];
  drums_stem_below_mix_db: number | null;
}

/** maps/<slug>.verdicts.json: the owner's ✓/✗ per lane per section (key "*" = the whole song). */
export interface VerdictEntry { verdict: "ok" | "bad"; source?: string; note?: string; at?: string; by?: string; profile?: string }
export interface VerdictsFile { schema_version: string; slug: string; _about?: string; lanes: Record<string, Record<string, VerdictEntry>> }
export const VERDICTS_SCHEMA = "1.0-verdicts";
export const LAYER_LANES = ["grid", "structure", "harmony", "moments"];

export function sectionKey(s: Section) { return `${s.label}@${s.start.toFixed(1)}`; }
