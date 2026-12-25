# Night drive: the music pass (2026-12-19)

The last of the agreed order (docs/DRIVE-REVIEW-2026-12-17.md, section D): the world is built (docs/DRIVE-WORLD-PLAN.md), now it plays the song. It replaces the review's section C where the two differ: that was written for the boxes and the blast on every kick.

**The line it is judged by (the owner):** *"The car represents the viewer and should have a smooth ride THROUGH the music that is 'played' via all of the environment."* The test: on a ballad, a viewer can say within a minute which lights are the piano and which are the bass. (On My Immortal the owner *"can't hardly tell what elements on screen are supposed to be in time with the music"*.)

## What was there

- **The drums, the low end and the voice only.** Piano, guitar, the bass's notes and the pads lit nothing, but for a solo's or a voiceless song's lead on the ribbon. Someone Like You has 1,517 piano notes.
- **Reactions no one can tell apart.** Most buildings' floor lines rose to one of four meters (low end, snare, hats, voice), picked by the building's seed.
- **The kick on the car and the lens:** its under-glow, the barriers' strips, a small push of the lens on each.

**The rule, after step 1 (the owner, 2026-12-19):** *"this isn't the same as the laser show, we don't have to do a perfect synchronization with the music and show. we just need to make sure that everything that happens in the city that's dynamic is something that you can also hear."* So whatever blinks, steps, turns or flashes goes by something in the song; not every note has to be shown.

## One home for each part

| Part | Home | How it moves |
|---|---|---|
| Kick | The street lamps | A pulse of light running down the row, away from the car |
| Snare | The buildings' outlines, brightest along their tops; signs and rooftop beacons | A flash running out over the city from the car |
| Hats | The signs' edges | Small running lights |
| Bass | The road's edge lines, and the ground past them: street lamps and kerbs, field rows, water | A wave rolling out from the road either side |
| Guitar | The barriers | Light running along them, by how hard it plays |
| Pads and strings | The sky | The horizon's glow swelling and climbing, slowly |
| Lead instrument | The buildings' floors; in open country the power lines; in a tunnel its walls | A whole floor a note, higher notes higher up |
| Voice | The ribbon on the left | As it was |
| No drums | The street lamps | A soft swell on each bar |
| The whole mix, by pitch | The far buildings, past where the lead's floors fade | An equalizer across the skyline, the bass at the left (2026-12-19, the last section) |

- **Sized by how often it plays:** on every beat small, on every bar medium, the biggest for drops and choruses.
- **Fast parts flow, they don't flash.** Guitar and pads play 4 to 7 notes a second in most songs: note by note they would only flicker.
- **The car and the camera stay smooth.**

## Decisions (the owner, 2026-12-19: *"Go with your picks"*)

