"""Opaque sculpted curls and scalp core for Kade."""
import math

import numpy as np

from ink import normalize

CENTRE = np.array((0, -.004, 1.628))


def hairline(a):
    """Elevation above which the scalp grows hair, by angle from the face. Uneven on purpose."""
    signed = a
    a = abs(a)
    rows = ((0, .36), (.35, .39), (.62, .31), (.85, .13), (1.12, -.23), (1.34, -.22), (1.55, .02),
            (1.90, .04), (2.20, -.36), (2.70, -.55), (math.pi, -.59))
    base = np.interp(a, [r[0] for r in rows], [r[1] for r in rows])
    return base + .064 * math.sin(signed * 8.3 + .6) + .045 * math.sin(signed * 19)


def angles(p):
    d = p - CENTRE
    r = np.linalg.norm(d, axis=-1)
    return np.arctan2(d[..., 0], -d[..., 1]), np.arcsin(np.clip(d[..., 2] / np.maximum(r, 1e-9), -1, 1))


class Scalp:
    def __init__(self, p, tri):
        a, b, c = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
        cross = np.cross(b - a, c - a)
        centre = (a + b + c) / 3
        az, el = angles(centre)
        normal = normalize(cross)
        out = np.sum(normal * (centre - CENTRE), 1) > 0
        grown = np.array([e > hairline(x) for x, e in zip(az, el)])
        # Ears stick out from the skull and grow no hair.
        use = grown & out & (centre[:, 2] > 1.55) & (np.abs(centre[:, 0]) < .083)
        self.a, self.b, self.c, self.n = a[use], b[use], c[use], normal[use]
        area = np.linalg.norm(cross[use], axis=1)
        self.chance = area / area.sum()

    def roots(self, count, rng, gap, edge=False):
        chance = self.chance
        if edge:
            az, el = angles((self.a + self.b + self.c) / 3)
            depth = el - np.array([hairline(a) for a in az])
            chance = chance * np.exp(-(depth / .18)**2)
            chance = chance / chance.sum()
        pick = rng.choice(len(self.a), count * 8, p=chance)
        u, v = rng.random(len(pick)), rng.random(len(pick))
        flip = u + v > 1
        u[flip], v[flip] = 1 - u[flip], 1 - v[flip]
        p = self.a[pick] + (self.b[pick] - self.a[pick]) * u[:, None] + (self.c[pick] - self.a[pick]) * v[:, None]
        n = self.n[pick]
        chosen = []
        for i in range(len(p)):
            if all(np.sum((p[i] - p[j]) ** 2) > gap ** 2 for j in chosen):
                chosen.append(i)
            if len(chosen) == count:
                break
        return p[chosen], n[chosen]


