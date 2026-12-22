# Fetches the city kit from Sketchfab into public/yard/kit and writes credits.json beside it. Usage: python3 -I tools/yard/kit.py <token file>
import json, os, sys, time, urllib.request as u
OUT='public/yard/kit'; TOKEN=open(sys.argv[1]).read().strip()
KIT={'brownstones':'b15e6344acd844eabc823e1cc8332574','chicago':'950b3d8a998c41ecb06e6ba85da3e1f6','concrete4k':'6d070fcc86b0430dadf53da67545c6f3','graffiti':'4387dbb08a37418e8c07c992a5a9500a','oldbrick':'081eccb97be8429c83b2e9fb407727e7','oldcorner':'1f304c6e56324c19955a18aa79b15b9f',
 'downtown':'7378e7fb9c914c39880d9913a6f4e1d6','panelhouse':'94996e8cf4a8452d91ec1e206b5b4137','office':'4d2c3f3450ef4e849056b88b49873ce2','storefront':'a6a237f6b4ef4b6b95b0403d4ffc6978',
 'chainlink':'bd85a8005ff0403cab2f1e9845016b8f','urbanfence':'1cf3690327bd449881ba6857d8fe7caf','woodfence':'672f1db750594c7dba905805b203fc75',
 'streetpack':'f3eb47d02e2e4ab290e66752fa354b48','dumpsters':'b9ec48bea3544743a72590a979c68a63','aircon':'3b930497c77f47269847e75b9ee85b20','busstop':'fe4d132434c24e1c8447a6d1190e8c6d','streetlight':'d75f8d8a26054e3584f55eb07644801a','bagpile':'30ceaf9c8dda4a67aafc544345a5400e',
 'trees':'fe67c886eebf4bcb988d7c45e69995ad','linden':'c0c3aa73cc9945d2a36c01a0d8d6d4bb',
 'traffic':'20f9af9b8a404d5cb022ac6fe87f21f5','service':'8ff2a13f30914932a70c7950cfa58465'}
def get(url,auth=False): return u.urlopen(u.Request(url,headers={'User-Agent':'Mozilla/5.0',**({'Authorization':'Token '+TOKEN} if auth else {})}),timeout=300).read()
os.makedirs(OUT,exist_ok=True); credits={}
for n,i in KIT.items():
    try:
        m=json.loads(get('https://api.sketchfab.com/v3/models/'+i)); credits[n]={'title':m['name'],'author':m['user']['displayName'],'url':m['viewerUrl'],'license':m['license']['label']}
        p=f'{OUT}/{n}.glb'
        if not os.path.exists(p):
            d=json.loads(get(f'https://api.sketchfab.com/v3/models/{i}/download',True)); b=get(d['glb']['url']); assert b[:4]==b'glTF'; open(p+'.part','wb').write(b); os.replace(p+'.part',p); print(n,len(b)//1000000,'MB',credits[n]['license'],'by',credits[n]['author'])
    except Exception as e: print(n,"failed",e); time.sleep(20)
json.dump(credits,open(f'{OUT}/credits.json','w'),indent=1)
