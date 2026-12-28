#!/usr/bin/env python3
"""キャラクターシートから絵を切り出し、index.html の ART に埋め込み直す。

  python3 assets/build-art.py            # 切り出し＋埋め込み
  python3 assets/build-art.py --crop     # 切り出しのみ

表情の 6 枚は「顔まわりだけ」に詰めて書き出す。アプリ内では 52〜74px と
小さく置くので、胸から上の全身を入れると顔が 20px ほどに潰れてしまうため。
元絵を差し替えるときは character-sheet.webp を置きかえて、下の BOXES を測り直す。
"""
import base64, os, re, sys
from collections import deque
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SHEET = os.path.join(HERE, "character-sheet.webp")
HTML = os.path.join(HERE, "..", "index.html")
MAGIC = (255, 0, 255)

# キャラクターシート（2000x1116）上の位置
# 枠が絵に食い込むと帽子が欠ける。6人とも、つばの左右と帽子の上まで収まるように取る
R1, R2 = (60, 328), (328, 580)
COLS = {"c1": (1332, 1552), "c2": (1558, 1777), "c3": (1778, 1988)}
# 名前, 範囲, 書き出す高さ, 消す矩形, 顔だけに詰めるか
BOXES = [
    ("normal",   (COLS["c1"][0], R1[0], COLS["c1"][1], R1[1]), 260, None, True),
    ("think",    (COLS["c2"][0], R1[0], COLS["c2"][1], R1[1]), 260, None, True),
    ("surprise", (COLS["c3"][0], R1[0], COLS["c3"][1], R1[1]), 260, None, True),
    ("point",    (COLS["c1"][0], R2[0], COLS["c1"][1], R2[1]), 260, None, True),
    ("smile",    (COLS["c2"][0], R2[0], COLS["c2"][1], R2[1]), 260, None, True),
    ("wink",     (COLS["c3"][0], R2[0], COLS["c3"][1], R2[1]), 260, None, True),
    # 猫は右上に「Partner／シャム」の手書きが重なるので、その矩形を消す
    ("cat",      (266, 716, 422, 942), 210, [(366, 738, 422, 818)], False),
    ("front",    (464, 92, 778, 690),  640, None, False),
]
NAMES = [b[0] for b in BOXES]


def trim(im, box, thr=18, pad=3):
    """紙の地色と違う画素の外接矩形まで詰める"""
    c = im.crop(box); px = c.load(); w, h = c.size
    bg = paper_colour(c)
    minx, miny, maxx, maxy = w, h, 0, 0
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if abs(r - bg[0]) > thr or abs(g - bg[1]) > thr or abs(b - bg[2]) > thr:
                minx = min(minx, x); maxx = max(maxx, x)
                miny = min(miny, y); maxy = max(maxy, y)
    if maxx <= minx:
        return box
    return (box[0] + max(0, minx - pad), box[1] + max(0, miny - pad),
            box[0] + min(w, maxx + pad) + 1, box[1] + min(h, maxy + pad) + 1)


