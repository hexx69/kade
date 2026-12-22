"""Run with Blender from ~/kade-build/assets/buildings."""
from dataclasses import dataclass
import json
from math import cos, sin, tau
from pathlib import Path
from random import Random
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
from mesh import Geometry, maps, write_glb

FACTORY = 'modular_factory_facade'
URBAN = 'modular_urban_apartments_facade'
ESCAPE = 'modular_fire_escape'
IRON = (.115, .106, .095)
BLACK = (.067, .059, .048)
CREAM = (.82, .75, .62)
STONE = (.74, .60, .42)
BROWN = (.76, .43, .28)


@dataclass(frozen=True)
class Building:
    name: str
    kind: str
    width: float
    depth: float
    floors: int
    ground: float
    storey: float
    bays: int
    tint: tuple
    trim: tuple
    shop: str = ''
    awning: bool = False
    wall: str = 'brick_red'
    stair_head: bool = False
    variant: int = 0

    @property
    def roof(self):
        return self.ground + (self.floors-1)*self.storey + .20


class Assembly:
    def __init__(self, spec, lod, signs, doors):
        self.b = spec
        self.lod = lod
        self.near = lod == 'near'
        self.far = lod == 'far'
        self.g = Geometry()
        self.signs = signs
        self.doors = doors
        self.random = Random(spec.name)
        self.rooms = Random(spec.name + ': rooms')
        self.shop_room = (self.rooms.random(),1)

    def rect(self, mat, x0, y0, x1, y1, z, color, ao=1, room=(0, 0)):
        if x1-x0 > .0001 and y1-y0 > .0001:
            self.g.panel(mat,x0,y0,x1,y1,z,color,ao,room)

    def masonry(self, x0, y0, x1, y1):
        b = self.b
        color = b.tint
        if self.far:
            self.rect(b.wall, x0,y0,x1,y1,0,color, .96)
            return
        nx = max(1, round((x1-x0)/(0.4 if self.near else 1.2)))
        ny = max(1, round((y1-y0)/.85))
        def shade(p):
            x,y,z = p
            streak = max(0, sin((x+z)*7.31+sin(y*.71)))**5 * .13
            return max(.57, .99 - .20*max(0, 1-y/1.2) - streak)
        for i in range(nx):
            for j in range(ny):
                self.g.panel(b.wall, x0+(x1-x0)*i/nx,y0+(y1-y0)*j/ny,
                             x0+(x1-x0)*(i+1)/nx,y0+(y1-y0)*(j+1)/ny,0,color,shade=shade)

    def punched_row(self, width, bottom, top, cuts):
        edges = sorted({-width/2,width/2,*(x for a,_,b,_ in cuts for x in (a,b))})
        for left,right in zip(edges,edges[1:]):
            y = bottom
            gaps = sorted((lo,hi) for a,lo,b,hi in cuts if a < right and b > left)
            for low,high in gaps:
                if low > y:
                    self.masonry(left,y,right,low)
                y = max(y,high)
            if y < top:
                self.masonry(left,y,right,top)

    def reveal(self, mat, x,y,w,h,depth,tint):
        x1, y1 = x+w, y+h
        for points in (
            ((x,y,-depth),(x,y,0),(x,y1,0),(x,y1,-depth)),
            ((x1,y,0),(x1,y,-depth),(x1,y1,-depth),(x1,y1,0)),
            ((x,y,0),(x,y,-depth),(x1,y,-depth),(x1,y,0)),
            ((x,y1,-depth),(x,y1,0),(x1,y1,0),(x1,y1,-depth)),
        ):
            self.g.face(mat,points[::-1],tint,.76)

    def sill(self, x,y,w,inset):
        back, lip = -.126, .146
        shape = [(y-.101,back),(y-.101,lip-.012),(y-.089,lip),
                 (y-.016,lip),(y-.004,lip-.015),(y-.004,back)]
        left = [(x-.109,u,z) for u,z in shape]
        right = [(x+w+.109+inset,u,z) for u,z in shape]
        mat,color = 'stone',self.b.trim
        self.g.face(mat,left,color,.90)
        self.g.face(mat,right[::-1],color,.90)
        for i in range(len(shape)):
            j = (i+1)%len(shape)
            self.g.face(mat,[left[i],right[i],right[j],left[j]],color,.83 if i<2 else .96)

    def sash(self, x, y, w, h, wide, room, upper=False):
        b, g = self.b, self.g
        tint = (.21,.23,.18) if b.variant%2 else (.39,.38,.31)
        depth = .22 if wide else .19
        if self.far:
            self.rect('room',x,y,x+w,y+h,-.022,(.066,.075,.073),1,room)
            return
        self.reveal(b.wall,x,y,w,h,depth,b.tint)
        if self.near:
            self.sill(x,y,w,self.random.uniform(-.012,.012))
            g.box('stone',(x+w/2,y-.116,.006),(w+.105,.04,.16),b.trim,.76)
            g.part(FACTORY,'cornice01_standard_standard_01',(x+w/2,y+h+.041,.017),
                   (w+.25,.112,.17),'stone',b.trim,48)
        else:
            g.box('stone',(x+w/2,y-.054,.018),(w+.21,.10,.29),b.trim,.86)
            g.box('stone',(x+w/2,y+h+.041,.017),(w+.25,.112,.17),b.trim,.87)
        if not self.near:
            self.rect('room',x,y,x+w,y+h,-depth,(.11,.12,.11),1,room)
            self.rect('wood_painted',x,y+.51*h-.025,x+w,y+.51*h+.025,-depth+.001,tint)
            return
        self.rect('room',x,y,x+w,y+h,-depth-.36,(.10,.095,.079),.81,room)
        for edge in (x,x+w):
            points = [(edge,y,-depth),(edge,y,-depth-.36),(edge,y+h,-depth-.36),(edge,y+h,-depth)]
            if edge != x:
                points.reverse()
            g.face('room', points, (.12,.107,.085), .75, room)
        blind = self.random.uniform(.1,.85)
        if self.random.random() < .70:
            self.rect('room',x+.025,y+h*blind,x+w-.025,y+h-.025,-depth-.16,
                      self.random.choice(((.46,.41,.31),(.26,.27,.23),(.46,.43,.36))),.88,room)
        bars = 3 if wide else 1
        rails = 3 if wide else 2
        opened = not wide and self.random.random() < .15 and not upper
        for row in range(rails):
            for col in range(bars):
                x0,x1 = x+w*col/bars,x+w*(col+1)/bars
                y0,y1 = y+h*row/rails,y+h*(row+1)/rails
                z = -depth+.028+(.029 if row == 0 else 0)
                if row==0 and opened:
                    y0 += h*.18
                self.rect('glass',x0+.022,y0+.022,x1-.022,y1-.022,z,(.86,.92,.89),1,room)
                g.box('wood_painted',(x0,(y0+y1)/2,z+.008),(.041,y1-y0,.054),tint,.90)
                if col == bars-1:
                    g.box('wood_painted',(x1,(y0+y1)/2,z+.008),(.041,y1-y0,.054),tint,.90)
                if row == 0 or not wide:
                    g.box('wood_painted',((x0+x1)/2,y0,z+.008),(x1-x0-.041,.044,.054),tint,.90)
                g.box('wood_painted',((x0+x1)/2,y1,z+.008),(x1-x0-.041,.044,.054),tint,.90)

    def door(self, x, height, width, apron):
        b,g = self.b,self.g
        self.reveal(b.wall,x,apron,width,height,.22,b.tint)
        self.rect('wood_painted',x,apron,x+width,apron+height,-.241,(.14,.095,.072),.92)
        if self.near:
            g.part(URBAN,'door_centered_small_01',(x+width*.5,apron+height*.5,-.07),
                   (width+.22,height,.36),'wood_painted',(.23,.16,.105),630,omit_glass=True)
        else:
            self.rect('room',x+.10,apron+.26,x+width-.10,apron+height-.28,-.22,BLACK)
        if self.near:
            self.doors.append({'position': list(g.transform((x+width*.5,apron,-.22))), 'kind': 'residence'})

    def cornice(self, w, roof, ornate):
        g,b = self.g,self.b
        trim = 'metal_painted' if b.kind=='tenement' else 'stone'
        for y, h, d in ((roof-.56,.12,.20),(roof-.37,.25,.29),(roof-.20,.10,.49)):
            g.box(trim,(0,y,d*.24),(w+.12,h,d),b.trim,.89)
        if self.near:
            for i in range(b.bays*3+1):
                x=(i/(b.bays*3)-.5)*(w-.36)
                g.part(FACTORY,'cornice01_pier_standard_01',(x,roof-.48,.11),(.16,.24,.31),
                       trim,b.trim,55 if ornate else 28)
        elif not self.far:
            for i in range(b.bays*3+1):
                x=(i/(b.bays*3)-.5)*(w-.36)
                g.box(trim,(x,roof-.48,.11),(.12,.21,.24),b.trim,.88)

    def fire_escape(self, x, first, levels, width, pitch):
        g = self.g
        if self.far:
            for i in range(levels):
                y = first+i*pitch
                g.box('iron',(x,y,.45),(width,.055,.91),IRON)
                g.box('iron',(x,y+.86,.88),(width,.055,.055),IRON)
            return
        source = lambda suffix: 'modular_fire_escape_' + suffix
        for i in range(levels):
            y = first+i*pitch
            bottom = i == 0
            g.part(ESCAPE,source('platform_bottom' if bottom else 'platform_middle'),
                   (x,y-.16,.47),(width,.59,1.05),'iron',IRON,1100 if self.near else 420,reverse=True)
            g.part(ESCAPE,source('railing_bottom' if bottom else 'railing_middle'),
                   (x,y+.43,.47),(width,.98,1.05),'iron',IRON,900 if self.near else 440,reverse=True)
            g.box('iron',(x,y+.91,.987),(width,.046,.047),(.058,.054,.049))
            bars = 24 if self.near else 8
            for bar in range(bars):
                edge = x+width*(bar/(bars-1)-.5)
                g.box('iron',(edge,y+.49,.982),(.019,.81,.023),(.062,.056,.050))
            if i:
                g.part(ESCAPE,source('stairs'),(x+.04,y-pitch*.49,.64),
                       (width*.70,pitch+.22,.84),'iron',IRON,2700 if self.near else 415,reverse=True)
        g.part(ESCAPE,source('ladder_bottom'),(x+width*.29,first-.63,1.075),(.47,1.30,.07),
               'iron',IRON,480 if self.near else 130)

    def stoop(self, x, rise):
        g,b = self.g,self.b
        tread = .275
        run = tread*9
        for j in range(9 if not self.far else 3):
            ratio = 1 if not self.far else 3
            h = rise*(j+1)*ratio/9
            z = .63+run-tread*(j+.5)*ratio
            g.box('stone',(x,h*.5,z),(1.48,h,tread*ratio+.006),b.trim,.86)
            if self.near:
                g.box('stone',(x,h-.025,z+.015),(1.55,.052,tread+.035),b.trim,.98)
        g.box('stone',(x,rise/2,.31),(1.57,rise,.62),b.trim,.92)
        if self.far:
            return
        for side in (-.76,.76):
            p = x+side-.018
            g.face('iron',[(p,.88,3.08),(p,rise+.88,.53),(p,rise+.928,.53),(p,.928,3.08)],IRON)
            g.face('iron',[(p+.035,.928,3.08),(p+.035,rise+.928,.53),
                           (p+.035,rise+.88,.53),(p+.035,.88,3.08)],IRON)
            g.face('iron',[(p,.928,3.08),(p,rise+.928,.53),(p+.035,rise+.928,.53),(p+.035,.928,3.08)],IRON)
            for j in range(10):
                t = j/9
                k = .18+rise*t
                g.box('iron',(x+side,k+.35,3.08-2.55*t),(.028,.74,.028),IRON)
        a = -b.width/2+.20
        end = x-.86
        g.box('stone',((a+end)/2,.11,1.05),(end-a,.22,.18),b.trim)
        for xx in (a, end):
            g.box('stone',(xx,.29,1.05),(.20,.57,.22),b.trim)
        g.box('iron',((a+end)/2,.88,1.05),(end-a,.05,.05),IRON)
        for i in range(13):
            g.box('iron',(a+(end-a)*i/12,.54,1.05),(.024,.68,.027),IRON)
        g.box('roof',((a+end)/2,.012,.56),(end-a,.024,.88),(.56,.54,.51))

    def shop_front(self, left, right, top, corner_return=False):
        b,g = self.b,self.g
        width = right-left
        pivot = left+width*(.68 if b.variant%2 else .38)
        half = .54
        depth = -.52
        sill = .45
        head = top-.83
        cap = head-.245
        color = (.145,.26,.198) if not b.variant%2 else (.25,.18,.155)
        room = self.shop_room
        if self.far:
            self.rect('room',left,0,right,head,-.033,(.12,.12,.11),1,room)
            self.rect('wood_painted',left,head,right,top,.008,color)
            if b.awning:
                g.face('wood_painted', [(left,head-.08,.97),(right,head-.08,.97),
                       (right,head+.22,.19),(left,head+.22,.19)],(.38,.21,.15))
                self.rect('wood_painted',left,head-.21,right,head-.08,.971,(.38,.21,.15))
            return
        for a, z, entrance in ((left,pivot-half,False),(pivot-half,pivot+half,True),(pivot+half,right,False)):
            zp = depth if entrance else -.09
            foot = .10 if entrance else sill
            g.box('wood_painted',((a+z)*.5,foot*.5,zp),(z-a,foot,.12),color)
            g.box('wood_painted',((a+z)*.5,cap,zp),(z-a,.063,.12),color)
            g.box('wood_painted',((a+z)*.5,head,zp),(z-a,.11,.14),color)
            if entrance:
                for q in (a,z):
                    g.box('wood_painted',(q,head*.50,-.30),(.073,head,.50),color)
                g.box('iron',(z-.14,1.06,zp+.074),(.025,.30,.045),IRON)
                g.box('stone',(pivot,.045,-.25),(1.06,.09,.58),STONE)
            n = 1 if entrance else max(1,round((z-a)/1.2))
            for i in range(n+1):
                p = a+(z-a)*i/n
                g.box('wood_painted',(p,(foot+head)/2,zp),(.069,head-foot,.11),color)
            for i in range(n):
                p = a+(z-a)*i/n+.034
                q = a+(z-a)*(i+1)/n-.034
                self.rect('glass',p,foot+.018,q,cap-.031,zp+.005,CREAM,1,room)
                self.rect('glass',p,cap+.031,q,head-.048,zp+.005,CREAM,1,room)
        g.box('wood_painted',((left+right)/2,head+.41,.069),(width,.58,.155),color)
        g.box('metal_painted',((left+right)/2,top-.067,.036),(width,.136,.105),color,.91)
        g.box('wood_painted',((left+right)/2,head+.682,.139),(width+.044,.045,.063),color,.96)
        g.box('metal_painted',((left+right)/2,head+.112,.048),(width,.17,.255),IRON)
        for index in range(3):
            y = head+.062+index*.035
            g.box('iron',((left+right)/2,y,.18),(width,.012,.015),IRON)
        if self.near:
            self.signs.append({'name': f'sign_{len(self.signs)+1}',
                'position': list(g.transform(((left+right)/2,head+.41,.151))), 'size':[width-.28,.44],
                'normal': [1,0,0] if corner_return else [0,0,1]})
            self.doors.append({'position': list(g.transform((pivot,.09,depth))), 'kind':'shop'})
        if not corner_return:
            d = 3.5 if b.kind=='corner' else 3.17+(.25 if width > 7 else 0)
            self.rect('room',left,0,right,head,-d,(.57,.48,.32),.89,room)
            g.box('stone',((left+right)/2,.033,-d*.5),(width,.066,d),(.92,.86,.67))
            g.box('interior',((left+right)/2,head+.02,-d*.5),(width,.06,d),(.75,.69,.56))
            for x in (left,right):
                if b.kind != 'corner' or x == left:
                    g.box('room',(x,head*.5,-d*.5),(.03,head,d),(.61,.54,.41))
            if self.near:
                if b.shop == 'deli':
                    self.interior(left,right,d,b.shop)
                else:
                    self.fixtures(left,right,d,b.shop)
        if b.awning:
            for i in range(11):
                x = left+i*width/11
                end = left+(i+1)*width/11
                for y,z,yy,zz in ((head+.22,.20,head+.10,.61),(head+.10,.61,head-.065,.97),
                                  (head-.065,.97,head-.22,.98)):
                    points = [(x,y,z),(end,y,z),(end,yy,zz),(x,yy,zz)][::-1]
                    rgb = (.31,.12,.075) if i%3 else (.67,.55,.40)
                    g.face('wood_painted',points,rgb,.94)
                    g.face('wood_painted',points[::-1],rgb,.79)
            g.box('iron',((left+right)/2,head-.064,.96),(width,.032,.032),IRON)

    def interior(self, left, right, depth, kind):
        g = self.g
        x = (left+right)*.5
        g.part('steel_frame_shelves_01','steel_frame_shelves_01',(right-.8,.95,-depth+.29),
               (1.28,1.90,.42),'interior',(.28,.26,.22),950)
        for row in range(4):
            for col in range(7):
                w = self.random.uniform(.07,.14)
                h = self.random.uniform(.12,.24)
                g.box('interior',(right-1.33+col*.164,.22+row*.41+h/2,-depth+.37),(w,h,.11),
                      self.random.choice(((.58,.33,.19),(.29,.42,.33),(.66,.63,.40),(.59,.58,.53))))
        g.box('interior',(x-.62,.52,-depth+.94),(2.1,1.04,.64),(.31,.26,.18))
        g.box('interior',(x-.62,1.058,-depth+.94),(2.18,.045,.73),(.62,.54,.42))
        g.box('interior',(x-1.40,1.24,-depth+.87),(.28,.32,.32),(.22,.24,.22))
        if kind == 'deli':
            case_x = x-.68
            case_z = -depth+.98
            for off in (-1.00,1.00):
                g.box('metal_painted',(case_x+off,1.245,case_z),(.045,.36,.53),(.57,.55,.49))
            g.box('metal_painted',(case_x,1.425,case_z),(2.05,.043,.53),(.60,.58,.53))
            self.rect('glass',case_x-.98,1.07,case_x+.98,1.403,case_z+.264,CREAM,.92,(.8,1))
            for j in range(6):
                rgb = (.68,.46,.24) if j%2 else (.38,.17,.12)
                g.box('interior',(case_x-.8+j*.30,1.092,case_z+.08),(.24,.044,.31),(.60,.60,.56))
                g.box('interior',(case_x-.8+j*.30,1.141,case_z+.08),(.19,.070,.25),rgb)
            for j in range(4):
                a = x-1.62+j*.53
                self.rect('wood_painted',a,1.98,a+.46,2.29,-depth+.012,(.20,.21,.16))
                for row in range(4):
                    self.rect('interior',a+.046,2.018+row*.054,a+.30,2.027+row*.054,
                              -depth+.014,(.51,.48,.34))
        self.shop_lights(x)

    def shop_lights(self,x):
        ceiling = self.b.ground-1.25
        for xx in (x-1.1,x+1.1):
            self.g.box('interior',(xx,ceiling-.087,-1.63),(.98,.045,.18),(.83,.79,.69))
            self.g.box('iron',(xx,ceiling-.024,-1.63),(.40,.085,.09),IRON)

    def fixtures(self, left, right, depth, kind):
        g = self.g
        x = (left+right)/2
        wall = -depth+.10
        self.shop_lights(x)
        if kind == 'laundry':
            for j in range(5):
                xx = x+(j-2)*.75
                g.box('interior',(xx,.55,wall+.34),(.69,1.10,.65),(.71,.71,.66))
                g.box('iron',(xx,.51,wall+.682),(.51,.51,.026),(.55,.58,.57))
                # The axes for the drum rim are rotated from the Y-up profiles.
                for i in range(12):
                    angles = [tau*k/12 for k in (i,i+1)]
                    points = [(xx+r*cos(t),.53+r*sin(t),wall+.701)
                              for r,t in ((.225,angles[0]),(.225,angles[1]),(.177,angles[1]),(.177,angles[0]))]
                    g.face('iron',points,IRON)
                g.face('room',[(xx+.174*cos(tau*j/12),.53+.174*sin(tau*j/12),wall+.705)
                               for j in range(12)],(.075,.108,.109),.87,(.8,1))
                g.box('iron',(xx+.20,.93,wall+.693),(.13,.037,.028),(.22,.23,.21))
            g.box('wood_painted',(right-.81,.81,-1.57),(1.16,.075,.57),(.49,.50,.42))
        elif kind == 'barber':
            for j in range(2):
                xx = x-.92+j*1.48
                self.rect('wood_painted',xx-.52,.94,xx+.52,2.22,wall-.016,(.22,.17,.13))
                self.rect('iron',xx-.46,1.03,xx+.46,2.16,wall,(.75,.76,.75))
                g.turned('iron',xx,-1.68,[(.065,.27),(.12,.24),(.42,.085),(.57,.087)],IRON)
                g.box('wood_painted',(xx,.63,-1.68),(.59,.15,.52),(.26,.085,.063))
                g.box('wood_painted',(xx,1.01,-1.43),(.59,.63,.12),(.26,.085,.063))
                for xx2 in (xx-.34,xx+.34):
                    g.box('iron',(xx2,.82,-1.65),(.07,.061,.48),IRON)
                g.box('interior',(xx,.31,-2.02),(.44,.068,.20),IRON)
        elif kind in ('bookshop','hardware','bakery'):
            for j in range(2):
                xx = x-1.4+j*1.45
                g.part('wooden_display_shelves_01','wooden_display_shelves_01',(xx,1.18,wall+.43),
                       (1.30,2.28,.55),'wood_painted',(.48,.35,.23),870,reverse=True)
                g.box('wood_painted',(xx,.079,wall+.43),(1.27,.11,.53),(.37,.26,.17))
                for row in range(4):
                    board_y = .32+row*.41
                    g.box('wood_painted',(xx,board_y-.024,wall+.70),(1.21,.045,.25),(.40,.29,.20))
                    for col in range(6):
                        rgb = self.random.choice(((.38,.19,.13),(.45,.42,.28),(.30,.38,.34),(.59,.46,.30)))
                        y = .32+row*.41
                        sx = xx-.49+col*.185
                        if kind == 'bakery':
                            g.turned('interior',sx,wall+.69,[(y,.071),(y+.06,.081),(y+.11,.044)],rgb,7)
                        elif kind == 'bookshop':
                            h = self.random.uniform(.172,.307)
                            g.box('interior',(sx,y+h*.5,wall+.71),(.087,h,.16),rgb)
                        else:
                            g.box('interior',(sx,y+.09,wall+.66),(.135,.18,.21),rgb)
            if kind == 'hardware':
                g.box('wood_painted',(x,.744,-1.12),(1.31,.054,.57),(.38,.24,.15))
                for dx in (-.56,.56):
                    for dz in (-.21,.21):
                        g.box('iron',(x+dx,.38,-1.12+dz),(.064,.74,.064),IRON)
                g.part('metal_toolbox','metal_toolbox',(x,.874,-1.12),(.44,.21,.22),
                       'metal_painted',(.61,.18,.12),480)
        elif kind in ('diner','bar'):
            if kind == 'bar':
                g.box('wood_painted',(x,.52,-1.98),(3.92,1.04,.58),(.22,.12,.076))
                g.box('wood_painted',(x,1.068,-1.96),(4.08,.054,.69),(.31,.19,.11))
            else:
                for j in range(10):
                    a = x-2.75+j*.55
                    color = (.36,.11,.085) if j%2 else (.39,.13,.10)
                    g.box('wood_painted',(a,.57,wall+.18),(.547,1.00,.15),color)
            for j in range(3):
                xx = x-1.44+j*1.49
                zz = -1.28
                g.turned('iron',xx,zz,[(.052,.23),(.09,.19),(.125,.054),(.65,.047),(.72,.065)],IRON)
                g.turned('wood_painted',xx,zz,[(.70,.22),(.75,.23),(.82,.22)],(.34,.10,.079))
                if kind == 'diner':
                    g.box('interior',(xx,.78,-2.02),(1.21,.066,.68),(.81,.71,.54))
                    g.turned('iron',xx,-2.02,[(.065,.27),(.107,.21),(.151,.056),(.73,.048),(.75,.091)],IRON)
                    g.part('dining_chair_02','dining_chair_02',(xx,.49,-2.63),(.46,.88,.47),
                           'wood_painted',(.37,.20,.15),530,reverse=True)
            if kind == 'bar':
                for j in range(14):
                    xx = x-1.43+j*.22
                    for yy in (1.43,1.90,2.29):
                        h = self.random.uniform(.13,.25)
                        rgb = self.random.choice(((.26,.39,.18),(.53,.34,.11),(.49,.42,.29)))
                        g.turned('interior',xx,wall+.28,[(yy,.04),(yy+h*.68,.04),
                                 (yy+h*.80,.018),(yy+h,.018)],rgb,8)
                for yy in (1.41,1.88,2.27):
                    g.box('wood_painted',(x,yy,wall+.25),(3.1,.045,.36),(.28,.18,.13))

    def iron_columns(self, width, y, spacing, count):
        g,b = self.g,self.b
        h = b.storey
        for i in range(count+1):
            x = -width/2+.16 if i==0 else (width/2-.16 if i==count else -width/2+spacing*i)
            if self.far:
                g.box('iron',(x,y+h*.49,.056),(.21,h,.17),b.trim)
                continue
            g.turned('iron',x,.115,
                     [(y+.05,.152),(y+.12,.172),(y+.18,.124),(y+.32,.106),
                      (y+.66,.095),(y+h-.53,.076),(y+h-.45,.112),(y+h-.33,.151),
                      (y+h-.24,.146)],b.trim,12 if self.near else 6)
            g.box('iron',(x,y+h-.21,.112),(.33,.105,.27),b.trim,.91)
        g.box('iron',(0,y+.045,.093),(width,.12,.235),b.trim,.91)

    def facade(self, width, secondary=False):
        b,g = self.b,self.g
        w = width
        house = b.kind == 'brownstone'
        wide = b.kind in ('brick_loft','cast_iron') or (b.kind=='commercial')
        bay_count = 6 if secondary else b.bays
        spacing = w/bay_count
        xdoor = w/2-1.46
        rise = 1.48 if house else 0
        shop = bool(b.shop)
        cuts = []
        if shop:
            left = -w/2+.30
            right = left+3.03 if secondary else w/2-(.32 if b.kind in ('commercial','corner') else 1.91)
            cuts.append((left,0,right,b.ground-.42))
            self.shop_front(left,right,b.ground-.42, secondary)
        if not secondary and b.kind not in ('commercial','corner'):
            cuts.append((xdoor,rise,xdoor+1.12,rise+2.23))
            self.door(xdoor,2.23,1.12,rise)
        if house:
            cuts.extend([(-w/2+.54,.43,-w/2+1.57,1.53),(-.61,.43,.43,1.53),
                         (-w/2+.43,1.83,-w/2+1.68,3.58),(-.72,1.83,.54,3.58)])
            for a,c,d,e in cuts[1:]:
                self.sash(a,c,d-a,e-c,False,(self.rooms.random(),0))
            self.stoop(xdoor+.56,rise)
            for y in (.21,1.69,b.ground+.021):
                g.box('stone',(0,y,.034),(w,.066,.14),b.trim,.87)
            if not self.far:
                for yy in (.47,.73,.99,1.25):
                    for a, right in ((-w/2,-w/2+.51),(-w/2+1.60,-.64),(.46,w/2)):
                        self.rect('stone',a,yy,right,yy+.014,.002,(.54,.30,.18),.73)
        if secondary:
            for j in range(3):
                a = -w/2+5.4+j*3.17
                cuts.append((a,.91,a+1.25,2.62))
                self.sash(a,.91,1.25,1.71,False,(self.rooms.random(),0))
            cuts.append((w/2-1.82,0,w/2-.69,2.24))
            self.door(w/2-1.82,2.24,1.13,0)
        if not shop and not house and not secondary:
            for j in range(bay_count-1):
                ww = min(spacing*.68,2.03)
                a = -w/2+(j+.5)*spacing-ww*.5
                if b.kind == 'brick_loft' and j in (1,3):
                    h = 2.58
                    cuts.append((a,0,a+ww,h))
                    self.reveal('brick_red',a,0,ww,h,.235,b.tint)
                    self.rect('iron',a,0,a+ww,h,-.237,(.22,.23,.22),.87)
                    if not self.far:
                        g.part(FACTORY,'door_garage_door_01',(a+ww*.5,h*.46,-.115),
                               (ww,h*.91,.24),'metal_painted',(.44,.42,.37),740 if self.near else 135)
                else:
                    base = .73 if wide else .85
                    h = 1.67
                    cuts.append((a,base,a+ww,base+h))
                    self.sash(a,base,ww,h,wide,(self.rooms.random(),0))
        self.punched_row(w,0,b.ground,sorted(cuts))
        for level in range(b.floors-1):
            y = b.ground+level*b.storey
            h = b.storey*(.68 if wide else .59)
            row = []
            for j in range(bay_count):
                ww = min(spacing*(.71 if wide else .49),2.6 if wide else 1.22)
                x = -w/2+(j+.5)*spacing-ww/2
                yn = y+(.53 if wide else .56)
                room = (self.rooms.random(),0)
                row.append((x,yn,x+ww,yn+h))
                if b.variant%3==2 and j==0 and level==b.floors-2:
                    self.reveal(b.wall,x,yn,ww,h,.075,b.tint)
                    self.rect(b.wall,x,yn,x+ww,yn+h,-.075,tuple(t*.82 for t in b.tint),.91)
                    g.box('stone',(x+ww/2,yn-.048,.02),(ww+.17,.084,.193),b.trim,.86)
                else:
                    self.sash(x,yn,ww,h,wide,room,level==b.floors-2)
                if (b.kind=='tenement' and level==1 and j==bay_count-1 and self.near):
                    g.part('exterior_aircon_unit','exterior_aircon_unit',(x+ww*.52,yn+.31,.03),
                           (.62,.57,.40),'metal_painted',(.59,.58,.51),1100,reverse=True)
            self.punched_row(w,y,y+b.storey if level<b.floors-2 else b.roof,row)
            if b.kind == 'cast_iron':
                self.iron_columns(w,y,spacing,bay_count)
            if b.kind == 'brick_loft':
                g.box('stone',(0,y+.135,.04),(w,.14,.17),b.trim,.78)
        self.cornice(w,b.roof,not wide)
        if b.kind=='tenement':
            self.fire_escape((-.55 if b.variant%2 else .39),b.ground+.23,b.floors-1,w*.48,b.storey)
        if not self.far:
            x = -w/2+.19
            g.turned('metal_painted',x,.121,[(.25,.048),(b.roof-.31,.048)],
                     (.46,.42,.36),10 if self.near else 6)
            if self.near:
                for j in range(b.floors):
                    g.part('modular_metal_gutter','modular_metal_gutter_coupler',
                           (x,.46+j*b.storey,.121),(.115,.09,.12),'metal_painted',(.48,.44,.39),65)

    def build(self):
        b,g = self.b,self.g
        w,d,roof = b.width,b.depth,b.roof
        party = (.79,.64,.51)
        g.box('brick_red',(0,roof/2,-d+.108),(w,roof,.216),party)
        g.box('brick_red',(-w/2+.109,roof/2,-d/2),(.218,roof,d-.432),party)
        if b.kind!='corner':
            g.box('brick_red',(w/2-.109,roof/2,-d/2),(.218,roof,d-.432),party)
        g.box('roof',(0,roof-.04,-d/2),(w,.08,d),(.79,.77,.73))
        g.box('stone',(0,.025,-d/2),(w,.05,d),(.65,.56,.48))
        for x,z,ww,dd in ((0,-.12,w,.24),(0,-d+.12,w,.24),(-w/2+.12,-d/2,.24,d-.48),
                         (w/2-.12,-d/2,.24,d-.48)):
            g.box(b.wall,(x,roof+.24,z),(ww,.48,dd),b.tint)
            if ww < dd:
                g.box('stone',(x,roof+.51,z),(ww+.065,.09,dd-.065),b.trim)
            else:
                g.box('stone',(x,roof+.51,z),(ww+.065,.09,dd+.065),b.trim)
        if not self.far:
            for xx, zz in ((w*.24,-d*.32),(-w*.19,-d*.77)):
                g.turned('metal_painted',xx,zz,[(roof,.094),(roof+.06,.094),(roof+.10,.053),
                         (roof+.36,.053),(roof+.365,.088),(roof+.393,.088)],(.42,.41,.38),9)
        if b.stair_head:
            g.box('brick_red',(.65,roof+.74,-d*.62),(2.4,1.48,2.3),party)
            g.box('roof',(.65,roof+1.51,-d*.62),(2.53,.11,2.43),(.86,.82,.75))
            self.rect('wood_painted',.19,roof,.96,roof+1.34,-d*.62+1.152,BLACK)
        if b.variant in (3,7,9):
            tx, tz = -w*.18,-d*.64
            for dx,dz in ((-.62,-.62),(-.62,.62),(.62,-.62),(.62,.62)):
                g.box('iron',(tx+dx,roof+.29,tz+dz),(.115,.58,.115),IRON)
            g.turned('wood_painted',tx,tz,[(roof+.54,.94),(roof+.62,.97),(roof+2.14,.97),
                     (roof+2.19,.92),(roof+2.47,.045)],(.43,.31,.20),12 if self.far else 22)
            for dy in (.66,1.19,1.70,2.08):
                g.turned('iron',tx,tz,[(roof+dy,.978),(roof+dy+.036,.978)],IRON,12 if self.far else 22)
        self.facade(w)
        if b.kind=='corner':
            g.side = w/2
            # Side datum has its own origin so the perpendicular street face spans the full depth.
            # For a 12 x 18 m footprint, x_local spans [-9, 9] and maps to z in [0, -18].
            g.side_z = -d/2
            self.facade(d,True)
            g.side = None
        return g


