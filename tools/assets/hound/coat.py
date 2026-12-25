"""Draw the coat in sagittal projection. Strokes bend with the body contours."""
from math import exp, sin
from random import Random
from PIL import Image, ImageDraw

SIZE = 2048
rng = Random(713)


def tone(u,v):
    x,z = -.52+u*1.14,.92-v*.92
    saddle = exp(-((z-.599)/.064)**2-((x+.018)/.31)**4)
    throat = exp(-((z-.675)/.122)**2-((x-.365)/.075)**2)
    cheeks = exp(-((z-.815)/.026)**2-((x-.440)/.031)**2)
    muzzle = exp(-((z-.786)/.035)**2-((x-.512)/.074)**2)
    wrist = exp(-((z-.098)/.043)**2-((x-.260)/.029)**2)
    grain = sin(30*x+8*z)*sin(21*z-3*x)
    return -31*saddle+12*throat-11*cheeks+18*muzzle-21*wrist+5*grain


def color(value):
    return tuple(round(max(0,min(255,b+value))) for b in (201,163,119))


im = Image.new("RGB",(256,256))
im.putdata([color(tone(x/255,y/255)) for y in range(256) for x in range(256)])
im = im.resize((SIZE,SIZE),Image.Resampling.BICUBIC)
draw = ImageDraw.Draw(im)
for _ in range(112000):
    u,v = rng.random(),rng.random()
    x,z = -.52+u*1.14,.92-v*.92
    value = tone(u,v)+rng.gauss(-9,12)
    angle = (1.05*exp(-((x-.22)/.135)**2)+.61*exp(-((x+.206)/.114)**2))
    if z<.36:
        angle += 1.08 if x>.08 else .83
    if z>.65:
        angle = .91*exp(-((x-.30)/.105)**2)
    angle += rng.gauss(0,.13)
    dx,dy = 1-angle*.30,angle
    length = rng.uniform(3,17)
    if rng.random()<.26:
        length *= 1.7
        value -= 24
    p,q = u*SIZE,v*SIZE
    draw.line([(p,q),(p+dx*length*.50,q+dy*length*.52),
               (p+dx*length,q+dy*length)],color(value),width=rng.choices([1,2,3],[5,5,1])[0])
im.save("coat.jpg",quality=91,subsampling=0)
