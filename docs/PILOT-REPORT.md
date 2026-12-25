# Song-map pilot report

**Date:** 2026-11-05/06. **Machine:** Windows 11, Ryzen 7 9800X3D, 32 GB, RTX 4070 Ti 12 GB
(for the first hour the GPU was shared with a game holding ~9.8 GB, so some runtimes below are
worst cases and say so; stages that could not fit fell back to CPU and record that).
**Code:** `pilot/` (analysis), `viewer/` (eval instrument), `maps/*.json` (the product).
*(Phase 1, later the same day: `pilot/` became `analysis/`, `refract-pilot` became `refract`, and the
maps are `maps/<slug>.json` in schema 1.0 with an `.eval.json` sidecar; section 9. Paths and file
names in sections 1–8 are as they were.)*

How to look at a map: `cd viewer && npm run dev`, open http://localhost:5190, pick the track.
Click to seek, space to play, `[` `]` to step bars, ctrl+wheel to zoom. The right panel shows the
current bar's figures per part (count, events per beat, subdivision, level) and every layer's
provenance. The drums/notes dropdowns switch between candidate sources for the same lane; orange
ticks under the bar numbers are the beat tracker's raw downbeats, white ticks under the structure
bar are SongFormer's phrase boundaries.

Numbers in the per-track sections come from `uv run python pilot/scripts/inspect_map.py <slug>`
and `pilot/scripts/references.py`; the maps are the source of truth.

## 1. Environment (part 1 of the task)

- Native Windows, no WSL. `uv` project in `pilot/` pinned to Python 3.11 with a lockfile;
  `uv sync` from a clean clone installs everything, including CUDA torch (2.11.0+cu128 from the
  PyTorch index) and the model packages. One documented command; see `pilot/README.md`.
- Weights go to caches outside git (`~/.cache/huggingface`, `~/.cache/torch/hub`,
  `<work_dir>/models`; about 6 GB in all). The audio never enters the repo;
  `pilot/tracks.local.json` (gitignored) points at the owner's files and at a work dir outside
  the repo for the decoded mix, stems and stage outputs.
- Quirks that cost a run each (recorded so they are not rediscovered): Beat This!'s checkpoint
  host fails Python's certificate check, so the stage fetches it with curl and verifies the SHA1;
  Basic Pitch wants TensorFlow on Windows/3.11, overridden to its ONNX model; SongFormer's remote
  code imports `msaf` (shimmed) and was written for transformers 4.x (pinned `<5`); audio-separator
  picks its device at import, so CPU fallback means re-spawning the stage with CUDA hidden.

## 2. What ran per layer

| Layer | Candidate in the lessons doc | What actually ran | Status |
|---|---|---|---|
| Separation | BS/Mel-RoFormer or htdemucs_ft, + 6-stem | htdemucs_ft (4 stems), htdemucs_6s (guitar/piano), BS-RoFormer Viperx-1297 for vocals. `audio-separator` ships no 4-stem RoFormer; its RoFormers are vocal/instrumental models only. | ran on all three (GPU); RoFormer vocals skipped while the game held the GPU, ran once it was free |
| Drums → kit pieces | drum-stem separator feeding ADTOF | MDX23C DrumSep (kick/snare/toms/hh/ride/crash stems) → onsets per piece; ADTOF Frame_RNN (PyTorch port) on the drums stem and on the mix. The 7-class ADTOF extension (2025) has no published code; the DrumSep route is the same idea done by hand. | ran on all three; the map picks each piece's source by agreement with the beat grid |
| Beats/downbeats | Beat This! | Beat This! `final0`, no DBN; frame logits kept for a per-beat confidence and no-grid spans; a Viterbi smoother with a mild 4/4 prior replaces the DBN | ran on all three (2–11 s); raw downbeats needed the smoothing on One and Becoming Insane |
| Structure | SongFormer | SongFormer via HF remote code (MuQ + MusicFM inside); its segments kept as phrases, same-label runs merged into sections | ran on all three, on CPU (108–265 s): the 420 s window does not fit 12 GB even in bf16 |
| Notes | MuScriptor / YourMT3+, Basic Pitch baseline | MuScriptor (Kyutai/Mirelo 2026) in all three sizes on the full mix, after the owner accepted the licence; Basic Pitch (ONNX) on the bass, vocals (RoFormer and Demucs), other, guitar and piano stems. YourMT3+ not attempted. Primary pitched source = MuScriptor large (a constant lag of 20–30 ms against the beat grid is measured and removed); vocals stay with Basic Pitch on the RoFormer stem because MuScriptor finds under a third as many vocal attacks. | ran on all three; see 3.4 for the size comparison |
| Character | MuQ / MuQ-MuLan zero-shot | MuQ-MuLan-large tags (song and per phrase, five groups of prompts, absolute and relative to the song) + MuQ-large per-bar embeddings → novelty and section identity | ran on all three (GPU, 22–53 s); absolute tags weak, relative tags useful |
| Loudness | BS.1770 | pyloudnorm integrated + momentary (400 ms, 10 Hz), per-stem RMS envelopes | ran on all three |
| Harmony | (not in the candidate list) | baseline only: chroma key profiles and per-beat triad templates, labelled as such | ran on all three; key right on Losing My Religion, wrong on One and Becoming Insane |

## 3. Per track

### 3.1 Metallica — One (7:27)

Runtimes on this machine (GPU shared with a game unless noted):

| Stage | Model | Device | Time |
|---|---|---|---|
| separate4 | htdemucs_ft | cuda (shared) | 249 s |
| separate6 | htdemucs_6s | cuda (shared) | 79 s |
| separate_vocals | BS-RoFormer 1297 | cuda (free) | 258 s |
| drumsep | MDX23C DrumSep | cuda (shared) | 139 s |
| beats | Beat This! final0 | cuda | 7 s |
| structure | SongFormer | **cpu** (CUDA OOM: the 420 s window wants 6.6 GB on top of 9.5 GB) | 265 s |
| drums_adtof | ADTOF (stem + mix) | cuda | 25 s |
| drums_onsets | librosa on DrumSep pieces | cpu | 11 s |
| notes_muscriptor | MuScriptor | — | failed: gated weights |
| notes_basicpitch | Basic Pitch × 6 stems | cpu | 30 s |
| loudness | pyloudnorm | cpu | 11 s |
| harmony | chroma baseline | cpu | 7 s |
| character | MuQ-MuLan + MuQ | cuda | 37 s free / 125 s shared |

**Grid.** Beat probability is zero until 0:20; the first beat is at **0:21.2**, so the map marks
0:00–0:21.2 as a no-grid span. The owner's "~32 s of beatless foley" is longer: Beat This! locks
onto the clean guitar's pulse from 0:21, before the kit enters (around 0:35). Whether a show
should treat 0:21–0:35 as gridded is a taste call (section 4). Tempo: 100 bpm through 3:54,
107–111 bpm through the heavy section, then **222 bpm from 5:34** (the fast section tracked at
double time, 4 fast beats per bar). Raw downbeats were noisy (342 downbeats, bars of 1–7 beats);
after the meter-consistent smoothing with a mild 4/4 prior there are **277 bars** (259 of the
model's downbeats kept; 175 bars of 4, 93 of 3, 9 of 2). The verses and choruses from 1:46 to
3:54 come out almost entirely as **3-beat bars** at 100 bpm (65 of 74 bars), the intro, the
heavy section and the fast section as 4-beat bars.

**The 4:21 gear change (owner: ~4:21; Prism: 4:31).** Per-bar kick counts, three sources:

| bar start | ADTOF on drums stem | DrumSep-onsets | ADTOF on raw mix |
|---|---|---|---|
| 4:15.3 | 3 | 2 | 2 |
| 4:17.6 | 2 | 2 | 2 |
| 4:19.8 | 2 | **10** | 3 |
| **4:21.9** | **10** | 12 | 2 |
| 4:24.1 | 11 | 12 | 2 |
| 4:26.3 | 9 | 11 | 4 |
| 4:28.5 | 11 | 11 | 2 |
| 4:31.8 | 9 | 10 | 4 |
| 4:33.9 | 9 | 12 | **11** |
| 4:36.1 | 12 | 11 | 12 |

The map's `density_up` moment on the kick fires at **4:21.9** (0.5 → 2.5 hits per beat,
subdivision `16th`), 0.9 s after the owner's mark and 9 s before Prism's. The DrumSep onsets
put the first dense bar one bar earlier, at **4:19.8**. ADTOF fed the raw mix misses the double
kick until **4:33.9** — the guitars mask it — which is within 3 s of Prism's 4:31: Prism's lag
was a per-mix measurement problem, not a section-granularity problem. SongFormer also places a
section boundary at 4:20.5. ADTOF catches 10–12 of the ~16 sixteenths per bar on the stem; the
onset detector on the DrumSep kick stem catches 12 (median inter-onset 96 ms).

**Structure (SongFormer, 23 phrases → 14 sections).** intro 0:00–0:56 (three phrases), inst
0:56–1:46 (three), **verse 1:45.8** (= the first vocal line), chorus 2:13, verse 2:34–3:02,
inst 3:02, chorus 3:37, inst 3:54–4:55 (four phrases, boundary at **4:20.5**), verse 4:55,
chorus 5:12, inst 5:34–6:36, outro 6:36–7:04, inst 7:04, and a 3 s "intro" at the very end
(silence mislabel). Section identity from MuLan embeddings: the three verses share identity G;
the choruses did not merge (H, I, L).

**Parts.** kick 1072, snare 594, hats 1313 events from the onset detector on the DrumSep
piece stems (primary since the owner's first listening pass, section 6), toms 40 and cymbals
243 from mix-fed ADTOF; the ADTOF candidates are in `alternates`. Stem-fed ADTOF is on the
music in the verses (100 % of its kicks within 40 ms of the onsets, 1:00–2:00) but scatters
±200 ms inside the 16th-note kick stream (9 % within 40 ms, 4:15–4:50): it cannot resolve a
7 Hz kick, and the owner saw its ticks a quarter to half a second off the music. Pitched parts now come from **MuScriptor
large**: bass 1661 notes (median pitch E1 — Basic Pitch's bass had sat an octave up at G2, on
harmonics), guitar 3507 notes that the model splits into distorted (1763) and clean (1744)
electric guitar. In the double-kick bars MuScriptor's bass is monophonic 8th notes (270 ms at
110 bpm) on E1/G1/A#1/B1 where Basic Pitch stacked three or four pitches per attack. Vocals stay
with Basic Pitch on the RoFormer stem (518 notes): MuScriptor large finds 162 voice notes, the
first at 1:46.5 (the first sung line, so what it finds is placed right), medium 52, small 6.
The "other" lane is Basic Pitch on the Demucs other stem (3085 notes; MuScriptor assigns One's
material to guitar and bass only). The piano lane is flagged `weak_stem` (67 dB below the mix):
One has no piano, those notes are bleed.

