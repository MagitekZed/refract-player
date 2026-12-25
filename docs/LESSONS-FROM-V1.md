# Lessons from Prism (v1)

Prism (2026-07 to 2026-08, ~30k lines of TypeScript, Electron + React +
Three.js) built a virtual arena rig — a truss portal, a floor, an LED wall, 49
moving heads in 7 lanes — and choreographed it to a track from an offline
analysis. It reached a show that nailed song *structure* (drops, builds, role
assignment were owner-endorsed) and then stalled on *speed and weight*: a fast
song got a static show, a melancholy song got a busy one. The owner's own
verdict: *"we're kind of hitting a wall with what's possible with the current
way we've built things."*

This records why, so Refract does not rebuild the same walls. None of it is
owed; the only things carried forward are the taste rules and the four-stage
shape.

## Where the audio discovery hit the wall

1. **The signal model was curves and scalars; the show needed events.** The
   analysis produced 20 Hz band envelopes, 5 Hz stem loudness, half-beat
   kick/hat maxima, and song-level mood scalars averaged from 24 three-second
   patches. A lighting designer needs *who is playing what, when, how fast,
   how heavy*. The late-added stems tier (per-stem onsets, bass notes with
   pitch, vocal pitch) was the first move toward events and immediately became
   the most useful data in the app — but it was bolted on, and the harmonic
   stem never got pitch at all.

2. **Structure was a pile of heuristics, not a partition.** Section kinds
   (quiet/steady/build/drop) were loudness quantiles with by-ear constants, so
   a quiet chorus was misnamed by construction. Boundaries were a four-layer
   merge (impact cuts, loudness jumps, allin1 segments, windowed novelty)
   with a 3 s conflict radius, then re-split by a voice model. The stated rule
   "the partition is the product" was never what shipped.

3. **The structure model and the show disagreed about granularity.** The
   show's unit was the section; the music changes gear mid-section. A
   double-kick entrance the owner timed at 4:21 was measured at 4:31, and
   section granularity was proven *not* to be the cause — the statistic was
   per-section and per-mix. Pulse, weight and figure slots were all
   per-section constants and could not follow the music.

4. **The ML was weakest exactly where it mattered.** allin1's boundaries fell
   within half a second of Prism's own on 4 of 19 (Doomsday) and 7 of 25
   (Planet Hell) sections; its clustering collapsed whole songs into one group;
   its labels were wrong on validated passages. MusiCNN mood heads needed a
   threefold contrast stretch to be usable, `relaxed` was junk, and a calm
   track read as aggressive. The eval loop was sound, but it was calibrating
   heuristics one constant at a time.

5. **The pipeline could not be shipped.** The ML sidecar was a root WSL distro
   with a source-built `natten` pin, scripts embedded as string literals in the
   Electron main process and re-pushed on every launch, eight-minute per-track
   runs, and an unbounded demix cache inside the WSL disk.

The underlying cause, in Prism's own last document: the chassis made *section
kind* and *intensity* the load-bearing inputs, and every later musical fact
(stems, salience, pulse, weight) became another column decorating the same
background.

## Where the show grammar hit its ceilings

- **A scene was static pose keyframes; motion was, in the code's own words,
  "garnish".** A beam drawing a continuous path over eight bars was
  unrepresentable.
- **The coherence budget shaped the library.** 45 of 70 looks lit a single
  lane; non-drop sections ran 1–2 lanes of 7, drops ran 5–7, nothing between.
- **Punctuation was a switch statement of 14 hand-coded verbs.**
- **Byte-identical flag-off discipline froze the random draw order**, which is
  why 21 flags and 16 knobs existed — every feature was an A/B instrument.
- **Tempo was consumed exactly once** (a fallback clock). Brightness tracked
  the music tightly; geometry did not.

## What Prism got right (reference, not obligation)

- Offline analysis → deterministic plan → scheduled playback, cached per track.
- Beat-sacred arrival by lookahead plus per-class slew.
- A single motion governor as the choke point for every mechanical channel,
  with electronic channels (intensity, shutter) left instant.
- Mirror as structure (fused pairs, side-signed channels), not as discipline.
- Roles as evidence-scored with labels as priors; builds grown backward from
  payoffs; presence-honest silence.
- Separation cached by file identity, independent of the feature version.
- Truth sheets against real tracks with owner ✓/✗ marks; gates proven to have
  teeth; plumb-then-validate.

## The song map Refract builds instead

Every layer keyed to **bars**; sections become annotations over bar ranges.

| Layer | Content |
|---|---|
| Grid | beats, downbeats, meter, local tempo + confidence, explicit no-grid spans |
| Parts | separated stems, drums split into kit pieces; per part an event stream (onsets w/ velocity, notes w/ pitch+duration where pitched, level envelope) |
| Structure | bars → phrases → sections → song; section identity (same material); function labels as priors; boundaries from stems + embeddings, never loudness quantiles |
| Harmony | key, chords per beat, harmonic rhythm, modulations |
| Trajectory | per part per bar: density, subdivision, register, level, novelty; rolled up to loudness, weight, tension |
| Character | per-section embeddings from a music foundation model; zero-shot tags asked in words; priors for palette and vocabulary affinity |
| Moments | *derived* from the layers above: entrances, dropouts, fills, stops, gear changes, the drop, the climax |

Candidate models at the time of writing (verify in the pilot; several are
non-commercial licences, fine for personal use):

