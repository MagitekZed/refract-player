# Refract plan after the pilot

Written 2026-11-06, at the end of the song-map pilot ([PILOT-REPORT.md](PILOT-REPORT.md)). The
taste rules ([TASTE.md](TASTE.md)) and the four-stage shape are fixed; everything below is the
plan for the rest.

## Decisions taken

- **The song map is accurate enough to build on.** Six tracks, every layer checked by ear at
  least once, the three pilot tracks over seven rounds. Trust tiers:
  - *measured* (consume directly): beats, bars, meter changes, no-grid and pulse-without-kit
    spans; kick, snare, hats, bass, guitar events; section and phrase boundaries; per-bar
    density, subdivision, level, loudness; relative character tags.
  - *priors* (hints, never load-bearing): section labels, section identity letters, vocal
    pitch, key/chords, the moments list as currently thresholded.
  - *known gaps*: dense 16th hats under-detected; MuScriptor vocal recall; MuScriptor "dark"
    passages (handled by the coverage fallback to Basic Pitch).
- **Analysis profile: `medium`** (BS-RoFormer vocals, both ADTOF passes, 6-stem pass,
  SongFormer, MuQ, MuScriptor medium). Near-identical to full, 4–6 min cheaper per track
  (~13.5 min for a 7-minute song on the free GPU). `lean`/`dev` for iteration, `full` only for
  instrument naming.
- **No real-rig output.** Fixture semantics stay virtual; nothing in the data model is shaped
  for DMX. (If it ever becomes fun to add, the cue sheet is the natural export point.)
- **Volumetric haze/fog is part of the look.** It is the gate on the engine choice.
- **TypeScript end to end** (map tooling, planner, viewer, renderer), **Three.js on WebGPU with
  froxel haze for the rig: decided.** Spike A passed both halves of the gate on 2026-11-06: all
  49 heads as beam volumes through haze at 1440p for 5.0 ms of GPU time per frame against the
  16.7 ms budget, and the owner's verdict on the captures ("froxel wins") once the depth-slice
  beading was fixed. The cone-mesh fallback stays in the renderer as a sharper-beam option; the
  Godot fallback is not needed. The desktop shell (Electron or Tauri) is still open.
- **The product is a music player.** The owner's requirement (2026-11-07): a robust music player
  with the rig as its visualizer, not a "play this file" command. Many files added at a time, a
  library, playlists, and progress tracking while analysis and planning run. Phase 3, below.

## Phase 1 — the song map as a data product

*Status 2026-11-06: items 1–3 built ([SONG-MAP-SCHEMA.md](SONG-MAP-SCHEMA.md), `analysis/`,
viewer verdicts; [PILOT-REPORT.md](PILOT-REPORT.md) section 9). Item 4's two new tracks are open.*

1. **Schema v1** (`docs/SONG-MAP-SCHEMA.md`, `schema_version: "1.0"`), frozen from `0.1-pilot`:
   - `track`: slug, title, duration, sample rate, source hash, analysis profile, generator version.
   - `grid`: `beats[]`, `downbeats[]`, `bars[]` (start, end, beats, n_beats, tempo_bpm, has_grid,
     kit_active, phase_shift_ms), `no_grid_spans[]`, `no_kit_spans[]`, `tempo_global_bpm`,
     `meter_histogram`.
   - `structure`: `phrases[]` (SongFormer segments), `sections[]` (merged same-label runs) with
     bar ranges, label (tier: prior), identity (tier: prior), relative tags.
   - `parts`: one source per lane — `kick`, `snare`, `hihat`, `toms`, `cymbals` (events
     `[t, vel]`), `bass`, `guitar`, `piano`, `other`, `vocals` (notes `[on, off, midi, vel]`);
     each with `source`, `tier`, and absent when its stem is bleed.
   - `trajectory[]` per bar: per part `n`, `density`, `rate_hz`, `subdivision`,
     `subdivision_fit`, `level_db`, `register`, `active`; rolled up `loudness_lufs`,
     `low_weight_db`, `novelty`, `drum_density`, `kit_active`.
   - `moments[]`: typed (`entrance`, `dropout`, `density_up/down`, `gear_up/down`, `stop`,
     later `drop`, `climax`), with part, bar, time, detail, and a `confidence`.
   - `envelopes` (10 Hz per part) and `loudness.momentary_lufs` (10 Hz).
   - `provenance.layers` and `kit_source_selection` / `note_source_selection` as now.
   - Everything else the pilot kept for comparison (the alternates, the other MuScriptor sizes,
     the raw downbeats) moves to a sidecar `maps/<slug>.eval.json` that only the viewer reads.