**Character.** Song tags: thrash metal 0.63, aggressive/heavy, fast, angry, dense. Absolute
per-phrase tags are useless (every phrase, the clean intro included, ranks "aggressive" first:
the model keys on the band's sound). Relative to the song's own baseline the phrases separate
cleanly: 0:20–0:38 "slow tempo, dreamy/atmospheric" (+2.2 σ), 0:38–0:56 "acoustic, sparse,
less aggressive (−1.6)", 1:16–1:32 "melancholic (+2.5)", 3:37 chorus "wall of sound, heavy
metal". That relative view is the one a palette prior could use.

**Loudness** −10.9 LUFS integrated; the heavy section sits at −10 LUFS per bar, the clean
intro around −20. **Harmony (baseline)**: per-beat chords read the intro's Bm/G alternation,
but the global key comes out E minor (B minor is right) — the chroma-profile baseline is not to
be trusted for key, as expected.

**Moments** 190 (density steps, entrances, dropouts, a dozen gear changes): far too many; the
density rule fires on every fill. The thresholds are first guesses and belong to the next
iteration; the kick `density_up` at 4:21.9 is the one that matters here.

### 3.2 Infected Mushroom — Becoming Insane (7:20)

Runtimes (GPU free except where noted): separate4 90 s, separate6 32 s, separate_vocals 211 s,
drumsep 45 s, beats 2 s, structure **209 s on CPU** (CUDA OOM again; bf16 autocast did not
shrink MuQ's fp32 attention block), drums_adtof 21 s, drums_onsets 11 s, basicpitch 26 s,
loudness 7 s, harmony 5 s, character 53 s. MuScriptor: gated.

**Grid.** 142.9 bpm from the first beat (0:00.06) to the end, beat confidence 0.98 mean, no
no-grid spans. 276 bars after smoothing (264 of 4 beats; the 12 odd bars sit in four short
breaks at 0:14–0:18, 1:54–1:59, 3:08–3:18 and the 7:09 ending, where the model's downbeats
stumble). Before the 4/4 prior the smoother had accepted a run of fourteen 2-beat bars at
2:59–3:12 where Beat This! fires on beats 1 and 3.

**Kick quarters vs bass sixteenths (owner: hears the 16ths).** Per bar, over the whole song:
kick subdivision `quarter` in 129 bars (`8th` 15, `16th` 15, sparse 18). The bass reading
depends on the note model: Basic Pitch on the bass stem reads `16th` in 182 bars (`8th` 18)
and the synth "other" stem `16th` in 216 bars, giving **115 of 276 bars with kick = quarter and
bass = 16th at once**; MuScriptor large (now the primary source) reads the bass as `16th` in 83
bars and `8th` in 65, giving 74 such bars. Both are in the map (notes dropdown: `primary` vs
`basicpitch_stem`); which one is the bassline you hear is question 1 below. Either way the two
layers the owner describes are separately measurable from 0:26.5 on. By section: the long middle block (0:40–3:35, 110 bars)
has kick-quarter in 68 and bass-16th in 70 bars; the second verse (3:35–4:41) 23 / 33; the
first "chorus" (4:41–5:34) has **no** quarter-note kick bars at all while the synths stay on
16ths (32 of 33 bars) — a kick dropout the show could use; the last chorus (6:01–6:54) 26 / 31
at the song's loudest (−5.2 LUFS median).

This result only appeared after a source fix: ADTOF on the separated drums stem places this
track's kicks 50 ms early with a 130 ms spread (32 % of hits within 30 ms of the 16th grid),
so every four-on-the-floor bar had read as `16th`. ADTOF on the raw mix (97 %) and the DrumSep
onsets (91 %) sit on the grid. Kick, snare and hats now come from the DrumSep onsets on every
track (section 6); the ADTOF candidates and their agreement scores stay in the map
(`kit_source_selection`). The DrumSep "toms" stem (1048 onsets) is catching synth percussion;
toms stay with ADTOF.

**Structure.** SongFormer emits 33 segments of exactly 8 bars (13.3 s); merged by label:
intro 0:00–0:26 (two phrases), verse 0:26–0:40, **inst 0:40–3:35 (13 phrases)**, verse
3:35–4:41 (5), chorus 4:41–5:34 (4), bridge 5:34–6:01 (2), chorus 6:01–6:54 (4), outro
6:54–7:07, and an "intro" tail 7:07–7:20. The phrase boundaries land on 8-bar lines; the
labels on an electronic track are weaker than the boundaries (a three-minute "inst" is not one
section). Relative character per phrase is good: intro "sparse, calm" (+3 σ), bridge and last
chorus "distorted guitars / aggressive" (the metal half of the song), outro "melancholic, slow",
final tail "orchestral strings, sparse". Song tags: psytrance 0.43, electronic synthesizers,
fast, energetic.

**Parts.** kick 826, snare 705, hats 1425 (ADTOF on mix), toms 1048 (DrumSep onsets, suspect),
cymbals 14. MuScriptor large: bass 1198 notes (median A1), guitar 3722 (acoustic 1668 for the
flamenco intro, distorted 1506 for the metal half, clean 548), other 568 (synth lead 480 +
string ensemble 88 — the only model that named the synths), voice 300. Vocals stay with Basic
Pitch on the RoFormer stem (1102 notes). Piano 1060 (`weak_stem`, 49 dB below the mix: bleed).
Loudness −8.9 LUFS integrated. Key baseline: A major 0.52 vs A minor 0.45 (unreliable, as on
One). Moments 234.

### 3.3 R.E.M. — Losing My Religion (4:29)

Runtimes (GPU free): separate4 55 s, separate6 20 s, separate_vocals 141 s, drumsep 29 s,
beats 11 s (shared GPU), structure **108 s on CPU**, drums_adtof 6 s, drums_onsets 7 s,
basicpitch 18 s, loudness 6 s, harmony 5 s, character 22 s. MuScriptor: gated. Whole track,
all layers: about 7 minutes wall clock.

**Grid.** 125.0 bpm from the first beat (0:00.3; a 3-beat pickup bar, then bar 1 at 0:01.7),
137 of 138 raw downbeats kept, 136 bars of 4 — the cleanest grid of the three. Beat
confidence 1.00 mean. No-grid span only after the last beat (4:23–4:29, the fade).

**Mandolin over a slow kit (owner: the show must follow the kit).** Both are measured and
they differ by a factor of one and a half to three, depending on the note model. Kit, per bar:
kick 3 hits (`8th` pattern, 1.6 Hz), snare on 2 and 4 (`quarter` in 117 of 138 bars, 1.0 Hz),
hats on 8ths (`8th` in 114 bars, 4.2 Hz), kick + snare median **2.6 attacks/s**. Mandolin:
MuScriptor (all three sizes) hears it as acoustic guitar in **8th notes** — `8th` in 136 of 138
bars, median note 240 ms at 125 bpm, **3.7 attacks/s**, 5048 notes in 964 strums — which is
the owner's "8ths"; Basic Pitch on the other/guitar stems hears **16ths** (8.3 attacks/s,
`16th` in 115 and 107 bars). Both are in the map (notes dropdown); question 1 below. The bass:
`8th` in 121 bars (MuScriptor, 542 notes, 365 ms median), 16ths according to Basic Pitch. So
the map carries the owner's rule as data: the kit lanes read slow and steady, the texture lanes
faster; a show that follows `kick`/`snare` density follows the kit. All five kit pieces agree
with the grid at 98–100 % on every source (studio drums); stem-fed ADTOF was chosen for
kick/snare/toms, mix-fed for hats and cymbals.

**Structure.** SongFormer: intro 0:00–0:16.8, verse 0:16.8–1:18 (3 phrases), chorus
1:18–1:33, verse 1:33–2:19 (2), chorus 2:19–2:50 (2), bridge 2:50–3:05, verse 3:05–3:36,
chorus 3:36–4:07 (2), outro 4:07–4:25, silence. Boundaries sit on 8-bar lines (15.4 s).
Whether SongFormer's "verse" at 0:46–1:03 is really the first hook
is question 2 below. Section identity collapsed to one letter for everything from 0:17 to
4:07: MuLan's embedding hears the whole song as one texture, which it largely is, and the
relative tags are correspondingly flat (all within ±1.6 σ; the bridge "alternative rock,
acoustic +1.4", the outro "calm, quiet +2.9"). Song tags: folk rock 0.49, medium tempo.
Loudness −13.7 LUFS integrated, verses/choruses within 1.3 LU of each other, bridge −17.4,
outro −23.6.

**Parts.** kick 347, snare 250, hats 846, toms 30, cymbals 92; MuScriptor large: guitar
(mandolin) 5172, bass 542, other 69 (strings), voice 76; vocals stay with Basic Pitch on the
RoFormer stem (643 notes); piano 1637 (`weak_stem`, 65 dB below: bleed). Key baseline A minor
0.74 (correct here). Moments 73: the bridge at 2:50 shows as simultaneous dropouts of snare,
cymbals, toms and vocals with the hats continuing — the one place the kit thins out — and the
vocal re-entry at 2:55.9.

### 3.4 MuScriptor: small vs medium vs large

Run after the owner accepted the licence, all three sizes on the full mix of each track, on the
free GPU. `pilot/scripts/compare_notes.py` prints the table; the viewer's notes dropdown
switches lanes between `primary` (large), `muscriptor-medium`, `muscriptor-small` and
`basicpitch_stem`.

| | small (103M) | medium (307M) | large (1.4B) |
|---|---|---|---|
| Time, One / Becoming Insane / Losing My Religion | 97 / 72 / 60 s | 171 / 163 / 109 s | 526 / 452 / 362 s |
| Instruments named on Becoming Insane | drums, bass, acoustic + distorted + clean guitar, voice | drums, bass, acoustic + distorted guitar (**no voice**) | + clean guitar, **synth lead, string ensemble**, voice 300 |
| Voice notes, One / BI / LMR (Basic Pitch on the vocal stem: 518 / 1102 / 643) | 6 / 86 / 54 | 52 / 0 / 33 | 162 / 300 / 76 |
| Kick hits vs ADTOF on BI (785) / LMR (347) | 776 / 344 | 659 / 342 | 758 / 345 |
| Snare hits on BI (ADTOF 607) | 1012 (over-detects) | 449 | 562 |
| Bass on BI: notes / attacks | 3287 / 1200 (polyphonic output) | 2672 / 1277 | 1198 / 1198 (monophonic) |
| Grid agreement after lag correction, BI kick / bass | 0.97 / 0.93 | 0.94 / 0.95 | 0.92 / 0.90 |

What the comparison says:
- **All three carry a constant lag** relative to the Beat This! grid: +20 ms on One and Losing
  My Religion for every size, +30 ms (large) / +20 ms (medium) / −80 ms (small, snare-driven)
  on Becoming Insane, with a tight spread for medium and large (IQR 20–30 ms). MuScriptor's
  own docs mention a model bias of up to ~25 ms. The assembler measures it from the kick and
  snare hits and shifts each variant's notes; before that correction the large model looked
  *worse* than small on the 30 ms agreement test (0.34 vs 0.81) while actually being tighter.
  Recorded per map in `muscriptor_timing_corrections`.
- **Drums, bass and guitar come out nearly the same at every size** on all three tracks
  (counts within a few percent, same median pitches and durations). Size buys instrument
  vocabulary (synths and strings only appear with large) and vocal recall (still only
  15–30 % of the stem transcription even with large).
- **Medium is not a sweet spot**: it is the only size that lost the vocals on Becoming Insane
  entirely and it under-counts that track's kick (659 vs 758–776).
- **Small is the development-loop choice**: 60–97 s a track for the same bass, guitar and drum
  events as large; its one failure is over-triggering the snare on Becoming Insane (1012 vs
  ~600) and its vocal output is unusable. **Large is the map-quality choice** at 6–9 min per
  track on this GPU, and the only one worth consulting for the "what instrument is this" question.
- **Vocals need a different source whatever the size.** Basic Pitch on the RoFormer vocal stem
  finds 3–10× more vocal attacks; what MuScriptor does find is placed correctly (One's first
  voice note lands on the first sung line at 1:46.5). The assembler keeps Basic Pitch as the
  vocals lane when MuScriptor has fewer than a third of its attacks, which it did on all three.
- **Where the two note models disagree, it is about rhythm, not pitch**: Losing My Religion's
  mandolin (8ths vs 16ths) and Becoming Insane's bass (8ths/16ths vs 16ths). Those are the two
  listening questions that will decide which model's rhythm reading to trust.

## 4. Questions for the owner to check by ear

Open the viewer, pick the track, click the timestamp, and watch the lanes against what you hear.

**One**
1. **0:21–0:35.** Beat This! starts the grid at 0:21.2 on the clean guitar, before the kit.
   Is that a grid you would light to, or should the no-grid span run until the drums enter?
   (Ruler lane: red bar = no grid.)
2. **1:46–3:54, bar lines.** The verses and choruses come out as 3-beat bars at 100 bpm. Step
   through with `]` and count: are the downbeats on the one, and is three right?
3. **4:19.8 vs 4:21.9.** Which bar is the first bar of double kick? Switch the drums dropdown
   between `primary` (ADTOF on the drums stem), `drumsep_onsets` and `adtof_mix` while looping
   4:15–4:30: the kick lane should fill in at the bar you hear.
4. **5:34 onward.** The grid doubles to 222 bpm. For the show's pulse, is the fast section a
   222 bpm song or a 111 bpm song with sixteenths?
5. **Structure labels.** SongFormer's "verse" at 1:45.8 and "chorus" at 2:13 / 3:37 / 5:12 —
   do those match your sense of One's form, and is the 5:47–6:36 "inst" one section or two?

**Becoming Insane**
1. **0:26–0:40 and 3:35 on.** With the drums dropdown on `primary`, the kick lane shows four
   even ticks per bar. Now flip the notes dropdown between `primary` (MuScriptor large: bass
   mostly 8ths, some 16ths) and `basicpitch_stem` (16ths throughout). Which bass lane is the
   line you hear as "the bassline", and is it 8ths or 16ths? (The "other" lane under `primary`
   is MuScriptor's synth lead.)
2. **4:41–5:34.** The map says the quarter-note kick is absent for the whole first chorus while
   the 16ths continue. Is that a real kick dropout / pattern change?
3. **0:40–3:35.** SongFormer calls this one three-minute "inst" section of 13 phrases. Where do
   you hear the real section changes? (phrase ticks are the small white marks under the
   structure bar.)
4. **Toms lane.** 1048 "toms" from the DrumSep stem: is anything in it a tom, or is it synth?

**Losing My Religion**
1. **Any verse bar.** The bar read-out says `kick 8th · snare quarter · hihat 8th`; the guitar
   (mandolin) lane says `8th` under `primary` (MuScriptor) and `16th` under `basicpitch_stem`.
   Which is the mandolin you hear, 8ths at 125 bpm or 16ths? And is the kit lane what you would
   light to?
2. **0:46–1:03 and 1:18–1:33.** SongFormer labels the first hook
   a verse and the next one a chorus. Which blocks are the hook to you?
3. **2:50–3:05.** The map shows snare, cymbals and vocals dropping out together with hats
   continuing. Is that the bridge you hear, and should a show treat it as the quiet moment?
4. **0:13.** The vocals lane claims an entrance at 0:13, four seconds before the first line.
   Is that bleed in the vocal stem (mandolin), or a real vocal sound?

## 5. Summary

**What ran, per track, end to end:** separation (htdemucs_ft, htdemucs_6s, BS-RoFormer vocals,
MDX23C DrumSep), Beat This!, SongFormer, ADTOF (stem and mix), DrumSep onsets, Basic Pitch on
six stems, BS.1770 loudness and per-stem envelopes, the chroma baseline, MuQ-MuLan tags and MuQ
bar embeddings, and MuScriptor in all three sizes once the owner accepted the licence. **What
did not:** SongFormer on the GPU (CPU fallback works, 2–4 minutes a track, about 10 GB of RAM
while it runs), and MuScriptor's vocals (3–10× fewer vocal attacks than Basic Pitch on the
vocal stem at every size, so the vocals lane stays with Basic Pitch).

**Time per track, all layers, GPU free:** Losing My Religion (4:29) ≈ 7 min; Becoming Insane
(7:20) ≈ 12 min; One (7:27) ≈ 20 min (most of it under the game); plus MuScriptor large 6–9 min
a track (small: 1–1.5 min). Separation and MuScriptor large are the two big items.

**The viewer:** `cd viewer && npm run dev` → http://localhost:5190 (the owner opens it).

**Three things to listen for first**
1. **One, 4:15–4:40**, drums dropdown on `primary`: the kick lane fills in at 4:21.9 (bar 128),
   0.9 s from your mark and 9 s before Prism; the `adtof_mix` alternative shows why Prism was
   late (it fills in at 4:33.9).
2. **Becoming Insane, 0:26 on**: four kick ticks per bar over a 16th-note bass roll; the read-out
   says `kick quarter · bass 16th` in 115 bars. Then 4:41–5:34, where the quarter kick is gone.
3. **Losing My Religion, any verse**: kit lanes at 2.6 attacks/s, mandolin lanes at 8.3.

**What to change in the next iteration (in order of leverage)**
- Settle the two rhythm disagreements between MuScriptor and Basic Pitch by ear (Losing My
  Religion's mandolin, Becoming Insane's bass); then drop Basic Pitch for everything but vocals.
  Use MuScriptor small in the development loop and large for the maps the show consumes.
- Decide the stem set: the 4-stem "other" and the 6-stem "guitar"/"piano" overlap (the mandolin
  is in both lanes); the `piano` lane was bleed on all three tracks.
- The moment rules (density step, entrance/dropout thresholds) fire on fills; tune them against
  the owner's ✓/✗ in the viewer, or derive them from phrase-level averages rather than bars.
- Section identity needs more than MuLan cosine similarity (verses of One merged, choruses did
  not; Losing My Religion collapsed to one letter); chroma + rhythm-pattern similarity per phrase
  is the obvious next signal.
- Beat This!'s downbeats need the smoothing step kept (or madmom's DBN compiled); the smoother's
  4/4 prior and the 3-beat verses of One are the first thing the owner should confirm or reject.
- SongFormer on GPU needs a shorter window or a bigger card; the CPU path costs ~10 GB RAM.

## 6. Owner's first listening pass (2026-11-06) and what changed because of it

The owner watched parts of each song in the viewer against the questions in section 4.

| Test | Verdict | Consequence |
|---|---|---|
| One, double kick 4:15–4:40 | Starts between 4:20 and 4:22; `adtof_mix` arrives ~12 s late as predicted. But the `primary` (stem-fed ADTOF) kick ticks were a quarter to half a second off the music, while `drumsep_onsets` sat on it. | Measured and confirmed (above). **DrumSep onsets are now the primary source for kick, snare and hats on all tracks**; ADTOF keeps toms and cymbals (the DrumSep stems for those are bleed). The map's first dense kick bar is 4:19.8 (bar 127). |
| One, 3-beat verse bars | Not understood yet — the test needs a clearer instruction (count the beat ticks between two thick bar lines while clapping the one). | Open. |
| Becoming Insane, kick vs bass 0:26 | Kick quarters look right on `primary`. Bass: leaning to `basicpitch_stem` (16ths) here, but hard to tell; in the chorus the MuScriptor bass looked better. | Open: the two note models' rhythm readings still need a decisive passage. |
| Becoming Insane, first chorus 4:41–5:34 | `drumsep_onsets` shows a synthy snare with no kick, correct, until a muted kick around 5:14 and the full kick back at 5:21; `primary` (then ADTOF-mix) showed nothing at all. "Would line up with a moment for sure." | With onsets primary the map reads: kick 0 per bar 4:41–5:07, snare 4–5, hats 1–3; kick back at 8 per bar from 5:10 and 12–16 from 5:20. A kick dropout/return is a real cue. |
| Losing My Religion, mandolin | `primary` (MuScriptor, 8ths) looks right; kick and snare line up. | MuScriptor's rhythm reading confirmed on this track. |
| Losing My Religion, structure | 0:46 is the hook and is the **pre-chorus** (to ~1:16); the chorus is 1:16–1:32. SongFormer labelled 0:46–1:18 verse/verse and started its chorus at 1:18.2 (one bar late). 2:50–3:05 "is a great flag for a dropout". | SongFormer's boundaries are useful, its labels are priors at best (it has a pre-chorus class and did not use it). The bridge dropout is a confirmed moment. |
| Vocals lane (Basic Pitch on the RoFormer stem) | No missed vocals noticed; a few blips in Becoming Insane on sound effects / synth, and exact alignment unverified. | Bleed from the separator into the vocal stem; `muscriptor-large` only fires on real singing and can be used to veto blips. |

The owner's overall verdict on the first pass: "honestly, everything in the list looks pretty
good … overall, I'm pretty impressed."

**Second round (same day), with what changed:**

| Test | Verdict | Consequence |
|---|---|---|
| Becoming Insane, 16th hats 4:01–4:28 | Hears 16th hats. Best view was `adtof_mix`; the onset source half-missed them. | Hats are no longer onsets-by-default: mix-fed ADTOF and the DrumSep onsets compete on agreement × √recall (ADTOF-mix wins on Becoming Insane and Losing My Religion, onsets on One). Owner verdicts live in `pilot/kit_overrides.json` and are applied last. Even ADTOF-mix labels only 3 of the 6 bars at 4:01–4:10 `16th` (8–12 hits a bar): hat recall in dense passages is a known gap. |
| One, 5:34 onward | Yes, the tempo really jumps for the frantic lead-out and solo. | The 222 bpm grid stands. |
| One, grid before the kit | The drums start at 0:55; a grid that starts with the drums "seems good". | The map now carries `grid.no_kit_spans` ("pulse without kit": One 0:23.7–0:54.0; Becoming Insane 0:00–0:26, 3:20–3:48, 5:34–5:46, 6:54–7:19; Losing My Religion 4:10–4:23) and a per-bar `kit_active` flag; amber band in the viewer's ruler. A show can treat those as beatless without losing the pulse. |
| Moments lane | "Pretty good"; some flicker where a single or double cymbal hit then a break produced entrance/dropout pairs. | Entrances and dropouts now need two bars of the new state on both sides and at least two hits in the bar for kit pieces; counts fell from 196/230/65 to 159/199/55. |
| Becoming Insane bass, 8ths vs 16ths | Could not count: repeated same-pitch notes drew as one solid line in both views. | The piano roll now draws an onset tick and a 1 px gap per note. Still open; one exposed bar should settle it. |

**Third round (same day):**

| Test | Verdict | Consequence |
|---|---|---|
| Becoming Insane bass around 2:40 | `primary` (MuScriptor) lost the bass line that is clearly there; `basicpitch_stem` has it. | Not a mapping bug: MuScriptor large emits **nothing** for whole passages on this track (no bass, drums or guitar from 3:18.7 to 3:23.6; no bass 2:37–2:55) with no decoding warnings. Measured as "holes" = bars where Basic Pitch on the stem has ≥3 notes and MuScriptor has none: Becoming Insane bass 34 %, guitar 34 %; One bass 7 %, guitar 0 %; Losing My Religion 0 % / 0 %. **The assembler now keeps MuScriptor on a lane only when its holes stay under 15 %**, so Becoming Insane's bass and guitar lanes are back on Basic Pitch while One and Losing My Religion keep MuScriptor (`note_source_selection` in the map). |
| Becoming Insane guitar entrance ~3:22 | `primary` came in a couple of bars late; `basicpitch_stem` on time. | Same cause: MuScriptor's first acoustic-guitar notes land at 3:23.6, Basic Pitch's at 3:22.0. Covered by the coverage rule above. |
| Kit-out spans | 3:20 is a two-bar dropout before the mandolin; 5:34 drops a bar and then builds. | The map's spans run 3:20–3:48 and 5:34–5:46 (kick, snare and hats all at zero per bar). Whether the kit really stays out under the mandolin and the build, or a filtered kick is playing that all three detectors miss, is the open question. |
| Hats 4:01 | Still missing hits on `primary`; `adtof_mix` looked better. | `primary` for hats on this track *is* ADTOF-mix since the second round (needs a reload to show). Both views now draw the same source; the missing hits are a recall gap in every detector on this passage (8–12 of 16 per bar). |

**Fourth round (same day), closing the open items:**

| Item | Verdict |
|---|---|
| Becoming Insane bass/guitar lanes after the coverage rule | "This seems fixed." |
| Kit-out spans | Confirmed: the kit is out from 3:20 until the return the map places at 3:48 (the owner's note read "4:48"; the map's return at 3:48.5 and the context make 3:48 the reading to check once more), and out 5:34–5:48 (map: 5:34–5:46, kit back by 5:47.6). The hit-count definition of `kit_active` holds on this track. |
| 16th hats at 4:01–4:28 | Cannot tell by ear whether they are straight 16ths or a pattern with skips; "we're okay". Left as a recall gap, low priority. |
| Becoming Insane bassline, 8ths or 16ths | Leaning 8ths (a fast, monotone synth bass; hard to be sure). MuScriptor's reading (8ths in most bars) is the one closer to the owner's ear; Basic Pitch's 16ths are probably its attack splitting. Inconclusive but consistent with Losing My Religion, where MuScriptor's rhythm reading was confirmed outright. |

Status after four rounds: every by-ear question in section 4 has an answer except One's 3-beat verse bars
(answered in the seventh round below).

**Fifth round (same day):**

| Item | Verdict / measurement | Consequence |
|---|---|---|
| One, bar 65 (2:23.6–2:25.9): "the drum hits aren't on the lines" | Measured: the hats sit 0.09–0.15 beat (40–85 ms) *early* against the 8th-note grid in that bar; the kicks within ±0.15 beat of the 8th grid plus genuine syncopation; the snare 0.3 beat after beats 2 and 3 — consistently so in all three choruses (+0.32, +0.27, +0.31 beat), with the hats on the grid in the same bars, so that is the pattern as played, not marker error. Per section, the median hat/kick offset to the grid is within ±0.1 beat (≤60 ms) everywhere; the worst stretch is the instrumental 0:56–1:46 (kit 60 ms early against the lines). | No grid re-phase yet: Beat This! is within the human-timing tolerance on One, as it was within 20 ms on the other two tracks. A kit-locked phase refinement (shift the grid onto the kit's own 8th grid per 8-bar window) would tighten One by 40–60 ms and is on the list. At a two-bar zoom, 60 ms is 10–15 px, which is what the owner saw. |
| One, 4:40–5:20: `primary` misses kicks that `muscriptor-large` shows | Confirmed per bar: 4:44–4:58 the onsets give 9–12 kicks a bar, MuScriptor 16 (every sixteenth). Lowering the onset threshold to its floor only reaches 12 (the alternate-foot hits are too quiet for spectral flux) while staying at zero false positives in the drumless intro. | The kick lane is now the **union of the DrumSep onsets and MuScriptor's kick hits** (merged within 35 ms): +95 kicks on One (bars 4:44–4:58 reach 16), +35 on Becoming Insane, +1 on Losing My Religion, verses unchanged. Recorded as source `onsets+muscriptor`; both constituents remain selectable. |

**Sixth round (same day): the grid locked onto the kit, at the owner's go-ahead.**

`grid.py: refine_grid_phase` — for every bar, the kit onsets (kick, snare, hats as chosen above)
in a ±4-bar window give their median signed offset to the nearest 8th-note position of the
Beat This! grid; that offset, median-filtered across bars and clamped to ±0.2 beat, shifts the
bar's beats and bar lines. Bars with fewer than two kit hits keep Beat This!'s placement. The
unrefined beats stay in the map (`beats_unrefined`), each bar carries its `phase_shift_ms`, and
the panel shows it.

| Track | Bars shifted | Median / max shift | Kit vs grid per section, before → after |
|---|---|---|---|
| One | 259 / 277 | 20 ms / 100 ms | up to −60 ms (hats, 0:56–1:46) and −88 ms (snare) → within ±30 ms everywhere; bar 65's hats now within 0.05 beat of the 8th positions (shift −52 ms there) |
| Becoming Insane | 215 / 276 | 4 ms / 18 ms | unchanged (already ±5 ms) |
| Losing My Religion | 131 / 138 | 5 ms / 10 ms | unchanged (already ±10 ms) |

The null result on the two clean tracks is the check that the refinement does not invent
motion; on One it removes the 40–90 ms the owner saw at a two-bar zoom. Sections and phrases
are re-snapped to the refined bar lines.

**Seventh round (same day): the last open question.**

| Item | Verdict | Consequence |
|---|---|---|
| One, bar lines after the kit lock (bar 65) | "Looks good": beat lines on the hats, bar delimiters on the one. | The grid layer on One is accepted as drawn. |
| One, 3-beat bars in the verses and choruses (1:46–3:54) | **Correct.** Counting against the tempo read-out, the meter "would change for a couple of bars and then change back", and that felt right. | The downbeat smoother's output stands, including its 4/4 prior: it kept One's 3-beat bars where the evidence was consistent and removed the scattered 1- and 2-beat bars. No change. |

With that, every question in section 4 has an owner verdict, and the grid, kit, note-source
and structure layers of all three maps have been checked by ear at least once. The remaining
known gaps are recall ones (16th hats on Becoming Insane, MuScriptor's vocals and its dark
passages), not placement ones.

## 7. The lean profile on a fourth track (Nightwish — Amaranth, 3:57)

`uv run refract-pilot run amaranth --profile lean` — 4-stem + 6-stem Demucs, DrumSep, Beat This!,
SongFormer, ADTOF on the mix only, DrumSep onsets, MuScriptor **small**, Basic Pitch without the
piano stem, loudness, chroma baseline, MuQ. No BS-RoFormer vocals, no MuScriptor large/medium.

**Wall clock: 530 s (8.8 min) for a 3:57 track, 2.2× real time**, GPU free. Stage time 400 s:
separation 52 + 22 + 33 s, SongFormer 115 s (CPU), MuScriptor small 71 s, MuQ 44 s, Basic Pitch
17 s, ADTOF 13 s, onsets 10 s, loudness 7 s, harmony 7 s, beats 4 s; the other ~130 s is
per-stage process start, CUDA init and model loading (13 subprocesses). The `dev` profile (no
SongFormer, no MuQ) would be about 5.5 min here; a single long-lived worker instead of one
process per stage would take another 1.5–2 min off either.

**What the map says (unverified by ear at the time of writing):** 127.7 bpm, 122 bars, all in
4, beat confidence 1.00, kit-lock shift median 3 ms (a null result again). Structure: intro
0:00–0:34, verse 0:34–1:12, chorus 1:12–1:34, verse 1:34–1:57, chorus 1:57–2:27, bridge
2:27–3:12, chorus 3:12–3:52, silence. Relative character: intro "calm, melancholic", choruses
"energetic", bridge "aggressive". Pulse-without-kit spans 0:00–0:14 and 2:57–3:10. Kick 475
(onsets+MuScriptor union), mostly 8ths; snare 252; the kit lanes' primary is the onset detector
except where ADTOF-mix wins on agreement. MuScriptor small names distorted electric guitar
(1551 notes), electric bass (716), acoustic piano (161, a real piano lane for once), synth pad,
strings and chromatic percussion; its holes against Basic Pitch are 12 % (bass) and 11 %
(guitar), so it keeps those lanes; vocals come from Basic Pitch on the **Demucs** vocal stem
(1001 notes; MuScriptor small found 165). Key baseline D minor 0.75. 88 moments.

**What to compare against the three pilot tracks in the viewer:** the vocals lane (Demucs stem
instead of RoFormer: more bleed expected), the bass and guitar lanes from MuScriptor small, and
the toms/cymbals lanes (now from mix-fed ADTOF; the DrumSep stems for those pieces are bleed).

### 7.1 Two deliberately different tracks (lean profile)

**Vagrant Story — Opening (Hitoshi Sakimoto, 1:18, orchestral game music).** 239 s wall clock.
Beat This! lays a **confident 122 bpm grid** (32 bars, confidence 0.92, probability peaks at 1.0 in
every 10 s window) from 0:01.5 to 1:10, with gaps at 0:38–0:42 and 1:04–1:08. The Demucs drums
stem is only 4 dB below the mix, so there *is* percussion in it (timpani, orchestral snare,
cymbals): the kick lane carries 152 hits (kit lanes kept, the snare stem demoted as bleed),
`kit_active` in 22 of 32 bars. MuScriptor small names string ensemble (568 notes), bass (242) and
"distorted electric guitar" (371, surely brass or low strings). Relative tags run sparse → fast →
slow across the three blocks; the song-level tags miss (texture "electronic synthesizers", genre
"ballad"): the zero-shot vocabulary has no orchestral words. SongFormer: intro, two "verse" blocks,
"inst", then 14 s labelled silence. Key G major 0.81. **By-ear question: is 122 a real march pulse
here, and are the kick/toms lanes timpani or noise?** A confident grid over music that has none is
the one failure a show must never light to; this track is the probe for it. SongFormer fit on the
GPU for this length (40 s), which exposed that the bf16 autocast path had never worked (it broke
the post-processing); the stage is plain fp32 now. **Owner verdict: the 122 bpm pulse is real.**
So on the one track chosen to provoke a confident grid over nothing, Beat This! did not invent
one; its grid gaps (0:38–0:42, 1:04–1:08) and the pulse-without-kit spans are where the piece
loosens. The percussion lanes (kick/toms from the drums stem) remain to be judged.

**Adele — Someone Like You (4:47, piano and voice, no drums).** 453 s wall clock (1.6× real time).
The map gets the music right: **134.8 bpm in 4/4** (the song's tempo, from the piano's constant
8ths), 157 bars, beat confidence 0.99, kit-lock shift 3 ms; key **A major** 0.89; structure
intro, verse 0:14, **pre-chorus 0:57** (SongFormer used its pre-chorus class here), chorus 1:13,
verse 1:51, pre-chorus 2:19, chorus 2:37, bridge 3:05, chorus 3:38, outro 4:28, silence; MuScriptor
small names only acoustic piano (1597 notes) and voice; bar loudness spans 20 LU (−27 to −7 LUFS);
vocals present in every section but the outro. It got one thing wrong in a way that matters: the
DrumSep stems of a drumless track still yielded ~3800 "kit" onsets from 56–79 dB of bleed, and the
map had claimed a kit in 153 of 157 bars, plus 1000-note "bass" and 1400-note "guitar" lanes from
stems 46–58 dB down. The `weak_stem` flag already marked every one of them; the lanes just did not
act on it. **Rule added: a part whose stem is flagged weak, or any kit piece when the drums stem
is more than 30 dB below the mix, is demoted to the alternates** (`demoted_bleed_parts`,
`kit_absent`, `drums_stem_below_mix_db` in the map; the panel says "no kit on this track"). After
the rule: Someone Like You has three lanes (piano, vocals, other), `kit_active` in 0 bars, one
pulse-without-kit span over the whole song, and 20 moments instead of 191. On the five other
tracks the rule removed only the piano-bleed lanes (One, Becoming Insane, Losing My Religion) and
Vagrant Story's snare; nothing real was lost.

### 7.2 Side by side: one track per tier

Maps are now written per profile (`maps/<slug>.<profile>.json`) and the viewer lists each as
"title · profile", keeping the play position when you switch between two profiles of the same
song. A `medium` profile was added (BS-RoFormer vocals and both ADTOF passes as in full, MuScriptor
medium instead of large). The three pairs, built from the same stage records with the assembler
filtering sources per profile:

| Pair | What differs between the two maps |
|---|---|
| **One · full vs · lean** | vocals: RoFormer stem (518 notes) vs Demucs stem (755); bass and guitar: MuScriptor large (1661 / 3507) vs small (1592 / 3550); kick union 1167 vs 1227; toms/cymbals from mix-fed ADTOF in both (the stem pass is excluded under lean). |
| **Becoming Insane · full vs · medium** | only the kick union changes (899 vs 883): medium has the same dark passages as large, so bass and guitar fall back to Basic Pitch in both; vocals RoFormer in both. The medium map is the full map 5 minutes cheaper. |
| **Vagrant Story · lean vs · full** | full added RoFormer vocals (112 vs 99 notes), MuScriptor large and the ADTOF stem pass for 155 s more. Large emits *less* than small on this orchestral piece (strings 122 vs 568 notes, drums 341 vs 1983, bass 172 vs 242) and loses the bass lane to Basic Pitch on coverage; lean keeps MuScriptor small's bass. The full map also carries a 390-note piano lane from the 6-stem piano stem, which the lean profile skips. |

Nothing in the pairs is verified by ear yet; the point of the pairs is to make that comparison a
dropdown switch at the same bar.

## 8. Decision: the medium profile is the plan

After comparing all three tiers of the three pilot tracks side by side in the viewer, the owner's
verdict (2026-11-06): **medium is near-identical to full; lean is close but has visible losses**,
e.g. One's guitar at 6:07–6:10. The map agrees: at 6:07.9 and 6:09.0 the lean lane (MuScriptor
small) carries 0 and 2 guitar notes where medium and full carry 12 per bar, one of small's dark
passages; medium matches full bar for bar through that passage (12/12/13 vs 11/12/12).

What medium keeps from full: BS-RoFormer vocals, both ADTOF passes, the 6-stem pass, SongFormer,
MuQ. What it drops: MuScriptor large (362–526 s a track) for medium (109–171 s). Saving: 4–6 min
per track, about 47 s per minute of audio; a 7-minute track runs in about 13.5 min on the free GPU
instead of about 19. `medium` is now the default of `refract-pilot run` and `assemble`. The
lean/dev profiles stay for the development loop (bass, guitar and drums come out the same on most
material; the losses are recall holes, not placement), and `full` for the instrument-naming question.

## 9. Phase 1: the song map as a data product (2026-11-06)

Done the same day, from the cached stage records, on branch `claude/goofy-bardeen-84d552`; no
model ran. What the plan asked for ([PLAN.md](PLAN.md), Phase 1, items 1–3) and what is there:

| Item | Where | State |
|---|---|---|
| Schema 1.0 | [SONG-MAP-SCHEMA.md](SONG-MAP-SCHEMA.md); `maps/<slug>.json` for the six tracks (One, Becoming Insane, Losing My Religion on `medium`; Vagrant Story on `full`, the superset of medium that is cached; Amaranth and Someone Like You on `lean`) | written and assembled |
| Eval sidecar | `maps/<slug>.eval.json`: the alternates, the other MuScriptor sizes, the raw downbeats, the per-section similarity vectors, the per-note MuScriptor instrument | only the viewer reads it |
| `analysis/` package | `analysis/` (uv project `refract-analysis`, CLI `refract`), [README](../analysis/README.md) | the 13 per-profile pilot maps are gone; `pilot/kit_overrides.json` became `maps/one.verdicts.json` and `maps/becoming-insane.verdicts.json` |
| Verdict capture | viewer: ✓/✗ boxes at every section start on every lane, a verdict table in the panel (with the source being judged and a note), `v` / `x` / `c` on the hovered lane; saved to `maps/<slug>.verdicts.json` through the dev server | the assembler applies an `ok` entry with a source (song-wide or spliced per section) and records every entry on the lane and in `provenance.verdicts` |

**What the map gained.** `track.analysis_profile`; `tiers` per layer and per lane (vocals are the
one prior lane); one source per lane, bleed lanes absent (`provenance.absent_parts`); notes always
`[on, off, midi, vel]`; `bars[].kit_active`; `grid.kit_absent`; a `confidence` on every moment
(how far past its threshold it sits); the source selections under `provenance`. A map is 0.6–1.3
MB, a sidecar 0.05–0.3 MB.

**What the cache does.** Entries under the work dir are keyed by the source file's SHA-256
(`track.json` markers; the six pilot entries were adopted in place, nothing moved). A stage record
is valid for a (hash, model identity, stage code version, input stamps) tuple, so a later model
swap re-runs that stage and what reads it, never the separation; `refract run <slug> --dry-run`
prints the plan. On the six entries the plan is "cached" for every stage of each track's profile.
`refract worker` is a JSON-lines process that runs stages in-process behind a loaded-model
registry (every stage's model load goes through it; SongFormer is never kept resident).

**Checked.** `scripts/references.py` prints the same numbers from the v1 maps as from the
`medium` pilot maps, line for line (One's first dense kick bar 4:19.71, density steps at 4:19.71
and 4:21.89, nearest step to 4:21 = 4:21.89; Becoming Insane 104 of 276 bars kick-quarter /
bass-16th at 144.58 bpm; Losing My Religion kick+snare 2.60 Hz vs mandolin-ish 4.69 Hz, 125 bpm,
4 beats per bar). The worker answered `ping`, `status`, a dry-run `run`, `assemble`, an unknown
command and `quit` over stdin. The viewer loads all six maps, draws the lanes with their source
and tier, and a verdict set from the panel, from the keyboard and cleared again reached
`maps/one.verdicts.json` each time (the file is back to the three migrated entries).

**Not checked.** No model ran in Phase 1, so the registry's effect (models loading once in the
worker, about two of the thirteen minutes) and the per-stage invalidation on a real model swap are
exercised only by code paths, not by a run; the first `refract run <slug> --in-process` or worker
run on a new track is the test. `uv.lock` carries the project rename; `uv sync` was not re-run
here (the pilot's existing `.venv` ran everything). Item 4 of Phase 1 (two more eval tracks: a
rap track, a downtempo track) is open and needs the models.

## 10. A second transcription of One: Lars's part from a fan drum tab (2026-11-07)

The ear verdicts say whether a lane is right in a section. A drum tab says how right, per piece,
per section, for every source at once, and it audits the bar grid on the way. The owner suggested
it; `analysis/scripts/compare_tab.py` does it. The tab used is the free Ultimate Guitar drum tab
of One (author Eggmond, 40k views), read as a page and kept outside the repo with the audio
(`<work_dir>/one/reference/`), next to the per-bar result file the script writes. Songsterr's tab
is the fallback if this one proves unreliable somewhere.

**How.** The tab is parsed column by column (a missing bar line in one row does not shift the
others); each bar's beat count and resolution come from its width, the meter annotations and the
hi-hat row (a 24-character bar among 12-character 3/4 bars is a 3/4 bar written at double
resolution for a fill, not a 6/4 bar; the first draft got that wrong and the alignment had to
paper over it). The tab has no clock, so a Viterbi pass places every bar on a 20 ms grid: its
length is its beat count times the local beat period (the median of the map's beat intervals
around that time, which survives the tracker's glitch runs), at 1x or 2x the map's beat rate;
consecutive bars may slip by up to 120 ms, by a beat, or at a tab line break by a bar, each at a
cost. Each placement is scored by the onset envelope of the DrumSep stem of each piece at the
tab's hit times, so a shift that lands kicks on hi-hats loses, and the map's own beat phases are
never used, which is what lets the result audit them. Precision and recall are then counted per
map section at ±70 ms against every kit source in the stage records (ADTOF on the stem and on the
mix, DrumSep onsets, the three MuScriptor sizes) and against the lane as assembled.

**Alignment quality.** 244 of the tab's 259 bars have hits; their mean placement score is 0.79
(1 = every hit on a stem onset). Every tab section start lands within 0.2 s of a map section
boundary (verse 105.9 vs 105.8, chorus 133.3 vs 133.2, verse 154.5 vs 154.3, chorus 181.9 vs
181.8, chorus 217.1 vs 217.1, interlude 234.1 vs 234.0). The weak spots are the tab's, not the
map's: six places where the next bar had to jump a bar (224 s, 231 s, 326 s, 333 s, 361 s,
416 s), five of them in the 314–361 s stretch where the tab's repeat counts and snare-roll bars do
not match the record, plus 224–231 s. Scores from those two stretches (chorus@217s, chorus@312s)
are not evidence either way.

**Lane scores, whole song** (F1 at ±70 ms, then precision/recall and the source's hit count; the
tab marks crashes only, so for cymbals read recall):

| piece | tab hits | map lane | drumsep_onsets | muscriptor-medium | muscriptor-large | muscriptor-small | adtof_stem | adtof_mix | drumsep_crash |
|---|---|---|---|---|---|---|---|---|---|
| kick | 980 | 0.84 (0.78/0.91, 1148) | 0.85 (0.81/0.89, 1072) | 0.90 (0.90/0.90, 971) | 0.90 (0.90/0.89, 973) | 0.85 (0.86/0.84, 959) | 0.42 (0.42/0.41, 947) | 0.38 (0.39/0.37, 913) | |
| snare | 525 | 0.86 (0.81/0.92, 594) | 0.86 (0.81/0.92, 594) | 0.88 (0.84/0.91, 568) | 0.88 (0.84/0.91, 571) | 0.85 (0.82/0.87, 558) | 0.25 (0.24/0.26, 566) | 0.37 (0.35/0.40, 603) | |
| hihat | 894 | 0.73 (0.61/0.90, 1313) | 0.73 (0.61/0.90, 1313) | 0.82 (0.72/0.94, 1167) | 0.81 (0.78/0.84, 954) | 0.80 (0.71/0.91, 1146) | 0.46 (0.46/0.46, 887) | 0.53 (0.52/0.54, 932) | |
| toms | 37 | 0.00 (0.00/0.00, 40) | 0.13 (0.07/0.97, 508) | 0.90 (0.85/0.95, 41) | 0.88 (0.89/0.86, 36) | 0.91 (0.88/0.95, 40) | 0.20 (0.18/0.22, 44) | 0.00 (0.00/0.00, 40) | |
| cymbals | 184 | 0.10 (0.09/0.12, 243) | 0.13 (0.07/0.94, 2464) | 0.48 (0.86/0.34, 72) | 0.48 (0.49/0.47, 175) | 0.25 (0.64/0.15, 44) | 0.18 (0.17/0.21, 231) | 0.10 (0.09/0.12, 243) | 0.25 (0.15/0.81, 1004) |

**Per section, the lane as assembled against the best single source** (F1; sections with fewer
than four tab hits omitted):

| section | kick: map / best | snare: map / best | hihat: map / best |
|---|---|---|---|
| inst@56s | 0.96 / 0.98 adtof_stem | 0.96 / 0.96 adtof_stem | 0.90 / 0.96 adtof_stem |
| verse@106s | 0.93 / 0.98 adtof_stem | 1.00 / 1.00 adtof_stem | 0.86 / 0.97 muscriptor-medium |
| chorus@133s | 0.86 / 0.90 muscriptor-large | 0.85 / 0.91 muscriptor-large | 0.81 / 0.87 muscriptor-medium |
| verse@154s | 0.92 / 0.98 muscriptor-medium | 1.00 / 1.00 drumsep_onsets | 0.83 / 0.93 muscriptor-large |
| inst@182s | 0.91 / 0.95 muscriptor-medium | 0.92 / 0.95 muscriptor-medium | 0.76 / 0.89 muscriptor-medium |
| chorus@217s (tab doubtful) | 0.58 / 0.65 muscriptor-large | 0.62 / 0.62 drumsep_onsets | 0.63 / 0.70 muscriptor-small |
| inst@234s | 0.94 / 0.99 muscriptor-large | 1.00 / 1.00 drumsep_onsets | 0.77 / 0.83 muscriptor-large |
| verse@295s | 0.94 / 0.96 drumsep_onsets | 0.98 / 1.00 muscriptor-medium | 0.73 / 0.87 muscriptor-large |
| chorus@312s (tab doubtful) | 0.44 / 0.46 muscriptor-medium | 0.19 / 0.19 muscriptor-small | 0.33 / 0.33 drumsep_onsets |
| inst@334s | 0.81 / 0.84 muscriptor-medium | 0.90 / 0.92 muscriptor-medium | 0.63 / 0.84 muscriptor-large |
| outro@396s | 0.83 / 0.89 muscriptor-medium | 0.96 / 0.96 drumsep_onsets | 0.83 / 0.90 muscriptor-medium |
| inst@424s | 0.93 / 0.93 muscriptor-medium | 0.92 / 0.92 drumsep_onsets | 0.38 / 0.46 muscriptor-large |

**What the lanes say.**
- The owner's pilot verdict (DrumSep onsets over ADTOF for kick, snare, hi-hat on One) is
  confirmed with numbers: ADTOF is at 0.25–0.53 on every piece, on the stem and on the mix,
  against 0.73–0.86 for the onsets. ADTOF's stem pass does win the first two sections (the soft
  kit entry at 56–133 s: 0.98/0.96/0.96), which is where it was trained to live, and collapses
  after.
