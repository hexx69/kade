"""Turn a textured mesh into a printed-ink tone map: flat tones, black creases, engraved strokes
that run along the folds. Works from what any finished model carries (UVs, a normal map, a colour map,
its own curvature) so that a new garment needs no hand work. numpy and Pillow only."""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def normalize(v, axis=-1):
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-12)


def blur(a, radius):
    """Three box passes, a close stand-in for a Gaussian, on float images."""
    r = int(round(radius))
    if r < 1:
        return a.astype(np.float32)
    out = a.astype(np.float32)
    for _ in range(3):
        for axis in (0, 1):
            pad = [(r + 1, r) if k == axis else (0, 0) for k in range(out.ndim)]
            c = np.cumsum(np.pad(out, pad, mode="edge"), axis=axis, dtype=np.float64)
            n = out.shape[axis]
            hi = [slice(None)] * out.ndim
            lo = [slice(None)] * out.ndim
            hi[axis], lo[axis] = slice(2 * r + 1, 2 * r + 1 + n), slice(0, n)
            out = ((c[tuple(hi)] - c[tuple(lo)]) / (2 * r + 1)).astype(np.float32)
    return out


def sample(image, uv):
    """Bilinear lookup with v pointing up, repeating like a texture."""
    h, w = image.shape[:2]
    x = (uv[..., 0] % 1) * w - .5
    y = ((1 - uv[..., 1]) % 1) * h - .5
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    a, b = x - i, y - j
    if image.ndim == 3:
        a, b = a[..., None], b[..., None]
    i0, i1, j0, j1 = i % w, (i + 1) % w, j % h, (j + 1) % h
    return ((image[j0, i0] * (1 - a) + image[j0, i1] * a) * (1 - b)
            + (image[j1, i0] * (1 - a) + image[j1, i1] * a) * b)


def raster(uv, tri, size):
    """Which triangle owns each texel, and where in it. Row 0 is v = 1."""
    owner = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 3), np.float32)
    best = np.full((size, size), -1e9, np.float32)
    q = np.column_stack((uv[:, 0] * size - .5, (1 - uv[:, 1]) * size - .5))
    for t, (a, b, c) in enumerate(q[tri]):
        low = np.maximum(np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int), 0)
        high = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int), size - 1)
        if (high < low).any():
            continue
        det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9:
            continue
        x, y = np.meshgrid(np.arange(low[0], high[0] + 1), np.arange(low[1], high[1] + 1))
        v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / det
        w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / det
        u = 1 - v - w
        inside = np.minimum(np.minimum(u, v), w)
        # A half-texel margin closes pinholes; the triangle that really contains the texel wins.
        longest = max(np.linalg.norm(b - a), np.linalg.norm(c - a), np.linalg.norm(c - b), 1)
        hit = (inside > -.9 / longest) & (inside > best[y, x])
        if not hit.any():
            continue
        yy, xx = y[hit], x[hit]
        best[yy, xx] = inside[hit]
        owner[yy, xx] = t
        bary[yy, xx] = np.stack((u[hit], v[hit], w[hit]), -1)
    return owner, bary


def sculpt(row, deform):
    """Keep the authored smoothing while bending the skin around the new forms."""
    p, n = row["p"], row["n"]
    axis = np.eye(3)[np.argmin(np.abs(n), axis=1)]
    tangent = normalize(np.cross(axis, n)) * .0002
    across = np.cross(n, tangent)
    du = deform(p + tangent) - deform(p - tangent)
    dv = deform(p + across) - deform(p - across)
    normal = normalize(np.cross(du, dv))
    return {**row, "p": deform(p.copy()), "n": normal}


def weld(p):
    _, ids = np.unique(np.round(p * 2e4).astype(np.int64), axis=0, return_inverse=True)
    return ids.ravel()