def sculpted_curls(scalp, count, steps, edge_count=0, seed=62):
    """Closed ringlets for the opaque game material, laid over the scalp core."""
    rng = np.random.default_rng(seed)
    roots, normals = scalp.roots(count, rng, .006)
    if edge_count:
        edge_roots, edge_normals = scalp.roots(edge_count, rng, .008, edge=True)
        roots, normals = np.concatenate((roots, edge_roots)), np.concatenate((normals, edge_normals))
    t = np.linspace(0, 1, steps + 1)
    sides = 4
    ring = np.linspace(0, math.tau, sides, endpoint=False)
    points, normals_out, uv, indices = [], [], [], []
    for index, (root, normal) in enumerate(zip(roots, normals)):
        az, el = angles(root)
        crown = float(np.clip((el - .32) / .64, 0, 1))
        front = max(0, math.cos(az))
        flow = np.array((.34, -.45 * front, -.95 + 1.25 * crown)) + rng.normal(0, .24, 3)
        along = normalize(flow - normal * (flow @ normal))
        across = np.cross(normal, along)
        radius = rng.uniform(.0065, .0128) * (1 + .28 * crown)
        phase = rng.uniform(-.9, .9)
        angle = phase + t * rng.uniform(3.65, 4.95)
        width = rng.uniform(.0034, .0061)
        lift = rng.uniform(.006, .012) + .006 * crown
        if index >= count:
            lift *= .53
        rise = np.sin(np.pi * t)**.72 * lift
        path = (root + along * (t * rng.uniform(.012, .030))[:, None]
                + across * (radius * (np.sin(angle) - np.sin(phase)))[:, None]
                + normal * (rise + radius * .55 * (np.cos(phase) - np.cos(angle)) - .0017)[:, None])
        tangent = normalize(np.gradient(path, axis=0))
        outward = normalize(normal - tangent * (tangent @ normal)[:, None])
        binormal = np.cross(tangent, outward)
        radial = outward[:, None] * np.cos(ring)[None, :, None] + binormal[:, None] * np.sin(ring)[None, :, None]
        taper = np.interp(t, (0, .18, .65, 1), (.38, 1, .85, .04))
        p = path[:, None] + radial * (width * taper[:, None, None])
        points.append(p.reshape(-1, 3))
        normals_out.append(radial.reshape(-1, 3))
        lane = rng.integers(0, 12)
        u = (lane + np.array((.47, .20, .035, .76))) / 12
        uv.append(np.stack(np.broadcast_arrays(u[None, :], t[:, None]), axis=-1).reshape(-1, 2))
        base = index * (steps + 1) * sides
        for k in range(steps):
            for j in range(sides):
                a = base + k * sides + j
                b = base + k * sides + (j + 1) % sides
                indices.extend(((a, b, a + sides), (b, b + sides, a + sides)))
        end = base + steps * sides
        indices.extend(((end, end + 1, end + 2), (end, end + 2, end + 3)))
    return np.concatenate(points), np.concatenate(normals_out), np.concatenate(uv), np.asarray(indices)



def cap(head_p, head_n, head_tri, lift=.008):
    """A lumpy inner volume under the curls, so no skin shows between them."""
    az, el = angles(head_p)
    depth = np.array([e - hairline(a) for a, e in zip(az, el)])
    # Stop short of the hairline: the curls alone make the broken edge.
    temples = (np.abs(az) > .94) & (np.abs(az) < 1.69)
    edge = np.where(temples, -.021, .048)
    keep = (depth > edge) & (head_p[:, 2] > 1.55) & (np.abs(head_p[:, 0]) < .082)
    tri = head_tri[keep[head_tri].all(1)]
    used = np.unique(tri)
    index = np.full(len(head_p), -1)
    index[used] = np.arange(len(used))
    p, n = head_p[used], head_n[used]
    grow = np.clip(depth[used] / .45, 0, 1)
    q = p * 174
    bump = (np.sin(q[:, 0] * 1.7 + np.sin(q[:, 2])) * np.sin(q[:, 1] * 1.3 + np.sin(q[:, 0]))
            * np.sin(q[:, 2] * 1.9 + np.sin(q[:, 1])))
    crown = np.clip((el[used] - .27) / .70, 0, 1)
    out = p + n * (.0018 + lift * grow * (1 + .82 * bump) + .006 * crown)[:, None]
    a, e = angles(out)
    seam = index[tri]
    u = a / math.tau + .5
    v = (e + .7) / 2.29
    wraps = np.ptp(u[seam], axis=1) > .5
    wrap_corners = wraps[:, None] & (u[seam] < .5)
    if np.any(wrap_corners):
        # The duplicated corners unwrap over the final strip of the atlas.
        dup = seam[wrap_corners]
        seam[wrap_corners] = np.arange(len(dup)) + len(out)
        out = np.concatenate((out, out[dup]))
        n = np.concatenate((n, n[dup]))
        u = np.concatenate((u, u[dup] + 1))
        v = np.concatenate((v, v[dup]))
    uv = np.column_stack((np.minimum(.994, .505 + .44 * u), .04 + .92 * v))
    return out, normalize(n + (out - CENTRE) * 3), uv, seam
