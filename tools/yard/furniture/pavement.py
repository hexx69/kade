"""Ground inserts, street clutter and roof equipment."""
from math import cos, pi, sin, tau

from fixtures import BLACK, CREAM, GREEN, IRON, METAL, ORANGE, RED, SILVER, SURFACE, WOOD, YELLOW


def railing(g, width=2.4, height=1.04, at=(0,0,0), axis=0):
    def position(u,y,z):
        x,h,d = at
        return (x+u,h+y,d+z) if axis==0 else (x+z,h+y,d-u)
    for u in (-width*.5+.038,width*.5-.038):
        g.box(position(u,height*.5,0),(.076,height,.076),IRON,edge=.006)
        if g.lod == 0:
            g.box(position(u,height+.012,0),(.082,.025,.082),IRON,edge=.007)
    for y in (height*.23,height*.94):
        g.box(position(0,y,0),(width,.048,.053) if axis==0 else (.053,.048,width),GREEN,edge=.004)
    spans = round(width/(.14,.24,.45)[g.lod])
    for i in range(1,spans):
        g.box(position(width*(i/spans-.5),height*.6,0),(.022,height*.79,.022),IRON)
        if g.lod==0:
            g.tube(position(width*(i/spans-.5),height*.995,0),position(width*(i/spans-.5),height*1.05,0),
                   [(0,.018),(1,.002)],GREEN,sides=4)


def tree_pit(g):
    soil = (.20,.135,.078)
    if g.lod==0:
        steps=14
        def ground(i,j):
            x,z=-.70+i*1.4/steps,-.70+j*1.4/steps
            return x,.038+.006*sin(i*9.7+j*11.5)+.004*cos(i*2.4-j*7.1),z
        for i in range(steps):
            for j in range(steps):
                a,b,c,d=ground(i,j),ground(i,j+1),ground(i+1,j+1),ground(i+1,j)
                g.face([a,b,c],soil,SURFACE)
                g.face([a,c,d],soil,SURFACE)
    else:
        g.box((0,.022,0),(1.40,.044,1.40),soil,SURFACE)
    for x in (-.721,.721):
        g.box((x,.040,0),(.058,.080,1.50),CREAM,SURFACE,edge=.006)
    for z in (-.721,.721):
        g.box((0,.04,z),(1.384,.08,.058),CREAM,SURFACE,edge=.006)
    if g.lod == 0:
        for i in range(29):
            x=.64*sin(i*23.3)
            z=.63*cos(i*13.51)
            g.box((x,.045,z),(.017+(i%4)*.009,.008,.032),(.26,.19,.093),SURFACE,edge=.002)


def tree_guard(g):
    if g.lod==2:
        for x in (-.70,.70):
            g.box((x,.286,0),(.050,.572,1.46),IRON)
        g.box((0,.286,-.71),(1.36,.572,.040),IRON)
        return
    railing(g,1.42,.56,(0,0,-.71))
    railing(g,1.42,.56,(-.71,0,0),1)
    railing(g,1.42,.56,(.71,0,0),1)


