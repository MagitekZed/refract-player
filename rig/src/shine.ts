// The show's light on a surface: the cones of the light buffer (the spots, the washes, the wall's light, the band's
// follow spots: src/lights.ts) as a surface's material reads them, put into its emissive.
//
//   litByBeams    a matte surface, as every lit thing in the room was until 2026-11-19: albedo x the cones' irradiance.
//   shinyByBeams  the same light with a highlight (the owner, 2026-11-19, of the stage's objects: "the goal to make
//                 them look more realistic and detailed"): a metal or a lacquer mirrors each lamp it is lit by, as
//                 broad as it is rough, and the room's own glow faintly. Chrome, a cymbal and a lacquered shell were
//                 marked as metal or gloss before, but no beam ever put a highlight on them: the roughness and the
//                 metalness of a material only reached the hemisphere's faint fill. Since 2026-11-20 it mirrors the
//                 lit deck under it too (SHINE.deck).
//
// Both read the same numbers the haze and the floor read, so a beam, its pool on the deck and its glint on a stand
// agree. A surface is lit by every cone it stands in; given the lamps' shadow maps (src/shadows.ts), the few lamps that
// have one light it only where nothing of the band's stands between.
import { Vector2, Vector3 } from "three";
import { Fn, Loop, If, int, float, vec3, vec4, dot, max, min, mix, pow, normalize, cross, reflect, smoothstep, positionWorld, positionLocal, normalWorld, cameraPosition, modelWorldMatrix, dFdx, dFdy, uniform } from "three/tsl";
import { coneTerms, type LightBuffer } from "./lights";
import { shadowOf, SHADOW, type ShadowSource } from "./shadows";

/** How bright a light is to the eye (linear rgb). */
const LUMA: [number, number, number] = [0.2126, 0.7152, 0.0722];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNode = any;

/** The band's light, held (the owner, 2026-11-20, of a singer every spot in the house was on: "when all the spots are
 *  on someone, i think there's a bit too much of a 'glow'"). The lamps add up on whatever stands in them, and a look
 *  that turns the whole rig on one player put three times her own follow spot's light on her: her skin and shirt
 *  went far past white and the bloom spread the rest as a halo. A player and the gear take the summed light whole up
 *  to `knee` and less and less of what is over it, never more than `most` (heldLight); its colour is kept. The beams
 *  in the air and their pool on the deck are the lamps' own still: only what the band's surfaces make of them is held,
 *  as a camera's operator holds a face's exposure.
 *  `knee`: the summed light's brightness (the show's units, before the surface's own colour) taken whole. A player in
 *  the stage's ordinary light is under it; a follow spot at its lead, at its beam's middle on a surface turned full
 *  to it, is 6.3 and keeps 5.9. `most`: the ceiling. Both by eye on Dancing Queen (2026-11-20): its opening with the
 *  whole rig on the singer (some 21 summed on her), a verse with the rig on the drummer, and two choruses; at 6.5 to
 *  9.5 the halo was gone and a face still washed out, at 5 to 7.5 a face keeps its shading. They are mine. */
export const HOLD = { knee: 5, most: 7.5 };
/** What a surface of the band's takes of a summed light of brightness `y`: all of it up to the knee, then a shoulder
 *  that leaves the knee at the same slope and never reaches `most`. */
export const heldLight = (y: number, knee = HOLD.knee, most = HOLD.most): number => (y <= knee ? y : knee + (y - knee) / (1 + (y - knee) / (most - knee)));
/** no hold: a knee no light reaches */
const NO_HOLD: [number, number] = [1e9, 2e9];
/** A summed light held (heldLight) by its brightness, its colour kept; `hold`: the knee and the most. */
const held = (sum: AnyNode, hold: AnyNode): AnyNode => {
  const y = dot(sum, vec3(...LUMA)), over = max(y.sub(hold.x), 0.0);
  return sum.mul(min(y, hold.x).add(over.div(over.div(hold.y.sub(hold.x)).add(1.0))).div(max(y, 1e-6)));
};

/** A matte surface in the beams: `albedo` a number or a colour node (linear). `shadows`: the lamps' maps, for a
 *  surface that takes the band's shadows. `room`: given, the surface is one of the band's and its light is held. */
