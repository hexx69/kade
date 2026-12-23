"""Regrade the Rocketbox atlases and pack linear roughness in normal-map alpha."""
from pathlib import Path
from random import Random
import sys
import math

import numpy as np
from PIL import Image, ImageDraw

folder = Path(sys.argv[1])
rng = np.random.default_rng(172)
brush = Random(122)
size = 2048
y, x = np.ogrid[:size, :size]
u, v = x / size, y / size


def bump(cx, cy, rx, ry):
    return np.exp(-((u - cx) / rx)**2 - ((v - cy) / ry)**2)


def smooth(a):
    a = np.clip(a, 0, 1)
    return a * a * (3 - 2 * a)


def paint(channel, foreground, weight):
    channel += (foreground - channel) * weight


def grain(scale):
    seed = rng.integers(0, 255, (scale, scale), dtype=np.uint8)
    return np.asarray(Image.fromarray(seed).resize((size, size), Image.Resampling.BICUBIC),
                      dtype=np.float32) / 127.5 - 1


def export(part, color, height, rough, renormal, strength):
    base = Image.open(folder / f'm013_{part}_normal.jpg').convert('RGB')
    normal = np.asarray(base, dtype=np.float32) / 127.5 - 1
    dy, dx = np.gradient(height)
    normal[:, :, 0] = normal[:, :, 0] * renormal - dx * strength
    normal[:, :, 1] = normal[:, :, 1] * renormal - dy * strength
    normal[:, :, 2] = np.maximum(.15, normal[:, :, 2])
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    packed = np.concatenate(((normal * .5 + .5) * 255, rough[:, :, None] * 255), axis=2)
    packed = np.round(packed / np.array([2, 2, 3, 2])) * np.array([2, 2, 3, 2])
    surface = Image.fromarray(np.uint8(np.clip(packed, 0, 255)), 'RGBA')
    if part == 'body':
        surface = surface.resize((1024, 1024), Image.Resampling.LANCZOS)
    surface.save(folder / f'{part}-surface.png')
    Image.fromarray(np.uint8(np.clip(color, 0, 255)), 'RGB').save(
        folder / f'{part}-color.jpg', quality=92, subsampling=0)


def face():
    color = np.array(Image.open(folder / 'm013_head_color.jpg').convert('RGB'), dtype=np.float32)
    skin = smooth((color[:, :, 0] - 54) / 58) * smooth((v - .29) / .13)
    cheek = bump(.408, .676, .052, .054) + bump(.596, .673, .057, .052)
    temple = bump(.32, .638, .042, .08) + bump(.69, .644, .05, .082)
    lips = bump(.496, .588, .045, .012)
    sockets = bump(.426, .704, .041, .015) + bump(.566, .703, .043, .015)
    beard = (bump(.49, .545, .105, .044) + .6 * bump(.394, .569, .042, .067) +
             .6 * bump(.60, .565, .039, .071) + .39 * bump(.492, .607, .052, .01))
    mottling = 5.2 * grain(85) + 8.2 * grain(29)
    spots = Image.new('L', (size, size))
    pen = ImageDraw.Draw(spots)
    for _ in range(23500):
        px, py = brush.randrange(650, 1400), brush.randrange(950, 1450)
        weight = beard[py, px] * skin[py, px]
        if brush.random() < weight:
            pen.line((px, py, px + brush.choice((-2, -1, 1, 2)), py + brush.randrange(1, 5)),
                     fill=brush.randrange(60, 225))
    stubble = np.asarray(spots, dtype=np.float32) / 255
    pores = grain(790) * .58 + grain(390) * .34 + grain(194) * .08
    freckles = np.maximum(grain(390) - .59, 0) * 26 * (cheek + bump(.497, .65, .04, .055))
    color[:, :, 0] += skin * (mottling + 2*cheek - 5*sockets - 15*beard - 50*stubble - freckles)
    color[:, :, 1] += skin * (mottling - 1.5*cheek - 5*sockets - 5*beard - 38*stubble - freckles - 9*lips)
    color[:, :, 2] += skin * (mottling + 8*temple + 3*sockets - 3*beard - 25*stubble - freckles)
    # Asymmetrical eyebrow hairs and a translucent lash edge in the face UV.
    brows = Image.new('L', (size, size))
    pen = ImageDraw.Draw(brows)
    for side in (-1, 1):
        for _ in range(210):
            t = brush.random()
            px = int((.5 + side * (.027 + .083 * t)) * size)
            py = int((.751 + .013*math.sin(t * 3.28) + brush.uniform(-.006, .005)) * size)
            pen.line((px, py, px + side*brush.randrange(3, 9), py + brush.randrange(2, 11)),
                     fill=brush.randrange(46, 158))
        for _ in range(82):
            t = brush.random()
            px = int((.5 + side * (.043 + .046 * t)) * size)
            py = int((.731 - .007*t*t + brush.uniform(-.002, .001)) * size)
            pen.line((px, py, px + side*brush.randrange(1, 4), py + brush.randrange(1, 5)),
                     fill=brush.randrange(50, 138))
    fibers = np.asarray(brows, dtype=np.float32) / 255
    color *= (1 - .33 * fibers)[:, :, None]
    # Put the shadow in the sclera atlas so the apparent lid opening stays soft.
    iris_radius = ((u - .263) / .018)**2 + ((v - .067) / .019)**2
    sclera = bump(.263, .067, .043, .046) * smooth((iris_radius - .9) / 1.5)
    color *= (1 - (.14 * sclera + .10 * bump(.258, .044, .030, .009)))[:, :, None]
    height = skin * (pores * .71 + 1.2 * stubble + .085 * np.sin(x * 1.36) * lips)
    rough = np.clip(.57 + .15*beard + .09*temple + .05*pores - .21*lips -
                    .14*bump(.495, .649, .028, .031), .31, .88)
    export('head', color, height, rough, .88, .20)