def geometry_folds(p, tri, rounds=6):
    """Per-vertex curvature (positive on ridges) and the direction each fold runs, from the mesh alone."""
    ids = weld(p)
    n = ids.max() + 1
    q = np.zeros((n, 3))
    q[ids] = p
    f = ids[tri]
    face = np.cross(q[f[:, 1]] - q[f[:, 0]], q[f[:, 2]] - q[f[:, 0]])
    normal = np.zeros((n, 3))
    for k in range(3):
        np.add.at(normal, f[:, k], face)
    normal = normalize(normal)
    edges = np.unique(np.sort(np.concatenate((f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]])), 1), axis=0)
    edges = edges[edges[:, 0] != edges[:, 1]]
    i, j = edges[:, 0], edges[:, 1]
    e = q[j] - q[i]
    length = np.maximum(np.linalg.norm(e, axis=1), 1e-6)
    curve = np.sum((normal[j] - normal[i]) * e, 1) / length ** 2
    turn = np.sum((normal[j] - normal[i]) ** 2, 1) / length ** 2
    value, count, tensor = np.zeros(n), np.zeros(n), np.zeros((n, 3, 3))
    unit = e / length[:, None]
    outer = turn[:, None, None] * unit[:, :, None] * unit[:, None, :]
    for end in (i, j):
        np.add.at(value, end, curve)
        np.add.at(count, end, 1)
        np.add.at(tensor, end, outer)
    value /= np.maximum(count, 1)
    tensor /= np.maximum(count, 1)[:, None, None]
    for _ in range(rounds):
        t, v, c = tensor.copy(), value.copy(), np.ones(n)
        for a, b in ((i, j), (j, i)):
            np.add.at(t, a, tensor[b])
            np.add.at(v, a, value[b])
            np.add.at(c, a, 1)
        tensor, value = t / c[:, None, None], v / c
    # The fold runs where the normal changes least, inside the tangent plane.
    across = tensor + 1e9 * normal[:, :, None] * normal[:, None, :]
    _, vectors = np.linalg.eigh(across)
    return value[ids], vectors[:, :, 0][ids]


def jacobians(p, uv, tri):
    """dP/du and dP/dv per triangle."""
    a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    ua, ub, uc = uv[tri[:, 0]], uv[tri[:, 1]], uv[tri[:, 2]]
    e1, e2, d1, d2 = b - a, c - a, ub - ua, uc - ua
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-12, 1e-12, det)
    du = (e1 * d2[:, 1:2] - e2 * d1[:, 1:2]) / det[:, None]
    dv = (e2 * d1[:, 0:1] - e1 * d2[:, 0:1]) / det[:, None]
    return du, dv


