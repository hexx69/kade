# Orders public/packs/index.json so that the opening gets many different people for few megabytes. Run after every asset publication.
#   python3 -I scripts/order-packs.py [people wanted at start, default 12]
import json, os, struct, sys
r = 'public/packs/'; m = json.load(open(r + 'index.json')); want = int(sys.argv[1]) if len(sys.argv) > 1 else 12
packs = m['packs']; meshes = []
for p in packs:
    b = open(r + p['url'].split('/')[-1], 'rb'); b.read(4); n = struct.unpack('<I', b.read(4))[0]; meshes.append({x['id'] for x in json.loads(b.read(n))['meshes']})
owner = {i: k for k, s in enumerate(meshes) for i in s}
need = {l['look']: {owner[q['mesh']] for q in l['parts']} for l in m['looks']}
heads = {l['look']: tuple(sorted(q['mesh'] for q in l['parts'])) for l in m['looks']}
chosen = set(range(m.get('first', len(packs)))); ready = lambda: [k for k, s in need.items() if s <= chosen]
while len(ready()) < want:
    # cheapest next step: most newly complete people per megabyte
    best = max((k for k, s in need.items() if not s <= chosen), key=lambda k: (sum(1 for s in need.values() if not s <= chosen and s <= chosen | need[k]) / sum(packs[i]['bytes'] for i in need[k] - chosen)))
    chosen |= need[best]
order = sorted(chosen) + [i for i in range(len(packs)) if i not in chosen]
m['packs'] = [packs[i] for i in order]; m['first'] = len(chosen)
json.dump(m, open(r + 'index.json.tmp', 'w'), separators=(',', ':')); os.replace(r + 'index.json.tmp', r + 'index.json')
print(f"first {len(chosen)} packs, {sum(packs[i]['bytes'] for i in chosen) / 1e6:.1f} MB, people ready at start: {sorted(ready())}")
