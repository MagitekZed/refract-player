// Froxel volumetric haze (the engine gate). Three compute passes per frame on a camera-frustum-aligned 3D grid:
//   0. cull: every 8x8-column tile of the grid lists the laser beams whose segment passes through the tile's
//      pyramid (widened by the beam radius and the grid's filter width) and the spot/wash cones whose
//      band-limited volume reaches it, so the scatter pass only tests the few lights near each column instead
//      of every light at every froxel (a beam is a line: it touches a few percent of the tiles; a spot cone
//      a few percent more, a wash a quarter of the screen).
//   1. scatter: every froxel sums the in-scattered radiance of its tile's spot/wash cones (the cone
//      integrated over the froxel's depth extent, 1/d², fog extinction to the light, Henyey-Greenstein phase
//      toward the camera) and of its tile's laser beams (thin cylinders, no 1/d²: a collimated beam, only
//      extinction along it), times the haze's scattering coefficient at that point; stored as rgba16f
//      [S.rgb, sigma_t]. The scattering coefficient is the show's haze density, optionally modulated by a
//      drifting two-octave Perlin field (structured haze; zero amount = the uniform haze, the noise is not
//      evaluated at all).
//   2. integrate: each (x, y) column walks its slices front to back, accumulating in-scatter and
//      transmittance (Frostbite's analytic per-slice integral); stored as [L.rgb, T].
// The composite then samples the integrated grid trilinearly at each pixel's (uv, depth):
//   colour = scene * T + L.   Beams are visible wherever haze is, through all 49 heads, in one pass.
// Depth slices follow a power law (z = near + (far - near) * t^1.5): thinner than exponential slices where
// the stage sits, 20-45 m from the camera, which is where beam detail lives.
//
// Why the cone is integrated over depth rather than sampled at the slab centre: a beam heading toward the
// camera sweeps sideways by more than its own radius within one slab, so a centre sample leaves each slab a
// disc of beam offset from the next slab's disc and the beam reads as a chain of beads. Per light and froxel
// the scatter pass instead finds where the column's ray passes closest to the beam axis, the chord the ray
// cuts through the beam cylinder there, and the fraction of the slab's depth inside that chord; the stored
// in-scatter is the core value at the closest point times that fraction (an exact box filter along the
// ray). Summed over the slabs a column recovers the ray's full path length through the beam whatever the
// slab alignment, so the image is continuous along the beam. Laterally the cone is band-limited only to the
// froxel's width, so a 6° spot keeps its edge. The laser cylinders use the same chord, with the beam radius
// widened to the column width and its energy spread over the widened cross-section (energy-conserving), so
// a 5 cm beam reads as a one-column glow and a 50 cm beam as a resolved tube.
//
// The cone cull (pass 0) is conservative by construction, so the culled image is the unculled one to the
// bit (up to the compiler's instruction scheduling): a froxel only takes light from cone i when its sample
// point p lies within the cone's band-limited radius of the axis, perp < sqrt((along tanA)² + fl²) with
// fl <= far * colAngle; every such p is inside the disc-swept shape R(t) = rd (1 + tanA) + t tanA about the
// axis for t in [-rd, inf) (rd = far * colAngle plus a little slack; the t < 0 part covers the sphere around
// the lens that the `along` clamp lets through). That shape is clipped against the tile pyramid's four side
// planes, the near and far planes, and the floor plane lowered by one slab (nothing below the floor
// scatters, tested at the slab centre), Cyrus-Beck style: each plane gives a linear condition in t because
// the disc radius grows linearly, and the tile keeps the light iff the surviving t-interval is non-empty.
// Per-plane clipping is a superset test (it can keep a cone that misses the pyramid past an edge), never a
// subset. The scatter pass with the cull on maps one 64-thread workgroup to one tile at one depth slice, so
// every thread of a workgroup walks the same list (no divergence on the loop bounds); with the cull off it
// is the signed-off kernel, unchanged, for A/B captures and timings.
import { HalfFloatType, RGBAFormat, LinearFilter, ClampToEdgeWrapping, Vector3, type PerspectiveCamera } from "three";
import { Storage3DTexture, type WebGPURenderer } from "three/webgpu";
import {
  Fn, uniform, instanceIndex, textureStore, texture3D, Loop, If, float, vec3, vec4, uvec3, ivec3, int, uint,
  exp, dot, max, min, clamp, pow, uv, sqrt, abs, select, smoothstep, normalize, attributeArray, mx_noise_float, length, floor,
  interleavedGradientNoise, screenCoordinate, vec2,
} from "three/tsl";
import { coneTerms, type LightBuffer, type LaserBuffer } from "./lights";
import { airSeen, type ShadowSource } from "./shadows";
import { HARD_GAIN, SOFT_GAIN, SOFT_NOISE_VAR } from "./render";

