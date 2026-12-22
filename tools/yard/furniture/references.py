"""Relay attributed Commons study images to the build host."""
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from pathlib import Path
import json
import re
import subprocess
from urllib.parse import urlencode
from urllib.request import Request, urlopen

HOST = 'imai-ssh.hiteshraj.com'
CWD = 'cd ~/kade-build/assets/furniture'
PHOTOS = {
    'Hydrant bonnet and lug': 'Fire Hydrant on East 101st Street, Lex Avenue, East Harlem Open Streets, June 15 2024, East Harlem, Manhattan.jpg',
    'Kerb clutter and dark basket': 'Bollard, bucket, fire hydrant, trash bin at the northwest end of Dyckman Street in Inwood, NYC.jpg',
    'Discarded bags': 'NYC - trash on sidewalk.jpg',
    'Rack and frame proportions': 'Bicycle rack (Union Square, New York City).jpg',
    'Rack pipe and street clearance': 'Jackson Av bike parking at Pulaski jeh.JPG',
    'Shelter roof and bench': 'F Capodanno Bl Sand Ln td 07 - South Beach Bus Shelter.jpg',
    'Shelter support depth': 'On The Streets of NYC (4511061236).jpg',
    'In-road frame': '2024-05-30 11 22 47 Open manhole along Willis Avenue at East 135th Street in the Bronx, New York City, New York.jpg',
    'Manhole scale': '2024-05-30 11 23 49 Open manhole along Willis Avenue at East 136th Street in the Bronx, New York City, New York.jpg',
    'Food cart countertop and canopy': 'Hot Dog stand on 47th street 01.jpg',
    'Food cart packing and seams': 'NYC Radio City Street Vendor.JPG',

}


def fetch(url):
    request = Request(url, headers={'User-Agent': 'KadeFurnitureStudy/1.0 (offline art reference relay; Python urllib)'})
    with urlopen(request, timeout=25) as response:
        return response.read()


def clean(s):
    text = ' '.join(unescape(re.sub('<[^>]*>', '', s)).split()).replace('|', '/')
    if 'Naked Pictures of Bea Arthur' in text:
        return 'Naked Pictures of Bea Arthur, Commons Wikis Take Manhattan'
    return text


def relay(item):
    study, name = item
    query = urlencode(dict(action='query', format='json', formatversion=2, titles='File:' + name,
                           prop='imageinfo', iiprop='url|extmetadata', iiurlwidth=500))
    try:
        page, = json.loads(fetch('https://commons.wikimedia.org/w/api.php?' + query))['query']['pages']
        info = page['imageinfo'][0]
        fields = info['extmetadata']
        filename = f'{page["pageid"]}.jpg'
        try:
            data = fetch(info['thumburl'])
        except OSError:
            data = fetch(info['url'])
        subprocess.run(['ssh','-oBatchMode=yes',HOST,CWD + f' && cat > references/{filename}'],
                       input=data, check=True)
        return f'| {filename} | {study} | [{name}]({info["descriptionurl"]}) | {clean(fields["Artist"]["value"])} | {clean(fields["LicenseShortName"]["value"])} |'
    except (OSError, KeyError, subprocess.SubprocessError) as error:
        print(name, error, flush=True)
        return None


def building_references():
    """Reuse four studied street frames already credited by the building yard."""
    picks=('01','11','13','14')
    for number in picks:
        subprocess.run(['ssh','-oBatchMode=yes',HOST,CWD +
                        f' && cp ../buildings/references/{number}.jpg references/yard-{number}.jpg'],check=True)
    credits = Path(__file__).resolve().parents[1] / 'buildings' / 'CREDITS.md'
    for line in credits.read_text().splitlines():
        if line.startswith(tuple(f'| {n} |' for n in picks)):
            yield line[:2]+'yard-'+line[2:4]+'.jpg'+line[4:]


if __name__ == '__main__':
    subprocess.run(['ssh','-oBatchMode=yes',HOST,CWD + ' && mkdir -p references'],check=True)
    with ThreadPoolExecutor(3) as pool:
        rows = [row for row in pool.map(relay, PHOTOS.items()) if row]
    rows.extend(building_references())
    print(f'Relayed or reused {len(rows)} photographs', flush=True)
    assert len(rows) >= 12
    print('\n'.join(rows))