class Surface:
    """One atlas: every mesh that shares it, seen texel by texel."""

    def __init__(self, meshes, size, dtype=np.float64):
        self.size = size
        offset, p, n, u, s, ao, tri, part = 0, [], [], [], [], [], [], []
        for k, m in enumerate(meshes):
            p.append(m["p"])
            n.append(m["n"])
            u.append(m["u"])
            s.append(m.get("s", m["u"]))
            ao.append(m.get("ao", np.ones(len(m["p"]))))
            tri.append(m["i"] + offset)
            part.append(np.full(len(m["i"]), k))
            offset += len(m["p"])
        self.p, self.n, self.u, self.s = (np.concatenate(x).astype(dtype, copy=False) for x in (p, n, u, s))
        self.ao = np.concatenate(ao).astype(dtype, copy=False)
        self.tri, self.part = np.concatenate(tri), np.concatenate(part)
        self.owner, self.bary = raster(self.u, self.tri, size)
        self.mask = self.owner >= 0
        t = self.owner[self.mask]
        self.t, b = t, self.bary[self.mask].astype(dtype, copy=False)
        corner = self.tri[t]
        self.pos = np.einsum("tk,tkj->tj", b, self.p[corner])
        self.nor = normalize(np.einsum("tk,tkj->tj", b, self.n[corner]))
        self.src = np.einsum("tk,tkj->tj", b, self.s[corner])
        self.open = np.einsum("tk,tk->t", b, self.ao[corner])
        self.piece = self.part[t]
        du, dv = jacobians(self.p, self.u, self.tri)
        self.du, self.dv = du[t], dv[t]
        # Metres of cloth under one texel.
        area = np.linalg.norm(np.cross(self.du, self.dv), axis=1)
        self.metre = np.sqrt(np.clip(area, 1e-8, None)) / size

    def image(self, values, fill=0.0):
        out = np.empty((self.size, self.size) + values.shape[1:], np.float32)
        out[...] = fill
        out[self.mask] = values
        return out

    def geometry(self, p=None, tri=None):
        """Broad folds from the mesh itself: curvature and direction per texel."""
        curve, direction = geometry_folds(self.p, self.tri)
        corner, b = self.tri[self.t], self.bary[self.mask].astype(np.float64)
        c = np.einsum("tk,tk->t", b, curve[corner])
        d = direction[corner]
        d *= np.where(np.sum(d * d[:, :1], 2, keepdims=True) < 0, -1, 1)
        return c, normalize(np.einsum("tk,tkj->tj", b, d))

    def map_folds(self, normal_map, parts):
        """Fine folds from a normal map: curvature at two scales and the fold direction in 3D."""
        xy = np.asarray(normal_map, np.float32)[..., :2] / 127.5 - 1
        height, width = xy.shape[:2]
        du, dv = jacobians(self.p, self.s, self.tri)
        use = np.isin(self.part, parts)
        metre = float(np.median(np.linalg.norm(du[use], axis=1))) / width
        # Divergence of the normals: ridges push them apart, creases draw them together.
        curve = (np.gradient(xy[..., 0], axis=1) - np.gradient(xy[..., 1], axis=0)) / metre
        out = {}
        for name, radius in (("fine", .0018), ("broad", .007)):
            c = blur(curve, radius / metre)
            scale = np.percentile(np.abs(c[::4, ::4]), 92) + 1e-6
            out[name] = sample(c / scale, self.src)
        gx, gy = np.gradient(blur(curve, .004 / metre), axis=1), np.gradient(blur(curve, .004 / metre), axis=0)
        r = .010 / metre
        jxx, jyy, jxy = blur(gx * gx, r), blur(gy * gy, r), blur(gx * gy, r)
        angle = .5 * np.arctan2(2 * jxy, jxx - jyy) + np.pi / 2
        c2, s2 = sample(np.cos(2 * angle), self.src), sample(np.sin(2 * angle), self.src)
        a = .5 * np.arctan2(s2, c2)
        # Image rows run down while v runs up.
        direction = (np.cos(a)[:, None] * du[self.t] * width - np.sin(a)[:, None] * dv[self.t] * height)
        out["direction"] = normalize(direction)
        strength = sample(np.hypot(jxx - jyy, 2 * jxy) / (jxx + jyy + 1e-9), self.src)
        out["strength"] = strength
        return out

    def flow(self, direction):
        """Project a 3D direction field into unit vectors in texel space."""
        direction = direction - self.nor * np.sum(direction * self.nor, 1, keepdims=True)
        a, b = self.du, self.dv
        aa, ab, bb = np.sum(a * a, 1), np.sum(a * b, 1), np.sum(b * b, 1)
        pa, pb = np.sum(direction * a, 1), np.sum(direction * b, 1)
        det = np.maximum(aa * bb - ab * ab, 1e-18)
        u, v = (pa * bb - pb * ab) / det, (pb * aa - pa * ab) / det
        out = np.column_stack((u, -v))
        return normalize(out)


