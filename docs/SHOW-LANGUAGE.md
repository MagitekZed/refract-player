# The show language

*Drafted 2026-11-08 and decided the same day (section 9). This is the definition the planner and
the rig are built toward: what a crafted show is made of, what vocabulary it draws on, and how a
song's map decides which of it to use. Nothing here is implemented until the order of work at the
end says so.*

The owner's brief, after watching every demo built so far (2026-11-07): the algorithm must read the
song's map and *understand* it, so that the show it writes feels crafted. Each chorus gets the same
treatment, with variation where the song warrants it. The show carries the feeling of the song, so
a fast, hard track (Becoming Insane) has more energy and intensity than a slow one (Someone Like
You). Spot and laser motion is detailed but never random, from a vocabulary of distinct actions:
lasers in a ring from the emitter, a wide flat fan, individual beams switched for accents and fast
motion, and so on. And the honest state: nothing built so far *looks* like a polished show. The
demos prove the rig and the actions. This document is the gap between that and a show.

The taste rules ([TASTE.md](TASTE.md)) still bind every line below. The references in
[LOOK-REFERENCES.md](LOOK-REFERENCES.md) are the look; this is the grammar and the vocabulary.

## 1. What "crafted" means: five tests

A show passes when the owner can say yes to each of these by eye, on a real track.

1. **Structure is legible.** You can tell where you are in the song from the lights alone: the
   verse look, the chorus look, the bridge, the ending.
2. **Recurrence with growth.** A section that comes back wears the look it wore before, bigger
   each time; the last chorus is the brightest and the fullest. The frame repeats, the content
   develops.
3. **The show has the song's feel.** Speed, density and dosage come from the song's energy:
   Becoming Insane is fast, dense and lit to the ceiling; Someone Like You is still, warm and
   sparse, and its chorus blooms only relative to its own quiet.
4. **Motion is composed.** Every move has a shape, a phase across the rig and an arrival on a
   beat. Nothing twitches, nothing wanders, nothing is a fixed go-to move.
5. **Moments are punctuated, and the big ones stay big.** Entrances, dropouts, stops, the
   build and the drop each get an event. Restraint everywhere else is what makes the drop land.

## 2. How professionals do it

What the research turned up (sources at the end). The vocabulary of named effects mostly lives
in practitioners' heads and in console effect libraries, not on the public web, so section 3 is
our own catalogue; the *principles* below are consistent across every source.

- **Map the song first.** Listen three times: once to enjoy it, once for the cue points, once for
  colour. Count the song in eight-bar blocks and mark the sections; find the hook (usually the
  chorus) and the high point, which may not be the end. This yields four or five looks per song:
  the opening, the verse, the chorus, the solo or bridge, the ending.
- **The biggest changes land on downbeats and section changes.** Cues are punctuation, not a
  flash on every drum hit; a show where every song flashes to every beat reads as nauseating.
- **Choruses grow.** The second chorus is bigger than the first, the last is the brightest with
  the most colour. Keep something back for the ending.
- **Breakdowns subtract.** A bridge or breakdown is not a time for animation or colour chases:
  colour drops out, movement stops. Calm looks after intense ones give the audience a breather,
  and some of the strongest moments are when the lights stop moving.
- **Drops are built from blackout and snap.** In electronic music the build tightens movement and
  raises brightness over sixteen bars, the drop punches: a one-beat hole, then everything at once.
  A white strobe and a crowd blinder on the first drop, fast movement on the second; never the
  same treatment twice in a row.
- **Effects are shapes on a base.** Consoles build movement from a base position plus a shape
  (a saw or sine on pan or tilt, a circle from both) with a speed, a size and a phase offset
  across the fixtures. A wave is a shape with phase; a ballyhoo is a chase of positions in random
  order; a circle is a pan saw plus a tilt saw. Movement is recorded relative to the base so it
  re-centres anywhere. Ten base positions "go a long way".
- **Lasers come in at the right moment, in the right place.** Beam effects are fans, sheets,
  cones and tunnels, liquid skies over the heads, audience scanning, beam sequences, grids and
  starbursts. Angles are set against the audience's eye line; lasers that are on all the time stop
  reading. Design in phrases.

## 3. The vocabulary

What the show must be able to say. Each table lists the effect, what it looks like, the knobs it
takes, and where the rig stands today: **have** (one cue does it), **partial** (possible as a
chain of cues, or only on one class), **missing** (the rig needs a new control).

### 3.1 Positions: the base looks of a role

| look | what it is | rig today |
|---|---|---|
| at-stage (band) | converge on the performer or the deck | have (`at-stage` job) |
| over-crowd (audience) | pass over the heads toward the back of the house | have |
| sky | leave the frame upward | have |
| cross-room (ceiling) | horizontal across the house, a plane | have |
| floor (down) | onto the deck or the crowd | have |
| fan / reverse fan | the cluster spread evenly, or converging on one point | have (`fan` spread, negative for a crossing) |
| cross (scissors) | mirrored pairs crossing on the centre line | have (negative fan) |
| blinder | every head into the camera lens, full | **have** (`blinder` job: at the active camera, following its cuts within slew and its creeps; the `blinder` class is the fixture) |
| focus point | all fans or heads meeting at a point in the air over the crowd | **have** (`focus:<name>` job; the house declares `air-front`, `air-centre`, `air-back`, and since 2026-11-15 the beams' `air-knot`) |
| in / out | pans turned toward or away from the centre line from the base | partial (fan weight) |

### 3.2 Movement shapes on top of a position

| shape | what it looks like | knobs | rig today |
|---|---|---|---|
| sweep | a slow pan or tilt between two positions, arriving on a beat | from, to, beats | have (aim with duration) |
| tilt wave / pan wave | a sine on tilt or pan that runs along the row | speed (beats per cycle), size (degrees), phase across the cluster, direction | **have** (`shape`: sine, saw or triangle on pan, tilt, zoom or intensity, `phase` per member or `phase_total`, `direction`) |
| circle / figure-8 | pan and tilt sines together, a cone drawing a circle in the air | speed, size, phase | **have** (`shape` kind `circle`; a figure-8 is a pan shape at half the tilt's speed, not yet a kind) |
| fly-out / fly-in | every head lifts to the sky, or drops to the floor, on one beat, then returns | beats out, beats back | have (aim to `sky` then back) |
| ballyhoo | heads moving continuously through positions, no two alike, never twitching | speed, set of positions, random order (seeded) | **have** (`shape` kind `ballyhoo`: a seeded walk among jobs, an arrival every `rate` beats, each pair its own walk) |
| staggered arrival (zipper, sunrise) | a truss's pairs reaching a new position one after another on the eighths, outside in or inside out (the old app's zipper, which the owner liked) | step (beats), order | **have** (`stagger` on an aim) |
| crossing | pairs cross and uncross on beats | rate | have (fan sign per beat) |
| can-can | alternate heads tilt opposite ways, swapping on beats | rate, size | **have** (`shape` kind `can-can`) |
| fan breathe | spread opens and closes with the beat | subdivision, depth | have (`pulse` on the fan channel) |
| spread chase | the fan opening runs along the row with phase | speed, phase | partial (a pan `shape` with a phase per member runs along the row; it is not weighted by the fan) |

### 3.3 Intensity

| effect | what it looks like | knobs | rig today |
|---|---|---|---|
| pump | brightness decays from each kick | subdivision, depth, decay; or `follow` a kit lane with the hit's velocity | **have** (`pulse` on the grid, or following the map's kick or snare hits) |
| accent | a hit lifts a class above its lit level and releases | gain, release; or `follow` a kit lane | **have** (on a beat, or on every hit of the kick or snare lane in a window) |
| chase | brightness runs across a cluster: linear, odd/even, inside-out, outside-in, random, mirrored; across the stage left to right, or one side answering the other | order, rate, depth | **have** (`chase` on any cluster with `order`, `rate`, `width`, `depth`; `texture` is the linear one; `left-right`, `right-left` and `sides` run over the members, the aim still mirrored) |
| bump / snap | an instant jump up, or to black | none | have (`intensity` with no fade) |
| blackout | everything to black, held | beats | have (`intensity` 0 on `all`) |
| strobe | fast on/off at a rate, for a duration | Hz, duty, beats | **have** (`strobe` on any selector, heads and lasers; `level` lights a dark strobe cell) |
| blinder hit | washes and spots into the camera at full, then a fade | beats | **have** (the `blinder` job plus `intensity`; the `blinder` class does it from the house trusses and the portal) |
| breathe | a slow sine on brightness | beats per cycle, depth | **have** (`shape` sine on `intensity`) |

### 3.4 Colour

| effect | what it looks like | rig today |
|---|---|---|
| palette per section | each role wears one slot of the section's palette | have |
| colour bump | the whole rig flips colour on a downbeat | have (`colour`, no fade) |
| two-tone | the frame in one colour, the content in another | have (per cluster) |
| colour chase / split | alternate heads in two colours, the pattern running | **have** (`colour` with `chase`: colours, rate, order) |
| rainbow | hue runs along the row | **have** (`colour` with `rainbow`: speed in beats per turn) |
| temperature swing | the palette warms or cools over a phrase | partial (`colour` with duration) |

### 3.5 Lasers

The owner's list first, then the rest of the beam-show vocabulary.

