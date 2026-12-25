"""Fetch a free Quaternius pack with ../itch.py, unpacking only what the town packer reads.

    HOME=$PWD/.cache/town/home python3 -I tools/assets/town/fetch.py quaternius:fantasy-props-megakit:Standard

The packs also carry FBX and OBJ copies of every part; leaving those in the zip saves most of the disk.
HOME is redirected so that itch.py writes under .cache; one pack at a time, then delete what is not used.
"""
import importlib.util
import os
import sys
import zipfile

wanted = (".gltf", ".glb", ".bin", ".png", ".jpg", ".txt", ".pdf")
everything = zipfile.ZipFile.extractall


def gltf_only(self, path=None, members=None, pwd=None):
    names = [n for n in self.namelist() if n.lower().endswith(wanted) and ("gltf" in n.lower() or "license" in n.lower())]
    print("  unpacking", len(names), "of", len(self.namelist()))
    everything(self, path, names, pwd)


zipfile.ZipFile.extractall = gltf_only
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("itch", os.path.join(here, "..", "itch.py"))
itch = importlib.util.module_from_spec(spec)
# itch.py reads its pack list from argv when it is loaded.
spec.loader.exec_module(itch)
