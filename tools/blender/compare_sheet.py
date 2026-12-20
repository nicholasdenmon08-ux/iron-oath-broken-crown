# Side-by-side comparison sheet for the visual-fidelity iterations (docs only).
#   blender -b --factory-startup --python tools/blender/compare_sheet.py -- OUT.jpg --game a.jpg b.jpg c.jpg --ref r1.png r2.png r3.png
# Top row: in-game captures (desktop close, desktop wide, phone). Bottom row: small internal mood-reference
# thumbnails (unapproved Merlin cinematic renders; only these downscaled crops enter the repo, inside the sheet).
import bpy, numpy as np, sys
a = sys.argv[sys.argv.index('--') + 1:]
out = a[0]; game = a[a.index('--game') + 1:a.index('--ref')]; refs = a[a.index('--ref') + 1:]
def load(f):
    im = bpy.data.images.load(f); w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]; bpy.data.images.remove(im); return px
def fit(px, H):
    h, w = px.shape[:2]; W = max(1, round(w * H / h))
    ys = (np.arange(H) * h / H).astype(int); xs = (np.arange(W) * w / W).astype(int)
    return px[ys][:, xs]
def row(files, H):
    tiles = [fit(load(f), H) for f in files]; return tiles
W, GAP = 2400, 10
top = row(game, 620); bot = row(refs, 300)
def place(canvas, tiles, y):
    x = GAP
    for t in tiles:
        h, w = t.shape[:2]; w = min(w, W - x)
        if w <= 0: break
        canvas[y:y + h, x:x + w, :3] = t[:, :w, :3]; x += w + GAP
H = GAP * 3 + 620 + 300 + 6
canvas = np.zeros((H, W, 4), np.float32); canvas[..., :3] = .08; canvas[..., 3] = 1
place(canvas, top, GAP); canvas[GAP * 2 + 620: GAP * 2 + 623, :, :3] = (.55, .45, .25)   # divider: game above, references below
place(canvas, bot, GAP * 2 + 626)
img = bpy.data.images.new('cmp', W, H, alpha=False); img.pixels = canvas[::-1].ravel()
img.filepath_raw = out; img.file_format = 'JPEG'; img.save()
print('SHEET', out, W, H)
