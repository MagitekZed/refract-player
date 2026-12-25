// A song made ready for the drive: the kit carried through the analysis' gaps (as the planner reads it), the song read,
// the seed (the track's own unless one is asked, as the generated shows'), and the palette that seed draws, the
// generated shows' own (planner/src/library/palette.ts): a song's drive wears its show's colours.
import { carryKit } from "../../../planner/src/kit-carry.ts";
import { readSong } from "../../../planner/src/reading/index.ts";
import type { Reading, ReadableMap } from "../../../planner/src/reading/types.ts";
import { songPalette, GENERATED, type SongPalette } from "../../../planner/src/library/palette.ts";
import { trackSeed } from "../../../planner/src/library/rng.ts";
import { planRoute, type DriveMap, type Route } from "./route.ts";

export interface DriveSong { map: DriveMap; reading: Reading; seed: number; palette: SongPalette; route: Route }

export function driveSong(raw: unknown, seed?: number): DriveSong {
  const map = carryKit(raw as never) as unknown as ReadableMap & DriveMap;
  const reading = readSong(map);
  const tags: Record<string, number> = {};
  for (const group of Object.values((map as { character?: { song_tags?: Record<string, [string, number][]> } }).character?.song_tags ?? {})) for (const [t, s] of group) tags[t] = s;
  const s = seed ?? trackSeed(map.track.source_sha256, map.track.slug);
  const palette = songPalette(tags, reading.energy.class, s, GENERATED);
  return { map, reading, seed: s, palette, route: planRoute(map, reading, s, palette) };
}
