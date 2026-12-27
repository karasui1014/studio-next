#!/usr/bin/env python3
"""キャラクターシートから家計アプリの絵を切り抜き、index.html の ART に埋め込む。

  python3 kakei/assets/build-art.py            # 切り抜いて index.html に埋め込む
  python3 kakei/assets/build-art.py --crop     # 埋め込まずに kakei/assets/art/ へ書き出す（見て確かめる用）

元絵は shukatsu/assets/character-sheet.webp（2000x1116）。
numpy・scipy・Pillow が要る（pip install numpy scipy Pillow）。

以前は引き継ぎ書（shukatsu）で切り抜いた絵をそのまま借りていた。
ところがその絵は、切り抜く範囲が少しずれていて、帽子のてっぺんや左側の髪が欠けていた。
こちらで範囲を測り直し、切り抜き方も作り直して、使う絵の種類も増やしている。

切り抜き方（matte）
  1. 4倍に引きのばしてから作業する。最後に縮めると、ふちがなめらかになる
  2. 外側から、紙の色に近いところだけを塗り広げる。黒い輪郭線で止まるので、
     服やセーターのような淡い色のところまでは入りこまない
  3. 髪の輪の内側など、外とつながっていない紙は、場所を指定して抜く（holes）
  4. ふちの1画素ほどは「絵の色と紙の色がどれだけ混ざっているか」を計算して半透明にし、
     色からは紙のぶんを取りのぞく。白いふちが残らない
"""
import base64, io, os, re, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi

HERE = os.path.dirname(os.path.abspath(__file__))
KAKEI = os.path.dirname(HERE)
SHEET = os.path.join(os.path.dirname(KAKEI), "shukatsu", "assets", "character-sheet.webp")
HTML = os.path.join(KAKEI, "index.html")
OUT = os.path.join(HERE, "art")
UP = 4                       # 作業するときの引きのばし

# --- 胸から上（6表情）-------------------------------------------------------
# 範囲と、頭のまんなかの x。どれも元絵の上の位置。
# 丸い窓から帽子が少しはみ出す形に仕上げる（badge）。
BUSTS = {
    "normal":   dict(box=(1338, 66, 1556, 323), cx=1445, holes=[(1530, 188), (1359, 228)]),
    "think":    dict(box=(1556, 62, 1778, 323), cx=1658, holes=[(1738, 174), (1578, 231)]),
    "surprise": dict(box=(1772, 66, 1988, 323), cx=1877, holes=[(1950, 226), (1795, 228), (1788, 217)]),
    "point":    dict(box=(1332, 326, 1544, 572), cx=1436, holes=[(1513, 434), (1515, 488), (1354, 484)]),
    "smile":    dict(box=(1558, 326, 1786, 572), cx=1665, holes=[(1738, 488), (1744, 449), (1580, 478), (1576, 468)]),
    "wink":     dict(box=(1780, 336, 1988, 572), cx=1884, holes=[(1803, 489)]),
}
CIRCLE = 212                 # 丸い窓の直径（元絵の画素で）
HEADROOM = 40                # 窓の上に、帽子がはみ出してよい高さ
SIDE = 4                     # 窓の左右の余白
BUST_W = 300                 # 書き出す幅

# --- 立ち姿（正面・横・うしろ）------------------------------------------------
# holes は、髪の輪・両足のあいだ・肩ひもと上着のあいだ・眼鏡ごしに見える紙。
# 目の中の光も紙と同じ色なので、そこは抜かないこと（場所は holes に書いたものだけ抜く）。
STANDS = {
    "front": dict(box=(462, 92, 776, 680), floor=632,
                  holes=[(606, 641), (737, 284), (499, 318)]),
    "side":  dict(box=(780, 100, 1036, 680), floor=632,
                  holes=[(996, 319), (949, 438), (815, 261), (826, 290), (827, 270), (1006, 303)]),
    "back":  dict(box=(1042, 100, 1310, 680), floor=632,
                  holes=[(1155, 627), (1276, 317), (1074, 263), (1211, 352), (1137, 348)]),
}
STAND_H = 400                # 書き出す高さ

