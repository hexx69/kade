"""Add the independently checked sedan and street kits to the live budget."""
from pathlib import Path
import sys

from compact_atlases import APPROVAL_PAIRS, build
from convert import CONTRACT
from pack import publish
from round2 import load


if __name__=='__main__':
    args=[Path(s) for s in sys.argv[sys.argv.index('--')+1:]]
    directory,*extras=args
    build(directory,APPROVAL_PAIRS,'round2-hardware-atlases')
    for extra in extras:
        paths=[path for path,_,_ in load(extra)]
        for path in paths:
            stage=path.stem.rsplit('-',1)[0]
            publish([path.read_bytes()],directory,stage,CONTRACT)
