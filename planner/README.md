# Refract planner v0

The show as a compiler from map to cue sheet ([docs/PLAN.md](../docs/PLAN.md), Phase 2). `plan(map, seed)` is a
pure function of a schema 1.0 song map (`maps/<slug>.json`) and an integer seed: two calls give byte-identical
sheets, and the seed reaches only structural choices (which element of a section enters first, which palette
variant a section wears). Nothing timed reads it. The output is `maps/<slug>.cues.json`, keyed to the map's own
bar indices and beats, in the shape the rig's cue engine (`rig/src/cues.ts`) executes: the rig plays it by
default (`rig/`, `npm run dev`, `?scene=house&track=one`), on the map's own beat grid, through the scene file's
role map ([Binding to the rig's scene file](#binding-to-the-rigs-scene-file)).

v0 has the **pulse layer** and the **structure layer**. No punctuation from moments, no climax, no builds.

## The song reading (`src/reading/`, the rebuild's first stage, 2026-11-09)

The planner is being rebuilt as a library and rules ([docs/SHOW-LANGUAGE.md](../docs/SHOW-LANGUAGE.md), section 7,
decisions 14 and 15), and its first stage is the **song reading**: what a show designer reads off a song, from the map
alone. `readSong(map)` is a pure, deterministic function of a schema 1.x song map (no seed, no I/O; it runs in Node
and in the viewer, about 20 ms a song). The rules read the lanes at each bar; the map's section labels and identity
letters are only a hint (shown beside each section, never used). The owner judged it **a good first draft**
(2026-11-09, after two looks in the viewer).

```bash
node src/read.ts one                  # the reading, section by section (bars 0-based here, 1-based in the viewer)
node src/read.ts one --json           # all of it
node src/read.ts --score --notes      # against the six target shows' answer keys and the owner's notes
node src/read.ts --score --write      # ... and record the scores the tests hold (answer-keys/scores.json)
```

**What it reads**

| layer | how (module) |
|---|---|
| per bar | `bars.ts`: the kit plays where its lanes hit and the drums stem sits within 20 dB of the song's kit level (a shaker 30 dB under the beat, ghosts of the bass line in the kick lane, are not the kit); a run of four bars or fewer with no kick and the stem 15 dB under that level, the kit out either side, is claps, not the kit arriving; the kit carries through bars its lanes lose while the stem stays within 3 dB of the level it had, after two bars of the kit and never into a hole (both since the audit of 2026-11-11, below); the kick, the snare, the hats; a roll in hits per beat (and a kick past eighths); onsets per pitched lane, chords folded; the voice's sung share (its lane gated by its stem); the density; the loudness, its level within the song's range and its slope over four bars; the quietest beat; the band's chroma |
| the grid's trust | `trust.ts`: a bar's tempo against the local tempo (a run of sixteen steady bars with the kit is a section's tempo, so One's real tempo changes are not doubts), double or half time, the spread of its beats inside the bar (a loose grid at a steady bar tempo), beatless bars and the opening before the grid; odd bars only where the song's own odd bars are rare (two at most are a splice) |
| the voice | `voice.ts`: its gaps of two beats and up (the start and the end count), and per bar sings / gap / none; no voice where the vocal stem's notes sit 4.5 dB and more under the other stem at their median (`VOICE_UNDER`): a lead bleeding into the stem (The Black Mages' Battle Theme and J-E-N-O-V-A, 2026-11-17, instrumentals at -6.6 and -6.9 dB, the first given a singer on its 15 % of "sung" bars; every sung song in the library -2.5 dB and up) |
| the lead | `lead.ts`: the pitched lane the ear follows (coverage, exposure in the voice's rests, a figure rather than pads, heard first; the `other` stem, which catches everything, at 0.85); per bar alone / under / out, and whether it *leads* (exposed and new) or only repeats (under the voice, or the same figure over eight bars of the kit) |
| the class | `energy.ts`: still where the kit plays under a quarter of the song; otherwise one score from the kit's hit rate, the master's loudness, the tempo and the sixteenths' share (slow under 0.48, mid under 0.70, fast above); frantic is a fast song at 140 bpm or more swinging nine LU between breakdowns and drops (one labelled example: the weakest rule); a groove song is mid at least: the kit through nine tenths of it, its loudness swinging under 5 LU, over the sub within 10 dB of the mix or a hip-hop or disco tag at 0.4 (the owner on In Da Club, 2026-11-11: probably slow by feel, "mid because of the song and genre"; it lifts no other song); a rock song is mid at least too: the kit through nine tenths of it, its loudness swinging under 6 LU, one of the tagger's rock genres at 0.4 and its aggressive and energetic tags together at 0.15 (the owner on their library, 2026-11-15: "dancing queen is fine, but hells bells and living on a prayer look too tame since they are rock songs"; "Energy: the song's class before its passages", below) |
| sections | `sections.ts`: a segmentation of per-bar "what plays" vectors (each feature scaled by its spread in this song) paying a price per section, with bonuses where the map's boundaries (measured) sit, a crash lands, a lane comes or goes, or a length is whole phrases; one- and two-bar events (a 4 LU dip, the band stopping, a near-silent beat) and the voice leaving for three bars or more stand alone |
| functions | the grammar's rules, thresholds scaled to the song's loudness swing: intro (before the voice sings near its own level, capped at sixteen bars and a sixth of the song), build (rising into something louder: loudness, a real roll, density, band, or the kit without its kick; a pre-drop at the drop's own loudness with the bass stripped ("The low end tells a drop" below); a long climb of rising sections, less the section the band lands on ("A climb ends where the band lands" below); the approach to a hole), hole (a short quiet section opening onto different, louder music), drop (a surge out of a build, a hole or a breakdown: the loudness, the band slamming in, the kick landing, the roll stopping dead, or the low end slamming back in where the build was as loud as the drop; only in mid, fast and frantic songs, sung in a sung song, and the first arrival only near the top), breakdown (subtracting the kit, the loudness or half the band), break (any other short interruption), instrumental (the band without the voice in a sung song, or in any voiced song outside the drop grammar), verse and chorus (where the voice sings, by two votes of three: its register two semitones over the verse's, its notes a bar 1.4 times the verse's, and the map's own label saying chorus, a hint that never decides alone; by loudness and density elsewhere), a pre-chorus heard into a chorus each time is a build, bridge (sung music heard once, after the second chorus and before a later one, in the back half), outro |
| returns | letters by a bar-against-bar similarity of the harmony, the voice's notes, the lanes and the loudness, within a function family, and a return count per letter (the growth of its look); since the audit of 2026-11-11 a chorus or a drop is also compared a key up (one to three semitones), and a sung chorus or verse whose melody repeats an earlier one's returns at a lower bar; these only add returns, and a return found that way leaves its letter unused, so the later letters keep their names |
| phrases | every four bars from each section's start (eight in a double-time stretch), the eight-bar ones major |
| level rules | `levels.ts`: surge and fall (5 LU into a bar), near silence inside the song, the loud and quiet lines crossed and held, the kit, the voice, the bass and the lead coming in or going out |
| signature | `signature.ts`: a candidate; since schema 1.1 a strong `sub` onset ringing over a beat where the kick plays no pattern (Sandstorm's booms), recurring over eight bars or more |
| solos | `solos.ts` (2026-11-10): where a pitched part (`guitar`, `piano` or `other`) plays its own line over the band, the voice out (its rest, its stem gone, or a section read as instrumental), past the intro and before the outro, the kit on for half of it, four bars and more; each bar weighed against the same part where it accompanies the voice: its upper notes over the part's ceiling there (a lead over rhythm guitars in one stem shows), the share of its notes over that ceiling, its range, its rate; smoothed over three bars, bridging a two-bar dip; a run repeating its bars (an arpeggio, a riff) is a figure, not a solo; each with how sure (0..1), its lane, lift and range |

**How it is scored.** `answer-keys/<slug>.json` transcribes each target show's `song_map` (with its ledger and its
look reuse) into sections with a function and a music letter, phrases, drops, builds, holes, the lead and where it
leads, the voice's gaps and sung spans, the untrusted spans and Sandstorm's booms, on each sheet's own bars
(Sandstorm's own grid, Children's lead-in bars); the scorer (`score.ts`) compares on times, within a bar.
`answer-keys/owner-notes.json` holds the owner's notes from the viewer as point checks. The tests hold every number
as a floor (two points of slack), check purity and structure, a synthetic song's grammar, and that the scorer gives
a reading built from a key full marks.

| song | class | boundaries | functions | drops | builds | holes | leads | voice | grid trust | returns | solos | overall |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Someone Like You | still ✓ | 0.88 | 0.92 | 1 | 1 | 0.80 | 0.97 | 0.84 | 0.83 | 0.71 | 1 | 0.90 |
| Losing My Religion | slow ✓ | 0.73 | 0.84 | 1 | 1 | 1 | 0.86 | 1 | 1 | 0.83 | 1 | 0.93 |
| Children | mid ✓ | 0.65 | 0.94 | 1 | 1 | 1 | 0.80 | 1 | 1 | 0.60 | 1 | 0.91 |
| Sk8er Boi | fast ✓ | 0.87 | 0.88 | 1 | 1 | 1 | 0.93 | 0.95 | 0.32 | 0.71 | 0.93 | 0.87 |
| Sandstorm | fast ✓ | 0.59 | 0.73 | 1 | 0.80 | 1 | 0.97 | 1 | 0.69 | 0.52 | 1 | 0.83 |
| Becoming Insane | frantic ✓ | 0.74 | 0.67 | 0.86 | 0.89 | 0.50 | 0.61 | 0.88 | 0.14 | 0.29 | 1 | 0.68 |
| **mean** | 6 of 6 | 0.74 | 0.83 | 0.98 | 0.95 | 0.88 | 0.86 | 0.95 | 0.66 | 0.61 | 0.99 | **0.85** |

The lead lane is right on all six (Sandstorm's riff is in both `guitar` and `other`, and the scorer accepts the same
part in another lane). Sandstorm's booms: 54 % found, 67 % of the candidates booms. The owner's notes (One, Sk8er
Boi, Get Lucky, Amaranth, Once Upon a Time): 20 notes, 96 % of the noted bars read as the owner said. Every note was
met by changing a rule and re-reading, never by editing an output, and every rule change held the six keys.

**Solos, added 2026-11-10** (docs/SHOW-LANGUAGE.md, "Remaining questions" 7: the rules gave an instrumental the
lead's treatment where the lead leads for half of it, which an instrumental's riff does too). The six sheets mark one
solo or lead break between them, Sk8er Boi's guitar break (70-77, `solos` in its key: the lead guitar over the
chorus's chords, a quarter of the `other` lane's notes over G4 there and none to four in a hundred elsewhere); every
other bar of the six keys is a bar without a solo, and the scorer compares on time (a key without one weighs a false
solo against eight bars, as the grid's trust does). The reading finds Sk8er Boi's at 70-76 (0.93) and no solo in the
other five (1 each); the solos sit outside the overall, which stays comparable with the scores before. On the unseen
tracks it reads One's 88-95, 166-190, 197-200 and 213-227 (its gallop, its machine gun and its closing riff sit an
octave under the guitar's sung register and are not) and nothing else: Becoming Insane's sixteenth arpeggio at 48-64
climbs and spans like a solo but repeats its bar (0.85, One's solos about 0.3), and Children's high piano over the
pads at 122-129 has no kit under it. Every other score is unchanged to the digit, and the owner's notes still read 96 %.
**The owner's look (2026-11-11)** at the generated shows the solos changed (One, Sk8er Boi), with In Da Club as mid and
Get Lucky on its own genre's palette and face: "they all looked pretty good, i think we can lock this in".

**Returns, improved at step 3** (2026-11-09; they were 0.47, and growth on return depends on them): the turns (builds,
holes, breaks) return by function, since every sheet wore one look on each (a riser is a riser whatever plays in it);
a run of builds is one climb with one letter, returning where another of a like length came before; a drop is
compared with the earlier drops at a lower bar (`SAME_DROP` 0.74: the hook returns with its top line varied); and a
chorus or a drop may be the head of a longer one returning (the two compared over the shorter's length). Children 0.33
to 0.60, Sandstorm 0.10 to 0.52, Becoming Insane 0.21 to 0.29, Someone Like You 0.62 to 0.71; nothing else moved.

**The audit's three fixes (2026-11-11;** [docs/AUDIT-2026-11-11.md](../docs/AUDIT-2026-11-11.md), `audit.test.ts`**).** An
audit of One, Amaranth and Get Lucky set every bar's reading beside the stems' envelopes and found the reading wrong
in three repeatable ways, each now a rule:

- *The kit's lanes against the drums stem* (`bars.ts`, `KIT_ISLAND_*`, `KIT_CARRY_*`). The transcriber loses the kit for
  a bar or two while the drums stem plays on at the level it had (Get Lucky 3-4; Once Upon a Time flipped the kit
  fourteen times in its first 48 bars): the kit carries through such a bar, after two bars of the kit, where the bar's
  own kick and snare are all but silent in the lanes and no beat of it falls quiet (Sandstorm's booms ring into the
  next bar and Becoming Insane's holes open on a hit: neither is the kit carrying on). And claps 19.5 dB under the
  beat passed the 20 dB gate by half a dB for three bars of Get Lucky's breakdown and read as a chorus: a run of four
  bars or fewer with no kick in it and the stem 15 dB under the kit's level, the kit out either side, is not the kit.
  A per-bar gate was tried first and cost Sandstorm a drop and Children its builds; the rule is about short islands.
- *A chorus a key up* (`sections.ts`, `KEY_UP`). Amaranth's last choruses are its chorus two semitones up (0.68 as
  they stand, 0.87 transposed): a chorus or a drop is compared with the earlier ones as it stands and one to three
  semitones down, one shift over the whole stretch, the high family only and upward only.
- *The hook at a lower bar* (`SAME_HOOK`, `SAME_VERSE`). A distorted band's chords transcribe noisily while the voice's
  line holds: One's three choruses read 0.76 to 0.81 against each other and its verses 0.85. A sung chorus returns at
  0.76 where the melody repeats (0.55 over the bars both sing, at least half of them), a sung verse at 0.82 (0.7).
  Without the melody the bar stands: In Da Club's rapped stretches share the hook's chords and are not the hook.

The wider rules only add returns the plain measure misses (where it finds the music, it decides, as before), and a
return found that way leaves the letter it would have taken unused: the planner's draws are keyed by the letters
(`rules/sequence.ts`, `pick:`), so finding that One's second chorus is its first does not re-roll the looks of
everything after it. Against the six answer keys every score is as it was but Becoming Insane's returns (0.29 to
0.30, with one boundary a bar later at 120); the owner's notes still read 96 %. Five of the six target songs'
generated shows are unchanged, Becoming Insane's by that one bar. On the unseen tracks: Get Lucky's intro is one
section, its breakdown (76-86) a break and a breakdown with no chorus inside it, and the kit comes in on the band's
return at 87; Amaranth's choruses are `G`, `G+1`, `G+2` (the drop) and `G+3`, so the last wears the look fully grown;
One's verses are one verse and its choruses `G`, `G+1`, `G+2`; Blackstar's last chorus returns; Once Upon a Time's kit
holds through its opening. Get Lucky, Once Upon a Time and In Da Club have other sections than before, so their
letters moved and their looks are drawn again.

**Where it is weak.** Returns: the map's features say whether two sections sound alike, not whether the show
designer wore one look over them (Children's second chorus wore a new look over the same music; Becoming Insane's
later drops read as verses, its sampled voice being taken for singing, which is a functions error the returns cannot
mend). The grid's
trust on Becoming Insane and the ring-outs: it flags three-beat bars at 113-121 that the sheet does not mention.
Boundaries in the electronic songs where a double-time grid splits bars. Frantic from one example. The class
thresholds and the register rule are fitted on these songs and the owner's four; the library pass will move them.

**The viewer** draws the reading under the map's own sections (the `reading` checkbox): the sections by function
with their letter and return, the phrase ticks, the grid's trust, per bar the kit, the voice, the lead and the level,
the level rules and the signature's hits; the info panel opens with the bar's reading.

## The show library (`src/library/`, the rebuild's second stage, 2026-11-09)

The six judged target sheets distilled into what step 3's rules pick, adapt and sequence for a new song
([docs/SHOW-LANGUAGE.md](../docs/SHOW-LANGUAGE.md), section 7 and decisions 14-15). Nothing here chooses a show:
the rules (step 3) read the song and place entries; the library says what each entry is, what it needs, where it
came from, and writes it. The owner judged it a good first draft on 2026-11-09, after the reel and the tours below.

```bash
node src/library/cli.ts showcase amaranth   # rig/cues/library-showcase-house.json: the reel (below)
node src/library/cli.ts sweeps amaranth     # rig/cues/library-sweeps-house.json: the sweep tour (below)
node src/library/cli.ts drops amaranth      # rig/cues/library-drops-house.json: the drop tour (below)
node src/library/cli.ts develop             # rig/cues/library-develop-house.json: the development tour (Children's long passages)
node src/library/cli.ts emitters amaranth   # rig/cues/library-emitters-house.json: the new emitters and the big designs (below)
node src/library/cli.ts down amaranth       # rig/cues/library-down-house.json: the centre row pointing down (below)
node src/library/cli.ts vocals someone-like-you   # rig/cues/library-vocals-house.json: the vocal designs' tour (below)
node src/library/cli.ts beams amaranth      # rig/cues/library-beams-house.json: the beams' aims and designs (below)
node src/library/cli.ts express sk8er-boi   # a target song re-expressed from its answer key with library treatments
node src/library/cli.ts catalogue           # every entry with its tags and its provenance
```

**How the entries are represented: curated data where the sheets wrote data, small generators where they wrote from
the music.** A look is data (a frame: a position per role, a level, a palette slot, the laser formation kinds each
laser role may wear, the motion families it allows, a camera, a wall pool), because that is what the sheets' looks
are and the owner judged them as frames. A programme is a small generator (`make(args)`), because the same shape
runs at five speeds: its depth, speed and size come from a table by class, a strobe's rate in Hz from the tempo,
its lane and order from the treatment. A treatment is code, because what a passage does over its bars depends on
the bars: where the kit enters, where the voice leaves a gap, where the lead leads or only repeats, where a fill
falls, how long the passage is. Formations and wall programmes are data pools the seed picks from. Every entry,
whatever its form, carries the same tags (`types.ts`): the classes it may be used in, the functions it serves, the
reading features it needs, and `from`, the sheet and the looks, programmes or bars it was distilled from.

**The catalogue** (`node src/library/cli.ts catalogue` prints it whole):

| | how many | what |
|---|---|---|
| roles (`types.ts`, `cast.ts`) | 21 | `frame`, `wash`, `pipes`, `backlight`, `upper`, `legs`, `shafts`, `house` (ordered front to back), `house-shafts`, `spot`, `strobes`, `blinders`, and nine laser roles: `stage-lasers`, `deck-lasers`, `high-lasers`, `house-lasers`, `side-lasers`, `rear-lasers`, `bar-lasers`, and since 2026-11-10 `centre-lasers` (the centre truss's row, straight ahead) and `pillar-lasers` (the side pillars, across the stage) |
| looks (`looks.ts`) | 27 | frames from the dark title stage to the last hit: `columns`, `silhouette`, `backlight-groove`, `ceiling`, `pre-subtract`, `breath`, `bloom`, `chorus-full`, `lift`, `drop`, `strip`, `pools`, `night`, `white-out`, `candle`, `riser`, `black`, `white-hold`, `glimmer`, `from-above`, `lead-out`, `canopy`, `anthem`, `red-horizontal`, `gather`, `last-hit`, `dark-title` |
| programmes (`programmes.ts`) | 84 | the pulse layer on the kit (kick, deep, soft, stomp, the grid where the kick lane misses, the snare's hits and flashes, crashes, toms, the hats' runs and twinkles, rolls, fan breathing), the players where the kit is out (the voice, the lead's shimmer and pound, chords, the bass's tide), shapes at the class's speed (sways, drifts, halos, waves, circles, can-cans, crossings, ballyhoos, zips, sweeps, convergences), colour (trades, chases, tints, rainbows), levels, lasers one small motion at a time (beam steps on a lane, walks, hops, fills, keys, cones, windmills, slow turns, books opening, the liquid sky, rises, leans, dips, stares, a pose, the way home to the look), a row pattern's step on a row of heads, the fan's lit beams stepping on a lane), strobes and blinders |
| step cycles (`cycles.ts`) | 15 | a laser mount stepping through three to six distinct poses on the kicks, onward and never back and forth: `bloom`, `spokes`, `beacon`, `arc`, `drill`, `rake`, `rain`, `colonnade`, `open`, `zip-places`, `vault`, `rays`, and on the rig's row patterns `comb` (a criss-cross flipping through itself), `serpent` (a wave travelling along the row) and `knots` (two mirrored gatherings drawing into one); Prism's looks were cycles like these (its provenance is cited beside the sheets') |
| motifs (`motifs.ts`) | 8 | the song's laser phrase at the head of every chorus and drop: `converge`, `burst`, `iris`, `whip`, `tide`, `pulse-train`, `rise-splay`, `canopy`; plus the event gestures (gather and pop on a fill, a bloom where a part comes in) |
| sweeps (`sweeps.ts`) | 9 | the big laser motions for a moment, several mounts at once around a landing downbeat: `cross` (the scissor), `wipe` (the light crossing the stage head by head), `collide` (two fronts meeting on a point), `sunrise` (a fill up the rig, floor to roof), `roll` (a wave down the room, truss by truss), `scan` (a pass through the lens; a drop's, rare), `zip` (a row's criss-cross inverting one head at a time across the stage), `diagonal` (the rows leaning in across the stage, the floor's first and the roof's last), `storm` (two scatters, then one point) |
| big designs (`designs.ts`) | 4 + 2 | a phrase-long picture on the roof's lasers and the new mounts, in turn with the backing: `curtain`, `crossfire`, `web`, `orbit`; and since 2026-11-11 two that bring the centre row down, `cascade` and `fountain` (below) |
| drop identities (`drops.ts`) | 6 | what a drop is: since 2026-11-10 also `crossfire` (the pillars' upright fans crossing the stage, the centre row straight out over the heads, a roof canopy; only where the rules drive the drop); `cage` (standing columns, a black sky), `storm` (everything re-scattering and resolving), `flood` (sheets and blades, surface instead of lines), `needles` (hairlines raining from the roof), `scan` (the stage's fans low over the crowd and through the lens; fast and frantic only) |
| formations (`formations.ts`) | 21 | `gate` (the pillars' fans upright across the stage, 2026-11-10), `fan`, `fan-odd`, `keyboard` (splayed across the house for keys), `keys-low`, `cone`, `tunnel`, `sheets` (blades), `horizon`, `pillars`, `canopy`, `lattice`, `wide-sheet`, `bundle`, `single`, `bar-fan`, and on the rig's row patterns and beam sets `comb` (a row leaning as a criss-cross or a serpent), `spokes` (chosen beams of a wide fan), `needles`, `uprights`, `blades`; each kind several variants as the sheets wrote them |
| wall programmes (`walls.ts`) | 42 | the title in the face of the song's vibe (with the album art first where the track has it) and the title at the end (the art beside the names), the frame, faint bars, rings, the EQ, the waveform, the kick field, the voice's roll and the lead's, stars, aurora, the ridgeline, rain, the tunnel, the kit, ripples, the oscilloscope, the generative set (kaleido, weave, spiro, warp, mosaic); and the third set (2026-11-10): seeded geometry (contour, halftone, twist, rose, circuit), the music drawn (shapes, ribbon, tide, constellation, booms, heartbeat, harp), the title's moments (letters, marquee, byline, echo) and the album art (cover-push, cover-kaleido, cover-tiles); the chords programme is left out, as the owner had it taken off Children |
| treatments (`treatments/`) | 36 | passages: `intro.title`, `intro.beatless`, `verse.columns`, `verse.silhouette`, `verse.groove`, `verse.ceiling`, `verse.strip`, `verse.pools`, `verse.canopy`, `build.pre`, `build.riser`, `chorus.bloom`, `chorus.full`, `chorus.lift`, three drops each its own treatment (`drop.strobe`, `drop.movement`, `drop.everything`), `breakdown.night`, `breakdown.candle`, `bridge.white`, `break.drums`, `instrumental.above`, `instrumental.lead`, `instrumental.red` (the anti-drop), `climb.anthem`, `outro.gather`, `outro.hit`; moments: `moment.breath`, `moment.hole`, `break.glimmer`; layers: `layer.gaps` (the voice's gaps as single-beam sequences, or the lead's answer over the crowd in the quiet classes), `layer.voice` (where the voice carries a passage: its melody note by note on a free laser mount, the singer in a spotlight breathing with the notes, and in a verse, a bridge or a breakdown its line on the wall as a piano roll or a ribbon where the look's pool draws nothing of the voice), `layer.keys` (the lead note by note only where it leads, a beam stepping on the kick where it only repeats), `layer.hits` (fills and tom pickups), `layer.signature`, `layer.develop` (what is on stage changing inside a long passage: trades, entries, features) |

**Roles, not clusters.** The sheets address the house's clusters; the library addresses roles and binds through the
scene file's new `cast` block (rig/scenes/README.md, "cast"), each role to its clusters in order. The binder
(`emit.ts`) writes cluster names into the sheet, so a sheet is bound to one scene while the library is not, and it
never writes what a cluster cannot do: a look's role falls back to its `alt` job or stays dark there, a programme
asking a job a cluster lacks skips it, and each such change is reported (the house's report is empty, which the rig's
test holds). `house#2` is the second house truss; `stage-lasers:sides` the stage lasers' side members.

**Borrowed motion and structure, never a whole look.** The palette comes from the song's tags, read on how far the song
stands out on each over the score most songs get (`TYPICAL`, step 3: every song scores a little pop and ballad) (a family: one warm axis,
a cool frame against a warm lead, two-tone electric...), its class (a still song stays on one axis, a frantic one
gives every look its own pairing) and its seed (a colourway and a few degrees of hue); a laser role's formation is the
seed's pick among the kinds the look allows, per look, so a returning chorus keeps it; the wall's programme is the
seed's pick from the look's pool among those the map can feed. The title's face is the vibe table's, by the tags. The
seed is the track's own hash, as the generative wall takes it; it reaches choices, never timing. A test holds that a
target song re-expressed with the library wears none of its hand-written sheet's colours. Two tags say more together
than apart: synthesizers over distorted guitars are electronic rock, the electric family's; and distorted guitars rule
the warm sand out, the club's family (Sandstorm's dance music, Get Lucky's disco). The owner on Celldweller's Blackstar
(2026-11-11), which the tagger heard funk and disco first and which wore the sand: "the color palette wasn't great,
since its not a disco song".

**The drawn palette: the generated shows' colours come from the seed** (`palette.ts` `drawPalette`, 2026-11-11). The owner on
the seven families' swatches: "these color palettes all look pretty similar" (every hue full colour at much the same
lightness; six of the seven shared a cyan or blue near 190-235 degrees and five a pink or magenta), and proposed that the
seed decide the colours, with looser rules avoiding certain combinations. A generated show (`GENERATED`, which the rules
pass) now draws:

- *a key hue anywhere on the wheel*, the tags tilting the odds: the families stay as the tags' reading (`familyRead`, the
  same table, `TOGETHER` and `VETO`), each a region the key leans toward (`ZONES`: ballads warm, folk and strings a cool
  frame, dreamy and calm music cool, hip-hop and alternative rock hot pink and violet, disco and dance music warm against
  ice, electronic music violet, cyan, magenta and acid green, metal red), by the families' shares of the weight (squared,
  so the leading family leads). The tags hold at most half the odds (`TILT`), the rest the whole wheel: the owner the same
  day, "the rules are less important when we're not locked in to a specific palette per ... genre". Measured over 2000
  seeds, Someone Like You's key is warm on half of them (an even wheel 25 %), Losing My Religion's cool on 56 % (28 %),
  One's red on 35 % (10 %), In Da Club's hot pink to violet on 48 % (22 %);
- *a harmony scheme*: mono and white, analogous, complementary, split-complementary, triadic or tetradic, each as five
  inks, the key first and its partner second (the quiet classes' axis); the class shifts the odds (a still song no
  triadic or tetradic, a frantic one either on half its seeds) and the families lean them (the candle analogous and mono,
  the sand and the night-candle a warm lead against a cool frame, the electric family many hues);
- *a style of lightness*: full colour, full mixed with pale tints, or white-led with one accent (the key full, the other
  inks whites with their hue's cast). The quiet classes paler, the busy fuller.

The owner's standing rules hold: a hue in the gold band is a cream or peach tint (`GOLD_LIGHT`, 2026-11-09); a look's two
hues stand `LIVELY_GAP` apart in the busy classes, where a white is not a hue (the mono and white-led palettes pair the
key with whites); the still and slow songs keep one pair all song. Every draw is checked against the avoid rules
(`avoids`): no olive or yellow-green drawn dim (`OLIVE`, no darker than `OLIVE_LIGHT`), no two colours so close they can't
be told apart (`MIN_DE` in OKLab; two hues of one tier `MIN_GAP` degrees), no red and green at one weight, no palette
without some spread of hue or lightness, the night deep (blue to violet or a deep red, never brown), none of a ruled-out
family's colours (`CLUB`: a song the sand is vetoed for wears no orange-coral, peach, sand, cream or pale lemon, the owner
on Blackstar), and a busy song's looks find three pairs at least. A draw that breaks one is drawn again (eight schemes and
styles for a key before another key, so the rules thin what a key wears rather than which keys come up); 48 draws
failing would fall back to the family, which no analysed song does over thousands of seeds (`library.test.ts` reads every
rule back from the colours themselves). The output is the same `SongPalette` (five hues, a night, the six slots), so the
rig and the wall are untouched; the sheet's stamp names it ("drawn: split, tints, key 272"). The families stay as presets:
`force.family` wins over `seeded`, and the tours, the showcases and the target re-expressions (which do not pass
`seeded`) keep the colours the owner judged. The swatch page (`rig/palettes.html`; `node src/library/cli.ts palettes
<slug>`) shows 48 seeds of a track at a glance. **The owner's verdict (2026-11-11), after the swatch page and seeded shows
of Blackstar, Sk8er Boi and Children: "Looks good"**; the acid green and lime that a pink key's partners bring (in about
seven in ten of Sk8er Boi's and Blackstar's palettes) stand as drawn.

**What step 3 keys on.** Every treatment's `fits(t, ctx)` is its classes, its functions (the reading's: intro, verse,
chorus, bridge, build, hole, drop, breakdown, break, instrumental, outro) and its needs, met from the reading at the
passage: `kit`, `kick`, `snare`, `hats`, `toms`, `cymbals`, `bass`, `no-kit`, `voice`, `voice-gaps`, `lead`,
`lead-leads`, `lead-repeats`, `beatless`, `signature`, `fills`, `roll`, `next-drop`, `drop`. A treatment writes a
`Fragment` for its passage from a `Ctx` (the song, the reading, the class, the function, the bars, the return count
for growth, the nth drop for its own treatment, the neighbours); a layer reads the look of the passage under it to
know which lasers are free and asks that look to set them up. Each fragment spends from the dosage ledger (strobes,
beam strobes, blinders, blackouts, full-laser moments, extreme camera), which the rules will budget by class.
`writeShow(map, reading, placements)` (`index.ts`) is the plumbing step 3 will call: it writes placed treatments and
their layers and binds them for the house.

**What the emitter keeps for every entry** (so no treatment can break the rig's rules): a move (an aim, a laser's job,
lean, spread, cone or roll) arrives on its beat and leaves `duration` beats earlier, so none sits on a section's
downbeat where the look arrives and none leaves before its section; one move at a time on a fixture; a shape the class
cannot follow at the section's growth is slowed by octaves; an accent that follows a lane fires only where the lane has
a hit; a laser's look move takes at most a bar; a walk among places ends two beats before its section; a staggered
front's whole travel counts as its move; a beat past a short bar's last lands on its last.

**The lasers move the way Prism's did, on our rules** (the owner on the showcase, 2026-11-09: Prism had the more varied
actions; this has the better adherence to the music). Every laser mount of a lit look keeps its own clock, Prism's
staggered re-picks: the deck re-picks every eight bars, the stage and the bar every four, the house trusses and the walls
every four half a phrase later, the high fans every two a bar later, so the top of the rig answers the bottom. At each
re-pick a mount features if fewer than the class's one or two are featuring and it did not feature last time, else it
backs with a beam stepping along its fan on the kick. A featuring mount runs a step cycle (distinct poses on the kicks,
a bar apart in the mid class, two beats in the fast, a beat in the frantic, slower where the pose changes place) or one
of its gestures, the two in turn, and comes home to its look's own formation at its next re-pick (`restore`, which the
emitter fills from the look's entry for that cluster). The song's motif opens each chorus and drop before the features
start: the seed's motif, on one mount the first time (two in a drop), one more each return and every mount that can
from the third, backwards on every other return; the transport's label names it. The event gestures answer the music
inside a passage: a mount gathers to a point on a drum fill's first kick and pops open on the downbeat after it, and
narrows where a part comes in and blooms open over the next bar; one a phrase at most. The still class moves no laser
this way, and the slow class one mount at a time, with no motif and no event gestures.

