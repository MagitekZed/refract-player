// The title's moments on the wall (the third set, the owner, 2026-11-10: "i think that we need to have a lot more LED
// patterns"): variations on the title card in the song's face (`font`, `weight`, `style`, as the title takes them) -
// the song's name arriving letter by letter on the beat (`letters`), the artist and the song scrolling past (`marquee`,
// after Prism's beat-locked marquee with its chromatic double strike), the artist's name with the song under it
// (`byline`), the name echoing outward on the kick (`echo`) - and the title card with the album art (`title` with
// `cover`). Only the track's names, never a sung word: no lyric ever appears on the wall.
//
// The text is `$title` (the track's title, "Artist - Song" as tracks.local.json and the maps write it), `$artist` and
// `$song` (its two halves), or any string a sheet gives.
import type { RGB } from "./cues";
import { clamp01, smooth01, css, num, str, mix, type Draw, type DrawFn } from "./wall-util";
import { hitLevel, recentHits } from "./wall";
import { drawCoverBlock } from "./wall-cover";

/** A track's title with a name said twice running said once ("Bon Jovi - Bon Jovi - Living On A Prayer", the artist's
 *  folder and then a file named for the artist too, is "Bon Jovi - Living On A Prayer"). */
export function cleanTitle(title: string): string {
  const parts = title.split(" - ").map((s) => s.trim()).filter(Boolean);
  return parts.filter((s, i) => i === 0 || s.toLowerCase() !== parts[i - 1].toLowerCase()).join(" - ");
}

/** The title card's rows and their sizes on a wall of W x H: the names as given, at most three rows; a row far too
 *  wide for the wall broken in two where there is a row to spare (at the break that leaves the longer half shortest);
 *  the rows' size brought down until the block of them fits the wall's height; and each row brought down again to
 *  the wall's width. `size` is the size asked for (pixels); `measure(s)` a string's width at 100 px. The owner on
 *  Livin' on a Prayer, 2026-11-15: three rows at the size made for two ran off the bottom of the wall ("if a name is
 *  too long or two many rows, it doesn't work in that template"). */
export const TITLE_ROWS = 3, TITLE_GAP = 1.15, TITLE_WIDE = 0.94, TITLE_TALL = 0.92, TITLE_BREAK = 1.25;
export function titleLayout(names: readonly string[], W: number, H: number, size: number, measure: (s: string) => number): { lines: string[]; size: number; px: number[] } {
  let lines = names.map((s) => s.trim()).filter(Boolean).slice(0, TITLE_ROWS);
  if (!lines.length) return { lines: [], size: 0, px: [] };
  const fits = (n: number) => Math.min(size, (TITLE_TALL * H) / (n * TITLE_GAP));
  const over = (s: string, px: number) => (measure(s) * px) / 100 / (TITLE_WIDE * W);
  while (lines.length < TITLE_ROWS) {
    // the row that is widest for the wall at the size one more row would leave
    const px = fits(lines.length + 1);
    const k = lines.reduce((best, s, i) => (over(s, px) > over(lines[best], px) ? i : best), 0);
    const words = lines[k].split(/\s+/);
    if (over(lines[k], fits(lines.length)) <= TITLE_BREAK || words.length < 2) break;
    let cut = 1;
    for (let a = 2; a < words.length; a++) if (Math.max(measure(words.slice(0, a).join(" ")), measure(words.slice(a).join(" "))) < Math.max(measure(words.slice(0, cut).join(" ")), measure(words.slice(cut).join(" ")))) cut = a;
    lines = [...lines.slice(0, k), words.slice(0, cut).join(" "), words.slice(cut).join(" "), ...lines.slice(k + 1)];
  }
  const fit = fits(lines.length);
  return { lines, size: fit, px: lines.map((s) => fit / Math.max(1, over(s, fit))) };
}

/** A track's title as its artist and its song ("Darude - Sandstorm"); a title with no " - " is all song. */
export function titleParts(title: string): { artist: string; song: string } {
  const i = title.indexOf(" - ");
  return i > 0 ? { artist: title.slice(0, i).trim(), song: title.slice(i + 3).trim() } : { artist: "", song: title.trim() };
}
/** A programme's text with the track's names put in. */
export function textOf(v: unknown, title: string, d = "$song"): string {
  const { artist, song } = titleParts(title || "");
  return str(v, d).replace(/\$title/g, title || "").replace(/\$artist/g, artist).replace(/\$song/g, song);
}
const fontOf = (p: Record<string, unknown>, px: number) => `${str(p.style, "normal")} ${str(p.weight, "bold")} ${Math.max(1, px)}px ${str(p.font, "Arial, Helvetica, sans-serif")}`;

