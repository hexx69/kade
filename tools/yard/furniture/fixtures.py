"""Street fixtures and transport hardware. Coordinates are already in glTF space."""
from math import cos, hypot, pi, sin, tau

METAL = 'painted_metal'
SURFACE = 'street_surface'
GLASS = 'glazing'
IRON = (.17,.19,.18)
BLACK = (.065,.077,.073)
SILVER = (.69,.74,.76)
GREEN = (.12,.29,.19)
WOOD = (.39,.22,.105)
CREAM = (.78,.72,.58)
YELLOW = (.91,.63,.10)
RED = (.67,.11,.075)
ORANGE = (.94,.28,.07)


def traffic(g):
    near, far = g.lod == 0, g.lod == 2
    g.tube((0,0,0),(0,6.1,0),[(0,.21),(.04,.16),(1,.094)] if not far else [(0,.18),(1,.093)],SILVER,sides=4 if far else None)
    arm = [(0,5.75,0),(1.35,6.05,0),(3.70,6.30,0),(7,6.39,0)]
    for a,b in zip(arm,arm[1:]):
        g.tube(a,b,[(0,.10-a[0]*.008),(1,.10-b[0]*.008)], SILVER)
    if not far:
        g.box((0,.065,0),(.42,.13,.42),IRON,edge=.012)
        g.box((.014,.29,.145),(.095,.22,.035),IRON,edge=.009)
        for x,z in ((-.15,-.15),(.15,-.15),(-.15,.15),(.15,.15)):
            if near:
                g.bar((x,.13,z),(x,.167,z),.022,IRON,sides=6)
    for head,x in enumerate((3.35,6.58),1):
        group = f'head_{head}'
        g.box((x,5.75,.03),(.41,1.11,.24),YELLOW,edge=.026)
        if not far:
            g.box((x,5.75,.16),(.34,1.01,.045),BLACK,edge=.018)
            g.bar((x,6.22,0),(x,6.40,0),.043,IRON)
        for i,name in enumerate(('red','amber','green')):
            y = 6.075 - i*.325
            if not far:
                g.bar((x,y,.158),(x,y,.225),.142,BLACK,sides=(16,10)[g.lod])
            g.tube((x,y,.225),(x,y,.249 if not far else .23),[(0,.119),(1,.106)],(.9,.9,.9),
                   f'lens_{name}',f'{group}/{name}',sides=(20,10,6)[g.lod])
            if not far:
                # The open crescent keeps the lens visible directly under the hood.
                angles = [pi*j/(12 if near else 6) for j in range((12 if near else 6)+1)]
                for a,b in zip(angles,angles[1:]):
                    p = lambda t,z: (x+.146*cos(t), y+.146*sin(t), z)
                    g.face([p(a,.221),p(b,.221),p(b,.245+.15*sin(b)),p(a,.245+.15*sin(a))],BLACK)
                    g.face([p(a,.245+.15*sin(a)),p(b,.245+.15*sin(b)),p(b,.221),p(a,.221)],IRON)
    g.box((-.27,3.04,.035),(.37,.39,.24),BLACK,edge=.019)
    if not far:
        g.box((-.27,3.04,.16),(.30,.31,.064),IRON,edge=.018)
    # Side-by-side replaceable inserts share the same lens palette as the heads.
    for name,cx,mat in [('walk',-.34,'lens_green'),('hand',-.20,'lens_red')]:
        g.box((cx,3.04,.197),(.105,.15,.012),(.10,.10,.10),mat,name)
        if near:
            if name == 'walk':
                for a,b in [((0,.023),(0,-.027)),((0,.007),(-.026,-.018)),((0,.002),(.026,.015)),
                            ((0,-.025),(-.024,-.057)),((0,-.025),(.023,-.054))]:
                    g.bar((cx+a[0],3.04+a[1],.206),(cx+b[0],3.04+b[1],.206),.008,CREAM,SURFACE,6,node=name)
                g.bar((cx,3.083,.205),(cx,3.083,.21),.012,CREAM,SURFACE,10,node=name)
            else:
                g.box((cx,3.024,.209),(.052,.062,.008),(.86,.31,.11),SURFACE,name)
                for k in range(4):
                    g.box((cx-.021+.013*k,3.064+(k%3)*.004,.209),(.009,.039,.008),ORANGE,SURFACE,name)
                g.box((cx-.031,3.038,.209),(.013,.037,.009),ORANGE,SURFACE,name)
    g.box((0,4.12,.155),(.96,.178,.03),GREEN,edge=.006)
    g.box((.15,4.32,0),(.03,.178,.84),GREEN,edge=.006)
    g.box((0,1.09,.165),(.14,.225,.085),YELLOW,edge=.014)
    if not far:
        g.bar((0,1.1,.20),(0,1.1,.23),.036,SILVER)


