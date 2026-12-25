// The night drive's car (a spike, 2026-12-16; modelled in Blender since 2026-12-17: rig/scripts/drive-cars.py, loaded by
// models.ts): the sleek (a smooth body, its design lines light strips laid on it; the owner's pick) or the wedge
// (`?car=wedge`: an 80s supercar, its design lines the creases between its facets). Its paint black and glossy: it
// reflects the city round it as the car drives (the sky, the road and the underglow's pool on it, the street's walls with
// their buildings' neon edges streaming past, and the lamps overhead, each where the route has it and in its own colour,
// sliding over the bonnet, the roof and the deck as the car passes under it), red tail lights, white headlights, amber
// indicators, and under it a glow in the song's colour the bass and the sub's booms brighten. In the outlined looks its
// lines are drawn in neon (an EdgesGeometry of each part, its seams and its strips in the same colour), its rims glow, and
// its kick lights (the nose's bar, the exhausts) beat with the kick.
import { PlaneGeometry, Group, Mesh, Color, Vector3, Vector4, AdditiveBlending, DoubleSide, EdgesGeometry, LineSegments, type Material } from "three";
import { MeshBasicNodeMaterial, LineBasicNodeMaterial } from "three/webgpu";
import { Fn, uniform, vec3, float, abs, exp, max, min, mix, step, smoothstep, floor, fract, hash, fwidth, reflect, normalWorld, positionWorld, cameraPosition, normalize, uv, clamp } from "three/tsl";
import type { CityUniforms, Look } from "./city.ts";
import type { District } from "./route.ts";
import { partsOf } from "./models.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

export interface Car {
  group: Group;
  /** the tyres (each with its rim as a child), turned about their x by the page as the car rolls (radius 0.36 m) */
  wheels: Mesh[];
  /** the paint's colour, the light from the city round it (the looks without outlines), the underglow's strength; and
   *  what the paint reflects, set by the page each frame: the car's place and the road's frame there (right, back), the
   *  lamps (x the nearest's distance along the road from the car, y the distance between them: they stand on the beats,
   *  so near enough evenly), the lamps' shape (x their heads' distance from the road's middle, y their height over the
   *  car, z, w their half size across and along) and their colour (its brightness in it), the street's walls (x their
   *  distance from the road's middle, y how many there are, z a tunnel's ceiling over the car, 0 none) */
  u: { paint: N; env: N; under: N; origin: N; right: N; back: N; lamps: N; lampShape: N; lampCol: N; walls: N };
}

/** The street's walls by district, as the paint sees them (x their distance from the road's middle, y how many, z a
 *  tunnel's ceiling): city.ts's first row of buildings (12.5 m out downtown, 11.5 on the strip; far off or below the road
 *  elsewhere) and its tunnels' walls (9.3 m) and roof (7.3 m). */
export const WALLS: Record<District, [number, number, number]> = {
  downtown: [13.2, 1, 0], strip: [12.2, 1, 0], tunnel: [9.3, 1, 7.2], ramp: [34, 0.5, 0], highway: [36, 0.45, 0], waterfront: [15, 0.6, 0], outskirts: [34, 0.35, 0],
};

/** The lamps' shape by place (as `u.lampShape`): city.ts's heads, 2.85 m in from their poles at 8.85 m (the poles at the
 *  road's edge +1.6 on the street, -0.4 up on the highway), and a tunnel's bars across its roof at 7 m. */
export function lampShape(district: District, high: boolean): [number, number, number, number] {
  if (district === "tunnel") return [0, 6.9, 6, 0.35];
  return [high ? 4.25 : 6.25, 8.75, 0.275, 0.55];
}

/** The angle (degrees) past which two facets' meeting is drawn as a line: the wedge's design lines (the sill, the
 *  beltline, the shoulder, the windows, the cowl and the deck), not the gentle bends between them; the sleek's hard cuts
 *  only (its arches, its floor), its curves never. */
const CREASE = { wedge: 20, sleek: 45 };

/** The hero car from its model (models.ts's `hero`), dressed for the look; `sky` the page's sky (its horizon's and its
 *  zenith's colours, the sun's direction), which the paint reflects. */