export const litByBeams = (lights: LightBuffer, shadows: ShadowSource | null = null, room: Room | null = null) => (albedo: number | AnyNode): AnyNode => Fn(() => {
  const p = positionWorld;
  const n = normalWorld;
  const acc = vec3(0).toVar();
  // (with shadows: the light of the lamps that have no map, and the mapped lamps' light and what of it is blocked)
  const rest: AnyNode = shadows ? vec3(0).toVar() : null, mapped: AnyNode = shadows ? float(0).toVar() : null, blocked: AnyNode = shadows ? float(0).toVar() : null;
  Loop({ start: int(0), end: lights.countNode, type: "int", condition: "<" }, ({ i }) => {
    const b = i.mul(3);
    const L0 = lights.node.element(b);
    const L1 = lights.node.element(b.add(1));
    const L2 = lights.node.element(b.add(2));
    const c = coneTerms(L0, L1, p, float(0.0));
    If(c.cone.greaterThan(0.0), () => {
      const ndl = max(dot(n, c.Ldir.negate()), 0.0);
      const e = L2.xyz.mul(c.cone.mul(ndl).div(c.d2.add(1.0)));
      if (!shadows) { acc.addAssign(e); return; }
      const ev = e.toVar();
      If(L2.w.greaterThan(0.5), () => {
        const seen = shadowOf(shadows, L0, L1, L2, p, n).toVar(), y = dot(ev, vec3(...LUMA));
        acc.addAssign(ev.mul(seen)); mapped.addAssign(y); blocked.addAssign(y.mul(float(1.0).sub(seen)));
      }).Else(() => { rest.addAssign(ev); });
    });
  });
  // the lamps without a map take the shadows of those with one (shadows.ts restDim)
  const summed = shadows ? acc.add(rest.mul(float(1.0).sub(blocked.mul(SHADOW.rest).div(mapped.add(dot(rest, vec3(...LUMA)).mul(SHADOW.few)).add(1e-6))))) : acc;
  const lit = room ? held(summed, room.hold) : summed;
  return typeof albedo === "number" ? lit.mul(albedo / Math.PI) : lit.mul(albedo.mul(1 / Math.PI));
})();

/** What a shiny surface is made of. */
export interface Surface {
  /** its colour under white light (linear): three numbers, or a node (a texture's) */
  albedo: [number, number, number] | AnyNode;
  /** 0 a mirror, 1 chalk (held to SHINE.rough at the least): a number or a node */
  rough: number | AnyNode;
  /** 1 a metal: no colour of its own, only what it mirrors, tinted by `tint` */
  metal?: number;
  /** a metal's colour (linear: three numbers, or a node); anything else mirrors 4 % of the light, untinted */
  tint?: [number, number, number] | AnyNode;
  /** a lathed surface, turned about the mesh's own y axis (a cymbal): its roughness across the grooves; `rough` is
   *  along them. The highlight stretches into the two spokes a cymbal shows under a lamp. */
  lathe?: number;
  /** how much of the light reaches it, 0 to 1 (a node: a baked contact shadow); 1 without */
  shade?: AnyNode;
  /** a soft surface (skin): its matte light wraps this far round where it turns from the lamp, so its shaded side
   *  begins gently and not on a line (0, the default: none) */
  soft?: number;
  /** a surface with no highlight worth drawing (cloth): its matte light alone, at a matte surface's cost (a
   *  highlight is a dozen sums a lamp a pixel, and a player's shirt in a close shot is a lot of pixels) */
  plain?: boolean;
}

export const SHINE = {
  /** the least roughness: a highlight no narrower than this, so a thin rod's does not crawl from frame to frame */
  rough: 0.2,
  /** the most a highlight adds to a pixel (the show's units; white paper under a spot is about 3): what the bloom
   *  spreads is bounded, so a glint is a glint and not a flare */
  peak: 9,
  /** how much of the lamps' summed power the room glows with, as a shiny thing mirrors it, and the most it glows
   *  (a room full of beams is no brighter in a stand's chrome than a bright room) */
  glow: 1.4e-3, most: 0.7,
  /** the widening of a highlight where the surface turns within a pixel: the most it adds to the squared roughness */
  spread: 0.18,
  /** the deck as a shiny thing mirrors it from above: the deck's own share of the light that falls on it (its
   *  albedo, scene.ts, over pi). Chrome a metre over a lit deck read dark wherever it turned from the lamps: it
   *  mirrored the lamps and the room's faint glow and nothing else, and what a stand's underside really shows is the
   *  bright floor. `under`: how far below level a mirrored ray looks before the deck is all it sees, and none of it */
  deck: 0.22 / Math.PI, under: [0.15, -0.55] as [number, number],
};

/** The room as shiny things mirror it: its glow (roomGlow each frame) and the highlight's cap; and how much of the
 *  summed light the band's surfaces take (HOLD: the knee and the most). */
export interface Room { glow: { value: Vector3 }; peak: { value: number }; hold: { value: Vector2 } }
/** (a room holds nothing until it is told to: the show's does, src/main.ts; a page that shows the band or the gear
 *  in its own plain lamps does not) */