def lamp(g):
    near=g.lod==0
    stem=[(0,0,.19),(.24,0,.137),(4.8,0,.100),(7.20,0,.079),(7.53,.11,.074),
          (7.83,.31,.069),(8.04,.58,.064),(8.18,.90,.058),(8.23,1.22,.051),(8.23,1.62,.049)]
    if g.lod==2:
        stem=[stem[i] for i in (0,3,5,7,9)]
    n=(24,12,8)[g.lod]
    angles=[tau*i/n for i in range(n)]
    rings=[]
    for i,(y,z,r) in enumerate(stem):
        previous=stem[max(i-1,0)]
        following=stem[min(i+1,len(stem)-1)]
        dy,dz=following[0]-previous[0],following[1]-previous[1]
        length=hypot(dy,dz)
        rings.append([(r*cos(a), y-r*dz/length*sin(a),z+r*dy/length*sin(a)) for a in angles])
    g.rings(rings,SILVER,METAL)
    cast=[(1.36,8.234,.072,.060),(1.58,8.291,.154,.134),(1.79,8.306,.197,.194),
          (2.04,8.259,.170,.121),(2.19,8.240,.063,.053)]
    if g.lod==2:
        cast=[cast[i] for i in (0,2,4)]
    shell=[[(width*cos(a),y-height*sin(a),z) for a in angles] for z,y,width,height in cast]
    g.rings(shell,(.54,.59,.59),METAL)
    lens=[]
    for y,scale in ((8.121,1),(8.084,.91)):
        lens.append([(.178*cos(a)*scale,y,1.885+.255*sin(a)*scale) for a in angles])
    g.rings(lens[::-1],(.81,.83,.74),SURFACE,'lamp')
    if g.lod<2:
        g.box((0,.074,0),(.43,.148,.43),IRON,edge=.013)
        g.box((0,.69,.158),(.116,.287,.052),(.49,.53,.52),edge=.019)
    if near:
        for x in (-.146,.146):
            for z in (-.146,.146):
                g.bar((x,.142,z),(x,.185,z),.026,IRON,sides=6)
        for y in (.60,.786):
            g.bar((0,y,.181),(0,y,.189),.014,IRON,sides=10)


def bin_mesh(g):
    near = g.lod == 0
    g.tube((0,0,0),(0,.11,0),[(0,.235),(.23,.247),(1,.247)] if near else [(0,.235),(1,.247)],
           IRON,sides=(24,14,8)[g.lod])
    sides = (24,12,6)[g.lod]
    if g.lod == 2:
        g.tube((0,.09,0),(0,.76,0),[(0,.235),(1,.29)],GREEN,sides=8)
        return
    for phase in range(sides):
        angle = tau*phase/sides
        p = lambda radius,y: (radius*cos(angle),y,radius*sin(angle))
        g.bar(p(.239,.095),p(.286,.763),.008 if near else .016,GREEN,sides=4)
    def hoop(r,y):
        angles = [tau*i/sides for i in range(sides)]
        rings = [[(radius*cos(a), height, radius*sin(a)) for a in angles]
                 for radius,height in ((r-.009,y+.012),(r-.009,y-.009),(r+.009,y-.009),(r+.009,y+.012),(r-.009,y+.012))]
        g.rings(rings,GREEN,METAL,caps=False)
    for y in ((.21,.32,.43,.54,.65,.77) if near else (.39,.77)):
        hoop(.235+.051*y/.77,y)
    if near:
        for phase in range(sides):
            a = tau*(phase+.48)/sides
            g.bar((.240*cos(a),.11,.240*sin(a)),(.286*cos(a),.765,.286*sin(a)),.0035,IRON,sides=4)


