# Fetches CC0 models, surfaces and skies from Poly Haven into public/yard. Re-runs skip what is there. Everything here is CC0 (polyhaven.com/license).
import concurrent.futures as cf, json, os, sys, urllib.request as u
OUT='public/yard'; UA={'User-Agent':'kade-build'}
MODELS2='''covered_car rollershutter_door rollershutter_window_01 rollershutter_window_02 rollershutter_window_03 old_tyre rusted_wheel_rim_01 Barrel_01 Barrel_02 barrel_03 metal_jerrycan
metal_jerrycan_green plastic_jerrycan cardboard_box_01 metal_trash_can modular_metal_gutter exterior_aircon_unit security_light utility_box_01 wooden_stool_01 compost_bags planter_box_01 planter_pot_clay
watering_can_metal_01 ladder_sectioned_01 metal_tool_chest plastic_monobloc_chair_01 modular_urban_apartments_facade modular_factory_facade street_lamp_01 street_lamp_02 water_manhole_cover fire_hydrant modular_street_seating trashbag modular_chainlink_fence utility_box_02 street_rat bleach_bottle spray_paint_bottles_02 concrete_road_barrier_02 crowbar_01 steel_frame_shelves_01 stone_fire_pit
large_iron_gate wooden_barrels_01 sledgehammer_01 garden_hose_wall_mounted_01 power_box_01 modular_electricity_poles'''.split()
PLANTS='''nettle_plant weed_plant_02 dandelion_01 grass_medium_01 grass_medium_02 grass_bermuda_01 shrub_01 shrub_02 shrub_03 shrub_04 shrub_sorrel_01 celandine_01 periwinkle_plant fern_02 moss_01
dry_branches_medium_01 tree_small_02 island_tree_01 island_tree_02 jacaranda_tree fir_sapling_medium bark_debris_01 rock_moss_set_01 stone_01'''.split()
TEX='''brick_wall_001 brick_wall_10 brick_wall_13 dark_brick_wall mixed_brick_wall grey_roof_tiles_02 clay_roof_tiles_02 concrete_floor_damaged_01 damaged_concrete_floor_03 concrete_pavement_02 brick_pavement_03 cobblestone_floor_08
worn_asphalt leafy_grass brick_pavement_02 concrete_pavement concrete_floor_worn_001 asphalt_02 asphalt_04 clean_asphalt granite_tile_03 granite_tile_04 concrete_pavement_03 cobblestone_floor_04 square_cobblestone cobblestone_pavement wood_chip_path brown_mud_leaves_01 leaves_forest_ground forest_leaves_03 garage_floor concrete_wall_008 plastered_wall_04 weathered_planks painted_metal_shutter old_planks_02 wood_planks_grey rough_wood brown_mud_02 forest_ground_04 gravel_floor_02 rock_face_03'''.split()
HDRI='kloofendal_48d_partly_cloudy_puresky kloofendal_misty_morning_puresky kloofendal_overcast_puresky kloppenheim_06_puresky belfast_sunset_puresky qwantani_late_afternoon_puresky misty_dawn'.split()
def get(url): return u.urlopen(u.Request(url,headers=UA),timeout=60).read()
def save(url,path):
    if os.path.exists(path) and os.path.getsize(path): return 0
    os.makedirs(os.path.dirname(path),exist_ok=True); b=get(url)
    open(path+'.part','wb').write(b); os.replace(path+'.part',path); return len(b)
def safe(rel):
    p=os.path.normpath(rel); assert not p.startswith(('..','/')),rel; return p
def model(n,res):
    f=json.loads(get('https://api.polyhaven.com/files/'+n)); g=f['gltf'].get(res) or f['gltf']['1k']; g=g['gltf']
    t=save(g['url'],f'{OUT}/models/{n}/{n}.gltf')
    for rel,i in g['include'].items(): t+=save(i['url'],f'{OUT}/models/{n}/{safe(rel)}')
    return n,t
def tex(n):
    f=json.loads(get('https://api.polyhaven.com/files/'+n)); t=0
    for key,name in (('Diffuse','diff'),('nor_gl','nor'),('arm','arm'),('Displacement','disp')):
        if key in f: t+=save(f[key]['2k']['jpg']['url'],f'{OUT}/tex/{n}/{name}.jpg')
    return n,t
def hdri(n):
    f=json.loads(get('https://api.polyhaven.com/files/'+n)); return n,save(f['hdri']['4k']['hdr']['url'],f'{OUT}/sky/{n}.hdr')
jobs=[(model,n,'2k') for n in MODELS2]+[(model,n,'1k' if 'tree' in n else '2k') for n in PLANTS]+[(tex,n) for n in TEX]+[(hdri,n) for n in HDRI]
tot=0; bad=[]
with cf.ThreadPoolExecutor(10) as ex:
    fs={ex.submit(j[0],*j[1:]):j[1] for j in jobs}
    for k in cf.as_completed(fs):
        try: tot+=k.result()[1]
        except Exception as e: bad.append((fs[k],str(e)[:60]))
print(f'{tot/1e6:.0f} MB new; failed:',bad)
