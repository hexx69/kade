"""Fetch only the files listed by the cast and motion manifest."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
from urllib.parse import quote

MANIFEST = json.loads(Path(__file__).with_name("sources.json").read_text())
scratch = Path(sys.argv[1])
scratch.mkdir(parents=True, exist_ok=True)

def fetch(url, dest, size=None):
    if dest.exists() and (size is None or dest.stat().st_size == size):
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    pending = dest.with_suffix(dest.suffix + ".part")
    subprocess.run(["curl", "-fsSL", "--connect-timeout", "10", "--max-time", "90",
                    "--retry", "3", url, "-o", str(pending)], check=True)
    if size is not None and pending.stat().st_size != size:
        raise ValueError(f"Unexpected size for {dest}")
    pending.replace(dest)

revision = MANIFEST["revision"]
repository = "microsoft/Microsoft-Rocketbox"
fetch(f"https://api.github.com/repos/{repository}/git/trees/{revision}?recursive=1", scratch / "tree.json")
files = {entry["path"]: entry for entry in json.loads((scratch / "tree.json").read_text())["tree"]
         if entry["type"] == "blob"}
selected = sys.argv[2:]
wanted = ["LICENSE.md"]
avatars = {source for name, source in MANIFEST["people"].items() if not selected or name in selected}
if not selected or "motions" in selected:
    avatars.add(MANIFEST["motionRig"])
for avatar in sorted(avatars):
    base = f"Assets/Avatars/{avatar}"
    name = avatar.split("/")[-1]
    wanted.extend([f"{base}/Export/{name}.fbx", f"{base}/{name}.png"])
    wanted.extend(path for path in files if path.startswith(f"{base}/Textures/") and
                  re.search(r"_(?:(?:head|body|glasses)_(?:color|normal|specular)|opacity_color)\.(?:tga|png|jpg)$", path, re.I))
if not selected or "motions" in selected:
    for motion in MANIFEST["motions"].values():
        kind, name = motion["source"].split("/")
        wanted.append(f"Assets/Animations/all_animations_max_motextr_{kind}/{name}.max.fbx")

def download(path):
    fetch(f"https://raw.githubusercontent.com/{repository}/{revision}/{quote(path)}", scratch / path, files[path]["size"])
    data = (scratch / path).read_bytes()
    header = f"blob {len(data)}\0".encode()
    if hashlib.sha1(header + data).hexdigest() != files[path]["sha"]:
        raise ValueError(f"Rocketbox source digest mismatch for {path}")
    if path.endswith(".fbx"):
        print(path, flush=True)

with concurrent.futures.ThreadPoolExecutor(max_workers=12) as pool:
    list(pool.map(download, wanted))
