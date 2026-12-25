// Palette families and how a section's tags pick one. The measured input is `tags_relative` (how this section
// differs from the rest of the song, as z-scores); the song-level tags (a prior) set the default and break ties.
// No genre presets: a tag contributes a weight to a family, and the section's own evidence does the rest.
import type { Palette } from "./cues.ts";
import type { MapSection, SongMap } from "./map.ts";

export type Family = "hot" | "cold" | "warm" | "dark" | "electric" | "mono";
export const FAMILIES: Family[] = ["hot", "cold", "warm", "dark", "electric", "mono"];

export const VARIANTS: Record<Family, Palette[]> = {
  hot: [
    { primary: "#ff2410", secondary: "#ffd9a0", accent: "#ffffff", wall: "#ff2a10" },
    { primary: "#ff4a00", secondary: "#ffb060", accent: "#fff4e0", wall: "#ff3a10" },
    { primary: "#e8102c", secondary: "#ffffff", accent: "#ffa030", wall: "#c01020" },
  ],
  cold: [
    { primary: "#2848ff", secondary: "#30e0ff", accent: "#8060ff", wall: "#1020a0" },
    { primary: "#1838c8", secondary: "#50c8ff", accent: "#c0c0ff", wall: "#102080" },
    { primary: "#2060ff", secondary: "#60ffff", accent: "#ff50a0", wall: "#1030b0" },
  ],
  warm: [
    { primary: "#ffa030", secondary: "#ffd060", accent: "#ff50a0", wall: "#c06010" },
    { primary: "#ff8020", secondary: "#ffe080", accent: "#ff70c0", wall: "#b05010" },
    { primary: "#ffb040", secondary: "#fff0c0", accent: "#30e0ff", wall: "#c07020" },
  ],
  dark: [
    { primary: "#6030c0", secondary: "#ff2040", accent: "#402080", wall: "#200840" },
    { primary: "#4020a0", secondary: "#c01030", accent: "#8040ff", wall: "#180630" },
  ],
  electric: [
    { primary: "#30ff40", secondary: "#ff30ff", accent: "#30e0ff", wall: "#104020" },
    { primary: "#30e0ff", secondary: "#ff30ff", accent: "#30ff40", wall: "#102840" },
    { primary: "#ff30ff", secondary: "#30e0ff", accent: "#ffffff", wall: "#301040" },
  ],
  mono: [
    { primary: "#e8e8ff", secondary: "#ffffff", accent: "#30ff40", wall: "#202030" },
    { primary: "#ffffff", secondary: "#c0c0ff", accent: "#ff2040", wall: "#202028" },
  ],
};

/** What each MuQ-MuLan tag says about the palette. Tags not listed say nothing. */
const TAG_WEIGHTS: Record<string, Partial<Record<Family, number>>> = {
  "aggressive, heavy, brutal music": { hot: 1.0, dark: 0.3 },
  "energetic, intense, powerful music": { hot: 0.6, electric: 0.4 },
  "calm, quiet, gentle music": { cold: 1.0 },
  "moderate energy music": { warm: 0.3 },
  "fast tempo music": { electric: 0.3, hot: 0.2 },
  "very fast, frantic music": { hot: 0.5, electric: 0.5 },
  "medium tempo music": { warm: 0.2 },
  "slow tempo music": { cold: 0.6 },
  "angry, furious music": { hot: 0.8, dark: 0.4 },
  "dark, menacing, ominous music": { dark: 1.0 },
  "dreamy, atmospheric, ambient music": { cold: 0.8 },
  "tense, anxious, suspenseful music": { dark: 0.7 },
  "melancholic, sad music": { cold: 0.7 },
  "euphoric, uplifting, joyful music": { warm: 1.0 },
  "distorted electric guitars": { hot: 0.5 },
  "electronic synthesizers": { electric: 0.8 },
  "sparse, minimal arrangement": { mono: 0.6 },
  "orchestral strings": { cold: 0.3, mono: 0.3 },
  "acoustic instruments": { warm: 0.6 },
  "thrash metal": { hot: 0.8 },
  "heavy metal": { hot: 0.7 },
  "alternative rock": { warm: 0.2, hot: 0.2 },
  "folk rock": { warm: 0.6 },
  "pop": { warm: 0.5 },
  "ballad": { cold: 0.5, warm: 0.2 },
  "psytrance, psychedelic trance": { electric: 1.0 },
  "electronic dance music": { electric: 0.9 },
};

/** Tags that change the vocabulary or the pulse rather than the colour. */
export const DENSE_TAGS = new Set(["dense, wall-of-sound arrangement"]);
export const SPARSE_TAGS = new Set(["sparse, minimal arrangement"]);
export const SLOW_TAGS = new Set(["slow tempo music", "calm, quiet, gentle music", "dreamy, atmospheric, ambient music"]);
export const FAST_TAGS = new Set(["fast tempo music", "very fast, frantic music"]);

export interface FamilyScores { scores: Record<Family, number>; family: Family }

/** Score every family for a section: the song's own tags as the base, the section's relative tags on top. */
export function scoreFamilies(map: SongMap, section: MapSection): FamilyScores {
  const scores: Record<Family, number> = { hot: 0, cold: 0, warm: 0, dark: 0, electric: 0, mono: 0 };
  const add = (tag: string, z: number) => {
    const w = TAG_WEIGHTS[tag];
    if (!w) return;
    for (const f of FAMILIES) if (w[f]) scores[f] += z * w[f]!;
  };
  // the song prior: every group's ranked tags by their similarity (small numbers, ~0.1-0.8)
  for (const tags of Object.values(map.character?.song_tags ?? {})) {
    for (const [tag, s] of tags.slice(0, 2)) if (s > 0) add(tag, 0.5 * s);
  }
  // the measured view: z-scores against the song's other sections
  const rel = section.tags_relative;
  if (rel) {
    for (const [tag, z] of rel.up) add(tag, z);
    for (const [tag, z] of rel.down) add(tag, z);   // z is negative here
  }
  let best: Family = "mono";
  for (const f of FAMILIES) if (scores[f] > scores[best] + 1e-9) best = f;
  return { scores, family: best };
}

export function hasTag(section: MapSection, set: Set<string>): boolean {
  return (section.tags_relative?.up ?? []).some(([t]) => set.has(t));
}