2. **`analysis/` package** from `pilot/refract_pilot`: same stages, same `uv` environment,
   medium profile by default, cache keyed by the source file's content hash with separation
   cached independently of the later layers (so a model swap never repeats the 5-minute part).
   A long-lived worker process that loads models once (saves ~2 of the 13 minutes).
   Invocation stays a CLI (`refract analyze <file>`) so the app can spawn it as a sidecar.
3. **Verdict capture in the viewer**: ✓/✗ per lane per section, saved to
   `maps/<slug>.verdicts.json`; generalises `pilot/kit_overrides.json`. The moment thresholds
   and the fallback rules are tuned against these files, never against theory.
4. **Keep the eval set**: One, Becoming Insane, Losing My Religion, Amaranth, Vagrant Story
   Opening, Someone Like You, plus two more that break new things (a rap track for pitch-less
   vocals and an 808 that is also the bass line; a downtempo track for the slow tempo-octave).

## Phase 2 — the show as a compiler from map to cue sheet

*Status 2026-11-07: planner v0 built (`planner/`, [planner/README.md](../planner/README.md)): the pulse
and structure layers, the taste rules as gates, cue sheets for One and Losing My Religion shown as lanes
in the viewer. See "Planner v0" at the end of this document.*

The look the rig must reach for is collected in [LOOK-REFERENCES.md](LOOK-REFERENCES.md): the
owner's laser-show photos (2026-11-07) and what each asks of the rig, the renderer and the planner.
The rig itself, one fixed house rig at arena scale built from named clusters with jobs, is designed in
[RIG-DESIGN.md](RIG-DESIGN.md) (decided 2026-11-07), which also fixes the order of the rig work. The
house rig landed on main the same day (`rig/scenes/house.json`, 5.5 ms of GPU with everything lit), and that
night the rig began playing planner output through the scene binding (RIG-DESIGN.md, order of work step 4:
`?scene=house&track=one`, the planner's roles bound by the scene file's role map, 4.1 ms of GPU at the planner's
busiest frame). The next step is the planner's: the punctuation layer below and the motion vocabulary it
needs; `rig/cues/showcase-amaranth-house.json` (30 s of Amaranth using every rig action by hand) is its
reference. *Paused 2026-11-08 to define the target first:* the owner's verdict is that nothing built so
far looks like a polished show, only the mechanisms. [SHOW-LANGUAGE.md](SHOW-LANGUAGE.md) is the draft
definition (the five tests of a crafted show, the professional vocabulary, the grammar from song to beat,
the feel mapping, what the rig and the planner must add, and the order of work with hand-written target
shows as the gate); the planner's next layer is written against it once it is agreed.
*Resumed 2026-11-09:* six hand-written target shows are judged and merged as golden references (still, slow, mid,
fast twice, frantic), and the owner decided how the planner is rebuilt (SHOW-LANGUAGE.md section 7 and decisions
14-15): a library distilled from the six sheets and rules that pick and sequence it, the song reading first
(measured against the sheets' song maps), rules that read the lanes at the bar rather than the section labels, and
level rules on the waveform and the loudness.

The algorithm to rebuild is "events, not curves". The planner is a pure function
`(song map, seed) → cue sheet`, keyed to bars and beats, and the renderer only executes cues.
The cue sheet is shown in the viewer as lanes over the map before anything is rendered.

- **Pulse layer**, from the kit: kick → brightness/fan pumps, snare → accents, hats → texture
  rate; the bar's `subdivision` sets the pattern speed. This is the rule Prism could not meet
  (a fast song gets a fast show) and the map hands it over per bar.
- **Structure layer**: sections choose the look (palette, vocabulary); phrases schedule
  development (introduce one element per phrase; long sections must introduce elements);
  identity letters repeat the frame and vary the content.
- **Punctuation**, from moments: entrances bring in rig elements, dropouts and pulse-without-kit
  spans go still ("slow things in metal"), density and gear changes switch pattern speed, the
  loudest dense section is the climax, builds grown backward from it.
- **Character**: relative tags set palette priors; the song-level tags pick the vocabulary family.
- **Constraints** from the taste rules compiled into the planner as gates with teeth:
  mirrored pairs exact, no per-element jitter, beat-sacred arrivals (lookahead + per-class
  slew), motion limits per fixture class, no dimming for focus, near-black canvas.

Cue sheet sketch: `{ bar, beat, fixtures: [...], action, params, duration_beats, easing }` plus
look blocks per section and a camera track (creep/cut only).

## Phase 3 — the player

*Status 2026-11-11: a first cut is built ([rig/README.md](../rig/README.md), "The player"; `rig/player.html` on the
dev server): the library, adding music by folder with a scan, the import queue with per-stage progress, pause, stop
and resume, playlists, a play queue with the usual transport, a track playing as plain audio until its show lands,
and the rig as the show view on the player's clock. Still open from the list below: the desktop shell, and the
viewer's map and cue lanes in the same app.*

*The owner's requirement, 2026-11-07, after the house rig merged:* the final product is a **robust
music player in addition to the visualizer**, not just "play this file". What that fixes for the plan:

- **Library and playlists.** Tracks are added many at a time (files or folders) and kept in a library
  with their maps and plans; playlists and a play queue with the usual transport (play, pause, seek,
  next, previous, shuffle, repeat). A track plays as plain audio before its show exists and as a show
  the moment its plan lands.
- **Progress tracking.** Analysis takes minutes per track on the GPU (about 13.5 minutes for a
  seven-minute song at the medium profile); planning takes under a second. Both run in the background
  against the library, one track at a time on the GPU, with per-track and per-stage progress shown in
  the player. The analysis worker already reports stage events as JSON lines (`refract worker`,
  [../analysis/README.md](../analysis/README.md)); that is the progress feed, and the content-hash
  cache makes a retry or a model swap cheap.
- **One app.** The player, the show view (the rig) and the map and cue lanes of today's viewer belong
  in one application on one timeline; the viewer stays the eval instrument inside it. The desktop
  shell (Electron or Tauri) is decided when this phase starts.
- **Order.** Phase 3 comes after the planner plays on the house rig (RIG-DESIGN order of work 4) and
  after the planner's punctuation layer: the player is built around a show worth watching. Its data
  model can be sketched earlier, since the library's unit, a track with its cached map and its seeded
  plan, already exists in the analysis cache and `maps/`.

## Engine spike (the gate), one week

**Spike A — Three.js on WebGPU, TypeScript.** A rig skeleton: truss portal, floor, LED wall,
three fixture classes (moving-head spot with cone beam, wash, laser), 49 heads in 7 lanes,
mirrored pairs as one object. Volumetrics via a froxel fog grid in a compute pass (TSL): per
frame, accumulate every spot's cone scattering into a 3D grid and ray-march it in the
composite; bloom; haze density as a show parameter. Driven by a hand-written cue sheet for
8 bars of One's heavy section.
*Acceptance*: visible beam volumes through haze for all 49 heads at 60 fps at 1440p on the
4070 Ti, fan/pan motion with per-class slew, one camera creep and one cut, and the owner says
"that's the look". If the froxel pass is the problem, a cheaper fallback (additive soft-cone
meshes with scrolling noise, which is what most stage visualizers do) is tried before giving up.
*Result (2026-11-06)*: built the same day in `rig/` on branch `claude/great-meitner-709d3d`
(write-up and 1440p captures in `rig/README.md` and `rig/spike/`). Performance: 4.15 ms of GPU
time per frame at the finest froxel grid, 5.04 ms after the beading fix, cones 0.61 ms, budget
16.7 ms. Look: the owner's first pass preferred the cone captures because froxel beams aimed
toward the camera broke into beads, one per depth slice; after the scatter pass was changed to
integrate each cone over the slice's depth instead of sampling its centre, the verdict was
"froxel wins". Limits carried into the real renderer: no fog shadows from trusses or heads, the
emitter pass is not depth-tested against the stage, and haze extinction dims the far stage at
high density (the haze slider is a show parameter for that reason).

**Spike B — Godot 4** (not needed: A passed; kept as the record of the fallback): same rig, SpotLight3D with the built-in
volumetric fog (per-light fog energy), WorldEnvironment glow. Driven by the same cue sheet file,
read by a GDScript player. Claude works the editor through a Godot MCP. The planner, viewer and
map tooling stay in TypeScript either way; only the executor changes.

## First two weeks

| Week | Work |
|---|---|
| 1 | Schema v1 doc + sidecar split; `analysis/` package with content-hash cache and medium default; viewer verdict capture; cue-sheet format sketch. Spike A started in parallel (rig skeleton, one fixture class, haze). |
| 2 | Spike A judged against the acceptance test (or Spike B started); planner v0: pulse layer + structure layer only, no punctuation, shown as cue lanes in the viewer on One and Losing My Religion; moment thresholds tuned on the owner's verdicts. |

## Open questions

- Desktop shell: Electron (known) or Tauri (lighter, Rust shell, same web renderer).
- Whether the viewer and the show share one app (one timeline, map lanes above the rig view)
  or stay two tools; sharing one is the obvious default since both are TypeScript. *Taken
  2026-11-07: one app, the player of Phase 3.*
- How the planner's seed varies a show: structural only (which element enters first, which
  palette variant), never timing. *Taken in planner v0 (below), with a test that holds it.*