def strokes(surface, flow, weight, spacing, length, width, seed, angle=0.0, scale=2):
    """Short engraved lines: seeded evenly over the cloth, traced along the flow, tapered at both ends.
    `weight` (0..1 per texel) says how likely a stroke is to start there. Returns coverage 0..1."""
    rng = np.random.default_rng(seed)
    size, mask = surface.size, surface.mask
    area = surface.metre ** 2
    expected = np.clip(weight, 0, 1) * area / (spacing * length)
    chosen = np.flatnonzero(rng.random(len(expected)) < expected)
    rows, cols = np.nonzero(mask)
    field = np.zeros((size, size, 2), np.float32)
    field[mask] = flow
    position = surface.image(surface.pos.astype(np.float32))
    metre = surface.image(surface.metre.astype(np.float32), 1.0)
    start = np.column_stack((cols[chosen], rows[chosen])).astype(np.float64)
    c, s = np.cos(angle), np.sin(angle)
    turn = np.array([[c, -s], [s, c]])
    lengths = length * rng.uniform(.55, 1.35, len(chosen))
    steps = 9
    paths = np.zeros((len(chosen), 2 * steps + 1, 2))
    alive = np.ones((len(chosen), 2 * steps + 1), bool)
    paths[:, steps] = start
    for sign, order in ((1, range(1, steps + 1)), (-1, range(1, steps + 1))):
        point = start.copy()
        heading = field[rows[chosen], cols[chosen]] @ turn.T * sign
        live = np.ones(len(chosen), bool)
        for k in order:
            ix = np.clip(np.round(point).astype(int), 0, size - 1)
            d = field[ix[:, 1], ix[:, 0]] @ turn.T
            d *= np.where(np.sum(d * heading, 1, keepdims=True) < 0, -1, 1)
            heading = d
            ds = lengths / (2 * steps) / metre[ix[:, 1], ix[:, 0]]
            ahead = point + d * ds[:, None]
            iy = np.clip(np.round(ahead).astype(int), 0, size - 1)
            # Stop at island edges: the next texel must be next door on the cloth too.
            jump = np.linalg.norm(position[iy[:, 1], iy[:, 0]] - position[ix[:, 1], ix[:, 0]], axis=1)
            live &= mask[iy[:, 1], iy[:, 0]] & (jump < lengths / steps * 1.6)
            point = np.where(live[:, None], ahead, point)
            paths[:, steps + sign * k] = point
            alive[:, steps + sign * k] = live
    canvas = Image.new("L", (size * scale, size * scale), 0)
    draw = ImageDraw.Draw(canvas)
    widths = width * rng.uniform(.7, 1.25, len(chosen)) / surface.metre[chosen] * scale
    taper = np.sin(np.linspace(.12, np.pi - .12, 2 * steps + 1)) ** .7
    for path, live, w in zip(paths * scale + scale / 2, alive, widths):
        pts, ws = path[live], (taper * w)[live]
        for k in range(len(pts) - 1):
            draw.line((*pts[k], *pts[k + 1]), fill=255, width=max(1, int(round((ws[k] + ws[k + 1]) / 2))))
    small = canvas.resize((size, size), Image.Resampling.BOX)
    return np.asarray(small, np.float32)[mask] / 255


def noise(pos, scale, seed):
    """Value noise in metres, so blotches and wobble stay put on the body."""
    rng = np.random.default_rng(seed)
    table = rng.random(4096).astype(np.float32)
    q = pos / scale
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                h = ((i[:, 0] + dx) * 73856093 ^ (i[:, 1] + dy) * 19349663 ^ (i[:, 2] + dz) * 83492791) % 4096
                w = ((f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1])
                     * (f[:, 2] if dz else 1 - f[:, 2]))
                out = out + table[h] * w
    return out


def ramp(t, stops):
    """Gradient map: stops are (position, (r, g, b))."""
    x = [s[0] for s in stops]
    return np.stack([np.interp(t, x, [s[1][k] for s in stops]) for k in range(3)], -1)


