# <dir>/<id>.png -> <dir>/<id>.webp (lossy colour, lossless alpha), PNGs removed
import glob, os, sys
from PIL import Image
d = sys.argv[1]
for f in glob.glob(os.path.join(d, '*.png')):
    Image.open(f).save(f[:-4] + '.webp', 'WEBP', quality=88, method=6); os.remove(f)
print(len(glob.glob(os.path.join(d, '*.webp'))), 'webp')
