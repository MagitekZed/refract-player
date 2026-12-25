import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GROUPS, PAGES, hereOf, hrefOf, pageOf, redirectOf } from "./pages.ts";

const rig = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => fs.readFileSync(path.join(rig, rel), "utf-8");
const page = (id: string) => PAGES.find((p) => p.id === id)!;

test("the player is the base URL and every page is on the menu (the owner, 2026-11-18): index.html is the player's page, rig.html the rig's own; every HTML file in rig/ is a page of the list, each in a group the menu shows; every page but the player keeps the menu's place and its script, ahead of its own", () => {
  assert.match(read("index.html"), /src="\/src\/player\/main\.ts"/, "index.html is the player");
  assert.match(read("rig.html"), /src="\/src\/main\.ts"/, "rig.html is the rig page");
  assert.equal(fs.existsSync(path.join(rig, "player.html")), false, "the player has no second address");
  const files = fs.readdirSync(rig).filter((f) => f.endsWith(".html")).sort();
  assert.deepEqual(PAGES.map((p) => (p.path === "/" ? "index.html" : p.path.slice(1))).sort(), files, "the list is the HTML files in rig/");
  assert.equal(new Set(PAGES.map((p) => p.id)).size, PAGES.length);
  assert.equal(PAGES[0].id, "player", "the player first");
  for (const p of PAGES) {
    assert.ok(GROUPS.some((g) => g.group === p.group), `${p.id}: its group is one the menu shows`);
    assert.ok(p.name && p.what, `${p.id}: a name and a line`);
    if (p.id === "player") continue;
    const html = read(p.path.slice(1));
    assert.equal(html.split('id="pages"').length, 2, `${p.path}: one place for the menu`);
    const menu = html.indexOf('<script type="module" src="/src/page-menu.ts"></script>'), own = html.lastIndexOf('<script type="module" src="/src/');
    assert.ok(menu >= 0 && menu < own, `${p.path}: the menu's script, ahead of the page's own`);
  }
  // the player has the menu on its top bar instead, from the same list
  assert.doesNotMatch(read("index.html"), /page-menu\.ts/);
  assert.match(read("src/player/main.ts"), /pagesMenu\(/);
});

test("a page's address for the song in hand: the track where the page shows one, the seed where it shows a generated show, the rig page as the player always linked it; the page alone without a song; the player always alone; nothing but a slug and a whole number is carried", () => {
  const here = { track: "sk8er-boi", seed: "482913075" };
  assert.equal(hrefOf(page("player"), here), "/");
  assert.equal(hrefOf(page("rig"), here), "/rig.html?scene=house&track=sk8er-boi&seed=482913075&gen=1&audio=1");
  assert.equal(hrefOf(page("rig"), { track: "sk8er-boi" }), "/rig.html?scene=house&track=sk8er-boi&gen=1&audio=1");
  assert.equal(hrefOf(page("wall"), here), "/wall.html?track=sk8er-boi&seed=482913075");
  assert.equal(hrefOf(page("palettes"), here), "/palettes.html?track=sk8er-boi", "the palettes page shows every seed");
  assert.equal(hrefOf(page("band"), here), "/band.html?track=sk8er-boi");
  assert.equal(hrefOf(page("drummer"), { track: "sk8er-boi", seed: 7 }), "/drummer.html?track=sk8er-boi");
  for (const p of PAGES) {
    assert.equal(hrefOf(p), p.path, `${p.id}: no song, the page alone`);
    assert.equal(hrefOf(p, { track: null, seed: "7" }), p.path);
    assert.equal(hrefOf(p, { track: "a b&x=1" }), p.path, "not a slug: not carried");
  }
  assert.equal(hrefOf(page("rig"), { track: "one", seed: "" }), "/rig.html?scene=house&track=one&gen=1&audio=1", "the track's own seed: none asked");
  assert.equal(hrefOf(page("wall"), { track: "one", seed: "1&x=2" }), "/wall.html?track=one");
  assert.equal(hrefOf(page("wall"), { track: "one", seed: 12 }), "/wall.html?track=one&seed=12");
  // the song a page's own address names
  assert.deepEqual(hereOf("?scene=house&track=children&gen=1&seed=29"), { track: "children", seed: "29" });
  assert.deepEqual(hereOf(""), { track: null, seed: null });
  // which page a path is
  assert.equal(pageOf("/")?.id, "player"); assert.equal(pageOf("/index.html")?.id, "player");
  assert.equal(pageOf("/rig.html")?.id, "rig"); assert.equal(pageOf("/wall.html")?.id, "wall");
  assert.equal(pageOf("/maps/one.json"), null);
});

test("the addresses from before the player took the base URL still land: /player.html is the base URL with its query, and the base URL asked as the rig page was is /rig.html with the same query; the player's own address, the other pages and the server's endpoints are left alone", () => {
  assert.equal(redirectOf("/player.html"), "/");
  assert.equal(redirectOf("/player.html?debug=1"), "/?debug=1");
  assert.equal(redirectOf("/?scene=house&track=sk8er-boi&gen=1&audio=1"), "/rig.html?scene=house&track=sk8er-boi&gen=1&audio=1");
  assert.equal(redirectOf("/?res=1280x720"), "/rig.html?res=1280x720", "the bench's address");
  assert.equal(redirectOf("/?sheet=one-heavy-house"), "/rig.html?sheet=one-heavy-house");
  assert.equal(redirectOf("/index.html?track=one"), "/rig.html?track=one");
  assert.equal(redirectOf("/?scene=house&track=x&gen=1&embed=1"), "/rig.html?scene=house&track=x&gen=1&embed=1");
  for (const kept of ["/", "/?debug=1", "/index.html", "/rig.html", "/rig.html?track=one", "/wall.html?track=one&seed=3", "/palettes.html?track=one", "/api/generate?track=one&seed=3", "/api/audio?track=one", "/maps/one.json", "/src/main.ts?t=1", "/player.htmlx", "/x/player.html"]) {
    assert.equal(redirectOf(kept), null, kept);
  }
  // one hop: where an old address goes is not itself an old address
  for (const old of ["/player.html", "/player.html?debug=1", "/?track=one", "/index.html?scene=house"]) assert.equal(redirectOf(redirectOf(old)!), null, old);
});

test("nothing opens the rig page at the base URL any more: the player's frame and its link, the palettes page's link and the scripts that drive the page all ask for /rig.html, and no file asks for player.html", () => {
  const sources = [
    ...fs.readdirSync(path.join(rig, "src"), { recursive: true }).map(String).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => path.join("src", f)),
    ...fs.readdirSync(path.join(rig, "scripts")).filter((f) => /\.(mjs|ts)$/.test(f)).map((f) => path.join("scripts", f)),
    ...fs.readdirSync(path.join(rig, "server")).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => path.join("server", f)),
    ...fs.readdirSync(rig).filter((f) => f.endsWith(".html")), "vite.config.ts",
  ];
  let rigAsks = 0;
  for (const f of sources) {
    const text = read(f);
    // (pages.ts and the dev server's config name the old addresses: they are the ones that send them on)
    const names = f === path.join("src", "pages.ts") || f === "vite.config.ts";
    // an address written out: a quote or a template's `}` and then /?<one of the rig page's parameters>=
    if (!names) assert.doesNotMatch(text, /["'`}]\/\?(scene|track|sheet|res|gen|embed|export)=/, `${f}: the rig page asked for at the base URL`);
    if (!names) assert.doesNotMatch(text, /player\.html/, `${f}: player.html`);
    rigAsks += (text.match(/\/rig\.html\?/g) ?? []).length;
  }
  assert.ok(rigAsks >= 6, `(${rigAsks} places ask for /rig.html)`);
  // (the player's frames take their pages from one place, views.ts)
  assert.match(read("src/player/views.ts"), /`\/rig\.html\?scene=house&track=/, "the player's concert");
  assert.match(read("src/player/views.ts"), /`\/drive\.html\?track=/, "the player's night drive");
  assert.doesNotMatch(read("src/player/main.ts"), /\.src = ["'`]\/(rig|drive)\.html/, "the player's frames by views.ts alone");
  // (the export takes its two views' pages from its settings)
  assert.match(read("scripts/export-settings.ts"), /`\/rig\.html\?scene=house&track=/, "the exported concert");
  assert.match(read("scripts/export-settings.ts"), /`\/drive\.html\?track=/, "the exported night drive");
  assert.match(read("scripts/export.mjs"), /\$\{URL_BASE\}\$\{VIEWS\[o\.view\]\.url\(o\)\}/, "the export opens the view's page");
  assert.match(read("scripts/bench.mjs"), /\$\{URL_BASE\}\/rig\.html\?res=/);
  assert.match(read("vite.config.ts"), /redirectOf\(req\.url/);
});