PILOTS = [
    Building('orchard-deli','tenement',8.80,13.3,5,3.86,3.12,4,(.96,.89,.83),(.56,.45,.32),
             'deli',True,stair_head=True),
    Building('alder-brownstone','brownstone',6.0,12.9,4,3.88,2.86,3,(.89,.47,.31),BROWN,
             wall='stone'),
]


BUILDINGS = PILOTS + [
    Building('pike-laundry','tenement',9.43,13.4,6,3.69,3.04,4,(.72,.65,.58),(.41,.35,.28),
             'laundry',False,variant=1),
    Building('reed-barber','tenement',7.80,11.7,5,3.79,3.13,3,(.72,.87,.69),(.66,.62,.50),
             'barber',True,wall='brick_cream',variant=2),
    Building('miller-tenement','tenement',9.85,12.2,6,3.76,3.07,4,(.88,.77,.52),(.47,.48,.41),
             wall='brick_cream',variant=3),
    Building('mercer-books','cast_iron',11.80,13.6,5,4.14,3.53,4,(.70,.68,.62),(.71,.72,.63),
             'bookshop',False,wall='stone',variant=4),
    Building('porter-bakery','cast_iron',14.35,15.0,5,4.10,3.46,5,(.72,.76,.70),(.63,.70,.64),
             'bakery',True,wall='stone',stair_head=True,variant=5),
    Building('juniper-brownstone','brownstone',6.00,13.8,4,3.82,2.98,3,(.77,.49,.38),(.79,.53,.40),
             wall='stone',variant=6),
    Building('loom-hardware','brick_loft',15.8,15.1,6,4.02,3.52,5,(.78,.73,.68),(.60,.58,.48),
             'hardware',False,variant=7),
    Building('anchor-works','brick_loft',18.70,17.4,6,3.94,3.58,6,(.95,.80,.68),(.68,.60,.49),
             stair_head=True,variant=8),
    Building('wharf-diner','corner',12.0,18.0,5,3.87,3.13,5,(.84,.74,.63),(.66,.59,.46),
             'diner',True,variant=9),
    Building('switchyard-bar','commercial',15.0,10.6,2,3.56,3.12,5,(.84,.78,.69),(.65,.57,.45),
             'bar',False,variant=10),
]


def main(names):
    out = Path('out')
    out.mkdir(exist_ok=True)
    library = maps(out)
    index = []
    for b in BUILDINGS:
        if names and b.name not in names:
            continue
        signs,doors = [],[]
        views = {lod: Assembly(b,lod,signs,doors).build() for lod in ('near','mid','far')}
        file = out / f'{b.name}.glb'
        triangles = write_glb(file,views,signs,library)
        for lod, cap in [('near',45000),('mid',9000),('far',1200)]:
            assert triangles[lod] <= cap, (b.name,lod,triangles[lod])
        height = max(row[1] for table in views['near'].parts.values() for row in table)
        index.append(dict(name=b.name,kind=b.kind,width=b.width,depth=b.depth,
            height=height,floors=b.floors,wallPlane=0,
            signs=signs,doors=doors,shop=b.shop,triangles=triangles,bytes=file.stat().st_size))
        print(b.name, triangles, file.stat().st_size, flush=True)
    (out/'index.json').write_text(json.dumps(index,indent=2)+'\n')


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