def cloth(surface, maps, palette, seed=7, grain=1.0, lines=1.0, folds=None):
    """Ink tone for cloth and leather. `maps` = {part index: (normal image or None, colour image or None)}."""
    curve, direction = surface.geometry()
    broad = np.tanh(curve / (np.percentile(np.abs(curve), 85) + 1e-6))
    fine = broad.copy()
    medium = broad.copy()
    seam = np.zeros(len(surface.pos))
    groups = {}
    for part, pair in maps.items():
        groups.setdefault(tuple(id(x) for x in pair), (pair, []))[1].append(part)
    for (normal_map, colour), parts in groups.values():
        here = np.isin(surface.piece, parts)
        if normal_map is not None:
            f = surface.map_folds(normal_map, parts)
            fine[here] = np.clip(f["fine"][here], -2, 2)
            medium[here] = np.clip(f["broad"][here], -2, 2)
            blend = smooth(.15, .6, f["strength"])[here, None] * smooth(.25, .9, np.abs(f["broad"]))[here, None]
            d = f["direction"][here]
            d *= np.where(np.sum(d * direction[here], 1, keepdims=True) < 0, -1, 1)
            direction[here] = normalize(direction[here] * (1 - blend) + d * blend)
        if colour is not None:
            grey = np.asarray(colour.convert("L"), np.float32)
            r = grey.shape[1] / 340
            high = grey - blur(grey, r)
            spread = high.std() + 1e-6
            seam[here] = np.clip(sample(high, surface.src)[here] / spread, -3, 3)
    wobble = noise(surface.pos, .045, seed) - .5
    patches = noise(surface.pos, .14, seed + 1) - .5
    open_ = surface.open
    tone = (.52 + .13 * broad + .17 * np.tanh(medium) + .10 * np.tanh(fine)
            - .55 * (1 - open_) + .10 * wobble + .13 * patches + .055 * seam * lines)
    # Two or three flat tones with narrow, clean steps between them.
    if folds is not None:
        crease, ridge, relief, drawn, proximity = folds
        amount = smooth(.16, .75, proximity)[:, None] * .78
        drawn *= np.where(np.sum(drawn * direction, axis=1, keepdims=True) < 0, -1, 1)
        direction = normalize(direction * (1 - amount) + drawn * amount)
        tone = .61 + .061 * broad + .18 * relief - .29 * (1 - open_) + .055 * wobble
    flat = .36 + .22 * smooth(.40, .47, tone) + .15 * smooth(.61, .68, tone)
    flow = surface.flow(direction)
    dark_weight = smooth(.80, .30, tone) * .9 + .12
    dark = strokes(surface, flow, dark_weight, .0046 * grain, .022 * grain, .00115 * grain, seed + 2)
    cross = strokes(surface, flow, smooth(.42, .20, tone), .0040 * grain, .014 * grain, .0010 * grain,
                    seed + 3, angle=1.05)
    light = strokes(surface, flow, smooth(.52, .82, tone) * .9 + .06, .0058 * grain, .018 * grain,
                    .0009 * grain, seed + 4, angle=.12)
    colour = ramp(flat, palette)
    colour = colour + (np.array(palette[-1][1]) - colour) * (light * (.45 + .4 * smooth(.45, .7, tone)))[:, None]
    black = np.array(palette[0][1], np.float32)
    ink = np.clip(dark * .82 + cross * .7, 0, 1)
    # Creases are solid ink, with the grooves of the normal map as the thinnest lines.
    if folds is None:
        crease = np.maximum(smooth(-.70, -1.37, medium) * .72, smooth(-1.05, -1.70, fine) * .64)
        crease = np.maximum(crease, smooth(.25, .10, tone))
        crease = np.maximum(crease, smooth(-1.3, -2.3, seam) * .58 * lines)
        ridge = np.maximum(smooth(.85, 1.65, fine) * .30, smooth(1.3, 2.6, seam) * .30 * lines)
    else:
        crease = np.maximum(crease * .92, smooth(.38, .25, tone) * .85)
        ridge *= .45
    ink = np.maximum(ink, np.clip(crease, 0, 1) * .96)
    colour = colour * (1 - ink[:, None]) + black * ink[:, None]
    return colour + (np.array(palette[-1][1]) - colour) * ridge[:, None]


def pad(image, mask, rounds=16):
    """Bleed island colours outwards so that mips and filtering never pick up empty texels."""
    image, mask = image.copy(), mask.copy()
    for _ in range(rounds):
        if mask.all():
            break
        for axis, delta in ((0, 1), (0, -1), (1, 1), (1, -1)):
            want = np.roll(mask, delta, axis=axis) & ~mask
            image[want] = np.roll(image, delta, axis=axis)[want]
            mask |= want
    return image


def to_linear(v):
    v = v / 255
    return np.where(v <= .04045, v / 12.92, ((v + .055) / 1.055) ** 2.4)