export function buildCar(U: CityUniforms, paintHex: string, look: Look, model: Group, sky: { horizon: N; zenith: N; sun: N }): Car {
  const group = new Group();
  group.name = "car";
  const u = {
    paint: uniform(new Color(paintHex)), env: uniform(new Color(0.2, 0.05, 0.3)), under: uniform(0),
    origin: uniform(new Vector3()), right: uniform(new Vector3(1, 0, 0)), back: uniform(new Vector3(0, 0, 1)),
    lamps: uniform(new Vector4(0, 10, 0, 0)),
    lampShape: uniform(new Vector4(...lampShape("downtown", false))), lampCol: uniform(new Color()), walls: uniform(new Vector4(...WALLS.downtown, 0)),
  };
  const outlined = look === "synth" || look === "lines";
  const car = model.clone(true);
  const parts = partsOf(car);
  // (the sleek: the one with light strips)
  const sleek = parts.some((p) => p.part === "line");

  /** What the paint at a point sees in the direction it reflects (both in the world): the sky; the road (black, the
   *  underglow's pool round the car); the street's walls, their buildings' edges and crowns in neon and their floors
   *  faintly (a tunnel's roof dark over it); the lamps' heads overhead. Each thing fogged by its distance as the city is. */
  const surroundings = (P: N, R: N): N => {
    const rel = P.sub(u.origin);
    const px = rel.dot(u.right), pz = rel.dot(u.back), up = rel.y.add(0.1);
    const rx = R.dot(u.right), ry = R.y, rz = R.dot(u.back);
    const lat = U.carLat.add(px);
    // (the square as x * x: a distance behind the car is negative, and pow of a negative is undefined in WGSL)
    const fogged = (t: N) => { const x = U.fogDensity.mul(t); return exp(x.mul(x).negate()); };
    // the sky, as the page draws it
    const ru = max(ry, 0);
    let c: N = mix(sky.zenith, sky.horizon, clamp(exp(ru.mul(-7)).add(exp(ru.mul(-40)).mul(0.6)), 0, 1));
    // (the synth's sun at the road's end: its disc, the section's colour to gold, and its glow)
    if (look === "synth") {
      const sr = R.sub(sky.sun).length();
      const sunCol = mix(U.primary.mul(0.85), vec3(1.0, 0.72, 0.22), smoothstep(-0.2, 0.2, R.y.sub(sky.sun.y)));
      c = c.add(sunCol.mul(float(1).sub(smoothstep(0.235, 0.245, sr)).mul(1.4))).add(U.primary.mul(exp(sr.mul(-4)).mul(0.25)));
    }
    // the road, the underglow's pool on it
    const tg = up.div(max(ry.negate(), 0.02));
    const gx = px.add(rx.mul(tg)).div(1.8), gz = pz.add(rz.mul(tg)).div(3.2);
    const pool = clamp(float(1).sub(gx.mul(gx)).sub(gz.mul(gz)), 0, 1).pow(2);
    const ground = vec3(0.003, 0.003, 0.005).add(U.primary.mul(pool.mul(u.under).mul(look === "lines" ? 0.5 : 1)));
    c = mix(ground, c, smoothstep(-0.03, 0.01, ry));
    // the walls: where the ray meets the street's side, which building (12 m each) and how high
    const side = step(0, rx).mul(2).sub(1);
    const tw = u.walls.x.sub(side.mul(lat)).div(max(abs(rx), 0.002));
    const wy = up.add(ry.mul(tw)), ws = U.carS.sub(pz.add(rz.mul(tw)));
    const cell = ws.div(12), k = floor(cell).add(side.mul(7919));
    const top = hash(k).mul(42).add(12);
    // (each line widened to the pixel's footprint where the reflection squeezes it, and dimmed as much: at a grazing
    // angle a street of lines fades to its average instead of hatching the paint)
    const blur = tw.mul(0.004).add(0.03);
    const thin = (d: N, w: N, foot: N) => { const ww = max(w, foot); return float(1).sub(smoothstep(0, ww, d)).mul(min(float(1), w.div(ww))); };
    const fs = fwidth(ws), fy = fwidth(wy);
    const edgeD = float(0.5).sub(abs(fract(cell).sub(0.5))).mul(12);
    const edge = thin(edgeD, blur.mul(2.5), fs.mul(1.5));
    const crown = thin(abs(wy.sub(top)), blur.mul(3), fy.mul(1.5));
    const floorD = float(0.5).sub(abs(fract(wy.div(3.6)).sub(0.5))).mul(3.6);
    const floors = thin(floorD, blur, fy.mul(1.5));
    const neon = mix(U.primary, U.secondary, step(0.5, hash(k.mul(13.7).add(3))));
    const win = step(0.62, hash(floor(ws.div(3.2)).mul(31).add(floor(wy.div(3.6)).mul(977)).add(k)));
    const wall = vec3(0.003, 0.003, 0.005)
      .add(neon.mul(edge.mul(5).add(crown.mul(4)).mul(outlined ? 1 : 0.35).add(floors.mul(0.3))))
      .add(vec3(1, 0.78, 0.5).mul(win.mul(outlined ? 0.06 : 0.22)));
    const inWall = step(0, wy).mul(step(wy, top)).mul(u.walls.y).mul(fogged(tw));
    c = mix(c, wall, inWall);
    // a tunnel's roof, when the ray meets it before a wall
    const tc = u.walls.z.sub(up).div(max(ry, 0.002));
    c = mix(c, vec3(0.004, 0.004, 0.006), step(0.5, u.walls.z).mul(step(0, ry)).mul(step(tc, tw)));
    // the lamps: where the ray crosses the lamps' height, how near it passes each head (on both sides of the road)
    const tl = u.lampShape.y.sub(up).div(max(ry, 0.002));
    const hx = lat.add(rx.mul(tl)), hs = pz.add(rz.mul(tl)).negate();
    const across = abs(abs(hx).sub(u.lampShape.x)).sub(u.lampShape.z);
    const along = abs(fract(hs.sub(u.lamps.x).div(u.lamps.y).add(0.5)).sub(0.5)).mul(u.lamps.y).sub(u.lampShape.w);
    const d = max(across, along), lb0 = tl.mul(0.008).add(0.03), lb = max(lb0, fwidth(hs).mul(0.75));
    const lamp = float(1).sub(smoothstep(lb.negate(), lb, d)).mul(min(float(1), lb0.add(u.lampShape.w).div(lb.add(u.lampShape.w))))
      .add(exp(max(d, 0).div(tl.mul(0.01).add(0.15)).negate()).mul(0.025));
    const seen = step(0, ry).mul(step(tl, tw.add(u.walls.y.oneMinus().mul(1e4)))).mul(fogged(tl));
    return c.add(u.lampCol.mul(lamp.mul(seen).mul(6)));
  };

  /** The paint (or the glass, darker and more reflective, or the trim, never coloured): black in the outlined looks, the
   *  song's car colour dimly in the others, under a clear coat that reflects the city by the Fresnel term (a little
   *  face on, all of it at a grazing angle). */
  const paintMat = (kind: "paint" | "glass" | "trim"): MeshBasicNodeMaterial => {
    const m = new MeshBasicNodeMaterial();
    m.colorNode = Fn(() => {
      const n = normalWorld as N, P = positionWorld as N;
      const view = normalize((cameraPosition as N).sub(P));
      const facing = clamp(n.dot(view), 0, 1);
      const edge = float(1).sub(facing);
      const glass = kind === "glass" ? 1 : 0;
      const top = max(n.y, 0);
      const base = outlined || kind === "trim" ? vec3(0.002, 0.002, 0.004) : kind === "glass" ? vec3(0.004, 0.006, 0.01) : u.paint.mul(0.25);
      // (the looks without outlines: the city's light on the paint, as before the reflections)
      const env = outlined ? vec3(0) : u.env.mul(edge.pow(2.2).mul(mix(0.9, 1.6, glass)).add(top.mul(kind === "trim" ? 0 : 0.12)));
      const f0 = kind === "glass" ? 0.12 : kind === "trim" ? 0.04 : 0.1;
      const fres = float(f0).add(edge.pow(5).mul(1 - f0));
      const r = reflect(view.negate(), n);
      const k = (kind === "trim" ? 0.5 : 1) * (look === "lines" ? 0.6 : 1);
      return base.add(env).add(surroundings(P, r).mul(fres.mul(k)));
    })();
    return m;
  };
  const glow = (r: number, g: number, b: number) => { const m = new MeshBasicNodeMaterial({ side: DoubleSide }); m.colorNode = vec3(r, g, b); return m; };

  // the outlined looks' lines: the body's in the second colour, the low end and a drop brightening them (kept under the
  // bloom's knee at rest, so the car is drawn by its lines and not by a haze of them); the rims' in the accent
  const lineMat = new LineBasicNodeMaterial();
  lineMat.colorNode = U.secondary.mul(float(sleek ? 0.8 : 1.4).add(u.under.mul(0.8)).add(U.drop.mul(2)));
  const rimLine = new LineBasicNodeMaterial();
  rimLine.colorNode = U.accent.mul(1.4);
  const tyreLine = new LineBasicNodeMaterial();
  tyreLine.colorNode = U.accent.mul(0.45);
  const lines = (m: Mesh, mat: Material, angle: number) => m.add(new LineSegments(new EdgesGeometry(m.geometry, angle), mat));
  // the seams (the panels' shut lines): the lines' colour in the outlined looks (the sleek's faint, under its strips), a
  // dark gap in the others
  const seamMat = new MeshBasicNodeMaterial({ side: DoubleSide });
  seamMat.colorNode = outlined ? U.secondary.mul(float(sleek ? 0.4 : 1.1).add(u.under.mul(sleek ? 0.2 : 0.6)).add(U.drop.mul(1.5))) : vec3(0.004);
  // the strips (the sleek's): its own light, the second colour, beating with the kick and flaring on a drop; in the
  // looks without outlines a fainter glow
  const stripMat = new MeshBasicNodeMaterial({ side: DoubleSide });
  stripMat.colorNode = U.secondary.mul(float(outlined ? 1.5 : 0.9).add(U.kick.mul(outlined ? 0 : 1.2)).add(outlined ? U.level.mul(0.6) : 0).add(u.under.mul(0.5)).add(U.drop.mul(outlined ? 1 : 2.5)));

  // (the outlined looks' dimmer headlights: a camera ahead of the car would see little else through their glare)
  const hk = outlined ? 0.35 : 1;
  const mats = {
    paint: paintMat("paint"), glass: paintMat("glass"), trim: paintMat("trim"),
    // (the outlined looks' tail bar at 4, the brightest thing in the frame still: at 6 it washed the car's back red)
    head: glow(8 * hk, 7.6 * hk, 7 * hk), tail: outlined ? glow(4, 0.17, 0.13) : glow(6, 0.25, 0.2), amber: glow(2.6, 1.0, 0.12),
    tyre: glow(0.01, 0.01, 0.01), rim: outlined ? glow(0.006, 0.006, 0.008) : paintMat("trim"),
    bar: new MeshBasicNodeMaterial({ side: DoubleSide }),
  };
  mats.bar.colorNode = outlined ? U.primary.mul(float(2).add(U.level.mul(1.6))) : U.primary.mul(float(2.2).add(U.kick.mul(4)));

  const crease = sleek ? CREASE.sleek : CREASE.wedge;
  const wheels: Mesh[] = [];
  for (const { mesh, part } of parts) {
    switch (part) {
      case "body": mesh.material = mats.paint; if (outlined) lines(mesh, sleek ? dimLine() : lineMat, crease); break;
      case "glass": mesh.material = mats.glass; break;
      case "trim": mesh.material = mats.trim; if (outlined) lines(mesh, sleek ? dimLine() : lineMat, crease); break;
      case "seam": mesh.material = seamMat; break;
      case "line": mesh.material = stripMat; break;
      case "head": mesh.material = mats.head; break;
      case "tail": mesh.material = mats.tail; break;
      case "amber": mesh.material = mats.amber; break;
      // (the kick's lights the outlined looks' only)
      case "bar": mesh.material = mats.bar; mesh.visible = outlined; break;
      case "tyre": mesh.material = mats.tyre; wheels.push(mesh); if (outlined) lines(mesh, tyreLine, 50); break;
      case "rim": mesh.material = mats.rim; if (outlined) lines(mesh, rimLine, 30); break;
    }
  }
  group.add(car);
  /** (the sleek's body: its few hard cuts drawn fainter than its strips) */
  function dimLine(): LineBasicNodeMaterial {
    const m = new LineBasicNodeMaterial();
    m.colorNode = U.secondary.mul(0.5);
    return m;
  }

  // the glow under it, on the road
  const under = new PlaneGeometry(3.6, 6.4);
  under.rotateX(-Math.PI / 2);
  const underMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  underMat.colorNode = Fn(() => {
    const q = (uv() as N).sub(0.5).mul(2);
    const fall = clamp(float(1).sub(q.x.mul(q.x).add(q.y.mul(q.y))), 0, 1).pow(2);
    return U.primary.mul(fall.mul(u.under).mul(look === "lines" ? 0.5 : 1));
  })();
  const pool = new Mesh(under, underMat);
  pool.position.y = 0.04;
  pool.renderOrder = 2;
  group.add(pool);

  return { group, wheels, u };
}
