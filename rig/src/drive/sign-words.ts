// The night drive's signs' words (docs/DRIVE-WORLD-PLAN.md sections 6 and 12, phase 6's first step). Pure and seeded:
// what a sign says, by its district and its kind, out of a bank of made-up names, English-like and Japanese-style, and
// the plain nouns a street's signs say (hotel, bar, noodles, parking). No real brands, never lyrics. And the city
// grid's streets' names, made up the same way, for the posts at their corners.
import { stream, type District } from "./route.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";

/** How a word is written: Latin capitals, or kana and kanji (set down a blade, across a board). */
export type Script = "latin" | "kana";
export interface Word { text: string; script: Script }

/** The plain nouns a street's signs say, by the kind of place: none of them a brand. */
export const NOUNS: Record<"strip" | "downtown" | "waterfront" | "highway", string[]> = {
  strip: ["MOTEL", "BAR", "CLUB", "ARCADE", "KARAOKE", "NOODLES", "LIQUOR", "OPEN", "24H", "DINER", "TATTOO", "PAWN", "DANCE", "HOTEL", "CINEMA", "PIZZA", "COCKTAILS", "LOUNGE", "VACANCY", "BOWLING", "RAMEN", "SUSHI", "DONUTS", "GAMES", "VIDEO", "RECORDS", "CAFE", "LIVE MUSIC", "PIERCING", "LAUNDRY", "TACOS", "BURGERS"],
  downtown: ["HOTEL", "PLAZA", "TOWER", "BANK", "CENTRAL", "TRUST", "EXCHANGE", "GALLERY", "THEATRE", "STUDIO", "GRAND", "METRO", "TERMINAL", "PHARMACY", "BOOKS", "CAFE", "BISTRO", "PARKING", "TAXI", "SUITES", "OFFICES", "MARKET"],
  waterfront: ["FISH", "OYSTERS", "PIER", "BOATS", "MARINA", "SEAFOOD", "HARBOUR", "FERRY", "CHARTERS", "BAIT", "TACKLE", "LOFTS", "SAILS", "CRAB", "DOCKS"],
  highway: ["GAS", "FOOD", "LODGING", "AUTO", "TIRES", "PARTS", "MOTEL", "DINER", "TRUCK STOP", "STORAGE", "OPEN 24H", "CAR WASH", "TOWING", "FREIGHT", "DEPOT", "SUPPLY"],
};
/** The same, in Japanese: plain nouns (ramen, karaoke, hotel, an izakaya, sushi, a cafe, medicine, sake, parking, open
 *  for business, noodles, grilled meat, books, electrics, games, a bar, a club, a pachinko-less arcade). */
export const NOUNS_JP = ["ラーメン", "カラオケ", "ホテル", "居酒屋", "寿司", "喫茶", "薬", "酒", "駐車場", "営業中", "麺", "焼肉", "書店", "電気", "ゲーム", "バー", "クラブ", "うどん", "定食", "珈琲"];
/** The kana a made-up Japanese-style name is made of (katakana, as a shop's name would be). */
const KANA = ["ア", "イ", "カ", "キ", "ク", "コ", "サ", "シ", "ス", "セ", "タ", "チ", "ト", "ナ", "ニ", "ノ", "ハ", "ヒ", "フ", "ホ", "マ", "ミ", "ム", "メ", "モ", "ヤ", "ユ", "ヨ", "ラ", "リ", "ル", "レ", "ロ", "ワ", "ン", "ガ", "ギ", "ゴ", "ザ", "ジ", "ズ", "ダ", "デ", "ド", "バ", "ビ", "ブ", "ベ", "パ", "ピ", "プ", "ー"];

/** A made-up name's parts: it starts on an onset, a vowel, and ends on one of the endings. */
const ONSETS = ["K", "Z", "V", "N", "T", "X", "R", "S", "D", "L", "M", "KR", "TR", "ZH", "QU", "B", "G", "P", "SK", "DR", "V", "N"];
const VOWELS = ["A", "O", "E", "I", "U", "Y", "A", "O"];
const MIDDLES = ["R", "N", "L", "X", "V", "K", "M", "Z", "ND", "RT", "LV", "SH"];
const ENDINGS = ["ON", "EX", "IA", "US", "ORA", "IX", "EN", "AL", "IKA", "ANO", "IS", "ETTE", "OVA", "ARO", "UNE", "OR", "AXA", "EON"];
/** Names a made-up one might come out as by chance, and must not: brands, kept off the city's signs. */
export const NOT_NAMES = new Set(["SONY", "ZENITH", "NOKIA", "XEROX", "KODAK", "SEGA", "ATARI", "NIKON", "CANON", "TESLA", "LEXUS", "ROLEX", "PRADA", "VOLVO", "SKODA", "AUDI", "ASUS", "ACER", "INTEL", "AMAZON", "VISA", "KIA", "LEGO", "IKEA", "NIKE", "ADIDAS", "PUMA", "FILA", "OREO", "PEPSI", "SUBARU", "MAZDA", "NISSAN", "TOYOTA", "HONDA", "YAMAHA", "CASIO", "SEIKO", "SANYO", "RICOH", "KONAMI", "CAPCOM", "TAITO", "NAMCO", "OMEGA", "TIDE", "ZARA", "NOVA", "LUXOR", "TORUS", "DELL", "KORAL", "SALEM", "DOVE", "AVIS", "XENON", "LYRA", "NEXUS", "VERTEX", "ZORA", "SOLARA", "KIRA", "LUNA"]);

