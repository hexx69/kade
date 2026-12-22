"""Fetch explicitly selected Rocketbox avatars and emit their source register rows."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import sys
from urllib.request import Request,urlopen

ROOT='https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/'
GITHUB='https://github.com/microsoft/Microsoft-Rocketbox/blob/'
tree=json.loads(Path('work/rocketbox/tree.json').read_text())
rev=tree['sha']


def stage(source):
    ends=f'/{source}/Export/{source}.fbx'
    entry=next(item['path'] for item in tree['tree']
               if item['path'].startswith('Assets/Avatars/') and item['path'].endswith(ends))
    stem=entry.removesuffix(f'Export/{source}.fbx')
    entries=[]
    for item in tree['tree']:
        path=item['path']
        if not path.startswith(stem):
            continue
        suffix=path[len(stem):]
        if suffix!=f'Export/{source}.fbx' and not suffix.endswith(('_color.tga','_normal.tga')):
            continue
        local=Path('sources/rocketbox')/source/suffix
        if not local.exists():
            local.parent.mkdir(parents=True,exist_ok=True)
            with urlopen(Request(ROOT+rev+'/'+path,headers={'User-Agent':'KADE offline asset converter'}),timeout=40) as r:
                local.write_bytes(r.read(item['size']+1))
        payload=local.read_bytes()
        git_blob=f'blob {len(payload)}\0'.encode()+payload
        if len(payload)!=item['size'] or hashlib.sha1(git_blob).hexdigest()!=item['sha']:
            raise ValueError(f'source digest did not match: {local}')
        entries.append(f'| {local} | {GITHUB+rev+"/"+path} | Microsoft | MIT | 2026-12-22 |')
    if not entries:
        raise ValueError(f'missing avatar {source}')
    return entries


def main(sources):
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        for entries in pool.map(stage,sources):
            for entry in entries:
                print(entry,flush=True)

if __name__=='__main__':
    main(sys.argv[1:])
