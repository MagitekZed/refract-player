# Refract analysis

Native Windows (no WSL) Python service that runs the music models per song-map layer and writes
one song map per track to `../maps/<slug>.json` (schema 1.0, [docs/SONG-MAP-SCHEMA.md](../docs/SONG-MAP-SCHEMA.md)),
with a sidecar `../maps/<slug>.eval.json` for the viewer. Results are cached by the source file's
content hash, separation independently of everything after it. Measurement only; nothing here
knows about the show. Grew out of the Phase 0 pilot (`pilot/` in the history;
[docs/PILOT-REPORT.md](../docs/PILOT-REPORT.md)).

## Setup (once, from a clean clone)

Prerequisites: [uv](https://docs.astral.sh/uv/) (`winget install astral-sh.uv`),
`ffmpeg` on PATH, an NVIDIA driver (CUDA 12.8 wheels; the driver on the owner's machine reports
CUDA 13.4). Python 3.11 is downloaded by uv itself.

```powershell
cd analysis
uv sync                                     # creates .venv, installs torch cu128 + every model package
copy tracks.example.json tracks.local.json  # then edit: a work_dir outside the repo, and the eval tracks' audio paths
```

(`REFRACT_WORK_DIR` instead of the file is enough for `refract analyze`.) Two optional keys in
`tracks.local.json` put the heavy files on a faster disk than the repo's and the work dir's:
`"models_dir"` (audio-separator's checkpoints; `REFRACT_MODELS_DIR` works too) and `"venv"` (the
folder of the Python environment: build it with `UV_PROJECT_ENVIRONMENT=<that folder> uv sync --frozen`,
4.9 GB; the player starts the analysis with that variable set, and a `uv run` by hand needs it set
too or it uses `analysis/.venv`). On the owner's machine the repo and the work dir are on a pool of
USB hard disks: from there, the first stage of a run spent 46 s importing packages and loading
checkpoints before it touched the card, and a damaged read of a checkpoint made the library
download it again; both are on an SSD since 2026-11-14. Model weights download
on first use to caches outside git: `%USERPROFILE%\.cache\huggingface` (SongFormer, MuQ,
MuScriptor), `%USERPROFILE%\.cache\torch\hub` (Beat This!), `<work_dir>\models` (audio-separator
checkpoints). MuScriptor's weights are gated: accept the CC BY-NC licence once on
https://huggingface.co/MuScriptor/muscriptor-medium with the HF account that `uvx hf auth login`
stored on this machine.

## Run

```powershell
uv run refract analyze "D:\music\song.mp3"            # medium profile: run what is not cached, write maps/song.json
uv run refract analyze song.mp3 --slug song --title "Band - Song" --profile lean --dry-run   # show the plan only
uv run refract run all                                 # the named eval tracks (tracks.local.json)
uv run refract run one --force notes_muscriptor_medium # re-run one stage, keep the rest
uv run refract assemble all                            # rebuild maps from the cached stage records (no models; each map keeps its profile)
uv run refract status                                  # what ran, on which device, how long
uv run refract cache list                              # every entry: slug, hash, stages ok
uv run refract cache forget one --stages beats         # drop a record so the next run re-makes it
uv run refract worker                                  # long-lived: JSON lines on stdin/stdout, models stay loaded, two stages at a time
uv run refract analyze song.mp3 --parallel             # two stages at a time (the card's lane, the CPU's lane); with --in-process too
uv run refract analyze song.mp3 --events --stop-file p # for a program (the player's import queue): one `@event {json}` line per step
                                                       # (the track and its plan, each stage, the map written); the run stops before
                                                       # its next stage once the file p exists (what ran stays cached, no map is written)
```

Profiles: `medium` (the plan since 2026-11-07: 4-stem separation, Beat This!, SongFormer, ADTOF on
the mix as a checker, MuScriptor medium on the mix for the kit and the pitched lanes and again on
the Demucs vocal stem for the vocals, Basic Pitch as the fallback, loudness, harmony, MuQ; about
two minutes per minute of music on the free GPU: Sk8er Boi 3:24 in 6.1 min, Get Lucky 6:06 in
13.3 min, of which MuScriptor medium is a third (it is autoregressive and scales with how many
notes it hears), SongFormer on the CPU a quarter, and reloading each model in its own subprocess
about a minute), `full` (every separation and source, MuScriptor
large on the mix and medium on the BS-RoFormer vocal stem, consensus selection; for comparisons),
`lean` and `dev` (the same shape as medium with MuScriptor small, dev without SongFormer and MuQ).
BS-RoFormer's vocal stem is a switch (`REFRACT_MUSCRIPTOR_VOCALS_STEM`), not part of medium: it
would turn a choir Demucs routes to its 'other' stem into vocals (Amaranth's intro), but those
notes are in the other and piano lanes already and the stem costs about 140 s a track. Heads-up before running: separation and MuScriptor take
the whole GPU for minutes, and SongFormer's CPU fallback (it does not fit the 12 GB card) holds
about 10 GB of RAM.

By default each stage runs in its own subprocess (one crash never takes the run down), retries on
CPU if CUDA fails, and logs to `<work_dir>/<entry>/logs/`. `--in-process` and the worker run the
stages in one process so every model loads once.

**Two stages at a time** (`--parallel`, and the worker unless asked otherwise; `lanes.py`). The
stages are a chain only on paper: a stage needs the stages `DEPENDS` names and nothing else. The
ones that use the card run on one lane and the ones that run on the CPU on the other (SongFormer
among them, on a card that cannot hold it), each lane one stage at a time in the profile's order,
a stage starting only when its inputs have finished. Measured on the owner's machine, 2026-11-14,
on four-minute tracks with nothing else on the card:

| | seconds | of the song's length |
|---|---|---|
| a process per stage, one after another, everything on the USB disks (In This World, 243 s) | 452 | 1.86 |
| the worker, two lanes, packages and checkpoints on an SSD, nothing loaded (Another Woman, 236 s) | 149 | 0.63 |
| the same worker's next track, its models loaded (At Least We Tried, 249 s) | 118 | 0.47 |
| the worker giving back between tracks (below), nothing loaded (3 Libra's, 216 s) | 150 | 0.70 |
| its next track (Like a Stone, 290 s) | 138 | 0.48 |

In the first row about 180 s were Python starting eleven times and the models loading again, and
the card was idle for 62% of the run; in the last it is busy 91% of the time, and MuScriptor
(66 s) and the separation (38 s) are most of what is left. The records are the same either way:
every stage that reads only the mix gave the same data as the chain did, and from the same stems
so did the stages that read the stems, and the map (the separation itself is not repeatable: two
runs of it, the old way too, give different stems, and what reads them differs with them). The
price was RAM, and part of it is paid back. Measured per process over a queue of two: when a track
ended, the CPU lane's process still held 6.7 GiB (what SongFormer leaves, which dropping the model
does not return) and the worker 4.2 GiB more for the two MuQ models, so the second track began
with 5 GiB available where the first had 17, and took it to nothing (8 GB to the page file). Since
then the CPU lane's process is ended after SongFormer and a new one started (the stage's module
says so with `RETIRE_PROCESS`), and the MuQ models are not kept (`keep=False`; loading them again
is ten seconds a track): the second track of a queue begins with 16.8 GiB available, and the
worker's peak on the card is 5.4 GiB where it was 7.8. What is left is SongFormer's own need, which
grows steeply with the song's length: 9.4 GiB of working set for a 3:36 track, 16.9 GiB for a 4:50
one, which by itself took the 31 GB machine's available RAM to nothing for part of that track
(3.5 GB to the page file). That is the model's pass over the whole track, and the next section is
about it.

**A song over four minutes is read in pieces** (`stages/structure.py`; the owner's rule,
2026-11-14). SongFormer takes its long-context features over a whole window in one pass, its own
window is seven minutes, and the memory of that pass grows with the square of the window: 9.4 GiB
for a 3:36 song, 16.9 for 4:50, 18.7 for 5:13. The window is the model's own setting
(`config.win_size`, and `hop_size` with it), so this sets a number and changes no code of the
model's. A song of four minutes or less is read whole, as before. A longer one is read in windows of
four minutes, three and a half or three, whichever leaves the most even pieces (the last piece the
largest share of a full one; of two as even, the longer): 5:13 is 3:00 and 2:13, 6:41 is 3:30 and
3:11, 7:27 is 4:00 and 3:27, 8:40 is 3:00, 3:00 and 2:40. Measured against the whole-song reading:

| song | read as | boundaries within 0.5 s | same label, of the song's time | the show |
|---|---|---|---|---|
| At Least We Tried, 4:09 | 3:00, 1:09 | 18 of 18 | 78% | the same |
| Like a Stone, 4:50 | 3:00, 1:50 | 15 of 15 | 73% | the same |
| Hells Bells, 5:13 | 3:00, 2:13 | 15 of 15 | 89% | 3 bars of 134 differ |
| a trance track, 5:38 | 3:00, 2:38 | 22 of 22 | 83% | the same |

The boundaries hold; some labels change, because a piece cannot hear that a section repeats one in
another piece; the planner reads verse and chorus for itself and takes the label as one vote, so
little of it reaches the show. Even pieces matter more than long ones (Hells Bells as 4:00 and 1:13
kept 74% of its labels), and two-minute pieces lose more (56% to 61%), which is why the windows are
these three. With the rule, Rooster (6:41) was read in 113 s at a peak of 9.7 GiB, with 4.4 GiB of
the machine's RAM still available; one pass over it would have wanted about 30 GiB. The structure
stage of the two five-minute songs went from 124 s and 137 s to 73 s and 78 s.

The switch back: `"structure_whole": true` in `tracks.local.json`, or `REFRACT_STRUCTURE_WHOLE=1`
in the environment (which wins), reads every song in one pass; checked on a 4:09 song, whose record,
map and show came out as the library has them. A record read in pieces says so (`window_s`,
`windows`). Songs analysed before this keep the reading they have (the stage's version is not
bumped: a whole-song reading is still a valid one); `--force structure` reads a song again.

**What an import's time goes with: the notes written, and what else is on the card.** MuScriptor
writes its notes one after another, so its stage takes as long as the song has notes, not as long
as the song is: on a free card 18 to 22 seconds per thousand notes, across nine songs. A song has
about 1,050 notes for each of its minutes at the middle of the library (26 songs) and between 570
and 3,100 at its ends: Dancing Queen (3:46) holds 11,756 and its notes stage alone would take
about the song's length on a free card. The separation goes with the song's length. Both slow down
when the show is being drawn on the same card (measured through the player, 2026-11-14, the show
at 2560 x 1440):

| the card | notes, seconds per thousand | separation, seconds per minute of music |
|---|---|---|
| free (nine songs) | 17.9 to 22.0 | 8.6 to 11.0 |
| a show drawn at 60 frames a second (three songs) | 39.2 to 41.9 | 18.0 to 20.7 |
| a show drawn at 33 a second, the player's pace while it imports (two songs; 30 in the app's pane, a 60 Hz one) | 26.6 and 27.5 | 13.1 and 13.7 |
| the owner's three imports of 2026-11-15, the show playing at 33 a second (218 s of the notes stage) | 28.7 | 11.8 and 11.9 |
| the same three, the show paused and at rest (90 s of the notes stage) | 20.4 | |

