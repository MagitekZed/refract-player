# Refract: how it was built

The work's own diary, kept as it went. To run Refract, see the [README](../README.md).

A laser light show, composed from the music.

Refract takes a song, transcribes it into a **song map** (parts, events,
structure, harmony, a per-bar trajectory, character), and composes a lighting
show for a virtual rig on top of that map. The show is deterministic per song
and obeys a fixed set of taste rules.

It is the from-scratch successor to Prism, an earlier player.
Prism measured the mix as curves and inferred musical meaning with tuned
heuristics; it hit the ceiling of that approach. Refract transcribes first and
derives every meaning from the score. "Is this section busy" becomes "count the
kick events per bar", not a calibrated threshold.

## What carries over from Prism

Exactly two things are fixed:

1. **The taste rules** — [docs/TASTE.md](TASTE.md). They are the spec.
2. **The four-stage shape** — offline analysis, cached per track → a
   deterministic plan, a pure function of (song, seed) → scheduled playback on
   the song's own clock → render.

Everything else — the rig, the renderer, the engine, the analysis stack, the
choreography grammar, the eval material — is open to improvement or complete
replacement. [docs/LESSONS-FROM-V1.md](LESSONS-FROM-V1.md) records why
Prism hit its wall so the same walls are not rebuilt.

## The order of work

**The music model comes first.** Once a song can be mapped accurately,
everything is built on top of that. The show question (and with it the engine
question) opens only after the map is trusted.

- **Phase 0 — the song-map pilot.** Run the candidate models on three tracks
  that break things in different ways, load the output into a rough timeline
  viewer, judge by ear, swap models per layer. The viewer is the first thing
  built: it replaces Prism's text truth sheets as the eval instrument.
- **Phase 1 — the song map as a data product.** A versioned schema every
  later consumer reads, produced by a native, packaged analysis service with
  GPU, cached by content hash, staged so separation is cached independently.
- **Phase 2 — the show.** The lighting score as a mapping from the song map.
  Engine chosen to fit what that mapping needs.
- **Phase 3 — the player.** A robust music player with the rig as its visualizer:
  a library, playlists, many files added at a time, progress tracking while analysis
  and planning run in the background. One app with the viewer's lanes. After the
  planner plays on the house rig.

## Status

**2026-11-05** — named, repo created, music model chosen as the first front.

**2026-11-06** — Phase 0 done: the song-map pilot ran every candidate model on six
tracks, the viewer replaced the truth sheets, and the owner checked every layer by
ear ([docs/PILOT-REPORT.md](PILOT-REPORT.md)). The map is trusted enough to
build on. Plan for Phases 1 and 2, including the engine decision, in
[docs/PLAN.md](PLAN.md).

**2026-11-06, later** — Engine gate passed. A Three.js/WebGPU spike renders all 49 heads as
beam volumes through froxel haze at 1440p well inside the frame budget, and the owner chose
the froxel look over the cone-mesh fallback once the depth-slice beading was fixed. The
renderer is TypeScript on WebGPU; Godot is not needed. The spike lives in `rig/`.

**2026-11-06, later** — Phase 1 built: the song map is a versioned data product
([docs/SONG-MAP-SCHEMA.md](SONG-MAP-SCHEMA.md), `maps/<slug>.json` plus an eval sidecar),
produced by the packaged `analysis/` service (`refract analyze <file>`, content-hash cache,
long-lived worker), and the viewer captures the owner's ✓/✗ per lane per section into
`maps/<slug>.verdicts.json`, which the assembler reads. Report section 9.

**2026-11-07** — Both merged into main. Phase 1 grew past its brief in the owner's hands: ten
eval tracks (In Da Club, Once Upon A Time, Get Lucky and Sk8er Boi joined the six), the
`medium` profile rebuilt around MuScriptor (on the mix and on the Demucs vocal stem; ADTOF on
the mix as a checker, Basic Pitch as the fallback; DrumSep, the onset detector, the 6-stem pass
and BS-RoFormer no longer run), a kit-source selector by plausibility and consensus, grid
self-checks from the map's own data, and the owner's by-ear pass over every map (report
sections 9–14). The rig's hand-written cue sheet stays keyed to the pilot grid it was written
for; the Phase 2 planner emits cue sheets from the schema 1.0 maps directly.

**2026-11-07, later** — Planner v0 and the rig's laser and haze upgrades merged. `planner/`
turns a schema 1.0 map and a seed into a cue sheet (pulse and structure layers, the taste rules
as gates, 17 tests), and the viewer draws `maps/<slug>.cues.json` as lanes above the map for One
and Losing My Religion. The rig's lasers now scatter into the froxel haze, the haze has drifting
structure, laser mounts sit anywhere in the room with per-beam colour, and a crowd camera looks
up through the lattice, at 7.2 ms of GPU per frame at the finest grid. The rig does not play
planner output yet, and its layout is still code; next is a scene file the rig loads and the
planner's lane names bind to.

**2026-11-07, night** — The rig's layout is a scene file (`rig/scenes/`, clusters with jobs as the
unit, a loader with validation, `default.json` equal to the old literal rig by golden test and
pixel-identical captures, a `club.json` proving arbitrary placement, the planner's names bound at
load), and the froxel pass culls cone lights per screen tile: 3.4 ms of GPU at the finest grid for
today's 57 lights (was 7.2) and 3.9 ms for the house rig's 96, output byte-identical. The house
rig itself is designed in [docs/RIG-DESIGN.md](RIG-DESIGN.md) and is the next layout.

**2026-11-07, late** — The house rig is on main: `rig/scenes/house.json`
([rig/scenes/README.md](../rig/scenes/README.md)) lays out [docs/RIG-DESIGN.md](RIG-DESIGN.md) as
96 heads in twelve clusters plus 25 laser projectors in six mounts, with the new `beam` class, the
crowd (a mass in silhouette then; about 3800 low-poly figures since 2026-11-11), scenic covers and six cameras; `?scene=house` plays its show and
`&sheet=showcase-house` its tour. Everything lit costs 5.5 ms of GPU at the finest grid (11.6 ms with
the cull off, 3.0 ms at the 320 grid) against the design's 11 ms, and the default scene's captures
stayed byte-identical through the engine changes. Next is the last rig step of the design's order of
work: the rig plays planner output through the scene binding, which needs a map from the planner's
seven roles to the house's position-named clusters and the planner asking for jobs instead of poses.
The owner also fixed the product's shape: a robust music player (library, playlists, batch import
with per-track progress of analysis and planning) with the rig as its visualizer, not a
play-this-file tool ([docs/PLAN.md](PLAN.md), Phase 3).

