# Broad audit: dynamics, the rig's dials, the seed, and the quiet classes

*2026-11-11, after the reading fixes went to main. The owner's ask: "go broader with your improvement audit", with
five questions (brightness keyed on loudness, the rig page's sliders, global rules for dynamics, more variety from the
seed, library-wide improvements, "especially slower ones (since becoming insane is probably the best one so far)").
Nothing in the repo was changed by this audit; this file is the only addition.*

*The owner's reply the same day picked item 2 with item 3 ("Loudness and arc"), and added while it was being built:
**"i will note that i generally don't think that there are many areas where there is too MUCH going on, so we don't
want to skew towards making things calmer overall".** That overrules one reading in this audit. Sections 2 and 3
treat the sheets' darker quiet passages as something to match (quiet passages shedding rows, the light pulled down
before an arrival); the owner's eye says the generated shows are not too busy there, and the eye is the ground truth.
What was built only adds, at the top of the level (section 5). The measurements stand as measured; the quiet-side gap
to the sheets is not a target.*

## 1. Method, and its limits

All thirteen analysed songs, each generated show on its own seed, and the six hand-written target shows, played
through the rig's own evaluator (`buildShow`, `evalPair`) and sampled every 0.1 s. Per bar: the light that is up (the
summed intensity of every head and laser pair, a laser counted by the share of its beams lit), how many pairs are
lit, how many move, the hues in use, the wall, the haze. Set beside the reading's per-bar facts: the loudness level
within the song's own range, the kit, the kick's rate, density, the voice. Seed variety from six seeds on seven songs.
The library was counted per class from its own tags.

The hand-written shows are the yardstick because the owner judged them. Where a generated show and a hand-written
show differ in the same direction on all six songs, that is the finding.

**Limits.** I cannot watch or listen. "Light" is fixture intensity from the evaluator, not rendered pixels; strobes
and blinders are left out. The numbers say how much is lit and when, never how good it looks. Every proposal below
that changes how a show looks needs the owner's eye.

## 2. The five questions

### Q1. Brightness keyed on loudness

**Relative loudness, within the song: yes, and it is the strongest single finding.** It is what the owner-approved
shows do, and the generated shows do it half as much.

A least-squares fit of each show's light (as a share of its own peak) on the bar's facts, pooled over the six songs:

| | weight on the loudness level | weight on the kick's rate | fit (R2) |
|---|---|---|---|
| hand-written | **0.51** | 0.22 | 0.48 |
| generated, same six songs | **0.25** | 0.06 | 0.36 |

The same thing three other ways:

| | hand-written (6) | generated, same six | generated, unseen (7) |
|---|---|---|---|
| light in quiet bars (level under 0.3) over light in loud bars (level over 0.8) | **0.25** | 0.35 | 0.48 |
| bright-to-dim range (90th percentile bar over the 10th) | **9.9** | 5.7 | 5.8 |
| correlation, level against light | **0.65** | 0.56 | 0.41 |

The generated shows are compressed: their quiet passages are too bright. On every one of the six songs the generated
show's dim end (the 10th percentile bar) is brighter than the hand-written one's (by 15 % to 200 %). On the unseen
songs the quiet bars carry half the light of the loud ones; in the judged shows a quarter.

**How the hand-written shows make the range: mostly by how many fixtures are on.** Pairs lit in quiet bars against
loud bars:

| | hand-written, quiet / loud | generated, quiet / loud |
|---|---|---|
| Children | 12 / 37 | 21 / 38 |
| Sandstorm | 13 / 47 | 23 / 37 |
| Becoming Insane | 16 / 55 | 27 / 52 |
| Sk8er Boi | 28 / 50 | 34 / 47 |

The level of each lit fixture also falls in the quiet bars (to 0.54 of its loud level, hand-written; 0.61 generated),
but the count is the larger part. This matters for the taste rules: the range comes from composition (what is in the
look), which is how `growth` already works, and not from dimming a full look.

