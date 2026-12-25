# Night drive: adversarial review of the synthwave look (2026-12-17)

The owner asked for "a very adversarial review to areas to improve to make it look more polished and professional" after committing the spike (c985209, synthwave the default).

Two reviewers worked independently. Neither saw the other's report or my opinions.

- **Art director:** composition, colour, hierarchy, how the music reads.
- **Rendering engineer:** 100 % crops of the 2560×1440 captures, plus the shader code.

The material was 37 synthwave captures across Sk8er Boi, Sandstorm, Someone Like You, Becoming Insane and Children. It included two strips of frames across a kick (30.00–30.24 s) and across a drop's first beat (164.25–164.9 s), all in `rig/spike/rv-*.png` and `rig/spike/pass2-synth-*.png`.

Each finding below is marked by who raised it: **both**, **AD** (art director) or **RE** (rendering engineer). Findings marked "checked" were confirmed in the code.

The Blender cars session (branch `claude/confident-sanderson-140dde`) already replaces the box traffic and the extruded hero. Items it covers are noted.

## A. The clean picture: small, mostly numbers, do first

**Done 2026-12-17** (uncommitted): items 1, 2, 3, 5, 6, 7, 8, 9 and the streaks' and main loop's share of 10.

- **Not done here:** item 4 (traffic and the cameras) and the car's share of 9 (`car.ts`'s `pow`). Both waited for the Blender cars branch, which rewrote those files.
- **Done after the cars' merge (e4066af):**
  - The car's `pow` (af92326).
  - Item 4:
    - The route drops any overtake that would come within 9 m of the low or flyby camera while that shot is on (`passesCloseCamera`; 238 overtakes kept over 13 songs, 9 to 35 a song).
    - The traffic skips a car within 4 m of a camera held by hand.
    - The trails fade within 4–12 m of the lens.
    - The traffic's lamps capped in the outlined looks: headlights 7 → 2.2, tail lights 5 → 2.6.
    - The hero's tail bar 6 → 4, and its strips' drop flare 2.5 → 1.