# --- 小物 ------------------------------------------------------------------
# 小物は影が落ちていたり、輪郭線がところどころ切れていたりするので、
# 形を poly（元絵の上の座標）でなぞって助ける。なぞった線の外は捨て、内側は必ず残す。
PROPS = {
    "note": dict(box=(1674, 636, 1814, 768), t=30, holes=[], poly=[
        (1687.5, 656), (1746, 644), (1754, 643.5), (1757.5, 646), (1790.5, 731), (1790.5, 736),
        (1788.5, 744.5), (1714, 761.5), (1710, 759), (1702, 750), (1699, 736), (1695, 719),
        (1692, 702), (1688.5, 686), (1685.5, 674), (1684.5, 662)]),
    "pen": dict(box=(1764, 638, 1810, 732), t=30, holes=[], poly=[
        (1772, 645), (1775, 645.5), (1779.5, 652), (1786, 667), (1788, 672), (1795, 691), (1801.5, 713),
        (1802.5, 720), (1801, 724.5), (1797.5, 724), (1793, 716), (1786, 696), (1778.5, 672),
        (1772, 656), (1771, 651)]),
    "mug":  dict(box=(1838, 638, 1964, 768), t=20, holes=[(1932, 686)], poly=[
        (1856, 670), (1858, 663), (1863, 657.5), (1871.5, 653), (1881.5, 650.5), (1893, 649.8),
        (1904.5, 651.3), (1914.7, 655), (1922, 660.5), (1926, 666.3), (1927, 671.5), (1929, 672.5),
        (1934.7, 671), (1940.5, 672), (1945, 677), (1947.2, 684.7), (1946, 692), (1942, 699.7),
        (1936.5, 706), (1929.7, 712), (1923.5, 717.7), (1922, 724.7), (1920, 731.3), (1915.5, 736.7),
        (1909.7, 740.5), (1901.3, 744), (1892, 745.5), (1883, 744.8), (1874, 742), (1866.3, 736.5),
        (1862, 729.7), (1860, 719.7), (1858.7, 706.3), (1857.7, 691.3), (1856.3, 678)]),
    "bag":  dict(box=(1507, 635, 1652, 768), t=30, holes=[], poly=[
        (1547, 634), (1560.3, 634), (1554.5, 647.5), (1550.7, 658), (1577, 665.8), (1600.3, 673),
        (1617.8, 678.7), (1621, 674), (1605, 634), (1615, 634), (1623.7, 653), (1629.5, 672),
        (1632, 679.7), (1634, 682.5), (1633.7, 701.7), (1632.8, 718), (1633, 738), (1629.5, 750),
        (1622, 758), (1613.7, 762), (1597, 762.5), (1580, 763), (1563.7, 758.3), (1540, 748.3),
        (1525, 740), (1520.7, 733), (1520, 723), (1526, 701.7), (1525.7, 695), (1533.7, 666.7),
        (1534.5, 662.5), (1540, 649)]),
}
GLASSES = dict(box=(1340, 650, 1482, 750))
CAT = dict(box=(262, 716, 426, 942))
PROP_H = 150


def paper_of(a):
    """紙の色。まわりの帯のうち、明るい画素のまんなかの値"""
    h, w, _ = a.shape
    k = max(4, UP * 2)
    ring = np.concatenate([a[:k].reshape(-1, 3), a[-k:].reshape(-1, 3),
                           a[:, :k].reshape(-1, 3), a[:, -k:].reshape(-1, 3)])
    light = ring[ring.sum(1) > 600]
    return np.median(light if len(light) else ring, axis=0)


def outline(poly, box, shape):
    """poly を塗った面を、少し広げたもの（外を捨てる用）と、細めたもの（必ず残す用）で返す"""
    im = Image.new("L", (shape[1], shape[0]), 0)
    ImageDraw.Draw(im).polygon([((x - box[0]) * UP, (y - box[1]) * UP) for x, y in poly], fill=255)
    m = np.asarray(im) > 0
    d_out, d_in = ndi.distance_transform_edt(~m), ndi.distance_transform_edt(m)
    return d_out <= 1.0 * UP, d_in >= 2.2 * UP


