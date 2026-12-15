"""Pack processed characters for the web build.
  * <id>.json      glTF with the geometry buffer embedded (base64) — images referenced by bare file name
  * tex/4k/<file>  original-resolution WebP (≤ 4096)
  * tex/2k/<file>  ≤ 2048     tex/1k/<file>  ≤ 1024
The game picks the texture folder from the "Doku kalitesi" setting (GLTFLoader resource path).
FP arms (Blender export) get their materials replaced by the body's material of the same name,
so both share the very same image files.
usage: python3 -I pack_chars.py <out_dir>
"""
import json, base64, os, sys, shutil, copy
from PIL import Image

OUT = sys.argv[1]
SRC = '/home/claude/chars/proc'
CHARS = [('swat_ct', 'op3'), ('swat_t', 'swat4k')]
SRC_EXTRAS = {
  'op3': {'author': 'Mateusz Woliński (https://sketchfab.com/jeandiz)', 'license': 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)', 'source': 'https://sketchfab.com/3d-models/swat-operator-9e82fabf26194896b5ad4a364d864eab', 'title': 'S.W.A.T. Operator'},
  'swat4k': {'author': 'Mateusz Woliński (https://sketchfab.com/jeandiz)', 'license': 'CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)', 'source': 'https://sketchfab.com/3d-models/swat-operator-4k-followers-special-remaster-f6923917c8014578b1c1cb2b4c249268', 'title': 'S.W.A.T. Operator- 4k Followers Special Remaster'},
}
TIERS = {'4k': 4096, '2k': 2048, '1k': 1024}
for t in TIERS: os.makedirs(f'{OUT}/tex/{t}', exist_ok=True)
for t in TIERS:
    for f in os.listdir(f'{OUT}/tex/{t}'): os.remove(f'{OUT}/tex/{t}/{f}')

def embed_buffers(js, d):
    for b in js.get('buffers', []):
        if b.get('uri') and not b['uri'].startswith('data:'):
            raw = open(os.path.join(d, b['uri']), 'rb').read()
            b['uri'] = 'data:application/octet-stream;base64,' + base64.b64encode(raw).decode()

vram = {t: 0 for t in TIERS}
for cid, src in CHARS:
    d = f'{SRC}/{src}'; js = json.load(open(f'{d}/body.gltf'))
    for i, im in enumerate(js.get('images', [])):
        name = f'{cid}_{i}.webp'; p = os.path.join(d, im['uri'])
        img = Image.open(p); w, h = img.size
        for t, cap in TIERS.items():
            dst = f'{OUT}/tex/{t}/{name}'
            if max(w, h) <= cap: shutil.copy(p, dst); tw, th = w, h
            else:
                s = cap / max(w, h); tw, th = max(1, round(w * s)), max(1, round(h * s))
                img.convert('RGBA' if img.mode in ('RGBA', 'LA', 'P') else 'RGB').resize((tw, th), Image.LANCZOS).save(dst, 'WEBP', quality=90, method=4)
            vram[t] += tw * th * 4 * 1.33
        im['uri'] = name; im.pop('mimeType', None)
    embed_buffers(js, d)
    js.setdefault('asset', {})['extras'] = SRC_EXTRAS[src]
    json.dump(js, open(f'{OUT}/{cid}.json', 'w'), separators=(',', ':'))
    body = js
    # ---- arms
    ad = f'{d}/arms'; aj = json.load(open(f'{ad}/arms.gltf'))
    bymat = {m.get('name'): m for m in body['materials']}
    aj['images'] = copy.deepcopy(body.get('images', [])); aj['samplers'] = copy.deepcopy(body.get('samplers', [])); aj['textures'] = copy.deepcopy(body.get('textures', []))
    for k, m in enumerate(aj['materials']):
        if m.get('name') in bymat: aj['materials'][k] = copy.deepcopy(bymat[m['name']])
        else: print('  ! arms material without body match', m.get('name'))
    used = set(aj.get('extensionsUsed', [])) | set(body.get('extensionsUsed', [])); aj['extensionsUsed'] = sorted(used)
    if 'extensionsRequired' in body: aj['extensionsRequired'] = sorted(set(aj.get('extensionsRequired', [])) | set(body['extensionsRequired']))
    embed_buffers(aj, ad)
    aj.setdefault('asset', {})['extras'] = SRC_EXTRAS[src]
    for f in os.listdir(ad):
        if f.endswith('.webp'): pass  # Blender's own copies are not used
    aname = 'arms_ct' if cid == 'swat_ct' else 'arms_t'
    json.dump(aj, open(f'{OUT}/{aname}.json', 'w'), separators=(',', ':'))
    print(cid, 'images', len(js.get('images', [])), 'json KB', os.path.getsize(f'{OUT}/{cid}.json') // 1024, '| arms KB', os.path.getsize(f'{OUT}/{aname}.json') // 1024)
for t in TIERS:
    tot = sum(os.path.getsize(f'{OUT}/tex/{t}/{f}') for f in os.listdir(f'{OUT}/tex/{t}'))
    print(f'tier {t}: download {tot/1e6:.1f} MB, VRAM ~{vram[t]/1e6:.0f} MB')
