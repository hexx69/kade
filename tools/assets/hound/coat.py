"""Engrave the coat from original strokes laid along the sculpted planes."""
from math import cos, exp, sin
from random import Random
from PIL import Image, ImageDraw
from relief import SIDE, stroke

SIZE = 4096
ATLAS_SIZE = 2048
rng = Random(713)
PARCHMENT = (192,168,146)
INK = (46,36,29)


def position(u,v):
    return -.52+u*1.14,.92-v*.92


def patch(x,z,cx,cz,w,h):
    return exp(-((x-cx)/w)**2-((z-cz)/h)**2)


def landscape(x,z):
    shadow = sum(max(0,-stroke(x,z,mark)) for mark in SIDE)*18
    shadow += .38*patch(x,z,-.054,.49,.12,.077)
    shadow += .31*patch(x,z,.143,.435,.142,.061)
    shadow += .29*patch(x,z,-.228,.438,.047,.107)
    shadow += .33*patch(x,z,.332,.739,.035,.11)
    shadow += .26*patch(x,z,.401,.801,.045,.035)
    shadow += .22*patch(x,z,-.251,.295,.108,.064)
    pale = .23*patch(x,z,.522,.808,.052,.032)
    pale += .18*patch(x,z,-.08,.639,.27,.038)
    return min(.78,shadow),pale


def direction(x,z):
    # Sagittal growth: laid back on the loin, fanned over the quarters,
    # vertical around the neck and legs, swept forward on the face.
    axis = .11+.61*patch(x,z,.173,.530,.158,.125)
    axis += 1.07*patch(x,z,-.212,.487,.091,.190)
    axis += 1.29*patch(x,z,.300,.714,.078,.143)
    axis += 1.41*patch(x,z,.250,.245,.108,.214)
    axis -= 1.10*patch(x,z,-.305,.250,.131,.204)
    axis -= .40*patch(x,z,.416,.817,.081,.052)
    return axis


def ground(shadow,pale):
    return tuple(round(b*(1-.35*shadow)+(246-b)*pale) for b in PARCHMENT)


image = Image.new("RGB",(256,256))
image.putdata([ground(*landscape(*position(x/255,y/255))) for y in range(256) for x in range(256)])
image = image.resize((SIZE,SIZE),Image.Resampling.BICUBIC)
draw = ImageDraw.Draw(image)
for _ in range(44000):
    u,v = rng.random(),rng.random()
    x,z = position(u,v)
    shadow,pale = landscape(x,z)
    if rng.random() > .27+.94*shadow:
        continue
    angle = direction(x,z)+rng.gauss(0,.10)
    # A second set of finer cut strokes is reserved for the hollows.
    cross = rng.random()<shadow*.28
    if cross:
        angle += .72
    length = rng.uniform(11,24)*(1+.79*shadow)
    width = rng.choice((2,2,3)) if cross else rng.choice((2,3,3,4))
    intensity = min(.90,.32+.65*shadow+rng.uniform(-.09,.16))
    base = ground(shadow,pale)
    color = tuple(round(b+(i-b)*intensity) for b,i in zip(base,INK))
    p,q = u*SIZE,v*SIZE
    end_angle = angle+.15*sin(x*19+z*8)
    dx,dy = cos(angle),sin(angle)
    length *= SIZE/ATLAS_SIZE
    width *= SIZE/ATLAS_SIZE
    middle_x,middle_y = p+dx*length*.42,q+dy*length*.42
    end_x,end_y = p+cos(end_angle)*length,q+sin(end_angle)*length
    draw.polygon([(p,q),
                  (middle_x-dy*width*.54,middle_y+dx*width*.54),
                  (end_x,end_y),
                  (middle_x+dy*width*.39,middle_y-dx*width*.39)],fill=color)
image.resize((ATLAS_SIZE,ATLAS_SIZE),Image.Resampling.LANCZOS).save("coat.jpg",quality=94,subsampling=0)
