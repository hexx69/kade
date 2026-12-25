"""Fit the separate workwear layers and make the tools, pockets and rag."""
import math

from mathutils import Vector
from mathutils.noise import noise

from geometry import Surface, assign, batch, grid, islands, mesh_object, part, retain, ridge_weights, sample_path, tube


def folds(obj, fabric):
    # Different wrinkle fields for the sleeves, waist, across the knee and at the boot.
    for v in obj.data.vertices:
        x, y, z = v.co
        n = v.normal
        a = abs(x)
        jitter = noise(Vector((x * 38, y * 38, z * 38)))
        if fabric == "Trousers":
            knee = math.exp(-((z - .51) / .14) ** 2) * .0075
            boot = math.exp(-((z - .17) / .15) ** 2) * .010
            t = z + .31 * y + .22 * (a - .15) + .009 * jitter + .003 * (x < 0)
            depth = (knee + boot) * (math.sin(t * 128) + .24 * math.sin(t * 251))
            depth += .0045 * math.sin(t * 62 + a * 36) * math.exp(-((z - .72) / .25) ** 2)
        else:
            elbow = .008 * math.exp(-((a - .365) / .092) ** 2)
            waist = .008 * math.exp(-((z - 1.04) / .15) ** 2) * max(0, 1 - a * 2.67)
            t = z + .25 * a + .29 * y + .009 * jitter
            depth = (elbow + waist) * (math.sin(t * 118) + .26 * math.sin(t * 219))
            depth += .0038 * math.sin(z * 35 - a * 45 + y * 12) * max(0, 1 - a * 5)
        v.co += n * (depth + .0013 * jitter)
    obj.data.update()


def garment_layers(source, mesh, heads):
    labels = islands(mesh)
    layers = {}
    for size, name in [(1659, "Jacket"), (277, "Collar"), (373, "Shirt"), (886, "Trousers")]:
        obj = part(source, mesh, name)
        retain(obj, {i for i, count in labels.items() if count == size})
        if name in {"Jacket", "Trousers"}:
            folds(obj, name)
        if name == "Jacket":
            for vertex in obj.data.vertices:
                if abs(vertex.co.x) < .38:
                    continue
                side = "l" if vertex.co.x > 0 else "r"
                wrist = heads["hand_" + side]
                direction = (wrist - heads["lowerarm_" + side]).normalized()
                amount = min(1, max(0, (vertex.co - wrist).dot(direction) / .075 + 1))
                vertex.co -= direction * (.031 * amount * amount)
            obj.data.update()
        assign(obj, name)
        uv = obj.data.uv_layers.active.data
        for loop in uv:
            loop.uv.x = (.515 if name == "Trousers" else .015) + .47 * loop.uv.x
            loop.uv.y = .515 + .47 * loop.uv.y
        layers[name] = obj
    return layers


def box(center, u, v, n, w, h, depth, radius):
    # Chamfer the edges where these parts would be knocked against the workbench.
    corners = [(-w, -h + radius), (-w + radius, -h), (w - radius, -h), (w, -h + radius),
               (w, h - radius), (w - radius, h), (-w + radius, h), (-w, h - radius)]
    rings = [(0, .93), (depth * .22, 1), (depth * .82, 1), (depth, .91)]
    vertices = [center + u * x * scale + v * y * scale + n * z
                for z, scale in rings for x, y in corners]
    faces = [tuple(reversed(range(8))), tuple(range(24, 32))]
    faces.extend((r * 8 + i, r * 8 + (i + 1) % 8, (r + 1) * 8 + (i + 1) % 8, (r + 1) * 8 + i)
                 for r in range(3) for i in range(8))
    return vertices, faces


