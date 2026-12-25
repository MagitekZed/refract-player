// The night drive's signs' font (docs/DRIVE-WORLD-PLAN.md section 12, phase 6's first step): a signed-distance atlas of
// the glyphs the city's words use, made at load from the page's own fonts (a condensed sans for the Latin, a Japanese
// gothic for the kana and kanji), and a table of the words, a row each, a glyph index a texel. The signs' shader finds
// its letter in the table and draws it from the atlas: crisp at any size, and its distance gives the neon its glow.
import { DataTexture, RGBAFormat, RedFormat, UnsignedByteType, LinearFilter, LinearMipmapLinearFilter, NearestFilter } from "three";
import { glyphsOf } from "./sign-words.ts";

/** An atlas cell (px), how far its distances reach (px), and the atlas's width in cells. */
export const CELL = 64, SPREAD = 8, ATLAS_COLS = 16;
/** The most letters a word holds (a song's title on a building's face), and how many words the table holds across (its width WORD_MAX x TABLE_COLS: a
 *  city's thousands of words in a texture no taller than a GPU allows). */
export const WORD_MAX = 32, TABLE_COLS = 16;
/** A letter's cell on a sign, its width for its height: Latin capitals condensed, kana square. */
export const LATIN_ASPECT = 0.62, KANA_ASPECT = 0.95;

export interface SignFont {
  /** the atlas: a cell a glyph, ATLAS_COLS across, its distance in red (0.5 the glyph's edge) */
  atlas: DataTexture;
  /** the words: TABLE_COLS a row, WORD_MAX texels each, each texel a glyph's index + 1 (0 a space) in red + 256 x
   *  green; word i at column (i % TABLE_COLS) of row floor(i / TABLE_COLS) */
  table: DataTexture;
  /** the atlas's rows of cells, and the table's rows (each texture's height in them) */
  atlasRows: number; tableRows: number;
  /** each glyph's index in the atlas */
  glyphs: Map<string, number>;
  /** the words, a row each: their index by their text */
  index: Map<string, number>;
  ms: number;
}

/** The font before its words: textures of a texel each, so that the signs' material can be made first. */
export function signFont(): SignFont {
  const atlas = new DataTexture(new Uint8Array(1), 1, 1, RedFormat, UnsignedByteType);
  const table = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat, UnsignedByteType);
  return { atlas, table, atlasRows: 1, tableRows: 1, glyphs: new Map(), index: new Map(), ms: 0 };
}

/** A word's row in the table, added if new (its text cut to WORD_MAX letters). */
export function wordRow(font: SignFont, text: string): number {
  const t = [...text].slice(0, WORD_MAX).join("");
  let i = font.index.get(t);
  if (i === undefined) font.index.set(t, (i = font.index.size));
  return i;
}

const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

/** One dimension of the squared distance transform (Felzenszwalb and Huttenlocher), in place along a line of `f`. */
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array): void {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
    k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) ** 2 + f[v[k]]; }
}
/** The squared distance from each pixel of an n x n grid to its nearest feature (`grid` 0 at a feature, a big number
 *  elsewhere), in place. */
function edt(grid: Float64Array, n: number): void {
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < n; x++) { for (let y = 0; y < n; y++) f[y] = grid[y * n + x]; edt1(f, n, d, v, z); for (let y = 0; y < n; y++) grid[y * n + x] = d[y]; }
  for (let y = 0; y < n; y++) { for (let x = 0; x < n; x++) f[x] = grid[y * n + x]; edt1(f, n, d, v, z); for (let x = 0; x < n; x++) grid[y * n + x] = d[x]; }
}

/** Whether a glyph is written in the Japanese face. */
const isKana = (ch: string) => /[\u3040-\u30ff\u3400-\u9fff\uff66-\uff9f]/.test(ch);

/** The font made for its words (wordRow's, in their rows): the atlas of the glyphs they use, drawn on a canvas and
 *  turned to distances, and their table. */
