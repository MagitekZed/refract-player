// The voice's glide (the owner, 2026-11-10: "when the vocals are the main powerful focus in a slow song, like a ballad
// ... something where the lights move along to the pitch. maybe a sway where it moves along from pitch to pitch, but with
// a normalizer that only lets it move so fast so it's a slow movement that's always adjusting to future notes ... this
// would be a new motion"). Where the voice sings half a passage and more in the still and slow classes, the lit rows of
// heads the passage leaves alone ride a path (the rig's `path` shape: offsets at beats, riding on the look's aim) that
// follows the voice's pitch: every half beat, the pitch the voice is about to sing over the next two beats (its notes'
// pitches weighed by how long they sound in that window), placed in the voice's own range, sets where the heads are
// heading, and they head there no faster than a few degrees a second, so the movement is slow and always on its way to
// the coming notes. The pan sways with it (high notes open the pairs out, low ones draw them in) and the tilt lifts with
// it. The singer's spot and the wash on the band stay where they are.
import type { Treatment, RoleRef, RoleLook, Ctx } from "../library/types.ts";
import { HEAD_ROLES } from "../library/types.ts";
import { Frag, growthOf } from "../library/treatments/kit.ts";
import { LOOK_BY_ID } from "../library/looks.ts";
import { notesOf } from "../reading/signal.ts";
import { moves } from "../library/types.ts";
import { followLine, TIDE_MOTION, type FollowMotion } from "../library/follow.ts";

/** How far the glide reaches (degrees at the top and the bottom of the voice's range) and how fast it may travel. */
export const GLIDE = { pan: 8, tilt: 5, rate: { still: 2.5, slow: 3.5 } as Record<string, number>, ahead: 2 };
const STILL_ROWS = new Set(["spot", "wash"]);
const base = (r: string) => r.split(/[#:]/)[0];

/** The voice's share of the passage's bars it sings in. */
export const sungShare = (ctx: Ctx) => { let n = 0, s = 0; for (let k = 0; k < ctx.bars; k++) { const b = ctx.reading.bars[ctx.bar + k]; if (!b || b.i !== ctx.bar + k) continue; n++; if (b.voice === "sings") s++; } return n ? s / n : 0; };

/** The glide's path for a passage: [beat from the passage's start, offset in the voice's range -1..1 already slewed in
 *  degrees by `size`], every half beat. */
export function glidePath(ctx: Ctx, size: number): [number, number][] {
  const voice = ctx.song.voice;
  if (!voice) return [];
  const notes = notesOf(ctx.map, voice.lane);
  const mid = (voice.lo + voice.hi) / 2, half = Math.max(1, (voice.hi - voice.lo) / 2);
  const rate = GLIDE.rate[ctx.cls] ?? 3.5;
  const out: [number, number][] = [];
  let y = 0, target = 0, beatAt = 0, tPrev: number | null = null;
  for (let k = 0; k < ctx.bars; k++) {
    const b = ctx.reading.bars[ctx.bar + k];
    if (!b || b.i !== ctx.bar + k) { beatAt += 4; continue; }
    const beatLen = (b.end - b.start) / Math.max(1, b.beats);
    for (let j = 0; j < b.beats * 2; j++) {
      const t = b.start + (j / 2) * beatLen;
      // what the voice sings over the next two beats, weighed by how long each note sounds in that window
      const a = t, z = t + GLIDE.ahead * beatLen;
      let w = 0, sum = 0;
      for (const n of notes) { if (n[0] >= z) break; const o = Math.min(z, n[1] ?? n[0] + 0.2) - Math.max(a, n[0]); if (o > 0) { w += o; sum += o * n[2]; } }
      if (w > 0) target = Math.max(-1, Math.min(1, (sum / w - mid) / half)) * size;
      const dt = tPrev === null ? 0 : t - tPrev;
      y += Math.max(-rate * dt, Math.min(rate * dt, target - y));
      tPrev = t;
      out.push([Math.round((beatAt + j / 2) * 100) / 100, Math.round(y * 100) / 100]);
    }
    beatAt += b.beats;
  }
  return out;
}

/** (the motion pass, `lean`) How the glide travels: the follower's motion (library/follow.ts) with a look ahead of
 *  its own. Measured on 2026-11-21 over seven quiet songs, the glide as it was stood still for 39 % of its time and
 *  moved with about half of the voice's clear steps and against a third; the owner: "worth looking, and if we still
 *  have a little look ahead, that's probably good?". */
export const LEAN: FollowMotion = { ...TIDE_MOTION, ahead: 0.9 };
/** The glide's path the lean's way: [beat from the passage's start, degrees], the follower's place in the voice's
 *  range times `size`. */
export function leanPath(ctx: Ctx, size: number): [number, number][] {
  const voice = ctx.song.voice;
  return voice ? followLine(ctx, voice, LEAN).map(([beat, y]) => [beat, Math.round(y * size * 100) / 100]) : [];
}

export const VOICE_GLIDE: Treatment = {
  id: "voice.glide", kind: "layer",
  tags: { classes: ["still", "slow"], fns: ["intro", "verse", "chorus", "bridge", "breakdown", "outro"], needs: ["voice"], from: [{ sheet: "someone-like-you", programmes: ["sway-pan", "drift-tilt"] }, { sheet: "losing-my-religion", programmes: ["sway-pan"] }], note: "the voice's glide: the lit rows of heads sway and lift along the voice's pitch, heading for the coming notes no faster than a few degrees a second" },
  write(ctx) {
    const b = new Frag(ctx, "voice.glide");
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    if (!look || !ctx.song.voice || ctx.bars < 4) return b.done();
    const g = growthOf(ctx);
    const shaped = ctx.shaped ?? [];
    const free = (ref: string) => !shaped.some((t) => t.startsWith("@") || t === ref || base(t) === ref || t === base(ref));
    const rows = (Object.entries(look.roles) as [RoleRef, RoleLook][]).filter(([ref, r]) => r.level > 0 && (r.from ?? 0) <= g && (HEAD_ROLES as readonly string[]).includes(base(ref)) && !STILL_ROWS.has(base(ref)) && free(ref)).map(([ref]) => ref);
    if (!rows.length) return b.done();
    let beats = 0; for (let k = 0; k < ctx.bars; k++) beats += ctx.reading.bars[ctx.bar + k]?.beats ?? 4;
    const lean = moves(ctx.song, "lean");
    const pan = lean ? leanPath(ctx, GLIDE.pan) : glidePath(ctx, GLIDE.pan), tilt = lean ? leanPath(ctx, GLIDE.tilt) : glidePath(ctx, GLIDE.tilt);
    if (pan.length < 2) return b.done();
    b.cue({ bar: ctx.bar, beat: 1, roles: rows, action: "shape", params: { kind: "path", channel: "pan", points: pan }, duration_beats: beats, note: "the voice's glide: the heads sway along its pitch" });
    b.cue({ bar: ctx.bar, beat: 1, roles: rows, action: "shape", params: { kind: "path", channel: "tilt", points: tilt }, duration_beats: beats });
    return b.mark(ctx.bar, "the voice's glide").done();
  },
};
