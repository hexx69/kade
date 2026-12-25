import re,json,sys,os,urllib.request,urllib.parse,http.cookiejar,zipfile,html
OUT=os.path.expanduser('~/kade-build/after-kade/free'); os.makedirs(OUT,exist_ok=True)
def go(author,slug,want):
    jar=http.cookiejar.CookieJar(); o=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar)); o.addheaders=[('User-Agent','Mozilla/5.0')]
    B=f'https://{author}.itch.io/{slug}'
    g=lambda u,d=None: o.open(u,urllib.parse.urlencode(d).encode() if d is not None else None,timeout=120)
    p=g(B).read().decode(); lic=re.search(r'Asset license</td><td>(.*?)</td>',p,re.S); lic=re.sub('<[^>]+>','',lic.group(1)) if lic else '?'
    tok=re.search(r'name="csrf_token" value="([^"]+)"',p) or re.search(r'value="([^"]+)" name="csrf_token"',p); t=html.unescape(tok.group(1))
    r=json.load(g(B+'/download_url',{'csrf_token':t})); d=g(r['url']).read().decode()
    ups=re.findall(r'data-upload_id="(\d+)".*?class="name"[^>]*title="([^"]+)"|title="([^"]+)" class="name".*?data-upload_id="(\d+)"',d,re.S)
    ids=re.findall(r'data-upload_id="(\d+)"',d); names=[html.unescape(a or b) for a,b in re.findall(r'title="([^"]+)" class="name"|class="name" title="([^"]+)"',d)]
    print('==',slug,'| licence:',lic,'|',list(zip(ids,names)))
    key=r['url'].split('/download/')[1].split('?')[0]
    for i,n in zip(ids,names):
        if want and not re.search(want,n): continue
        try:
            f=json.load(g(f'{B}/file/{i}?source=game_download',{'csrf_token':t}))
            if 'url' not in f: print('  reply',f); continue
            q=os.path.join(OUT,slug); os.makedirs(q,exist_ok=True); z=os.path.join(q,re.sub(r'[^\w.\[\]-]+','_',n))
            if not os.path.exists(z):
                with g(f['url']) as s, open(z+'.part','wb') as w:
                    while (b:=s.read(1<<20)): w.write(b)
                os.rename(z+'.part',z)
            print('  saved',os.path.basename(z),os.path.getsize(z)>>20,'MB')
            if z.endswith('.zip'):
                e=os.path.join(q,'files'); Z=zipfile.ZipFile(z); assert sum(x.file_size for x in Z.infolist())<6<<30; Z.extractall(e); print('  files',len(Z.namelist()))
        except Exception as x: print('  FAILED',n,repr(x)[:200])
for a in sys.argv[1:]:
    au,s,w=(a.split(':')+[''])[:3]
    try: go(au,s,w)
    except Exception as x: print('==',s,'FAILED',repr(x)[:300])
