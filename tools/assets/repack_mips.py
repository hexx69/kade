"""Replace affected mip chains for existing approved art without altering geometry."""
import copy
import hashlib
import json
from pathlib import Path
import sys

from convert import CONTRACT
from pack import Pack, VERT, WORD, decode_bc7, read


def uv_regions(index, blob, sid, size):
    masked={m['id'] for m in index['materials'] if m['surface']==sid and m['kind'] in ('hair','masked')}
    if not masked:
        return ()
    mins=[1,1]
    maxs=[0,0]
    for mesh in index['meshes']:
        level=mesh['lods'][0]
        for part in level['parts']:
            if part['material'] not in masked:
                continue
            io=level['indexOffset']+4*part['firstIndex']
            for (j,) in WORD.iter_unpack(blob[io:io+part['indexCount']*4]):
                row=VERT.unpack_from(blob,level['vertexOffset']+j*VERT.size)
                for k,v in enumerate(row[11:13]):
                    mins[k]=min(v,mins[k])
                    maxs[k]=max(v,maxs[k])
    x,y=[max(0,min(size,int(v*size))) for v in mins]
    right,bottom=[max(0,min(size,round(v*size+.49))) for v in maxs]
    return ((x,y,right-x,bottom-y),) if right>x and bottom>y else ()


def assemble(data, preserve_base=False):
    index,blob=read(data,CONTRACT)
    rebuilt=Pack()
    for mesh in index['meshes']:
        levels=[]
        for level in mesh['lods']:
            at=level['vertexOffset']
            vertices=blob[at:at+level['vertexCount']*VERT.size]
            skin=None
            if 'skinOffset' in level:
                start=level['skinOffset']
                skin=blob[start:start+level['vertexCount']*CONTRACT['SKIN_BYTES']]
            parts=level['parts']
            start=level['indexOffset']
            count=sum(p['indexCount'] for p in parts)
            indices=blob[start:start+count*4]
            levels.append((level['screen'],vertices,skin,indices,parts))
        rebuilt.mesh({k:v for k,v in mesh.items() if k!='lods'},levels)
    for s in index['surfaces']:
        size=s['size']
        images=[decode_bc7(blob[s[k][0]['offset']:s[k][0]['offset']+s[k][0]['bytes']],size) for k in ('a','b')]
        bases={k:bytes(blob[s[k][0]['offset']:s[k][0]['offset']+s[k][0]['bytes']]) for k in ('a','b')} if preserve_base else None
        rebuilt.surface(s['id'],s['name'],s['metres'],*images,cutouts=uv_regions(index,blob,s['id'],size),existing_base=bases)
    rebuilt.index['materials']=copy.deepcopy(index['materials'])
    output=rebuilt.bytes()
    read(output,CONTRACT)
    return output


def build(out,only=()):
    manifest_path=out/'index.json'
    manifest=json.loads(manifest_path.read_text())
    stale=[]
    for entry in manifest['packs']:
        old=out/Path(entry['url']).name
        if only:
            if not any(old.name.startswith(prefix) for prefix in only):
                continue
        elif old.name.startswith(('rocketbox-kit-','people-accessories-')):
            continue
        payload=assemble(old.read_bytes(),preserve_base=bool(only))
        prefix=old.name.rsplit('-',1)[0]
        filename=f'{prefix}-{hashlib.sha256(payload).hexdigest()[:16]}.kpk'
        (out/filename).write_bytes(payload)
        entry.update(url='/packs/'+filename,bytes=len(payload))
        if filename!=old.name:
            stale.append(old)
        print(f'{old.name} -> {filename}',flush=True)
    temp=out/'index.next'
    temp.write_text(json.dumps(manifest,indent=2)+'\n')
    temp.replace(manifest_path)
    for old in stale:
        old.unlink()


if __name__=='__main__':
    args=sys.argv[sys.argv.index('--')+1:]
    build(Path(args[0] if args else 'out'),args[1:])