**2026-11-07, night** — The rig plays the planner's show (step 4 of the design's order of work, merged
the same night): `?scene=house&track=one` plays `maps/one.cues.json` for the whole song on the beat
grid of `maps/one.json`, in sync with the mix, every cue from the planner. The scene file gained a `roles`
block mapping the planner's six fixture roles to clusters ([rig/scenes/README.md](../rig/scenes/README.md);
the house puts the frame on the portal and two house trusses, the money shot on the upstage trusses,
the lasers on three of its six mounts), the planner asks for jobs and spreads instead of poses and names
camera presets instead of positions, and the rig runs the planner's `accent`, `texture`, `preset` and
creep. The hand-written sheets open by `?sheet=` on the pilot grid they were keyed to. The planner's
busiest frame on the house costs about 4 ms of GPU at the finest grid (66 cone lights, 174 laser beams;
captures and the bench row in `rig/spike/`). The beam class waits for a planner role until the owner has
judged its look ([planner/README.md](../planner/README.md), "The beam class").

**2026-11-08** — Paused to define the target. The owner's verdict on everything so far: it demonstrates
the rig and the actions, it does not look like a polished show. [docs/SHOW-LANGUAGE.md](SHOW-LANGUAGE.md)
is the draft definition of a crafted show (five tests, the professional vocabulary of positions, movement
shapes, intensity, colour and laser effects with where the rig stands on each, the grammar from song to
beat, the feel mapping by energy class, the controls the rig must add, what the planner must add, and an
order of work gated by hand-written target shows). Decided the same day (its section 9): hand-written shows
first on Someone Like You, Sk8er Boi and Becoming Insane; all the laser gaps; strobes and blinders as
fixtures; the LED wall as a display (text, EQ, waveform, geometric) and a light. Reference choreography:
hand-lit Beat Saber maps for Sk8er Boi and Becoming Insane imported onto our clocks
(`analysis/scripts/import_beatsaber.py`, `maps/<slug>.ref-lights.json`) and drawn in the viewer as lanes.

