"""Generate the furniture catalogue from Blender-resolved sources and fitted designs."""
import argparse
from functools import partial
import json
from pathlib import Path
import sys

sys.path.insert(0,str(Path(__file__).resolve().parent))
import fixtures as f
import pavement as p
from mesh import Geometry, LIMITS, LODS, library, write


def source(asset, include, size, color, budgets, material=f.METAL, *, angle=0, flush=False):
    def compose(g):
        center = (0, size[1]*(-.5 if flush else .5), 0)
        g.source(asset,include,center,size,color,budgets[g.lod],material,angle=angle,flush=flush)
    return compose


def planter(g):
    g.source('planter_pot_clay','planter_pot_clay',(0,.29,0),(.73,.58,.73),(.56,.28,.145),
             (1350,340,54)[g.lod],f.SURFACE)
    g.tube((0,.491,0),(0,.518,0),[(0,.292),(1,.293)],(.18,.105,.055),f.SURFACE,sides=(24,12,6)[g.lod])


def boxes(g):
    for i,(x,y,z,size) in enumerate([(-.23,0,.06,(.50,.37,.40)),(.26,0,-.07,(.47,.27,.44)),
                                     (-.26,.37,.06,(.30,.22,.28))]):
        g.source('cardboard_box_01','cardboard_box_01',(x,y+size[1]*.5,z),size,
                 ((.55,.35,.17),(.50,.29,.135),(.64,.46,.25))[i],(690,155,45)[g.lod],f.SURFACE,angle=i*.13)
        if g.lod==0:
            g.box((x,y+size[1]+.002,z),(.058,.003,size[2]*.84),(.62,.45,.265),f.SURFACE)


def hydrant(g):
    if g.lod<2:
        g.source('fire_hydrant','aged!chain',(0,.385,0),(.50,.77,.59),(.245,.29,.272),
                 (1490,375)[g.lod],angle=0)
    else:
        g.tube((0,0,0),(0,.77,0),[(0,.15),(.85,.135),(1,.047)],(.245,.29,.272),sides=5)
        g.bar((-.23,.46,0),(.23,.46,0),.092,(.245,.29,.272),sides=5)
        g.bar((0,.48,.10),(0,.48,.295),.087,(.32,.35,.315),sides=5)


def bench(g):
    g.source('painted_wooden_bench','painted_wooden_bench',(0,.415,0),(1.78,.83,.60),(.39,.25,.123),
             (1460,350,76)[g.lod],f.SURFACE,angle=0)
    if g.lod<2:
        for x in (-.66,.66):
            g.bar((x,.041,-.221),(x,.405,-.196),.023,f.IRON,sides=6)
            g.bar((x,.043,.203),(x,.405,.188),.023,f.IRON,sides=6)
            g.bar((x,.394,-.208),(x,.395,.240),.020,f.IRON,sides=6)


CATALOG = [
    ('traffic-signal','large','fixed',f.traffic),
    ('cobra-lamp','large','fixed',f.lamp),
    ('fire-hydrant','small','fixed',hydrant),
    ('wire-litter-basket','medium',24,f.bin_mesh),
    ('news-box-ochre','medium',41,partial(f.news,color=(.80,.53,.10))),
    ('news-box-oxide','medium',41,partial(f.news,color=(.64,.15,.103))),
    ('news-box-green','medium',41,partial(f.news,color=(.15,.39,.24))),
    ('letter-box','medium','fixed',f.letter),
    ('parking-meter','small','fixed',f.meter),
    ('locked-bicycle','medium','fixed',f.bike),
    ('utility-cabinet','medium','fixed',source('utility_box_01','_box',(.86,1.33,.45),(.39,.45,.405),(4800,1130,190))),
    ('fire-alarm-post','medium','fixed',f.alarm),
    ('bus-shelter','large','fixed',f.shelter),
    ('park-bench','medium','fixed',bench),
    ('park-railing','medium','fixed',p.railing),
    ('tree-guard','large','fixed',p.tree_guard),
    ('tree-pit','medium','fixed',p.tree_pit),
    ('cellar-hatch','medium','fixed',p.hatch),
    ('sidewalk-grate','medium','fixed',p.grate),
    ('manhole-cover','small','fixed',source('water_manhole_cover','water_manhole_cover',(.77,.054,.77),
                                            (.28,.30,.28),(1440,360,74),flush=True)),
    ('kerb-ramp','medium','fixed',p.ramp),
    ('construction-barrier','medium',460,source('concrete_road_barrier','concrete_road_barrier',
                                                (1.98,.82,.60),(.74,.68,.56),(4800,1150,194),f.SURFACE)),
    ('traffic-cone','small',3,p.cone),
    ('traffic-drum','small',10,p.drum),
    ('dumpster','large',217,p.dumpster),
    *((f'rubbish-bag-{i+1}','small',mass,partial(p.bag,index=i)) for i,mass in enumerate((7,9,8,6))),
    ('rubbish-pile','medium',30,p.pile),
    ('cardboard-boxes','medium',6,boxes),
    ('planter','small',54,planter),
    ('hot-dog-cart','large',136,p.cart),
    ('scaffold-shed-bay','large','fixed',p.shed),
    ('roof-water-tank','large','fixed',p.tank),
    ('roof-ventilator','medium','fixed',p.ventilator),
    ('window-air-conditioner','medium','fixed',source('exterior_aircon_unit','_rusted',(.60,.385,.56),
                                                     (.60,.59,.50),(4800,1160,193),angle=0)),
    *((f'blade-sign-{i+1}','medium','fixed',partial(p.sign,style=i)) for i in range(3)),
]


def collides(name, bounds):
    if name == 'cobra-lamp':
        return [[-.30,0,-.34],[.30,8.10,.34]]
    if name == 'traffic-signal':
        return [[-.24,0,-.24],[.24,6.1,.24]]
    if name in ('cellar-hatch','sidewalk-grate','manhole-cover','tree-pit','kerb-ramp'):
        return bounds
    return bounds


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--pass',dest='wear_pass',type=int,choices=(1,2,3),required=True)
    parser.add_argument('--out',type=Path,required=True)
    parser.add_argument('--only',action='append',choices=[item[0] for item in CATALOG])
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    args.out.mkdir(exist_ok=True)
    common=library(args.out,args.wear_pass)
    manifest=args.out/'index.json'
    index={row['name']:row for row in json.loads(manifest.read_text())} if args.only else {}
    failures=[]
    for name, size_class, weight, compose in CATALOG:
        if args.only and name not in args.only:
            continue
        geometry={}
        for i,lod in enumerate(LODS):
            geometry[lod]=Geometry(i,args.wear_pass)
            compose(geometry[lod])
        path=args.out/f'{name}.glb'
        triangles,parts=write(path,geometry,common)
        bounds=geometry['near'].bounds()
        print(name,triangles,flush=True)
        if any(t>cap for t,cap in zip(triangles.values(),LIMITS[size_class])):
            failures.append((name,triangles,LIMITS[size_class]))
        index[name]=dict(name=name, size=[round(b-a,6) for a,b in zip(*bounds)], sizeClass=size_class,
                          weight=weight, collisionBox=collides(name,bounds), bounds=bounds, triangles=triangles,
                          nodes=parts, bytes=path.stat().st_size)
    assert not failures, failures
    manifest.write_text(json.dumps([index[item[0]] for item in CATALOG],indent=2)+'\n')


if __name__=='__main__':
    main()
