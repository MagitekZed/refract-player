# Night drive: the game (plan, 2026-12-23)

Steps 1 to 3 were built the same day; the last sections say what came out differently, that **the traffic now goes your way** (the owner's idea on playing it), how it was made harder, Expert, the scoring, the city's power, its place in the player, and step 6. Sections 1 to 7 were written for oncoming cars; where they differ, the last sections hold.

**The idea (the owner):** *"we make all four lanes uniform, our car goes one way and oncoming traffic comes towards us, and we have to dodge the incoming traffic to the music ... cars pass the 'line' of our car on something happening in the music every time ... and we can make it actually challenging."*

**The line it is judged by:** with the sound off, a player should be able to tap the song's beat from the cars going by.

## What the player does

- **Steer, and nothing else.** Left and right arrows, or A and D. One press moves one lane.
- **Stay out of the way** of cars coming at them in all four lanes.
- **Leave it late.** The later a dodge, the more it scores. Cars arrive on the beat, so late dodges are dodges in time.
- **Keep the city lit.** Crashes drain its power, clean driving brings it back, and with none left the run is over.

## What the paper test showed

The traffic rules below were run over every song before writing this: the library's 70 and the project's own 13. It was a throwaway script. It laid out each song's cars, then searched for a way through with real lane-change times. The table is the library's 70.

| | Easy | Normal | Hard |
|---|---|---|---|
| Dodges a second, the easiest song / typical / hardest | 0.4 / 0.6 / 0.8 | 0.5 / 0.8 / 1.3 | 0.6 / 1.3 / 2.1 |
| The same in a song's busiest 10 seconds | 0.6 / 0.9 / 1.3 | 0.8 / 1.3 / 2.1 | 1.1 / 2.0 / 2.9 |
| Cars a second, typical | 3.0 | 3.7 | 4.8 |
| Share of a typical song with only one safe lane | 4 % | 18 % | 42 % |
| Songs with no way through | 0 | 0 | 0 |

- **Busy music is harder by itself.** On Normal, Rain, Jar of Hearts and My Immortal come out among the easiest; the hardest are Move Along, The Metal and According to You. Nobody ranked them.
- **There is a ceiling.** One notch past Hard, 13 of the 70 songs hit a dead end.
- **Every car that forces a dodge is in view 1.5 s before it arrives,** round bends, over ramps and in tunnels. In view is not yet readable: see the camera, section 3.
- **The way through follows the tune.** It moves right as the melody rises and left as it falls, 91 % of the times the melody moved.
- **What it cannot say:** whether it is fun, or whether it feels like the music. Only playing it can (step 3).

These figures replace the 1.4 and 2.6 dodges a second given in conversation: those were the most a song's hits could allow, not what the rules pick.

## 1. The road

- **Four matching lanes,** 3.5 m each, centred at -5.25, -1.75, 1.75 and 5.25 m. The road is already this wide.
- **The orange line down the middle goes.** All three lines between lanes become the same white dashes (the road's material in `city.ts`).
- **Everything comes toward you.** The cars the drive overtakes are left out.
- **The road, the city and the speed are the drive's own:** 22 m/s on the stillest song to 60 on the most frantic.

## 2. The car

- **One press, one lane, 0.18 s,** eased at both ends. A press during a move takes effect at once: the same way, and the car carries on to the next lane; the other way, and it turns back.
- **It is out of its old lane 0.10 s after the press.** That is the latest a dodge can start.
- **It leans and turns into the move a little,** about 6 degrees. No shake.
- **Its place is one number.** Today it is a constant, `CAR_LANE`, used by the car, the cameras and the kick's blast. The headlights on the road already read a live value (`U.carLat`), and the rest will too.

## 3. The camera

- **One camera, no cuts:** 13 m behind, 7 m up, looking 26 m ahead.
- **Why so high:** the first draft had it 4.5 m up. Drawn with the planned cars in place, everything more than about two seconds off squashed into a thin line at the horizon, and which lane a car was in could not be told. At 7 m the cars in a lane stand apart. At 10 m they do so better still, but the road narrows and the sense of speed goes.
- **It ducks** to 4.8 m in tunnels, whose roof is 7.2 m up.
- **Nothing hangs in its way:** the countdown's numbers and their gates stand 4 m higher in the game, and the sign gantries and the strings of bulbs over the road are left out.
- **It follows half of a lane change,** over 0.35 s, so the ride stays smooth while the car darts.
- **The drive's fade up from black and its close** stay. Its title sign is on the opening shot, so the title goes on the start screen instead.

## 4. The traffic

A new file, `game-plan.ts`, turns a song and a seed into a list of cars. It draws nothing, so it can be tested on its own. The same song and seed always give the same traffic.

### Step 1: the hits (when)

- **The drums first:** kick, snare, toms and crashes. Two within 0.06 s count as one, stronger.
- **A bar with fewer than two drum hits borrows another part:** whichever of the voice, the lead, the bass and the rest plays on most of that bar's beats. That is one bar in eight in a typical song, and every bar in the five songs with no drums.
- **A bar that sounds but has nothing to count** uses its first beat and its middle.
- **Each hit has a strength:** how hard it was played, times its place in the bar (the first beat 1, other beats 0.85, half beats 0.6, the rest 0.4).

### Step 2: the dodges (which hits come at you)

- **The strongest hits on the beat first,** none closer together than the music's heat allows. A hit off the beat comes at you only where its bar has fewer than two on it, or in the hottest music.
- **Heat, 0 to 1,** is the bar's loudness (60 %) and how many notes it holds (40 %), times the song's energy class.
- **The least time between two dodges** runs from cool to hot: 1.5 to 0.42 s on Normal, 1.9 to 0.6 on Easy, 1.1 to 0.32 on Hard.

### Step 3: the way through (where)

- **A path is drawn before any car:** at each dodge it moves one lane, right if the tune rose since the last one, left if it fell. At the road's edge it turns back.
- **The player never sees it.** Other ways through are just as good.

### Step 4: the cars

- **At each dodge, a car comes down the lane the path is leaving.** In hotter music one or two more lanes are blocked with it, so at the most one lane is open.
- **Every other hit gets a car too,** in the nearest lane the path is not using, or first in a lane that has been empty for 4 s (8 on Easy). It goes by on its hit and forces nothing.
- **A car's nose reaches your nose exactly on the hit.** So a crash, too, lands on the beat.
- **All oncoming cars do 20 m/s,** so none runs through another, and two in the same lane keep at least 2.5 m between them, 6 m round an extra.
- **Trucks come on kicks,** about one in three.

**How thick.** The owner: *"one concern is that the road will just be a wall of cars coming at you. which, maybe that's fine? it's like you're driving through thick traffic"*. Drawn from the driver's place it is thick traffic and not a wall: in a busy chorus of Livin' on a Prayer 12 cars pass in 2 seconds, near The Metal's busiest 22, and the road just ahead is open in both. But three cars in four force nothing, and in a crowd the beat is lost. So:

- **The extra cars follow the music.** A verse gets them on its beats only; a chorus or a drop gets them on every hit. Thick traffic then means the song has got big.
- **A car's headlights come on full one bar before it reaches you;** further off it is only a dim shape. So the lights come on in time with the music, and what is lit is what to read.
- **How thick is a dial,** to try from empty to full at step 3.

### Step 5: the check

- **A solver drives every song** on each level, at every setting of the traffic dial, before it is offered. Where it finds no way through, the extra cars round that spot are taken out and it drives again.
- **No hidden traps.** The player does not see the planned way and may be in any lane. Where a lane becomes a dead end, that may only be true in the last 1.5 s before the car that ends it, which is lit and close by then.

### The big moments (not in the paper test)

| Moment | The traffic |
|---|---|
| The first 4 s | Clear road |
| A build | One lane blocked at its start, three by its end (two on Easy) |
| The beat before a drop | Clear road: the drive already holds its breath there |
| A drop's first beat | A wall across the road with one gap |
| A breakdown | Its dodges and little else |
| A long sung note | A convoy that closes one lane until it ends (a typical song has 22 held over 1.2 s). In step 6; the rest of this table is in step 2 |

## 5. Dodges and scores

A dodge is judged when a car goes by in a lane you left in the last 0.6 s, by how long you had been clear of it:

| | Clear of it for | Press before the beat | Points |
|---|---|---|---|
| Razor | under 0.10 s | 0.10 to 0.20 s | 200 |
| Close | 0.10 to 0.22 s | 0.20 to 0.32 s | 100 |
| Clean | longer | earlier | 50 |

- **A car passing in the next lane** is 10.
- **The streak multiplies:** x2 from 10 dodges, x3 from 25, x4 from 50. A crash ends it.
- **The result is a share of a perfect run,** so songs can be compared: the solver's own run with every dodge a razor is 100 %.
- **No calibration.** Everything is judged by what is on screen. Late sound, from wireless headphones say, makes it feel off but not unfair; a dial can shift the picture to match.

## 6. Crashes and the city's power

- **Power runs from 0 to 100** and starts full. A crash takes 30. A clean dodge gives back 2, a close one 4, a razor 6.
- **The city is the meter.** Its lights follow the power, down to a quarter of today's brightness, and never go above today's. Your car, the traffic and the lane lines stay as bright as ever, so it is always playable.
- **A crash:** the lights cut out and flicker back, sparks fly from the car (`blast.ts` has them), and the music goes muffled for about a second. The car you hit is gone, and nothing can hit you for 1.5 s.
- **Out of power:** the music winds down like a tape stopping. The car's place on the road is the song's time, so it coasts to a stop with it. Then the picture goes dark and the result comes up.
- **Practice:** a switch that leaves crashes on but never ends the run.

How: the brightness by the one dial that already turns down everything but the car (`dimU`), with the traffic and the lane lines let off it as the car is. The muffling by a low-pass filter on the song's sound.

## 7. On screen

- **While driving:** the score, the streak and the power, small along the top. "Razor" and "Close" flash by the car.
- **Before:** the song's title, its difficulty out of ten, the level, start.
- **After:** the share of a perfect run, razors, closes, crashes, longest streak, your best, play again.
- **Keys:** arrows or A and D to steer, Space to pause, R to start over. The drive's own use of those keys (seeking, brightness) is off in the game.

## Where it lives

`drive.html?game=1`, on the drive's own page; since step 7 in the player too ("In the player", below).

| File | What | New |
|---|---|---|
| `game-plan.ts` | The song to a list of cars, and the solver | Yes |
| `game.ts` | Steering, crashes, scores, power | Yes |
| `game-view.ts` | The start, the score line, the result, the sounds | Yes |
| `main.ts` | The car's lane, the game's camera, the game's switch | Changed |
| `city.ts` | The lane lines; the traffic taken from a given list, up to 128 cars at once (64 now; the paper test's most was 96) | Changed |

**The frame's cost:** the drive's worst was 10.9 ms at 1440p before the equalizer, against the 16 ms limit. More cars will add to it. It gets benched after step 3, with a warning first.

## The order

| Step | What | How it is checked |
|---|---|---|
| 1 | Four lanes, the camera, steering, an empty road | Drive it |
| 2 | The traffic's plan and the solver | Tests over every song: the same traffic each time, every car on a hit, always a way through, no car through another, no empty stretch over 8 s while the band plays |
| 3 | The cars on the road, crashes shown with a flash, and a bot that drives the way through | **The first one to play. Stop here: is it fun?** |
| 4 | Close calls, the streak, the score, the result | Play; the bot's run must score 100 % |
| 5 | The city's power, the muffling, the end of a run | Play |
| 6 | A gamepad, a whoosh as cars pass, the streak on billboards; then roadworks on the long notes (in place of convoys) and a slalom on runs | Play |
| 7 | In the player as a third choice beside Concert and Night drive, with best scores kept | Play |

**To test on:** Sandstorm (fast, 1.1 dodges a second on Normal), My Immortal (no drums, 0.6) and The Metal (among the hardest, 1.3).

## What could go wrong

- **It feels like dodging, not music.** The biggest risk, and why step 3 is a stop. The dials for it: which hits are chosen, how strongly the beat is favoured, how late the cars become readable.
- **A song's drums were read wrong.** Then its cars are off the beat too. The game cannot fix a bad reading, but it will make one easy to notice.
- **Too thick to read.** See "How thick" above.
- **Too bright.** Dozens of headlights on top of everything else. The picture's overall brightness is measured against the drive's at step 3.
- **Slow songs are dull.** At 22 m/s a car takes 12 s to cover the last 500 m. If they drag, the oncoming cars go faster, not the road.

## To decide

Each has a pick, used unless the owner says otherwise:

1. **Does a run end?** Pick: yes, when the city's power is gone (about four crashes close together), with Practice to turn that off.
2. **Lane by lane, or free steering?** Pick: lane by lane. It is readable, exact and musical; free steering drifts between lanes and makes a near miss a matter of luck.
3. **Levels?** Pick: Easy, Normal and Hard, starting on Normal. The song still decides how hard each one is.

## What came out differently (steps 1 to 3, 2026-12-23)

Built as `drive.html?game=1`: `game-types.ts` (the lanes, the cars' sizes), `game-plan.ts` (the traffic), `game.ts` (the run), `game-page.ts` (the keys, the camera, the dials, the counts), with their tests. The page has dials for the level, the traffic, the camera's height and the lane change's length, and an autopilot (B). Scores, power and sounds are steps 4 and 5: a crash is a red flash, the car blinks for 1.5 s, and the counts are plain numbers.

**The traffic, over the library's 70 songs** (least / typical / most):

| | Easy | Normal | Hard |
|---|---|---|---|
| Dodges a second | 0.42 / 0.58 / 0.82 | 0.50 / 0.84 / 1.33 | 0.77 / 1.35 / 2.16 |
| The same in a song's busiest 10 seconds | 0.6 / 0.9 / 1.3 | 0.7 / 1.3 / 2.1 | 1.2 / 2.0 / 2.9 |
| Cars a second, the dial at half | 1.5 / 2.6 / 5.5 | 1.9 / 3.2 / 6.6 | 2.5 / 4.3 / 7.0 |
| Difficulty out of ten | 1.0 / 3.3 / 6.1 | 1.8 / 5.6 / 8.6 | 4.3 / 7.9 / 9.7 |

- **The autopilot** drives all 83 songs on every level at three settings of the traffic with no crash.
- **The way follows the tune** in 94 to 98 % of the moves where the tune moved and there was room.
- **Trucks are a third of the kicks' cars.** Planning takes 17 ms for a typical song, 270 ms for the slowest.

**What the checks changed.** The first version was measured against the audio itself, and driven by simulated players with slow, imperfect hands:

- **Ballads missed the beat.** A bar without drums borrowed the voice first, and singers do not sing on the beat: My Immortal's dodges fell a third of a beat off, with the piano playing on every beat under them. Now the part that keeps the bar's beats best is borrowed.
- **Dodges came a beat and a half apart** wherever a strong hit off the beat was picked. Now those on the beat go first. With both changes 93 % of the dodges are on a beat (85 before) and 90 % within 30 ms of an onset in the recording. A beat tracker given nothing but the dodges' times finds the song's pulse in 55 % of the songs (42 before), and with all the cars' times in 71 %.
- **Fair for perfect hands was not fair.** Places were found where a player with 0.06 s to spare was shut in for up to 4 s. On Easy and Normal none is left over 1.5 s. On Hard two moments ask for perfect hands (In Da Club, Bring Me To Life).
- **One could sit still.** The longest time without needing a press on Normal went from a typical 11 s to 6 s.
- **Drum rolls made one long vehicle** of a lane (13 cars nose to tail in Sandstorm): hence the 6 m.
- **A simulated careful player** finishes 100, 98 and 93 % of runs clean on Easy, Normal and Hard; one who watches only the next lane over, 38, 25 and 30 %. They are models: they never tire or misread a lane, so people will do worse.

**Decided while building:**

- **After a crash, a seek, a stutter, or traffic turned up,** nothing hits for 1.5 s. A stutter keeps the counts; the cars that came by unseen do not count. The game pauses when its page is out of sight.
- **The drive's title sign is left out:** it hung at the game camera's height and hid the first cars.
- **The oncoming cars lie on the road's slope;** the drive's stay level.
- **The camera's dial ends at 9 m,** under the countdown's numbers and the decks over the road.

**Known and left:**

- **Cars run about 9 ms late** against the recording (up to 23 in a song): the maps' drum times, not the plan's.
- **Sandstorm's loudest sounds fall between its beats,** and most of those have no car: adding them would pull the traffic off the beat.
- **A few songs are hard to tap** whatever the rules: A Way Away and Space Lion have little steady pulse to show. Not the ones to judge the game by.
- **In about one song in five the chorus is no thicker than the verse,** where the verse is already loud.

**The frame** (a quick look at 1440p, not a bench): within about 1 ms of the drive's at the same places. The bench is still to be run. The picture is 5 % brighter than the drive's on average (Sandstorm, ten places).

## The traffic turned round (2026-12-23)

**The owner, on playing it:** *"okay, that actually feels pretty good! though... we don't have to be going against traffic, we could just be going that much faster than the cars that are going in the same direction. doesn't that make more sense?"* It does: nobody drives four lanes the wrong way, a car is in sight for longer before it matters, and its tail lights face you.

- **The traffic goes your way** at 26 to 42 km/h (5 m/s and a tenth of your speed), and you come up on it at 15 to 54 m/s. Your nose reaches a car's tail exactly on the hit. The old direction was kept behind a switch until the owner had compared the two (*"lets keep our way"*), then taken out.
- **What to read:** a car is a dim shape until its brake lights come on, one bar before you reach it, with a red glow on the road behind it.
- **Tried first, and dropped:** traffic at a third of your speed. In fast songs its cars stayed beside you too long: a careful simulated player got through 27 % of runs clean on Hard, against 93 % with oncoming cars.

**What it costs.** You close on a car about half as fast, so it takes twice as long to pass:

| The library's 70 songs, typical | Oncoming | Your way |
|---|---|---|
| A car is beside you for | 0.16 s | 0.30 s (0.65 in the stillest song) |
| Cars in the next 200 m, Normal, the dial at half | 11 | 19 |
| Dodges a second, Easy / Normal / Hard | 0.58 / 0.84 / 1.35 | 0.58 / 0.84 / 1.19 |
| Difficulty out of ten, Easy / Normal / Hard | 3.3 / 5.6 / 7.9 | 3.3 / 5.6 / 7.1 |
| Runs a careful simulated player finishes clean | 100 / 98 / 93 % | 99 / 99 / 88 % |

- **Easy and Normal keep the same dodges.** Hard loses its quickest, 12 % of them: two dodges are never closer together than a car takes to go by and a lane change. Closer than that, a lane is not clear when it is needed again.
- **Hard was close to Normal in about seven of 83 songs** (Move Along, Welcome Home, Hier kommt Alex): already so quick on Normal that there is no room for more cars. Tighter spacing was tried and left no way through 36 songs for a player with 0.06 s to spare. It needed another lever: see below.
- **Lanes are kept in use:** a lane empty for 4 s (8 on Easy) gets the next car, on a beat unless none comes for another second. The longest time without needing a press is typically 5 s on Normal.
- **The camera's dial starts at 4.25 m** (it was 3): lower, the lens went through the trucks it passed.
- **Planning** takes about 0.1 s a song, 0.8 s at worst with the machine busy, so a change of level is a short hitch.
- **The frame** costs the same either way (8.4 ms at My Immortal's busiest look, a quick check and not a bench).

## A notch harder (2026-12-23)

**The owner:** *"i think the 9.0 level we currently have should be more like a 7.0 and that way things can get even harder ... we should tune up the difficulty just a little."*

- **The scale is stretched:** what was 9.0 reads 7.0, and 1.0 stays 1.0. The hardest song in the library is now 7.5 (Thnks fr th Mmrs and Call Me, on Hard). The room above is meant to be there.
- **Easy and Normal:** more lanes shut at once, and a few more dodges.
- **Hard has gaps two lanes over.** On a strong beat every lane within one press is shut, and the only way is to cross two lanes. Hard could not have more cars, since a lane must clear before it is needed again. There are 4 to 12 of these a minute, never two within 4 s, none in a build. In songs with a car on every beat a dodge gives way now and then to make the room. A player has to look further than the next lane.

| The library's 70 songs, typical | Easy | Normal | Hard |
|---|---|---|---|
| Dodges a second, before / now | 0.58 / 0.62 | 0.84 / 0.93 | 1.19 / 1.28 |
| Lanes shut at a dodge, before / now | 1.5 / 1.7 | 2.2 / 2.5 | 2.5 / 2.6 |
| Gaps two lanes over, a minute | 0 | 0 | 7 |
| Difficulty out of ten, least / typical / most | 1.1 / 3.3 / 5.2 | 2.1 / 4.9 / 6.7 | 4.4 / 6.4 / 7.5 |
| Runs without a crash, a careful simulated player, before / now | 99 / 100 % | 99 / 96 % | 88 / 81 % |
| The same, a slower one | 84 / 91 % | 76 / 70 % | 31 / 16 % |

- **The step is small on purpose, and easy to overshoot.** The first try gave Normal 21 % more dodges; in songs like Yellow and Children that turned a car every other beat into one on every beat, a whole level harder.
- **Where to go next for more:** a level above Hard has the scale's top to itself: see the next section.

## Expert (2026-12-23)

**The owner:** *"if the hardest songs are only a 7.5, how would anything get to a 10 now?"*, then *"can you think of any additional mechanics or edits that would make expert more challenging without just making it more dense?"*, and *"lets build expert with the first three"*.

Expert has Hard's traffic and Hard's gaps two lanes over. What it adds is timing and reading, not more cars:

- **Gaps that open on the beat.** Every lane but one is shut at the dodge, and a car beside you holds that one until 0.17 to 0.25 s before. There is no going early: about 0.2 s to press in, where Hard typically gives 0.4. The holder arrives on a hit of its own. One that would be gone too soon speeds up beside you and then drops away; its lights are blue where the others' are red.
- **Cars that change lanes.** A car ahead signals for about a bar, flashing amber on the beat with arrows on the road in the lane it is taking, and goes over on a strong beat, 0.85 to 1.8 s before you reach it. It leaves the gap you need. Three in four cut into your own lane; the others shut a lane that had looked open.
- **Forks with a dead end.** Two lanes are open at a dodge, and the next one is a wall whose only gap is ahead of one of them. The way out of the wrong one is back over two lanes, quickly. The wall's lights are on at least 1.2 s before the choice.

| The library's 70 songs, least / typical / most | Hard | Expert |
|---|---|---|
| Dodges a second | 0.76 / 1.28 / 1.80 | 0.69 / 1.14 / 1.64, a fork's wall not counted |
| Gaps on the beat, a minute | 0 | 9 / 23 / 36 |
| Cars that change lanes, a minute | 0 | 5 / 10 / 12 |
| Dead ends, a minute | 0 | 2 / 6 / 9 |
| Difficulty out of ten (as re-rated below) | 4.4 / 6.4 / 7.5 | 5.7 / 8.3 / 9.9 |
| Runs without a crash: a very good simulated player / a careful one / a slower one | 99 / 81 / 16 % | 88 / 15 / 0 % |
| Crashes a minute, the careful one | 0.05 | 0.5 |

- **The rating** is set by how often the simulated players crash, not by what is on the road. The hardest is Thnks fr th Mmrs, 9.9 (see "Expert re-rated").
- **Easy, Normal and Hard are unchanged,** car for car. A test holds them to it.
- **Every song can still be finished:** the autopilot gets through all 83 on Expert without a crash, and the traffic holds on other seeds too.
- **In a build** only the gaps on the beat come, and only in its last third. Having none at all made Expert play as Hard while the music climbed.

**Known and left:**

- **A signalling car can be trusted:** the lane it leaves is always the gap. If that turns out too easy, some could signal away from it.
- **The simulated players cannot say how hard it is to read** a lane changer or a fork at speed. They see everything the moment it is lit. Most of their crashes come at the gaps on the beat; a person will find the other two harder than the figures say.
- **With the lane change's dial at its slowest (0.35 s)** a few gaps in three songs cannot be made. At 0.30 s all can.
- **Seen in still pictures, not played at speed by me:** the app's window was closed, and a page out of sight stutters.

## The scoring (step 4, 2026-12-23)

**The first real run:** the owner played According to You on Expert, rated the hardest then (9.9; 9.1 since), with 6 crashes and 183 cars dodged in a row. A careful simulated player has 0 to 3 crashes on it, a slower one 7 to 13.

Sections 5 and 7 as built, with what is different:

- **A row is one dodge.** All the cars met on one hit are one row, told on the hit itself and not when the cars have fallen behind. Counts are of rows now, so they read lower than the cars counted before.
- **Points:** a razor 200, a close one 100, clean 50, by how long you had been clear of the row (under 0.10 s, under 0.22 s, longer). Times 2, 3 and 4 from 10, 25 and 50 rows in a row. A crash ends the streak and costs the row. A row you had nothing to do at counts as clean; the 10 points for a car in the next lane are left out.
- **Timing, in per cent,** in place of "a share of a perfect run". Each row counts for 100 % as a razor, 80 % as a close one, 60 % clean, and 0 if you did not get by. The plan's figure, tried on simulated players, gave a run that hit nothing about 30 % on Normal: it left out what most dodges are, and counted the streak twice. All razors is still 100 %, and a driver that leaves every lane at the last moment gets exactly that on every song and level.
- **The card before the song** has its title, the four levels with their difficulty and your best on each. Click a level to choose it.
- **The card after it** has the score, whether it is your best, the timing, razors, closes, longest streak, and what hit you: beat gaps, lane changers, dead ends, two-lane jumps, plain dodges, passing cars.
- **"Razor" and "Close"** flash on the road behind the car, on the beat. Clean goes without a word.
- **Your best run** of each song and level is kept in the browser, by its points. Not kept: a run the autopilot helped with, one begun part way through, or one with the traffic or the lane change moved from the game's own. What is put right before the first car does not count against it, and the first card says so while a dial is off.

| Simulated players, the library's 70 songs | Easy | Normal | Hard | Expert |
|---|---|---|---|---|
| Timing, a careful one: least / typical / most | 60 / 63 / 71 % | 60 / 65 / 76 % | 63 / 70 / 78 % | 69 / 77 / 83 % |
| Points, a careful one, typical | 32,000 | 54,000 | 95,000 | 106,000 |
| Points, a slower one, typical | 32,000 | 52,000 | 86,000 | 71,000 |

A long song has more points in it than a short one, so points compare runs of one song, and timing compares songs.

**What the review found** (two readers, each with a second to check them), all of it fixed:

- A clean run was not kept if a dial had been left moved, or the autopilot on, and it was put right only on the first card.
- The score was lost where the sound took more than 0.25 s to come back after a pause. The run now waits up to 3 s for it.
- A crash into a dead end cost the timing nothing: 23 of them still read 100 %.
- A car hit from the side after its row had been got by was named as that row's: "dead end" to someone who had got through one.
- "Play it as a game" opened in the middle of the song, where no run can be kept. It opens at the start now.

## The city's power (step 5, 2026-12-23)

Section 6 as built. The numbers are the plan's: a crash takes 30 of 100, a dodge gives back 2, 4 or 6 (clean, close, razor).

- **The city is the meter.** Its light falls with the power to a quarter of its own. Your car, the traffic, the brake lights and the road's lines stay exactly as they are, their glow with them. A thin bar under the score says the same, red when one more crash ends it.
- **A crash:** the city goes black, flares up once and comes back over 0.9 s; sparks fly off the side that was hit; and the song is heard as through a wall for a second.
- **The song's own sound is never sent through a filter.** The page's clock is that sound's, and anything put between them would shift the cars off the beat. It is only turned down for a second, and a muffled copy of that second, read from the same file, is played over it.
- **Out of power,** the song winds down like a tape over 2.4 s, the car rolls to a stop with it, the picture goes dark, and the card says when: "The lights went out at 0:46 of 3:43". Space does not wait for it. Such a run is not kept as a best.
- **Practice,** a switch in the page's bar: the lights go out and come back, and the run goes on. It is kept as a best only if they never went out.

| How often the lights go out, simulated players, 70 songs, two runs each | Easy | Normal | Hard | Expert |
|---|---|---|---|---|
| A careful one | 0 % | 0 % | 0 % | 1 % |
| A slower one | 0 % | 0 % | 1 % | 16 % |
| A poor one | 3 % | 4 % | 20 % | 98 % |

Four crashes within a few seconds end a run; six spread over a song, as the owner had on According to You, do not.

**Worth knowing:** the drive's brightness dial (`dimU`, 0.7) turns down the picture's alpha as well as its colours, and the tone mapping divides that out again, so it works on what has already been tone-mapped. The look at 0.7 was chosen that way and is left alone. The city's power has a dial of its own, on the colours only.

**What the review found** (two readers), all of it fixed: the cars' reflections in the wet road came back up to nine times too bright as the lights flared up; the car blinked out of sight as it rolled to its stop; a stutter then put it in another lane; the card could tell an earlier blackout's time, in a run begun in practice; a pause in a blackout could play it twice.

## Expert re-rated (2026-12-23)

**The owner,** after Sk8er Boi on Expert (10 crashes by 1:20, on a small screen and distracted): *"it did feel like it might have been a little harder"* than According to You, which was rated 9.9 to its 9.0. It is: a careful simulated player crashes 0.91 times a minute in it, against 0.40.

- **Why:** the rating counted how many gaps open on the beat, not how tight they are. Sk8er Boi's open 0.18 s before the beat, According to You's 0.23 s. Over 69 songs the tightness is what best tells how often the simulated players crash. That gaps come back to back adds nothing by them.
- **The rating now** counts each gap by how little it leaves to press in. It accounts for half of the spread in how often they crash, where it was a third. Past 9 the scale closes up, so ten is never quite reached.
- **What moved:** Sk8er Boi 9.0 to 9.7, According to You 9.9 to 9.1, Run Boy Run 8.4 to 9.4, Heaven 7.7 to 8.6, Another Woman 8.7 to 7.9. Easy, Normal and Hard are as they were.
- **Only the rating:** the traffic is untouched. The gaps could all be made to open at the same moment, 0.21 s before the beat, so that a song's tempo does not decide it. The owner: *"lets fix only the ratings for now"*.

## The way out of a dead end, and blue lights (2026-12-23)

**The owner,** after The Metal on Expert (13 crashes, 7 of them in dead ends): *"every single time you go the wrong path (so you have to double move) the traffic also does the pull ahead so you crash automatically. that's a little annoying ... i'm wondering if we should have an indicator on cars that are going to pull ahead? it could be something more subtle that the lane changing ones, which look great"*.

- **It was so:** a review had found that two quick presses got out of most dead ends, and the car in the lane between had been made to pull ahead and shut them. In The Metal it did in 83 % of them, and 96 % had no way out.
- **Now nothing does.** The lane between is clear for at least 0.32 s before the wall, and a double move out can be begun for 0.2 s or more: about as long as a beat gap gives. Staying in is still a crash.
- **In songs with a car on nearly every beat** there was no room for that. With no fork for 14 s a dodge gives way to one: every song has them, 1.3 to 9.2 a minute, typically 5.
- **Blue lights:** a car that will pull ahead beside you has blue lamps and a blue glow on the road behind it, from when its lights come on a bar before, brighter while it pulls. Steady: the lane changers' amber blinks.
- **A drop's wall** came out a car short in Sandstorm where the next move followed close on it. Fixed on every level; on Easy, Normal and Hard the project's own 13 songs did not have it.

## In the player (step 7, 2026-12-23)

**The owner:** *"Yeah let's start with step 7. The full integration with ui etc"*. The player is as it was, with a third choice beside Concert and Night drive.

- **Into it:** the Game button, or **R**. The music plays on while the game loads behind the show on screen, then goes down with it as the game fades in, and the game waits on its card at the song's start. A game already loaded for the song is there at once.
- **Out of it:** V goes back to the view last watched. If the run was not begun, the song is given back where it was, playing if it was. If it was, the song goes on from there.
- **While you drive** the player's bars and panels are away, and its keys with them (N, X, Q and the rest are an inch from A and D). Moving the mouse brings the bars back for a moment; Escape or Space pauses.
- **A song's end is not the queue's:** the result stays up. Space plays it again; N, or its button, goes to the next song on the queue, which waits on its own card.
- **The settings** are behind the level, at the end of the player's bar: level, practice, autopilot, camera height, traffic, lane change.
- **The best runs are the library's,** in `scores.json` beside its playlists, and no longer one browser's. What a browser still had goes up the first time a game loads in it. In the game view each song in the lists shows its best on the level chosen, and every level's when pointed at.
- **Notes and links** keep the game's level, and open at their moment. Such a run is not kept as a best, as it does not begin at the start.
- **The card stands over the city** now, not over black: the game does without the drive's opening fade.
- **While an import runs** a song being driven has 60 frames a second, where a show watched has 33.

**How it holds together:** the player owns the song. A frame's page asks it for the time (`views.ts`: `clockOf`), which for the game is the song's start until the song is its own; the game asks the player to play, seek, slow down and turn down the song (`show-view.ts`: `GameSeat`), and only the show in front is listened to. The game's own page is unchanged.

**Found on the way:** with the controls hidden (H), moving the mouse over a show did not bring them back, though it was meant to: a show in a frame keeps the mouse to itself. It does now, in every view.

**What the review found** (four readers, their findings then checked by four more), all of it fixed:

- **The game kept its hold on the song after another view had been asked for.** V and then R, while that view loaded, threw the song back to 0:00; and the lights going out in those seconds left the other view silent. It has no more say from the press on, though its car is still steered till the other view is there.
- **A note's moment outlived the note:** opened where the game was loaded already, or left before it was up, it was used up later, by a game that then began in the middle with no card.
- **A run begun from a place sought on the card** could be kept as a whole one's best.
- **Paused while the lights went out,** the result did not come up until something was pressed.
- **A worse run written over a better one** kept by another tab since. And a `scores.json` that cannot be read no longer keeps the player from starting: it is put aside, and the browsers' own copies fill it again.

A second look at the fixes found six smaller ones, fixed too. The one worth knowing: the level already lit, pressed again in the settings of a paused run, threw the run away.

**Not measured:** the game's cost in frames, in the player or out of it. A second show is loaded behind it as it is behind the other two, and is not drawn.

## Close passes, the gamepad and the boards (step 6, first part, 2026-12-24)

What step 6 is was talked through again with the owner. First built: the four things below. Then **roadworks** on the long held notes in place of the convoy (the next section). Last a **slalom** on drum fills, solos and other runs (the section after that).

**The razor is a little easier.** The owner: *"it should be a little easier to hit the razor window"*. Clear of the row for under 0.12 s now (0.10 before). Close and clean are as they were, and so is what each gives back of the city's power: with the wider razor alone the simulated runs end as often as before.

**A car passed right beside you** gives 10 points, dodged or not, whatever the streak, and is heard. The owner's first thought was to call every such pass "close". Tried on simulated players over 13 songs, that was nine rows in ten, because a car just dodged is in the next lane: "close" would have said nothing any more about how late you left it.

**The whoosh.** The owner: *"it needs to be clear, but subtle or it will get annoying fast"*. There are about two such moments a second, three at the busiest. So:

- **It is noise and no note,** so it is never out of tune, and no two are alike. A truck's is lower.
- **A razor's is a blade's swish:** in softly, up and down again, moving out to the side. It was high, sudden and short at first; the owner: *"it's a little harsh, and almost sounds like a percussion instrument, but isn't"*.
- **It comes from the car's side,** on the hit, and is gone in a third of a second or a little more.
- **It is only as loud as the song asks.** Its level is set by what the song has in the whoosh's own range at that moment, where the song leaves it the most room (from the spectrum the skyline's equalizer reads). Set by the song's loudness alone, it was lost in The Metal and stood out of Someone Like You.
- **It is lower where cars crowd,** and silent for the second a crash is heard as through a wall.
- **Its loudness is a setting** ("Whoosh", 0 to 200 %), beside the others.

**The calls behind the car.** The owner: *"we should have a brighter and more stylized and cool 'Razor' toast when you get one. the close ones are fine to be smaller and more subtle"*. "RAZOR" is in chrome letters now, slammed in white hot, cut through by a stroke of light the way the car went, its halves sliding apart as it goes, 0.76 s in all. "CLOSE" is small and gold with a line drawn under it, 0.5 s. Both are the page's own layers over the picture, moved by transforms alone.

**A gamepad.** The left stick, the D-pad, the shoulders and the triggers steer, one lane a push. A (✕) starts and goes on, Start pauses, Back starts the run again, Y (△) goes to the next song from the result. The cards name its buttons while one is there. It shakes on a crash and lightly with the kick; "Gamepad rumble" turns that off. A push counts from when the pad says it came, not from the frame that read it. Nothing is started by it while another window is in use, and the screen is kept on while a song is driven.

**The streak on billboards.** From five in a row, boards beside the road show it, one every seven seconds of driving; as the multiplier rises they flash "X2", "X3", "X4", in the score's own colours. Without a streak they are billboards like the city's others.

| Simulated players, 13 songs | Easy | Normal | Hard | Expert |
|---|---|---|---|---|
| Razors, a careful one, typical | 1 % | 8 % | 17 % | 36 % |
| Timing, a careful one, least / typical / most | 60 / 63 / 73 % | 62 / 65 / 78 % | 64 / 72 / 78 % | 72 / 80 / 85 % |
| Points, a careful one, typical | 39,000 | 85,000 | 126,000 | 137,000 |

(Other songs than the 70 of the table under "The scoring", so the two do not compare.) Scores come out a little higher than before for the same driving; the best runs kept from before stand as they are.

**What the review found** (three readers, each with a second to check them), all of it fixed:

- After a restart the kick was not felt again until the song had come past where it was left.
- The first press on a pad was lost: a browser tells a page of a pad only once a button is pressed.
- A trigger held lightly steered again and again, and a pad the browser sees twice (itself, and the Xbox pad a program makes of it) moved two lanes a push.
- While another view loads the keys still steered the car and the pad did not.
- The car beside you as you hit another was heard over the muffled song.
- A board could stand hidden behind one of the highway's own billboards.
- The test that said a razor's whoosh is marked never looked at the mark.

**Not heard or felt by me:** the whoosh's level was set by measuring it against six songs, and the rumble has only been seen to be sent. Both have settings.

## Roadworks (step 6, second part, 2026-12-24)

**The owner:** *"instead of the convoy, we could do that as the road works? then we aren't putting in MORE cars, it's a section blocked by road constructions? not sure which feels better or is easier."* Roadworks were a little more to build and are better: they add no car, and as they stand still on the road their length is the note's own, to be seen from far off.

- **When.** While a note is held for 1.5 s or more and is really to be heard: the voice's first, else a guitar's, a piano's or a synth's, which must not be buried under the band nor have died away. Quick words on one pitch are no held note. Your nose reaches the first board as the note begins; your tail clears the last as it ends (5 s at the most). None over a drop, in a build or in a tunnel.
- **Where.** An outer lane, the right one for a high note and the left for a low one. Never an inner one: the lane outside it would be a place with no way out and nothing to dodge.
- **The traffic goes round them.** The way through keeps out of the lane, and so does every car. The traffic moves and they do not, so a car met just past them would be seen to drive through them on the way: it is not drawn until it is out.
- **Driven into** they are a crash, and stay where they are: you are pushed back into the open lane. In the moments after another crash they push you over and cost nothing.
- **In the lane beside them** the power comes back at 6 a second (about half a crash's worth for a typical one) and 10 points come in every tenth of a second. Along the barriers runs a line of the meter's own cyan; the lamps flare as you ride there, and the meter glows.
- **No two-lane gap, fork, lane changer or beat gap by them.** With one lane gone the beat gaps had a careful simulated player crash three times as often there as elsewhere, where the player is to be drawn to them.
- **What stands there:** a board of chevrons that step on the beat, striped barriers with a lamp on every other one that burn for as long as the note, work lights, a digger in the longer ones, and two small boards ahead of it by the road.

| 83 songs, typical | Easy | Normal | Hard | Expert |
|---|---|---|---|---|
| Roadworks a minute | 1.2 | 1.4 | 1.6 | 1.7 |
| Dodges during one | 1.4 | 2.0 | 2.7 | 2.6 |

They last 2.5 s on average. On Expert The Metal has 2, According to You 3, Sk8er Boi 4, Sandstorm 5 and Someone Like You 15. There are 2 to 4 % fewer cars than before. On ten songs the simulated players crash about as often as without them, a careful one on Expert less (0.6 a minute, 1.0 before). Every song has its way through on every level at every setting of the traffic; without roadworks (`planGame`'s `works: false`) the cars of Easy, Normal and Hard are the very ones they were.

**What the review found** (three readers, each with a second to check them), all of it fixed:

- In music with next to nothing in it and no beat, Hard and Expert could not be laid out at all. No song of the library is so sparse.
- A third of the voice's roadworks stood on quick words sung on one pitch, not on a held note.
- A press to get out that came a hair too late took the car two lanes over, and which it was hung on the frame rate.
- The autopilot, put down beside them just after a seek, steered back into them over and over.
- Whoever was pushed out unhurt could be charged a crash on the way out.
- More than half a minute ahead they were drawn black, and their chevrons stepped off the beat.

The tests found two more: right before and after them the way through asked for a dodge with no car, there being no room for one.

## Slaloms (step 6, last part, 2026-12-24)

**The owner:** *"the slalom sounds pretty interesting, we might be able to make that a thing that can come from drum fills OR solos, or other things. gotta be playable though."*

A slalom takes you right across the road, edge to edge, in three quick steps on three notes of a run. At each step the lane you are in shuts and the next one opens, so the way through is a diagonal.

- **When.** On a tune that climbs or falls over three even notes, by four semitones or more: a solo's, a lick's, the lead's, the voice's, or another part's. Or on a drum fill down the toms, which is worth the most. It must be heard over the band. A groove on the toms is no fill, nor is a roll on the snare alone, and a hit under a quarter as hard as the song's loud ones is not counted.
- **Which way.** To the right as the tune climbs, to the left as it falls. A fill goes whichever way suits.
- **How quick.** Each step is a note that is played, 0.3 to 0.6 s after the last on Expert, 0.5 to 0.7 on Easy. Where the run is quicker than that the steps are on its beats and half beats, never on every third note of it: that would be a rhythm nobody hears.
- **The road clears for it.** No other row comes in the 0.7 s before or the 0.6 s after, and no passing car among its rows. None is laid over a drop, in a build, or by roadworks.
- **On Hard and Expert the lane past the next one is shut too**, where there is room, so it is taken step by step. On Easy and Normal who crosses early may.
- **To be seen coming.** An arrow is painted on the road at each step, in the lane it goes to. The rows' lamps and the arrows light one after another about a bar ahead, in the run's own rhythm, and each arrow flashes on its note.
- **Driven whole**, a lane at each of its three notes (after the note before it will do, crossing the road at once will not), it is worth 300 points times the streak and a "SLALOM" that sweeps off the way you went. The card at the end counts them. It gives no more power than any three rows: the power's balance stays (*"i got really close to the lights going out a couple times, so it felt pretty good"*).

The way through has to reach the road's edge just then, and every dodge moves it one lane, so for one time in two it would come out a lane off. For a tune, whose way is fixed, the weakest of the few dodges before it is let go. Where there is no way to it all the same, the song is laid out again without that one.

| 83 songs | Easy | Normal | Hard | Expert |
|---|---|---|---|---|
| Slaloms a minute | 0.5 | 0.8 | 1.1 | 1.3 |
| A step, typically (s) | 0.59 | 0.47 | 0.44 | 0.43 |
| Songs with none | 21 | 12 | 8 | 5 |
| A careful simulated player crashes in | 0 % | 0 % | 3 % | 2 % |

On Expert The Metal has 3, Sandstorm 4, Amaranth 7, Sk8er Boi 8 and According to You 9. A third of them are the voice's, a third the lead's, one in fifteen a drum fill's. Simulated players crash about as often on Expert as without them (0.6 a minute for a careful one), and on Hard a little more (0.11 a minute, 0.06 before). Every song has its way through on every level at every setting of the traffic; without them (`planGame`'s `slalom: false`) the cars are the very ones they were.

**What the review found** (three readers, each with a second to check them), all of it fixed:

- Each note of a run goes to the drum struck with it, where there is one, and two of them moved toward each other made a step of 0.23 s out of 0.31. The three are now measured where they are laid.
- Some fills ended on a tom a tenth as hard as the song's others, or one there was no sound to be found of.
- On Easy and Normal who came to the first arrow from the far side, and took all three on their notes, got nothing for it.
- A stutter that swallowed the last row of one slalom cost the next one too.
- The next row's "Close" wiped the word off the picture before it had gone.
- The first mend of the third of these paid who swerved over the whole road on the first note: a second reading of the fixes found it.

**On film.** `scripts/export.mjs <song> game --presses run.json` makes a video of a run (rig/README.md, "Export a show to video"): first made of a careful simulated player's Amaranth on Expert, at the owner's wish. The review found that a run whose lights go out went on crashing in the sound to the song's end: its film now winds down with it and is over a few seconds after.

## Weaves and star power (2026-12-24)

**The owner,** on playing the slaloms: *"those feel pretty good! they aren't hard to hit, but it's kinda like star power from guitar hero. are there any that are long that go back and forth?"* There were none. And to weaves with star power for them: *"Build both"*.

**A weave** is a slalom that goes on: 7 to 13 steps, a lane a note, back and forth along a passage of a tune.

- **When.** On a passage of even notes that moves and is heard over the band: a solo's or a lick's before the lead's, the voice's, and another part's. It is worth more the longer it is, the closer it goes with the tune, and the more it crosses the road in lines and not to and fro between two lanes.
- **Which way.** Right as the tune climbs, left as it falls, wherever the road allows; seven steps in ten at the least go with it. It turns only where the step is long enough for the car just left to have gone by.
- **On the beat.** Where the run is quicker than a weave can turn, its steps are on the beats, one or two of them long, or half a beat each; never one and a half, which puts every other row between the beats.
- **Rare.** Three in a song at the most, 40 s apart at the least. They are laid before the roadworks and the short slaloms, which keep off them. No other row and no passing car comes among theirs.
- **What each step shuts.** Every lane but the next one on Expert, the lane being left and the one on the wrong side on Hard, the lane being left alone on Easy and Normal.
- **Its arrows are gold.** Whoever comes off it sees the rest of them go out and turn to plain paint: the line is still there to follow, and the prize is gone.

**Star power** is what one driven whole is worth, with 100 points a step times the streak. For 10 seconds everything counts double, the city is at its full brightness (it is drawn at 0.7 otherwise) with all its lights on whatever power is left, the score has a gold frame with a line along it that runs out, and the boards say so. A second weave driven whole meanwhile begins it anew. The power's balance stays as it was: star power lights the city and gives no power.

Over 83 songs on Expert there are 147 weaves in 66 of them, 10 steps and 6 seconds long as a rule; on Easy 109 in 50, whose steps must be longer. Two in three step on every beat, the rest on every other. The short slaloms make some room for them: 1.1 a minute on Expert, 1.3 before. A simulated player who drives them by their arrows, pressing in the middle of each gap, gets 94 % of them whole with a steady hand (35 ms), 93 % at 50 ms and 35 % at 75 ms, and is hit twice in one in 7 % at the most. Simulated players crash no more often than without them. Every song has its way through on every level at every setting of the traffic. The autopilot drives them too.

**What the review found** (three readers, each with a second to check them), all of it fixed:

- More than half of the weaves stepped every beat and a half; and of those that stepped on whole beats some sat between the beats all along, against the kick.
- Some steps went by a bass note under the tune and not by the tune.
- A weave could come so near the song's end that there was nothing left for its star power, or get quicker along the way.
- A passage counted as a solo if it only touched one.
- On Easy and Normal the autopilot let the weaves go by.
- The score box jumped as star power came and went.
