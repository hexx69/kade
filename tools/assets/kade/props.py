"""Small things Kade carries: belt, key clip, badge on its cord, wrist watch and shop rag."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from geometry import Surface, assign, batch, grid, mesh_object, ridge_weights, sample_path, tube

UP = Vector((0, 0, 1))
FRONT = Vector((0, -1, 0))
ACROSS = Vector((1, 0, 0))


def box(center, u, v, n, w, h, depth, radius):
    # Chamfer the edges where these parts would be knocked against the workbench.
    corners = [(-w, -h + radius), (-w + radius, -h), (w - radius, -h), (w, -h + radius),
               (w, h - radius), (w - radius, h), (-w + radius, h), (-w, h - radius)]
    rings = [(0, .93), (depth * .22, 1), (depth * .82, 1), (depth, .91)]
    vertices = [center + u * x * scale + v * y * scale + n * z for z, scale in rings for x, y in corners]
    faces = [tuple(reversed(range(8))), tuple(range(24, 32))]
    faces.extend((r * 8 + i, r * 8 + (i + 1) % 8, (r + 1) * 8 + (i + 1) % 8, (r + 1) * 8 + i)
                 for r in range(3) for i in range(8))
    uvs = [(x / (2 * w) + .5, y / (2 * h) + .5) for _, _ in rings for x, y in corners]
    return vertices, faces, uvs


class Outside:
    """Find the outer surface of a garment along a level ray from far out."""

    def __init__(self, obj):
        self.surface = Surface(obj)

    def at(self, angle, z, gap, centre=Vector((0, -.04, 0))):
        out = Vector((math.sin(angle), -math.cos(angle), 0))
        start = Vector((centre.x, centre.y, z)) + out * .7
        p = self.surface.ray(start, -out)
        if p is None:
            p = Vector((centre.x, centre.y, z)) + out * .13
        return p + out * gap

    def front(self, x, z, gap=0):
        for dx in (0, .02, -.02, .045, -.045):
            p = self.surface.ray((x + dx, -.8, z), (0, 1, 0))
            if p is not None and p.y < -.03:
                return Vector((x, p.y - gap, z))
        return Vector((x, -.135 - gap, z))


def build(objects, body, watch):
    """objects: fitted near-level garments by piece name. Returns (name, object) pairs."""
    jacket, trousers, boots = (objects[n][0] for n in ("jacket", "trousers", "boots"))
    coat, legs, feet = Outside(jacket), Outside(trousers), Surface(boots)
    made = []

    def add(name, kind, pieces, surface=None, weights=None):
        obj = batch(name, kind, pieces)
        ridge_weights(obj, surface, weights)
        made.append((kind, obj))
        return obj

    # Belt under the jacket hem, with a plain frame buckle.
    top = max(v.co.z for v in trousers.data.vertices) - .016

    def band(u, v):
        return legs.at(u * math.tau, top - .017 + .034 * v, .004 if v in (0, 1) else .0065)
    v, f = grid(56, 4, band, wrap=True)
    add("Belt", "Belt", [(v, f, [(i % 56 / 55, i // 56 / 3) for i in range(len(v))])], legs.surface)
    at = legs.at(0, top, .010)
    frame = [at + ACROSS * x + UP * z for x, z in
             ((-.026, -.020), (.026, -.020), (.026, .020), (-.026, .020), (-.026, -.020))]
    add("Buckle", "Metal", [(*tube(list(sample_path(frame, 3)), .0042, 6), ),
                            box(at, ACROSS, UP, FRONT, .004, .019, .005, .002)], legs.surface)
    loops = []
    for angle in (-.55, .55, 1.9, math.pi, -1.9):
        path = [legs.at(angle, top + z, gap) for z, gap in ((-.026, .006), (-.018, .012), (.018, .012), (.026, .006))]
        loops.append((*tube(list(sample_path(path, 3)), .0055, 5),))
    add("Belt loops", "Belt", loops, legs.surface)

    # The lanyard sits over the collar and ends in a badge at the middle of the chest.
    clasp = coat.front(.004, 1.212, .022)
    cord = []
    for side in (-1, 1):
        path = [Vector((side * .042, .006, 1.508)), Vector((side * .068, -.050, 1.488)),
                Vector((side * .066, -.102, 1.445)), coat.front(side * .050, 1.368, .016),
                coat.front(side * .027, 1.285, .020), clasp]
        cord.append((*tube(list(sample_path(path, 5)), .0038, 6),))
    add("Lanyard", "Cord", cord, coat.surface)
    middle = clasp - UP * .060
    middle.y = min(coat.front(x, middle.z + z, .013).y for x in (-.028, 0, .028) for z in (-.036, 0, .036))
    add("Badge case", "Cord", [box(middle, ACROSS, UP, FRONT, .031, .045, .006, .005),
                              box(clasp, ACROSS, UP, FRONT, .009, .012, .006, .003)], coat.surface)
    face = FRONT * .0068
    corners = [middle + face + ACROSS * x + UP * z for x, z in
               ((-.026, -.040), (.026, -.040), (.026, .040), (-.026, .040))]
    add("Badge card", "Card", [(corners, [(0, 1, 2, 3)], [(0, 0), (1, 0), (1, 1), (0, 1)])], coat.surface)

    # Key clip on the belt over the right hip.
    hip = legs.at(-.62, top - .012, .010)
    out = Vector((math.sin(-.62), -math.cos(-.62), 0))
    side = UP.cross(out).normalized()
    ring = [hip + side * .010 * math.cos(a) + UP * (.012 * math.sin(a) - .014) for a in
            [math.tau * i / 14 for i in range(15)]]
    body_ = box(hip - UP * .062, side, UP, out, .015, .033, .009, .007)
    jaws = [(*tube([hip + side * s * .012 - UP * .090, hip + side * s * .011 - UP * .112,
                    hip + side * s * .002 - UP * .122], .0036, 6),) for s in (-1, 1)]
    weights = {"Bip01_Pelvis": .8, "Bip01_R_Thigh": .2}
    add("Key clip", "Metal", [(*tube(ring, .0030, 6),), body_, *jaws], weights=weights)

    # A thin rag tucked in the right back pocket, falling in two folds.
    anchor = legs.at(math.pi + .65, top - .030, .008)
    out = Vector((math.sin(math.pi + .65), -math.cos(math.pi + .65), 0))
    side = UP.cross(out).normalized()

    def cloth(u, v):
        width = .047 + .074 * math.sin(min(1, v * 1.35) * math.pi * .62) - .030 * max(0, v - .72) / .28
        fold = math.sin(u * math.pi * 3.7 + v * 2.7)
        hang = .205 + .060 * math.sin(u * 2.6 + .4) - .050 * abs(u - .45)
        z = anchor.z - v * hang + .012 * math.sin(math.pi * u) * (1 - v)
        sweep = (u - .5) * width + .025 * v * math.sin(u * 5)
        p = anchor + side * sweep + UP * (z - anchor.z)
        hit = legs.surface.ray(p + out * .5, -out)
        floor = (hit - anchor).dot(out) if hit is not None else 0
        return p + out * (max(floor, 0) + .006 + .0085 * fold * min(1, v * 3) + .010 * v)
    v, f = grid(17, 19, cloth)
    uvs = [(i % 17 / 16, 1 - i // 17 / 18) for i in range(len(v))]
    add("Red shop rag", "Rag", [(v, f, uvs)], weights={"Bip01_Pelvis": .55, "Bip01_R_Thigh": .45})

    # Laces over the instep, following the boot.
    laces = []
    low = min(v.co.z for v in boots.data.vertices)
    for sign, name in ((1, "L"), (-1, "R")):
        ankle, toe = body.joints[f"{name}_Foot"], body.joints[f"{name}_Toe0"]
        along = Vector((toe[0] - ankle[0], toe[1] - ankle[1], 0)).normalized()
        across = UP.cross(along)

        def top_of(t, s):
            p = Vector((ankle[0], ankle[1], 0)) + along * t + across * s
            hit = feet.ray((p.x, p.y, low + .25), (0, 0, -1))
            return (hit + UP * .0025) if hit is not None else Vector((p.x, p.y, low + .07))
        for i in range(5):
            t = .030 + i * .017
            for d in (-1, 1):
                path = [top_of(t + .017 * k / 5, d * .019 * (1 - 2 * k / 5)) for k in range(6)]
                laces.append((*tube(path, .0022, 4),))
    add("Boot laces", "Lace", laces, feet)

    # The wrist unit: a free CC0 watch, turned to sit on the back of the left wrist.
    wrist, elbow = Vector(body.joints["L_Hand"]), Vector(body.joints["L_Forearm"])
    axis = (wrist - elbow).normalized()
    centre = wrist - axis * .022
    face = Vector((1, 0, 0))
    face = (face - axis * face.dot(axis)).normalized()
    across = axis.cross(face).normalized()
    size = Vector([max(v.co[k] for v in watch.data.vertices) - min(v.co[k] for v in watch.data.vertices)
                   for k in range(3)])
    middle = Vector([(max(v.co[k] for v in watch.data.vertices) + min(v.co[k] for v in watch.data.vertices)) / 2
                     for k in range(3)])
    # The model lies flat: its strap runs along its longest axis and its face looks along the thinnest.
    order = sorted(range(3), key=lambda k: -size[k])
    long_, wide, thin = order
    wrap = .034
    scale = .052 / size[wide]
    for v in watch.data.vertices:
        d = v.co - middle
        angle = d[long_] / size[long_] * math.tau
        out_ = d[thin] * scale
        radial = face * math.cos(angle) + across * math.sin(angle)
        squash = 1 - .28 * math.sin(angle) ** 2
        v.co = centre + radial * (wrap * squash + out_) + axis * d[wide] * scale
    watch.data.update()
    assign(watch, "Watch")
    ridge_weights(watch, fixed={"Bip01_L_Forearm": .35, "Bip01_L_Hand": .65})
    made.append(("Watch", watch))
    return made
