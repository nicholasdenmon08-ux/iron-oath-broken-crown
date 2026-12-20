# Contact sheet of baked sprites for review (docs only).
#   blender -b --factory-startup --python tools/blender/contact_sheet.py -- OUT.jpg STEP file1.webp file2.webp ...
import bpy, numpy as np, sys, os, glob
a = sys.argv[sys.argv.index('--') + 1:]
out, step, files = a[0], int(a[1]), a[2:]
tiles = []
for f in files:
    im = bpy.data.images.load(f); w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1][::step, ::step]
    tiles.append(px); bpy.data.images.remove(im)
W = int(os.environ.get("SHEET_W", "1800")); x = y = rowh = 0; pos = []
for t in tiles:
    h, w = t.shape[:2]
    if x + w > W: x = 0; y += rowh + 8; rowh = 0
    pos.append((x, y)); x += w + 8; rowh = max(rowh, h)
H = y + rowh
canvas = np.zeros((H, W, 4), np.float32); canvas[..., :3] = (0.42, 0.5, 0.34); canvas[..., 3] = 1
for t, (x, y) in zip(tiles, pos):
    h, w = t.shape[:2]; al = t[..., 3:4]
    canvas[y:y + h, x:x + w, :3] = t[..., :3] * al + canvas[y:y + h, x:x + w, :3] * (1 - al)
img = bpy.data.images.new('sheet', W, H, alpha=False)
img.pixels = canvas[::-1].ravel(); img.filepath_raw = out; img.file_format = 'JPEG' if out.endswith('.jpg') else 'PNG'; img.save()