- MuScriptor's kit is the best single source on this track: kick 0.90 against the lane's 0.84
  (the lane is the union of onsets and MuScriptor, which keeps the onsets' false positives:
  precision 0.78 against 0.90), hi-hat 0.82 against 0.73, snare a tie at 0.88 against 0.86. The
  medium size is as good as large; small is a step down.
- The toms lane is wrong: ADTOF on the mix (the assembled source) finds none of the tab's 37
  tom hits; MuScriptor finds 35 of them with 5 false positives (0.90). DrumSep's tom stem onsets
  find them all and 470 other things (bleed).
- Cymbals: no source is good. MuScriptor medium is precise (0.86) but hears a third of the
  crashes; DrumSep's crash stem hears four in five with seven false positives per hit; the
  assembled source (ADTOF mix) finds one in eight.
- Suggested verdicts, the owner's call in the viewer: toms → `muscriptor-medium` (song-wide),
  hi-hat → `muscriptor-medium`, kick → `muscriptor-medium` or keep the union (the union's recall
  is higher, 0.91 against 0.90, its precision lower). Snare stays. Every kit alternate is now in
  the eval sidecar (section 9 shipped without them: a filter meant for relabelled note lists
  compared `None is None` for percussive lanes and dropped every one; fixed in this commit).

