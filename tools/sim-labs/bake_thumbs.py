"""Small pictures for the texture tiles (Dec 11 2026): one per colour texture in each lab.

    python tools/sim-labs/bake_thumbs.py      (needs Pillow; rerun after adding a texture)

Ground, rock, cover and bark: the middle of the photo, so the grain shows. Leaves: the whole card, with its
see-through background. Output: src/renderer/public/sim-labs/<lab>/thumb/, named like the texture without _c.
"""
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../src/renderer/public/sim-labs')
SIZE = 144
total = 0
for lab in ('trees', 'rocks', 'ground'):
    src, out = os.path.join(ROOT, lab, 'tex'), os.path.join(ROOT, lab, 'thumb')
    os.makedirs(out, exist_ok=True)
    for name in sorted(os.listdir(src)):
        stem, _ = os.path.splitext(name)
        img = Image.open(os.path.join(src, name)) if stem.startswith('leaf_') or stem.endswith('_c') else None
        if img is None:
            continue
        if stem.startswith('leaf_'):
            img = img.convert('RGBA')
            img.thumbnail((SIZE, SIZE), Image.LANCZOS)
            img.save(os.path.join(out, stem + '.webp'), quality=80)
        else:
            img = img.convert('RGB')
            s = min(img.size) // 2
            x, y = (img.width - s) // 2, (img.height - s) // 2
            img.crop((x, y, x + s, y + s)).resize((SIZE, SIZE), Image.LANCZOS).save(os.path.join(out, stem[:-2] + '.jpg'), quality=80)
        total += 1
print(total, 'thumbnails')
