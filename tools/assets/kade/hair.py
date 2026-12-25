"""Short curls for Kade, cut from 04saken's long curly strands (CC BY 4.0, see docs/ASSETS.md).

The downloaded hair hangs to the shoulders. Only the curled end of each strand is kept, and those ringlets
are replanted over the scalp, combed forward on top and down at the sides and nape. numpy only."""
import math

import numpy as np

from ink import normalize

CENTRE = np.array((0, -.004, 1.628))


def components(faces, count):
    parent = np.arange(count)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for face in faces:
        for v in face[1:]:
            if v >= 0:
                parent[find(v)] = find(face[0])
    out = {}
    for i, face in enumerate(faces):
        out.setdefault(find(face[0]), []).append(i)
    return list(out.values())


def read_obj_uv(path):
    """The source OBJ's UVs per face corner, in the file's face order, which MPFB preserves."""
    uv, faces = [], []
    for line in open(path):
        if line.startswith("vt "):
            uv.append([float(x) for x in line.split()[1:3]])
        elif line.startswith("f "):
            corners = [c.split("/") for c in line.split()[1:]]
            faces.append([(int(c[0]) - 1, int(c[1]) - 1) for c in corners])
    return np.array(uv), faces


def tips(points, faces, length):
    """For every long strand, the faces within `length` of its lower end, measured along the strand."""
    out = []
    for group in components(faces, len(points)):
        if not 20 <= len(group) <= 80:
            continue
        verts = sorted({v for f in group for v in faces[f] if v >= 0})
        edges = {v: [] for v in verts}
        for f in group:
            ring = [v for v in faces[f] if v >= 0]
            for a, b in zip(ring, ring[1:] + ring[:1]):
                d = float(np.linalg.norm(points[a] - points[b]))
                edges[a].append((b, d))
                edges[b].append((a, d))
        start = min(verts, key=lambda v: points[v, 2])
        far = {v: 1e9 for v in verts}
        far[start] = 0
        queue = [start]
        while queue:
            v = queue.pop()
            for b, d in edges[v]:
                if far[v] + d < far[b] - 1e-6:
                    far[b] = far[v] + d
                    queue.append(b)
        keep = [f for f in group if max(far[v] for v in faces[f] if v >= 0) < length]
        if len(keep) < 6:
            continue
        used = sorted({v for f in keep for v in faces[f] if v >= 0})
        d = np.array([far[v] for v in used])
        root = points[[v for v, k in zip(used, d) if k > d.max() * .75]].mean(0)
        end = points[[v for v, k in zip(used, d) if k < d.max() * .25]].mean(0)
        axis = end - root
        if np.linalg.norm(axis) < .012:
            continue
        out.append((keep, used, root, normalize(axis), np.array([far[v] for v in used])))
    return out


def hairline(a):
    """Elevation above which the scalp grows hair, by angle from the face. Uneven on purpose."""
    signed = a
    a = abs(a)
    rows = ((0, .36), (.35, .39), (.62, .36), (.85, .22), (1.12, -.11), (1.34, -.18), (1.55, .04),
            (1.90, .08), (2.20, -.28), (2.70, -.50), (math.pi, -.54))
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

    def roots(self, count, rng, gap):
        pick = rng.choice(len(self.a), count * 8, p=self.chance)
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


def rotation(a, b):
    v, c = np.cross(a, b), float(a @ b)
    k = np.array(((0, -v[2], v[1]), (v[2], 0, -v[0]), (-v[1], v[0], 0)))
    return np.eye(3) + k + k @ k / max(1 + c, 1e-6)


def twist(axis, angle):
    k = np.array(((0, -axis[2], axis[1]), (axis[2], 0, -axis[0]), (-axis[1], axis[0], 0)))
    return np.eye(3) + math.sin(angle) * k + (1 - math.cos(angle)) * k @ k


