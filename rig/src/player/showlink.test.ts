// The link to the exact show (showlink.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkOf, readLink, askOf, switchesOf, mmss } from "./showlink.ts";
import { PLANNER_SWITCHES } from "../planner-switches.ts";

test("a link to the exact show: the track, the seed, the time, the switches off and a held camera, read back as written; the switches only the planner's words", () => {
  const l = { slug: "woodkid-run-boy-run", seed: "789752000", t: 104.25, switches: ["held", "singershot"], cam: "close-vocals", view: "concert" as const };
  const url = linkOf("http://localhost:5191/", l);
  assert.equal(url, "http://localhost:5191/?show=woodkid-run-boy-run&seed=789752000&t=104.3&held=0&singershot=0&cam=close-vocals");
  assert.deepEqual(readLink(new URL(url).search, PLANNER_SWITCHES), { ...l, t: 104.3 });
  // the track's own seed, no switches, the show's own camera
  assert.deepEqual(readLink("?show=amaranth&t=12", PLANNER_SWITCHES), { slug: "amaranth", seed: "", t: 12, switches: [], cam: null, view: "concert" });
  // not a link: no show, or a slug that is not one
  assert.equal(readLink("?track=amaranth", PLANNER_SWITCHES), null);
  assert.equal(readLink("?show=../etc", PLANNER_SWITCHES), null);
  // a word that is not a switch, a seed that is not a number, a time that is not one
  assert.deepEqual(readLink("?show=amaranth&seed=abc&t=x&nonsense=0&held=1&drums=0", PLANNER_SWITCHES), { slug: "amaranth", seed: "", t: 0, switches: ["drums"], cam: null, view: "concert" });
  // the night drive, with one of its cameras held; a view there is not is the concert
  const d = { slug: "amaranth", seed: "7", t: 12, switches: [], cam: "aerial", view: "drive" as const };
  assert.equal(linkOf("http://localhost:5191/", d), "http://localhost:5191/?show=amaranth&seed=7&t=12.0&cam=aerial&view=drive");
  assert.deepEqual(readLink(new URL(linkOf("http://localhost:5191/", d)).search, PLANNER_SWITCHES), d);
  // the game, on its level; one there is not is none, and no other view has one
  const g = { slug: "amaranth", seed: "", t: 12, switches: [], cam: null, view: "game" as const, level: "expert" as const };
  assert.equal(linkOf("http://localhost:5191/", g), "http://localhost:5191/?show=amaranth&t=12.0&view=game&level=expert");
  assert.deepEqual(readLink(new URL(linkOf("http://localhost:5191/", g)).search, PLANNER_SWITCHES), g);
  assert.ok(!("level" in readLink("?show=amaranth&view=game&level=nightmare", PLANNER_SWITCHES)!) && !("level" in readLink("?show=amaranth&view=drive&level=hard", PLANNER_SWITCHES)!));
  assert.equal(readLink("?show=amaranth&view=theatre", PLANNER_SWITCHES)?.view, "concert");
});

test("an ask and its switches; a time as m:ss", () => {
  assert.equal(askOf(["held", "drums"]), "&held=0&drums=0");
  assert.deepEqual(switchesOf("&drums=0&held=0", PLANNER_SWITCHES), ["drums", "held"].sort((a, b) => PLANNER_SWITCHES.indexOf(a as never) - PLANNER_SWITCHES.indexOf(b as never)));
  assert.deepEqual(switchesOf("", PLANNER_SWITCHES), []);
  assert.equal(mmss(104.25), "1:44");
  assert.equal(mmss(0), "0:00");
  assert.equal(mmss(3601), "60:01");
});
