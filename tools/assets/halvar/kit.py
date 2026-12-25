"""Fitted parts, all coordinates in the existing Bip01 bind space (Blender axes)."""
from pathlib import Path
import math

import numpy as np

TAU = 2 * math.pi


class Mesh:
    def __init__(self):
        self.p, self.i, self.u, self.j, self.w = [], [], [], [], []

    def add(self, p, tri, uv, weight):
        offset = len(self.p)
        self.p.extend(p)
        self.u.extend(uv)
        self.i.extend(np.asarray(tri) + offset)
        for point in p:
            influence = weight(point)
            self.j.append([j for j, w in influence] + [0] * (4 - len(influence)))
            self.w.append([w for j, w in influence] + [0] * (4 - len(influence)))

    def grid(self, columns, rows, point, weight, uv=lambda u, v: (u, v)):
        p, tri, uvs = [], [], []
        for y in range(rows + 1):
            for x in range(columns + 1):
                u, v = x / columns, y / rows
                p.append(point(u, v))
                uvs.append(uv(u, v))
                if y and x:
                    i = len(p) - 1
                    tri.extend(((i - columns - 2, i - 1, i), (i - columns - 2, i, i - columns - 1)))
        self.add(p, tri, uvs, weight)

    def row(self):
        return {key: np.asarray(value) for key, value in vars(self).items()}


def solid(joint):
    return lambda point: [(joint, 1)]


def ring(u, x, y, z, rx, ry):
    a = TAU * u
    return np.array((x + rx * math.sin(a), y - ry * math.cos(a), z))


def tube(mesh, start, finish, radius, weight, uv=lambda u, v: (u, v), sides=12):
    start, finish = np.array(start), np.array(finish)
    dy = finish - start
    dx = np.cross(dy, (0, 1, 0))
    dx /= np.linalg.norm(dx)
    dz = np.cross(dy, dx)
    dz /= np.linalg.norm(dz)
    mesh.grid(sides, 2, lambda u, v: start + v * dy + radius(v) *
              (math.cos(TAU * u) * dx + math.sin(TAU * u) * dz), weight, uv)


def prop(mesh, path, transform, weight, uv, keep=lambda face, material: True):
    vertices = []
    for line in path.read_text().splitlines():
        row = line.split()
        if row[:1] == ["v"]:
            vertices.append(transform(*map(float, row[1:4])))
        if row[:1] == ["usemtl"]:
            material = row[1]
        if row[:1] == ["f"]:
            face = [vertices[int(c.split("/")[0]) - 1] for c in row[1:]]
            if not keep(face, material):
                continue
            mesh.add(face, [(0, i + 1, i) for i in range(1, len(face) - 1)],
                     [uv(p, material) for p in face], weight)