**Why the generated shows miss it.** A look's size is `growthOf = min(2, returns) x k`: it reads the return count and
nothing else. The motion scheme does read the passage's level (`driveOf`), the look does not. The first audit found
the loud half of this (One's heavy back half sits dim). This audit finds the quiet half is as large: a quiet verse
or breakdown wears its look at full size.

**A master fader alone is not enough.** Simulated on the measured curves (every bar scaled by 0.63 to 1.0 with the
level smoothed over eight bars): the quiet-to-loud ratio goes from 0.42 to 0.31 over the thirteen songs (the judged
shows: 0.25), the range from 5.8 to 6.8 (9.9), the correlation from 0.48 to 0.55 (0.65). A third of the gap. The
rest is which roles are lit, and which treatment a loud passage wears.

**Absolute loudness, across songs: mostly no.** The song's integrated loudness is already 30 % of the energy class
score, and the class sets the level scale (still 0.6 to fast 1.0) and the laser power (3.5 to 6). But integrated
loudness measures the master more than the music:

| song | class | integrated LUFS | swing (90th - 10th percentile bar, LU) |
|---|---|---|---|
| Blackstar | fast | -5.5 | 1.8 |
| Sk8er Boi | fast | -5.8 | 2.4 |
| Amaranth | mid | -5.9 | 9.7 |
| Sandstorm | fast | -8.6 | 9.0 |
| Becoming Insane | frantic | -8.9 | 10.0 |
| Someone Like You | still | -10.1 | 9.9 |
| Once Upon a Time | slow | -10.7 | 6.4 |
| One | mid | -10.9 | 8.5 |
| Get Lucky | mid | -11.7 | 3.3 |
| Children | mid | -13.4 | 12.8 |
| Losing My Religion | slow | -13.7 | 4.1 |
| In Da Club | mid | -14.0 | 2.3 |
| Vagrant Story Opening | mid | -14.0 | 12.7 |

Someone Like You is louder than In Da Club and Children. In Da Club already needed its own exception in the class
rule because of its quiet master. So I would not key more on the absolute number.

**The swing is the useful song-level figure.** Five songs swing under 5 LU (Blackstar, In Da Club, Sk8er Boi, Get
Lucky, Losing My Religion). On those the loudness barely moves and cannot carry the show's dynamics: In Da Club's
light follows its level at 0.08, and its quiet bars are lit at 0.92 of its loud ones. Yet the hand-written Sk8er Boi
made a 6.6 times range of light from a 2.4 LU swing, because the designer read the arrangement (the kit in or out,
the voice, how hard the kick runs), not the meter. A level that blends in the arrangement where the swing is small is
the fix (proposal 2).

### Q2. The rig page's sliders: are they used dynamically, and could they be?

| slider | today | driven by the show? |
|---|---|---|
| haze | the sheet's base (0.03) times the slider | **yes**: a `haze` cue fades the density. The generated shows set it per look (0.030 to 0.052) and thicken it on a build |
| structure | 0.6 in every sheet | the cue can drive it; **no show does** |
| scale ("cue") | 7 m in every sheet | the cue can drive it; **no show does** ("cue" means the sheet's value is in force) |
| bloom | 0.5 in every sheet | **no**: read once when the sheet loads |
| exposure | 1.0 in every sheet | **no** |
| spot power | 40 in every sheet | **no** |
| laser power | by class: 3.5 still, 5 slow and mid, 6 fast and frantic | **no**: one value for the whole song |
| phase g | 0.3 in every sheet | **no** |

So one of the eight moves during a show, and it moves by the look's name, not by the music. Haze against the level,
bar by bar: the hand-written Sandstorm 0.87 (its haze was written to follow the song), the generated Sandstorm 0.38,
the generated shows on average 0.3.

**Could they be dynamic: yes, cheaply.** The cue engine already has the track type and the `haze` action
(`rig/src/cues.ts` 1285); the frame loop already reads `show.haze.valueAt(t) * slider`. Bloom, exposure, the two
powers and phase g are each one number or one uniform set per frame, so a track for each costs no GPU time. The
sliders would become trims over the show's value, as the haze slider already is ("x1.00").

What each would be good for:

- **haze, by the level** (planner only, no rig work): thin air for a quiet passage so beams are pencils, thick for
  the big ones so beams are walls. The hand-written Sandstorm does this.
- **laser power, by passage**: up where the lasers lead (a keys passage, a solo, a design), down where they are a
  backing under the heads. Today a still song's lasers sit at 3.5 for every bar.
- **bloom, by passage or by class**: soft and glowing in a quiet passage, crisp on a drop.
- **structure and wind, by the drive**: still air under a ballad, churn under a heavy passage. Also a natural thing
  for the seed to draw per song.
- **exposure, as a slow ramp only**: the arc of the whole song, a few percent over a passage. Never on the beat: the
  taste rules ban full-screen veils, and exposure moves the wall and the stage too.
- **phase g**: a rendering character more than a show control. A seed-drawn value per song at most.

### Q3. Global rules for dynamics

Beyond Q1, three things the judged shows do that the rules do not ask for.

**The song's arc.** Each chorus or drop's light in song order, as a share of the show's peak bar:

| | hand-written | generated |
|---|---|---|
| Children | 0.57 0.85 0.48 0.47 **0.92** | 0.28 **0.98** 0.50 0.47 0.48 |
| Sandstorm | 0.57 0.69 0.67 0.72 **0.89** 0.83 | 0.88 0.27 0.69 **0.99** 0.54 0.65 |
| Becoming Insane | 0.73 0.64 0.86 0.50 **0.94** 0.86 | 0.66 0.71 0.56 0.49 **0.72** 0.60 |
| Sk8er Boi | 0.54 0.63 **0.72** | 0.74 **0.90** 0.83 |
| One | | 0.60 0.85 **0.97** 0.26 0.45 0.57 |
| Amaranth | | 0.67 0.60 0.81 0.35 **0.97** 0.23 |
| Once Upon a Time | | **0.90** 0.55 0.63 0.71 0.66 |

The hand-written shows climb: the brightest big passage is the last or the one before it. The generated shows have
no arc. Children's last drop is half the light of its second; Once Upon a Time's first chorus is its brightest;
Sandstorm opens near its peak. Nothing in the rules ranks the big passages against each other: each takes its
treatment's size and its return count.

**Arrivals.** The light in the first two bars of a chorus or drop over the two bars before it:

| | hand-written | generated |
|---|---|---|
| Sk8er Boi | x7.1 | x3.4 |
| Sandstorm | x2.0 | x1.5 |
| Children | x1.8 | x1.2 |
| Becoming Insane | x1.5 | x1.6 |
| Once Upon a Time | | x0.97 |

Outside the frantic class the generated arrivals land softer, and Once Upon a Time's choruses arrive with no lift
at all. The rules pull down before a hole or a break (`transition.wind`) but not before a chorus or a drop unless the
music itself leaves a hole.

**One class for the whole song.** The class sets the library, the level scale, the laser power and the budget for
every bar. One is `mid` from its guitar intro to its last riff; scored passage by passage with the reading's own
formula, its bars 122 to 139 come out `fast` and most of its first hundred bars `slow`. The quiet classes spend nothing
(their budget is zero in every kind), so a song that ends heavier than it began has nothing to spend there. A
placement already accepts a class of its own (`Placement.cls`); nothing sets it from the passage's energy. The
passage score here is rough and unjudged, so this one is plumb-then-validate.

**Carried over from the first audit, still open:** a riff is not a build (Amaranth), the gear change as a moment
(One 116), a pickup does not start a section, a treatment family for the band at full without the voice.

### Q4. More variety from the seed

What the seed reaches today: the palette (key hue, scheme, style, each look's pairing), which treatment a passage
wears among those that fit, the layers, a look's geometry variant, laser formations, the wall's programme, sweep and
design picks, the order of drop identities, the idle rows' shapes.

What it does not reach: anything about the show as a whole. Camera manner, haze and its structure, bloom, laser
power, how often things change, which shapes the heads favour, which part of the rig leads.

Six seeds on seven songs:

| song | class | passages | passages the seed can change | differ between two seeds | light curves alike (r) |
|---|---|---|---|---|---|
| Someone Like You | still | 17 | 2 | 7 % | 0.98 |
| Losing My Religion | slow | 19 | 17 | 61 % | 0.76 |
| Once Upon a Time | slow | 15 | 9 | 42 % | 0.79 |
| Children | mid | 14 | 11 | 52 % | 0.94 |
| Get Lucky | mid | 17 | 12 | 60 % | 0.57 |
| Sk8er Boi | fast | 13 | 10 | 56 % | 0.77 |
| Becoming Insane | frantic | 32 | 11 | 18 % | 0.89 |

- **The still class has one show.** Its verses have one treatment and its choruses one, so the seed changes the
  colours, the geometry variant and the wall and nothing else.
- Where the seed does change a show's character it is by accident. Get Lucky's share of lit fixtures in motion runs
  from 30 % to 71 % across seeds and its lasers from 2 % to 11 % of the light, only because of which treatments were
  drawn. No seed is "the laser-led show" on purpose.
- The first audit's landmine still stands: the draws are keyed on section letters, so a reading change re-rolls them.

### Q5. The library, and the slower songs

**The quiet classes have a third of the library.**

| | still | slow | mid | fast | frantic |
|---|---|---|---|---|---|
| passage treatments | 8 | 14 | 26 | 25 | 20 |
| verse treatments | 1 | 4 | 8 | 6 | 4 |
| chorus treatments | 1 | 2 | 8 | 9 | 7 |
| looks | 8 | 13 | 24 | 22 | 17 |
| programmes | 29 | 47 | 76 | 81 | 82 |
| big designs (of 6) | 0 | 0 | 6 | 6 | 6 |
| sweeps (of 9) | 0 | 0 | 8 | 9 | 9 |
| budget, any kind | 0 | 0 | yes | yes | yes |

Everything the owner asked for after the six sheets (the sweeps, the designs, the new emitters, the centre row
pointing down, the motion scheme) was written for the mid class and up. The quiet classes are still the looks of
Someone Like You and Losing My Religion, so any other slow song wears those two songs' clothes.

What that does to a slow song:

- **Losing My Religion**: 12 of its 19 passages are verses, in three looks (`verse.columns` five times,
  `verse.ceiling` five, `verse.canopy` twice). Growth stops after the second return, so the columns' third, fourth
  and fifth times are the same size.
- **Once Upon a Time**: its chorus wears `verse.ceiling`, a verse look, because the slow class has two chorus
  treatments and the other went to the first chorus. `verse.ceiling` is on five of its fifteen passages.
- **Parts of the rig never light.** In the three slow and still songs the centre truss's row, the pillars, the deck
  bar and the house beams are lit 0 % of the song, and the rear lasers 0 to 7 %. Lasers carry 1 to 8 % of the light
  (3 to 18 % in the other classes).
- **Nothing is rare, so nothing lands.** With a zero budget the quiet classes have no gesture held back for the one
  moment. The busy classes have strobes, blinders, blackouts and full-laser moments to spend.

The taste rule stands ("a slow, melancholy song gets stillness"), and the still class is judged. The gap is in the
slow class and in choice: a second and third way to dress a slow verse and a slow chorus, slow uses of the rig the
owner already liked, and a few quiet gestures worth saving.

## 3. What I would change, in the order I would do it

Each is sized, and marked for what it needs from the owner.

1. **Make these numbers a judge** (small; no change to any show). *Built as a script (section 5).* The quiet-to-loud ratio, the range, the arc, the
   arrival, the seed difference and the rig's coverage, printed beside the existing judge for every generated show.
   Every later item is then scored the same day, and a regression shows up without a watch.

2. **The music's level sets the size of the look, both ways** (medium; the owner's eye). *Built from the top only
   (section 5); the quiet half is not to be built (the owner's note).* A quiet passage sheds its
   supporting roles and sits lower; a loud one wears its look grown whatever its return count. Built into growth
   (which roles are in), with a level scale as the smaller part, since that is how the judged shows do it. On songs
   that swing under about 5 LU the level blends in the arrangement (kit, kick rate, density). That blended level is
   a new measurement, so it goes into the viewer as a lane first. Test songs: One's back half, In Da Club, Children's
   breakdowns.

3. **The arc and the arrivals** (small to medium; the owner's eye; same watch as item 2). *The climax built, and the
   arrivals as a one-beat dip on the owner's second word (section 5).* Rank the big passages:
   the climax is the largest and the earlier ones are held under it. Pull the light down in the last beats before a
   passage that steps up, where the music leaves no hole of its own.

4. **Haze by the level, then the other dials as cues** (small; the owner's eye). *Built 2026-11-15 (the owner: "the dials look good"; on main),
   and only upward (`planner/README.md`, "The dials as cues"; the owner's note on dynamics:
   nothing calmer overall).* First the planner alone: haze
   follows the passage's level inside the range the sheets used. Then a `grade` cue in the rig for laser power,
   bloom, structure and wind, and exposure as a slow ramp; the sliders become trims. *As built: the haze by the level
   (against it bar by bar, 0.32 before and 0.64 after), its structure and wind by the drive, the bloom by the level,
   the exposure a slow ramp with the level and most at the climax, the lasers' power up for a solo and a design's
   phrase; `rig/scripts/dials.ts` measures it. Not built from this item: thin air, weaker lasers or a crisper bloom
   anywhere.*

5. **A slow tour** (large; the owner's eye on each look). *Begun 2026-11-15 from the owner's own idea for it, a
   robust laser design that follows the vocals: four vocal designs on a tour over Someone Like You
   (`planner/README.md`, "Vocal designs"); the owner: "Keep all four", and the rule that places one on a quiet song's
   sung choruses is built (`planner/src/rules/vocals.ts`) and watched ("these all look pretty good"); the tide was
   cut after three cuts of its motion ("the others were better"), three designs since; the rest of this item is not built.* A tour sheet over Losing My Religion and Once Upon a Time,
   as the sweep and emitter tours were, with candidates for the quiet classes: two more verse looks and two more
   chorus looks; the orbit, the curtain and the fountain at a quarter speed; a slow sunrise; the centre row, the
   pillars and the bar in slow uses (a sheet over the crowd rippling slowly, a gate held still, a tunnel opening
   over eight bars); and a quiet ledger of three or four rare gestures (the one full bloom, the one fall to a
   single beam, the wall taking the scene). What the owner keeps goes into the library with slow and still tags.

6. **A show concept drawn by the seed** (medium; the owner's eye). One draw per song before any passage is dressed:
   which family leads (lasers, beams or the wall), a motion dialect, an atmosphere (haze, structure, bloom), a
   camera manner, a signature design saved for the biggest moments, and how often things change. It biases the
   existing picks, so two seeds give two shows that differ on purpose. It needs item 5 first in the quiet classes,
   where there is nothing to choose from. Key the draws on something steadier than section letters while there.

7. **Energy by passage** (medium; plumb then validate). *2026-11-15: measured first, and the song's class came
   before it (a rock song is mid at least; `planner/README.md`, "Energy: the song's class before its passages");
   the step by passage is not built.* A passage may step one class up or down from the song's by
   its own score, taking that class's library and spending from the budget. The passage score goes into the viewer
   first.

Items 2 and 3 are the answer to "dynamics". Item 5 is the answer to "especially slower ones". Item 6 is the answer
to "more variety". Items 2, 3 and 4 together are one build and one watch.

## 5. As built: the level and the arc (2026-11-11, branch `claude/level-arc-arrivals`)

*Numbered 5 though it sits before the table; the table is section 4.* The rules are in `planner/src/rules/size.ts`
and `arrival.ts`, described in [planner/README.md](../planner/README.md), "The music's level in the size of the show"
and "The breath before an arrival". Merged to main the same day on the owner's word ("Merge to main").

- **Item 1, the judge:** `rig/scripts/dynamics.ts` prints the figures of this audit for any song and seed, the
  hand-written sheet beside the generated show, and each passage with `--passages`. It is a script; it is not yet in
  the automatic judge's report.
- **Item 2, from the top only:** *the lean*. A loud verse, chorus or instrumental taking a fresh look draws it from
  the fuller looks. No quiet passage sheds anything and nothing is dimmed (the owner's note).
- **Item 3, the arc:** *the climax*. The song's last big passage wears its look fully grown and lifted toward the
  class's top. The return ladder under it is as it was.
- **Item 3, the arrivals:** *the breath* (`planner/src/rules/arrival.ts`). Left out at first, since the sheets make
  their arrivals with a darker passage before and the owner's note rules that out; then the owner, the same day:
  "that's a good point on the arrivals. i was worried we were going to lose too much when i already think there's a
  good amount of time that could have MORE action, but building in the arrivals could be worth it". So it is one beat
  and a dip. On the last beat before a chorus, a drop or an instrumental that arrives larger than what stood before
  it, the spots, the beams and the lasers dip to 0.4 of what they were at (the rig's new `dip`), the washes hold the
  band, and the arriving look snaps in on the downbeat. Beat by beat the generated shows had been walking into their
  choruses level (Sk8er Boi's verse 0.36 of the peak on its last beat, its chorus 0.60 on the downbeat); the judged
  one-beat black before a drop existed but was rationed by the blackout budget (Becoming Insane twice, Sandstorm once,
  the mid class never). The first cut took everything out and landed twenty to forty times the beat before, which the
  sheets do only out of their rare holes, so it became a dip. Twenty-five breaths over the thirteen songs, under one
  beat in a hundred of any song; none in the quiet classes; none in Becoming Insane, whose drops already come out of
  holes and the riser's own black beat.

  | the first beat of an arrival over the last beat before it (the song's median) | hand-written | the rules off | the rules on |
  |---|---|---|---|
  | Sk8er Boi | x3.4 | x1.8 | x5.0 |
  | Sandstorm | x1.0 | x1.4 | x3.7 |
  | Children | x1.4 | x1.3 | x1.7 |
  | One | | x1.0 | x2.6 |
  | Get Lucky | | x1.2 | x3.5 |
  | the unseen seven, mean | 2.2 (the six) | 1.4 | 3.0 |
  | Becoming Insane | x5.4 | x26 | x26 (unchanged) |
- **Both are the busy classes'.** The quiet classes are identical with the rules on and off.
- **The blended level** (the arrangement on flat masters) is not built: it is a new measurement and goes to the viewer
  first. Songs that swing under 3 LU are left as they were, but for their climax.

| | hand-written (6) | generated, the rules off | generated, the rules on |
|---|---|---|---|
| level against light, the six | 0.65 | 0.56 | 0.59 |
| level against light, the unseen seven | | 0.41 | 0.46 |
| range, the unseen seven | 9.9 (the six) | 5.8 | 6.7 |
| One, level against light | | 0.28 | 0.58 |
| One, its three big passages after bar 104 (share of the peak bar) | | 0.25 0.43 0.50 | 0.72 0.68 0.76 |
| Children, its last chorus | 0.85 | 0.47 | 0.64 |
| Sandstorm, the chorus at 54 | 0.66 | 0.21 | 0.74 |
| the reading's last chorus or drop is the largest or within a tenth of it | 4 of 6 | 2 of 12 | 4 of 12 |

The last row is the honest size of the arc so far: two songs gained it (In Da Club, Sk8er Boi). Where it is still
missing the reading's last chorus or drop is a short tail after the planner's climax (Amaranth, Sandstorm, Becoming
Insane), or the climax wears a look that is small even lifted (Children's lift), or a drop's identity is laser-led and
reads small by this figure (Sandstorm's cage).

Checks: `--no-size` reproduces main's sheets byte for byte (13 songs, 3 seeds); over 13 songs and 8 seeds 109 of
1800 passages change, 107 of them loud, and no passage that is not loud gets a smaller look; planner tests 113, twenty-five
mutations each red on its own assertion; rig tests 146, every show at five seeds with no warning. GPU at the busiest
passage of the four shows the lean changed: worst p95 10.51 ms against the 12 (One's new from-above passage 7.83),
taken while the owner's rig page was open on the card.

## 4. The full measurement table

Generated shows on their own seeds; hand-written where there is one. Light is summed pair intensity.

| song | class | show | mean light | 10th / 90th percentile bar | range | level r | pairs lit | moving | lasers' share | haze |
|---|---|---|---|---|---|---|---|---|---|---|
| Someone Like You | still | generated | 6.8 | 2.4 / 15.2 | 6.4 | 0.55 | 24 | 9 % | 1 % | 0.030-0.040 |
| | | hand-written | 6.8 | 1.6 / 13.9 | 8.9 | 0.56 | 24 | 4 % | 0 % | 0.030-0.040 |
| Losing My Religion | slow | generated | 6.4 | 2.3 / 9.8 | 4.3 | 0.55 | 26 | 8 % | 4 % | 0.030-0.040 |
| | | hand-written | 6.6 | 2.0 / 14.2 | 7.2 | 0.46 | 27 | 6 % | 5 % | 0.030-0.042 |
| Once Upon a Time | slow | generated | 4.7 | 1.8 / 6.8 | 3.8 | 0.44 | 26 | 10 % | 8 % | 0.030-0.040 |
| Vagrant Story Opening | mid | generated | 8.9 | 1.8 / 23.3 | 13.2 | 0.75 | 29 | 36 % | 8 % | 0.030-0.040 |
| One | mid | generated | 11.2 | 3.3 / 23.0 | 7.1 | 0.28 | 35 | 83 % | 9 % | 0.030-0.050 |
| Children | mid | generated | 7.9 | 2.9 / 14.0 | 4.8 | 0.52 | 30 | 55 % | 18 % | 0.030-0.046 |
| | | hand-written | 4.8 | 1.0 / 10.3 | 10.8 | 0.81 | 28 | 4 % | 15 % | 0.034-0.044 |
| In Da Club | mid | generated | 10.3 | 6.0 / 13.9 | 2.3 | 0.08 | 39 | 53 % | 6 % | 0.034-0.038 |
| Get Lucky | mid | generated | 9.9 | 5.1 / 17.4 | 3.4 | 0.44 | 33 | 38 % | 3 % | 0.030-0.035 |
| Amaranth | mid | generated | 11.7 | 3.6 / 27.2 | 7.6 | 0.51 | 31 | 59 % | 8 % | 0.030-0.042 |
| Blackstar | fast | generated | 11.6 | 5.4 / 16.8 | 3.1 | 0.35 | 32 | 50 % | 7 % | 0.030-0.042 |
| Sk8er Boi | fast | generated | 16.8 | 7.1 / 29.6 | 4.1 | 0.63 | 41 | 68 % | 7 % | 0.030-0.052 |
| | | hand-written | 17.6 | 5.5 / 36.3 | 6.6 | 0.57 | 38 | 24 % | 8 % | 0.030-0.045 |
| Sandstorm | fast | generated | 11.7 | 4.5 / 27.0 | 6.0 | 0.41 | 33 | 67 % | 15 % | 0.030-0.051 |
| | | hand-written | 12.3 | 2.4 / 22.0 | 9.2 | 0.72 | 36 | 20 % | 18 % | 0.030-0.052 |
| Becoming Insane | frantic | generated | 12.9 | 3.3 / 29.1 | 8.8 | 0.68 | 37 | 63 % | 11 % | 0.030-0.052 |
| | | hand-written | 16.5 | 2.2 / 36.9 | 16.7 | 0.79 | 38 | 19 % | 7 % | 0.030-0.055 |

Of the thirteen generated shows Becoming Insane's is second in range and second in level correlation (behind the
short Vagrant Story Opening both times), and its quiet bars are among the four dimmest against its loud ones. That
fits its reading as the best, and it is the direction items 2 and 3 push every other song.

The level correlations here differ a little from the first audit's (a laser is now counted by the share of its beams
that are lit); the order of the songs is the same.
