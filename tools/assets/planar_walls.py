"""Remove source subdivisions from axis-aligned walls while preserving every aperture."""
from collections import Counter, defaultdict
import math
import struct

from lod_pass import lod_stream
from pack import VERT


def simplify(definition,blob):
    level=definition['lods'][0]
    _,packed,skin,indices,parts=lod_stream(level,blob)
    if skin or len(parts)!=1:
        return None
    vertices=list(VERT.iter_unpack(packed))
    groups=defaultdict(list)
    total_area=0.
    for ids in struct.iter_unpack('<3I',indices):
        p,q,r=[tuple(round(v,5) for v in vertices[i][:3]) for i in ids]
        u=[q[i]-p[i] for i in range(3)]
        v=[r[i]-p[i] for i in range(3)]
        normal=(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])
        axis=max(range(3),key=lambda i:abs(normal[i]))
        area=abs(normal[axis])*.5
        if area<1e-10:
            continue
        if axis==1 or p[axis]!=q[axis] or p[axis]!=r[axis]:
            return None
        side=1 if normal[axis]>0 else -1
        groups[axis,p[axis],side].append((p,q,r))
        total_area+=area
    all_vertices=bytearray()
    all_indices=[]
    simple_area=0.
    for (axis,plane,side),faces in groups.items():
        xaxis=0 if axis==2 else 2
        edges=Counter(tuple(sorted((p,q))) for face in faces for p,q in zip(face,face[1:]+face[:1]))
        strips=[]
        for (p,q),count in edges.items():
            if count==1 and p[xaxis]!=q[xaxis]:
                if p[1]!=q[1]:
                    return None
                strips.append((p[xaxis],q[xaxis],p[1]))
        # The original strips are subdivided. Rejoin horizontal edges before
        # building the minimum run of aperture-aligned rectangles.
        by_y=defaultdict(list)
        for xa,xb,y in strips:
            by_y[y].append((xa,xb))
        merged=[]
        for y,segments in by_y.items():
            start,end=None,None
            for xa,xb in sorted(segments):
                if end is None or xa>end+1e-5:
                    if end is not None:
                        merged.append((start,end,y))
                    start,end=xa,xb
                else:
                    end=max(end,xb)
            if end is not None:
                merged.append((start,end,y))
        boundaries=sorted({x for xa,xb,_ in merged for x in (xa,xb)})
        for a,b in zip(boundaries,boundaries[1:]):
            midpoint=(a+b)*.5
            cuts=sorted(y for x0,x1,y in merged if x0<midpoint<x1)
            if len(cuts)%2:
                return None
            for c,d in zip(cuts[::2],cuts[1::2]):
                if d<=c:
                    continue
                start=len(all_vertices)//VERT.size
                n=[0,0,0]
                n[axis]=side*127
                tangent=[0,0,0]
                tangent[xaxis]=127
                for x,y in ((a,c),(b,c),(b,d),(a,d)):
                    pos=[0.,y,0.]
                    pos[xaxis],pos[axis]=x,plane
                    all_vertices.extend(VERT.pack(*pos,*n,0,*tangent,127,x,y,250,24,0,0))
                order=(0,1,2,0,2,3) if side==(-1 if axis==0 else 1) else (0,2,1,0,3,2)
                all_indices.extend(start+j for j in order)
                simple_area+=(b-a)*(d-c)
    if not all_indices or not math.isclose(simple_area,total_area,rel_tol=.00015,abs_tol=.0003):
        return None
    indices=struct.pack('<'+'I'*len(all_indices),*all_indices)
    part=[dict(parts[0],indexCount=len(all_indices))]
    return [(l['screen'],all_vertices,b'',indices,part) for l in definition['lods']]


def recessed_windows(definition,blob):
    name=definition['name'].rsplit('/',1)[-1]
    openings={
        'wall-window-centered-large-03': ((.65874,2.34062),),
        'wall-window-centered-double-03': ((.36000,1.14000),(1.86000,2.64000)),
    }.get(name)
    if not openings:
        return None
    x0,y0,z0=definition['min']
    x1,y1,z1=definition['max']
    low,high=.47028,2.09795
    front_margin=.010
    material=definition['lods'][0]['parts'][0]['material']

    def make(screen,deep):
        vertices=bytearray()
        indices=[]
        def quad(points):
            x,y,z=points[0]
            a=[points[1][i]-points[0][i] for i in range(3)]
            b=[points[2][i]-points[0][i] for i in range(3)]
            n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
            mag=math.sqrt(sum(v*v for v in n))
            basis_mag=math.sqrt(sum(v*v for v in a))
            normal=[round(127*v/mag) for v in n]
            tangent=[round(127*v/basis_mag) for v in a]
            first=len(vertices)//VERT.size
            for x,y,z in points:
                vertices.extend(VERT.pack(x,y,z,*normal,0,*tangent,127,x,y,250,24,0,0))
            indices.extend(first+i for i in (0,1,2,0,2,3))

        def panel(a,b,c,d):
            quad(((a,b,z0),(a,d,z0),(c,d,z0),(c,b,z0)))

        last=x0
        for left,right in openings:
            l,r=left-front_margin,right+front_margin
            bottom,top=low-front_margin,high+front_margin
            panel(last,y0,l,y1)
            panel(l,y0,r,bottom)
            panel(l,top,r,y1)
            last=r
            if deep:
                outer=[(l,bottom,z0),(l,top,z0),(r,top,z0),(r,bottom,z0)]
                inner=[(left,low,z1),(left,high,z1),(right,high,z1),(right,low,z1)]
                for i in range(4):
                    j=(i+1)%4
                    quad((outer[j],outer[i],inner[i],inner[j]))
        panel(last,y0,x1,y1)
        part=[dict(material=material,firstIndex=0,indexCount=len(indices))]
        return screen,vertices,b'',struct.pack('<'+'I'*len(indices),*indices),part

    lods=definition['lods']
    return [make(lod['screen'],i < len(lods)-1) for i,lod in enumerate(lods)]