/** The words of a name broken into one to `maxLines` lines and the size that fits them in w x h: the break that lets the
 *  text be largest. `measure(s)` is a string's width at 100 px. */
export function fitLines(words: readonly string[], w: number, h: number, measure: (s: string) => number, maxLines = 3, gap = 1.12): { lines: string[]; px: number } {
  let best = { lines: [words.join(" ")], px: 0 };
  const n = words.length;
  const tryLines = (lines: string[]) => {
    const widest = Math.max(...lines.map((l) => measure(l))) / 100;
    const px = Math.min(h / (lines.length * gap), widest > 0 ? w / widest : h);
    if (px > best.px + 1e-6) best = { lines, px };
  };
  tryLines([words.join(" ")]);
  for (let a = 1; a < n && maxLines >= 2; a++) {
    tryLines([words.slice(0, a).join(" "), words.slice(a).join(" ")]);
    for (let b = a + 1; b < n && maxLines >= 3; b++) tryLines([words.slice(0, a).join(" "), words.slice(a, b).join(" "), words.slice(b).join(" ")]);
  }
  return best;
}

function drawLinesIn(d: Draw, text: string, x0: number, x1: number, align: "left" | "right" | "center", col: RGB, maxFrac = 0.8): void {
  const { ctx, H, p } = d;
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length || x1 - x0 < 8) return;
  ctx.font = fontOf(p, 100);
  const { lines, px } = fitLines(words, x1 - x0, H * maxFrac, (s) => ctx.measureText(s).width);
  const size = Math.min(px, H * 0.42);
  ctx.font = fontOf(p, size);
  ctx.textAlign = align === "center" ? "center" : align; ctx.textBaseline = "middle";
  ctx.fillStyle = css(col);
  const x = align === "left" ? x0 : align === "right" ? x1 : (x0 + x1) / 2;
  const gap = size * 1.12, top = H / 2 - ((lines.length - 1) * gap) / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, top + i * gap));
}

/** The title card with the album art (the owner, 2026-11-10: straight on the title card at the start and on the last
 *  hit at the end): `cover: "first"` shows the cover at full height (its sides the cover's colours blurred outward) for
 *  `cover_beats` (8), then dissolves over two beats into the title as it always was; `cover: "beside"` puts the cover in
 *  the middle with the artist on its left and the song on its right, each broken into lines to fit. `drawText(k)` draws
 *  the plain title at k of the level. Only called where the track has art. */
export function drawTitleCover(d: Draw, drawText: (k: number) => void): void {
  const cover = d.src.cover!;
  const { W, H } = d;
  if (d.p.cover === "beside") {
    drawCoverBlock(d, cover, { style: "straight", sides: "dark", s: H });
    const { artist, song } = titleParts(textOf(d.p.text, d.src.title, "$title"));
    const m = Math.round(W * 0.025), x0 = (W - H) / 2;
    if (artist) drawLinesIn(d, artist, m, x0 - m, "right", d.col);
    drawLinesIn(d, song, x0 + H + m, W - m, "left", d.col);
    return;
  }
  const b = d.clock.beat - d.prog.beat0;
  const x = smooth01((b - Math.max(0, num(d.p.cover_beats, 8))) / 2);
  if (x < 1) drawCoverBlock(d, cover, { style: "straight", sides: "blur", s: H, alpha: 1 - x });
  if (x > 0) { const ga = d.ctx.globalAlpha; drawText(x); d.ctx.globalAlpha = ga; }
}

/** `letters`: the song's name (`text`, `$song`) arriving a letter at a time, each dropping in and landing on its beat
 *  (one every `every` beats, 1, from the programme's second beat; or on each hit of `lane`), flaring in `hex2` as it
 *  lands; once the name is whole, a light sweeps across it every `sweep` beats (8). Spaces cost no beat. */
