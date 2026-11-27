"""
Asset preparation for the wedding invitation site.

Run from anywhere:   python tools/prep_assets.py

Inputs : assets/originals/0X-*.{png,jpg}
Outputs: assets/clean/0X-bg.jpg        text-free (and decoration-free) backgrounds
         assets/cutouts/*.png          transparent decorative elements
         assets/web/*.webp|jpg|png     compressed copies used by the page

Techniques
  * difference matte   – flowers / lace / medallion / sign sit on near-uniform paper, so
                         alpha = smoothstep(deltaE(pixel, paper)) and colour is un-premultiplied
                         against the paper colour -> soft edges with no halo.
  * cv2.inpaint        – thin text strokes on the ornate frame (image 2) and on the sign (image 5).
  * paper fill         – big areas are filled with a normalised-convolution blur of the
                         surrounding paper plus matched paper-grain noise (no smudges).
  * mirror patch       – the frame under image 2's corner flowers is rebuilt from the
                         mirrored opposite corner of the (roughly symmetric) frame.
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
ORIG = ROOT / "assets" / "originals"
CLEAN = ROOT / "assets" / "clean"
CUT = ROOT / "assets" / "cutouts"
WEB = ROOT / "assets" / "web"
for d in (CLEAN, CUT, WEB):
    d.mkdir(parents=True, exist_ok=True)

RNG = np.random.default_rng(7)


# ----------------------------------------------------------------------------- io
def load(name):
    data = np.fromfile(str(ORIG / name), dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR).astype(np.float32)  # BGR 0..255


def save_jpg(img, path, q=88):
    ok, buf = cv2.imencode(".jpg", np.clip(img, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, q])
    buf.tofile(str(path))


def save_rgba(bgr, alpha, path, crop=True, pad=6):
    """bgr float, alpha float 0..1 -> trimmed RGBA png. Returns (x0, y0) offset of the crop."""
    a8 = np.clip(alpha * 255, 0, 255).astype(np.uint8)
    rgba = np.dstack([np.clip(bgr[..., ::-1], 0, 255).astype(np.uint8), a8])
    x0 = y0 = 0
    if crop:
        ys, xs = np.where(a8 > 3)
        y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, a8.shape[0])
        x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, a8.shape[1])
        rgba = rgba[y0:y1, x0:x1]
    Image.fromarray(rgba, "RGBA").save(path, optimize=True)
    return x0, y0


# ----------------------------------------------------------------------------- colour
def to_lab(img):
    return cv2.cvtColor((img / 255.0).astype(np.float32), cv2.COLOR_BGR2Lab)


def hex_bgr(h):
    h = h.lstrip("#")
    return np.array([int(h[4:6], 16), int(h[2:4], 16), int(h[0:2], 16)], np.float32)


def delta_e(img, ref):
    """ref: BGR colour (3,) or image same shape."""
    if ref.ndim == 1:
        ref = np.broadcast_to(ref, img.shape).astype(np.float32)
    return np.linalg.norm(to_lab(img) - to_lab(np.ascontiguousarray(ref)), axis=2)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def unpremultiply(img, alpha, bg):
    """Recover foreground colour given composite = a*fg + (1-a)*bg."""
    if bg.ndim == 1:
        bg = np.broadcast_to(bg, img.shape)
    a = np.maximum(alpha, 0.04)[..., None]
    fg = (img - (1 - a) * bg) / a
    return np.clip(fg, 0, 255)


def fill_holes(mask):
    """Fill enclosed holes of a binary mask (uint8 0/255)."""
    h, w = mask.shape
    ff = mask.copy()
    m2 = np.zeros((h + 2, w + 2), np.uint8)
    # flood from every border pixel that is background
    for x in range(w):
        for y in (0, h - 1):
            if ff[y, x] == 0:
                cv2.floodFill(ff, m2, (x, y), 128)
    for y in range(h):
        for x in (0, w - 1):
            if ff[y, x] == 0:
                cv2.floodFill(ff, m2, (x, y), 128)
    return np.where(ff == 128, 0, 255).astype(np.uint8)


def largest_components(mask, keep=1, min_area=0):
    n, lab, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    order = sorted(range(1, n), key=lambda i: -stats[i, cv2.CC_STAT_AREA])
    out = np.zeros_like(mask)
    for i in order[:keep]:
        if stats[i, cv2.CC_STAT_AREA] >= min_area:
            out[lab == i] = 255
    return out


# ----------------------------------------------------------------------------- paper
def paper_grain_std(img, keep):
    """Robust (MAD) estimate of the fine paper grain, ignoring ornaments and edges."""
    hp = img - cv2.GaussianBlur(img, (0, 0), 2.0)
    k = keep > 0
    std = np.array([1.4826 * np.median(np.abs(hp[..., c][k])) for c in range(3)], np.float32)
    return np.minimum(std, 1.6)


def grain(shape, std):
    n = RNG.standard_normal(shape[:2]).astype(np.float32)
    n = cv2.GaussianBlur(n, (0, 0), 0.7)
    n /= n.std() + 1e-6
    # mostly luminance grain with a little chroma
    return n[..., None] * std[None, None, :] * 0.9


def paper_fill(img, mask, feather=6):
    """Replace mask (uint8 255 = replace) with smooth surrounding paper + grain."""
    keep = (mask == 0).astype(np.float32)
    H, W = mask.shape
    f = 6  # work at 1/6 resolution: the fill is a smooth gradient anyway
    sw, sh = max(W // f, 1), max(H // f, 1)
    ks = cv2.resize(keep, (sw, sh), interpolation=cv2.INTER_AREA)
    ims = cv2.resize(img * keep[..., None], (sw, sh), interpolation=cv2.INTER_AREA)
    low_s = np.zeros((sh, sw, 3), np.float32)
    done = np.zeros((sh, sw), bool)
    for s in (2, 5, 13, 33, 100):
        num = cv2.GaussianBlur(ims, (0, 0), s)
        den = cv2.GaussianBlur(ks, (0, 0), s)
        ok = (den > 0.08) & ~done
        low_s[ok] = num[ok] / den[ok][..., None]
        done |= ok
    if not done.all():
        low_s[~done] = img[keep > 0].mean(0)
    low = cv2.resize(low_s, (W, H), interpolation=cv2.INTER_CUBIC)
    std = paper_grain_std(img, keep)
    fill = low + grain(img.shape, std)
    m = cv2.GaussianBlur(cv2.dilate(mask, np.ones((3, 3), np.uint8)).astype(np.float32) / 255, (0, 0), feather)
    m = np.maximum(m, mask.astype(np.float32) / 255)[..., None]
    return img * (1 - m) + fill * m


def ink_mask(img, rects, dl=7, dil=3):
    """Text pixels inside rects: darker than the local (median) background or clearly coloured."""
    med = cv2.medianBlur(np.clip(img, 0, 255).astype(np.uint8), 31).astype(np.float32)
    L = to_lab(img)
    Lm = to_lab(med)
    darker = (Lm[..., 0] - L[..., 0]) > dl
    chroma = np.linalg.norm(L[..., 1:] - Lm[..., 1:], axis=2) > 9
    m = np.zeros(img.shape[:2], np.uint8)
    for x0, y0, x1, y1 in rects:
        sub = (darker | chroma)[y0:y1, x0:x1]
        m[y0:y1, x0:x1] = np.where(sub, 255, 0)
    return cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * dil + 1, 2 * dil + 1)))


def difference_matte(img, paper, lo, hi, region=None, close=0, holes=False, soft_holes=None):
    """alpha from colour distance to paper. Optionally restrict to a region, close gaps and fill holes."""
    de = delta_e(img, paper)
    a = smoothstep(lo, hi, de)
    if region is not None:
        a *= region
    if close or holes:
        solid = (a > 0.5).astype(np.uint8) * 255
        if close:
            solid = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (close, close)))
        if holes:
            solid = fill_holes(solid)
            # interior (eroded solid) becomes fully opaque, edges keep the soft matte
            core = cv2.erode(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
            core = cv2.GaussianBlur(core.astype(np.float32) / 255, (0, 0), 2)
            a = np.maximum(a, core)
    return np.clip(a, 0, 1)


def poly_mask(shape, pts, value=255):
    m = np.zeros(shape[:2], np.uint8)
    cv2.fillPoly(m, [np.array(pts, np.int32)], value)
    return m


# ============================================================================ IMAGE 1
def image1():
    img = load("01-envelope.png")
    H, W = img.shape[:2]
    paper = hex_bgr("#faf5f0")

    # envelope quad (measured) + a margin for its soft drop shadow
    env = [(236, 760), (846, 786), (840, 1276), (126, 1250)]
    env_m = poly_mask(img.shape, env)
    env_zone = cv2.dilate(env_m, np.ones((31, 31), np.uint8))

    # local background plate: paper outside, smooth envelope colour inside
    lab = to_lab(img)
    chroma = np.linalg.norm(lab[..., 1:] - to_lab(np.broadcast_to(paper, img.shape).copy())[..., 1:], axis=2)
    colourful = (chroma > 7).astype(np.uint8) * 255
    rose_ml = poly_mask(img.shape, cv2.ellipse2Poly((246, 787), (70, 66), 0, 0, 360, 10))
    flowerish = cv2.dilate(colourful, np.ones((25, 25), np.uint8)) | rose_ml
    plate = np.broadcast_to(paper, img.shape).copy()
    env_only = cv2.erode(env_m, np.ones((5, 5), np.uint8))
    env_pix = ((env_only > 0) & (flowerish == 0)).astype(np.float32)
    num = cv2.GaussianBlur(img * env_pix[..., None], (0, 0), 25)
    den = cv2.GaussianBlur(env_pix, (0, 0), 25)
    env_col = num / np.maximum(den, 1e-3)[..., None]
    sel = env_only > 0
    plate[sel] = env_col[sel]

    def bunch(name, region_poly, rose=None, split=None):
        region = poly_mask(img.shape, region_poly).astype(np.float32) / 255
        region = cv2.GaussianBlur(region, (0, 0), 1.5)
        de = delta_e(img, plate)
        a = smoothstep(2.2, 9.0, de)
        # inside the envelope zone only keep pixels near genuinely colourful flower parts
        near = cv2.dilate(colourful, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)))
        if rose is not None:
            rm = poly_mask(img.shape, cv2.ellipse2Poly(rose[0], rose[1], 0, 0, 360, 8))
            near = near | rm
        near_f = cv2.GaussianBlur(near.astype(np.float32) / 255, (0, 0), 2)
        inzone = env_zone > 0
        a = np.where(inzone, a * near_f, a)
        if rose is not None:
            rcore = poly_mask(img.shape, cv2.ellipse2Poly(rose[0], (rose[1][0] - 8, rose[1][1] - 8), 0, 0, 360, 8))
            a = np.maximum(a, cv2.GaussianBlur(rcore.astype(np.float32) / 255, (0, 0), 3))
        a *= region
        # flowers are opaque: fill enclosed light areas (rose petals, gypsophila centres)
        solid = (a > 0.5).astype(np.uint8) * 255
        solid = cv2.morphologyEx(solid, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
        solid = fill_holes(solid)
        core = cv2.erode(solid, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))
        a = np.maximum(a, cv2.GaussianBlur(core.astype(np.float32) / 255, (0, 0), 1.5) * region)
        # kill isolated specks
        solid = (a > 0.15).astype(np.uint8) * 255
        keep = largest_components(cv2.dilate(solid, np.ones((9, 9), np.uint8)), keep=3, min_area=4000)
        a *= cv2.GaussianBlur((keep > 0).astype(np.float32), (0, 0), 1)
        fg = unpremultiply(img, a, plate)
        out = {}
        if split is None:
            out[name] = save_rgba(fg, a, CUT / f"{name}.png", crop=False)
        else:
            # split into upper bunch + hanging wisteria so the strands can sway on their own
            ys = np.arange(H)[:, None]
            band = 14
            up = np.clip((split(np.arange(W))[None, :] + band - ys) / (2 * band), 0, 1)
            out[name] = save_rgba(fg, a * up, CUT / f"{name}.png", crop=False)
            out[name + "-wisteria"] = save_rgba(fg, a * (1 - up) , CUT / f"{name}-wisteria.png", crop=False)
        return a

    # crops are saved full-frame first, then trimmed with a shared box (keeps alignment)
    a_tl = bunch("s1-flower-tl", [(0, 0), (420, 0), (420, 372), (236, 372), (236, 640), (0, 640)],
                 split=lambda x: np.where(x < 236, 335, 335).astype(np.float32))
    a_ml = bunch("s1-flower-ml", [(20, 615), (380, 615), (380, 940), (250, 940), (250, 1110), (20, 1110)],
                 rose=((246, 787), (70, 66)), split=lambda x: np.full_like(x, 878, dtype=np.float32))
    a_br = bunch("s1-flower-br", [(625, 975), (935, 975), (935, 1500), (625, 1500)],
                 split=lambda x: np.full_like(x, 1305, dtype=np.float32))

    # clean background: everything that is not paper is replaced
    de = delta_e(img, paper)
    mask = ((de > 2.5).astype(np.uint8) * 255) | env_zone
    mask = cv2.dilate(mask, np.ones((9, 9), np.uint8))
    bg = paper_fill(img, mask)
    save_jpg(bg, CLEAN / "01-bg.jpg")
    return {"size": (W, H), "envelope": env}


# ============================================================================ IMAGE 2
def image2():
    img = load("02-invitation.jpg")
    H, W = img.shape[:2]

    text_rects = [
        (350, 275, 728, 368),    # bismillah
        (145, 390, 940, 565),    # blessings
        (190, 612, 880, 680),    # Mrs Mehjabeen
        (92, 700, 965, 832),     # cordially
        (130, 860, 1005, 1150),  # Aaliya & Anas
        (595, 1150, 1005, 1235), # S/O
        (110, 1185, 925, 1425),  # Amaan & Deeba
        (420, 1430, 865, 1505),  # D/O
        (425, 1548, 630, 1615),  # heart flourish
        (330, 1640, 615, 1675),  # credit
    ]
    tm = ink_mask(img, text_rects, dl=6, dil=3)
    clean = cv2.inpaint(np.clip(img, 0, 255).astype(np.uint8), tm, 7, cv2.INPAINT_TELEA).astype(np.float32)
    # inner panel is smooth paper: soften the inpainted strokes with the paper fill so nothing smudges
    inner = np.zeros(tm.shape, np.uint8)
    for x0, y0, x1, y1 in text_rects:
        inner[y0:y1, x0:x1] = 255
    panel = poly_mask(img.shape, [(175, 380), (905, 380), (960, 600), (985, 1500), (900, 1560), (180, 1560), (100, 1500), (110, 600)])
    smooth_zone = cv2.bitwise_and(tm, panel)
    clean = paper_fill(clean, smooth_zone, feather=3)

    # Corner flowers: the white embossed frame behind them is too close in colour to the white
    # rose / gypsophila for a clean key (GrabCut kept chunks of frame), so the page re-uses the
    # matching, cleanly-matted bunches from image 1, and the frame under these corners is rebuilt
    # from the mirrored opposite corner of the (near-symmetric) frame.
    mirror = clean[:, ::-1].copy()
    under = poly_mask(img.shape, [(0, 0), (500, 0), (500, 330), (330, 360), (240, 700), (0, 700)])
    under |= poly_mask(img.shape, [(770, 1370), (1080, 1370), (1080, 1920), (770, 1920)])
    blend = cv2.GaussianBlur(under.astype(np.float32) / 255, (0, 0), 14)[..., None]
    clean = clean * (1 - blend) + mirror * blend
    save_jpg(clean, CLEAN / "02-bg.jpg")


# ============================================================================ IMAGE 3
def image3():
    img = load("03-save-the-date.jpg")
    paper = hex_bgr("#fbf6f2")
    # top lace band: y 660..1090, full width
    region = np.zeros(img.shape[:2], np.float32)
    region[655:1095] = 1
    a = difference_matte(img, paper, 2.0, 7.0, region=region, close=9, holes=True)
    fg = unpremultiply(img, a, paper)
    save_rgba(fg, a, CUT / "lace-lavender.png")

    de = delta_e(img, paper)
    mask = cv2.dilate((de > 2.2).astype(np.uint8) * 255, np.ones((11, 11), np.uint8))
    save_jpg(paper_fill(img, mask), CLEAN / "03-bg.jpg")


# ============================================================================ IMAGE 4
def image4():
    img = load("04-venue.jpg")
    paper = hex_bgr("#fbf4f1")
    region = poly_mask(img.shape, [(160, 585), (920, 585), (920, 1375), (160, 1375)]).astype(np.float32) / 255
    a = difference_matte(img, paper, 2.0, 7.0, region=region, close=15, holes=True)
    solid = largest_components((a > 0.3).astype(np.uint8) * 255, keep=1)
    a *= cv2.GaussianBlur(cv2.dilate(solid, np.ones((7, 7), np.uint8)).astype(np.float32) / 255, (0, 0), 1)
    fg = unpremultiply(img, a, paper)
    save_rgba(fg, a, CUT / "medallion.png")

    de = delta_e(img, paper)
    mask = cv2.dilate((de > 2.2).astype(np.uint8) * 255, np.ones((11, 11), np.uint8))
    save_jpg(paper_fill(img, mask), CLEAN / "04-bg.jpg")


# ============================================================================ IMAGE 5
def image5():
    img = load("05-closing.jpg")
    lilac = hex_bgr("#eddbe7")

    # white lace band (top)
    region = np.zeros(img.shape[:2], np.float32)
    region[110:470] = 1
    a = difference_matte(img, lilac, 2.0, 7.0, region=region, close=9, holes=True)
    fg = unpremultiply(img, a, lilac)
    save_rgba(fg, a, CUT / "lace-white.png")

    # hanging sign: panel + cords + tassels, text removed
    sign_region = poly_mask(img.shape, [(80, 452), (1000, 452), (1000, 1495), (80, 1495)]).astype(np.float32) / 255
    a = difference_matte(img, lilac, 2.0, 6.5, region=sign_region)
    panel = poly_mask(img.shape, [(98, 582), (996, 582), (996, 1484), (98, 1484)])
    a = np.maximum(a, cv2.GaussianBlur(cv2.erode(panel, np.ones((13, 13), np.uint8)).astype(np.float32) / 255, (0, 0), 2))
    solid = largest_components((a > 0.25).astype(np.uint8) * 255, keep=3, min_area=200)
    a *= cv2.GaussianBlur(cv2.dilate(solid, np.ones((5, 5), np.uint8)).astype(np.float32) / 255, (0, 0), 1)
    fg = unpremultiply(img, a, lilac)
    txt = [(170, 668, 925, 1425)]
    tm = ink_mask(fg, txt, dl=5, dil=3)
    fg = cv2.inpaint(np.clip(fg, 0, 255).astype(np.uint8), tm, 6, cv2.INPAINT_TELEA).astype(np.float32)
    inner = poly_mask(img.shape, [(130, 660), (965, 660), (965, 1445), (130, 1445)])
    fg = paper_fill(fg, cv2.bitwise_and(tm, inner), feather=3)
    save_rgba(fg, a, CUT / "sign.png", pad=2)

    de = delta_e(img, lilac)
    mask = cv2.dilate((de > 2.2).astype(np.uint8) * 255, np.ones((11, 11), np.uint8))
    save_jpg(paper_fill(img, mask), CLEAN / "05-bg.jpg")


# ============================================================================ trim + web
def trim_group(names):
    """Trim a set of full-frame cutouts with one shared box per file and record offsets."""
    info = {}
    for n in names:
        p = CUT / f"{n}.png"
        im = Image.open(p)
        bbox = im.getchannel("A").point(lambda v: 255 if v > 3 else 0).getbbox()
        W, H = im.size
        x0, y0, x1, y1 = bbox
        x0, y0, x1, y1 = max(x0 - 4, 0), max(y0 - 4, 0), min(x1 + 4, W), min(y1 + 4, H)
        im.crop((x0, y0, x1, y1)).save(p, optimize=True)
        info[n] = {"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0, "W": W, "H": H}
    return info


def web_versions(max_w=1080):
    out = []
    for p in sorted(CLEAN.glob("*.jpg")):
        im = Image.open(p).convert("RGB")
        im.save(WEB / f"{p.stem}.webp", quality=78, method=6)
        im.save(WEB / f"{p.stem}.jpg", quality=78, optimize=True, progressive=True)
        out.append(p.stem)
    for p in sorted(CUT.glob("*.png")):
        im = Image.open(p).convert("RGBA")
        if im.width > max_w:
            im = im.resize((max_w, round(im.height * max_w / im.width)), Image.LANCZOS)
        im.save(WEB / f"{p.stem}.webp", quality=86, method=6)
        im.save(WEB / f"{p.stem}.png", optimize=True)
        out.append(p.stem)
    # the card that slides out of the envelope = section 2's artwork (frame + flowers, no text),
    # so the "grow" transition lands exactly on section 2
    im = card_composite().convert("RGB").resize((540, 960), Image.LANCZOS)
    im.save(WEB / "card-invitation.webp", quality=82, method=6)
    im.save(WEB / "card-invitation.jpg", quality=82, optimize=True, progressive=True)
    # soft blurred desktop backdrop
    bd = Image.open(ORIG / "01-envelope.png").convert("RGB").resize((240, 427), Image.LANCZOS)
    bd.save(WEB / "backdrop.jpg", quality=70)
    return out


# section 2 places image 1's bunches on the 1080x1920 frame artwork
S2_GROUPS = {
    "tl": {"parts": ["s1-flower-tl", "s1-flower-tl-wisteria"], "scale": 1.16, "at": None},
    "br": {"parts": ["s1-flower-br", "s1-flower-br-wisteria"], "scale": 1.02, "at": (772, 1392)},
}


def s2_layout(info):
    out = []
    for g, spec in S2_GROUPS.items():
        gx = min(info[p]["x"] for p in spec["parts"])
        gy = min(info[p]["y"] for p in spec["parts"])
        sc = spec["scale"]
        for p in spec["parts"]:
            i = info[p]
            if spec["at"] is None:
                x, y = i["x"] * sc, i["y"] * sc
            else:
                x, y = spec["at"][0] + (i["x"] - gx) * sc, spec["at"][1] + (i["y"] - gy) * sc
            out.append({"group": g, "src": p, "x": round(x, 1), "y": round(y, 1),
                        "w": round(i["w"] * sc, 1), "h": round(i["h"] * sc, 1)})
    return out


def card_composite():
    import json
    layout = json.loads((ROOT / "js" / "art-data.js").read_text().split("=", 1)[1].rstrip().rstrip(";"))["s2"]["parts"]
    base = Image.open(CLEAN / "02-bg.jpg").convert("RGBA")
    for part in layout:
        im = Image.open(CUT / f"{part['src']}.png").convert("RGBA")
        im = im.resize((round(part["w"]), round(part["h"])), Image.LANCZOS)
        base.alpha_composite(im, (round(part["x"]), round(part["y"])))
    return base


if __name__ == "__main__":
    import json

    image1()
    image2()
    image3()
    image4()
    image5()
    info = trim_group([
        "s1-flower-tl", "s1-flower-tl-wisteria", "s1-flower-ml", "s1-flower-ml-wisteria",
        "s1-flower-br", "s1-flower-br-wisteria",
    ])
    (ROOT / "tools" / "cutout-offsets.json").write_text(json.dumps(info, indent=2))
    data = {
        "s1": {"W": 941, "H": 1672, "envelope": [130, 775, 843, 1262], "parts": info},
        "s2": {"W": 1080, "H": 1920, "parts": s2_layout(info)},
    }
    (ROOT / "js" / "art-data.js").write_text(
        "/* generated by tools/prep_assets.py - cut-out positions in source-image pixels */\n"
        "window.ART_DATA = " + json.dumps(data) + ";\n")
    web_versions()
    print(json.dumps(info, indent=1))