**The sweeps are the big motions** (the owner on the laser pass: "we still don't really have sweeps across the stage ...
big motions with movements and lasers turning on and off that cross the stage would be good for moments"; Prism's
travelling family, which the owner signed off there, and its lens family). A sweep is a change whose time is a function
of its place: it takes every lit mount that can play it for a bar or two around a landing downbeat, and each mount plays
its steps, counted in beats from the landing. They land at the phrase turns of a chorus, a drop or an instrumental:
every eighth bar inside the passage, and in a shorter one two bars before its end, so the next look arrives out of the
sweep. The sweeps take turns in the library's own order from the song's seed, one on for every big passage and every
landing, never the one just played while another fits, and each goes the other way round on every other use. A sweep
that moves the fans brings them home; while it holds its mounts nothing else moves them, and when it lets them go they
step a beam again. The section's label names each sweep and its landing bar, and the ledger counts them (`sweeps`; a
pass through the lens also `lens`) for step 3 to budget. Three things make them sayable: a pose may keep the mount
where its look put it (`job: "$look"`, which the emitter fills in per cluster, so a sweep leans and crosses the fans
without sending them elsewhere); a wipe names the beats it takes to cross and the emitter sets the rate from the row's
heads; and a staggered front may end on its beat (the rig's `stagger_end`), so a collision lands on the downbeat.

**The rig's row patterns and beam sets are in the library** (rig/README.md, "Row patterns and beam sets"; built into
the library the same day on the owner's word). The lasers: three step cycles and two sweeps are made of them (above),
`comb` and `spokes` are formations the big looks may wear, and a backing mount takes turns between a beam stepping along
its fan and its lit beams stepping (`spoke-step`: the inner pair out to the outer, a star and its gaps, on every kick).
The spots: a row of heads may play a row pattern for a phrase in its turn among the shapes (`rowPattern`): a comb (a
criss-cross, its other phase, and back), a serpent (a wave moved along the row each bar) or a scatter (two frozen
scatters, then every head on one point), a step on each downbeat, the row keeping the place its look gave it and
coming home on the next phrase. A look's entry may hold a row leaning by a pattern (`profile`, `tiltFan`).

**A drop has an identity** (`drops.ts`; Prism's money-shots, which its owner asked of it: variety, a hero and a halo,
designed darkness). An identity designs the drop's look over the library's `drop`: which mounts are lit and where
they point, the formations they wear, and what stays dark on purpose; and it says how the lasers move: what a backing
mount does, which sweeps land at the phrase turns, which cycles feature, which row pattern the heads play. The drop
treatments keep their punctuation (the strobe, the blinders, the stare). A song's first and last drops take different
identities (the seed orders those its class carries; each drop takes the next unused, through the song's memory); the
second drop is the tunnel, `drop.movement`, an identity of its own. The section's label names it. No identity lights
the side walls' lasers (the owner found the lasers crossing from the sides chaotic), and a drop with an identity no
longer flashes every mount for its first two bars.

**The owner's watch of the drop tour (2026-11-09)**: more variety now; three notes, each a rule since.
*The roof's fans held still too long* (the needles): an identity may keep mounts drifting (`drift`), and those turn
slowly one way whenever they are not featuring; the needles' and the flood's roof fans do. *Large groups of lasers
snapping moved too fast*: a look that snaps in (a drop, a strip) lands its light on the downbeat while its fans travel
there over the two beats before (the rig's `move_beats`, which the emitter writes on such a look's laser entries); a
sweep's group moves take a beat or more (the storm is two glides and a gathering, not three half-beat snaps); and a
motif on several mounts glides a beat at least. One mount's own cycle may still step in half a beat. *The lasers
crossing from the side walls are chaotic and hide the picture*: the side walls' lasers rest (`RESTED` in `cast.ts`:
cast, bound to nothing, so no sheet lights or moves them; emptying the list brings them back). The owner decided the
same day to keep them off, so no look names them any more, and the guitar break's canopy (`from-above`) comes from the
ceiling's lasers over the heads instead.
And the roof's emitters are out of frame in every shot but the wide one, so an identity whose picture is overhead
names its camera (`camera`: the needles and the flood are seen wide).

**Fronts cross the stage through the aims** (the owner, 2026-11-09: "i like the left to right travel"; the rig's
`left-right` and `right-left` stagger orders, docs/TASTE.md amended the same day). Three sweeps use it: the zip is a
true zipper (the criss-cross inverts one head at a time from the audience's left to its right, the last on the
downbeat), the wipe's fans splay as the light reaches each head and come home as it runs back, and the diagonal leans
each row's fans in across the stage, the floor's row first and each row above it a beat behind. A front's step is
written in beats, or as the beats it takes to cross a row (`stagger_across`, which the emitter turns into a step from
the row's heads). A pair is busy until the front has passed it, so the builder counts a front's whole travel as its
move.

**A long passage develops** (`layer.develop`; Prism's within-section development, its owner's own idea: "scheduled
development with visual intensity levels that match the song intensity levels"). In a passage of twelve bars or more
(a verse, a chorus, a bridge, a breakdown, an instrumental; never under a drop's look) what is on stage changes at the
phrase turns while how much light there is follows the music. Every eight bars in the busy classes: a **trade**, a row
of heads stepping back to a glow as a row the look left dark comes in at its level (set up in the look, dark, so it
arrives aimed and coloured); where the look lights every row, the dark place moves round instead (a row steps back,
and the one that stepped back before returns). Where the music has grown since the last turn, an **entry**: a row
comes in and nothing steps back, two at most. Halfway between two turns, a **feature**: a supporting row lifts and
plays a shape of its own for two bars. The quiet classes take one trade in sixteen bars (once at the middle of a
shorter passage), over two to four bars, and no entries; the still class no feature. The rows the passage leads with
(the frame, the singer's spot, the wash) are never traded away, and a layer is told what its passage does itself
(`ctx.touched`, `ctx.shaped`, `ctx.oneLook`), so the rows the passage fades or shapes are left alone. The label names
each change at its bar. A new need, `long`, keeps the layer to passages that have room for it.

**The last of Prism's list** (2026-11-09, the owner: "keep going with the small leftovers"). *The stab* (`stab`, a
gesture a laser mount may feature): on each downbeat of its turn the fans snap out, or in, where the look put them,
and ease home over the bar. *A drop's hero and its halo* (`hero` on a drop identity, `dropRoles`): the identity's hero
mounts stand at the drop look's level and every other lit laser mount is held to 65 per cent of it, so a drop has
depth and not a wall of light. *The flip* (in `layer.develop`): in a busy passage of sixteen bars or more, halfway
past a later turn, the rows wearing the two colours most of the stage wears trade them over a bar. *The wall answers*:
it lifts a third over its look's level on each step of the motif, gone in two beats, and half as bright again on a
drop's downbeat, back over a bar (a cue's `lift`, which the emitter turns into levels, since the look's own level is
the emitter's to know). *The roll*: a drop that cuts lands three degrees off level, one way and then the other, and
the pull-back levels it (the rig's camera `roll`).

**The shot list** is the emitter's too (the owner's second look at the showcase: a cut just after the lights change reads
as two jumps): the camera cuts only where a section's shot differs from the one before, hard on the downbeat with the
lights, and dissolves only into a dark passage (or anywhere in a still or slow song), the wall's change then held to beat
2 so it never changes inside the dissolve; a section that keeps the shot creeps on, in and back out by turns, from a bar
after its cut; a one-bar section keeps the shot it found. **Inside a shot the camera has two moves of its own** (Prism's
build push-in and drop pull-back, 2026-11-09): through a build it pushes in the whole way, to nearly a third of the
distance to what it looks at; a drop, and the passage a build pays off in, lands close on its downbeat and pulls back
over its first two bars (a drop that keeps the build's shot opens out from where the push-in left it). Neither asks
for more travel than the rig's camera speed gives in the bars it has. **And the shot frames what is lit**: the cast
knows what each camera preset frames (every shot holds the whole stage rig; only the wide one any of the house's
trusses, and of those the first: the owner's note that the very high emitters are out of frame in all but camera 1),
and a section less than three fifths of whose light comes from emitters inside its shot is shot wide instead, where
the wide shot holds more and the treatment did not choose its camera itself. The blinders are aimed at the camera once, at the sheet's
start, and follow its cuts from then on.

**Proof.** `src/library/library.test.ts` (node:test, 17 tests): the catalogue is whole and tagged (the cycles too, each
from the sheets or Prism, and every entry from at least one of the six sheets), every look and programme is used; every section of the six answer keys is expressed with a treatment that may write it (most by the
treatment distilled from that passage), every programme and cue feature of the six sheets is one the library produces
and every look is cited; deterministic per seed, another seed changing the choices and never the bars; no colour copied
from a hand-written sheet; the needs gate the entries; nothing written still or slow spends a strobe, a blinder or a
blackout; a busy song's choruses and drops open with one motif, backwards on every other return; its big passages
carry sweeps at their phrase turns, inside the section and clear of its last bar, taking turns, every one in the
ledger, and the quiet songs none; the drop identities are whole (library roles, formations, sweeps and cycles; the
side lasers dark), and a song's drops take different ones, the same every time; the owner's notes hold (the side
walls' lasers in no sheet, a snapping look's fans travelling, the overhead drops wide and turning); long passages
develop (a trade steps one row back as another comes in, entries only where the music grew and never in the quiet
classes, the passage's own rows left alone, nothing in its first or last bars); the camera pushes in through builds and
pulls back on drops, and a picture hung in the house is shot wide; a stab comes home in its bar, a halo sits
under its hero, a flip trades two colours, the wall's lifts come back to its look's level, a rolled landing levels. `rig/src/library.test.ts` (14 tests,
`npm test` in `rig/`): every treatment at every class it allows (first heard and
returning), every look at every class (first size and grown), every programme at every class on every kind of fixture
it runs on, every laser formation on every role it lists, every step cycle on every role and class it lists (stepped
and restored), every sweep on all its mounts at every class both ways round, every drop identity at every class as
the first drop and the last, the six target songs re-expressed, the showcase, the sweep tour, the drop tour and the
development tour, all bind on the house with no warning; the library plans the camera's creeps at the rig's own
camera speed.

**The showcase** (`rig/cues/library-showcase-house.json`, `?scene=house&sheet=library-showcase-house&track=amaranth`):
a reel, not a show. It walks Amaranth's reading section by section and gives each the next treatment not yet shown that
may write it, at the song's class, or one class quieter on the song's quietest passages and one louder on its loudest,
with every layer whose needs the passage meets; the rig's transport names the treatment playing. It shows 24 of the 35
entries on this song; the rest need another song's material (a still chorus, a frantic drop, a signature sound). It
carries no `show_version`, so it is not a show; it names itself a tour (`"tour"`), and the rig's picker lists it, the sweep
tour and the drop tour under "library tours".

**The sweep tour** (`rig/cues/library-sweeps-house.json`, `?scene=house&sheet=library-sweeps-house&track=amaranth`):
every sweep over eight bars of Amaranth from its first chorus, landing its own way on the section's third bar and the
other way round on its seventh, on a lit rig with every laser mount but the side walls' in. For judging each sweep by
eye; no `show_version`.

**The drop tour** (`rig/cues/library-drops-house.json`, `?scene=house&sheet=library-drops-house&track=amaranth`): the
five drop identities over eight bars each from Amaranth's first chorus, each written by the first drop's treatment
(`scan` at the fast class, which Amaranth's own does not carry). No `show_version`.

**The development tour** (`rig/cues/library-develop-house.json`, `?scene=house&sheet=library-develop-house&track=children`):
Children's two verses and its long chorus (bars 36-98) written from the song's answer key with every layer that
fits, where the passages are long enough to develop. No `show_version`.

**Laser emitters on the centre truss and the side pillars, and the big designs** (the owner's third look at the generated
shows, 2026-11-10: "there are no laser emitters on the center truss nor the side pillar trusses, so the lasers only come
from above or below, never straight ahead or from the sides of the stage"; and "while the spinning top truss lasers that
point at the camera are cool, i think we should come up with a couple more patterns there that are big and dynamic, but
are different, cause that gets overused"). The house gained a row of five laser heads on the mid upstage truss and one on
each portal leg (the owner confirmed both places on captures; rig/scenes/README.md, `laser-mid` and `laser-pillar`), cast
as `centre-lasers` and `pillar-lasers`. They are `LATE` roles (cast.ts): a sheet that never lights one carries no entry
for it, so the reel and the sweep, drop and development tours are what they were, byte for byte, and no look written
before them names them. They wear the formations that suit them (the fan, its odd beams, the cone, the bundle, the
single beam, the spokes, the needles, the blades and the comb on the centre row; on the pillars the fan, the spokes and
a new `gate`: their fans upright across the stage, which from the house read as a crossing gate where flat they read as
two lines), play the cycles, motifs, sweeps and gestures that read from them, and keep their own clocks (the centre row
re-picks a bar after the stage top, the pillars three).

*The big designs* (`designs.ts`) are what is different from a spinning fan: a phrase-long picture made by several mounts
at once, the roof's lasers mixed with the new straight-ahead and side beams, each mount one small motion at a time, one
way, never still:

- `curtain`: the roof's fans lie flat over the heads, then drop truss by truss from the stage outward into curtains
  hanging onto the crowd and wave, as one line straight out of the stage opens into the centre row's wide fan and lifts;
- `crossfire`: the pillars' fans stand upright across the stage and cross, their beams opening spoke by spoke on the
  kick, then turning one way, under a canopy of the roof's fans rippling over the heads;
- `web`: the centre row, the roof's fans and the pillars all meet over the crowd and the whole web turns as one, every
  fan at one rate, faster from the phrase's middle;
- `orbit`: a single beam circling the room (the centre head's one lit beam on a wide cone over the crowd, turning), the
  row's other heads joining in step a bar later, then the pillars'.

A design takes a whole phrase of a big passage the rules drive hard (a chorus, a drop, an instrumental; a drive of 0.6
and up; never its first phrase or its last bar, clear of the motif): one, two in a passage of twenty-four bars or more,
in turn with the backing's own turn, sway, ripple and nod. For its phrase the look's other lasers step back to dark over
the two beats before it and come back to their own level over its last two (`relight`, which the emitter fills from the
look); its mounts arrive set up and aimed (in the dark where the look leaves them dark) and go out as it ends, or come
home to the look where it lights them. The sweeps land clear of it. The designs take turns across a song (the seed's
order, the next after the last played that the passage can stage, never the one just played while another fits), and a
design the roof carries asks for the wide shot for its phrase (`Fragment.shots`: the emitter cuts there on its downbeat
and back to the shot it left as it ends, unless that shot is wide already or the crowd camera has the bars). The section's
label names each (`design curtain @60`). Only where the rules drive a passage: the tours and the coverage never place one.

**The emitters tour** (`rig/cues/library-emitters-house.json`, `?scene=house&sheet=library-emitters-house&track=amaranth`):
eight bars each from Amaranth's first chorus: the centre row and the pillars on their own (everything else dark but the
frame, moving as a driven verse moves its lasers), then each design taking the middle phrase of a lit chorus, the look's
own lasers stepping back for it, then the drop made on them (`crossfire`). Framed as the generated shows are (below). No
`show_version`.

**The centre row pointing down** (the owner on the emitters tour, 2026-11-11: "i didn't see the center truss lasers pointing
down very often, which could add more of another dimension. just something to consider as we build these out";
docs/SHOW-LANGUAGE.md remaining question 9). Measured as the rig plays them (`rig/scripts/centre.ts`: every lit beam of
the row sampled four times a second and what it ends on), the generated shows lit the row 0 to 17 % of a song and pointed
it down 0 % of that time, in every show: the hand-over brought it in over the crowd and the designs aimed it ahead, up or
at a point in the air. The row stands at 6.9 m on the mid upstage truss, so a tilt of 90 is level toward the house: 98
lands on the back rows, 104 the middle of the house, 112 the rail, 132 the deck in front of the band, and its own jobs
`floor` (the middle of the house) and `at-stage` (the fans crossing at one point over the deck) are the two places it
comes down to. Four things bring it there, all of them only where the rules drive a passage (the tours, the coverage and
the target shows are as they were, byte for byte):

- *The hand-over* (the rules' `motion.lasers`, below): the passages it brings the row into take turns in song order, two in
  three pointing down, onto the house where the passage is driven hard (0.6 and up), onto the deck where it is driven
  gently; every third straight out over the heads, as before. The backing's motions ride on the aim: a nod walks the
  landing line up and down the house, a turn wheels the fans on the deck.
- *Two down designs* (`designs.ts` `DOWN_DESIGNS`), each growing from one beam of the centre head, as the orbit does: the
  `cascade` (one beam straight out over the heads tips down onto the back rows, the row joins it there, and the landing
  line walks forward a step a bar, the fans opening as it comes, to the rail and onto the deck for the phrase's last bar;
  on every other use the other way, from one beam on the deck out to the back and up over the heads) and the `fountain` (the
  centre head pours a fan onto the deck and turns it like a wheel, the row joins crossing at the one point, the pillars pour
  in from the sides, and on the last bar the row opens out across the deck and turns faster). The row moves as one mount
  (a step's `whole`: the emitter keeps one move at a time on a mount, so its dark sides travel with the centre beam), each
  glide half a beat clear of the next, the last landing before the phrase's last bar (which a passage's closing phrase
  keeps free for the next look's travel).
- *Where the song turns* (`passages.ts` `downIn`, `turnAt`; the owner on the orbit: "a stand out, especially with where it
  hit in the song"): a down design takes the phrase of a driven chorus, drop or instrumental whose downbeat turns the most
  (a drum fill into it, the loudness surging or crossing the loud line, a part coming in or the band falling away, the
  voice coming back or leaving, the lead starting to lead, a major phrase), or the passage's closing phrase, which turns as
  the song moves on (scored as a turn, and by how much the next passage's downbeat turns); one a passage. It keeps clear of
  the motif and of the passage's other designs: a phrase before one, or straight after it, the look's lasers then staying
  out across the two (its step back is written after the other's way back, so it holds). The four designs keep their own
  places and turn (Children's orbit at 80 and 185 is where it was); a sweep that landed in the phrase gives way. Never in
  the tunnel (`drop.movement`, Becoming Insane's 90, the owner's "REALLY good").
- *The build* (`build.riser`, where the rules drive it): the row set up on the deck, closed to a narrow fan, comes in over
  the build's last eight bars at most and rises through the pit, the rail, the crowd and the back to straight out over the
  heads, opening as it goes, arriving on the last bar: one slow one-way motion landing where the song turns. A build under
  four bars passes it by.

Measured after (`npx tsx rig/scripts/centre.ts`, the tracks' own seeds): the busy shows point the row down 29 to 65 % of
its lit time, in 3 to 10 stretches (Becoming Insane 10: five builds, a hand-over and the fountain closing its last drop at
246; Sandstorm 8; Sk8er Boi 5: the cascade at 29, the fountain at 64, the build at 94); the mid class's 1 to 7, Vagrant
Story's short opening none (Children 7: the fountain at 84, the cascade at 173, the fountain at 189 after the orbit); the
still and slow classes keep the lasers
they were judged with.

**The centre-down tour** (`rig/cues/library-down-house.json`, `?scene=house&sheet=library-down-house&track=amaranth`, "Library:
the centre row down" in the picker): eight bars each from Amaranth's first chorus: the row on its own (everything else dark
but the frame) down onto the deck and then onto the house as the hand-over brings it in (a turn, then a nod; a nod, then a
turn), each down design on a lit chorus's middle phrase both ways round, and a driven build rising from the deck. No
`show_version`. **The owner's verdict (2026-11-11), after the tour and the generated shows: "looks pretty good, lets wrap
that up"**: the hand-over's aims, the two down designs, their placement where the song turns and the build's rise stand
as built.

**The wall tour** (`rig/cues/library-walls-house.json`, `?scene=house&sheet=library-walls-house&track=one`; written by
`node src/library/cli.ts walls one`, `walltour.ts`): the wall's third set and the album art's treatments over One (a
track with art and every part: the voice, the guitar's lead, the kit, the bass, the sub), eight bars each after a
one-bar name card on a dark stage, each programme as the library writes it for the song and placed where the song
plays what it reads (a quiet slot for the rose, the voice's bars for the ribbon, the kick's for the circuit); it opens on
the title card with the cover first and ends on the cover beside the names. A track without art shows a dark wall at the
cover's stops. No `show_version`. The wall alone, up close and without the GPU: `rig/wall.html?sheet=library-walls-house`
(rig/README.md, "The wall preview").

**The wall's third set and the album art** (2026-11-10; the owner: "i think that we need to have a lot more LED
patterns", docs/SHOW-LANGUAGE.md remaining question 3, and the album art's four decisions made with the owner the same
day). Every wall entry carries its tags: the classes it suits (a pool entry outside the song's class is passed over),
the functions it is for (a look offers only entries for its own functions: the library's test holds them together) and
what it needs of the song (the kit, the kick, the snare, the hats, the bass, the sub, the voice, the lead, the art).
How the pools are worn:
- *no two looks of a show wear the same picture* where their pools offer another: a look passes over a programme an
  earlier look of the show already wears (the owner's "not repetitive and always the same ideas", 2026-11-08);
- *the title's moments are rare*: `letters`, `marquee`, `byline`, `echo` go to one look of the show, and only a look the
  show wears once, so a returning look never repeats the moment (no such look, no moment); only the track's names ever
  appear, never a sung word;
- *the album art is rare, like a motif* (the owner's decision c): the title card opens on the cover where the track has
  art (`cover: "first"`: the cover straight at full height for eight beats, its sides the cover's colours blurred
  outward, then the title as it always was); the end shows it beside the names (`title-end`, `cover: "beside"`); the
  rules give the longest breakdown of six bars or more one slow push-in in two tones (`cover.push`, rules/cover.ts:
  from the passage's second bar to its end, over the look's own programme or the cover's blurred colours by the seed);
  and the cover's patterns (`cover-kaleido`, `cover-tiles`) sit in the seeded pools of a few chorus, drop and
  instrumental looks, worn by one look of the show that it wears at most twice;
- *elsewhere the art is in two tones* (decision b): recoloured into the look's two colours, the shadows black, so it
  never fights the lights; a light cover (One's) is drawn from its negative so the wall stays mostly dark;
- *no palette steering* (decision d): the cover's colours never reach the show's palette.

*The owner's first watch of the wall tour (2026-11-11)* ("these are looking pretty good, we can include most of them
unless i indicated that they were actually not good"; each programme's verdict in rig/README.md under the third set):
the halftone is rested (`rested`: out of every pool and the tour, "not that great"); the circuit fits only a song that
reads electronic (`vibe`: the tagger's electronic tags standing out by 0.15 over most songs; "won't fit some songs"),
and so do the booms (hip-hop's too, once the tagger has the tag), now smaller and on the strong booms only ("very big and
didn't match the music that great"); the ribbon crosses its strands on each sung note ("it wasn't super clear what
drove this one"); the cover's tiles flip in waves that always finish ("need to make sure that it finishes the tile
flips"). The owner's verdict after those changes, the same day: "Send back to main".

Whether a track has art is the command lines' question (`src/library/cover.ts`: the work dir's `<slug>/cover.png`,
which `rig/scripts/covers.ts` writes from local files only, decision a); the library and the rules take the answer as
`Song.cover`, never the art, and nothing of the art enters a sheet. Without art the cover's entries do not fit and a
show is the one it would be without them; a test holds that a show with art differs from the same show without it in
the wall alone. `node src/rules/walls-report.ts [--seeds n]` lists each analysed track's wall programmes in song order
(with the work dir's art) and how often each programme appears over n seeds.

**The rules** (step 3) choose and sequence these entries for a whole song: the next section.

## The rules (`src/rules/`, the rebuild's third stage, 2026-11-09)

The planner reads the song and sequences the library over the whole of it, so every analysed track gets a show on the
house the owner can watch beside the hand-written one ([docs/SHOW-LANGUAGE.md](../docs/SHOW-LANGUAGE.md), section 7).
`generateShow(map, { seed })` (`index.ts`) is a pure, deterministic function of the map and the seed, the track's own
hash by default: the same seed, the same show, so a verdict and the commit reproduce what was seen. Generated shows are
not committed: the rig's dev server builds one when the owner picks it under the picker's "Generated" heading, with the
current planner, and the seed is on the transport to try another (rig/README.md, "Generated shows").

```bash
node src/rules/cli.ts sk8er-boi                 # the plan: passages, treatments, layers, why, the budget and the spend
node src/rules/cli.ts sk8er-boi --seed 7        # ... with another seed
node src/rules/cli.ts sk8er-boi --out f.json    # ... and the sheet written to a file (for the bench)
node src/rules/cli.ts my-song --map path.json   # ... from a map outside the repo's maps/ (the player's library keeps its own)
node src/rules/cli.ts --judge [--write]         # the automatic judge over every analysed track (rules-report.json)
```

**The honest test** (the owner's default): the rules read only the song. Nothing in them reads the answer keys or the
hand-written sheets, and no entry is preferred because its `from` names the same song; a test scans their source for it.
The judge (below) is the only reader of the sheets, after the fact.

**Passages** (`passages.ts`): the reading cuts a song where its sound changes, a show changes its look where the
music's function or material changes. So the states (an intro, a breakdown, a climb of builds, a bridge, an outro) are
one passage each, an intro up to sixteen bars and the rest up to thirty-two; the material (a verse, a chorus, a drop, an
instrumental) joins the section before it where it repeats it or is a sliver of it (under four bars), up to
thirty-two bars; two turns side by side (a break and the hole after it) are one moment; and a lone bar of a passage
function after a turn is the turn's (the hole runs until the music arrives). Each passage keeps its function, its
music letter and its return count (the growth of its look). The cap is what splits Children's last forty bars at 177,
where its sheet's climax begins.

**Section by section** (`sequence.ts`):

- The reading's function picks among the treatments that fit the passage (class, function, needs), those written first
  for the function before those that also serve it, a more specific one (more needs met) before a plainer, and a
  build by what it builds to (the riser into a drop or a hole, the pre-chorus into a sung chorus).
- **A returning passage keeps its treatment and grows** (`ret`), while that treatment still fits.
- **The seed breaks ties; neighbouring passages never share a treatment**: where the neighbour's is the only one of
  the function that fits, a stand-in function's comes first (a still song's second verse in a row wears the hush), and
  only where nothing else fits is the look held over both. Another letter of the same function takes another treatment
  where one fits.
- **The nth drop gets its own treatment and identity**: the first the strobe (and blinders), the middle ones fast
  movement where the class carries it, the last everything; consecutive drops never wear the same one.
- Where a treatment belongs beyond its tags: the title stage opens the song and only it (`intro.title`, or the beatless
  opening, which brings the title in on its second half), the endings close it, a drop's treatment only on a drop (a
  chorus with a drop's music grows a chorus's look, never spends a drop's strobe), the anti-drop (`instrumental.red`)
  only after a climb, the anthem only on a climb of twelve bars or more. A song that starts with no intro carries the
  title card on its first passage as a layer (`opening.ts`: In Da Club starts on its verse).
- Where nothing of the function fits at the class: a stand-in function (a still song's hole is a breath; a drop the
  class cannot carry is its chorus), then the treatment's nearest class.
- **Layers ride on passages by their needs, two at most**: the song's signature where it sounds first, then the lead
  note by note where it leads (by how much of the passage it leads), the voice's gaps and the kit's fills by how many
  there are, the voice's line, development on a passage of sixteen bars or more; never the voice's line with the lead's
  keys (each wants a free mount note by note).

**The dosage budget** (`budget.ts`): per class and per minute from the six sheets' ledgers (`judge.ts` `SHEET_LEDGER`),
each class its sheets' larger rate (the sheets are what the owner approved), a song its rate times its minutes and one
at least of anything its class spends at all:

| per minute | strobes | beam strobes | blinders | blackouts | full laser | sweeps | lens |
|---|---|---|---|---|---|---|---|
| still, slow | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| mid (Children) | 0.30 | 0.60 | 0.15 | 0 | 0.30 | 0.75 | 0 |
| fast (Sk8er Boi, Sandstorm) | 1.59 | 1.76 | 0.80 | 0.29 | 0.59 | 1.5 | 0.27 |
| frantic (Becoming Insane) | 1.50 | 0.55 | 0.41 | 0.41 | 0.55 | 1.5 | 0.27 |

The crowd camera is one a song in every class (every sheet spent it once). The sweeps came after the sheets, so their
rate is the sheets' travelling fronts taken up to one or two a minute. The rules write the show once with no budget to
see what each passage asks for, then grant it by priority: the last drop, the first drop, the other drops, the last
hit, the builds and holes, the rest in song order, and the level moments last from what is left. Each passage gets its
allowance (`Placement.allow`); the library's treatments honour it (`Ctx.allow`, `Frag.may` at every spend site: a
gesture past the allowance is left out; with no allowance there is no limit, so the tours and the golden sheets are
unchanged). A hole the budget cannot black out becomes a glimmer (Children's turn, as its sheet has it).

**Level rules** (`levels.ts`; the owner's idea, decision 15): where the loudness jumps five LU into a bar, crosses the
song's loud line and holds, or falls to near silence inside a passage (past its first two bars and before its last;
never in a hole or a break; one a phrase), a hit on the beat it lands: a strobe flash in the busy classes, the lit fans
flashing in the mid, the wall lifting with it in every class (dropping out over a silence). They ride on the passage
as its last layer, outside the two, and spend from what the passage and its layers left, so they never stack on a drop
that already has its strobe.

**The camera across a song** (`camera.ts`): the emitter keeps the shot list (cuts with the looks, creeps, the build's
push-in and the drop's pull-back); the rules spend the one extreme shot, the crowd camera looking up at the full rig,
on the climax's middle phrase for four bars (eight in a frantic climax of twenty bars or more), then cut back to the
shot it left (the emitter: `EmitOptions.crowd`), or runs on to the next cut where that comes a bar after the phrase, as
a band shot does, so no shot is left a bar long (2026-11-17: 38 of 195 shows over the library at three seeds had that
one-bar shot after the crowd camera's; Rain's was moved onto the music down to 0.8 s). The climax is the last chorus or
drop of eight bars or more, else the loudest passage of the music at full. All six sheets did exactly this; the rules
land Sk8er Boi's on 111-114 and Children's on 185-188, where their sheets have them. The climax takes the blinders too
(`climax.hit`): on its downbeat, or where it is a drop (which hit its own downbeat) as the crowd camera cuts in.

**The automatic judge** (`judge.ts`, `node src/rules/cli.ts --judge --write` records `rules-report.json`, which the
tests hold as a floor): each target song's generated show against its hand-written sheet, through the sheet's song map
as transcribed in `answer-keys/`. Boundaries: where the passages start, within a bar of the sheet's sections. Drops:
the drop bars. Returns: pairs of the sheet's sections that wore one look, against one library look in the generated
show. Dosage: the spend beside the sheet's own ledger (strobes, beam strobes, blinders, blackouts, full laser, crowd,
sweeps, lens).

| song | class | passages | boundaries | drops | returns | spent (the sheet's ledger) |
|---|---|---|---|---|---|---|
| Someone Like You | still | 17 | 0.84 | 1 | 0.60 | 0 0 0 0 0 1 0 0 (0 0 0 0 0 1 0 0) |
| Losing My Religion | slow | 19 | 0.76 | 1 | 0.83 | 0 0 0 0 0 1 0 0 (0 0 0 0 0 1 0 0) |
| Children | mid | 14 | 0.74 | 1 | 0.22 | 2 4 1 0 0 1 5 0 (2 4 1 0 2 1 4 0) |
| Sk8er Boi | fast | 13 | 0.89 | 1 | 0.63 | 3 4 2 1 0 1 4 0 (4 6 2 1 2 1 0 0) |
| Sandstorm | fast | 14 | 0.80 | 0.86 | 0.54 | 6 4 3 1 1 1 3 0 (6 3 3 0 1 1 5 1) |
| Becoming Insane | frantic | 32 | 0.67 | 0.86 | 0.29 | 11 4 3 3 1 1 7 2 (11 4 3 3 4 1 2 2) |
| **mean** | | | **0.78** | **0.95** | **0.52** | |

Every analysed track generates and plays on the house with no warning (`rig/src/generated.test.ts`, twelve tracks).
The returns are where the generated shows part from the sheets most, and mostly by the sheets' own choices: Children's
second chorus wore a new look over the same music and its drop the chorus's look, where the rules give the drop its
own; Becoming Insane's later drops read as verses (the reading's functions). The full laser moments run under the
sheets' because a drop with an identity lights the mounts its design asks for, not every mount.

**The GPU budget** (`rig/scripts/bench-generated.mjs`, the headless bench on the owner's RTX 4070 Ti, 2026-11-09):
each analysed track's generated show at its busiest passage (the most laser beams lit, then the most lit heads, by the
looks the sheet writes), one settled 5 s row looping over its bars at the finest froxel grid (480x270x160) with
everything on, at 2560x1440. Every one is under the design's 11 ms of GPU a frame; the worst p95 is 8.25 ms, Once Upon a
Time's long verse (the beam count is the proxy for "busiest", not the cost: its cones cost more than the drops' beams).
`rig/spike/bench-generated.json` keeps the rows (the script's captures are not committed: they go stale with any
planner change).

| track | busiest bars | beams | head clusters | GPU avg / p95 (ms) |
|---|---|---|---|---|
| Amaranth | 95-100 (breakdown.night) | 40 | 4 | 6.86 / 6.90 |
| Becoming Insane | 89-96 (drop.movement) | 58 | 12 | 5.82 / 6.44 |
| Children | 99-106 (breakdown.night) | 40 | 4 | 6.24 / 6.32 |
| Get Lucky | 84-86 (breakdown.night) | 52 | 5 | 7.00 / 7.26 |
| In Da Club | 14-21 (instrumental.above; mid since 2026-11-11) | 33 | 11 | 5.93 / 6.00 |
| Losing My Religion | 96-103 (verse.ceiling) | 24 | 8 | 6.44 / 6.60 |
| Once Upon a Time | 106-113 (verse.ceiling) | 12 | 7 | 8.06 / 8.25 |
| One | 239-246 (instrumental.above; since the solos, 2026-11-11) | 37 | 11 | 6.53 / 6.67 |
| Sandstorm | 99-106 (drop.movement) | 53 | 12 | 5.94 / 6.09 |
| Sk8er Boi | 103-110 (drop.strobe) | 48 | 11 | 6.87 / 7.44 |
| Someone Like You | 114-121 (breakdown.candle) | 21 | 3 | 5.90 / 6.09 |
| Vagrant Story opening | 17-24 (outro.gather) | 9 | 3 | 6.40 / 6.48 |

**With the new emitters and the big designs** (2026-11-11, the same bench and card, 2625-2745 MHz; the script now also
benches each design's first phrase, whose mounts come in by programme and so are not in the looks' count). Every track's
busiest passage is still 5.5-7.7 ms at the 95th percentile; the designs are the heaviest bars of the rig now, the web and
the curtain on the roof's fans most of all, and every one is under the budget: the worst p95 is 9.42 ms.

| track | bars | GPU avg / p95 (ms) |
|---|---|---|
| Amaranth | 70-73, the web | 8.50 / 9.38 |
| Becoming Insane | 228-231, the crossfire | 6.21 / 7.24 |
| Children | 80-83, the orbit | 6.32 / 6.70 |
| Children | 92-95, the curtain | 8.62 / 9.25 |
| Children | 161-164, the crossfire | 8.10 / 9.42 |
| Children | 169-172, the web | 8.96 / 9.28 |

**With the centre row pointing down** (2026-11-11, the same bench and card, 2520-2745 MHz, every row settled, against the
12 ms budget the owner set that day; `rig/spike/bench-generated.json`): each track's busiest passage again, each design's
first phrase (the down designs among them), and each track's first driven build where the row rises from the deck (its
last four bars, the stage's cones over the crowd beside it). The worst p95 is 10.50 ms, Children's curtain, a design this
pass did not touch (9.25 to 10.99 ms in the runs before); the new moves cost less than the designs before them.

| track | bars | GPU avg / p95 (ms) |
|---|---|---|
| Amaranth | 74-77, the fountain | 6.09 / 6.60 |
| Children | 173-176, the cascade | 6.47 / 7.09 |
| Becoming Insane | 12-15, the build's rise | 6.77 / 7.48 |
| One | 163-165, the build's rise | 5.97 / 6.24 |
| Sandstorm | 20-23, the build's rise | 6.79 / 7.14 |
| Sk8er Boi | 97-100, the build's rise | 6.92 / 7.41 |
| Children | 92-95, the curtain (unchanged) | 8.98 / 10.50 |
| Children | 99-106, breakdown.night (the row onto the deck) | 6.63 / 10.38 |

**The owner's first look at a generated show (Sk8er Boi, 2026-11-09)**: "seems a little boring so far, and... even
with totally different seeds, it keeps getting a very similar result". Both were so, and each is now a rule:

- *The seed reaches the sequence.* The seed's tie-break was worth less than the ranking's fixed bonuses (half a point
  for every need met), so five seeds gave the same intro, verses, breaks, build, hole and drop, two thirds of the song.
  Now the seed draws among the treatments written for the function, by weight (three where written first for it, two
  where second, one where it also serves it; a build by what it builds to four times; one another letter of the
  function wore a third); needs met are the gate, not a preference. A song's only drop is the strobe or everything by
  the seed. The rules' draws hash the seed once more first, so the seeds the owner types (7, 1234, a run of neighbours)
  spread as evenly as the tracks' own hashes. Twelve seeds give twelve sequences; forty gave forty.
- *A lively palette.* The owner's seed wore one pink and one violet, fifty degrees apart, on every look (the fast
  class kept one pair all song on a third of seeds), and other seeds paired a pink with a magenta. Generated shows now
  wear a lively palette (`palette.ts` `lively`, which the tours do not, so their judged colours hold): the mid class and
  up give every look its own pair, and a pair's two hues stand `LIVELY_GAP` (70 degrees) apart at least. Since
  2026-11-11 the generated shows' palette is drawn by the seed (above, "The drawn palette"), the same rule held.
- *The colours turn at the phrase* (`colour.ts`, `phrase.colour`; the Sk8er Boi target show's first-watch rule, "the
  phrase is where the content changes"). The first generated Sk8er Boi changed colour a fifth as often as the
  hand-written one (11 colour moves to 56) and spent its motion on beam masks. In the mid class and up, every eighth bar
  of a passage of ten bars or more that does not develop, the heads wearing the look's two colours trade them over two
  beats and trade back at the next.
- What the wider choices exposed, now rules: a move in a passage's last bar arrives a bar earlier where that bar is
  shorter than the next look needs to travel (`END_ROOM` 2.5 s, the rules' `Ctx.endRoom`: One's chorus converging over
  the pit before its columns); the strings' canopy only where the song has a voice; `bridge.white` (a frame that re-aims
  every head) never on a one-bar break; no stare into the lens in the passage the crowd camera looks up from, and after
  the crowd shot the camera cuts back and holds (the stare follows the camera, so a creep dragged it); the drop's stare
  starts a bar earlier and its rise waits a bar after the sweep. A rig test plays every analysed track at four more
  seeds with no warning (a sweep of sixteen seeds on all twelve: none).

**The owner's second look (Amaranth and Sk8er Boi, 2026-11-09)**: "the differences between seeds is much better, but i
feel like we really aren't utilizing everything that we have to offer. most of the song is relatively static as far as
rotation and motion goes. i think we need to come up with a much more dynamic and lively design scheme". Measured with
the rig's own evaluation (`rig/scripts/motion.ts`: every 0.1 s, a lit fixture moving if its aim travels 4 degrees a
second or more, a laser also if its fan turns, ripples or reshapes), the generated Amaranth stood still (under a fifth of
what was lit moving) for three quarters of the song, and the hand-written sheets were hardly livelier (Sk8er Boi's still
47 % of the time), so the bar is past them. The library's laser routine features one or two mounts at a time and backs
the rest with a beam stepping along the fan, which is a mask, not motion.

**The motion scheme** (`rules/motion.ts`): every passage of the slow class and up gets a drive (`Ctx.drive`, 0..1) from
its class (slow 0.3, mid 0.6, fast 0.72, frantic 0.85), its function (a chorus +0.25, a drop +0.3, an instrumental +0.2,
a build +0.1, a bridge -0.1, an outro -0.2, an intro and a breakdown -0.25) and its level (+0.3 times its distance from
the middle). The library reads it (undefined, as in the tours, nothing changes):

- the lasers: as many mounts feature at once as the drive says (of the lit ones), the class's own at least; a
  hard-driven passage (0.6) re-picks on clocks twice as quick, and from 0.75 a mount may feature twice running; every
  backing fan turns one way while its beams step (the mounts alternating the way round, 10 + 40 x drive degrees a beat:
  a slow turn in an intro, a quick one in a drop) or, every other time from 0.65, ripples along its fan;
- the heads: the treatments' phrase shapes run on as many rows as the drive says, and the rows a passage leaves idle
  take shapes of their own phrase by phrase (`motion.heads`, a layer beside the two): waves, circles, pan swings,
  can-cans and scissors, every idle row from a drive of 0.6, the slow ones (drifts, halos, sways, a tilt wave over four
  bars) under 0.4. Each shape is measured on the bar it plays in (a double-time stretch halves its beats) and slowed or
  swapped until the heads can follow it (`PEAK` 128 degrees a second); a ballyhoo on such a bar becomes a tilt wave;
- the sweeps: a passage driven from 0.7 lands one every fourth bar, and the budget is doubled (one and a half a minute
  in the mid class, three in the busy ones).

The still class keeps its stillness (Someone Like You's is its design); the slow class's heads drift and sway (under the
4-degree line: subtle), its lasers as before. Measured after (the share of the song standing still; the lasers' lit time
moving):

| song | before | after | the hand-written sheet |
|---|---|---|---|
| Sk8er Boi (fast) | 41 %, 44 % | 14 %, 57 % | 47 %, 39 % |
| Sandstorm (fast) | 66 %, 30 % | 12 %, 39 % | 45 %, 39 % |
| Becoming Insane (frantic) | 51 %, 32 % | 13 %, 47 % | 56 %, 34 % |
| Amaranth (mid) | 76 %, 17 % | 25 %, 44 % | |
| Children (mid) | 84 %, 27 % | 36 %, 50 % | 88 %, 14 % |
| One (mid) | 81 %, 22 % | 38 %, 46 % | |

A rig test holds the floor over the body of every song (the intro and the ending may be calm): the busy classes still a
quarter of it at most, the mid class under half, the lasers moving a third of their lit time and more; and every
analysed track still plays with no warning at sixteen seeds.

**The owner's third look (Children, Sk8er Boi, Someone Like You, One, Get Lucky; 2026-11-10)**. Sk8er Boi's drop at
104 "looks awesome now though, so much good action and dynamics" (seed 4564). The notes the rules answer, each a rule
since (the rest went to the main discussion: docs/SHOW-LANGUAGE.md, "Remaining questions"):

- *From the top of the track* ("does it just cut out the war intro completely?"): One's war intro (21 s) and Children's
  beatless opening (30 s) came before their grids' first beat. A generated sheet now starts on the rig's lead-in bars
  (`leadInBars`: bars of the first bar's beats back to the track's start; under two seconds is none), the opening intro
  reaching back over them (Children from bar -17, as its sheet has it), or an intro of its own where the song opens on
  something else.
- *The wind into a moment* (Children 33-34: "everything just abruptly shifts ... the top truss lasers spinning and then
  they just shut off to a nearly static scene"; `transition.ts`): the passage before a hole or a break (not a build,
  which has its own way in) slows its lit fans' turn on its last downbeat, stops it two beats out and fades them over
  those two, the fans it lights itself included. (A gather to a point was tried and left out: the moment's hold puts the
  spread back, which the slow class's fans cannot travel in a beat.)
- *The backing takes turns* (One 15-30, "the top spinning lasers ... way too long"; the spinning top fans "get
  overused"): a pattern cue keeps the spin it finds, so a ripple or a beam step after a spin went on spinning. The
  driven backing now rotates a turn, a sway across the stage, a ripple and a nod (`fan-turn`, `fan-sway`, `fan-ripple`,
  `fan-nod`, `fan-calm`, each setting or clearing the turn) and changes at every fourth bar.
- *The melody in time* (Someone Like You: "play patterns in TIME with the melody notes, but the pitch themselves aren't
  necessarily assigned to a laser"; One: "assigning the pitches ... is really cool in the intro, because there's a lot
  of note variation"): per passage, a part plays by time where it plays `BY_TIME` (1.8) notes a bar and more for each
  pitch (Someone Like You's piano 2.0, Children's riff 2.3, Once Upon a Time's piano 3.0, Losing My Religion's mandolin
  5.2: a beam stepping across the fan on each note, a chase following the part's lane), by pitch below (One's guitar
  intro 1.3). It holds for the looks' keys (`LookUse.keysBy`, set by `Frag.wear`), the keys programme and layer.keys.
- *The kit's entry* (One 15: "there's not really any specific action that goes with those kicks"; `kit.ts`): where the
  kit comes in after four bars or more without it (not on a drop), its kicks over two bars flash the white shafts and
  the legs one by one, the wall lifting on the first.
- *The machine gun* (One 130+): where the kick runs at three hits a beat and up for two bars and more (One 116-143,
  Becoming Insane's rolls), every kick is an accent on the lit heads and a beam across the fans, through each passage the
  run crosses.
- *Solos* ("identify guitar solos from instrumentals and somehow play something along with them"): an instrumental
  where the reading says the lead leads for half its bars and more wears the lead's own treatment (`instrumental.lead`,
  its notes across the house), not the seed's draw: Sk8er Boi's guitar break, four of One's instrumentals. Better solo
  detection, if this is not enough, is the reading's (the main discussion). **Since 2026-11-10 it is**: an instrumental
  wears the lead's treatment where the reading's solos (reading/solos.ts) cover half its bars, and a solo inside a longer
  instrumental is a passage of its own (`passages.ts`, `soloCuts`: the look changes where it starts and ends; a
  sliver under four bars joins it, and one solo over two of the reading's sections is one passage). One's solos wear it
  (85-95, 166-190, 213-227); its gallop (104), machine gun (124), riff (154) and closing riff (203, 228) no longer do,
  where they had played their low sixteenths as floor stabs. Sk8er Boi's guitar break keeps it, its floor stabs now on
  the solo's own lane (`other`, one cue). Nothing else moved: the six sheets' judge and every other track.

**The owner's look at those fixes (2026-11-10)**: the whole song from the top "yeah, that's better"; the wind into the
moment "better"; the transport "much better". And, each a rule since:

- *Bar numbers*: bar 0 is the map's first beat on purpose ("I can see that working"); the lead-in counts back from it in
  negative bars, and the transport says "lead-in bar -8". The lead-in takes whole bars only (`leadInBars`): the rig cut
  the earliest short at the track's start, and a one-beat bar had no beat 2 for a cue (Children now opens at -16).
- *Still the same action for fifteen bars* (One 15-30 under `breakdown.night`; on seed 23489 "the spinning lasers for
  the whole time again, they were just slower"): that treatment runs no laser routine, so its look's own ripple or spin
  held. The library now marks a fragment that runs one (`Fragment.lasersMoving`), and the rules read the first writing:
  a driven passage that ran none gets `motion.lasers`, every lit fan (the look's and those the passage brings in)
  turning, swaying, rippling or nodding by phrase, the mounts out of step (a fan playing a part only sways and nods).
- *Single stabs* ("the pattern can still be single laser asymmetrical notes, just that it moves around the stage and
  could have a pattern that matches the beat ... for long sections of the same melody, the single stabs definitely look
  good"): a part played by time is now stabs: each note steps a single beam along its fan, and one member of the pairs
  at a time is lit, travelling the stage (left to right, right to left, side to side, scattered; the order turns about
  every phrase) at the part's own note rate (one, two or four a beat: `partRateIn`, `stabChase`). In the looks' keys,
  the keys programme and layer.keys.
- *The kit's pulse* ("there's kicks at 15 that trigger, but then they don't trigger much for many bars of that intro"):
  a passage where the kit plays half its bars or more and whose writing follows nothing of the kick gets `pulse.kit`,
  its lit rows of heads pumping on the kick (One 15-30, which the reading calls an intro and the seed dressed as a
  breakdown).
- *The machine-gun snare* ("we should also be able to do it when there's near solo machine gun snare like bar 150 or bar
  162"): the runs are drum runs now (`drum.run`): the kick at three hits a beat and up, or the snare at three and up, or
  at two and up with the kick all but out, for two bars and more; in a build too (One's 162 rises into the solo).
- *The floor's stabs in a solo* ("it would be cool to play with the floor laser stabs"): a solo's passage gets
  `solo.stabs`, the deck's fans set up to the sky where the look leaves them dark and playing the lead's notes as stabs
  (since 2026-11-10 the solo's own lane, where the reading names one).

Measured after: One stands still 25 % of the song (38 % before this round), Children 23 % (43 %), Amaranth 21 %; the
longest still stretch in any of them under twenty seconds. Sixteen seeds on every track (the owner's 4564 and 23489
among them): no warning.

**The owner's next look (2026-11-10)**: the bar numbers "sounds good"; the kit's pulse "better". Liked: "the sequence at
bar 90 of becoming insane is REALLY good" (on the track's own seed, the second drop: `drop.movement`, the tunnel three
times as fast, a beam racing along the house fans, the motif and a sweep). Each note a rule since:

- *Another set, sooner* ("still not great to have those same lasers on constantly for 15 bars. it should switch to
  another set or something like that faster than that"): in a passage the rules move (`motion.lasers`), every fourth
  bar half the lit laser mounts (those longest lit) hand over to those longest dark, fading out as the others fade in,
  set up and aimed (the stage's over the crowd, the high and the deck fans to the sky, the house's at the stage, the bar's
  over the crowd), the mounts brought in going out with the passage; a mount that plays a part stays. One 15-30 now
  hands over at 19, 23 and 27, two mounts each time.
- *A new motion: the voice's glide* ("when the vocals are the main powerful focus in a slow song, like a ballad ...
  something where the lights move along to the pitch ... a sway ... with a normalizer that only lets it move so fast so
  it's a slow movement that's always adjusting to future notes"; `voice.ts`): where the voice sings half a passage and
  more in the still and slow classes, the lit rows of heads the passage leaves alone (not the singer's spot, not the
  wash) ride a path: every half beat the pitch the voice is about to sing over the next two beats (its notes weighed by
  how long they sound in that window) sets where they head in the voice's own range (the pan opening up to 8 degrees,
  the tilt lifting up to 5), and they travel there no faster than 2.5 degrees a second (3.5 in the slow class). The rig
  gained the `path` shape for it (rig/README.md, "Shapes": offsets at beats, riding on the look's aim). In those passages
  it takes the gentle shapes' place.
- *The machine gun on the lasers* ("it put it in the spotlights rather than lasers ... something with the lasers would be
  better if it's intense enough"): a run whose bars sit at the song's middle level and up is the lasers': every lit fan
  flips between its even and its odd beams on each hit and flashes with it, the heads under them; a soft run stays on the
  heads.
- *The solo by pitch* ("i was thinking we'd have single lasers assigned pitches and then 'play' it. otherwise it's just
  fast strobing of lasers across the stage"): a solo that varies plays on the floor by pitch, one beam a note on one
  fixture of the row (the rig's keys mask lays one keyboard across every fixture, left to right); only a solo that
  cycles a few notes plays as travelling stabs.

**And the look after that (2026-11-10)**: the lasers handing over "better"; the voice's glide "this worked". Two
notes, rules since:

- *Only the played beam* ("when single lasers are lit up, the others on that fan are still visible, just very dim ...
  when doing things like playing notes, it should be possible to light up ONLY the one laser of a fan"): a mask's
  `depth` says how dark the unlit beams go (1: off). Everything that plays notes now lights only its beam: a part by
  time (the chase on its lane), the keys programme's time mask, a beam stepping on a pitched part (`beam-step` on a lane
  that is not the kit's), the machine gun's stabs. A beam stepping on the kick over a dim fan stays the backing's look
  (0.88: "that should be a thing sometimes"); the keys by pitch were already dark around the note, the glow after it
  being the note's release.
- *The machine gun, the best of both* ("before, it was done like an actual machine gun, doing stabs along a fan ...
  maybe we can get the best of both?"): every run is a stab along the fans on every hit again, only the stabbing beam
  lit (the kick's run along the fan, the snare's back and forth), on the lasers: where the passage lights no laser a
  stage fan is brought in for the run and out after it; an intense run flashes the fans on every hit with the heads
  under them, a soft one keeps the heads' accent as before. The odd and even flip is gone.

**Library fixes the unseen tracks found**: a section programme's beat past a short bar's last lands on its last, as a
flat cue's did (One's three-beat bars); a move squeezed by its passage's length into under 1.2 s is left out rather than
snapped (`SQUEEZED`; One's riser at its thrash tempo outran the heads); the lens stare counts as `lens`.

**The new emitters, the designs and the camera** (the owner's third look, items 4 and 6 of docs/SHOW-LANGUAGE.md
"Remaining questions", built 2026-11-10/11): the hand-over (`motion.lasers`) brings the centre row in over the crowd and the
pillars' gate across the stage among the mounts it turns over to, first in its order; a driven big passage gives a phrase
to a big design (above); a drop the rules drive may be the `crossfire`. And *the camera weighs what carries a section*
(`EmitOptions.carriers`, which the rules set; the tours keep the look's own framing): the shot list went wide where under
three fifths of a look's light was framed, weighing the look's own levels only, so a passage whose roof lasers were
brought in by a hand-over, a sweep, a cycle or a design stayed on a shot that missed them (the owner: "the roof lasers are
also so far above the scene and spread out that in many of the camera views, we actually can't see the majority of them
... we should time camera 1 to go with those when they are the main focus"). Now each section counts, beside its look,
every laser mount its passage or a layer brings in (at the level it comes in at, for the share of the section it is lit)
and every mount something moves (twice: the eye follows what moves); and since a look's heads outnumber its lasers in
every look, the same rule runs over the lasers alone, so a section whose lasers are mostly the roof's is shot wide too.
A design the roof carries cuts to the wide shot for its own phrase. Measured over the twelve tracks, this moves the shot
only where the roof carries the lasers: Children's wide shots 60 % of its bars to 74 % (its mid shots go), One's 22 % to
30 %, Sandstorm's 64 % to 67 %, Once Upon a Time's 37 % to 63 %, the rest unchanged. Every fast and frantic generated show lights the new mounts, as do the mid class's but Vagrant Story's
short opening; the still and slow classes keep the lasers they were judged with. Tests: planner 70, rig 122.

**The owner's watch (2026-11-11)**, the emitters tour, then Children's generated show: "i think these were a great addition";
"bar 80 and 185: that was awesome, that's a really good move and transition ... the rest are good too, but that was a stand
out, especially with where it hit in the song" (the orbit, both times: one beam circling over the crowd, the row joining a
bar later, the pillars a bar after that, two phrases into Children's long chorus from bar 68 and into its last, from 177). **Verdict: good, back to main.**
Rules from it: the four designs stand as built, and a design that grows over its phrase and lands where the song turns is
the model for the next. Open (docs/SHOW-LANGUAGE.md "Remaining questions" 9): the centre truss's lasers pointing down
("could add more of another dimension. just something to consider as we build these out").

**The centre row comes down** (remaining question 9, built 2026-11-11; the library's side above, "The centre row pointing
down"): the hand-over (`motion.lasers`, `centreJob`) brings the row in pointing down two passages in three, onto the house
from a drive of 0.6 (`CENTRE_FLOOR`) and onto the deck under it, the passages it is brought into taking the turns in song
order (`Ctx.memo.centre`), and the transport's label says which (`the lasers hand over (high-lasers to centre-lasers (down
onto the deck))`); the driven big passages place a down design on the phrase where the song turns (`design cascade @29`),
taking their own turns (`Ctx.memo.downs`); a driven build lifts the row from the deck (`the centre row rises from the deck
@72`). The bench benches each track's first driven build's last bars beside each design's first phrase (`RISES=0` skips
them). The owner's verdict, 2026-11-11: "looks pretty good, lets wrap that up".

**The owner's verdict, 2026-11-10: "i think we can call that good for now"**, after six looks at the generated shows (Sk8er
Boi, Amaranth, Children, Someone Like You, One, Get Lucky, Losing My Religion, Becoming Insane), each look's notes rules
above. Liked by name: Sk8er Boi's drop at 104 (seed 4564), Becoming Insane's second drop at 90 (the tunnel) and its last
drop at 220 (`drop.everything`: "the last drop in becoming insane is also really good. its one of our best tracks").
Step 3 is done; what the watches raised for the main discussion is in docs/SHOW-LANGUAGE.md, "Remaining questions"
3-8 (more LED wall patterns, new big top-truss laser patterns, a higher-fidelity crowd, laser emitters on the centre
truss and the side pillars with the roof lasers' visibility, solo detection in the reading).

**The music's level in the size of the show** (`size.ts`, 2026-11-11; the broad audit,
[docs/AUDIT-2026-11-11-BROAD.md](../docs/AUDIT-2026-11-11-BROAD.md), and the owner's pick of it: "Loudness and arc").
Measured through the rig's evaluator (`rig/scripts/dynamics.ts`), the six hand-written sheets weigh a bar's loudness
level twice as heavily in how much is lit as the generated shows did, and climb to their last big passage; a
generated look's size was its treatment's and its return count, and nothing read the passage's level. The owner's
note as it was built: "i generally don't think that there are many areas where there is too MUCH going on, so we don't
want to skew towards making things calmer overall". So both rules only add: a quiet passage wears what it wore.

- **The lean.** Where a verse, a chorus or an instrumental near the top of the song's level takes a fresh look, the
  seed's draw leans toward the treatments whose looks light more of the rig: each candidate's weight times (its look's
  size over the largest in the pool) to the power `LEAN` x the lean, the lean rising from 0 at level 0.75 to 1 at 0.9.
  A look's size (`lookSize`) is its roles' levels times the fixtures they bind on the house; it follows what the
  evaluator measures (from above 30, the full chorus 29, the lead 18, the groove 16; the ceiling 8, the strip 7, the
  pools 5). A return still keeps its look, the drops keep their own order.
- **The climax.** The song's last big passage (`camera.ts` `climaxOf`) wears its look fully grown whatever its
  return count (`Placement.lift`, a floor under `growthOf`) and its levels lifted toward the class's top
  (`Placement.gain`: the look's brightest row toward 0.8, within x1.1 and x1.4; the wall is not lifted, and keeps the
  picture its earlier returns wore).

Both are the busy classes' (mid, fast, frantic). The quiet classes' looks are all of a size and their levels are their
design; they wait for the slow tour (the audit's item 5). A song whose loudness barely moves says little by its level:
the lean fades out with the reading's contrast (`levelTrust`: nothing under 3 LU, whole from 6), so In Da Club, Sk8er
Boi and Blackstar keep every treatment and gain only their climax. The plan says why (`cli.ts <slug>`: "loud: leaning
to the fuller looks, 0.84", "the climax: fully grown", "its levels x1.33").

| generated show, the rules off -> on | level against light (r) | what moved |
|---|---|---|
| One | 0.28 -> 0.58 | the heavy half from bar 104 wears from above and the lead (it wore the pools, the ceiling, the strip): its big passages 0.25, 0.43, 0.50 of the peak bar -> 0.72, 0.68, 0.76; pairs lit in the loud bars 37 -> 45 |
| Children | 0.52 -> 0.61 | the main beat (36-66) wears the groove; the last chorus 0.47 -> 0.64 of the peak |
| Sandstorm | 0.41 -> 0.52 | the verse wears the groove, the chorus at 54 the full chorus (0.21 -> 0.74) |
| Amaranth | 0.51 -> 0.52 | its closing chorus from above (0.22 -> 0.64) |
| In Da Club, Get Lucky, Blackstar, Sk8er Boi | as they were | the last chorus or drop is now the largest (In Da Club's 0.78 -> 0.94 of the peak, Get Lucky's 0.81 -> 0.98, Blackstar's 0.54 -> 0.75) |
| Someone Like You, Losing My Religion, Once Upon a Time | identical | the quiet classes |

Over the seven unseen songs the level against the light goes 0.41 -> 0.46 and the range 5.8 -> 6.7 (the sheets: 0.65
and 9.9); the rest of that gap is the sheets' darker quiet passages, which the owner's note leaves alone. Over
thirteen songs and eight seeds the rules change 109 of 1800 passages, 107 of them loud ones; no passage that is not
loud wears a smaller look. `--no-size` (the rig page's `&size=0`) writes the show without them, byte for byte main's
(13 songs, 3 seeds), for a comparison on the same seed.

What was tried and taken out: a loud passage heard once worn a step grown (a four-bar chorus of Sandstorm's and a
three-bar tail of Becoming Insane's became the brightest things in their shows); the climax fully grown in the quiet
classes (Losing My Religion's last chorus overshot its sheet); and, before the owner's note, quiet passages shedding
their supporting rows. Known limits: the lean concentrates One's heavy half on two frames (from above and the lead:
the library has no family for the band at full without the voice, the first audit's item 6), and a roll can still land
on a small look (Children's first chorus keeps the lift on its own seed, a 2 % draw; seed 7 shows it full). The light
figure counts a laser by its lit beams, so a drop whose identity is laser-led (Sandstorm's last, the cage) reads small
by it; the drop identities are the owner's and are not touched.

A shape over bars at double time is now measured on their own beats (`Frag.on`, `DOUBLE_TIME`): the climax's growth
runs a shape an octave up in the rig, and One's grid runs bars 150-153 at twice the song's tempo, where a can-can
asked the heads for 242 degrees a second. `size.test.ts` (10 tests) holds all of it; twelve mutations each turn their
test red on its own assertion. The rig plays every analysed track's show at five seeds with no warning.

**The breath before an arrival** (`arrival.ts`, 2026-11-11; the owner: "that's a good point on the arrivals. i was
worried we were going to lose too much when i already think there's a good amount of time that could have MORE
action, but building in the arrivals could be worth it"). On the last beat before a chorus, a drop or an instrumental
of four bars or more whose look lights at least 1.3 times what the passage before it stood at (`lookSize` at each
one's growth; a riser stands at half the rig on its last bar, whatever its look says), the passage before breathes:
the spots, the beams and the lasers dip to 0.4 of what each was at for that beat (two where a beat is under a third
of a second), the washes hold the band, the wall holds its picture, and the arriving look snaps in on the downbeat
(`Placement.arrives`). The rig's `dip` does it (rig/README.md): relative, and back by itself. Not out of a hole or a
break, where the music has made the gap; not on top of the riser's own one-beat black before a drop, which stays the
budget's; not in the quiet classes. A layer (`arrival.breath`) on the passage before, outside its two, with no spend.

Beat by beat (`rig/scripts/dynamics.ts`, `landing`: the arriving bar's first beat over the last beat before it, the
song's median): Sk8er Boi 1.8 -> 5.0 (its sheet 3.4), Sandstorm 1.4 -> 3.7, One 1.0 -> 2.6, Get Lucky 1.2 -> 3.5,
Children 1.3 -> 1.7; the unseen seven 1.4 -> 3.0 on average (the six sheets 2.2). Becoming Insane has none: its
drops come out of holes, breaks and the riser's black beat, and land as they did. Twenty-five breaths over the
thirteen songs, under one beat in a hundred of any song. The first cut took everything out for the beat and landed
twenty to forty times the beat before, which the sheets do only out of their rare holes; hence a dip. `--no-size`
writes none (the show still main's, byte for byte). `arrival.test.ts` (6 tests) and two rig tests (the `dip` itself,
and the landing measured as the rig plays Sk8er Boi and One); thirteen mutations each red on its own assertion.

The GPU (the bench's busiest passage of the four shows the lean changed, 2026-11-11, taken while the owner's own rig
page was open on the card, so on the high side): One 228-235, from above under the crossfire design, 6.90 ms on
average and 7.83 at p95; Sandstorm 99-106 6.38 / 6.83; Amaranth 95-100 6.79 / 7.05; Children 99-106 6.42 / 10.51 (a
breakdown the rules do not touch). The worst p95 10.51 ms against the 12. The rules place looks the library already
had (each benched before on other songs) and the gain costs nothing; the whole library was not benched again.


```bash
cd planner && npm install
npm test                                   # node:test, 113 tests: the gates with teeth, the planner's promises, the two real maps, the song reading, the library, its wall, the rules
node src/cli.ts one                        # writes maps/one.cues.json (Node 24 strips the types itself)
npx tsx src/cli.ts losing-my-religion      # the same through tsx; from the repo root: node planner/src/cli.ts <slug>
node src/cli.ts one --seed 3 --out /tmp/one-3.json
npm run typecheck
```

The viewer (`viewer/`, `npm run dev`) draws `maps/<slug>.cues.json` as lanes above the map when the file exists
(the `cues` checkbox in the header hides them): one lane per fixture class, colour per action type, intensity
as height, a look lane per section and the camera track. The info panel lists the look and every cue of the bar
under the playhead.

## A fast part as a line (2026-11-12; on main the same day, on the owner's word: "Merge to main")

The owner, after an evening with the player: "there's a lot of stabs for the melody and when it's fast sections like a
solo, they really just look like strobes because they are moving across the stage so fast, with each laser being on a
fully different emitter. i'm wondering if we had them play closer together and/or had them not going as LONG without
changing to a different action. it's just hard to recognize and not as exciting, as currently designed, as i was
hoping for." Then, to three changes proposed: "lets try it, with a switch".

**What was measured** (`rig/scripts/stabs.ts`: every laser pair that plays a part, sampled at 100 Hz; a flash is a beam
coming up). On the owner's ten tracks, while a laser played the lead or a solo, a beam came up more than ten times a
second for 82% of the time, a third of those flashes on another projector of its row, each lit 113 ms. One's solos:
33 to 57 flashes a second, 40 to 80 ms each. Three causes in what was written:

- every transcribed note was an event, and the lanes hold stacked notes: Sultans of Swing's guitar 26 to 32 notes a
  second through its solos and about 5 onsets (five or six notes to a strum); One's solos 20 and 9 to 11;
- the stabs travelled the row at the notes' rate (`stabChase`: a member chase at one, two or four steps a beat, four in
  One's solos, 15 projector changes a second at their 224 bpm), and by pitch the whole row was one keyboard, so
  two notes a third apart were on different projectors;
- a note was up for a release of 0.3 to 0.5 beats, or until the next step.

**What is written now** (`library/song.ts`):

- **The line** (`reading/signal.ts` `lineOf`): the notes that start within 40 ms of the first of them are one note, the
  highest, as loud as the loudest. A sixteenth at 224 bpm is 67 ms: the fastest playing in the set stays apart.
- **Fast** (`fastLine`, per passage): the part's line plays `FAST_LINE` 4 onsets a second and more, or the part
  `FAST_NOTES` 8 notes a second and more (few onsets and thick chords are as busy to the eye: Enter Sandman's cellos, 4
  onsets and 18 notes), each the median over the bars it plays in. One's intro at 3 notes a second is not fast, and is
  written as it was: by pitch across the row, which the owner likes there.
- **A fast part is one projector's** (`fastMask`, `walkChase`): the rig plays the part's line (`line`), the whole
  keyboard on each projector's own fan (`each`; the keyboard spans what is played in the passage, an octave at least),
  two beams a note; a part that cycles a few notes steps along the fan and back with two steps of trail (`trail`).
  One projector plays at a time, and the playing walks the row a neighbour at a time, there and back (`to-and-fro`,
  begun at the left or the right by the seed), a bar on each, two where a bar is under 1.2 s. A note's release is 1.44
  gaps of the line (at half when the next starts), 0.3 to 1 beat.
- **The stabs that stay** (a part that is not fast, played by time): their travel is counted on the line and rounded
  down, so it never outruns the notes (`partRateIn(..., line)`).

Every place a part is played goes through it: a look's keys (`Frag.wear`, `emit.ts`), the `keys` programme
(`Frag.on`), the lead layer (`layers.ts`) and the floor's solo (`rules/kit.ts` `solo.stabs`).

**The switch.** `planShow` / `generateShow` take `line` (default true; `Song.line`), the command line `--no-line`, the
rig page `&line=0`, the player a button beside the seed ("New stabs" / "Old stabs", key O). Without the line the
sheet is main's, byte for byte but for its `generated.line: false` (checked against a checkout of main: the thirteen
eval tracks at three seeds and the owner's ten, 49 of 49).

**Before and after** (`npx tsx scripts/stabs.ts <slugs or map files> [--no-line]`; the lead and the solos, the voice's
keys left out):

| | flashing over ten a second | of those flashes, on another projector | a beam is up |
|---|---|---|---|
| the owner's ten tracks, before | 82% of the time | 34% | 113 ms |
| the owner's ten tracks, with the line | 29% | 8% | 384 ms |
| the eval set, before | 81% | 32% | 133 ms |
| the eval set, with the line | 22% | 6% | 358 ms |

One's solo from bar 213: 33 flashes a second on four projectors a bar, lit 50 ms; with the line 10 a second (its
line's onsets), one projector for two bars, lit 270 ms. Sultans of Swing's intro: 25 flashes a second to 5, ten
projector changes a second to one every two seconds, a beam up 90 ms to 580.

**Not in this step** (proposed with it, the owner's to choose): a solo as a sequence of figures changing every two to
four bars (a call and an answer, a held note opening the fan, every projector in unison at the peak); the fastest runs
as a sweep on the phrase's contour; playing notes only where the part leads (in Sultans of Swing the guitar is played
for about a third of the song). Found on the way and left: a `breath` hold that follows a passage playing a part
leaves the lasers playing it on every projector (the look names no laser: Enter Sandman's bars 59 to 81); in a solo
whose lane is not the song's lead (Sultans of Swing from bar 192, Midnight Runner) the floor plays the solo and the
lead layer plays the rhythm part above it, two lines at once.

120 planner tests, 180 rig tests; 23 mutations, each red on an assertion of its own rule.

## The figures (2026-11-12; on main the same night, on the owner's word: "Merge to main")

The owner, with the line merged: "lets do the leftovers and the rest of the earlier list". The earlier list's other
half of their note ("... and/or had them not going as LONG without changing to a different action") and the two things
found on the way. All of it is `Song.figures`, on top of `Song.line`.

- **A solo is a sequence of figures** (`rules/kit.ts` `solo.figures`, `soloFigures`; it takes `solo.stabs`'s place). A
  solo ran 13 to 25 bars on one figure. Its phrases are four bars; it opens on the floor (one projector, the playing
  walking the row); the phrase whose line climbs highest, past the first, is every projector's, floor and top (the
  peak); the others take turns by the seed, never the same twice running: the top row, the two sides of the floor
  answering each other (half the phrase each), the floor then the top. A row that does not play a phrase is dark for
  it (a `dip` to nothing). A solo is a line on one projector whatever its speed (`fastLine(..., always)`). One's solo
  from bar 213: four figures in fifteen bars; from bar 166, six in twenty-five. A snare run inside a solo keeps its
  machine gun, and the line is put back when it ends.
- **One part in a solo.** Where the solo is in another lane than the song's lead (Sk8er Boi's break, Sultans of Swing
  from bar 192, Midnight Runner) the floor played the solo while the lead layer played the rhythm part on the top:
  both rows now play the solo's line and `layer.keys` stands down under it (`Placement.solo`).
- **A held note opens the fan** (the rig's `swell`): a note of the line held past a beat opens the projector's fan
  from its key, whole at two beats, while it sounds. A chord's long note under a moving line is not held: the line's
  next note ends it.
- **The fastest runs glide** (the rig's `glide`): from `GLIDE_LINE` 9 onsets a second the part is one beam travelling
  along the fan toward each note's key (two gaps of the line to get about two thirds of the way), whichever way it
  would otherwise be played; a trill is a shimmer in place where the stepping beam marched along the fan whatever the
  notes did. One's two fastest solos glide, and Sultans of Swing's last (10 onsets a second); its earlier ones, at 5,
  keep their notes.
- **A lead's lasers follow the kick where it only repeats** (`Frag.leadTurns`, the busy classes). The reading already
  says where the lead leads (`reading/lead.ts`: exposed, or new material; "where it only repeats under the voice, or
  the same figure runs on under the kit past a phrase, the show follows the voice or the kick instead"), and the lead
  layer did so on its own mount; a look's own keys played the part through the whole passage. Now they step on the
  kick in those bars and take the part back when it leads. And a solo's layer is given only where a solo is read or
  the lead leads for half the passage. The quiet classes are left: Someone Like You's piano under the voice is the
  show it was judged with.
- **A hold takes the part's lasers down with it** (`hold.lasers`, `holdLayers`). The `breath` look names the rows of
  heads it dims and no laser, so lasers that were playing a part played on through the hold on every projector (Enter
  Sandman's bars 59 to 81: 25 flashes a second on five projectors). Through a hold of four bars and more that the lead
  leads in, the lead's own layer plays its line on the deck, which is left up (`hold.lasers.keep` with `layer.keys`,
  where the passage has room for a layer): there, 5.5 a second on one projector.

**What the measuring found about the last of the list** ("play notes only where the part leads"; proposed with "in
Sultans of Swing the guitar is drawn for about a third of the song, verses included, which makes it wallpaper"). That
was overstated: of the 79 bars Sultans of Swing's guitar is drawn in, 54 are where the reading says it leads (the
fills between the sung lines) and 15 are solos; 10 were neither, and 2 are now. Over the owner's ten tracks the bars a
part is drawn in outside a solo and outside where the lead leads go from 154 to 116 of 1556, over the eval set from
239 to 202 of 1976; most of what is left is in the quiet songs, by design, and in passages whose treatment features
the part outright (a bridge's keys, the outro's).

**The switch has three places**: the figures (the default), the line alone (`figures: false`, `--no-figures`,
`&figures=0`: the show as merged on 2026-11-12), and neither (`--no-line`, `&line=0`). The player's button beside the
seed goes round them (O). Each is byte for byte its reference but for the `generated` stamp: without the figures the
sheets of main at b823659, without the line those of main before it (49 of 49 each: the thirteen eval tracks at three
seeds and the owner's ten).

**Measured** (`rig/scripts/stabs.ts`, the lead and the solos on the owner's ten tracks): the time a laser playing a part
flashes over ten times a second, 82% before the line, 29% with it, 17% with the figures; of those flashes on another
projector of the row, 34%, 8%, 6%; a beam up 113, 384, 382 ms. On the eval set the first figure is 81%, 22%, 25%: a
solo's peak on every projector is many beams at once.

Where each occurs over the 23 analysed tracks: 16 solo passages in 45 figures (One 18, Midnight Runner 15, Sultans of
Swing 6, Blackstar 4, Sk8er Boi 2); 13 holds, 4 of them with the lead's line through (all Enter Sandman's); 39 turns to
the kick; a glide in 12 passages (Livin' For You 8, One 2, Sultans of Swing 1, When Doves Cry 1).

**Left**: after a drum run outside a solo, a look's keys are left with every beam lit until its next change (the run
puts the fans back "whole", `drum.run`: as before); the keys programme in the treatments that feature a part is not
turned to the kick; the peak of a solo is chosen by pitch alone.

129 planner tests, 182 rig tests; 27 mutations, each red on an assertion of its own rule.

## The dials as cues (2026-11-15)

The broad audit's item 4 (`docs/AUDIT-2026-11-11-BROAD.md`, Q2): the rig page has eight sliders, and a generated
show moved one of them, the haze, by its look's name; the haze's structure, the bloom, the exposure and the lasers'
power were one number for the whole song. The owner picked it on 2026-11-12 ("Go with your pick") and again on
2026-11-15, setting the order of what follows: "we do 1, 3, 4, 5" (the dials, a slow tour, energy by passage, aims
and designs for the beams), the seed-drawn show style put off ("we do at least have the seed built into the details").

`rules/dials.ts` writes them by passage, as flat cues after the show's own (a flat `haze` cue on a section's
downbeat wins over its look's; `grade` is the rig's cue for the rest, `rig/README.md`):

| dial | follows | from, at the song's quietest | to, at its loudest |
|---|---|---|---|
| haze density | the passage's level | the look's own | the look's x 1.4, held to 0.055 (the hand-written sheets' top) |
| haze structure | the passage's drive | 0.40 (every sheet's is 0.60) | 0.85 |
| haze wind | the passage's drive | the look's x 0.4 | x 1.8 |
| lasers' power | a solo, and the phrase of a big design | the sheet's | x 1.25 for the solo or the phrase |
| bloom | the passage's level | 0.66 | 0.50 (every sheet's) |
| exposure | the passage's level; the climax | 1.00 | 1.05; 1.07 at the climax |

**They only add.** The owner's standing note on dynamics (2026-11-11): "i generally don't think that there are many
areas where there is too MUCH going on, so we don't want to skew towards making things calmer overall". So the
quietest passage has the haze, the lasers and the exposure it had and the loudest the bloom it had; what the audit
proposed the other way (thin air for a quiet passage, the lasers down under the heads, a crisper bloom on a drop) is
not written, and a test holds it for every class, level and drive.

**The level, believed by the song's swing.** A passage's level moves its dials whole where the song's loudness
swings six LU and more, and half as far from the middle where it barely moves (`size.ts` `levelTrust`: In Da Club
swings 2.4 LU and says little by its level). The drive is the motion scheme's (`motion.ts` `driveOf`); the quiet
classes have none there and are given a small one by their level, so a ballad's air is still (0.40 to 0.55) and a
slow song's a little less so.

**The lasers, for moments.** The first cut lifted them wherever a layer puts a part on the lasers (`layer.keys`,
the voice's glide): in the quiet songs one of those is on in nearly every passage, and the lasers were up for 94 to
100% of the song, which is a louder setting and not a dial. Now a solo (the figures' or the stabs') and the four
bars of a big design, read from the section's label (`design orbit @85`), and back to the sheet's after it: 0 to
38% of a song (One's four solos the most), none in the still and slow songs.

**The exposure, slowly.** It moves the whole picture, the wall and the stage with the beams (`docs/TASTE.md`: no
flash veils), so it is a ramp over the passage's first sixteen beats, written only where the passage has eight
beats or more to ramp in (a one-bar hole keeps what it had); the rig refuses one under four beats.

**Measured** (`rig/scripts/dials.ts`, the twelve eval tracks at their own seeds, the middle of every bar): the haze
against the reading's level bar by bar goes from 0.32 to 0.64 on average (the hand-written Sandstorm, whose haze
was written to follow the song, 0.87); the haze runs 0.030 to 0.055 where it ran 0.030 to 0.052; the structure 0.40
to 0.85 where it stood at 0.60; the bloom 0.50 to 0.66; the exposure 1.00 to 1.07.

**The switch**, for comparing on the same song and seed: `generateShow(map, { dials: false })`, `--no-dials`,
`&dials=0` on the rig page (the player's button beside the seed was the dials' until the owner had judged them; it
is the vocal designs' now). Without them the show is what
it was, cue for cue (a test over every analysed track: the two differ by the dials' cues and the stamp
`generated.dials: false`, nothing else).

**Not judged.** Every number in the table is a first value for the owner's eye; none of it has been watched. The
dials do not change what is drawn (no new pass, no new light), so the GPU cost was not benched again.

5 planner tests (`dials.test.ts`), one rig test (the `grade` cue); 27 mutations, each red on the test meant for it.

**The owner's verdict, 2026-11-15, after comparing with the switch: "the dials look good."** The values stand.

## Vocal designs (2026-11-15: three designs, and the rule that places them)

The slow tour (the broad audit's item 5) starts from the owner's own idea, 2026-11-15: "on slow songs with heavy
vocals, we should sometimes have a robust design in the lasers or something, that follows along with the vocals more
than the wave or stabs now". What the lasers did with a voice: its melody a beam a note on one spare mount at a
fifth of the level (the stabs: `layer.voice`), while the look's own lasers ripple to nothing in particular (the
wave). The heads glide with the voice's pitch (`rules/voice.ts`, the owner's ask of 2026-11-10); nothing large in the
lasers was shaped by it.

`library/vocals.ts` has three designs, each made by several mounts at once and written from the voice's own line
over a span of bars, in the rig's existing vocabulary (no rig change). There were four: the owner watched them on a
tour and said, on 2026-11-15, **"Keep all four"**, and having watched them in generated shows cut the fourth, the
tide ("The tide, built and cut", below).

| design | mounts | what it does | from |
|---|---|---|---|
| `ribbon` | the stage top, the house trusses, FOH | the voice as a broad band of beams on every roof fan at once: its pitch places the band along each fan, the band glides from note to note, a held note opens the fan from it | the `keys` mask with `each`, `line`, `sustain`, `glide`, `swell` |
| `bloom` | the centre row, the pillars, the stage top | each sung phrase one gesture: one pair of beams at its first note, a pair more with each note to the whole fan at its highest, folding back to one pair at its last | a `set` mask stepping on the voice's notes, a list of selections a phrase |
| `halo` | the centre row, the stage top | a ring of beams turning a sixteenth of a turn a bar that swells with every sung note, 8 to 18 degrees wide by how loud the song is in the phrase | a ring, a pulse that follows the voice's lane |

**What the voice's line is and is not.** A design reads the voice as its line (the notes that start within 40 ms
are one, the highest of them: `lineOf`, the rig's own reading of a lane's hits, which a mask that follows the lane
steps on). The transcribed line seldom rests: of 280 rests in eighty bars of Someone Like You, 271 are under a quarter
beat and nine are half a beat or more, so "the notes between two breaths" is most of a song. A phrase therefore ends
at a rest of half a beat or at four bars of the span, whichever comes first. The notes carry no loudness (every
velocity in the maps is 1.0), so the halo's size goes by the song's level over the phrase's bars and its swell is the
same for every note; a voice sung harder is not something a design can see today. And the lane is not always one
voice: Losing My Religion's and Once Upon a Time's choruses are transcribed as chords of four to six notes, and the
last chorus of Once Upon a Time holds two notes for ten beats an octave and a half above the voice's range.

**Set up without a jump.** The look a passage wears aims its mounts on the downbeat; a second move on the same beat
would be a jump (84 slew warnings in the first cut). A design's mask and level come in on the downbeat and its pose
(the spread, the ring, the turn) is travelled to over the first two beats. The halo makes no move in the span's
last bar, so what follows has the time to take the mounts to its own pose (its ring ran into the next passage's look
in Once Upon a Time before it had that rule: six slew warnings).

**The tide, built and cut.** The fourth design tilted the whole ceiling of fans with the melody (up for its high
notes, down over the heads for its low ones) and opened the fans on a phrase's held note. The owner kept it with the
others on the tour, then watched it in generated shows through three cuts of its motion:

1. as first built (one speed toward the next two beats' pitch, a dead stop on arrival): "tide has kind of that just
   back and forth movement that is a little jerky because of how it stops moving on held notes";
2. smoothed, heading for the line of the coming three seconds (commit c1ef324): "it's smooth, but now you can't
   really tell that it's following the vocals";
3. going to each note as it is sung, with the smooth travel kept (commit a52be34: with 12 of the 13 clear steps of
   the melody in the tour's sixteen bars and against none, no dead stop): "that's better... but i'm thinking that
   maybe i just don't like tide as one of the designs for vocals. the others were better, so maybe we can just cut
   tide out and redo the rules for vocals without it?"

It is out of the library, the tour and the judge; a52be34 holds its last form (`TIDE_MOTION`, `contour`, and the
judge's measures of how a moving design travels and whether it goes with the notes). What it leaves for the next
design that moves: the owner wants no dead stop and no jolt and the link to the notes plain to see, both at once; a
correlation of height with pitch did not show when the second was lost, and counting the melody's clear steps the
motion goes with did.

**The bloom counts as the rig counts.** Its mask steps on the lane's hits from 20 ms before its cue. A hit there that
is not the phrase's (a note begun a moment before the bar line) took a step and left the fan one picture ahead for the
whole phrase (5 of 34 notes in a chorus of Once Upon a Time); the first picture is now given once more for each such
hit, and a note the cue comes too late for (the map's beats do not sit evenly in a bar; a cue's time is taken from
them, `cueTime`) gives its picture up (`countedSteps`).

### The rule (`rules/vocals.ts`)

As it was put to the owner with the tour: "one design per song's biggest vocal passages, with the stabs and the wave
staying elsewhere".

- Only in a **still or a slow song** that has a voice, and only on a passage of those classes.
- The song's big vocal passages are its **choruses**: each one of six bars and more where the voice sings in half its
  bars and more and has two notes a bar and more to follow wears a design in its lasers, for its whole length.
- A song with no such chorus: the loudest in three of its sung verses and bridges instead (one at the least), no two
  of them back to back.
- **Which design:** the three in an order drawn from the seed, the next one for each passage in the song's order. A
  song shows a different design each time until it has shown all three (a fourth chorus wears the first again), never
  the same one twice running; another seed shows them in another order.
- Everywhere else the voice is drawn as it was.

| song (its own seed) | class | the passages that wear a design |
|---|---|---|
| Someone Like You | still | its three choruses: bars 41-58 the bloom, 88-103 the ribbon, 130-145 the halo |
| Losing My Religion | slow | its two: 81-87 the bloom, 113-120 the ribbon |
| Once Upon a Time | slow | its four: 32-39 the halo, 40-46 the bloom, 64-78 the ribbon, 88-95 the halo again |
| the ten other analysed tracks | mid to frantic | none: the show is the same to the last cue |

**A design takes the passage's lasers and nothing else** (`library/vocals.ts` `wearDesign`, called by `writeShow`
for a placement that names one, `Placement.vocal`). The passage keeps its treatment and its layers and is written as
it would be without the design; then the design's mounts become the design's on every projector, every other laser
goes dark, and whatever the passage or a layer wrote for a laser is taken out (the look's own part walking its row,
the lead's keys, the voice's stabs, a laser routine; a dip stays: it takes down whatever is lit and gives it back).
The heads, the singer's light, the level moments and the wall are the passage's own: each look's use is held to what
it was to the wall (`LookUse.wallAs`), so the wall wears the picture it would have had. A hold after a design (a
breath, a glimmer) names the rows it dims and leaves the rest as they were, which would be the design's fans standing
lit through it: it takes down those of the design's mounts it does not name itself. The camera frames the passage by
what carries it, as it does every section: a design on the roof is seen from the wide shot. The dials lift nothing
for a design (the lasers' power is the sheet's: what the owner judged).

**The tour was not what the designs were.** On the tour the owner watched, each design wore the quiet chorus look
with the look's own lasers overridden, and the look's own part (a walk along the stage's row, one projector of five
at a time, a step a bar) was left running under all four: the stage's row showed each design on one projector. The
beam counts given with the tour (40, 156, 91 and 120 for the ribbon, the tide, the bloom and the halo) counted that
row whole; what was on screen was 28, 108, 62 and 72.
A design owns its mounts since, on the tour and in a generated show alike, so it is fuller on the stage's row than
what was watched and the counts are now what the projectors show (`rig/scripts/vocals.ts` counts each projector).

**The tour** (`rig/cues/library-vocals-house.json`, `?scene=house&sheet=library-vocals-house&track=someone-like-you`,
"Library: vocal designs" in the picker; add `&audio=1` to hear it): sixteen bars each from the song's first chorus
(bar 41, 1:13 in; 1:52 in all): the voice as it is drawn without a design, then the ribbon, the bloom and the halo
on the same quiet chorus look. Not a show: no `show_version`.

**Measured** (`rig/scripts/vocals.ts`: the rig's own evaluation ten times a second, beside the voice's line;
`--song <slug>` measures a generated show's designs and the same bars without them):

| | laser beams shown, on average (at most) | follows the voice |
|---|---|---|
| the tour: no design | 4 (7), the voice's mount at 0.14 | one beam a note, the look's part on one projector |
| the tour: ribbon | 40 (130) | where the band sits along the fan against the pitch sung, while it is a band: r 0.59 over 191 looks; a fan lights 3.7 beams in a short note and 7.6 once a note is held |
| the tour: bloom | 75 (144) | a fan of 12 lights the beams its phrase's plan gives it at 61 of 61 sung notes, from 2 to 12 |
| the tour: halo | 120 (124) | the ring at 0.56 just after a sung note and 0.20 two beats and more after one; 8 to 18 degrees, by how loud the song is in each phrase |
| Someone Like You, generated | bloom 78, ribbon 56, halo 120, against 3 in the same bars without | the bloom 63 of 63 notes as planned; the ribbon r 0.90 |
| Losing My Religion, generated | bloom 52, ribbon 30, against 17 without | the bloom 16 of 16; the ribbon r 0.86 |
| Once Upon a Time, generated | halo 120, bloom 51, ribbon 27, halo 120, against 4, 33, 30 and 37 without | the bloom 34 of 34; the ribbon r 0.81 |

In every one the design's mounts are whole (every projector given the design) and no other laser is lit; the shows
bind and play with no warning, at their own seeds and at 7 and 1234. The ribbon is the thinnest: in a chorus whose
look lit a ceiling of fans it shows about as many beams as the look did, shaped by the voice.

**The switch**, for comparing on the same song and seed: `generateShow(map, { vocals: false })`, `--no-vocals`,
`&vocals=0` on the rig page, and the button beside the seed in the player ("Vocal designs: on / off", or **O**; it
took the dials' button's place once the owner had judged the dials). Without them every analysed track's show is its
show of before, byte for byte but for the stamp `generated.vocals: false` (checked against the planner as committed,
at two seeds). With them a quiet song's show differs inside the designs' passages by its lasers and the camera's
framing, and outside them by nothing but a mount named dark in a look that never named it (the emitter names a mount
once a look of the show lights it) and the hold after a design; a test holds the two to that. The older switches'
references (`line: false`, `figures: false`: the shows of 2026-11-12) are asked for without the vocal designs, which
came after and are written in the line's vocabulary.

**Judged.** The owner, 2026-11-15, having watched the rule in generated shows: "these all look pretty good, but tide
has kind of that just back and forth movement that is a little jerky because of how it stops moving on held notes.
otherwise, i think we're doing pretty good with these". After two more cuts of the tide's motion they cut the tide
("the others were better"; "The tide, built and cut", above). The ribbon, the bloom, the halo and the rule stand as
they watched them; which of the three a chorus wears has changed with the order drawn from three, and that has not
been watched. The still class's lasers had never moved before the halo (`MOVERS.still.lasers` is 0).

16 planner tests of the designs and of how one takes a passage's lasers (`library/vocals.test.ts`), 10 of the rule (`rules/vocals.test.ts`), and two rig tests (the tour; the three quiet songs' generated shows as the rig plays them at three seeds: every design's mounts whole, no other laser lit, each following the voice). 73 mutations (18 of the designs, 55 of the rule and of taking the lasers), each red on the test meant for it, run again after the tide was cut, the rig's with the tour written again from the changed planner so that what goes red is the measurement.

## Energy: the song's class before its passages (2026-11-15)

The fourth of the owner's order was "energy by passage" (the broad audit's item 7: a passage may step a class up or
down by its own score). Measured before building, with the reading's own class formula on each passage's bars
(its loudness set against the song's): over the owner's library of 34 songs then, a slow song has 8 % of its
running time scoring above its class, a mid song 4 %, a fast song none; 23 % of a mid or a fast song scores below
(its breakdowns, which the class already has treatments for, and the owner's note of 2026-11-11 is that the shows
should not get calmer). The larger gap was one level up: 15 of the 34 were slow and 2 still, arena rock among them,
and a slow song spends nothing and sizes nothing. Livin' on a Prayer's passages score 0.23 to 0.37 where mid starts
at 0.48: its loudest chorus is slow, so no step by passage would have reached it.

Asked whether three of them felt too tame, the owner: "dancing queen is fine, but hells bells and living on a prayer
look too tame since they are rock songs". So the class first.

**A rock song is mid at least** (`reading/energy.ts` `isRock`, beside the groove rule). The score sets a master's
loudness (-16 LUFS nothing, -6 everything) and the kit's hits a second against a pop-punk kit's, so a mid-tempo
rock song on an older, quieter master reads slow. The rule: the score says slow, the kit plays through nine tenths
of the song, its loudness swings under 6 LU (a ballad that builds from nothing is not this), and the tagger hears
rock (alternative rock, heavy metal or thrash metal at 0.4) with force in it (its "aggressive, heavy" and
"energetic, intense" tags together at 0.15).

| the owner's slow songs | kit | swing | rock tag | force | |
|---|---|---|---|---|---|
| Hells Bells | 95 % | 5.0 LU | 0.49 | 0.30 | mid ("too tame") |
| Livin' on a Prayer | 100 % | 4.4 | 0.43 | 0.18 | mid ("too tame") |
| Like a Stone | 95 % | 4.8 | 0.52 | 0.24 | mid (not asked of the owner) |
| Dancing Queen | 100 % | 4.6 | under 0.25 | under 0 | slow ("fine") |
| Yellow | 92 % | 4.8 | 0.46 | 0.02 | slow |
| Losing My Religion | 100 % | 4.3 | 0.34 | -0.01 | slow (the class's target song) |
| Dream On | 54 % | 9.1 | 0.49 | 0.10 | slow |

It lifts those three and no other song of the 49 planned (the eval set's thirteen and the library), and as a mid
song each may spend (strobes, beam strobes, a blinder, sweeps), its looks take their size from the music's level,
its climax is lifted, and its choruses wear no vocal design (those are the quiet songs'). The thresholds sit close
to the two songs the owner named (Livin' on a Prayer's force 0.18 over 0.15, its rock tag 0.43 over 0.40): they are
a tagger's scores, set from three verdicts, and the first thing to move with the next verdict.

**The owner's verdict, 2026-11-15**, asked whether Hells Bells and Livin' on a Prayer feel right as mid shows: "Yes,
that's right". Like a Stone, the third song the rule lifts, was not asked of them.

**The switch**, for comparing on the same song and seed: `generateShow(map, { rock: false })`, `--no-rock`,
`&rock=0` on the rig page, and the button beside the seed in the player ("Rock songs: mid / as scored", or **O**;
it was the vocal designs' until they were judged). Without it the three songs are slow again and no other song
differs.

**A build holds its breath only where the music does** (`rules/sequence.ts` `belongs`). The owner on Livin' on a
Prayer's opening, 2026-11-15: after the beatless intro "a single bar of stabs ... and then it goes into a breath, so
the note stabs start and then stop, but the music doesn't change, so it's abrupt and looks poorly crafted". The
reading calls the three bars where the kit comes in a build, and a short build in the quiet classes was dressed as
the breath before a chorus (`moment.breath`, with the lasers taken down by `hold.lasers`), whatever came after it and
however the music moved. A build wears the breath now only where it is four bars at the most and quieter than the
passage before it; otherwise it takes a pre-chorus, a riser or a verse's frame, and the part that has begun plays
on. Of the 49 songs planned, 11 change by it, the eval set's Losing My Religion among them (its three bars out of the
breakdown, the band coming back in, were a breath). Hells Bells' opening eleven bars and thirty bars of Like a Stone
had been breaths.

**Passages stepping a class** is not built in general: the measurement says a step up would reach little (as slow
songs, Hells Bells 35 % of its time, In This World 25 %; Hurricane 20 %), and the rock songs it would have reached
most are mid now. It is built for one case the owner found: a still song where the band comes in ("Energy by
passage: where the band comes in to a still song", below); and then, on the owner's word, for a slow song's passages
that score above slow, one class up (below, "Slow songs step too").

Tests: the rock rule on the owner's songs' own measurements and on a map given a rock song's tags (`reading/reading.test.ts`), the plan of a lifted song and the switch (`rules/vocals.test.ts`), the breath rule over every analysed track and by itself (`rules/rules.test.ts`), the title card's names and rows (`rig/src/wall-third.test.ts`) and the names a file gives (`rig/server/server.test.ts`); planner 164, rig 210, both type-check; 27 mutations, each red on the test meant for it. Not under test: the two places the browser itself draws (the wall's title cleaned as it is loaded, the canvas using the layout).

## The beams: aims and designs (2026-11-15: six designs kept, and the rule that places them; on main the same day: "Merge to main")

The fifth of the owner's order: "aims and designs for the beams" (the house's sixteen narrow shafts: eight on the
portal truss over the stage, the library's `shafts`; eight on house trusses a and c over the crowd, its
`house-shafts`). Measured before anything was proposed, over the generated shows of the twelve eval tracks
(`rig/scripts/shafts.ts`, and where each row points while it is lit):

| | lit | where it points while lit | how it moves |
|---|---|---|---|
| the stage row | 25 to 77 % of a song | the sky 84 %, across the room 10 % | the spots' shapes (waves, circles, can-cans: about 250 over the twelve songs); never re-aimed inside a passage |
| the house row | 0 to 33 %; dark in the three quiet songs and in Get Lucky and In Da Club | across the room 59 %, at the stage 38 % | the same |

Always parallel (no look fans them), almost always white, no design and no sequence of their own (the lasers have
six designs, cycles and hand-overs). In the six hand-written shows the beams stood still, so the waving is the
library's and was never judged on its own. The owner, shown that and a proposal of new aims and six designs as a
tour: "Yes, build the tour".

**The aims** (the scene's, `rig/scenes/house.json`; the fingerprint below says no existing show moved for them):

| row | had | has now |
|---|---|---|
| the stage row (`portal-beam`) | sky, across the room | **over the crowd**: its own family, a parallel rake out over the heads landing in the crowd in front of the wide camera (the scene's point at the back wall would gather the eight within 2 m of that lens); **straight down**: its own `floor`, columns along the stage's front; **a point in the air** (`focus`) |
| the house row (`house-beam`) | across the room, at the stage | **straight down**: its own `floor`, columns standing in the crowd; **a point in the air** (`focus`) |

and a row **leaning in a turn of its own** (a look's `pan` beside its `tilt`, new: `types.ts` `RoleLook.pan`): the
crown and the searchlights. A row pointing at the sky is near its pan axis and barely answers a pan, which is why no
look ever laid a fan on one: the crown is laid in tilt (`tiltFan`, the rig's `tilt_fan`), each shaft leaning further
than the one inside it. The point both rows gather on is the beams' own, `focus:air-knot` (0, 10.4, 12): level with
the portal truss and in front of every one of the sixteen heads.

**The poses** (`library/beams.ts` `BEAM_POSES`), what "a new pose at a phrase's turn" draws from: `sky` (where the
shows have them), `rake`, `comb` (the rake criss-crossed), `columns`, `point`, `twin` (the point split in two),
`across` (the stage row lifted into a vault), `crown`.

**The designs** (`BEAM_DESIGNS`): a phrase-long picture of both rows, each row's set-up worn by the passage's look
(so the rows arrive with it) and its steps library programmes placed through `Frag.on`, which keeps one move at a
time on a row and every move arriving on its beat.

| design | classes | what it is |
|---|---|---|
| `pillars` | slow to frantic | all sixteen straight down, still: the stage's columns pounding with the kick, the crowd's flashing on the snare |
| `tent` | mid to frantic | all sixteen on the one point, their lines crossing there; at the phrase's middle the point splits into a knot on each side; two bars from its end they fly apart, the stage row up into the crown and the house row down into columns |
| `weave` | mid to frantic | the stage row raked over the crowd as a comb, the house row raked back at the stage through it; every two bars each stage shaft swings through its neighbour (the comb's other phase, and back); the house row opens at the middle |
| `crown` | slow to frantic | the stage row straight up, opening in one slow move through the phrase, the outer shaft 35 degrees out and each one inside it less; alone |
| `steps` | mid to frantic | one shaft of each row at a time: the stage row, raked over the crowd, steps across the stage on every kick and turns round every two bars; the crowd's columns step the other way on the snare |
| `searchlights` | still, slow | the stage row straight up, neighbouring shafts leaning slowly opposite ways so they cross and uncross about every ten seconds whatever the tempo; the house row dim on the stage: the quiet songs', where the house row was never lit |

Two programmes came with them: `shaft-step` (a chase that follows a lane: one head a hit; the rig's chase took a
grid rate only, `follow` is new there, `rig/README.md`) and `searchlight` (the slow opposite lean).

**The beam tour** (`rig/cues/library-beams-house.json`,
`?scene=house&sheet=library-beams-house&track=amaranth&audio=1`, "Library: beam aims and designs" in the rig;
`showcase.ts` `beamTourSheet`): from Amaranth's first chorus, eight bars of the beams as the shows have them (the
drop look's own entries, waved by the spots' shapes), a walk through the eight poses two bars each, then each design
for eight bars. Everything else is taken down so the shafts are the picture (the room's darkest driven look, its
lasers and legs dark, its own columns of light and its wash dim), from the wide shot throughout (the house trusses
are out of every other frame). Not a show, and nothing of it is in a generated show.

**What the first look in the rig changed** (my own, in a muted tab, before the owner's):

- *The lens.* Gathered on the scene's `air-front` point (9 m up) the stage row's shafts ran on down to the wide
  camera's height, and one swung within 0.59 m of its lens on the way from one knot to two; brought down out of the
  knot into columns, another passed at 1.27 m. The haze starts 2 m from the lens, so a nearer shaft looks cut off
  (Children's lesson). Hence the knot's own point, level with the truss, and the tent's stage row leaving it upward.
  The judge measures the nearest a lit shaft passes the lens over the whole tour: 2.81 m now, and the test holds it
  to 2.5.
- *A shaft seen from the side is faint.* The rake, the comb and the knot read strongly; the columns, the crown and
  the searchlights (and the sky pose the shows use) were hairlines beside them: a shaft pointing across the camera's
  view scatters little toward it. So every row of a design or a pose is opened to the class's widest beam (4 degrees,
  `BEAM_ZOOM`), the side-on figures are at full level, the crown and the searchlights lean a little toward the house
  (`pan` -60, not flat along the truss), the steps walk the raked row (a single column at the stage's front could
  hardly be seen), and the tour's own columns of light are taken down. They are still the dimmer figures: that is
  for the owner's eye.
- *A look's aims leave two beats before its downbeat*, so a design's last two beats belong to whatever comes next;
  the judge reads each section clear of them.

**No existing show moved.** Every committed sheet of the house (19, the six target shows among them), the generated
shows of the thirteen eval tracks at three seeds each (39) and of the owner's library at each song's own seed (38)
were fingerprinted before and after (every pair's pan, tilt, zoom, level and sides four times a second, per
cluster): all 96 identical, warning for warning.

**The owner's verdict on the tour, 2026-11-15:** "lets keep all six, they look good".

**"Could the dimness be caused by less haze at the peripheries?"** (the owner, the same day, of the fainter figures).
Measured, and no. The haze is one density through the whole room (`rig/src/volumetrics.ts`: the look's `sigma`,
nothing by height or toward the walls), with a drifting structure of clumps and thin patches laid over it that keeps
the mean. The same six frames of the tour rendered three ways, the light in each figure's part of the picture summed:

| | as built | the haze made even (structure off) | scattering the same every way (phase g 0, not 0.3) |
|---|---|---|---|
| the rake | 1 | 1.24 | 0.33 |
| the knot | 1 | 2.09 (it sat in a thin patch) | 0.47 |
| the columns (pose) | 1 | 0.87 | 1.12 |
| the pillars | 1 | 1.01 | 1.21 |
| the crown (pose) | 1 | 1.04 | 1.68 |
| the crown (design, open) | 1 | 0.80 | 1.73 |

Evening the haze moves a figure a fifth either way and does not favour the faint ones. What makes them faint is the
direction they point: the haze throws about three times the light on along a shaft that it throws sideways (the
look's `phase_g` 0.3, as haze does), so a shaft raked toward the camera is lifted and one pointing up and away is
cut; with that taken out the crown is 1.7 times brighter and the rake a third as bright. The rest is perspective: a
raked shaft comes close and fills the frame, and a cone's light thins along its length (1/d squared, as it widens).
Nothing was changed for it: the owner had said of the six, as they are, "they look good".

**The rule that places a design** (`rules/beams.ts` asks, `library/beams.ts` `wearBeams` and the library's
`writeShow` wear):

- A busy song (mid, fast, frantic): each of its choruses, drops and instrumentals of eight bars and more may wear a
  design on its first phrase; not a solo's passage (there the lasers play the solo). Its designs are the five (the
  steps only where the song has a kick), in an order drawn from the seed.
- A quiet song (still, slow): a verse after the song's first, a bridge or an instrumental, two a song at the most,
  never a passage that wears a vocal design. Its designs: the searchlights first (the quiet songs' own), then the
  crown and, in a slow song, the pillars; at 0.55 (still) and 0.7 (slow) of their levels.
- Which design is settled as the show is written: the next of the song's order not yet worn, where the passage has
  room. Room: its first section runs eight bars; they hold no laser design's phrase (one figure at a time) and no
  bar of the crowd camera's one shot (a raked shaft passes 2.4 m over a lens down in the crowd, and the wide shot
  cannot be had).
- A design takes the two rows for those eight bars and nothing else. The passage's look lends them (`LookUse.lent`:
  the emitter keeps the look's own entries beside the loan, so a restore and a relight give back the look's, not the
  design's); what the passage or a layer wrote for the rows in the phrase is taken out, and a pulse or an accent
  that ran the section through comes back with the rows.
- **The rows are dark before they move, both ways.** Out half a beat before the look's aims leave for the
  passage's downbeat (one, two or four beats, as the look travels), unlit to the set-up, in with the look; nothing
  the passage before wrote may light them on the way. Out the same way before the phrase ends: then home to the
  look's own aim and the class's own beam (3 degrees) and lit again as the look has them where the section runs on
  (a row the look brings in later comes in when it says), or left unlit for the next look where the section was the
  phrase (eight to eleven bars), out before that look's own travel begins.
- Seen from the wide shot (where the passage's own shot is a wide one pushed in or pulling back, that stands).

**Why the dark.** A row that is lit while it travels can pass the lens though neither of its poses comes near it.
Measured as the rule was built, with lit hand-overs: the house row from straight down home to across the room 1.42 m
from the wide camera at a fifth lit (the fade ended as the travel began); a design left lit for the next look 1.68 m;
a look whose aims leave four beats before its downbeat 2.08 m; the kit's entry, written by the passage before,
flashing the rows on their way in. With the rows dark before every travel, over the twelve eval tracks' shows no lit
shaft comes within 3.8 m of the lens in or around a design, and the rig's test holds every one to 2.5 m.

**What the generated shows wear** (each track's own seed): Amaranth weave, pillars, steps; Becoming Insane steps,
pillars, tent; Blackstar weave; Children pillars, weave, steps, tent; Get Lucky steps, pillars, tent, weave, crown;
In Da Club weave, tent, steps; Losing My Religion searchlights, crown; Once Upon a Time searchlights, crown; One
pillars, weave; Sandstorm weave; Sk8er Boi pillars, crown; Someone Like You searchlights. `npx tsx
scripts/beams.ts --song [slug]` (in `rig/`) measures each.

**The switch**, for comparing on the same song and seed: `generateShow(map, { beams: false })`, `--no-beams`,
`&beams=0` on the rig page, and the button beside the seed in the player ("Beam designs: on / off", or **O**; it was
the rock rule's until the owner had judged that). Without the designs every show is what it was: the committed
sheets, the generated shows of the thirteen eval tracks at three seeds and of the owner's library (96 in all)
fingerprint identical to the shows before any of this.

**The owner's verdict on the designs in generated shows, 2026-11-15:** "they look pretty good so far!".

**Not built: the poses between designs.** Outside a design the two rows are where their looks have them (the stage
row at the sky, waved by the spots' shapes), as they were. A new pose at a phrase's turn (the rake swept out and
back, say) would have the same lens to mind under every camera, not only the wide one: worked out from the room's
geometry (not measured in the rig), the comb passes about 1.7 m from the low camera, and a row swung lit from across
the room into the rake about 1.8 m.

Tests of the rule: nine planner tests (`rules/beams.test.ts`: the order, the passages, the room, a design on the first eight bars of a longer section and one that has its section whole, the rows out before a travel, the emitter giving a lent row back, the generated shows, and that a design changes the two rows and the shot and nothing else) and one rig test (`generated.test.ts`: every analysed track at three seeds, each design unlit on its way in, its shafts lit a bar in, no lit shaft within 2.5 m of the lens in or around it, the wide shot, the class's own beam after); planner 180, rig 213, both type-check; 54 mutations in a scratch copy, each red on an assertion of the test meant for it (six of them only after the tests were tightened; a seventh asked of the room, a row the look holds back through a design, could not be shown there and is the planner's test alone). Seen in the rig by me only: Amaranth's generated show loads with no warning, stills of the pillars and the weave in its choruses and the steps in its drop. The owner has not watched a generated show with the designs.

Of the tour: seven planner tests of the aims, the poses, the designs as written and the tour (`library/beams.test.ts`) and two rig tests (a chase that follows a lane, `cues.test.ts`; the tour drawn in the room, `library.test.ts` with `scripts/beams.ts`); planner 171, rig 212, both type-check; 41 mutations in a scratch copy, each red on an assertion that names what broke. Seen in the rig by me only (a muted tab, stills at each figure): the tour loads with no warning and every figure stands where the judge says. The owner has not watched it.

## Licks: a statement piece (2026-11-15; the second cut: "Reads well now"; on main the same day: "Merge to main")

The owner on Orianthi's According to You, 2026-11-15: "there are some very short and punchy guitar licks, like at
bar 33 and 49, and i'm wondering if there's anything we can adjust in the rules to catch those kinds of things to
have a quick version of a guitar solo"; and of how one should play: "even more aggressively/loudly (more
lasers/energy/etc.) than in a solo, if it's three bars or less. it can be a statement piece".

**Why they were missed.** The solo detector hears both (bar 34 at 0.78 of its evidence, bars 49 and 50 at 0.58 and
0.80, where a solo needs 0.4) and drops them: a solo runs four bars, and its evidence is smoothed over three. The
show meanwhile read bars 32 to 34 as a drum break (everything held where it stood, a strobe on the beat) while the
guitar climbed an octave and a half.

**The reading's rule** (`reading/solos.ts` `readLicks`, `Reading.licks`). A first cut (the solos' own evidence over
one to three bars, four notes over the part's ceiling, the voice mostly out) found both and 63 more in 51 songs. The
owner listened to five of those and turned four down: Rebel Yell 55 and 63 "quiet synths", Sultans of Swing 35 "a
guitar key change for a bar ... not much", Smokin' 154 "it's keys not a guitar"; Welcome to the Black Parade 98
"yeah, kinda, this would be okay to qualify". Measured against the two they named:

| | notes over the ceiling | the most inside a beat | the bar in the song's range | the part's stem against its own level |
|---|---|---|---|---|
| According to You 33-34 | 14 | 5 | 0.79 | 92 % |
| According to You 49-50 | 19 | 6 | 0.70 | 83 % |
| Welcome to the Black Parade 98 ("kinda") | 4 | 2 | 0.83 | (no envelope) |
| Rebel Yell 55, 63 ("quiet synths") | 5, 4 | 3, 2 | 0.26, 0.22 | 52 %, 20 % |
| Sultans of Swing 35 ("not much") | 5 | 2 | 0.52 | 34 % |
| Smokin' 154 ("keys") | 4 | 2 | 0.86 | (no envelope) |

So a lick is many notes, fast and loud: a run of one to three bars with eight onsets and more over the part's ceiling
as accompaniment, four of them inside one beat, a bar at half the song's range and more, the part's stem (where the
map carries its envelope) in the upper two fifths of its own level, the voice sounding under six tenths of the run,
not a figure (the solos' own repeat test), outside the intro, the outro and any solo. The "kinda" one does not pass:
by every measure here it is the keys they turned down, and a rule that lets it in lets those in. Over the library
and the eval tracks the rule keeps 12 runs in 11 of 51 songs: According to You 32-34 and 49-50, Rebel Yell 114-115,
Sultans of Swing 159-160, Teenagers 42-44, When Doves Cry 107-108, Another Woman 49 (busy songs: these are played);
and In This World 52-53, Canta Per Me 104-106, Clubbed to Death 79-81, The Phantom of the Opera 76-78, Once Upon a
Time 86 (quiet songs: read, not played). Only According to You's two have the owner's ear on them.

**Fills** (2026-11-18, `readFills`, `FILL`, `Lick.fill`; on a branch for the owner's eye). The owner, of Tenacious D's
Wonderboy: "Bar 42 has a really short high guitar lick that would be cool to pick up if we can make a rule to catch
things like that that don't catch too much else". Seven single notes in eighths over a held chord, the voice out
for three bars and back the bar after: one under a lick's eight notes and never four inside a beat, in a bar at
0.39 of the song's range (a lick asks 0.5). A lick is a flurry; this is a line, and it is told by other things:

| | what a fill is | Wonderboy 42 | what it keeps out |
|---|---|---|---|
| a line | 5 to 12 onsets whose top note is over the part's ceiling, each within a beat and a quarter of the last, over two bars at the most | 7 over 4 beats | Rebel Yell 55 and 63, Sultans of Swing 35, Black Parade 98: no such run |
| of single notes that move | six tenths of its onsets one note; three changes of pitch and three pitches | 6 of 7; 6 changes | Smokin' 154 ("it's keys not a guitar"): six chords |
| high | its top 7 semitones over the ceiling, and its middle note a register 8 % of the part's notes reach at the most | 13; 2.8 % | a noodle at the ceiling |
| in a gap of the voice | a sung song; the voice under a fifth of the line; singing within two bars of it | none; the bar after | the tune of a song without a voice (The Black Mages' guitar) |
| the guitar's | the lane the model names so | guitar | keys |
| heard once | no other run of the part begins with its first four notes | once | a hook |
| on its own | outside the intro and the outro; not in or within a bar of a solo or a lick | a break bar | One's 165, its solo's pickup |

Of the 786 runs of four high onsets and more in the library's guitar lanes the rule keeps five, in four of 70
songs: Wonderboy 42, Rebel Yell 139-140 and 151 (in the hush of its middle, at 0 and 0.17 of the song's range),
Midnight Runner 33-34, 2112's 94-95. Only Wonderboy's has the owner's ear on it. A fill is read as a lick, so the
rules play it as one (the statement below): on Wonderboy the break at 42, where nothing had happened from bar 41 to
43, has its line on the top row, four rows of highlight and the accent on its notes. `fills: false` / `--no-fills`
read the licks alone (`generated.fills: false`); the rig's `?fills=0` asks for it, and the player's compare switch
is As built / Fills: off. Tests: `reading/fills.test.ts` (the line in a made song and each measure by itself; a line
written into one of the repo's songs read, played and switched off; the repo's songs hold none). 19 mutations in a
scratch worktree, each red on the test meant for it.

**The statement** (`rules/licks.ts`, the layer `lick.statement`, on every passage a lick has a bar in; busy classes
only):

- **the line**: the first laser row the passage leaves dark plays the lick at full, white, from its first note (a
  solo's rows come in at 0.6), its beams stepping on the lick's own notes, two a note, the steps behind trailing off.
  The rows in order: the stage's, the centre truss's, the high row, the house's, the deck's, and where all five are
  the passage's own, the side pillars' or the lighting bar's. No library look lights the centre truss's row, so the
  line goes missing only where the passage itself brings in all seven;
- **the highlight around it**: every other of the five rows the passage leaves dark comes in white too, but at 0.4
  and thin (its outer and inner beams); the laser rows the passage lights itself are taken down to a quarter while the
  lick plays (a dip, which gives them back), further than the highlight since they stand as whole fans. A row its look
  lights, or that the passage itself brings in or changes, keeps its own picture under the dip;
- everything still lit answers each note: an accent on the lick's notes on every lit spot and laser, so the highlight
  pulses with the line;
- the passage is named for it as the laser design it is ("design lick @bar"), so the dials lift the lasers' power
  for it and a beam design keeps clear of it (one figure at a time);
- the rows go out on the lick's last beat. Where a lick runs over two passages each plays its own bars of it, and a
  passage in whose bars the part plays no note of it plays nothing.

**The owner's first watch, 2026-11-15** (Rebel Yell's lick, bars 114 and 115, the first cut: every free row in at
0.9 as a whole fan behind the stage's row): "it looks pretty good, but there's one issue that the laser that plays
the actual note is drowned out by the other lights. i like the bright intense direction, but i think it's just a
little too strong. it should be a bright highlight that compliments the laser playing the lick, not that is so
bright, you can't see the lick (the pulsing is well in time though and looks good)". Measured, the line carried 7 to
22 % of the lasers' light and a lit beam of it was no brighter than one of the rest; and in Sultans of Swing and
Another Woman no row played the notes at all (the look lit the stage's row, and only it could be the line). Hence the
second cut above: the line at full on the first free row of seven, the rest a low thin highlight, the passage's own
lasers dipped, the accent kept.

**The owner's verdict on the second cut, 2026-11-15:** "Reads well now".

**Measured in the rig** (`npx tsx scripts/licks.ts <slug>` in `rig/`), through each lick: what plays the notes, its
share of the lasers' light, a lit beam of it against one of the rest, and the beams shown with and without:

| | the line | its share | a line beam / the rest's | beams shown, without to with |
|---|---|---|---|---|
| According to You 32-34 | the stage's row | 34 % | 0.88 / 0.44 | 0 to 83 |
| According to You 49-50 | the centre truss's | 37 % | 0.81 / 0.23 | 79 to 117 |
| Rebel Yell 114-115 | the stage's row | 55 % | 1.07 / 0.15 | 106 to 121 |
| Teenagers 42-44 | the stage's row | 49 % | 0.89 / 0.21 | 52 to 96 |
| Sultans of Swing 159-160 | the centre truss's | 54 % | 0.93 / 0.13 | 100 to 132 |
| Another Woman 49 | the high row | 39 % | 0.92 / 0.42 | 2 to 33 |
| When Doves Cry 107-108 | the stage's row | 49 % | 1.00 / 0.22 | 60 to 105 |

(the first cut: 7 to 22 %, a line beam 0.58 to 0.96 against 0.6 to 0.98.) No new warning in any. A frantic drop
keeps the most of its own (Becoming Insane's bar 96, a lick put there by the test: the line 24 % of the light among
262 beams, a beam of it five times as bright as one of the rest's). Beside it all, According to You's own solo (bars
73 to 79), drawn as the line on one projector: one laser row, 1.4 projectors, 3.6 beams. (The very first cut stepped
every row on the notes and showed fewer beams than the passage had without it: Rebel Yell, 71 for 106.)

**The switch**, for comparing on the same song and seed: `generateShow(map, { licks: false })`, `--no-licks`,
`&licks=0` on the rig page, and the button beside the seed in the player ("Licks: statement / off", or **O**; it
was the beam designs' until the owner had said of them "they look pretty good so far"). With the licks and the beam
designs both off, all 96 shows fingerprint identical to the shows before either.

Tests: five planner tests (`rules/licks.test.ts`: a lick read on a made-up song, each thing that is not one, the rules' layer and its switch, the statement as written, a generated show) and one rig test (`generated.test.ts`: through a lick more laser rows, projectors and beams than without, no warning, and a cluster on its notes whose lit beams are twice as bright as the rest's, with a fifth of the light at least); planner 185, rig 214, both type-check; 34 mutations in a scratch copy, each red on an assertion that names what broke. The second cut seen in the rig by me in three stills (Rebel Yell's bar 115 and According to You's two licks: the line's white beams over a thinner, dimmer field) and by the owner: "Reads well now".

## Energy by passage: where the band comes in to a still song (2026-11-15, on a branch for the owner's eye)

The owner on Indica's A Way Away, 2026-11-15: "it's a still song, but in the 150s and at 159, drums and a guitar
enter for a brief interlude. we should be able to kick that section up a notch out of 'still'". In the data: the
drums stem and the bass stem are silent for the whole song but bars 150 to 175, where both stand some 50 dB over
their own median; the guitar plays 16 to 26 notes a bar in 151 to 156 where it had played 2 to 8; the kit's hits are
read only from 159 to 174 (a kick three times a bar, the cymbals), its stem already up from 150; the voice leaves at
162. The reading's own formula on 159 to 174 scores 0.49 to 0.57: mid. The song is still (the kit in 7 % of it),
and the show wore the still class through all of it. Asked one class up or the stretch's own score, the owner: "lets
jump it the full two classes up".

**The reading first** (`reading/sections.ts` `kitIsMain`). The owner, of my saying the reading called every passage
before bar 159 an intro: "i see in the debug data that it has verse, breakdown, etc. starting as early as bar 6-7".
Both were so: the analysis labels the song intro, verse, chorus and on from bar 17, and the transport names the
looks the passages wear (`verse.columns`, `breakdown.candle`); but the reading's functions, which the rules plan from,
were intro to 158 and outro from 175. The grammar finds the band's arrival by the kit wherever a song has one, and a
kit in 7 % of the bars put it at 159. The kit is now the main material only where it plays a quarter of the song and
more (`KIT_MAIN`, the share under which a song is still); under that the arrival is read as in a song without one.
A Way Away now reads an intro to bar 16, then verses, choruses, breakdowns and a bridge (109-116) from bar 17, close
to the analysis's labels; verse 148-161, a break at 162, instrumental 163-174, chorus 175-197, outro from 198. No
other song of the 51 changes: the other still songs have no kit at all.

**The step** (`rules/steps.ts`), in a song whose kit is not its main material:

- the band's stretches: runs of four bars and more where the kit is read, or where the drums stem stands within 10 dB
  of the kit's own level (its read bars' upper quartile), a one-bar gap bridged. The stem catches the drums before the
  transcription hears their hits: A Way Away's stretch is 150 to 175, its hits read from 159;
- a stretch's class: the reading's formula on its bars where the kit is read (four at least), its loudness the
  master's moved by how far the stretch sits from the song. A Way Away's: 0.52, mid;
- where that class is above the song's, the passages are cut at the reading's section boundary nearest the stretch's
  first bar and the bar after its last (within two bars: 150 snaps to 151), and a passage with half its bars and more
  in the stretch is written at its class: its treatment chosen at it, its lean to the fuller looks its class's, its
  layers its own; and the song's spending budget grows by that class's allowance for those minutes (a still song's is
  nothing; a slow stretch brings nothing either);
- `steps: false`, `--no-steps`, `&steps=0`, and the player's button beside the seed ("Band entry: stepped / as
  song", or **O**; it was the licks' until the owner had said of them "Reads well now").

**A Way Away, written** (its own seed): 148-150 still (a candle), 151-161 mid (`verse.groove`, the kit's entry hit
by hit at 159, the heads moving), 162 the breath, 163-174 mid (`instrumental.above`: the house over the heads, the
lasers moving, the kit's pulse), 175 still again (a chorus wearing the vocal design ribbon). Two strobe runs and two
beam-strobe runs spent. In the rig, through 151-161: 144 laser beams lit and the spots at 0.13, against 2 and 0.05
at the song's class; through 163-174: 93 beams and 0.30, against 4 and 0.07. (A first cut chose the stepped
instrumental's look leaning as a still song does, toward nothing: the pools look, 5 beams.)

**What else changes:** of the 97 shows fingerprinted (the committed sheets, the eval tracks at three seeds, the
owner's library at its own seeds), A Way Away's alone, and no warning anywhere.

Tests: seven planner tests (`rules/steps.test.ts`: the kit as main material, and a ballad given a late sliver of kit
keeping its functions; the band's stretch on made-up bars, its stem, its bridge, its read bars; the cuts and which
passages step; the plan's class, its reasons, its lean and its budget, the switch; the written show's labels) and
one rig test (`generated.test.ts`: two repo songs read as if their kit were a sliver, no warning, the stepped
passages lighting more than at the song's class, a break or a hole aside); planner 190, rig 215, both type-check; 23
mutations in a scratch copy, each red on an assertion of the test meant for it (five only after the tests were
tightened). Seen by me in the rig in three stills of A Way Away (bar 145 still, a warm candle; bar 155 stepped, the
roof's fans in; bar 166 stepped, the house's beams crossing over the crowd), no warning. Watched by the owner: "this
change looked great".

### Slow songs step too, one class up (2026-11-16, on the same branch)

Asked whether the step reached other songs (it did not: A Way Away is the one still song with a kit at all, and the
step was for still songs only), the owner: "I think we should do it for slow songs as well, though those ones would
bump up one category less. so if a still song has a fast part like mid, it will jump the full two. however, for a
slow song, if it has a fast part, it would only jump one to mid".

- **A step is two classes at the most from still, one from slow** (`STEP.most`, `stepTo`): a still song's mid or fast
  stretch is mid; a slow song's mid or fast passage is mid. The busy classes take none.
- **A slow song's passages are scored on their own bars** (`stepsOf`). Its kit is its main material (a song whose kit
  plays under a quarter of it is still), so there is no stretch to find: each passage's sounding bars (four at
  least) are scored by the reading's formula, their loudness moved as a stretch's is, and the passage steps where that
  is above slow. The formula scores bars whose kit plays under a quarter of them as still, so a passage the band sits
  out of does not step. The stepped passage is written at mid as a still song's stretch is: its treatment chosen at
  mid, its lean to the fuller looks, its layers (a lick's statement among them, and the arrival's breath before it),
  mid's allowance for its minutes.
- **A stepped chorus keeps its vocal design** (`rules/vocals.ts` `vocalChorus`: a chorus is judged at the song's
  class, not the step's) and keeps its lasers for the voice: no big laser design is placed in it
  (`Placement.voiceFirst`, the library's `designsIn` and `downIn`), with the vocal designs switched on or off, so their
  switch changes the design alone. Written at mid with no such care, six choruses lost theirs to a laser design
  (Artillery's two, In This World's, the Phantom's, Once Upon a Time's two).

**Where it steps** (each at its own seed): Losing My Religion 109 and 121; Once Upon a Time 48 to 95 (five passages,
the most of any); Livin' For You 57, 84 and 97; Yellow 78; Artillery 44, 72 and 92; In This World 16 and 85; Clubbed
to Death 124; the Phantom 87 and 119. Eight slow songs of fifteen, 9 to 43 % of each. Of the 97 shows fingerprinted,
those change and no other (the two eval tracks at each of their three seeds); A Way Away's is as it was; no warning
anywhere.

**Tests changed with it** (each asked a slow song to spend nothing and wear nothing of the busier classes; each now
asks it of the bars outside a step): the budget and the strobes (`rules.test.ts`), the phrase's colour, the new
mounts lit, the arrival's breath (`arrival.test.ts`: on the last beat of the passage before a step), the size rule's
treatments and lift (`size.test.ts`), the vocal designs' one-button comparison (`vocals.test.ts`: a stepped passage
may close on the next downbeat, a burst and its release, which the design takes with the passage's lasers) and the
rock rule's slow plan (asked without the steps). The layer cap counts a lick's statement as the rules' own layer, as
it does a solo's figures, and the line's switch is asked without the licks, as it is without the vocal designs: both
came after the line and are written in its vocabulary (no repo song had a lick in a busy passage before).

Tests: three planner tests more (`rules/steps.test.ts`: the cap from still and from slow; a slow song's passages
scored on their own sounding bars, Losing My Religion's two; the stepped chorus kept for the voice, Once Upon a
Time's); planner 193, rig 215, both type-check; 15 mutations in a scratch copy, each red on an assertion of the test
meant for it (two guards dropped as the mutations showed them redundant: a passage under four bars, and one whose kit
plays under a quarter of it, were both already refused). Watched by the owner, 2026-11-16: "the step ups are looking
pretty good".

## Cuts on the music (2026-11-16, on a branch for the owner's eye)

The owner on A Way Away: "in this super still song, it seems like some of the camera cuts don't quite line up with the
bars very well?". In the data: the beat grid runs in double time and wanders from the start to bar 150 (the reading's
untrusted spans, "double" and "wobble"); its bars are 0.7 to 1.2 s where the chords change about every 2 s (the song's
bar at the reading's 118 bpm: 2.03 s). The cuts, every four or eight grid bars, all sat on a note (within 70 ms of one)
but fell on a chord change 3 times in 18 there, and 6 in 7 from bar 151, where the grid settles. Over every analysed
track, 80 of 505 cuts fall in such spans, 43 of them on a chord change. Offered a cut moved to the nearest chord change
where the grid is marked unreliable: "build the camera cuts"; and, as it was built, "i don't think we need to fix the
timing issue on everything, just the big stuff".

**The rule** (`rules/cuts.ts`, a pass over the written show):

- a chord change is where the chord read changes to one that holds 0.4 s and more (a passing chord, the same chord on
  after a gap: none);
- a cut on a bar's downbeat in an untrusted span (a beatless bar aside, whatever span it lies in besides) is made at
  the nearest chord change within 0.55 of a bar at the song's tempo, unless one sits within a tenth of a second of it;
  quantised to a sixteenth of the grid's beat;
- only the big stuff moves: the cut, and the wall's change that waits for a dissolve to end (a beat after it). The
  lights keep their downbeat. So a hard cut where the lights change stays with them (the owner: a cut just after the
  lights change reads as two jumps), and so does a dissolve into a design that opens on its section (a beam design, a
  vocal design, a laser design: big lights of their own, framed from their first beat by the shot they asked for). A
  cut moves where it dissolves (every cut of a still or a slow song) or where no section starts on its bar (the crowd
  camera's, a shot back);
- a cut never comes within 0.3 s of another camera move and never shortens a creep, nor leaves a shot shorter than a
  bar either side of its new place (the Seatbelts' Rain, 2026-11-17: a dissolve moved half a bar back toward the crowd
  camera's cut back, a low shot of 0.8 s between);
- `cuts: false`, `--no-cuts`, `&cuts=0`, and the player's button beside the seed ("Cuts: on the music / on the grid",
  or **O**; the passage steps' until the owner had said of them "the step ups are looking pretty good").

A first cut moved the whole section's moment, its look and its first bar's programmes with the cut, and the rig played
it with eleven warnings: a head's or a laser's move given less time than its slew needs (Once Upon a Time's deck aims
at 108, Sandstorm's bar at 23, One's camera at 168). Moving the lights safely means simulating every mechanical move;
the owner's "just the big stuff" settled it to the cut.

**What it does:** of the 80 cuts in untrusted spans, 58 now land on a chord change (43 before); A Way Away's 9 of 18
(3 before), 18 of its 24 cuts in all. Its cuts at 4, 17, 41, 58, 69 and 144 move; those at 33 and 50 open the
searchlights (a beam design) and stay with it; at 29 the chord read holds (a gap in one B minor), at 148 the nearest
change is 1.3 s off. A hard cut in a busy song stays with its lights: Rush's 2112 22 of 28 on a change, Hurricane 3 of
6.

Tests: four planner tests (`rules/cuts.test.ts`: the chord changes; where a cut goes on made-up bars, trusted,
beatless, out of reach, already on, quantised; which cuts move and which stay, the camera's other moves, the creep, the
pair on one downbeat, the wall's change in its bar and in the next; every repo map with the rule and without, nothing
else differing, each moved cut on a chord change in an untrusted span, the switch's stamp); the dials' and the vocal
designs' tests read a programme's bar offset; planner 197, rig 215, both type-check; 16 mutations in a scratch copy,
each red on an assertion of the test meant for it (one only after a beatless bar inside a double span was refused,
which the first cut would have moved). Not watched by the owner.

## Note patterns: how a part is playing (2026-11-16, on a branch for the owner's eye)

The owner, 2026-11-15: "is it possible to break down those sections musically? like... can we algorithmically
understand if it's playing a pentatonic scale, or arpeggios, or whatever, so that we can have even better patterns for
those sections?". Measured first on the transcribed notes: the scale is the weakest thing to read (one key read for the
song, a modulation sinks the fit, and the chord's own tones are pentatonic anyway), and the eye sees the shape of what
is played, not its scale; the shape reads well where the part is clean. Offered a reader of the shape and a pattern for
each, 2026-11-16: "i like your different ideas for how we handle notes when being 'played' by a laser. lets try it
out".

**The reading** (`reading/playing.ts`). Per bar of a lane, on its onsets (notes within 40 ms are one) and its line (each
onset's top note), four onsets at the least: **chords** (six in ten onsets strike three notes and more), **trill** (six
in ten notes go back to the note before last), **run** (six in ten moves a tone or a semitone, four notes running one
way), **arpeggio** (half its moves leap between two tones of the chord the harmony reads then), else a **line**; and
whether the bar **repeats** the one before or the one before that (its pitches in their order, seven in ten alike).
What it reads: Someone Like You's piano an arpeggio in every section; According to You's verse an arpeggio, its
choruses chords; One's intro arpeggios, its heavy instrumental chords; Sandstorm's synth and One's guitar riffs repeating
(39 and 65 bars). Sultans of Swing's guitar reads as chords in 204 bars: the stem holds two guitars and the transcription
stacks them, which its fast line already folds into one note.

**The patterns:**

- **An arpeggio's notes ring on as strings** (the rig, `RING`: from the sheet's `playing`, a letter a bar for each
  pitched lane but the voice). A note struck in an arpeggio's bar, once its own release has taken it under 0.3, holds
  there fading over four beats, so the chord being broken stands on the fan as its notes are played, and only on the
  beams it played. Where the keys' release is long already (the still class's 1.5 beats) little changes: Someone Like
  You's piano was nearly that; A Way Away's arpeggio bars light 4 % more beams, a third of its moments change.
- **A run or a trill in a fast line glides** (`fastLine`, `PLAY_RUN`): over the passage, a line (not chords) whose moves
  step six times in ten, or whose notes go back and forth four times in ten, is one beam gliding on its contour from
  four onsets a second (the fastest alone glided, from nine). Step-heavy passages are mostly strummed chords whose top
  note walks a step (Losing My Religion's mandolin, Sandstorm's stabs), so chords never glide. On the analysed shows it
  places no glide: their fast lines (the solos, a few lead keys) read as neither.
- **Chords** in a slow part already light every note's beam (the keys fold a chord only in a fast line); **a riff**
  keeps its shape without help (the same notes light the same beams) and walks the row a bar at a time in a fast line.
  A two-bar riff walking a repeat a projector was built and dropped: no song reached it.
- `patterns: false`, `--no-patterns`, `&patterns=0` (with the line and the figures on; without them there are none),
  and the player's compare button, now three places (O): as built, the cuts on the grid, the note patterns off.

Tests: four planner tests (`reading/playing.test.ts`: each kind on made-up bars and which wins, the repeats and their
period, a stretch's kind and shares, the sheet's letters and the generated sheet with the switch; the run and the trill
gliding in a fast line, chords and arpeggios not, the switch) and one rig test (`line.test.ts`: a note in an arpeggio's
bar rings at RING's level and fade, past a plain note's window, on the beams it played; outside those bars, or with no
playing, it fades as it did; the row's keys too); planner 201, rig 216, both type-check; 19 mutations in a scratch copy,
each red on an assertion of the test meant for it. Watched by the owner, with the cuts on the music, 2026-11-16: "i
think it looks pretty good".

## No jump between the two head-on shots (2026-11-16, on a branch for the owner's eye)

The owner, having watched the cuts and the note patterns: "i don't think we should ever do a jump cut between the two
wide camera angles that are the exact same head on angle, just closer/further. jumping between those feels like a
stutter. if we're going to go between those two camera angles, it should be a very quick dissolve or something. or we
could just not go between those two, once we have a couple more camera angles with adding the band". The two are the
house's wide (0, 6, 32) and mid (0, 4.8, 24): one line of sight on the room's axis, their pitch 1.6 degrees apart, 8 m
nearer. The low shot stands on the axis too but looks up 6.7 degrees from 2.2 m, another angle; it may still jump.

The emitter (`library/emit.ts` `HEAD_ON`, `QUICK_DISSOLVE`): a cut from one head-on shot to the other that would jump
dissolves over 0.2 s (the quiet looks' dissolve is 0.35), and says so in its note. Before it, 201 of the 777 cuts over
every analysed track jumped between the two (in 44 songs). The cuts on the music treat a dissolve under 0.3 s as a hard
cut softened (`CUT.soft`): it stays with its lights. The Amaranth showcase and the development tour are written again
(their head-on cuts dissolve). Avoiding the pairing is the band's camera angles' to settle.

Tests: one planner test (`rules/cuts.test.ts`: no jump between the two in any repo map's show at two seeds, the low shot
still jumping somewhere) and one assertion more on the cuts (a quick dissolve stays); planner 202, rig 216; 3 mutations
in a scratch copy, each red on its own assertion.

## The kit carried through the analysis's gaps (2026-11-16, on a branch for the owner's eye)

The owner, of According to You's bars 11 to 14 on the drummer spike: "the snare and cymbal kinds of drift out, even
though they're still in the track". The analysis had judged bars 12 and 13 a "pulse without kit" (`grid.no_kit_spans`:
a bar whose kick, snare and hi-hat lanes hold under two hits, `analysis/refract_analysis/trajectory.py`) and the kit
lanes hold nothing there, while the drums stem plays on at the level of the bars round it. The drummer played through
it; then the owner: "should we perhaps use this same method to carry over in the songs? rather than needing to
reanalyze everything (and changing the analysis algorithm to fix future issues) it worked perfect on the orianthi
drums".

`src/kit-carry.ts` `carryKit(map)`: the map with the groove carried through such a gap, each bar of it played as the
bar or two before it, every kit hit at its place in the bar; the carried bars kit-active and out of `no_kit_spans`,
their trajectory's kit parts and drum counts those of the bars they were played as, and the gaps listed in
`grid.kit_carried`. Pure and idempotent; the map itself where there is nothing to carry (no gap, no drums stem, the kit
absent). `generateShow` reads every map through it and stamps the show `generated.carried` (the bars); the rig reads
its lanes through the same function (`rig/src/cues.ts` `gridFromMap`, and the drummer page), so the show is planned and
played on the same hits. Nothing in the analysis or the maps changes, and a song imported tomorrow is read the same way.

Which gaps (`CARRY`): four bars at the most; the kit read in the bar before and the bar after; the drums stem within
3 dB of the bars round it (two each side) and within 10 dB of the song's own kit; no more than one kit hit a bar of the
gap's own. The owner asked: "8 bars is probably too many, that could be legitimate changes? or are we also comparing the
loudness of the drum track". The drummer's first cut (eight bars, within 6 dB of the song's median kit) took 21 gaps in
the library, among them Too Close's eight bars of toms, 2112's tom runs and tom fills in Hurricane and Clubbed to Death
(the transcriber heard the drums there, playing something else), and it judged a gap in a quiet verse against the
song's loudest. The gap's own hits, the bars round it and the floor leave those; Spirit in the Sky's intro (the bars
round it and all 28 dB under the song's kit) is what the floor is for.

Over the library and the repo's maps: 18 gaps in 8 songs (41 bars), 2 to 4 bars each, every one within 2.6 dB of the
bars round it (the nearest left alone is 5 dB under). The shows change in the carried bars and a bar either side, but
for Armin van Buuren's (bars 130-131 had opened a bridge; the instrumental now runs through them, and the seed's later
draws fall differently from bar 129 on) and one chorus's layers in Hurricane.

`{ carry: false }`, `--no-carry` (the rules CLI), `&carry=0` (the dev server, once stopped and started) and `?carry=0`
(the rig page, its lanes too): the map as the analysis left it, the show stamped `generated.carry: false`. The player's
compare button goes to it.

Tests: `src/kit-carry.test.ts` (the carry; which gaps; idempotent, two gaps close together among it; a generated show on
Once Upon a Time with and without) and one rig test (`gridFromMap` with and without, hit for hit the planner's); planner
206, rig 231; 11 mutations in a scratch copy, each red on the test meant for it.

**The hits lost inside a groove** (`LOST`, `kit_refilled`; 2026-12-03). The owner, of Welcome to the Black Parade at
0:30: the camera closes on the drummer "which makes sense because the snare is rising, but he doesn't actually start
hitting the snare until around 0:36". The march's snare roll is in the map from 25.7 s (22 soft hits a bar) and from
35.3 s (18), but between 29.7 and 35.2 s it holds none, while the drums stem plays on within a decibel of the bars
either side. The bars kept their first and last hits, so the analysis never called them a gap of the kit, and the march
sits 12 dB under the song's own kit, under the gaps' floor. The close shot (`rules/shots.ts`, a build's last two bars
on the drummer's fill: his wait, then the roll) was as the owner likes it; the drummer had nothing to play in it.

`carryKit` now also refills such a stretch (`refillLost`): no kit hit for a bar and more (four at the most), the bar
before it holding two hits a beat and more and a bar's length after it one, its drums stem within 3 dB of those two,
every bar it crosses read with the kit. It is played as the bar before it, each hit at its place in the bar, inside
the stretch alone, and only in the lanes that play on both sides (Black Parade's snare, not the two kicks of the bar
before: with those, the march read as a verse and lost its build and its close shot). Over the library: three
stretches in three songs, 11 s in all: Black Parade 0:29.7-0:35.1 (36 snare hits), Innocence 1:46.7-1:50.2 (its chorus
39-50 one passage where it read as three), the Phantom of the Opera 1:08.0-1:10.0 (the show unchanged). Under the same
switch (`carry`); `carryKit(map, { lost: false })` leaves them alone. Tests: `src/kit-carry.test.ts` (refilled, the lanes
on both sides alone, idempotent; not a stop of the stem, not a rest under a bar, not five bars).

## The band (2026-11-16, on a branch for the owner's eye)

The owner's stage spec (2026-11-15/16): gear "for every intensity level of song"; "include instruments that we think we
detect. doesn't have to be perfect"; a still song should "definitely still" get a performer, and "if it's JUST vocals and
a single instrument, then we do just one performer, but if there's drums at all, then we could still have the kit";
"lets give them a small platform, with the drums on a second one on fast and frantic songs"; on an electronic song, a
DJ booth with one producer instead of a band ("yeah, raised up DJ booth"); and the catch-all stem as a synth player,
"yeah, synth sounds good, cause it _could_ be it". The drummer spike came first (rig/drummer.html). This is the band
list and its gear, the first step of the stage, for the owner's eye; the performers come next, then the band's camera
shots, then spotlighting.

`rules/band.ts` `bandOf(map, reading, cls)` gives the sheet's `band`: `layout` (the song's class, for the gear),
`electronic`, `riser` and `members` (each a role, the lane it is heard in, `also` its other lanes where its part is
split between two, and `sings` for a still song's one performer). Who plays (`BAND`), over the bars the music sounds in:
- **An electronic song** (the tagger's electronic dance music or psytrance at 0.3) gets a DJ, alone.
- **The drums** join wherever the kit plays at all: four bars, and 3 % of the song.
- **A still song** gets one performer: the singer plays the named instrument (guitar or piano) that covers the most of
  the song, or the catch-all stem as a synth; the kit joins if there is one.
- **A busier song:**
  - a singer where the voice sings in 12 % of the bars;
  - a guitarist, a bassist and a keyboard player for each lane that plays in 30 % of the song (a slow song's piano is a
    grand);
  - a synth player for the catch-all stem where no named instrument plays, or where the tagger hears synthesizers (0.3;
    0.25 where no keys or piano are on the stage, `synthNoKeys`: J-E-N-O-V-A at 0.26, The Black Mages' keyboard player,
    the owner, 2026-11-17: "the former should probably have a synth or keys i think"; Heavyweight's and Space Lion's
    synth players came with it);
  - a guitarist or a keyboard player, too, for a guitar or piano lane that plays a passage of eight bars in a row,
    however little of the song it covers, where it is a part of its own: the other of the two plays under a fifth of
    the song, or this lane plays alone in between a tenth and 95 % of the bars it plays in. The owner: "i'm surprised
    that welcome to the black parade doesn't have a piano? the first 25 seconds are a piano solo" (its piano plays the
    first 23 bars, 15 % of the song, alone in 41 % of its bars); and then, of the first cut of the rule, "the new rule
    has the guitar part on according to you going to the keys, and the guitarist isn't playing at all. on midnight
    runner, the guitarist does the first half and it seems like the keys does the second half"; "once upon a time and
    in this world don't really need a guitarist added"; "amaranth looks good, the keys and guitar both play"; "how does
    a duck know is good". Alone in every bar it plays (According to You, Midnight Runner) is the transcriber handing
    one part from one lane to the other; alone in none or nearly none (Once Upon a Time 0 %, In This World 6 %) is an
    echo of the other lane; the parts the owner wanted sit at 18 to 49 %;
  - **a guitar lane played with a keyboard player's hands is the keyboard's** (2026-11-20; the owner, of Indica's A
    Way Away: "it has a singer/guitarist and drummer, but... it's mostly a piano song. so it looks like it
    mismatched the guitar vs piano"). The transcriber had named one part an acoustic guitar for the song's first
    162 bars and an acoustic piano for its last 54, never both in a bar, and the band took the lane that covers
    more. The notes tell them apart (`leftHand`, `BAND.hands`): of a lane's chords of three notes and more, the
    share whose lowest note lies an octave and more under the next, a left hand's bass note under the right hand's
    chord, where a guitar's chord is strung close. Of the 61 guitar lanes of the library's and the repo's songs, 56
    have it in 17 % of their chords and under, Spirit in the Sky's (a guitar) in 27 %, Sandstorm's (a DJ's song) in
    33 %; A Way Away's has it in 72 %, Midnight Runner's in 70 %, the Vagrant Story opening's in 45 %. At 40 % and
    up (over thirty chords at the least) the lane is the keyboard's part, the piano's own lane with it, and no
    guitarist stands for it. Three songs change: **A Way Away, a singer at a grand**; Midnight Runner, a keyboard
    player where its guitarist was; the Vagrant Story opening, the same. The measure is not read the other way: a
    piano lane whose chords lie close is still a pianist's (A Way Away's own has the left hand in 3 %);
  - **a part the transcriber split between the two lanes has one player, who plays both halves** (`also`, the
    member's other lanes: the rig's performer moves on their notes too, and a solo heard in either is theirs). The
    lane that is alone in every bar it plays was no part of its own, and nobody played its notes: According to
    You's guitarist stood idle through the 32 bars written into the piano's lane. Now: According to You's
    guitarist, Stiff Kittens' keyboard player, and the three keyboard players above;
  - someone always plays: the lead lane, if nothing else reached its mark.

Over the 51 songs (with the passage rule, 2026-11-16: keys join Black Parade and Amaranth, and How Does a Duck Know's
synth becomes a guitar and keys):
- 27 rock four-pieces;
- a DJ on the four electronic songs (Sandstorm, Children, Becoming Insane, Armin van Buuren);
- Someone Like You, a singer at a grand;
- A Way Away, a singer with a guitar, and the kit (a singer at a grand since 2026-11-20: the keyboard player's
  hands, above);
- Apocalyptica's cellos, a guitarist (the lanes are named by the model that heard them);
- a synth beside the band on Blackstar, Artillery, The Phantom of the Opera and When Doves Cry.

`band: false` and `--no-band` write the show without it (a bare stage); the rig's `?band=0` leaves the stage bare on
any show. A hand-written sheet has no band.

The band's cues (`cuesOf`, `band.cues`), the moments the players answer on the rig (`rig/README.md`, the band spike's
third look and after): the reading's solos and licks (lane, start, end); `jumps`, its drops and the loud choruses out
of a build (0.7 loud), 30 s apart at the least; `ends`, where a section 0.6 loud gives way to one 0.15 quieter, 20 s
apart at the least. Since the owner's greenlights of 2026-11-16, also: `changes` (each section's start after the
first: the players glance at the drummer, a keyboard player's flourish); `choruses`, `instrumentals` and `builds` as
spans (the singer's mic to the crowd and wander, the DJ's build and drop); and `unisons` (`unisonsOf(map, reading)`,
`BAND.unison`): bars where the guitar and the bass each strike three onsets and more and 60 % of them land within
50 ms of the other's, the bar 0.55 loud, eight bars and more in a row with a bar's gap bridged (the guitarist and the
bassist meet in the middle). Over the library: 25 songs with a unison.

The singer's `voice` (`female` or `male`, from the map's `voice.female`, schema 1.2, a woman's from `BAND.female` 0.5
up): on the vocals member, or a still song's one performer who sings. The rig's figure takes its hair from it (the
owner: "if we get it wrong on hairstyle sometimes... that's fine, men and women can have short and long hair, just a
nice touch"). An older map has no voice, and the member none.

Tests: `rules/band.test.ts` (the repo's songs; a still song's one performer; a busier song's players, the synth, the DJ
and the riser; a passage of eight bars and not of seven, a hand-over and an echo no part, a lane with the other quiet
one; the cues on Sk8er Boi, Sandstorm, One and Children; the singer's voice; the changes, the spans and the
unisons; the sheet and the switch).

## The camera: the band's shots, the turns and the split (2026-11-16, on a branch for the owner's eye)

The owner, with the band playing in the show and tiny from the house's cameras: "lets add several new camera angles,
showing the band from a couple angles and then we can do some closer up (but not super close up) shots of solo moments
or drop moments or other times that we want to focus on the band for a few bars". After the walkthrough of every shot
there was and the proposed ones (a contact sheet): "lets go ahead and add all of those new shots, but lets mostly focus
on the lightshow as that was the original purpose, and the band is there to enhance the look of the "visualizer". i
think the side and aerial shots with all the changes will read better now as well. i think we should probably add some
spots that are specifically for the band/dj. and then as far as split, yeah, lets aim for no more than 15% of the
closest shots"; and of the wide shot, "lets say that wide gets at least 40% instead". Of Rush's 2112, twenty minutes long
with the drummer's close shot six times: "i think that's okay. maybe 3 times per 10 minutes?"

**The band's shots** (`rules/shots.ts` `bandShotsOf(band, reading, passages, { avoid, seed })`): a few bars (2 to 4) on
the band at one of its moments, the most wanted first:
1. a solo: close on its player (`close-<role>`; `band.ts` `soloistOf`, the one the performer steps forward for: the
   catch-all's on a synth, else a guitarist, keys, a piano, a bass);
2. a drum break (bars the kit plays with no pitched part): close on the drummer;
3. a build's last two bars: close on what drives it, the DJ's hands going up, else the drummer's fill, where the
   last of the two is a real one: `SHOTS.fill` (2) hits of the kit a beat and more (the reading's `strokes`: every
   piece's hits in a bar, ghosts left out, counted whether or not the bar reads as the kit playing); the bar before
   may be his wait for it. The owner's eye, over 2026-11-18 and 19. Of Move Along's bars 77-78: "the camera cuts to a
   close up on the drummer, and there is a drum fill as the music kicks up, but he didn't move"; the lanes had no hit
   there, the transcriber back late from the rest, which the analysis now mends (`_late_returns`). Of a first cut
   that asked the kit in both bars and lost two shots of a bar's wait and then a roll (ten hits after one; nineteen
   after none): "the fills for black parade and nina gordon could come back, they were good use of the close up i
   think". Of Move Along's own: "the close up in move along wasn't a problem, it was the fact that it was a close up
   and he wasn't playing anything"; and once its fill was back, five hits on the bar's last beat: "the move along
   one actually does still look kinda lame, since he only plays the four notes before the cut". Of two with three
   slow hits in the last bar: "hells bells and too close are okay, but they aren't super exciting either"; and to
   dropping every such shot under a real fill: "Yes, drop them". That took five of the library's 71 (Hells Bells
   11-12; Too Close 42-43, 78-79 and 106-107; Spirit in the Sky 78-79), with Move Along's 77-78 and 2112's 283-284
   before them; the 66 left have a median of 3.75 hits a beat in that bar. A build's end without a real fill is the
   lights';
4. an instrumental passage: the whole band, from the house's side and the stage's wing by turns (band-left,
   wing-right, band-right, wing-left);
5. a verse's first sung bars: close on the singer (or a still song's one performer), or the singer from the pit;
6. a unison of the guitar and the bass: from the stage's wing, by turns;
7. a jump into a loud chorus or a drop, once the lights have landed (`SHOTS.landing` bars): over the kit and out to the
   crowd (`reverse`), the band's own view of the room.

None in a drop's first four bars (the lights' landing) or the crowd camera's phrase; eight bars between two; one shot
three times in any ten minutes at the most (`repeat`, `per`); the close shots 13 % of the song's time at the most
(`close`: the owner's 15 % with room for the cuts the music moves), every band shot 25 % (`band`: the light show first).
The close shots are the rig's to place from each player's mark (`rig/src/band-cameras.ts`); the band angles are the
house's (`rig/scenes/house.json`: band-left, band-right, pit, reverse, wing-left, wing-right). A band shot frames the
band: the framing rule does not ask it.

**The emitter** (`library/emit.ts`, a generated show's `angles` and `bandShots`):
- *The turns* (`TURNS`): half the sections the middle shot would take go to the side or the aerial shot, where it frames
  the section's light about as well (`framed`); half the sections shot wide for the house's own lights are seen from the
  stage instead (`reverse`), where that frames them better still. Each section's turn is its own (the seed's and its
  bar's), so a passage that changes its shot changes no other's.
- *The wide floor* (`SPLIT.wide`, 0.42): the song's time per shot as framed and turned, with what cuts in over it (a
  passage's own stretch, the crowd camera, the band's shots); short of it, the longest sections not wide are held wide
  (their cut's note says so, `HELD`), then the band's least wanted shots go. Before, five songs sat under 40 % (Only
  the Good Die Young at 25 %).
- *A band shot cut in* (`bandShot`): a cut on its downbeat, and back to the shot it left as it ends, where that shot had
  got to (a build's push-in its drop pulls back from), or on at the next cut; a cut on its downbeat gives way to it
  (its shot is the one cut back to, its dissolve this one's), and so does one a bar before it, and a next cut a bar
  after its end takes it on there: no shot is left a bar long. A creep inside it goes; one travelling into it arrives as
  it starts; the first after its cut back goes only as far as its own bars allow; none past the song's last bar.
  A quiet song's cuts dissolve.
- *A passage's own stretch* (`insertShot`) takes a section's cut on its downbeat the same way (never two cuts at once).
- *A section's creep* goes only as far as its bars allow at the rig's camera speed (the aerial stands farther from what
  it looks at: the same share is more metres).

Over the 51 songs (256 minutes, a cut every 15 s): wide 58 % of the time (41.5 % the least in a song), low 9.6, mid
9.0, side 6.0, aerial 5.5, the crowd 2.8, the singer close 2.2, the pit 2.1, the drummer close 1.4, the guitarist close
0.7, the wings 0.8, the band from the house's side 0.8, the reverse 0.3, the DJ, a synth, keys and a piano close 0.5 together;
the close shots 12.4 % of a song at the most, every band shot 18.7 %. No camera warning in any song (the rig's own
check; before the caps on the creeps, two).

`shots: false` and `--no-shots` write the camera as before (`generated.shots: false`); the rig's `?shots=0` asks for it
and leaves the band's spots dark (the player's compare switch was As built / Camera: before until the long holds').

Tests: `rules/shots.test.ts` (the moments in their order; a build's end the drummer's only where its last bar is a
real fill; a DJ's build, the jump's view, the landing, the crowd's
phrase and the room between shots; the budgets and the ten-minute window; the cut in and back; the repo's songs: the
split, never two cuts at once, only shots the rig has, the switch; every creep within its own beats at seven seeds).
`rules/beams.test.ts` and `rules/vocals.test.ts` compare a design on and off with the camera's split off on both (the
floor holds sections wide by the whole song, which any passage's shot moves). 31 mutations in a scratch worktree,
each red on the test meant for it.

## A climb ends where the band lands, and shorter shots where it drives (2026-11-18, on a branch for the owner's eye)

The owner, of Tenacious D's The Metal: "the metal bar 35 to 45 ish, and then even longer maybe to 55. this song is
intense and the guitar and drums are driving. we shouldn't be sitting on the same shot so long, and there feels like a
lot of guitar and drums that we aren't hitting in the show on this song."

**What the show had done.** Bars 30 to 38 are a quiet sung interlude with no kit (-16 LUFS); at bar 39 the full band
lands 9 LU up, the kit with it, and drives to bar 54. The sections' first rules read that rightly (a breakdown, then a
drop: a surge out of it on the kick at the song's level); then the long-climb rule (`climbs`: "consecutive sections each
louder than the last ... are one build") took the two for a climb of two steps and made both a build, 36 s of it. So
the riff played under `pre-subtract`, a build's sparse look (the kick on two groups, three more lit at a third, no
snare or hat programme; after the 22 cues on bar 39, six, none, three and then none for four bars), the camera held the
wide shot from bar 34 to 45 (23.6 s) pushing in "through the build" and then the side shot from 47 to 55 (17.2 s),
and nothing cut where the band landed.

**A climb leads somewhere** (`reading/sections.ts` `climbs`, `ARRIVED`). The climb's top section, where it is the
song's main material at the song's level (0.75 of its range of loudness and more, the kit in it) and nothing arrives
after it, is the arrival itself: it keeps the function the first rules gave it (a drop, a chorus, a verse). Something
arrives after a section where its roll runs into a pause (a hole, a break bar), where the band comes back after a
pause at about its level, where the next section surges over its last bar, or where its roll stops dead on the next
downbeat. What is left of the climb is a build where it still rises by the song's climb, ending now on that arrival;
the rule takes from climbs the sections made, it makes none.

Over the library (70 songs) the old rule had changed eleven songs; this one gives 24 sections in nine of them their own
function back:

| song | what was one build | now |
|---|---|---|
| The Metal | 30-46 (36 s) | a breakdown, the drop at 39 |
| Move Along | 71-86 (35 s) | the build 71-78, the drop at 79 (its last chorus out of the quiet bridge) |
| Dream On | 29-66 (115 s) | its two hushed verses breakdowns, its choruses at 39 and 53 choruses |
| Thnks fr th Mmrs | 4-88 (132 s) | a build to 19, then a verse, a breath, a verse, a chorus; a build again where it climbs (72-88) |
| Tonight and the Rest of My Life | 69-90 (67 s) | a breakdown, the closing chorus (46 s) a chorus |
| Clubbed to Death | 82-97 (70 s) | a breakdown, three bars of chorus |
| 2112 | 265-292 (61 s), 518-526 | the build to 284 and the drop at 285; a breakdown and the drop at 522 |
| When Doves Cry | 82-93, 114-127 | a breakdown, the drop at 86 and a verse; the build 114-121 and the drop at 122 |
| Innocence | 30-41 (38 s) | the build to 37, a chorus at 38 |

Two songs the old rule had changed stand as they were. Becoming Insane's anthem: thirty-one bars of climb whose top
(196-202, at 0.89) rolls into the hold at 203 and the anti-drop, as the owner's own target show has it. Infected
Mushroom's Artillery: three climbs, each into a hole and a drop. A first cut of the rule had also made a drop of the
anthem's top and new builds in four songs that had none (Losing My Religion's hushed break at 89, In This World's 69 to
84, Doomsday's 56 to 58, Heavyweight's 178 to 185 and 234 to 241). The owner: "those other spots might have needed
fixing though? can you take a look before you exclude them for sure". Looked at: the two target shows say no (the
anthem a climb to its hold; Losing My Religion "the break", then "the climb" at 93); In This World's 69 to 76 is a
flat hush and 77 the beat back at the song's level, read so already; Heavyweight's hush, eight-bar build and drop, and
its four-bar lift into the chorus at 242, likewise. **Doomsday is misread, by another rule**: its drop at bar 68 (the
riser's end, the level to the top with the kit) is a "breakdown" under the night look, and the song has no drop at
all: a section's fullness is read from its pitched parts, and a dubstep drop is bass and kit. Not built here.

**Where the band drives** (`library/emit.ts` `DRIVE`). The Metal's landing brought the crowd camera to the drop and
left its chorus on the wide shot for 27.8 s, under the class's cap of 30. In a fast or frantic song one shot now holds
twelve seconds at the most over a stretch of bars the band drives (the kit in the bar, the bar at 0.8 of the song's
range of loudness and more, the stretch running on over two bars it eases in), broken by turns as any long hold is
and under the same terms (never over a design seen wide, a landing's first bars or a build's push-in; never taking the
wide shot under its floor). These turns are placed before the class's (what the floor leaves goes to the loud passages
first: The Metal's wide shot sits on its floor, and a turn in its hushed interlude had left the chorus none); a turn
is whole phrases of four bars, runs on to the shot's next cut rather than leave under a phrase of the shot between,
and is never the shot that cut goes to (the two would be one hold).

The Metal now: the interlude under `night`, the riff under the drop's look (twenty groups, the kick on eight, the snare,
the crash and the hats), a cut on the landing and a shot of 6 to 11 s from bar 39 to 59, a turn in the chorus at 24; its
longest hold 23.6 s, over the interlude. Over the library's sixteen fast and frantic songs, the time one shot holds
past twelve seconds over driving bars 151 s against 347, for 410 cuts against 379; the 54 other songs' cameras as they
were. Still long where nothing may break it: Welcome to the Black Parade (30.6 s), Becoming Insane (25.7 s, the target
show's shots).

`arrivals: false` / `--no-arrivals` and `drive: false` / `--no-drive` write the show as before each
(`generated.arrivals: false`, `generated.drive: false`); the rig's `?arrivals=0&drive=0` asks for both, and the
player's compare switch is As built / Landings: before.

Tests: `reading/climbs.test.ts` (the sections of The Metal, Move Along, Becoming Insane's anthem, a pause and then the
band, a surge, a roll stopping dead, Losing My Religion, a quiet top, a top without the kit, 2112, Thnks fr th Mmrs,
each as built and as before), `rules/shots.test.ts` (the repo's fast and frantic songs at three seeds: the time past
twelve seconds over driving bars under two thirds of the switch's, more in no song, each turn a house angle of four
bars and more and never the shot the cut after it goes to; a slow or a mid song's camera as it was);
`rig/src/planner-switches.test.ts` (the switches). 20 mutations in a scratch worktree, each red on the test meant for
it; a twenty-first, a turn shorter than a phrase, is a guard of the 2026-11-17 cap's that no test of either holds.

## The low end tells a drop (2026-11-19, on a branch for the owner's eye)

The owner: "lets look at doomsday's drop next". Nero's Doomsday read with no drop at all (`drops: []`): its first
drop (bars 24-55) as a build, a chorus, a break bar and a build again; the last four bars of its second build (68-71,
the riser at its peak) as a breakdown; its second drop (72) as a verse. The show played the song's loudest music
under a build's sparse look, went dark at the riser's peak and landed nowhere.

Why. Every way the grammar had of hearing a drop is a step: in the loudness, the band or the kick, or a roll
stopping. Doomsday steps in none of them. Its risers are as loud as the drops they land on (bars 20-22 at -6.6 LUFS,
the drop at -6.1; bars 68-71 at -6.4, the drop at -6.7). What a build strips there and a drop brings back is the
bass: the bass stem falls from -32 to -72 dB under the first riser and stands at -13 on the drop; it is sixty dB and
more down through the second build and at -13 again on its drop. K-weighted loudness barely hears that. Two rules
then made it worse: the drop's twelve bars, followed each time by three or four bars of other music, read as a
pre-chorus (a build); and the riser at its peak, the band thin under it, as a breakdown.

**The low end** (`reading/sections.ts`: `LOW_SLAM` 10 dB, `LOW_FLOOR` -50, `LOW_NEAR` 6; `reading/bars.ts` `bassDb`;
a section's `low`, `firstLow`, `lastLow`). The bass stem slams back in on a section where its first two bars sit
`LOW_SLAM` and more over the last two of the section before (those counted no lower than `LOW_FLOOR`: from one
silence to a quieter one is no slam, in a song with hardly any bass), within `LOW_NEAR` of the stem's level in the
song's bassy sections (a bass coming back weak is none either). It speaks only where the loudness cannot: from a
section at the song's level already, into one on the kick at the song's level. Four things read it:

- a pre-drop is a build: the low end slams in after it, and it is the kick out under the snare and the hats, or the
  top of the build before it, whatever its band;
- the pause such a build ends on is a hole. The slam is measured from the build, which stripped the bass, not from
  the pause: a bass-out bar inside a groove, or a bar's rest of the bass under a fill, stays a break;
- the drop's surge: the low end slamming in out of a build, or over the hole it ended on;
- a drop goes on over the turn of its phrase: `DROP_TURN` (4) bars and fewer of other music that nothing else has
  named, before the pause it comes back from (Doomsday's first drop is twelve bars, three of a turn, a bar's pause,
  and the twelve again).

Doomsday now: 20-22 build, 23 hole, 24-35 drop, 36-38 chorus, 39 break, 40-51 drop, 52-55 chorus, 56-58 breakdown,
59-71 build, 72-79 drop. Its show: the riser, a bar of glimmer, the drop's storm at 24, a lift at 40, the breakdown's
night, a thirteen-bar riser with the centre row rising from the deck, the second drop at 72.

Over the library's 70 songs no other reading moved. Two wider cuts on the way did move others, and were narrowed for
it: a slam measured from the pause alone made a drop of a rock band coming back after a drum fill (The Black Mages'
Battle Theme, bar 14) and of the bass-out bar inside Becoming Insane's drop (155); a pre-drop below the song's level
remade J-E-N-O-V-A's opening. The bass stem comes in by 10 dB and more at some forty section starts in the library
that are no drop (a bass guitar entering after an intro or a breakdown), which is why the low end speaks only out
of a build at the song's own level.

Not built: Doomsday's breakdown has no beat grid (bar 57 is 25 s long; the tempo moves from 120 to 140 bpm across
it), so the camera holds its wide shot 52 s there, past the cap; and the turns of the drop's phrase (36-38, 52-55)
read as a chorus, a few bars of another look between the drop's.

Tests: `reading/reading.test.ts` (a synthetic song with two risers as loud as their drops: with the bass stripped,
the build, the hole, the drop, the drop going on after its turn, the build's top and the second drop; and the cases
that are none of it: the bass never leaving, a song with hardly any bass, a bass coming back weak, a quiet stretch
where the loudness speaks, a second drop without its kick, a turn of eight bars).

## The camera's longest hold (2026-11-17, on a branch for the owner's eye)

The owner, of Coldplay's Yellow: "on Yellow, the camera is static for like 2 minutes straight in the first half of the
song, we should look into that, that's TOO still, even for a slow song". From 0:44 to 2:52 its show sat on the wide
shot: a creep of 2 % of the way in, a creep of 12 % over 33 s and two cuts from the wide shot to the wide shot. Over the
library, 21 of 58 songs held one shot past 60 s (Clubbed to Death 209 s, Rooster 138 s, Yellow 127 s): nothing capped a
hold, and the turns (`TURNS`) only ever took a middle shot.

**The cap** (`library/emit.ts` `HOLD`, seconds): still and slow 45, mid 36, fast and frantic 30. A creep does not break a
hold, nor a cut to the shot in force: the picture is the same shot. A longer run on one of the house's shots (as framed,
turned, held wide by the floor, with the passage stretches, the crowd camera and the band's shots over it) is broken by
**turns**, the longest runs first:
- *where*: the latest downbeat that keeps the shot before it under the cap and a third of it at the least, a section's
  own or every fourth bar into one, the eighth preferred; none there (what a build, a landing or a design's stretch
  keeps fills the reach), the first downbeat after it;
- *how long*: the rest of that section or a phrase (`TURN_BARS`: eight bars, four at the least), never past the cap;
- *which angle*: the side, the aerial, the low or the reverse shot in the seed's order, then the middle one (the wide
  first where the run is another shot), never the last turn's again, where it frames the passage's light about as well
  as the shot it breaks (`framed`, as the turns between sections);
- *not over*: a build's push-in (its last section, or a long one's last eight bars: the push-in then leaves a bar after
  the turn's cut back), a landing's first four bars (a drop's first section, the passage after a build), a passage's
  own stretch (a beam design seen wide), a section whose treatment chose its camera; and not where it would take the wide shot under 41 % (`SPLIT.turns`, half the floor's
  room over the owner's 40 %);
- *cut in* as a band shot is (`bandShot`, after the band's shots): its own downbeat, back to the shot it left, a quiet
  song's cuts dissolving.

**A cut to the shot in force** (Yellow's wide at 1:51, from where a creep had taken it back to the shot's own place)
jumps along one line of sight, the stutter the owner ruled out between the wide and the middle shot: it dissolves over
`QUICK_DISSOLVE` where a creep had moved the camera, and stays as it was where nothing had.

Over the library (65 songs by then): one shot past 60 s in two songs, both with the wide shot at its floor (the
Seatbelts' Rain 65 s, its silent last seconds counted, and One 61 s), against 21 of 58; Clubbed to Death's longest 45 s,
Rooster's under it, Yellow's 44 s. Over the repo's songs at three seeds, the time held past the cap 137 s against 1132. A
run nothing can break is kept: the floor (Rain, One, the Phantom of the Opera's 60 s), a push-in and a design's stretch
back to back (Children's 58 s), long bars with no phrase downbeat in reach (2112's 57 s).

`holds: false` and `--no-holds` write the camera as before the cap (`generated.holds: false`); the rig's `?holds=0` asks
for it, and the player's compare switch is As built / Holds: before.

Tests: `rules/shots.test.ts` (the caps; the repo's songs at three seeds: the time past the cap a sixth of the switch's,
no hold past 1.75 caps, each turn a house angle of two to eight bars, never over a push-in or a landing, a push-in
leaving after a turn and never cut short by one; the switch), `rules/cuts.test.ts` (a cut to the shot in force dissolves
where a creep had moved the camera, and only there). 12 mutations in a scratch worktree, each red on the test meant for
it.

## A still picture travels (2026-11-21, committed 9d75f8f)

The owner, after the club, the band's wardrobe and the crowd in colour: "i think we still end up staying on wide shots
and such for too long. do some research into how an actual show would be filmed for a live performance? ... we don't
want to jump around TOO much so that we can still see the cool shows fully, but we also don't want to just sit on a
static camera for 20-30 seconds i don't think". The research (a report in the session's notes): a broadcast cuts every
3 to 4 s (Eurovision 2018), a music video every two bars or so; a director cuts to a camera that is already moving and
keeps a wide alive with a crane's or a dolly's slow move, not a locked frame; a long hold is a moving crane reveal or a
long-take film. Measured over the library (70 songs at three seeds, the code on main then): 4.2 cuts a minute, the wide
shot 51.5 % of the time, 606 wide shots held 20 s and more (a third of all the shows' time), 134 of them with no move at
all; the only move the camera had was the straight push along its line of sight (the picture grows 1.7 % a second);
the camera moved 34 % of the time, and a fifth of the time it stood still for 15 s and more. Of seven changes put to
them, the owner picked two ("Build 1 and 2"): shots that travel, and a cap on standing still with lower caps on a shot.

**The travel** (`library/emit.ts` `travelShots`, `STILL`, `TRAVEL`; the scene's tracks and cranes, `rig/scenes/README.md`
"cameras"). The wide shot runs 3.5 m either way along a dolly track across the back of the hall and rises 1.5 m on a
crane (3 m took it into the beams crossing over the crowd, near beams smearing across the lens); the aerial runs 8 m
either way (down or up, it met those beams or a truss); the side shot walks 7 m back along its balcony; the low shot
swings 3 m either way through the crowd. The look stays where the preset looks, so a run along the track swings the picture
round the rig (the trusses, the beams and the crowd's heads sliding past each other) and a crane tilts it; at every end
each still frames every emitter it frames from its own place. After every cut is in (the sections', the passages'
stretches, the crowd camera's, the band's shots, the turns), each picture on one of those presets, or on the middle shot,
is read for its still stretches: the time no move carries the camera a metre (`TRAVEL.faint`: a creep under it moves
nothing you can see, and gives way). A stretch past `STILL` seconds (still and slow 16, mid 14, fast and frantic 12) is
filled with moves of a phrase each (`TRAVEL.most` eight bars, `least` two), from a bar after its cut (`settle`) to a bar
before the next (`room`, so a cut moved onto the music keeps clear of it): along the track toward its farther end and up
or down the crane by turns (the seed picks which comes first), as far as the class's speed carries it in the move's bars
(`TRAVEL.speed`, m/s: still 0.25, slow 0.3, mid 0.45, fast 0.6, frantic 0.7; a quiet song drifts, a loud one swings
farther in a bar); the middle shot, which has neither, pushes in and back out. Each move names where the camera is on
all three (`toward`, `track`, `lift`), so a push after it keeps where it travelled. A bar longer than `TRAVEL.long` (4 s:
a beatless opening, a song's fading tail read as one bar, Hells Bells' first two, Rooster's last) is not spent settling
or making room, and a move may be one bar; a move to the show's end arrives on its last beat. The crowd camera, the
band's shots and the reverse shot have no track: they are short, and stay as they were.

**The caps** (`HOLD`): still and slow 30, mid 24, fast and frantic 20 s (were 45, 36 and 30: `HOLD_BEFORE`). A run past
them is broken by turns as before ("The camera's longest hold"); one nothing can break (a design seen wide, a push-in,
the wide shot's floor) now travels all through. `DRIVE` (12 s where the band drives a fast song) is as it was.

**The cut to the shot in force** dissolves quickly (`QUICK_DISSOLVE`) where the travel had taken the camera off the
shot's own place, as where a creep had pushed it: a jump along the track is the stutter the owner ruled out.

**Not over a design's own stretch** (a passage's `shots`: a big design carried by the roof's lasers seen from the wide
shot, the owner's of 2026-11-10, "we should time camera 1 to go with those when they are the main focus"). Its beams are
aimed for the wide shot's own place, every lit shaft 2.5 m from the lens at the least (`rig/src/generated.test.ts`):
with the wide shot 3.5 m along its track, Children's tent passed 0.9 m from it. So no move travels inside such a
stretch, and a run of moves before one in the same picture comes back to the shot's own place by its first bar (its
last move goes home, as fast as the camera may go in its bars, or the run makes none). The stretch stands still, as it
did before: In Da Club's weave and tent back to back hold the wide shot still for 32 s.

**A move that arrives as a cut lands** goes before the cut in the sheet: the rig plays the camera's cues of one moment in
the sheet's order, and a move after the cut would carry the new shot to the old one's place.

Over the library (70 songs, three seeds), against the switch off: 4.6 cuts a minute (4.2); the wide shot 49 % of the time
(51.5; the floor of 40 % as it was), the closest shots 4.2 % (4.2); the camera moving 43 % of the time (34); wide shots
held 20 s and more 459 (606), 23 % of the time (32); time standing still 15 s and more 5.7 % (19.7), nearly all of it a
design's own stretch; outside those, no still stretch past STILL on a shot that travels. The longest still stretch 38 s
(51), designs back to back; besides the designs, the reverse shot (no track), the crowd camera's phrase and a band shot
over long bars stand still past STILL, up to 21 s, in 22 of 210 shows.

**Cost** (the headless bench, 1440p, the finest grid, Sandstorm's drop, bars 107-110, each camera held, one round; GPU
a frame, mean): the wide shot 8.13 ms at its own place, 8.28 at its track's left end, 8.78 at its right end 1.5 m up;
the aerial 9.43 at its own place, 8.83 and 8.51 at its track's ends; the side shot 7.64, and 7.56 7 m back; the low
shot 8.23, and 8.10 3 m left. The show as played, bars 76-80 where the wide shot cranes up: 9.14 ms with the travel,
8.97 without (the crowd's draw order is re-sorted each time the camera has moved half a metre). Every row inside the
12-13 ms budget; the slowest frames (95th percentile) 11.5 ms, the aerial at its own place, as before.
(`.claude/keep/bench_travel.mjs`; the page's `?cam=<preset>&camtrack=&camlift=` holds a camera where it travels.)

`travel: false` and `--no-travel` write the camera as before (`generated.travel: false`); the rig's `?travel=0` asks for
it, and the player's compare switch is As built / Camera: before.

Tests: `rules/shots.test.ts` (`travelShots` on its own: the moves, their phrases, their kinds by turns, their reach, a
faint creep giving way and a visible one parting the stretch, the middle shot's push, the crowd's shot left, a quiet
song drifting, the show's end; the repo's songs at three seeds: no still stretch past `STILL` on a shot that travels,
every move on its track and crane and inside its class's speed and none inside a design's own stretch, each such
stretch entered on the shot's own place, a cut to the shot in force from where it travelled dissolving, a third less
still time than without (a design's stretch not counted), the switch; the caps, a shot past 1.75 caps travelling all through;
every creep inside the rig's camera speed with the travel's metres counted), `rig/src/cues.test.ts` (where a move along
the track and up the crane lands, a push keeping it, a cut landing where it names), `rig/src/hall.test.ts` (every
camera clear of the club and inside the hall wherever it travels, the side camera on its balcony all along its track),
`rig/src/scene-loader.test.ts` (a track's two ends, a crane's metres).

## A cutaway comes back somewhere new (2026-11-21, committed 71d2af4)

The fourth of the seven camera proposals of 2026-11-21 (the owner: "lets do 4 next, come back somewhere new"). A
director uses a cutaway to change the angle: back from the band, the crowd or a turn, the camera goes to another of the
house's shots, not straight back to the one it left. On main then, 793 of 1558 returns after a cutaway (70 songs at
three seeds) went back to the shot they left, 601 of them to the wide one, which then held again; 31 % of all cuts went
back to the shot two before.

**The rule** (`library/emit.ts` `returnSomewhereNew`, `RETURNS`), every cut in, before the travel. A return is a cut
back (`back to the ...`) after a band shot, the crowd camera's phrase or a turn. It goes somewhere new where its picture
runs `RETURNS.least` (four) bars and more, carries no place of the shot's own (a landing's roll; a build's push-in or a
landing's pull-back on the shot it left before the next cut) and crosses no big design's own stretch (aimed for the
shot it left). The new shot is one of `RETURNS.angles` (the aerial, the side, the low, the wide and the middle shots) in
the seed's order: never the one it left, nor its line of sight (the wide and the middle shots, `HEAD_ON`), the cutaway's,
the next cut's or the last return's; framing the light at least as well as a turn must (`framed`, through `frameAt`); and
never taking the wide shot under 41 % of the song (`SPLIT.turns`). The returns are taken in the song's order, so a
return whose shot before the cutaway has gone somewhere new itself is new already and is left. The shot it left's own
creeps in the picture go, and the new shot travels on its own (`travelShots`). A return from a design's own stretch is
no cutaway's and goes back as before. No cut is added or taken away: the same cuts, another angle.

Over the library (70 songs, three seeds), against the switch off: back to the shot it left 495 times (793), 445 of them
to the wide shot (601); the cuts going back to the shot two before 23 % (31); the wide shot 46.6 % of the time (49.1,
the least of any show 40.3 %), the aerial 9.9 % (8.2), the side 9.0 % (8.0); wide shots held 20 s and more 437 (459);
4.6 cuts a minute, as before. The rest stay where nothing else frames the light as well (the wide shot is the only one
with the house's trusses in it), at the floor, over a landing or a design, or where the next section's own cut came
first.

`returns: false` and `--no-returns` write a cutaway's cut back to the shot it left (`generated.returns: false`); the rig's
`?returns=0` asks for it, and the player's compare switch is As built / Returns: before / Camera: before (both off).

Tests: `rules/shots.test.ts` (`returnSomewhereNew` on its own: back from the singer's close shot, a turn and the crowd's
phrase somewhere new; where it stays: three bars, a landing's roll, a pull-back, a push-in, a design's stretch, nothing
else framing the light, the wide shot's floor, back from a design's stretch; the repo's songs at three seeds: back to
the shot it left two thirds as often at the most, each return somewhere new one of the angles and none of the shots
around it, over no design, no cut more or less, the switch).

## The corners, the release, the glimpses (2026-11-21, in the checkout for the owner's eye, not committed)

The last three of the seven camera proposals (the owner: "i think we still have some room for the remaining edits,
skipping 3"; the third, a cut on every phrase inside long sections, was left: it adds the most cuts, against "we don't
want to jump around TOO much", and the travel already answers long sections).

**The balcony's corners** (proposal 7; `library/emit.ts` `WIDE`, `CORNERS`, `MIRROR`; the scene's `corner-left` and
`corner-right`). Two whole-rig angles from the side balconies near the back, across the crowd to the rig at
three-quarters through a long lens (38 degrees): each frames every emitter the wide shot frames, and walks 4.5 m back
along its balcony (the travel). A wider lens left the rig small with half the picture the hall's dark side; nearer the
stage they came too close to the side shot's line. They count with the wide shot for its floor (`WIDE`: the owner's
"wide at least 40 %" was said when the wide one was the only shot of the whole rig); they take every other wide section
the reverse shot does not (where they frame its light as well), and they are turns and returns. A cut from one corner
to the other flips the room: never (`MIRROR`; a turn or a return does not take the mirror of the shot before or after
it). GPU at 1440p, Sandstorm's drop: the corners 7.89 to 8.12 ms against the wide shot's 8.43.

**Build and release** (proposal 6). Most builds already tighten (99 of 111 push in, 72 end on the DJ's or the
drummer's fill); what they lacked was the release. *The reveal* (`REVEAL`, travelShots `reveal`): once a drop's landing
has pulled back, the camera goes on up its crane and out along its track over the next phrase, however short the
stretch (51 of 168 drops at three seeds: the rest land on a design's own stretch, on the crowd camera, or on a shot
that does not travel). *The snap* (`rules/shots.ts` `SHOTS.snap`): a build of eight bars and more in a mid, fast or
frantic song (`SNAP_CLASSES`: a ballad's build stays on its push-in) that no one's fill ends has its last two bars from
the pit, looking up at the rig: the cuts quicken into the drop (21 at three seeds; Hells Bells' 11-12 and Too Close's
78-79 among them, where the drummer's close shot was dropped on 2026-11-19 as "not super exciting": the pit shows the
stage and the rig, not one player). The tighter cap where the band drives was not widened to loud electronic passages:
with the lower caps and the travel, the long holds left are designs and outros.

**The glimpses** (proposal 5; `rules/shots.ts`, moment 8). Two bars each, the least wanted band moments, inside the same
budgets and spacing: a chorus's second phrase on the singer, close or from the pit by turns (its first phrase is the
lights'); and where the lead leads in the voice's rest, out of a solo or a lick (the lights' own statements), its
player close. None in a song's first eight bars (a show opens on the whole stage). And never the whole rig's shots
under the owner's 40 % for one (`glimpseFloor`): on the cuts as they stand, the latest glimpse goes, a section's
downbeat it took given back (a band shot cut in takes the bar before it or runs on a bar after it, which the plan's own
count does not see: Losing My Religion at one seed came to 36.8 %).

Over the library (70 songs at three seeds), against the camera of the morning (main at cc06943): 5.0 cuts a minute
(4.2); the camera moving 42 % of the time (34); still 15 s and more 6.4 % (19.7, nearly all of it now a design's own
stretch); the whole rig's shots held 20 s and more 414 (606), 18.7 % of the time (31.7); a cut back to the shot two
before 15 % of cuts (29); ten shots a show (eight). The wide shot 35.4 %, the corners 17.7 %, the low 11.2, the middle
8.5, the aerial 6.6, the side 6.5; the closest shots 5.4 % (4.2).

**No move faster than the camera** (`fitSpeed`, after the travel): a move that asks for more travel than the camera's
speed allows since it last arrived goes as far as it can, the same way (the rig had started such a move sooner and,
with no room before it, warned: a build's push-in on a corner cut short by the drummer's close shot, Amaranth at two
seeds); and a creep the rig lengthens ends the still stretch before it there, so the travel leaves it its room.

**The show opens on the wide shot** (the owner, having watched: "yes, keep the first section on the wide"). With the
corners, 22 of the library's 57 shows opened on one. A generated show's first section is the wide shot whatever its
look asks (a treatment's own camera choice aside), is never turned, and no band shot comes in a song's first four bars
(`SHOTS.open`; In Da Club had opened on the singer from the pit, its verse sung from bar 0): all 57 open on it.

Switches: `corners`, `reveal`, `snap`, `glimpses` (`&<word>=0`, `--no-<word>`); the player's compare button is As built
/ Corners: off / Release: off (`&reveal=0&snap=0`) / Glimpses: off / Camera: before (the day's six off).

Tests: `rules/shots.test.ts` (the reveal on its own and over the repo's songs, right after a landing's pull-back; the
snap where no fill ends a build, not under eight bars, not a DJ's; the corners as sections, turns and returns, never
cut to each other, counted with the wide shot; the glimpses, a chorus's and a riff's, none in the first bars, none in a
lick, the floor giving a section's downbeat back), `rig/src/hall.test.ts` (the corners on their balconies at an eye's
height all along their tracks), `rig/src/scene-loader.test.ts`.

## The motion pass: how the notes move (2026-11-21, in the checkout for the owner's eye, not committed)

The owner, of the lasers that play a song's parts: "it looks pretty good, but i think we could make it better. lets
look at the way it plays the melody (guitar/piano/etc) and the vocals, and give me some suggestions on improvements to
the motion". Eight were put to them, each with what was measured; their answers, one by one:

| | the suggestion | the owner |
|---|---|---|
| melody 1 | the stepping beam steps the way the tune moves | "good observation, what if we did something like... figure out the range of notes over the course of the section and then it moves left to right an amount proportional to the pitch change relative to the total pitch range?" |
| melody 2 | the leftover flicker (a deck stepping on a fast lead) | "explore this" |
| melody 3 | joined notes slide | "tell me more about the fix"; then, told more, "lets look at the slide?" (built as `slide`) |
| melody 4 | a phrase gets its place | "sounds like something to fix, but will need my eyes to judge" |
| vocals 1 | the voice's everyday line, held and sliding on both top fans | "worth fixing" |
| vocals 2 | the heads' glide with the tide's last motion | "worth looking, and if we still have a little look ahead, that's probably good?" |
| vocals 3 | the bloom's pairs fade in and out | "sounds worth a look" |
| vocals 4 | the halo's size follows the tune (two motions at once on one ring) | "the halo can be an exception to some rules" |

Seven are written, each a switch (`library/types.ts` `MOVES`, `Song.moves`): `voiceline`, `contour`, `stepline`,
`phrases`, `lean`, `petals`, `breath`. They sit on top of the line and the figures: a show asked for without either
is written without the moves, so `line: false` and `figures: false` keep their references. An eighth, `heard`, came
of the owner's first watch ("A part as it is heard", below), and a ninth, `slide`, is melody 3 ("The slide", below).

**What was measured first** (a throwaway judge over 24 songs' generated shows, the repo's twelve and twelve of the
library; the rig's own evaluation, note by note of each part's line: where the newest note's light is against where
the note before's was). A laser played a melody part for 2,516 s and the voice for 1,670 s:

- 71 % of the melody's time was a beam stepping along a fan one place a note in a fixed order (a part that repeats
  its notes is played "by time"). When the tune changed pitch the light went the tune's way 31 % of the time and
  against it 31 % (the rest: both ways at once on a mirrored pair 22 %, another projector 15 %).
- 80 % of the voice's time was a beam a note on a row laid out as one keyboard, mostly the two projectors on the
  high truss, 14 m apart: 18 % of its pitch steps jumped to the other projector (Sk8er Boi 35 %, Losing My Religion
  44 %), and for 26 % of the time a note was being sung its beam had already faded out (Amaranth 46 %).
- The heads' glide followed the pitch overall (r 0.62 to 0.95 by song) and stood still 39 % of its time; of the
  voice's clear steps (two semitones and more) it moved with 28 % in the beat after and against 40 %.
- `rig/scripts/stabs.ts` over the 72 songs: 49 of 511 passages where a laser plays a melody part flashed over ten
  times a second with a beam up under 200 ms; 18 of them were `breakdown.night` (Sandstorm's bars 58 to 71: 36
  flashes a second, each up 110 ms).

### The steps go the tune's way (`contour`)

The owner's own rule for the size of a step. A beam that steps on a pitched part's notes (the keys by time,
`partMask`; a fast part by time, `fastMask`; the `keys` programme by time; the `beam-step` programme on a pitched
lane) is written as the rig's contour (`{ pattern: "chase", follow, contour: true, line: true }`; `rig/README.md`,
"The motion pass's words"): the first note of the section stands where its pitch is in the range the part plays over
that section, every note after it moves the beam right as the tune rises and left as it falls, as far along the fan
as the step is of that range, a beam at the least. A repeated note has no step to be proportional to and would light
the beam before's again (the owner on Losing My Religion, 2026-11-08: the same beams flaring over and over), so it
goes one beam on the way the tune last went. The range is the rig's to read (the notes of the stretch the mask plays
over, an octave at the least), so the planner says only that the beam walks. On the part's line: a chord is one step.

### A fast lead under a stepping deck (`stepline`)

What the exploring found: the flicker is not stacked notes (the rig folds a chord into one hit) but a beam stepping
on every note of a fast riff on every projector of the deck at once. Two places wrote it, both through the
`beam-step` programme on the lead's lane where the kick is out: `breakdown.night` ("the lead's echo walks one dim beam
along the deck") and a backing mount of `laserMotion`. Where the lead's line is fast over those bars (`fastLine`):
the breakdown's deck plays it as a fast part is played everywhere else (the `keys` programme by time: its line on
one projector at a time); a backing fan steps on the beat (`rate: 1`), since a backing mount is not the part's own.
A lead that is not fast keeps its stepping beam (One's breakdown).

### A phrase on one projector (`phrases`)

The projector that plays a part changed on a count: every beat, half or quarter for a part by time (`stabChase`, in
orders that included a random one), every bar or two for a fast line (`walkChase`). Now a part's phrases
(`song.ts` `phrasesIn`): a breath starts one (a gap between two of its line's notes of a beat and twice its usual
gap), none is under a bar, and a line that never rests is cut on the bar lines every two bars in the busy classes
and every four in the quiet ones (`PHRASE`). Each phrase stays on one projector and the next is its neighbour's,
there and back along the row (`phraseChases`: a member chase a phrase, standing on its place of the walk, the rig's
`start`). Where: a look's keys and the `keys` programme (`Frag.stabs`) and the lead's layer (`layer.keys`). A solo's
figures keep their own walk (the owner's figures of 2026-11-12), and the floor's stabs of a solo that is not fast.
Not built: a new pose for the fan in the rest between two phrases (the other half of the suggestion).

### The voice's line (`voiceline`)

`song.ts` `voiceLineMask`, `VOICE_LINE`. Wherever a look or the voice's layer gives a laser the voice's keys
(`keys: "voice"`), outside the vocal designs: the whole range on each projector's own fan, every projector of the
mount showing the note (two beams side by side from the high truss, five from the stage's row), one beam held while
the note is sung, sliding to the next note's place (about two thirds of the way in a fifth of a second), a note held
past two beats opening two beams to each side, each new note a small lift (it comes in whole and settles three
tenths under). It is the ribbon's vocabulary on one mount, thin. The mount stands as the line's fan (16 beams over
28 degrees, the projectors side by side: the keyboard formation's ten degrees would make a tone one degree). The
voice is never played by time and never handed round the row. The levels are what they were (`PART_LEVEL`, the
looks' own).

### The heads' glide goes with the notes (`lean`)

`library/follow.ts` `followLine` is the tide's last motion (commit a52be34: an eased arrival, a turn through a rest,
a held note a slow swell and not a stop), kept as a module for what moves with the voice. `rules/voice.ts` `LEAN` is
that motion with a look ahead of 0.9 s (the tide's was 0.6; between 0.6 and 1.2 the measures below barely move, so
the longer one stands, for the owner's "a little look ahead"). The glide's reach is what it was (8 degrees of pan,
5 of tilt at the ends of the voice's range); its top speed is 0.35 of the range a second (2.8 and 1.75 degrees a
second, where it went 2.5 to 3.5 on both).

### The bloom's pairs fade (`petals`) and the halo breathes (`breath`)

`library/vocals.ts`. The bloom's `set` masks carry `fade_in` 0.25 and `fade_out` 1 (beats): a pair a note brings in
comes up over a quarter of a beat, a pair the fold drops goes out over a beat. The halo's ring carries a path on the
rig's new `ring` channel: the follower's place in the voice's range times four degrees, on top of the phrase's own
size (8 to 18), from the pose's arrival and back to the phrase's size before the passage's last bar (the halo still
makes no move there). The ring turns and changes size at once: the owner's exception.

### A part as it is heard (`heard`)

The owner, having watched the seven: "this is definitely looking much better. one small note though. sometimes the
notes detect a small pitch change when a note is leaving, but it's not really another note, just a bit of a
bend/fade type thing, so it causes the melody lasers to be a little over active. the first 20 bars of Rain are a
good example if we can take a look and see if you can see what i'm describing in the lanes."

**What the lanes show.** Rain's lead is the `other` lane (its organ). Its line is a note a beat, 0.8 s long at a
loudness of 0.5 to 0.7; between those the lane holds notes of 0.1 to 0.3 s at 0.25 to 0.45, begun while the long one
still sounds: on its own pitch (a note struck again inside itself), a step from it, or octaves away. In bars 0 to 20
they are 108 of the 322 notes of its line. The opening plays the lead by pitch on one fan over the 50 semitones the
lane spans there, so each of them threw the beam across the fan between two notes of the tune.

**The rule** (`reading/signal.ts` `heardNotes`, `HEARD`). A note is part of another's sounding, and not a note of its
own, where it is short (0.35 s at the most, and half its host's length at the most) and weak (four fifths of its
host's loudness at the most); its host is the loudest of the notes that began before it (not with it: a chord's soft
note is the chord's) and still sound as it starts, or stopped no more than 60 ms before. Such a note is dropped;
where it is also a bend (within a tone of the host, as the host ends) the host lasts as long as it did.

**It needs the lane's loudness, and one lane has it.** Of the four pitched lanes the lasers play, only `other`
carries a loudness for each note; the guitar's, the piano's and the voice's notes are all written at 1. There a
short note a step away as a long one ends is as often a real passing note as a bend (Someone Like You's verse steps
down through one, and a rule on pitch and length alone dropped it), so those three lanes are left as transcribed.
Over the 70 analysed songs: 16,695 of the `other` lane's 121,890 line notes (13.7 %; Rain 31 %, At Least We Tried
28 %, My Immortal 26 %, A Way Away 22 %), none of any other lane's.

**Where it applies.** What a part is played from and counted on: `song.ts` `lineNotes` (a part's speed, its phrases,
a solo's peak) and the rig's masks (the sheet says `heard: true`; `rig/README.md`). The reading's own detectors read
the lanes as they were (the sections, the solos, the licks and the classes do not move), and so do the vocal
designs, the wall and the players' hands. Of the repo's twelve shows two change (Sk8er Boi, whose break is in
`other`, and Blackstar); the ten others gain the sheet's word and nothing else.

**Measured** (`rig/scripts/stabs.ts`, Rain's opening, bars 0 to 10): the notes the lead's lasers play 2.7 a second
before and 1.8 after, beams coming up 9.7 a second and 5.0, a beam up 580 ms and 920. A long note is no longer cut
short by a ghost, so the figures' swell (a held note opens the fan) is seen a little more often.

### The slide (`slide`)

The owner, having watched the others: "that looks better ... repeats look okay so far, and lets look at the slide?".
What was put to them: where a note runs straight into the next, the light runs across the beams in between, so a
legato line reads as one beam moving; notes with air between them stay as separate stabs; not on piano arpeggios,
chords, big leaps, or runs that already glide.

**What the lanes allow.** A note's end does not say whether it was played joined: the transcription writes 83 % of a
guitar's pitch steps and 72 % of a piano's with the note running right up to the next one's start, 14 % and 25 %
overlapping it, and 2 % with a break (over the 70 analysed songs, on the line as the lasers play it). The `other`
lane, which carries loudness, is the one with breaks in it (9 %). So the rule cannot tell a legato phrase from a
picked one in the guitar or the piano; it takes what can be told: the step's size and how the bar is played.

**The rule** (the rig's `SLIDE`, `rig/README.md`, "The motion pass's words"; the sheet says `slide: true`). A note
slides in where it starts no more than 60 ms after the note before it ends (which screens out the real breaks), a
semitone to a fourth from it (a leap still jumps), and its bar is not read as chords or an arpeggio (the sheet's
`playing`, the note patterns'). Its light leaves the note before's place and travels to its own, quick to leave and
gentle to arrive, in 0.2 s or six tenths of the time from the note before or to the note after, whichever is
shortest, so it has always arrived before the next note sets off (first 0.12 s and four tenths; the owner, having
watched it: "lengthen the slide a bit, it's too subtle"); the beams it passes glow faintly and go out as it
arrives. Where: every mask that plays a part's line note by note (a contour, one fan's keys); not a mask that glides
already (the fastest runs, the voice's line, the ribbon), not the keys that play a lane's own notes, chords and all
(a slow part by pitch across the row).

**Measured** (twelve songs' generated shows, the parts played as a line note by note): 735 of 5,007 pitch steps slide
(15 %; Wonderboy 35 %, One 27 %, Children 22 %, According to You 21 %, Rain 16 %, Someone Like You 3 %, Sultans of
Swing 1 %), a slide lasting 90 ms at the median (35 ms at the tenth percentile: a fast line's slide is a smear, not a
journey; 60 and 23 as first cut, before the owner's "too subtle"); beams coming up a second on the lasers that play a
part 4.7 without and 4.8 with (Wonderboy 3.6 and 4.7).

### A guitar's picking (`picking`)

The owner, 2026-11-21, with a tab of Wonderboy's first verse: "i think we're still getting some extra notes in the lane
for some melodies. can you take a look at the guitar lane for wonder boy vs the tabs"; then, of what was found: "lets
do a test in a few songs with a lot of guitar picking. its not as big a deal in songs with piano i don't think".

**What the tab showed.** The tab is one guitar picking a two-bar pattern a string at a time (D bar: D3 F#4 D4 A3, F#4
hammered to G4 and pulled off, A3 D4; B-flat bar: A#3, F4 pulled off to E4, D4 A#3, the same again, A#3 D4). Where the
map's guitar lane plays it alone (viewer bars 1, 2 and 9 to 12) it has the tab's notes on time, within about 30 ms, and
fewer notes than the tab, not more (the quick hammer-ons and pull-offs are missed). What it adds are notes stacked on a
picked one: bar 1's A4 over the open D string is the string's third harmonic (3 x 147 Hz = 440 Hz), and from bar 3 to
bar 8 three to six notes sit on most eighths (strings left ringing written as struck again, a second guitar's strum).
A line took a stack's top (`lineOf`), so on those beats it played the ringing A4 and not the picked D3; keys that play
a lane's own notes lit a beam for every note of a stack.

**The rule** (`reading/signal.ts` `pickedNotes`, `PICKED`, `PICKED_LANES`: the guitar's lane only). A bar is picked
where it has six onsets and more, three and more of them single notes; there a stack is its lowest note, struck where
the stack is (the line's onsets are as they were), unless it reaches more than an octave below the bar's lowest single
note: that is a chord under the picking, as Losing My Religion's strum on the downbeat under the mandolin's line, and
it is left whole. A bar of chords is left as it is. The planner counts a part's line on it (`lineNotes`) and the rig
plays it (`lineLane`, `heardLane`: the line, and keys that play the lane's own notes); `heard` runs after it.

**Against the tab** (Wonderboy, eight bars of eighths, 64 places): a stack's lowest is the picked note 56 times, its
top 50; where the guitar picks alone 44 of 48 (42), under the chords of bars 3 and 4 12 of 16 (8).

**Measured** (the guitar lane; its picked bars):

| song | picked bars | notes dropped | line notes moved | line's mean step, before > after (semitones) | steps of an octave and more |
|---|---|---|---|---|---|
| Wonderboy | 25 of 103 | 127 (4 %) | 45 of 810 | 4.3 > 5.5 | 6 > 16 % |
| Dream On | 28 of 87 | 349 (13 %) | 140 of 732 | 5.6 > 6.1 | 5 > 21 % |
| Mmm Mmm Mmm Mmm | 36 of 90 | 217 (10 %) | 139 of 727 | 8.6 > 6.4 | 27 > 15 % |
| Hells Bells | 47 of 134 | 179 (8 %) | 123 of 924 | 7.5 > 5.7 | 35 > 26 % |
| Rebel Yell | 51 of 198 | 380 (15 %) | 148 of 1020 | 8.0 > 2.5 | 28 > 11 % |
| One | 172 of 261 | 529 (15 %) | 367 of 2192 | 5.2 > 5.4 | 16 > 14 % |
| Losing My Religion | 15 of 138 | 2 (0 %) | 2 of 964 | 0.6 > 0.8 | 0 > 2 % |

Where the lane is played note by note by pitch (Mmm Mmm Mmm Mmm's intro and first verse, `guitar~heard`), its bars
light 7 to 9 notes where they lit 13 to 17. Where it is played as a line, the onsets are the same and the place each
lands moves: a fingerpicked pattern's bass note on the downbeat comes back (Wonderboy's and Dream On's lines leap more,
the bass under the treble, as the tab has it); a riff of a pedal and chord stabs keeps to the pedal (Rebel Yell). In
Dream On's bars 13 to 21 the line now steps F4 to C4 and back where it leapt G#4 to C4, a step the slide takes (the
stabs script counts a slide's travel as flashes: 39 a bar became 100 there, the beam moving one place and back where it
hopped four).

**The switch**: `picking` (`--no-picking`, `&picking=0`); the sheet says `picking: true`. The player's compare button
(**O**): "As built" and "Picking: before". Not yet watched. Tests: `rules/motion-pass.test.ts` (the rule on made-up
bars: a harmonic, ringing strings, a chord's bar, a bar of few notes, a chord under the picking, an early note; One's
and Losing My Religion's lanes; the sheet's word; the planner's line follows the switch, the piano's does not) and
`rig/src/motion-pass.test.ts` (One's line and keys picked, heard or not, another lane and a sheet that does not ask
left alone, a cut stack lighting fewer beams on the fan).

### Measured after

The same judge, the same 24 songs, their own seeds:

| | before | after |
|---|---|---|
| a stepping beam, on a pitch step: the tune's way / against it / both ways / another projector | 31 / 31 / 22 / 15 % | 92 / 1 / 2 / 4 % |
| the voice: a pitch step lands on the row's other projector | 18 % | none |
| the voice: its beam gone while the note is still sung | 26 % of the sung time | none |
| the heads' glide: standing still | 39 % | 14 % |
| the heads' glide: with the voice's clear steps / against them (the beat after) | 28 / 40 % | 53 / 25 % |
| the heads' glide: dead stops a minute | 0.8 | 0.2 |
| (72 songs) passages flashing over ten a second, a beam up under 200 ms | 49 of 511 | 10 of 488 |
| (72 songs) the time a laser playing a part flashes over ten a second | 25 % | 10 % |

The ten that are left are one to six bars each (2112's instrumentals, a bar of J-E-N-O-V-A's verse, Blackstar's
instrumental at 16). Every library song's show builds as it did: 7 of 114 (57 songs at seeds 0 and 7) carry laser
slew warnings, the same 7 with the moves and without (they are older than this pass).

### The switches

`generateShow(map, { voiceline: false })` and the eight others, `--no-<move>` on the rules' command line, `&<move>=0`
on the rig page (`rig/src/planner-switches.ts`); a show written without one is stamped `generated.<move>: false`.
With all nine off a show is the show of before, byte for byte: checked against the planner as committed (85e952a)
on 24 songs at two seeds, 48 of 48. The player's compare button (**O**) goes round ten places: as built, the whole
pass off, and one move off at a time (the bloom and the halo together; "Ghost notes: before" is `heard`, "Slide:
off" is `slide`).

### Not judged, and not built

The owner on the first seven, 2026-11-21: "this is definitely looking much better", with the one note `heard`
answers; `heard` itself has not been watched. Every
value (the line's slide, its lift, the fades, the breath's four degrees, the phrase's lengths) is a first value for
the owner's eye. Not built: the fan's new pose between phrases, the contour for a lick's line (`rules/licks.ts` steps it across the fan
and back, as judged). The tours that changed are written again (`library-showcase-house`, `library-develop-house`,
`library-vocals-house`).

Tests: `rules/motion-pass.test.ts` (the switches and their references; the voice's line wherever a laser plays the
voice; the contour on every stepping mask of a pitched part; the deck's fast lead; the phrases on made-up bars and
in three shows; the follower's travel and the glide's cues; the bloom's fades and the halo's breath) and
`rig/src/motion-pass.test.ts` (the contour's walk, the contour on One's solo, a set's fades, a held key's lift and a
swell's reach, a member chase's start, a shape on the ring); the glide's old test now holds both paths
(`rules.test.ts`); the vocal designs' judge counts what a fading bloom is heading for and reads the halo's size from
its cues (`rig/scripts/vocals.ts`); and for `heard`, the rule on made-up notes, the line the planner counts on, the
sheet's word, and the rig's masks on Losing My Religion's `other` lane; and for `slide`, its timing, the slide on a
contour and on one fan's keys through One's lead at bar 85 (on its way, not there yet, arrived as the jump), a leap,
a break (Losing My Religion's `other` lane), a chord's bar, a gliding mask and a lane's own notes keeping the jump,
and the sheet's word. Planner 248, rig 466, both type-check; 59 mutations (13 of them `heard`'s, 9 the slide's),
each put back after its run, each red on the test meant for it (two more, a contour left set on a keys mask and the
slide asked of a mask that glides, change nothing the rig draws).

## Stand-ins: a light plays on through its part's rests (`rests`, 2026-11-21)

The owner, of Becoming Insane: "in the first couple minutes, there seem to be a lot of sounds/notes that are basically
ignored by the show, and i'm wondering if that's from the Other lane, or something like that where because the music
is complicated with lots of different kinds of sounds, it doesn't gets ruled out by one of our rules?"; then "lets do
the survey. large changes aren't a deal breaker, cause it could be an improvement, but we should identify them all
first"; and of the survey's causes, the first to fix: a light following a lane that is silent there.

**The survey** (a throwaway judge over 70 songs' generated shows, the library's 57 and the repo's 13, default seeds;
a bar counts where the melodic lanes, guitar, piano, other and the voice, play a note a beat and more; it is left
unfollowed where no fixture follows a melodic lane that has notes in that bar). The melody plays 19,537 s; 3,974 s
(20 %) were unfollowed: still songs 1 %, slow 7 %, mid 26 %, fast 28 %, frantic 45 % (J-E-N-O-V-A 57 %, Sandstorm 53,
Becoming Insane 52, Children 52, Another Woman 51, Extreme Ways 49, Doomsday 49, Hells Bells 45). Six causes, one bar
often several: only the kit followed (3,490 s, 51 songs), the `other` lane playing and not the lead (2,931, 38), a
follow on a lane silent there (1,678, 42), the lead leading by the reading and its look playing no melody (1,657, 33),
the lead's repeat rule (`reading/lead.ts`, 736, 24), the voice singing unfollowed (716, 23). By look, the share of its
melody time unfollowed: drop.strobe 79 %, drop.everything 76, build.riser 72, verse.strip 57, break.drums 52,
chorus.lift 48. And over every bar, not only the unfollowed ones, a fixture followed a lane with no hit for two bars
and more for 5,240 s: most of it the voice (its line on the lasers dark through the singer's rests, about 2,000 s; its
pulses and chases), then the kit (a snare pulse in a build with no snare, the hats' pulse, the kick's chase) and a
chase on a lead whose lane is empty there.

**The rule** (`rules/rests.ts` `withRests`, after the show is written; the rig's `REST`, `restsOf`, `restLane`).
Every follow the sheet writes (a laser's keys or its chase, a pulse, an accent, a chase) carries its stand-ins,
`rest`: the lead, the voice, the other pitched parts by how many notes they hold, and the kit (kick, snare, hats)
last where the follow does not walk a tune (a keys mask, a `contour` or a `line` takes pitched parts alone). The rig
finds the lane's rests, two bars and more from a note's end (or a hit) to the next, before its first and after its
last, and in each the first stand-in that plays there at a note a bar and more drives the light, from half a beat
into the rest to half a beat before the lane comes back; where the light plays notes by pitch, the stand-in's notes
are put in the lane's own range (each lane's 5th to 95th percentile), so they fall on the same beams. A stand-in is
read as the lane is (its line, as heard, as picked). A follow that already says `rest` keeps it: the vocal designs'
(the ribbon, the bloom, the halo; `library/vocals.ts`) say `rest: false`, the voice's own, resting with the singer.

**Measured after** (the same judge; a lane with stand-ins counted as the part whose hits it plays in the bar): the
silent follows of two bars and more 5,240 s to 732 s; the melody unfollowed 3,974 s (20 %) to 518 s (3 %): still 0 %,
slow 1 %, mid 4 %, fast 2 %, frantic 10 %; Sandstorm 53 % to 0, J-E-N-O-V-A 57 to 3, 2112 27 to 3, Becoming Insane 52
to 15, Children 52 to 12, Hells Bells 45 to 6. The other causes shrank with it, because they were bars where a light
on the voice sat dark: the drops' and the choruses' voice lights now play the lead through the singer's rests. Left:
Doomsday 26 %, Becoming Insane 15, Too Close 12, Children 12; by look build.riser 104 s, moment.breath 50, verse.strip
49, chorus.lift 42.

**The switch**: `rests` (`generateShow(map, { rests: false })`, `--no-rests`, `&rests=0`); a show written without it
is stamped `generated.rests: false` and is the show of before but for the stand-ins. The player's compare button (**O**):
"As built" and "Stand-ins: before". Not yet watched. Tests: `rules/rests.test.ts` (the order; every follow of three
shows carries them, pitched where it plays a tune; off, none and the stamp; the switch changes nothing else; a made-up
sheet) and `rig/src/rests.test.ts` (Becoming Insane's snare rests; a snare pulse driven by the build's guitar and by
the snare where it plays, a stand-in the map has not dropped; the voice's line with the lead's in its rests, in the
voice's range).

## The lead handed over (`handover`, 2026-11-21)

The owner, having watched the stand-ins: "yeah, its looking better, but take a look at 50-55 in becoming insane, there's
a lot going on in the melody that i think would be fun to capture in the show some how, that we still don't. can you
see what's different about that part?"; then "Survey first"; then "Build it".

**What was different.** From bar 49 the `guitar` lane, the song's lead (`reading/lead.ts` reads one for the whole song),
is one chord, A2 E3 G4 B4, struck four to eight times a bar; a synth riff comes in in `other`, sixteenths, a low A3
under B4, E4 and G4, 7 to 13 onsets a bar where it had 1 to 3, its stem 20 dB louder from bar 49. The show played the
lead and the voice: through bars 49 to 64 the kick alone (the chord had run eight bars under the kit, so the repeat rule
took it off too, and the kick never rests, so no stand-in came in).

**The survey** (70 songs, the reading's sections with the voice out, 7,731 s; a throwaway judge). Pitch motion alone
flagged most of the library (`other`'s transcribed line jumps on pads and strums too); the case as found: the song's
lead stuck (its line in under 30 % of the bars, or moving on under 30 % of its steps) while another part plays in 60 %
and more of the bars, a note a beat and more, moving on half its steps, its stem within 6 dB of the loudest pitched
stem, and the show not following it: 1,125 s (15 % of the voice-out time) in 34 songs, nearly all `other` (2112 135 s,
Sultans of Swing 103, Armin van Buuren 98, Enter Sandman 87, Sandstorm 74, Yellow 74, Pendulum 66, Get Lucky 51,
Children 47, Delain 39, Becoming Insane 35). Half of it the `other` line on the lead's own onsets: the same rhythm, its
pitch moving where the lead's stands. (A second line beside a lead that moves too, 1,651 s in 35 songs once `other`'s
copies of the lead are taken out, is not built: a second melodic layer.)

**The rule** (`reading/handover.ts` `readHandovers`, `HANDOVER`). By the reading's sections: the voice sings in under
30 % of the bars, the lead is stuck (as above), and of `guitar`, `piano` and `other` (not the bass: a busy bass is the
groove, and Sandstorm's would have taken the lead for thirty bars) the parts that play in 60 % of the bars and more, a
note a beat and more, moving on half their steps, their stem within 6 dB of the loudest: the one that plays most takes
the lead there; sections handed to the same part two bars apart and less are one hand-over, the bars between with it
(Becoming Insane's riff runs on under the sung bars 52 and 62; `reading.lead.handovers`). Its bars are read on that
part (`handLead`): it plays where it has two onsets and more, alone where neither the kit nor the voice is in, and
leads. The planner begins a passage where a hand-over of a phrase and more (`HANDOVER_CUT`, eight bars) starts inside
one (`rules/index.ts`; not where it ends: that cut Sandstorm's breakdown to a four-bar stub its lasers had no time to
travel from, a slew warning in four seeds), writes a passage half in a hand-over with the part it is handed to as its
lead (`library/song.ts` `handedLead`: the treatments' `ctx.song.lead`, and the looks it wears, `LookUse.lead`,
emit.ts), and draws its treatment from those whose look plays the lead's keys where one fits (`rules/sequence.ts`;
Becoming Insane's riff first drew `verse.strip`, the kick and the bass alone), unless the song builds to it (a chorus,
a drop, an instrumental keeps its own large look and the breath into it: Sandstorm's handed chorus had drawn the
lead's smaller look and lost both). The answer keys' lead spans are not scored on a handed bar (`reading/score.ts`:
the key judges the song's lead); on the bars still scored the reading scores as it did, so Becoming Insane's recorded
`leads` is 0.537 where it was 0.614 (29 of its 70 keyed bars handed), Sandstorm's 0.968, Losing My Religion's 0.865.

**In Becoming Insane**: hand-overs at bars 17-23, 49-64, 90-113, 118-121 and 207-212, all `other`; bars 49 to 64
follow the riff (a laser chase on `other`) with the kick's pulse. In the drop at 90-97 and the verse after it the key
(the target show of 2026-11-08) had the kit drive while the guitar repeats; the riff now plays there: one to watch. None in Someone Like You or One (their leads keep
moving). The verse's first passage (17-23) is a hand-over, so it and its return at 25 wear `instrumental.lead` (where
they wore `verse.groove`).

**Measured after** (the same judges, the rule as it stands): the case as found 1,125 s to 463 s (6 % of the voice-out
time) in 24 songs. What is left is mostly the passages the song builds to, which keep their own looks (Sandstorm's
handed chorus and drops 65 s, Armin van Buuren's builds and drops 66, Sultans of Swing's and Pendulum's instrumentals
48 and 44, Children's last choruses 47), and Becoming Insane's bars 49 to 56 heard in the bass as well (the bass takes
no lead). The melody unfollowed over all 70 songs 518 s to 462 s (2 %); Becoming Insane 15 % to 5 %.

**The switch**: `handover` (`readSong(map, { handover: false })`, `generateShow(map, { handover: false })`,
`--no-handover`, `&handover=0`); stamped `generated.handover: false`. The player's compare button (**O**): "As built",
"Hand-over: off", "Stand-ins: off", "Both: before". Not yet watched. Tests: `reading/handover.test.ts`.

## The band's light (`bandlight`, 2026-11-22)

The owner: "the next thing i think we need to work on is spotlights for the band members ... we will want to have them
go dark before drops with the rest of the set, or strobe with various notes/hits for accent, or even change colors for
effect, but then they can mostly light the band members? alternatively, if we can accomplish this with the existing
lights, then we need to do some work to improve it because i'm running into a lot of dark points with the band in newly
imported songs, where having them lit would be a good accent for the more subtle moments"; then "Build it".

**What was there.** The house has a follow spot for each player: seven on the first house truss (`rig/scenes/house.json`
`band-spot`), each aimed by the rig at its player wherever the player stands or walks (`rig/src/band-spots.ts`). On all
76 of the library's stages (one to six players) every player has one and nothing of the set stands between; a pianist
at a grand sits side-on, and the spot lights the side the house sees. So no new lamp: the way they were driven. The rig
drove them alone: 22 % of their light while the song played, 75 % on the camera's close shot of a player and through
a solo, and dimmed with the rest of the rig below a level (so a blackout stayed black, and so did every quiet passage).
Measured (`.claude/keep/spots/bandlight.mts`: every lamp's light on each player's chest as the surfaces take it, the
exposure's grade and the held light's knee applied; tonight's six imports, four seeds each): the singer and the drummer
mostly in the show's own heads, but the guitarist and the bassist lit by their spot's fifth alone for 40 to 65 % of a
song and 60 to 98 % of its quiet passages (Dancing Queen's pianist 71 % and 97 %): against the beams behind them, a
silhouette.

**The rule** (`rules/band-light.ts` `bandLightOf`, `BAND_LIGHT`; the sheet's `band_light`). A cue on each section's
downbeat: the spots' level, from `quiet` (0.65) where the passage's music plays at the song's quietest to `loud` (0.4)
at its loudest (the bars' `level`: the rig's own heads are on the band there already); 0 where the section's look is
black (the riser's hole before a drop: Becoming Insane's bar 81), snapping in and out of it and into an arrival; their
colour a warm white, but on a chorus, a drop, a build or an instrumental of the mid, fast and frantic classes the look's
own hue (the one its lit roles wear most, a white passed over), 65 % of the way from the white; an accent: a flash on
the players' own hits on those passages but the build, where the passage's level is 0.45 and more (depth 0.35, 0.45 and
0.5 by class), and on the fast classes a strobe on them over a build's last two bars. The breaths before an arrival
(`arrival.ts`, the rig's `dip`) dip the band with the set (`band_light.dips`). The rig keeps the aim and the moments: a
close shot and a solo bring a player's spot to its lead, the singer's lines bring the singer's to 0.6, a player's flash
takes the hits that stand out of the part (rig README).

**Measured after** (the same songs and seeds, Dancing Queen too, the light on the side the house sees): the guitarist
and the bassist under a spot's old fifth 0 to 14 % of a song (40 to 65 % before), 0 to 6 % of the quiet passages (54 to
98 %); their median light 3.7 to 4.4 where it was 2.0 to 2.6, about what the singer's was (the singer's now 5.8 to 6.4,
the held light's knee 5); Dancing Queen's pianist 3.2 where it was 1.6; dark (the black looks, the breaths) 0 to 3 %.
A first cut at 0.55 to 0.35 left a quiet verse looking much as it did (December at 62 s); at 0.65 to 0.4 the intro's
players stand in their pools, faces read (December at 14 s, the band's camera, against `&bandlight=0`).

**The switch**: `bandlight` (`generateShow(map, { bandlight: false })`, `--no-bandlight`, `&bandlight=0`); stamped
`generated.bandlight: false`; the rig then drives the spots as it did. The player's compare button (**O**) was "As
built", "Band spots: before" until 2026-11-28 (since, `&bandlight=0` on the rig page). Not yet watched; the numbers are
mine. Tests: `rules/band-light.test.ts`, `rig/src/band-spots.test.ts`.

## The toms where they carry the groove (`drums`, 2026-11-28)

The owner, of Woodkid's Run Boy Run: "the show honestly doesn't feel that great ... it has a lot of vocals and driving
drums"; to my review (the toms carry the march, 12 to 16 hits a bar, and no light followed them): "Build it".

**What was missing.** The kit's pump, chases and steps follow the kick, the snare and the hats (`library/programmes.ts`);
the toms only lift one breakdown's shaft (`tom-glow`). The survey (`.claude/keep/songs/toms.mts`, 77 songs): 14 have
stretches where the toms carry the groove, 4 to 47 s each, about 4.3 minutes in all (Run Boy Run 47 s, Too Close 42,
Hurricane 34, 2112 32, Dream On 24, Hier kommt Alex 17, At Least We Tried and Amaranth 13 ...), and in none of them did
a light follow the toms; the show pumped on the kick, a steady four in Run Boy Run, once a bar in Too Close.

**The reading** (`reading/drums.ts` `readTomGrooves`, `TOM_GROOVE`; `reading.drums.toms`). A tom-groove bar: six tom
hits and more (ghosts under 0.12 left out) on three of its beats and more (a fill down the toms at a phrase's end
bunches into the last beat or two), with the bar before or after it the same (one dense bar is a fill); grooves a bar
apart are one. Each says whether the kick under it is thin (under two hits a bar). It finds grooves in 12 of the 77
songs (the survey's looser count also took two or three bars of Rebel Yell and Children: on this rule, fills).

**The rule** (`rules/drums.ts` `withDrums`, `DRUMS`; the sheet's `drums`, before the stand-ins). In the grooves:
- the lights that step on the kick (a laser's chase or set mask, a `chase` that follows it) follow `kick~toms`, which
  the rig makes: the kick's hits and, in the grooves, the toms' (the march walks across the rig);
- the pump on the kick (a pulse or an accent that follows it) follows `kick~toms:thin` where a groove's kick is thin
  (Too Close): the toms there too; over a kick that keeps the beat it stays on the kick (a pump on sixteen tom hits a
  bar would only flicker);
- the trusses the section's look lights (not its lasers, strobes or blinders) lift on the toms' big hits, an accent
  cue a section (`toms~accents`: in each beat its loudest tom hit, as loud as the groove's middle and more; gain 0.9 in
  the mid class, released over half a beat, as the snare's hits lift them), with no stand-ins (`rest: false`).
A song with no tom groove gets the same sheet as before. In Run Boy Run (bars 7-9, 15-28, 41-45, 55-59, over a kick
of four or five a bar) the verse's laser chase steps on the kick and the toms, and the lit trusses lift on two to five
tom hits a bar.

**Not in it**: Run Boy Run's first minute still reads as an intro (the toms count as a roll there, so its verse is not
the band's main material). Counting a tom groove as no roll everywhere changed four songs' sections and cost Too
Close's, Shattered's and Amaranth's tom builds and choruses their reading; counting only the snare where the reading
asks whether a section is the main material changes Run Boy Run alone, and its verse then reads as a breakdown (the
song grows louder to its end, and the sections are read against its loudness): a rule of its own, for songs that
build all the way.

**The switch**: `drums` (`generateShow(map, { drums: false })`, `--no-drums`, `&drums=0`); stamped
`generated.drums: false`. The player's compare button (**O**) was "As built", "Tom grooves: off" until the held breaks
(below); the owner watched it on 2026-11-29: "better, but still have more to go". Tests: `reading/drums.test.ts`, `rules/drums.test.ts`, `rig/src/drums.test.ts`.

## A break the music holds through (`held`, 2026-11-29)

The owner, after the toms ("better, but still have more to go! whats next?"), to my survey of the dark moments where
the music plays on: "Build it".

**What was wrong.** The reading calls any bar or two of new material a break (`reading/sections.ts`, the short
sections), and the show darkens for a break: a breath in the still, slow and mid classes (`moment.breath`), a glimmer
in the busy ones (`break.glimmer`). Of the library's 161 such dark moments (`.claude/keep/songs/breaths.mts`, 77
songs), 77 in 36 songs sat within 1.5 LU of the louder passage beside them with the kit playing on: Run Boy Run's 52-53
and 58-60, in its loudest stretch; Rush's 2112, Shattered, Only the Good Die Young, Wonderboy, Hells Bells, Heaven.

**The reading** (`reading/sections.ts` `HOLDS`, `holding`; `ReadSection.holds`). A break holds where nothing stops in
it: as loud as the louder of the long sections either side (within 1.5 LU), the kit playing on where it played before
it, the bass not out (10 dB and more under the long sections either side), and the notes as many (the density 0.75 of
the long sections' either side and more: where the band stops and the drums play on, as in Sk8er Boi's breaks, it
falls to 0.6). Each break's `why` says which and by how much ("the music holds (-0.5 LU against the louder side, the
bass -3 dB, the notes x0.92)", or "a pause (...)"). 136 of the library's 318 breaks hold. The break keeps its function:
the reading's sections, and everything read from them, are as they were.

**The rule** (`rules/passages.ts` `passagesOf`, `held`). A break that holds joins the passage before it, which plays
on through it (its look, its programmes, its camera), up to two bars past the passage cap; not after a turn (a build,
a hole, another break), not after an intro (the title must not wait), not at a cut. Every gap the target shows'
treatments were drawn from dips or stops and keeps its treatment: Someone Like You's breaths (41, 88), Becoming
Insane's bass-out glimmers (24, 89), Sk8er Boi's drum breaks (34-35, 69-70, 52), Children's gap (35-36, 100).

**What it changes.** The library's dark moments 161 to 119; those within 1.5 LU of the louder side 77 in 36 songs to
33 in 18, every one of them a pause by the rule (the notes thinned to 0.4-0.7 under the drums or the voice, the kit or
the bass out). In Run Boy Run the verse plays on through 52-53 and the loud stretch through 58-60; the breath before
the second chorus (64-65, 2.4 LU under it) stays. In the busy classes some held breaks were lit drum breaks
(`break.drums`: Blackstar's 16, 23-29, 55-59) and are now the passage before too. Passages shift, so the seeded draws
after a held break can fall differently: a break that does not hold may wear another of its treatments (Blackstar's
27-29 a white bridge where it was a drum break).

**The band stops** (2026-12-03, with the sung opening below: Welcome to the Black Parade's band came in at 22 under
a five-bar glimmer). A break as loud as the music around it, the kit and the bass on, but its notes thinned (under
0.75: the band's stabs, the drums alone) is no pause either: the reading says so (`ReadSection.stops`, "the band
stops (...)"), a break passage made only of held and stopped bars wears no dark moment (`rules/sequence.ts`
`belongs`: no `moment.breath`, `break.glimmer` or `moment.hole`; a lit break, `break.drums` where the kit plays), and a
pause never runs together with such a break into one passage (`rules/passages.ts` `lit`). Sk8er Boi's drum breaks read
so and keep their `break.drums`. With it the library's dark moments are 108, those within 1.5 LU of the louder side 14
in 10 songs, each the kit or the bass out or the gap before an arrival (a hole). Under the same switch.

**Not in it**: a loud bar where the drums or the bass drop out (Wonderboy's 41-42 and 73-74, Heaven's 80, According to
You's 51) is still a pause.

**The rig** (found by the seed test on the way): a lens stare taken back while the camera creeps no longer tracks the
creep past the aim that ends it (`rig/src/cues.ts` the blinder's window): the heads hold where they look and the aim
leaves in its own time. Blackstar at seed 1234 (a stare at 119 under a creep from 122 to 126) warned of no travel time.

**The switch**: `held` (`generateShow(map, { held: false })`, `planShow`, `--no-held`, `&held=0`); stamped
`generated.held: false`. The player's compare button (**O**) was "As built", "Held breaks: off" until the sung opening
(below). Not yet watched; the numbers are mine. Tests: `rules/held.test.ts`; the rig's in `rig/src/cues.test.ts` (a
blinder taken back while the camera creeps).

## The singer over the drums starts the song (`singer`, 2026-12-03)

The owner, after the held breaks: "lets move on to the next one!": the second rule of my survey of Run Boy Run's
shape.

**What was wrong.** The reading takes the band's arrival from its main check (`reading/sections.ts`
`assignFunctions` isMain): the kit and the band at the song's level, not rolling; everything before it is the intro,
under the title card. A song that opens on the voice over a driving kit fails it, for one reason or another: Run Boy
Run's first 32 bars (the voice and the drums alone, the band's onsets 0.14 under the check's 0.2, the toms a roll),
Welcome to the Black Parade's 47 (the snare's march a roll), Innen alles neu's 20 (its first verse 4.6 LU under the
song), the Phantom of the Opera's 18, At Least We Tried's 8.

**The rule** (`SINGER` {kit 0.5, kick 0.5, lu 6}). A section of three bars and more where the lead voice sings (as
the main check asks it: near its own level, not a choir under it) over the kit and its kick, no more than 6 LU under
the song, opens the song where the main check found the band later; and every section over the kit and its kick so
near the song's level from there to where the main check found the band is a verse where the voice sings, an
instrumental where it rests (not a breakdown for the band thinned: in these songs the voice and the drums are the
band). Only the opening: the main check is asked as before everywhere else (a wider one cost Too Close's,
Shattered's and Amaranth's tom builds their reading, 2026-11-28).

**What it changes.** Eight of the 77 songs, each in its opening and nowhere else (`.claude/keep/songs/singer.mts`):
- Run Boy Run: the intro 1-4 under the title; a verse 5-12, an instrumental 13-16 (the drums on through a gap in the
  voice), a verse 17-28, a breakdown 29-32 (the kit out), and its first chorus at 33 a drop out of it (with the
  strobes the review missed);
- Welcome to the Black Parade: the intro 1-7, a build 8-12, a verse 13-19, a glimmer on the roll at 20-21, the band's
  entrance and stabs 22-24 a lit drum break (the band stops, above), an instrumental 25-30, a chorus 31-47;
- Innen alles neu 4-20, the Phantom of the Opera 10-18, Artillery 13-20, According to You 9-11, Midnight Runner 9-12:
  verses where they were the intro; At Least We Tried opens on its verse (no intro: the title card rides on it).
The repo's songs, the target shows among them, read as before. Passages shift, so later seeded draws can fall
differently (Run Boy Run's 54 a canopy where it was a white bridge).

**The switch**: `singer` (`readSong(map, { singer: false })`, `generateShow`, `planShow`, `--no-singer`,
`&singer=0`); stamped `generated.singer: false`. The player's compare button (**O**) was "As built", "Sung opening:
off" until the ending (below); the owner watched Black Parade with it: "everything else is looking good". Tests:
`reading/singer.test.ts`, `rules/held.test.ts` (the band stops).

## A song that builds to its end (`ending`, 2026-12-03)

The owner, of what was left of my review of Run Boy Run (the climax on the second chorus, the climb to the finale read
in pieces): "Build it".

**What was wrong.** Run Boy Run climbs from near silence at 2:25 (bar 77, -14.3 LUFS) in four steps to its finale at
3:01 (bars 97-111, -6.5, the loudest stretch of the song), and the finale ends the song. Two things missed it:
- the climb (`reading/sections.ts` `climbs`) runs on while each section is louder than the last, so it ran into the
  finale, and then asked the climb's very top to end in a roll; the finale rolls into nothing, so the climb was dropped
  whole and the four steps read build, verse, build (the show rose, fell back to a verse's look at 2:47, rose again);
- the climax (`rules/camera.ts` `climaxOf`: the look fully grown, the blinders' hit, the crowd camera, the exposure)
  is the last chorus or drop of eight bars and more: the second chorus at 2:05 (-7.5), not the finale a decibel louder.

**The rules.**
- A climb whose top sections are the band's landing (the arrivals the climb rule already takes off its top) asks the
  roll of the section it now ends on: a roll into the landing. Only climbs the rule dropped are made; a drop at its top
  is a landing of its own and never made a build (Heavyweight's kick back at 6:10, which the first cut took), nor a
  breakdown at its foot (December's near silence at 2:53, -24.4 LUFS, which the second cut took into the build: a slow
  song has no build look, so it wore the verse's look where it had worn the candle).
- `ENDING` {bars 8, louder 1, instrumental, chorus or drop}: a later passage that long and that much louder than the
  last chorus or drop is the climax, the loudest of them.

**What it changes.** One song of 77 (`.claude/keep/songs/ending.mts`): Run Boy Run (one build of 20 bars from 2:25,
`build.riser`; the finale the climax, `climax.hit`, fully grown, its levels x1.14, the crowd camera; the second chorus
a chorus). The repo's songs read and crown as before.

**The switch**: `ending` (`readSong(map, { ending: false })`, `generateShow`, `planShow`, `--no-ending`,
`&ending=0`); stamped `generated.ending: false`. The player's compare button (**O**) was "As built", "Ending: off"
until the burst (below). Not yet watched; the numbers are mine. Tests: `reading/ending.test.ts`.

## The band's burst (`burst`, 2026-12-03)

The owner, after the ending: "lets move to the next fix": the third of what was left of my review of Run Boy Run.

**What was wrong.** In a sung song the band without the voice for under five bars is a breakdown
(`reading/sections.ts`, the voiceless sections: Get Lucky's three bars before its second verse and Amaranth's 83, the
owner's looks of 2026-11-09), however loud. Run Boy Run's 1:44 (bars 54-57: the full band and the kit, -7.1 LUFS, 1.8 LU
over the song, its loudest stretch before the second chorus) wore a breakdown's quiet look (a canopy) at its peak.

**The rule** (`BURST` {lu 1.5}). A short voiceless stretch 1.5 LU and more over the song, the kit on where the song has
one, is an instrumental: the band's burst. Get Lucky's 45 (at the song's level) and Amaranth's 83 (0.6 over) stay
breakdowns. A burst takes its music letter as the breakdown it was read as (`assignMusic`): matched as an instrumental,
One's 5:04 was found a return of its instrumental at 125, its own letter went unused and every new music after it was
renamed, and since the planner's draws are keyed by the letters every look of One after 5:04 was drawn again (the
reading's audit test of One's letters caught it).

**What it changes.** Eight songs of 77, one stretch each (`.claude/keep/songs/swreading.mts burst`): Run Boy Run 1:44
(54-57: a full look, a lift, arriving out of a breath, on through the held breaks to 1:56; the breakdown from 1:56 a
passage of its own), Only the Good Die Young 2:33, Welcome Home 3:58, My Immortal
3:09, Innocence 2:17, Midnight Runner 4:49, Space Lion 6:22, and the repo's One at 5:04 (138-140, 3.3 LU over the song).

**The switch**: `burst` (`readSong(map, { burst: false })`, `generateShow`, `planShow`, `--no-burst`, `&burst=0`);
stamped `generated.burst: false`. The player's compare button (**O**) was "As built", "Burst: off" until the singer's
shot (below). Not yet watched; the numbers are mine. Tests: `reading/burst.test.ts`.

## The singer's own shot (`singershot`, 2026-12-04)

The owner, of the last of my review of Run Boy Run (the voice: the camera never on the singer, the voice-following
laser designs only in quiet songs, the strings played by the guitarist): "lets do just your suggestion for the singer
on camera".

**What was wrong.** The band's shots (`rules/shots.ts` `bandShotsOf`) are kept most wanted first, eight bars apart: a
solo, the drums alone, a build's fill, an instrumental's view of the band, then a verse's first sung bars on the
singer, and the glimpses last. Where a song's verses sit beside its instrumentals the singer lost every time: Run Boy
Run (the voice in half its bars) never showed its singer, its one glimpse (from the pit at 2:12) gone to the camera's
own low shot, while the guitarist had close shots for the strings' riffs; Amaranth and Blackstar too (a drummer's fill
into each verse, and the big laser designs' stretches for the whole rig, which the camera keeps clear of band shots).

**The rule.** Where the shots kept hold no verse on the singer, the singer's own: the earliest of the singer's shots
that can be taken (after the opening, clear of a drop's landing, the crowd camera and the shots that outrank it), a
verse's before a chorus's glimpse, ranks under the solos, the drums alone and the drummer's fills and over everything
else (`SINGER_RANK` 3.5). A first cut that put it over every shot changed 14 songs and took fills the owner had liked
(Black Parade's at 0:32). It carries the other sung phrases of the verses and choruses, eight bars clear of the shots
kept, as `alts`: where a passage's own stretch for the whole rig covers it (known only to the camera,
`library/emit.ts`), the camera takes the first that is clear. It is no glimpse, so the floor that lets the glimpses go
first (`glimpseFloor`) leaves it.

**What it changes.** Two songs of 77 (`.claude/keep/songs/camdiff.mts singershot`): Run Boy Run (close on the singer at
0:16 as the first verse starts, the singer from the pit at 0:37; the band's view at 0:30 and the guitarist's close shot
at 0:52 make way) and Amaranth (close on the singer at 0:49, the wide shot there before). Blackstar keeps its camera:
every sung phrase is under a big design's stretch or within eight bars of its synth solos and fills.

**The switch**: `singershot` (`generateShow(map, { singershot: false })`, `--no-singershot`, `&singershot=0`); stamped
`generated.singershot: false`. The player's compare button (**O**): "As built", "Singer shot: off". Not yet watched.
Tests: `rules/shots.test.ts` (the two at its end).

## The layers

**Pulse** (`src/pulse.ts`), from the kit lanes and the per-bar trajectory. It is a pure function of the kit:
every role's classes get their cues whether or not the structure layer has lit them (a pump on a dark class is
nothing), so the timing of the pulse layer never depends on the seed and what shows is the structure layer's choice.

| kit | cue | on | rule |
|---|---|---|---|
| kick | `pulse` (intensity channel) | `truss`, `deck`, `floor` | `subdivision` = the bar's kick hits per beat from `trajectory[].parts.kick.subdivision` (quarter 1, 8th 2, 16th 4, triplets 3 / 6); hats, then drum density, as the fallback when the kick has no pattern. Depth 0.35 (quarters) to 0.6 (sixteenth triplets), x0.7 in a slow section. Consecutive bars with the same pattern merge into one run (`duration_beats`) |
| kick | `pulse` (`channel: "fan"`) | `floor` | the fan-width pump is mechanical, so it breathes only on quarters and eighths (never a twitch) and not in slow sections |
| snare | `accent` | `towers`, `laser` | every hit quantised to the bar's 8th grid (whole beats only when the snare runs denser than two a beat), one per slot, `gain` 0.2 to 0.6 from the measured velocity, released over half a beat |
| hats | `texture` | `wash` | `rate` = the bar's hats hits per beat, merged into runs |

A bar whose kit is out (`kit_active: false`, inside a `grid.no_kit_spans` span, off the grid, or a map with
`kit_absent`) gets nothing from this layer: it goes still. A fast bar gets a fast pattern because the subdivision
is read per bar; One's double-kick bars pump at four a beat, Losing My Religion never pumps above two.

**Structure** (`src/structure.ts`), from sections, phrases, identity letters and relative tags.

- *Weight*: each section's mean loudness and drum density over its bars, scaled to the song's own bars (the 15th
  to 90th percentile of the bars where the kit plays), halves each; 0..1. A section whose kit plays in fewer than
  half its bars is *still* (One's intro). *Slow* means the relative tags say slow / calm / dreamy and the
  section's drum density also sits below the song's median bar: the measurement has to agree with the tag.
- *Vocabulary*: `1 + round(weight x 5)` elements from the priority list `truss, floor, towers, deck, wash, laser`
  (+1 when the relative tags say dense, -1 when sparse); a still section may use only `truss` and `wash`.
  The order of entry is the identity frame's seeded rotation of that set.
- *Look*: a palette family (`hot`, `cold`, `warm`, `dark`, `electric`, `mono`; `src/palette.ts`) scored from the
  section's `tags_relative` (z-scores, measured) on top of the song-level tags (the prior); the variant from the
  frame's seeded base, stepped per occurrence of the identity. Each class wears one palette slot. The LED wall
  takes the palette's wall colour at 0.08 (still) to 0.25; haze 0.02 + 0.03 x weight.
- *Development*: the points of a section are its phrase starts, plus one every 8 bars inside a longer stretch,
  plus 4-bar sub-points only when a short section has more elements to bring in than points. One element enters
  per point (an `intensity` snap to 1, or 0.5 for the wash, plus an `aim` to its pose landing on the same
  downbeat) until the vocabulary is in; after that each point varies the content: the next element in the order
  takes its next pose. Still sections hold. Elements not in the next section's look leave on its downbeat.
- *Identity*: the first section of a letter defines the frame (the element order, the base pose index, the
  palette variant base); later sections with the same letter repeat the order and the base pose and step the
  palette variant and the development.
- *Camera* (`sheet.camera`, creep / cut only): a cut on every section whose preset differs from the current one
  (`low` from weight 0.75, `wide` from 0.35, else `mid`; still sections `mid`), then one creep landing on the
  section's last downbeat, `toward: 0.12` of the way from the preset toward its look point. The cue names the
  preset and the fraction, never a position: the scene's camera presets decide where that is.
- *Poses are jobs*: an aim is one of the role's poses (`src/fixtures.ts`, `POSES`), each a **job** of
  `docs/RIG-DESIGN.md` (`at-stage`, `over-crowd`, `sky`, `cross-room`, `floor`) plus a **fan** spread in degrees
  about the job's aim (positive crosses the mirrored pairs inward, negative opens them; the outer pair moves by
  the full value) and, for lasers, the fan's `spread`. No pan, no tilt: the rig resolves the job per pair against
  the scene's aim families for whatever cluster plays the role, so one sheet aims right on every scene.
- *Mechanical lookahead*: an `aim` arrives on its beat; the planner starts it as many whole beats earlier as the
  class's slew needs for the travel from its current pose (`src/fixtures.ts`: spot 200/160 deg/s + 0.25 s,
  wash 120/100 + 0.35 s, laser 1500 + 0.02 s), and never before the class's previous arrival (the cue is skipped
  with a warning instead). The planner does not know the scene's geometry, so a change of job counts as a
  quarter turn of tilt (`JOB_CHANGE_DEG`), the fan delta as pan travel, the spread delta as zoom; the rig
  measures the real move against the class slew and warns if the sheet gave it too little time. The first aim
  of a class with no room for the travel is a `preset`: the rig gives the pairs that pose before the song
  starts.

## The gates (`src/gates.ts`)

Every sheet passes through them before `plan` returns; a violation throws `GateError` naming each one.
`src/gates.test.ts` reintroduces each bug by hand and watches the gate go red on its own assertion.

| gate | taste rule | what it checks |
|---|---|---|
| `mirrored-pairs` | mirrored pairs are exact | a cue addresses whole fixture classes only (never a side, pair or head), no per-member params, `haze` / `camera` / `wall` actions on their own targets, the wall neither moves nor pumps |
| `no-jitter` | no per-element jitter | no `jitter` / `random` / `humanize` / offset params, one value per (beat, action, class), pulses on whole divisions of the beat, accents on the 8th grid |
| `beat-sacred` | beat-sacred arrivals | every cue on a gridded bar, on the 16th / triplet grid, inside the bar's beat count; a mechanical cue gets at least a beat unless it is a preset |
| `lookahead` | inertia extends durations, never delays an arrival | per class: each move's start (arrival minus `duration_beats`) leaves the slew enough time and is not before the class's previous arrival; the camera creep at 1.5 m/s likewise |
| `motion-limits` | mechanical honesty, no twitch | poses inside each axis's range, no fan pump above two a beat, no direction reversal of a class within two beats |
| `near-black` | near-black canvas, the wall never dominates | wall intensity <= 0.3, haze <= 0.06, wash <= 0.7, levels within 0..1.6, accent gain <= 0.6, nothing addressed to `all` |
| `kit` | a fast song gets a fast show; slow things go still | every pump's subdivision equals the kick pattern of every bar it covers, every texture's rate the hats', and no pump / texture / accent touches a bar whose kit is out |

## The cue sheet (`maps/<slug>.cues.json`, `schema_version: "cues-0.1"`)

Top level:

| field | meaning |
|---|---|
| `track`, `map`, `map_schema`, `map_sha256` | the slug, the map file the sheet is keyed to, its schema and source hash |
| `planner` | `{ name, version, seed }` |
| `bars` | first and last map bar index the sheet covers (the rig's loop window field) |
| `fixture_classes` | the abstract classes the cues address (below) |
| `look` | the rig's render knobs as the spike has them: `haze` (the first section's), `bloom`, `exposure`, `power`, `laser_power` (12: per beam in the haze, between the spike's 20 for 76 beams and the house sheets' 10 for 280), `phase_g` |
| `looks[]` | one block per section: `section`, `label`, `identity`, `bar_start`, `bar_end`, `weight`, `still`, `slow`, `family`, `variant`, `palette` (`primary`, `secondary`, `accent`, `wall`), `elements` (in order of entry), `introductions[]` (`{bar, element}`), `variations[]` (`{bar, element, pose}`), `haze`, `camera` (the preset) |
| `camera[]` | the camera track, cues of action `camera` kept apart from the fixture cues; a consumer that plays it concatenates |
| `cues[]` | the fixture cues, sorted by time |
| `warnings[]` | moves the planner skipped because the class could not reach the pose in time |

A cue is `{ bar, beat, fixtures, action, params, duration_beats, easing, note, layer }`: `bar` is the map's
0-based bar index (the viewer shows bars 1-based), `beat` 1-based and fractional on the 16th / triplet grid,
`fixtures` a list of classes, `layer` the planner layer that wrote it (`structure`, `pulse`, `camera`).
Mechanical actions arrive on their beat and start `duration_beats` earlier; electronic ones fire on it and fade
over `duration_beats` (0 = snap). The actions, every one executed by the rig (`rig/src/cues.ts`; the rig's own
reading of each is in `rig/README.md`, "Cue sheet"):

| action | params | the rig |
|---|---|---|
| `aim` | `job` (one of the five jobs), `fan` (the spread in degrees about the job's aim, by pair weight), `pose` (the pose's name, informational); `preset: true` on a class's opening pose when there was no room to travel | resolves the job per pair against the scene's aim family for the cluster playing the role; a preset is the pair's pose before the song, not a move |
| `laser` | the laser role's aim: `job`, `fan`, `spread` (the fan's width), `pose` | as `aim`; `spread` drives the fan width |
| `intensity` | `value` 0..1 | snaps or fades the level |
| `colour` | `hex` | |
| `pulse` | `subdivision` hits per beat, `depth`, `decay`; `channel: "fan"` for the fan-width pump | the beat pump, phase-locked to the grid |
| `accent` | `gain`: the class's lit level x (1 + gain) at the hit, released over `duration_beats` (a dark class stays dark) | a multiplier on the lit level, released with the cue's easing; overlapping accents show the loudest, never the sum |
| `texture` | `rate` hits per beat, `depth`: a texture on the class at the hats' rate (what it looks like is the renderer's) | a mirrored chase across each cluster's pairs at `rate` from the cue's beat, the resting pairs dipped by `depth` |
| `wall` | `intensity`, `hex`, `pattern` | the LED surface (wall or triangle) of the scene |
| `haze` | `density` | faded over `duration_beats` |
| `camera` | `move: "cut" \| "creep"`, `preset` (`wide`, `mid`, `low`), and for a creep `toward` (the fraction of the way from the preset to its look point) | the scene's preset gives the positions; the creep is mechanical at 1.5 m/s |

### Fixture classes

Abstract lanes by role, never rig geometry: the rig calls them **roles**, and a scene file's `roles` block says
which of its clusters play each one (`rig/scenes/README.md`, "roles"; the house maps `truss` to the portal and
two house trusses, `deck` to the two upstage trusses, `floor` to the deck line, `laser` to three of its six
laser mounts). A scene without the block binds a role by a cluster or class of the same name, which is how the
spike's default scene plays (`src/fixtures.ts`, `ROLE_OF`).

| class | role | motion class |
|---|---|---|
| `truss` | the frame: overhead beams; the kick pumps their brightness | spot |
| `deck` | upstage beams over the heads toward the house, the money shot through haze; pumps with the kick | spot |
| `floor` | floor fans rising from the deck; the kick pumps fan width on slow patterns, brightness on fast ones | spot |
| `towers` | side beams crossing the stage; the snare accents them | spot |
| `wash` | the fill; the hats set its texture rate | wash |
| `laser` | fans over the crowd; a structure element, accented by the snare | laser |
| `wall` | the LED wall: the look's colour at low level; never dominates, never pumps | static |

Plus the two show parameters a cue may address: `haze` and `camera`.

### Jobs per role

The poses of `src/fixtures.ts` as jobs and spreads. The jobs a role asks for are the planner's half of the scene
contract (`JOBS_OF`): a scene's role map should put the role on clusters that list all of them, and the
`motion-limits` gate refuses an aim at a job its role never asks for.

| role | poses (name: job, fan) | jobs asked |
|---|---|---|
| `truss` | down: floor 0; house: over-crowd 0; stage: at-stage 10; open: over-crowd -18 | floor, over-crowd, at-stage |
| `deck` | over-heads: over-crowd 0; sky: sky 0; wide: over-crowd -14 | over-crowd, sky |
| `floor` | rise: sky 0; wide: sky -24; low: over-crowd 0; cross: sky 28 | sky, over-crowd |
| `towers` | level: cross-room 0; stage: at-stage 0; lift: cross-room 12 | cross-room, at-stage |
| `wash` | stage: at-stage 0; floor: floor 0 | at-stage, floor |
| `laser` | fan: over-crowd 0, spread 36; sweep: at-stage 0, spread 24; ceiling: over-crowd 14, spread 50 | over-crowd, at-stage |

### The beam class

*For the beams' aims and designs of 2026-11-15, see "The beams: aims and designs" above.*

*This is the first planner (v0) and no longer how it stands: the library casts the beam class as two roles, `shafts`
(`portal-beam`) and `house-shafts` (`house-beam`), its looks and passages light them, and the generated shows play
them for a quarter to three quarters of a song (`rig/scripts/shafts.ts`). What follows is why v0 left them out.*

The house rig's `beam` class (16 narrow sharp shafts on the portal and house trusses) has **no planner role in
this pass**; the decision is recorded here and in `docs/RIG-DESIGN.md`. Three reasons: the planner's vocabulary
is one list for every scene, and the default and club scenes have no beam class, so a `beam` role would make
every planner sheet a binding error there (or need an "optional role" the contract does not have: a missing role
is an error, by design); the owner has not yet judged the beam class's look (its power and width are the house
hand-over's open questions); and the two beam clusters share only `cross-room`, so a role worth having wants the
scene tuned first (`at-stage` on the portal beams, say). When it comes, `beam` enters the vocabulary after
`towers`, mapped to `portal-beam` and `house-beam`, with cross-room ceilings and a crossed-shaft pose.

## What v0 does not do

- No punctuation layer: `moments` (entrances, dropouts, density and gear changes, stops) are not read; the
  climax and the builds grown backward from it are not found. Dropouts inside a kit-active bar are not stillness yet.
- Section labels and identity letters are priors; the planner uses the identity only to repeat a frame and never
  reads the label for anything but the look block's text.
- The palette families, the poses, the depth and gain tables and the weight-to-vocabulary curve are hand-set
  from two tracks; the taste rule says dosage is measured on the library, so they are the first thing the
  owner's eye should move. On the house the planner drives 66 of the 96 heads and 13 of the 25 laser mounts
  (the role map in `rig/scenes/house.json`); the rest wait for roles or for the owner's map.
- No beam role (above).

## Binding to the rig's scene file

The rig's layout is a scene file (`rig/scenes/<name>.json`, schema and contract in `rig/scenes/README.md`): named
**clusters** of one fixture class with a mirror rule and a list of **jobs** (the aim families of
`docs/RIG-DESIGN.md`: `at-stage`, `over-crowd`, `sky`, `cross-room`, `floor`), and a **role map** (`roles`) from
this planner's roles to those clusters. The rig plays `maps/<slug>.cues.json` by default (`?track=<slug>`), on
the beat grid of `maps/<slug>.json`, so the sheet's bar indices and the rig's grid agree by construction (the
hand-written sheets in `rig/cues/` stay on the pilot grid they were keyed to and open by `?sheet=`). When the rig
plays a sheet it binds every `fixtures` entry against the loaded scene first and refuses the sheet with one error
listing the unknown names and the scene's roles and clusters: the planner's sheet for One binds to the house and
to the default scene; against the club (no `deck`, no `towers`) it is that error. An `aim` or `laser` cue's job
is resolved per pair from the family of the cluster that plays the role; a cluster of a role that does not list
the job asked keeps its aim and the rig reports one warning per cluster and job (the design doc names no
substitute job, so the rig does not invent one; the fix is the role map or the cluster's job list). The house's
role map covers every job in the table above, so One's sheet plays there with no warnings: 66 cone lights and
174 laser beams at the heavy verse, about 4 ms of GPU at the finest grid (`rig/README.md`, "The planner's show").
