# Song map schema 1.2

The song map is the data product of Refract's analysis: one JSON file per track, `maps/<slug>.json`,
that every later consumer (the planner, the viewer, the eval scripts) reads. It is frozen from the
pilot's `0.1-pilot` draft ([PILOT-REPORT.md](PILOT-REPORT.md)) with the decisions in
[PLAN.md](PLAN.md): one source per lane, a trust tier on every layer, nothing in it that exists only
for comparison. Written by `analysis/refract_analysis/songmap.py` (`refract analyze <file>` or
`refract assemble <slug>`).

Three files share a slug:

| File | Written by | Read by | Holds |
|---|---|---|---|
| `maps/<slug>.json` | the assembler | everything | the song map (this document) |
| `maps/<slug>.eval.json` | the assembler | the viewer only | every candidate the assembler did not pick, the other MuScriptor sizes, the raw downbeats, the per-section similarity vectors |
| `maps/<slug>.verdicts.json` | the viewer | the assembler, the viewer | the owner's ✓/✗ per lane per section, with the source they judged |

Conventions: times are seconds on the decoded mix's clock (44.1 kHz, 16-bit, the file the viewer
plays), rounded to 3–4 decimals; bar indices are 0-based positions in `grid.bars` (the viewer shows
them 1-based); levels are dBFS, loudness is LUFS (BS.1770-4); velocities are 0–1; pitches are MIDI
note numbers. Every top-level layer is written on its own line, so maps diff per layer.

## Trust tiers

Every layer is either **measured** (consume directly) or a **prior** (a hint, never load-bearing).
The map says which in `tiers`, and each lane repeats its tier:

```json
"tiers": {
  "grid": "measured",
  "structure": {"boundaries": "measured", "label": "prior", "identity": "prior", "tags": "prior", "tags_relative": "measured"},
  "parts": {"kick": "measured", "bass": "measured", "vocals": "prior", ...},
  "trajectory": "measured", "moments": "prior", "envelopes": "measured", "loudness": "measured",
  "harmony": "prior", "character": {"song_tags": "prior"}
}
```

Measured: beats, bars, meter changes, no-grid and pulse-without-kit spans; kick, snare, hats, toms,
cymbals, bass, guitar, piano and other events; vocals when they come from MuScriptor on the vocal
stem (`source` ending in `@vocal_stem`); section and phrase boundaries; per-bar density,
subdivision, level, loudness; relative character tags. Priors: section labels and identity
letters, vocals from Basic Pitch (the fallback), key and chords, the moments list as currently
thresholded, absolute character tags, and any kit lane the selector could not back with a second
source (`selection_reason` says so). Known gaps (still measured, read with care): dense 16th hats
are under-detected; MuScriptor's "dark" passages fall back to Basic Pitch per lane; a kit lane's
`checker` lists the sections where ADTOF on the mix disagrees with it.

## Top level

```
schema_version  "1.2"
track           what was analysed
tiers           trust tier per layer (above)
provenance      how the map was made: models, runtimes, source selections, verdicts applied
grid            beats, bars, spans
structure       phrases and sections
parts           one lane per instrument / kit piece
trajectory      per-bar state of every lane
moments         typed events derived from the trajectory
envelopes       10 Hz level per lane
loudness        integrated and momentary loudness
harmony         key and chords (prior)
character       song-level tags (prior)
```

### `track`

| Field | Type | Meaning |
|---|---|---|
| `slug` | string | the map's name; `maps/<slug>.json` |
| `title` | string | display title |
| `duration_s` | number | length of the decoded mix |
| `sample_rate` | int | 44100 |
| `source_sha256` | hex | SHA-256 of the source file's bytes: the analysis cache key |
| `source_file` | string | file name of the source (never its path) |
| `analysis_profile` | `medium` \| `full` \| `lean` \| `dev` | which stages and sources fed the map; `medium` is the plan |
| `generator` | string | `refract-analysis <version>` |

### `provenance`

