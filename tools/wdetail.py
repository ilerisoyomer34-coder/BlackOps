import json, sys, urllib.request, concurrent.futures as cf, os, io
from PIL import Image, ImageDraw, ImageFont
tok = open('/root/.sketchfab_token').read().strip()
def get(url, raw=False):
    req = urllib.request.Request(url, headers={'Authorization': 'Token ' + tok})
    r = urllib.request.urlopen(req, timeout=60); return r.read() if raw else json.load(r)
groups = json.load(open(sys.argv[1]))
def det(uid):
    m = get(f'https://api.sketchfab.com/v3/models/{uid}')
    imgs = sorted(m['thumbnails']['images'], key=lambda i: i['width'])
    im = next((i for i in imgs if i['width'] >= 600), imgs[-1])
    try: th = Image.open(io.BytesIO(get(im['url'], True))).convert('RGB')
    except Exception: th = Image.new('RGB', (640, 360))
    g = (m.get('archives') or {}).get('glb') or {}
    return uid, dict(name=m['name'], user=m['user']['username'], lic=(m.get('license') or {}).get('label'), faces=m.get('faceCount'), verts=m.get('vertexCount'),
                     likes=m.get('likeCount'), tex=f"{g.get('textureCount')}x{g.get('textureMaxResolution')}", mb=round((g.get('size') or 0) / 1e6, 1),
                     desc=(m.get('description') or '')[:300].replace('\n', ' '), url=m.get('viewerUrl')), th
allu = [u for v in groups.values() for u in v]
out = {}; thumbs = {}
with cf.ThreadPoolExecutor(8) as ex:
    for uid, d, th in ex.map(det, allu): out[uid] = d; thumbs[uid] = th
json.dump(out, open('/home/claude/wsearch/details.json', 'w'), indent=1)
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 15)
except Exception: font = ImageFont.load_default()
TW, TH = 400, 225
for gname, uids in groups.items():
    sheet = Image.new('RGB', (TW * len(uids), TH + 60), (20, 20, 24)); d = ImageDraw.Draw(sheet)
    for i, u in enumerate(uids):
        t = thumbs[u].copy(); t.thumbnail((TW, TH)); sheet.paste(t, (i * TW + (TW - t.width) // 2, (TH - t.height) // 2))
        o = out[u]; d.text((i * TW + 4, TH + 2), f"{i}: {o['name'][:34]}", fill=(255, 255, 255), font=font)
        d.text((i * TW + 4, TH + 20), f"{o['user'][:14]} ♥{o['likes']} f{o['faces']}", fill=(200, 200, 200), font=font)
        d.text((i * TW + 4, TH + 38), f"{(o['lic'] or '?')[:22]} {o['tex']} {o['mb']}MB", fill=(255, 210, 120), font=font)
    sheet.save(f'/home/claude/wsearch/sheet_{gname}.jpg', quality=85)
for gname, uids in groups.items():
    print('==', gname)
    for i, u in enumerate(uids): o = out[u]; print(f" {i} {u} {o['name'][:40]:40} | {o['lic']} | f{o['faces']} | {o['tex']} {o['mb']}MB")