def news(g, color):
    g.box((0,.072,0),(.535,.144,.44),IRON,edge=.015)
    g.box((0,.545,-.015),(.51,.86,.409),color,edge=.026)
    g.box((0,1.003,-.018),(.55,.075,.45),color,edge=.020)
    if g.lod == 2:
        g.box((0,.73,.20),(.345,.32,.017),BLACK)
        return
    g.box((0,.66,.197),(.454,.615,.038),color,edge=.012)
    g.box((-.038,.72,.218),(.315,.343,.013),BLACK,edge=.008)
    g.box((-.038,.72,.229),(.27,.296,.007),CREAM,SURFACE)
    g.box((-.038,.72,.235),(.294,.32,.006),SILVER,GLASS)
    g.box((.165,.716,.245),(.045,.129,.045),SILVER,edge=.005)
    if g.lod == 0:
        g.box((-.039,.815,.234),(.23,.036,.004),IRON,SURFACE)
        for y in (.69,.726,.762):
            g.box((-.066,y,.235),(.178,.006,.004),(.37,.32,.25),SURFACE)
        g.bar((.164,.755,.267),(.164,.755,.275),.012,BLACK,sides=10)
        g.box((.163,.699,.267),(.018,.004,.005),BLACK)


def letter(g):
    color = (.09,.22,.31)
    for x in (-.201,.201):
        g.box((x,.11,0),(.071,.22,.48),IRON,edge=.008)
    g.box((0,.64,0),(.56,.91,.51),color,edge=.027)
    corners = [(-.28,1.08),(.28,1.08),(.278,1.19),(.23,1.24),(-.23,1.24),(-.278,1.19)]
    rings = [[(x,y,z) for x,y in corners] for z in (.255,-.255)]
    g.rings(rings,color,METAL)
    g.box((0,1.0,.263),(.43,.078,.032),BLACK,edge=.008)
    if g.lod < 2:
        g.box((0,.75,.274),(.455,.37,.042),color,edge=.012)
        g.box((0,.848,.305),(.13,.023,.032),SILVER,edge=.004)
        g.box((0,1.056,.299),(.485,.055,.087),color,edge=.014)
        for x in (-.193,.193):
            g.bar((x,.77,.298),(x,.77,.31),.008,IRON,sides=6)


def meter(g):
    g.bar((0,0,0),(0,1.27,0),.039,SILVER)
    g.box((0,1.23,0),(.21,.34,.192),IRON,edge=.029)
    g.box((0,1.309,.10),(.138,.106,.013),GREEN,edge=.004)
    if g.lod < 2:
        g.box((0,1.31,.107),(.106,.07,.008),SILVER,GLASS)
        g.box((-.037,1.19,.101),(.010,.057,.015),BLACK)
        g.box((.042,1.181,.115),(.041,.034,.026),SILVER,edge=.004)
    if g.lod == 0:
        g.bar((0,0,0),(0,.066,0),.072,IRON)
        g.box((0,1.123,.105),(.075,.028,.012),BLACK)


