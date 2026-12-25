# uv run --with numpy --with pillow --with scipy lab/bake.py
# Turns photo-scanned relief into engraved tone maps: black cracks, bone light. One grey channel, so it is tiny and needs no lighting tricks at run time.
import numpy as np
from PIL import Image
from scipy import ndimage as nd
def bake(name, relief, crack, out, size=1024, stretch=1.0):
    h = np.asarray(Image.open(f'raw/tex/{name}/disp.jpg').convert('L').resize((size, size), Image.LANCZOS), np.float32) / 255
    d = np.asarray(Image.open(f'raw/tex/{name}/diff.jpg').convert('L').resize((size, size), Image.LANCZOS), np.float32) / 255
    g = lambda x, s: nd.gaussian_filter(x, s, mode='wrap')
    d = (d - g(d, 40)); d /= d.std(); hp = h - g(h, 24); hp /= hp.std()
    f = g(h, 1.0); gx = np.roll(f, -1, 1) - np.roll(f, 1, 1); gy = (np.roll(f, -1, 0) - np.roll(f, 1, 0)) * stretch; s = max(gx.std(), gy.std())
    lit = (-gx * .6 + gy * .8) / s                                   # sun from the upper left, as in the pictures
    t = .80 + .10 * np.tanh(d * .8) + relief * np.tanh(lit * .7) + .10 * np.tanh(hp)
    t -= crack * np.clip(-hp - 1.15, 0, 1) + crack * .55 * np.clip(-lit - 1.6, 0, 1)
    fine = d - g(d, 2.2); fine /= fine.std(); t -= .16 * np.clip(-fine - 1.2, 0, 1)
    steps = np.interp(t, [0, .22, .30, .46, .54, .72, .80, 1], [0, .06, .30, .36, .62, .72, .95, 1])
    Image.fromarray((np.clip(steps, 0, 1) * 255).astype(np.uint8)).save(f'lab/public/{out}.webp', quality=88)
bake('rock_face_03', .20, .85, 'rock'); bake('plastered_wall_04', .13, .60, 'stone'); bake('concrete_floor_damaged_01', .13, .7, 'floor')