The last two rows are one queue, watched as the owner stopped, played and paused the show through
it: a stage's log is written a line at a time since then (`cli.py`, `StageRouter`), so how far the
notes stage has come can be read from outside, a line for each five seconds of the song, and its
time shared among what the show was doing. A paused show costs the analysis nothing. The three:
Canta Per Me (192 s) in 224 s, 1.16 times its length, the first of the queue and a song of voices
(4,652 notes in the pass over the vocal stem on top of 4,466 in the mix: that second pass took
67 s); Spirit in the Sky (238 s) in 180 s, 0.76, the show playing for 112 s of it; Clubbed to
Death (450 s) in 219 s, 0.49, the show playing throughout (it holds 510 notes a minute). The queue
together: 880 s of music in 624 s.

Whole imports beside a show at that pace: Call Me (212 s, 5,881 notes) in 253 s, 1.20 times its
length; Yellow (269 s, 7,208 notes) in 287 s, 1.07. Both hold half as many notes again as the
middle song. Worked from the rates and not measured: a four-minute song of 4,200 notes would take
about 150 s on a free card (measured: 118 to 163 s), about 205 s beside a show at 33 a second and
about 310 s beside one at 60 (measured at 60: 1.20 and 1.26 times the song). So the owner's goal,
an import in the song's length, holds on a free card for all but the densest songs, and beside a
playing show at 33 a second for songs of ordinary density and not for dense ones. What is left to
take is the notes stage itself, and every cut known there costs quality (batches, the smaller
model).

