"""Share texture allocations between small props with surplus texel density."""
import struct

from PIL import Image

from convert import CONTRACT
from lod_pass import lod_stream
from mips import decode_bc7
from pack import Pack, VERT, publish, require

PAIRS=(
    ('street/utility-box-01/main','prop/trashbag/main'),
    ('prop/plastic-monobloc-chair-01/main','facade/security-camera-01/main'),
)


APPROVAL_PAIRS=(
    ('character/accessory/hat','character/accessory/watch'),
    ('street/fire-hydrant/main','prop/metal-trash-can/main'),
    ('street/modular-electric-cables/cable-straight-medium','street/modular-electricity-poles/main'),
    ('facade/modular-fire-escape/modular-fire-escape-railing-middle',
     'street/modular-chainlink-fence/modular-chainlink-fence-door-gate'),
    ('facade/exterior-aircon-unit/main','facade/rollershutter-door/main'),
)


def build(directory, pairs=PAIRS, stage='round2-compact-props'):
    from round2 import load
    lookup = {}
    wanted = {name for pair in pairs for name in pair}
    for path,index,blob in load(directory):
        for mesh in index['meshes']:
            if mesh['name'] in wanted and len(index['surfaces'])==1:
                lookup[mesh['name']]=(path,index,blob)
    require(wanted==set(lookup),'small-prop source pack missing')
    output=[]
    remove=[]
    for pair in pairs:
        pack=Pack()
        a=Image.new('RGBA',(1024,1024),(64,59,52,255))
        b=Image.new('RGBA',(1024,1024),(128,128,166,0))
        sid=lookup[pair[0]][1]['surfaces'][0]['id']
        cutouts=[]
        for i,name in enumerate(pair):
            path,index,blob=lookup[name]
            remove.append(path.name)
            surface=index['surfaces'][0]
            masked=any(m['kind']=='masked' for m in index['materials'])
            x=i*512
            for target,key in [(a,'a'),(b,'b')]:
                mip=surface[key][0]
                image=decode_bc7(blob[mip['offset']:mip['offset']+mip['bytes']],surface['size'])
                # Use all 1024 rows, since only two source surfaces are sharing
                # the texture. Pad the atlas divider against mip bleed.
                tile=Image.merge('RGBA',tuple(channel.resize((508,1024),Image.Resampling.LANCZOS)
                                              for channel in image.split()))
                target.paste(tile,(x+2,0))
                target.paste(tile.crop((0,0,1,1024)).resize((2,1024),Image.Resampling.NEAREST),(x,0))
                target.paste(tile.crop((507,0,508,1024)).resize((2,1024),Image.Resampling.NEAREST),(x+510,0))
            if masked:
                cutouts.append((x,0,512,1024))
            pack.index['materials'].extend(dict(m,surface=sid) for m in index['materials'])
            for definition in index['meshes']:
                levels=[]
                for item in definition['lods']:
                    screen,vertex_data,skin,indices,parts=lod_stream(item,blob)
                    vertices=bytearray(vertex_data)
                    for q in range(0,len(vertices),VERT.size):
                        u=struct.unpack_from('<f',vertices,q+20)[0]
                        struct.pack_into('<f',vertices,q+20,(x+2+min(1,max(0,u))*508)/1024)
                    levels.append((screen,vertices,skin,indices,parts))
                pack.mesh({k:v for k,v in definition.items() if k!='lods'},levels)
        pack.surface(sid,' + '.join(pair),1,a,b,cutouts=cutouts)
        output.append(pack)
    publish(output,directory,stage,CONTRACT,replace_files=tuple(remove))
