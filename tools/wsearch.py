import json, sys, urllib.request, urllib.parse, concurrent.futures as cf
tok = open('/root/.sketchfab_token').read().strip()
def get(url):
    req = urllib.request.Request(url, headers={'Authorization': 'Token ' + tok})
    return json.load(urllib.request.urlopen(req, timeout=60))
def search(q):
    params = {'type': 'models', 'q': q, 'downloadable': 'true', 'count': 24, 'sort_by': '-likeCount', 'license': ''}
    del params['license']
    r = get('https://api.sketchfab.com/v3/search?' + urllib.parse.urlencode(params))
    out = []
    for m in r['results']:
        lic = m.get('license'); lic = lic.get('slug') if isinstance(lic, dict) else lic
        g = (m.get('archives') or {}).get('glb') or {}
        thumb = max((m.get('thumbnails') or {}).get('images', []), key=lambda i: i.get('width', 0) if i.get('width', 0) <= 1100 else 0, default={}).get('url')
        out.append(dict(uid=m['uid'], name=m['name'], user=m['user']['username'], likes=m['likeCount'], views=m.get('viewCount'), faces=m.get('faceCount'), lic=lic,
                        glb=g.get('size'), texN=g.get('textureCount'), texMax=g.get('textureMaxResolution'), tags=[t['name'] for t in m.get('tags', [])][:12], thumb=thumb))
    return q, out
qs = sys.argv[1:]
res = {}
with cf.ThreadPoolExecutor(6) as ex:
    for q, out in ex.map(search, qs): res[q] = out
json.dump(res, open('/home/claude/wsearch/res.json', 'w'), indent=1)
for q in qs:
    print('==', q)
    for m in res[q][:14]:
        print(f"{m['uid']} | {m['name'][:42]:42} | {m['user'][:14]:14} | ♥{m['likes']:5} | f{m['faces']} | {m['lic']} | tex {m['texN']}x{m['texMax']} | {((m['glb'] or 0)/1e6):.1f}MB")
