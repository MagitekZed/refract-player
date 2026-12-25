# The house rig

Design goals for Refract's rig, agreed with the owner on 2026-11-07 after the engine spike
([../rig/README.md](../rig/README.md)) and the look references ([LOOK-REFERENCES.md](LOOK-REFERENCES.md)).
This is the brief the rig is laid out from. The taste rules in [TASTE.md](TASTE.md) still bind.

## Decisions

- **One fixed house rig.** A tour carries one rig and the show varies by what it uses. The planner
  gets a stable vocabulary and the taste rules a fixed frame. The scene file (`rig/scenes/`) can hold
  other venues later; a club variant is a second scene, not a second design.
- **Arena scale.** Every reference is an arena or a festival: beams need length to read in haze and
  the crowd camera needs room to sit inside the lattice. The house grows around the spike's stage.
- **Clusters are the unit.** The scene declares named clusters: a fixture class, a count, a position
  on a structure, a mirror partner, and *jobs*, the families of aims the cluster exists for. The
  planner writes cues against cluster names and jobs, never positions; the rig resolves a job plus a
  spread into pan and tilt per head. "Many emitters in many directions" is a property of the scene;
  which directions a section uses is the planner's choice.
- **Symmetry by construction.** Left/right clusters are exact mirror pairs (the spike's pair model),
  centre clusters sit on the axis. Asymmetric shows come from which clusters are lit, never from
  where they hang.
- **Fixture classes in v1:** `spot` (cone beam, the workhorse), `beam` (narrow 2–4°, sharp shaft, the
  white lines in `floor-fans-red-white`), `wash`, `laser` (fan of up to 24 beams, per-beam colour).
  `strobe` and `blinder` joined on 2026-11-08 as the show language asked ([SHOW-LANGUAGE.md](SHOW-LANGUAGE.md)
  section 6): cone lights with their own class rows, placed on the house (the cluster map below); pixel-mapped
  trusses are still later. The beam class has no planner role yet
  (decided 2026-11-07 with step 4 below): the planner's vocabulary is one list for every scene and the
  default and club scenes have no beams, so a role would break their binding; the class's look is still
  unjudged; and the two beam clusters share only `cross-room`. It comes after the owner's eye on the
  house, entering the vocabulary after `towers` (`planner/README.md`, "The beam class"). *It has had two roles since
the planner was rebuilt on the library (2026-11-09): `shafts` and `house-shafts`, played in every generated show
(`rig/scripts/shafts.ts`).*
- **The crowd is rendered**, as a sea of people since 2026-11-11: thousands of instanced low-poly figures (a head on
  shoulders and a body, varied in height, width and lean), moving a little with the kick, hands going up on the drops
  (the owner, 2026-11-10, on Get Lucky: "a more high fidelity crowd that looks more like a sea of people instead of like a
  bumpy landscape"; the first pass judged on 2026-11-11: "i think it looks great"; the arms the same day: "Keep them"). Until then a dark mass with a little height
  variation, never figures. It gives scale, and it is what makes low beams over the heads read.
- **Budget: 12 ms of GPU per frame at p95, 13 the ceiling, at the finest froxel grid with everything lit** (the
  owner, 2026-11-11, as the crowd of figures was benched: "we can probably go to 12 or 13 ms as the target"; about 11 ms
  until then, the figure the measurements before that date are read against), measured on
  the headless bench at 1440p, against the 16.7 ms of 60 fps; the rest is reserve for the compositor,
  a shared GPU and the CPU side. The cost scales with *lit* lights, not placed ones (the light buffer
  skips zero-intensity fixtures), so a sparse section is cheap whatever hangs in the room. The 320
  grid stays as the reserve knob, and the engine lever that pays for the big rig is a per-screen-tile
  cull for the cone lights, like the one the lasers already have.

## Jobs

| job | what the beams do | seen in |
|---|---|---|
| `at-stage` | converge on the performer or the deck from wherever the cluster hangs | `subtronics-ceiling-lasers`, `armin-arena-lattice` |
| `over-crowd` | pass over the heads toward the back of the house, low or high | `brooklyn-mirage-haze`, `blue-lattice-ceiling` |
| `sky` | leave the frame upward through the haze | `festival-rainbow-fans`, `floor-fans-red-white` |
| `cross-room` | horizontal across the house, making ceilings and planes | `blue-lattice-ceiling` |
| `floor` | down onto the deck or the crowd | the spike's wash floor hits |
| `blinder` | every head into the active camera's lens, following its cuts within slew and its creeps (added 2026-11-08) | the chorus blinder |
| `focus:<name>` | every head and fan converging on a named point in the air the scene declares (added 2026-11-08; the house has `air-front`, `air-centre`, `air-back`, and since 2026-11-15 the beams' `air-knot`) | the crowd camera's convergence |

A cluster lists the jobs it can do; a cue asks for a job and a spread (fan weight), and the rig
turns that into per-head aims within the class's slew limits.

## The house

Strawman dimensions, to be tuned in the layout session: a room 48 m wide, 40 m deep (stage front to
back wall) and 18 m high; the stage portal as in the spike, 28 m wide and 11 m high, with a 14 m deep
deck; three house trusses over the crowd at a third, two thirds and the back of the house; side walls
with mid-height mounts; a front-of-house position behind the main camera. Camera presets: FOH wide,
crowd looking up, aerial, low stage, side; the creep and cut rules are the taste rules' own.

As built (2026-11-07): `rig/scenes/house.json`, with [../rig/scenes/README.md](../rig/scenes/README.md)
as the record of the final numbers and of every departure from the strawman below.

## Cluster map (strawman)

Heads first. Counts are per cluster; pairs are mirrored left/right.

| cluster | class | count | where | jobs |
|---|---|---|---|---|
| `deck-floor` | spot | 8 (4 pairs) | upstage line at deck level, beams rising | sky, over-crowd |
| `portal` | spot | 10 (5 pairs) | portal truss | at-stage, over-crowd, floor |
| `portal-wash` | wash | 8 (4 pairs) | portal truss | floor, at-stage |
| `mid` | spot | 8 (4 pairs) | mid upstage truss | at-stage, sky |
| `high` | spot | 8 (4 pairs) | high upstage truss | at-stage, sky |
| `towers` | spot | 8 (4 pairs) | portal legs, four up each | cross-room, at-stage |
| `portal-beam` | beam | 8 (4 pairs) | portal truss, between the spots | cross-room, sky |
| `house-a` | spot | 8 (4 pairs) | first house truss, over the crowd | at-stage, over-crowd, floor |
| `house-b` | spot | 8 (4 pairs) | second house truss | at-stage, over-crowd, floor |
| `house-c` | spot | 8 (4 pairs) | back house truss | at-stage, over-crowd |
| `house-beam` | beam | 8 (4 pairs) | house trusses a and c | cross-room, at-stage |
| `foh` | spot | 6 (3 pairs) | FOH truss behind the camera | at-stage |

That is 96 heads. The show language added two classes on 2026-11-08, as built in `rig/scenes/house.json`:

| cluster | class | count | where | jobs |
|---|---|---|---|---|
| `strobe-portal` | strobe | 8 (4 pairs) | a bar along the portal truss front, between the spots, facing the house | over-crowd, blinder |
| `strobe-house` | strobe | 6 (3 pairs) | a pair of cells on each house truss, facing the back of the house | over-crowd, floor, blinder |
| `blinder-portal` | blinder | 2 (1 pair) | the portal truss front at x +-7, facing the house | blinder, over-crowd, at-stage |
| `blinder-house` | blinder | 6 (3 pairs) | one 4-cell unit at each end of the three house trusses, facing the house | blinder, over-crowd, floor |

14 strobe cells (a 10 degree white beam at 2.5 of a spot's power) and 8 blinder units (a 70 degree warm cone at
4 of a spot's power), 118 cone lights in the froxel pass with everything lit. Lasers, each a projector fanning up to 24 beams with per-beam colour:

| cluster | count | where | jobs |
|---|---|---|---|
| `laser-top` | 5 (centre + 2 pairs) | stage top, portal truss | sky, over-crowd, at-stage |
| `laser-floor` | 4 (2 pairs) | deck edge at floor level | sky, cross-room |
| `laser-high` | 2 (pair) | high upstage truss, over the wall | sky, over-crowd |
| `laser-house` | 6 (3 pairs) | house trusses a, b and c, aimed back at the stage | at-stage, over-crowd |
| `laser-wall` | 6 (3 pairs) | side walls: mid height at two depths, low at the back | cross-room, over-crowd |
| `laser-foh` | 2 (pair) | behind the main camera | at-stage, over-crowd |

Twenty-five projectors, up to 600 beams: the owner's first note after the showcase tour of the spike's rig
(2026-11-07) was "more laser emitters", in more directions and more clusters, and lasers are the cheap
fixture (76 beams cost 0.5 ms). Directions are the point: every job has at least two laser clusters that can
do it from different places in the room. Set pieces: the LED wall upstage (and it lights the haze in
front of it), scenic covers on the house trusses, the crowd mass. The club scene swaps the wall for
an LED triangle and keeps a few clusters.

Cost, by the spike's measurements (about 0.09 ms per lit cone light at the finest grid, 0.5 ms per
76 lit laser beams, 0.7 ms for structured haze, about 0.8 ms of render): everything lit lands near
11 ms at the 480 grid before the cone cull, and well under it after. The bench is the judge.

## The LED wall, later

*Landed 2026-11-08* with the show language ([SHOW-LANGUAGE.md](SHOW-LANGUAGE.md) section 6, item 7): the three
items below are built as the `wall` action's `programme` (title, eq, waveform, geometric, kick, mask) at 16 pixels
per metre on the house wall, and its `light` (the wall's mean colour as three wide cones in the froxel pass,
0.5 ms of GPU at full); `rig/README.md`, "The wall as a display and a light".

Before that the wall was a placeholder: a 4-pixel-per-metre grid running one built-in programme (a band scrolling
up, optionally times drifting bars), driven by three numbers from a `wall` cue (intensity, one colour, a
pattern blend), capped so it never dominates, and lighting nothing. The owner likes the following as
things to consider and wants them built when the time is right, not before (2026-11-07):

1. **Pixel programmes** selectable from a cue and keyed to the map like the pulse layer: a kick-driven
   flash field, bars scrolling at the bar's subdivision rate, colour washes per section, a mask that
   reveals the beams rather than competing with them. The `wall` action grows a programme name and a few
   parameters; the structure layer picks programmes per section as it picks palettes.
2. **The wall as an area light**: its average colour and brightness fed into the froxel pass as a broad
   emitter, so a red wall reddens the fog in front of it and the upstage deck (`brooklyn-mirage-haze`).
3. **Content from the map**: the waveform, the kick lane, section identity letters as graphics, cheap
   once programmes exist.

Programmes and the area light touch the same renderer files as the house rig; they come after it.
*In scope since 2026-11-08:* the owner wants the wall to show text (artist and title at the start,
again at the end or between sections), EQ levels, waveforms and geometric designs as part of the show
the algorithm writes, and the wall to light the haze; the rig work is listed in
[SHOW-LANGUAGE.md](SHOW-LANGUAGE.md), section 6, with strobes and blinders as new fixture classes.

## Planner contract

- A cue names a cluster (or a mirrored pair, or a class-wide group), a job, a spread, an action and
  its parameters, keyed to bar and beat as now. Positions never appear in a cue sheet.
- The planner names **roles** (`truss`, `deck`, `floor`, `towers`, `wash`, `laser`), and the scene file's
  `roles` block says which of its clusters play each one (`rig/scenes/README.md`, "roles"); a scene
  without the block binds a role by a cluster or class of the same name.
- The scene file is the contract: the planner's names must resolve against it, and an unknown name
  (a role the scene does not map, a cluster it does not have) is an error listing the scene's roles and
  clusters. A cluster reached through a role that cannot do the job asked holds its aim with a warning.
- Jobs are the planner's way to ask for direction; the look layer picks palettes; the pulse layer
  picks patterns; the structure layer picks which clusters a section may use.

## Order of work

1. Scene file: the rig's layout as data, today's rig as `default.json`, a club example, the binding
   contract. Landed 2026-11-07 (`rig/scenes/`, default.json equal to the old literal rig by golden
   test and pixel-identical captures).
2. Per-tile cull for cone lights in the froxel pass, so the budget scales with lights per tile. Landed
   2026-11-07: 3.4 ms at the finest grid for 57 lights (was 7.2), 3.9 ms for 96, output byte-identical.
3. The house rig laid out from this document as `rig/scenes/house.json`, with the crowd mass, the
   beam class and the new mounts, benched with everything lit. Landed 2026-11-07: 5.5 ms at the 480
   grid with all 96 heads and 280 laser beams lit (11.6 ms with the cull off, 3.0 ms at the 320 grid);
   [../rig/scenes/README.md](../rig/scenes/README.md) records every change from the strawman above
   and its reason.
4. The rig plays planner output through the binding; the hand-written cue sheet retires. Landed
   2026-11-07: `?scene=house&track=one` plays `maps/one.cues.json` for the whole song on the beat grid
   of `maps/one.json`, in sync with the mix; the scene file's `roles` block maps the planner's six
   fixture roles to clusters (the house: `truss` to the portal and two house trusses, `deck` to the
   upstage trusses, `floor` to the deck line, `towers`, `wash` to the portal washes, `laser` to the
   stage-top, house and FOH mounts); the planner's poses are jobs and spreads (`job`, `fan`, `spread`),
   never pan or tilt, and its camera creeps name a preset and a fraction, never a position; the rig
   executes `accent`, `texture`, `preset` and the creep. The hand-written sheets open by `?sheet=` on
   the pilot-grid fixture they were keyed to (kept for them and for the golden test). Measured: **4.1 ms
   of GPU at the 480 grid** (3.7-4.1 over five takes at boost clocks) at One's heavy verse (66 cone lights
   and 174 laser beams lit, the planner's busiest frame on the house; `rig/spike/bench-house-planner.json`),
   against the 11 ms budget and under the everything-lit 5.5 ms, which re-takes at 5.5-5.6. Taking it
   exposed the card's 10 s boost-clock ramp, so the bench now waits for the GPU pass time to settle before
   timing a row and records the SM clock with it (`rig/README.md`, "The planner's show"). The beam class has no role yet
   (Decisions above). Not driven by the planner on the house: `house-c`, `foh`, the beams, the floor,
   over-the-wall and side-wall lasers.
5. The show language's rig vocabulary ([SHOW-LANGUAGE.md](SHOW-LANGUAGE.md) section 6, all eight items), so a
   hand-written show on the house can say everything section 3 lists. Landed 2026-11-08: per-beam laser control
   (masks, rings, roll, ripple, colours running), a shape engine for heads, strobe and chase actions, the blinder
   and focus jobs with three focus points on the house, colour chases, the strobe and blinder classes placed on the
   house, the wall as a display and a light, and looks, programmes and sections in the cue sheet. Proof:
   `rig/cues/showcase-language-house.json`, 7.05 ms of GPU at the 480 grid with everything lit (118 cone lights,
   280 beams, the wall's light), the default scene's captures byte-identical, the old house sheets unchanged by a
   golden. Next: the hand-written target shows (SHOW-LANGUAGE.md section 8, step 3).
