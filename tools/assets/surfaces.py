"""Download registered maps into isolated source directories, then build BC7 surface packs."""
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlparse

from PIL import Image, ImageDraw, ImageOps, ImageStat
from convert import CONTRACT, GAME, registered
from pack import Pack, publish, require

# asset, built-in material, metres per repeat, target median-ish sRGB brightness
SETS = [
    ('asphalt_02', 'ASPHALT', 3.00, 61),
    ('pavement_04', 'PAVEMENT', 3.10, 104),
    ('brick_wall_04', 'BRICK', 1.39, 104),
    ('concrete', 'CONCRETE', 4.00, 126),
    ('metal_plate', 'METAL', .50, 123),
    ('rusty_painted_metal', 'PAINTED_METAL', 2.20, 113),
    ('brown_leather', 'LEATHER', .40, 78),
    ('rubber_tiles', 'RUBBER', 2.00, 54),
    ('denim_fabric', 'CLOTH', .10, 81),
    ('worn_plaster_wall', 'FACADE_OLD', 1.80, 134),
    ('box_profile_metal_sheet', 'FACADE_FUTURE', 2.00, 126),
]


def get(url):
    require(urlparse(url).scheme == 'https', 'HTTPS required for scan input')
    with urlopen(Request(url, headers={'User-Agent': 'KADE offline asset converter'}), timeout=30) as response:
        data = response.read(16_000_001)
    require(len(data) <= 16_000_000, 'download cap')
    return data


def scan(spec):
    asset, mat, metres, desired = spec
    directory = Path('sources/polyhaven') / asset
    directory.mkdir(parents=True, exist_ok=True)
    api = json.loads(get(f'https://api.polyhaven.com/files/{asset}'))

    def load(key, mode):
        info = api[key]['1k']['jpg']
        require(urlparse(info['url']).hostname == 'dl.polyhaven.org', 'unexpected scan mirror')
        path = directory / Path(urlparse(info['url']).path).name
        registered(str(path))
        if not path.is_file():
            path.write_bytes(get(info['url']))
        data = path.read_bytes()
        require(len(data) == info['size'] and hashlib.md5(data).hexdigest() == info['md5'], str(path))
        with Image.open(path) as image:
            require(image.size == (1024, 1024), 'scan resolution')
            return image.convert(mode)

    diffuse = load('Diffuse', 'RGB')
    normal = load('nor_gl', 'RGB')
    arm = load('arm', 'RGB')
    cavity, rough, metal = arm.split()
    mean = ImageStat.Stat(ImageOps.grayscale(diffuse)).mean[0]
    exposure = max(.68, min(1.42, desired / mean))
    diffuse = diffuse.point([min(255, round(x*exposure)) for x in range(256)]*3)
    r, g, b = diffuse.split()
    nx, ny, _ = normal.split()
    a = Image.merge('RGBA', (r, g, b, cavity))
    normal_rough_metal = Image.merge('RGBA', (nx, ny, rough, metal))
    return asset, GAME[mat], metres, a, normal_rough_metal


def build(out, block=False):
    with ThreadPoolExecutor(max_workers=2) as pool:
        active=SETS if not block else [row for row in SETS if row[1] in ('ASPHALT','PAVEMENT','BRICK','CONCRETE','FACADE_OLD')]
        scans = list(pool.map(scan, active))
    packs = []
    sheet = Image.new('RGB', (990, 270), (20, 19, 19))
    draw = ImageDraw.Draw(sheet)
    for i, (asset, mid, metres, a, b) in enumerate(scans):
        if i % 2 == 0:
            packs.append(Pack())
        packs[-1].surface(mid, asset, metres, a, b)
        packs[-1].material(mid, mid, 'world')
        x, y = (i % 6)*165, (i//6)*135
        sheet.paste(a.convert('RGB').resize((157, 109), Image.Resampling.LANCZOS), (x, y))
        draw.text((x+2, y+112), asset, fill=(235, 230, 220))
    Path('review').mkdir(exist_ok=True)
    sheet.save('review/kade-assets-surfaces.png')
    publish(packs, out, 'surfaces', CONTRACT)
