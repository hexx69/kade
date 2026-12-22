"""Download comparison thumbnails into the ignored yard output and build a contact sheet."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import md5
from io import BytesIO
from pathlib import Path
import re
from html import unescape
from urllib.parse import quote
from urllib.request import Request, urlopen
from PIL import Image, ImageOps, ImageDraw

PHOTOS = (
    "Cortlandt Alley, New York-L1002108.jpg",
    "Avenue A graffiti wall.jpg",
    "NY grafitti.JPG",
    "97 Orchard Street back exterior.jpg",
    "Lower East Side October 2022 004.jpg",
    "Lower East Side May 2022 101.jpg",
    "Mott street fire escapes.jpg",
    "The Corner Deli (12669791534).jpg",
    "Pavement (26096648911).jpg",
    "NYC&HRRR Manhole Cover.jpg",
    "169th St 81st Av td (2019-07-09) 08.jpg",
    "Cracked Asphalt Street Pavement in Lower Manhattan, New York City (MV-NYC-0009).jpg",
)

OUT = Path("public/yard/dirt/references")

def get(name):
    slug = name.replace(" ", "_")
    digest = md5(slug.encode()).hexdigest()
    source = f"https://upload.wikimedia.org/wikipedia/commons/{{}}{digest[0]}/{digest[:2]}/{quote(slug)}"
    page = "https://commons.wikimedia.org/wiki/File:" + quote(slug)
    headers = {"User-Agent": "Kade reference study/1.0"}
    try:
        with urlopen(Request(page, headers=headers), timeout=8) as reply:
            match = re.search(r'<meta property="og:image" content="([^"]+)"', reply.read().decode())
    except OSError:
        match = None
    thumb = unescape(match[1]) if match else source.format("thumb/") + "/640px-" + quote(slug)
    for url in (thumb, source.format("")):
        try:
            with urlopen(Request(url, headers={"User-Agent": "Kade reference study/1.0"}), timeout=15) as reply:
                return ImageOps.exif_transpose(Image.open(BytesIO(reply.read()))).convert("RGB")
        except OSError:
            continue
    return None

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    sheet = Image.new("RGB", (1280, 765), "#242320")
    draw = ImageDraw.Draw(sheet)
    rows = []
    with ThreadPoolExecutor(4) as pool:
        for i, (name, image) in enumerate(zip(PHOTOS, pool.map(get, PHOTOS))):
            if image is None:
                print("Unavailable", name)
                continue
            x, y = i % 4 * 320, i // 4 * 255
            image.thumbnail((310, 230))
            image.save(OUT / f"{i+1:02}.jpg")
            sheet.paste(image, (x, y))
            draw.text((x + 4, y + 233), f"{i+1:02} {name[:43]}", fill="white")
            rows.append(f"{i+1:02} https://commons.wikimedia.org/wiki/File:{quote(name.replace(' ', '_'))}")
    sheet.save(OUT / "sheet.jpg")
    print("\n".join(rows))
    assert len(rows) >= 10
