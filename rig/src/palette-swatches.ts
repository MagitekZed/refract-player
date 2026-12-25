// The palette swatches (rig/palettes.html): the palettes the generated shows draw for a run of seeds of one track, as
// swatches, so the owner can judge the spread at a glance before watching shows (2026-11-11: the seven families "all
// look pretty similar"; the seed now draws the colours, planner/src/library/palette.ts drawPalette). The planner writes
// them on the dev server (/api/palettes), so an edit to the palette shows on reload. `?track=<slug>&from=<n>&n=<count>`.
// No WebGPU: a plain page.

interface Drawn { key: number; scheme: string; style: string; degs: number[]; tiers: ("full" | "tint" | "white")[]; night: number; attempt: number }
interface Row { seed: number; own: boolean; name: string; drawn: Drawn | null; family: string | null; variety: string; hues: string[]; night: string; accent: string; looks: [string, string][] }
interface Palettes { track: string; title: string; cls: string; shares: Record<string, number>; total: number; vetoed: string[]; keyOdds: number[]; looks: string[]; rows: Row[] }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SCHEME: Record<string, string> = { mono: "mono + white", analogous: "analogous", complementary: "complementary", split: "split-complementary", triadic: "triadic", tetradic: "tetradic" };
const STYLE: Record<string, string> = { full: "full colour", tints: "full + pale tints", white: "white-led, one accent" };

