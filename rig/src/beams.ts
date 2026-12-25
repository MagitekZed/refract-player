// Mesh beams: the fallback for spots (additive soft-cone meshes with scrolling noise, what most stage
// visualizers do) and the laser fans' sharp cores (thin camera-facing quads, used in every mode: a froxel
// grid is far too coarse to carry a 5 cm laser line; the glow the beam puts into the haze around the core
// comes from the froxel pass, which reads the same beams through the LaserBuffer). Both read the same pair
// state as the froxel pass, so mirrored pairs stay exact whichever path draws them.
import {
  AdditiveBlending, BufferGeometry, DoubleSide, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh,
  PlaneGeometry, Vector3, Matrix4, Quaternion, DepthTexture, type Texture,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Fn, attribute, uniform, float, vec3, uv, abs, dot, normalize, exp, pow, max, min, mix, positionWorld, cameraPosition, positionLocal, normalView, sin, smoothstep,
  texture, screenUV, positionView, perspectiveDepthToViewZ, cameraNear, cameraFar, varyingProperty, select,
} from "three/tsl";
import { FOG_HEADS, LASER_HEADS, BEAM, LASER_MAX_BEAMS, beamDir, beamLength, beamEnd, emitterPos, type BeamEnd } from "./rig";
import { fanBeamDir } from "./patterns";
import type { LaserBuffer, HitBuffer } from "./lights";
import { LINE_AA_PX } from "./render";
import type { LaserPatternState } from "./cues";
// Both materials attenuate their own light on the way to the camera (exp(-sigma * distance)), because they are
// drawn in a pass of their own AFTER the fog composite: the composite only knows the opaque depth behind
// them, which would dim a laser in front of the void by the void's full extinction.
const camExtinction = (sigma: ReturnType<typeof uniform>) => exp(sigma.negate().mul(positionWorld.sub(cameraPosition).length()));

/** The scene's opaque surfaces hiding the fx pass (docs/SHOW-LANGUAGE.md decision 12). The laser cores, sheets and landing
 *  dots are drawn in a pass of their own after the haze composite, which until 2026-11-09 had no depth of the scene at
 *  all, so a beam behind the crowd's front rows (a deck fan into the pit, seen from the house) was drawn over the crowd
 *  and seemed to end in the middle of it. Each fx fragment now reads the scene pass's depth at its pixel and fades out
 *  where an opaque surface lies more than `bias` metres in front of it (a 6 cm ramp, so the edge does not alias). The
 *  glow in the haze was always occluded (the composite integrates the haze up to the opaque depth). Compiled in only
 *  for a scene with a crowd, so the default scene's fx shaders are the signed-off ones; `on` 0 switches it off. */
export class FxOcclusion {
  /** the scene pass's depth, sampled at the fragment's pixel (set `depth.value` to the pass's depth texture) */
  readonly depth = texture(new DepthTexture(1, 1), screenUV);
  readonly on = uniform(1);
  setDepth(t: Texture): void { this.depth.value = t; }
  /** the current fx fragment's visibility, 0..1 */
  visible(bias: number) {
    return Fn(() => {
      const sceneZ = perspectiveDepthToViewZ(this.depth.x, cameraNear, cameraFar);
      const ahead = positionView.z.sub(sceneZ);          // > 0 where the fragment is nearer the camera than the surface
      return mix(float(1), smoothstep(-bias - 0.03, -bias + 0.03, ahead), this.on);
    })();
  }
}