def hatch(g):
    color=(.19,.22,.206)
    g.box((0,.032,0),(1.54,.064,1.02),IRON,edge=.007)
    for x in (-.367,.367):
        g.box((x,.075,0),(.725,.027,.92),color,edge=.006)
        if g.lod<2:
            g.box((x,.093,.42),(.32,.04,.085),IRON,edge=.006)
        if g.lod==0:
            for i in range(65):
                xx=x+((i%13)-6)*.047
                z=((i//13)-2)*.163
                step=.013 if i%2 else -.013
                g.face([(xx-.019,.089,z+step),(xx-.010,.089,z+.006+step),
                        (xx+.019,.089,z-step),(xx+.010,.089,z-.006-step)][::-1],SILVER,ao=.63)
            g.box((x,.097,-.223),(.149,.027,.033),IRON,edge=.003)


def grate(g):
    if g.lod==2:
        g.box((0,.026,0),(1.23,.052,.86),IRON)
        for x in (-.441,-.147,.147,.441):
            g.box((x,.056,0),(.055,.008,.80),BLACK)
        return
    for x in (-.59,.59):
        g.box((x,.027,0),(.05,.054,.86),IRON,edge=.003)
    for z in (-.406,.406):
        g.box((0,.027,z),(1.13,.054,.048),IRON,edge=.003)
    count=(22,14)[g.lod]
    for i in range(count):
        x = 1.11*(i/(count-1)-.5)
        g.box((x,.037,0),(.023,.034,.77),IRON,edge=.002)
    if g.lod==0:
        for z in (-.23,0,.23):
            g.box((0,.026,z),(1.13,.035,.018),SILVER,ao=.72)


def ramp(g):
    g.rings([
        [(-.93,0,-.89),(.93,0,-.89),(1.02,0,.53),(-1.02,0,.53)],
        [(-.93,.16,-.89),(.93,.16,-.89),(1.02,.010,.53),(-1.02,.010,.53)]
    ],(.57,.53,.46),SURFACE)
    def y(z):
        return .16-(z+.89)*.15/1.42
    def plate(x,z):
        return (x,y(z)+.004,z)
    g.face([plate(-.76,.48),plate(.76,.48),plate(.76,-.13),plate(-.76,-.13)],YELLOW,SURFACE)
    if g.lod<2:
        for col in range(15 if g.lod==0 else 9):
            for row in range(6 if g.lod==0 else 3):
                x=(col-(7 if g.lod==0 else 4))*(.098 if g.lod==0 else .152)
                z=-.065+row*(.092 if g.lod==0 else .205)
                if g.lod==0:
                    g.tube((x,y(z)+.002,z),(x,y(z)+.011,z),[(0,.024),(1,.017)],YELLOW,SURFACE,sides=6)
                else:
                    g.face([plate(x-.022,z+.022),plate(x+.022,z+.022),plate(x+.022,z-.022),plate(x-.022,z-.022)],
                           (.64,.42,.063),SURFACE)


def cone(g):
    g.box((0,.024,0),(.382,.048,.382),BLACK,SURFACE,edge=.012)
    # Bands sit on the same taper and share its end rings.
    profile=[(.038,.151),(.105,.126),(.34,.072),(.49,.042),(.65,.021),(.705,.022)]
    for i in range(len(profile)-1):
        if g.lod==2 and i in (0,4):
            continue
        a,r=profile[i]; b,s=profile[i+1]
        g.tube((0,a,0),(0,b,0),[(0,r),(1,s)],CREAM if i==2 else ORANGE,SURFACE,sides=(24,10,4)[g.lod])


def drum(g):
    g.tube((0,0,0),(0,.115,0),[(0,.305),(1,.316)],BLACK,SURFACE,sides=(24,12,6)[g.lod])
    profile=[(.09,.278),(.26,.275),(.40,.269),(.53,.273),(.69,.264),(.87,.27),(.96,.228)]
    if g.lod==2:
        profile=[profile[i] for i in (0,2,4,6)]
    n=(24,12,5)[g.lod]
    angles=[tau*i/n for i in range(n)]
    for i,((y,r),(yy,rr)) in enumerate(zip(profile,profile[1:])):
        rings=[[(p*cos(a),h,p*sin(a)) for a in angles] for h,p in ((y,r),(yy,rr))]
        g.rings(rings,CREAM if i%2 else ORANGE,SURFACE,caps=False,
                radial=[(cos(a),0,sin(a)) for a in angles])
    g.face([(profile[-1][1]*cos(a),profile[-1][0],profile[-1][1]*sin(a)) for a in angles[::-1]],ORANGE,SURFACE)
    if g.lod<2:
        g.box((0,.985,0),(.21,.05,.047),ORANGE,SURFACE,edge=.008)
        for x in (-.077,.077):
            g.box((x,.962,0),(.034,.05,.045),ORANGE,SURFACE)


def dumpster(g):
    color=(.16,.28,.19)
    for x in (-.73,.73):
        if g.lod<2:
            for z in (-.43,.43):
                g.bar((x-.057,.08,z),(x+.057,.08,z),.08,BLACK,SURFACE,sides=(16,8)[g.lod])
        else:
            g.box((x,.083,0),(.14,.166,.98),BLACK)
    points=[(-.95,.17,-.49),(.95,.17,-.49),(.95,.17,.49),(-.95,.17,.49)]
    g.rings([points,[(x*1.12,1.16,z*1.19) for x,_,z in points]],color,METAL)
    g.box((0,1.19,0),(2.16,.12,1.19),IRON,edge=.024)
    for x in (-.532,.532):
        g.box((x,1.26,0),(1.03,.095,1.12),BLACK,SURFACE,edge=.021)
        if g.lod<2:
            for j in range(8 if g.lod==0 else 3):
                g.box((x+.104*(j-(3.5 if g.lod==0 else 1)),1.31,-.034),(.045,.042,.96),BLACK,SURFACE,edge=.006)
            g.box((x,1.267,.559),(.25,.045,.084),IRON,edge=.008)
    if g.lod<2:
        for x in (-.85,.85):
            g.box((x,.62,.598),(.13,.54,.07),color,edge=.009)
        g.box((0,.31,.544),(1.90,.093,.067),color,edge=.009)
    if g.lod==0:
        for i in range(10):
            x=.88*sin(i*4.73)
            y=.47+.36*cos(i*9.53)
            z=.49+(y-.17)/.99*.093+.001
            g.face([(x,y,z),(x+.033,y,z),(x+.091,y+.022,z+.002),(x+.026,y+.025,z+.002)],(.44,.26,.147))


BAGS = [
    ((.55,.52,.44),(.095,.104,.098),0),
    ((.57,.41,.56),(.20,.235,.213),1.7),
    ((.44,.63,.41),(.082,.092,.11),-1.1),
    ((.68,.35,.52),(.124,.125,.109),3.1),
]


def bag(g, index, x=0, y=0, z=0, divisor=1):
    size,color,angle=BAGS[index]
    g.source('trashbag','trashbag',(x,y+size[1]*.5,z),size,color,
             (1480,380,78)[g.lod]//divisor,SURFACE,angle=angle)


def pile(g):
    for i,(x,y,z) in enumerate(((-.37,0,.18),(.25,0,.26),(.44,0,-.18),(-.32,.11,-.24))):
        bag(g,i,x,y,z,2)


def cart(g):
    # The registered cart supplies the running gear and body. The food-service top is a new assembly.
    g.source('CoffeeCart_01','_cart',(0,.61,0),(1.66,1.22,.79),SILVER,(2750,600,142)[g.lod])
    g.box((0,1.12,0),(1.73,.085,.84),SILVER,edge=.015)
    for x in (-.40,.17,.54):
        g.box((x,1.20,.02),(.27,.112,.45),SILVER,edge=.012)
        g.box((x,1.37,-.153),(.27,.37,.035),SILVER,edge=.009)
    g.bar((.08,1.13,-.23),(.08,2.54,-.23),.028,SILVER)
    n=(12,8,6)[g.lod]
    for i in range(n):
        a,b=tau*i/n,tau*(i+1)/n
        def rim(theta,r,y):
            return (.08+r*cos(theta),y,-.23+r*.71*sin(theta))
        color=RED if (i*8//n)%2 else CREAM
        peak=(.08,2.58,-.23)
        g.face([peak,rim(b,1.09,2.22),rim(a,1.09,2.22)],color,SURFACE)
        g.face([rim(a,1.09,2.22),rim(b,1.09,2.22),peak],color,SURFACE,ao=.81)
        g.face([rim(a,1.09,2.22),rim(b,1.09,2.22),rim(b,1.09,2.12),rim(a,1.09,2.12)],color,SURFACE)
    if g.lod<2:
        g.box((-.56,.77,.412),(.52,.25,.023),(.28,.098,.079),SURFACE,edge=.007)
        for x in (-.71,-.60):
            g.tube((x,1.158,.235),(x,1.36,.235),[(0,.038),(.82,.041),(.91,.017),(1,.008)],
                   YELLOW if x<-.65 else RED,SURFACE,sides=(14,6)[g.lod])
        g.box((.63,1.181,.26),(.25,.06,.20),(.73,.52,.26),SURFACE,edge=.006)
        for x in (-.4,.54):
            g.bar((x,1.44,-.134),(x,1.44,-.096),.028,BLACK)


def shed(g):
    near=g.lod==0
    for x in (-1.4,1.4):
        for z in (-.94,.94):
            g.box((x,1.32,z),(.13,2.64,.13),GREEN,edge=.008)
            if g.lod<2:
                g.box((x,.028,z),(.196,.056,.196),IRON,edge=.007)
                g.bar((x,2.33,z),(x*.63,2.68,z),.050,GREEN,sides=(10,6)[g.lod])
    g.box((0,2.65,0),(3,.162,2.17),GREEN,edge=.006)
    g.box((0,2.791,0),(3,.12,2.20),WOOD,SURFACE,edge=.007)
    g.box((0,3.00,1.035),(3,.42,.102),GREEN,edge=.007)
    if g.lod<2:
        for x in (-1.1,-.55,0,.55,1.1):
            g.box((x,2.755,0),(.076,.115,2.14),IRON)
        g.box((0,2.61,-.95),(3,.096,.10),GREEN)
        g.box((0,2.61,.95),(3,.096,.10),GREEN)
    if near:
        for x in (-.98,0,.98):
            g.box((x,2.56,.72),(.21,.055,.081),CREAM,SURFACE,edge=.009)


def tank(g):
    n=(48,22,12)[g.lod]
    for x in (-.65,.65):
        for z in (-.65,.65):
            g.box((x,.62,z),(.126,1.24,.126),IRON,edge=.009)
    if g.lod<2:
        for z in (-.65,.65):
            for x in (-.65,.65):
                g.bar((x,.15,z),(-x,1.12,z),.043,IRON,sides=(8,4)[g.lod])
    g.tube((0,1.12,0),(0,3.93,0),[(0,1.06),(.045,1.105),(.95,1.105),(1,1.13)],WOOD,SURFACE,sides=n)
    g.tube((0,3.91,0),(0,4.63,0),[(0,1.18),(.13,1.16),(1,.05)],(.23,.28,.25),METAL,sides=n)
    for height in ((1.35,1.66,1.98,2.30,2.65,3.01,3.37,3.78) if g.lod<2 else (1.5,3.35)):
        angles=[tau*i/n for i in range(n)]
        g.rings([[(1.116*cos(a),y,1.116*sin(a)) for a in angles] for y in (height,height+.032)],
                IRON,METAL,caps=False)
    if g.lod==0:
        for i in range(n):
            a=tau*i/n
            g.bar((1.103*cos(a),1.19,1.103*sin(a)),(1.103*cos(a),3.91,1.103*sin(a)),.007,(.22,.133,.071),SURFACE,sides=4)
        g.bar((.84,.28,.81),(.84,1.48,.81),.053,IRON)
        g.bar((.84,1.48,.81),(.67,1.48,.63),.053,IRON)


def ventilator(g):
    g.box((0,.075,0),(.72,.15,.70),IRON,edge=.009)
    shell=[(0,.23),(.18,.25),(.19,.31),(.34,.36),(.55,.345),(.71,.295),(.83,.212),(.86,.114)]
    if g.lod == 2:
        shell=[(0,.32),(.53,.36),(1,.055)]
    g.tube((0,.12,0),(0,.72,0),shell,SILVER,sides=(26,14,8)[g.lod])
    if g.lod<2:
        for i in range((23,11)[g.lod]):
            a=tau*i/(23,11)[g.lod]
            p0=(.299*cos(a-.32),.237,.299*sin(a-.32))
            p1=(.365*cos(a-.1),.335,.365*sin(a-.1))
            p2=(.342*cos(a+.06),.451,.342*sin(a+.06))
            p3=(.273*cos(a+.21),.546,.273*sin(a+.21))
            g.bar(p0,p1,.018,IRON,sides=(6,4)[g.lod])
            if g.lod==0:
                g.bar(p1,p2,.018,IRON,sides=6)
                g.bar(p2,p3,.014,IRON,sides=6)


def sign(g, style):
    x=.47 if style!=2 else .40
    g.box((0,.325,0),(.13,.65,.057),IRON,edge=.008)
    g.box((x,.49,0),(x*2,.065,.061),IRON,edge=.008)
    if style==0:
        g.bar((0,.17,0),(.59,.49,0),.022,IRON,sides=(12,6,4)[g.lod])
    elif style==1:
        points=[(.03,.41,0),(.16,.30,0),(.31,.29,0),(.42,.36,0),(.42,.45,0),(.35,.47,0)]
        for a,b in zip(points,points[1:]):
            g.bar(a,b,.017,IRON,sides=(10,6,3)[g.lod])
    else:
        g.box((.16,.39,0),(.063,.20,.066),IRON,edge=.005)
    for offset in (-.20,.20):
        g.bar((x+offset,.488,.061),(x+offset,.365,.061),.012,IRON,sides=(8,5,3)[g.lod])
    g.box((x,.187,.061),(.66,.373,.048),(GREEN,CREAM,RED)[style],SURFACE,'sign',edge=.016)
    if g.lod<2:
        for z in (.086,.035):
            g.box((x,.191,z),(.607,.309,.006),(GREEN,CREAM,RED)[style],SURFACE,'sign',edge=.011)