def matte(sheet, box, holes=(), t=17, floor=None, floor_t=125, poly=None):
    """範囲を切り抜いて、4倍の大きさの RGBA（色は紙のぶんを抜いたもの）を返す。

    floor … この高さより下では、紙とみなす幅を広げる（床に落ちた影を消すため）
    poly  … 形をなぞった線。輪郭線が切れているものや、影のあるものを助ける
    """
    crop = sheet.crop(box)
    im = crop.resize((crop.width * UP, crop.height * UP), Image.LANCZOS)
    a = np.asarray(im, dtype=np.float64)
    paper = paper_of(a)
    soft = np.stack([ndi.gaussian_filter(a[..., i], UP * 0.45) for i in range(3)], -1)
    d = np.sqrt(((soft - paper) ** 2).sum(-1))

    limit = np.full(d.shape, float(t))
    if floor is not None:
        limit[int((floor - box[1]) * UP):] = floor_t
    papery = d < limit

    lab, _ = ndi.label(papery)
    edge = np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))
    outside = np.isin(lab, edge[edge > 0])
    if poly:
        clip, keep = outline(poly, box, d.shape)
        outside = (outside & ~keep) | ~clip
    for hx, hy in holes:
        # 書いた場所のすぐまわりで、いちばん紙に近いところを種にする
        x, y, k = int((hx - box[0]) * UP), int((hy - box[1]) * UP), 3 * UP
        win = d[max(0, y - k):y + k + 1, max(0, x - k):x + k + 1]
        j, i = np.unravel_index(int(np.argmin(win)), win.shape)
        n = lab[max(0, y - k) + j, max(0, x - k) + i]
        if n:
            outside |= lab == n
        else:
            print("  ! 抜く場所が紙ではない:", (hx, hy))

    # いちばん大きいかたまり＝本体。？！♪ や紙の汚れは離れているので落ちる
    body, n = ndi.label(~outside)
    sizes = ndi.sum(np.ones_like(d), body, range(1, n + 1))
    inside = body == (int(np.argmax(sizes)) + 1)

    core = ndi.binary_erosion(inside, iterations=UP - 1)
    dist, idx = ndi.distance_transform_edt(~core, return_indices=True)
    near = a[idx[0], idx[1]]                       # いちばん近い「確かに絵」の色
    v = near - paper
    alpha = ((a - paper) * v).sum(-1) / np.maximum((v * v).sum(-1), 1.0)
    alpha = np.clip(alpha, 0, 1)
    alpha[core] = 1.0
    alpha[~ndi.binary_dilation(inside, iterations=1)] = 0.0
    colour = np.where(core[..., None], a, near)
    return np.dstack([colour, alpha * 255.0])


def lines_only(sheet, box, lo=46, hi=120):
    """線だけの絵（眼鏡）用。紙との色の差を、そのまま濃さにする。うすい影の線は落ちる"""
    crop = sheet.crop(box)
    a = np.asarray(crop.resize((crop.width * UP, crop.height * UP), Image.LANCZOS), dtype=np.float64)
    d = np.sqrt(((a - paper_of(a)) ** 2).sum(-1))
    al = np.clip((d - lo) / (hi - lo), 0, 1)
    return np.dstack([a, al * 255.0])


def shrink(rgba, size):
    """半透明を保ったまま縮める（色に透明ぶんをかけてから縮め、あとで割り戻す）"""
    al = rgba[..., 3:4] / 255.0
    pre = np.dstack([rgba[..., :3] * al, rgba[..., 3]])
    planes = [np.asarray(Image.fromarray(pre[..., i].astype(np.float32), "F").resize(size, Image.LANCZOS))
              for i in range(4)]
    al2 = np.clip(planes[3], 0, 255)
    safe = np.maximum(al2 / 255.0, 1e-3)
    rgb = [np.clip(planes[i] / safe, 0, 255) for i in range(3)]
    out = Image.fromarray(np.dstack(rgb + [al2]).round().astype(np.uint8), "RGBA")
    # 線を少しだけ締める（透明の具合は変えない）
    sharp = out.convert("RGB").filter(ImageFilter.UnsharpMask(radius=1.1, percent=55, threshold=2))
    sharp.putalpha(out.getchannel("A"))
    return sharp


