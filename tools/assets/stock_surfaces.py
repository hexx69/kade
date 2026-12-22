"""Fetch verified CC0 tiling scans without changing their physical calibration."""
import hashlib
import json
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image
from convert import registered
from pack import require
from surfaces import get


def scan(asset):
    directory = Path('sources/polyhaven')/asset
    directory.mkdir(parents=True,exist_ok=True)
    source = json.loads(get(f'https://api.polyhaven.com/files/{asset}'))
    images = []
    for key in ('Diffuse','nor_gl','arm'):
        spec = source[key]['1k']['jpg']
        url = urlparse(spec['url'])
        require(url.hostname=='dl.polyhaven.org','unexpected scan mirror')
        file = directory/Path(url.path).name
        registered(str(file))
        if not file.exists():
            file.write_bytes(get(spec['url']))
        data = file.read_bytes()
        require(len(data)==spec['size'] and hashlib.md5(data).hexdigest()==spec['md5'],str(file))
        with Image.open(file) as image:
            require(image.size==(1024,1024),str(file))
            images.append(image.convert('RGB'))
    color,normal,arm = images
    ao,rough,metal = arm.split()
    x,y,_ = normal.split()
    return Image.merge('RGBA',(*color.split(),ao)),Image.merge('RGBA',(x,y,rough,metal))