- **Measured on the 36 paired captures (`rig/spike/rv-*` before, `pa-*` after):**
  - median saturation 0.59 → 0.86
  - frames with blacks over 3/255: 12 → 3 (Children's verse and drop, where a passing car's trail is at the lens, item 4; Children's breakdown at 3.3)
  - Sk8er Boi's drop frame: black 44 → 0.5/255, saturation 0.25 → 0.69
- **Bench at 1440p:** worst p95 8.1 ms (Sk8er Boi) and 8.5 ms (Sandstorm), worst median 4.4 ms.
- **The values used:**
  - synth bloom 0.9 / 0.25 / 0.45, with a soft knee
  - near edges 1.7, far 0.5
  - road edge 1.0, centre 0.85, dashes 0.5
  - grid 0.32 / 0.7
  - the drop's punch ×1.9 at its peak, back within about a quarter second
  - the aerial 42 m straight down

1. **The drop washes the frame to grey** (both, blocker, checked).
   - **Cause:** `main.ts:127` adds `vec3(flash)` (0.12) before tone mapping, so black lifts to about 45 sRGB and saturation falls from 0.83 to 0.25 (rv-sk8er-d0 → d1). At the same moment `hitOf` multiplies every line by 1 + 2.5·drop, and the lens jumps +12°.
   - **Fix:**
     - An exposure punch instead: `picture × (1 + 1.0·f)`, with f = exp(−t/0.09) over about 250 ms. Lights flare and blacks stay black.
     - Drop term in `hitOf` 2.5 → about 0.8.
     - FOV kick at most +6–8°.
     - Bloom strength up by drop × 0.3 (it is a uniform).
     - rv-sk8er-d2 (the frame after the flash) is the best image in the set; the drop should look like that from its first frame.

2. **Bloom veil and no emissive ceiling: everything glows, nothing leads** (both, blocker).
   - **Cause:** `bloom(color, 0.8, 0.3, 0.65)`. Three's high pass gates at the threshold but doesn't subtract it, and emissives run 5–30 linear:
     - edges 2.2 × hit
     - road edge 1.6 × (1 + 1.8 chase) × hit
     - notes 6
     - gates up to 12
     - tail light 6
     - The brightest things in a chase frame are the road's edge lines in the bottom corners, not the car. Neutral tone mapping bleaches anything over about 0.8 to pastel, which also turns the sun cream.
   - **Fix:**
     - `bloom(color, 0.45–0.6, 0.05–0.5, 0.95–1.0)` with a soft-knee high pass (`input · max(v − t, 0) / max(v, 1e-4)`).
     - A budget for what glows:

       | Element | Linear |
       |---|---|
       | Hero (tail bar, headlights) | about 3 |
       | Feature (car outline, the beat's lamp or gate, the sounding note) | 1.4–2.5 |
       | Front-row edges | 0.8–1.4 |
       | Far edges | 0.35 |
       | Road edges | 0.55–1.0 |
       | Lane dashes | 0.3 |
       | Grid | 0.2 minor, 0.55 major |

     - `hitOf` → 1 + min(rings·1 + drop·1 + build·0.5, 2).
     - Acceptance test (RE): p1 ≤ 3/255 and median saturation ≥ 0.5 on every frame without a flash.

3. **Speed streaks pass through the lens** (both, blocker, checked).
   - Seen in 4 of 35 captures:
     - a red wedge across a third of rv-children-verse
     - a cream plank over the car in rv-children-breakdown
     - a glowing bar out of the roof in rv-adele-waterfront
   - In the aerial and high shots they read as rain or scratches.
   - **Cause:** 360 boxes fill the volume every camera sits in. They have no distance fade, and they are updated before the camera is placed (main.ts:306 vs :332).
   - **Fix:**
     - Update after the camera and drop any streak within about 6 m of it.
     - Fade by `smoothstep(5, 14, d) · (1 − smoothstep(120, 200, d))`.
     - Keep them in a corridor 4–16 m out and 0.5–9 m up.
     - Off in aerial shots, × 0.3 in high shots.
     - 120 by default, up to 360 in builds and drops.

4. **Cameras drive through traffic** (both, blocker, checked).
   - The low camera sits at 4.75 m lateral and the flyby at 6.35 m. Overtaken cars drive at 5.25 m, a body 4.35–6.15 m wide. The red wedges in rv-children-verse are a tail-light trail about 15 cm from the lens.
   - **Fix:**
     - The traffic plan reads the shot plan: drop any overtake that passes the camera's spot during a low, front or flyby shot.
     - Fade trails by `smoothstep(8, 20, distance to camera)`.
     - The Blender branch already gives traffic lights at both ends; today a car seen from its unlit end is a black brick.

5. **The aerial shot can never contain the car** (AD, checked).
   - **Cause:** the camera is at `(s−6, −4, 58)` aiming at `(s+45, 0, 0)`. The view centre is 49° down with a 25° half-field, and the car is 84° down. Five captures show an empty grid like a level editor.
   - **Fix:** a top-down shot centred on the car: 55 m up, `camera.up` along the heading so the road runs vertically, FOV 45. It becomes the one shot where the kick rings read as a pattern.

6. **Reflection speckle and crawling squiggles** (both).
   - **Cause:**
     - `city.ts:427–433` jitters each pixel's 12 taps by a static screen hash. That is a screen-door pattern the image slides under: salt-and-pepper around thin lines, and the car's reflection looks like TV static.
     - The `mx_noise` wobble at p.xz × 0.35 turns far reflections into a high-frequency zigzag.
     - One horizontal mirror plane leaves ramps dry or misregistered.
   - **Fix:**
     - Remove the jitter. Run one vertical gaussian blur on the half-resolution reflector target, smeared toward the viewer. This is net faster.
     - Wobble frequency 0.35 → 0.12, amplitude × `(1 − smoothstep(25, 120, d))`.
     - Ramps: tilt the mirror by the car's pitch, or SSR (about +2 ms).

7. **The grain is dirt, not grain** (both, checked).
   - **Cause:** ±0.006 linear added before tone mapping, with no time term. It is a fixed pattern that the toe mostly crushes.
   - **Fix:** `outputColorTransform = false`, `renderOutput(picture)`, then add animated noise at ±1.2–1.5/255 in display space, × (0.35 + luma).

8. **No stars ahead** (RE, checked).
   - **Cause:** the star cell seed (main.ts:71) goes negative across the half of the sky the drive faces, and TSL's `hash` converts it to an unsigned int, which saturates to 0. The intro and chorus skies have none; shots looking back have dozens.
   - **Fix:** offset each axis by +521 before combining, or use `mx_cell_noise_float`. Draw stars as soft fwidth discs.

9. **Risky shader maths** (RE).
   - `pow` on negative bases (city.ts:415, car.ts:47): use `pow2()`.
   - `spread = ds·0.11 + 1.3` (city.ts:414) is 0 at ds = −11.8, giving 0/0. Use `max(…, 0.5)`.
   - Reversed-edge `smoothstep` in several places is undefined in GLSL, which matters on the WebGL fallback after a GPU loss (see the Apollo stream note).

10. **Per-frame allocations** (RE).
    - `frameAt` returns a new object about 360× a frame in `Streaks.update`, and about 5× per car in traffic: roughly 600 objects a frame, which means GC hitches.
    - **Fix:** a `frameAt(r, s, out)` with scratch objects.
    - Also: the first frame of the 26.7 s low row takes about 165 ms on main as well (found by the Blender session). Something the warm-up misses.

## B. The synthwave signature: sun, mountains, grid, palette

**Done 2026-12-17** (uncommitted): items 11, 12, 13 and 16, with the owner's notes of the same day folded in.

- **Not done here:** item 15, the palette, which waits for the owner's decision. Item 14's fog as the sky's own gradient was also left out: the fog colour is now the horizon's × 0.25, not × 0.06.
- **The sun (item 11):**
  - 0.15 across, at 0.13 over the horizon.
  - A fixed sunset gradient (#FFE45C, #FF8A3D, #FF2E88), no longer the section's colour.
  - Seven bands in its lower 55 %, their gaps growing toward the bottom, stepping down one band a beat (the step eased over 120 ms), their edges smoothed by `fwidth`.
  - Halo 0.08.
- **The mountains (item 12):**
  - Height 30 + 330·u^1.6, from ridged waves.
  - The cells' diagonals drawn.
  - Interior lines 0.18, the ridge 0.8, the colours 40 % toward the horizon's, a dark fill, haze at the foot.
  - A valley where the sun stands.
  - The low end sways the heights 3 %.
- **The grid (item 13):**
  - Lines a set width in metres (0.10 m every 10 m, 0.30 m every 50 m), at least a pixel, dimmed as a pixel outgrows them.
  - Brightness 0.2 / 0.55 × exp(−d/700).
  - The far ground glows into the horizon.
  - Not on the pavements.
- **The grade (item 16):** a mild S-curve after tone mapping, the shadows lifted toward indigo.
- **The owner's notes** (*"the camera shake ... just looks like an earthquake"*; *"it would be nice to feel like we were moving even faster ... with song energy ... over all song, not by part"*):
  - **The shake:** the builds' and drops' 8–10 Hz shake is gone. A drop's first beat is one knock, damped within a quarter second; the kick moves the camera 1.2 cm, not 5. A slow drift of a few centimetres remains.
  - **The speed:**
    - The speed comes from the song's pace, 0.65 × its class + 0.35 × its energy score: 79 km/h at the stillest, 216 at the most frantic.
    - The mean over a song is now 81 (Someone Like You) to 212 km/h (Becoming Insane); it was 51 to 138.
    - The parts lean on it only a little: level ±6 %, a build +10 %, a hole −7 %, a drop +8 %, districts ±5 %.
    - The lane dashes now pass about every 10 m, 1 to 4 a beat (one a beat had passed at the beat's rate whatever the speed).
    - The chase camera is lower and closer, its lens widening with the speed (58–74°).
    - The picture blurs outward from the road's vanishing point by the speed: none from the aerial, less from the high and flyby shots.
    - The lamps' least spacing rose 9 → 12 m, so Someone Like You keeps a lamp every other beat.
- **Bench at 1440p, normal priority, pane closed:** worst p95 11.5 ms (Children), 12.0 ms (Sandstorm), 8.0 ms (Sk8er Boi).

11. **The sun is an oversized cream disc, and its bands are almost never seen** (both).
    - Radius 0.24 rad (half the frame's height). The colour bleaches to cream, and a green section gives a yellow-green sun.
    - The bands sit in the lower half, behind the skyline, so they show in 1 capture of 37. They scroll on time, not the beat, and their edges are aliased `step()`s.
    - **Fix:**
      - Radius 0.15, centre elevation 0.11.
      - A fixed gradient: top #FFE45C × 1.5, middle #FF8A3D × 1.25, bottom #FF2E88 × 1.05, kept under the bloom threshold.
      - Seven bands in the lower 55 %, gaps growing 3 → 14 %, stepping down one band per beat. Antialias the edges with fwidth.
      - Halo 0.18 → 0.08.
      - A valley in the mountains and a low skyline within ±8° of the heading, so the bands clear the ridge.

12. **The mountains are towering waveform curtains, brighter than the city** (both).
    - **Cause:** 90–1240 m high (up to 25°), nine summed sines (they read as an audio waveform), `fog: false`, full-strength lines. Aerial perspective runs backwards.
    - **Fix:**
      - Height 30 + 330·u^1.6 (at most about 8°).
      - Ridged noise (1 − |n|, 3 octaves) for peaks, and the quad diagonal for the classic triangulated wireframe.
      - Interior lines 0.18, ridge rim 0.8, colours 40 % toward the horizon.
      - Solid fill #0A0218, haze at the foot.
      - The low end sways the height 3 % instead of brightening it.

13. **The ground grid reads as graph paper** (both).
    - **Cause:** constant 1.4 px lines at every distance, both families bleached white, fading early and ending hard at the mountains, and drawn on the pavements too.
    - **Fix:**
      - Line width in world units: 0.10 m minor, 0.30 m major, at least 1 px.
      - Brightness 0.2 / 0.55 × exp(−d/700).
      - Fade each family by its own width.
      - Glow into the horizon: horizon colour × 0.3 × `smoothstep(900, 2600, d)`, and fog colour horizon × 0.06 → × 0.25, so ground and sky meet in a lit line.
      - No grid on the pavements.

14. **Depth** (both).
    - Edges are 2.6 px and full strength at 20 m and at 300 m alike.
    - **Fix:**
      - Edge width × mix(1, 0.5, `smoothstep(60, 700, d)`) and intensity × mix(1, 0.4, …).
      - Fog as the sky's own gradient per view direction (`scene.fogNode`), so distance dissolves into the glow.

15. **The palette is the concerts', not synthwave's** (AD). **Needs the owner's decision.**
    - **Cause:** the drive uses the shows' lively seeded palette (each section its own hue pair, any hue). Sandstorm comes out lime and lavender with a khaki sky; Children all green with an olive sky. The sky takes the primary (a lime primary makes it olive). A section boundary in view shows two or three unrelated pairs at once. Someone Like You's rose and peach is the one that works.
    - **Proposal:**
      - The seed still picks, but hues snap to anchors: magenta 325°, hot pink 345°, cyan 188°, violet 275°, orange 22° (±10°). No primary between 50° and 160°.
      - One pair for the whole song; sections vary only the accent and saturation.
      - A fixed sky: zenith #05010F, horizon #5A0F4A, a hot band #FF5C8A.
      - Still songs get a warm family.
    - This departs from the shows' rule.
    - **Decided (the owner, 2026-12-17): not taken.** *"the palette should remain seed based, not only limited to synthwave"*. The drive keeps the shows' seeded palette, any hue. Still open: whether the sky should take less of a lime or green primary, so it doesn't go olive.

16. **No grade** (AD).
    - **Fix:** after tone mapping, lift the shadows toward indigo: `+ (0.006, 0.0015, 0.014) × (1 − smoothstep(0, 0.08, luma))`, plus a mild S-curve.

## C. The music reading in the picture

**The kick's blast, built 2026-12-17** (uncommitted; the owner: *"the bass drum blast coming from the car needs a lot of work. it needs to have particle effects, and more detail and work rather than just an expanding circle with a little bloom"*). This is part of item 17. `rig/src/drive/blast.ts`, in the outlined looks:

- **Sparks:** a spray round the car and a jet back from under it, 30–240 a kick. White-hot cooling to the accent, they fall, bounce once and skid, drawn as streaks of their motion against the camera's.
- **Embers:** 6–30 a kick, drifting up and back for about a second.
- **A wall of light** rising off the ground at the shock front.
- **On the ground** (`city.ts`'s `blastGround`): the front a crisp line that shoots out and slows (14–45 m, no longer a steady 150 m/s across the city), white-hot as it leaves; a faint glow just inside it; a dashed echo at 60 %; a flash under the car.
- **The strength (first version):** the kit's velocity × the section (drop 1.25 … hole 0.45, a build rising) × the class (still 0.45 … frantic 1.05), thinned for kicks closer than 0.3 s. A drop's first kick is always the strongest.
- **Cut to the song's moments, the same day.** The owner, seeing it: *"doing it on every kick for the whole song seems like a lot. most of the other elements that play along with the song are much more subtle"*.
  - It now fires only on a drop's first kick (full strength) and the first kick of a chorus that doesn't follow a chorus or a drop (by the class, 0.45–1.05). The rule is `route.ts`'s `blastMoments`, with a test.
  - That is 0–5 times a song in the test maps (Sandstorm 5 of 368 kicks, Children 2 of 485, Someone Like You none: no kit).
  - The road's rings go with it, so ordinary kicks no longer brighten the near field.
  - The kick itself moves into the city in the music pass (docs/DRIVE-WORLD-PLAN.md).
- **On the GPU:** a kick writes its particles into a ring of 4096 + 1024 slots, and the shader places them by the song's time, so a seek respawns the last 1.7 s.
- **Cost:** none measurable. Sandstorm alternating with and without it (`BLAST=0`, `?blast=0`) gave row medians 3.6–4.2 ms either way.
- **Not done:** the rest of item 17. The barriers, the car's strips and bar, and the lamps still beat with the kick.

17. **The kick either doesn't read (AD) or pumps the whole lower frame (RE)**, the same root cause.
    - **Cause:**
      - Ring lines are 1.5 px, so the ring itself is legible in 1 frame of 4.
      - `kickRings` in `hitOf` (×3, 9 m wide, 150 m/s) brightens the whole near field within 0.1 s. The meters, sun halo, lamps, under-glow, barriers and lens all move together, so double kicks become flicker.
    - **Fix:** the ring is the event.
      - A 3–4 px leading edge at about 1.2, with a soft trail (σ 2.5 m), at 90 m/s.
      - Ring weight in `hitOf` 3 → 0.6.
      - The kick keeps the ring, the lamp being passed, the under-glow and a small lens push (−2.5° in 60 ms, back over 180 ms).
      - The mountains follow the sub. Sun halo kick 0.25 → 0.05.
      - Target: at most 10 levels of frame change per kick.

18. **One instrument, one channel** (AD, structural).
    - **Today:** every hit multiplies brightness, so everything piles into "brighter".
    - **Proposal:**
      - Kick: the ground and the camera.
      - Snare: beacons and signs.
      - Hats: the chasers and streak spawns.
      - Voice: the melody line.
      - Bass: the mountains' sway and the sky's swell.
      - Each with anticipation, hit and release.

19. **The melody tubes smear across the foreground** (both).
    - **Cause:** 0.34 m square boxes at the chase camera's eye height about 10 m out, ×6 while sounding, so they pass the lens as bloom-blown slabs. They sit on the same lines as the lamp poles (9.0 vs 9.1 m) and the highway gate legs (8.0), so they pierce them. Pitch steps read as glitches.
    - **Fix:**
      - Cylinders r 0.06–0.08 with a hot core.
      - Street height 7–14 m by pitch, so the line runs as a lit cornice above the car; 4–8 m on the highway.
      - 0.25 ahead, 1.6–2.5 while sounding, release exp(−t/0.3–0.6).
      - Join notes under about 0.2 s with risers.
      - Fade within 6–18 m of the camera.
      - Move them clear of the poles and gate legs.

20. **The build has no tension; the drop leaves the tunnel late** (AD).
    - **Today:** a build brightens everything, which reads as release.
    - **Fix:**
      - Over the build: saturation 1 → 0.55, vignette up, sky to 50 %, streaks × (1 + 2b).
      - The gates strobe on quarters, then eighths, then sixteenths (at most on the beat above 120 BPM; RE).
      - The camera lowers 2.7 → 1.6 m.
      - **"The breath":** exposure ramps 1.0 → 0.4 over the build's last beat, and the drop's downbeat snaps it back.
      - The tunnel's walls, roof and blocks end exactly at `sAt(drop) + the camera's distance behind the car`, so the lens crosses the portal on the one. Today it is 0.3–1 s late, because blocks overrun by up to 26 m and the gate's crossbar is buried in the roof.

21. **The building meters are noise** (AD).
    - 1 px floor lines on 72 % of the buildings carry no area.
    - **Fix:**
      - Front row only, about 30 % of the buildings.
      - A lit floor is a 0.9 m window band at 0.6; the top two lit floors at 1.4.
      - The voice meter goes on the billboard frames.

22. **The streetlights, the road's founding idea, don't register** (both).
    - **Cause:** black poles with no edges, so the heads float. Pools at 0.018 are invisible.
    - **Fix:**
      - An additive cone from each head, 0.05 rising to 0.22 as its beat passes.
      - Pools 0.06.
      - Pole edges 1.2 px at secondary × 0.25.
      - Slim bar heads.
      - Signals get poles.

23. **Gates blow out** (AD).
    - **Fix:**
      - Passing flare 5 → 2.2 with a 40 ms attack.
      - Downbeat gates 0.36 m thick, others 0.2 m, plus an inner frame.
      - Offset them +4 m from the lamp arms they stack on (RE).

## D. Structural: polish alone won't fix these

Items 25–27 and 30 are planned in docs/DRIVE-WORLD-PLAN.md (2026-12-17): a kit of snap-together pieces and rules that build buildings from them, in place of item 26's five shapes.

24. **The ballad and the frantic track share one grammar** (AD). The energy class changes speed and hold length only. **Needs the owner's decision.**
    - Proposed table (still → frantic):

      | Setting | still | slow | mid | fast | frantic |
      |---|---|---|---|---|---|
      | Bloom | 0.75 | 0.7 | 0.6 | 0.55 | 0.5 |
      | Streaks | 0 | 40 | 120 | 200 | 300 |
      | Gates every (bars) | 4 | 4 | 2 | 1 | 1 |
      | Roll on bends (rad) | 0 | 0.02 | 0.05 | 0.07 | 0.10 |
      | Shake (m) | 0 | 0 | 0.02 | 0.04 | 0.06 |

    - Fog × 2.0 → 0.8 and traffic × 0.3 → 1.5, still → frantic.
    - Still songs: more stars, mist, a lower and larger sun.
    - Frantic songs: chromatic split on kicks, a snare strobe in drops.
    - **Decided (the owner, 2026-12-17):** the class's difference is the speed you feel, not a different look: *"maybe the difference is the perceived speed for ballads to frantic songs? could basically stretch out the elements and then have them move faster?"* So a frantic song stretches out (lights drawn long, the beat-placed lamps and gates further apart) and rushes past; a ballad glides, its lights round. The shake row is out (the owner: no shake). The base speed already follows the whole song's pace (pass B, 79–216 km/h).
    - **The order (agreed 2026-12-17):**
      1. The blast cut to drops.
      2. The music's homes in the scene (the owner: *"all sound good until we test and see them"*).
      3. This section's world pass (items 25–30), each piece built with its home's hook.
      4. Section C's music pass, tuned on the finished world.
      5. An intro and an outro.

25. **District design** (both).
    - **Waterfront:** the "open water" is the ground grid with the sun reflected in graph paper. It needs real water: no grid, fully wet, a horizontal ripple breaking the reflections into dashes, a glitter path under the sun, a lit shoreline and sea wall.
    - **Outskirts:** a grid and a few boxes. They need neon-outline palms, pylons with catenary wires (the kick ring running along them), low warehouses and billboards.
    - **Highway:** a visible deck and light towers.
    - **Tunnel:** ceiling strips every 4 m with the beat's strip bright, and seams on the walls only (today the seams nest into debug-frame rectangles).

26. **Every building is a box** (AD). Five archetypes by seed:
    - a pinstriped slab
    - an Art Deco crown with setbacks and a spire
    - a chamfered octagon
    - a cylinder
    - a podium with a rooftop billboard
    - Plus roof furniture: tanks, AC boxes, antenna clusters.

27. **Windows are muddy dice** (both).
    - **Cause:** 2 m squares at 4 % in the crown colour: neither dark nor lit, and they make a 40 m tower read as six storeys.
    - **Fix:**
      - Slits 22 × 45 % of a 1.6 × 3.6 m cell, 8–14 % lit at about 0.9 (#FFD49A or the crown hue), unlit at 0.
      - 30 % of buildings with ribbon windows.

28. **Camera language** (AD).
    - **Today:** every shot is a rigid offset from the car.
    - **Proposal:**
      - Moves (crane, dolly, orbit) eased over a phrase.
      - Cuts and flyby passes landing on downbeats (today the flyby pass falls 1.4 s after the cut, on nothing).
      - Open the drop on the chase, not the flyby (today the drop's first second is a distant speck).
      - Chase framing: car about 15 % of the width, pos `(s − 6.8, lane·0.6, 1.8)`, aim `(s + 16, lane, 1.3)`, FOV 50–60, a ±0.8 m float and yaw leading into bends. Today the car, the vanishing point and the sun stack on one axis, and the bottom third is the loudest part of the frame.
      - The low shot used at most one cue in four.

29. **The hero car** (both). Mostly covered by the Blender branch. Check that its material doesn't keep the grey-clay sheen, the rim term (1 − |n·v|)^5 × 5, which acts as a fill on flat panels.
    - Black gloss: Fresnel 0.04 + 0.96(1 − n·v)^5 times a sky-gradient environment.
    - A 2.5–3 px outline (`LineSegments2` / `Line2NodeMaterial`, since WebGPU lines are 1 px), brighter than the buildings.
    - The under-glow drawn in the road shader around the car (it is a floating slab today, and it would then also show correctly in the reflection).
    - Emissive trim strips with UVs along them, so the car can chase the hats.

30. **Signs** (both).
    - **Today:** placeholder glyphs, and coplanar boards z-fight (the same `faceLat` for every board on a wall).
    - **Fix:**
      - Offset each board 0.03 m × its index.
      - Antialiased strokes at least 1.2 px wide.
      - An SDF word bank (HOTEL, BAR, 24H, ARCADE, a few katakana words).
      - Billboards show the cover art under the rig's cover rules, or the meters as a spectrum. Never lyrics.

## What works: keep it

- The downtown canyon with the sun at the street's end. rv-sk8er-d2, spires framing the sun, is the best image in the set.
- The red tail-light bar.
- Someone Like You's rose and peach palette.
- The beat-locked corridor of lamps and gates, as an idea.
- The layering in the high shot.