def curls(points, faces, corner_uv, scalp, count, length, lift, seed, scale=1.0, gap=.008):
    """Transplant `count` ringlets. Returns positions, normals, uvs and triangles."""
    rng = np.random.default_rng(seed)
    stock = tips(points, faces, length)
    roots, normals = scalp.roots(count, rng, gap)
    P, N, U, I = [], [], [], []
    base = 0
    for root, normal in zip(roots, normals):
        az, el = angles(root)
        front = math.cos(az) * .5 + .5
        top = max(0, min(1, (el - .35) / .6))
        # Combed up and across on top, falling at the sides and nape.
        flow = np.array((.55 * top + .10 * math.sin(az * 3), -.9 * top * front - .22 * front + .35 * (1 - front) * top,
                         -1.0 * (1 - top) + .10 * top))
        flow += rng.normal(0, .30, 3)
        flow = normalize(flow - normal * (flow @ normal))
        keep, used, start, axis, along = stock[rng.integers(len(stock))]
        height = lift * (.55 + .9 * top) * rng.uniform(.5, 1.35)
        # Fewer and flatter around the face, so no curl floats beside the ear.
        side = abs(math.sin(az))
        height *= 1 - .5 * side * (1 - top)
        direction = normalize(flow + normal * (.10 + .55 * top * rng.random()))
        turn = rotation(axis, direction)
        turn = twist(direction, rng.uniform(-math.pi, math.pi)) @ turn
        size = scale * rng.uniform(.8, 1.15) * (1.0 if el > hairline(az) + .2 else .88)
        local = (points[used] - start) @ turn.T * size
        # Lay the ringlet along the head instead of letting it poke straight through it.
        under = local @ normal
        local -= normal * np.minimum(under, 0)[:, None] * .9
        local -= normal * (np.maximum(under, 0) - np.minimum(np.maximum(under, 0), height))[:, None] * .7
        p = root - direction * .006 + normal * (.0015 + height * .48) + local
        smooth_normal = normalize(p - CENTRE)
        index = {v: k for k, v in enumerate(used)}
        verts, uvs, tris = [], [], []
        seen = {}
        for f in keep:
            ring = []
            for (v, t) in corner_uv[1][f]:
                key = (v, t)
                if key not in seen:
                    seen[key] = len(verts)
                    verts.append(index[v])
                    uvs.append(corner_uv[0][t])
                ring.append(seen[key])
            tris += [(ring[0], ring[k], ring[k + 1]) for k in range(1, len(ring) - 1)]
        P.append(p[verts])
        N.append(smooth_normal[verts])
        U.append(np.array(uvs))
        I.append(np.array(tris) + base)
        base += len(verts)
    return np.concatenate(P), np.concatenate(N), np.concatenate(U), np.concatenate(I)


def cap(head_p, head_n, head_tri, lift=.0065, seed=3):
    """A lumpy inner volume under the curls, so no skin shows between them."""
    az, el = angles(head_p)
    depth = np.array([e - hairline(a) for a, e in zip(az, el)])
    # Stop short of the hairline: the curls alone make the broken edge.
    temples = (np.abs(az) > .94) & (np.abs(az) < 1.69)
    edge = np.where(temples, -.006, .099)
    keep = (depth > edge) & (head_p[:, 2] > 1.55) & (np.abs(head_p[:, 0]) < .082)
    tri = head_tri[keep[head_tri].all(1)]
    used = np.unique(tri)
    index = np.full(len(head_p), -1)
    index[used] = np.arange(len(used))
    p, n = head_p[used], head_n[used]
    grow = np.clip(depth[used] / .45, 0, 1)
    q = p * 140
    bump = (np.sin(q[:, 0] * 1.7 + np.sin(q[:, 2])) * np.sin(q[:, 1] * 1.3 + np.sin(q[:, 0]))
            * np.sin(q[:, 2] * 1.9 + np.sin(q[:, 1])))
    crown = np.clip((el[used] - .27) / .70, 0, 1)
    out = p + n * (.0018 + lift * grow * (1 + .66 * bump) + .007 * crown)[:, None]
    a, e = angles(out)
    uv = np.column_stack((a / math.tau * 3, e / 1.6))
    return out, normalize(n + (out - CENTRE) * 3), uv, index[tri]
