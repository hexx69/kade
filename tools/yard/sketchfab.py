# Fetches licensed cars from Sketchfab into public/yard/cars. The token is read from a file given as the first argument and never stored here.
import json, os, sys, urllib.request as u
OUT='public/yard/cars'; TOKEN=open(sys.argv[1]).read().strip()
CARS={ # name: model id. Every one is CC BY 4.0 except hover and mercflyer (CC BY-SA 4.0). Only cars their makers modelled or scanned themselves; nothing lifted from another game; credits.json is written from the site itself.
 'roadjack':'2b734bf738dc405998c2074953965cc6','sedan71':'78f76d386a4341b0b71745bdc50fd5ab','coupe75':'8568d9d14a994b9cae59499f0dbed21e','police':'9166b13b6ae341f4bfc093edb71d74f4',
 'farmtruck':'1cd8895e61bd40409e70330e9807cd12','hover':'3205b1075bb44ffc826bce0c2a04d74c','motorcycle':'689d42690adf436fa781aee367d533e3',
 'polestar':'4a368c71047c4eb0829525d933752828','vette':'2b509d1bce104224b147c81757f6f43a','supra':'eb9bb1eb41db431cb078088ae1ce45f8','kenmeri':'1a950b81ee274a0eb8014bd84ba047f5','lincoln':'09587fee473d4b07ac7f10d2a65b47c4',
 'fiat126':'edc1b9d866484e048b4c54d917cca900','zuk':'bb4OJb5V4L0hgYjM3vtGvPB7ZMt','punto':'48db6facb4b64e99b60f36b8c01185e1','spitfire':'9c5c1a73f65046459051f9d0bf1132a0','motorhome':'6hiH0iyDqXqtdD9wbqSbyLLhKmz',
 'bulldog':'3342cc8231434f878aaa7fd49bd37987','mercflyer':'oFfjKlslHqXgtKdKqEtpffmSv6h','bike':'48919202c90e4a4096714eaadf6769a3','wreck':'efc4dfe2c7284a64bc9281eb4f61d402'}
def get(url,auth=False): return u.urlopen(u.Request(url,headers={'User-Agent':'Mozilla/5.0',**({'Authorization':'Token '+TOKEN} if auth else {})}),timeout=300).read()
os.makedirs(OUT,exist_ok=True); credits={}
for n,i in CARS.items():
    m=json.loads(get('https://api.sketchfab.com/v3/models/'+i)); credits[n]={'title':m['name'],'author':m['user']['displayName'],'url':m['viewerUrl'],'license':m['license']['label'],'license_url':m['license'].get('url')}
    p=f'{OUT}/{n}.glb'
    if os.path.exists(p): continue
    try: d=json.loads(get(f'https://api.sketchfab.com/v3/models/{i}/download',True)); b=get(d['glb']['url'])
    except Exception as e: print(n,'failed',e); continue
    assert b[:4]==b'glTF',n; open(p+'.part','wb').write(b); os.replace(p+'.part',p); print(n,len(b)//1000000,'MB',credits[n]['license'],credits[n]['author'])
json.dump(credits,open(f'{OUT}/credits.json','w'),indent=1)
