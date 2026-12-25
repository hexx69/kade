"""The folds and seams read off the concept sheet, added on top of the finished garments.

One table drives both the shape (fit.py displaces the cloth) and the drawing (paint.py inks the same
lines), so a painted crease always lies in a real one. Coordinates are Kade's bind: metres, z up,
-y front, his left at +x. numpy only."""
import math

import numpy as np

SHOULDER, ELBOW = np.array((.172, -.001, 1.38)), np.array((.359, -.003, 1.21))
WRIST = np.array((.524, -.091, 1.063))
LEG = {"hip": np.array((.088, -.060, .924)), "knee": np.array((.104, -.028, .499)),
       "foot": np.array((.118, .003, .100))}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def view(p, n, name):
    """Flat drawing coordinates of surface points for one view, how much each point belongs to it,
    and the period of the first coordinate where it wraps round a limb."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    if name in ("front", "back"):
        facing = -n[:, 1] if name == "front" else n[:, 1]
        return x, z, smooth(-.05, .35, facing), None
    if name in ("left", "right"):
        side = 1 if name == "left" else -1
        return y, z, smooth(0, .4, side * n[:, 0]) * (side * x > 0), None
    side = 1 if name.endswith("_l") else -1
    mirrored = p * (side, 1, 1)
    if name.startswith("sleeve"):
        upper, lower = ELBOW - SHOULDER, WRIST - ELBOW
        lu, ll = np.linalg.norm(upper), np.linalg.norm(lower)
        t = np.clip((mirrored - SHOULDER) @ upper / lu ** 2, 0, 1.3)
        s = np.clip((mirrored - ELBOW) @ lower / ll ** 2, 0, 1)
        d_up = np.linalg.norm(mirrored - SHOULDER - np.clip(t, 0, 1)[:, None] * upper, axis=1)
        d_low = np.linalg.norm(mirrored - ELBOW - s[:, None] * lower, axis=1)
        on_lower = d_low < d_up
        along = np.where(on_lower, lu + s * ll, t * lu)
        axis = np.where(on_lower[:, None], lower / ll, upper / lu)
        base = np.where(on_lower[:, None], ELBOW + s[:, None] * lower, SHOULDER + np.clip(t, 0, 1)[:, None] * upper)
        radial = mirrored - base
        radial = radial - axis * np.sum(radial * axis, 1)[:, None]
        front = np.array((0, -1, 0.0))
        e1 = front - axis * (axis @ front)[:, None]
        e1 /= np.linalg.norm(e1, axis=1)[:, None]
        e2 = np.cross(e1, axis)
        e2 *= np.sign(e2[:, :1] + 1e-9)
        angle = np.arctan2(np.sum(radial * e2, 1), np.sum(radial * e1, 1))
        weight = smooth(.175, .215, mirrored[:, 0]) * (np.minimum(d_up, d_low) < .11)
        return angle * .05, along, weight, math.tau * .05
    top = z >= LEG["knee"][2]
    a = np.where(top[:, None], LEG["knee"], LEG["foot"])
    b = np.where(top[:, None], LEG["hip"], LEG["knee"])
    t = (z - a[:, 2]) / (b[:, 2] - a[:, 2])
    centre = a + (b - a) * t[:, None]
    angle = np.arctan2(mirrored[:, 0] - centre[:, 0], -(mirrored[:, 1] - centre[:, 1]))
    weight = smooth(-.004, .012, mirrored[:, 0]) * smooth(.90, .80, z)
    return angle * .07, z, weight, math.tau * .07


def along_line(u, v, points, period=None):
    """Signed distance from a polyline (positive on its upper side) and how far along it each point is."""
    points = np.array(points, float)
    best = np.full(len(u), 1e9)
    signed = np.full(len(u), 1e9)
    where = np.zeros(len(u))
    lengths = np.linalg.norm(np.diff(points, axis=0), axis=1)
    total = lengths.sum()
    for shift in ((0,) if period is None else (-period, 0, period)):
        done = 0.0
        for (a, b), length in zip(zip(points[:-1], points[1:]), lengths):
            d = b - a
            du, dv = u + shift - a[0], v - a[1]
            t = np.clip((du * d[0] + dv * d[1]) / (length ** 2 + 1e-12), 0, 1)
            ex, ey = du - t * d[0], dv - t * d[1]
            dist = np.hypot(ex, ey)
            closer = dist < best
            side = np.sign(d[0] * ey - d[1] * ex) * (1 if d[0] >= 0 else -1)
            best = np.where(closer, dist, best)
            signed = np.where(closer, dist * np.where(side == 0, 1, side), signed)
            where = np.where(closer, (done + t * length) / total, where)
            done += length
    return signed, where


def rows(name, specs):
    return [(name, points, amp, width) for points, amp, width in specs]


# (view, polyline, height in metres, half-width in metres). A ridge runs along the line with its crease below.
JACKET = (
    rows("back", [
        (((-.150, 1.285), (-.075, 1.205), (.010, 1.135)), .0085, .014),
        (((-.155, 1.215), (-.085, 1.150), (-.020, 1.100)), .0070, .012),
        (((.160, 1.265), (.095, 1.195), (.060, 1.105)), .0080, .014),
        (((-.150, 1.075), (-.040, 1.052), (.070, 1.072)), .0075, .012),
        (((-.010, 1.100), (.080, 1.088), (.150, 1.108)), .0060, .011),
        (((-.175, 1.385), (-.130, 1.335), (-.085, 1.305)), .0055, .011),
        (((.175, 1.380), (.125, 1.330), (.090, 1.300)), .0055, .011),
    ])
    + rows("front", [
        (((-.165, 1.065), (-.095, 1.048), (-.030, 1.058)), .0070, .011),
        (((.030, 1.055), (.095, 1.045), (.165, 1.072)), .0070, .011),
        (((-.175, 1.325), (-.125, 1.285), (-.085, 1.235)), .0060, .011),
        (((.175, 1.335), (.130, 1.290), (.095, 1.245)), .0060, .011),
        (((-.120, 1.180), (-.070, 1.150), (-.030, 1.150)), .0045, .010),
        (((.035, 1.200), (.080, 1.165), (.130, 1.160)), .0045, .010),
    ])
    + [fold for side in "lr" for fold in rows(f"sleeve_{side}", [
        (((-.150, .215), (-.050, .232), (.070, .205)), .0095, .011),
        (((-.070, .258), (.030, .246), (.150, .272)), .0090, .010),
        (((-.155, .290), (-.040, .272), (.045, .296)), .0080, .010),
        (((.020, .175), (.090, .205), (.155, .195)), .0070, .010),
        (((-.060, .055), (.010, .115), (.075, .165)), .0055, .012),
        (((.100, .040), (.135, .110), (.120, .170)), .0050, .012),
    ])]
)
TROUSERS = (
    rows("front", [
        (((.008, .815), (.045, .822), (.100, .862)), .0060, .009),
        (((-.008, .805), (-.050, .815), (-.108, .858)), .0060, .009),
        (((.012, .775), (.050, .770), (.092, .792)), .0045, .009),
        (((-.014, .762), (-.052, .752), (-.095, .770)), .0045, .009),
    ])
    + rows("back", [
        (((.014, .800), (.060, .775), (.125, .790)), .0060, .011),
        (((-.014, .800), (-.060, .772), (-.125, .788)), .0060, .011),
    ])
    + [fold for side in "lr" for fold in rows(f"leg_{side}", [
        # Behind the knee, across the knee and the drag from hip to knee.
        (((.140, .545), (.220, .525), (.310, .548)), .0100, .012),
        (((.150, .488), (.230, .470), (.300, .455)), .0095, .012),
        (((-.090, .520), (-.010, .500), (.080, .535)), .0075, .012),
        (((-.100, .455), (.000, .470), (.095, .430)), .0070, .013),
        (((-.075, .690), (.020, .625), (.090, .570)), .0065, .016),
        (((.090, .720), (.140, .650), (.205, .610)), .0060, .014),
        # The cloth stacked above the boots.
        (((-.220, .318), (-.100, .292), (.030, .322), (.160, .300), (.220, .318)), .0115, .011),
        (((-.220, .268), (-.120, .281), (.000, .252), (.110, .272), (.220, .262)), .0125, .010),
        (((-.220, .232), (-.090, .215), (.040, .236), (.140, .212), (.220, .230)), .0110, .009),
        (((-.060, .405), (.040, .360), (.130, .345)), .0065, .012),
    ])]
)

# (view, polyline, kind). kinds: "seam" ink line with a stitched light edge, "welt" a heavy double line,
# "stitch" dashes only.
JACKET_SEAMS = (
    [("back", ((-.200, 1.352), (-.100, 1.366), (0, 1.362), (.100, 1.366), (.200, 1.352)), "welt"),
     ("back", ((-.19, 1.030), (0, 1.026), (.19, 1.030)), "welt"),
     ("back", ((-.19, .991), (0, .988), (.19, .991)), "stitch"),
     ("front", ((-.19, 1.030), (-.02, 1.026), (.19, 1.030)), "welt"),
     ("front", ((-.19, .991), (0, .988), (.19, .991)), "stitch"),
     ("front", ((-.017, 1.290), (-.016, 1.10), (-.015, .985)), "seam"),
     ("front", ((.017, 1.290), (.016, 1.10), (.015, .985)), "welt")]
    + [(name, ((s * .165, 1.445), (s * .172, 1.38), (s * .150, 1.29)), "seam")
       for name in ("front", "back") for s in (-1, 1)]
    + [("front", ((s * .047, 1.347), (s * .135, 1.339), (s * .135, 1.308),
                  (s * .090, 1.297), (s * .047, 1.305), (s * .047, 1.347)), "welt") for s in (-1, 1)]
    + [("front", ((s * .049, 1.302), (s * .050, 1.255), (s * .131, 1.251), (s * .135, 1.306)),
        "seam") for s in (-1, 1)]
    + [("front", ((s * .050, 1.052), (s * .072, 1.092), (s * .122, 1.162)), "welt") for s in (-1, 1)]
    + [("front", ((s * .074, 1.045), (s * .146, 1.052), (s * .148, 1.150), (s * .122, 1.162)), "seam")
       for s in (-1, 1)]
    + [(n, ((-.045, 1.04), (-.045, 1.18), (-.035, 1.28)), "seam") for n in ("left", "right")]
)
TROUSERS_SEAMS = (
    [("back", ((s * .040, .470), (s * .105, .466), (s * .180, .472)), "welt") for s in (-1, 1)]
    + [("back", ((s * .040, .440), (s * .105, .436), (s * .180, .442)), "seam") for s in (-1, 1)]
    + [("back", ((s * .028, .935), (s * .118, .940), (s * .114, .852), (s * .074, .828), (s * .032, .846),
                  (s * .028, .935)), "welt") for s in (-1, 1)]
    + [("front", ((s * .055, .985), (s * .078, .920), (s * .135, .885)), "welt") for s in (-1, 1)]
    + [("front", ((0, .985), (0, .885), (.012, .835), (0, .815)), "seam"),
       ("front", ((.022, .985), (.022, .885), (.006, .848)), "stitch"),
       ("back", ((0, .97), (0, .80)), "seam"),
       ("back", ((-.19, .975), (0, .968), (.19, .975)), "stitch")]
    + [(n, ((-.119, .733), (.016, .728), (.013, .683), (-.111, .682), (-.119, .733)), "welt")
       for n in ("left", "right")]
    + [(n, ((-.112, .682), (-.108, .585), (.008, .582), (.013, .683)), "seam")
       for n in ("left", "right")]
    + [(n, ((-.035, .97), (-.040, .70), (-.028, .45), (-.010, .20)), "seam") for n in ("left", "right")]
)


def jacket_panels(p, n):
    """Lift the chest pockets and fold the flap lips off the surface of the jacket."""
    x, z, front, _ = view(p, n, "front")
    x = np.abs(x)
    edges = smooth(.042, .054, x) * smooth(.143, .129, x)
    skew = z + .12 * (x - .085)
    pouch = smooth(1.248, 1.263, skew) * smooth(1.335, 1.321, skew)
    flap = smooth(1.297, 1.306, skew) * smooth(1.352, 1.337, skew)
    return edges * front * (.0052 * pouch + .0078 * flap)


def displacement(p, n, folds):
    """Height of the added folds at each point, along the surface normal."""
    out = np.zeros(len(p))
    cache = {}
    for name, points, amp, width in folds:
        if name not in cache:
            cache[name] = view(p, n, name)
        u, v, weight, period = cache[name]
        d, t = along_line(u, v, points, period)
        taper = np.clip(np.sin(np.pi * np.clip(t, .02, .98)), 0, 1) ** .6
        shape = np.exp(-(d / width) ** 2) - .62 * np.exp(-((d + 1.35 * width) / (.8 * width)) ** 2)
        out += amp * taper * weight * shape
    return out


def fold_ink(p, n, folds):
    """Per texel: solid crease, lit ridge, shading and the direction the nearest fold runs (3D)."""
    crease, ridge, shade = np.zeros(len(p)), np.zeros(len(p)), np.zeros(len(p))
    best = np.zeros(len(p))
    direction = np.zeros((len(p), 3))
    cache = {}
    for index, (name, points, amp, width) in enumerate(folds):
        if name not in cache:
            u, v, weight, period = view(p, n, name)
            cache[name] = u, v, weight, period
        u, v, weight, period = cache[name]
        d, t = along_line(u, v, points, period)
        taper = np.clip(np.sin(np.pi * np.clip(t, .0, 1)), 0, 1) ** .5 * weight
        strength = min(1.25, amp / .0075)
        ragged = 1 + .22 * np.sin(t * 17 + index * 2.3) + .12 * np.sin(t * 43 + index)
        core = np.exp(-((d + 1.05 * width) / (.42 * width * ragged)) ** 4) * taper * strength
        crease = np.maximum(crease, core)
        ridge = np.maximum(ridge, np.exp(-((d - .10 * width) / (.45 * width * ragged)) ** 2) * taper * strength)
        shade += taper * strength * (.9 * np.exp(-((d - .2 * width) / (1.2 * width)) ** 2)
                                     - np.exp(-((d + 1.5 * width) / (1.3 * width)) ** 2))
        near = taper * np.exp(-(d / (2.6 * width)) ** 2)
        take = near > best
        if take.any():
            pts = np.array(points, float)
            chord = pts[-1] - pts[0]
            chord /= np.linalg.norm(chord)
            if name.startswith("leg"):
                side = 1 if name.endswith("_l") else -1
                tangent = np.column_stack((side * -n[:, 1], n[:, 0] * side, np.zeros(len(p))))
                world = tangent * chord[0] + np.array((0, 0, 1)) * chord[1]
            elif name.startswith("sleeve"):
                side = 1 if name.endswith("_l") else -1
                axis = (ELBOW - SHOULDER) * (side, 1, 1)
                axis /= np.linalg.norm(axis)
                world = np.cross(n, axis) * chord[0] * side + axis * chord[1]
            else:
                world = np.tile(np.array((chord[0], 0, chord[1])), (len(p), 1))
            direction[take] = world[take]
            best[take] = near[take]
    return np.clip(crease, 0, 1), np.clip(ridge, 0, 1), np.clip(shade, -1, 1), direction, best


def seams(p, n, table):
    """Per texel: ink line coverage and light edge or stitch coverage."""
    dark, light = np.zeros(len(p)), np.zeros(len(p))
    cache = {}
    for name, points, kind in table:
        if name not in cache:
            cache[name] = view(p, n, name)
        u, v, weight, period = cache[name]
        d, t = along_line(u, v, points, period)
        length = np.linalg.norm(np.diff(np.array(points, float), axis=0), axis=1).sum()
        on = weight > .5
        dash = (np.sin(t * length / .0062 * math.pi) > -.25) & on
        if kind == "stitch":
            light = np.maximum(light, (np.abs(d) < .0010) * dash * .85)
            dark = np.maximum(dark, (np.abs(d + .0019) < .0009) * on * .7)
            continue
        wide = 1.6 if kind == "welt" else 1.0
        dark = np.maximum(dark, (1 - smooth(.0013 * wide, .0021 * wide, np.abs(d))) * on)
        light = np.maximum(light, (1 - smooth(.0009, .0016, np.abs(d - .0034 * wide))) * on * .8)
        light = np.maximum(light, (np.abs(d - .0068 * wide) < .0007) * dash * .7)
        if kind == "welt":
            dark = np.maximum(dark, (np.abs(d + .0072) < .0009) * dash * .55)
            light = np.maximum(light, (1 - smooth(.0008, .0015, np.abs(d + .0046))) * on * .55)
    return dark, light