**2026-11-08, later** — The rig speaks the show language's vocabulary (section 6 of
[docs/SHOW-LANGUAGE.md](SHOW-LANGUAGE.md), all eight items, on a branch for review): per-beam laser control
(an intensity mask with chases and fills, rings, a roll with a spin rate, a ripple for the liquid sky, colours
running along the fan), a shape engine for heads (sine, saw, triangle, circle, can-can, a seeded ballyhoo; shapes
ride on the base aim and the slew gate warns without clipping), `strobe` and `chase` actions, the `blinder` and
`focus` jobs with three focus points over the crowd, colour chases and a rainbow, `strobe` and `blinder` fixture
classes placed on the house (14 cells, 8 units), the LED wall as a display (title, EQ, waveform, geometric, kick,
mask at 16 pixels per metre) and a light into the haze, and looks, programmes and sections in the cue sheet that
the rig expands into flat cues with a growth factor. The proof is `rig/cues/showcase-language-house.json`
(`?scene=house&sheet=showcase-language-house&track=amaranth`), Amaranth's chorus written as four looks and six
sections with every control at least once; benched with everything lit at **7.05 ms of GPU** at the finest grid
(118 cone lights, 280 beams, the wall's light) against the 11 ms budget; the older sheets play unchanged and the
default scene's captures stayed byte-identical. Next: the hand-written target shows on Someone Like You, Sk8er Boi
and Becoming Insane ([rig/README.md](../rig/README.md), "The show language").

**2026-11-08, night** — The first hand-written target show, on a branch for the owner's eye: Sk8er Boi whole on the
house (`rig/cues/target-sk8er-boi-house.json`, `?scene=house&sheet=target-sk8er-boi-house&track=sk8er-boi`), written
the way a lighting designer programs a song: a song map by ear from the kit lanes and moments, one look per section
type (nine in all, with the break, the hold and the riser as punctuation), the three choruses one look at growth 0, 1
and 2 and the verses at 0, 0.75 and 1.5, programmes per phrase from the vocabulary at the fast class's speeds, every
fill a brightness run across the frame, the hole and the riser before the drop, the strobe bar and the blinders spent
on the drop's downbeat and nowhere else, the title card in a marker scrawl at the start and the end (the owner's pick of
five faces rendered at the LED resolution; a face per song's vibe is tabled in `rig/README.md` for the rest), a shot list with
the aerial and crowd cameras spent once each. Binds with no warnings, benched at the drop under the 11 ms budget,
captured per section. The Beat Saber lanes, compared with afterwards, put their one quiet bar, their stops and their
densest fill bars where the sheet does. Two small rig additions came out of writing it (programmes fired n bars into
a section, growth in octaves so grown speeds stay on the beat) and one finding for the analysis side (the identity
letters lump verses and choruses). Next: the owner's judgement against the five tests, then Someone Like You and
Becoming Insane ([rig/README.md](../rig/README.md), "The target shows"). The owner's first watch the same night:
coherent, every section with its identity, but repetitive inside the long sections and the laser fans wiggling;
rewritten at once with the phrase as the unit of change (positions, programmes and laser formations turn over every
four bars, the hook's call and response as a colour trade, a convergence over the pit on every chorus's fill bar) and
the fan pulse taken off the lasers, which it had been swinging on the beat. Second watch: "much better", with an
ask for hits on the kit, so the drums-alone bars flash the strobe cells on every beat, every fill flashes the lit
laser fans, and the blinders are spent twice; the aerial camera was dropped from the guitar break (unreadable over a
dark floor). Third watch: "pretty solid", wanting the music used more; single-beam sequences now play the voice's
gaps in the verses and the intro riff's sixteenth figure; then asymmetry was allowed as a sequence (TASTE.md amended;
the rig's left-right, right-left and sides chase orders), the lead guitar's answers from the `other` lane run across
the stage on the portal-top fans, and the drums-out bar of the guitar break takes beat hits. Fourth watch: the wall may
lead a scene whose content is the display (TASTE.md amended; the pre-chorus's waveform is the brightest thing there),
and the verses were rewritten on the kit: the rig's pulses and accents now follow the map's kick and snare hits
(velocity-scaled) instead of the grid, the frame stomps with the kick, the house answers the snare, the lattice is
built truss by truss. Fifth watch: a different flavour for the verses, not the lattice again, and staccato lasers on
uncommon phrases; the verses are now a backlit silhouette with red staccato bursts gated from dark where a lane breaks
its pattern. Sixth watch: good enough for now, room for improvement left; the show stands as the fast class's golden
reference and the branch goes to main. The learnings for the next two shows are in `rig/README.md`, "The target shows".
Next: Someone Like You, following the voice and the piano.

**2026-11-08, later** — The second hand-written target show, on a branch for the owner's eye: Adele's Someone Like You
whole on the house (`rig/cues/target-someone-like-you-house.json`,
`?scene=house&sheet=target-someone-like-you-house&track=someone-like-you`), the still class, which is the harder half
of the feel test: Sk8er Boi proved the rig can be loud, this has to prove it can be still and still be a show. A
song map from the piano and vocal lanes, the loudness and the ear (the map has no kit and lumps everything but the
intro and outro as one letter): the piano figure alone, three verse phrases, the lift, the breath bar the song holds
before each chorus, the turnaround where the voice rests, the belted bridge and its halt, the hush where
the piano is one chord a bar, the build back, the last chorus as the one big moment, the fall, the piano alone and a
final chord that rings nine seconds past the grid. Ten looks on one axis of colour (candle amber to warm white, white
only where the bridge drops the colour out), seventeen sections, the choruses one look at growth 0, 1 and 2 blooming
over two bars, no strobe, blinder, chase, can-can or ballyhoo anywhere, one laser mount at a time even at the last
chorus (a second mount as a canopy over the heads was tried there and read as a lattice, so the still class's ceiling
stands), the phrase still the unit of change, the title in a calligraphic serif (Gabriola). The pulses follow
the players, never the grid: the rig's `follow` now takes any lane of the map, a pitched lane's note onsets with a
chord folded into one hit, so the piano's arpeggio shimmers the columns, the voice breathes the wash and the hush's
chords lift the deck line; and a sheet that runs to the grid's last bar now plays to the track's end, so the ballad's
last chord is heard out. Zero warnings, 47 tests (one new, holding the still class's empty ledger), twelve captures
per section type, benched at the last chorus at 6.74 ms of GPU. The owner's first watch the same day: "not bad... but
it's a little TOO still", asking for very dim asymmetric lasers playing the whole piano part, a brighter title, a
less bland wall than the rings, and quick dissolves instead of jump cuts (in a dark song a jump cut reads as a bad
lighting jump). The rig gained a `keys` laser mask (a lane's notes played by pitch across a cluster laid out as one
keyboard from the audience's left to its right), a `roll` wall programme (the voice's melody over the piano's notes
scrolling past a playhead) and dissolving camera cuts; the piano's part now plays on the deck-edge laser Vs through
the whole song, the title is twice as bright, the choruses' wall is the roll and every cut dissolves over 0.35 s.
The second watch: "the piano line is nice"; for the choruses it now rises over the crowd from the portal top; the
voice on the wall seemed late, which measurement put on the drawing rather than the data (the map's vocal onsets sit
within about 20 ms of the stem's), so the roll draws like a pen at the playhead; the wall's programme changes
crossfade; and slow sways run on the spots some of the time. The third watch: "this is looking pretty good"; the wall
flashed its procedural pattern between the title and the verse at bar 7 (an ended programme now leaves it dark), and
the wall should be brighter without casting much light (TASTE.md amended; the levels up, the `light` down). 47 tests,
the fullest bar at 6.62 ms. The fourth watch: "i think that we can call this one good enough for now as well. its
pretty good, and we learned some new techniques"; the show stands as the still class's golden reference and the
branch goes to main. The learnings for the next show are in `rig/README.md`, "The target shows". Next: Becoming
Insane, the frantic class.

**2026-11-08, night** — The third and last hand-written target show, on a branch for the owner's eye: Infected
Mushroom's Becoming Insane whole on the house rig (`rig/cues/target-becoming-insane-house.json`,
`?scene=house&sheet=target-becoming-insane-house&track=becoming-insane`), the frantic class. The map's sections were too
coarse to write from (one `inst` section runs from 0:40 to 3:35), so the song was mapped by ear from the stems: four
builds, a fake drop, a thirty-one-bar sung climb that lands on the heavy guitar alone, three drops worn as one look at
growth 0, 1 and 2 with a different treatment each. Five watches the same night: "a very strong contender" (lasers from
the stage out at and over the audience, moving and rotating; the spinning cones never too long; the old app's motions
surveyed, the staggered arrival taken from it; the beams found leaving the fixtures off their lenses and a pair's laser
roll unmirrored, both fixed in the rig), "the best version yet" (light blades, flat sheets of laser light from the
deck, after the owner's reference photo; more lasers moving; more beams per note where an instrument plays alone; the
wall's melody line no longer zigzagging through a lane that doubles itself), then the deck's lasers animated with one
small motion at a time rather than waving, the blades drawn as two laser edges with a fill between, and a dark stage
until the show starts. The verdict: "pretty good", ready to merge, with work left on the deck and floor lasers'
variety. 54 tests, the busiest bars at 7.62 ms of GPU. With the three target shows done, the planner has its golden
references for the still, fast and frantic classes; the learnings are in `rig/README.md`, "The target shows".

**2026-11-08, evening** — A fourth hand-written show, the first on a fresh song, on a branch for the owner's eye: R.E.M.'s
Losing My Religion whole on the house rig (`rig/cues/target-losing-my-religion-house.json`,
`?scene=house&sheet=target-losing-my-religion-house&track=losing-my-religion`), the slow class, written from the first
draft with what the three golden shows taught. The map's sections were coarse, so the song was mapped by the chords,
the voice's rests and the stems. Three watches the same evening: "pretty good", with more action wanted on the drum beats
(the kick, the snare and the crashes now each drive something wherever the kit plays) and many more LED wall options so
that no two songs wear the same ideas (nine new wall programmes, each from something the map carries: the kit, ripples,
the mix's ridgeline, falling notes, the chords on a twelve-note clock, a tunnel, stars, aurora, a scope; a showcase
sheet plays them in turn); then "looks pretty good", with the floor lasers flaring the guitar's repeated eighths judged
repetitive (the lead plays only where it leads; under the voice a beam steps along the deck's fans on the kick, the mask
chase now following a lane's hits, and the high truss draws the voice's melody). The verdict: good enough, like the
other three. 56 tests, the busiest bars at 6.41 ms of GPU. The owner's next asks: a trance or techno song, and a few
seeded generative geometric wall programmes that follow the music and are new every time without reading as chaos.

**2026-11-08, night** — The fifth hand-written show and the first trance, on a branch for the owner's eye: Robert Miles's
Children (original version) whole on the house rig (`rig/cues/target-children-house.json`,
`?scene=house&sheet=target-children-house&track=children`), the mid class's golden reference. Its map has no grid before
29.8 s, so the rig gained lead-in bars (a sheet may start before a map's first beat) and the beatless opening is one slow
descent of the portal-top fans; the piano's riff plays note by note only where it leads, a beam steps on the kick where the
groove runs long, and the breakdown, where the grid wobbles, follows the lanes' notes and hits. The owner's first watch
found the deck's sheets leaning into the crowd cut off and the fans staring into the lens cut off on screen (from deck
height the beams ended 4 m out in the crowd; the haze grid starts 2 m in front of the lens), both fixed with a test that
holds every lit laser's beam to its length and out of the lens, and the chords wall programme dropped. The owner then sent
it to main; the next ask is a render-quality pass on the haze, the bloom and the lasers.

**2026-11-08, night** — The owner's two asks on a branch: a trance song and seeded generative wall programmes. Darude's
Sandstorm whole on the house rig (`rig/cues/target-sandstorm-house.json`, `?scene=house&sheet=target-sandstorm-house&track=sandstorm`),
the fast class with the drop grammar of electronic music, on the sheet's own beat grid (the map's was wrong in the intro
and the breakdown; a sheet may now carry `grid`). Five wall programmes generated from a seed (the track's own hash by
default): `kaleido`, `weave`, `spiro`, and for builds and drops `warp` and `mosaic`, shown first on
`?scene=house&sheet=showcase-wall-generative-house&track=sandstorm`. Two watches: the song's signature sound now has a
gesture of its own and the breakdown's booms climb through the lasers; the house gained a laser bar (eight heads along the
deck front); the lasers move one or two mounts at a time; no beam ends in mid-air. The verdict: done for now. 66 tests,
the busiest bars at 7.41 ms of GPU. Next, on main: the crowd's box, so lasers aimed down at the crowd visibly land
(decision 12 in `docs/SHOW-LANGUAGE.md`).

**2026-11-09** — On main: lasers land on the crowd (beams stop on the drawn heads and land as dots, the cores hide
behind solid things) and the render-quality pass (the glow steps were the haze structure's voids; Neutral tone mapping,
a soft bloom, dither, thin-line AA and a soft haze, all on, `?post=off` the old look); the aerial camera moved to see the
stage. The rig page gained a show picker (`rig/src/shows.ts`): the hand-written shows made for the current show version
whose track has a map and audio, the six target shows today. Then the owner decided how the planner is rebuilt
(`docs/SHOW-LANGUAGE.md` section 7, decisions 14-15): a library distilled from the six judged sheets with rules that
pick and sequence it, the song reading first and measured against the sheets' song maps, rules that read the lanes at
each bar whatever the section is called, and level rules on the waveform and the loudness.

**2026-11-11** — An audit before Phase 3 ([docs/AUDIT-2026-11-11.md](AUDIT-2026-11-11.md)): One, Amaranth and Get
Lucky bar by bar, the reading against the stems' envelopes and the generated show against the music's level. Three
reading fixes came of it, on a branch for the owner's eye (`claude/reading-audit-fixes`): the kit carried through bars
its lanes lose and not read on a faint kickless island, a chorus heard again a key up, and a sung chorus or verse
returning where its melody repeats. The six answer keys hold; Get Lucky's breakdown is one breakdown, Amaranth's last
chorus is its chorus fully grown, One's choruses grow. The owner sent the branch to main the same day ("Merge to
main"). The audit's design finding is open: how much is lit follows the
section's name, not the music's level, and One's heavy back half is the dimmest part of its show.

**2026-11-11, later** — A broader audit ([docs/AUDIT-2026-11-11-BROAD.md](AUDIT-2026-11-11-BROAD.md); the owner:
"go broader with your improvement audit"): every generated show and the six hand-written sheets through the rig's
evaluator, the rig page's dials, six seeds on seven songs, the library counted by class. The sheets follow the
music's level twice as closely as the generated shows and climb to their last big passage; one of the page's eight
dials moves during a show; the still class has one show whatever the seed; the quiet classes have a third of the
library. The owner picked "Loudness and arc", with a note: "i generally don't think that there are many areas where
there is too MUCH going on, so we don't want to skew towards making things calmer overall". Built on a branch for the
owner's eye (`claude/level-arc-arrivals`; planner/README.md, "The music's level in the size of the show"): a loud
passage draws its look from the fuller ones, and the climax wears its look fully grown and lifted; nothing is dimmed
and no quiet passage changes. One's heavy half follows its level at 0.58 where it was 0.28. `rig/scripts/dynamics.ts`
is the judge for it, and the rig page's `&size=0` plays the same seed without the rules. Then the arrivals, on the
owner's second word ("building in the arrivals could be worth it"): a one-beat dip of the spots, the beams and the
lasers before a passage that arrives larger, the look snapping in on the downbeat (`planner/src/rules/arrival.ts`,
the rig's new `dip` action); twenty-five over the thirteen songs, none in the quiet classes or Becoming Insane. The
owner sent the branch to main the same day ("Merge to main"). Open from the audit: the dials as cues (haze by the
level first), a slow tour for the quiet classes, a show concept drawn by the seed, a level that hears the arrangement.

**2026-11-11, night** — Phase 3 begun, on the owner's word ("lets build the player features first ... robust features
like playlists ... adding songs takes a while ... being able to pause and resume (as best as possible) ... i wanna be
able to go and listen to some more music and test it out"): a first cut of the player, on a branch for the owner's eye
(`claude/player`; [rig/README.md](../rig/README.md), "The player"). `cd rig && npm run dev`, then
http://localhost:5191/player.html: a library, music added a folder at a time, an import queue that shows each track's
stage and time left and pauses, stops and resumes, playlists, a play queue with the usual transport, and the rig as
the show view. A track plays as plain audio until its analysis lands, then takes its show where it stands. The
owner's music and its maps live under the analysis work dir, never in the repo. Not yet: the desktop shell.

**2026-11-12** — The owner's first notes on the player, built the same day: adding music is one view of a folder, its
folders and its audio files together with a tick each ("the browse/find music thing is kind of weird ... seems like
those could be integrated together"), and going up a folder the list comes back where it was left ("try and keep the
same spot in the list instead of snapping back to the top"); a track that has a show starts when the show is up, a
second or two, where the music used to start under a dark stage ("we should adjust that so that it can load the show
first. the exception being if a show is still being imported"); and a debug mode (D) brings the rig's readouts and
dials up over the show inside the player ("a debug mode that turns on all the old data for troubleshooting").
[rig/README.md](../rig/README.md), "The player". The owner sent the player to main the same day, after trying these
("Merge to main").

**2026-11-12, later** — The owner's first scene note from the player: the melody's stabs in fast passages "really just
look like strobes because they are moving across the stage so fast, with each laser being on a fully different emitter.
i'm wondering if we had them play closer together and/or had them not going as LONG without changing to a different
action". Measured (`rig/scripts/stabs.ts`): on their ten tracks a laser playing the lead flashed over ten times a second
for 82% of the time, each beam up 113 ms. Three changes built on a branch for their eye (`claude/lead-line`; "lets try
it, with a switch"): a part is played as its line (the notes that start together are one), a fast part stays on one
projector while the playing walks the row a neighbour at a time, and a fast note fades into the next: 29% of the time
over ten a second, 384 ms a beam. The player has the switch beside the seed ("New stabs" / "Old stabs", O);
[planner/README.md](../planner/README.md), "A fast part as a line". The owner sent the branch to main the same day
("Merge to main"); the switch stays, the new stabs the default.

**2026-11-12, night** — "lets do the leftovers and the rest of the earlier list": on a branch for the owner's eye
(`claude/solo-figures`; [planner/README.md](../planner/README.md), "The figures"). A solo is a sequence of figures changing
every four bars (the floor, the top, side to side, the floor then the top, and at its peak every projector), the one
part drawn; a held note opens the fan and the fastest runs glide as one beam; in the busy classes a lead's lasers
follow the kick where it only repeats; a hold takes the part's lasers down with it. The switch has three places
(figures, line, old). On the owner's tracks a laser playing a part flashes over ten times a second 17% of the time
(29% with the line, 82% before it). Measuring corrected one thing proposed: in Sultans of Swing the guitar was already
drawn almost only where it leads (69 of 79 bars). The owner sent the branch to main the same night ("Merge to main");
the switch keeps its three places, the figures the default.

**2026-11-14** — The viewer lists the owner's own songs. It read
the repo's `maps/` alone, the thirteen eval tracks; when the owner asked to open it they had eleven songs of their
own, imported through the player, that it did not show ("Yes, add them"). Its picker now has two headings, the eval set and
the library, the second read from the player's library file (`<work_dir>/library/library.json`, under the names the
library gives the songs). A library track's map and eval sidecar are read from the library's own folder, its decoded
mix from the analysis's cache entry, and its verdict file is written beside its map there: nothing of the owner's
music enters the repo. `viewer/data.ts` is the dev server's reading of the disk, with the viewer's first tests
(`cd viewer && npm test`: 4 tests, 11 mutations each red on its own assertion). The viewer still draws no cue lanes for
a library track: those read `maps/<slug>.cues.json`, the first planner's sheets, which two of the eval tracks have and
no library track does. The owner sent the branch to main the same day ("Merge to main").

**2026-11-14** — An import in less than the song's length (built on a branch for their eye and sent to main the
next day: "Merge to main"). The
owner: "i'm wondering if there are any cuts that we can make to the process to get the generating time down to about
the same length as a song, so that if we import multiple tracks, we only have to wait as long as the first track
generating it's lanes and then it can play continuously", and a baseline first. Measured through the player with
nothing else on the card (In This World, 243 s): 452 s, 1.86 times the song. About 180 s of it was not analysis: each
of the eleven stages was a new Python process that imported its packages and loaded its model again, from a drive
(O:) that is a pool of four USB hard disks; the card was idle for 62% of the run, and SongFormer ran on the CPU while
the card waited for it. Then: "lets try everything other than the edit that will reduce quality", with a folder on
an SSD for the tools. Three things, none of which changes what a stage computes: the player keeps one
`refract worker` from track to track, its models loaded once; the stages that use the card and the ones that run on
the CPU run side by side (`analysis/refract_analysis/lanes.py`); the Python environment and the separation's
checkpoints load from the SSD (`venv` and `models_dir` in the local configuration). Two more tracks through the
player: 149 s for the first of the queue (236 s of music, 0.63 of its length) and 118 s for the second (249 s, 0.47).
The data is the same: every stage that reads only the mix gave what the chain gave, and from the same stems so did
the rest and the map; the separation itself is not repeatable, the old way either. `REFRACT_ANALYSIS_WORKER=0` is
the way it was. What it cost was RAM: the second track took available RAM to nothing and the page file took 8 GB on the
31 GB machine. The owner: "since the length was only .63 on the longer one, would it make sense to clear the data
between songs to avoid running out of ram?", and of clearing all of it or only what was idle, "Yes, selective".
Measured per process: when a track ended the CPU lane's process still held 6.7 GiB after SongFormer and the worker
4.2 GiB for the two MuQ models. The first is now ended after SongFormer and started again, the second no longer
keeps those two models (ten seconds a track to load them again), and the second track of a queue begins with
16.8 GiB available where it had 5. Two more tracks that way, each by an artist new to the library (the owner: "make
sure to load in new songs every time", "a track by a new artist every time too"): 150 s for the first (3 Libra's,
216 s, 0.70) and 138 s for the second (Like a Stone, 290 s, 0.48). What was left was SongFormer's own need, which grows
with the square of a song's length (9.4 GiB for 3:36, 16.9 GiB for 4:50, 18.7 GiB for 5:13): the model takes the whole
song in one pass. The owner: "can we find a song and try doing it normally and then in two or three chunks and
compare the quality of the output?", then one more in another genre. Two songs new to the library, each imported
whole and read again in pieces (the model's own window, set shorter): every section boundary stayed where it was;
some labels changed, more with three pieces than with two; the shows generated from the readings were the same in
one song and differed in 3 bars of 134 in the other. Their rule: "no chunks over four minutes, and if the last chunk
would be less than one minute, then use 3 minute chunks", and then, of windows of four minutes, three and a half and
three, "we should choose whichever of those leads to the most even chunks"; "lets build that with a switch back".
Built (`analysis/refract_analysis/stages/structure.py`; `"structure_whole": true` in the local configuration is the
switch). Even pieces proved to matter: Hells Bells read as 4:00 and 1:13 kept 74% of its labels, as 3:00 and 2:13,
89%. Two more songs through the player with the rule, by artists new to the library: Dream On (268 s) in 163 s and
Rooster (401 s, read as 3:30 and 3:11) in 220 s, the machine never under 4.4 GiB of available RAM. Songs analysed
before keep the reading they have. Then the case the owner asked about, an import while a show plays ("lets load up
the rig and import a couple songs that way to see how it goes"): their two imports beside a playing show took 1.20
and 1.26 times the song's length, the card's stages about twice as slow as on a free card, and the bar stood still
("it's been stuck at 90% for almost 2 minutes"). Four things followed. The bar keeps moving through a stage that
runs long, goes at the card's pace and says when a stage is late ("sure we can fix the progress bar"). While a
track is being analysed the show is drawn at 33 frames a second ("lets go with 33 fps"; `rig/src/pace.ts`). A
**Stop** button (and X) ends the music and clears the show ("even a paused show seems to still have the gpu in use.
i had a show paused and a 5 minute song still took 7 minutes to import, so need to be able to clear the screen").
And a paused show is no longer drawn once its picture has settled ("make a paused show stop redrawing too, as long as
that won't result in stutter or needing a second or two to resume playback"): at rest the card reads as it does with
no show, and the first frame after play came 20 to 27 ms after the press in the app's pane, after rests of four
seconds to three minutes. Two more songs through the player beside a show at 33 a second, by artists new to the
library: Call Me (212 s) in 253 s, 1.20 times its length, and Yellow (269 s) in 287 s, 1.07; the card's stages ran
about a third faster than beside a show at 60 and still 1.4 times as slow as on a free card. What those two showed is
that the notes stage's time goes with the notes it writes and not with the song's length (18 to 22 s per thousand
notes on a free card, 27 beside the show at 33, 41 at 60), and both songs hold half as many notes again as most:
by the rates, a four-minute song of ordinary density comes in at about 0.85 of its length beside a show at 33 a
second, which is not measured. So the goal holds on a free card (a show stopped or paused) for all but the densest
songs and beside a playing show for ordinary ones; the cuts that cost quality (MuScriptor in batches, its smaller
model) are untouched. The smoothness of a show at 33 a second and of a show resumed from rest are the owner's to
judge: only frame times were measured. `analysis/README.md` has the tables, `rig/README.md` the queue and the
player's controls.

**2026-11-15** — The import's bar follows the notes stage (built on a branch for their eye and sent to main the
same day: "Merge to main"). The
owner judged what was left to their eyes, a show at 33 frames a second and a show resumed from rest: "the things for
me to judge look just fine". Then three more imports, watched a second at a time while they stopped, played and
paused the show ("i'm going to run stopped for a while, then running, then paused, and we'll see how it all
changes"). For that a stage's log is written a line at a time, so MuScriptor's line for each five seconds of the
song can be read as it goes. What it showed: a paused show costs the analysis nothing (the main notes pass at 20.4 s
per thousand notes, a free card's rate, against 28.7 with the show playing at 33 a second); the three took 1.16,
0.76 and 0.49 of their songs' length, the first a song of voices whose second pass, over the vocal stem, wrote as
many notes again, the last a long and sparse one imported in half its length with the show playing throughout; and
the wait the bar showed was off by up to 249 s, because the notes stage was guessed from the song's length. Asked
whether the bar should follow the notes stage's real progress: "Yes, build it". The worker now sends a `progress`
event for each piece of the song a notes stage finishes (`analysis/refract_analysis/progress.py`), and the queue
moves that stage's share of the bar by them and waits for the pieces left at the pace they have come at
(`rig/server/importer.ts`, `piecesShare`), leaning at first on what a song of that length was expected to take: a
song's opening is often its sparsest part. The card's load is read from the separation alone, a notes stage's time
being the song's notes and not the card's doing. Played back over four notes stages recorded a second at a time, the
wait is off by 14 s on average where the song's length gave 38 s; on a song imported after it (Livin' on a Prayer,
250 s in 165 s) by 6 s on average and 25 s at worst once the pieces had begun. What is left: before the pieces
begin the wait is still the song's length's guess (84 s off at that song's start), and a song that opens quietly
and then fills up is under-waited for by about a minute early on. The dev server keeps the player's service, and
the queue's code with it, through its own restarts (so that an import outlives them): a change to the queue takes
the server stopped and started.

**2026-11-15** — What comes next in the shows, and the dials as cues (built on a branch for their eye,
`claude/show-generation`, and sent to main the same day with the vocal designs below: "Merge to main"). Asked what visual work was left, I listed the beam class as never used by a generated
show, and the owner picked it ("lets do the beam class first"). That was wrong: I had read it in three passages that
were the first planner's. The library casts the beam clusters as `shafts` and `house-shafts`, and measured as the rig
plays them (`rig/scripts/shafts.ts`) the generated shows light the portal's for 23 to 77% of a song, as the six
hand-written shows do; the passages now say they are history. Shown the list again, the owner set the order: "i
think we can actually push 2, since we do at least have the seed built into the details ... so i think we do 1, 3,
4, 5, and for 6, lets lock in figures, but for slow songs i have some ideas for that when we get there": the dials as
cues, a slow tour, energy by passage, aims and designs for the beams; the show style drawn by the seed is put off.
The stabs switch is gone from the player with that (the figures stay). Then the first of them, the broad audit's
item 4: a generated show moved one of the rig's eight sliders, the haze, and by its look's name. Now the haze
thickens with a passage's level, its churn and wind go with the passage's drive, the bloom is softer in a quiet
passage, the exposure ramps a few percent with the song and most at its climax, and the lasers' power is up for a
solo and for the phrase of a big design (`planner/src/rules/dials.ts`; the rig's new `grade` cue for the lasers'
power, the bloom and the exposure). They only add to where the shows sat, after the owner's note of 2026-11-11 that
nothing should get calmer overall. The haze against the song's level, bar by bar, goes from 0.32 to 0.64 over the
twelve eval tracks. A button beside the seed in the player (and O) writes the same song and seed with the dials or
without, where the show is cue for cue what it was. None of it has been watched: every value is a first one for
the owner's eye. `planner/README.md` ("The dials as cues") has the table.

**2026-11-15** — The dials stand, and vocal designs for the slow songs (on the same branch). The
owner, having compared with the switch: "the dials look good." Then their idea for the slow songs: "on slow songs
with heavy vocals, we should sometimes have a robust design in the lasers or something, that follows along with the
vocals more than the wave or stabs now". Today a voice is one beam a note on one spare mount at a fifth of the level,
and nothing large in the lasers is shaped by it. Four candidates, each made by several mounts at once from the
voice's own line, with nothing new in the rig (`planner/src/library/vocals.ts`): the ribbon (the voice as a band of
beams gliding along every roof fan, a held note opening the fan), the tide (the whole ceiling tilting with the
melody, the fans opening on a phrase's held note), the bloom (each phrase opening the fans a pair a note to its
highest and folding them back) and the halo (a turning ring that swells with every sung note). They are on a tour
over Someone Like You, sixteen bars each after the voice as it is drawn today
(`?scene=house&sheet=library-vocals-house&track=someone-like-you&audio=1`), and measured through the rig's own
evaluation: the ribbon's band goes with the pitch (r 0.58), the roof's height with it in the tide (r 0.87), the bloom
lights what its phrase's plan gives it at 55 of 56 notes, the halo is nearly three times as bright just after a sung
note as long after one, and each lights three to twelve times the beams the voice has today. Two things the data
does not hold: the transcribed voice seldom rests, so a phrase is cut at four bars where no breath shows, and its
notes carry no loudness, so nothing can follow how hard a note is sung. No rule places a design yet ("sometimes" is
for after their eye), and how they look is theirs to say. `planner/README.md` ("Vocal designs") has the table.

**2026-11-15** — The owner kept the four ("Keep all four"), and the rule that places them is built, for their eye. A
still or a slow song's choruses, where the voice sings in half the bars and has two notes a bar to follow, each wear
one of the four in their lasers for their whole length, the next design of an order drawn from the seed each time
(`planner/src/rules/vocals.ts`): Someone Like You's three choruses the halo, the ribbon and the bloom; Losing My
Religion's two; Once Upon a Time's four, all four designs. A song with no sung chorus gives its loudest sung verses
instead; a song that is not quiet wears none and is the same show to the last cue. A design takes its passage's
lasers and nothing else: the passage is written as it would be without it, then its mounts become the design's on
every projector, every other laser goes dark, and the heads, the wall and the singer's light stay the passage's own.
Building it turned up that the tour had not shown the designs whole: the quiet chorus look's own part (a walk along
the stage's row, one projector of five at a time) had been left running under all four, and the beam counts given
with the tour counted that row whole (40, 156, 91 and 120 beams, where 28, 108, 62 and 72 were on screen). A design
owns its mounts now, on the tour too, so the stage's row is fuller than what was watched; the counts are what the
projectors show. Three more things the other two quiet songs showed: their choruses are transcribed as chords, so the
tide follows the line's top note and not the mean of the lane; a note begun a moment before the bar line threw the
bloom one picture out for a phrase, so it counts the voice's hits as the rig does; and the halo's ring ran into the
next passage's look, so it makes no move in a passage's last bar. The button beside the seed in the player (and O)
is the vocal designs' now, on the same song and seed with them or without; without, every analysed track's show is
its show of before, byte for byte but for the stamp. The rule has not been watched. `planner/README.md` ("Vocal
designs") has the rule and the tables.

**2026-11-15** — The owner watched the rule: "these all look pretty good, but tide has kind of that just back and
forth movement that is a little jerky because of how it stops moving on held notes. otherwise, i think we're doing
pretty good with these". The tide's ceiling went at one speed toward the next two beats' pitch and stopped dead when
it got there: as the rig played the tour's 28 seconds, 17 turns, 4 dead stops, at rest a fifth of the time. It now
heads for the line of the coming three seconds, gathers speed and sheds it, does not turn for a small turn of the
line, and carries on slowly through a held note: 6 turns, no dead stop, at rest 4% of the time, its speed changing
an eighth as hard, and still with the pitch (r 0.79). The other three designs and the rule stand as built. The new
motion has not been watched. `planner/README.md` ("The tide, built and cut") keeps the short of it; the rules and
the table of that motion are in commit c1ef324.

**2026-11-15** — The owner watched that tide: "it's smooth, but now you can't really tell that it's following the
vocals". Heading for the shape of the coming three seconds had cost it the notes: of the 13 clear steps of the
melody in the tour's tide it moved with 3 (and the tide as first built, which headed for the coming notes, with 6
and against 4). It heads now for the note being sung and the one about to be, a third of a second behind the voice,
with the same eased travel and the carry through a held note: with 12 of the 13 and against none, no dead stop, at
rest 5% of the time. Over the ballad's three choruses it moves with 32 of 43 clear steps and against none (20 and 15
as first built). The judge counts this now (`rig/scripts/vocals.ts`), and the tests hold the tide to it. Not watched.

**2026-11-15** — The tide is cut. The owner, having watched that third cut of it: "that's better... but i'm thinking
that maybe i just don't like tide as one of the designs for vocals. the others were better, so maybe we can just cut
tide out and redo the rules for vocals without it?" The vocal designs are three: the ribbon, the bloom and the halo.
The rule is as it was (a still or a slow song's sung choruses each wear one, the next of an order drawn from the
seed), dealing from three: a song shows all three before one returns, never the same twice running. Someone Like
You's choruses wear the bloom, the ribbon and the halo; Losing My Religion's the bloom and the ribbon; Once Upon a
Time's the halo, the bloom, the ribbon and the halo again. The tide's design, its motion and the judge's measures of
it are out of the code (its last form is commit a52be34); `planner/README.md` ("The tide, built and cut") keeps what
its three cuts taught. The tour is the voice as it was, then the three. The owner then: "Merge to main"; the
branch (the dials as cues, the three vocal designs and their rule) is on main.

**2026-11-15** — Energy: the song's class before its passages (built on a branch for their eye, `claude/energy`,
and sent to main the same day: "Merge to main"). The
next of the owner's order was energy by passage. Measured first, a step by passage would reach little: a slow song
has 8 % of its time scoring above its class, and the larger gap was that 15 of the library's 34 songs were slow,
arena rock among them, where a show spends nothing and sizes nothing. The owner, asked of three: "dancing queen is
fine, but hells bells and living on a prayer look too tame since they are rock songs". A rock song is now mid at
least (the kit throughout, steady, the tagger hearing rock with force in it; `planner/src/reading/energy.ts`): it
lifts Hells Bells, Livin' on a Prayer and Like a Stone and no other song. With it, two things the owner saw on
Livin' on a Prayer: its opening's stabs "start and then stop, but the music doesn't change" (a short build was
dressed as the breath before a chorus whatever the music did: a build breathes now only where it is short and
quieter than what came before; 11 of 49 songs change), and its title card ran three rows off the wall with the
artist said twice (the card fits its rows to the wall, and a name said twice is said once). The player's button
(O) compares the rock rule. The owner, of Hells Bells and Livin' on a Prayer as mid shows: "Yes, that's right".
`planner/README.md` ("Energy: the song's class before its passages").

**2026-11-15** — The beams: aims and designs (built on a branch for their eye, `claude/beams`, and sent to main the
same day with the licks: "Merge to main"). The fifth of the owner's
order. Measured first: in the generated shows the house's sixteen narrow shafts did one thing (the stage row at the
sky for 84 % of its lit time, always parallel, never re-aimed inside a passage, moved only by the spots' waves; the
house row dark in five songs of twelve), and had no design of their own. The owner, on the proposal: "Yes, build
the tour". Built: new aims for both rows (out over the crowd, straight down, a point in the air, a row leaning in
its own turn), eight named poses, six designs (pillars, tent, weave, crown, steps, searchlights), and in the rig a
chase that follows the kit's own hits, so one shaft at a time can walk a row a kick at a time. The tour
(`?scene=house&sheet=library-beams-house&track=amaranth&audio=1`) shows the beams as they are, the poses, then each
design. Nothing is placed in a generated show yet, and every existing show is unchanged (96 fingerprinted before
and after). Not watched by the owner. `planner/README.md` ("The beams: aims and designs").

**2026-11-15** — The owner watched the beam tour: "lets keep all six, they look good"; and asked of the fainter
figures, "could the dimness be caused by less haze at the peripheries?". Measured: no. The haze is one density
through the room; rendered with it made perfectly even the faint figures moved a fifth either way and gained
nothing. They are faint because of where they point: the haze throws about three times the light on along a shaft
that it throws sideways, so a shaft raked toward the camera is lifted and one pointing up is cut (with that taken
out the crown is 1.7 times brighter and the rake a third as bright). Nothing was changed for it. Then the rule that
places the six, for their eye (on `claude/beams`): a big passage of a busy song (a chorus, a drop, an
instrumental, not a solo) wears the next design of the song's seeded order on its first eight bars, where the
lasers' own designs and the crowd camera leave it room; a quiet song wears two at the most on its later verses,
bridges and instrumentals, the searchlights first. The rows arrive out of the dark and are handed back dark: lit
while they travelled, a shaft passed 1.4 m from the lens. Every test song wears one to five. The player's button
(O) compares the shows with and without; without, all 96 fingerprint as they were. The poses between designs are
not built. The owner, of the designs in the generated shows: "they look pretty good so far!".
`planner/README.md` ("The beams: aims and designs").

**2026-11-15** — Licks: a statement piece (built on a branch for their eye, `claude/licks`, on top of the beams, and
sent to main the same day: "Merge to main"). The owner
on According to You: "very short and punchy guitar licks, like at bar 33 and 49 ... a quick version of a guitar
solo"; and "even more aggressively/loudly (more lasers/energy/etc.) than in a solo, if it's three bars or less. it
can be a statement piece". The solo detector heard both and dropped them for being under four bars. A first rule
found 65 in 51 songs; the owner listened to five and turned four down (quiet synths, a key change, keys), so a lick
is now many notes, fast and loud: 12 in 11 songs, both of According to You's among them. For a lick's bars every
laser row the passage leaves dark comes in white on its first note (the stage's row on the lick's own notes, the
rest whole fans), everything lit lifts on each note, and the lasers' power is lifted: at bars 32 to 34, read before
as a drum break with no laser lit, five rows and 218 beams; the song's own solo is drawn on one projector. The
player's button (O) compares. The owner watched Rebel Yell's: "it looks pretty good, but ... the laser that plays
the actual note is drowned out by the other lights ... it should be a bright highlight that compliments the laser
playing the lick ... (the pulsing is well in time though and looks good)". So the line now plays at full on the first
free of seven rows (in two songs none had played the notes), the other rows come in at 0.4 with four beams a fan, the
passage's own lasers are dipped to a quarter, and the pulse stays: the line carries a third to a half of the light,
its beams two to seven times as bright as the rest's. The owner, watching it again: "Reads well now"; and then "Merge
to main": the beams and the licks are on main. `planner/README.md` ("Licks: a statement piece").

**2026-11-15** — Energy by passage: where the band comes in to a still song (on a branch for their eye,
`claude/passage-energy`). The owner on Indica's A Way Away: "it's a still song, but in the 150s and at 159, drums and
a guitar enter for a brief interlude. we should be able to kick that section up a notch". In the data the drums and
the bass are silent but for bars 150 to 175, the kit's hits read from 159; those bars score mid on their own; the
owner: "lets jump it the full two classes up". Two changes. The reading no longer takes a kit that plays a sliver of a
song for its main material (it had read A Way Away as 158 bars of intro, though the analysis and the looks' names
said verse and chorus from bar 17, as the owner saw in the debug data). And in a still song the band's stretch (the
kit read, or its stem up near the kit's level) is written at the class it scores at, its passages cut where the band
arrives: A Way Away's 151 to 174 at mid, from 2 to 144 laser beams and 4 to 93. Only that song's show changes. The
player's button (O) compares. `planner/README.md` ("Energy by passage: where the band comes in to a still song").

**2026-11-16** — Slow songs step too, one class up (the same branch). The owner, of A Way Away's step: "this change
looked great"; and "I think we should do it for slow songs as well, though those ones would bump up one category
less ... for a slow song, if it has a fast part, it would only jump one to mid". A step is now two classes at the most
from still and one from slow; a slow song's passages are each scored on their own bars and those above slow are
written at mid, with mid's allowance; a stepped chorus keeps its vocal design and its lasers for the voice. Eight slow
songs of fifteen step somewhere (Losing My Religion 109 and 121, Once Upon a Time's middle five passages the most);
nothing else changes. The button is "Passage steps: on / off" now. `planner/README.md` ("Slow songs step too"). The
owner, having watched them: "the step ups are looking pretty good".

**2026-11-16** — Cuts on the music (on a branch for their eye, `claude/cuts-on-the-music`, on top of the passage
steps). The owner on A Way Away: "it seems like some of the camera cuts don't quite line up with the bars very well";
its beat grid runs in double time and wanders to bar 150, and its cuts fell on a chord change 3 times in 18 there. Where
the reading does not trust the grid, a cut that dissolves (or that no lights change comes with) is made on the nearest
chord change within about half a bar; the lights keep their downbeat ("just the big stuff", the owner). Over every
analysed track, 58 of the 80 cuts in such spans land on a chord change (43 before). The player's button (O) compares
("Cuts: on the music / on the grid"), once the dev server has been restarted. `planner/README.md` ("Cuts on the
music").

**2026-11-16** — Note patterns (on a branch for their eye, `claude/note-patterns`, on top of the cuts). The owner, of a
pattern for each way a part plays: "lets try it out". The planner reads, bar by bar, whether a part plays chords, a
trill, a run, an arpeggio or a line, and whether it repeats (`reading/playing.ts`); an arpeggio's notes now ring on as
strings in the rig (the chord being broken stands on the fan), and a run or a trill in a fast line glides. The scale
the owner asked about reads weakest and shows least; the shape is what is read. The player's compare button goes
round three places now: as built, the cuts on the grid, the note patterns off. `planner/README.md` ("Note patterns").
The owner, having watched the cuts and the patterns: "i think it looks pretty good".

**2026-11-16** — No jump between the two head-on shots (`claude/no-stutter-cuts`, on top of the note patterns). The
owner: a jump cut between the wide and the mid shot, "the exact same head on angle, just closer/further", "feels like a
stutter ... it should be a very quick dissolve". Such a cut now dissolves over 0.2 s (201 of 777 cuts over every
analysed track jumped between the two). `planner/README.md` ("No jump between the two head-on shots").

**2026-11-16** — The kit carried through the analysis's gaps (`claude/kit-carry`, on top of the drummer spike). The
owner, of the drummer playing through According to You's bars 12-13, where the analysis had lost the kit's hits with the
drums still in the track: "should we perhaps use this same method to carry over in the songs? rather than needing to
reanalyze everything". The planner and the rig now read every map with the groove carried through such a gap: four
bars at the most ("8 bars is probably too many, that could be legitimate changes?"), as loud as the bars round it, no
hits of its own. 18 gaps in 8 songs; nothing re-analysed. `planner/README.md` ("The kit carried through the analysis's
gaps").

**2026-11-16** — The band and its stage set (`claude/stage`), the first step of the owner's stage spec. A generated show
names its band from the song's parts (a singer, guitar, bass, keys or a grand, a synth, the drums; a still song's one
performer; a DJ on an electronic song), and the rig sets the stage in the show's own light: a small platform, the drums
on a riser on fast and frantic songs, each player's gear, the backline growing with the class up to flown PA and walls
of cabinets, a raised DJ booth. Performers, band shots and spotlighting come after the owner's look. `planner/README.md`
("The band"), `rig/README.md` ("The stage set").

**2026-11-16** — The band spike (`rig/band.html`, the same branch): the whole band playing along with the song, each
player's pose a function of the song's time, judged and fixed over five looks by the owner. On their greenlights, each
player has a character of their own and the band moves on the music: the singer's mic out to the crowd and wanders in
instrumentals, the guitarist's windmill and the two string players meeting in the middle on a unison, a lean back on
a bend, a power stance, glances, weight shifts in a rest, the drummer's cymbal choke, the keys' flourish, the DJ's
build and drop. The singer's hair follows their voice: a new analysis stage reads a woman's or a man's voice from the
vocal stem's colour (43 of 45 songs right, left out; schema 1.2's `voice`). `rig/README.md` ("The band spike"),
`analysis/README.md`.

**2026-11-16** — The band in the show, its camera shots and its spots (the same branch). The band spike's players play on
the show's set in the beams' light. New shots: the whole band from either side of the house, from the pit, from the
stage's wing, over the kit out to the crowd, and each player close (placed from their mark), cut in for a few bars at
the band's moments (a solo, a drum break, a build's last bars on the DJ or the drummer, an instrumental, a verse's
voice, a unison, a jump); the side and aerial shots take turns with the middle one. The owner's split holds over the
library: the closest shots 15 % of a song's time at the most (12.4 % the most found), wide 40 % at the least (41.5 %).
Seven follow spots on the first house truss, the rig's own, each on its player, up on their close shot and solo, dim
with the room. The player's compare switch: As built / Camera: before. `planner/README.md` ("The camera"),
`rig/README.md` ("The band's shots and its spots"). And the band stops the lasers: a beam aimed at the stage ends on the gear
or a player it meets, and lands there with its dot as on the crowd (`rig/README.md`, "The band stops the lasers").

**2026-11-18** — The player at the base URL, and a menu to every page. The owner: "can we update it so that the base url
is the main player and then there's a menu to switch to all of our spikes and tools?" `cd rig && npm run dev`, then
http://localhost:5191/ is the player; the rig's own page is `/rig.html`. The grid button on the player's top bar, and a
button on each tool's page, lists the player, the tools (rig page, wall preview, palettes), the spikes (band, drummer)
and the song map viewer on its own server; a page opens on the song the page left has in hand. The old addresses
redirect. `rig/README.md`, "The pages".
