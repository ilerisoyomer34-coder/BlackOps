# The first eight weapons (ak47, m4a4, awp, ssg08, mp9, usps, karambit, c4) keep their textures as separate WebP files
# next to vm_<id>.json. This writes the lower texture tiers next to the Sketchfab pack's tier files:
#   assets/models/2k/vm_<id>_<n>.webp  (at most 1024 px)    assets/models/1k/vm_<id>_<n>.webp  (at most 512 px)
# 4k keeps the originals in assets/models/.
import glob, os, sys
from PIL import Image
root = sys.argv[1] if len(sys.argv) > 1 else 'public/assets/models'
for tier, cap in (('2k', 1024), ('1k', 512)):
    os.makedirs(os.path.join(root, tier), exist_ok=True)
    for f in sorted(glob.glob(os.path.join(root, 'vm_*_*.webp'))):
        im = Image.open(f); w, h = im.size; s = min(1.0, cap / max(w, h))
        if s < 1: im = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
        im.save(os.path.join(root, tier, os.path.basename(f)), 'WEBP', quality=90, method=6)
print('ok')
