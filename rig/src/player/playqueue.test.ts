// The play queue: order, shuffle, repeat, the edits a listener makes while it plays.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PlayQueue, clock, roughly } from "./playqueue.ts";

/** A random source that replays a list (so a shuffle is the same every run). */
const seq = (xs: number[]) => { let i = 0; return () => xs[i++ % xs.length]; };

test("a queue plays in order from where it was started and stops at its end; previous steps back and stays on the first", () => {
  const q = new PlayQueue();
  assert.equal(q.current, null); assert.equal(q.next(), null); assert.equal(q.prev(), null);
  q.set(["a", "b", "c"], 1);
  assert.equal(q.current, "b"); assert.equal(q.index, 1);
  assert.deepEqual(q.upcoming(), [{ id: "c", index: 2 }]);
  assert.equal(q.next(true), "c");
  assert.equal(q.next(true), null, "the end");
  assert.equal(q.current, "c", "the place stays on the last track");
  assert.equal(q.prev(), "b"); assert.equal(q.prev(), "a"); assert.equal(q.prev(), "a");
  q.set([], 0);
  assert.equal(q.current, null);
});

test("repeat: all goes round again, one holds the track that ended but a press of next still moves", () => {
  const q = new PlayQueue();
  q.set(["a", "b"], 1);
  q.repeat = "all";
  assert.equal(q.next(true), "a"); assert.equal(q.next(true), "b");
  assert.equal(q.prev(), "a"); assert.equal(q.prev(), "b", "and back round the other way");
  q.repeat = "one";
  assert.equal(q.next(true), "b", "the track that ended plays again");
  assert.equal(q.next(false), "a", "a press of next moves on: from the last track, round to the first");
  q.set(["a", "b"], 0);
  assert.equal(q.next(false), "b");
});

test("shuffle keeps what is playing, plays every track once, and deals again on the next round without repeating the last", () => {
  const q = new PlayQueue(seq([0.9, 0.1, 0.5, 0.3, 0.7]));
  q.set(["a", "b", "c", "d", "e"], 2);
  q.setShuffle(true);
  assert.equal(q.current, "c", "the track playing stays");
  const heard = [q.current];
  for (let x = q.next(true); x; x = q.next(true)) heard.push(x);
  assert.deepEqual([...heard].sort(), ["a", "b", "c", "d", "e"], "every track once");
  assert.notDeepEqual(heard, ["c", "d", "e", "a", "b"]);
  q.repeat = "all";
  const last = q.current;
  assert.notEqual(q.next(true), last, "the new round does not open with the track just heard");
  q.setShuffle(false);
  const at = q.index;
  assert.equal(q.upcoming().map((u) => u.index).join(), Array.from({ length: 4 - at }, (_, k) => at + 1 + k).join(), "back in the list's own order from here");
  // a queue started under shuffle opens with the track asked for
  const s = new PlayQueue(seq([0.2, 0.8]));
  s.shuffle = true;
  s.set(["x", "y", "z"], 1);
  assert.equal(s.current, "y"); assert.equal(s.upcoming().length, 2);
});

test("play next goes straight after the current track, append goes to the end, and both start an empty queue", () => {
  const q = new PlayQueue();
  q.playNext(["x"]);
  assert.equal(q.current, "x");
  q.set(["a", "b", "c"], 0);
  q.playNext(["n1", "n2"]);
  assert.deepEqual(q.items, ["a", "n1", "n2", "b", "c"]);
  assert.deepEqual(q.upcoming().map((u) => u.id), ["n1", "n2", "b", "c"]);
  q.append(["z"]);
  assert.deepEqual(q.upcoming().map((u) => u.id), ["n1", "n2", "b", "c", "z"]);
  assert.equal(q.current, "a");
  const e = new PlayQueue(); e.append(["p", "q"]);
  assert.equal(e.current, "p"); assert.deepEqual(e.upcoming().map((u) => u.id), ["q"]);
  // under shuffle a track played next is still next
  const s = new PlayQueue(seq([0.5]));
  s.shuffle = true; s.set(["a", "b", "c", "d"], 0); s.playNext(["n"]);
  assert.equal(s.upcoming()[0].id, "n");
  s.append(["z"]);
  assert.ok(s.upcoming().some((u) => u.id === "z"));
  assert.equal(new Set(s.upcoming().map((u) => u.index)).size, 5);
});

test("editing what is coming: remove, reorder, clear; removing the track that plays says so; a track that leaves the library leaves the queue", () => {
  const q = new PlayQueue();
  q.set(["a", "b", "c", "d", "e"], 1);
  assert.equal(q.removeAt(3), false);
  assert.deepEqual(q.upcoming().map((u) => u.id), ["c", "e"]);
  assert.equal(q.removeAt(0), false); assert.equal(q.current, "b", "a track before it goes: still on b");
  q.moveUpcoming(1, 0);
  assert.deepEqual(q.upcoming().map((u) => u.id), ["e", "c"]);
  assert.equal(q.next(), "e");
  assert.equal(q.removeAt(q.index), true, "the one playing");
  assert.equal(q.current, "c", "the next one takes its place");
  q.set(["a", "b", "a", "c"], 3);
  assert.equal(q.drop("a"), false); assert.deepEqual(q.items, ["b", "c"]); assert.equal(q.current, "c");
  assert.equal(q.drop("c"), true); assert.equal(q.current, "b");
  q.set(["a", "b", "c", "d"], 1);
  q.clearUpcoming();
  assert.deepEqual(q.items, ["a", "b"]); assert.equal(q.current, "b"); assert.deepEqual(q.upcoming(), []);
  assert.equal(q.jump(0), "a"); assert.equal(q.jump(9), null);
});

test("a queue saved and restored is where it was; a damaged save falls back to its list", () => {
  const q = new PlayQueue(seq([0.3, 0.6, 0.1]));
  q.set(["a", "b", "c", "d"], 0); q.setShuffle(true); q.repeat = "all"; q.next();
  const saved = JSON.parse(JSON.stringify(q.save()));
  const r = new PlayQueue();
  r.restore(saved);
  assert.equal(r.current, q.current); assert.deepEqual(r.upcoming(), q.upcoming()); assert.equal(r.shuffle, true); assert.equal(r.repeat, "all");
  const d = new PlayQueue();
  d.restore({ items: ["a", "b", "c"], order: [0, 0, 7], pos: 2, shuffle: false, repeat: "sideways" as never });
  assert.equal(d.current, "c"); assert.equal(d.repeat, "off"); assert.deepEqual(d.upcoming(), []);
  d.restore(null); d.restore({ items: "no" as never });
  assert.equal(d.current, "c", "nothing to restore changes nothing");
});

test("times as a listener reads them", () => {
  assert.equal(clock(0), "0:00"); assert.equal(clock(65.9), "1:05"); assert.equal(clock(3725), "1:02:05"); assert.equal(clock(NaN), "0:00");
  assert.equal(roughly(0), "a moment"); assert.equal(roughly(30), "under a minute"); assert.equal(roughly(400), "about 7 min");
  assert.equal(roughly(4800), "about 1 h 20 min"); assert.equal(roughly(7200), "about 2 h"); assert.equal(roughly(7140), "about 2 h");
});