// Node plumbing is typed loosely: the TSL proxy types differ between @types/three 0.182 and three 0.187.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNode = any;

export interface FroxelDims { nx: number; ny: number; nz: number }
export interface FroxelOptions {
  /** per-tile cull of the spot/wash cones (default on); off = the signed-off every-cone-at-every-froxel gather */
  cullCones: boolean;
  /** per-tile cull of the laser beams (default on); off = every tile lists the first TILE_MAX beams whatever their
   *  place, a diagnostic for the laser glow's steps (render-quality pass, 2026-11-09): a beam the cull misses in a
   *  tile it crosses loses its glow there on a tile edge */
  cullLasers: boolean;
  /** compile the crowd occluder in (a box over the house floor inside which nothing scatters; the `crowd`
   *  uniforms place it). Off for a scene without a crowd, so its kernel is the signed-off one. */
  crowd: boolean;
  /** compile the band's shadows in the air in (src/shadows.ts airSeen): the lamps' maps, so a lamp with one lights
   *  the haze only where it sees it. None (the default: the page asks with `?hazeshadows=1`): the kernel as it was,
   *  to the instruction. Compiled in, it is slower whether or not a lamp has a map (the looks are in the kernel's
   *  hottest loop): measured, 2026-11-20, 0.4 to 0.6 ms of GPU a frame on the wide and the singer's shots. */
  shadows: ShadowSource | null;
}
const SLICE_POWER = 1.5;
/** Culling tiles are TILE x TILE froxel columns (shared by the lasers and the cones); each tile lists up to
 *  TILE_MAX laser beams (63: the house rig's 280 beams cross densely near a fan's apex and in the lattice; the
 *  spike's 76 never came near the first cap of 31), and every cone light that reaches it (the cone list is
 *  sized to the light buffer, so it cannot overflow and the cull stays exact). */
const TILE = 8;
const TILE_MAX = 63;
const TILE_STRIDE = TILE_MAX + 1;   // [count, idx...]
const WG = TILE * TILE;             // scatter workgroup = one tile at one depth slice

export class FroxelFog {
  readonly scatterTex: Storage3DTexture;
  readonly integTex: Storage3DTexture;
  readonly u = {
    near: uniform(2.0), far: uniform(56.0),
    camPos: uniform(new Vector3()), camRight: uniform(new Vector3(1, 0, 0)), camUp: uniform(new Vector3(0, 1, 0)), camFwd: uniform(new Vector3(0, 0, -1)),
    tanHalfFovY: uniform(0.45), aspect: uniform(16 / 9),
    sigma: uniform(0.035), albedo: uniform(0.9), g: uniform(0.3),
    floorY: uniform(0), wallZ: uniform(-12), wallHalfW: uniform(14), wallTop: uniform(9.6),
    /** the crowd box (only read when the kernel is compiled with `crowd`): |x| < halfW, zFrom < z < zTo, y < top */
    crowdHalfW: uniform(0), crowdZFrom: uniform(0), crowdZTo: uniform(0), crowdTop: uniform(0),
    /** structured haze: density = sigma * (1 + amount * noise), noise two octaves of Perlin at `scale` metres, drifting with `wind` m/s */
    noiseAmount: uniform(0), noiseScale: uniform(7), wind: uniform(new Vector3(0.6, 0.15, 0.3)), time: uniform(0),
    /** 1 = the soft (lognormal) structure, never clear air; 0 = the signed-off linear map (render-quality options) */
    softStructure: uniform(0),
    /** 1 = each pixel's lookup into the integrated grid is jittered by up to half a slice (interleaved gradient noise),
     *  breaking the slices' banding in the haze's depth gradients; 0 = the signed-off lookup */
    dither: uniform(0),
    /** 1 = the lookup also moved by up to half a column across and up (the columns' staircase on hard beam edges) */
    ditherXY: uniform(0),
    /** 1 = the picture reads the grid through a smooth curve across its columns and rows (render.ts smoothLooks:
     *  four looks a pixel), so a hard beam edge is no zipper of column-wide facets; 0 = one straight-line look */
    smooth: uniform(0),
  };
  readonly tiles: { nx: number; ny: number; count: number };
  readonly tileList: AnyNode;
  readonly coneList: AnyNode;
  readonly cullCones: boolean;
  readonly cullLasers: boolean;
  readonly crowd: boolean;
  readonly cullCompute: AnyNode;
  readonly scatterCompute: AnyNode;
  readonly integrateCompute: AnyNode;

