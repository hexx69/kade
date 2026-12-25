"""Kade's receding temples, broken curl clusters and nape."""
import math
import random

from mathutils import Vector
from mathutils.noise import noise_vector

from geometry import Surface, batch, grid, mesh_object, ridge_weights, tube

CENTER = Vector((0, -.057, 1.666))


def make_hair(body, count=157):
    randomizer = random.Random(68)
    skull = Surface(body)

    def hairline(a):
        front = (1 + math.cos(a)) / 2
        receding = .14 * math.exp(-((abs(a) - .69) / .23) ** 2)
        around_ear = .24 * math.exp(-((abs(a) - 1.55) / .30) ** 2)
        broken_edges = .067 * math.sin(3 * a) + .044 * math.sin(11 * a + .8)
        return -.48 + .93 * front ** 2 + receding + around_ear + broken_edges

    def scalp(a, e, offset=0):
        direction = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        p = skull.ray(CENTER + direction * .34, -direction)
        return (p if p is not None else CENTER + direction * .09) + direction * offset, direction

    def core(u, v):
        a = (u - .5) * math.tau
        e = hairline(a) + (1.567 - hairline(a)) * v
        p, _ = scalp(a, e, .002 + .006 * math.sin(v * math.pi / 2) + .0044 * math.sin(a * 17 + v * 16) * math.sin(v * 2.4))
        return p

    v, f = grid(76, 19, core, wrap=True)
    uv = [(i % 76 / 75, i // 76 / 18) for i in range(len(v))]
    cap = mesh_object("Hair core", v, f, "Hair core", uv)
    ridge_weights(cap, fixed={"head": 1})

    batches = [[], [], []]
    for i in range(count):
        a = randomizer.uniform(-math.pi, math.pi)
        e = hairline(a) + (1.48 - hairline(a)) * randomizer.random() ** 1.22
        root, n = scalp(a, e, .001)
        trail = n.cross(Vector((0, 0, 1))).normalized()
        if a < -.50:
            trail.negate()
        lift = trail.cross(n).normalized()
        spread = randomizer.uniform(.008, .015) * (1.08 if abs(a) < 1 else .86)
        direction = randomizer.uniform(-.7, .7)
        handed = -1 if i % 5 == 0 else 1
        color = randomizer.choices([0, 1, 2], [7, 5, 2])[0]
        phase = randomizer.uniform(-.9, .9)
        fuzz = noise_vector(root * 121).x * .003
        for j in range(1 + (i % 3 == 0)):
            path = []
            steps = 12 if j == 0 else 9
            for k in range(steps):
                t = k / (steps - 1)
                arch = math.sin(math.pi * t) ** .7
                spin = phase + t * 5.8 * handed
                r = spread * (.7 + .22 * j) * arch
                p = (root + trail * (t * spread * 1.8 + math.cos(spin) * r)
                     + lift * (t * direction * spread + math.sin(spin) * r + j * .0015)
                     + n * (arch * (spread * 1.26 + fuzz) + t * .0009))
                path.append(p)
            radii = [.00033 + (.00185 if j == 0 else .00072) * max(0, math.sin(math.pi * t / (steps - 1))) ** .68
                     for t in range(steps)]
            batches[color].append(tube(path, radii, 5 if j == 0 else 3))

    curls = []
    for i, (material, strands) in enumerate(zip(("Hair", "Hair warm", "Hair light"), batches)):
        obj = batch(f"Curl groups {i}", material, strands)
        ridge_weights(obj, fixed={"head": 1})
        curls.append(obj)
    return [cap, *curls]