function drawLetters(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const text = textOf(p.text, d.src.title);
  const chars = [...(p.upper ? text.toUpperCase() : text)];
  if (!chars.length) return;
  const measure = d.memo(`letters-w:${text}:${fontOf(p, 100)}`, () => { ctx.font = fontOf(p, 100); return { all: ctx.measureText(chars.join("")).width, pre: chars.map((_, i) => ctx.measureText(chars.slice(0, i).join("")).width), each: chars.map((c) => ctx.measureText(c).width) }; });
  const px = Math.min(H * num(p.size, 0.5), (W * 0.9 * 100) / Math.max(1, measure.all));
  const k = px / 100, x0 = W / 2 - (measure.all * k) / 2, y = H / 2;
  ctx.font = fontOf(p, px); ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const acc = d.accent();
  const every = Math.max(0.25, num(p.every, 1));
  const b = clock.beat - d.prog.beat0, spb = clock.beatSeconds ?? 0.5;
  const lane = typeof p.lane === "string" ? d.hits([p.lane]).filter((h) => h[0] >= d.prog.t0 - 0.02) : null;
  let n = 0, lastLand = 0;
  chars.forEach((c, i) => {
    if (c.trim() === "") return;
    // when it lands, in beats since the start (a lane's hit: its time in beats at this tempo)
    const land = lane ? (lane[n] ? (lane[n][0] - d.prog.t0) / spb : Infinity) : 1 + n * every;
    n++;
    lastLand = Math.max(lastLand, land);
    const fall = Math.min(0.5, every * 0.5);
    const e = (b - (land - fall)) / fall;
    if (e < 0) return;
    const drop = e < 1 ? -(1 - e) * (1 - e) * H * 0.55 : 0;
    const flare = e >= 1 ? Math.exp(-(b - land) / 0.6) : 0;
    let colr = mix(d.col, acc, flare);
    // the sweep: a band of light crossing the whole name every `sweep` beats, once it is whole
    const sweep = Math.max(2, num(p.sweep, 8));
    if (b > lastLand + 1 && n === [...chars].filter((x) => x.trim() !== "").length) {
      const ph = ((b - lastLand - 1) % sweep) / 2;
      if (ph < 1) { const xs = x0 - W * 0.1 + ph * (measure.all * k + W * 0.2), xc = x0 + (measure.pre[i] + measure.each[i] / 2) * k; colr = mix(colr, acc, Math.exp(-(((xc - xs) / (W * 0.05)) ** 2)) * 0.8); }
    }
    ctx.fillStyle = css(colr, clamp01(e * 1.5));
    ctx.fillText(c, x0 + measure.pre[i] * k, y + drop);
  });
}

/** `marquee`: the artist and the song (`text`, "$artist  *  $song  *  ") scrolling right to left at `speed` LEDs a
 *  beat (a wall's width every two bars), entering from the right on the programme's first beat; each character struck
 *  twice, the second a step behind in `hex2` (Prism's chromatic double strike); the kick brightens it; a rule above and
 *  below. */
function drawMarquee(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const { artist } = titleParts(d.src.title || "");
  const text = textOf(p.text, d.src.title, artist ? "$artist   •   $song   •   " : "$song   •   ");
  const px = H * num(p.size, 0.5);
  ctx.font = fontOf(p, px);
  const tw = d.memo(`marquee-w:${text}:${ctx.font}`, () => ctx.measureText(text).width);
  if (tw <= 0) return;
  const speed = num(p.speed, W / 8);
  const X = W - (clock.beat - d.prog.beat0) * speed;
  const kick = hitLevel(d.src.lanes?.kick, clock.t, 0.22);
  const acc = d.accent();
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  const first = X > 0 ? 0 : Math.floor(-X / tw);
  for (let k = first; X + k * tw < W; k++) {
    const x = X + k * tw;
    ctx.fillStyle = css(acc, 0.45); ctx.fillText(text, x + Math.max(1, px * 0.04), H / 2 + 1);
    ctx.fillStyle = css(d.col, 0.72 + 0.28 * kick); ctx.fillText(text, x, H / 2);
  }
  ctx.fillStyle = css(acc, 0.35);
  ctx.fillRect(0, Math.round(H * 0.1), W, 1); ctx.fillRect(0, Math.round(H * 0.9), W, 1);
}