| Field | Meaning |
|---|---|
| `generator`, `generated_at`, `machine` | who wrote the map, when, where |
| `layers.<name>` | per layer: `stage`, `status` (`ok`, `failed`, `skipped`, `not run`), `model`, `device`, `runtime_s`, `error`, `fallback_from_cuda`, `variant` (MuScriptor size) |
| `kit_source_selection.<piece>` | `chosen` source and every candidate's `n`, `agreement` (fraction of onsets within 30 ms of the 16th grid), `eligible`, `score`, `reason` |
| `note_source_selection.<lane>` | MuScriptor vs Basic Pitch per pitched lane: `muscriptor_holes`, `basicpitch_active_bars`, `hole_fraction`, `chosen`, `reason` |
| `absent_parts.<lane>` | lanes left out because their stem is bleed, because no plausible source has any hits, or (vocals) because the vocal stem never comes within 18 dB of the mix or fewer than 20 notes survive the bleed gate: no singer (reason text); `grid.kit_absent` says when it is the whole kit |
| `kit_source_selection.<piece>` | how the piece's source was chosen (`refract_analysis/selection.py`): `chosen`, `confidence` (mean F1 at ±50 ms with the other plausible sources, null when there is nothing to agree with), `tier`, `plausible` (sources under the piece's hits-per-beat ceiling), `reason`, `method`, and `scores` per source (`n`, `per_beat`, `plausible`, `agreement` with the grid, `consensus`, `agrees_with`) |
| `kit_returns` | only where the kit was back from a rest before its lanes were (2026-11-18): `{source: "adtof_mix", kit_level_db, within_db, quiet_s, hits, returns: [{start, end, quiet_s, late_s, hits: {piece: n}}]}`. Where no kit lane and no standing hit of the checker falls for `quiet_s` (2 s) and more, and the checker's hits then run, no two more than 0.75 s apart, up to within 0.75 s of the lanes' own next hit, three of them and more, the run is spliced into the kick, snare and hi-hat lanes (each lane's part under its `splices[]`). A checker hit stands where the drums stem has a transient of its piece's band within 50 ms and sits within `within_db` of `kit_level_db`, the stem's median level at the lanes' own hits. `late_s`: how long after the run's first hit the lanes came back |
| `muscriptor` | `primary_variant`, `timing_corrections` (measured lag per variant and the shift applied), `instruments` (note counts per MuScriptor instrument name) |
| `verdicts` | `null`, or `{file, lanes: {lane: {ok: [keys], bad: [keys], orphaned: [keys]}}, source_overrides: {lane: source}, splices: {lane: [section keys]}}`: what the verdict file did to this map |

### `grid` (measured)

| Field | Type | Meaning |
|---|---|---|
| `beats[]` | seconds | every beat (Beat This!, cleaned of doubled beats, moved onto the snare's backbeat where it sat off the pulse, phase-locked onto the kit where the kit plays) |
| `downbeats[]` | seconds | bar starts after meter-consistent smoothing (Viterbi over bar lengths 2/3/4), re-decoded with the kick / crash / chord-change / section-start vote |
| `beat_confidence[]` | 0–1 per beat | the model's frame activation at the beat |
| `bars[]` | | see below |
| `no_grid_spans[]` | `{start, end, reason}` | where there is no usable grid: before the first beat, beat gaps, low confidence, after the last beat |
| `no_kit_spans[]` | `{start, end, bars: [first, last], reason}` | a pulse is tracked but the kit is not playing (clean intros, breakdowns): do not light these to a beat |
| `kit_absent` | bool | the drums stem is more than 30 dB below the mix for the whole song (no kit at all); the kit lanes are then absent |
| `tempo_global_bpm` | number | median bar tempo |
| `meter_beats_per_bar` | int | the commonest bar length |
| `meter_histogram` | `{"3": n, "4": n}` | bar lengths over the bars that have a grid |
| `median_beat_s` | seconds | median beat interval |
| `downbeat_smoothing` | summary | method, bar-length histogram, raw downbeats kept / total |
| `phase_refinement` | summary | whether the kit lock was applied, bars shifted, median / max shift in ms |
| `beat_cleanup` | summary | the grid's first self-check: doubled beats dropped, the stretches around them re-spaced, gaps filled (with the times), before the downbeats were decoded |
| `beat_phase_correction` | summary | the second: bars whose grid was moved onto the snare's backbeat (the tracker sat a quarter to half a beat off the pulse through the middle of One), median / max shift in beats, `spans` of `[start, end, shift]`, `per_bar` phase estimates |
| `bar_phase_vote` | summary | the third: the downbeat re-decode, how many downbeats moved after kicks, crashes, chord changes and section starts voted, bar lengths before / after, `spans` |

`bars[]`, one per bar (a leading `pickup` bar holds the beats before the first downbeat):

| Field | Meaning |
|---|---|
| `i` | index |
| `start`, `end` | seconds |
| `beats[]` | the bar's beats |
| `n_beats` | 2, 3 or 4 (0 for a bar with no beats) |
| `tempo_bpm` | from the bar's own length |
| `confidence` | mean beat confidence |
| `has_grid` | false inside a no-grid span or below confidence 0.4 |
| `pickup` | true for the leading partial bar |
| `kit_active` | kick, snare and hats together play at least twice in the bar |
| `phase_shift_ms` | how far the kit lock moved this bar's grid (null where not applied) |
| `beat_phase_corr`, `beat_phase_concentration` | the beat-phase correction applied to this bar's region (in beats) and how concentrated the snare phase was; absent where none |
| `downbeat_moved` | true where the bar-phase vote put beat 1 on a beat the first decode had not |

### `structure`

| Field | Meaning |
|---|---|
| `source` | `songformer` or null |
| `label_set[]` | the labels this map uses (`intro`, `verse`, `pre-chorus`, `chorus`, `bridge`, `inst`, `solo`, `outro`, `silence`) |
| `phrases[]` | SongFormer's raw segments: `{i, label, start, end, bar_start, bar_end, identity?, tags?, tags_relative?}` |
| `sections[]` | consecutive same-label phrases merged: the phrase fields plus `phrases[]` (indices) |
| `verdicts` | present when the owner judged section labels: `{ok: [keys], bad: [keys]}` |

Boundaries are measured (the owner found them useful on every track); `label` and `identity`
(a letter from embedding clustering: same letter, same material) are priors. `tags` are absolute
MuQ-MuLan zero-shot tags per group (`energy`, `speed`, `mood`, `texture`, `genre`), a prior;
`tags_relative` (`up` / `down`: tags with their z-score against the song's other sections) is the
measured view: which sections are calmer, denser, darker *for this song*.

### `parts` — one source per lane

Lanes: `kick`, `snare`, `hihat`, `toms`, `cymbals` (percussive) and `bass`, `guitar`, `piano`,
`other`, `vocals` (pitched), and since 1.1 `sub` (percussive, below). A lane is **absent** when its stem is bleed
(listed in `provenance.absent_parts`); a consumer must not assume every lane exists.

| Field | Meaning |
|---|---|
| `kind` | `percussive` or `pitched` |
| `source` | the one source the lane came from: `muscriptor-<variant>` (kit pieces, from the mix run), `muscriptor-<variant>@mix` (pitched lanes), `muscriptor-<variant>@vocal_stem` (vocals: the voice-only run on the vocal stem; `vocal_stem` names which), `basicpitch@<stem>_stem` (fallback), and under the `full` profile also `drumsep_onsets`, `adtof_mix`, `adtof_stem`; or an owner-chosen alternate |
| `vocal_stem` | vocals from MuScriptor on the vocal stem: the stem the run heard, `htdemucs` (medium, lean, dev) or `bsroformer` (full, when the stem exists); the bleed gate and the no-singer rule read that stem's envelope |
| `tier` | `measured`, or `prior` for vocals from Basic Pitch and for a kit lane no second source backs |
| `selection_confidence`, `selection_reason` | kit lanes: the mean agreement (F1 at ±50 ms) with the other plausible sources, and why this source (the profile's policy, consensus, fallback, owner verdict); under the medium profile the only other source is ADTOF on the mix, so a low value can be the checker's fault (Get Lucky's kick: 0.17 against ADTOF, 0.74 against the low band); vocals: the gate applied and how many notes it removed, and how many zero-length or burst notes (a MuScriptor decoder glitch: hundreds of notes at one instant) were dropped first |
| `fill_in` | the vocals lane from MuScriptor on the vocal stem: `{source: "basicpitch@vocals_stem", sung_level_db, within_db, bars, notes, spans[]}`. Bars where the lane was dark although the vocal stem sat within `within_db` of the song's own sung level (`sung_level_db`: the median stem-minus-mix at the lane's notes) and Basic Pitch on the same stem heard at least three sustained notes got Basic Pitch's notes; each span is also listed under `splices[]` with `source: "basicpitch@vocals_stem"`. Gaps shorter than a bar are not reached |
| `band_agreement` | kit lanes under the medium profile: F1 at ±50 ms between the lane and the drums stem's transients in the piece's band, the model-free measure of the lane; `checker.lane_band_agreement` and `checker.checker_band_agreement` put the lane and ADTOF-on-the-mix on the same yardstick |
| `checker` | kit lanes under the medium profile: `{source: "adtof_mix", agreement, window_bars: 4, windows[], spliced_in[], removed[], doubts[]}`. ADTOF on the mix is compared with the lane in 4-bar windows (`lane` and `adtof_mix` hit counts, `f1`, and `stem_transients`: the drums stem's onset transients in the piece's `band`, less those the lane sharing the band accounts for, as `stem_evidence` states). Where the lane is dark, the checker hears a regular part and the band is busy, the checker's hits are spliced in (`spliced_in`, also listed in `splices[]` with `source: "adtof_mix"`); where the lane plays and both the checker and the band are silent, the hits are `removed`; a window neither rule settles is a `doubt` |
| `events[]` | percussive: `[time, velocity]`; under the medium profile the velocity is measured: the onset strength of the drums stem in the piece's band (kick low, snare and toms mid, hats and cymbals high) at the hit, with the song's 99th percentile as 1 (`velocity_measured: true`, `velocity_source` says so) |
| `notes[]` | pitched: `[onset, offset, midi, velocity]`; MuScriptor lanes carry `1.0` and `velocity_measured: false` |
| `instruments` | pitched MuScriptor lanes: note count per instrument name (e.g. `acoustic_guitar`, `distorted_electric_guitar`) |
| `grid_agreement` | percussive: fraction of events within 30 ms of the 16th grid |
| `stem_below_mix_db` | how far the lane's stem peaks below the mix |
| `selection_reason` | why this source and not MuScriptor (coverage rule, vocal recall, owner verdict) |
| `verdicts` | `{ok: [keys], bad: [keys], orphaned: [keys]}` from the verdict file |
| `splices[]` | `{section, start, end, source}` where an owner-chosen alternate was spliced in; on a kit lane also the checker's hits (`source: "adtof_mix"`, with `hits`): a window's (`checker.spliced_in`), or a late return's (`provenance.kit_returns`, with its `reason`) |

### The `sub` lane (1.1, measured)

The mix band-passed between 20 and 60 Hz (a kick's thump, a sub bass, a boom), read on the mix so it holds whatever
stem the separation put the sound in, as a percussive lane: `source` `sub_band@mix`, `band_hz` `[20, 60]`,
`events[]` `[time, velocity]` (an onset where the band's level rises 9 dB within 60 ms; the velocity is its peak
against the song's 99.5th percentile of the band, 0 at 24 dB under), and `ring_s[]` parallel to the events: how
long the band stays within 20 dB of the onset's peak, cut at the next onset (capped at 6 s). A kick on every beat
rings a beat at most; a boom alone rings as long as its tail. Computed by the loudness stage (stage version 4,
plain DSP, no model, seconds per track) and added by the assembler after the trajectory and the moments, which it
leaves as they were: the lane has no `trajectory[].parts` entry and makes no moments. Added 2026-11-09 at the
owner's go-ahead because Sandstorm's signature booms had no lane of their own (they showed only as single kick and
crash hits); the song reading (planner/README.md, "The song reading") reads a boom as a strong sub onset ringing
over a beat where the kick plays no pattern.

### `trajectory[]` (measured)

One entry per bar, `{i, start, end, parts: {...}, ...}`, with per lane:

| Field | Meaning |
|---|---|
| `n` | attacks in the bar (pitched lanes: onsets within 30 ms merged, so a strum counts once) |
| `density` | attacks per beat |
| `rate_hz` | attacks per second |
| `subdivision` | the coarsest grid explaining ≥ 80 % of the attacks: `quarter`, `8th`, `16th`, `8th-triplet`, `16th-triplet`, `free`; `sparse` for one or two hits, `none` for silence |
| `subdivision_fit` | the fraction that grid explains |
| `ioi_min_beats` | 10th-percentile inter-onset interval, in beats |
| `level_db`, `level_max_db` | the lane's stem level over the bar (mean of power, and max) |
| `n_notes`, `register`, `pitch_lo`, `pitch_hi` | pitched lanes: note count, mean MIDI pitch, range |
| `active` | the lane plays in the bar (any attack, or level above −45 dBFS) |

Rolled up per bar: `loudness_lufs`, `loudness_max_lufs`, `mix_level_db`, `low_weight_db` (kick +
bass level), `novelty` (MuQ embedding distance to the previous bar), `drum_events`, `drum_density`
(kit attacks per beat), `kit_active`.

### `moments[]` (prior)

`{type, part, bar, time, detail?, section?, confidence}`. Types: `entrance`, `dropout` (two bars
of the opposite state on each side; kit pieces need two hits in a bar to count), `density_up`,
`density_down` (bar density vs the mean of the two bars before: ×1.8 up / ×0.55 down, held into
the next bar; `detail: {from, to}`), `gear_up`, `gear_down` (subdivision step on kick, hats, snare or
bass held for two bars either side; `detail: {from, to}`), `stop` (a silent bar between busy
ones). Later: `drop`, `climax`.

`confidence` in (0, 1] says how far past its threshold the moment sits: entrances and dropouts
from the density on their active side (one attack per beat = 1.0), density steps 0.5 at the
threshold and 1.0 at twice the step, gear changes the weaker of the two subdivision fits, stops
from how busy the neighbours are. The thresholds are tuned against the verdict files.

### `envelopes`, `loudness`

`envelopes.db.<lane>[]`: RMS level in dBFS every `hop_s` (0.1 s) for every stem that exists (`mix`,
`drums`, `bass`, `vocals`, `other`, `guitar`, `piano`, `kick`, `snare`, `toms`, `hihat`, `ride`,
`crash`), and since 1.1 `sub`: the mix's 20-60 Hz band (the `sub` lane's level). `loudness`: `integrated_lufs`, `hop_s`, `momentary_lufs[]` (400 ms window every 100 ms).

### `harmony` (prior), `character` (prior)

`harmony`: `key: {tonic, mode, score, runner_up}`, `chords[]` as `[start, end, name, score]` (triad
templates on chroma, merged across beats), `method`. `character.song_tags`: per tag group, the
tags ranked by MuQ-MuLan similarity for the whole song.

### `voice` (prior, 1.2)

Whether the lead voice is a woman's: `female`, the probability (0..1) from the voice's colour (the vocal stem's MFCCs
where the voice lane sings the most, `analysis/refract_analysis/stages/voice.py`), and `windows[]` as `{start,
female}`, each 10 s window's own (a duet's lean both ways). Null where the song has no sung window. The band's
figures read it for the singer's hair; nothing else does.

## The eval sidecar: `maps/<slug>.eval.json`

Nothing that consumes the song map reads this file; it exists so the viewer can show what the
assembler did not pick.

| Field | Meaning |
|---|---|
| `schema_version` | `1.0-eval` |
| `slug`, `analysis_profile`, `source_sha256`, `generated_at` | ties the sidecar to its map |
| `alternates.<lane>@<source>` | a lane as another source would have it: `{kind, events \| notes, grid_agreement?, instruments?}`. Includes the kit sources not chosen, Basic Pitch where MuScriptor is primary (and the reverse), the other MuScriptor sizes (`<lane>@muscriptor-<variant>`), `ride` and `crash` separately, and the bleed lanes (`<lane>@<source>(bleed)`). MuScriptor alternates carry an instrument index as the fourth note value, with the names in `instruments[]` |
| `grid.downbeats_raw[]` | Beat This!'s own downbeats before smoothing |
| `grid.downbeat_probability[]` | per beat |
| `grid.beats_unrefined[]` | the beats before the kit lock |
| `grid.beats_raw[]` | Beat This!'s beats before the cleanup and the phase correction |
| `note_instruments.<lane>` | `{instruments[], index[]}`: the MuScriptor instrument of each note of the lane (parallel to `parts.<lane>.notes`) |
| `character_sections[]` | per SongFormer segment: `start`, `end`, `label`, `identity`, `top` tags and the full similarity vector `sims[]` |
| `drums_stem_below_mix_db` | the number behind `grid.kit_absent` |

## The verdict file: `maps/<slug>.verdicts.json`

Written by the viewer (✓/✗ boxes on every lane at every section start, the panel's verdict table,
or `v` / `x` / `c` on the hovered lane), read by the assembler. It generalises the pilot's
`kit_overrides.json`.

```json
{
  "schema_version": "1.0-verdicts",
  "slug": "one",
  "lanes": {
    "hihat": {
      "*":            {"verdict": "ok", "source": "drumsep_onsets", "note": "…", "at": "2026-11-06T…", "profile": "medium"},
      "chorus@75.9":  {"verdict": "bad", "note": "half the 16ths missing"}
    },
    "structure": {"verse@46.2": {"verdict": "bad", "note": "this is the pre-chorus"}}
  }
}
```

- A **lane** is any lane the viewer draws: a part, or `grid`, `structure`, `harmony`, `moments`.
- A **key** is `*` for the whole song or `<label>@<start>` (the section's label and start time to
  one decimal), which survives a re-assembly as long as the structure layer does not move; a key
  that no longer matches a section is reported as `orphaned`.
- An entry rates the lane **as the owner saw it**: with `source`, the alternate of that name from
  the eval sidecar was showing; without it, the map's own lane.
- The assembler applies an `ok` entry with a `source`: for `*`, the lane's source for the whole
  song; for a section, that alternate's events spliced into the lane over the section (recorded in
  `parts.<lane>.splices`). A `bad` entry changes nothing by itself: it is recorded on the lane and
  in `provenance.verdicts` so a consumer can trust the lane less there, and it is what the moment
  thresholds and the fallback rules are tuned against.

## Versioning

`schema_version` is `major.minor`. A minor bump adds fields or moment types; consumers must ignore
fields they do not know. A major bump changes or removes a field. `1.0-eval` and `1.0-verdicts`
follow the map's major version. Changes are listed here under a dated heading.

**1.0 (2026-11-06)** — frozen from `0.1-pilot`: `track.analysis_profile` and `track.generator`;
`tiers`; one source per lane with `tier`; bleed lanes absent; notes always `[on, off, midi, vel]`;
`bars[].kit_active`; `grid.kit_absent`; `moments[].confidence`; `provenance.kit_source_selection`,
`note_source_selection`, `absent_parts`, `muscriptor`, `verdicts`; `alternates`,
`downbeats_raw`, `downbeat_probability`, `beats_unrefined`, `character.sections` and the per-note
instrument index moved to the eval sidecar; the `profile` top-level key, `instruments_muscriptor`,
`muscriptor_primary_variant`, `muscriptor_timing_corrections`, `kit_absent`,
`drums_stem_below_mix_db`, `demoted_bleed_parts` and `sections[].snapped_start` removed.

**1.1 (2026-11-09)** — the `sub` lane (`parts.sub`: the mix's 20-60 Hz onsets with `ring_s`, measured) and
`envelopes.db.sub`. Every other layer is unchanged: the twelve maps were re-assembled after the loudness stage alone
re-ran (no model), and each differs from its 1.0 self only by these two, the version and the loudness provenance
(In Da Club's and Once Upon a Time's envelope of the full profile's BS-RoFormer vocal stem was re-measured too;
nothing in a medium map reads it).

**1.2 (2026-11-16)** — `voice` (`female` and its `windows`, prior): whether the lead voice is a woman's, for the
band's singer. The library's maps had it added in place (`analysis/scripts/voice_backfill.py`) after the voice stage
ran on each; every other layer is unchanged.

**1.2, 2026-11-18** — `provenance.kit_returns` and the splices it lists (an addition, the version as it was): a kit
back from a rest before its lanes takes the checker's run of hits up to their return. Three of the library's 70 maps
have one and were re-assembled from their cached stages (`analysis/scripts/reassemble.py`): Move Along, and The Black
Mages' Battle Theme and J-E-N-O-V-A. A rebuild of each of the three without the rule is the map it had, so nothing
else in them moved; every other map is as it was.