## The cache

```
<work_dir>/<entry>/track.json           slug, title, source path, source SHA-256
<work_dir>/<entry>/mix.wav              the decoded mix: the one clock every layer and the viewer share
<work_dir>/<entry>/stems/<group>/*.wav  separation outputs
<work_dir>/<entry>/stages/<stage>.json  one record per stage: status, model, device, runtime, inputs, data
<work_dir>/<entry>/logs/<stage>.log
<work_dir>/models/                      audio-separator checkpoints (or the folder `models_dir` names)
```

The key is the source file's SHA-256: the same bytes under any name or path reuse the entry, a
different master is a different entry. Entry directories are named after the slug so the work dir
stays browsable; lookup never relies on the name. Each stage record is valid for a (source hash,
model identity, stage code version, inputs) tuple: swapping a later model re-runs that stage and
whatever reads its output, never the separation; `--dry-run` shows the plan. Pilot-era entries are
adopted in place (`refract cache adopt`, also automatic).

**A song's stems go once its map is written** (2026-12-24; the owner: *"once we've imported a song, should we clean it
up"*, and *"yes, build the cleanup"*). They are four files as large as the mix, four fifths of an entry (about 180 MB of
220 for four minutes), and only the stages read them. So `refract analyze` and the player's import take them away when
every stage has run and the map is there (`cache.tidy`); a run that failed or was paused keeps them, and so do the eval
tracks (`refract run`). `"keep_stems": true` in `tracks.local.json`, or `--keep-stems`, leaves them. The records stand
without them: a song added again is assembled from its records and nothing runs. A stage made again that reads them
(`--force harmony`, a stage's code or model changed) has them made again first: the plan says so (`its files were
cleared, and are read again`), the separation keeps the stamp it had, so that nothing else is made again for it, and they
go once more at the end. `refract cache tidy <slug|all>` does the same for songs analysed before this.

## The worker

`refract worker` reads one JSON request per line on stdin and answers with JSON lines on stdout.
Requests: `analyze` (file, slug, title, profile, stages, force, out, `stop_file`, `lanes`), `run`
(a named track), `assemble`, `status`, `models`, `release`, `ping`, `quit`, `stage` (one stage in
this process); each reply echoes the request's `id`, stage events arrive as they happen, and the
`result` is what the CLI prints. Details in `refract_analysis/worker.py`. The player's import
queue keeps one from track to track (`rig/server/importer.ts`); a hard crash inside a model ends
the worker, the queue starts it again once, and the cache makes the restart cheap.

It runs two stages at a time: the card's stages in its own process, where their models stay
loaded, and the CPU's stages in a second worker it starts with the card hidden from it
(`lanes.LaneHost`), which lives as long as it does, but for SongFormer: that process is ended
when the stage is over and the next CPU stage starts another. A crash in that process (not the
stage's own error) runs the stage once more in a new one, and fails it only where that one dies
too, its exit code as Windows names a crash (Stiff Kittens' SongFormer, 2026-11-17: an access
violation, `0xC0000005`, once in 56 runs). What a stage no longer holds is
collected when the stage ends (`models.free`). What a stage's packages print goes to the
stage's log file, as it does when the stage is its own process (`cli.StageRouter` routes by the
thread that prints); the stage's own `[stage] ...` lines and errors go to stderr as well. Once
the file `stop_file` names exists no further stage starts (the stages in hand finish, what ran is
cached, no map is written).

A stage that says how far it has come is passed on as it goes (`progress.py`): between a stage's
`start` and its end the worker sends `{"event": "progress", "stage": ..., "done": 12, "of": 46}`,
the five-second pieces of the song MuScriptor has finished, of how many, read from the lines the
package prints (how many pieces the song is, a line as it begins each, and its total at the end).
It is the two notes stages that say so, and they are the ones whose time cannot be told from the
song's length; the player's queue paces its bar and its wait by it. Only a stage run in the
worker's own process is listened to, and a line the package no longer prints is a stage that says
nothing: the queue then paces it by its clock, as it paces the rest.

The registry keeps a VRAM budget (`models.BUDGET_FREE_GIB`, 4 GiB): before a load, and after
every in-process stage, it releases every cached model if the card has less than that free, and a
stage that cannot fit (SongFormer, ~14 GiB) goes straight to the CPU. Without this the first
two-track worker run held six models, ran out of memory in SongFormer, and every CUDA stage after
that failed inside the poisoned context (report section 11); a CUDA context does not recover in
the same process, so the one-process-per-stage mode of `refract run` stays the safe default.

## Layers → stages → models

| Layer | Stage | Model |
|---|---|---|
| mix | `prepare` | ffmpeg decode to 44.1 kHz 16-bit WAV |
| separation | `separate4`, `separate6`, `separate_vocals` | htdemucs_ft (4 stems), htdemucs_6s (guitar, piano), BS-RoFormer Viperx 1297 (vocals) via `audio-separator` |
| kit pieces | `drumsep`, `drums_adtof`, `drums_onsets` | MDX23C DrumSep (6 piece stems) → librosa onsets; ADTOF Frame_RNN (PyTorch port) on the drums stem and on the mix |
| grid | `beats` | Beat This! `final0` (beats, downbeats, frame logits → per-beat confidence) |
| structure | `structure` | SongFormer (HF remote code; MuQ + MusicFM inside) |
| notes | `notes_muscriptor[_medium|_small]`, `notes_muscriptor_vocals`, `notes_basicpitch` | MuScriptor (mix, multi-instrument); MuScriptor again on the vocal stem (Demucs's under medium, lean and dev; BS-RoFormer's under full, or wherever `REFRACT_MUSCRIPTOR_VOCALS_STEM=bsroformer` and the stem exists), voice only, guidance 2 (it hears sung notes on the mix but files them under guitar, piano or strings); Basic Pitch (ONNX) per stem as the fallback. The assembler drops the voice run's zero-length bursts (hundreds of notes at one instant, a decoder glitch; report section 14) before gating, and fills bars the run left dark at the song's own sung level with Basic Pitch's notes from the same stem, listed as splices |
| loudness | `loudness` | pyloudnorm BS.1770-4 integrated + momentary at 10 Hz; per-stem RMS envelopes (the BS-RoFormer vocal stem's too when it exists, so a loudness record made before that stem is re-made once on the next run: the vocals gate reads the envelope of the stem the vocal run heard); the drums stem's onset transients, whole and split into low / mid / high bands, with the band onset-strength envelopes saved as `loudness_drum_bands.npy`: the timing reference for MuScriptor's lag and the kit lock, the checker's third vote per piece, and the per-hit strength of every kit lane; and since stage version 4 (2026-11-09) the mix's 20-60 Hz band: its onsets with how long each rings and its envelope, the map's `sub` lane (schema 1.1, docs/SONG-MAP-SCHEMA.md) |
| harmony | `harmony` | baseline: chroma key profiles + per-beat triad templates (a prior) |
| character | `character` | MuQ-MuLan zero-shot tags (song and per section), MuQ per-bar embeddings → novelty, section identity; since stage version 2 (2026-11-10) the genre group has "hip-hop, rap" and "funk, disco" (In Da Club and Get Lucky top on them, 0.62 and 0.49) |
| voice | `voice` | the singer's voice, a woman's or a man's (2026-11-16, for the band's singer's hair): the Demucs vocal stem's MFCCs (20, at 24 kHz) over the voiced frames of the six 10 s windows where the gated vocal notes sing the most, means and spreads, scored by a logistic regression trained on the owner's library (`scripts/train_voice.py`, weights in `refract_analysis/voice_model.json`); 43 of 45 right left out. MuQ-MuLan zero-shot (27-32), a probe on its embeddings (29-32) and the sung pitch alone (31) were tried first. CPU, about a second a track; schema 1.2's `voice` |

**The kit back late from a rest** (`songmap.py` `_late_returns`, 2026-11-18). The owner, of Move Along's bars 77-78:
"the camera cuts to a close up on the drummer, and there is a drum fill as the music kicks up, but he didn't move". The
kit lanes' source (MuScriptor, by policy) has no hit for 19.9 s there and comes back at 170.2 s, 1.9 s after the kit
does; the checker (ADTOF on the mix) has the fill, nine hits, and the drums stem's own bands have a transient under
every one. The checker's window rule never reaches it (four bars, eight of its hits against one of the lane's). So:
where no kit lane and no standing hit of the checker falls for 2 s and more, and the checker's hits then run, no two
more than 0.75 s apart, up to within 0.75 s of the lanes' own next hit, three of them and more, the run goes into the
kick, snare and hi-hat lanes. A checker hit stands where the stem has a transient of its piece's band within 50 ms
and sits within 8 dB of the level the kit's own hits sit at (lanes whose own hits sit under -35 dB of the stem are no
yardstick, and take nothing). Listed under `provenance.kit_returns` and each lane's `splices`. Three of the library's
70 maps have one and were re-assembled (`scripts/reassemble.py`): Move Along's fill, and the first drum entries of The
Black Mages' Battle Theme (three snare strokes) and J-E-N-O-V-A (four on the snare and a kick, from which the planner
reads its opening build two bars sooner; no other reading moved).
Only the return. The same witnesses over every hole of the kit (a second and more dark, the stem playing) fill 73
holes in 25 songs, most of them five-second pieces the transcriber gave back empty in the middle of a groove, and they
move the planner's sections in eight songs (Becoming Insane's bar before its first drop among them). Those holes stay
the planner's read-time carry's (`planner/src/kit-carry.ts`) until the owner has judged the eight.
Tests: `tests/test_kit_returns.py` (`python -m unittest discover -s tests`).

**Reads are verified** (2026-11-11): on the owner's machine a read from the O: drive that misses the OS cache came
back damaged about one time in two (six of eleven decoded mixes hashed wrong on their first read and right after; two
source files hashed wrong once, each opening a stray cache entry; two runs of the tag stage disagreed on ten tracks
of twelve, section similarities up to 0.5 apart). Every file the package reads now goes through
`refract_analysis/reads.py`, which reads it until two reads in a row agree (six tries, then `ReadsDisagree`, which
stops the run rather than passing for a missing record and re-running a stage):

- the source's hash, which finds the cache entry (`sha256_file`);
- WAVs through soundfile, decoded from the verified bytes (`audio.load_mono`, `load_stereo`, `duration_s`: the mix
  and every stem the stages load themselves);
- stage records, cache markers, `tracks.local.json`, a map's profile and the owner's verdicts (`read_json`);
- the `.npy` side files the assembler reads (`load_npy`: Beat This!'s logits, the drum band envelopes);
- what other code opens by its path (ffmpeg's decode in `prepare`; audio-separator, ADTOF, Basic Pitch and
  MuScriptor on the mix or a stem; ADTOF's weights and Basic Pitch's ONNX model, which sit in the venv): a copy made
  from a verified read, in a fresh folder on the system's temp drive under the same name (`verified_copy`), so the
  library reads the bytes a good read gives.

Two runs in separate processes are byte-identical; `refract assemble all` reproduces the twelve maps byte for byte
apart from `generated_at`, and ffmpeg's decode from the copy reproduces every cached mix. Not covered: model files a
library finds by itself (audio-separator's checkpoints in the work dir's `models/`, on O:; the Hugging Face and torch
hub caches, on C:) and the Python packages in the venv.

`refract_analysis/selection.py` chooses each kit piece's source from the sources themselves: a
hits-per-beat ceiling per piece throws out bleed and over-triggering, the rest are ranked by how
much the other sources agree with them (F1 at ±50 ms), a piece nobody agrees on falls back to the
order the references support and is tiered `prior`, a piece with no plausible hits is absent;
`scripts/selector_check.py` scores those picks against the tab comparisons and the owner's calls
with verdicts switched off (`REFRACT_NO_VERDICTS=1`). The owner's verdicts override it.
`refract_analysis/grid.py`, `trajectory.py`, `moments.py` derive bars (with the grid's self-checks:
doubled beats dropped, the beat phase checked against the snare's backbeat, the bar phase
re-decoded by a kick / crash / chord-change / section-start vote; report section 10), the per-bar
trajectory and the moments from the stage outputs; `songmap.py` assembles the map and the eval sidecar;
`verdicts.py` reads `maps/<slug>.verdicts.json` (the viewer's ✓/✗ per lane per section, with the
source the owner judged) and applies the owner's source choices.

## Scripts

`uv run python scripts/references.py` checks the three pilot maps against the owner-timed
references (One's kick step, Becoming Insane's kick-quarter/bass-16th bars, Losing My Religion's
kit vs mandolin rates); `scripts/inspect_map.py <slug> [t0 t1]` prints a map's layers, sections,
lanes, moments and a trajectory window; `scripts/compare_notes.py` compares MuScriptor and Basic
Pitch per track; `scripts/smoke.py` imports every model package and reports CUDA.

`scripts/train_voice.py [--c 0.1] [--dry-run]` trains the voice stage's model on the library: who sings each song from
`<work_dir>/reference/voice-labels.json` (outside the repo, with the rest of the owner's library), the features from
each song's vocal stem and vocal notes; it prints each song's leave-one-out score and writes `voice_model.json` (a
retrained model re-runs the stage: its weights' hash is in the stage's MODEL). `scripts/voice_backfill.py
[--dry-run] [slug ...]` runs the voice stage on maps made before it and adds their `voice` in place (schema 1.2,
with the assembler's own writer; every other layer as it was).

`scripts/reassemble.py all` re-assembles every map from its cached stage records in memory (no model runs, under a
second a map) and says which maps a rebuild changes and in what; `scripts/reassemble.py <slug> ... --write` writes the
named ones with the builder's own writer, the eval sidecar too. The check for a change to `songmap.py`; not while the
player imports.

`scripts/compare_tab.py <slug> <tab.txt> [--json out]` scores every kit source in the stage
records, and the lane as assembled, against an ASCII drum tab (Ultimate Guitar style, kept outside
the repo under `<work_dir>/<entry>/reference/`), per map section at ±70 ms, and audits the beat
grid against the tab's bars; the tab is aligned to the DrumSep stems' onset envelopes, never to the
map's beat phases. About 90 s per track; the envelopes are cached next to the tab.
[docs/PILOT-REPORT.md](../docs/PILOT-REPORT.md) section 10 has One's results.