  constructor(public dims: FroxelDims, lights: LightBuffer, lasers: LaserBuffer, opts: Partial<FroxelOptions> = {}) {
    const { nx, ny, nz } = dims;
    this.cullCones = opts.cullCones ?? true;
    const cullCones = this.cullCones;
    this.cullLasers = opts.cullLasers ?? true;
    const cullLasers = this.cullLasers;
    this.crowd = opts.crowd ?? false;
    const crowd = this.crowd;
    const shadows = opts.shadows ?? null;
    const mk = () => {
      const t = new Storage3DTexture(nx, ny, nz);
      t.type = HalfFloatType; t.format = RGBAFormat;
      t.minFilter = LinearFilter; t.magFilter = LinearFilter;
      t.wrapS = ClampToEdgeWrapping; t.wrapT = ClampToEdgeWrapping; t.wrapR = ClampToEdgeWrapping;
      t.generateMipmaps = false;
      return t;
    };
    this.scatterTex = mk();
    this.integTex = mk();
    const u = this.u;
    const range = u.far.sub(u.near);
    const zOfT = (t: AnyNode) => u.near.add(range.mul(pow(t, SLICE_POWER)));
    const ntx = Math.ceil(nx / TILE), nty = Math.ceil(ny / TILE);
    this.tiles = { nx: ntx, ny: nty, count: ntx * nty };
    this.tileList = attributeArray(ntx * nty * TILE_STRIDE, "int");
    const tileList = this.tileList;
    // the cone list: [count, idx...] per tile with room for every light, so no light can be dropped
    const CONE_STRIDE = lights.capacity + 1;
    this.coneList = attributeArray(ntx * nty * CONE_STRIDE, "int");
    const coneList = this.coneList;
    // the grid's lateral filter width per metre of depth (a column's width at depth z is z * colAngle)
    const colAngle = u.tanHalfFovY.mul(2 / ny);
    // the thickest slab (the last one) in view depth, for lowering the floor plane in the cone cull
    const dzMax = range.mul(1 - Math.pow((nz - 1) / nz, SLICE_POWER));

    // --- pass 0: per-tile culling (lasers, then cones) ------------------------------------------------
    // Each tile is a pyramid from the camera through its screen rectangle, bounded by the near and far planes.
    // Lasers: a beam segment O + A t, t in [0, len], widened by its radius plus the filter width, is clipped
    // against the six planes (Cyrus-Beck): it is in the tile iff the surviving t-interval is non-empty.
    // Cones: the disc-swept shape described at the top of the file, clipped the same way against the six
    // planes plus the lowered floor plane; each plane's condition is linear in t because the disc grows linearly.
    this.cullCompute = Fn(() => {
      const tIdx = instanceIndex;
      const tx = tIdx.mod(uint(ntx));
      const ty = tIdx.div(uint(ntx));
      const base = int(tIdx).mul(TILE_STRIDE);
      const x0 = float(tx).mul(TILE).div(nx).mul(2).sub(1);
      const x1 = min(float(tx).add(1).mul(TILE), nx).div(nx).mul(2).sub(1);
      const y0 = float(ty).mul(TILE).div(ny).mul(2).sub(1);
      const y1 = min(float(ty).add(1).mul(TILE), ny).div(ny).mul(2).sub(1);
      const ka = u.tanHalfFovY.mul(u.aspect), kb = u.tanHalfFovY;
      // inward unit normals of the four side planes (each contains the camera)
      const nL = normalize(u.camRight.sub(u.camFwd.mul(x0.mul(ka))));
      const nR = normalize(u.camRight.negate().add(u.camFwd.mul(x1.mul(ka))));
      const nB = normalize(u.camUp.sub(u.camFwd.mul(y0.mul(kb))));
      const nT = normalize(u.camUp.negate().add(u.camFwd.mul(y1.mul(kb))));
      const n = int(0).toVar();
      Loop({ start: int(0), end: lasers.countNode, type: "int", condition: "<" }, ({ i: bi }) => {
        If(n.lessThan(int(TILE_MAX)), () => {
          const b = bi.mul(3);
          const B0 = lasers.node.element(b);
          const B1 = lasers.node.element(b.add(1));
          const O = B0.xyz.sub(u.camPos);
          const A = B1.xyz;
          const m = B0.w.add(u.far.mul(colAngle).mul(2.0));   // widen by the radius and two filter widths at the far plane
          const tmin = float(0).toVar();
          const tmax = B1.w.toVar();
          // keep the part of the segment where dot(nrm, O + A t) + off >= 0
          const clip = (nrm: AnyNode, off: AnyNode) => {
            const f0 = dot(nrm, O).add(off);
            const fa = dot(nrm, A);
            const par = abs(fa).lessThan(1e-7);
            const tb = f0.negate().div(select(par, float(1), fa));
            tmin.assign(select(par, select(f0.lessThan(0), float(1e9), tmin), select(fa.greaterThan(0), max(tmin, tb), tmin)));
            tmax.assign(select(par, tmax, select(fa.greaterThan(0), tmax, min(tmax, tb))));
          };
          if (cullLasers) {
            clip(nL, m); clip(nR, m); clip(nB, m); clip(nT, m);
            clip(u.camFwd, m.sub(u.near));
            clip(u.camFwd.negate(), m.add(u.far));
          }
          If(tmin.lessThanEqual(tmax), () => {
            tileList.element(base.add(1).add(n)).assign(bi);
            n.addAssign(int(1));
          });
        });
      });
      tileList.element(base).assign(n);

      if (cullCones) {
        const cbase = int(tIdx).mul(CONE_STRIDE);
        const nc = int(0).toVar();
        // the widest the lateral band-limit gets (one column at the far plane), with 5 cm of slack for float error
        const rd = u.far.mul(colAngle).add(0.05);
        // every point of the frustum is within far * |D|max of the camera: an upper bound on t for any light
        const rayMax = sqrt(u.tanHalfFovY.mul(u.tanHalfFovY).mul(u.aspect.mul(u.aspect).add(1)).add(1));
        // the floor test happens at the slab centre, so a sample point can be one slab's extent below the floor
        const floorOff = u.camPos.y.sub(u.floorY).add(dzMax.mul(rayMax));
        Loop({ start: int(0), end: lights.countNode, type: "int", condition: "<" }, ({ i: li }) => {
          const b = li.mul(3);
          const L0 = lights.node.element(b);
          const L1 = lights.node.element(b.add(1));
          const P = L0.xyz.sub(u.camPos);   // the lens, relative to the camera (the side planes pass through it)
          const A = L1.xyz;                  // unit axis
          const tanA = L0.w;
          const r0 = rd.mul(tanA.add(1.0));  // disc radius at t = 0; R(t) = r0 + tanA t covers the band-limited cone and the sphere at the lens
          const tmin = rd.negate().toVar();
          const tmax = length(P).add(u.far.mul(rayMax)).add(rd).toVar();
          // keep the t where the disc at P + A t touches the half-space dot(nrm, x) + off >= 0:
          // dot(nrm, P) + off + R(t) * s + t dot(nrm, A) >= 0, s the disc's extent along nrm
          const clip = (nrm: AnyNode, off: AnyNode) => {
            const na = dot(nrm, A);
            const s = sqrt(max(float(1).sub(na.mul(na)), 0.0));
            const f0 = dot(nrm, P).add(off).add(r0.mul(s));
            const fa = na.add(tanA.mul(s));
            const par = abs(fa).lessThan(1e-7);
            const tb = f0.negate().div(select(par, float(1), fa));
            tmin.assign(select(par, select(f0.lessThan(0), float(1e9), tmin), select(fa.greaterThan(0), max(tmin, tb), tmin)));
            tmax.assign(select(par, tmax, select(fa.greaterThan(0), tmax, min(tmax, tb))));
          };
          clip(nL, float(0)); clip(nR, float(0)); clip(nB, float(0)); clip(nT, float(0));
          clip(u.camFwd, u.near.negate());
          clip(u.camFwd.negate(), u.far);
          clip(vec3(0, 1, 0), floorOff);
          If(tmin.lessThanEqual(tmax), () => {
            coneList.element(cbase.add(1).add(nc)).assign(li);
            nc.addAssign(int(1));
          });
        });
        coneList.element(cbase).assign(nc);
      }
    })().compute(ntx * nty, [64]);

    // --- pass 1: per-froxel light gathering ---------------------------------------------------------
    // One froxel (i, j, k): the column's ray, the slab, the cones (from `coneLoop`), the tile's lasers, the density.
    const scatterFroxel = (i: AnyNode, j: AnyNode, k: AnyNode, tileIdx: AnyNode, coneLoop: (body: (li: AnyNode) => void) => void) => {
      const ndcX = float(i).add(0.5).div(nx).mul(2).sub(1);
      const ndcY = float(j).add(0.5).div(ny).mul(2).sub(1);
      const z0 = zOfT(float(k).div(nz));
      const z1 = zOfT(float(k).add(1).div(nz));
      const dz = z1.sub(z0);
      const zMid = z0.add(z1).mul(0.5);
      const vx = ndcX.mul(u.tanHalfFovY).mul(u.aspect);
      const vy = ndcY.mul(u.tanHalfFovY);
      // The column's ray: p(z) = cam + D * z with z the view depth (|D| = rayScale, not 1).
      const D = u.camRight.mul(vx).add(u.camUp.mul(vy)).add(u.camFwd);
      const a = dot(D, D);
      const toCam = D.mul(-1).div(sqrt(a));
      const pMid = u.camPos.add(D.mul(zMid));
      const g = u.g;
      const g2 = g.mul(g);
      const hgNum = float(1).sub(g2).mul(1 / (4 * Math.PI));
      const S = vec3(0).toVar();
      const sig = u.sigma.toVar();
      // Nothing scatters below the floor or behind the LED wall's rectangle (the two big occluders, handled
      // analytically; above the wall and past its edges the haze continues, there is sky over the portal), nor
      // inside the crowd's box when the scene has one (compiled in only then).
      const behindWall = pMid.z.lessThan(u.wallZ).and(pMid.y.lessThan(u.wallTop)).and(abs(pMid.x).lessThan(u.wallHalfW));
      let open = pMid.y.greaterThan(u.floorY).and(behindWall.not());
      if (crowd) {
        const inCrowd = pMid.y.lessThan(u.crowdTop).and(abs(pMid.x).lessThan(u.crowdHalfW)).and(pMid.z.greaterThan(u.crowdZFrom)).and(pMid.z.lessThan(u.crowdZTo));
        open = open.and(inCrowd.not());
      }
      If(open, () => {
        coneLoop((li: AnyNode) => {
          const b = li.mul(3);
          const L0 = lights.node.element(b);
          const L1 = lights.node.element(b.add(1));
          const L2 = lights.node.element(b.add(2));
          const A = L1.xyz;
          // Closest approach between the ray p(z) = cam + D z and the beam axis L0 + A t (A is unit).
          const w = u.camPos.sub(L0.xyz);
          const bb = dot(D, A);
          const e = dot(A, w);
          const dd = dot(D, w);
          const det = max(a.sub(bb.mul(bb)), 1e-5);          // |D|² sin²(angle between ray and axis)
          const zs = bb.mul(e).sub(dd).div(det);              // view depth of the closest approach
          const ts = e.add(bb.mul(zs));                        // distance along the axis there
          const zc = clamp(zs, z0, z1);                        // the sample point: closest approach, held inside the slab
          const fl = zc.mul(colAngle);                         // the froxel's lateral width at that depth (lateral band-limit)
          const R = max(ts, 0.0).mul(L0.w);                    // beam radius at the closest approach
          const Reff2 = R.mul(R).add(fl.mul(fl));
          const hv = w.add(D.mul(zs)).sub(A.mul(ts));
          const h2 = dot(hv, hv);                              // squared distance between the two lines
          // Half-length (in view depth) of the ray's chord through the widened beam cylinder, and the part of it inside this slab.
          const half = sqrt(max(Reff2.sub(h2), 0.0).div(det));
          const lo = max(z0, zs.sub(half));
          const hi = min(z1, zs.add(half));
          const f = max(hi.sub(lo), 0.0).div(dz);              // fraction of the slab's depth that lies inside the beam
          If(f.greaterThan(0.0), () => {
            const p = u.camPos.add(D.mul(zc));
            const c = coneTerms(L0, L1, p, fl);
            const cosTheta = dot(c.Ldir, toCam);               // light travelling along Ldir, scattered toward the camera
            const hg = hgNum.div(pow(float(1).add(g2).sub(g.mul(2).mul(cosTheta)), 1.5));
            const atten = exp(u.sigma.negate().mul(c.d)).div(c.d2.add(0.25));
            // the band's shadows in the air (compiled in only with the lamps' maps): a lamp with a map lights as
            // much of this stretch of the ray, the part of the slab inside its cone, as it sees
            const seen = float(1.0).toVar();
            if (shadows) If(L2.w.greaterThan(0.5), () => { seen.assign(airSeen(shadows, L0, L1, L2, u.camPos, D, lo, hi)); });
            S.addAssign(L2.xyz.mul(c.cone.mul(f).mul(atten).mul(hg).mul(seen)));
          });
        });
        // the tile's laser beams: cylinders of constant radius, irradiance = power / cross-section, no 1/d²
        const tileBase = int(tileIdx).mul(TILE_STRIDE);
        const nb = tileList.element(tileBase).toVar();
        Loop({ start: int(0), end: nb, type: "int", condition: "<" }, ({ i: q }) => {
          const b = tileList.element(tileBase.add(1).add(q)).mul(3);
          const B0 = lasers.node.element(b);
          const B1 = lasers.node.element(b.add(1));
          const B2 = lasers.node.element(b.add(2));
          const A = B1.xyz;
          const w = u.camPos.sub(B0.xyz);
          const bb = dot(D, A);
          const e = dot(A, w);
          const dd = dot(D, w);
          const det = max(a.sub(bb.mul(bb)), 1e-5);
          const zs = bb.mul(e).sub(dd).div(det);
          const ts = e.add(bb.mul(zs));
          const zc = clamp(zs, z0, z1);
          const fl = zc.mul(colAngle).mul(2.0);              // two columns: a thin beam reconstructs smoothly across columns (the cones soften their edge the same way)
          const r = B0.w;
          const Reff2 = r.mul(r).add(fl.mul(fl));
          const hv = w.add(D.mul(zs)).sub(A.mul(ts));
          const h2 = dot(hv, hv);
          const half = sqrt(max(Reff2.sub(h2), 0.0).div(det));
          const lo = max(z0, zs.sub(half));
          const hi = min(z1, zs.add(half));
          const f = max(hi.sub(lo), 0.0).div(dz);
          If(f.greaterThan(0.0), () => {
            // the beam exists on [0, len]: soft ends half a metre long so a beam meeting the floor or wall does not clip a froxel in half;
            // laterally the chord profile is tapered to zero at the widened radius so the glow has no hard contour to staircase across columns
            const window = smoothstep(float(0.0), float(0.5), ts).mul(smoothstep(B1.w.sub(0.5), B1.w, ts).oneMinus()).mul(smoothstep(Reff2.mul(0.2), Reff2, h2).oneMinus());
            const cosTheta = dot(A, toCam);                    // light travelling along the beam, scattered toward the camera
            const hg = hgNum.div(pow(float(1).add(g2).sub(g.mul(2).mul(cosTheta)), 1.5));
            const atten = exp(u.sigma.negate().mul(max(ts, 0.0)));
            S.addAssign(B2.xyz.mul(f.mul(window).mul(atten).mul(hg).div(Reff2.mul(Math.PI))));
          });
        });
        // structured haze: a drifting two-octave Perlin field on the density (mean-preserving, floored at zero)
        If(u.noiseAmount.greaterThan(0.0), () => {
          const qn = pMid.sub(u.wind.mul(u.time)).div(u.noiseScale);
          const n1 = mx_noise_float(qn);
          const n2 = mx_noise_float(qn.mul(2.0).add(vec3(17.1, 9.7, 3.3)));
          // Perlin peaks near +-0.5, so amount 1 maps to roughly +-1 (clumps reaching twice the mean, voids reaching clear air)
          const nn = n1.add(n2.mul(0.5));
          const hard = u.sigma.mul(max(float(1).add(nn.mul(u.noiseAmount.mul(HARD_GAIN))), 0.0));
          // the soft structure (render-quality pass, 2026-11-09): the linear map above clamps to clear air wherever the field
          // dips (from noise -0.36 at amount 0.7), and a laser crossing such a void loses its glow on a sharp line, the steps
          // the owner saw on Children's breakdown. A lognormal map keeps the clumps (x2.1 at +0.4, amount 0.7) and leaves the
          // voids at about half the haze, smooth everywhere; exp(-k² var / 2) keeps the mean (var(nn) is about 0.048).
          const k = u.noiseAmount.mul(SOFT_GAIN);
          const soft = u.sigma.mul(exp(nn.mul(k).sub(k.mul(k).mul(SOFT_NOISE_VAR / 2))));
          sig.assign(select(u.softStructure.greaterThan(0.5), soft, hard));
        });
      });
      textureStore(this.scatterTex, uvec3(i, j, k), vec4(S.mul(sig.mul(u.albedo)), sig));
    };

    if (cullCones) {
      // one workgroup = one tile at one depth slice: lanes 0..63 are the tile's 8x8 columns, so the whole
      // workgroup walks the same cone and laser lists (uniform loop bounds, broadcast reads)
      this.scatterCompute = Fn(() => {
        const idx = instanceIndex;
        const lane = idx.mod(uint(WG));
        const wg = idx.div(uint(WG));
        const tileIdx = wg.mod(uint(ntx * nty));
        const k = wg.div(uint(ntx * nty));
        const tx = tileIdx.mod(uint(ntx));
        const ty = tileIdx.div(uint(ntx));
        const i = tx.mul(uint(TILE)).add(lane.mod(uint(TILE)));
        const j = ty.mul(uint(TILE)).add(lane.div(uint(TILE)));
        If(i.lessThan(uint(nx)).and(j.lessThan(uint(ny))), () => {   // the last tile row/column may hang past the grid
          scatterFroxel(i, j, k, tileIdx, (body) => {
            const cbase = int(tileIdx).mul(CONE_STRIDE);
            const nc = coneList.element(cbase).toVar();
            Loop({ start: int(0), end: nc, type: "int", condition: "<" }, ({ i: q }) => {
              body(coneList.element(cbase.add(1).add(q)));
            });
          });
        });
      })().compute(ntx * nty * nz * WG, [WG]);
    } else {
      // the signed-off kernel: linear froxel order, every cone at every froxel
      this.scatterCompute = Fn(() => {
        const idx = instanceIndex;
        const i = idx.mod(uint(nx));
        const j = idx.div(uint(nx)).mod(uint(ny));
        const k = idx.div(uint(nx * ny));
        const tileIdx = j.div(uint(TILE)).mul(uint(ntx)).add(i.div(uint(TILE)));
        scatterFroxel(i, j, k, tileIdx, (body) => {
          Loop({ start: int(0), end: lights.countNode, type: "int", condition: "<" }, ({ i: li }) => { body(li); });
        });
      })().compute(nx * ny * nz, [64]);
    }

    // --- pass 2: front-to-back integration per column ---------------------------------------------
    this.integrateCompute = Fn(() => {
      const idx = instanceIndex;
      const i = idx.mod(uint(nx));
      const j = idx.div(uint(nx));
      const ndcX = float(i).add(0.5).div(nx).mul(2).sub(1);
      const ndcY = float(j).add(0.5).div(ny).mul(2).sub(1);
      const vx = ndcX.mul(u.tanHalfFovY).mul(u.aspect);
      const vy = ndcY.mul(u.tanHalfFovY);
      const rayScale = sqrt(vx.mul(vx).add(vy.mul(vy)).add(1));   // slice thickness along this ray
      const T = float(1).toVar();
      const acc = vec3(0).toVar();
      Loop({ start: int(0), end: int(nz), type: "int", condition: "<" }, ({ i: k }) => {
        const z0 = zOfT(float(k).div(nz));
        const z1 = zOfT(float(k).add(1).div(nz));
        const ds = z1.sub(z0).mul(rayScale);
        const s = texture3D(this.scatterTex).load(ivec3(int(i), int(j), k));
        const sigma = max(s.a, 1e-4);
        const Tslice = exp(sigma.negate().mul(ds));
        const Sint = s.rgb.mul(float(1).sub(Tslice)).div(sigma);
        acc.addAssign(Sint.mul(T));
        T.mulAssign(Tslice);
        textureStore(this.integTex, uvec3(i, j, uint(k)), vec4(acc, T));
      });
    })().compute(nx * ny, [64]);
  }