export const newRoom = (): Room => ({ glow: uniform(new Vector3()), peak: uniform(SHINE.peak), hold: uniform(new Vector2(...NO_HOLD)) });
/** A room's hold set (`on` false: none, every lamp's light taken whole as it was). */
export const setHold = (room: Room, on: boolean, knee = HOLD.knee, most = HOLD.most): void => { if (on) room.hold.value.set(knee, Math.max(most, knee + 1e-3)); else room.hold.value.set(...NO_HOLD); };

/** The room's glow this frame: the lit cones' power summed (their radiance times their solid angle), `k` of it. Call
 *  after the lights are written. */
export function roomGlow(lights: LightBuffer, room: Room, k = SHINE.glow): void {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < lights.lit; i++) {
    const L0 = lights.data[i * 3], L2 = lights.data[i * 3 + 2];
    const solid = 2 * Math.PI * (1 - 1 / Math.sqrt(1 + L0.w * L0.w));   // cos(atan(x)) = 1 / sqrt(1 + x^2)
    r += L2.x * solid; g += L2.y * solid; b += L2.z * solid;
  }
  // (held to SHINE.most by its brightest channel, its colour kept)
  const top = Math.max(r, g, b) * k, held = top > 0 ? (top / (1 + top / SHINE.most)) / top : 0;
  room.glow.value.set(r * k * held, g * k * held, b * k * held);
}

/** A shiny surface in the beams: its matte part as litByBeams, and each cone's highlight (GGX, the lamp a point at
 *  the cone's apex), with the room's glow mirrored faintly. `hold`: the surface is one of the band's and its matte
 *  light is held (HOLD); a highlight has its own cap. */