## Planner v0 (2026-11-07)

`planner/` is the pure function `plan(map, seed) → cue sheet` of Phase 2, built as the week-2 item: the
pulse layer and the structure layer only, no punctuation. `node planner/src/cli.ts <slug>` writes
`maps/<slug>.cues.json` (committed for One and Losing My Religion), keyed to the schema 1.0 map's own bar
indices and beats, in the rig's cue shape `{ bar, beat, fixtures, action, params, duration_beats, easing }`
plus a look block per section and a camera track. The viewer draws the sheet as lanes above the map (one per
fixture class, colour per action type, intensity as height, a look lane, the camera) with a `cues` toggle.
[planner/README.md](../planner/README.md) has the layers, the gates and every field.

**What it does.**
- *Pulse, a pure function of the kit*: the kick pumps `truss` / `deck` / `floor` at the bar's own
  subdivision (One's double-kick bars at four a beat, Losing My Religion never above two), the fan-width pump
  on `floor` only on quarters and eighths (mechanical, so never a twitch), the snare accents `towers` /
  `laser` with a gain from the measured velocity on the 8th grid, the hats set the `wash` texture rate. A bar
  whose kit is out gets nothing: it goes still. The layer reaches its classes whether or not the structure
  layer has lit them, so its timing never depends on the seed and what shows is the structure's choice.
- *Structure*: a section's weight is its loudness and drum density against the song's own bars (15th–90th
  percentile), which sets how many of `truss, floor, towers, deck, wash, laser` it earns; its palette family
  comes from the measured relative tags on top of the song tags; phrase starts (and every 8 bars inside a
  longer stretch) introduce one element each, then vary the content (the next pose on the next element);
  identity letters repeat the frame (element order, base pose) and step the variant. Still sections (no kit)
  use only the frame and the fill and hold. Looks land on the downbeat: colours and levels snap, aims arrive
  with a per-class lookahead computed from the slew tables. Camera: cut on a change of preset by weight, one
  creep per cut landing on the section's last downbeat.
- *Gates with teeth* (`planner/src/gates.ts`, each proven by a test that reintroduces its bug): mirrored
  pairs exact, no per-element jitter, beat-sacred arrivals, lookahead per class (and the camera creep),
  motion limits (no fan pump above two a beat, no reversal within two beats), near-black canvas (wall ≤ 0.3,
  haze ≤ 0.06, wash ≤ 0.7), and the kit honoured (every pump at its bar's subdivision, nothing over a bar
  whose kit is out).
- *Seed*: rotates which element of a frame enters first and picks the palette variant; a test checks every
  cue fires or arrives on the same beats for eight seeds, and that two calls give byte-identical sheets.

**What it does not do.** No moments (entrances, dropouts, density and gear changes, stops), no climax, no
builds; dropouts inside kit-active bars are not stillness yet. No motion inside a section: a role moves once
per section change and holds, so a show reads as brightness keyed to the beat (the owner's verdict on One,
2026-11-07 night); sweeps as chains of per-beat arrivals, fan waves, a ballyhoo, crossings and lasers entering
one mount at a time are proven in the rig by the hand-written Amaranth showcase and wait for the punctuation
layer to place them. Since 2026-11-07 night the rig does play planner output through the scene file's role map
and executes `accent`, `texture`, `preset` and the camera creep (RIG-DESIGN.md step 4); the hand-written
sheets stay as reference material. The palette families, pose presets, depth / gain tables and the
weight-to-vocabulary curve are hand-set from two tracks and are the first thing the owner's eye should move;
"slow" is taken only where the relative tag and the section's drum density agree (One's double-kick interlude
is tagged slow relative to the song and is not treated as slow).
