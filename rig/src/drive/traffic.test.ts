// The traffic's variants (models.ts, chooseVariant; 2026-12-17): each car one headlight, one tail light and one wheel
// of what its kind has, a roof's option at most, its mask its options' bits; the same stream the same car; over a road's
// worth of cars every kind and every shape of lamp; a taxi always yellow.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chooseVariant, OPTION, TRAFFIC } from "./models.ts";
import { stream } from "./route.ts";

// (what each kind's file has: its objects' `_o<id>`, read from the GLB's JSON)
function optionsInFile(kind: string): number[] {
  const b = fs.readFileSync(new URL(`../../public/drive/cars/${kind}.glb`, import.meta.url));
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString("utf8")) as { nodes: { name?: string }[] };
  return [...new Set(json.nodes.flatMap((n) => { const m = /_o(\d+)$/.exec(n.name ?? ""); return m ? [Number(m[1])] : []; }))].sort((x, y) => x - y);
}
const HAS: Record<string, number[]> = Object.fromEntries(TRAFFIC.map((k) => [k, optionsInFile(k)]));
const kinds = TRAFFIC.map((k) => new Set(HAS[k]));
const group = (g: Record<string, number>) => new Set(Object.values(g));

test("every kind's file has lamps, wheels and options", () => {
  for (const k of TRAFFIC) {
    const has = new Set(HAS[k]);
    for (const g of [OPTION.head, OPTION.tail, OPTION.rim]) assert.ok(Object.values(g).some((o) => has.has(o)), `${k}: a ${Object.keys(g).join("/")}`);
  }
  assert.ok(TRAFFIC.every((k) => HAS[k].length >= 6));
});

test("each car one head, one tail and one wheel of its kind's, a roof at most, its mask its options", () => {
  for (let id = 0; id < 2000; id++) {
    const v = chooseVariant(stream(id * 7919 + 1), kinds);
    const has = kinds[v.kind];
    for (const o of v.opts) assert.ok(has.has(o), `${TRAFFIC[v.kind]} has no option ${o}`);
    for (const [name, g] of [["head", OPTION.head], ["tail", OPTION.tail], ["rim", OPTION.rim]] as const) {
      assert.equal(v.opts.filter((o) => group(g).has(o)).length, 1, `${TRAFFIC[v.kind]} car ${id}: one ${name}`);
    }
    assert.ok(v.opts.filter((o) => group(OPTION.roof).has(o)).length <= 1);
    assert.equal(v.mask, v.opts.reduce((m, o) => m + 2 ** o, 0));
    if (v.opts.includes(OPTION.roof.taxi)) assert.ok(v.paint[0] > 0.5 && v.paint[1] > 0.3 && v.paint[2] < 0.1, "a taxi is yellow");
  }
});

test("the same stream the same car; a set kind kept", () => {
  for (let id = 0; id < 50; id++) {
    assert.deepEqual(chooseVariant(stream(id + 99), kinds), chooseVariant(stream(id + 99), kinds));
    for (let k = 0; k < TRAFFIC.length; k++) assert.equal(chooseVariant(stream(id + 99), kinds, k).kind, k);
  }
});

test("a road's worth of cars: every kind, every lamp's shape and wheel a kind has, paints of many colours", () => {
  const seen = TRAFFIC.map(() => new Set<number>());
  const paints = new Set<string>();
  for (let id = 0; id < 3000; id++) {
    const v = chooseVariant(stream(id * 31 + 5), kinds);
    for (const o of v.opts) seen[v.kind].add(o);
    paints.add(v.paint.join(","));
  }
  TRAFFIC.forEach((k, i) => {
    assert.ok(seen[i].size > 0, `no ${k}`);
    for (const o of HAS[k]) if (o <= 14) assert.ok(seen[i].has(o), `${k} never shows option ${o}`);
  });
  assert.ok(paints.size >= 10, `only ${paints.size} paints`);
});