def to_srgb(v):
    return 255 * np.where(v <= .0031308, v * 12.92, 1.055 * np.maximum(v, 0) ** (1 / 2.4) - .055)


def mips(image, coverage=None):
    """Full chain averaged in linear light, so a stroked area keeps its tone when the strokes vanish.
    With an alpha channel, each level is rescaled to keep the same share of opaque texels."""
    image = np.asarray(image, np.float32)
    rgb = to_linear(image[..., :3])
    alpha = image[..., 3] / 255 if image.shape[2] == 4 else None
    target = None if alpha is None else (alpha > .5).mean()
    levels = []
    while True:
        out = np.uint8(np.clip(to_srgb(rgb) + .5, 0, 255))
        if alpha is not None:
            a = alpha
            if levels and 0 < target < 1:
                cut = np.quantile(a, 1 - target)
                a = np.clip(a * (.5 / max(cut, 1e-3)), 0, 1)
            out = np.dstack((out, np.uint8(a * 255 + .5)))
        levels.append(Image.fromarray(out))
        h, w = rgb.shape[:2]
        if h == 1 and w == 1:
            return levels

        def half(x):
            if (h > 1 and h % 2) or (w > 1 and w % 2):
                size = (max(1, w // 2), max(1, h // 2))
                def box(channel):
                    return np.asarray(Image.fromarray(channel).resize(size, Image.Resampling.BOX))
                return box(x) if x.ndim == 2 else np.stack([box(channel) for channel in x.transpose(2, 0, 1)], axis=-1)
            if h > 1:
                x = (x[0::2] + x[1::2]) / 2
            if w > 1:
                x = (x[:, 0::2] + x[:, 1::2]) / 2
            return x
        rgb = half(rgb)
        alpha = None if alpha is None else half(alpha)


def islands(uv, tri, p):
    """Connected UV islands: triangle labels."""
    parent = np.arange(len(uv))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for a, b, c in tri:
        r = find(a)
        parent[find(b)] = r
        parent[find(c)] = r
    return np.array([find(a) for a, _, _ in tri])


def repack(meshes, size, margin=6):
    """Give every island its own room in a fresh atlas at one texel density. `u` becomes the packed
    layout and `s` keeps the source layout for reading the model's own maps."""
    records = []
    for m, mesh in enumerate(meshes):
        mesh.setdefault("s", mesh["u"].copy())
        label = islands(mesh["u"], mesh["i"], mesh["p"])
        for key in np.unique(label):
            tris = mesh["i"][label == key]
            used = np.unique(tris)
            uv = mesh["u"][used]
            a, b, c = (mesh["p"][tris[:, k]] for k in range(3))
            area3 = np.linalg.norm(np.cross(b - a, c - a), axis=1).sum() / 2
            ua, ub, uc = (mesh["u"][tris[:, k]] for k in range(3))
            area2 = np.abs((ub - ua)[:, 0] * (uc - ua)[:, 1] - (uc - ua)[:, 0] * (ub - ua)[:, 1]).sum() / 2
            if area2 < 1e-10 or area3 < 1e-8:
                continue
            k = np.sqrt(area3 / area2)
            low = uv.min(0)
            records.append([m, used, (uv - low) * k, (uv - low).max(0) * k])
    records.sort(key=lambda r: -r[3][1])

    def place(scale):
        x = y = shelf = margin
        spots = []
        row = 0
        for _, _, _, extent in records:
            w, h = extent * scale + 2 * margin
            if w > size - 2 * margin:
                return None
            if x + w > size - margin:
                x, y, row = margin, y + row, 0
            if y + h > size - margin:
                return None
            spots.append((x + margin, y + margin))
            x += w
            row = max(row, h)
        return spots
    low, high = 1.0, size * 40.0
    for _ in range(40):
        middle = (low + high) / 2
        low, high = (middle, high) if place(middle) is not None else (low, middle)
    packed = [mesh["u"].copy() for mesh in meshes]
    for (m, used, local, _), (x, y) in zip(records, place(low)):
        at = local * low + (x, y)
        packed[m][used] = at / size
    for mesh, uv in zip(meshes, packed):
        mesh["u"] = uv
    return low