**What the grid says.** The tab's beats are bar start plus j times the bar's period; against the
map's beat list and downbeats, per section (median signed offset in beats, tab minus map, so
negative means the map is late; "within 60 ms" is the share of tab beats with a map beat that
close):

| section | tab beats | beat offset | within 60 ms | bar offset | bars on a map downbeat |
|---|---|---|---|---|---|
| inst@56s | 83 | +0.02 | 0.95 | -0.95 | 0.08 |
| verse@106s | 46 | -0.01 | 0.24 | -0.47 | 0.00 |
| chorus@133s | 36 | +0.43 | 0.00 | +0.87 | 0.00 |
| verse@154s | 46 | -0.46 | 0.00 | -0.48 | 0.00 |
| inst@182s | 60 | +0.23 | 0.12 | -0.51 | 0.00 |
| chorus@217s | 42 | +0.20 | 0.19 | +0.37 | 0.22 |
| inst@234s | 112 | +0.12 | 0.18 | -0.53 | 0.00 |
| verse@295s | 32 | +0.43 | 0.00 | -1.53 | 0.00 |
| chorus@312s | 19 | +0.15 | 0.21 | -0.76 | 0.20 |
| inst@334s | 225 | -0.18 | 0.22 | +0.07 | 0.22 |
| outro@396s | 95 | +0.12 | 0.89 | +0.13 | 0.58 |
| inst@424s | 78 | +0.04 | 0.88 | +0.21 | 0.53 |

