// Who may use the player's server (guard.ts): this computer's own pages and programs, and no page of another site.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { guard, isLoopback, refractGuard, refusal, type Asked } from "./guard.ts";
import { PAGES } from "../src/pages.ts";

const ask = (headers: Record<string, string>, more: Partial<Asked> = {}): Asked => ({ method: "GET", url: "/api/player/state", from: "::1", headers: { host: "localhost:5191", ...headers }, ...more });
const ok = (a: Asked, what: string) => assert.equal(refusal(a), null, what);
const no = (a: Asked, what: string) => assert.ok(refusal(a), what);

test("the player's own page, a program of this computer and an address typed in are answered", () => {
  ok(ask({ "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" }), "the page reading");
  ok(ask({ origin: "http://localhost:5191", "sec-fetch-site": "same-origin" }, { method: "POST" }), "the page asking for something");
  ok(ask({ host: "127.0.0.1:5191", origin: "http://127.0.0.1:5191" }, { method: "POST", from: "127.0.0.1" }), "by its number");
  ok(ask({ host: "[::1]:5191" }), "by its other number");
  ok(ask({}), "a script of the repo");
  ok(ask({ "sec-fetch-site": "none", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }, { url: "/maps/one.json" }), "typed into the address bar");
  ok(ask({ "sec-fetch-site": "same-origin", "sec-fetch-mode": "navigate", "sec-fetch-dest": "iframe" }, { url: "/rig.html?embed=1" }), "the show in the player");
});

test("a page of another site is turned down, whatever it sends", () => {
  no(ask({ origin: "https://example.com", "sec-fetch-site": "cross-site", "content-type": "text/plain" }, { method: "POST" }), "a request it cannot read the answer of");
  no(ask({ origin: "null", "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }, { method: "POST" }), "a form");
  no(ask({ origin: "https://example.com" }, { method: "POST" }), "from a browser that says no more than where the page is from");
  no(ask({ "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "image" }, { url: "/api/player/cover/some-song" }), "a picture, to learn whether a song is here");
  no(ask({ "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "script" }, { url: "/src/main.ts" }), "a script");
  no(ask({ "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "iframe" }, { url: "/" }), "the player in a frame of its own");
  no(ask({ "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }, { url: "/api/generate?track=one" }), "a link that starts something");
  for (const url of ["/@id/__vite-browser-external:x?import", "/@fs/C:/x", "/__open-in-editor?file=package.json", "/src/main.ts"]) no(ask({ "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" }, { url }), `a link into the server's own workings: ${url}`);
  no(ask({ "sec-fetch-site": "same-origin" }, { url: "/__open-in-editor?file=package.json" }), "an editor opened, whoever asks");
  no(ask({ origin: "http://localhost:3000", "sec-fetch-site": "same-site" }, { method: "POST" }), "another server of this computer");
});

test("a name pointed at this computer, and another computer, are turned down", () => {
  no(ask({ host: "evil.example:5191", "sec-fetch-site": "same-origin" }), "a rebound name");
  no(ask({ host: "localhost.evil.example:5191" }), "a name that begins like it");
  no(ask({ host: "192.168.1.20:5191" }), "this computer's address on the network");
  no(ask({ host: "" }), "no name");
  no(ask({}, { from: "192.168.1.30" }), "another computer, though the server were started with --host");
  no(ask({}, { from: undefined }), "from nowhere");
  assert.ok(isLoopback("127.0.0.1") && isLoopback("::ffff:127.0.0.1") && isLoopback("::1"));
  assert.ok(!isLoopback("10.0.0.1") && !isLoopback("::ffff:10.0.0.1") && !isLoopback("fe80::1"));
});

test("a link to one of the pages opens it", () => {
  const link = { "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
  ok(ask(link, { url: "/" }), "the player");
  ok(ask(link, { url: "/drive.html?track=one&game=1" }), "the game");
  for (const p of PAGES) ok(ask(link, { url: `${p.path}?track=one` }), p.name);
  ok(ask({ ...link, "sec-fetch-site": "same-site", "sec-fetch-dest": "iframe" }, { url: "/" }), "in a frame of another server of this computer");
});

test("it stands before everything else the server answers with, and says why it turned a request down", async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  assert.match(fs.readFileSync(path.join(here, "..", "vite.config.ts"), "utf-8"), /plugins: \[refractGuard\(\), refractPlayer\(\)/);
  assert.deepEqual((refractGuard().config as () => unknown)(), { server: { host: "localhost" } }, "whatever the command line asks for");
  let asked = 0;
  const server = http.createServer((req, res) => guard(req, res, () => { asked++; res.end("in"); }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  const get = (headers: Record<string, string>) => new Promise<{ status?: number; text: string }>((resolve, reject) => http.get({ host: "127.0.0.1", port, path: "/", headers }, (res) => { let t = ""; res.on("data", (c) => { t += c; }); res.on("end", () => resolve({ status: res.statusCode, text: t })); }).on("error", reject));
  assert.deepEqual(await get({}), { status: 200, text: "in" });
  const r = await get({ origin: "https://example.com" });
  assert.equal(r.status, 403); assert.match(r.text, /another site/); assert.equal(asked, 1);
  await new Promise<void>((r2) => server.close(() => r2()));
});