def bike(g):
    near, far = g.lod==0,g.lod==2
    rack = [(-.43,0,-.15),(-.43,.65,-.15),(-.37,.79,-.15),(-.26,.86,-.15),
            (.26,.86,-.15),(.37,.79,-.15),(.43,.65,-.15),(.43,0,-.15)]
    if far:
        rack = [rack[i] for i in (0,2,5,7)]
    for a,b in zip(rack,rack[1:]):
        g.bar(a,b,.032,SILVER,sides=(10,6,3)[g.lod])
    if not far:
        for x in (-.43,.43):
            g.box((x,.009,-.15),(.12,.018,.12),IRON)
    z = .14
    rubber = (.11,.12,.115)
    for cx in (-.59,.59):
        # Concentric closed hoops leave the wheel opening clear at every LOD.
        segments = (32,18,6)[g.lod]
        angles = [tau*i/segments for i in range(segments)]
        tire = ((.295,-.014),(.305,-.024),(.326,-.02),(.334,0),(.326,.02),(.305,.024),(.295,.014),(.295,-.014))
        if far:
            tire = ((.297,0),(.334,0),(.297,0))
        elif not near:
            tire = ((.302,-.016),(.334,-.016),(.334,.016),(.302,.016),(.302,-.016))
        rings = [[(cx+r*cos(a),.334+r*sin(a),z+depth) for a in angles] for r,depth in tire]
        g.rings(rings,rubber,SURFACE,caps=False)
        if not far:
            g.bar((cx,.334,z-.04),(cx,.334,z+.04),.020,SILVER,sides=8)
            for i in range(20 if near else 5):
                a = tau*i/(20 if near else 5)
                g.bar((cx,.334,z+.032*(-1)**i),(cx+.30*cos(a),.334+.30*sin(a),z),.0017,SILVER,sides=3)
    rear=(-.59,.334,z); crank=(-.15,.33,z); seat=(-.31,.76,z); fork=(.39,.77,z); front=(.59,.334,z)
    for a,b,r in [(rear,crank,.015),(rear,seat,.013),(crank,seat,.023),(seat,fork,.022),(crank,fork,.026),
                  (fork,front,.022),(seat,(-.34,.93,z),.016),(fork,(.35,.98,z),.016)]:
        g.bar(a,b,r,RED,sides=(12,8,3)[g.lod])
    g.box((-.34,.944,z),(.215,.045,.123),BLACK,edge=.018)
    g.bar((.35,.98,z-.19),(.35,.98,z+.19),.015,IRON,sides=3 if far else 6)
    if not far:
        g.bar((-.14,.33,z-.12),(-.14,.33,z+.12),.068,IRON,sides=12)
        g.bar((-.24,.64,-.17),(-.24,.64,.19),.014,YELLOW,sides=8)
        g.bar((-.24,.64,.19),(-.31,.74,.19),.014,YELLOW,sides=8)
        if near:
            g.box((-.24,.64,-.17),(.083,.042,.057),YELLOW,edge=.005)
            for zz in (z-.18,z+.18):
                g.box((-.08,.27,zz),(.108,.019,.063),BLACK,edge=.005)


def alarm(g):
    g.tube((0,0,0),(0,1.60,0),[(0,.145),(.13,.09),(.82,.064),(1,.072)],RED,sides=(20,10,6)[g.lod])
    g.box((0,1.54,.038),(.32,.415,.26),RED,edge=.033)
    g.box((0,1.63,.172),(.224,.177,.034),IRON,edge=.015)
    g.box((0,1.53,.192),(.17,.049,.019),SILVER,edge=.006)
    if g.lod < 2:
        g.bar((-.136,1.4,.179),(-.136,1.69,.179),.014,IRON)
        g.box((0,1.41,.178),(.160,.062,.024),RED,edge=.006)
    if g.lod == 0:
        for x in (-.032,.032):
            g.bar((x,1.63,.189),(x,1.63,.196),.013,BLACK,sides=12)


def shelter(g):
    for x in (-1.66,1.66):
        for z in (-.62,.62):
            g.box((x,1.20,z),(.084,2.40,.084),IRON,edge=.006)
            if g.lod < 2:
                g.box((x,.017,z),(.17,.034,.18),SILVER,edge=.004)
    # The roof falls away from the pedestrian edge.
    roof = [(-1.84,2.38,-.80),(1.84,2.38,-.80),(1.84,2.48,.86),(-1.84,2.48,.86)]
    g.rings([roof,[(x,y+.10,z) for x,y,z in roof]],(.25,.33,.32),METAL)
    for x in (-1.08,0,1.08):
        g.box((x,1.34,-.63),(1.05,1.91,.012),(.64,.79,.76),GLASS)
    g.box((-1.65,1.34,0),(.012,1.91,1.14),(.64,.79,.76),GLASS)
    for i,x in enumerate((1.39,-1.00),1):
        g.box((x,1.32,-.559),(.46,1.04,.10),IRON,edge=.014)
        g.box((x,1.32,-.498),(.407,.974,.016),CREAM,SURFACE,f'poster_{i}')
    for x in (-.69,.69):
        g.box((x,.225,-.34),(.065,.45,.077),IRON,edge=.004)
    g.box((0,.464,-.33),(1.61,.066,.38),WOOD,SURFACE,edge=.014)
    if g.lod < 2:
        for x in (-.55,.55):
            g.box((x,1.25,-.635),(.049,2.24,.061),IRON)
        for z in (-.46,-.32,-.18):
            g.box((0,.51,z),(1.60,.047,.12),WOOD,SURFACE,edge=.008)
        g.box((0,2.355,-.742),(3.63,.06,.082),IRON)
