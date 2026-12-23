#!/usr/bin/env python3
"""Build the playable DUMBO crop from the local NYC study. Makes no network requests."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / ".cache/dumbo/district.json"
TARGET = ROOT / "public/harbor/district.json"
X0, Z0, X1, Z1 = 95, 108, 760, 453


def cross(a, b, axis, limit):
    t = (limit - a[axis]) / (b[axis] - a[axis])
    return [round(a[i] + t * (b[i] - a[i]), 1) for i in range(2)]


def clip(ring):
    points = ring
    for axis, limit, sign in ((0, X0, 1), (0, X1, -1), (1, Z0, 1), (1, Z1, -1)):
        if not points:
            break
        output = []
        previous = points[-1]
        for current in points:
            inside = (current[axis] - limit) * sign >= 0
            if inside != ((previous[axis] - limit) * sign >= 0):
                output.append(cross(previous, current, axis, limit))
            if inside:
                output.append(current)
            previous = current
        points = output
    unique = [point for i, point in enumerate(points) if point != points[i - 1]]
    # The same rounded coordinate can land on both sides of a clip corner.
    return unique if len({tuple(p) for p in unique}) >= 3 else []


def polygons(items):
    result = []
    for feature in items:
        for polygon in feature["rings"]:
            exterior = clip(polygon[0])
            if exterior:
                shape = dict(id=feature["id"], rings=[exterior, *filter(None, map(clip, polygon[1:]))])
                if "height" in feature:
                    shape.update(height=feature["height"], ground=feature["ground"])
                result.append(shape)
    return result


def land_boundary(source):
    shore = max((line for feature in source["shore"] for line in feature["lines"]), key=len)
    start = next(i for i in range(1, len(shore)) if shore[i-1][0] < X0 <= shore[i][0]
                 and 290 < shore[i][1] < 350)
    end = next(i for i in range(start + 1, len(shore)) if shore[i-1][0] <= X1 < shore[i][0]
               and 140 < shore[i][1] < 220)
    coast = [cross(shore[start-1], shore[start], 0, X0), *shore[start:end],
             cross(shore[end-1], shore[end], 0, X1)]
    return [p for i, p in enumerate(coast) if not i or p != coast[i-1]]


def network(source):
    names = {"WASHINGTON ST", "WATER ST", "OLD FULTON ST", "FURMAN ST", "FRONT ST",
             "MAIN ST", "DOCK ST", "OLD DOCK ST", "NEW DOCK ST", "PLYMOUTH ST",
             "BROOKLYN BRIDGE PARK GREENWAY", "PEDESTRIAN AND BIKE PATH LINK"}
    candidates = []
    for feature in source["links"]:
        if feature["levels"] != ["13", "13"] or feature["name"] not in names:
            continue
        for line in feature["lines"]:
            if not all(X0 < x < X1 and Z0 < z < Z1 for x, z in line):
                continue
            if feature["id"] == "178602" and [119.4, 325.6] in line:
                # This last ferry link extends past the playable shoreline.
                continue
            candidates.append(dict(id=feature["id"], name=feature["name"], points=line,
                                   kind=feature["kind"], levels=feature["levels"]))
    # Keep the connected ground-level component reached from Washington and Water.
    reached = {(652.1, 332.3)}
    selected = []
    while True:
        new, rest = [], []
        for feature in candidates:
            points = {tuple(p) for p in feature["points"]}
            if points & reached:
                new.append(feature)
                reached.update(points)
            else:
                rest.append(feature)
        selected.extend(new)
        if not new:
            return selected
        candidates = rest


source = json.loads(SOURCE.read_text())
# The roadbed dataset includes polygons for the suspended vehicle decks.
bridge_decks = {"12350004113.0", "21350000118.0", "21350000119.0", "21350001132.0"}
coast = land_boundary(source)
result = dict(
    bounds=[X0, Z0, X1, Z1],
    land=[*coast, [X1, Z1], [X0, Z1]],
    shore=[coast],
    spawn=dict(x=649.5, z=391, heading=.052),
    pois=[
        dict(id="washington-water", name="Washington & Water", x=652.1, z=332.3),
        dict(id="empire-stores", name="Empire Stores", x=402.3, z=248.9),
        dict(id="fulton-ferry", name="Fulton Ferry landing", x=125.1, z=338.1),
        dict(id="main-street", name="Main Street park", x=560.8, z=253.6),
    ],
    buildings=polygons(source["buildings"]),
    roads=polygons(r for r in source["roads"] if r["id"] not in bridge_decks),
    links=network(source),
)
assert len(result["links"]) > 20 and len(coast) > 50
assert all(any([poi["x"], poi["z"]] in route["points"] for route in result["links"]) for poi in result["pois"])
TARGET.parent.mkdir(parents=True, exist_ok=True)
TARGET.write_text(json.dumps(result, separators=(",", ":")) + "\n")
print(TARGET, {key: len(result[key]) for key in ("buildings", "roads", "links", "land")})
