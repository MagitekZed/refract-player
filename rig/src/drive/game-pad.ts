// The night drive's game, on a gamepad (docs/DRIVE-GAME-PLAN.md, step 6): what its buttons and its stick ask for, read once a
// frame, and its rumble. The left stick, the D-pad, the shoulders and the triggers steer, one lane a push; A (or cross) goes
// on, Start pauses, Back starts the run again, Y (or triangle) is the next song.
// No page is needed for any of it: main.ts hands it on.

export type PadPress = "left" | "right" | "go" | "pause" | "again" | "next";
/** A push of one of them, and how long before it was read it came (s). */
export interface Pushed { press: PadPress; ago: number }
/** What is read of a pad (the browser's Gamepad has more). */
export type PadNow = Pick<Gamepad, "index" | "id" | "connected" | "timestamp" | "axes"> & {
  buttons: readonly { pressed: boolean; value: number }[];
  vibrationActuator?: { playEffect?(type: "dual-rumble", o: { duration: number; startDelay?: number; strongMagnitude: number; weakMagnitude: number }): Promise<unknown> } | null;
};

/** The buttons by the standard layout. */
const BUTTONS: Record<PadPress, readonly number[]> = { left: [14, 4, 6], right: [15, 5, 7], go: [0], pause: [9], again: [8], next: [3] };
const PRESSES = Object.keys(BUTTONS) as PadPress[];
/** The two that are pulled: by how far, as the stick is. (A browser calls one pressed from an eighth of the way, where a finger
 *  resting on it would press it over and over.) */
const TRIGGERS: readonly number[] = [6, 7];
/** How far the stick is pushed, or a trigger pulled, to count, and how far it must come back before the same side counts again. */
export const PUSH = 0.5, BACK = 0.3;
/** The same press from another pad within this long (s) is the same press: one pad the browser sees twice, as itself and as
 *  the Xbox pad a program makes of it. */
export const SAME = 0.08;
/** No push is taken to have come longer before it was read than this (s): a pad that reports late, or on another clock. */
export const AGO_MOST = 0.1;

export class Pads {
  /** what is held on each pad, by its number */
  private held = new Map<number, Set<PadPress>>();
  /** the last push of each kind: when it was told (s), and by which pad */
  private told = new Map<PadPress, { at: number; by: number }>();
  /** asked at least once: a pad that comes after that comes by a press of its own */
  private polled = false;
  private last: PadNow | null = null;
  constructor(private readonly pads: () => readonly (PadNow | null)[] = () => (typeof navigator === "undefined" ? [] : (navigator.getGamepads?.() ?? []) as readonly (PadNow | null)[]), private readonly clock = (): number => performance.now()) {}

  /** What has been pushed since it was last asked. What is held as the page first asks is no push, it was meant for another; but
   *  a pad that is only seen later is seen because a button of it was pressed (a browser tells a page of none before that), and
   *  that press counts. Its stick does not: it may rest off its middle. */
  poll(): Pushed[] {
    const out: Pushed[] = [], there = new Set<number>(), at = this.clock() / 1000;
    let all: readonly (PadNow | null)[];
    try { all = this.pads(); } catch { return out; }
    for (const p of all) {
      if (!p?.connected) continue;
      there.add(p.index);
      const was = this.held.get(p.index), now = new Set<PadPress>(), x = p.axes[0] ?? 0;
      for (const k of PRESSES) if (BUTTONS[k].some((b) => { const v = p.buttons[b]; return !!v && (TRIGGERS.includes(b) ? v.value > (was?.has(k) ? BACK : PUSH) : v.pressed || v.value > PUSH); })) now.add(k);
      const buttons = new Set(now);
      for (const [k, by] of [["left", -x], ["right", x]] as const) if (by > (was?.has(k) ? BACK : PUSH)) now.add(k);
      // (its report's own time where that makes sense: frames are far apart, and a push early in one would be told late)
      const since = (this.clock() - p.timestamp) / 1000, ago = since >= 0 && since <= AGO_MOST ? since : 0;
      if (was || this.polled) for (const k of was ? now : buttons) {
        const last = this.told.get(k);
        if (was?.has(k) || (last && last.by !== p.index && at - last.at < SAME)) continue;
        out.push({ press: k, ago }); this.told.set(k, { at, by: p.index }); this.last = p;
      }
      this.held.set(p.index, now);
    }
    this.polled = true;
    for (const i of this.held.keys()) if (!there.has(i)) this.held.delete(i);
    if (this.last && !there.has(this.last.index)) this.last = null;
    return out;
  }

  /** Whether one is there; and what its go and its next buttons are called on it. */
  get here(): boolean { return this.held.size > 0; }
  get names(): { go: string; next: string } {
    const { id } = this.last ?? this.pads().find((p) => p?.connected) ?? { id: "" };
    return /playstation|dualshock|dualsense|054c|sony/i.test(id) ? { go: "✕", next: "△" } : { go: "A", next: "Y" };
  }

  /** The pad last pushed shaken: how hard its heavy and its light motor (0..1), and how long (ms). A pad that cannot does not. */
  shake(strong: number, weak: number, ms: number): void {
    // (the browser's own object is a picture of the pad as it was: the one it has now)
    const now = this.last && this.pads().find((p) => p?.index === this.last!.index);
    try { void now?.vibrationActuator?.playEffect?.("dual-rumble", { duration: ms, strongMagnitude: strong, weakMagnitude: weak })?.catch(() => { /* it cannot */ }); } catch { /* it cannot */ }
  }
  /** No longer the one steered with: the keyboard is. */
  drop(): void { this.last = null; }
  get used(): boolean { return this.last !== null; }
}

/** The rumble: a crash's, and the kick's as it plays, by how hard it was played, never so little that no motor turns; how far apart those are at the least (s), and
 *  how long after a crash there are none (s). */
export const SHAKE = { crash: [1, 0.7, 340], kick: (vel: number): [number, number, number] => [0.05 + 0.07 * vel, 0.15 + 0.2 * vel, 50] } as const;
export const KICK_APART = 0.16, KICK_AFTER_CRASH = 0.5;
