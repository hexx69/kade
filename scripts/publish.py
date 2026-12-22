# Builds world.html and publishes it to a folder with exactly the files it asks for. Usage: python3 -I scripts/publish.py <folder> (dev server must run on 5190)
import json,os,shutil,subprocess,sys,html
out=os.path.expanduser(sys.argv[1]); tmp=out+'.new'; shutil.rmtree(tmp,ignore_errors=True)
r=subprocess.run(['scripts/gpu.sh','lead','node','scripts/shot.mjs','http://localhost:5190/world.html?res=0.6','/tmp/publish.png','--wait','45000','--size','900x500','--eval','JSON.stringify([globalThis.yardReady===true,...performance.getEntriesByType("resource").map(e=>new URL(e.name).pathname).filter(p=>p.startsWith("/yard/")||p.startsWith("/audio/"))])'],capture_output=True,text=True)
line=[l for l in r.stdout.splitlines() if l.startswith('eval:')][0][5:].strip(); got=json.loads(json.loads(line)); assert got[0] is True,'the game did not start'; files=sorted(set(got[1:])|{'/audio/voice-index.json','/audio/voice-webm.bin','/audio/voice-aac.bin'})
subprocess.run(['pnpm','exec','vite','build','--config','vite.yard.config.ts','--outDir',tmp,'--emptyOutDir'],check=True,env={**os.environ,'PAGE':'world.html'},stdout=subprocess.DEVNULL); os.rename(tmp+'/world.html',tmp+'/index.html')
size=0
for f in files:
    d=tmp+f; os.makedirs(os.path.dirname(d),exist_ok=True); subprocess.run(['cp','-c','public'+f,d],check=True); size+=os.path.getsize(d)
cars=json.load(open('public/yard/cars/credits.json')); kit=json.load(open('public/yard/kit/credits.json')); used={os.path.splitext(os.path.basename(f))[0] for f in files if '/kit/' in f or '/garage/' in f}
used|={'traffic','service'}; rows=''.join(f'<li><a href="{c["url"]}">{html.escape(c["title"])}</a> by {html.escape(c["author"])}, {c["license"]} 4.0, changed: converted, simplified, badges removed where possible</li>' for k,c in {**cars,**kit}.items() if k in used)
open(tmp+'/credits.html','w').write('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Credits</title><style>body{font:300 15px/1.7 "Helvetica Neue",system-ui;background:#0c0d0e;color:#ddd;max-width:760px;margin:60px auto;padding:0 20px}a{color:#e0a468}</style><h1>Credits</h1><h2>Cars, buildings, street objects, trees</h2><ul>'+rows+'</ul><h2>People and motions</h2><p>Microsoft Rocketbox, copyright (c) 2020 Microsoft, MIT licence.</p><h2>Surfaces, garage objects</h2><p><a href="https://polyhaven.com">Poly Haven</a>, CC0.</p><h2>Sky and haze</h2><p>Atmosphere by Prasenjit Nayak (<a href="https://github.com/StarKnightt/world-taste">world-taste</a>), MIT licence.</p><h2>Software</h2><p>three.js, Rapier, meshoptimizer.</p>')
old=out+'.old'; shutil.rmtree(old,ignore_errors=True)
if os.path.exists(out): os.rename(out,old)
os.rename(tmp,out); shutil.rmtree(old,ignore_errors=True); print(len(files),'files',round(size/1e6),'MB ->',out)