Three defects, none visible from the lanes alone:
- **Bar phase one beat late in the 3/4 sections (63–111 s).** The beats are on the pulse (0.95
  within 60 ms) but Beat This puts the downbeat on the snare, which the riff has on beat 3; the
  tab and the guitar put it on the kick. The downbeat smoothing kept that phase.
- **Beats a quarter to half a beat off the kick-and-snare pulse from about 133 s to 334 s.** In
  the second verse the map's beats sit at 154.17, 154.73, 155.33 while the kick is at 154.47 and
  the snare at 155.66; the unrefined beats are the same, so this is the tracker's own phase, and
  the kit-lock refinement cannot see it because it measures offsets to the 8th-note grid, where a
  half-beat shift is invisible (its clamp is ±0.2 beat besides). Anything beat-synced in the show
  would be 150–300 ms off through the middle of the song. The outro and the last instrumental are
  on the pulse again (0.89 and 0.88 within 60 ms).
- **Runs of extra beats** where the tracker doubled up: 60.9 s, 111.6–112.8 s, 118–124 s (the
  bar at 120.0 s reads 152 bpm in a 100 bpm verse). The local-period alignment steps over them.

The fix belongs in the grid stage, not in a verdict: refine the beat phase against the kick and
snare at quarter-beat resolution with a ±0.5-beat search, choose the bar phase by where the kick
lands, and drop beats that fall inside half a local period of their neighbour. Then re-run this
script; the grid table above is the acceptance test.

