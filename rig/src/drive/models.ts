// The night drive's cars, modelled in Blender (2026-12-17; rig/scripts/drive-cars.py writes them): the hero car and seven
// kinds of the traffic as GLB files in the public folder (rig/public/drive/cars). Each car's parts are named objects (the
// script's header lists them), so the page lights each its own way: the hero's in car.ts, the traffic's here, merged
// into one geometry a car (instanced by Traffic in city.ts) with its parts and its creases as attributes. A traffic car
// carries all its options (its lamps' shapes, its wheels, what is on its roof ...: OPTION), each object's name ending
// `_o<id>`; each car on the road shows its own few (city.ts's Traffic, by a mask).
import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Vector3, type Group, type Mesh, type Object3D } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

export const TRAFFIC = ["hatch", "sedan", "coupe", "suv", "pickup", "van", "truck"] as const;
export type TrafficKind = (typeof TRAFFIC)[number];

export interface CarModels {
  hero: Group;
  traffic: Record<TrafficKind, Group>;
}

/** The hero cars: the wedge (the 80s supercar, drawn by its creases) and the sleek (smooth, drawn by its light strips). */
export const HEROES = { wedge: "hero", sleek: "hero-sleek" } as const;
export type Hero = keyof typeof HEROES;

/** The hero and the traffic, loaded once for the page. */
export async function loadCars(hero: Hero = "sleek", base = "/drive/cars"): Promise<CarModels> {
  const loader = new GLTFLoader();
  const get = async (name: string) => (await loader.loadAsync(`${base}/${name}.glb`)).scene;
  const [heroModel, ...traffic] = await Promise.all([HEROES[hero], ...TRAFFIC].map(get));
  return { hero: heroModel, traffic: Object.fromEntries(TRAFFIC.map((k, i) => [k, traffic[i]])) as Record<TrafficKind, Group> };
}

/** A part by its object's name (wheel_fl's tyre, rim_fl its face; light_line a light strip, seam a panel's seam; the
 *  traffic's light_plate its lit number plate, light_sign a taxi's sign; body_box a truck's box), an option's `_o<id>`
 *  at its end aside. */
export type Part = "body" | "glass" | "trim" | "tyre" | "rim" | "head" | "tail" | "bar" | "line" | "seam" | "amber" | "plate" | "sign";
export function partOf(name: string): Part | null {
  const base = name.replace(/_o\d+$/, "");
  if (base.startsWith("wheel_")) return "tyre";
  if (base.startsWith("rim_")) return "rim";
  if (base.startsWith("light_")) {
    const p = base.slice(6);
    return p === "head" || p === "tail" || p === "bar" || p === "line" || p === "amber" || p === "plate" || p === "sign" ? p : null;
  }
  if (base.startsWith("body")) return "body";
  return base === "glass" || base === "trim" || base === "seam" ? base : null;
}
/** The parts' numbers in a merged car's `part` attribute. */
export const PART_ID: Record<Part, number> = { body: 0, glass: 1, trim: 2, tyre: 3, rim: 4, head: 5, tail: 6, bar: 7, line: 8, seam: 9, amber: 10, plate: 11, sign: 12 };

/** A traffic car's options, as drive-cars.py's OPT numbers them: one of each of `head`, `tail` and `rim` a car; at most
 *  one of `roof`; each of `extra` by its own chance. */
export const OPTION = {
  head: { rect: 1, twin: 2, slit: 3, bar: 4, round: 5 },
  tail: { rect: 6, bar: 7, strip: 8, twin: 9, hook: 10 },
  rim: { spokes: 11, mesh: 12, disc: 13, steel: 14 },
  roof: { rails: 15, taxi: 16, box: 17, ladder: 18 },
  extra: { spoiler: 19, pushBar: 20, stripe: 21, sunroof: 22, markers: 23 },
} as const;
/** An object's option (0: none, always shown). */
export function optionOf(name: string): number {
  const m = /_o(\d+)$/.exec(name);
  return m ? Number(m[1]) : 0;
}

/** The meshes of a car with their parts and options. */
export function partsOf(model: Object3D): { mesh: Mesh; part: Part; opt: number }[] {
  const out: { mesh: Mesh; part: Part; opt: number }[] = [];
  model.traverse((o) => {
    const part = (o as Mesh).isMesh ? partOf(o.name) : null;
    if (part) out.push({ mesh: o as Mesh, part, opt: optionOf(o.name) });
  });
  return out;
}

/** The options a merged car has (its `opt` attribute's values but 0). */
export function optionsIn(g: BufferGeometry): Set<number> {
  const a = g.getAttribute("opt");
  const out = new Set<number>();
  for (let i = 0; i < a.count; i += 3) if (a.getX(i) > 0) out.add(a.getX(i));
  return out;
}