| effect | what it looks like | knobs | rig today |
|---|---|---|---|
| wide flat fan | a planar sheet of beams from one projector, the staple | beams, spread, width, colours | have |
| narrow fan / bundle | a few beams close together, a bright shaft | beams, spread | have |
| ring / cone / tunnel | beams on a circle around the aim axis, a cone in the haze, a ring seen from inside | ring radius (half-angle), beams, roll | **have** (`ring` on the laser action, up to 24 beams; the house's build look puts 16-beam rings on the portal top) |
| single-beam activation | individual beams of a fan switched on and off: one beam per hit, a beam walking along the fan, the fan filling in beam by beam | mask pattern, rate, order | **have** (`mask`: all, odd, even, a beam index, `chase`, `fill`) |
| beam chase | a lit beam runs along the fan, the rest dark or dim | rate, order, depth | **have** (`mask` chase with `rate`, `order`, `width`, `depth`) |
| spinning fan | the fan rotates about its own axis | roll rate | **have** (`roll` and `roll_rate` in degrees per beat) |
| sweeping fan | the whole fan pans or tilts, slowly or on beats | job, beats | have (laser aim; lasers slew fast) |
| bounce | the fan flicks between two positions on beats | rate | have (per-beat aims) |
| sheet / liquid sky | a flat fan over the heads whose beams ripple, a wave rolling across the crowd | wave speed, amplitude, phase along the fan | **have** (`ripple`: amplitude, speed, phase) |
| light blades (sheet lasers) | each beam a flat wedge of light: two laser lines at its edges with a fill fading to the middle; narrow blades as ribbons, wide ones closing into one sheet (the owner's reference photo of flat wide laser emitters from the ground, 2026-11-08) | blade width (degrees) | **have** (`blade` on the laser action) |
| stare into the lens | the fans aimed straight into the camera, swinging across it | beats (two bars at most) | **have** (the `blinder` job on the stage's laser mounts, with a pan `shape`) |
| beam strobe | the fan or single beams flash on beats | Hz, beats | **have** (`strobe` on a laser selector, with a mask for single beams) |
| colour cycle | colours along the fan, static | colours | have |
| colour chase | colours running along the fan | rate | **have** (`colour_rate`) |
| convergence | fans from several mounts meeting at one point in the air | focus point | **have** (`focus:<name>` job) |
| lattice / grid | fans from several mounts crossing into a ceiling | spreads, jobs | have (the mono-lattice look) |
| starburst | every mount radiating at once | sky job on all | have |
| audience scan | a fan swept low over the crowd | over-crowd job, sweep | have |
| one mount at a time | lasers entering mount by mount across a phrase | order, beats | have (per-cluster cues) |

### 3.6 Air, set pieces, camera

| element | rig today |
|---|---|
| haze density and structure, wind | have; the structure's voids clamp to clear air, which cuts a laser's glow in steps where it crosses one (the owner's Children frame, confirmed 2026-11-09): a soft lognormal structure that never reaches clear air is the default since 2026-11-09 (rig/README.md "Render quality"; `?softhaze=0` the old one) |
| the LED wall: colour and one pattern | have |
| the LED wall as a display: **text** (artist and title at the start, again at the end or between sections), **EQ levels**, the **waveform**, **geometric programmes**, kick-driven fields, masks that frame the beams | **have** (`wall` with `programme`: title, eq, waveform, geometric, kick, mask; the house wall at 16 pixels per metre so a two-line title reads from the wide camera; the second set from the map's lanes, chords and mix, 2026-11-08; and seeded generative designs, new per song and the same per seed: `kaleido`, `weave`, `spiro`, with `warp` and `mosaic` for builds and drops, 2026-11-08) |
| the LED wall as a light: its colour and brightness reddening the haze and the deck in front of it | **have** (`wall` with `light` 0..1: the wall's mean colour as three wide cones in the froxel pass, 0.5 ms of GPU at full) |
| strobes as fixtures: a strobe bar on the portal truss, strobe cells on the house trusses | **have** (class `strobe`, 14 cells on the house: a bar of eight on the portal, a pair on each house truss) |
| blinders as fixtures: warm multi-cell units on the house trusses and the portal, facing the house | **have** (class `blinder`, 8 units on the house: a pair on the portal, one at each end of the three house trusses) |
| camera: cut, creep, presets | have; a shot list per section is the planner's job |

## 4. The grammar: how a show is composed from the map

The planner reads the map at six levels, top down. Each level decides something the level below
cannot override.

**Song.** An *energy class* from tempo, kit density, loudness and the song-level tags: *still*,
*slow*, *mid*, *fast*, *frantic*. The class sets ceilings and floors for everything else: how fast
a programme may run, how many laser mounts may be lit at once, whether strobes exist in this show,
how deep the pumps go, how often the camera cuts. This is the rule Prism could not meet and the
first thing the feel test (section 1, test 3) checks.

**Section.** One *look* per identity letter: a position set per role, a palette, a laser formation,
a family of motion programmes, a camera shot. The same letter wears the same look every time it
returns, and its *n*th return grows it: more elements, wider spreads, faster programmes, brighter,
with the last chorus the fullest. Intros are still. Bridges and breakdowns subtract: fewer
elements, no chases, movement held. Endings wind down and keep one gesture in reserve.

**Phrase.** Within the section's look, each lit role runs one motion programme per phrase, from
the family the look allows, at a speed the energy class and the bar's subdivision set. Development
introduces one element or one variation per phrase, and positions change on phrase boundaries (a
sweep arriving on the phrase's downbeat), so a sixteen-bar section is four scenes inside one frame, not
one scene held. The turnaround (a repeated melodic phrase before a section change) is a cue point. (The
first target show's lesson, 2026-11-08: a section whose programmes ran unchanged for sixteen bars read as
repetitive to the owner however legible its look; the phrase rule is not optional.)

**Bar.** The pulse layer, following the drummer: the pumps decay from the kick lane's own hits (on 1, 1-and,
3, 3-and in a pop-punk verse, not four even pumps; syncopated where the kick is), scaled by their velocity, and the
accents land on the snare lane's hits; the hats set texture on the grid, the subdivision sets pattern speed (the
first target show, 2026-11-08: a grid pump on a song whose kick is not on the quarters pumps on the snare's beats
and reads as unmusical). The gaps are cue points too: where the voice is silent for a beat or two the accompaniment is
exposed, and a small sequence there (single beams firing one mount at a time on the eighths) plays the
music the ear is hearing; the vocal lane's rests find them (the first target show, 2026-11-08).

**Beat.** Arrivals, accents, bumps. Every mechanical move lands on a beat.

**Moments.** Entrances bring an element in on their bar. Dropouts and stops go still: hold the
aim, kill the pulse, dim to the section floor, or black out for the stop. Density and gear changes
switch programme speed. The climax (the loudest dense section) is the drop: the sections rising
toward it are builds that tighten and brighten over their length, the last beat before it is a
hole, and the downbeat snaps everything in from pre-positioned heads, with a strobe or a blinder on
the first drop and fast movement on the second, never the same twice.

**Dosage** is a ledger per song: strobes, blinders, full-rig laser moments and blackouts are
counted, and the energy class says how many the song may spend. Rarity is what makes them land.

**Determinism** holds: two plays of a track are the same show; the seed reaches structural choices
(which programme from a family, which element enters first, the ballyhoo's order), never timing.

## 5. The feel mapping

A first cut at what each energy class permits. The numbers are for argument; the taste rule says
dosage is measured on the library.

| class | examples | programme speed | motion | lasers lit at once | strobe | pumps | camera |
|---|---|---|---|---|---|---|---|
| still | Someone Like You verses | one move per phrase or none, and slow sways some of the time (five degrees over four to eight bars, never in the breakdowns) | holds, slow creeps, a single sweep, slow sways | the piano's (or the lead instrument's) part on one mount, very dim, one beam per note by pitch (keys), low in the verses and over the crowd in the choruses (with no lasers at all the owner found Someone Like You "a little too still"; a second mount as a canopy read as a lattice) | never | shallow or none, following the players (the piano's and the voice's note onsets where there is no kit) | one creep per section, every cut a quick dissolve |
| slow | Losing My Religion, Once Upon a Time | one move per 2 bars, positions changing on the four-bar half-phrase | sweeps, slow waves, a beam stepping along a fan on the kick; the lead's part note by note where it leads, and where it only accompanies another pattern from the same music (the voice's melody, the kick), never the same beams flaring over and over (the owner, Losing My Religion 2026-11-08) | one or two mounts, three in the last chorus | never | shallow, on the kick lane's hits, with the snare and the crashes accenting: wherever the kit plays the rig plays it, even in a slow song (the owner's first watch) | a creep per section, every cut a dissolve |
| mid | Children (the golden reference), One, Amaranth verses | one move per bar, positions on the phrase, the laser formation changing every four bars where the groove runs long | waves, crossings, chases; where the kick drives and the lead only repeats, a beam stepping along a fan on every kick; the lead note by note where it leads; one slow motion carried through a beatless passage (Children's fans descending over its 29-second opening) | half the mounts (three), all six on two full moments (the drop's first bars, the climax); never into the lens or from deck height into the crowd (the owner, Children 2026-11-08) | the climax only (Children: the roll's last two beats into the drop), one blinder hit | medium, on the kick lane's hits | creep per phrase, cut per section; hard cuts where the beat arrives, dissolves in the dark passages |
| fast | Amaranth chorus, Get Lucky, Sk8er Boi, Sandstorm | one move per beat on the fast roles; in an electronic track the four-bar phrase (a crash on each) the unit of change | ballyhoos, can-cans, beam chases, fly-outs; the lasers moving one or two mounts at a time, in turn by phrase, the others lit with their beams stepping (Sandstorm 2026-11-08: lasers lit and still for many bars do not do much, always moving is too much); a song's signature sound a gesture of its own | most mounts | builds and drops, and hits on the kit where the drums play alone (the owner, Sk8er Boi 2026-11-08); with the drop grammar in an electronic track: a run on every riser, the drops each their own treatment | deep | cuts on section changes |
| frantic | Becoming Insane | sixteenth-rate on lasers and intensity, beat-rate on heads; the half-phrase the unit of change inside a drop | everything, in rotation, four bars at a time with stillness between: lasers out at and over the audience (fans dipping toward the crowd, windmills, two-bar stares into the lens, staggered arrivals), the tunnel of spinning cones four bars at most; on the deck's lasers one small motion at a time (a walk, a fill, a slow one-way turn), never waving back and forth (the owner, Becoming Insane 2026-11-08) | all mounts on the drops, two at most before the first drop and in the builds (the drops bring the lattice) | drops (each drop its own treatment: strobe and blinders, fast movement, everything), plus one strobe run per build | deep, on the kick lane's hits (four on the floor and its rolls) | cuts on drops, creeps between, dissolves in the dark passages; the low and crowd cameras on the biggest moments |

Palette temperature comes from the tags as today (warm, cold, dark, electric, mono, hot); the
energy class adds saturation and contrast: still shows are near-monochrome, frantic ones two-tone
or rainbow on the lasers.

## 6. What the rig must add

*Landed 2026-11-08, all eight items* ([rig/README.md](../rig/README.md), "The show language"): the proof is
`rig/cues/showcase-language-house.json`, Amaranth's bars 34-49 on the house written as four looks, eighteen
programmes and six sections with every control below at least once (`?scene=house&sheet=showcase-language-house&track=amaranth`,
captures `rig/spike/language-*.png`). Measured on its button bar with everything lit, the strobes and blinders
steady and the wall lighting the haze: **7.05 ms of GPU at the 480 grid** (118 cone lights, 280 laser beams; 6.54
ms without the wall's light) against the 11 ms budget. The three older house sheets play unchanged (a golden
dumped from the code before this work holds every pair at eleven song times) and the default scene's captures
stayed byte-identical. The one thing left short of the list: a laser ring takes the fan's beam count, so a 24-beam
ring is the densest cone; `LASER_MAX_BEAMS` stayed at 24, which was enough.

Grouped by what unlocks the most, all cheap for the engine (76 laser beams cost 0.5 ms; shapes
are CPU-side arithmetic on the existing per-pair tracks).

1. **Per-beam laser control:** an intensity mask per beam (the single-beam, beam-chase and
   fill-in effects), a ring layout (beams on a cone around the axis, with a radius) and a roll
   angle (spinning fans), and animated per-beam tilt offsets (liquid sky). These are the owner's
   named asks and the biggest visible gap.
2. **A shape engine for heads:** sine and saw on pan, tilt, zoom and intensity, with speed in
   beats, size, and phase across a cluster's members, so a wave, a circle, a can-can or a
   ballyhoo is one cue with a duration, not a chain of aims. Shapes ride on the base position the
   job gives, so they re-centre anywhere. The slew gates still apply to the composed motion.
3. **`strobe`** as an action on any selector (rate, duty, beats), and **chases** with an order
   (linear, odd/even, inside-out, random, mirrored) on any cluster, generalising `texture`.
4. **Two jobs:** `blinder` (aim at the active camera) and `focus` (a named point in the air).
5. **Colour chases** and a rainbow across a cluster's heads; a colour chase along a laser fan.
6. **Two fixture classes placed on the house:** `strobe` (white, rate and duty, a bar across the
   portal and cells on the house trusses) and `blinder` (warm, broad, into the house from the house
   trusses and the portal), with their own slots in the froxel pass and the per-tile cull.
7. **The LED wall as a display and a light:** a pixel-programme system with a text renderer (artist
   and title, any string), the map's envelopes and loudness as EQ bars, the decoded mix as a
   waveform, geometric programmes, a kick field and a beam mask; `wall` cues name a programme and
   its parameters; the wall's average colour and brightness feed the haze as an area light.
8. **Looks and programmes in the cue sheet:** a sheet may define named *looks* (a position set per
   role, a palette, a laser formation, a wall programme, a camera shot) and named *programmes*
   (a motion shape with its knobs) once, and a section invokes them with a growth factor. This is
   how a chorus wears the same look every time, how a hand-written show stays writable at whole-song
   length, and the shape the planner's output takes; the rig expands them into today's cues.

## 7. What the planner must add

1. The song's **energy class** and the ceilings it sets.
2. **Looks per identity letter** with growth on return, subtraction on bridges, stillness on
   intros, wind-down on endings.
3. A **programme library**: the motion shapes of section 3 keyed to role, energy class and
   subdivision, emitted as the rig's cues.
4. **Moments into events**, the climax, the builds, the drop treatment, and the dosage ledger.
5. A **camera shot list** per section, intentional about the extreme angles (the truss close-up,
   the crowd looking up): a show built as a good laser show reads from any camera, and the extreme
   shots are spent like strobes, rarely and on purpose (the owner, 2026-11-08).
6. **The wall's content** as part of the show: the title card at the start and the end, a programme
   per look, EQ or waveform where the section calls for it, never dominating. The title's face comes from the
   song's vibe: the table "Title faces by vibe" in [rig/README.md](../rig/README.md), read from the map's
   `character.song_tags` (genre first, then mood and energy); a marker scrawl for pop-punk, a calligraphic serif
   for a ballad, a tall condensed face for frantic electronic, a stencil for metal, Roman capitals for the
   symphonic and orchestral.

**Decided 2026-11-09: how the planner is built** (the owner, after the six target shows; decisions 14 and 15):

- **A library and rules, not an AI director.** The six judged sheets are distilled into a library of looks,
  programmes and treatments (an intro, a build and its hole, a drop and its growth, a breakdown, the voice's gaps,
  the lead's keys layer, a signature gesture, the outro), each tagged by energy class, role and function. The
  planner's rules (the grammar of section 4) pick, adapt (palette, growth, the seed) and sequence them for a new
  song. Deterministic, offline and fast, and every piece is something the owner has approved. An AI pass can be
  added on top later without throwing anything away; it would need an API key and the network at import time and
  cost per song, which is the player's decision.
- **The song reading comes first.** All six target shows had to re-map their song by ear because the map was wrong
  where the show needed it: verses and choruses under one identity letter, Sandstorm's grid in the intro and the
  breakdown, Children's breakdown at double time, the piano and the mandolin labelled a guitar, Sandstorm's booms
  with no lane. Each sheet's `song_map` (with its `ledger` and `shot_list`) is the answer key: the reading is
  measured against the six before any show is written from it.
- **Rules read the lanes at the bar, not only the labels** (the owner): what plays in each bar (the kit or not, the
  voice or its gap, the lead alone or under the band, the loudness and its slope) decides the bar's treatment
  whatever its section is called; a section label is a hint. **Level rules** trigger moments from the signal
  itself: the waveform or the loudness crossing a threshold, a surge, a fall to near silence, a lane entering or
  leaving.
- **What the planner must find on its own** (a detector each, the six songs its labelled examples): the energy
  class; phrase boundaries; the lead instrument and where it leads rather than only repeats; the voice's gaps; the
  builds, the hole and the drops; the signature sound; the passages where the grid cannot be trusted (beatless or
  wobbling).
- **Judged in two stages.** Automatically: the reading and the plan against each golden sheet (section boundaries,
  the class, the drop bars, the lead, the dosage counts). By eye: the planner's show beside the hand-written one in
  the show picker on the six songs, then on tracks it has never seen (One, Amaranth, Get Lucky, In Da Club, Once
  Upon a Time and the Vagrant Story opening are analysed already). **The bar for v1 is a good first draft** (the
  owner, 2026-11-09), not a match for the hand-written shows.
- **Variety across songs:** borrow motions and structure from the library, never a whole look; the palette, the
  laser formations and the wall's programmes come from the song's tags and its seed (the track's hash, as the
  generative wall does).
- **Scope of v1:** the house, and everything the target shows use: lasers, heads, strobes and blinders, the wall
  (the title face by vibe, programmes per look), the camera. The old planner's plumbing stays (map loading, the
  grid, the seed, binding by role); its show-writing layers are replaced.
- **No hand editing in v1.** A generated show is regenerated, not edited. The show picker lists generated shows
  beside the hand-written ones, labelled as generated and stamped with the show version.
- **Order:** the song reading against the answer keys; the library distilled from the six sheets; the rules that
  pick and sequence; side by side on the six songs; the unseen tracks.

**The song reading, built 2026-11-09** (`planner/src/reading/`; [planner/README.md](../planner/README.md), "The song
reading"): a pure function of the map that reads, per bar, the kit, the voice or its gap, the lead alone or under the
band and whether it leads, the density, the loudness and its slope; above that the grid's trust, the energy class,
sections with a function (intro, verse, chorus, bridge, build, hole, drop, breakdown, break, instrumental, outro) and
a letter with its return count, phrases, the lead and the voice's gaps, level moments, and a signature candidate. The
six sheets' song maps are its answer keys (`planner/answer-keys/`), scored on times: the class right on all six, the
lead on all six, drops 0.98, builds 0.95, holes 0.88, functions 0.83, boundaries 0.74, voice gaps 0.95, the grid's
trust 0.66, returns 0.47 (the weakest: what sounds alike is not always what wore one look; 0.61 since step 3), 0.84 overall. The owner
checked it in the viewer on One, Sk8er Boi, Get Lucky, Amaranth and Once Upon a Time: the boundaries mostly right and
the labels not, so verse and chorus are now told apart where the voice sings by two votes of three (its register, two
to eight semitones over the verse in most sung songs; its density, the chorus singing more notes a bar; and the map's
own label as a hint, never alone; loudness does not separate them), and the reading gained `instrumental` and
`bridge`; the owner's notes are point checks (20 notes, 96 % of the noted bars read as said), met by rules, never by
editing the output. **The owner's verdict: a good first draft.** One
analysis change came of it, at the owner's go-ahead: the map's `sub` lane (schema 1.1, docs/SONG-MAP-SCHEMA.md), the
mix's 20-60 Hz onsets with how long each rings, so Sandstorm's booms have a lane of their own.

**The library, built 2026-11-09** (`planner/src/library/`; [planner/README.md](../planner/README.md), "The show
library"): the six sheets distilled into 27 looks, 82 programmes, 20 laser formations, 22 wall programmes, 15 laser
step cycles, 8 motifs, 9 sweeps, 5 drop identities and 36 treatments (passages from the dark title stage to the last hit, three drops each its own
treatment, the breath and the hole as moments, and six layers: the voice's gaps, the voice's line, the lead's keys only
where it leads, the kit's hits, the signature, the development of a long passage).
Looks are curated data (a frame per role), programmes small generators with class tables and the tempo, treatments code
that writes a passage from the reading's bars; every entry is tagged by class, function and the reading features it
needs, and names the sheet and the look, programme or bars it came from. The library is written against 19 roles bound
through the scene file's new `cast` block, never the house's cluster names; the palette (a family from the tags, a
colourway and a few degrees from the seed, one axis for the quiet classes and a pairing per look for the frantic), the
laser formations and the wall's programme come from the song, so no look is borrowed whole (a test holds that a target
song re-expressed with the library wears none of its sheet's colours). The proof: every entry binds on the house with
no warning at every class it allows; every section of the six answer keys is expressed with a library treatment, every
programme feature and look of the six sheets is covered; deterministic per seed. The showcase is a reel over Amaranth
(`?scene=house&sheet=library-showcase-house&track=amaranth`), the treatments one after another with the transport naming
each.

The owner's looks at the showcase the same day: the colours muddy (gold read brown; the palette rebuilt, the dream
colourway the pick for Amaranth), the camera cutting just after the lights (a shot list: cuts with the lights or not at
all), and Prism's lasers more varied than ours, though our adherence to the music is better. So the lasers now move as
Prism's did, on these rules: each mount keeps its own clock (the deck every eight bars, the stage every four, the house
and the walls half a phrase later, the high fans every two), at most the class's one or two mounts feature at a time
with a step cycle (three to six distinct poses on the kicks, onward, never back and forth) or a gesture, the rest step a
beam on the kick, and a featured mount comes home to its look; the song's motif opens every chorus and drop, growing
with each return and backwards on every other; a mount gathers and pops on a drum fill and blooms where a part comes
in. The per-pair aim patterns of the rig (a comb, a serpent, a chevron) wait for the owner's word after this.

The owner's watch of that pass: "definitely looking better", but still no sweeps across the stage, and many lasers that
stand still and only turn on and off; big motions, with movement and with light crossing the stage, would be good for
moments. A second read of Prism (docs/LESSONS-FROM-V1.md, "What Prism's show vocabulary had that Refract's does not")
found the family that says exactly this, which the owner had signed off there: travelling motion, a change whose time
is a function of its place. So the library has sweeps: the scissor (every fan of a row swinging through its mirror),
the wipe (the light crossing the stage head by head while the fans splay), the collide (two fronts meeting on a point,
the last pair landing on the downbeat), the sunrise (the rig filling from the floor to the roof), the roll (a wave down
the room truss by truss) and the scan (a pass through the lens, a drop's and rare). They land at the phrase turns of a
chorus, a drop or an instrumental, one a phrase at most, taking turns, each the other way round on its next use, counted
in the ledger. The sweep tour plays each one both ways (`?scene=house&sheet=library-sweeps-house&track=amaranth`).

The owner's watch of the sweeps: decent, except that the lasers crossing the screen from the sides read as chaotic and
hide the picture (to come back to). Before more library work the rig took the two additions the rest of Prism's list
leans on (rig/README.md, "Row patterns and beam sets"): an aim's shape along a row of heads (a criss-cross and its
other phase, a travelling wave, a frozen scatter, a twin focus, tilt profiles) and a mask that says which beams of a
fan are lit, stepped on the drummer's hits. The library's formations, cycles and drops are to be built on them next.

Built on them the same day: a criss-cross, a travelling serpent and twin knots as step cycles; the zipper and the
storm (scatters resolving to a point) as sweeps; the fan's lit beams stepping on the kick in turn with a stepping
beam; rows of spots playing a comb, a serpent or a scatter for a phrase; and five drop identities, so that a song's
drops are different pictures and not one look grown: the cage (standing columns, a black sky), the storm, the flood
(sheets and blades), the needles (hairlines from the roof) and the scan (the stage's fans through the lens), the
tunnel staying the second drop's. The drop tour plays each (`?scene=house&sheet=library-drops-house&track=amaranth`).

The owner's watch of the drop tour: "we're making good progress, feels like there's more variety now". Three notes,
taken as rules (planner/README.md, "The owner's watch of the drop tour"): fans from the roof must not hold still (they
turn slowly while they back); large groups of lasers must not snap (a look's fans travel to it over two beats, a
sweep's group moves take a beat or more); and the side walls' lasers, which cross the screen and hide the picture, are off
(the owner's decision after seeing the rest: "we'll keep the side-wall lasers off"). The roof's emitters are in frame only in the wide shot, so a picture that lives up
there is seen from it.

The owner then asked for travel from one side of the stage to the other through the aims themselves, which the mirror
rule had kept to brightness ("i like the left to right travel"). docs/TASTE.md is amended: the aim may be lopsided
while a travel is in flight, and every pair is mirrored again when the front has passed. The rig runs such a front
member by member (`left-right`, `right-left`), and the library's zip, wipe and a new diagonal use it. Prism's beam
length was not carried: a beam runs until it hits something (the owner's own rule).

Last of the day, development inside a long passage (Prism's owner's own idea there): at the phrase turns a row of
heads steps back as another comes in, a row joins where the music has grown, a supporting row has two bars of its own;
how much light there is still follows the music. A layer, so the rules may use it or not.

And the camera: it pushes in through a build and pulls back as the drop lands (Prism's two in-shot moves), within what
the rig's camera speed allows; and a section whose light hangs mostly in the house, which only the wide shot frames, is
shot wide.

The small things left on Prism's list went in last: the stab (a mount's fans snapping out on the downbeat and easing
home), a hero and a halo inside each drop identity, a colour flip late in a long busy passage, the wall lifting with
the motif's steps and on a drop's hit, and a drop landing a few degrees off level before the pull-back levels it.
What was not carried is in docs/LESSONS-FROM-V1.md.

**The owner's verdict, 2026-11-09: a good first draft** (after the reel, the sweep, drop and development tours and the
rig's patterns proof: "it's looking pretty good", "feels like there's more variety now"). Step 2 is done; the
rules that pick and sequence the library for a whole song are step 3.

**The rules, built 2026-11-09** (`planner/src/rules/`; [planner/README.md](../planner/README.md), "The rules"), on the
owner's decisions for step 3 and the defaults the owner accepted. The planner reads only the song (the honest test:
never the answer keys or the hand-written sheets, never an entry because it came from the same song). It joins the
reading's sections into passages where one look would be worn over them, gives each a treatment by its function (a
return keeps its treatment and grows, the seed breaks ties, neighbours never share one, the nth drop its own), lays at
most two layers on each by its needs, budgets the dosage per class and minute from the six sheets' ledgers (the drops
first, the level rules last, so a surge never stacks on a drop's strobe), spends the crowd camera once on the climax's
middle phrase as every sheet did, and writes the show. Generated shows are built on demand, never committed: the
picker's "Generated" heading lists every analysed track, the dev server writes the show with the current planner, and
the seed (the track's hash by default) is on the transport to try another. Three things came first. The reading's
returns, its weakest score, went from 0.47 to 0.61 (the turns return by function, a run of builds is one climb, a drop
returns at a lower bar). The muted gold the owner saw muddy to brown on the first showcase (an amber at hue 28) is out
of every family: a hue in the gold band is drawn as a cream or peach tint. And the tags are read on how far a song
stands out over the score most songs get, so every analysed song reads its family and its title face as the tables
mean (Amaranth the Roman capitals, Children dream). The automatic judge against the six sheets: boundaries 0.78, drops
0.95, returns by the look worn 0.52, dosage beside each sheet's ledger; every analysed track plays with no warning.
The unwatched library pieces (the camera's moves, development, the stab, hero and halo, the flip, the wall's lifts, the
roll) are judged inside the generated shows.

The owner's first look (Sk8er Boi, the same day): "a little boring so far", and other seeds gave "a very similar
result". Rules since: the seed draws among the treatments written for each function (it had only broken ties, and lost
them), a generated show's palette is lively (every look of the busy classes its own pair, the two hues seventy degrees
apart, never one pair all song), and the heads' colours turn at every eighth bar of a long passage, the first Sk8er Boi
target show's rule that the phrase is where the content changes.

The looks after that (2026-11-10), each a rule (planner/README.md, "The rules"): the motion scheme (every passage driven
by its class, function and level; no laser fan holding still; idle heads shaped by phrase; the lit lasers handing over
every fourth bar), the whole song from the top (the lead-in before the first beat), the wind into a hole or a break,
melodies by time where a part cycles a few notes and by pitch where it varies, played as single beams with the rest of
the fan dark, the kit's entry, pulse and machine-gun runs, solos on the floor lasers, and a new motion: the voice's
glide, the heads following a ballad's voice from pitch to pitch, slowly, toward the coming notes (the rig's `path`
shape). **The owner's verdict on step 3, 2026-11-10: "i think we can call that good for now"**; Becoming Insane's last
drop "is also really good. its one of our best tracks". The broader questions the watches raised are below
("Remaining questions" 3-8).

The owner's second look (Amaranth and Sk8er Boi, the same day): the seeds much better, but "most of the song is
relatively static as far as rotation and motion goes ... a much more dynamic and lively design scheme". Measured, the
generated Amaranth stood still for three quarters of the song, and the hand-written sheets were little livelier, so the
bar is past them. The motion scheme since: every passage gets a drive from its class, its function and its level; the
lasers feature more mounts on quicker clocks and no backing fan holds still (it turns, or ripples, while its beams
step); the heads' idle rows take shapes phrase by phrase; a hard-driven passage lands a sweep every fourth bar. Sk8er Boi
now stands still 14 % of the song (its sheet 47 %), Amaranth 25 % (76 % before).

**The palette drawn by the seed (2026-11-11).** Shown the seven families as swatches, the owner: "these color palettes all
look pretty similar" (every hue full colour at much the same lightness, and the same cyans and pinks in most of them), and
proposed that the seed decide the colours, with looser rules avoiding certain combinations; and later the same day, "the
rules are less important when we're not locked in to a specific palette per ... genre". A generated show now draws its
palette: a key hue anywhere on the wheel, the song's tags tilting the odds (half of them at most) toward their families'
regions; a harmony scheme (mono and white, analogous, complementary, split-complementary, triadic, tetradic), the quiet
classes fewer hues and the busy more; and a style of lightness (full colour, full with pale tints, white-led with one
accent). The standing rules hold (no saturated gold; a look's two hues seventy degrees apart; the quiet classes on one
axis), and avoid rules are checked on every draw: no olive drawn dim, no two colours too close to tell apart, no red and
green at one weight, some contrast, a deep night never brown, and none of the club's warm colours for a song the guitars
make rock (the owner on Blackstar: "not a disco song"). The families stay as presets for the tours and the target
re-expressions, whose colours the owner judged. The swatch page, `rig/palettes.html?track=<slug>`, shows 48 seeds at a
glance (planner/README.md, "The drawn palette"). **The owner's verdict, the same day, after the swatches and seeded shows
of Blackstar, Sk8er Boi and Children: "Looks good".**

## 8. How we judge, and the order of work

The judge is the owner's eye on real tracks, against the five tests of section 1. The three
**benchmark tracks** are chosen for how differently they feel: **Someone Like You** (still),
**Sk8er Boi** (fast), **Becoming Insane** (frantic), with One and Amaranth as the mid cases
already on the rig. All three are analysed (`maps/`), their decoded mixes are in the work dir, and
the rig plays any of them by slug.

The planner is gated behind **hand-written target shows**: once the rig has the vocabulary of
section 6, one show per benchmark track is written by hand, whole song, as looks per section and
programmes per phrase, and judged. If a hand-written show with this vocabulary looks like a polished
show, the planner's job is defined (reproduce that craft from the map) and the three sheets are its
golden references. If it does not, the vocabulary is still short and no planner work would have
fixed it.

1. This document, decided (section 9). Done 2026-11-08.
2. Rig: section 6 in full (per-beam lasers, the shape engine, strobe and chases, the two jobs,
   colour chases, the strobe and blinder classes on the house, the wall as a display and a light,
   looks and programmes in the cue sheet), with the Amaranth showcase extended to use each new
   control, benched with everything lit against the 11 ms budget. Done 2026-11-08 (section 6's note).
3. Hand-written target shows for Someone Like You, Sk8er Boi and Becoming Insane on the house,
   judged by the owner against the five tests. **Sk8er Boi written 2026-11-08**
   (`rig/cues/target-sk8er-boi-house.json`, `?scene=house&sheet=target-sk8er-boi-house&track=sk8er-boi`;
   [rig/README.md](../rig/README.md), "The target shows"): nine looks, sixteen sections, the three choruses one
   look at growth 0, 1 and 2, the dosage ledger at one strobe run, one blinder hit, one hole and two full-laser
   moments, the title in a display face (Kristen ITC, a marker scrawl, the owner's pick of five rendered at the
   LED resolution), benched at the drop under the budget. **The owner's first watch (2026-11-08):** coherent, the
   sections had their identities (tests 1 and 2 pass by eye), but repetitive inside the long sections and the laser
   fans "wiggling"; the sheet was rewritten the same day with the phrase as the unit of change (positions change on
   phrase boundaries, programmes rotate, the lasers change formation every phrase and enter mount by mount, a colour
   trade on the hook's call and response, a convergence over the pit on every chorus's fill bar) and the fan pulse
   taken off the lasers (on a laser it swings the aim on the beat). **The second watch:** "much better", and the
   ask for embellishments: hits on the drum fills with strobes or lasers; so the kit got a punctuation layer (the
   strobe cells on every beat of the drums-alone breaks and on the stop's snares, beam strobes on the lit fans over
   every fill, a double-level landing after mid-section fills, a second blinder hit at 111), and the ledger grew
   accordingly for this fast song. The owner also found the aerial camera unreadable (dark floor and crowd, the
   trusses under the lens: "a weird clipping angle"), so the guitar break is shot wide; the preset waits for a lit
   ground plane. **The third watch:** "pretty solid", with room to use the music more: single-beam sequences on
   the guitar licks, "a '1 and 2 and' here and there". The guitar lane is straight eighths in the map, so the
   sequences follow the voice's gaps (the two silent beats that open every verse phrase, the open beat 2 of some
   lines) and the intro riff's sixteenth figure: three single beams from the house trusses firing front to back.
   The owner then allowed asymmetry as a sequence (decision 9) and pointed at the `other` lane for the riffs: its
   high register carries the lead guitar's answers in verse 2 and the bridge, and they now run across the stage on
   the portal-top fans, left to right and back; bar 73's drums-out pause takes beat hits before the cones return.
   **The fourth watch:** the wall may lead the pre-chorus (decision 10), and the verses were still not landing, so
   they were rewritten from scratch on the kit: the pumps follow the kick lane (1, 1-and, 3, 3-and, velocity-scaled)
   instead of the grid, the house trusses flash on the snare lane's hits, the hats run across the stage, the legs
   trade sides, and the lattice over the heads is built truss by truss over the phrases. Every pump and snare accent
   in the show follows the kit now. **The fifth watch:** that was the same design with changes; the owner wanted a
   different flavour for the verses, and staccato lasers where a lane does something uncommon relative to the
   bars around it. The verses are now a backlit silhouette (dark in front of the band, white thrown from upstage
   through the portal toward the house on the kick, the legs flashing the snare across the room, the frame's ghost
   as thin shafts, no laser on steadily), colour arriving with their growth (white, warm, red), and the staccato
   lasers are red bursts gated from dark on the bars a lane's sixteenth pattern departs from its neighbours'.
   **The verdict (the sixth watch): good enough for now, with room for improvement; the show stands as the fast
   class's golden reference and the branch goes to main.** The learnings are listed in [rig/README.md](../rig/README.md),
   "The target shows" (the phrase as the unit of change; the pulse layer on the kit; hits on the kit; staccato on the
   uncommon bars; asymmetry as a sequence; a different flavour means new geometry and palette; dynamism over density).
   Next: Someone Like You, which follows the voice and the piano rather than a kit, then Becoming Insane.
   The same day the owner asked for a face per song's vibe: candidates for the ballad, the frantic track and the
   rest of the library are rendered in `rig/spike/target-fonts-*.png` and the picks tabled in
   [rig/README.md](../rig/README.md), "Title faces by vibe". Writing it asked two small things of the rig, now in: a
   programme may fire n bars into a section (`"name@n"`), and growth moves programme speeds in octaves so a grown
   wave or chase stays on the beat grid. A finding for the analysis side: the map's identity letters lump the
   verses and the choruses as B, so the letters alone cannot carry the section-to-look rule of section 4; the
   labels and the loudness can. Someone Like You and Becoming Insane are next.
   **Someone Like You written 2026-11-08** (`rig/cues/target-someone-like-you-house.json`,
   `?scene=house&sheet=target-someone-like-you-house&track=someone-like-you`; [rig/README.md](../rig/README.md), "The
   target shows"): the still class, the harder half of the feel test. Ten looks (intro, verse, pre-chorus, the breath
   bar before a chorus, chorus, the turnaround, the bridge, the hush, the build back, outro), seventeen sections, the
   three choruses one look at growth 0, 1 and 2 blooming over two bars rather than snapping, the verses at 0 and 0.5;
   one axis of colour from candle amber to warm white with white only where the bridge drops the colour out; no strobe,
   blinder, chase, can-can or ballyhoo anywhere, so the dosage ledger is empty but for the crowd camera once; the
   title in a calligraphic serif (Gabriola, the vibe table's face for a ballad). The map has no kit, so the rig's
   `follow` takes any lane the map carries hits for, a pitched lane's note onsets with a chord folded into one hit: the
   piano's arpeggio shimmers the frame's columns, the voice's syllables breathe the wash on the singer, and the hush's
   sparse chords each lift the deck line and let it fall. The phrase is still the unit of change at this pace (the pipes
   open over a phrase and land wide on the next, lean out over the heads on the third; an element enters every two bars
   in the build), and the gaps are the cue points (the breath bars dim and hold, the halt in the bridge leaves the voice
   in one light, the final chord gathers the columns at a point in the air over the crowd and fades over a ring-out the
   rig now plays to the track's end). **The owner's first watch:** "not bad... but it's a little TOO still"; very dim
   lasers playing the whole piano part, asymmetric; a brighter title; the rings on the wall bland; and a quick
   dissolve rather than a jump cut, which in a dark song reads as a bad lighting jump. So the rig gained a `keys` laser
   mask (a lane's notes played by pitch on a cluster laid out as one keyboard across the stage from the audience's left
   to its right, each note one beam, decaying or held), a `roll` wall programme (the voice's melody line over the
   piano's notes scrolling past a playhead) and camera cuts that dissolve (the outgoing shot drawn live into a spare
   target and mixed in after the tone mapping); the piano's part now plays on the deck-edge laser Vs through the whole
   song, very dim, brighter where the voice rests, its chords held as constellations in the hush; the title card is at
   twice its level; the choruses' wall is the roll; every cut dissolves over 0.35 s. **The second watch:** "the piano
   line is nice"; it should rise from the deck to over the crowd for the choruses, the voice on the wall seemed to
   advance after the note rather than on it, two of the wall's changes (bars 8 and 60) were abrupt, and the spots
   wanted "a slow wave or sway sometimes... very slow moving and hypnotic". So the keys play over the crowd from the
   portal top in the choruses (the five projectors splayed into one fan across the house) and hand back to the deck
   between them; the voice's lane was measured against its stem (within about 20 ms, not late), and the fault was the
   roll lighting a whole note at its onset, so it now draws like a pen at the playhead; the wall's programmes
   crossfade, each at its own level; and slow pan sways, tilt waves and a slow halo run on a few clusters in the
   verses, pre-choruses, choruses, the build and the outro, the turnaround, the bridge and the hush held still.
   **The third watch:** "this is looking pretty good"; a bright flash on the wall at bar 7 (between the title running
   out and the verse's frame starting, the renderer fell back to its procedural pattern at the title's level: an
   ended programme now leaves the wall dark), and "the LED wall should generally be brighter, without having too much
   emitted light" (TASTE.md amended: every wall level of the sheet two to three times higher, every `light` lower).
   Benched at the last chorus at 6.62 ms of GPU. **The verdict (the fourth watch): good enough for now, "its pretty
   good, and we learned some new techniques"; the show stands as the still class's golden reference and the branch
   goes to main.** The learnings are listed in [rig/README.md](../rig/README.md), "The target shows" (still is not
   stasis; the lead instrument's part as a keys layer; growth as a change of place; slow sways some of the time; the
   wall's content is the song, bright with little light, crossfading; measure before fixing timing; dissolves in a
   dark song; no quoted lyrics). Next: Becoming Insane, the frantic class.
   **Becoming Insane written 2026-11-08** (`rig/cues/target-becoming-insane-house.json`,
   `?scene=house&sheet=target-becoming-insane-house&track=becoming-insane`; [rig/README.md](../rig/README.md), "The target
   shows"): the frantic class, the top of the energy scale. The map's sections were too coarse to write from (one `inst`
   section from 0:40 to 3:35), so the song was mapped by ear from the stems: four builds, a fake that lands on nothing, a
   thirty-one-bar sung climb that lands on the heavy guitar alone, and three drops worn as one look at growth 0, 1 and 2
   with a different treatment each (the strobe and the blinders; fast movement; everything, landing on beat 3 out of the
   snare roll). Fifteen looks each with its own geometry and palette; the guitar's riff, the synth's runs, the arpeggio,
   the voice's melody and the chugs played on the lasers note by note; the pumps on the kick lane; restraint before the
   first drop (two laser mounts at most, no strobe); the title in Agency FB bold. **The owner's watches:** "a very strong
   contender", with lasers wanted from the stage pointing out at and over the audience, moving and rotating, the spinning
   cones at the camera never too long, a look at the old app's motions (Prism was all laser heads, so its whole motion
   vocabulary was laser motion; the staggered arrival came from it), the beams found leaving the fixtures a third of a
   metre off their lenses and a pair's laser roll unmirrored (both fixed in the rig); then "the best version yet", with a
   photo of flat wide laser emitters from the ground (the rig gained light blades), more lasers moving, more beams per
   note where an instrument plays alone, and the wall's melody line found zigzagging through a lane that doubles itself;
   then the deck's lasers wanted animated where they sat still, and then not waving back and forth but one small motion
   at a time (a walk, a fill, a slow one-way turn), the blades drawn as two laser edges with a fill between; and a dark
   stage until the show starts. **The verdict (the fifth watch): "pretty good", ready to merge, with work left on the
   deck and floor lasers' variety.** Benched at its busiest bars at 7.62 ms of GPU. Against the Beat Saber lanes,
   afterwards: they agree with the map by ear almost boundary for boundary (the fake at 122 has one event in the whole
   bar). Findings for the analysis side: the coarse sections; the kick lane missing kicks the stem plays (27, 49-51,
   81-82); the vocal lane doubling at the octave. With the three target shows done, step 3 is complete: the planner
   (step 4) has its golden references for the still, fast and frantic classes.
   **Losing My Religion written 2026-11-08** (`rig/cues/target-losing-my-religion-house.json`,
   `?scene=house&sheet=target-losing-my-religion-house&track=losing-my-religion`; [rig/README.md](../rig/README.md), "The
   target shows"): a fourth show and the first on a fresh song, the slow class (the quietest master of the set at
   -13.7 LUFS, a seven-LU range with no drop, a lean kit), written from the first draft with what the three golden
   shows taught rather than from any of their sheets. The map's sections were coarse (every verse, chorus and the bridge
   one identity letter, the second chorus eight bars early), so the song was mapped by the chords, the voice's rests and
   the stems. Seven looks on one palette axis from night to candle; the mandolin's part note by note where it leads, its
   answers over the crowd in the voice's rests, the refrain on single beams by pitch, a spotlight on the singer for every
   sung note, the tom pickups as single-beam runs, the deck's lasers in a new formation every section. **The owner's
   watches:** "pretty good", with not enough action on the drum beats (the kick, the snare and the crashes now each
   drive something wherever the kit plays) and the LED wall needing many more options so that no two songs wear the same
   ideas (the wall gained nine programmes, each from something the map carries, and this show wears six of them); then
   "looks pretty good", with the floor lasers flaring the guitar's repeated eighths judged repetitive (the lead now plays
   only where it leads; under the voice a beam steps along the deck's fans on the kick and the high truss draws the
   voice's melody). **The verdict (the third watch): good enough, like the other three.** Benched at its busiest bars at
   6.41 ms of GPU. No Beat Saber lanes exist for this song and none were fetched. Findings for the analysis side: the
   coarse sections; the guitar lane carrying the mandolin and the acoustic guitar together as chords; the vocals'
   entrance a bar early.
   **Children written 2026-11-08** (`rig/cues/target-children-house.json`,
   `?scene=house&sheet=target-children-house&track=children`; [rig/README.md](../rig/README.md), "The target shows"): Robert
   Miles's dream-trance instrumental, the first trance show and the mid class's golden reference (133 bpm, a plain
   four-on-the-floor, terraced dynamics with no drop above the groove's plateau). The map's sections were coarse and its grid
   starts at 29.8 s and wobbles through the breakdown, so the song was mapped by the stems, the kit and the riff's lane, the
   sheet opens on lead-in bars (the rig's `withLeadIn`), and nothing beat-counted runs across the wobble. Thirteen looks; the
   piano's riff note by note only where it leads (alone, under the bass's tide, high over the house in the breakdown, split by
   register in the climax, from the deck in the outro), a beam stepping on the kick where the groove runs long, one change on
   the lasers every four bars; the opening one slow descent of the portal-top fans; eleven wall programmes. **The owner's
   first watch:** the deck's sheets leaning toward the crowd were cut off (from the deck's height the over-crowd job ends 4 m
   out at the crowd's front face) and the fans staring into the lens looked cut off (the haze grid starts 2 m in front of the
   lens); both fixed by measuring where the beams end and how near the lens they pass, which the test now holds for every lit
   laser; the chords wall programme dropped. **The verdict: send it to main.** The owner's next ask: a render-quality pass on
   the haze, the bloom and the lasers. Findings for the analysis side: the coarse sections; the grid at double time and
   wobbling inside the beatless breakdown (36 real bars on 45 grid bars); no grid before 29.8 s; the piano labelled a guitar.
   **The render pass (2026-11-09, rig/README.md "Render quality"):** the glow steps the owner saw at bar 107 were the haze
   structure clamping to clear air, not the grid (the laser cull, the near slices and the 2 m near plane measured and ruled
   out); five options built and shown one by one: Neutral tone mapping (ACES whitens saturated laser colours), a one-LSB
   dither, a soft bloom, thin-line AA on far cores and the soft structure. The owner turned all five on (decision 13).

   **Sandstorm written 2026-11-08** (`rig/cues/target-sandstorm-house.json`,
   `?scene=house&sheet=target-sandstorm-house&track=sandstorm`; [rig/README.md](../rig/README.md), "The target shows"):
   a fifth show, the owner's ask for a trance or techno song, the fast class with the drop grammar of electronic music. The
   map's grid was wrong in the riff-only intro and the kick-less breakdown, so the sheet carries its own (`grid`: a steady
   136.07 bpm fitted to the drum stem's kicks, a five-beat bar at the radio edit's splice), and the song was mapped by ear
   from the stems. One idea developed rather than Becoming Insane's many: one drop look at growth 0, 1 and 2, one palette
   (sand and storm), the riff always on the lasers (its repeated note stepping a beam along the fans, its turn by pitch), the
   rolls an event each, the wall generated from the track's own seed. **The owner's watches:** the song's signature sound (a
   double boom ringing a bar and a half) did nothing, the breakdown's big booms were missed, and the show was static for its
   energy, lasers lit and still for many bars not doing much, with the question whether the rig wants more laser heads: the
   signature got a gesture of its own used nowhere else, the booms climb through the laser mounts, the house gained a
   laser bar (eight heads along the deck front) and every lit laser moved; then the energy was right but slightly too much,
   always spinning and moving, and some beams stopped in mid-air (the crowd's undrawn box): the motion went to one or two
   mounts at a time in turn by phrase, and the beams were kept above the heads. **The verdict: done for now.** The owner
   ruled that keeping lasers above the heads is not the right fix (decision 12). Benched at its busiest bars at 7.41 ms of
   GPU. Findings for the analysis side: the grid in the intro and the breakdown, the splice, the meaningless sections, the
   kick and hat lanes hearing the breakdown's bass line, the signature's booms without a lane of their own.
4. Planner: section 7 as decided 2026-11-09 (a library and rules; the song reading first), judged against the six
   target shows and then on tracks it has never seen. The song reading built and judged a good first draft the same day (section 7, "The song
   reading, built 2026-11-09"); the library distilled from the six sheets built the same day (section 7, "The library, built
   2026-11-09"), with Prism's laser variety (clocks, step cycles, a motif, event gestures, then the sweeps) after the
   owner's first looks;
   the owner judged the library a good first draft the same day; the rules that pick and sequence it are next.
5. The library pass: the ten tracks, the dials moved by eye.

## 9. Decisions (2026-11-08)

The owner's answers to the draft's open questions.

1. **Hand-written shows first.** Step 3 above is the gate.
2. **Reference material: shared choreography data over videos.** The owner would rather study
   layouts that exist for known songs against the tracks themselves (mp3s bought or owned) than
   watch video. What exists is in "Reference choreography data" below.
3. **All of the laser gaps**: ring and cone, single-beam masks, liquid sky, spinning fans.
4. **New fixtures are welcome** wherever the rig has a gap: strobes and blinders are placed on the
   house as classes, not faked on the spots.
5. **Camera:** build it as a good laser show and it reads from any angle; be intentional about
   when the camera uses the extreme angles such as the truss close-up.
6. **The LED wall is part of the show the algorithm writes:** text (artist and song name at the
   start, possibly periodically or at the end), EQ levels, waveforms, geometric designs.
7. **Benchmarks:** Someone Like You, Sk8er Boi, Becoming Insane.
10. **The wall may lead a scene** (on the Sk8er Boi target show, the same day): where a passage's content is the
   display (the waveform under the quiet pre-chorus, a title card) the wall may be the brightest thing in the
   frame; everywhere else it never dominates. TASTE.md amended.
9. **Asymmetry as a sequence** (on the Sk8er Boi target show, the same day): a brightness sequence may run across
   the stage left to right or answer one side with the other; the pairs' aim stays mirrored. TASTE.md amended, the
   rig's `left-right`, `right-left` and `sides` chase orders.
11. **The wall can be generated** (the owner, 2026-11-08, after the generative showcase): the seed decides the wall like
   everything else, the same seed the same scene and different seeds different ones; the default seed is the track's own
   hash; one weave style per song; frantic designs for the builds and the drops.
12. **A laser never ends in mid-air** (the owner, 2026-11-08, on the Sandstorm show): a beam ends on something visible or
   leaves the view. Lasers pointed down at the crowd are wanted (otherwise the show is mostly lasers pointing up); the
   crowd's box, which stops a beam without drawing it, is to be fixed in the rig so a low beam visibly lands on the crowd.
   **Fixed in the rig on 2026-11-09** (rig/README.md, "Lasers land on the crowd"): a beam stops on the drawn heads (not on
   a box up to 0.22 m above them) and lands as a dot in its colour with the heads around it lit, a fan as a row of points;
   the laser cores are hidden behind the crowd and the stage's solid things, so a beam from the deck into the front row
   no longer shows over the crowd from the house. For a sheet this means: a beam aimed down at the crowd now reads as
   landing, and every target show is checked for a beam in mid-air (rig/src/crowd.test.ts). From the deck's height the
   over-crowd job still meets the front row 3.7 m out, at chest height, and from the house cameras the front rows now
   hide it: a deck fan meant to be seen over the crowd must climb (the Children finding stands). Sandstorm was aimed low
   again the same day at the owner's word ("Yes, aim it low"): its portal-top fans come down on the back of the house and
   the laser bar skims the front rows.
13. **The render-quality options are on** (the owner, 2026-11-09, shown each one beside the stock look: "Yes, all five"):
   Neutral tone mapping instead of ACES (saturated laser colours keep their hue), a soft bloom, a one-LSB dither, thin-line
   AA on far laser cores and the soft haze structure (never clear air, so a laser's glow does not step where it crosses a
   void). No measurable GPU cost. `?post=off` is the look before them (rig/README.md, "Render quality"). Temporal haze
   (accumulating the haze grid over frames): not now, the owner judged the look "quite good" without it; revisit only if
   the beam-edge zipper bothers them on a watch.
14. **The planner is a library and rules** (the owner, 2026-11-09): the six judged sheets distilled into looks,
   programmes and treatments, picked and sequenced by the grammar's rules; no AI director in v1 (section 7).
15. **The song reading first, and rules that read the lanes** (the owner, the same day): the planner's reading is
   measured against the six sheets' song maps before shows are written from it; a bar's treatment follows what plays
   in it whatever its section is called, and level rules (the waveform or the loudness crossing a threshold) trigger
   moments.
16. **The album art on the wall** (with the owner, 2026-11-10, for the wall's third set): (a) *local files only*: the
   picture embedded in the audio file, else `Folder.jpg`, `cover.jpg` or Windows Media Player's `AlbumArt_*_Large.jpg`
   beside it, copied into the gitignored work dir as `<slug>/cover.png`; no online lookup (a player setting later). Six
   of the twelve analysed tracks have art; without it the cover's entries simply do not fit and nothing else changes.
   (b) *Style*: straight on the title card at the start and on the last hit at the end; elsewhere two-tone, recoloured
   into the show's two current colours so it never fights the lights; or the source of a pattern (a kaleidoscope
   sampled from the cover, tiles flipping on the kick); the square cover centred at full height (144 x 144), its sides
   the cover's colours blurred outward, mirrored copies, or a generative programme continuing, picked by look. (c) *How
   often*: rare, like a motif: the title card, the end, at most one slow push-in during a breakdown, and the
   cover-sourced patterns in the seeded pool. (d) *No palette steering*: the cover's colours do not change the show's
   palette for now. The art never enters git, nor any capture of it; tests use synthetic images. Built the same day
   (rig/README.md, "The wall's third set and the album art"; planner/README.md, the same).
8. **After the vocabulary merged** (839c37e, the same day): the blinders look fine as placed and powered;
   the wall at 16 pixels per metre reads smooth and impressed the owner; the title's font is plain for a
   music show, so the title card gets a display face with some character, chosen per look, and the
   hand-written shows pick it. The strobe brightness and the wall light's cap are still unjudged.

## Reference choreography data

Professional tour show files are never shared, but three kinds of hand-authored, song-specific
light choreography are public, and two of them are data we can lay beside our own maps.

- **Rock Band's VENUE track.** Every official song carries a hand-authored lighting and camera
  track: lighting calls per section (`verse`, `chorus`, cool and warm loops, `stomp`, `strobe_fast`
  and `_slow`, `searchlights`, `sweep`, `blackout`, flares, `silhouettes`, `frenzy`, `dischord`,
  `harmony`, the big-rock-ending calls), keyframe advances, and camera cuts keyed to the song. The
  authoring rules are documented by the community (the chart-format reference, the VENUEGEN tool).
  The game's own tracks are not extractable without the game files, but the *grammar* is public and
  is the closest thing to a published "lighting calls per section" language; custom charts with
  fan-authored venue tracks exist for many pop songs.
- **Beat Saber lighting events.** Each map carries a lighting lane per beat: light groups on, off,
  flash and fade, ring spin and zoom, laser speeds, and, in the newer format, grouped events. The
  official maps are authored by the studio; community maps on BeatSaver are authored by mappers,
  some by hand and some by auto-lighters (which we would exclude). The lane is plain JSON keyed to
  the song's BPM, so a map for one of our benchmark tracks can be aligned to our beat grid and drawn
  in the viewer as a lane next to our sections, moments and planner lanes: a beat-resolution record
  of where a human put the flashes, the fades and the stillness. The vocabulary is small (it is a
  five-group rig with rings), the timing craft is the point.
- **xLights and Tesla light-show sequences.** Holiday and car light shows for pop songs, shared on
  xlightsseq.com and the lighting forums, often view-only. Timing craft again, no stage vocabulary.
- **Laser shows.** Pangolin ships hundreds of free shows programmed to popular music inside
  QuickShow's cloud library; whether they can be read without Pangolin hardware is to be checked.
  Song-specific timecoded show files are not sold openly; vendors sell generic cue packs.

**Done 2026-11-08 for two of the three benchmarks** (the owner's go-ahead: "grab the beat saber maps,
though not sure it will be a one to one"). `analysis/scripts/import_beatsaber.py` reads a map zip,
finds the constant offset between the map's audio and ours by matching its notes to our kick and snare
onsets, and writes `maps/<slug>.ref-lights.json` (the event lane on our clock, no audio); the viewer
draws it as one lane per light group plus the ring and laser-speed controls (the `reference` checkbox),
and the info panel lists the bar's reference events. The zips stay in the work dir
(`Refract-work/reference/beatsaber/<id>/`).

| track | map | mapper | events | offset | notes matched | drift |
|---|---|---|---|---|---|---|
| Sk8er Boi | BeatSaver `3f38` (Expert) | Joetastic, 4290 up / 105 down | 1410 | -1.94 s | 55 % within 40 ms (72-77 % per quarter) | 40 ms over the song |
| Becoming Insane | BeatSaver `c3db` (Expert+) | Rexxz, 291 up / 52 down | 13794 | -1.86 s | 35 % (27-47 % per quarter; synth lines, not kit) | none |
| Someone Like You | none exists on BeatSaver (Adele's ballads are rarely mapped; `Hello` by LoveLessDark is the nearest ballad, a different song) | | | | | |

A second Becoming Insane map (`b44f`, JohnnyDee, 138 bpm, 258 s) is a different edit and matched 8 %; it
is not imported. First reading of the Sk8er Boi lanes, counted per section: the map lights the same way
in every section, about two fades per bar on each of the five groups alternating the map's two colours,
the rings spinning once a bar from the intro to the outro; only the pre-chorus is treated differently
(the centre and ring groups dropped out, nine laser-speed changes against one or two elsewhere). It is a
beat-keeping show, not a crafted one, which is itself a finding: a top-rated map does not meet the
recurrence-and-growth test of section 1, so these lanes are a timing reference (where a human puts the
hits and the drop-outs), not a model of structure. The Becoming Insane lanes (13794 events) are not
read yet.

**Rule (the owner, 2026-11-08): the reference lanes are a verifier only, never an input.** The planner, the
rig and the hand-written target shows are built from the song map alone; the lanes are looked at afterwards,
to compare where a human put the hits with where ours fall. The final product will not have them, so nothing
that builds a show may read `maps/<slug>.ref-lights.json`.

## Remaining questions

1. ~~**Looks and programmes in the cue sheet** (section 6, item 8)~~ Adopted and built 2026-11-08: a sheet
   defines `looks` and `programmes` once and a `sections` list invokes them with a `growth` factor; the rig
   expands them into flat cues at bind time, and flat cues keep working beside them (`rig/README.md`, "Looks,
   programmes and sections"). The target shows are written in this form.
2. ~~Beat Saber maps for the three benchmarks~~ Fetched 2026-11-08 for Sk8er Boi and Becoming Insane
   (above); none exists for Someone Like You.

**From the owner's third look at the generated shows (2026-11-10), for the main discussion** (the planner's own notes
from the same watch are rules now: planner/README.md, "The owner's third look"):

3. **More LED wall patterns** ("i think that we need to have a lot more LED patterns"). The library had 22 wall
   programmes (walls.ts) over the rig's wall renderer; more means new rig programmes (rig/src/wall.ts) and their entries
   in the library's pools. **Built 2026-11-10** (branch `claude/wall-patterns-art-1fb333`; done 2026-11-11, below):
   nineteen rig programmes in three kinds and the album art (decision 16): seeded geometry (contour, halftone, twist,
   rose, circuit), the music drawn (shapes, ribbon, tide, constellation, booms, heartbeat, harp), the title's moments
   (letters, marquee, byline, echo), the cover (the title card's cover first and beside, a two-tone push-in, a
   kaleidoscope and tiles from the cover); 42 library entries tagged by class, function and need in the looks' pools;
   two looks of a show never wear the same picture where the pool offers another, and the voice's piano roll no longer
   covers a build's wall (it had taken 243 of the generated shows' walls over seven seeds; now 116). The wall tour:
   `?scene=house&sheet=library-walls-house&track=one`. **The owner's first watch, 2026-11-11**: "these are looking
   pretty good, we can include most of them unless i indicated that they were actually not good"; liked most ("great
   for a melody" the constellation, "pretty cool, good matching to the drums" the heartbeat, "looks pretty awesome"
   the cover pushing in); the halftone rested ("not that great"); the circuit and the booms only for songs that read
   electronic ("won't fit some songs"; the booms "very big and didn't match the music that great", now smaller and on
   the strong booms); the ribbon tied to the voice's notes ("it wasn't super clear what drove this one"); the cover's
   tiles finish their flips. The rules are in rig/README.md and planner/README.md under the third set. **The owner's
   verdict, 2026-11-11, after those changes: "Send back to main".**
4. **New big laser patterns for the top truss** ("while the spinning top truss lasers that point at the camera are
   cool, i think we should come up with a couple more patterns there that are big and dynamic, but are different, cause
   that gets overused"). The rules now rotate the backing among a turn, a sway, a ripple and a nod; new big designs
   beyond the existing gestures, formations and sweeps are library (and perhaps rig) work. **Built 2026-11-10/11** with item 6
   (planner/README.md, "Laser emitters on the centre truss and the side pillars, and the big designs"): four big designs on
   the roof's lasers and the new mounts, each taking a whole phrase of a driven chorus, drop or instrumental in turn with the
   backing's turn, sway, ripple and nod (the curtain, the crossfire, the web, the orbit), and a drop on them (`crossfire`);
   the emitters tour in the picker's library tours. **The owner's watch (2026-11-11)**, the emitters tour and then Children's generated show: "i think these were a
   great addition"; the orbit at Children's bars 80 and 185 "was awesome, that's a really good move and transition ... the
   rest are good too, but that was a stand out, especially with where it hit in the song". **Verdict: good, back to main**
   ("lets send this back to main"). Rules from it: the four designs stand as built; a design that grows over its phrase and
   lands where the song turns (the orbit: one beam, then the row, then the pillars, two phrases into a big passage) is the model
   for the next ones. Open, item 9 below: the centre truss's lasers pointing down.
5. **A higher-fidelity crowd** ("can we make a more high fidelity crowd that looks more like a sea of people instead of
   like a bumpy landscape? ... watching Get Lucky ... a lot of sweeps of the crowd that make it more clear what it
   looks like"). Rig rendering: the crowd's geometry and how a beam lights it (rig/README.md, "Lasers land on the
   crowd"); a GPU budget question for the bench. **Built 2026-11-11** (branch `claude/crowd-sea-94edb0`; rig/README.md,
   "The crowd as a sea of people"): decided with the owner, instanced low-poly figures in place of the noise lumps, a
   head on shoulders and a body varied in height, width and lean, and no separate arms in this first pass ("lets make
   the base models without separate arms first, just to test and keep it simpler, and then we can see if we want to test
   that"); about 3800 of them, packed at the rail and looser at the back; beams land on the figures' shapes; the crowd
   bobs on the kick lane's hits, lifts a little on the drops and sways a degree at rest. About a third of a millisecond of
   GPU; the owner raised the budget the same day ("we can probably go to 12 or 13 ms as the target"; docs/RIG-DESIGN.md).
   **The owner's first watch, 2026-11-11: "i think it looks great".** For a sheet this changes nothing: a beam aimed at
   the crowd lands on whoever it meets (the laser bar's low fans in Sandstorm now meet the front row's heads 2.5 to 4 m
   out, the figures standing from 4.2 m), and the crowd's motion follows the map, not the sheet. **The arms**, tried at
   the owner's word the same day ("lets try it, but be ready to revert. it looks quite good now, so if we get this right
   it'll be good, otherwise we won't keep it"): three in ten raise their hands on the drops, held up or pumped on the
   kick, and beams land on them; **the owner's verdict: "Keep them"** (2026-11-11). The rule for raised arms, from their
   first shape (straight tubes leaning 25 to 50 degrees read as a heap of sticks): near upright, bent at the elbow, a fist
   at the end, no lighter than the clothes need.
6. **Laser emitters on the centre truss and the side pillar trusses** ("there are no laser emitters on the center truss
   nor the side pillar trusses, so the lasers only come from above or below, never straight ahead or from the sides of
   the stage (separate from the side-wall lasers, which were too unclear)"), as Prism had. What it takes: new laser
   clusters in rig/scenes/house.json, their cast roles (planner/src/library/cast.ts, the house's `cast` block), the
   looks and formations that light them, the sweeps' and cycles' role lists, and the rig's bench and crowd landing for
   the new beams. **And the roof lasers' visibility** ("the roof lasers are also so far above the scene and spread out
   that in many of the camera views, we actually can't see the majority of them ... we should time camera 1 to go with
   those when they are the main focus"): the shot list goes wide where under three fifths of a look's light is framed,
   but it weighs only the look's own levels, not the mounts a passage features or brings in by programme; which lasers
   carry a passage, and where the cameras sit, belong with the new emitters. **Built 2026-11-10/11**: the owner confirmed the
   places on captures (a row of five laser heads standing on the mid upstage truss, one on each portal leg at mid height;
   rig/scenes/README.md, `laser-mid`, `laser-pillar`), cast as `centre-lasers` and `pillar-lasers`; the generated shows bring
   them in (the hand-over, the designs, the drop); and the shot list of the generated shows weighs what carries a section (the
   mounts a passage brings in or moves, not only its look's), with a design the roof carries seen from the wide shot for its
   phrase. The target shows and the committed tours are unchanged. The owner's watch and verdict: item 4 above.
7. **Telling guitar solos from instrumentals** (the same watch): the rules give an instrumental the lead's treatment
   where the reading says the lead leads for half of it; a solo detector in the reading (register, density, the lead
   alone over the band) would make it surer. **Built 2026-11-10** (planner/src/reading/solos.ts; planner/README.md,
   "The song reading" and "The rules"): a solo is a part's own line over the band with the voice out, its upper notes
   over its ceiling under the voice, wider and busier, not repeating its bar; One's four solos and Sk8er Boi's guitar
   break read, its riffs and every other song's instrumentals do not. The rules give a solo its own passage, the lead's
   treatment and the floor's stabs on its own lane. The owner's look, 2026-11-11 (One's solos, Sk8er Boi's break, In Da
   Club read as mid, Get Lucky): "they all looked pretty good, i think we can lock this in".
8. **Noted**: Sk8er Boi's drop at 104 "looks awesome now though, so much good action and dynamics" (seed 4564); and "the
   sequence at bar 90 of becoming insane is REALLY good" (2026-11-10: the second drop, the tunnel, on the track's seed);
   and "the last drop in becoming insane is also really good. its one of our best tracks" (bar 220, drop.everything). And
   (2026-11-11) "Becoming Insane is REALLY good, I think our best work is on the 'frantic' songs".
9. **The centre truss's lasers pointing down** (the owner, 2026-11-11, on the emitters tour: "i didn't see the center truss
   lasers pointing down very often, which could add more of another dimension. just something to consider as we build these
   out"). The centre row can: its own `floor` comes down onto the middle of the house and its `at-stage` onto the deck in
   front of it (rig/scenes/README.md, `laser-mid`); today the hand-over brings it in over the crowd, the designs aim it ahead,
   up or at a point in the air, and only a cycle or a sweep may take it lower. A design or a hand-over aim that brings it down
   is for the next pass of designs. **Built 2026-11-11** (branch `claude/centre-lasers-down-da3634`; planner/README.md, "The
   centre row pointing down"): measured as the rig plays them (`rig/scripts/centre.ts`), the generated shows lit the row 0 to
   17 % of a song and pointed it down never. Now, only where the rules drive a passage: the hand-over brings it in pointing
   down two passages in three (onto the middle of the house where the passage is driven hard, onto the deck in front of the
   band where it is driven gently, every third straight out as before); two down designs that grow from one beam of the
   centre head, as the orbit does, take a phrase where the song turns (the `cascade`: one beam tipping down onto the back
   rows, the row joining, the landing line walking forward through the crowd to the rail and onto the deck; the `fountain`:
   a fan poured onto the deck turning like a wheel, the row crossing at one point, the pillars pouring in from the sides,
   the row opening out on the last bar), the phrase whose downbeat turns most or the passage's closing phrase, landing as
   the song moves on, beside the four designs, which keep their places; and a driven build lifts the row from the deck
   through the crowd to over the heads, landing on its last bar. The busy shows now point the row down 29 to 65 % of its lit
   time, three to ten times a song; the target shows and the committed tours are unchanged. The centre-down tour:
   `?scene=house&sheet=library-down-house&track=amaranth`. **The owner's verdict (2026-11-11), after the tour and the
   generated shows: "looks pretty good, lets wrap that up"**; the moves stand as built, and the branch goes to main.

## Sources

- James L. Moody, "Approaches To Cueing The Music With Concert Lighting", ProSoundWeb (2013):
  https://www.prosoundweb.com/pro-production-approaches-to-cueing-the-music-with-concert-lighting/
- Mike Sessler, "Story Telling: Production Lighting To Match The Arc Of A Song", ProSoundWeb:
  https://www.prosoundweb.com/story-telling-production-lighting-to-match-the-arc-of-a-song/
- Rob Sayer, "Concert Lighting Programming", On Stage Lighting:
  https://onstagelighting.co.uk/band-lighting/concert-lighting-programming/
- "Kinetic Festival Lighting Without Chaos: Movement Cues for Drops", Ticket Fairy:
  https://www.ticketfairy.com/blog/kinetic-festival-lighting-without-chaos-movement-cues-for-drops
- Steve Lieberman interviews on EDM festival lighting (Chauvet Professional, Miami New Times):
  https://chauvetprofessional.com/news/steve-lieberman-inspired-light/
- grandMA3 manual, phasers (effects as steps with phase across fixtures):
  https://help.malighting.com/grandMA3/2.1/HTML/qsg_phasers.html
- Avolites Titan manual, the shape generator: https://manual.avolites.com/docs/effects/shape-generator/
- Pangolin, beam shows and the types of laser shows: https://pangolin.com/types-laser-shows
- LaserFX, beam effects and the laser show FAQ: https://www.laserfx.com/FAQ/FAQ2.html
- Starshine, laser effects guide (fans, tunnels, grids, starbursts, audience scanning):
  https://www.starshinelights.com/blogs/news/laser-effects-guide-laser-array
- Learn Stage Lighting, how to program lasers to blend or lead:
  https://learnstagelighting.com/blog/how-do-you-program-lasers-to-blend-in-with-your-show-vs-being-the-centerpiece
