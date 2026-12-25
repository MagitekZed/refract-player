import { test } from "node:test";
import assert from "node:assert/strict";
import { norm, child, isUnder, crumbs, stepBack } from "./folders.ts";

test("a path for comparing: either slash, no trailing one, no case", () => {
  assert.equal(norm("O:/Media/Music/"), "o:\\media\\music");
  assert.equal(norm("O:\\Media\\Music"), "o:\\media\\music");
  assert.equal(norm("O:\\"), "o:");
  assert.equal(norm(""), "");
});

test("a folder's child: the drive from the list of drives, a name under a drive's root, under a folder, under a root elsewhere", () => {
  assert.equal(child("", "O:\\"), "O:\\");
  assert.equal(child("O:\\", "Music"), "O:\\Music");
  assert.equal(child("O:\\Music", "Artist"), "O:\\Music\\Artist");
  assert.equal(child("/home/me", "music"), "/home/me/music");
});

test("inside a folder at any depth, and a neighbour with the same start of a name is not", () => {
  assert.ok(isUnder("O:\\Music\\Artist\\01.mp3", "O:\\Music"));
  assert.ok(isUnder("o:/music/artist/01.mp3", "O:\\Music\\"), "whatever the slashes and the case");
  assert.ok(!isUnder("O:\\Music2\\01.mp3", "O:\\Music"), "Music2 is not in Music");
  assert.ok(!isUnder("O:\\Music", "O:\\Music"), "a folder is not inside itself");
  assert.ok(isUnder("O:\\Music", "O:\\"), "under a drive's root");
  assert.ok(isUnder("O:\\", ""), "every drive is in the list of drives");
});

test("the steps of the way to a folder, each with its path", () => {
  assert.deepEqual(crumbs(""), []);
  assert.deepEqual(crumbs("O:\\"), [{ name: "O:", path: "O:\\" }]);
  assert.deepEqual(crumbs("O:\\Media\\Music"), [{ name: "O:", path: "O:\\" }, { name: "Media", path: "O:\\Media" }, { name: "Music", path: "O:\\Media\\Music" }]);
  assert.deepEqual(crumbs("/home/me"), [{ name: "home", path: "/home" }, { name: "me", path: "/home/me" }]);
  assert.deepEqual(crumbs("\\\\nas\\media\\Music"), [{ name: "\\\\nas\\media", path: "\\\\nas\\media" }, { name: "Music", path: "\\\\nas\\media\\Music" }]);
});

test("going up: the row that leads back to the folder just left", () => {
  assert.equal(stepBack("O:\\Music", "O:\\Music\\Artist 07"), "Artist 07", "one step up");
  assert.equal(stepBack("O:\\Music", "O:\\Music\\Artist 07\\Album A"), "Artist 07", "two steps up by the crumbs: the folder on the way");
  assert.equal(stepBack("O:\\", "O:\\Music\\Artist 07"), "Music", "up to a drive's root");
  assert.equal(stepBack("", "O:\\Music"), "O:\\", "up to the list of drives: the drive");
  assert.equal(stepBack("O:\\Music\\Artist 07", "O:\\Music"), null, "going down is not going back");
  assert.equal(stepBack("O:\\Music", "O:\\Music"), null);
  assert.equal(stepBack("O:\\Other", "O:\\Music\\Artist 07"), null, "a folder that is not above");
  assert.equal(stepBack("O:\\Music", ""), null);
});