  /** scene * transmittance + in-scatter, sampled at the pixel's screen uv and linear depth. */
  composite(sceneColor: AnyNode, viewZ: AnyNode): AnyNode {
    const u = this.u;
    const nz = this.dims.nz;
    return Fn(() => {
      const z = viewZ.negate().clamp(u.near, u.far);
      const t = pow(z.sub(u.near).div(u.far.sub(u.near)), 1 / SLICE_POWER);
      const w = t.sub(0.5 / nz).add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).mul(u.dither.div(nz)));     // texel k holds the integral up to the END of slice k (dither: +- half a slice)
      // the quad's uv().y runs top-down (WebGPU render targets keep the image's top at row 0), the froxel j runs bottom-up
      // the lateral dither (`ditherXY`): the lookup moved by up to half a column across and up, so the columns' staircase
      // along a hard beam edge breaks into fine grain (two more gradient-noise samples, decorrelated from the depth's)
      const jx = interleavedGradientNoise(screenCoordinate.xy.add(vec2(23.1, 71.7))).sub(0.5).mul(u.ditherXY.div(this.dims.nx));
      const jy = interleavedGradientNoise(screenCoordinate.xy.add(vec2(61.3, 9.4))).sub(0.5).mul(u.ditherXY.div(this.dims.ny));
      const cx = uv().x.add(jx), cy = uv().y.oneMinus().add(jy);
      const f = vec4(0).toVar();
      If(u.smooth.greaterThan(0.5), () => {
        // the smooth lookup (render.ts smoothLooks): the pixel's place in columns and rows from the texels' middles, each
        // way's two looks and their shares, and the four looks' sum (each look mixes its own two neighbours each way and
        // its two slices)
        const { nx, ny } = this.dims;
        const sx = cx.mul(nx).sub(0.5), sy = cy.mul(ny).sub(0.5);
        const ix = floor(sx), iy = floor(sy);
        const looks = (t: AnyNode) => {
          const t2 = t.mul(t), t3 = t2.mul(t);
          const w0 = float(1).sub(t.mul(3)).add(t2.mul(3)).sub(t3).div(6), w1 = float(4).sub(t2.mul(6)).add(t3.mul(3)).div(6), w3 = t3.div(6);
          const g0 = w0.add(w1), g1 = float(1).sub(g0);
          return { h0: w1.div(g0).sub(1), h1: w3.div(g1).add(1), g0, g1 };
        };
        const X = looks(sx.sub(ix)), Y = looks(sy.sub(iy));
        const x0 = ix.add(X.h0).add(0.5).div(nx), x1 = ix.add(X.h1).add(0.5).div(nx), y0 = iy.add(Y.h0).add(0.5).div(ny), y1 = iy.add(Y.h1).add(0.5).div(ny);
        const look = (x: AnyNode, y: AnyNode) => texture3D(this.integTex, vec3(x, y, w));
        f.assign(look(x0, y0).mul(Y.g0).add(look(x0, y1).mul(Y.g1)).mul(X.g0).add(look(x1, y0).mul(Y.g0).add(look(x1, y1).mul(Y.g1)).mul(X.g1)));
      }).Else(() => {
        f.assign(texture3D(this.integTex, vec3(cx, cy, w)));
      });
      return sceneColor.rgb.mul(f.a).add(f.rgb);
    })();
  }

  /** Transmittance alone (for compositing emitters that live in front of the opaque depth). */
  transmittance(viewZ: AnyNode): AnyNode {
    const u = this.u;
    const nz = this.dims.nz;
    return Fn(() => {
      const z = viewZ.negate().clamp(u.near, u.far);
      const t = pow(z.sub(u.near).div(u.far.sub(u.near)), 1 / SLICE_POWER);
      return texture3D(this.integTex, vec3(uv().x, uv().y.oneMinus(), t.sub(0.5 / nz))).a;
    })();
  }

  setCamera(camera: PerspectiveCamera): void {
    const m = camera.matrixWorld.elements;
    this.u.camPos.value.setFromMatrixPosition(camera.matrixWorld);
    this.u.camRight.value.set(m[0], m[1], m[2]).normalize();
    this.u.camUp.value.set(m[4], m[5], m[6]).normalize();
    this.u.camFwd.value.set(-m[8], -m[9], -m[10]).normalize();
    this.u.tanHalfFovY.value = Math.tan((camera.fov * 0.5 * Math.PI) / 180);
    this.u.aspect.value = camera.aspect;
  }

  /** the three compute passes, in the order they run (for a renderer to make their pipelines ahead of the first frame) */
  get computes(): AnyNode[] { return [this.cullCompute, this.scatterCompute, this.integrateCompute]; }

  compute(renderer: WebGPURenderer): void {
    renderer.compute(this.cullCompute);
    renderer.compute(this.scatterCompute);
    renderer.compute(this.integrateCompute);
  }

  get froxelCount(): number { return this.dims.nx * this.dims.ny * this.dims.nz; }

  dispose(): void {
    this.scatterTex.dispose();
    this.integTex.dispose();
    this.tileList.value.dispose();
    this.coneList.value.dispose();
  }
}