export function fillSignFont(font: SignFont): void {
  const t0 = performance.now();
  const words = [...font.index.keys()];
  const chars = glyphsOf(words);
  chars.forEach((ch, i) => font.glyphs.set(ch, i));
  // ---- the atlas
  const rows = nextPow2(Math.ceil(chars.length / ATLAS_COLS));
  const W = ATLAS_COLS * CELL, H = rows * CELL;
  const cv = document.createElement("canvas");
  cv.width = CELL; cv.height = CELL;
  const ctx = cv.getContext("2d", { willReadFrequently: true })!;
  const latin = `600 46px "Bahnschrift", "Arial Narrow", "Segoe UI", sans-serif`, kana = `700 42px "Yu Gothic UI", "Yu Gothic", "Meiryo", "MS Gothic", sans-serif`;
  const c2 = ctx as CanvasRenderingContext2D & { fontStretch?: string };
  ctx.font = latin;
  if ("fontStretch" in c2) c2.fontStretch = "condensed";
  const capH = ctx.measureText("H").actualBoundingBoxAscent;
  const out = new Uint8Array(W * H);
  const inner = new Float64Array(CELL * CELL), outer = new Float64Array(CELL * CELL);
  const BIG = 1e9;
  chars.forEach((ch, i) => {
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, CELL, CELL);
    ctx.fillStyle = "#fff"; ctx.textAlign = "center";
    if (isKana(ch)) { ctx.font = kana; ctx.textBaseline = "middle"; ctx.fillText(ch, CELL / 2, CELL / 2 + 1); }
    else { ctx.font = latin; if ("fontStretch" in c2) c2.fontStretch = "condensed"; ctx.textBaseline = "alphabetic"; ctx.fillText(ch, CELL / 2, CELL / 2 + capH / 2); }
    const px = ctx.getImageData(0, 0, CELL, CELL).data;
    for (let k = 0; k < CELL * CELL; k++) { const on = px[k * 4] > 127; inner[k] = on ? BIG : 0; outer[k] = on ? 0 : BIG; }
    // (inner: each pixel's distance to the nearest pixel off the glyph; outer: to the nearest on it)
    edt(inner, CELL); edt(outer, CELL);
    const cx = (i % ATLAS_COLS) * CELL, cy = Math.floor(i / ATLAS_COLS) * CELL;
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      const k = y * CELL + x;
      const sd = inner[k] > 0 ? Math.sqrt(inner[k]) - 0.5 : -(Math.sqrt(outer[k]) - 0.5);
      // (the atlas's rows top down as the canvas's: the shader turns the cell's v)
      out[(cy + y) * W + cx + x] = Math.max(0, Math.min(255, Math.round((0.5 + sd / (2 * SPREAD)) * 255)));
    }
  });
  font.atlas.image = { data: out, width: W, height: H };
  font.atlas.format = RedFormat; font.atlas.type = UnsignedByteType;
  font.atlas.minFilter = LinearMipmapLinearFilter; font.atlas.magFilter = LinearFilter;
  font.atlas.generateMipmaps = true; font.atlas.flipY = false;
  font.atlas.needsUpdate = true;
  font.atlasRows = rows;
  // ---- the table
  const TW = WORD_MAX * TABLE_COLS, tr = nextPow2(Math.ceil(words.length / TABLE_COLS));
  const tab = new Uint8Array(TW * tr * 4);
  words.forEach((w, i) => [...w].slice(0, WORD_MAX).forEach((ch, k) => {
    const g = ch === " " ? 0 : (font.glyphs.get(ch) ?? -1) + 1;
    const at = (Math.floor(i / TABLE_COLS) * TW + (i % TABLE_COLS) * WORD_MAX + k) * 4;
    tab[at] = g & 255; tab[at + 1] = g >> 8;
  }));
  font.table.image = { data: tab, width: TW, height: tr };
  font.table.minFilter = NearestFilter; font.table.magFilter = NearestFilter;
  font.table.generateMipmaps = false; font.table.flipY = false;
  font.table.needsUpdate = true;
  font.tableRows = tr;
  font.ms = performance.now() - t0;
}
