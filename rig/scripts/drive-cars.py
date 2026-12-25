"""The night drive's cars, modelled in Blender (2026-12-17): two hero cars to choose between (the wedge, an 80s supercar
drawn by its creases, and the sleek, a smooth body drawn by light strips, almost a light-cycle's car) and seven of the
traffic (a hatchback, a sedan, a coupe, an SUV, a pickup, a van, a box truck; each with its options, the lamps' shapes,
the wheels, what is on its roof and more, mixed car by car on the page: TRAFFIC and OPT below), written as GLB files the
drive page loads (rig/src/drive/models.ts; `?car=sleek` on the page for the second hero).

  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python rig/scripts/drive-cars.py -- \
      [--out <dir>] [--render <dir>] [--only hero,hero-sleek,sedan]

  --out     where the GLBs go (rig/public/drive/cars by default: Vite's public folder, served at /drive/cars/<name>.glb)
  --render  also a preview of each car from the front, the back and the side (Workbench, 1280 x 720) into that folder
  --only    some of the cars (hero, hero-sleek, hatch, sedan, coupe, suv, pickup, van, truck)

How a car is made: its body is lofted through cross-sections, each the right half of the car from the floor's middle
round to the roof's, mirrored. The wedge and the traffic keep the loft's facets: the creases between them are the design
lines the synth look draws (the page outlines every edge sharper than about 20 degrees: the sill, the beltline, the
shoulder, the window line and the roof's edge along the car, the nose, the cowl and the deck across it). The sleek is
subdivided (Catmull-Clark, a few loops creased) into a smooth body with almost no creases, so its lines are made: light
strips laid on the surface. The wheel arches are cut from the body with cylinders. The glass is the body's own faces,
split off. Panel seams and strips are paths drawn in a side, top or end view and projected onto the body (`project`), or
the edges where two regions meet (`chains`: the canopy's outline, the arches' rims), turned into thin tubes. Every part is
its own named object, so the page lights each its own way:

  body         the paint (dark; neon edges in the synth look)
  glass        the windows
  trim         the dark details: strakes, wing, louvres, mirrors, splitter, exhausts
  seam         panel seams: thin tubes the page draws in the line colour (doors, lids, the engine cover)
  light_line   (the sleek) its light strips: the beltline, the canopy's outline, the arches' rims
  light_head   the headlights          light_tail   the tail lights          light_amber   the indicators
  light_bar    the kick's light: the wedge's bar across its nose and its exhausts' glow
  wheel_fl ... a tyre, its origin on its axle, unrotated (the page spins it about its x), and as its child
  rim_fl ...   the wheel's face (the page draws its edges glowing)

Blender's axes here: x across the car (+x its right), y along it (its nose at +y), z up, metres, the ground at z = 0. The
glTF export turns them into three's: x across, y up, the nose toward -z (the road's forward on the page).
"""
import math
import os
import sys
from collections import defaultdict

import bmesh
import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV and ARGV.index(name) + 1 < len(ARGV) else default


HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(arg("--out", os.path.join(HERE, "..", "public", "drive", "cars")))
RENDER = arg("--render")
ONLY = set(arg("--only", "").split(",")) - {""}

# ---------------------------------------------------------------------------------------------------------------------
# the cars: each station is (y, floor z, [(x, z) of P1..P7], roof z): the half-ring P0 (0, floor) .. P8 (0, roof)
#   P1 the rocker's bottom, P2 the sill, P3 the beltline (the widest), P4 the shoulder (a fender's top, the deck's edge),
#   P5 the window's foot, P6 the window's top (the roof's outer edge), P7 the roof's inner edge (a pillar's inside)
# `glass` names the facets that are windows: (the station interval i, the band j between Pj and Pj+1), the right side's
# (the left mirrors it)


def sleek_station(y, floor, belt, bw, fender, deck, cw, ch):
    """The sleek's half-ring from a few numbers: the beltline's height and half width, the fender's top, the deck's middle,
    and where the canopy stands its half width at its foot and its height over the deck (P0 .. P10)."""
    pts = [
        (bw * 0.88, floor),                            # P1 the floor's edge
        (bw * 0.97, floor + (belt - floor) * 0.30),    # P2
        (bw * 1.00, floor + (belt - floor) * 0.72),    # P3
        (bw * 0.99, belt),                             # P4 the beltline
        (bw * 0.95, belt + (fender - belt) * 0.55),    # P5
        (bw * 0.84, fender),                           # P6 the fender's top
    ]
    if ch:
        pts += [(cw, deck + 0.015), (cw * 0.93, deck + ch * 0.55), (cw * 0.66, deck + ch * 0.93)]   # P7-P9 the canopy
        roof = deck + ch
    else:
        pts += [(bw * 0.62, deck + 0.012), (bw * 0.42, deck + 0.018), (bw * 0.22, deck + 0.022)]   # the deck, crowned
        roof = deck + 0.024
    return (y, floor, pts, roof)


# the sleek's stations: y, floor, belt, belt's half width, fender, deck, canopy's half width, canopy's height
SLEEK = [
    (2.38, 0.24, 0.30, 0.54, 0.35, 0.34, 0, 0),
    (2.22, 0.19, 0.35, 0.80, 0.47, 0.43, 0, 0),
    (1.98, 0.17, 0.41, 0.94, 0.66, 0.54, 0, 0),
    (1.62, 0.16, 0.47, 0.99, 0.85, 0.66, 0, 0),
    (1.25, 0.16, 0.51, 0.99, 0.87, 0.71, 0, 0),
    (0.95, 0.16, 0.53, 0.97, 0.80, 0.74, 0.60, 0.04),
    (0.55, 0.16, 0.54, 0.96, 0.78, 0.755, 0.66, 0.19),
    (0.05, 0.16, 0.55, 0.96, 0.78, 0.765, 0.67, 0.29),
    (-0.45, 0.16, 0.56, 0.97, 0.80, 0.775, 0.64, 0.28),
    (-0.92, 0.16, 0.57, 0.99, 0.85, 0.785, 0.57, 0.17),
    (-1.30, 0.16, 0.58, 1.00, 0.89, 0.795, 0.48, 0.05),
    (-1.66, 0.16, 0.59, 1.00, 0.90, 0.81, 0, 0),
    (-2.00, 0.17, 0.59, 0.97, 0.86, 0.81, 0, 0),
    (-2.24, 0.20, 0.58, 0.91, 0.80, 0.79, 0, 0),
    (-2.38, 0.25, 0.56, 0.84, 0.74, 0.75, 0, 0),
]

CARS = {
    "hero": {
        "stations": [
            (2.25, 0.22, [(0.78, 0.22), (0.84, 0.27), (0.88, 0.38), (0.84, 0.50), (0.70, 0.51), (0.62, 0.515), (0.52, 0.52)], 0.53),
            (2.02, 0.17, [(0.90, 0.17), (0.95, 0.25), (0.97, 0.46), (0.93, 0.66), (0.78, 0.645), (0.70, 0.65), (0.60, 0.655)], 0.665),
            (1.40, 0.16, [(0.92, 0.16), (0.97, 0.26), (0.99, 0.54), (0.94, 0.82), (0.80, 0.785), (0.72, 0.79), (0.62, 0.795)], 0.805),
            (0.72, 0.16, [(0.93, 0.16), (0.98, 0.27), (1.00, 0.58), (0.92, 0.81), (0.84, 0.815), (0.80, 0.83), (0.70, 0.835)], 0.845),
            (-0.12, 0.16, [(0.93, 0.16), (0.98, 0.27), (1.00, 0.58), (0.92, 0.83), (0.86, 0.86), (0.64, 1.07), (0.56, 1.085)], 1.10),
            (-0.82, 0.16, [(0.93, 0.16), (0.98, 0.27), (1.00, 0.60), (0.92, 0.85), (0.87, 0.88), (0.64, 1.06), (0.56, 1.075)], 1.09),
            (-1.48, 0.16, [(0.93, 0.16), (0.98, 0.27), (1.00, 0.62), (0.93, 0.87), (0.86, 0.905), (0.74, 0.915), (0.62, 0.92)], 0.93),
            (-2.02, 0.18, [(0.92, 0.18), (0.97, 0.28), (0.99, 0.63), (0.92, 0.87), (0.84, 0.895), (0.74, 0.90), (0.62, 0.905)], 0.91),
            (-2.22, 0.22, [(0.88, 0.22), (0.93, 0.30), (0.95, 0.62), (0.89, 0.84), (0.82, 0.86), (0.72, 0.865), (0.60, 0.87)], 0.875),
        ],
        "glass": {(3, 5), (3, 7), (4, 5), (5, 7)},
        # (y of the axle, its wheels' centre x, radius, tyre width, the arch's radius)
        "axles": [(1.40, 0.83, 0.36, 0.26, 0.40), (-1.38, 0.85, 0.36, 0.32, 0.42)],
        "well": 0.48,
    },
    "hero-sleek": {
        "stations": [sleek_station(*s) for s in SLEEK],
        # the canopy, all of it: the station intervals 5..9, the bands P7..P10
        "glass": {(i, j) for i in range(5, 10) for j in (7, 8, 9)},
        # creased loops (P index: weight; the canopy's foot only along the canopy), the end rings
        "crease": {1: 1.0, 4: 0.55, 6: 0.3},
        "crease_canopy": (7, range(5, 10), 0.8),
        "crease_ends": 0.7,
        "subdivide": 2,
        "axles": [(1.45, 0.87, 0.36, 0.28, 0.40), (-1.45, 0.89, 0.36, 0.32, 0.41)],
        "well": 0.72,
    },
}

# ---------------------------------------------------------------------------------------------------------------------
# the scene's housekeeping


