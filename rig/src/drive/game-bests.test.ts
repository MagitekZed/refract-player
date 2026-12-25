// The game's best runs as its page has them (game-bests.ts): the library's and this browser's, the better of the two.
import test from "node:test";
import assert from "node:assert/strict";
import { Bests, BESTS_STORE } from "./game-bests.ts";
import type { Run } from "../../server/scores.ts";

const run = (score: number): Run => ({ score, timing: 0.7, crashes: 2, longest: 40, razor: 3, close: 20, clean: 60 });
/** A browser's store, and a library that answers as the server does (`down`: it does not). */
function world(here: Record<string, unknown> = {}, theirs: Record<string, unknown> = {}, o: { down?: boolean; full?: boolean } = {}) {
  const store = new Map([[BESTS_STORE, JSON.stringify(here)]]), sent: string[] = [];
  const kept = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { if (o.full) throw new Error("full"); store.set(k, v); } };
  const ask = (async (url: string, init?: RequestInit) => {
    if (o.down) throw new TypeError("no server");
    if (!init) { assert.equal(url, "/api/player/scores"); return Response.json({ scores: theirs }); }
    const b = JSON.parse(String(init.body)) as Run & { track: string; level: string };
    assert.equal(url, "/api/player/score");
    const name = `${b.track}/${b.level}`, its = theirs[name] as Run | undefined;
    sent.push(`${name} ${b.score}`);
    const best = its && its.score >= b.score ? its : (theirs[name] = b);
    return Response.json({ kept: best === b, best });
  }) as unknown as typeof fetch;
  return { bests: () => new Bests("a-song", kept, ask), sent, saved: () => JSON.parse(store.get(BESTS_STORE)!) as Record<string, Run> };
}

test("the best yet is kept here and sent to the library; one no better is neither", async () => {
  const w = world({ "a-song/hard": run(500), "b-song/easy": run(9) }), b = w.bests();
  for (const [score, best] of [[400, false], [500, false], [501, true]] as const) {
    const r = b.keep("hard", run(score));
    assert.equal(r.best, best);
    assert.equal(await r.saved, "kept");
  }
  assert.deepEqual(w.sent, ["a-song/hard 501"]);
  assert.equal(b.of("hard")!.score, 501);
  assert.equal(b.of("easy"), null);
  assert.equal(w.saved()["b-song/easy"].score, 9, "another song's stays");
});

test("two pages of a browser, and another machine: what they have kept since is not written over, and a run is judged by it", async () => {
  const w = world({ "a-song/hard": run(300) }), b = w.bests(), other = w.bests();
  await other.keep("easy", run(77)).saved;
  await other.keep("hard", run(600)).saved;
  // (this page still knows of the 300)
  assert.equal(b.of("hard")!.score, 300);
  assert.equal(b.keep("hard", run(550)).best, false);
  assert.equal(b.of("hard")!.score, 600);
  assert.equal(await b.keep("normal", run(5)).saved, "kept");
  assert.deepEqual([w.saved()["a-song/easy"].score, w.saved()["a-song/hard"].score, w.saved()["a-song/normal"].score], [77, 600, 5]);
  // the library has a better one that this browser never saw
  const far = world({}, { "a-song/hard": run(900) }), c = far.bests(), r = c.keep("hard", run(800));
  assert.deepEqual([r.best, await r.saved, c.of("hard")!.score, far.saved()["a-song/hard"].score], [true, "beaten", 900, 900]);
});

test("loaded, each level has the better of the two; what is better here goes up, another song's too, and only that", async () => {
  const w = world(
    { "a-song/easy": run(100), "a-song/hard": run(700), "b-song/normal": run(50), "c-song/normal": run(5), "a-song/nightmare": run(1), "d-song/easy": "junk" },
    { "a-song/easy": run(300), "a-song/hard": run(600), "a-song/expert": run(900), "b-song/normal": run(50), "a-song/normal": null });
  const b = w.bests();
  assert.equal(await b.load(), true);
  assert.deepEqual((["easy", "normal", "hard", "expert"] as const).map((l) => b.of(l)?.score ?? null), [300, null, 700, 900]);
  assert.deepEqual(w.sent.sort(), ["a-song/hard 700", "c-song/normal 5"]);
  assert.equal(w.saved()["a-song/easy"].score, 300);
  // nothing new: nothing changed
  assert.equal(await w.bests().load(), false);
});

test("without the server a run is kept in the browser, without the browser in the library, and with neither it is said", async () => {
  for (const [down, full, saved] of [[true, false, "kept"], [false, true, "kept"], [true, true, "lost"]] as const) {
    const b = world({}, {}, { down, full }).bests();
    const r = b.keep("easy", run(10));
    assert.equal(r.best, true);
    assert.equal(await r.saved, saved, `${down ? "no server" : ""} ${full ? "no store" : ""}`);
    assert.equal(b.of("easy")!.score, 10, "and it is the best on this page all the same");
    assert.equal(await b.load(), false);
  }
});