**The self-checks, built the same day.** The three defects are now caught and corrected inside the
grid derivation (`refract_analysis/grid.py`) from the map's own data, no tab needed. `clean_beats`
drops a beat closer than 0.6 of the local period to its predecessor and re-spaces the stretch
around it. `correct_beat_phase` reads the snare's phase inside the beat over ±2 bars and, where
it sits 0.2 beat or more off the grid with any concentration, moves the grid onto it; the snare
alone, because the kick's syncopated hits sit on the quarter phases by design and spread the
estimate so wide that nothing qualified. `vote_bar_phase` re-decodes the downbeats through the
meter Viterbi with the evidence on each beat (kick +1, crash +0.6 with the snare's bleed into the
crash stem removed, chord change +0.5, section start +1.5, snare −0.5) at three times the weight
of the tracker's own probability at a tenth, each beat preferring the bar length the first decode
gave it, so the phase flips where a passage of evidence says so, the meter stays, and the one odd
bar a phase change needs lands where it costs least. Every correction is recorded on the grid and
on the bars it touched (`docs/SONG-MAP-SCHEMA.md`), and the viewer's panel shows the counts. The
tab audit after, same tab, same alignment:

| section | beat offset before → after | within 60 ms before → after | bars on a map downbeat before → after |
|---|---|---|---|
| inst@56s | +0.02 → +0.03 | 0.95 → 0.93 | 0.08 → 0.52 |
| verse@106s | −0.01 → +0.04 | 0.24 → 0.57 | 0.00 → 0.31 |
| chorus@133s | +0.43 → +0.04 | 0.00 → 0.92 | 0.00 → 0.92 |
| verse@154s | −0.46 → −0.01 | 0.00 → 0.67 | 0.00 → 0.56 |
| inst@182s | +0.23 → +0.02 | 0.12 → 0.77 | 0.00 → 0.45 |
| chorus@217s | +0.20 → +0.02 | 0.19 → 0.69 | 0.22 → 0.33 |
| inst@234s | +0.12 → +0.06 | 0.18 → 0.61 | 0.00 → 0.15 |
| verse@295s | +0.43 → +0.03 | 0.00 → 1.00 | 0.00 → 0.00 |
| chorus@312s | +0.15 → +0.01 | 0.21 → 0.74 | 0.20 → 0.20 |
| inst@334s | −0.18 → +0.02 | 0.22 → 0.76 | 0.22 → 0.47 |
| outro@396s | +0.12 → +0.12 | 0.89 → 0.88 | 0.58 → 0.38 |
| inst@424s | +0.04 → +0.05 | 0.88 → 0.94 | 0.53 → 0.95 |

Tab beats with a map beat within 60 ms: 334 of 876 before, 686 after. The beat phase is fixed
everywhere. The bar phase is right in the choruses, the second verse and the ending, and still
wrong in three places the evidence cannot settle: the 4/4 kit entry (63–75 s), where the riff
puts kicks on beats 1 and 4 alike and nothing else votes; the interlude from 234 s, where the tab
reads 3/4 and the tracker 4/4 over a six-beat cycle, a meter question rather than a phase one;
and the sextuplet verse at 295 s, two beats off in 4/4, which only a crash on beat 1 could decide
and the crash stem is too noisy to. The outro lost a little bar phase (0.58 → 0.38). The other
five tracks come through quiet: Losing My Religion and Amaranth get no correction at all,
Becoming Insane has 12 doubled beats dropped and 31 downbeats moved in two passages, Someone Like
You 5 beats dropped; their reference numbers are unchanged. One's kick-density step now reads
4:21.01 against the owner's 4:21 (it read 4:21.89 before the grid moved).

**Amaranth as the control (same day).** The owner suggested it as the cut-and-dry kit, and it
is. A TabCrawler fan tab ("Amaranth ver 2": 86 bars of 4/4, written without the final chorus, so
it covers 15–177 s of 237) aligns with a mean placement score of 0.83 and no jumps; every one of
its 344 beats has a map beat within 60 ms and every bar start is a map downbeat, and the
self-checks left the track untouched (no beat dropped, no phase moved, no downbeat moved). The
track had only run under the lean profile; the owner approved a medium run, which the cache
reduced to three stages (BS-RoFormer vocals 142 s, ADTOF with the stem pass 3 s, MuScriptor
medium 107 s: 280 s wall clock, all on CUDA, in one process through the model registry, its first
real run). The lanes, song-wide F1:

| piece | tab hits | map lane | adtof_stem | adtof_mix | drumsep_onsets | muscriptor-medium | muscriptor-small |
|---|---|---|---|---|---|---|---|
| kick | 359 | 0.76 (onsets + MuScriptor union) | 0.76 | 0.77 | 0.77 | 0.77 | 0.78 |
| snare | 198 | 0.84 | 0.86 | 0.86 | 0.84 | 0.85 | 0.83 |
| hihat | 355 | 0.64 | 0.82 | 0.77 | 0.64 | 0.78 | 0.77 |
| toms | 101 | 0.74 | 0.74 | 0.78 | 0.28 | 0.76 | 0.28 |
| cymbals | 97 | 0.32 | 0.41 | 0.32 | 0.11 | 0.24 | 0.17 |

