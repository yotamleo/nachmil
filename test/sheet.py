"""Contact sheets: rows = sites, columns = original, ours, Dark Reader."""
import glob, os, sys
from PIL import Image, ImageDraw
H = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("OUT", "bench")
names = sorted({os.path.basename(p).rsplit("-", 1)[0] for p in glob.glob(f"{H}/{OUT}/*-ours.png")})
W, HH, per = 420, 295, 8
for k in range(0, len(names), per):
    part = names[k:k + per]
    im = Image.new("RGB", (W * 3, HH * len(part)))
    for i, n in enumerate(part):
        for j, v in enumerate(("none", "ours", "darkreader")):
            p = f"{H}/{OUT}/{n}-{v}.png"
            if os.path.exists(p): im.paste(Image.open(p).convert("RGB").resize((W - 4, HH - 4)), (j * W, i * HH))
        ImageDraw.Draw(im).text((4, i * HH + 4), n, fill=(255, 0, 0))
    im.save(f"{H}/{OUT}/_sheet{k // per}.jpg", quality=85)
print(len(names))