def badge(m, box, cx):
    """丸い窓から帽子がはみ出す形にする。窓の下半分は、丸みに沿って切り落とす。
    丸そのものは描かない（色はテーマで変わるので、画面側で敷く）。"""
    w, h = (CIRCLE + SIDE * 2) * UP, (CIRCLE + HEADROOM) * UP
    can = np.zeros((h, w, 4))
    can[..., :3] = 128
    ys = np.where(m[..., 3].max(1) > 200)[0]
    bottom = ys.max() + 1                          # 胸の下の切れ目
    ox = int(round(w / 2 - (cx - box[0]) * UP))    # 頭のまんなかを窓のまんなかへ
    oy = h - bottom
    y0, x0 = max(0, oy), max(0, ox)
    y1, x1 = min(h, oy + m.shape[0]), min(w, ox + m.shape[1])
    can[y0:y1, x0:x1] = m[y0 - oy:y1 - oy, x0 - ox:x1 - ox]
    r = CIRCLE * UP / 2 - 1.2 * UP
    ccx, ccy = w / 2, h - CIRCLE * UP / 2
    yy, xx = np.mgrid[0:h, 0:w]
    rad = np.sqrt((xx + .5 - ccx) ** 2 + (yy + .5 - ccy) ** 2)
    cut = np.clip((r - rad) / UP + .5, 0, 1)
    can[..., 3] *= np.where(yy + .5 > ccy, cut, 1.0)
    return can


def tight(m, pad=1):
    """透明なところを詰める"""
    ys, xs = np.where(m[..., 3] > 6)
    p = pad * UP
    return m[max(0, ys.min() - p):ys.max() + p + 1, max(0, xs.min() - p):xs.max() + p + 1]


def fit_h(m, height):
    return shrink(m, (max(1, round(m.shape[1] * height / m.shape[0])), height))


def build():
    sheet = Image.open(SHEET).convert("RGB")
    out = {}
    for name, b in BUSTS.items():
        c = badge(matte(sheet, b["box"], b["holes"]), b["box"], b["cx"])
        out[name] = (shrink(c, (BUST_W, round(c.shape[0] * BUST_W / c.shape[1]))), 84)
    for name, b in STANDS.items():
        out[name] = (fit_h(tight(matte(sheet, b["box"], b["holes"], floor=b["floor"])), STAND_H), 82)
    for name, b in PROPS.items():
        out[name] = (fit_h(tight(matte(sheet, b["box"], b["holes"], t=b["t"], poly=b["poly"])), PROP_H), 80)
    out["glasses"] = (fit_h(tight(lines_only(sheet, GLASSES["box"])), 100), 80)
    # 夕暮れの一枚絵。写真のように四角いまま使う
    scene = sheet.crop((1075, 867, 1309, 1084))
    scene = scene.resize((468, 434), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.4, 40, 2))
    out["scene"] = (scene, 74)
    # 相棒の猫。右上に重なる手書きの文字は、本体から離れているので自然に落ちる
    out["cat"] = (fit_h(tight(matte(sheet, CAT["box"])), 150), 82)
    return out


def main():
    crop_only = "--crop" in sys.argv
    if crop_only:
        os.makedirs(OUT, exist_ok=True)
    lines, total = [], 0
    for name, (im, q) in build().items():
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=q, method=6, alpha_quality=92)
        data = buf.getvalue(); total += len(data)
        if crop_only:
            with open(os.path.join(OUT, name + ".webp"), "wb") as f:
                f.write(data)
        print("%-9s %4dx%-4d %6.1f KB" % (name, im.width, im.height, len(data) / 1024))
        lines.append('  %s: "data:image/webp;base64,%s"' % (name, base64.b64encode(data).decode()))
    print("合計 %.0f KB（%d点）" % (total / 1024, len(lines)))
    if crop_only:
        return
    with open(HTML, encoding="utf-8") as f:
        html = f.read()
    art = "var ART = {\n" + ",\n".join(lines) + "\n}; /*ART*/"
    new, n = re.subn(r"^var ART = \{.*?\}; /\*ART\*/$", lambda _: art, html, flags=re.S | re.M)
    if n != 1:
        sys.exit("index.html の差し込み先（var ART … /*ART*/）が見つからない")
    with open(HTML, "w", encoding="utf-8") as f:
        f.write(new)
    print("index.html の ART を差し替えた")


if __name__ == "__main__":
    main()