/** A unit cone along +Z (apex at the origin, radius 1 at z = 1), open, with a few rings for interpolation. */
function coneGeometry(segments = 32, rings = 6): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const z = r / rings;
    for (let s = 0; s <= segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      pos.push(z * c, z * sn, z);
      nrm.push(c * Math.SQRT1_2, sn * Math.SQRT1_2, -Math.SQRT1_2);
      uvs.push(s / segments, z);
    }
  }
  const w = segments + 1;
  for (let r = 0; r < rings; r++) for (let s = 0; s < segments; s++) {
    const a = r * w + s, b = a + 1, c = a + w, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new Float32BufferAttribute(nrm, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

export class ConeBeams {
  readonly mesh: InstancedMesh;
  readonly u = { sigma: uniform(0.05), albedo: uniform(0.9), g: uniform(0.3), time: uniform(0), gain: uniform(1) };
  private colour: InstancedBufferAttribute;
  private params: InstancedBufferAttribute;
  private axis: InstancedBufferAttribute;
  private m = new Matrix4(); private q = new Quaternion(); private dir = new Vector3(); private o = new Vector3(); private zAxis = new Vector3(0, 0, 1);

  constructor() {
    const n = FOG_HEADS.length;
    const geo = coneGeometry();
    this.colour = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.params = new InstancedBufferAttribute(new Float32Array(n * 4), 4);   // [length, tanHalf, seed, 0]
    this.axis = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    geo.setAttribute("beamColor", this.colour);
    geo.setAttribute("beamParams", this.params);
    geo.setAttribute("beamAxis", this.axis);
    const mat = new MeshBasicNodeMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const u = this.u;
    mat.colorNode = Fn(() => {
      const col = attribute("beamColor", "vec3");
      const prm = attribute("beamParams", "vec4");
      const axis = attribute("beamAxis", "vec3");
      const z = uv().y;
      const d = z.mul(prm.x);                                       // metres from the lens
      // path length through the cone peaks where the surface faces the camera and thins at the silhouette
      const body = pow(abs(normalView.z), 1.5);
      const toCam = normalize(cameraPosition.sub(positionWorld));
      const cosTheta = dot(axis, toCam);
      const g2 = u.g.mul(u.g);
      const hg = float(1).sub(g2).mul(1 / (4 * Math.PI)).div(pow(float(1).add(g2).sub(u.g.mul(2).mul(cosTheta)), 1.5));
      // the integral of radiance/d^2 across the beam's diameter is ~2 tan(half) / d; fog extinction on the way
      const axial = prm.y.mul(2).div(d.add(0.6)).mul(exp(u.sigma.negate().mul(d)));
      const angle = uv().x.mul(Math.PI * 2);
      const n1 = sin(d.mul(2.3).sub(u.time.mul(3.1)).add(prm.z));
      const n2 = sin(angle.mul(3).add(d.mul(0.9)).add(u.time.mul(1.7)));
      const n3 = sin(d.mul(5.7).add(angle.mul(2)).sub(u.time.mul(4.3)).add(prm.z.mul(2)));
      const noise = float(0.72).add(n1.mul(0.12)).add(n2.mul(0.08)).add(n3.mul(0.08));
      const softEnd = float(1).sub(pow(z, 6));                      // fade before the cap so the cut is not a hard edge
      return col.mul(u.sigma.mul(u.albedo)).mul(hg).mul(axial).mul(body).mul(noise).mul(softEnd).mul(u.gain).mul(0.5).mul(camExtinction(u.sigma));
    })();
    this.mesh = new InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
  }

  /** Per-head update; `radiance` is the same colour x power/steradian the light buffer carries. */
  set(i: number, pan: number, tilt: number, zoom: number, intensity: number, colour: [number, number, number], radianceScale: number): void {
    const head = FOG_HEADS[i];
    const cls = BEAM[head.pair.cls];
    const half = (Math.max(cls.minAngle, Math.min(cls.maxAngle, zoom)) * 0.5 * Math.PI) / 180;
    const dir = beamDir(head.frame, pan, tilt, this.dir);
    emitterPos(head, dir, this.o);   // the cone leaves the lens
    const len = beamLength(this.o, dir, 70);
    const r = len * Math.tan(half);
    this.q.setFromUnitVectors(this.zAxis, dir);
    this.m.compose(this.o, this.q, new Vector3(r, r, len));
    this.mesh.setMatrixAt(i, this.m);
    const k = radianceScale * intensity;
    this.colour.setXYZ(i, colour[0] * k, colour[1] * k, colour[2] * k);
    this.params.setXYZW(i, len, Math.tan(half), i * 1.37, 0);
    this.axis.setXYZ(i, dir.x, dir.y, dir.z);
  }
  commit(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.colour.needsUpdate = true; this.params.needsUpdate = true; this.axis.needsUpdate = true;
  }
}

export type RGB = [number, number, number];

// the thin-line AA's least core quad width (render.ts LINE_AA_PX)

/** The laser fans: a fan of `beams` beams spread in pan around the head's aim, each a thin camera-facing quad
 *  for the sharp core, and the same beams pushed into the LaserBuffer for the froxel haze. Per-beam colour
 *  comes from a palette cycled along the fan (a cue parameter) or the pair's colour channel. */
export class LaserFans {
  readonly mesh: InstancedMesh;
  /** the sheet lasers: a beam with a `blade` is drawn as a flat wedge of light in the fan's plane instead of a line */
  readonly sheets: InstancedMesh;
  /** `aa` 1 = thin-line anti-aliasing on the cores (render-quality options): each core quad at least LINE_AA_PX pixels
   *  wide where it is (`pxAngle` = 2 tan(fov / 2) / height, set per frame), its brightness scaled by the width it had over
   *  the width it gets, so a far beam is a steady line of the same energy instead of a sub-pixel quad that crawls; 0 = the
   *  signed-off quads */
  readonly u = { sigma: uniform(0.05), gain: uniform(1), aa: uniform(0), pxAngle: uniform(2 * Math.tan((24 * Math.PI) / 180) / 1440) };
  private origin: InstancedBufferAttribute; private dirA: InstancedBufferAttribute; private colour: InstancedBufferAttribute; private params: InstancedBufferAttribute;
  private sOrigin: InstancedBufferAttribute; private sDir: InstancedBufferAttribute; private sLat: InstancedBufferAttribute; private sColour: InstancedBufferAttribute; private sParams: InstancedBufferAttribute;
  private dir = new Vector3(); private o = new Vector3(); private axis = new Vector3(); private tmp = new Vector3();
  private lat = new Vector3(); private dA = new Vector3(); private dB = new Vector3(); private edge = new Vector3();
  private end: BeamEnd = { len: 0, surface: "none", normal: new Vector3() }; private hitP = new Vector3();
  /** beams lit this frame (for the overlay) */
  litBeams = 0;

  /** `hits` (a scene with a crowd): every lit beam that ends on the crowd's drawn surface is recorded there, for its landing */
  constructor(private buffer: LaserBuffer, private hits: HitBuffer | null = null, occlusion: FxOcclusion | null = null) {
    // hidden behind the scene's opaque surfaces (a scene with a crowd; the default scene's shaders are unchanged)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const occluded = (c: any) => (occlusion ? c.mul(occlusion.visible(0.05)) : c);
    const n = LASER_HEADS.length * LASER_MAX_BEAMS;
    const geo = new PlaneGeometry(1, 1).translate(0, 0.5, 0);   // x lateral (-0.5..0.5), y along the beam (0..1)
    this.origin = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.dirA = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.colour = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.params = new InstancedBufferAttribute(new Float32Array(n * 4), 4);   // [length, quad width, 0, 0]
    geo.setAttribute("laserOrigin", this.origin);
    geo.setAttribute("laserDir", this.dirA);
    geo.setAttribute("laserColor", this.colour);
    geo.setAttribute("laserParams", this.params);
    const mat = new MeshBasicNodeMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    const u = this.u;
    const aaGain = varyingProperty("float", "vLaserAAGain");
    mat.positionNode = Fn(() => {
      const o = attribute("laserOrigin", "vec3");
      const d = attribute("laserDir", "vec3");
      const prm = attribute("laserParams", "vec4");
      const lateral = normalize(d.cross(cameraPosition.sub(o)));
      const along = o.add(d.mul(positionLocal.y.mul(prm.x)));
      const wAA = max(prm.y, along.sub(cameraPosition).length().mul(u.pxAngle).mul(LINE_AA_PX));
      const aaOn = u.aa.greaterThan(0.5);
      aaGain.assign(select(aaOn, prm.y.div(max(wAA, 1e-6)), float(1)));
      return along.add(lateral.mul(positionLocal.x.mul(select(aaOn, wAA, prm.y))));
    })();
    mat.colorNode = Fn(() => {
      const col = attribute("laserColor", "vec3");
      const prm = attribute("laserParams", "vec4");
      const x = uv().x.sub(0.5).mul(2);
      const r2 = x.mul(x);
      const core = exp(r2.mul(-7)).add(exp(r2.mul(-2.0)).mul(0.3));
      const dist = uv().y.mul(prm.x);
      const along = exp(u.sigma.negate().mul(dist)).div(dist.mul(0.02).add(1));
      // a laser line in haze scales with the scattering coefficient; normalised so the show's default haze reads as 1
      return occluded(col.mul(core).mul(along).mul(u.sigma.div(0.035).clamp(0.25, 2.5)).mul(u.gain).mul(camExtinction(u.sigma)).mul(select(u.aa.greaterThan(0.5), aaGain, float(1))));
    })();
    this.mesh = new InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;

    // The sheets. A blade is a flat wedge from the lens: `lat` is the fan's own lateral direction at that beam (in
    // its plane, at right angles to the beam), and the wedge opens to tan(blade / 2) either side of the beam. It is a
    // pair of laser lines at its edges with a sheet of lit haze between them, brightest against the edges and fading
    // to the middle, brighter seen edge-on (the path through it grows as 1 / |n . v|) and thinner as it widens; it
    // carries its own extinction like the cores. Its glow in the haze comes from its two edges pushed into the LaserBuffer.
    const sgeo = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.sOrigin = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.sDir = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.sLat = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.sColour = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.sParams = new InstancedBufferAttribute(new Float32Array(n * 4), 4);   // [length, tan(blade / 2), 0, 0]
    sgeo.setAttribute("sheetOrigin", this.sOrigin);
    sgeo.setAttribute("sheetDir", this.sDir);
    sgeo.setAttribute("sheetLat", this.sLat);
    sgeo.setAttribute("sheetColor", this.sColour);
    sgeo.setAttribute("sheetParams", this.sParams);
    const smat = new MeshBasicNodeMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    smat.positionNode = Fn(() => {
      const o = attribute("sheetOrigin", "vec3");
      const d = attribute("sheetDir", "vec3");
      const lat = attribute("sheetLat", "vec3");
      const prm = attribute("sheetParams", "vec4");
      const s = positionLocal.y.mul(prm.x);
      // the quad runs 8 cm past each edge so the edge lines are whole
      return o.add(d.mul(s)).add(lat.mul(positionLocal.x.mul(s.mul(prm.y).add(0.08).mul(2))));
    })();
    smat.colorNode = Fn(() => {
      const col = attribute("sheetColor", "vec3");
      const o = attribute("sheetOrigin", "vec3");
      const d = attribute("sheetDir", "vec3");
      const lat = attribute("sheetLat", "vec3");
      const prm = attribute("sheetParams", "vec4");
      // two laser edges with a fill between (the owner, 2026-11-08): each edge a laser line a few centimetres wide
      // with a little glow, as bright as a fan's own lines whatever the view; the fill between them lit haze,
      // brightest against the edges and fading to the middle, brighter seen edge-on, thinner as the blade widens
      // where the fragment sits in the blade's plane, measured in the world: along the beam and out from its centre
      // line. (The texture coordinates cannot be used: across a trapezoid this narrow at its root they interpolate
      // differently in its two triangles, which put the edge lines side by side along the seam; the owner, 2026-11-08.)
      const rel = positionWorld.sub(o);
      const dist = max(dot(rel, d), float(0));
      const edgeAt = dist.mul(prm.y);                                   // metres from the middle to an edge here
      const lateral = abs(dot(rel, lat));
      const dEdge = abs(lateral.sub(edgeAt));
      const line = exp(dEdge.div(0.035).pow(2).negate()).add(exp(dEdge.div(0.14).pow(2).negate()).mul(0.3));
      const inside = smoothstep(edgeAt.add(0.01), edgeAt.sub(0.01), lateral);
      const toEdge = lateral.div(max(edgeAt, float(0.001))).clamp(0, 1);
      const nrm = normalize(d.cross(lat));
      const view = normalize(cameraPosition.sub(positionWorld));
      const slab = min(float(1).div(max(abs(dot(nrm, view)), float(0.15))), float(6)).mul(0.6);
      const spread = float(1).div(dist.mul(prm.y).mul(1.5).add(1));
      const fill = float(0.12).add(pow(toEdge, float(1.6)).mul(0.88)).mul(inside).mul(slab).mul(spread).mul(0.6);
      const along = exp(u.sigma.negate().mul(dist)).div(dist.mul(0.02).add(1));
      return occluded(col.mul(line.add(fill)).mul(along).mul(u.sigma.div(0.035).clamp(0.25, 2.5)).mul(u.gain).mul(camExtinction(u.sigma)));
    })();
    this.sheets = new InstancedMesh(sgeo, smat, n);
    this.sheets.frustumCulled = false;
  }

  /** Call once per frame before the heads are written. */
  begin(): void { this.buffer.begin(); this.hits?.begin(); this.litBeams = 0; }

  /** The beam's end from the lens along `dir`, recording its landing when it ends on the crowd (the club's people too),
   *  the band (a player, a piece of the set) or the club's balcony and stairs (a dot alone), and carries light. */
  private landed(dir: Vector3, colour: RGB, intensity: number): number {
    const e = beamEnd(this.o, dir, 90, this.end);
    if ((e.surface === "crowd" || e.surface === "band") && this.hits && intensity > 0.002) this.hits.push(this.hitP.copy(this.o).addScaledVector(dir, e.len), dir, e.normal, colour, intensity);
    // (on the balcony a dot alone: the crowd's light round a landing is the floor's and its people's)
    else if (e.surface === "hall" && this.hits && intensity > 0.002) this.hits.mark(this.hitP.copy(this.o).addScaledVector(dir, e.len), dir, e.normal, colour, intensity);
    return e.len;
  }

  /** spread is the fan's total width in degrees; `beams` beams spread in pan around the head's aim; `width` is
   *  the beam radius in metres; `palette` (if any) colours beam b with palette[(b + shift) mod n], else `colour`.
   *  The formation (`pattern`, cues.ts LaserPatternState): a flat fan is the signed-off geometry (beam b at pan +
   *  offset_b); a `ring` puts beam b at `ring` degrees off the aim axis at azimuth 2 pi b / n (a cone in the haze,
   *  a ring seen from inside; the spread is not used); `roll` turns the whole formation about the aim axis; the
   *  ripple adds a per-beam tilt of amplitude x sin(2 pi along x b/(n-1) + phase), a wave rolling along the fan
   *  (the liquid sky); `mask[b]` scales beam b's intensity. With no formation set the old path runs unchanged. */
  set(headIndex: number, pan: number, tilt: number, spread: number, intensity: number, colour: RGB, beams: number, width: number, palette: RGB[] | null, pattern: LaserPatternState | null = null, member = 0): void {
    const head = LASER_HEADS[headIndex];
    const n = Math.max(1, Math.min(LASER_MAX_BEAMS, Math.round(beams)));
    const r = Math.max(0.01, width);
    // every beam of the fan leaves the lens: the projector's aim (pan, tilt) puts it there
    emitterPos(head, beamDir(head.frame, pan, tilt, this.dir), this.o);
    const shift = pattern ? pattern.paletteShift : 0;
    // a keys mask gives the right member of a pair its own beams (member 1); otherwise both wear the pair's mask
    const mask = pattern ? (member === 1 && pattern.split ? pattern.maskRight : pattern.mask) : null;
    const blade = pattern ? pattern.blade : 0;
    const tanHalf = Math.tan(((blade * Math.PI) / 180) / 2);
    for (let b = 0; b < LASER_MAX_BEAMS; b++) {
      const i = headIndex * LASER_MAX_BEAMS + b;
      if (b >= n) { this.params.setXYZW(i, 0, 0, 0, 0); this.colour.setXYZ(i, 0, 0, 0); this.sParams.setXYZW(i, 0, 0, 0, 0); this.sColour.setXYZ(i, 0, 0, 0); continue; }
      const dir = fanBeamDir(head.frame, pan, tilt, spread, n, b, pattern, this.dir, this.axis, this.tmp);
      const c = palette && palette.length ? palette[(((b + shift) % palette.length) + palette.length) % palette.length] : colour;
      const ib = mask ? intensity * mask[b] : intensity;
      // a sheet lands along its two edges (below); a line where its one beam ends
      const len = blade > 0.05 ? beamLength(this.o, dir, 90) : this.landed(dir, c, ib);
      if (blade > 0.05) {
        // a sheet: the fan's lateral direction at this beam (from the beam's neighbours along the fan, or the pan's
        // direction for a single beam), made square to the beam
        fanBeamDir(head.frame, pan, tilt, spread, n, b + 0.02, pattern, this.dA, this.axis, this.tmp);
        fanBeamDir(head.frame, pan, tilt, spread, n, b - 0.02, pattern, this.dB, this.axis, this.tmp);
        this.lat.subVectors(this.dA, this.dB);
        if (this.lat.lengthSq() < 1e-12) { beamDir(head.frame, pan + 1, tilt, this.dA); beamDir(head.frame, pan - 1, tilt, this.dB); this.lat.subVectors(this.dA, this.dB); }
        this.lat.addScaledVector(dir, -this.lat.dot(dir)).normalize();
        this.params.setXYZW(i, 0, 0, 0, 0); this.colour.setXYZ(i, 0, 0, 0);
        this.sOrigin.setXYZ(i, this.o.x, this.o.y, this.o.z);
        this.sDir.setXYZ(i, dir.x, dir.y, dir.z);
        this.sLat.setXYZ(i, this.lat.x, this.lat.y, this.lat.z);
        this.sColour.setXYZ(i, c[0] * ib * 2, c[1] * ib * 2, c[2] * ib * 2);
        this.sParams.setXYZW(i, len, tanHalf, 0, 0);
        if (ib > 0.002) {
          // its glow in the haze: the two edges, each at a little over half the power
          for (const side of [-1, 1]) {
            this.edge.copy(dir).addScaledVector(this.lat, side * tanHalf).normalize();
            this.buffer.push(this.o, this.edge, this.landed(this.edge, c, ib * 0.6), r, c, ib * 0.6);
          }
          this.litBeams++;
        }
        continue;
      }
      this.sParams.setXYZW(i, 0, 0, 0, 0); this.sColour.setXYZ(i, 0, 0, 0);
      this.origin.setXYZ(i, this.o.x, this.o.y, this.o.z);
      this.dirA.setXYZ(i, dir.x, dir.y, dir.z);
      this.colour.setXYZ(i, c[0] * ib * 2, c[1] * ib * 2, c[2] * ib * 2);
      this.params.setXYZW(i, len, Math.max(0.13, r * 2), 0, 0);
      if (ib > 0.002) { this.buffer.push(this.o, dir, len, r, c, ib); this.litBeams++; }
    }
  }
  commit(): void {
    this.origin.needsUpdate = true; this.dirA.needsUpdate = true; this.colour.needsUpdate = true; this.params.needsUpdate = true;
    this.sOrigin.needsUpdate = true; this.sDir.needsUpdate = true; this.sLat.needsUpdate = true; this.sColour.needsUpdate = true; this.sParams.needsUpdate = true;
    this.buffer.end();
    this.hits?.end();
  }
}

/** The landings' dots (docs/SHOW-LANGUAGE.md decision 12): where a laser beam ends on the crowd, a small hot spot in
 *  the beam's colour with a soft halo, the bright point a laser makes on whoever it hits. A camera-facing quad per
 *  landing (HitBuffer, copied into instance attributes each frame), additive in the fx pass with its own extinction
 *  like the cores. The core keeps at least about two pixels across at any distance, so a fan landing at the back of
 *  the house still reads as a row of points; a landing on a face turned from the camera (the front row's chests seen
 *  from behind) shows dimmer; `sparkle` flickers each one a little, a beam catching people who move. The lumps lit
 *  around a landing are the crowd material's (scene.ts). */
export class CrowdHits {
  readonly mesh: InstancedMesh;
  /** `dot` scales the whole dot (0 = none), `sparkle` the flicker (0 = steady) */
  readonly u = { sigma: uniform(0.05), dot: uniform(1), sparkle: uniform(0.3), time: uniform(0) };
  private pos: InstancedBufferAttribute; private colour: InstancedBufferAttribute; private nrm: InstancedBufferAttribute;
  constructor(private hits: HitBuffer, occlusion: FxOcclusion | null = null) {
    const n = hits.capacity * 2;   // the landings that light the crowd, then the dots alone (HitBuffer marks)
    const geo = new PlaneGeometry(2, 2);   // -1..1 across, scaled to the halo's radius in the shader
    this.pos = new InstancedBufferAttribute(new Float32Array(n * 4), 4);       // [point.xyz, seed]
    this.colour = new InstancedBufferAttribute(new Float32Array(n * 3), 3);    // the beam's colour x intensity
    geo.setAttribute("hitPos", this.pos);
    geo.setAttribute("hitColor", this.colour);
    this.nrm = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    geo.setAttribute("hitNormal", this.nrm);
    const mat = new MeshBasicNodeMaterial({ transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false, side: DoubleSide });
    const u = this.u;
    const HALO = 0.32;   // metres
    mat.positionNode = Fn(() => {
      const p = attribute("hitPos", "vec4").xyz;
      const toCam = normalize(cameraPosition.sub(p));
      const right = normalize(toCam.cross(vec3(0, 1, 0)));
      const up = right.cross(toCam);
      // the quad grows with distance only as far as it needs to keep the core about two pixels across
      const r = max(float(HALO), cameraPosition.sub(p).length().mul(0.012));
      return p.add(toCam.mul(0.15)).add(right.mul(positionLocal.x.mul(r))).add(up.mul(positionLocal.y.mul(r)));
    })();
    mat.colorNode = Fn(() => {
      const hp = attribute("hitPos", "vec4");
      const col = attribute("hitColor", "vec3");
      const nrm = attribute("hitNormal", "vec3");
      const p = hp.xyz;
      const dist = cameraPosition.sub(p).length();
      const r = max(float(HALO), dist.mul(0.012));
      const q = uv().sub(0.5).mul(2).length().mul(r);                      // metres from the landing, in the quad's plane
      const rc = max(float(0.045), dist.mul(0.0011));                       // the hot spot's radius: 4.5 cm, or ~2 px far away
      const core = exp(q.div(rc).pow(2).negate());
      const halo = exp(q.div(r.mul(0.42)).pow(2).negate()).mul(0.22).add(exp(q.div(r.mul(0.15)).pow(2).negate()).mul(0.5));
      const facing = max(dot(nrm, normalize(cameraPosition.sub(p))), float(0)).mul(0.7).add(0.3);
      const flicker = float(1).sub(u.sparkle.mul(sin(u.time.mul(23.0).add(hp.w)).mul(0.5).add(0.5)).mul(sin(u.time.mul(7.3).add(hp.w.mul(1.7))).mul(0.5).add(0.5)));
      const c = col.mul(core.mul(5.0).add(halo)).mul(facing).mul(flicker).mul(u.dot).mul(camExtinction(u.sigma));
      // the dot sits 15 cm toward the camera from the landing: a lump in front still hides it, the head it lands on does not
      return occlusion ? c.mul(occlusion.visible(0.1)) : c;
    })();
    this.mesh = new InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  /** Copy this frame's landings in (after LaserFans.commit): those that light the crowd, then the dots alone. */
  update(): void {
    const h = this.hits, n = h.count + h.marked;
    for (let i = 0; i < n; i++) {
      const src = i < h.count ? h.data : h.marks, k = (i < h.count ? i : i - h.count) * 3;
      const a = src[k], b = src[k + 1], c = src[k + 2];
      // the seed: the landing's position on the floor plane, so a beam held still keeps its own flicker phase
      this.pos.setXYZW(i, a.x, a.y, a.z, (a.x * 12.9898 + a.z * 78.233) % 6.2832);
      this.colour.setXYZ(i, c.x, c.y, c.z);
      this.nrm.setXYZ(i, a.w, b.w, c.w);
    }
    this.mesh.count = n;
    this.pos.needsUpdate = true; this.colour.needsUpdate = true; this.nrm.needsUpdate = true;
  }
}