/** A name for a hue, for the label (the gold band reads as its tint: peach and cream). */
function hueName(h: number): string {
  const names: [number, string][] = [[8, "red"], [18, "coral"], [40, "peach"], [58, "cream"], [70, "pale yellow"], [100, "lime"], [150, "green"], [172, "aqua"], [196, "cyan"], [215, "ice blue"], [248, "blue"], [268, "indigo"], [290, "violet"], [318, "magenta"], [338, "hot pink"], [352, "rose"], [360, "red"]];
  h = ((h % 360) + 360) % 360;
  return names.find(([to]) => h < to)?.[1] ?? "red";
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The key's odds as a strip: the wheel's colours, each degree as tall as its odds. */
function drawOdds(p: Palettes) {
  const c = $<HTMLCanvasElement>("odds"), g = c.getContext("2d")!;
  const w = c.width, h = c.height;
  g.clearRect(0, 0, w, h);
  const max = Math.max(...p.keyOdds) || 1;
  for (let d = 0; d < 360; d++) {
    const x0 = (d / 360) * w, x1 = ((d + 1) / 360) * w;
    g.fillStyle = `hsl(${d} 100% 55% / 0.22)`;
    g.fillRect(x0, 0, x1 - x0 + 0.5, h);
    const bh = (p.keyOdds[d] / max) * (h - 6);
    g.fillStyle = `hsl(${d} 100% 58%)`;
    g.fillRect(x0, h - bh, x1 - x0 + 0.5, bh);
  }
  // where this page's seeds put their keys
  g.fillStyle = "#fff";
  for (const r of p.rows) if (r.drawn) g.fillRect((r.drawn.key / 360) * w - 0.5, 0, 1.5, 5);
  const fam = Object.entries(p.shares).filter(([, v]) => v > 0.01).sort((a, b) => b[1] - a[1]).map(([f, v]) => `${f} ${Math.round(v * 100)}%`).join(", ");
  $("legend").textContent = `${p.title} (${p.cls}): the key leans toward ${fam || "nothing in particular"}${p.vetoed.length ? `; ruled out: ${p.vetoed.join(", ")}` : ""}. The bars are the key's odds by hue; the ticks at the top are the keys these seeds drew.`;
}

function card(p: Palettes, r: Row): HTMLElement {
  const c = el("div", `card${r.own ? " own" : ""}`);
  const head = el("div", "head");
  const seed = el("span", "seed", `seed ${r.seed}`);
  if (r.own) seed.append(el("small", undefined, " (the track's own)"));
  const a = el("a", "watch", "watch");
  a.href = `/rig.html?scene=house&track=${encodeURIComponent(p.track)}&gen=1&seed=${r.seed}&audio=1`;
  a.title = "open this seed's generated show on the rig";
  head.append(seed, a);
  c.append(head);
  const what = el("div", "what");
  if (r.drawn) {
    const d = r.drawn;
    what.innerHTML = `<b>${SCHEME[d.scheme] ?? d.scheme}</b> · ${STYLE[d.style] ?? d.style}<br>key ${Math.round(d.key)}° ${hueName(d.key)}`;
  } else what.innerHTML = `<b>family ${r.name}</b> (no draw kept the rules)`;
  c.append(what);
  const inks = el("div", "inks");
  r.hues.forEach((hex, i) => {
    const s = el("div", "ink");
    s.style.background = hex;
    const tier = r.drawn?.tiers[i];
    s.title = `${hex}${r.drawn ? ` · ${Math.round(r.drawn.degs[i])}° ${hueName(r.drawn.degs[i])} · ${tier}` : ""}${i === 0 ? " · the key" : ""}`;
    s.append(el("span", undefined, `${tier ? tier[0].toUpperCase() : ""}${i === 0 ? " key" : ""}`));
    // a quiet class wears the key and its partner all song: the other three are drawn but never worn
    if (r.variety === "axis" && i >= 2) { s.style.opacity = "0.22"; s.title += " · not worn (a quiet class keeps one pair)"; }
    inks.append(s);
  });
  const n = el("div", "ink night");
  n.style.background = r.night;
  n.title = `${r.night} · the night`;
  n.append(el("span", undefined, "night"));
  inks.append(n);
  c.append(inks);
  c.append(el("div", "row-label", r.variety === "axis" ? "one pair all song (a quiet class)" : "pairs the looks wear"));
  const looks = el("div", "looks");
  r.looks.forEach(([pr, se], i) => {
    const l = el("div", "look");
    l.title = `${p.looks[i]}: ${pr} with ${se}`;
    const x = el("i"), y = el("i");
    x.style.background = pr; y.style.background = se;
    l.append(x, y);
    looks.append(l);
  });
  c.append(looks);
  return c;
}

async function load() {
  const params = new URLSearchParams(location.search);
  const track = params.get("track") || "blackstar";
  const from = params.get("from") || "1", n = params.get("n") || "48";
  $<HTMLInputElement>("from").value = from;
  $<HTMLInputElement>("n").value = n;
  const status = $("status");
  // the track picker: every analysed track with a decoded mix (the generated shows' list)
  try {
    const shows = (await (await fetch("/api/shows")).json()) as { generated?: { track: string; title: string }[] };
    const sel = $<HTMLSelectElement>("track");
    const list = shows.generated ?? [];
    if (!list.some((g) => g.track === track)) list.unshift({ track, title: track });
    for (const g of list) { const o = el("option", undefined, g.title); o.value = g.track; o.selected = g.track === track; sel.append(o); }
  } catch { /* the picker is a convenience */ }
  const go = () => {
    const p = new URLSearchParams({ track: $<HTMLSelectElement>("track").value || track, from: $<HTMLInputElement>("from").value || "1", n: $<HTMLInputElement>("n").value || "48" });
    location.search = `?${p}`;
  };
  $("track").addEventListener("change", go);
  $("from").addEventListener("change", go);
  $("n").addEventListener("change", go);
  const r = await fetch(`/api/palettes?track=${encodeURIComponent(track)}&from=${encodeURIComponent(from)}&n=${encodeURIComponent(n)}`);
  if (!r.ok) { status.textContent = `${r.status}: ${(await r.text()).trim()}`; status.className = "err"; return; }
  const p = (await r.json()) as Palettes;
  document.title = `Palettes: ${p.title}`;
  drawOdds(p);
  const grid = $("grid");
  for (const row of p.rows) grid.append(card(p, row));
  const schemes = new Set(p.rows.map((x) => x.drawn?.scheme)).size, styles = new Set(p.rows.map((x) => x.drawn?.style)).size;
  status.textContent = `${p.rows.length} seeds: ${schemes} schemes, ${styles} styles, keys from ${new Set(p.rows.map((x) => x.drawn && hueName(x.drawn.key))).size} regions of the wheel.`;
}

load().catch((e) => { const s = $("status"); s.textContent = String(e); s.className = "err"; });