def paper_colour(crop):
    """紙の地色。角の4点だけだと手書き文字や罫線に当たるので、外周全体の中央値を取る。"""
    px = crop.load(); w, h = crop.size
    edge = [px[x, y] for x in range(w) for y in (0, h - 1)]
    edge += [px[x, y] for y in range(h) for x in (0, w - 1)]
    return tuple(sorted(c[i] for c in edge)[len(edge) // 2] for i in range(3))


def cutout(crop, thresh=20, tol=55, steps=4):
    """紙の地色を透明にする。

    外周のうち紙の色をした点からだけ塗りはじめ、輪郭に残った白フチを
    数ピクセルだけ削る。以前は絵が枠に触れた点からも塗っていて、帽子の
    色を背景と取り違え、てっぺんやつばに穴があいていた。
    """
    work = crop.copy(); w, h = work.size
    seeds = [(i, 0) for i in range(0, w, 4)] + [(i, h - 1) for i in range(0, w, 4)]
    seeds += [(0, j) for j in range(0, h, 4)] + [(w - 1, j) for j in range(0, h, 4)]
    paper = paper_colour(crop)
    for s in seeds:
        c = work.getpixel(s)
        # 枠に触れている絵の色から塗りはじめると、絵のほうが背景として消える
        if c != MAGIC and sum(abs(c[i] - paper[i]) for i in range(3)) <= 30:
            ImageDraw.floodfill(work, s, MAGIC, thresh=thresh)
    px = work.load()
    a = Image.new("L", (w, h), 255); ap = a.load()
    for y in range(h):
        for x in range(w):
            if px[x, y] == MAGIC:
                ap[x, y] = 0
    debur(crop, a, tol, steps)
    return a


def debur(crop, alpha, tol, steps):
    """透明の縁から steps 歩だけ、紙に近い色を追加で透明にする（白フチ取り）"""
    w, h = crop.size
    px = crop.load(); ap = alpha.load()
    paper = paper_colour(crop)

    def near(x, y):
        p = px[x, y]
        return (abs(p[0] - paper[0]) + abs(p[1] - paper[1])
                + abs(p[2] - paper[2])) <= tol

    seen = bytearray(w * h)
    q = deque()
    for y in range(h):
        for x in range(w):
            if ap[x, y] == 0:
                seen[y * w + x] = 1; q.append((x, y, 0))
    while q:
        x, y, d = q.popleft()
        if d >= steps:
            continue
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                j = ny * w + nx
                if not seen[j] and near(nx, ny):
                    seen[j] = 1; ap[nx, ny] = 0; q.append((nx, ny, d + 1))


def body_mask(rgba, thr=24):
    """いちばん大きい連結成分＝本体。？！♪ などの記号は離れているので落ちる。"""
    a = rgba.getchannel("A"); w, h = a.size
    ap = a.load()
    seen = bytearray(w * h)
    best, best_n = None, 0
    for sy in range(h):
        for sx in range(w):
            if seen[sy * w + sx] or ap[sx, sy] <= thr:
                continue
            mask = bytearray(w * h)
            q = deque([(sx, sy)]); seen[sy * w + sx] = 1; mask[sy * w + sx] = 1
            n = 0; x0, y0, x1, y1 = sx, sy, sx, sy
            while q:
                x, y = q.popleft(); n += 1
                if x < x0: x0 = x
                if x > x1: x1 = x
                if y < y0: y0 = y
                if y > y1: y1 = y
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        j = ny * w + nx
                        if not seen[j] and ap[nx, ny] > thr:
                            seen[j] = 1; mask[j] = 1; q.append((nx, ny))
            if n > best_n:
                best_n, best = n, (mask, (x0, y0, x1, y1))
    return best


def only_body(rgba, found):
    """本体から離れた点（？！♪ や紙の汚れ）を消す。顔だけに詰めると目立つため。"""
    mask, _ = found
    w, h = rgba.size
    keep = bytearray(mask)
    for _ in range(2):                       # ふちの半透明を巻きこむぶんだけ太らせる
        grown = bytearray(keep)
        for y in range(h):
            for x in range(w):
                if keep[y * w + x]:
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < w and 0 <= ny < h:
                            grown[ny * w + nx] = 1
        keep = grown
    a = rgba.getchannel("A"); ap = a.load()
    for y in range(h):
        for x in range(w):
            if not keep[y * w + x]:
                ap[x, y] = 0
    rgba.putalpha(a)


def head_box(rgba, found):
    """帽子と髪がまるごと入る枠。上から6割の左右の端で幅を決める。

    つばは斜めなので、いちばん横に広い1行で測ると、低いほうの端が切れる。
    """
    mask, (x0, y0, x1, y1) = found
    w, h = rgba.size
    xs = [x for y in range(y0, min(h, y0 + int(0.6 * (y1 - y0 + 1))))
          for x in range(w) if mask[y * w + x]]
    left, right = min(xs), max(xs) + 1
    side = (right - left) * 1.03
    cx, top = (left + right) / 2, y0 - side * 0.02
    return (cx - side / 2, top, cx + side / 2, top + side * 1.08)


def crop_all():
    im = Image.open(SHEET).convert("RGB")
    for name, box, target_h, erase, head in BOXES:
        b = trim(im, box)
        crop = im.crop(b)
        a = cutout(crop)
        if erase:
            d = ImageDraw.Draw(a)
            for x0, y0, x1, y1 in erase:
                d.rectangle([x0 - b[0], y0 - b[1], x1 - b[0], y1 - b[1]], fill=0)
        a = a.filter(ImageFilter.GaussianBlur(0.5))
        out = crop.convert("RGBA"); out.putalpha(a)
        out = out.crop(out.getbbox() or (0, 0, out.width, out.height))
        found = body_mask(out)
        if found:
            only_body(out, found)
            box = head_box(out, found) if head else (out.getbbox())
            out = out.crop(tuple(int(round(v)) for v in box))
        s = target_h / out.height
        out = out.resize((max(1, round(out.width * s)), target_h), Image.LANCZOS)
        p = os.path.join(HERE, "akari-%s.webp" % name)
        out.save(p, "WEBP", quality=84, method=6, exact=True)
        print("%-9s %s %5.1fKB" % (name, out.size, os.path.getsize(p) / 1024))


def embed():
    art = {}
    for n in NAMES:
        with open(os.path.join(HERE, "akari-%s.webp" % n), "rb") as f:
            art[n] = "data:image/webp;base64," + base64.b64encode(f.read()).decode()
    block = "var ART = {\n" + ",\n".join('  %s: "%s"' % (k, art[k]) for k in NAMES) + "\n};\n"
    with open(HTML, encoding="utf-8") as f:
        html = f.read()
    new, n = re.subn(r"var ART = \{.*?\n\};\n", block, html, count=1, flags=re.S)
    if not n:
        sys.exit("index.html に ART ブロックが見つかりません")
    with open(HTML, "w", encoding="utf-8") as f:
        f.write(new)
    print("埋め込み完了: %.0fKB" % (os.path.getsize(HTML) / 1024))


if __name__ == "__main__":
    crop_all()
    if "--crop" not in sys.argv:
        embed()