Kick and snare are 0.91–1.00 in the verses and choruses for every source; the intro (0.61–0.75)
and the bridge (0.76–0.93) carry the tab's own fills. The hi-hat lane (DrumSep onsets) loses to
everything else by over-triggering (precision 0.53; chorus 0.54 against MuScriptor's 0.95), and
ADTOF on the stem is the best hat source here (0.82). Toms go to ADTOF on the mix (0.78; the
bridge 0.93) with MuScriptor medium close (0.76) and MuScriptor small finding a fifth of them;
cymbals to ADTOF on the stem (0.41; the bridge's ride pattern 0.74). So on a straight 4/4 metal
track ADTOF is as good as the onsets for kick and snare and the right choice for toms, cymbals
and hats, the reverse of One, which is the case for per-track verdicts. MuScriptor medium
changed nothing a verdict would act on.

The medium run did expose one assembler bug. MuScriptor's constant lag was measured against the
beat grid (median offset of its kicks to the nearest beat), which on Amaranth's syncopated kick
read −30 ms while the kicks sat +16 ms after the DrumSep onsets; the +30 ms shift then put them
46 ms from the onsets, past the kick union's 35 ms merge window, and the lane doubled (838
events for 359 tab hits, F1 0.52). One had started to do the same after the grid corrections
moved its beats (1148 → 1327 events). The lag is now measured against the kick onsets directly,
the quantity the union merges on (One 9 ms, not applied; the others 16–20 ms), with the grid as
the fallback; both lanes are back to their counts and the reference numbers are unchanged.

**Caveats.** A fan tab is one listener's transcription: ghost notes and hat/ride distinctions are
missing, the snare-roll section and two repeat counts do not match the record, and crashes are
all it marks on the cymbal side.

## 11. Two more styles on medium: In Da Club and Once Upon A Time (2026-11-07)

The owner watched One, Amaranth and Becoming Insane through in the viewer and called them good
enough (one structure note: One's instrumental section at 181.8 s has vocals at its head; the tab
calls that a chorus, so SongFormer's label is wrong there), and asked for two new styles under
the medium profile, which is Phase 1 item 4: **50 Cent, In Da Club** (3:40, programmed kit, rap)
and **Air, Once Upon A Time** (5:02, downtempo, piano-led, sparse real drums). The intention he
stated is the bar for everything after this: once the sources are settled, nobody evaluates a
track by hand; the data has to pick the right answer by itself.

**What ran.** Both tracks went through one `refract worker` process, the first time the
long-lived mode ran real models for two tracks in a row, and it failed in an instructive way.
The registry kept every model it loaded (six by the end: three separators, Basic Pitch, MuQ-MuLan,
MuScriptor medium, 10 GB of the card's 12), SongFormer then ran the card out of memory and fell
back to the CPU as designed, but the CUDA context never recovered: BS-RoFormer refused its device,
Beat This could not open its checkpoint by name, ADTOF died inside cuDNN initialisation with an
empty device list, and the second track's htdemucs load failed a checksum on an intact file.
The one-process-per-stage mode (`refract run`) re-ran the failed stages cleanly in 168 s and
264 s. The registry now keeps a VRAM budget (4 GiB free before any load and after every
in-process stage, or everything is released), SongFormer goes straight to the CPU when the card
cannot hold its ~14 GiB, and the worker's `force` field reads a comma list the way the CLI does
(it was reading one as a list of letters). The cache did its job throughout: nothing that had
succeeded ran twice, and the input stamps correctly marked Basic Pitch, harmony and character
stale after their inputs were re-made, so a last short run brought every record into line.

**In Da Club.** 90.2 bpm, 83 bars, all 4/4; no beat dropped, no phase moved, no downbeat moved.
Sections intro / chorus / verse / chorus / verse / chorus / outro, which is the song. MuScriptor
hears the synth hook as distorted and clean guitars (674 and 541 notes) and the bass as bass
(813); a rap vocal gives Basic Pitch 646 notes on the vocal stem, a prior as always. The kit:
kick 341 (onsets + MuScriptor, lag 9 ms, not applied), snare 360, hi-hat 1049 (ADTOF on the mix),
and two lanes the selector got wrong: cymbals 2704 and toms 540 from the DrumSep onsets, which
on a programmed beat with no cymbals and no toms are the hi-hat and the kick bleeding into those
stems. The grid-agreement selector picks the densest source there because every 16th is on the
grid. This is the clearest case yet for the consensus selector (next section).

**Once Upon A Time.** 90.9 bpm raw, 123 bars, 4/4 after the checks: 13 doubled beats dropped and
29 re-spaced (the tracker double-timed in the sparse passages), 7 downbeats moved in the outro,
where the kit stops (a no-kit span from 256 s to 277 s, correctly found). Sections intro / verse /
chorus / inst / chorus / inst / outro / silence. MuScriptor's piano lane has 2333 notes, the drums
1148 hits, a little string ensemble and violin; the kit lanes are modest (kick 360, snare 435,
hi-hat 775, toms 237, cymbals 31) and plausible for brushes-and-rimshot drumming at that tempo.
Nothing here needed a verdict to look right; whether the quiet-passage beats are right is the
owner's listen.

**Toward no verdicts.** Three tracks now have a reference (One and Amaranth by tab, In Da Club
by inspection), and the pattern is consistent: the grid-agreement selector is fooled whenever a
source is dense and on-grid, which is exactly when it is wrong (DrumSep bleed on cymbals and
toms, ADTOF's stem pass on One). A consensus rule (score each source by its agreement with the
other sources of the same piece at ±50 ms, take the one the others agree with most, and refuse a
lane whose best source nobody agrees with) would have chosen DrumSep or MuScriptor on One, ADTOF
on Amaranth, and nothing for In Da Club's cymbals and toms. The two tab comparisons and this
track are the test set for it; it goes in before any more verdicts are asked of the owner.

## 12. The kit-source selector: plausibility and consensus (2026-11-07)

`refract_analysis/selection.py` replaces the hand-written rules (onsets primary for kick and
snare, agreement-times-recall for hats, grid agreement for the rest) with two criteria that need
no reference:

- **Plausibility.** Hits per beat, averaged over the song, against a ceiling per piece: kick 4.5,
  snare 3.0, hi-hat 4.5 (a shaker fills every 16th), toms 1.0, cymbals 1.5. A source over the
  ceiling is out; it is bleed or over-triggering, and it is exactly the source the old grid
  agreement liked, because bleed lands on the grid too.
- **Consensus.** Each remaining source is scored by its mean F1 at ±50 ms with the other
  remaining sources, and the one the others agree with most wins, with that mean recorded as the
  lane's `selection_confidence`. Below 0.3, nobody agrees with anybody: the pick follows a
  fallback order per piece that the references so far support (MuScriptor first for toms and
  cymbals) and the lane is tiered `prior`. A piece whose only hits are implausible is absent.

The owner's verdicts override all of it, as before. MuScriptor's kit hits are candidates now
(they were alternates), and the kick union of onsets and MuScriptor is an alternate rather than
the lane: against the tabs it never beat the best single source, and it doubled the lane
whenever its two sources sat more than 35 ms apart.

**The check**, `scripts/selector_check.py`, assembles each referenced track with verdicts off
and sets the pick against the reference (the tab's F1 per source; the owner's call on In Da Club):

| track | piece | chosen | confidence | tier | its F1 | best by reference | F1 |
|---|---|---|---|---|---|---|---|
| One | kick | muscriptor-medium | 0.56 | measured | 0.90 | muscriptor-medium | 0.90 |
| One | snare | muscriptor-medium | 0.50 | measured | 0.88 | muscriptor-medium | 0.88 |
| One | hihat | muscriptor-medium | 0.54 | measured | 0.82 | muscriptor-medium | 0.82 |
| One | toms | muscriptor-medium | 0.10 | prior | 0.90 | muscriptor-small | 0.91 |
| One | cymbals | muscriptor-medium | 0.09 | prior | 0.52 | muscriptor-medium | 0.52 |
| Amaranth | kick | adtof_stem | 0.97 | measured | 0.76 | muscriptor-small | 0.78 |
| Amaranth | snare | adtof_stem | 0.99 | measured | 0.86 | adtof_stem | 0.86 |
| Amaranth | hihat | adtof_stem | 0.73 | measured | 0.82 | adtof_stem | 0.82 |
| Amaranth | toms | adtof_mix | 0.67 | measured | 0.78 | adtof_mix | 0.78 |
| Amaranth | cymbals | adtof_stem | 0.56 | measured | 0.41 | adtof_stem | 0.41 |
| In Da Club | hihat | adtof_mix | 0.70 | measured | | owner: drumsep_onsets | |
| In Da Club | toms | absent | | prior | | owner: none | |
| In Da Club | cymbals | absent | | prior | | owner: none | |

Twelve of thirteen. The miss is the shaker: ADTOF on the mix and DrumSep agree with each other
at 0.87, the consensus prefers ADTOF by 0.06 because MuScriptor sides with it, the owner's ear
preferred DrumSep, and the verdict carries. Two tie-breaks were tried and dropped: "the more
complete source" fixes the shaker and breaks One's hats (DrumSep over-triggers there), "the
better grid timing" says ADTOF on the shaker too; neither generalises, so there is none.

**What it did to the maps.** One's toms and cymbals are MuScriptor as priors (toms 0.90 against
the tab, where the ADTOF lane had 0.00). Becoming Insane's kick is ADTOF on the mix (0.67, agreed
by the onsets at 0.93 and MuScriptor at 0.87; the stem pass is the outlier at 0.22), and the
kick-quarter / bass-16th bar count in `references.py` moved from 105 to 115 of 272 with it.
Losing My Religion is the clean case: every source agrees with every other at 0.82–0.99 and the
picks are ADTOF with confidence 0.87–0.98. Once Upon A Time 0.49–0.85, Amaranth all ADTOF on the
stem. In Da Club's toms and cymbals are absent, as they should be. Vagrant Story's snare was
already out as bleed and stays out.

**The verdicts in the light of this.** On One the pilot verdicts (DrumSep for kick, snare and
hats) now score below the selector's own pick: 0.85 / 0.87 / 0.71 against 0.90 / 0.88 / 0.82.
They were right when the choice was DrumSep or ADTOF; with MuScriptor medium in the running they
hold the lane back, and clearing them lets the data decide. In Da Club's hat verdict stands as the
owner's call against a 0.06 margin.

**Limits.** The ceilings and the fallback order are set by hand from four tracks; a third tab
(a jazz or funk kit, where toms and cymbals carry the part) is the next thing that would move
them. Consensus is song-wide; a per-section version would catch a source that fails in one
passage. And consensus cannot see a lane that every source gets wrong the same way.

## 13. MuScriptor first: the medium profile rebuilt (2026-11-07, evening)

The owner reviewed all eight maps on the consensus selector and overruled it: MuScriptor was the
better kit transcriber on nearly every lane of every track (the one exception a hallucinated
hi-hat passage on Becoming Insane at 3:05), and the ADTOF picks the selector made on four tracks
were three ADTOF-family sources agreeing with each other against the cleaner source. The owner's
stated goal is that nobody evaluates a track by hand once this settles. So the profile was
rebuilt around one transcriber, with everything else either a cheap check or gone.

**MuScriptor's missing vocals were a label, not deafness.** In every sung passage where its voice
class was silent the notes were there under another instrument: Hetfield as acoustic guitar
(382 notes in One's silent windows, 140 within 80 ms of a vocal onset), Adele as piano (537 /
346), Stipe as guitar (2331 / 1047), Tarja as strings and piano. The model card explains it: the
synthetic half of the training set is soundfont-rendered MIDI, which cannot sing, and the only
vocal benchmark it reports (choral) has an onset F1 of 14. MuScriptor's inference takes a hard
instrument constraint, so the fix is to feed it the vocal stem with `voice` as the only permitted
group. Unconstrained on the stem it turned One into 12,000 guitar notes. Constrained, and with
classifier-free guidance at 2 (the paper's setting; the default 1 left Hetfield's shouted verse at
4:55 silent, guidance gives it 33 notes on the E he shouts), the voice lane fills:

| | mix run, voice class | stem run, voice only, guidance 2 |
|---|---|---|
| One, voice notes | 52 | 358 |
| One, sung 4 s windows left silent | 31 of 37 | 4 of 37 |
| Someone Like You, voice notes | 0 | 480 |
| Someone Like You, sung windows left silent | 66 of 66 | 3 of 66 |

The remaining silent windows on One are the clean intro, the solo and the outro, where Basic
Pitch's notes are guitar bleed and MuScriptor's silence is right. Guidance also removed the 78
notes the constrained run had forced out of Someone Like You's near-silent outro. The free Demucs
vocal stem does the job as well as BS-RoFormer's (388 against 322 notes on One, 73% of onsets
shared), so BS-RoFormer goes. The stem runs take 15–25 s a track.

**The profile now.** `prepare`, `separate4`, `beats`, `structure`, `drums_adtof` (mix only),
`notes_muscriptor_medium`, `notes_muscriptor_vocals` (new: the Demucs vocal stem, voice only,
guidance 2), `notes_basicpitch` (bass, other and vocal stems, as the fallback), `loudness`,
`harmony`, `character`. Gone: DrumSep, the onset detector, the 6-stem pass, BS-RoFormer. The
estimate at the time was 7.5 min for a 7-minute song instead of 13.5; measured on fresh runs it
is about two minutes per minute of music (section 14). The assembler reads only the profile's own
stages, so a cached record from another profile's run no longer leaks into a map.

- **Kit lanes** are MuScriptor by policy (`selection.choose_kit_source(prefer="muscriptor")`), with
  the plausibility ceiling still applied (raised to snare 4.5 and cymbals 3.0: the ceilings catch
  a stem that hears everything, not blast beats or ride patterns). ADTOF on the mix is the
  checker: per 4-bar window, hit counts on both sides and their F1, and the drums stem's own
  transients as the third vote. Where the lane is dark, the checker hears a regular part and the
  stem is busy, the checker's hits are spliced in; where the lane plays and both the checker and
  the stem are silent, the hits are removed; what neither rule settles is a `doubt`. Splicing is
  limited to kick, snare and hi-hat, because ADTOF's toms and cymbals are poor (One: 0.00 and
  0.13) and a whole-kit transient count cannot say which piece is playing.
- **Vocals** are the stem run, gated per note by how far the vocal stem sits below the mix: at the
  stem run's notes a sung passage is within 2–12 dB on both test tracks and a bleed passage 30–78
  dB below, so the gate is −20 dB. A song whose vocal stem never comes within 18 dB of the mix, or
  that keeps fewer than 20 notes, has no singer and no vocals lane (Vagrant Story: 20.3 dB). The
  lane is `measured` from the stem run, `prior` only on the Basic Pitch fallback.
- **Timing reference.** With DrumSep gone, MuScriptor's lag estimate fell back to the beat grid
  and read −30 ms on Amaranth; the +30 ms shift dragged the kit lock to a 49 ms median and the tab
  audit from 344 to 313 beats. The loudness stage now records the drums stem's onset transients
  (librosa, model-free), and both the lag estimate and the kit lock use them: Amaranth is back to
  a 3 ms median and 344 of 344, and every track's lag now reads 1–18 ms against the stem.

**What the checker did.** Becoming Insane is the clearest case: MuScriptor heard no kick, snare
or hi-hat for most of 0:46–1:46 while ADTOF heard a steady four-on-the-floor and the drums stem
was loud and busy (30 transients per four bars at −11 dB); 94 kicks, 135 snares and 258 hats were
spliced in, and the reference count of kick-quarter / bass-16th bars went from 92 back to 106 of
272, where the pilot had it. Once Upon A Time gained 48 kicks, 28 snares and 35 hats in its
sparse passages; One 14 kicks and 21 snares at its edges. Nothing was removed except 8 hi-hat
hits on Amaranth in a quiet bar. Left as doubts: the hi-hat hallucination on Becoming Insane at
3:05 (the stem is busy there because the kick plays, so a whole-kit transient count cannot clear
it), Amaranth's hi-hat in eight windows where ADTOF misses what the stem and the tab both have,
and Vagrant Story's hi-hat over an orchestral intro.

