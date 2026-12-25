# Look references for the final stage and rig

Photos the owner picked on 2026-11-07 as "things that would be cool to be able to emulate" when the
final stage and rig are designed: options and ideas to draw on, in the owner's words, not a target to
copy exactly. The images stay out of git (copyright) in `<work_dir>/reference/look/` under the
file names given below; this note records what each one asks of the rig, the renderer and the
planner. The engine spike
([../rig/README.md](../rig/README.md)) is a placeholder layout; the owner signed off on its *look*
(froxel haze), not on its stage.

## 1. Arena lattice, mono palette (`armin-arena-lattice.webp`)

Armin van Buuren in an arena. A web of hundreds of thin white-violet beams crossing above the crowd,
sourced from laser positions all round the room: on the stage, on the arena rigging, and behind
and beside the audience. Green-lit truss pyramids along the stage edge as the scenic element.

- Lasers are **room fixtures, not stage fixtures**: positions anywhere in the volume, including
  behind the camera, at several heights. The rig model needs laser mounts off the stage.
- Fans of 20 to 40+ beams per projector; beams cross to make a lattice the audience sits inside.
  The camera that sells it is in the crowd looking up or an aerial, not front-of-house.
- A near-monochrome palette with one accent (green) carries the frame. Palette discipline is the
  taste rule, not a limit of the hardware.
- Scenic pyramids with internal wash: the LED wall placeholder becomes a small set-piece library
  (truss shapes lit from inside).

## 2. Blue ceiling of beams (`blue-lattice-ceiling.webp`)

A festival tent or hall, every beam in one blue-violet with magenta accents. Six overhead laser
positions above the stage spray fans down and outward; side positions at mid-height shoot
horizontally across the room, so the beams form a low ceiling over the heads.

- Fans at **different heights cross to make planes**: an overhead sheet plus a head-height canopy.
  That is two laser layers (high and low) with distinct jobs, which the planner can treat as two
  fixture classes.
- Symmetric left/right fans, which the mirrored-pair rule already gives us.
- Dense beams need the haze: every one is a haze-lit volume. The spike draws lasers as thin
  camera-facing quads with bloom; at this density they will need to scatter into the froxel grid
  too (an engine item, see below).

## 3. Rainbow fans at a festival stage (`festival-rainbow-fans.webp`)

Outdoor stage, decorated. Dense fans in red, pink, orange, cyan and green, leaving the stage top
and rising out of the frame over the crowd.

- **Per-beam colour inside one fan** (RGB lasers splitting colours), not one colour per fixture.
  The laser fixture class needs a colour-per-beam parameter.
- Beams that leave the frame upward read as scale. Our stage box needs sky above the portal and
  haze that continues up, not a ceiling.
- Full-saturation multi-colour is a character choice (a happy, loud song); the map's relative tags
  are what should reach for it.

## 4. Club, few thick beams, LED triangle (`club-thick-beams-led-triangle.webp`)

A club. A handful of wide red and green beams from the stage sides over the crowd, a lit LED
triangle as the centrepiece, heavy haze that the red beams colour, PAR cans in the overhead truss.

- **Few thick beams beat many thin ones** at small scale: beam width and count are show
  parameters, and sparse is a valid state ("slow things in metal").
- The haze itself takes the colour of the lasers. That is volumetric scattering from the lasers,
  which the spike's emitter pass does not do yet.
- A geometric LED centrepiece (outline + pixels) as an element the structure layer can introduce.

## 5. Lasers from the ceiling over the crowd, warm spots behind (`subtronics-ceiling-lasers.webp`)

A hall. Cyan laser beams by the dozen, from the stage top *and* from rigging positions above the
audience aimed back toward the stage, so the beams converge on the performer. Behind them a row of
amber spot fans on the stage, red washes on the side walls, and overhead truss covered in printed
circuit-board scenic panels forming a chevron over the room.

- **Lasers mounted over the audience, pointing at the stage.** The reverse of the usual direction;
  with the room mounts from photo 1 this is just another position and aim.
- **A cool lattice in front of a warm fan**: cyan lasers against amber spots is a two-colour
  complementary palette, and the spots we already have are the warm half.
- **Scenic truss covers**: the trusses themselves as printed or lit set pieces over the crowd, not
  only over the stage. Set-piece library again, now including overhead pieces.

