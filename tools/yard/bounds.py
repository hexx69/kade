import json,glob,os
def mul(a,b): return [sum(a[r+4*k]*b[k+4*c] for k in range(4)) for c in range(4) for r in range(4)]
def mat(n):
    if 'matrix' in n: return n['matrix']
    x,y,z,w=n.get('rotation',[0,0,0,1]); s=n.get('scale',[1,1,1]); t=n.get('translation',[0,0,0])
    return [(1-2*(y*y+z*z))*s[0],2*(x*y+z*w)*s[0],2*(x*z-y*w)*s[0],0,2*(x*y-z*w)*s[1],(1-2*(x*x+z*z))*s[1],2*(y*z+x*w)*s[1],0,2*(x*z+y*w)*s[2],2*(y*z-x*w)*s[2],(1-2*(x*x+y*y))*s[2],0,*t,1]
for f in sorted(glob.glob('public/yard/models/*/*.gltf')):
    g=json.load(open(f)); out=[]
    def walk(i,m,top):
        n=g['nodes'][i]; M=mul(m,mat(n)); b=None
        if 'mesh' in n:
            for p in g['meshes'][n['mesh']]['primitives']:
                a=g['accessors'][p['attributes']['POSITION']]
                for c in range(8):
                    v=[a['max' if c>>k&1 else 'min'][k] for k in range(3)]
                    w=[sum(M[r+4*k]*v[k] for k in range(3))+M[r+12] for r in range(3)]
                    b=b or [w[:],w[:]]
                    for k in range(3): b[0][k]=min(b[0][k],w[k]); b[1][k]=max(b[1][k],w[k])
        for c in n.get('children',[]):
            q=walk(c,M,False)
            if q: b=b or [q[0][:],q[1][:]]; b=[[min(a,c) for a,c in zip(b[0],q[0])],[max(a,c) for a,c in zip(b[1],q[1])]]
        return b
    I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
    for i in g['scenes'][g.get('scene',0)]['nodes']:
        b=walk(i,I,True)
        if b: out.append(g['nodes'][i].get('name','?')+' '+'x'.join('%.2f'%(b[1][k]-b[0][k]) for k in range(3))+'@'+','.join('%.1f'%((b[0][k]+b[1][k])/2) for k in range(3)))
    print(os.path.basename(f)[:-5],'|',' ; '.join(out[:14]),'...' if len(out)>14 else '')