def clothes():
    color = np.array(Image.open(folder / 'm013_body_color.jpg').convert('RGB'), dtype=np.float32)
    r, g, b = color.transpose(2, 0, 1).copy()
    visible = smooth((r + g + b - 28) / 55)
    denim = smooth((b - r - 4) / 13) * smooth((v - .544) / .071)
    sleeve = smooth((v - .155)/.025) * smooth((.57-v)/.025)
    torso = (np.abs(u-.5) < .247) * smooth((v - .132) / .035)
    jacket = np.maximum(sleeve, torso) * (1 - denim) * visible
    warm = smooth((r - b - 10)/21)
    center = smooth((.087 - np.abs(u - .50)) / .022)
    opening = smooth((v - .154) / .022) * smooth((.534 - v) / .015)
    inset = smooth((.054 - np.abs(u - .50)) / .021) * smooth((v - .507) / .016) * smooth((.593 - v) / .016)
    knit = np.clip(center * opening * smooth((r - b - 4)/14) + inset * visible, 0, 1)
    # Keep the facing teal and remove the original placket studs from the jersey.
    placket = smooth((.018 - np.abs(u - .50)) / .010) * opening * visible
    knit = np.maximum(knit, placket)
    collar = (1-knit) * warm * jacket
    jacket *= 1 - knit
    wear = 4.7 * grain(73) + 7.3 * grain(25)
    twill = np.sin((x + y * .65) * 2.08)
    basket = np.sin(x*1.9) * np.cos(y*1.76)
    luminance = r*.28 + g*.60 + b*.12
    for i, tone in enumerate((.79, 1.04, 1.03)):
        paint(color[:, :, i], luminance*tone + [10, 24, 25][i] + wear + 1.7*twill, jacket*.91)
        paint(color[:, :, i], [126, 126, 110][i] + (luminance-65)*.14 + wear*.7 + 2.1*basket, knit)
        paint(color[:, :, i], luminance*.81 + [10, 16, 14][i], collar*.68)
        color[:, :, i] += denim * (wear*.65 + 1.5*twill + [3, 4, 5][i])
    # Distribute repeated fine diagonal ribs across both garment islands.
    cloth = np.clip(jacket + knit + denim, 0, 1)
    shoe = (v < .145) * (np.abs(u-.5) < .28) * visible
    leather = shoe * smooth((r - b - 14) / 34)
    scuffs = np.maximum(grain(53) - .14, 0) * grain(287) * 13
    toe = bump(.290, .101, .044, .063) + bump(.711, .101, .044, .063)
    for i, value in enumerate((111, 87, 70)):
        paint(color[:, :, i], value + (luminance - 76)*.84 + (5 + scuffs)*toe, leather*.64)
    rough = np.clip(.69 + .21*cloth + .12*shoe + grain(180)*.045, 0, 1)
    height = cloth * (.26*basket + .29*twill + .53*grain(650)) + shoe*.21*grain(440)
    export('body', color, height, rough, .92 - .61*placket, .24)


face()
clothes()