1. **The windows play whichever instrument leads,** not only a piano: 4 of the 13 test songs have a piano part.
2. **The buildings' jolt** (the owner's idea) only on a drop and the first beat of a chorus.
3. **The countdown signs** (the owner's idea): 4, 3, 2, 1 over the road, one a bar, only before a drop (6 of the 13 test songs have one).
4. **The car** stops beating with the kick and keeps a soft glow that follows the song's energy.

## Steps

1. **The ballad's parts:** the lead's windows and power lines, the bass on the ground, the pads in the sky, the lamps' swell where there are no drums; the buildings' four meters out. Judged on Someone Like You.
2. **The drums and the guitar:** the kick down the lamps, the snare on the signs and beacons, the hats on the signs' edges, the guitar along the barriers; the kick off the car, the barriers and the lens.
3. **Builds and drops:** the city dimming over a build's last beat and back on the drop, the jolt, the countdown.
4. **The city's life:** traffic signals on the bar, pumpjacks nodding, turbines turning, beacons on the beat.

Each home behind a switch (`?musicoff=` any of lead, wires, bass, guitar, kick, snare, hats, pads, swell, breath), to see it with and without and to measure it. The budget as before: 16 ms at 1440p, the worst steady frame 8.7 ms going in.

## Step 1: the ballad's parts (built 2026-12-19)

`rig/src/drive/music.ts` reads each part from the map once at load (2 to 11 ms a song) into what its home needs, looked up by the song's time, so a seek lands on the same picture. Tests: `music.test.ts`.

- **The lead's line.** The reading's leading part (a handover's while it has it): notes struck together as their top ones (three of a piano's, one of anything else's), thinned where they come closer than 0.09 s (a piano) or 0.16 s (the rest). About 3.5 to 6 a second over the test songs. A quarter softer where another part leads.
- **On the windows** (`kit-draw.ts`): the eight brightest notes; each lights pairs of windows along one floor on every kit building within 420 m, its floor by its pitch in the part's own range, spread over the 13 floors from the first over the road (a lower building's own floors). Buildings under three floors don't play. The other windows dim under it by up to 45 %. **Its colour** the section's first, unless that is pale and warm, near the lit windows' own (Someone Like You's peach): then the second.
- **On the power lines** (`props.ts`, `city.ts`): the pylons have a third pair of arms and a wire from mast to mast, so four lines one over the other, a staff; each note a light on a line or in a space, hung 130 m ahead of the car as it sounds (beside the car in the opening, till it has passed the camera). 12 of the 13 test songs have some; In Da Club has no open country.
- **The bass:** its own part, or with none, the low notes (D3 and under) of the piano or of whatever has them. The last 3 s of it on a small texture (the tape), read by the shaders at a distance as a delay, 75 m/s: the road's edge lines, then the city grid's lamps and kerbs (each knows how far from the road it is: `roadDistance`), the fields' rows, trees and scrub, the water's crests. The edge lines are in it because the deck hides the ground from the chase downtown.
- **The pads:** how full the "other" part is over about a second either way, between the song's own quiet and full: the horizon's glow 0.85 to 1.95 of its colour, and higher up the sky.
- **The lamps' swell:** highest on each downbeat, only where no kick, snare or tom falls within a bar and a half. All of Someone Like You; 0 to 47 % of the others.
- **Out, in the synth look:** the buildings' four meters and the edge lines' hats chaser (the lines look keeps both).

**Cost** (1440p, `--normal`, the machine idle; the steady frame over each song's sections, with the music, without it (`musicoff=lead,wires,bass,pads,swell`, the windows' note code left out), and with it again):

| Song | Mean: with, without, with | Worst: with, without, with |
|---|---|---|
| Someone Like You | 5.06, 4.61, 5.08 ms | 7.47, 7.03, 7.68 ms |
| Children | 5.41, 4.80, 5.37 ms | 8.67, 8.26, 8.80 ms |
| Sandstorm | 6.03, 5.24, 6.03 ms | 9.88, 8.05, 10.20 ms |