def material(name, rgb, emit=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1.0)  # (Workbench's colour, for the previews)
    try:
        m.use_nodes = True
    except Exception:  # (Blender 5: always nodes)
        pass
    bsdf = m.node_tree.nodes.get("Principled BSDF") if m.node_tree else None
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*rgb, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.35
        if emit:
            bsdf.inputs["Emission Color"].default_value = (*rgb, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emit
    return m


MATS = {}


def mats():
    if not MATS:
        MATS.update({
            "paint": material("paint", (0.02, 0.02, 0.03)),
            "glass": material("glass", (0.05, 0.08, 0.14)),
            "arch": material("arch", (0.015, 0.015, 0.02)),
            "trim": material("trim", (0.008, 0.008, 0.01)),
            "seam": material("seam", (0.3, 0.8, 0.9), 2.0),
            "line": material("line", (0.2, 0.9, 1.0), 6.0),
            "tyre": material("tyre", (0.01, 0.01, 0.01)),
            "rim": material("rim", (0.5, 0.5, 0.55)),
            "head": material("head", (1.0, 0.95, 0.88), 6.0),
            "tail": material("tail", (1.0, 0.05, 0.04), 6.0),
            "amber": material("amber", (1.0, 0.45, 0.05), 5.0),
            "bar": material("bar", (1.0, 0.2, 0.6), 4.0),
            "plate": material("plate", (0.9, 0.88, 0.8), 1.5),
            "sign": material("sign", (1.0, 0.8, 0.3), 3.0),
        })
    return MATS


def clear():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        bpy.data.meshes.remove(me)


def link(name, me, mat, parent=None, location=(0.0, 0.0, 0.0), smooth=False):
    me.materials.clear()
    me.materials.append(mat)
    for p in me.polygons:
        p.material_index = 0
        p.use_smooth = smooth
    if smooth:
        # (the hard cuts, the arches' rims and the floor's edge, stay sharp in the export's normals)
        try:
            me.set_sharp_from_angle(angle=math.radians(38))
        except AttributeError:
            pass
    ob = bpy.data.objects.new(name, me)
    ob.location = location
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def bm_object(name, bm, mat, parent=None, location=(0.0, 0.0, 0.0), smooth=False, normals=True):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    if normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return link(name, me, mat, parent, location, smooth)


def box(bm, centre, size, rot=None):
    """A box (its centre, its size along x, y, z), turned by `rot` (a 3x3 matrix) about its centre."""
    m = Matrix.Translation(Vector(centre)) @ (rot.to_4x4() if rot is not None else Matrix.Identity(4)) @ Matrix.Diagonal((*size, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def mirrored(fn):
    """Both sides: fn(side) for side -1 and +1."""
    for side in (-1, 1):
        fn(side)


# ---------------------------------------------------------------------------------------------------------------------
# lines on the body: paths projected onto it, edges where two regions meet, and the tubes drawn along them


def resample(path, step):
    """A polyline's points every `step` metres or less."""
    out = [Vector(path[0])]
    for a, b in zip(path, path[1:]):
        a, b = Vector(a), Vector(b)
        n = max(1, math.ceil((b - a).length / step))
        out += [a.lerp(b, k / n) for k in range(1, n + 1)]
    return out


def cast(bvh, q, view, side=1):
    """One point of a view laid on the body: (point, normal), or None where the ray misses (see `project`)."""
    if view == "side":
        o, d = Vector((side * 4.0, q[0], q[1])), Vector((-side, 0.0, 0.0))
    elif view == "top":
        o, d = Vector((q[0], q[1], 4.0)), Vector((0.0, 0.0, -1.0))
    else:
        s = 1.0 if view == "front" else -1.0
        o, d = Vector((q[0], s * 5.0, q[1])), Vector((0.0, -s, 0.0))
    loc, nor, _i, _dist = bvh.ray_cast(o, d)
    return (loc.copy(), nor.normalized()) if loc is not None else None


def project(bvh, path, view, side=1, reach=0.0, step=0.03):
    """A path drawn in a view, laid on the body: `view` "side" takes (y, z) points and looks from the car's side `side`
    (+1 its right), "top" (x, y) from above, "front" / "back" (x, z) from the nose / the tail. A ray that misses, or that
    lands nearer the middle than `reach` on its own side (through an arch's opening onto its inner wall, or through a
    window onto the far side), breaks the line. Returns runs of
    (point, normal)."""
    runs, run = [], []
    for q in resample(path, step):
        hit = cast(bvh, q, view, side)
        if hit is not None and (view != "side" or side * hit[0].x >= reach):
            run.append(hit)
        elif run:
            runs.append(run)
            run = []
    if run:
        runs.append(run)
    return [r for r in runs if len(r) > 1]


def chains(bm, pick):
    """The edges `pick` chooses, joined into runs of (point, normal) (a closed loop comes back to its start)."""
    bm.edges.ensure_lookup_table()
    edges = [e for e in bm.edges if pick(e)]
    by_vert = defaultdict(list)
    for e in edges:
        for v in e.verts:
            by_vert[v].append(e)
    used, runs = set(), []
    for e in edges:
        if e in used:
            continue
        used.add(e)
        chain = [e.verts[0], e.verts[1]]
        for at_end in (True, False):
            while True:
                v = chain[-1] if at_end else chain[0]
                nxt = [x for x in by_vert[v] if x not in used]
                if not nxt:
                    break
                used.add(nxt[0])
                w = nxt[0].other_vert(v)
                if at_end:
                    chain.append(w)
                else:
                    chain.insert(0, w)
                if w is chain[0 if at_end else -1]:
                    break
        runs.append([(v.co.copy(), v.normal.copy()) for v in chain])
    return runs


def tube(bm, run, width, height, lift=0.0015):
    """A strip standing on the surface along a run: its two sides and its top (its foot on the body is not drawn)."""
    rings = []
    for k, (p, n) in enumerate(run):
        t = (run[min(k + 1, len(run) - 1)][0] - run[max(k - 1, 0)][0])
        if t.length < 1e-9:
            continue
        t.normalize()
        n = (n - t * n.dot(t))
        if n.length < 1e-9:
            continue
        n.normalize()
        b = t.cross(n).normalized()
        base = p + n * lift
        rings.append([bm.verts.new(c) for c in (base - b * width / 2, base - b * width / 2 + n * height, base + b * width / 2 + n * height, base + b * width / 2)])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(3):
            bm.faces.new((r0[k], r0[k + 1], r1[k + 1], r1[k]))
    if len(rings) > 1:
        bm.faces.new((rings[0][3], rings[0][2], rings[0][1], rings[0][0]))
        bm.faces.new(tuple(rings[-1]))


def patch(bm, bvh, view, quad, side=1, n=(10, 4), lift=0.003, reach=0.0):
    """A quad drawn in a view (its corners a, b, c, d in order round it) laid on the body as a grid of faces `lift` off
    it, facing out: an inset's black (an intake, a vent, a lamp's pod). Where a ray misses, its faces are left out."""
    a, b, c, d = (Vector(p) for p in quad)
    grid = []
    for i in range(n[0] + 1):
        u = i / n[0]
        row = []
        for j in range(n[1] + 1):
            q = a.lerp(b, u).lerp(d.lerp(c, u), j / n[1])
            hit = cast(bvh, q, view, side)
            if hit is not None and view == "side" and side * hit[0].x < reach:
                hit = None
            row.append((bm.verts.new(hit[0] + hit[1] * lift), hit[1]) if hit else None)
        grid.append(row)
    for i in range(n[0]):
        for j in range(n[1]):
            cs = (grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
            if all(cs):
                f = bm.faces.new([c[0] for c in cs])
                f.normal_update()
                if f.normal.dot(sum((c[1] for c in cs), Vector())) < 0:
                    f.normal_flip()


def lerp2(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)


def dot(bm, bvh, q, view, radius, side=1, lift=0.004, segments=12):
    """A small disc on the body, facing out (a projector lamp, an exhaust's glow)."""
    hit = cast(bvh, q, view, side)
    if hit is None:
        return
    p, n = hit
    m = Matrix.Translation(p + n * lift) @ n.to_track_quat("Z", "Y").to_matrix().to_4x4()
    bmesh.ops.create_circle(bm, cap_ends=True, segments=segments, radius=radius, matrix=m)


def rod(bm, a, b, w, h):
    """A box from a to b, `w` wide and `h` high (a mirror's stalk)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    rot = d.to_track_quat("Y", "Z").to_matrix()
    box(bm, (a + b) / 2, (w, d.length, h), rot)


def body_bvh(ob):
    b = bmesh.new()
    b.from_mesh(ob.data)
    bvh = BVHTree.FromBMesh(b)
    b.free()
    return bvh


def seams(bvh, paths, width=0.008, height=0.0025):
    """Panel seams: (view, path, side, reach) projected, as one object."""
    bm = bmesh.new()
    for view, path, side, reach in paths:
        for run in project(bvh, path, view, side, reach):
            tube(bm, run, width, height)
    if bm.faces:
        bm_object("seam", bm, mats()["seam"], normals=False)
    else:
        bm.free()


# ---------------------------------------------------------------------------------------------------------------------
# the body: lofted through its stations (subdivided for the sleek), the arches cut, the glass split off


def loft(spec):
    bm = bmesh.new()
    rings = []
    for y, floor, pts, roof in spec["stations"]:
        half = [(0.0, floor)] + list(pts) + [(0.0, roof)]
        m = len(half) - 1
        ring = half[:m] + [half[m]] + [(-x, z) for x, z in reversed(half[1:m])]
        rings.append([bm.verts.new((x, y, z)) for x, z in ring])
    n = len(rings[0])
    m = n // 2
    glass = spec["glass"]
    for i in range(len(rings) - 1):
        a, b = rings[i], rings[i + 1]
        for j in range(n):
            k = (j + 1) % n
            f = bm.faces.new((a[j], b[j], b[k], a[k]))
            band = j if j < m else n - 1 - j
            f.material_index = 1 if (i, band) in glass else 0
    bm.faces.new(rings[0])
    bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if "crease" in spec:
        layer = bm.edges.layers.float.get("crease_edge") or bm.edges.layers.float.new("crease_edge")

        def crease(v1, v2, w):
            e = bm.edges.get((v1, v2))
            if e is not None:
                e[layer] = w

        for i in range(len(rings) - 1):
            for p, w in spec["crease"].items():
                for k in (p, n - p):
                    crease(rings[i][k], rings[i + 1][k], w)
        if "crease_canopy" in spec:
            p, span, w = spec["crease_canopy"]
            for i in span:
                for k in (p, n - p):
                    crease(rings[i][k], rings[i + 1][k], w)
        for ring in (rings[0], rings[-1]):
            for k in range(n):
                crease(ring[k], ring[(k + 1) % n], spec["crease_ends"])
    return bm


def cylinder_x(bm, centre, radius, length, segments=24):
    """A closed cylinder along x."""
    rot = Matrix.Rotation(math.pi / 2, 4, "Y")
    m = Matrix.Translation(Vector(centre)) @ rot
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments, radius1=radius, radius2=radius, depth=length, matrix=m)


def body(spec):
    """The body and its glass as two objects, and the cooked mesh before the split (its arches' faces material 2)."""
    m = mats()
    bm = loft(spec)
    me = bpy.data.meshes.new("loft")
    bm.to_mesh(me)
    bm.free()
    for k in ("paint", "glass", "arch"):
        me.materials.append(m[k])
    ob = bpy.data.objects.new("loft", me)
    bpy.context.scene.collection.objects.link(ob)
    if spec.get("subdivide"):
        sub = ob.modifiers.new("smooth", "SUBSURF")
        sub.levels = sub.render_levels = spec["subdivide"]
    # the arches: a cylinder each side of each axle, from the well's inner wall out past the body (its faces material 2)
    cut = bmesh.new()
    for y, x, r, w, arch in spec["axles"]:
        for side in (-1, 1):
            inner, outer = spec["well"], 1.5
            cylinder_x(cut, (side * (inner + outer) / 2, y, r), arch, outer - inner, 32 if spec.get("subdivide") else 24)
    for f in cut.faces:
        f.material_index = 2
    cme = bpy.data.meshes.new("cutter")
    cut.to_mesh(cme)
    cut.free()
    for k in ("paint", "glass", "arch"):
        cme.materials.append(m[k])
    cutter = bpy.data.objects.new("cutter", cme)
    bpy.context.scene.collection.objects.link(cutter)
    mod = ob.modifiers.new("arches", "BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    dg = bpy.context.evaluated_depsgraph_get()
    cooked = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.objects.remove(cutter, do_unlink=True)
    smooth = bool(spec.get("subdivide"))
    out = {}
    for name, keep in (("body", lambda i: i != 1), ("glass", lambda i: i == 1)):
        b = bmesh.new()
        b.from_mesh(cooked)
        bmesh.ops.delete(b, geom=[f for f in b.faces if not keep(f.material_index)], context="FACES")
        out[name] = bm_object(name, b, m["paint" if name == "body" else "glass"], smooth=smooth)
    out["cooked"] = cooked
    return out


# ---------------------------------------------------------------------------------------------------------------------
# the wheels


def lathe_x(bm, profile, side, segments):
    """Rings about the x axis through (radius, x) profile points (x outward from the car's middle on its side); a radius
    of 0 is the axis itself (a fan)."""
    rings = []
    for r, x in profile:
        if r <= 1e-6:
            rings.append([bm.verts.new((side * x, 0.0, 0.0))])
        else:
            rings.append([bm.verts.new((side * x, r * math.cos(2 * math.pi * k / segments), r * math.sin(2 * math.pi * k / segments))) for k in range(segments)])
    for a, b in zip(rings, rings[1:]):
        for k in range(segments):
            k2 = (k + 1) % segments
            if len(a) == 1:
                bm.faces.new((a[0], b[k], b[k2]))
            elif len(b) == 1:
                bm.faces.new((a[k], b[0], a[k2]))
            else:
                bm.faces.new((a[k], b[k], b[k2], a[k2]))


def wheel(name, side, centre, r, w, style="spokes", hub=0.055):
    m = mats()
    # the tyre: the inner face, the tread with its shoulders, the outer wall, a recess round the rim's face
    bm = bmesh.new()
    seg = 28 if style == "disc" else 20
    lathe_x(bm, [(0.0, -w / 2), (r - 0.035, -w / 2), (r, -w / 2 + 0.035), (r, w / 2 - 0.035), (r - 0.035, w / 2), (r * 0.72, w / 2), (r * 0.70, w / 2 - 0.05)], side, seg)
    tyre = bm_object(f"wheel_{name}", bm, m["tyre"], location=centre)
    bm = bmesh.new()
    face = w / 2 - 0.05
    if style == "spokes":
        # the rim's face: a disc in the recess, five spokes and a hub standing out of it
        lathe_x(bm, [(0.0, face), (r * 0.70, face)], side, seg)
        for k in range(5):
            a = 2 * math.pi * k / 5 + math.pi / 2
            mid = (hub + r * 0.68) / 2
            box(bm, (side * (face + 0.012), mid * math.cos(a), mid * math.sin(a)), (0.024, r * 0.68 - hub, 0.05), Matrix.Rotation(a, 3, "X"))
        hb = bmesh.new()
        lathe_x(hb, [(0.0, face + 0.04), (hub, face + 0.04), (hub, face)], side, 8)
    else:
        # (the sleek's) a closed disc, dished, with a raised ring near its edge and a small hub: the ring's edges glow
        lathe_x(bm, [(0.0, face + 0.02), (r * 0.20, face + 0.02), (r * 0.26, face), (r * 0.70, face)], side, seg)
        # ten turbine blades from the hub out to the ring, each turned a little out of the wheel's plane
        for k in range(10):
            a = 2 * math.pi * k / 10
            mid = r * 0.41
            box(bm, (side * (face + 0.012), mid * math.cos(a), mid * math.sin(a)), (0.022, r * 0.30, 0.028), Matrix.Rotation(a, 3, "X") @ Matrix.Rotation(math.radians(side * 28), 3, "Z"))
        # the centre-lock nut
        nut = Matrix.Translation((side * (face + 0.03), 0.0, 0.0)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.045, radius2=0.04, depth=0.03, matrix=nut)
        hb = bmesh.new()
        lathe_x(hb, [(r * 0.62, face), (r * 0.62, face + 0.022), (r * 0.56, face + 0.022), (r * 0.56, face)], side, seg)
    tmp = bpy.data.meshes.new("hub")
    hb.to_mesh(tmp)
    hb.free()
    bm.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)
    bm_object(f"rim_{name}", bm, m["rim"], parent=tyre)
    return tyre


def wheels(spec, style="spokes"):
    for (y, x, r, w, _arch), axle in zip(spec["axles"], ("f", "r")):
        for side, s in ((-1, "l"), (1, "r")):
            wheel(f"{axle}{s}", side, (side * x, y, r), r, w, style)


# ---------------------------------------------------------------------------------------------------------------------
# the details, car by car


def rect(x0, y0, x1, y1):
    return [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]


def hero_details(spec, parts):
    m = mats()
    bvh = body_bvh(parts["body"])
    # the seams: the doors' cuts, the pop-up headlights' lids, the luggage lid, the engine cover, the fuel filler
    paths = []
    for side in (-1, 1):
        paths += [("side", [(0.93, 0.31), (0.93, 0.78)], side, 0.85), ("side", [(-0.18, 0.31), (-0.18, 0.80)], side, 0.85)]
        paths += [("top", rect(side * 0.40, 1.97, side * 0.84, 1.58), 1, 0)]
    paths += [("top", [(-0.30, 2.04), (0.30, 2.04), (0.34, 1.14), (-0.34, 1.14), (-0.30, 2.04)], 1, 0)]
    paths += [("top", rect(-0.52, -1.56, 0.52, -1.92), 1, 0), ("top", [(0.0, -1.56), (0.0, -1.92)], 1, 0)]
    paths += [("side", [(-1.02, 0.74), (-1.12, 0.74), (-1.12, 0.82), (-1.02, 0.82), (-1.02, 0.74)], 1, 0.85)]
    seams(bvh, paths)
    trim = bmesh.new()

    def strakes(side):
        # the side strakes, ahead of the rear arch (the 80s' best-known flank)
        for k in range(5):
            box(trim, (side * 0.985, -0.60, 0.36 + k * 0.065), (0.05, 0.64, 0.028))

    mirrored(strakes)

    def mirror(side):
        box(trim, (side * 0.97, 0.46, 0.89), (0.05, 0.17, 0.09))
        box(trim, (side * 0.91, 0.48, 0.855), (0.10, 0.05, 0.03))
        # a door handle's recess, at the door's rear top
        box(trim, (side * 0.935, -0.08, 0.76), (0.03, 0.12, 0.025))

    mirrored(mirror)
    # the wing on its two struts, with end plates
    tilt = Matrix.Rotation(math.radians(-7), 3, "X")
    box(trim, (0.0, -2.00, 1.13), (1.86, 0.38, 0.045), tilt)
    box(trim, (0.0, -1.83, 1.155), (1.80, 0.04, 0.03), tilt)
    for side in (-1, 1):
        box(trim, (side * 0.60, -1.96, 1.01), (0.045, 0.18, 0.22))
        box(trim, (side * 0.94, -2.00, 1.10), (0.025, 0.44, 0.16))
    # louvres over the rear window: slats across, on the window's slope
    y0, z0, y1, z1 = -0.84, 1.09, -1.46, 0.93
    slope = math.atan2(z0 - z1, y0 - y1)
    for k in range(7):
        t = (k + 0.5) / 7
        box(trim, (0.0, y0 + (y1 - y0) * t, z0 + (z1 - z0) * t + 0.022), (1.06, 0.07, 0.016), Matrix.Rotation(slope + math.radians(10), 3, "X"))
    # the splitter under the nose with a slot across the nose, the diffuser's fins under the tail
    box(trim, (0.0, 2.16, 0.18), (1.56, 0.22, 0.04))
    box(trim, (0.0, 2.255, 0.36), (0.80, 0.02, 0.05))
    box(trim, (0.0, -2.12, 0.22), (1.52, 0.26, 0.05))
    for k in range(5):
        box(trim, (-0.56 + k * 0.28, -2.14, 0.30), (0.02, 0.24, 0.12))
    # the tail: a black panel between the lamps with the plate's recess, slats across the grille under it
    box(trim, (0.0, -2.232, 0.645), (0.72, 0.025, 0.10))
    box(trim, (0.0, -2.24, 0.52), (0.52, 0.03, 0.11))
    for k in range(3):
        box(trim, (0.0, -2.235, 0.40 + k * 0.045), (1.56, 0.03, 0.02))
    # four exhausts, two a side under the lamps
    for x in (-0.74, -0.60, 0.60, 0.74):
        b = bmesh.new()
        bmesh.ops.create_cone(b, cap_ends=False, segments=12, radius1=0.045, radius2=0.045, depth=0.12, matrix=Matrix.Translation((x, -2.24, 0.31)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
        tmp = bpy.data.meshes.new("pipe")
        b.to_mesh(tmp)
        b.free()
        trim.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    bm_object("trim", trim, m["trim"])
    # the lamps: two slits of headlights with an indicator beside each; the tail's red blocks with their indicators inside
    head, amber, tail, bar = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
    for side in (-1, 1):
        box(head, (side * 0.50, 2.26, 0.44), (0.36, 0.03, 0.065))
        box(amber, (side * 0.75, 2.255, 0.44), (0.09, 0.03, 0.065))
        box(tail, (side * 0.68, -2.235, 0.645), (0.38, 0.03, 0.08))
        box(amber, (side * 0.43, -2.235, 0.645), (0.11, 0.03, 0.08))
    bm_object("light_head", head, m["head"])
    bm_object("light_amber", amber, m["amber"])
    bm_object("light_tail", tail, m["tail"])
    # the kick's light: the bar across the nose and the exhausts' glow
    box(bar, (0.0, 2.262, 0.30), (1.30, 0.025, 0.03))
    for x in (-0.74, -0.60, 0.60, 0.74):
        bmesh.ops.create_circle(bar, cap_ends=True, segments=12, radius=0.036, matrix=Matrix.Translation((x, -2.27, 0.31)) @ Matrix.Rotation(math.pi / 2, 4, "X"))
    bm_object("light_bar", bar, m["bar"], normals=False)


def belt_at(y):
    """The sleek's beltline height at y (its stations' table)."""
    pts = sorted((s[0], s[2]) for s in SLEEK)
    for (y0, z0), (y1, z1) in zip(pts, pts[1:]):
        if y0 <= y <= y1:
            return z0 + (z1 - z0) * (y - y0) / (y1 - y0)
    return pts[0][1] if y < pts[0][0] else pts[-1][1]


def sleek_details(spec, parts):
    m = mats()
    bvh = body_bvh(parts["body"])
    lines = bmesh.new()
    # the beltline, nose to tail (broken by the arches, whose rims carry it on)
    belt = [(y / 100.0, belt_at(y / 100.0) - 0.012) for y in range(224, -234, -6)]
    for side in (-1, 1):
        for run in project(bvh, belt, "side", side, reach=0.86, step=0.025):
            tube(lines, run, 0.018, 0.006)
    # the canopy's outline: the glass's own edge
    g = bmesh.new()
    g.from_mesh(parts["glass"].data)
    g.normal_update()
    for run in chains(g, lambda e: e.is_boundary):
        tube(lines, run, 0.022, 0.007)
    g.free()
    # the arches' rims: where the body meets the arches' cut
    c = bmesh.new()
    c.from_mesh(parts["cooked"])
    c.normal_update()

    def rim(e):
        mats_ = {f.material_index for f in e.link_faces}
        return len(e.link_faces) == 2 and 2 in mats_ and len(mats_) == 2

    for run in chains(c, rim):
        tube(lines, run, 0.02, 0.006)
    c.free()
    # a spine down the rear deck from the canopy to the tail
    for run in project(bvh, [(0.0, -1.34), (0.0, -2.30)], "top", step=0.025):
        tube(lines, run, 0.014, 0.005)
    bm_object("light_line", lines, m["line"], normals=False)

    # the seams: the doors' shut lines and handles, the bonnet, the engine cover, the fuel filler
    paths = []
    for side in (-1, 1):
        paths += [("side", [(0.98, 0.24), (0.98, 0.80)], side, 0.84), ("side", [(-0.34, 0.24), (-0.34, 0.80)], side, 0.84)]
        paths += [("side", [(0.98, 0.245), (-0.34, 0.245)], side, 0.84)]
        paths += [("side", rect(-0.12, 0.625, -0.27, 0.655), side, 0.84)]
    paths += [("top", [(-0.44, 2.17), (0.44, 2.17), (0.60, 1.08), (-0.60, 1.08), (-0.44, 2.17)], 1, 0)]
    paths += [("top", [(-0.54, -1.38), (0.54, -1.38), (0.60, -2.20), (-0.60, -2.20), (-0.54, -1.38)], 1, 0)]
    paths += [("top", rect(0.62, -1.00, 0.74, -1.12), 1, 0)]
    seams(bvh, paths)

    trim, head, tail, amber, bar = (bmesh.new() for _ in range(5))
    for side in (-1, 1):
        sx = lambda pts: [(side * x, y) for x, y in pts]
        # the side intake behind the door: a black inset narrowing forward, three fins across it
        quad = [(-0.42, 0.50), (-0.95, 0.535), (-0.95, 0.30), (-0.62, 0.285)]
        patch(trim, bvh, "side", quad, side, n=(10, 4), reach=0.8)
        for v in (0.27, 0.52, 0.77):
            for run in project(bvh, [lerp2(quad[0], quad[3], v), lerp2(quad[1], quad[2], v)], "side", side, reach=0.8, step=0.02):
                tube(trim, run, 0.016, 0.016, lift=0.004)
        # the sill's blade between the arches
        for run in project(bvh, [(1.04, 0.205), (-1.04, 0.205)], "side", side, reach=0.8, step=0.03):
            tube(trim, run, 0.05, 0.024)
        # the mirror: a teardrop on a stalk from the door's top
        mirror = Matrix.Translation((side * 1.0, 0.74, 0.865)) @ Matrix.Diagonal((0.075, 0.085, 0.045, 1.0))
        bmesh.ops.create_uvsphere(trim, u_segments=12, v_segments=8, radius=1.0, matrix=mirror)
        rod(trim, (side * 0.82, 0.80, 0.775), (side * 0.96, 0.75, 0.85), 0.024, 0.016)
        # two vents in the bonnet, four fins across each
        vent = sx([(0.14, 1.80), (0.44, 1.76), (0.46, 1.50), (0.16, 1.53)])
        patch(trim, bvh, "top", vent, n=(6, 4))
        for v in (0.2, 0.4, 0.6, 0.8):
            for run in project(bvh, [lerp2(vent[0], vent[1], v), lerp2(vent[3], vent[2], v)], "top", step=0.02):
                tube(trim, run, 0.014, 0.014, lift=0.004)
        # the engine cover's grille each side of the spine, louvres across it
        grille = sx([(0.06, -1.44), (0.48, -1.44), (0.50, -2.10), (0.06, -2.10)])
        patch(trim, bvh, "top", grille, n=(4, 8))
        for k in range(7):
            y = -1.50 - k * 0.095
            for run in project(bvh, [(side * 0.07, y), (side * 0.48, y)], "top", step=0.02):
                tube(trim, run, 0.028, 0.012, lift=0.004)
        # the headlight's pod over the strip, two projector lamps in it
        pod = sx([(0.30, 0.40), (0.80, 0.42), (0.78, 0.335), (0.30, 0.33)])
        patch(trim, bvh, "front", pod, n=(8, 3))
        for x in (0.45, 0.62):
            dot(head, bvh, (side * x, 0.368), "front", 0.026, lift=0.006)
        # the brake ducts at the nose's corners
        duct = sx([(0.56, 0.245), (0.80, 0.25), (0.78, 0.19), (0.56, 0.19)])
        patch(trim, bvh, "front", duct, n=(6, 2))
        # the exhausts: two pipes from the tail panel, glowing inside on the kick
        hit = cast(bvh, (side * 0.24, 0.31), "back")
        if hit:
            y0 = hit[0].y
            pipe = Matrix.Translation((side * 0.24, y0 - 0.03, 0.31)) @ Matrix.Rotation(math.pi / 2, 4, "X")
            bmesh.ops.create_cone(trim, cap_ends=False, segments=14, radius1=0.055, radius2=0.055, depth=0.12, matrix=pipe)
            disc = Matrix.Translation((side * 0.24, y0 - 0.07, 0.31)) @ Matrix.Rotation(math.pi / 2, 4, "X")
            bmesh.ops.create_circle(bar, cap_ends=True, segments=14, radius=0.045, matrix=disc)
    # the nose's intake under the headlight strip: black, two fins, the kick's light across it
    intake = [(-0.50, 0.268), (0.50, 0.268), (0.46, 0.198), (-0.46, 0.198)]
    patch(trim, bvh, "front", intake, n=(12, 2))
    for z in (0.215, 0.25):
        for run in project(bvh, [(-0.47, z), (0.47, z)], "front", step=0.02):
            tube(trim, run, 0.01, 0.012, lift=0.004)
    for run in project(bvh, [(-0.40, 0.232), (0.40, 0.232)], "front", step=0.02):
        tube(bar, run, 0.012, 0.006, lift=0.005)
    # the tail: a black panel under the lamps, the plate's recess in it, a ducktail's lip over them
    patch(trim, bvh, "back", [(-0.80, 0.53), (0.80, 0.53), (0.74, 0.27), (-0.74, 0.27)], n=(12, 4))
    patch(trim, bvh, "back", [(-0.26, 0.50), (0.26, 0.50), (0.26, 0.385), (-0.26, 0.385)], n=(4, 2), lift=0.007)
    for run in project(bvh, [(-0.74, 0.735), (0.74, 0.735)], "back", step=0.02):
        tube(trim, run, 0.06, 0.03)
    # the splitter and the diffuser's fins
    box(trim, (0.0, 2.20, 0.17), (1.40, 0.26, 0.035))
    box(trim, (0.0, -2.20, 0.21), (1.50, 0.30, 0.04))
    for k in range(7):
        box(trim, (-0.60 + k * 0.20, -2.22, 0.28), (0.015, 0.26, 0.12))
    bm_object("trim", trim, m["trim"], normals=False)
    # the lamps: a strip of headlight across the nose (and the projectors over it), a strip of tail light across the back
    for run in project(bvh, [(-0.64, 0.31), (0.64, 0.31)], "front", step=0.02):
        tube(head, run, 0.035, 0.008)
    for run in project(bvh, [(-0.86, 0.60), (0.86, 0.60)], "back", step=0.02):
        tube(tail, run, 0.04, 0.008)
    for side in (-1, 1):
        for run in project(bvh, [(side * 0.68, 0.27), (side * 0.80, 0.27)], "front", step=0.02):
            tube(amber, run, 0.022, 0.006)
    bm_object("light_head", head, m["head"], normals=False)
    bm_object("light_tail", tail, m["tail"], normals=False)
    bm_object("light_amber", amber, m["amber"], normals=False)
    bm_object("light_bar", bar, m["bar"], normals=False)


# ---------------------------------------------------------------------------------------------------------------------
# the traffic (2026-12-17; the owner: "none of them should be as COOL as the main car, but they should look better than
# they do, and having some optional things that can be mixed and matched will make a big difference. one thing we can
# include is just different size/shape headlights and tail lights"): seven bodies, each lofted as the heroes are and
# subdivided once with its design lines creased (the sill, the beltline, the window line, the roof's edge: smooth panels,
# crisp edges), its grille, bumpers, plates, mirrors and handles; and on each its options, all in the one file, every
# option its own objects named `<part>_o<id>` (`light_head_o3`, `trim_o3`, `rim_fl_o12`): the page shows each car its own
# few by a mask (models.ts, city.ts's Traffic). The ids are the page's too (models.ts, OPTION): one of each of the lamps'
# and the wheels' groups, at most one on the roof, the rest each by its own chance.

OPT = {
    # the headlights: a rectangle each side, two rounds each side, a slit with a running light down its end, a bar across
    # with a lamp under each end, one big round each side
    "head_rect": 1, "head_twin": 2, "head_slit": 3, "head_bar": 4, "head_round": 5,
    # the tail lights: a block each side, a bar across, a strip up each corner, two rounds each side, a hook each side
    "tail_rect": 6, "tail_bar": 7, "tail_strip": 8, "tail_twin": 9, "tail_hook": 10,
    # the wheels: five spokes, ten thin spokes in a lip, a hubcap, a steel wheel
    "rim_spokes": 11, "rim_mesh": 12, "rim_disc": 13, "rim_steel": 14,
    # on the roof (one at most): rails, a taxi's sign, a roof box, a ladder rack
    "roof_rails": 15, "roof_taxi": 16, "roof_box": 17, "roof_ladder": 18,
    # each on its own: a spoiler, a push bar, a pinstripe down each side, a sunroof, marker lamps on the cab
    "spoiler": 19, "push_bar": 20, "stripe": 21, "sunroof": 22, "markers": 23,
}

# Each car: its stations and glass as the heroes' (above), and
#   subdivide, crease, crease_ends   the subdivision (once) and the loops kept sharp (by their P index)
#   head, tail     the lamps' zone on the nose / the tail: its middle's height z, the middle of each side's lamp x, the
#                  widest a lamp may be w; `plane` a flat face at that y to put them on (the truck's bumper), not the body
#   grille         (z, half width, height);  bumper (front z, back z);  plate (front z, back z)
#   roof           (y0, y1) the roof's length;  belt the beltline's height (the pinstripe);  mirror (y, z, x)
#   heads, tails, rims, extras   the options it has (OPT's names)
CREASE = {1: 1.0, 3: 0.45, 5: 1.0, 6: 0.75}

TRAFFIC = {
    "hatch": {
        "stations": [
            (1.95, 0.27, [(0.76, 0.27), (0.80, 0.33), (0.82, 0.60), (0.80, 0.70), (0.68, 0.72), (0.56, 0.725), (0.46, 0.73)], 0.735),
            (1.80, 0.22, [(0.82, 0.22), (0.85, 0.30), (0.85, 0.65), (0.84, 0.79), (0.74, 0.80), (0.62, 0.81), (0.52, 0.815)], 0.82),
            (1.02, 0.21, [(0.83, 0.21), (0.86, 0.30), (0.86, 0.72), (0.85, 0.90), (0.78, 0.92), (0.74, 0.93), (0.64, 0.94)], 0.95),
            (0.28, 0.21, [(0.83, 0.21), (0.86, 0.30), (0.86, 0.75), (0.85, 0.95), (0.80, 0.97), (0.64, 1.44), (0.56, 1.46)], 1.48),
            (-1.46, 0.21, [(0.83, 0.21), (0.86, 0.30), (0.86, 0.77), (0.85, 0.97), (0.80, 0.99), (0.64, 1.42), (0.56, 1.44)], 1.45),
            (-1.80, 0.22, [(0.82, 0.22), (0.85, 0.30), (0.85, 0.76), (0.84, 0.96), (0.78, 0.98), (0.68, 1.00), (0.58, 1.005)], 1.01),
            (-1.95, 0.27, [(0.78, 0.27), (0.82, 0.33), (0.83, 0.72), (0.81, 0.92), (0.74, 0.93), (0.64, 0.935), (0.56, 0.94)], 0.945),
        ],
        "glass": {(2, 5), (2, 7), (3, 5), (4, 7)},
        "axles": [(1.25, 0.74, 0.31, 0.22, 0.36), (-1.22, 0.74, 0.31, 0.22, 0.36)],
        "well": 0.42, "doors": [0.86, -0.56], "door_top": 0.92,
        "head": {"z": 0.60, "x": 0.50, "w": 0.30}, "tail": {"z": 0.80, "x": 0.56, "w": 0.28},
        "grille": (0.58, 0.22, 0.10), "bumper": (0.34, 0.36), "plate": (0.42, 0.56),
        "roof": (0.10, -1.30), "belt": 0.80, "mirror": (0.84, 0.97, 0.88),
        "spoiler": ("roof", -1.50, 1.44),
        "heads": ["head_rect", "head_twin", "head_slit", "head_round"], "tails": ["tail_rect", "tail_bar", "tail_strip", "tail_hook"],
        "rims": ["rim_spokes", "rim_mesh", "rim_disc"], "extras": ["roof_rails", "roof_taxi", "spoiler", "stripe", "sunroof"],
    },
    "sedan": {
        "stations": [
            (2.30, 0.27, [(0.80, 0.27), (0.84, 0.33), (0.86, 0.60), (0.84, 0.70), (0.72, 0.72), (0.60, 0.725), (0.50, 0.73)], 0.735),
            (2.14, 0.22, [(0.86, 0.22), (0.89, 0.30), (0.90, 0.66), (0.89, 0.79), (0.78, 0.80), (0.66, 0.81), (0.56, 0.815)], 0.82),
            (1.02, 0.21, [(0.87, 0.21), (0.90, 0.30), (0.90, 0.72), (0.88, 0.89), (0.80, 0.90), (0.76, 0.92), (0.66, 0.93)], 0.94),
            (0.34, 0.21, [(0.87, 0.21), (0.90, 0.30), (0.90, 0.74), (0.88, 0.92), (0.83, 0.94), (0.68, 1.37), (0.60, 1.39)], 1.41),
            (-0.86, 0.21, [(0.87, 0.21), (0.90, 0.30), (0.90, 0.75), (0.88, 0.93), (0.83, 0.95), (0.68, 1.36), (0.60, 1.38)], 1.40),
            (-1.56, 0.21, [(0.87, 0.21), (0.90, 0.30), (0.90, 0.76), (0.88, 0.95), (0.80, 0.97), (0.74, 0.98), (0.64, 0.99)], 1.00),
            (-2.16, 0.22, [(0.86, 0.22), (0.89, 0.30), (0.89, 0.75), (0.87, 0.95), (0.78, 0.965), (0.68, 0.97), (0.58, 0.975)], 0.98),
            (-2.30, 0.27, [(0.82, 0.27), (0.85, 0.33), (0.86, 0.70), (0.84, 0.90), (0.74, 0.91), (0.64, 0.915), (0.54, 0.92)], 0.925),
        ],
        "glass": {(2, 5), (2, 7), (3, 5), (4, 5), (4, 7)},
        "axles": [(1.42, 0.78, 0.33, 0.24, 0.38), (-1.36, 0.78, 0.33, 0.24, 0.38)],
        "well": 0.45, "doors": [1.00, -0.08, -0.96], "door_top": 0.88,
        "head": {"z": 0.60, "x": 0.53, "w": 0.34}, "tail": {"z": 0.80, "x": 0.58, "w": 0.32},
        "grille": (0.58, 0.26, 0.10), "bumper": (0.35, 0.37), "plate": (0.42, 0.58),
        "roof": (0.20, -0.72), "belt": 0.80, "mirror": (0.90, 0.95, 0.90),
        "spoiler": ("boot", -2.02, 0.98),
        "heads": ["head_rect", "head_twin", "head_slit", "head_bar", "head_round"], "tails": ["tail_rect", "tail_bar", "tail_twin", "tail_hook"],
        "rims": ["rim_spokes", "rim_mesh", "rim_disc"], "extras": ["roof_rails", "roof_taxi", "spoiler", "stripe", "sunroof"],
    },
    "coupe": {
        "stations": [
            (2.20, 0.24, [(0.78, 0.24), (0.84, 0.30), (0.86, 0.50), (0.82, 0.60), (0.70, 0.62), (0.58, 0.625), (0.48, 0.63)], 0.635),
            (2.02, 0.19, [(0.86, 0.19), (0.90, 0.27), (0.91, 0.56), (0.88, 0.70), (0.76, 0.71), (0.64, 0.72), (0.54, 0.725)], 0.73),
            (0.62, 0.18, [(0.88, 0.18), (0.91, 0.27), (0.92, 0.64), (0.89, 0.82), (0.82, 0.83), (0.78, 0.85), (0.68, 0.86)], 0.87),
            (-0.18, 0.18, [(0.88, 0.18), (0.91, 0.27), (0.92, 0.66), (0.89, 0.84), (0.84, 0.86), (0.68, 1.22), (0.58, 1.245)], 1.27),
            (-0.78, 0.18, [(0.88, 0.18), (0.91, 0.27), (0.93, 0.68), (0.90, 0.86), (0.85, 0.88), (0.68, 1.20), (0.58, 1.225)], 1.245),
            (-1.92, 0.19, [(0.88, 0.19), (0.91, 0.28), (0.92, 0.70), (0.89, 0.88), (0.80, 0.90), (0.72, 0.91), (0.62, 0.915)], 0.92),
            (-2.20, 0.24, [(0.82, 0.24), (0.87, 0.32), (0.88, 0.68), (0.85, 0.86), (0.76, 0.875), (0.66, 0.88), (0.56, 0.885)], 0.89),
        ],
        "glass": {(2, 5), (2, 7), (3, 5), (4, 5), (4, 7)},
        "axles": [(1.38, 0.80, 0.33, 0.25, 0.38), (-1.40, 0.81, 0.34, 0.27, 0.39)],
        "well": 0.46, "doors": [0.92, -0.58], "door_top": 0.84,
        "head": {"z": 0.52, "x": 0.54, "w": 0.32}, "tail": {"z": 0.76, "x": 0.58, "w": 0.34},
        "grille": (0.40, 0.30, 0.08), "bumper": (0.30, 0.34), "plate": (0.36, 0.55),
        "roof": (-0.20, -0.80), "belt": 0.70, "mirror": (0.50, 0.86, 0.92),
        "spoiler": ("boot", -2.02, 0.92),
        "heads": ["head_rect", "head_slit", "head_bar", "head_round"], "tails": ["tail_rect", "tail_bar", "tail_hook"],
        "rims": ["rim_spokes", "rim_mesh", "rim_disc"], "extras": ["spoiler", "stripe", "sunroof"],
    },
    "suv": {
        "stations": [
            (2.35, 0.40, [(0.84, 0.40), (0.88, 0.46), (0.90, 0.80), (0.88, 0.92), (0.76, 0.94), (0.64, 0.945), (0.54, 0.95)], 0.955),
            (2.18, 0.34, [(0.92, 0.34), (0.95, 0.44), (0.96, 0.88), (0.95, 1.02), (0.86, 1.04), (0.74, 1.05), (0.64, 1.055)], 1.06),
            (1.25, 0.33, [(0.93, 0.33), (0.96, 0.44), (0.97, 0.96), (0.96, 1.10), (0.90, 1.12), (0.86, 1.13), (0.76, 1.14)], 1.15),
            (0.45, 0.33, [(0.93, 0.33), (0.96, 0.44), (0.97, 1.00), (0.96, 1.14), (0.92, 1.16), (0.82, 1.70), (0.74, 1.73)], 1.75),
            (-1.95, 0.33, [(0.93, 0.33), (0.96, 0.44), (0.97, 1.01), (0.96, 1.15), (0.92, 1.17), (0.82, 1.69), (0.74, 1.72)], 1.74),
            (-2.24, 0.34, [(0.92, 0.34), (0.95, 0.44), (0.96, 1.00), (0.95, 1.14), (0.91, 1.16), (0.82, 1.64), (0.74, 1.66)], 1.68),
            (-2.36, 0.40, [(0.88, 0.40), (0.92, 0.46), (0.93, 0.98), (0.92, 1.08), (0.88, 1.10), (0.78, 1.11), (0.68, 1.115)], 1.12),
        ],
        "glass": {(2, 5), (2, 7), (3, 5), (5, 7)},
        "axles": [(1.50, 0.82, 0.38, 0.27, 0.43), (-1.45, 0.82, 0.38, 0.27, 0.43)],
        "well": 0.50, "doors": [1.22, 0.30, -0.80], "door_top": 1.14,
        "head": {"z": 0.84, "x": 0.58, "w": 0.32}, "tail": {"z": 0.96, "x": 0.70, "w": 0.22},
        "grille": (0.76, 0.32, 0.16), "bumper": (0.48, 0.50), "plate": (0.60, 0.70),
        "roof": (0.20, -1.80), "belt": 1.02, "mirror": (1.10, 1.16, 0.98),
        "heads": ["head_rect", "head_twin", "head_slit", "head_bar"], "tails": ["tail_rect", "tail_bar", "tail_strip", "tail_twin"],
        "rims": ["rim_spokes", "rim_mesh", "rim_steel"], "extras": ["roof_rails", "roof_box", "push_bar", "sunroof"],
    },
    "pickup": {
        "stations": [
            (2.65, 0.42, [(0.86, 0.42), (0.90, 0.48), (0.92, 0.90), (0.90, 1.04), (0.78, 1.06), (0.66, 1.065), (0.56, 1.07)], 1.075),
            (2.48, 0.36, [(0.94, 0.36), (0.97, 0.46), (0.98, 0.98), (0.97, 1.12), (0.88, 1.14), (0.76, 1.15), (0.66, 1.155)], 1.16),
            (1.35, 0.35, [(0.95, 0.35), (0.98, 0.46), (0.98, 1.04), (0.97, 1.18), (0.92, 1.20), (0.88, 1.21), (0.78, 1.22)], 1.23),
            (0.62, 0.35, [(0.95, 0.35), (0.98, 0.46), (0.98, 1.06), (0.97, 1.20), (0.93, 1.22), (0.84, 1.80), (0.76, 1.83)], 1.85),
            (-0.60, 0.35, [(0.95, 0.35), (0.98, 0.46), (0.98, 1.07), (0.97, 1.21), (0.93, 1.23), (0.84, 1.80), (0.76, 1.83)], 1.85),
            (-0.72, 0.35, [(0.95, 0.35), (0.98, 0.46), (0.98, 1.08), (0.97, 1.21), (0.93, 1.23), (0.90, 1.235), (0.80, 1.24)], 1.245),
            (-2.50, 0.36, [(0.95, 0.36), (0.98, 0.46), (0.98, 1.08), (0.97, 1.21), (0.93, 1.23), (0.90, 1.235), (0.80, 1.24)], 1.245),
            (-2.65, 0.42, [(0.90, 0.42), (0.94, 0.48), (0.95, 1.04), (0.94, 1.18), (0.90, 1.19), (0.84, 1.195), (0.74, 1.20)], 1.21),
        ],
        "glass": {(2, 5), (2, 7), (3, 5), (4, 7)},
        "axles": [(1.72, 0.86, 0.39, 0.28, 0.45), (-1.62, 0.86, 0.39, 0.28, 0.45)],
        "well": 0.52, "doors": [1.30, 0.32, -0.62], "door_top": 1.20,
        "head": {"z": 0.94, "x": 0.62, "w": 0.32}, "tail": {"z": 0.98, "x": 0.82, "w": 0.14},
        "grille": (0.88, 0.40, 0.20), "bumper": (0.52, 0.52), "plate": (0.64, 0.72),
        "roof": (0.40, -0.45), "belt": 1.08, "mirror": (1.20, 1.25, 1.02),
        "ladder": "bed", "markers": (0.55, 1.85, 3),
        "heads": ["head_rect", "head_twin", "head_round"], "tails": ["tail_rect", "tail_strip", "tail_twin"],
        "rims": ["rim_spokes", "rim_mesh", "rim_steel"], "extras": ["roof_rails", "roof_ladder", "push_bar", "markers"],
    },
    "van": {
        "stations": [
            (2.40, 0.30, [(0.86, 0.30), (0.90, 0.36), (0.92, 0.70), (0.90, 0.80), (0.78, 0.82), (0.66, 0.83), (0.56, 0.835)], 0.84),
            (2.18, 0.26, [(0.92, 0.26), (0.95, 0.34), (0.95, 0.76), (0.94, 0.96), (0.86, 0.98), (0.76, 1.00), (0.66, 1.01)], 1.02),
            (1.70, 0.25, [(0.93, 0.25), (0.96, 0.34), (0.96, 0.80), (0.95, 1.06), (0.90, 1.08), (0.85, 1.09), (0.76, 1.10)], 1.11),
            (1.02, 0.25, [(0.93, 0.25), (0.96, 0.34), (0.96, 0.84), (0.95, 1.10), (0.93, 1.12), (0.87, 1.95), (0.80, 1.98)], 2.00),
            (0.30, 0.25, [(0.93, 0.25), (0.96, 0.34), (0.96, 0.84), (0.95, 1.10), (0.93, 1.12), (0.88, 1.95), (0.81, 1.98)], 2.00),
            (-2.24, 0.25, [(0.93, 0.25), (0.96, 0.34), (0.96, 0.85), (0.95, 1.11), (0.93, 1.13), (0.89, 1.95), (0.82, 1.98)], 2.00),
            (-2.40, 0.30, [(0.90, 0.30), (0.93, 0.36), (0.94, 0.85), (0.93, 1.10), (0.91, 1.12), (0.87, 1.93), (0.80, 1.96)], 1.98),
        ],
        "glass": {(2, 5), (2, 7), (3, 5)},
        "axles": [(1.55, 0.84, 0.34, 0.24, 0.39), (-1.50, 0.84, 0.34, 0.24, 0.39)],
        "well": 0.48, "doors": [1.12, 0.32], "door_top": 1.90,
        "head": {"z": 0.72, "x": 0.58, "w": 0.30}, "tail": {"z": 1.00, "x": 0.82, "w": 0.14},
        "grille": (0.70, 0.30, 0.12), "bumper": (0.40, 0.40), "plate": (0.52, 0.56),
        "roof": (0.85, -2.10), "belt": 1.04, "mirror": (1.20, 1.18, 1.00),
        "ladder": "roof", "markers": (1.02, 2.00, 3),
        "heads": ["head_rect", "head_twin", "head_slit"], "tails": ["tail_rect", "tail_strip", "tail_twin"],
        "rims": ["rim_disc", "rim_steel"], "extras": ["roof_rails", "roof_ladder", "push_bar", "stripe", "markers"],
    },
    "truck": {
        # (a box truck: the cab lofted, the box and the chassis behind it made apart)
        "stations": [
            (3.50, 0.50, [(1.04, 0.50), (1.09, 0.56), (1.11, 1.00), (1.10, 1.22), (1.00, 1.26), (0.88, 1.28), (0.78, 1.29)], 1.30),
            (3.36, 0.46, [(1.12, 0.46), (1.16, 0.55), (1.18, 1.10), (1.17, 1.36), (1.10, 1.42), (0.98, 1.45), (0.88, 1.47)], 1.48),
            (3.00, 0.46, [(1.13, 0.46), (1.17, 0.55), (1.19, 1.20), (1.18, 1.62), (1.15, 1.70), (1.06, 2.52), (0.98, 2.56)], 2.58),
            (2.10, 0.46, [(1.13, 0.46), (1.17, 0.55), (1.19, 1.21), (1.18, 1.63), (1.15, 1.71), (1.06, 2.53), (0.98, 2.57)], 2.59),
            (1.42, 0.46, [(1.13, 0.46), (1.17, 0.55), (1.19, 1.22), (1.18, 1.64), (1.15, 1.72), (1.06, 2.54), (0.98, 2.58)], 2.60),
            (1.30, 0.50, [(1.08, 0.50), (1.12, 0.56), (1.13, 1.22), (1.12, 1.62), (1.09, 1.70), (1.00, 2.48), (0.92, 2.52)], 2.54),
        ],
        "glass": {(1, 5), (1, 7), (2, 5)},
        "axles": [(2.62, 0.92, 0.46, 0.32, 0.52), (-2.30, 0.92, 0.46, 0.36, 0.52)],
        "well": 0.62, "doors": [2.98, 1.62], "door_top": 2.50,
        "head": {"z": 0.98, "x": 0.80, "w": 0.32}, "tail": {"z": 0.72, "x": 0.92, "w": 0.24, "plane": -3.62},
        "grille": (1.05, 0.52, 0.32), "bumper": (0.62, 0.62), "plate": (0.62, 0.72),
        "roof": (2.90, 1.50), "belt": 1.30, "mirror": (3.05, 1.95, 1.30),
        "box": (1.22, -3.50, 1.20, 0.98, 3.30), "markers": (2.92, 2.60, 5),
        "heads": ["head_rect", "head_round"], "tails": ["tail_rect", "tail_twin"],
        "rims": ["rim_steel"], "extras": ["markers"],
    },
}


class Parts:
    """A traffic car's pieces as they are made: a bmesh for each (part, option); `done` writes each as its object."""

    NAMES = {"trim": "trim", "seam": "seam", "glass": "glass", "head": "light_head", "tail": "light_tail",
             "amber": "light_amber", "plate": "light_plate", "sign": "light_sign"}

    def __init__(self):
        self.bms = {}

    def bm(self, part, opt=0):
        key = (part, opt)
        if key not in self.bms:
            self.bms[key] = bmesh.new()
        return self.bms[key]

    def done(self):
        m = mats()
        mat = {"trim": m["trim"], "seam": m["seam"], "glass": m["glass"], "head": m["head"], "tail": m["tail"], "amber": m["amber"],
               "plate": m["plate"], "sign": m["sign"]}
        for (part, opt), bm in self.bms.items():
            if not bm.faces:
                bm.free()
                continue
            name = self.NAMES[part] + (f"_o{opt}" if opt else "")
            # (the patches face out as `patch` made them; a recount would turn some in)
            bm_object(name, bm, mat[part], normals=False)


def lamp_rect(P, bvh, spec, end, part, opt, x0, z0, x1, z1, bezel=0.018, lift=0.008):
    """A lamp's lens, x0..x1 across and z0..z1 up, laid on the nose (end "front") or the tail ("back"), and its dark
    surround `bezel` wider, both of option `opt`."""
    zone = spec["head" if end == "front" else "tail"]
    w, h = abs(x1 - x0), abs(z1 - z0)
    if zone.get("plane") is not None:
        y, out = zone["plane"], (1.0 if end == "front" else -1.0)
        box(P.bm(part, opt), ((x0 + x1) / 2, y + out * 0.012, (z0 + z1) / 2), (w, 0.024, h))
        if bezel:
            box(P.bm("trim", opt), ((x0 + x1) / 2, y + out * 0.004, (z0 + z1) / 2), (w + 2 * bezel, 0.016, h + 2 * bezel))
        return
    n = (max(2, round(w / 0.04)), max(1, round(h / 0.04)))
    patch(P.bm(part, opt), bvh, end, [(x0, z0), (x1, z0), (x1, z1), (x0, z1)], n=n, lift=lift)
    if bezel:
        b = bezel
        patch(P.bm("trim", opt), bvh, end, [(x0 - b, z0 - b), (x1 + b, z0 - b), (x1 + b, z1 + b), (x0 - b, z1 + b)], n=(n[0] + 1, n[1] + 1), lift=lift * 0.45)


def lamp_disc(P, bvh, spec, end, part, opt, x, z, r, bezel=0.016, lift=0.008):
    """A round lamp, and its surround, on the nose or the tail."""
    zone = spec["head" if end == "front" else "tail"]
    if zone.get("plane") is not None:
        y, out = zone["plane"], (1.0 if end == "front" else -1.0)
        rot = Matrix.Rotation(-out * math.pi / 2, 4, "X")
        bmesh.ops.create_circle(P.bm(part, opt), cap_ends=True, segments=16, radius=r, matrix=Matrix.Translation((x, y + out * 0.02, z)) @ rot)
        if bezel:
            bmesh.ops.create_circle(P.bm("trim", opt), cap_ends=True, segments=16, radius=r + bezel, matrix=Matrix.Translation((x, y + out * 0.008, z)) @ rot)
        return
    dot(P.bm(part, opt), bvh, (x, z), end, r, lift=lift, segments=16)
    if bezel:
        dot(P.bm("trim", opt), bvh, (x, z), end, r + bezel, lift=lift * 0.45, segments=16)


def heads(P, bvh, spec):
    h = spec["head"]
    z, hx, w = h["z"], h["x"], h["w"]
    for name in spec["heads"]:
        o = OPT[name]
        for s in (-1, 1):
            if name == "head_rect":
                lamp_rect(P, bvh, spec, "front", "head", o, s * (hx - w / 2), z - 0.05, s * (hx + w / 2), z + 0.05)
                lamp_rect(P, bvh, spec, "front", "amber", o, s * (hx + w / 2 + 0.03), z - 0.035, s * (hx + w / 2 + 0.10), z + 0.035, bezel=0.012)
            elif name == "head_twin":
                r = min(0.075, w * 0.23)
                for dx in (-w * 0.26, w * 0.26):
                    lamp_disc(P, bvh, spec, "front", "head", o, s * (hx + dx), z, r)
                lamp_rect(P, bvh, spec, "front", "amber", o, s * (hx + w * 0.26 - 0.05), z - r - 0.06, s * (hx + w * 0.26 + 0.05), z - r - 0.025, bezel=0.01)
            elif name == "head_slit":
                lamp_rect(P, bvh, spec, "front", "head", o, s * (hx - w * 0.55), z + 0.005, s * (hx + w * 0.55), z + 0.04, bezel=0.012)
                # (its running light down the outer end, an L)
                lamp_rect(P, bvh, spec, "front", "head", o, s * (hx + w * 0.55 - 0.028), z - 0.07, s * (hx + w * 0.55), z + 0.005, bezel=0)
                lamp_rect(P, bvh, spec, "front", "amber", o, s * (hx - w * 0.55), z - 0.03, s * (hx - w * 0.55 + 0.07), z - 0.005, bezel=0)
            elif name == "head_bar":
                lamp_rect(P, bvh, spec, "front", "head", o, s * (hx - w * 0.30), z - 0.09, s * (hx + w * 0.30), z - 0.03, bezel=0.012)
                lamp_rect(P, bvh, spec, "front", "amber", o, s * (hx + w * 0.30 + 0.02), z - 0.08, s * (hx + w * 0.30 + 0.07), z - 0.04, bezel=0)
            elif name == "head_round":
                r = min(0.105, w * 0.34)
                lamp_disc(P, bvh, spec, "front", "head", o, s * hx, z, r, bezel=0.022)
                lamp_disc(P, bvh, spec, "front", "amber", o, s * (hx + r + 0.06), z - r * 0.6, 0.03, bezel=0.008)
        if name == "head_bar":
            # (the bar across, from one lamp's outer end to the other's)
            lamp_rect(P, bvh, spec, "front", "head", o, -(hx + w / 2), z + 0.02, hx + w / 2, z + 0.05, bezel=0.012)


def tails(P, bvh, spec):
    t = spec["tail"]
    z, tx, w = t["z"], t["x"], t["w"]
    for name in spec["tails"]:
        o = OPT[name]
        for s in (-1, 1):
            if name == "tail_rect":
                lamp_rect(P, bvh, spec, "back", "tail", o, s * (tx - w / 2 + w * 0.3), z - 0.06, s * (tx + w / 2), z + 0.06)
                lamp_rect(P, bvh, spec, "back", "amber", o, s * (tx - w / 2), z - 0.06, s * (tx - w / 2 + w * 0.3 - 0.01), z + 0.06, bezel=0)
            elif name == "tail_bar":
                lamp_rect(P, bvh, spec, "back", "tail", o, s * (tx + w * 0.02), z - 0.11, s * (tx + w / 2), z - 0.04, bezel=0.012)
                lamp_rect(P, bvh, spec, "back", "amber", o, s * (tx - w / 2 + 0.02), z - 0.10, s * (tx - w * 0.02), z - 0.05, bezel=0)
            elif name == "tail_strip":
                x1 = tx + w / 2
                lamp_rect(P, bvh, spec, "back", "tail", o, s * (x1 - 0.07), z - 0.12, s * x1, z + 0.20)
                lamp_rect(P, bvh, spec, "back", "amber", o, s * (x1 - 0.07), z - 0.20, s * x1, z - 0.135, bezel=0)
            elif name == "tail_twin":
                r = min(0.065, w * 0.24)
                for dx in (-w * 0.25, w * 0.25):
                    lamp_disc(P, bvh, spec, "back", "tail", o, s * (tx + dx), z, r)
                lamp_disc(P, bvh, spec, "back", "amber", o, s * (tx - w * 0.25), z - r - 0.06, 0.03, bezel=0.008)
            elif name == "tail_hook":
                x1 = tx + w / 2
                lamp_rect(P, bvh, spec, "back", "tail", o, s * (tx - w / 2), z + 0.02, s * x1, z + 0.055, bezel=0.01)
                lamp_rect(P, bvh, spec, "back", "tail", o, s * (x1 - 0.035), z - 0.10, s * x1, z + 0.02, bezel=0)
                lamp_rect(P, bvh, spec, "back", "amber", o, s * (tx - w / 2), z - 0.03, s * (tx - w / 2 + 0.08), z - 0.005, bezel=0)
        if name == "tail_bar":
            lamp_rect(P, bvh, spec, "back", "tail", o, -(tx + w / 2), z - 0.01, tx + w / 2, z + 0.035, bezel=0.012)


def flat_line(bm, a, b, normal, width=0.008, height=0.0025, step=0.05):
    """A seam along a straight line on a flat face (the truck's box): the points a to b, facing `normal`."""
    a, b, n = Vector(a), Vector(b), Vector(normal)
    k = max(1, math.ceil((b - a).length / step))
    tube(bm, [(a.lerp(b, i / k), n) for i in range(k + 1)], width, height)


def surface(bvh, q, view, side=1):
    hit = cast(bvh, q, view, side)
    return hit if hit is not None else (Vector((0.0, 0.0, 0.0)), Vector((0.0, 0.0, 1.0)))


def traffic_wheels(spec, styles):
    """The tyres, and on each a rim of every style the car has (rim_fl_o11 ...)."""
    m = mats()
    for (y, x, r, w, _arch), axle in zip(spec["axles"], ("f", "r")):
        for side, sname in ((-1, "l"), (1, "r")):
            centre = (side * x, y, r)
            bm = bmesh.new()
            lathe_x(bm, [(0.0, -w / 2), (r - 0.035, -w / 2), (r, -w / 2 + 0.035), (r, w / 2 - 0.035), (r - 0.035, w / 2), (r * 0.72, w / 2), (r * 0.70, w / 2 - 0.05)], side, 20)
            bm_object(f"wheel_{axle}{sname}", bm, m["tyre"], location=centre)
            face = w / 2 - 0.05
            for style in styles:
                bm = bmesh.new()
                hub = 0.05
                if style == "rim_spokes":
                    lathe_x(bm, [(0.0, face), (r * 0.70, face)], side, 18)
                    for k in range(5):
                        a = 2 * math.pi * k / 5 + math.pi / 2
                        mid = (hub + r * 0.66) / 2
                        box(bm, (side * (face + 0.012), mid * math.cos(a), mid * math.sin(a)), (0.024, r * 0.66 - hub, 0.05), Matrix.Rotation(a, 3, "X"))
                    lathe_x(bm, [(0.0, face + 0.035), (hub, face + 0.035), (hub, face)], side, 8)
                elif style == "rim_mesh":
                    lathe_x(bm, [(0.0, face - 0.012), (r * 0.62, face - 0.012), (r * 0.62, face + 0.012), (r * 0.70, face + 0.012), (r * 0.70, face)], side, 18)
                    for k in range(10):
                        a = 2 * math.pi * k / 10
                        mid = (hub + r * 0.62) / 2
                        box(bm, (side * (face + 0.004), mid * math.cos(a), mid * math.sin(a)), (0.02, r * 0.62 - hub, 0.016), Matrix.Rotation(a, 3, "X"))
                    lathe_x(bm, [(0.0, face + 0.03), (hub, face + 0.03), (hub, face)], side, 8)
                elif style == "rim_disc":
                    # (a hubcap: domed, a step round its middle)
                    lathe_x(bm, [(0.0, face + 0.035), (r * 0.16, face + 0.035), (r * 0.22, face + 0.022), (r * 0.48, face + 0.016), (r * 0.52, face + 0.024), (r * 0.66, face + 0.012), (r * 0.70, face)], side, 18)
                else:
                    # (a steel wheel: dished, its hub out, six holes round it)
                    lathe_x(bm, [(0.0, face + 0.02), (r * 0.16, face + 0.02), (r * 0.20, face - 0.004), (r * 0.46, face - 0.014), (r * 0.52, face + 0.006), (r * 0.70, face + 0.006)], side, 18)
                    for k in range(6):
                        a = 2 * math.pi * k / 6
                        at = Matrix.Translation((side * (face - 0.002), r * 0.33 * math.cos(a), r * 0.33 * math.sin(a))) @ Matrix.Rotation(side * math.pi / 2, 4, "Y")
                        bmesh.ops.create_circle(bm, cap_ends=True, segments=8, radius=r * 0.07, matrix=at)
                bm_object(f"rim_{axle}{sname}_o{OPT[style]}", bm, m["rim"], location=centre)


def traffic_details(spec, kind, parts):
    st = spec["stations"]
    nose, tail_y = st[0][0], st[-1][0]
    bvh = body_bvh(parts["body"])
    P = Parts()
    seam, trim = P.bm("seam"), P.bm("trim")
    # the seams: the doors' cuts (the van's sliding door, its back doors' split), the bonnet's cut, the boot's
    paths = []
    for side in (-1, 1):
        for y in spec["doors"]:
            paths.append(("side", [(y, st[0][1] + 0.08), (y, spec["door_top"])], side, 0.6))
        if kind == "van":
            paths.append(("side", rect(-0.20, 0.36, -1.24, 1.12), side, 0.6))
    if kind in ("van", "suv"):
        paths.append(("back", [(0.0, st[-1][1] + 0.08), (0.0, st[-1][3] - 0.04)], 1, 0))
    if kind != "truck":
        paths.append(("top", [(-0.62, st[1][0] - 0.12), (0.62, st[1][0] - 0.12)], 1, 0))
    if kind in ("sedan", "coupe"):
        paths.append(("top", [(-0.62, st[-3][0] - 0.05), (0.62, st[-3][0] - 0.05)], 1, 0))
    if kind == "pickup":
        paths.append(("back", [(-0.80, 1.12), (0.80, 1.12)], 1, 0))
    for view, path, side, reach in paths:
        for run in project(bvh, path, view, side, reach):
            tube(seam, run, 0.008, 0.0025)
    # the grille: a dark panel between the lamps, two slats across it
    gz, ghw, gh = spec["grille"]
    patch(trim, bvh, "front", [(-ghw, gz - gh / 2), (ghw, gz - gh / 2), (ghw, gz + gh / 2), (-ghw, gz + gh / 2)], n=(12, 3), lift=0.004)
    for k in (1, 2):
        zs = gz - gh / 2 + gh * k / 3
        patch(trim, bvh, "front", [(-ghw + 0.02, zs - 0.008), (ghw - 0.02, zs - 0.008), (ghw - 0.02, zs + 0.008), (-ghw + 0.02, zs + 0.008)], n=(12, 1), lift=0.010)
    # the bumpers: a dark band across each end, a little proud
    half = max(p[0] for _y, _f, pts, _r in st for p in pts)
    for end, zb in (("front", spec["bumper"][0]), ("back", spec["bumper"][1])):
        if end == "back" and kind == "truck":
            continue
        hit = surface(bvh, (0.0, zb), end)
        y = hit[0].y + (0.02 if end == "front" else -0.02)
        box(trim, (0.0, y - (0.05 if end == "front" else -0.05), zb), (2 * half - 0.10, 0.14, 0.15))
    # the plates: the front's dark on the bumper's face, the back's lit
    pz, pzb = spec["plate"]
    box(trim, (0.0, surface(bvh, (0.0, spec["bumper"][0]), "front")[0].y + 0.05, spec["bumper"][0]), (0.52, 0.02, 0.11))
    if kind == "truck":
        box(P.bm("plate"), (0.0, -3.63, pzb), (0.52, 0.02, 0.11))
    else:
        lamp_rect(P, bvh, spec, "back", "plate", 0, -0.25, pzb - 0.055, 0.25, pzb + 0.055, bezel=0.015, lift=0.030)
    # the mirrors, on a stalk from the door; a handle on each door
    my, mz, mx = spec["mirror"]
    big = kind in ("van", "truck", "pickup")
    for side in (-1, 1):
        box(trim, (side * (mx + 0.05), my, mz), (0.06, 0.13, 0.22 if big else 0.10))
        rod(trim, (side * (mx - 0.04), my + 0.02, mz - 0.03), (side * (mx + 0.03), my + 0.01, mz - 0.03), 0.03, 0.02)
        for y in spec["doors"][1:] + ([spec["doors"][0] - 0.70] if len(spec["doors"]) < 3 else []):
            p, n = surface(bvh, (y + 0.12, spec["door_top"] - 0.12), "side", side)
            if n.length > 0 and abs(p.x) > 0.3:
                box(trim, p + n * 0.012, (0.02, 0.13, 0.025))
    heads(P, bvh, spec)
    tails(P, bvh, spec)
    if kind == "truck":
        truck_box(P, spec)
    if kind == "pickup":
        # the bed's rails along its sides, its tailgate's top
        for side in (-1, 1):
            box(trim, (side * 0.90, -1.62, 1.27), (0.08, 1.80, 0.05))
        box(trim, (0.0, -2.60, 1.24), (1.76, 0.08, 0.05))
    traffic_extras(P, bvh, spec, kind)
    P.done()


def truck_box(P, spec):
    """The box truck's box, its frame and its chassis: the box a body of its own (body_box), ribs and rails dark, the
    roller door's lines as seams."""
    m = mats()
    y0, y1, hw, z0, z1 = spec["box"]
    bm = bmesh.new()
    box(bm, (0.0, (y0 + y1) / 2, (z0 + z1) / 2), (2 * hw, y0 - y1, z1 - z0))
    bm_object("body_box", bm, m["paint"])
    trim, seam = P.bm("trim"), P.bm("seam")
    for z in (z0 + 0.03, z1 - 0.03):
        for side in (-1, 1):
            box(trim, (side * (hw + 0.015), (y0 + y1) / 2, z), (0.03, y0 - y1 + 0.03, 0.07))
    for k in range(1, 5):
        y = y0 - (y0 - y1) * k / 5
        for side in (-1, 1):
            box(trim, (side * (hw + 0.012), y, (z0 + z1) / 2), (0.024, 0.06, z1 - z0 - 0.12))
    # the back: the door's frame, its slats
    box(trim, (0.0, y1 - 0.02, z0 + 0.05), (2 * hw, 0.04, 0.10))
    for side in (-1, 1):
        box(trim, (side * (hw - 0.05), y1 - 0.02, (z0 + z1) / 2), (0.10, 0.04, z1 - z0))
    for k in range(1, 7):
        z = z0 + 0.10 + (z1 - z0 - 0.20) * k / 7
        flat_line(seam, (-hw + 0.12, y1 - 0.005, z), (hw - 0.12, y1 - 0.005, z), (0.0, -1.0, 0.0))
    # the chassis under it, the tank, the bumper bar at the back (the tail lamps stand on it), the mud flaps
    box(trim, (0.0, (y0 + y1) / 2, 0.74), (0.90, y0 - y1, 0.30))
    box(trim, (0.70, -0.40, 0.70), (0.40, 1.00, 0.42))
    box(trim, (0.0, y1 - 0.06, 0.70), (2.24, 0.12, 0.26))
    for side in (-1, 1):
        box(trim, (side * 0.92, spec["axles"][1][0] - 0.62, 0.42), (0.40, 0.02, 0.44))


def traffic_extras(P, bvh, spec, kind):
    """The car's optional parts (OPT), each its own objects."""
    have = set(spec["extras"])
    ry0, ry1 = spec["roof"]
    ym = (ry0 + ry1) / 2
    top = lambda x, y: surface(bvh, (x, y), "top")[0].z
    if "roof_rails" in have:
        o, bm = OPT["roof_rails"], P.bm("trim", OPT["roof_rails"])
        rx = spec["stations"][3][2][6][0] - 0.06
        for side in (-1, 1):
            x = side * rx
            a, b = (x, ry0, top(x, ry0) + 0.06), (x, ry1, top(x, ry1) + 0.06)
            rod(bm, a, b, 0.035, 0.03)
            for y in (ry0, ry1):
                box(bm, (x, y, top(x, y) + 0.03), (0.05, 0.08, 0.06))
        for y in (ry0 - 0.25, ry1 + 0.30):
            rod(bm, (-rx, y, top(0, y) + 0.09), (rx, y, top(0, y) + 0.09), 0.03, 0.025)
    if "roof_taxi" in have:
        o = OPT["roof_taxi"]
        z = top(0.0, ym)
        box(P.bm("trim", o), (0.0, ym, z + 0.02), (0.72, 0.30, 0.04))
        box(P.bm("sign", o), (0.0, ym, z + 0.13), (0.62, 0.24, 0.18))
    if "roof_box" in have:
        o, bm = OPT["roof_box"], P.bm("trim", OPT["roof_box"])
        z = top(0.0, ym)
        box(bm, (0.0, ym, z + 0.22), (0.86, 1.50, 0.30))
        box(bm, (0.0, ym + 0.78, z + 0.20), (0.80, 0.10, 0.22))
        for y in (ym - 0.45, ym + 0.45):
            rod(bm, (-0.70, y, z + 0.05), (0.70, y, z + 0.05), 0.04, 0.03)
    if "roof_ladder" in have:
        o, bm = OPT["roof_ladder"], P.bm("trim", OPT["roof_ladder"])
        if spec.get("ladder") == "bed":
            # (a rack over the bed: four posts to the cab's height, rails along, bars across)
            hz = spec["stations"][3][3] + 0.04
            for side in (-1, 1):
                for y in (-0.82, -2.45):
                    rod(bm, (side * 0.88, y, 1.26), (side * 0.88, y, hz), 0.05, 0.05)
                rod(bm, (side * 0.88, -0.82, hz), (side * 0.88, -2.45, hz), 0.05, 0.05)
            for y in (-0.82, -1.62, -2.45):
                rod(bm, (-0.88, y, hz), (0.88, y, hz), 0.05, 0.05)
        else:
            z = top(0.0, ym) + 0.12
            for side in (-1, 1):
                rod(bm, (side * 0.62, ry0, z), (side * 0.62, ry1, z), 0.04, 0.04)
            for k in range(5):
                y = ry0 + (ry1 - ry0) * k / 4
                rod(bm, (-0.70, y, z), (0.70, y, z), 0.04, 0.04)
                box(bm, (0.0, y, z - 0.06), (0.06, 0.06, 0.10))
            # a ladder lying on it
            for x in (0.08, 0.46):
                rod(bm, (x, ry0 + 0.1, z + 0.05), (x, ry1 - 0.1, z + 0.05), 0.04, 0.03)
            for k in range(9):
                y = ry0 + 0.1 + (ry1 - ry0 - 0.2) * k / 8
                rod(bm, (0.08, y, z + 0.05), (0.46, y, z + 0.05), 0.025, 0.02)
    if "spoiler" in have:
        o, bm = OPT["spoiler"], P.bm("trim", OPT["spoiler"])
        where, y, z = spec["spoiler"]
        if where == "boot":
            tilt = Matrix.Rotation(math.radians(-6), 3, "X")
            box(bm, (0.0, y, z + 0.13), (1.36, 0.22, 0.035), tilt)
            for side in (-1, 1):
                box(bm, (side * 0.48, y + 0.02, z + 0.06), (0.04, 0.10, 0.12))
                box(bm, (side * 0.70, y, z + 0.13), (0.025, 0.26, 0.09))
        else:
            box(bm, (0.0, y, z + 0.02), (1.14, 0.30, 0.04), Matrix.Rotation(math.radians(-10), 3, "X"))
            for side in (-1, 1):
                box(bm, (side * 0.57, y, z - 0.03), (0.025, 0.30, 0.10))
    if "push_bar" in have:
        o, bm = OPT["push_bar"], P.bm("trim", OPT["push_bar"])
        gz, ghw, gh = spec["grille"]
        zb = spec["bumper"][0]
        y = surface(bvh, (0.0, zb), "front")[0].y + 0.16
        for x in (-ghw * 0.85, ghw * 0.85):
            rod(bm, (x, y, zb - 0.06), (x, y, gz + gh / 2 + 0.06), 0.06, 0.05)
            rod(bm, (x, y, zb), (x, y - 0.16, zb), 0.05, 0.05)
        for z in (gz + gh / 2 + 0.06, (zb + gz) / 2):
            rod(bm, (-ghw * 0.85, y, z), (ghw * 0.85, y, z), 0.05, 0.04)
    if "stripe" in have:
        o, bm = OPT["stripe"], P.bm("seam", OPT["stripe"])
        st = spec["stations"]
        for side in (-1, 1):
            for dz in (0.0, -0.035):
                for run in project(bvh, [(st[0][0] - 0.3, spec["belt"] + dz), (st[-1][0] + 0.3, spec["belt"] + dz)], "side", side, 0.6, step=0.1):
                    tube(bm, run, 0.012, 0.0025)
    if "sunroof" in have:
        o = OPT["sunroof"]
        yc = ry0 - min(0.55, (ry0 - ry1) * 0.35)
        patch(P.bm("glass", o), bvh, "top", [(-0.36, yc + 0.32), (0.36, yc + 0.32), (0.36, yc - 0.32), (-0.36, yc - 0.32)], n=(6, 6), lift=0.004)
    if "markers" in have:
        o = OPT["markers"]
        y, z, count = spec["markers"]
        for k in range(count):
            x = (k - (count - 1) / 2) * (0.30 if count > 3 else 0.36)
            # (on the roof as it is: the subdivision brings it down from the stations' height)
            zt = top(x, y) if kind != "truck" else z
            box(P.bm("amber", o), (x, y, zt + 0.02), (0.08, 0.05, 0.045))


def build_traffic(name):
    clear()
    spec = dict(TRAFFIC[name])
    spec.setdefault("subdivide", 1)
    spec.setdefault("crease", CREASE)
    spec.setdefault("crease_ends", 0.85)
    parts = body(spec)
    traffic_wheels(spec, spec["rims"])
    traffic_details(spec, name, parts)
    bpy.data.meshes.remove(parts["cooked"])
    bpy.context.scene["car"] = name
    export(name)
    if RENDER:
        os.makedirs(RENDER, exist_ok=True)
        # (a preview a variant: the first of each of its groups and its extras, then the second, ...)
        for v in range(2):
            pick = {OPT[spec["heads"][v % len(spec["heads"])]], OPT[spec["tails"][v % len(spec["tails"])]], OPT[spec["rims"][v % len(spec["rims"])]]}
            roofs = [e for e in spec["extras"] if e.startswith("roof_")]
            if roofs:
                pick.add(OPT[roofs[v % len(roofs)]])
            others = [e for e in spec["extras"] if not e.startswith("roof_")]
            pick |= {OPT[e] for i, e in enumerate(others) if i % 2 == v}
            for ob in bpy.data.objects:
                tail = ob.name.rsplit("_o", 1)
                ob.hide_render = len(tail) == 2 and tail[1].isdigit() and int(tail[1]) not in pick
            preview(f"{name}-v{v}", RENDER)


# ---------------------------------------------------------------------------------------------------------------------
# the previews and the export


def preview(name, folder):
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        scene.render.engine = "BLENDER_WORKBENCH_NEXT"
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "MATERIAL"
    shading.show_cavity = True
    shading.show_object_outline = True
    shading.object_outline_color = (0.6, 0.6, 0.7)
    scene.display.render_aa = "8"
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.film_transparent = False
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    scene.world = world
    world.color = (0.25, 0.25, 0.3)
    cam = bpy.data.objects.new("preview_cam", bpy.data.cameras.new("preview_cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.lens = 50
    views = {"front": (Vector((4.6, 5.6, 2.1)), Vector((0, 0.3, 0.55))), "back": (Vector((-4.4, -5.8, 2.4)), Vector((0, -0.3, 0.6))), "side": (Vector((9.5, 0.0, 0.8)), Vector((0, 0.0, 0.6))),
             "nose": (Vector((0.0, 9.0, 0.9)), Vector((0, 0.0, 0.45))), "tail": (Vector((0.0, -9.0, 1.0)), Vector((0, 0.0, 0.5))), "top": (Vector((0.0, -0.01, 10.0)), Vector((0, 0.0, 0.0)))}
    for view, (eye, at) in views.items():
        cam.location = eye
        cam.rotation_euler = (at - eye).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(folder, f"{name}-{view}.png")
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)


def export(name):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=False, export_yup=True, export_apply=True,
        export_texcoords=False, export_normals=True, export_materials="EXPORT", export_cameras=False, export_lights=False,
        export_animations=False, export_extras=True,
    )
    tris = sum(len(p.vertices) - 2 for ob in bpy.data.objects if ob.type == "MESH" for p in ob.data.polygons)
    print(f"DRIVE-CARS {name}: {tris} triangles, {os.path.getsize(path)} bytes -> {path}")


def build(name):
    clear()
    spec = CARS[name]
    parts = body(spec)
    wheels(spec, "disc" if name == "hero-sleek" else "spokes")
    if name == "hero":
        hero_details(spec, parts)
    else:
        sleek_details(spec, parts)
    bpy.data.meshes.remove(parts["cooked"])
    bpy.context.scene["car"] = name
    export(name)
    if RENDER:
        os.makedirs(RENDER, exist_ok=True)
        preview(name, RENDER)


for car in CARS:
    if not ONLY or car in ONLY:
        build(car)
for car in TRAFFIC:
    if not ONLY or car in ONLY:
        build_traffic(car)
