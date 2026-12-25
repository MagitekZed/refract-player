// The gamepad (game-pad.ts): a push is one press however long it is held, by any of the buttons that mean the same; what was
// held as the pad came is none; when it came told as the pad tells it; and the rumble only where there is one.
import test from "node:test";
import assert from "node:assert/strict";
import { AGO_MOST, BACK, PUSH, Pads, SAME, SHAKE, type PadNow } from "./game-pad.ts";

interface Fake { index: number; id: string; connected: boolean; timestamp: number; axes: number[]; buttons: { pressed: boolean; value: number }[]; shaken: object[]; vibrationActuator: { playEffect(type: string, o: object): Promise<string> } }
const pad = (index = 0, id = "Xbox 360 Controller (XInput STANDARD GAMEPAD)"): Fake => {
  const shaken: object[] = [];
  return { index, id, connected: true, timestamp: 0, axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), shaken, vibrationActuator: { playEffect: async (_t, o) => { shaken.push(o); return "complete"; } } };
};
const set = (p: Fake, b: number, on: boolean, value = on ? 1 : 0) => { p.buttons[b] = { pressed: on, value }; };
function rig(...pads: (Fake | null)[]) { let at = 1000; const all = pads; return { all, pads: new Pads(() => all as unknown as PadNow[], () => at), at: (t: number) => { at = t; } }; }
const names = (p: Pads) => p.poll().map((x) => x.press);

test("one press a push: the D-pad, the shoulders, the triggers and the stick all steer, and held they steer no further", () => {
  const p = pad(), r = rig(p);
  assert.deepEqual(names(r.pads), []);
  for (const [b, want] of [[14, "left"], [4, "left"], [15, "right"], [5, "right"], [0, "go"], [9, "pause"], [8, "again"], [3, "next"]] as const) {
    set(p, b, true); assert.deepEqual(names(r.pads), [want], `button ${b}`);
    assert.deepEqual(names(r.pads), [], "held");
    set(p, b, false); assert.deepEqual(names(r.pads), []);
  }
  // (a trigger by how far it is pulled, and one push till it is let go: a browser calls it pressed from 30 of 255)
  for (const [v, want] of [[0.1, []], [0.122, []], [0.114, []], [0.125, []], [0.4, []], [0.55, ["left"]], [0.45, []], [0.6, []], [BACK + 0.02, []], [0.1, []], [1, ["left"]], [0, []]] as const) {
    set(p, 6, v > 30 / 255, v); assert.deepEqual(names(r.pads), want, `the trigger at ${v}`);
  }
  // (the stick, trembling round where it counts, is one push till it has come well back)
  for (const [x, want] of [[0.45, []], [0.55, ["right"]], [0.48, []], [0.6, []], [BACK + 0.02, []], [0.1, []], [PUSH + 0.1, ["right"]], [-0.9, ["left"]], [0, []]] as const) {
    p.axes[0] = x; assert.deepEqual(names(r.pads), want, `the stick at ${x}`);
  }
  // (two buttons of the one side, the second while the first is held, are one push; both sides at once are two)
  set(p, 14, true); assert.deepEqual(names(r.pads), ["left"]);
  set(p, 4, true); assert.deepEqual(names(r.pads), []);
  set(p, 15, true); assert.deepEqual(names(r.pads), ["right"]);
});