/** What a made-up name must not hold: words a sign in a show should not say. */
export const NOT_IN_NAMES = /SEX|FU[CK]|NIG|CUM|TIT|DI[CK]|ASS|PUS|COC|KK|NAZ|RAPE|SHIT|FAG|PORN|DAMN|HELL|JIZ|SLUT|WHOR|ANAL|BUTT|POO|PEE|KIL|DIE|DEAD|GUN/;
/** A made-up name, English-like: two or three syllables, capitals, never one of NOT_NAMES nor holding NOT_IN_NAMES. */
export function madeUpName(rnd: () => number): string {
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  for (;;) {
    let w = pick(ONSETS) + pick(VOWELS);
    if (rnd() < 0.55) w += pick(MIDDLES) + pick(VOWELS);
    w += pick(ENDINGS);
    w = w.replace(/([AEIOUY])\1+/g, "$1");
    if (w.length >= 4 && w.length <= 9 && !NOT_NAMES.has(w) && !NOT_IN_NAMES.test(w)) return w;
  }
}
/** A made-up name, Japanese-style: two to four katakana (a long mark never first). */
export function madeUpKana(rnd: () => number): string {
  const n = 2 + Math.floor(rnd() * 3);
  let w = "";
  while (w.length < n) { const k = KANA[Math.floor(rnd() * KANA.length)]; if (!(k === "ー" && (w.length === 0 || w.endsWith("ー")))) w += k; }
  return w;
}

/** The kinds of place, for the nouns: the grid's families, the rest by the nearest. */
export function placeOf(district: District): keyof typeof NOUNS {
  return district === "strip" ? "strip" : district === "waterfront" ? "waterfront" : district === "downtown" ? "downtown" : "highway";
}

/** How often a sign is in Japanese, by the place. */
const KANA_SHARE: Record<keyof typeof NOUNS, number> = { strip: 0.4, downtown: 0.25, waterfront: 0.2, highway: 0.1 };

/** What a sign says: by the route's seed, the sign's own seed, its district and its kind (0 a board, 1 a blade, 2 a
 *  billboard). A blade is more often in Japanese (set down it); a board a name and its noun, a name, or a noun; a
 *  billboard a name. */
export function signWord(routeSeed: number, seed: number, district: District, kind: number): Word {
  const rnd = stream(hashKey(routeSeed, `drive:sign:${seed}`));
  const place = placeOf(district);
  const kana = rnd() < KANA_SHARE[place] * (kind === 1 ? 1.6 : 1);
  if (kana) {
    const r = rnd();
    const text = r < 0.45 ? NOUNS_JP[Math.floor(rnd() * NOUNS_JP.length)] : r < 0.8 ? madeUpKana(rnd) : madeUpKana(rnd) + NOUNS_JP[Math.floor(rnd() * NOUNS_JP.length)];
    return { text: text.slice(0, 7), script: "kana" };
  }
  const noun = NOUNS[place][Math.floor(rnd() * NOUNS[place].length)];
  const r = rnd();
  if (kind === 2) return { text: madeUpName(rnd), script: "latin" };
  // (a blade holds a short word: down it, a letter a cell)
  if (kind === 1) return { text: r < 0.5 && noun.length <= 7 && !noun.includes(" ") ? noun : madeUpName(rnd).slice(0, 7), script: "latin" };
  const text = r < 0.35 ? `${madeUpName(rnd)} ${noun}` : r < 0.65 ? madeUpName(rnd) : noun;
  return { text: text.length <= 16 ? text : noun, script: "latin" };
}

/** A word of exactly n Latin letters, for a roof's row of letters (a block each): a noun of its place that long, or a
 *  made-up name; by the route's seed and the row's own. */
export function roofWord(routeSeed: number, seed: number, district: District, n: number): string {
  const rnd = stream(hashKey(routeSeed, `drive:roof:${seed}`));
  const nouns = NOUNS[placeOf(district)].filter((w) => w.length === n && !w.includes(" "));
  if (nouns.length && rnd() < 0.5) return nouns[Math.floor(rnd() * nouns.length)];
  for (let i = 0; i < 60; i++) { const w = madeUpName(rnd); if (w.length === n) return w; }
  return (madeUpName(rnd) + "XXXXXXXXX").slice(0, n);
}

/** The street kinds' words for a name (an avenue's, a street's, a boulevard's...). */
const STREET_SUFFIX: Record<string, string[]> = { avenue: ["AVE", "BLVD"], local: ["ST", "WAY", "PL", "ST"], frontage: ["RD"], bank: ["QUAY"], alley: ["ALY"] };
/** A street's name, made up, by the route's seed and the street's id and kind: a name or a number and its kind's word
 *  ("KORVEX AVE", "7TH ST"). */
export function streetName(routeSeed: number, street: number, kind: string): string {
  const rnd = stream(hashKey(routeSeed, `drive:street:${street}`));
  const sfx = (STREET_SUFFIX[kind] ?? ["ST"])[Math.floor(rnd() * (STREET_SUFFIX[kind] ?? ["ST"]).length)];
  if (kind === "local" && rnd() < 0.3) {
    const n = 1 + Math.floor(rnd() * 40);
    const th = n % 100 >= 11 && n % 100 <= 13 ? "TH" : (["TH", "ST", "ND", "RD"][n % 10] ?? "TH");
    return `${n}${th} ${sfx}`;
  }
  return `${madeUpName(rnd)} ${sfx}`;
}

/** Every character the words use (for the font's atlas), spaces left out. */
export function glyphsOf(words: readonly string[]): string[] {
  const set = new Set<string>();
  for (const w of words) for (const ch of w) if (ch !== " ") set.add(ch);
  return [...set].sort();
}