def make_kit(root, joint, mail):
    props = root / "../free/fantasy-props-megakit/files/Exports/OBJ"
    spine = solid(joint("Spine"))
    upper = solid(joint("Spine2"))
    pelvis = solid(joint("Pelvis"))

    def skirt_weight(point):
        x, _, z = point
        blend = .8 * np.clip((.93 - z) / .23, 0, 1)
        side = np.clip(.5 + x / .19, 0, 1)
        return [(joint("Pelvis"), 1 - blend), (joint("L_Thigh"), blend * side),
                (joint("R_Thigh"), blend * (1 - side))]

    skirt = Mesh()

    def skirt_point(u, v):
        angle = u * TAU
        slit = max(0, math.cos(2 * angle))**28 * .11
        ripple = .010 * math.cos(9 * angle + .8 * v) * v
        return ring(u, 0, -.030, 1.000 - v * (.276 - slit), .225 + .037 * v + ripple, .161 + .052 * v + ripple)

    skirt.grid(72, 16, skirt_point, skirt_weight, lambda u, v: (u, .65 - v * .34))
    yield "skirt", skirt.row(), (2400, 640, 185)

    leather = Mesh()
    # Overlapping belts, padded collar, and two straps across the chest.
    for height, wide, rx, ry, bone in ((1.036, .058, .193, .162, spine), (.989, .044, .216, .161, pelvis),
                                       (.950, .036, .222, .171, pelvis)):
        leather.grid(48, 5, lambda u, v: ring(u, 0, -.040, height + wide * (v - .5) + .008 * math.cos(TAU * u),
                    rx + .007 * math.sin(math.pi * v), ry + .007 * math.sin(math.pi * v)), bone)
    collar = Mesh()
    collar.grid(40, 5, lambda u, v: ring(u, 0, -.043, 1.438 + .063 * (v - .5) + .011 * math.cos(TAU * u),
                .100 + .008 * math.sin(math.pi * v), .091 + .008 * math.sin(math.pi * v)), upper)
    yield "collar", collar.row(), (400, 100, 32)

    points = mail["p"]
    front = (points[:, 1] < -.027) & (abs(points[:, 0]) < .251) & (points[:, 2] > 1.02)
    chest = points[front]
    influences = list(zip(mail["j"][front], mail["w"][front]))
    anchor = {}

    def strap(u, v, side):
        x = side * (-.153 + .356 * u) + (v - .5) * .031
        z = 1.047 + .364 * u - side * (v - .5) * .031
        distance = (chest[:, 0] - x)**2 + (chest[:, 2] - z)**2
        window = np.argpartition(distance, 11)[:12]
        nearest = window[np.argmin(chest[window, 1])]
        overlap = (.018 if side > 0 else .024) * math.sin(math.pi * u)
        edge = .003 * math.sin(math.pi * v)
        point = (x, chest[nearest, 1] - .017 - overlap - edge, z)
        joints, weights = influences[nearest]
        anchor[point] = [(j, w) for j, w in zip(joints, weights) if w > 0]
        return point

    for side in (1, -1):
        leather.grid(34, 5, lambda u, v: strap(u, v, side), anchor.__getitem__)
    leather.grid(6, 14, lambda u, v: (.010 + (u - .5) * (.040 - .015 * v) + .019 * v,
                 -.217 - .016 * math.sin(v * 2.5), 1.064 - .282 * v + .008 * abs(2*u - 1)**6), skirt_weight)
    prop(leather, props / "Pouch_Large.obj", lambda x, y, z: (x * .77 + .143, -z * .85 - .163, (y - .16) * 1.07 + 1.02),
         pelvis, lambda p, material: ((p[0] + .10) * 2, (p[2] - .82) * 4))
    shafts = Mesh()

    def boot(u, v, side, radius):
        z = .085 + .386 * v
        rx = np.interp(v, [0, .32, .64, 1], [.065, .061, .073, .077]) + radius
        ry = np.interp(v, [0, .32, .64, 1], [.089, .076, .091, .098]) + radius
        fold = .006 * math.sin(32 * v + 1.7 * math.sin(TAU * u))
        return ring(u, .112 * side, -.003, z, rx + fold, ry + fold)

    for side in (-1, 1):
        calf = solid(joint(("L" if side > 0 else "R") + "_Calf"))
        shafts.grid(32, 22, lambda u, v: boot(u, v, side, .004), calf)
        for h in (.31, .53, .78, .96):
            leather.grid(28, 3, lambda u, v: boot(u, h + .068 * (v - .5),
                         side, .009 + .008 * math.sin(math.pi * v)), calf)
    for side in (-1, 1):
        forearm = solid(joint(("L" if side > 0 else "R") + "_Forearm"))
        elbow = np.array((.359 * side, .003, 1.21))
        wrist = np.array((.524 * side, -.091, 1.063))
        for a, b, radius in ((.45, .94, .062), (.44, .52, .066), (.86, .94, .055)):
            tube(leather, elbow + a * (wrist - elbow), elbow + b * (wrist - elbow),
                 lambda v: radius * (1 - .12 * v), forearm, sides=14)
    yield "leather", leather.row(), (2720, 800, 203)
    yield "shafts", shafts.row(), (990, 390, 128)

    fittings = Mesh()
    def buckle(x, y, z, width, height, bone):
        a, b, c, d = ((x - width / 2, y, z - height / 2), (x + width / 2, y, z - height / 2),
                      (x + width / 2, y, z + height / 2), (x - width / 2, y, z + height / 2))
        for start, end in ((a, b), (b, c), (c, d), (d, a), ((x, y, z - height / 2), (x, y - .003, z + height / 3))):
            tube(fittings, start, end, lambda v: .0037, bone, sides=6)
    buckle(-.010, -.217, 1.043, .078, .044, spine)
    for side in (-1, 1):
        calf = solid(joint(("L" if side > 0 else "R") + "_Calf"))
        for h in (.207, .296, .389, .456):
            buckle(side * .148, -.106, h, .033, .024, calf)
    for radius, depth in ((.032, -.229), (.026, -.235), (.014, -.238)):
        fittings.grid(22, 2, lambda u, v: (.134 + radius * v * math.cos(TAU * u), depth + .006 * v, 1.427 + radius * v * math.sin(TAU * u)), upper)
    panels = Mesh()
    for angle in (-1.15, -.67, -.23, .24, .70, 1.14):
        def panel(u, v):
            a = angle + (u - .5) * (.39 + .08 * v)
            z = .986 - v * (.182 + .036 * math.cos(angle)) + .025 * abs(2 * u - 1)**5 * v**5
            belly = .008 * math.sin(math.pi * u) * math.sin(math.pi * v)
            return ring(a / TAU, 0, -.030, z, .230 + .040 * v + belly, .180 + .045 * v + belly)
        panels.grid(7, 8, panel, skirt_weight)
        for u in (.16, .84):
            for v in (.20, .51, .82):
                x, y, z = panel(u, v)
                fittings.grid(6, 2, lambda u, v: (x + v * .005 * math.cos(TAU * u),
                    y - .006 + v * .003, z + v * .005 * math.sin(TAU * u)), skirt_weight)
    yield "panels", panels.row(), (672, 200, 54)
    yield "fittings", fittings.row(), (900, 310, 69)

    cape = Mesh()
    def drape(u, v):
        a = (u - .5) * 2.38
        top = 1.48 - .115 * abs(math.sin(a))**1.7
        tear = (.019 * math.sin(53 * u) + .042 * math.sin(19 * u + 1)**8) * v**5
        side_tail = .084 * math.sin(6.1 * u - .8) + .028
        fold = (.012 * math.cos(44 * u - v * 9) + .017 * math.sin(19 * u + 4 * v)) * (.65 + .7 * v)
        x = (.310 + .043 * v) * math.sin(a) + .026 * v * math.sin(v * 4)
        z = top - (.735 + side_tail) * v + tear
        depth = .035 + .140 * math.cos(a) + .147 * v + fold
        under_shield = np.clip((z - .77) / .15, 0, 1) * np.clip((.33 - abs(x + .027)) / .10, 0, 1)
        return x, depth - under_shield * max(0, depth - .188), z
    cape.grid(66, 32, drape, upper)
    # The mantle rolls around the shoulders and overlaps at the brooch.
    cape.grid(48, 14, lambda u, v: ring(.18 + .83 * u, .018, -.017,
              1.521 - v * (.103 + .105 * abs(math.sin(TAU * (.18 + .83 * u)))) + .010 * math.sin(u * 20 + v * 15),
              .083 + .228 * v, .098 + .102 * v + .011 * math.sin(25 * u - v * 9)), upper)
    # Holes open in the tattered hem, leaving the peak silhouette intact.
    face = np.asarray(cape.i)
    uv = np.asarray(cape.u)[face].mean(1)
    hole = np.zeros(len(face), dtype=bool)
    for u, v, w, h in ((.12, .91, .017, .066), (.42, .95, .017, .032), (.70, .93, .021, .045), (.93, .97, .021, .062)):
        hole[:66 * 32 * 2] |= (((uv[:, 0] - u) / w)**2 + ((uv[:, 1] - v) / h)**2 < 1)[:66 * 32 * 2]
    cape.i = face[~hole]
    yield "cloak", cape.row(), (5000, 1750, 310)

    # Add a stitched front shoulder piece. The existing cape vertices and lift
    # remain independent of these folds, which are pinned at the collar.
    mantle = Mesh()
    for side in (1, -1):
        def mantle_point(u, v):
            spread = u**.83
            fold = math.sin(v * 3 * math.pi - u * 1.3) * math.sin(math.pi * u / 2)
            x = .133 + side * (.180 if side > 0 else .437) * spread
            y = -.169 + (.126 if side > 0 else .133) * spread**3 - .036 * v - .010 * fold
            z = 1.439 - (.116 if side > 0 else .070) * spread + .042 * math.sin(math.pi * u)
            z += (.023 - .098 * v) * spread + .009 * fold
            return x, y, z

        mantle.grid(22, 9, mantle_point, upper, lambda u, v: (.58 + v * .25, 1 - u * .62))
    for side in (-1, 1):
        def shoulder_fold(u, v):
            angle = (u - .5) * 1.95
            billow = .013 * math.sin(v * 4 * math.pi + u * 2.1) * math.sin(math.pi * u)
            x = side * (.130 + (.197 + billow) * math.sin(v * 1.43) * math.cos(angle))
            y = -.019 + .182 * math.sin(angle) + .008 * math.sin(v * 5)
            z = 1.482 - .109 * v - .037 * abs(math.sin(angle)) + billow
            return x, y, z

        mantle.grid(18, 10, shoulder_fold, upper, lambda u, v: (.10 + u * .44, .82 - v * .60))
    yield "mantle", mantle.row(), (1200, 310, 118)

    shield = Mesh()
    shield_centre = np.array((-.027, .211, 1.182))
    def shield_fit(x, y, z):
        dent = .007 * math.sin(x * 66 + y * 41) * math.sin(y * 37)
        return shield_centre + (x * 1.05 + .13 * y, z * .42 + .096 * x + dent, y * 1.07)
    prop(shield, props / "Shield_Wooden.obj", shield_fit, upper, lambda p, material:
         (.05 + .9 * (p[0] + .415) / .8, .03 + (p[2] - .83) / .72 * .46),
         keep=lambda face, material: material != "MI_Trim_Metal_Vertex"
         or any(math.hypot(p[0] + .027, p[2] - 1.182) > .21 for p in face))
    # Riveted rim and spun boss cover the flat hardware on the source mesh.
    shield.grid(54, 3, lambda u, v: shield_fit(
        (.286 + .022 * v) * math.cos(TAU * u),
        (.286 + .022 * v) * math.sin(TAU * u),
        .07 + .023 * math.sin(math.pi * v)), upper, lambda u, v: (u, .77 + .19 * v))
    shield.grid(32, 7, lambda u, v: shield_fit(
        v * .083 * math.cos(TAU * u), v * .083 * math.sin(TAU * u),
        .151 + .164 * math.sqrt(max(0, 1 - v * v))), upper, lambda u, v: (u, .80 + .15 * v))
    shield.grid(32, 3, lambda u, v: shield_fit(
        (.078 + .017 * v) * math.cos(TAU * u),
        (.078 + .017 * v) * math.sin(TAU * u),
        .138 + .019 * math.sin(math.pi * v)), upper, lambda u, v: (u, .77 + .19 * v))
    for i in range(18):
        a = TAU * i / 18
        x, y = .295 * math.cos(a), .295 * math.sin(a)
        shield.grid(7, 2, lambda u, v: shield_fit(x + .008 * v * math.cos(TAU * u),
                    y + .008 * v * math.sin(TAU * u), .137 - .033 * v),
                    upper, lambda u, v: (i / 18, .81 + .12 * v))
    for x, z, dx, dz in ((.15, 1.30, .071, .061), (-.147, 1.27, -.058, .082),
                         (-.08, 1.012, -.046, -.039), (.124, 1.113, .054, .020)):
        y = .266 + .10 * x
        tube(shield, (x, y, z), (x + dx, y + .10, z + dz), lambda v: .007 - .003 * v, upper,
             lambda u, v: (.67 + u * .09, .57 + .13 * v), sides=7)
    yield "shield", shield.row(), (1600, 870, 400)

    sword = Mesh()
    def sword_fit(x, y, z):
        along = (y - .02) * .80
        return (-.217 - .225 * along + x * .74, -.092 + .22 * along - z * .74, 1.062 - along)
    def sword_uv(p, material):
        u = .4 + (p[0] + .45)
        if p[2] > 1.192:
            return u, .89 + .08 * ((p[2] * 13) % 1)
        if 1.035 < p[2] < 1.084:
            return u, .04 + .09 * ((p[2] * 13) % 1)
        return u, .40 + .29 * ((p[2] * 13) % 1)
    prop(sword, props / "Sword_Bronze.obj", sword_fit, pelvis, sword_uv)
    yield "sword", sword.row(), (700, 410, 160)
    sheath = Mesh()
    def scabbard(u, v):
        along = v * .733
        width = (.044 - v * .019) * np.clip((1.022 - v) * 18, .35, 1)
        return ring(u, -.217 - .225 * along, -.092 + .22 * along, 1.062 - along, width, width * .59)
    sheath.grid(16, 20, scabbard, pelvis, lambda u, v: (u, .64 + v * .15))
    yield "sheath", sheath.row(), (640, 170, 70)
