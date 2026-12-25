// Keyed choices: the seed reaches structural choices only (which formation, which wall programme, which palette
// pairing, which programme of a family), never timing (docs/SHOW-LANGUAGE.md section 4, "Determinism"). A choice is
// keyed by what it is for, so the same look in a song always resolves the same way (recurrence) and adding an entry
// elsewhere does not reshuffle it.

/** A 32-bit hash of the seed and a key (FNV-1a, then a final avalanche). */
export function hashKey(seed: number, key: string): number {
  let h = (0x811c9dc5 ^ (Math.floor(seed) >>> 0)) >>> 0;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0; h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0; h ^= h >>> 16;
  return h >>> 0;
}
/** A number in [0, 1) for the key. */
export function chance(seed: number, key: string): number { return hashKey(seed, key) / 4294967296; }
/** One of the items for the key (the first when there is one). */
export function pick<T>(seed: number, key: string, items: readonly T[]): T {
  if (!items.length) throw new Error(`pick: nothing to pick for ${key}`);
  return items[hashKey(seed, key) % items.length];
}
/** A seeded order of the items for the key (Fisher-Yates on the keyed stream). */
export function shuffle<T>(seed: number, key: string, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = hashKey(seed, `${key}#${i}`) % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
/** The track's seed from the map: its audio hash, as the generative wall takes it (rig/src/wall.ts trackSeed). */
export function trackSeed(sha: string | undefined, slug: string): number {
  const s = sha && /^[0-9a-f]{8}/i.test(sha) ? parseInt(sha.slice(0, 8), 16) : hashKey(0, slug);
  return s >>> 0;
}