export const shinyByBeams = (lights: LightBuffer, room: Room, shadows: ShadowSource | null = null, hold = false) => (s: Surface): AnyNode => Fn(() => {
  const p = positionWorld;
  const n = normalize(normalWorld).toVar();
  const v = normalize(cameraPosition.sub(p)).toVar();
  const ndv = max(dot(n, v), 0.05).toVar();
  const metal = s.metal ?? 0, soft = s.soft ?? 0;
  const tint = s.tint === undefined ? vec3(1.0) : Array.isArray(s.tint) ? vec3(s.tint[0], s.tint[1], s.tint[2]) : s.tint;
  const f0 = mix(vec3(0.04), tint, metal).toVar();
  const albedo = Array.isArray(s.albedo) ? vec3(s.albedo[0], s.albedo[1], s.albedo[2]) : s.albedo;
  const rough = max(typeof s.rough === "number" ? float(s.rough) : s.rough, SHINE.rough).toVar();
  // the roughness squared, wider where the normal turns within the pixel (a far rod, a rim's edge)
  const dx = dFdx(normalWorld), dy = dFdy(normalWorld);
  const spread = min(dot(dx, dx).add(dot(dy, dy)).mul(0.5), SHINE.spread);
  const a = min(rough.mul(rough).add(spread), 1.0).toVar();
  // a lathed surface: its grooves run round the mesh's y axis; smooth along them, rough across
  const lathed = s.lathe !== undefined;
  const t: AnyNode = lathed ? (() => { const tw = modelWorldMatrix.mul(vec4(positionLocal.z, 0.0, positionLocal.x.negate(), 0.0)).xyz; return normalize(tw.sub(n.mul(dot(n, tw)))).toVar(); })() : null;
  const bt: AnyNode = lathed ? cross(n, t).toVar() : null;
  const across: AnyNode = lathed ? min(float(Math.max(SHINE.rough, s.lathe!) ** 2).add(spread), 1.0).toVar() : null;

  const matte = vec3(0).toVar();
  const gloss = vec3(0).toVar();
  // (the light that falls on a level deck here, whatever way this surface faces: what it mirrors from below)
  const floor: AnyNode = s.plain ? null : vec3(0).toVar();
  // (with shadows: the matte light and the highlights of the lamps that have no map, and the mapped lamps' light and
  // what of it is blocked)
  const restMatte: AnyNode = shadows ? vec3(0).toVar() : null, restGloss: AnyNode = shadows && !s.plain ? vec3(0).toVar() : null;
  const mapped: AnyNode = shadows ? float(0).toVar() : null, blocked: AnyNode = shadows ? float(0).toVar() : null;
  Loop({ start: int(0), end: lights.countNode, type: "int", condition: "<" }, ({ i }) => {
    const b = i.mul(3);
    const L0 = lights.node.element(b);
    const L1 = lights.node.element(b.add(1));
    const L2 = lights.node.element(b.add(2));
    const c = coneTerms(L0, L1, p, float(0.0));
    If(c.cone.greaterThan(0.0), () => {
      const l = c.Ldir.negate();
      const nl = dot(n, l);
      const ndl = max(nl, 0.0);
      // (how much of this lamp's light gets here past the band: all of it for a lamp with no map, whose light is
      // kept apart)
      const has: AnyNode = shadows ? L2.w.greaterThan(0.5) : null;
      const seen: AnyNode = shadows ? shadowOf(shadows, L0, L1, L2, p, n).toVar() : null;
      const arriving = L2.xyz.mul(c.cone.mul(ndl).div(c.d2.add(1.0))).toVar();
      if (floor) floor.addAssign(L2.xyz.mul(c.cone.mul(max(c.Ldir.y.negate(), 0.0)).div(c.d2.add(1.0))));
      const e = (seen ? arriving.mul(seen) : arriving).toVar();   // the light arriving, already times n.l
      const wrapped = soft > 0 ? L2.xyz.mul(c.cone.mul(max(nl.add(soft).div(1 + soft), 0.0)).div(c.d2.add(1.0))) : e;
      const diffuse = soft > 0 ? (seen ? wrapped.mul(seen) : wrapped) : e;
      if (shadows) {
        const y = dot(arriving, vec3(...LUMA));
        If(has, () => { matte.addAssign(diffuse); mapped.addAssign(y); blocked.addAssign(y.mul(float(1.0).sub(seen))); }).Else(() => { restMatte.addAssign(diffuse); });
      } else matte.addAssign(diffuse);
      if (s.plain) return;
      const h = normalize(l.add(v)).toVar();
      const ndh = max(dot(n, h), 0.0);
      const vdh = max(dot(v, h), 0.0);
      // D: how much of the surface is turned to mirror this lamp at the eye
      const d = lathed
        ? (() => { const th = dot(t, h).div(a), bh = dot(bt, h).div(across!); const q = th.mul(th).add(bh.mul(bh)).add(ndh.mul(ndh)); return float(1 / Math.PI).div(a.mul(across!).mul(q).mul(q)); })()
        : (() => { const a2 = a.mul(a); const q = ndh.mul(ndh).mul(a2.sub(1.0)).add(1.0); return a2.div(q.mul(q).mul(Math.PI)); })();
      // V: the facets hidden from the lamp or the eye (Hammon's fit to Smith)
      const am = lathed ? a.add(across!).mul(0.5) : a;
      const vis = float(0.5).div(max(mix(ndl.mul(ndv).mul(2.0), ndl.add(ndv), am), 1e-3));
      // F: more is mirrored at a glance
      const f = f0.add(vec3(1.0).sub(f0).mul(pow(float(1.0).sub(vdh), 5.0)));
      const shine = e.mul(f).mul(d.mul(vis));
      if (shadows) If(has, () => { gloss.addAssign(shine); }).Else(() => { restGloss.addAssign(shine); });
      else gloss.addAssign(shine);
    });
  });
  if (shadows) {
    // the lamps without a map take the shadows of those with one (shadows.ts restDim)
    const dim = float(1.0).sub(blocked.mul(SHADOW.rest).div(mapped.add(dot(restMatte, vec3(...LUMA)).mul(SHADOW.few)).add(1e-6))).toVar();
    matte.addAssign(restMatte.mul(dim));
    if (restGloss) gloss.addAssign(restGloss.mul(dim));
  }
  if (hold) matte.assign(held(matte, room.hold));
  if (s.plain) { const dull = matte.mul(albedo.mul(1 / Math.PI)); return s.shade ? dull.mul(s.shade) : dull; }
  // the room's glow, mirrored: more of it from above, where the beams and the haze are, and more at a glance
  const up = reflect(v.negate(), n).y;
  const sky = smoothstep(-0.4, 0.7, up).mul(0.8).add(0.2);
  const fr = f0.add(max(vec3(float(1.0).sub(rough)), f0).sub(f0).mul(pow(float(1.0).sub(ndv), 5.0)));
  // ... and the lit deck, mirrored from below
  const under = smoothstep(SHINE.under[0], SHINE.under[1], up);
  const mirrored = min(gloss, vec3(room.peak as AnyNode)).add((room.glow as AnyNode).mul(fr).mul(sky)).add(floor.mul(fr).mul(under.mul(SHINE.deck)));
  const lit = matte.mul(albedo.mul((1 - metal) / Math.PI)).add(mirrored);
  return s.shade ? lit.mul(s.shade) : lit;
})();
