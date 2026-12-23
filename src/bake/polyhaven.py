import json,urllib.request,sys,os
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'Mozilla/5.0 (asset-fetch)'}
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=90).read()
out='/tmp/feibai/ph'
jobs=[]
tex={'snow_02':'2k','snow_03':'2k','snow_field_aerial':'2k','rock_face_03':'2k','rock_face':'2k','pine_bark':'1k'}
def plan_tex(a):
    k,res=a; f=json.loads(get('https://api.polyhaven.com/files/'+k)); r=[]
    for m in f:
        if m.lower() in('diffuse','nor_gl','displacement','rough','ao') and res in f[m] and 'jpg' in f[m][res]:
            r.append((f[m][res]['jpg']['url'],f'{out}/{k}/{m}.jpg'))
    return r
def plan_model(a):
    k,res=a; g=json.loads(get('https://api.polyhaven.com/files/'+k))['gltf'][res]['gltf']
    r=[(g['url'],f'{out}/{k}/{k}.gltf')]
    for p,v in g['include'].items(): r.append((v['url'],f'{out}/{k}/{p}'))
    return r
with ThreadPoolExecutor(8) as ex:
    for r in ex.map(plan_tex,tex.items()): jobs+=r
    for r in ex.map(plan_model,{'boulder_01':'2k','namaqualand_boulder_02':'2k','rock_face_01':'2k'}.items()): jobs+=r
    def dl(j):
        os.makedirs(os.path.dirname(j[1]),exist_ok=True); b=get(j[0]); open(j[1],'wb').write(b); return j[1].replace(out,''),len(b)
    for r in ex.map(dl,jobs): print(*r)
