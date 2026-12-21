"""Offline linear-light colour filtering and independent PBR channel mips."""
from io import BytesIO
import struct

import numpy as np
from PIL import Image

SRGB = np.arange(256,dtype=np.float32)/255
LINEAR = np.where(SRGB<=.04045,SRGB/12.92,((SRGB+.055)/1.055)**2.4)
BOX=Image.Resampling.BOX


def rgba(values):
    return Image.fromarray(np.rint(np.clip(values,0,1)*255).astype(np.uint8),'RGBA')


def resize(channel,width):
    if channel.shape==(width,width):
        return channel
    return np.asarray(Image.fromarray(channel.astype(np.float32),'F').resize((width,width),BOX))


def srgb(linear):
    return np.where(linear<=.0031308,linear*12.92,1.055*np.maximum(0,linear)**(1/2.4)-.055)


def bleed(rgb,alpha,rectangles):
    for x,y,w,h in rectangles:
        crop=rgb[y:y+h,x:x+w]
        a=alpha[y:y+h,x:x+w]
        seed=a>=.20
        if not np.any(seed) or np.all(seed):
            continue
        colors=crop.copy()
        fallback=np.median(colors[seed],axis=0)
        for _ in range(8):
            sums=np.zeros_like(colors)
            hits=np.zeros_like(a)
            for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
                fy=slice(max(0,-dy),min(h,h-dy))
                fx=slice(max(0,-dx),min(w,w-dx))
                ty=slice(max(0,dy),min(h,h+dy))
                tx=slice(max(0,dx),min(w,w+dx))
                valid=seed[fy,fx]
                sums[ty,tx]+=colors[fy,fx]*valid[:,:,None]
                hits[ty,tx]+=valid
            grow=(hits>0)&~seed
            colors[grow]=sums[grow]/hits[grow,None]
            seed|=grow
        colors[~seed]=fallback
        crop[a<.20]=colors[a<.20]


class ColourMips:
    def __init__(self,image,rectangles):
        pixels=np.asarray(image.convert('RGBA'))
        self.colour=LINEAR[pixels[:,:,:3]].copy()
        self.alpha=pixels[:,:,3].astype(np.float32)/255
        bleed(self.colour,self.alpha,rectangles)
        self.mean_encoded=srgb(self.colour).mean((0,1))

    def at(self,width):
        filtered=np.stack([resize(self.colour[:,:,i],width) for i in range(3)],axis=2)
        color=srgb(filtered)
        if width<self.alpha.shape[0]:
            # Keep broad, high-contrast atlases from noticeably lifting in
            # apparent value as the coarse filter mixes very dissimilar texels.
            maximum=self.mean_encoded+12/255
            if np.any(color.mean((0,1))>maximum):
                low,high=.65,1.
                for _ in range(9):
                    gain=(low+high)*.5
                    if np.any(srgb(filtered*gain).mean((0,1))>maximum):
                        high=gain
                    else:
                        low=gain
                color=srgb(filtered*low)
        alpha=resize(self.alpha,width)
        return rgba(np.dstack((color,alpha)))


class MaterialMips:
    def __init__(self,image):
        p=np.asarray(image.convert('RGBA'),dtype=np.float32)/255
        x,y=p[:,:,0]*2-1,p[:,:,1]*2-1
        z=np.sqrt(np.maximum(0,1-x*x-y*y))
        norm=np.maximum(1e-7,np.sqrt(x*x+y*y+z*z))
        self.normal=(x/norm,y/norm,z/norm)
        self.roughness=np.maximum(p[:,:,2],np.where(p[:,:,3]<.5,.045,.018))
        self.metal=p[:,:,3]

    def at(self,width):
        x,y,z=[resize(c,width) for c in self.normal]
        length=np.clip(np.sqrt(x*x+y*y+z*z),1e-6,1)
        rms=resize(self.roughness**2,width)
        # Variance of the discarded normal detail widens the specular lobe.
        # The saturating correction avoids a roughness jump in coarse mips.
        roughness=np.minimum(1,np.sqrt(rms+.50*(1-length)))
        return rgba(np.dstack(((x/length+1)*.5,(y/length+1)*.5,roughness,resize(self.metal,width))))


def decode_bc7(data,size):
    physical=max(size,4)
    header=[124,0x81007,physical,physical,physical**2,0,1]+[0]*11
    header += [32,4,int.from_bytes(b'DX10','little'),0,0,0,0,0]
    header += [0x1000,0,0,0,0]
    dds=b'DDS '+struct.pack('<31I5I',*header,98,3,0,1,0)
    with Image.open(BytesIO(dds+bytes(data))) as image:
        rgba_image=image.convert('RGBA')
    return rgba_image if physical==size else rgba_image.resize((size,size),Image.Resampling.NEAREST)
