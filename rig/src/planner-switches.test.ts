import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLANNER_SWITCHES, plannerArgs, plannerQuery } from "./planner-switches.ts";

const rig = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel: string) => fs.readFileSync(path.join(rig, rel), "utf-8");

test("the planner's switches as a request's query and as the planner's arguments: the ones a query sets to 0, in the list's order; no other word and no other value", () => {
  assert.deepEqual(plannerArgs(new URLSearchParams("track=x&seed=7")), []);
  assert.deepEqual(plannerArgs(new URLSearchParams("track=x&holds=0&size=0")), ["--no-size", "--no-holds"]);
  assert.deepEqual(plannerArgs(new URLSearchParams("arrivals=0&drive=0")), ["--no-arrivals", "--no-drive"]);
  assert.deepEqual(plannerArgs(new URLSearchParams("fills=0")), ["--no-fills"]);
  assert.deepEqual(plannerArgs(new URLSearchParams("holds=1&size=&nonsense=0&map=0&seed=0")), [], "only 0 turns one off; only the planner's words");
  assert.equal(plannerQuery(new URLSearchParams("scene=house&track=x&gen=1&embed=1&arrivals=0&drive=0")), "&arrivals=0&drive=0");
  assert.equal(plannerQuery(new URLSearchParams("scene=house&track=x&gen=1")), "");
  // every switch both ways
  const all = new URLSearchParams(PLANNER_SWITCHES.map((w) => `${w}=0`).join("&"));
  assert.deepEqual(plannerArgs(all), PLANNER_SWITCHES.map((w) => `--no-${w}`));
  assert.equal(plannerQuery(all), PLANNER_SWITCHES.map((w) => `&${w}=0`).join(""));
  assert.equal(new Set(PLANNER_SWITCHES).size, PLANNER_SWITCHES.length);
});

test("one list for the three that pass the switches on (the player's compare button wrote the same show both ways for a library track: its server knew three of them, and the rig page did not pass on the holds'): the planner's CLI takes each as --no-<word>; the dev server's endpoint and the player's give the planner the query's; the rig page passes its address's on; none keeps a list of its own; the compare button asks with the list's words", () => {
  const cli = fs.readFileSync(path.join(rig, "..", "planner", "src", "rules", "cli.ts"), "utf-8");
  for (const w of PLANNER_SWITCHES) assert.ok(cli.includes(`args.includes("--no-${w}")`), `the planner's CLI takes --no-${w}`);
  const words = PLANNER_SWITCHES.join("|");
  const own = new RegExp(`\\["--no-(${words})"\\]|"&(${words})=0"`);
  assert.match('...(q.get("holds") === "0" ? ["--no-holds"] : [])', own); assert.match('${plain ? "&figures=0" : ""}', own);
  for (const f of ["vite.config.ts", path.join("server", "http.ts")]) {
    const text = read(f);
    assert.match(text, /"--stdout", \.\.\.\(seed && \/\^\\d\+\$\/\.test\(seed\) \? \["--seed", seed\] : \[\]\), \.\.\.plannerArgs\(q\)/, `${f}: the query's switches to the planner`);
    assert.doesNotMatch(text, own, `${f}: no list of its own`);
  }
  const page = read(path.join("src", "main.ts"));
  assert.match(page, /\/api\/generate\?track=\$\{encodeURIComponent\(track\)\}\$\{seed \? `&seed=\$\{encodeURIComponent\(seed\)\}` : ""\}\$\{plannerQuery\(params\)\}/, "the rig page passes its address's switches on");
  assert.doesNotMatch(page, own, "the rig page: no list of its own");
  // the player's compare button: each of its shows asks with the planner's words, the first with none; or with a
  // word of the rig page's own (how it draws the same show: `detail`, the stage's objects as they were; `people`,
  // the players as they were; `shadows`, the band's shadows; `hall` and `ambient`, the hall round the rig and the
  // room's own light; `penumbra`, the shadows' widening edges; `small`, the players' small detail; `hold`, the band's
  // light held; `wardrobe`, what the players wear; `strip`, the DJ riser's LEDs; `club`, the hall as a club;
  // `variety`, the crowd's colours and the people of its near rows), which the planner does not know and the page
  // reads itself; or with one of the render options' (`hazesmooth`), which src/render.ts reads from the page's address
  const PAGE_WORDS = ["detail", "people", "shadows", "hall", "ambient", "penumbra", "small", "hold", "wardrobe", "strip", "club", "variety"];
  const RENDER_WORDS = ["hazesmooth"], render = read(path.join("src", "render.ts"));
  const player = read(path.join("src", "player", "main.ts"));
  const asks = [...player.matchAll(/\{ label: "[^"]+", ask: "([^"]*)",/g)].map((m) => m[1]);
  assert.ok(asks.length >= 2); assert.equal(asks[0], "");
  assert.equal(new Set(asks).size, asks.length, "every place another show");
  const askedAt = asks.slice(1).map((ask) => {
    const asked = [...ask.matchAll(/&([a-z]+)=0/g)].map((m) => m[1]);
    assert.ok(asked.length >= 1 && asked.join("") === ask.replace(/[&=0]/g, ""), `a show asks ${ask}`);
    for (const w of asked) {
      const planners = (PLANNER_SWITCHES as readonly string[]).includes(w);
      const renders = RENDER_WORDS.includes(w);
      assert.ok(planners || renders || PAGE_WORDS.includes(w), `${w} is one of the planner's switches, the rig page's own word, or a render option's`);
      if (renders) assert.ok(render.includes(`flag("${w}")`) && page.includes("parseRenderOptions(params)"), `the render options read ${w} from the page's address`);
      else if (!planners) assert.ok(page.includes(`params.get("${w}") !== "0"`), `the rig page reads ${w} itself`);
    }
    return asked;
  });
  for (const w of [...PAGE_WORDS, ...RENDER_WORDS]) assert.ok(!(PLANNER_SWITCHES as readonly string[]).includes(w), `${w} is not the planner's`);
  // (the button as it stands, 2026-12-04: the singer's shot's; before that the burst's; before that the ending's; before that the sung opening's; before that the held breaks'; before that the toms'; before that the band's follow spots'; before that the hand-over's
  // and the stand-ins';
  // before that the stand-ins' alone;
  // before that a picked guitar's stacks
  // played whole; and before that the day's camera's
  // (the corners, the release, the glimpses, then the camera before the day), the returns', the camera's travel alone,
  // and before that the motion pass's)
  assert.deepEqual(askedAt, [["singershot"]]);
});