## 6. Floor-mounted fans, red and white (`floor-fans-red-white.webp`)

A concert stage. Five laser projectors at deck level fan upward in clean symmetric Vs, red and
white only, crossing above the performers; one spot on the singer; a black room otherwise.

- **Floor positions**: fans that rise from the deck rather than fall from a truss. Another mount
  class for the laser fixture.
- **Two colours and clean geometry carry a frame on their own**; the sparseness is the point.
  This is the near-black canvas rule applied to lasers.
- The symmetric Vs are mirrored pairs exactly, the spike's rule holds.

## 7. Haze with texture, stage-side fans over the heads (`brooklyn-mirage-haze.webp`)

Outdoor venue. Cyan, violet and blue beams from several stage and overhead positions, some shooting
low over the heads of the crowd from the stage sides; a bright LED logo screen behind; and haze that
is visibly *cloudy*, drifting in patches that the beams light unevenly.

- **Heterogeneous haze.** The fog is not a uniform density; it has structure that drifts. A noise
  field modulating the froxel density (cheap in the scatter pass) gives this; the owner's "volumetric
  haze/fog" wish was this picture.
- **Low beams over the crowd from the stage sides**: aims that cross the house at head height, so
  the camera in the crowd gets beams passing close by.
- **A three-tone cool palette** (cyan, violet, blue) reads as one look: palettes can be families,
  not single hues.
- The LED screen is bright enough to light the haze in front of it; the LED wall as a light source
  for the fog, which the spike does not do.

## What these ask of the engine beyond the spike

1. **Lasers that light the haze.** Add the laser beams to the froxel scatter pass (thin, bright
   cylinders instead of cones) or an equivalent cheap pass, so thick beams glow and colour the fog
   (photos 2, 4 and 7). Budget: the current pass is 5 ms of 16.7 at the finest grid.
2. **Haze with structure**: a drifting noise field on the froxel density (photo 7), as a show
   parameter alongside density.
3. **Laser mounts anywhere**: stage, deck floor, overhead rigging over the audience, side walls,
   behind the camera; fans with per-beam colour and a beam-count parameter (photos 1 to 3, 5, 6).
4. **A camera that can sit in the crowd** looking up through the lattice, plus the aerial; the creep
   and cut rules stay.
5. **Scenic set pieces**: lit truss pyramids, an LED triangle, printed truss covers over the room, in
   a small library in place of the single LED wall; and the LED wall itself lighting the haze.

None of this changes the engine decision; it is the brief for the real rig in Phase 2.

## What the rig spike now covers (2026-11-07, after the engine decision)

The spike in [../rig/](../rig/README.md) was extended along the list above; captures in
`rig/spike/` show each item on the One cue sheet, and the README's table has the cost of each.

1. **Lasers that light the haze: covered.** Every lit laser beam goes into the froxel scatter pass as a
   thin cylinder (no 1/d², extinction along the beam, Henyey-Greenstein toward the camera; energy
   conserved when the beam is widened to the grid), culled per 8x8-column tile so the cost is a
   fraction of a millisecond whatever the beam count. The sharp core stays in the emitter pass. Beam
   width is a laser parameter (`width`, metres), so photo 4's few thick beams are a cue away.
2. **Haze with structure: covered.** A two-octave Perlin field drifting with a wind vector modulates
   the froxel density (`haze_noise` in the cue sheet's look block, and `structure` / `scale` / `wind`
   on the `haze` action). Zero amount is the signed-off uniform haze, bit for bit.
3. **Laser mounts anywhere: covered.** A laser lane is a mount with its own pan axis and aim
   (`mountFrame`), beam count and width; the demo has four positions driven by the unchanged `lasers`
   cues: the upstage corners, the apron floor (photo 6's red/white Vs), rigging over the audience aimed
   at the stage (photo 5), and the house sides at mid-height crossing over the heads (photos 2 and 7).
   Per-beam colour is the `colours` list on a laser cue, cycled along the fan (photo 3).
4. **A camera in the crowd: covered** as the `crowd` preset (in the house at head height looking up
   through the lattice; key 4), usable from the cue sheet's `camera` action like the others; the creep
   and cut rules are untouched. The aerial is one more preset when the planner wants it.
5. **Scenic set pieces and the LED wall lighting the haze: not covered.** Still Phase 2 rig work.