def fittings(layers, heads, boot_obj):
    shell = Surface(layers["Jacket"])
    pants = Surface(layers["Trousers"])
    result = []
    up = Vector((0, 0, 1))
    front = Vector((0, -1, 0))
    across = Vector((1, 0, 0))

    def project(surface, x, z, gap=0):
        p = surface.ray((x, -.8, z), (0, 1, 0))
        if p is not None and p.y < -.065:
            p.y -= gap
            return p
        # The open placket and pocket mouths allow rays through to the far side.
        for dx in (.034, -.034, .065, -.065):
            side = surface.ray((x + dx, -.8, z), (0, 1, 0))
            if side is not None and side.y < -.080:
                return Vector((x, side.y - gap, z))
        return Vector((x, -.136 - gap, z))

    def plate(name, material, pieces, surface=shell, weights=None):
        obj = batch(name, material, pieces)
        ridge_weights(obj, surface, weights)
        result.append(obj)
        return obj

    def patch(surface, x0, z0, w, h, gap, x_skew=0):
        def point(u, v):
            shoulder = min(1, .85 + v * .7)
            x = x0 + (u - .5) * w * shoulder + v * x_skew
            z = z0 + h * v + .004 * math.cos(u * math.tau)
            return project(surface, x, z, gap + .006 * math.sin(u * math.pi) * math.sin(v * math.pi))
        vertices, faces = grid(11, 13, point)
        uv = [(.15 + (i % 11) * .015, .57 + (i // 11) * .014) for i in range(len(vertices))]
        return vertices, faces, uv

    def seam(surface, points, gap=.0038, r=.001):
        line = list(sample_path([Vector((x, 0, z)) for x, z in points]))
        return tube([project(surface, p.x, p.z, gap) for p in line], r, 5)

    pockets, flaps, seams, snaps = [], [], [], []
    for side in (-1, 1):
        x = side * .100
        pockets.append(patch(shell, x, 1.220, .103, .107, .005))
        flaps.append(patch(shell, x, 1.303, .113, .035, .012, -.004 * side))
        seams.append(seam(shell, [(x - .045, 1.306), (x - .041, 1.225), (x + .032, 1.225),
                                  (x + .047, 1.304)], gap=.014, r=.00115))
        p = project(shell, x, 1.315, .016)
        snaps.append(box(p, across, up, front, .005, .0045, .0032, .002))
        seams.append(seam(shell, [(side * .057, 1.067), (side * .143, 1.170)], gap=.008, r=.0028))
    seams.extend(seam(shell, [(x, 1.022), (x, 1.144), (x, 1.267)], gap=.006, r=.0016)
                 for x in (-.012, .012))
    plate("Work pockets", "Jacket", pockets)
    plate("Pocket flaps", "Collar", flaps)
    back_seam = []
    for p in sample_path([Vector((x, 0, 1.362 + .050 * (1 - abs(x) / .184)))
                          for x in (-.174, -.13, -.07, 0, .07, .13, .174)], 5):
        hit = shell.ray((p.x, .70, p.z), (0, -1, 0))
        if hit is not None:
            back_seam.append(hit + Vector((0, .0025, 0)))
    seams.append(tube(back_seam, .0015, 5))
    plate("Thread and welts", "Thread", seams)
    plate("Pocket snaps", "Metal", snaps)

    for side in (-1, 1):
        def cargo(u, v, gap=.010):
            y = -.042 + (u - .5) * .112 + .012 * (1 - v)
            z = .654 + v * .163 + .008 * math.cos(u * math.tau)
            p = pants.ray((side * .5, y, z), (-side, 0, 0)) or Vector((side * .208, y, z))
            p.x += side * (gap + .009 * math.sin(u * math.pi))
            return p
        v, f = grid(11, 14, cargo)
        uv = [(.66 + (i % 11) * .017, .58 + (i // 11) * .013) for i in range(len(v))]
        plate("Cargo pocket", "Trousers", [(v, f if side == 1 else [face[::-1] for face in f], uv)], pants)
        top = [cargo(i / 10, .82, .021) for i in range(11)]
        rim = [cargo(.06, .84 - i * .078, .013) for i in range(11)]
        rim += [cargo(.06 + .088 * i, .06, .013) for i in range(1, 11)]
        rim += [cargo(.94, .06 + i * .078, .013) for i in range(1, 11)]
        plate("Cargo stitching", "Thread", [tube(top, .0022, 5), tube(rim, .00122, 4)], pants)
        p = cargo(.46, .89, .022)
        plate("Cargo pocket snap", "Metal", [box(p, -front, up, across * side, .004, .004, .0025, .002)], pants)

    # The lanyard sits over the collar and terminates at a recessed, chipped badge.
    clasp = project(shell, .014, 1.229, .028)
    cord = []
    for x in (-.062, .068):
        work = [Vector((x * .83, -.025, 1.542)), Vector((x * 1.10, -.080, 1.508)), Vector((x * 1.31, -.140, 1.476)),
                project(shell, x * .81, 1.387, .020), project(shell, x * .49, 1.302, .026), clasp]
        cord.append(tube(list(sample_path(work, 4)), .0035, 8))
    plate("Woven cord", "Cord", cord)
    p = clasp - up * .053
    plate("Badge case", "Card case", [box(p, across, up, front, .029, .042, .009, .005)])
    plate("Badge and clip", "Metal", [box(clasp, across, up, front, .009, .009, .009, .003)])
    plate("Badge insert", "Card", [box(p + front * .009, across, up, front, .024, .036, .002, .003)])

    # Multitool, clipped on the front-left belt loop.
    p = project(pants, -.088, .960, .014)
    w = {"pelvis": .84, "thigh_r": .16}
    plate("Multitool body", "Metal", [box(p - up * .030, across, up, front, .013, .035, .010, .006)], pants, w)
    plate("Multitool grip", "Cord", [box(p - up * .032 + front * .009, across, up, front,
                                         .008, .025, .004, .003)], pants, w)

    # Wrist unit follows the wrist, with the band going around the sleeve opening.
    wrist = heads["hand_l"]
    axis = (wrist - heads["lowerarm_l"]).normalized()
    outward = Vector((1, 0, 0))
    outward = (outward - axis * outward.dot(axis)).normalized()
    lateral = axis.cross(outward)
    center = wrist - axis * .013
    ring = [center + .038 * math.cos(a * math.tau / 32) * outward + .029 * math.sin(a * math.tau / 32) * lateral
            for a in range(33)]
    w = {"lowerarm_l": .27, "hand_l": .73}
    plate("Wrist strap", "Cord", [tube(ring, .006, 7)], weights=w)
    p = center + outward * .036
    plate("Wrist unit", "Card case", [box(p, lateral, axis, outward, .024, .026, .016, .008)], weights=w)
    plate("Wrist face", "Dial", [box(p + outward * .016, lateral, axis, outward, .015, .018, .002, .004)], weights=w)

    def rag(u, v):
        x = .140 + (u - .5) * (.076 + .028 * math.sin(v * math.pi)) + .027 * v
        z = .979 - v * (.229 - .069 * (u - .16) ** 2 + .044 * math.sin(u * 3))
        p = pants.ray((x, .8, z), (0, -1, 0)) or Vector((x, .066, z))
        p.y += .014 + .017 * math.sin(u * 19 + v * 3) + .014 * v
        return p
    v, f = grid(21, 27, rag)
    uv = [(.53 + .43 * (i % 21 / 20), .025 + .44 * (i // 21 / 26)) for i in range(len(v))]
    plate("Red shop rag", "Rag", [(v, f + [face[::-1] for face in f], uv)], pants,
          {"pelvis": .45, "thigh_l": .55})
    boot_surface = Surface(boot_obj)
    boot_lines = []
    for side in (-1, 1):
        def on_boot(x, z, gap=.002):
            p = boot_surface.ray((x, -.65, z), (0, 1, 0))
            if p is None:
                p = Vector((x, -.106, z))
            return p + front * gap
        for i in range(6):
            z = .065 + i * .012
            cx = side * (.203 - .001 * i)
            for direction in (-1, 1):
                starts = Vector((cx + .020 * direction, 0, z))
                ends = Vector((cx - .014 * direction, 0, z + .011))
                line = [on_boot(p.x, p.z, .0038) for p in sample_path([starts, ends], 5)]
                boot_lines.append(tube(line, .0014, 4))
    plate("Boot laces", "Thread", boot_lines, boot_surface)
    return result
