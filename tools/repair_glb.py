import struct, json, sys, os, io
from PIL import Image, ImageFile
ImageFile.LOAD_TRUNCATED_IMAGES = True

def repair(src, dst):
    b = open(src, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    js = json.loads(b[20:20+jl])
    binstart = 20 + jl + 8
    data = b[binstart:]
    views = js['bufferViews']
    img_by_view = {im['bufferView']: k for k, im in enumerate(js.get('images', []))}
    out = bytearray(); report = []
    for k, bv in enumerate(views):
        s = bv.get('byteOffset', 0); e = s + bv['byteLength']
        chunk = data[s:e]
        if len(chunk) < bv['byteLength']:
            if k not in img_by_view:
                raise SystemExit(f'geometry view {k} truncated in {src}')
            im = Image.open(io.BytesIO(chunk)); im.load()
            # rows not decoded come back black/zero: fill them from last good row
            im = im.convert('RGBA' if im.mode in ('RGBA','LA','P') else 'RGB')
            w, h = im.size
            px = im.load()
            # find last non-empty row from bottom
            last = h - 1
            def row_empty(y):
                return all(px[x, y][:3] == (0, 0, 0) for x in range(0, w, max(1, w // 64)))
            while last > 0 and row_empty(last): last -= 1
            if last < h - 1:
                strip = im.crop((0, last, w, last + 1)).resize((w, h - 1 - last))
                im.paste(strip, (0, last + 1))
            buf = io.BytesIO(); im.save(buf, 'PNG'); chunk = buf.getvalue()
            js['images'][img_by_view[k]]['mimeType'] = 'image/png'
            report.append(f'view{k}: recovered {last+1}/{h} rows')
        while len(out) % 4: out.append(0)
        bv['byteOffset'] = len(out); bv['byteLength'] = len(chunk)
        out += chunk
    while len(out) % 4: out.append(0)
    js['buffers'] = [{'byteLength': len(out)}]
    jb = json.dumps(js, separators=(',', ':')).encode()
    while len(jb) % 4: jb += b' '
    total = 12 + 8 + len(jb) + 8 + len(out)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A)); f.write(jb)
        f.write(struct.pack('<II', len(out), 0x004E4942)); f.write(out)
    print(os.path.basename(src), '->', dst, report or 'intact')

repair(sys.argv[1], sys.argv[2])
