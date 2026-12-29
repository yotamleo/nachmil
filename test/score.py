"""Scores bench/ from real pixels: bright time, text contrast against the drawn background, CPU."""
import base64, glob, io, json, os
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.environ.get("OUT", "bench")
VARS = ["none", "ours", "darkreader"]


def lum(c):
    c = np.asarray(c[:3], float) / 255
    c = np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
    return c @ [.2126, .7152, .0722]


def readable(im, texts):
    good, bad = 0, []
    for t in texts:
        x0, y0, x1, y1 = [int(v) for v in t["rect"]]
        px = im[max(y0 - 1, 0):y1 + 1, max(x0 - 2, 0):x1 + 2].reshape(-1, 3)
        key = Counter(map(tuple, px // 12)).most_common(1)[0][0]
        bg = px[(px // 12 == key).all(1)].mean(0)
        a, b = lum(t["fg"]), lum(bg)
        c = (max(a, b) + .05) / (min(a, b) + .05)
        need = 3 if t["size"] >= 24 or (t["bold"] and t["size"] >= 18.66) else 4.5
        if c >= need: good += 1
        else: bad.append((round(float(c), 1), t["text"]))
    return good, bad


def score(path):
    r = json.load(open(path))
    if r.get("error"):
        return r["site"], r["variant"], {"error": r["error"]}
    im = np.asarray(Image.open(path[:-5] + ".png").convert("RGB"))
    good, bad = readable(im, r["text"])
    sg = float("nan")
    fast = float("nan")
    if r.get("scrollText"):
        sg = readable(np.asarray(Image.open(path[:-5] + "-scroll.png").convert("RGB")), r["scrollText"])[0] / len(r["scrollText"])
    if os.path.exists(path[:-5] + "-scrollfast.png"):
        fast = float((np.asarray(Image.open(path[:-5] + "-scrollfast.png").convert("L")) > 200).mean())
    fr = [(t, np.asarray(Image.open(io.BytesIO(base64.b64decode(d))).convert("L")).mean()) for t, d in r["frames"]]
    bright = 0
    for i, (t, m) in enumerate(fr):
        end = fr[i + 1][0] if i + 1 < len(fr) else r["end"]
        if m > 110: bright += max(0, end - max(t, r["responseStart"]))
    grey = im.mean(2)
    return r["site"], r["variant"], {"text": len(r["text"]), "ok": good / len(r["text"]) if r["text"] else float('nan'), "bad": sorted(bad)[:4], "scroll_ok": sg, "scroll_bright": fast, "hover": (sum(r.get("hover", [])), len(r.get("hover", []))), "bright": bright,
        "final_bright": float((grey > 200).mean()), "task": r["task"], "ours_ms": json.loads(r["oursStats"])["ms"] if r.get("oursStats") else None}


if __name__ == "__main__":
    with ProcessPoolExecutor(6) as ex:
        rows = list(ex.map(score, sorted(glob.glob(f"{HERE}/{OUT}/*.json"))))
    D = {}
    for s, v, x in rows: D.setdefault(s, {})[v] = x
    print(f"{'site':22s} | readable none/ours/DR | bright ms none/ours/DR | bright area ours/DR | cpu s none/ours/DR | our ms")
    full = []
    for s, d in D.items():
        if len(d) < 3 or any("error" in x for x in d.values()):
            print(s, {v: x.get("error") for v, x in d.items()}); continue
        full.append(d)
        g = lambda k: [d[v][k] for v in VARS]
        print(f"{s:22s} | {' '.join(f'{x:4.0%}' for x in g('ok'))} | {' '.join(f'{x:5.0f}' for x in g('bright'))} | {' '.join(f'{x:4.0%}' for x in g('final_bright')[1:])} | {' '.join(f'{x:5.2f}' for x in g('task'))} | scroll {' '.join(f'{x:4.0%}' for x in g('scroll_ok'))} | hover {' '.join(str(x[0]) for x in g('hover'))} | {d['ours']['bad'][:2]}")
    print(f"\n{len(full)} complete sites")
    for v in VARS:
        a = lambda k: np.array([d[v][k] for d in full])
        extra = np.array([d[v]["task"] - d["none"]["task"] for d in full])
        print(f"{v:10s} readable mean={np.nanmean(a('ok')):.1%} worst={np.nanmin(a('ok')):.0%} ({np.sum(~np.isnan(a('ok')))} sites with text) scrolled={np.nanmean(a('scroll_ok')):.1%} hover changes={sum(d[v]['hover'][0] for d in full)}/{sum(d[v]['hover'][1] for d in full)} bright while scrolling={np.nanmean(a('scroll_bright')):.1%} | bright ms median={np.median(a('bright')):.0f} sites with >50ms={(a('bright') > 50).sum()} | bright area mean={a('final_bright').mean():.1%} | less cpu than DR on {sum(d[v]['task'] < d['darkreader']['task'] for d in full)} | extra cpu median={np.median(extra):.2f}s mean={extra.mean():.2f}s")
