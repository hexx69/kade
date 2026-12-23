"""Build the KADE location study. City data stays outside the production bundle."""
from pathlib import Path
import argparse
import json
import math
from urllib.parse import urlencode
from urllib.request import urlopen

WEST, SOUTH, EAST, NORTH = -73.9973, 40.7009, -73.9862, 40.7062
LAYERS = {"buildings": "5zhs-2jue", "roads": "i36f-5ih7",
          "shore": "59xk-wagz", "links": "inkn-q76z"}
# WGS84 tangent plane for one neighbourhood. X east, Z south, Y up.
phi = math.radians((NORTH + SOUTH) / 2)
e2 = 0.00669437999014
d = 1 - e2 * math.sin(phi)**2
sx = math.radians(6378137 * math.cos(phi) / math.sqrt(d))
sz = math.radians(6378137 * (1-e2) / d**1.5)


def local(point):
    lon, lat = point[:2]
    return [round((lon-WEST)*sx, 1), round((NORTH-lat)*sz, 1)]


def metres(value):
    return None if value is None else round(float(value) * .3048, 2)


def layer(directory, key, refresh):
    dataset = LAYERS[key]
    cache = directory / (dataset + ".json")
    if refresh or not cache.exists():
        bounds = f"{WEST} {SOUTH},{EAST} {SOUTH},{EAST} {NORTH},{WEST} {NORTH},{WEST} {SOUTH}"
        query = urlencode({"$where": f"intersects(the_geom,'POLYGON (({bounds}))')", "$limit": 2000})
        with urlopen(f"https://data.cityofnewyork.us/resource/{dataset}.json?{query}", timeout=40) as r:
            rows = json.load(r)
        if not rows or len(rows) >= 2000:
            raise ValueError(f"Empty or truncated {key}. Split the bounds before reusing this extract.")
        cache.write_text(json.dumps(rows))
    rows = json.loads(cache.read_text())
    if not rows or len(rows) >= 2000:
        raise ValueError(f"Invalid cached extract for {key}")
    return rows


def make(directory, refresh):
    study = dict(origin=[WEST, NORTH], size=local([EAST, SOUTH]), sources=LAYERS)
    for key in LAYERS:
        shapes = study[key] = []
        polygons = key in ("buildings", "roads")
        for row in layer(directory, key, refresh):
            geo = row["the_geom"]
            if geo["type"] != ("MultiPolygon" if polygons else "MultiLineString"):
                raise ValueError(geo["type"])
            # Keep holes, disconnected rings and bridges. Never infer a junction from a 2D crossing.
            if polygons:
                shape = {"rings": [[[local(p) for p in ring] for ring in part] for part in geo["coordinates"]]}
            else:
                shape = {"lines": [[local(p) for p in line] for line in geo["coordinates"]]}
            if key == "buildings":
                shape.update(id=row["doitt_id"], bin=row.get("bin"), ground=metres(row.get("ground_elevation")),
                             height=metres(row.get("height_roof")) or None)
            elif key == "links":
                shape.update(id=row["physicalid"], name=" ".join(row.get("full_street_name", "").split()),
                             direction=row.get("trafdir"), kind=row.get("rw_type"),
                             levels=[row.get("from_level_code"), row.get("to_level_code")])
            else:
                shape.update(id=row["source_id"])
            shapes.append(shape)
        shapes.sort(key=lambda o: o["id"])
    return study


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--directory", type=Path, default=Path(".cache/dumbo"))
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    args.directory.mkdir(parents=True, exist_ok=True)
    data = make(args.directory, args.refresh)
    compact = json.dumps(data, separators=(",", ":"), ensure_ascii=True)
    (args.directory / "district.json").write_text(compact)
    template = Path(__file__).with_name("study.html").read_text()
    (args.directory / "study.html").write_text(template.replace("/*DISTRICT*/null", compact.replace("<", r"\u003c")))
    print(data["size"], {k: len(data[k]) for k in LAYERS})
