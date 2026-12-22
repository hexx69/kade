"""Extract only the neutral BVHs from the published 100STYLE ZIP."""
from io import RawIOBase
from pathlib import Path, PurePosixPath
import re
import sys
from subprocess import run
from zipfile import ZipFile

URL = "https://zenodo.org/records/8127870/files/100STYLE.zip?download=1"


class Archive(RawIOBase):
    def __init__(self):
        self.at = 0
        self.size = 1468515354

    def request(self, start, end):
        value = run(["curl", "-fsSL", "--retry", "3", "--max-time", "45",
                     "--range", f"{start}-{end}", "--max-filesize", str(end - start + 1),
                     URL], capture_output=True, check=True).stdout
        if len(value) != end - start + 1:
            raise OSError(f"Expected ZIP range {start}–{end}")
        return value

    def tell(self):
        return self.at

    def seek(self, offset, whence=0):
        self.at = (0, self.at, self.size)[whence] + offset
        return self.at

    def read(self, count=-1):
        end = self.size if count < 0 else min(self.size, self.at + count)
        if end <= self.at:
            return b""
        data = self.request(self.at, end - 1)
        self.at += len(data)
        return data


target = Path(sys.argv[1])
target.mkdir(parents=True, exist_ok=True)
with ZipFile(Archive()) as archive:
    for name in archive.namelist():
        base = PurePosixPath(name).name
        if re.fullmatch(r"Neutral_(FW|FR|BW|SW|ID|TR[123])\.bvh", base):
            file = target / base
            if not file.exists():
                file.write_bytes(archive.read(name))
            print(base, file.stat().st_size, flush=True)
