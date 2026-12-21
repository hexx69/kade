"""Original street furniture, sized around actual street use and servicing."""
import math
import random

import bpy
from convert import BASE, CONTRACT, Palette, convert, registered
from pack import Pack, publish
from shapes import box, tube, bolts, between, ellipsoid, clear

PRESENT = ['lamp', 'hydrant', 'bin', 'dumpster', 'bench', 'traffic-light', 'phone-box',
           'newspaper-box', 'ac-unit', 'fire-escape', 'crate', 'cone', 'shop-sign']
FUTURE = ['hologram-projector', 'vending-shrine', 'cable', 'pipe', 'drone', 'sentry-barrier']


def present(name, m):
    iron, green, rust, cream, rubber, chrome, amber, red, yellow, glass, wood, paper = m
    if name == 'lamp':
        tube((0, 0, 0), (0, .62, 0), .143, iron, .104)
        tube((0, .58, 0), (0, 6.36, 0), .083, green, .047)
        points = [(0, 6.17, 0), (0, 6.45, -.06), (0, 6.62, -.25), (0, 6.67, -.51), (0, 6.67, -1.0)]
        between(points, .044, green)
        ellipsoid((0, 6.65, -1.14), (.166, .083, .335), iron)
        ellipsoid((0, 6.60, -1.19), (.121, .041, .223), amber)
        box((0, .38, -.106), (.12, .39, .023), green, .012)
        bolts([(-.06,-.09),(.06,-.09),(-.06,.09),(.06,.09)], .102, .03, .015, rust)
        box((-.054, 1.45, -.047), (.056, .15, .017), paper, .003)
    elif name == 'hydrant':
        tube((0, 0, 0), (0, .08, 0), .148, iron)
        tube((0, .07, 0), (0, .615, 0), .098, red, .103)
        tube((0, .56, 0), (0, .62, 0), .12, red)
        ellipsoid((0, .612, 0), (.104, .076, .104), red)
        tube((0,.663,0), (0,.727,0), .034, iron, sides=6)
        for x, z in ((0, -.167), (-.148, .012), (.148, .012)):
            a, b = (x*.34,.344,z*.34),(x,.344,z)
            tube(a, b, .057, red)
            tube((x*.84,.344,z*.84), b, .064, iron if x<0 else red, sides=12)
            tube(b, (x*1.11,.344,z*1.11), .026, rust, sides=6)
        for i in range(6):
            a = i*math.tau/6
            tube((.114*math.cos(a),.075,.114*math.sin(a)),
                 (.114*math.cos(a),.096,.114*math.sin(a)), .012, rust, sides=6)
        for i in range(11):
            a = i*.69
            ellipsoid((.101*math.cos(a),.14+.038*i,.101*math.sin(a)), (.006,.012,.006), rust, 8, 5)
    elif name == 'bin':
        tube((0,.05,0),(0,.78,0),.255,green,.30,28)
        for y,r in ((.06,.26),(.17,.267),(.74,.308),(.79,.317)):
            tube((0,y,0),(0,y+.025,0),r,iron,sides=32)
        for i in range(18):
            a=i*math.tau/18
            tube((.258*math.cos(a),.13,.258*math.sin(a)),(.297*math.cos(a),.75,.297*math.sin(a)),.009,green)
        ellipsoid((0,.82,0),(.319,.061,.319),rubber)
        box((0,.842,-.257),(.28,.083,.13),iron,.025)
        box((0,.837,-.323),(.218,.039,.008),rubber,.01)
    elif name == 'dumpster':
        box((0,.61,0),(1.54,1.01,.86),green,.058)
        for s in (-1,1):
            box((s*.39,1.15,.01),(.76,.085,.93),rubber,.031)
            for x in range(6):
                box((s*(.11+x*.107),1.195,.016),(.029,.018,.85),iron,.007)
            for z in (-.31,.31):
                tube((s*.64-.053,.095,z),(s*.64+.053,.095,z),.095,rubber)
                box((s*.64,.17,z),(.13,.10,.11),iron,.013)
            box((s*.76,.48,.06),(.095,.124,.67),iron,.019)
            box((s*.814,.48,-.068),(.015,.074,.40),rust,.006)
        for x in (-.57,-.39,.38,.58):
            box((x,.63,-.425),(.065,.72,.031),green,.012)
        box((.28,.84,-.448),(.25,.13,.004),paper,.002)
        for i in range(4):
            box((.27,.88-i*.023,-.451),(.16-i*.021,.009,.003),iron,.001)
        box((-.36,.30,-.434),(.21,.16,.009),rust,.014)
    elif name == 'bench':
        for s in (-1,1):
            x=s*.67
            between([(x,.013,-.22),(x,.12,-.19),(x,.40,-.12),(x,.43,.22),(x,.81,.295)], .033, iron)
            tube((x,.04,.22),(x,.43,.19),.032,iron)
            between([(x,.43,-.16),(x,.64,-.15),(x,.65,.14),(x,.60,.235)],.021,iron)
        for i in range(5):
            z=-.205+.105*i
            box((0,.445,z),(1.72,.047,.092),wood,.012)
            bolts([(-.67,z),(.67,z)], .464, .009, .009, rust)
        for i in range(3):
            box((0,.60+.100*i,.225+.020*i),(1.72,.085,.037),wood,.012)
    elif name == 'traffic-light':
        tube((0,0,.08),(0,3.16,.08),.064,iron,.046)
        tube((0,0,.08),(0,.25,.08),.112,iron,.095)
        box((0,2.93,-.04),(.34,.88,.22),yellow,.045)
        box((0,2.93,-.157),(.274,.79,.016),iron,.015)
        for i, lens in enumerate((red, amber, green)):
            y=3.18-.254*i
            tube((0,y,-.167),(0,y,-.182),.093,iron)
            ellipsoid((0,y,-.182),(.077,.077,.026),lens)
            for j in range(7):
                a=j*math.pi/6
                between([(.10*math.cos(a),y+.10*math.sin(a),-.17),
                         (.104*math.cos(a),y+.104*math.sin(a),-.295+.023*abs(math.cos(a)))],
                        .013,iron,8)
        box((.058,1.26,.071),(.11,.19,.14),green,.012)
        tube((.058,1.265,-.007),(.058,1.265,-.029),.025,chrome)
    elif name == 'phone-box':
        for x in (-.40,.40):
            for z in (-.38,.38):
                box((x,1.06,z),(.075,2.12,.074),red,.012)
            for y in (.43,1.07,1.68):
                box((x,y,0),(.064,.047,.78),red,.008)
            box((x,.29,0),(.038,.29,.74),red,.009)
            box((x,1.26,0),(.012,1.3,.71),glass,.004)
        box((0,2.075,0),(.91,.175,.90),red,.03)
        box((0,.044,0),(.85,.087,.83),iron,.017)
        box((0,1.205,.358),(.43,.53,.061),iron,.023)
        box((-.105,1.239,.314),(.066,.23,.046),rubber,.02)
        box((.079,1.34,.318),(.16,.078,.014),glass,.011)
        for i in range(9):
            box((.026+.045*(i%3),1.23-.04*(i//3),.313),(.026,.025,.011),chrome,.003)
        box((0,1.99,-.458),(.63,.083,.023),cream,.006)
        box((0,.85,-.383),(.84,.025,.044),red,.008)
        box((.31,1.08,-.428),(.045,.154,.037),chrome,.01)
    elif name == 'newspaper-box':
        box((0,.495,0),(.5,.86,.43),yellow,.051)
        box((0,.048,0),(.53,.096,.45),iron,.019)
        box((0,.574,-.218),(.408,.465,.035),iron,.027)
        box((0,.606,-.239),(.332,.30,.014),glass,.026)
        box((0,.609,-.221),(.297,.25,.01),paper,.01)
        box((-.055,.658,-.244),(.14,.024,.008),red,.003)
        for i in range(5):
            box((.076,.679-i*.023,-.246),(.091,.009,.004),cream,.001)
        box((0,.36,-.251),(.15,.035,.024),chrome,.01)
        box((.161,.81,-.228),(.048,.055,.018),chrome,.004)
    elif name == 'ac-unit':
        box((0,.27,0),(.79,.54,.46),cream,.035)
        box((.13,.275,-.232),(.43,.43,.016),iron,.028)
        tube((.13,.275,-.238),(.13,.275,-.248),.165,rubber,sides=36)
        for i in range(17):
            box((.13,.11+i*.021,-.254),(.365,.008,.016),cream,.003)
        for i in range(8):
            box((-.225,.125+i*.041,-.242),(.163,.012,.012),iron,.003)
        bolts([(-.333,-.194),(.334,-.194),(-.333,.189),(.334,.189)],.526,.018,.01,rust)
        between([(.29,.16,.22),(.29,.10,.28),(.32,.037,.30),(.45,0,.30)],.013,chrome)
    elif name == 'fire-escape':
        for x in (-1.08,1.08):
            box((x,.044,0),(.10,.09,.97),iron,.012)
            tube((x,.10,-.43),(x,1.06,-.43),.026,iron)
            tube((x,.10,.41),(x,1.06,.41),.026,iron)
            tube((x,1.055,-.43),(x,1.055,.41),.027,iron)
            tube((x,0,-.05),(x,.82,.43),.035,rust)
        for i in range(16):
            box((-1.02+i*.136,.076,0),(.094,.034,.93),iron,.006)
            tube((-1.02+i*.136,.09,-.45),(-1.02+i*.136,.96,-.45),.013,rust if i%7==2 else iron)
        for y in (.36,.93,1.06):
            tube((-1.10,y,-.45),(1.10,y,-.45),.026,iron)
    elif name == 'crate':
        for x in (-.269,.269):
            for z in (-.204,.204):
                box((x,.182,z),(.063,.365,.065),wood,.007)
        for i in range(4):
            y=.078+.084*i
            for z in (-.216,.216):
                box((0,y,z),(.59,.071,.035),wood,.008)
                bolts([(-.258,z),(.258,z)],y+.033,.008,.008,rust)
            for x in (-.287,.287):
                box((x,y,0),(.033,.071,.429),wood,.009)
        for z in (-.15,0,.15):
            box((0,.028,z),(.58,.055,.136),wood,.009)
        box((.13,.23,-.239),(.107,.067,.008),paper,.002)
    elif name == 'cone':
        box((0,.037,0),(.414,.074,.414),rubber,.033)
        tube((0,.06,0),(0,.564,0),.15,yellow,.025,32)
        tube((0,.263,0),(0,.336,0),.102,cream,.083,32)
        tube((0,.378,0),(0,.42,0),.074,cream,.063,32)
        tube((0,.557,0),(0,.572,0),.024,iron,.018,24)
    elif name == 'shop-sign':
        box((0,.289,0),(1.61,.55,.132),iron,.04)
        box((0,.289,-.073),(1.52,.47,.03),cream,.029)
        for q in (-1,1):
            box((q*.793,.31,.088),(.053,.33,.13),rust,.013)
        font = bpy.data.curves.new('Original store lettering', 'FONT')
        font.body = 'LAST SHIFT'
        font.align_x = 'CENTER'
        font.size = .225
        font.extrude = .0025
        letter = bpy.data.objects.new('Store lettering', font)
        bpy.context.collection.objects.link(letter)
        letter.rotation_euler.x = math.pi/2
        letter.location = (0,.093,.234)
        bpy.ops.object.select_all(action='DESELECT')
        letter.select_set(True)
        bpy.context.view_layer.objects.active = letter
        bpy.ops.object.convert(target='MESH')
        bpy.context.object.data.materials.append(red)
        box((0,.155,-.096),(1.14,.022,.011),red,.004)


def build(out):
    registered('tools/assets/props.py')
    pack = Pack()
    p = Palette(pack, BASE + 8, 'Kade 2026 street finishes')
    m = [p.add(*entry) for entry in [
        ('Blackened casting', (48,48,43), .58,.48), ('Green enamel', (58,76,59),.46,.13),
        ('Oxidized iron', (112,64,38),.77,.19), ('Dirty cream', (171,156,120),.63,.05),
        ('Rubber', (31,29,28),.79,0), ('Galvanized steel', (149,142,122),.32,.83),
        ('Sodium lens', (238,165,67),.21,.02,'opaque',2.4),
        ('Oxblood enamel', (121,49,38),.45,.14), ('Faded safety orange', (192,118,42),.54,.13),
        ('Smoked glass', (89,123,117),.14,.11,'glass'), ('Weathered hardwood', (111,75,49),.70,0),
        ('Paper and waterlogged adhesive', (183,168,126),.83,0)]]
    for i, name in enumerate(PRESENT):
        clear()
        present(name, m)
        bpy.context.view_layer.update()
        convert(pack, 'prop/' + name, CONTRACT['MESH_ASSET_BASE'] + 16 + i, [list(bpy.context.scene.objects)], origin=(0,0,0))
    p.finish()
    publish([pack], out, 'props-2026', CONTRACT)