/** Where a car's lamps are (its own frame: x across, y up, its nose toward -z): the centre of each light's boxes on its
 *  right side, and the car's half length. */
export function lampsOf(model: Object3D): { head: Vector3; tail: Vector3; half: number } {
  model.updateMatrixWorld(true);
  const all = new Box3().setFromObject(model);
  const v = new Vector3();
  const at = (part: Part): Vector3 => {
    // the right half of the lamp's boxes: its middle across and up, its face at the car's end
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z = part === "head" ? Infinity : -Infinity;
    for (const p of partsOf(model)) {
      if (p.part !== part) continue;
      const pa = p.mesh.geometry.getAttribute("position");
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(p.mesh.matrixWorld);
        if (v.x < 0.01) continue;
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
        z = part === "head" ? Math.min(z, v.z) : Math.max(z, v.z);
      }
    }
    return Number.isFinite(x0) ? new Vector3((x0 + x1) / 2, (y0 + y1) / 2, z) : new Vector3(0.6, 0.7, part === "head" ? all.min.z : all.max.z);
  };
  return { head: at("head"), tail: at("tail"), half: Math.max(-all.min.z, all.max.z) };
}

/** A car as one geometry with no index: every part's triangles, flat normals, and per vertex its part (`part`), its
 *  corner of the triangle (`bary`: (1,0,0), (0,1,0), (0,0,1)) and which of the triangle's three edges are creases
 *  (`crease`, the same on its three corners: x the edge opposite the first corner, y the second's, z the third's). An
 *  edge is a crease where its two triangles meet at more than `angle` degrees, or where it has only one (a boundary); so
 *  a shader draws the design lines an EdgesGeometry would, as wide on the screen as it likes, on every instance. And its
 *  option (`opt`: 0 for none, the object's `_o<id>`), so the instance can hide what it does not have. */
export function creasedCar(model: Object3D, angle = 20): BufferGeometry {
  model.updateMatrixWorld(true);
  const inv = new Matrix4().copy(model.matrixWorld).invert();
  const cos = Math.cos((angle * Math.PI) / 180);
  const pos: number[] = [], nor: number[] = [], bary: number[] = [], crease: number[] = [], part: number[] = [], opts: number[] = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), e1 = new Vector3(), e2 = new Vector3();
  for (const { mesh, part: name, opt } of partsOf(model)) {
    const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()) as BufferGeometry;
    g.applyMatrix4(new Matrix4().multiplyMatrices(inv, mesh.matrixWorld));
    const p = g.getAttribute("position");
    const tris = p.count / 3;
    // the corners by place (as EdgesGeometry: to 1e-4 m), the triangles' normals, the edges' triangles
    const ids = new Int32Array(p.count), byKey = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
      let id = byKey.get(k);
      if (id === undefined) byKey.set(k, (id = byKey.size));
      ids[i] = id;
    }
    const normals: Vector3[] = [];
    const edges = new Map<string, number[]>();
    const edgeKey = (u: number, v: number) => (u < v ? `${u}_${v}` : `${v}_${u}`);
    for (let t = 0; t < tris; t++) {
      a.fromBufferAttribute(p, t * 3); b.fromBufferAttribute(p, t * 3 + 1); c.fromBufferAttribute(p, t * 3 + 2);
      n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
      normals.push(n.lengthSq() > 1e-14 ? n.clone().normalize() : new Vector3());
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(ids[t * 3 + ((k + 1) % 3)], ids[t * 3 + ((k + 2) % 3)]);
        const list = edges.get(key);
        if (list) list.push(t); else edges.set(key, [t]);
      }
    }
    for (let t = 0; t < tris; t++) {
      const flags = [0, 1, 2].map((k) => {
        const list = edges.get(edgeKey(ids[t * 3 + ((k + 1) % 3)], ids[t * 3 + ((k + 2) % 3)]))!;
        if (list.length !== 2) return 1;
        const other = normals[list[0] === t ? list[1] : list[0]];
        // (a degenerate neighbour: no line)
        if (other.lengthSq() === 0 || normals[t].lengthSq() === 0) return 0;
        return normals[t].dot(other) <= cos ? 1 : 0;
      });
      for (let k = 0; k < 3; k++) {
        pos.push(p.getX(t * 3 + k), p.getY(t * 3 + k), p.getZ(t * 3 + k));
        nor.push(normals[t].x, normals[t].y, normals[t].z);
        bary.push(k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0);
        crease.push(...flags);
        part.push(PART_ID[name]);
        opts.push(opt);
      }
    }
    g.dispose();
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new Float32BufferAttribute(nor, 3));
  out.setAttribute("bary", new Float32BufferAttribute(bary, 3));
  out.setAttribute("crease", new Float32BufferAttribute(crease, 3));
  out.setAttribute("part", new Float32BufferAttribute(part, 1));
  out.setAttribute("opt", new Float32BufferAttribute(opts, 1));
  out.computeBoundingSphere();
  return out;
}