- Separation: BS-RoFormer / Mel-RoFormer or htdemucs_ft (4 stems) + a 6-stem pass for guitar/piano.
- Drums → kit pieces: a drum-stem separator feeding ADTOF (7-class extension, 2025).
- Beats/downbeats: Beat This!
- Structure: SongFormer (ASLP-lab, 2025–26, open, 0.7B).
- Notes: MuScriptor (2026, open weights) or YourMT3+.
- Character / similarity: MuQ, MuQ-MuLan.
- Loudness: BS.1770.

Pilot tracks, chosen because each breaks something different: **One**
(two songs in one, a double-kick gear change, a beatless foley intro),
**Becoming Insane** (16th synths over a quarter-note kick), **Losing My
Religion** (fast mandolin texture over a slow kit).

## What Prism's show vocabulary had that Refract's does not (second pass, 2026-11-09)

The owner, judging the library's showcase: Prism's actions and patterns were
more varied; Refract's adherence to the music is much better. A first read
of Prism's show code gave the library its per-mount clocks, step cycles,
motif and event gestures. This second read (its `poses.ts`, `figures.ts`,
`recipes.ts`, and the ratified records `docs/PATTERN-VOCAB.md`,
`docs/TRAVEL-MOTION.md`, `docs/MOVE-LIBRARY-ROADMAP.md`) lists what is still
missing, with where each would live here. Prism's rig was seven lanes of
laser-like heads composed on one flat plane; Refract's is a room of spots
and lasers, so some of this arrives changed.

**Taken into the library the same day** (planner/README.md, "The sweeps"):

- **Travelling motion**, a change whose time is a function of its place
  (Prism's Zipper, TowerFall, Collide, Sunrise, Diagonal; the owner signed
  off all five). Here: the scissor, the wipe, the collide, the sunrise and
  the roll down the room, which Prism's flat rig could not have.
- **The lens sweep and the crowd scan** of Prism's toward-camera family, as
  the scan: fans rising into the lens and on past it. Rare, a drop's.
- **A punctuation ledger**: sweeps and lens passes are counted for the
  rules to budget (Prism capped stares and washes at two a song, lens sweeps
  at three).

**Library work** (all built 2026-11-09: planner/README.md "A drop has an identity", "A long passage develops",
"The shot list" and "The last of Prism's list"; the staircase's stations are the step cycles' poses):

1. **Drop identities** (built). Prism's drops were five designed money-shots (Cage:
   uprights and a black sky; Storm: the rig re-scattering on the beat and
   resolving to one point each phrase; Flood: sheets and walls of light;
   Needle Rain: maximum density of hairlines from above; Scan: everything
   tipped at the lens), each with a hero core and a halo held under it,
   designed dark areas, and drawn without repeat within a song. Refract's
   three drop treatments wear one look. The owner asked for exactly this of
   Prism ("drops: wants variety, primary and secondary elements").
2. **Within-section development** (built: the trade, the entry, the feature; the midpoint texture flip not). Prism's long sections developed on an
   8 or 16 bar cadence: the trade (one element enters as another recedes, at
   constant energy, the owner's own move), a mini-showcase for a support
   lane, a midpoint texture flip. Refract's passages change lasers by clock
   but their heads and levels mostly hold.
3. **The stab and the staircase** of Prism's figures: a pose snapped out on
   the phrase and eased home; fans snapping among four fixed stations, a
   robotic scan. Both are step cycles here.
4. **The wall answering the motif**: a wall accent on the motif's statement
   and on drop hits (Prism's last polish item).
5. **Camera envelopes** (built: the push-in and the pull-back; cuts already land with the lights): a push in across a build, a pull back on the drop,
   cuts only through darkness. The shot list has creeps and cuts on the
   lights; the build and the drop are not yet special.

**Rig work** (6 and 8 built 2026-11-09 on the owner's word, rig/README.md "Row patterns and beam sets", and
used by the library the same day; the rest wait):

6. **Per-pair aim and tilt profiles** (built): the comb (zig, weave), the serpent
   and the chevron (a wave of aims along a row), the twin focus (two
   mirrored knots), the frozen scatter that snaps and resolves, and tilt
   profiles (dome, ridge, ripple, rake). Refract's clusters take one linear
   `fan`. Most of Prism's look names were these.
7. **Per-member stagger** (built 2026-11-09 as the `left-right` and `right-left` stagger orders, once the
   owner amended the mirror rule; the library's zip, wipe and diagonal use it): a front running left to right through the aims
   (the true Zipper and Diagonal). Refract staggers by pair, mirrored; only
   brightness can cross the stage one head at a time.
8. **Per-beam selection** (built): which beams of a fan are lit, not how many (the
   outer pair, the inner pair, split blades, gap combs), stepped on the
   drum pattern; Prism's "spoke language", the owner's own idea there. The
   rig's masks are all, odd, even, one beam, a chase, a fill, the keys.
9. ~~Beam length as a channel~~: not carried (below).
10. **A dutch roll of the camera** (the roll built 2026-11-09, on drop landings; the floor view shot not) (Prism's default, 0.08) and a floor
    view shot.

Not carried: fan-width breathing as a default verb (the owner called it a
lame go-to there), the pendulum (cut there), lateral camera angles (rejected
there for a flat stage; Refract's room is real and already has them), and
beam length (Prism's icicle stabs, length pulses and the "approach" of rays
growing toward the lens). Prism drew its beams as shapes with a length, so a
beam could stop in mid-air; a real beam runs until it hits something, and the
owner ruled exactly that here on the Sandstorm show ("we shouldn't ever have
lasers that end before they hit something"; rig/README.md, "No beam ends in
mid-air"). The owner caught the contradiction when it was proposed
(2026-11-09). What a beam's length honestly is in this room is where it
lands: a fan tipped down onto the deck is short, and lifting it walks its
landing out over the crowd to the back wall, which the library's rises, dips
and the scan already do.