About 0.5 to 0.8 ms a frame, 2 ms at the worst (Sandstorm's ramp at 144 s, from the front), inside the 16 ms. Most likely the windows' eight notes, worked out for every pixel of every kit building: the first thing to narrow (to the glass, near the car) if the next steps need the room. The load as before (Sandstorm 1.1 s, Children 1.3 s, Someone Like You 0.9 s). The drive's tests 90 of 90.

## Steps 2 to 4: the rest of the band (built 2026-12-19, in one go)

The owner of step 1: *"i honestly can't really see the bass. i think we should finish the music pass so i can see everything together to see if we got the vision right."*

- **The bass, to be seen:** it lights the road itself, from its edge lines in toward the middle and over the pavements, all the way down it, in the section's first colour deepened (a colour, not a pale haze); the edge lines under it, the walls beside the road up to about 9 m, the strips along a tunnel. Each note falls to a third within a quarter of a second: held at a half, the eighths of Sk8er Boi never went under three quarters and read as a lamp left on.
- **The kick:** a pulse down the street lamps and their pools, 170 m/s away from the car both ways; a tunnel's ceiling bars too. Off the car, the lens, the barriers and the sun.
- **The snare:** four signs in ten flash, others on each hit; the red lights on roofs, cranes, aircraft. (Before, a third of the signs went dark on it.)
- **The hats:** the marquees' bulbs and a light round the tube of one sign in two, a step a hat; some of the stars.
- **The guitar:** dashes of light running down the barriers, as bright as it plays.
- **The lead in a tunnel:** panels on the walls, five rows, higher for a higher note.
- **The music's own clock** (`musicTime`): a beat's length a beat, most of the way in its first third. The billboards' loops, the tickers, the holograms, the searchlights, the drones and the helicopters' beams go by it; the water and the steam by the song's loudness; the televisions in the windows by the voice; the traffic signals turn green on a bar's first beat; the pumpjacks nod every two beats, the turbines turn a twelfth a beat (`places.ts`: their moving parts are pieces of their own).
- **A build** drains the colours as it climbs; over its last beat the picture dims (by 72 % before a drop, 45 % before a landing without one) and is back on the beat.
- **The countdown:** 4, 3, 2, 1 in the gates over the road, one a bar, before a drop: 4 to 16 numbers in the 6 test songs that have one.
- **The jolt:** at the blast's moments only, a wave out from the car at 260 m/s; a building's top jumps by a tenth of its height and 2 m. The car and the camera ride through it.

**Not by the music, on purpose:** the traffic, the people, the trains, the boats and the aircraft's flight: the city's own life.

**Nothing hangs in the air** (the owner: *"i think we still have the flying lanes above and on the sides of the road that are pretty thin? those aren't attached to anything in the world"*):
- The gates' top bars lay along the road instead of across it since the first day, floating over its middle line: now a real gate, post to post.
- The streaks of speed past the camera are out (`?streaks=1` has them back).
- The voice's and the solos' tubes stand on posts, on the barrier's top or the pavement.
- The melody is one line: of a chord its top note. Sandstorm's riff is six notes at once, and six tubes one over the other were a wall of light down the left of the picture.
- The building sites' cranes turn their arms away from the road.

**Checked:** Sandstorm, Get Lucky, Someone Like You and Sk8er Boi in the preview, still by still; Sandstorm's build played through at 60 fps with no new errors. The drive's tests 94 of 94.

**Cost** (1440p, `--normal`, the GPU at 3 % before; the steady frame over each song's sections, the whole pass against step 1 alone):

| Song | Mean: all, step 1 | Worst: all, step 1 |
|---|---|---|
| Someone Like You | 5.51, 5.08 ms | 8.12, 7.68 ms |
| Children | 5.77, 5.37 ms | 9.69, 8.80 ms |
| Sandstorm | 6.57, 6.03 ms | 10.53, 10.20 ms |
| Get Lucky | 6.78 ms, not measured | 10.09 ms, not measured |

About half a millisecond a frame for steps 2 to 4, inside the 16 ms. The worst is the same place as before, Sandstorm's ramp at 144 s, from the front.

## The buildings, after the owner's look (2026-12-19)

The owner: *"is everything on or near the road, outside the largest moments? i'm not seeing anything on the buildings that obviously matches up in the normal moments?"* It was: over 16 moments of a Sandstorm verse from the chase, the music on against off, the picture changed by 23 (of 255) on the road and 9 on the buildings, some of that the windows' steady dimming. The lead's pairs of windows read as rooms; the snare had only the signs. Built the same day ("Build both"):

- **The lead lights whole floors:** a note is one storey lit right round every building near the road, walls and windows, so a band of light at one height down both sides of the street, moving with the melody. The other windows dim by 72 % while it plays (45 % before). Over seven floors from the first above the road (13 before: the high ones were out of the chase's sight). A note's height is in its section's own range, not the whole song's: a verse's riff sat near the top and never moved. Its colour deepened, so it can't come out white like an office; a chord's lower notes well under its top one; each floor gone in about 0.15 s.
- **Where the lead rests** for a bar or more, the keys and strings have the floors: the lead in 89 to 100 % of every song's bars (73 % in Becoming Insane and In Da Club before).
- **The snare on the outlines:** every building's bright neon lines from above the street up thicken and flare on each hit, most along the top nine metres, with a glow down the wall there; it runs out from the car at 340 m/s. So the beat goes between the two: the kick at street level, the snare on the rooftops. With no drums, a soft swell on each bar.

The same 16 moments after: the buildings 21, the road 25.

**Cost** (1440p, `--normal`, the GPU at 2 to 3 % before; the steady frame, with the floors and the outlines against the run before them, the same day): the mean 0.03 to 0.16 ms more, inside what one run differs from the next. The drive's tests 95 of 95.

| Song | Mean: now, before | Worst: now, before |
|---|---|---|
| Someone Like You | 5.67, 5.51 ms | 9.01, 8.12 ms |
| Children | 5.80, 5.77 ms | 9.27, 9.69 ms |
| Sandstorm | 6.69, 6.57 ms | 10.52, 10.53 ms |
| Get Lucky | 6.85, 6.78 ms | 10.48, 10.09 ms |

## The kick and the drops (2026-12-19)

The owner, with the pass on main: *"the music pass is looking quite good, but lets maybe take a look at the drops? and i'm wondering that the kick isn't good enough, the lights aren't all that stand out among everything else that we have"*, then *"Build all five"* on the five changes below. What was wrong, measured: the kick's pulse down the lamps was gone about 0.15 s after it came, adding 5 (of 255) to a Get Lucky verse's picture where the lead adds 11; the snare's light peaked 0.22 s after its hit; all 12 drops in the 13 test songs opened on the flyby, an empty road with the car a second away; and the drop's own light was gone after about 2 s.

- **The kick (`thump`, music.ts):** every road lamp fires at once, as the kick is heard: its head, a cone of light from it to the road (a new batch, `cones`, not drawn between kicks), and a pool 13 m across under it (7.8 m on the deck, to the barrier). It falls with a time constant of 0.13 s, so it is gone in about a third of a second. The city's other street lamps beat with it, more softly; they no longer carry the bass's wave, which keeps the ground and the streets. Kicks closer than 0.26 s fire weaker, down to 40 %: a double bass drum is no strobe. Nothing is centred on the car.
- **The snare:** every outline flares on the hit; no run out from the car.
- **The drop's camera (`isDropShot`, route.ts):** it opens on the high shot, from 18 m behind the car and 8 m up, pulling back to 46 m and 23 m over 3.2 s, its lens wider. A drop straight out of a tunnel (3 of the 12) waits past the mouth's hood and eases off after the car, which comes out from under it about a third of a second after the hit. A drop straight after another high shot opens on the aerial (1 of the 12). The flyby comes later in the drop.
- **The wave (`floodAt`, city.ts):** from the first hit a front runs out from the car at 420 m/s over every building, kit and box, to the skyline: lines and walls flare as it passes, nine windows in ten lit behind it, at nearly twice their evening's brightness.
- **The hold (`powerAt`, music.ts):** the full power stays to the end of the drop's section, then goes in 1.6 s. The lamps fire half as hard again through it, and searchlights stand on the tallest roofs near the road (one a side every 95 m), swinging together, in over the road on one beat and apart on the next. All of it by the song's time: a seek lands on the same picture. `?musicoff=drop` leaves the wave, the hold and the searchlights out.

**Measured** the same way as before (Get Lucky, 98 to 115 s, the chase; eight hits of each by themselves; what each adds to the picture, of 255):

| After the hit (s) | 0.02 | 0.08 | 0.15 | 0.22 | 0.30 | 0.38 | 0.46 |
|---|---|---|---|---|---|---|---|
| Kick, now | 21.5 | 13.8 | 6.2 | 3.2 | 2.4 | 1.6 | 0.9 |
| Kick, before | 4.5 | 5.1 | 1.6 | 0.7 | 0.5 | 0.4 | 0.3 |
| Snare, now | 12.9 | 10.1 | 6.8 | 4.4 | 2.6 | 1.5 | 1.0 |
| Snare, before | 1.7 | 2.7 | 5.3 | 7.0 | 5.7 | 4.9 | 4.1 |

Sandstorm's drop at 150.1 s from the high shot, with the wave, the hold and the searchlights against without: 27 to 64 added at every moment looked at from 0.5 s after the hit to the section's end at 164.3 s, 7 a second later, nothing in the build after it.

**The brightness, after that** (the owner: *"turn the brightness of everything other than the car down by 10%"*, then, trying it further: *"i like it with dim set to 0.7. i think with everything we'd added, the combined brightness and bloom and stuff was getting too strong"*): the synth's picture, its bloom with it, is turned down to 0.7 (`DIM`, main.ts), the car's own light up by as much, so the car stays as it was. As shown, against full: verses 28 % darker (Sandstorm, Children), drops 18 to 21 %, Someone Like You 13 to 27 %. The drops give up less, their brightest lights being at the top of what the screen shows, so they stand out more: Sandstorm's drop 1.64 times its verse (1.50 before), Children's 3.65 (3.15). `?dim=1` is full, the D key goes between the two. A new light from here on is judged at 0.7.

**Cost** (1440p, `--normal`, the GPU at 2 to 3 % before; the steady frame, against the run before the same day): the same, inside what one run differs from the next. The drops' rows, taken in the middle of each drop at full power, are 5.5 to 8.0 ms, under their songs' worst; a drop's first second, with the blast's sparks, has no row of its own.

| Song | Mean: now, before | Worst: now, before |
|---|---|---|
| Someone Like You | 5.64, 5.67 ms | 9.00, 9.01 ms |
| Children | 6.00, 5.80 ms | 9.44, 9.27 ms |
| Sandstorm | 6.72, 6.69 ms | 10.88, 10.52 ms |
| Get Lucky | 6.89, 6.85 ms | 10.76, 10.48 ms |

The drive's tests 99 of 99, run with `--no-maglev`: in Node 24.11.1 that optimiser lets records share their number fields, so in a process that lays out several songs, as the tests do, a song can end up with a later one's seed and length (`streets.test.ts` failing now and then, at e40f7f4 too). The page loads one song at a time, and the planner has a process a song.

## The far city's equalizer (2026-12-19)

The owner: *"what do you think about having buildings in the distant background having sort of that 'equalizer' effect on them, either lighting up their windows or neon edging going up the buildings?"*; on a first idea of a bar for each part of the band, *"what if the equalizer is more like a normal music eq and not based on specific music tracks?"*; and *"it should only be on the buildings that are far enough away that they don't have the foreground treatment"*. Before it the far city had the snare's outlines, faint, and a drop's wave.

- **The spectrum (`spectrum.ts`):** the mix itself in 24 bands from 40 Hz to 14 kHz, 30 times a second, worked out from the song's audio (`/audio/<slug>.wav`) on a thread of its own while the drive loads (`spectrum-worker.ts`): 0.3 to 0.6 s of work a song, done before the city is built. So every song has it without being imported again, and a seek lands on the same picture. Each band is measured against its own loudest over the song (a song's treble is far under its bass). A bar rises at once and falls from top to bottom in half a second; its peak is held 0.3 s, then falls slower. With no audio to read, there is no equalizer.
- **On the buildings (`eqLight`, city.ts):** each is one bar, its band by where it stands in the picture, the bass at the left edge and the treble at the right, so any view with a skyline is a whole equalizer. Its own windows light, a floor at a time from the street up, in the section's first colour and over half way its second, both deepened; the peak is a brighter floor over them (two on a building over 45 m). The walls between stay dark, and its other windows dim by three quarters. A stepped tower is one bar from the street to its roof. Boxes and the kit's buildings alike, from 320 m from the car (in full from 460), where the lead's floors fade out (220 to 420 m). The landmarks take no part.
- **What was tried first,** the same day: rows of light right across the walls. The owner: *"a little too bright, and it doesn't seem to actually match where the windows are on these buildings, they're just uniform bands of light"*. (And before that at twice the light, in the section's own colours: Sandstorm's drop went to a white haze.)
- **Where it shows:** the high and aerial shots, over water and open land, and the far end of a long street; downtown from low down, hardly.
- `?musicoff=eq` without it. Tests: `spectrum.test.ts`. Its cost, over three high shots of Sandstorm in the pane at 2126 x 1142, 60 frames each, twice: 9.2 ms a steady frame without it, 9.1 with the first version's rows, 9.7 with the windows: half a millisecond at the most; not yet on the bench.

## Side streets kept clear (2026-12-19)

The owner: *"when there are cross streets, we should make sure that they don't have street lights in the middle of them"*. The road's lamps stand on its beats, its gates and signals on its downbeats, and its cross streets leave it at those downbeats. So on the stretches at the street's own level a quarter to two fifths of the lamps' posts stood in a side street's mouth, nearly every gate's legs, and the signals on the avenues. Now each stands on the street's nearer corner (`roadMouths`, `clearPlaces`, `standLamps`, streets-plan.ts), a countdown's number with its gate. A pair of lamps that would come within 8 m of the next is left out: only in One, whose lamps stand 11 m apart (86 of them, 25 m at the most without one). Tests: `streets.test.ts`, over every song map.
