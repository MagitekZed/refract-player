// A slow follower of a sung line: where something that moves with the voice is, in the voice's own range, at every
// point of a span. It is the motion the tide (a vocal design, cut on 2026-11-15) ended with, kept for what moves with
// the voice since: the heads' glide (rules/voice.ts, the motion pass's `lean`) and the halo's ring (library/vocals.ts,
// its `breath`).
//
// What the owner said of the three cuts of that motion, each watched in generated shows (2026-11-15):
//   - one speed toward the coming two beats' pitch and a dead stop on arrival: "that just back and forth movement
//     that is a little jerky because of how it stops moving on held notes";
//   - smooth, heading for the line of the coming three seconds: "it's smooth, but now you can't really tell that it's
//     following the vocals";
//   - going to each note as it is sung, the smooth travel kept: "that's better".
// So both at once: no dead stop and no jolt, and the link to the notes plain to see. And of the heads' glide, on
// 2026-11-21, when it was put to them that it should move this way: "worth looking, and if we still have a little
// look ahead, that's probably good?". `ahead` is that look ahead.
import type { Ctx, Part } from "./types.ts";
import { notesOf, lineOf } from "../reading/signal.ts";

/** How a follower travels.
 *    ahead   the seconds of the voice's line it heads for: the note being sung and what is about to be (in seconds: a
 *            ballad's grid may count its beats double)
 *    ease    how it arrives: its speed is this much, a second, of the distance left, so it sheds speed as it gets
 *            there and does not stop from full travel
 *    rate    its top speed, of the voice's range a second
 *    gather  how fast its speed may change, of the range a second a second: a turn goes through a rest, not on the
 *            spot (it is `ease` times `rate` and more, so the speed it has can always be shed in the distance left)
 *    play    how far the line may turn back, of the range, before the follower turns with it: a waver of a quarter
 *            tone does not turn it, a step of the melody does
 *    carry   while the line stays inside the play (a held note, a phrase circling one pitch) the follower, once it
 *    reach   has got there, carries on the way the line last took it, at this much of the range a second, as far as
 *            this much of the range further: a held note is a slow swell, not a stop
 *    fade    the seconds over which that is given back once the line takes it on again
 *    step    points a beat (the rig draws the path straight between them) */
export interface FollowMotion { ahead: number; ease: number; rate: number; gather: number; play: number; carry: number; reach: number; fade: number; step: number }
/** The tide's last motion (commit a52be34: with 35 of the 43 clear steps of the melody in the ballad's three
 *  choruses, against none). */
export const TIDE_MOTION: FollowMotion = { ahead: 0.6, ease: 2, rate: 0.35, gather: 0.8, play: 0.03, carry: 0.05, reach: 0.25, fade: 1.5, step: 4 };

const FOLLOW_STEPS = 8;
/** How near where it is going the follower counts as there (of the range): the carry begins from here. */
const ARRIVED = 0.05;

/** Where the follower is, in the voice's own range (-1 its lowest note, 1 its highest; `reach` further where a held
 *  note carries it), at every point of the span: [beats from the span's first downbeat, place]. It heads for what the
 *  voice sings over the coming `ahead` seconds, weighed by how long each note sounds there. What the voice sings is
 *  its line, the notes the ear follows (`lineOf`: where the lane holds a chord, its top note), each sounding until it
 *  ends or the line's next note begins. */
export function followLine(ctx: Pick<Ctx, "reading" | "map" | "bar" | "bars">, voice: Part, m: FollowMotion = TIDE_MOTION): [number, number][] {
  const line = lineOf(notesOf(ctx.map, voice.lane));
  const notes = line.map((n, i) => [n[0], Math.min(n[1], line[i + 1]?.[0] ?? Infinity), n[2]] as [number, number, number]);
  const mid = (voice.lo + voice.hi) / 2, half = Math.max(1, (voice.hi - voice.lo) / 2);
  const out: [number, number][] = [];
  let y = 0, v = 0, pitch = 0, led = 0, carry = 0, given = 0, way = 1, beatAt = 0, tPrev: number | null = null;
  for (let k = 0; k < ctx.bars; k++) {
    const b = ctx.reading.bars[ctx.bar + k];
    if (!b || b.i !== ctx.bar + k) { beatAt += 4; continue; }
    const len = (b.end - b.start) / Math.max(1, b.beats);
    for (let j = 0; j < b.beats * m.step; j++) {
      const t = b.start + (j / m.step) * len, z = t + m.ahead;
      let w = 0, sum = 0;
      for (const n of notes) {
        if (n[0] >= z) break;
        const o = Math.min(z, n[1]) - Math.max(t, n[0]);
        if (o > 0) { w += o; sum += o * n[2]; }
      }
      if (w > 0) pitch = Math.max(-1, Math.min(1, (sum / w - mid) / half));
      // where the line has led the follower: it is taken along once the line is more than the play away
      const was = led;
      led = Math.max(pitch - m.play, Math.min(pitch + m.play, led));
      if (led !== was) way = Math.sign(led - was);
      const dt = tPrev === null ? 0 : t - tPrev;
      tPrev = t;
      if (dt > 0) {
        // inside the play while the voice sings, once the follower has got to where the line led it: it carries on
        // the way the line last took it. Once the line takes it on again, what it was carried is given back over the
        // fade, wherever the line goes next
        if (led !== was) { given += carry; carry = 0; }
        else if (w > 0 && Math.abs(led + carry + given - y) < ARRIVED) carry = Math.max(-m.reach, Math.min(m.reach, carry + way * m.carry * dt));
        given *= Math.exp(-dt / m.fade);
        // toward where the line and the carry put it: the speed it wants falls with the distance left and is held to
        // its top speed; the speed it has changes toward that no faster than it may gather
        const goal = led + carry + given, h = dt / FOLLOW_STEPS;
        for (let s = 0; s < FOLLOW_STEPS; s++) {
          const want = Math.max(-m.rate, Math.min(m.rate, m.ease * (goal - y)));
          v += Math.max(-m.gather * h, Math.min(m.gather * h, want - v));
          y += v * h;
        }
      }
      out.push([Math.round((beatAt + j / m.step) * 100) / 100, Math.round(y * 1000) / 1000]);
    }
    beatAt += b.beats;
  }
  return out;
}
