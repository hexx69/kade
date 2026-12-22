"""Collect study photos on the build host. Run with assets/buildings as the CWD."""
from html import unescape
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import urlencode
from urllib.request import Request, urlopen

PHOTOS = {
    'Cast iron': (
        '134-140 Grand Street from south.jpg', '134-140 Grand Street from west.jpg',
        'E. V. Haughwout Building in SoHo, New York City.jpg',
        'Cast Iron Grand Crosby jeh crop.jpg', '28-30 Greene Street.jpg',
    ),
    'Tenements': (
        '97 Orchard Street back exterior.jpg', 'Italianate - New York, NY - 97 Orchard Street (1).jpg',
        'Lower East Side October 2022 004.jpg', 'Lower East Side May 2022 101.jpg',
        'Mott street fire escapes.jpg',
    ),
    'Brownstones': (
        'Harlem, New York brownstones.jpg', "138-162 St. John's Place Park Slope.jpg",
        'Brownstone staircase in Park Slope Brooklyn.JPG',
    ),
    'Shopfronts': (
        'The Corner Deli (12669791534).jpg', 'NY Deli (51652485100).jpg',
        'Clinton Street Baking Company storefront.jpg', 'CORNER deli (25219108844).jpg',
    ),
    'Brick lofts': (
        '548 West 28th Street.jpg', '32-54 Hubert Street from Battery Park City North Esplanade.jpg',
        'A&P Warehouse (55314252730).jpg',
    ),
}


def fetch(url):
    return urlopen(Request(url, headers={'User-Agent': 'KadeReferenceStudy/1.0 (architecture study; Python urllib)'}), timeout=30)


def clean(value):
    return ' '.join(unescape(re.sub('<[^>]*>', '', value)).split()).replace('|', '/')

directory = Path('references')
remote = len(sys.argv) > 1 and sys.argv[1] == '--relay'
host = 'imai-ssh.hiteshraj.com'
base = 'cd ~/kade-build/assets/buildings && '
if remote:
    subprocess.run(['ssh', '-oBatchMode=yes', host, base + 'mkdir -p references'], check=True)
else:
    directory.mkdir(exist_ok=True)
rows = []
names = {name: group for group, titles in PHOTOS.items() for name in titles}
api = 'https://commons.wikimedia.org/w/api.php?' + urlencode({
    'action': 'query', 'format': 'json', 'formatversion': 2,
    'titles': '|'.join('File:' + name for name in names),
    'prop': 'imageinfo', 'iiprop': 'url|extmetadata|mime', 'iiurlwidth': 500,
})
with fetch(api) as response:
    pages = json.load(response)['query']['pages']
for page in pages:
    if 'imageinfo' not in page:
        continue
    info = page['imageinfo'][0]
    meta = info['extmetadata']
    name = page['title'].removeprefix('File:')
    artist = clean(meta.get('Artist', {}).get('value', 'See Commons page'))
    license_name = meta.get('LicenseShortName', {}).get('value', '')
    if not license_name.startswith(('CC BY', 'CC0', 'Public domain')):
        continue
    dest = directory / f'{len(rows)+1:02}.jpg'
    if remote or not dest.exists():
        try:
            with fetch(info.get('thumburl', info['url'])) as response:
                data = response.read()
        except OSError:
            with fetch(info['url']) as response:
                data = response.read()
        if remote:
            subprocess.run(['ssh', '-oBatchMode=yes', host, base + f'cat > {dest}'], input=data, check=True)
        else:
            dest.write_bytes(data)
    rows.append(f'| {dest.stem} | {names.get(name, "Study")} | [{name}]({info["descriptionurl"]}) | {artist} | {license_name} |')
    print(dest, name, flush=True)
assert 12 <= len(rows) <= 20
credits = '\n'.join(rows) + '\n'
if remote:
    print(credits)
else:
    Path('reference-credits.md').write_text(credits)
