"""Targeted paint edits on the licensed Rocketbox diffuse maps."""
import math
import random

from PIL import Image


def smooth(edge0, edge1, value):
    t = min(1, max(0, (value-edge0)/(edge1-edge0)))
    return t*t*(3-2*t)


def outfit(image):
    pixels = image.load()
    width, height = image.size
    for y in range(height):
        v = y/height
        for x in range(width):
            u = x/width
            r, g, b, alpha = pixels[x,y]
            # The exposed front shirt and its ink are one UV island. Paint
            # both with the same cloth values so the old print cannot ghost.
            if .439 < u < .561 and .382 < v < .617 and b > g*1.07 and (b > r*1.28 or r > g*1.18):
                fold=2*math.sin(u*156+v*41)+1.2*math.sin(u*941+v*147)
                shade=round(45+(v-.49)*31+fold)
                pixels[x,y]=(shade,shade+1,shade+2,alpha)
                continue
            if b > r*1.31 and g > r*1.22 and .013 < v < .861:
                shade = min(58, round(18 + .27*g))
                pixels[x,y] = (shade, shade+1, shade+2, alpha)
            # The original brown hands are separate bottom UV islands. Their
            # undertone is shifted toward the Finn head's jaw and neck.
            if v > .824 and (u < .192 or u > .803) and r > g*1.09 and g > b*1.05:
                pixels[x,y] = (min(255,r+13),min(255,g+19),min(255,b+19),alpha)
    return image


def head(image):
    pixels = image.load()
    width,height = image.size
    grain = random.Random(717)
    for y in range(int(.258*height),int(.597*height)):
        v = y/height
        for x in range(int(.28*width),int(.72*width)):
            u = x/width
            r,g,b,a = pixels[x,y]
            if r < 100 or r < 1.06*g or g < 1.04*b:
                continue
            jaw = 1-smooth(.28,1,math.hypot((u-.5)/.205,(v-.478)/.113))
            lips = math.hypot((u-.50)/.074,(v-.399)/.036)
            beard = jaw*smooth(.82,1.29,lips)*smooth(.395,.442,v)
            fleck = grain.random()
            under_eye = (1-smooth(.17,1,math.hypot((abs(u-.5)-.075)/.060,(v-.306)/.027)))
            drop = beard*(9+32*fleck**5)+under_eye*14
            pixels[x,y] = (round(r-drop),round(g-drop*.87),round(b-drop*.79+under_eye*1.6),a)
    return image