/** A traffic car as the road shows it: its kind (TRAFFIC's index), its paint (linear, as an albedo) and its options as
 *  a mask (bit `id` for each option shown: one head, one tail and one rim; a roof's at most; the extras each by chance). */
export interface Variant { kind: number; paint: readonly [number, number, number]; mask: number; opts: number[] }

/** How often each kind is on the road. */
const KIND_WEIGHT: Record<TrafficKind, number> = { hatch: 17, sedan: 22, coupe: 10, suv: 18, pickup: 10, van: 12, truck: 11 };
/** The paints and how often (a van's or a truck's white three times as often): the city's cars at night, most dark or
 *  pale, a few coloured. A taxi is always its yellow. */
const PAINTS: readonly (readonly [number, number, number, number])[] = [
  [0.012, 0.012, 0.014, 18], // black
  [0.70, 0.70, 0.68, 13], // white
  [0.36, 0.38, 0.40, 14], // silver
  [0.12, 0.12, 0.13, 10], // grey
  [0.45, 0.025, 0.025, 8], // red
  [0.025, 0.07, 0.30, 8], // blue
  [0.025, 0.14, 0.07, 4], // green
  [0.20, 0.02, 0.07, 5], // plum
  [0.55, 0.20, 0.02, 3], // orange
  [0.025, 0.22, 0.26, 4], // teal
  [0.16, 0.10, 0.05, 4], // bronze
  [0.60, 0.42, 0.03, 2], // yellow
];
const TAXI_PAINT = [0.62, 0.40, 0.025] as const;
/** The roof's options' weights when a car has one, and how often a car has one at all. */
const ROOF_CHANCE = 0.4;
const ROOF_WEIGHT: Record<number, number> = { [OPTION.roof.rails]: 2, [OPTION.roof.taxi]: 1, [OPTION.roof.box]: 1, [OPTION.roof.ladder]: 1.5 };
/** Each extra's chance where the car has it. */
const EXTRA_CHANCE: Record<number, number> = {
  [OPTION.extra.spoiler]: 0.25, [OPTION.extra.pushBar]: 0.3, [OPTION.extra.stripe]: 0.15, [OPTION.extra.sunroof]: 0.3, [OPTION.extra.markers]: 0.7,
};

function weighted<T>(rnd: () => number, items: readonly T[], weight: (t: T) => number): T {
  const total = items.reduce((a, t) => a + weight(t), 0);
  let x = rnd() * total;
  for (const t of items) if ((x -= weight(t)) < 0) return t;
  return items[items.length - 1];
}

/** One traffic car's look from a seeded stream: `kinds[k]` the options TRAFFIC[k]'s file has (optionsIn); `kind` to
 *  set its kind (the car gallery's rows) rather than draw it. */
export function chooseVariant(rnd: () => number, kinds: readonly Set<number>[], kind = -1): Variant {
  const drawn = weighted(rnd, TRAFFIC.map((_, i) => i), (i) => KIND_WEIGHT[TRAFFIC[i]]);
  if (kind < 0) kind = drawn;
  const has = kinds[kind];
  const opts: number[] = [];
  for (const group of [OPTION.head, OPTION.tail, OPTION.rim]) {
    const there = Object.values(group).filter((o) => has.has(o));
    if (there.length) opts.push(there[Math.floor(rnd() * there.length)]);
  }
  const roofs = Object.values(OPTION.roof).filter((o) => has.has(o));
  const roofed = rnd() < ROOF_CHANCE;
  const roof = weighted(rnd, roofs.length ? roofs : [0], (o) => ROOF_WEIGHT[o] ?? 1);
  if (roofed && roof) opts.push(roof);
  for (const o of Object.values(OPTION.extra)) if (rnd() < EXTRA_CHANCE[o] && has.has(o)) opts.push(o);
  const big = TRAFFIC[kind] === "van" || TRAFFIC[kind] === "truck";
  const p = weighted(rnd, PAINTS, (c) => (big && c[0] > 0.6 && c[1] > 0.6 ? c[3] * 3 : c[3]));
  const paint = opts.includes(OPTION.roof.taxi) ? TAXI_PAINT : ([p[0], p[1], p[2]] as const);
  return { kind, paint, mask: opts.reduce((m, o) => m + 2 ** o, 0), opts };
}