test("what is held as the pad comes is no press, nor is anything left of it when it goes; two pads are two", () => {
  const p = pad(), r = rig(p);
  set(p, 0, true);
  assert.deepEqual(names(r.pads), []);
  set(p, 0, false); names(r.pads);
  assert.equal(r.pads.here, true);
  r.all[0] = null;
  assert.deepEqual([names(r.pads), r.pads.here], [[], false]);
  const q = pad(1, "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)");
  r.all[0] = p; r.all[1] = q; names(r.pads);
  // (one push the browser tells of twice, by the pad itself and by the one a program makes of it, a frame later or at once)
  set(p, 14, true); set(q, 14, true);
  assert.deepEqual(names(r.pads), ["left"]);
  set(p, 14, false); set(q, 14, false); names(r.pads);
  r.at(2000); set(p, 14, true); assert.deepEqual(names(r.pads), ["left"]);
  r.at(2000 + SAME * 500); set(q, 14, true); assert.deepEqual(names(r.pads), []);
  // (and two people's, or the one pad's own twice in quick succession, are two)
  set(q, 14, false); names(r.pads); r.at(2000 + SAME * 1000 + 1); set(q, 14, true); assert.deepEqual(names(r.pads), ["left"]);
  set(q, 14, false); names(r.pads); r.at(2000 + SAME * 1000 + 20); set(q, 14, true); assert.deepEqual(names(r.pads), ["left"]);
  // (the last one pushed is the one whose buttons are named)
  assert.deepEqual(r.pads.names, { go: "✕", next: "△" });
  set(p, 15, true); names(r.pads);
  assert.deepEqual(r.pads.names, { go: "A", next: "Y" });
});

test("a pad that is only seen once a button of it is pressed is heard from that press on; one whose stick rests off its middle does not steer by coming", () => {
  const p = pad(), r = rig(null);
  assert.deepEqual([names(r.pads), r.pads.here], [[], false]);
  set(p, 0, true); r.all[0] = p;
  assert.deepEqual([names(r.pads), names(r.pads)], [["go"], []]);
  const off = pad(1); off.axes[0] = -1; r.all[1] = off;
  assert.deepEqual(names(r.pads), []);
  // (nor does it keep the other from steering that way)
  set(p, 14, true); assert.deepEqual(names(r.pads), ["left"]);
});

test("a push is told with how long ago it came, where the pad's own clock makes sense", () => {
  const p = pad(), r = rig(p);
  r.pads.poll();
  const push = (stamp: number, at: number) => { set(p, 14, false); r.pads.poll(); set(p, 14, true); p.timestamp = stamp; r.at(at); return r.pads.poll()[0].ago; };
  assert.ok(Math.abs(push(2000, 2016) - 0.016) < 1e-9);
  assert.equal(push(3000, 3000 + AGO_MOST * 1000 + 50), 0, "too long ago to be so");
  assert.equal(push(5000, 4990), 0, "still to come: another clock");
});

test("the rumble goes to the pad last pushed, to none once the keyboard is used, and a pad that cannot is left alone", () => {
  const p = pad(), r = rig(p);
  r.pads.poll();
  r.pads.shake(...SHAKE.crash);
  assert.equal(p.shaken.length, 0, "never pushed");
  set(p, 14, true); r.pads.poll();
  r.pads.shake(...SHAKE.crash); r.pads.shake(...SHAKE.kick(0.5));
  assert.equal(p.shaken.length, 2);
  assert.deepEqual(p.shaken[0], { duration: 340, strongMagnitude: 1, weakMagnitude: 0.7 });
  // (a kick is light beside a crash however hard it is played, and is there however softly)
  for (const vel of [0, 0.5, 1]) { const [strong, weak, ms] = SHAKE.kick(vel); assert.ok(strong < 0.2 && weak >= 0.15 && weak < 0.4 && ms < 80, `${vel}`); }
  r.pads.drop();
  assert.equal(r.pads.used, false);
  r.pads.shake(...SHAKE.crash);
  assert.equal(p.shaken.length, 2);
  const bare = { ...pad(), vibrationActuator: null }, b = rig(bare as unknown as Fake);
  b.pads.poll(); set(bare as unknown as Fake, 14, true); b.pads.poll();
  b.pads.shake(...SHAKE.crash);
  // (a browser that will not tell of its pads at all)
  const none = new Pads(() => { throw new Error("not allowed"); });
  assert.deepEqual([none.poll(), none.here], [[], false]);
});
