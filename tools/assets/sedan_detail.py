"""Fit metal, glazing and upholstery details to the licensed sedan."""
import math

from convert import game
from shapes import box, mesh, tube


def detail(wheels, steel, glass):
    def swatch(obj, name):
        x,y = {
            'rubber':(791,557), 'chrome':(851,557), 'upholstery':(905,550),
            'seam':(945,550), 'grille':(972,550), 'lens':(900,647),
        }[name]
        for loop in obj.data.uv_layers.active.data:
            loop.uv = (x/1024,y/1024)
        return obj

    def line(a,b,r,finish,sides=6):
        return swatch(tube(a,b,r,steel,sides=sides),finish)

    chassis, lamps, hubcaps = [], [], []
    for side in (-1,1):
        # The seal lies at the perimeter of the sloping windshield, with
        # separate cowl pivots and pressed-steel wiper arms.
        points = [(side*.742,.902,-.688),(side*.752,1.005,-.527),
                  (side*.733,1.165,-.285),(side*.696,1.315,-.051)]
        chassis.extend(line(a,b,.010,'rubber') for a,b in zip(points,points[1:]))
        pivot = (side*.47,.926,-.652)
        tip = (side*.17,1.006,-.518)
        chassis.extend((line(pivot,tip,.006,'grille'),
                        line((side*.29,.992,-.54),(side*.04,1.025,-.495),.009,'rubber')))
        lamp = side*.67
        # Pressed reflector with a proud, vertically fluted glass cover.
        rings = ((.047,-2.634),(.043,-2.649),(.035,-2.652))
        points = [(lamp+r*math.cos(math.tau*i/16),.65+r*math.sin(math.tau*i/16),z)
                  for r,z in rings for i in range(16)]
        faces = [(16*j+i,16*j+(i+1)%16,16*(j+1)+(i+1)%16,16*(j+1)+i)
                 for j in range(2) for i in range(16)]
        lamps.append(swatch(mesh(points,faces,steel,False,
                                 uv=[(i%16/16,i//16/2) for i in range(48)]),'chrome'))
        lens = tube((lamp,.65,-2.652),(lamp,.65,-2.656),.037,glass,sides=16)
        for loop in lens.data.loops:
            v = lens.data.vertices[loop.vertex_index].co
            lens.data.uv_layers.active.data[loop.index].uv=((900+v.x/.037*22)/1024,
                                                          (647+v.y/.037*22)/1024)
        lamps.append(lens)
        for z in (.02,.70):
            chassis.append(swatch(box((side*.35,.56,z),(.54,.13,.53),steel,.024),'upholstery'))
            chassis.append(swatch(box((side*.35,.79,z+.22),(.54,.42,.13),steel,.026),'upholstery'))
            for x in (side*.35-.13,side*.35,side*.35+.13):
                chassis.append(line((x,.63,z-.20),(x,.63,z+.12),.003,'seam',4))
                chassis.append(line((x,.65,z+.154),(x,.96,z+.154),.003,'seam',4))
    chassis.extend(line((-w,y,z),(w,y,z),.008,'rubber') for w,y,z in
                   ((.742,.902,-.689),(.696,1.315,-.051)))
    # Recessed black grille divisions are separate from the outer chrome.
    for i in range(13):
        x=(i-6)*.071
        chassis.append(swatch(box((x,.63,-2.625),(.018,.145,.010),steel,.001),'grille'))

    for wheel in wheels:
        points = [game(wheel.matrix_world@v.co) for v in wheel.data.vertices]
        lo,hi = ([fn(v[i] for v in points) for i in range(3)] for fn in (min,max))
        x,y,z = [(a+b)*.5 for a,b in zip(lo,hi)]
        sign = -1 if x<0 else 1
        outer = lo[0] if sign<0 else hi[0]
        # The flange returns inward to darken the wheel well at a grazing angle.
        arch = [(x0,y+r*math.sin(math.pi*i/12),z+r*math.cos(math.pi*i/12))
                for x0,r in ((sign*.927,.352),(sign*.892,.331),(sign*.844,.337))
                for i in range(13)]
        faces = [(13*j+i,13*j+i+1,13*(j+1)+i+1,13*(j+1)+i)
                 for j in range(2) for i in range(12)]
        if sign<0:
            faces = [tuple(reversed(face)) for face in faces]
        chassis.append(swatch(mesh(arch,faces,steel,False,
                                  uv=[(i%13/12,i//13/2) for i in range(39)]),'rubber'))
        hub = []
        for i in range(8):
            a = math.tau*i/8
            yy,zz = y+.124*math.cos(a),z+.124*math.sin(a)
            # Offset from the tire edge instead of enlarging the rim.
            hub.append(line((outer-sign*.026,yy,zz),(outer-sign*.018,yy,zz),.011,'grille',6))
        hubcaps.append(hub)
    return chassis, lamps, hubcaps