/** `byline`: the artist's name large, its letters spreading apart (`track`, a fifth of the size, over `spread` beats,
 *  32), the song under it smaller in `hex2` behind a rule that opens from the middle over the first bar; a title with
 *  no artist shows the song alone. */
function drawByline(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const { artist, song } = titleParts(textOf(p.text, d.src.title, "$title"));
  const big = artist || song, small = artist ? song : "";
  if (!big) return;
  const b = clock.beat - d.prog.beat0;
  const chars = [...big];
  const m = d.memo(`byline-w:${big}:${fontOf(p, 100)}`, () => { ctx.font = fontOf(p, 100); return chars.map((c) => ctx.measureText(c).width); });
  const sum = m.reduce((a, x) => a + x, 0);
  const trackMax = num(p.track, 0.2), track = trackMax * smooth01(b / Math.max(1, num(p.spread, 32)));
  // sized for the widest the letters will spread, so the name never has to shrink as it opens
  const px = Math.min(H * (small ? 0.4 : 0.5), (W * 0.92 * 100) / (sum + trackMax * 100 * (chars.length - 1)));
  const k = px / 100, gap = track * px;
  const width = sum * k + gap * (chars.length - 1);
  const y = small ? H * 0.4 : H / 2;
  const kick = hitLevel(d.src.lanes?.kick, clock.t, 0.25);
  ctx.font = fontOf(p, px); ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillStyle = css(d.col, 0.86 + 0.14 * kick);
  let x = W / 2 - width / 2;
  chars.forEach((c, i) => { ctx.fillText(c, x, y); x += m[i] * k + gap; });
  if (!small) return;
  const acc = d.accent();
  const rule = W * 0.32 * smooth01(b / 4);
  ctx.fillStyle = css(acc, 0.6); ctx.fillRect(Math.round(W / 2 - rule), Math.round(H * 0.66), Math.round(2 * rule), 1);
  ctx.font = fontOf(p, H * 0.15); ctx.textAlign = "center";
  ctx.fillStyle = css(acc, 0.9 * smooth01((b - 1) / 3));
  ctx.fillText(small, W / 2, H * 0.81);
}

/** `echo`: the song's name in the middle, and on each hit of `lane` (the kick; the beat where there is none) an outline
 *  of it opening outward and fading over `life` seconds (0.9), in `hex2`. */
function drawEcho(d: Draw): void {
  const { ctx, W, H, p, clock } = d;
  const text = textOf(p.text, d.src.title);
  if (!text) return;
  ctx.font = fontOf(p, 100);
  const w100 = d.memo(`echo-w:${text}:${ctx.font}`, () => ctx.measureText(text).width);
  const px = Math.min(H * num(p.size, 0.42), (W * 0.62 * 100) / Math.max(1, w100));
  const life = Math.max(0.2, num(p.life, 0.9));
  const lanes = typeof p.lane === "string" || Array.isArray(p.lane) ? d.hits(["kick"]) : (d.src.lanes?.kick ?? []);
  const spb = clock.beatSeconds ?? 0.5;
  const echoes: [number, number][] = lanes.length ? recentHits(lanes, clock.t, life)
    : Array.from({ length: Math.ceil(life / spb) + 1 }, (_, j) => [clock.t - (clock.beatFrac + j) * spb, 1] as [number, number]).filter((h) => clock.t - h[0] < life && h[0] >= d.prog.t0);
  const acc = d.accent();
  ctx.font = fontOf(p, px); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const [ht, v] of echoes) {
    if (ht < d.prog.t0 - 0.02) continue;
    const f = (clock.t - ht) / life;
    const s = 1 + 1.1 * (1 - (1 - f) * (1 - f));
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, s);
    ctx.lineWidth = 1.3 / s; ctx.strokeStyle = css(acc, Math.pow(1 - f, 1.6) * Math.pow(Math.max(0.3, Math.min(1, v)), 0.6));
    ctx.strokeText(text, 0, 0);
    ctx.restore();
  }
  const kick = hitLevel(d.src.lanes?.kick, clock.t, 0.2);
  ctx.fillStyle = css(d.col, 0.82 + 0.18 * kick);
  ctx.fillText(text, W / 2, H / 2);
}

export const TEXT_MORE: Record<string, DrawFn> = { letters: drawLetters, marquee: drawMarquee, byline: drawByline, echo: drawEcho };
