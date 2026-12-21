"""2026 Northbank and Bracken. Coachwork, brightwork and wheel meshes share the same gauges."""
import math

import bpy
from convert import BASE, CONTRACT, Palette, convert, registered
from pack import Pack, publish
from shapes import between, box, clear, ellipsoid, mesh, section, tube

AXLES=(-1.44,1.39)
HUB=.324
TYRE=.329


def interp(rows,z):
    for a,b in zip(rows,rows[1:]):
        if z <= b[0]:
            t=max(0,(z-a[0])/(b[0]-a[0]))
            return [v+(w-v)*t for v,w in zip(a[1:],b[1:])]
    return rows[-1][1:]


def strip(points, mat, smooth=True, reverse=False):
    faces=[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(points)//2-1)]
    return mesh(points,[tuple(reversed(f)) for f in faces] if reverse else faces,mat,smooth)


def patch(profile, curve, zrows, across, material):
    points=[curve(z, (j/across-.5)*2, *interp(profile,z)) for z in zrows for j in range(across+1)]
    n=across+1
    faces=[(i*n+j,(i+1)*n+j,(i+1)*n+j+1,i*n+j+1) for i in range(len(zrows)-1) for j in range(across)]
    return mesh(points,faces,material)


def body(profile, m):
    paint, black, seam, chrome, glass, bumper, red, white, amber, liner, seat = m
    start, end=profile[0][0], profile[-1][0]
    stops=[start+.012,-1.56,-.83,.75,1.78,end-.012]
    for i in range(len(stops)-1):
        a,b=stops[i],stops[i+1]
        zrows=[a+.003+(b-a-.006)*j/12 for j in range(13)]
        patch(profile,lambda z,t,w,y: (t*w*.967, y-.068*abs(t)**4 + .006*math.cos(t*3.14),z),zrows,16,paint)
    patch(profile,lambda z,t,w,y: (t*w*.97,y-.074,z),[start+(end-start)*j/24 for j in range(25)],4,seam)
    coords=sorted(set([start+i*(end-start)/120 for i in range(121)]+
                      [center + edge for center in AXLES for edge in (-.375,-.362,-.352,.352,.362,.375)]))
    for side in (-1,1):
        shell, rocker, lip = [], [], []
        for z in coords:
            w,y=interp(profile,z)
            d=min(abs(z-center) for center in AXLES)
            arch=HUB+math.sqrt(max(0,.365**2-d**2)) if d<.365 else .254
            top=y-.062
            shell.extend(((side*w*.965,top,z),(side*w,top-.025,z)))
            rocker.extend(((side*w,top-.025,z),(side*(w*.994-.044*max(0,1-(arch-.254)*3)),arch,z)))
            lip.extend(((side*(w-.012),arch+.013,z),(side*(w-.056),arch-.012,z)))
        strip(shell,paint,reverse=side < 0)
        strip(rocker,paint,reverse=side < 0)
        strip(lip,black,reverse=side < 0)
        for z in (-.805,.287,1.006):
            w,y=interp(profile,z)
            between([(side*(w-.005),.395,z+.029),(side*(w+.002),y-.273,z+.007),
                     (side*(w+.002),y-.092,z)],.0035,seam,7)
        for z in (-.18,.876):
            w,y=interp(profile,z)
            box((side*(w+.004),y-.15,z),(.023,.027,.136),black,.01)
            box((side*(w+.015),y-.144,z),(.014,.013,.083),chrome,.004)
        for center in AXLES:
            d=.367
            points=[]
            for j in range(23):
                t=math.pi*j/22
                z=center+d*math.cos(t)
                w,_=interp(profile,z)
                y=HUB+d*math.sin(t)
                points.extend(((side*(w-.027),y,z),(side*(w-.240),y,z)))
            strip(points,black,reverse=side < 0)
        box((side*.677,.858,-.804),(.16,.034,.055),black,.01)
        ellipsoid((side*.796,.876,-.843),(.115,.047,.084),paint,20,12)
        ellipsoid((side*.801,.878,-.790),(.080,.033,.009),chrome,20,12)
    for z in (start,end):
        w,y=interp(profile,z)
        direction=-1 if z==start else 1
        box((0,y-.235,z-direction*.019),(w*1.97,.25,.143),bumper,.056)
        box((0,y-.160,z+direction*.052),(w*1.88,.035,.028),chrome,.011)
        if direction<0:
            box((0,y-.086,z-direction*.010),(1.09,.126,.083),black,.025)
            for i in range(11):
                box((i*.092,y-.077,z-.061),(.016,.079,.014),chrome,.005)
        else:
            box((0,y-.099,z+.027),(.44,.105,.035),black,.018)
            box((0,y-.103,z+.052),(.29,.077,.010),liner,.005)
        for sign in (-1,1):
            l=white if direction<0 else red
            x=sign*(w-.235)
            box((x,y-.081,z+direction*.018),(.378,.137,.084),black,.021)
            for j in range(3):
                box((x+.115*(j-1),y-.081,z+direction*.063),(.102,.073,.022),
                    amber if j==2 and sign>0 and direction<0 else l,.015)
        box((0,.305,z+direction*.036),(.63,.057,.056),black,.014)
    box((0,.270,0),(1.37,.093,3.95),black,.032)


def cabin(roofline, m):
    paint, black, seam, chrome, glass, bumper, red, white, amber, liner, seat = m
    def window(pt,direction):
        z, w, y, basez, basew, basey=pt
        return (direction*w,y,z),(direction*basew,basey,basez)

    for sign in (-1,1):
        sides=[window(row,sign) for row in roofline]
        for i,(a,b) in enumerate(sides):
            if i<len(sides)-1:
                c,d=sides[i+1]
                strip([a,b,c,d],glass,reverse=sign < 0)
                tube(a,c,.021,black,sides=10)
                tube(b,d,.018,chrome,sides=10)
            tube(a,b,.028 if i!=2 else .042,paint if i in (0,len(sides)-1) else black,sides=12)
        tube((sign*.635,.833,-.77),(sign*.675,.842,1.31),.02,liner,sides=10)
    for i in (0, len(roofline)-1):
        l,r=window(roofline[i],-1),window(roofline[i],1)
        strip([l[0],l[1],r[0],r[1]],glass,reverse=i!=0)
        for j in (0,1):
            tube(l[j],r[j],.023,black,sides=12)
    roof=[(z,w,y) for z,w,y,*_ in roofline]
    zrows=[roof[0][0]+(roof[-1][0]-roof[0][0])*j/34 for j in range(35)]
    patch(roof,lambda z,t,w,y:(t*w,y+.052*(1-t**2),z),zrows,24,paint)
    for x in (-.35,.35):
        for z in (-.19,.63):
            box((x,.824,z),(.43,.11,.42),seat,.075)
            back=box((x,1.028,z+.147),(.404,.390,.119),seat,.068)
            back.rotation_euler.x=-.15
            box((x,1.244,z+.188),(.235,.125,.11),seat,.041)
    box((0,.873,-.67),(1.26,.199,.245),liner,.052)
    box((-.36,.977,-.603),(.27,.086,.11),black,.029)
    for j in range(15):
        t=math.tau*j/15
        u=math.tau*(j+1)/15
        tube((-.355+.143*math.sin(t),.99+.143*math.cos(t),-.453+.041*math.cos(t)),
             (-.355+.143*math.sin(u),.99+.143*math.cos(u),-.453+.041*math.cos(u)),.012,black,sides=8)


def wheel(rubber, alloy, cavities, rusty, variant):
    def rim(row,t):
        x,r = row
        return (x,r*math.cos(t),r*math.sin(t))
    rows=[(-.109,.222),(-.124,.239),(-.120,.284),(-.100,.317),(-.066,.327),(-.045,.329),
          (.049,.329),(.081,.326),(.107,.314),(.124,.28),(.127,.238),(.111,.222)]
    tyre=section(rows,rim,rubber,48,False)
    tyre.data.flip_normals()
    tube((-.089,0,0),(.082,0,0),.237,alloy,sides=40)
    tube((.083,0,0),(.117,0,0),.200,cavities,sides=40)
    tube((.115,0,0),(.13,0,0),.073,alloy,sides=24)
    spokes=8 if variant else 13
    for i in range(spokes):
        a=math.tau*i/spokes
        pts=[(.124,r*math.cos(a+d),r*math.sin(a+d)) for r,d in
             ((.062,-.25),(.233,-.05),(.233,.05),(.062,.13))]
        ob=mesh(pts,[(0,1,2,3)],alloy,False)
        mod=ob.modifiers.new('Rolled spoke shell','SOLIDIFY')
        mod.thickness=.016
    for i in range(5):
        a=math.tau*i/5
        y,z=.046*math.cos(a),.046*math.sin(a)
        tube((.13,y,z),(.145,y,z),.012,rusty,sides=6)
    for i in range(39):
        a=math.tau*i/39
        for s in (-1,1):
            q=a+s*.025
            mesh([(.046*s,.3291*math.cos(a),.3291*math.sin(a)),
                  (.099*s,.319*math.cos(q),.319*math.sin(q)),
                  (.100*s,.320*math.cos(q+.036),.320*math.sin(q+.036)),
                  (.046*s,.3291*math.cos(a+.032),.3291*math.sin(a+.032))],[(0,1,2,3)],cavities,False)


SPECS=[
    ('northbank',(107,57,48),
     [(-2.31,.720,.679),(-2.22,.824,.745),(-1.85,.898,.818),(-1.42,.916,.863),(-1.00,.888,.859),
      (-.68,.867,.837),(0,.869,.832),(.69,.884,.841),(1.20,.911,.865),(1.63,.909,.866),
      (1.96,.857,.829),(2.25,.813,.777),(2.30,.731,.734)],
     [(-.468,.589,1.372,-.833,.758,.817),(-.146,.654,1.391,-.418,.801,.823),
      (.306,.655,1.392,.325,.814,.838),(.742,.612,1.357,1.361,.787,.862)]),
    ('bracken',(70,91,85),
     [(-2.26,.733,.752),(-2.13,.842,.823),(-1.78,.893,.863),(-1.44,.913,.882),(-.81,.870,.888),
      (-.27,.862,.885),(.37,.878,.887),(1.08,.901,.904),(1.47,.906,.916),(1.94,.891,.902),(2.28,.802,.832)],
     [(-.516,.602,1.388,-.928,.758,.861),(-.173,.662,1.421,-.415,.803,.882),
      (.519,.668,1.417,.491,.817,.888),(1.287,.634,1.365,1.864,.800,.899)])
]


def build(out, second=False):
    registered('tools/assets/cars.py')
    i=int(second)
    name,rgb,body_spec,cabin_spec=SPECS[i]
    pack=Pack()
    palette=Palette(pack,BASE+112+16*i,'2026 automotive finishes')
    m=[palette.add(*entry) for entry in [
        ('Faded clearcoat',rgb,.33,.21,'carpaint'),('Road film',(37,35,32),.70),
        ('Weatherstrip',(25,24,24),.73),('Brushed brightwork',(138,135,122),.29,.87),
        ('Reflective glazing',(174,186,190),.10,0,'glass'),('Bumper polymer',(69,62,54),.62),
        ('Oxblood lens',(154,47,35),.24,.05,'opaque',.16),('Parked reflector',(194,186,149),.22,.12),
        ('Amber diffuser',(176,102,44),.3,.04),('Interior vinyl',(79,66,56),.7),
        ('Worn seat cloth',(93,79,66),.82,0,'cloth')]]
    clear()
    body(body_spec,m)
    cabin(cabin_spec,m)
    bpy.context.view_layer.update()
    offset=CONTRACT['MESH_ASSET_BASE']+96+i*2
    convert(pack,'vehicle/'+name,offset,[list(bpy.context.scene.objects)],origin=(0,0,0))
    clear()
    wheel(m[1],m[3],m[2],m[5],i)
    bpy.context.view_layer.update()
    convert(pack,'vehicle/'+name+'/wheel',offset+1,[list(bpy.context.scene.objects)],origin=(0,0,0))
    palette.finish()
    publish([pack],out,'cars-2026' if not second else 'car-bracken',CONTRACT)