**Against the references.** One's lanes are at the best score any source reached on the tab:
kick 0.90, snare 0.88, hi-hat 0.82, toms 0.90, cymbals 0.51 (the pilot's verdict map had 0.85 /
0.87 / 0.71 / 0.00 / 0.11). Amaranth: kick 0.77, snare 0.85, hi-hat 0.79, toms 0.76, cymbals
0.24, which is MuScriptor's own score on each piece; ADTOF on the stem would have been better on
the hi-hat (0.82) and cymbals (0.41) there, the price of a single-transcriber policy on the one
track where the alternative was good. In Da Club's hi-hat is MuScriptor at 2.3 hits a beat where
the shaker plays four; the owner preferred the DrumSep lane, which no longer exists, and the
checker's ADTOF agrees with MuScriptor at 0.79, so this lane will need a listen. The selector
check reads 11 of 13 with those two as the misses. All grid audits are unchanged or better.

**Band-limited evidence and hit strength (same evening).** The loudness stage now splits the
drums stem into three bands (low 20–150 Hz for the kick, mid 150–2000 Hz for snare and toms, high
above 5 kHz for hats and cymbals), records each band's onset transients and saves the band
onset-strength envelopes at 172 fps. Two things come from that. Every kit hit now carries a
measured strength: the piece's band envelope at the hit, with the song's 99th percentile as 1,
so the backbeat and the ghost note are told apart (One's kick runs 0.22 at the 10th percentile
to 1.0 at the 90th; In Da Club's clap-snare sits at 0.12–0.41 because it is a clap). And the
checker's third vote is per piece: the band's transients less those the lane sharing the band
accounts for. That did not change the verdict on splicing toms and cymbals: with the band
evidence the splices still lost against the tabs (One toms 0.90 → 0.74, cymbals 0.51 → 0.49,
Amaranth cymbals 0.24 → 0.22), because ADTOF's toms and cymbals are poor and the mid and high
bands carry more than those two pieces, so splice-in stays limited to kick, snare and hi-hat,
while removals and doubts use every band. Becoming Insane's hi-hat at 3:05 remains a doubt: the
high band holds 12–21 transients per four bars through those windows, so something metallic is
in the drums stem there even if it is not a hi-hat.

**The owner's first pass on the rebuilt profile (2026-11-07, night).** Becoming Insane's spliced
intro (0:46–1:46) is right: the kit does run through it. One's verse at 4:55 is right except its
first word, "Darkness": the stem run emits nothing between the section's start (294.97 s) and
295.93 s although the vocal stem sits 6–11 dB under the mix there (sung level; the gate removed
nothing) and Basic Pitch hears the word at 295.36 s. A model miss at a phrase onset, not a pipeline
one, and not the 5-second chunking either: onsets in the last 200 ms before a chunk boundary are
missed no more often than elsewhere (One 0 of 12 against 26% elsewhere, Someone Like You 37%
against 41%, Amaranth 32% against 43%). In Da Club's shaker plays 8ths with the in-between shake
not a note, so MuScriptor's 2.3 hits per beat is the right reading; the DrumSep call in
`scripts/selector_check.py` is replaced and the check reads 12/13, the remaining miss Amaranth's
cymbals (ADTOF on the drums stem 0.41 against MuScriptor's 0.24). Amaranth: MuScriptor is the
better main-vocal source, but the choral intro is missing from the lane while Basic Pitch on the
BS-RoFormer stem has it. That is a separation gap. Demucs's vocal stem is empty (−75 dB) for the
first six seconds, where the choir sings alone, and 17–18 dB under the mix for the next six, where
the −20 dB gate takes a further six chords (9.7 and 11.7 s); BS-RoFormer's stem carries the choir
8–12 dB under the mix from the first bar, and MuScriptor voice-only on that stem hears it from
2.2 s (chords of 60/65/72, 60/64/67/72, 57/62/65/69/74). It is not a free swap: on the same track
the RoFormer-stem run hears fewer notes in the main vocals (bridge 71 against the lane's 168, last
chorus 185 against 402; onset agreement between the two runs F1 0.56 at ±50 ms), and BS-RoFormer
costs 142 s a track against the 23 s of the stage itself. The run sits in Amaranth's eval sidecar
as `vocals@muscriptor-stem` for the owner's ear; the choice (the RoFormer stem for the vocal
stage, or a union of the two stems' runs) waits on it.

**Decided: medium stays on the Demucs stem.** The owner first preferred the RoFormer-stem run,
then asked where the choir goes without it. For Amaranth's first six seconds Demucs puts the whole
mix into its other stem (within 2 dB of the mix; the vocal stem 49–54 dB below), and the map
carries the choir there already: the other lane has 25–36 notes per two seconds from Basic Pitch
on that stem, and MuScriptor on the mix files the passage as acoustic piano (32 notes in the piano
lane). BS-RoFormer's gain is a label, vocals instead of other and piano, for 140 s a track, and
the owner judged it not worth that. The vocal stage keeps the stem as a switch
(`REFRACT_MUSCRIPTOR_VOCALS_STEM`; full uses BS-RoFormer's stem, medium Demucs's), it records
which stem it heard, and the assembler gates against that stem's envelope, which the loudness
stage now records for the RoFormer stem too. No track re-ran for this; the maps are as they were.

**Open.** Rap vocals come out as pitched notes (In Da Club: 858), which is what a pitch
transcription of speech is; a consumer should read the lane's density, not its pitches, there.
Amaranth's hi-hat and cymbals are the places where a second transcriber would still beat
MuScriptor (the shaker is settled: MuScriptor's 8ths are right); a per-section policy switch,
keyed on the checker's agreement, is the next thing to try there. ±70 ms is a tight tolerance at 220 bpm (a 16th is 68 ms). The
alignment uses the DrumSep stems' onset energy, which is the same audio the DrumSep onset source
reads, so that source's timing is never disadvantaged by the alignment; its scores are counted
against the tab's positions like everyone else's.

## 14. Two closing tests: Get Lucky and Sk8er Boi (2026-11-07, night)

The owner called the pipeline done and asked for two more styles as tests, chosen from the
library without listening first: Daft Punk's Get Lucky (disco-funk, 116 bpm, 6:06) and Avril
Lavigne's Sk8er Boi (pop-punk, 146 bpm, 3:24). Both ran the medium profile from scratch: Get
Lucky in 13.3 min (SongFormer on the CPU is most of it on a six-minute song), Sk8er Boi in 6.1.

**What the maps say.** Get Lucky: 706 beats at 116 bpm with no beat cleanup, beat-phase or
bar-phase correction needed; thirteen sections (intro, verse, pre-chorus, chorus, verse,
pre-chorus, chorus, bridge, chorus, inst, bridge, chorus, outro); kick 601 hits (0.85 a beat,
four on the floor), snare 330, hats 1853 (2.6 a beat), toms and cymbals next to nothing (1 and
3 hits, tiered prior); guitar 9474 clean-electric notes (the 16th-note chord strums), bass from
Basic Pitch (1079), vocals 1100 after the fix below and none in the outro, where the vocal stem
sits 60–73 dB under the mix. The bridge at 2:37–3:02 has one kick: the breakdown. Sk8er Boi:
498 beats at 146 bpm, one doubled beat dropped, no phase corrections; eleven sections; kick 424,
snare 293, hats 672 (two a beat in the verses, under one in the choruses, where the crashes
take over and the cymbals lane holds 31 hits for the whole song: the weak spot section 13
names); guitar 2874 distorted notes, bass 866 from MuScriptor, piano absent, vocals 662 with
none in the intro and five in the instrumental. The checker spliced and removed nothing on
either track.

**A decoder glitch in the voice-only run, found and fixed.** Get Lucky's second pre-chorus
(1:56–2:12) carried 1853 vocal notes, 1091 of them at one instant (121.25 s), all zero-length,
pitches 25 to 104. The same burst sat unnoticed in the earlier stem runs: Amaranth has 2005
zero-length notes (1175 at 183.0 s), In Da Club 777 (738 at 15.73 s), the other tracks none or a
handful. The assembler now drops zero-length notes and every note of an onset left with more
than six voice notes (`VOCAL_MAX_POLYPHONY`), before the gate. Vocals lanes after: Get Lucky
2870 → 1100, Amaranth 1049 → 797 (the gate had been catching most of the burst there by the luck
of its level), In Da Club 858 → 41 (section 13's "rap as pitched notes" was the glitch; what is
left is the sung hook), the other seven within eight notes of before.

| track | vocals before → after | zero-length / burst notes dropped |
|---|---|---|
| Get Lucky | 2870 → 1100 | 1634 / 136 |
| Amaranth | 1049 → 797 | 2005 / 111 |
| In Da Club | 858 → 41 | 777 / 40 |
| Someone Like You | 479 → 471 | 0 / 8 |
| One, Becoming Insane, Sk8er Boi | 345 → 343, 1277 → 1274, 666 → 662 | 2–5 / 0 |
| Losing My Religion, Once Upon A Time | unchanged | 0 / 0 |

**The checker on a bass-heavy mix.** On Get Lucky the kick lane and ADTOF on the mix agree at
0.17, the lowest of the ten tracks, and `selection_confidence` reports that number. The low band
of the drums stem settles whose fault it is: the lane's kicks match the low-band transients at
0.74, ADTOF's at 0.24, and ADTOF's hits sit on the off-beat 16ths where the bass plays, not on
the beat. Every kit lane now carries `band_agreement` (the lane against its band's transients),
and the checker records both parties' band agreement, so a low mutual number can be read for what
it is. The lanes were never affected: splices and removals already needed band evidence.

**The owner's ear (same night).** Sk8er Boi: "perfect". Get Lucky: right up to 2:35, where the
lead into the bridge, a falsetto line with little pitch movement, is missing from the lane while
Basic Pitch on the stem has it. The stem run emitted nothing from 2:36 to 2:40 with the vocal
stem within 0.5 dB of the mix; nothing was gated or dropped. The same class of miss as One's
"Darkness" (section 13), a phrase passed over while the stem is loud.

**Fill-in from Basic Pitch, built at the owner's request.** The vocals lane now gets what the kit
lanes have: a splice-in where the lane is dark but the evidence says singing. Per bar: the lane
silent, the vocal stem's median level within 4 dB of the song's own sung level (the median
stem-minus-mix at the lane's notes, −2.5 dB on Someone Like You, −11 dB on Becoming Insane), and
Basic Pitch on the same stem hearing at least three notes of 100 ms or more. Such a bar takes
Basic Pitch's notes, listed under `splices` and `fill_in`. On the ten maps:

| track | bars filled | notes | where |
|---|---|---|---|
| Get Lucky | 8 | 66 | 0:55, 1:04, 1:59–2:02, 2:06–2:12, 2:35–2:39 |
| One | 7 | 55 | 1:49–1:52, 2:20–2:24, 3:08–3:14 |
| Amaranth | 5 | 42 | 1:24, 2:24, 3:11–3:13, 3:15–3:19 |
| In Da Club | 57 | 464 | 0:16–0:19, 0:21–2:48, 2:51–2:53 (the rap) |
| Losing My Religion, Someone Like You | 2 each | 8, 7 | |
| Becoming Insane | 1 | 3 | 6:54 |
| Sk8er Boi, Once Upon A Time | 0 | 0 | |

Two consequences were put to the owner before building: In Da Club's vocals lane is now Basic
Pitch's pitch-tracked speech for the whole rap (the density signal a show wants, with speech as
notes), and gaps shorter than a bar stay as they are, so "Darkness" at 4:55 on One is still
missing. The measured tier is unchanged for the lane; the spliced spans say where the notes are
Basic Pitch's.

**Open.** The cymbals lane where MuScriptor is thin (Sk8er Boi's choruses, Amaranth), Becoming
Insane's 3:05 hats, sub-bar vocal misses, the per-section policy switch and more genres.
