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
    # the bottom ornament hangs below the frame (to ~y 1415) between the "20th" and "2026"
    region = poly_mask(img.shape, [(160, 585), (920, 585), (920, 1380), (640, 1380), (640, 1430),
                                   (440, 1430), (440, 1380), (160, 1380)]).astype(np.float32) / 255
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
    write_card()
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


def card_composite(with_text=False):
    import json
    data = json.loads((ROOT / "js" / "art-data.js").read_text().split("=", 1)[1].rstrip().rstrip(";"))
    base = Image.open(CLEAN / "02-bg.jpg").convert("RGBA")
    for part in data["s2"]["parts"]:
        im = Image.open(CUT / f"{part['src']}.png").convert("RGBA")
        im = im.resize((round(part["w"]), round(part["h"])), Image.LANCZOS)
        base.alpha_composite(im, (round(part["x"]), round(part["y"])))
    for piece in (data["s2"].get("text", []) if with_text else []):
        im = Image.open(TEXT / f"{piece['src']}.png").convert("RGBA")
        base.alpha_composite(im, (piece["x"], piece["y"]))
    return base


# ============================================================================ text pieces
# The invitation's lettering (calligraphic Bismillah, the exact serif caps and script names)
# is cut straight out of the original artwork, one piece per line, so the page shows the
# text exactly as designed while each line can still animate in on its own.
TEXT = ROOT / "assets" / "text"
S2_TEXT = [  # name, box in 02-invitation.jpg pixels, reveal style
    ("bismillah", (340, 266, 742, 374), "glow"),
    ("bless-1", (330, 392, 750, 431), "caps"),
    ("bless-2", (205, 434, 878, 474), "caps"),
    ("bless-3", (385, 477, 700, 519), "caps"),
    ("bless-4", (135, 523, 950, 567), "caps"),
    ("hosts", (185, 606, 892, 686), "script"),
    ("request-1", (85, 700, 978, 743), "caps"),
    ("request-2", (92, 744, 968, 787), "caps"),
    ("request-3", (305, 787, 752, 830), "caps"),
    ("aaliya", (115, 848, 566, 1062), "script"),
    ("amp-1", (560, 988, 628, 1052), "fade"),
    ("anas", (588, 998, 1012, 1158), "script"),
    ("so-1", (594, 1160, 1012, 1203), "caps"),
    ("so-2", (732, 1203, 878, 1242), "caps"),
    ("amaan", (98, 1192, 506, 1338), "script"),
    ("amp-2", (504, 1288, 586, 1362), "fade"),
    ("deeba", (578, 1300, 935, 1432), "script"),
    ("do-1", (412, 1434, 872, 1478), "caps"),
    ("do-2", (548, 1477, 732, 1516), "caps"),
    ("flourish", (418, 1543, 638, 1622), "script"),
    ("credit", (322, 1640, 622, 1680), "fade"),
]


S2_TEXT_EXCLUDE = [
    (330, 260, 352, 280),     # speck left of the Bismillah
    (128, 540, 150, 570),     # speck left of the 4th blessings line
    (972, 990, 1020, 1062),   # frame scroll beside "Anas"
    (888, 1380, 1080, 1445),  # original corner flowers beside "Deeba"
]


def save_img(im, path, **kw):
    """Save, retrying briefly: on Windows a file being served or previewed can be locked."""
    import time
    for i in range(20):
        try:
            im.save(path, **kw)
            return
        except OSError:
            time.sleep(0.25)
    im.save(path, **kw)


def extract_text(sec, orig, plate, specs, excludes=()):
    """Cut each line of lettering out of an original image (difference against its text-free
    plate) and save it as its own transparent piece. Returns piece positions in image pixels."""
    TEXT.mkdir(parents=True, exist_ok=True)
    H, W = orig.shape[:2]
    de = delta_e(orig, plate)
    zone = np.zeros((H, W), np.uint8)
    for _, (x0, y0, x1, y1), _ in specs:
        zone[y0:y1, x0:x1] = 255
    # swashes and descenders (the y of Aaliya, the D of Deeba) reach past their boxes: look a
    # little wider; strokes are still handed to the box that holds their centre
    zone = cv2.dilate(zone, np.ones((81, 81), np.uint8))
    for x0, y0, x1, y1 in excludes:          # frame / flower bits that differ from the plate
        zone[y0:y1, x0:x1] = 0
    full = np.percentile(de[(zone > 0) & (de > 6)], 92)
    alpha = np.clip((de - 3.0) / (full * 0.9 - 3.0), 0, 1) * (zone > 0)
    # every connected stroke goes to the box that holds its centre, so swashes that cross
    # into a neighbouring box stay with their own word
    ink = cv2.dilate((alpha > 0.12).astype(np.uint8), np.ones((3, 3), np.uint8))
    n, lab, stats, cents = cv2.connectedComponentsWithStats(ink, 8)
    owner = np.full(n, -1)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] < 6:
            continue
        cx, cy = cents[i]
        for k, (_, (x0, y0, x1, y1), _) in enumerate(specs):
            if x0 <= cx < x1 and y0 <= cy < y1:
                owner[i] = k
                break
    fg = unpremultiply(orig, alpha, plate)
    out = []
    for k, (name, _, kind) in enumerate(specs):
        ids = np.where(owner == k)[0]
        mask = np.isin(lab, ids)
        mask = cv2.dilate(mask.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
        a = alpha * mask
        ys, xs = np.where(a > 0.02)
        if not len(xs):
            print("  no ink for", sec, name)
            continue
        x0, y0 = max(xs.min() - 2, 0), max(ys.min() - 2, 0)
        x1, y1 = min(xs.max() + 3, W), min(ys.max() + 3, H)
        rgba = np.dstack([np.clip(fg[y0:y1, x0:x1, ::-1], 0, 255).astype(np.uint8),
                          np.clip(a[y0:y1, x0:x1] * 255, 0, 255).astype(np.uint8)])
        src = f"{sec}-{name}"
        if src in EVEN_INK:
            # the faded strokes barely differ from the paper, so measure them against their own
            # local strength (full stroke width) instead of the strength of the whole image
            c0, c1 = EVEN_INK[src]
            X0, X1 = x0 + c0, min(x0 + c1, x1)
            loc = de[y0:y1, X0:X1]
            near = cv2.dilate(mask[y0:y1, X0:X1].astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
            pk = np.zeros(loc.shape[1], np.float32)
            for cx in range(loc.shape[1]):             # each stroke against its own neighbourhood
                w = loc[:, max(cx - 10, 0):cx + 11][near[:, max(cx - 10, 0):cx + 11]]
                pk[cx] = np.percentile(w, 96) if len(w) else 10
            pk = cv2.GaussianBlur(pk[None, :], (0, 0), 4)[0]
            a_loc = np.clip((loc - 1.5) / np.maximum(pk * 0.8 - 1.5, 1.0)[None, :], 0, 1) * near
            a_cur = rgba[:, c0:c0 + (X1 - X0), 3].astype(np.float32) / 255
            rgba[:, c0:c0 + (X1 - X0), 3] = (np.maximum(a_cur, a_loc) * 255).astype(np.uint8)
            rgba = even_ink(rgba, EVEN_INK[src])
        im = Image.fromarray(rgba, "RGBA")
        save_img(im, TEXT / f"{src}.png", optimize=True)
        save_img(im, WEB / f"text-{src}.webp", quality=90, method=6)
        save_img(im, WEB / f"text-{src}.png", optimize=True)
        out.append({"src": src, "kind": kind, "x": int(x0), "y": int(y0), "w": int(x1 - x0), "h": int(y1 - y0)})
    return out


def read_clean(name):
    return cv2.imdecode(np.fromfile(str(CLEAN / name), np.uint8), cv2.IMREAD_COLOR).astype(np.float32)


def s2_text():
    return extract_text("s2", load("02-invitation.jpg"), read_clean("02-bg.jpg"), S2_TEXT, S2_TEXT_EXCLUDE)


# kinds: script = hand-written sweep, caps = fade up, fade, draw = grows from the centre,
#        static = always shown, mono = shown after the scratch card is cleared
S1_TEXT = [
    ("names-1", (215, 375, 780, 475), "script"),
    ("divider", (280, 495, 710, 535), "draw"),
    ("names-2", (185, 540, 790, 640), "script"),
]
S3_TEXT = [
    ("title-1", (170, 38, 908, 174), "script"),
    ("title-2", (588, 172, 862, 258), "script"),
    ("date", (128, 368, 928, 472), "static"),
    ("monogram", (488, 538, 598, 644), "mono"),
    ("days", (38, 1438, 1034, 1538), "script"),
    ("credit", (138, 1586, 424, 1632), "static"),
]
S4_TEXT = [
    ("the", (188, 266, 414, 452), "script"),
    ("chapter", (278, 378, 968, 560), "script"),
    ("credit", (18, 848, 82, 1178), "static"),
    ("d20", (252, 1390, 404, 1504), "script"),
    ("th", (398, 1386, 464, 1450), "fade"),
    ("december", (366, 1444, 750, 1550), "script"),
    ("y2026", (698, 1396, 844, 1484), "fade"),
    ("time", (288, 1538, 778, 1628), "script"),
    ("addr-1", (252, 1638, 834, 1694), "caps"),
    ("addr-2", (192, 1694, 878, 1748), "caps"),
]
S5_TEXT = [
    ("names-1", (215, 688, 875, 808), "script"),
    ("names-2", (185, 808, 915, 930), "script"),
    ("arabic", (355, 950, 760, 1036), "fade"),
    ("quote", (205, 1040, 890, 1125), "script"),
    ("divider", (410, 1152, 680, 1196), "draw"),
    ("await", (180, 1218, 912, 1270), "caps"),
    ("families", (180, 1288, 918, 1420), "script"),
]
# the credit sits on the lilac, away from the sign: cut on its own so its strength is its own
S5_CREDIT = [("credit", (140, 1552, 500, 1622), "static")]

# Lines whose ink is uneven in the artwork (the "b" and "a" of Deeba on the sign are printed
# lighter): recolour the whole line in its main ink colour and strengthen the faded strokes.
# value = (x0, x1) columns of the faded part, in the piece's own pixels
EVEN_INK = {"s5-names-2": (185, 310)}


def fix_faded_a():
    """The last "a" of Deeba on the sign is printed very faintly. Replace it with the identical
    script "a" that ends "Aaliya" on the line above (same font, size and exit stroke), placed
    where the faded one is by matching their shapes."""
    don = np.array(Image.open(TEXT / "s5-names-1.png").convert("RGBA")).astype(np.float32)
    tgt = np.array(Image.open(TEXT / "s5-names-2.png").convert("RGBA")).astype(np.float32)
    D = don[44:96, 246:301, 3] / 255                    # the "a" of Aaliya (with its exit stroke)
    T = tgt[..., 3] / 255
    sy0, sy1, sx0, sx1 = 20, min(108, tgt.shape[0]), 228, 322
    res = cv2.matchTemplate(np.ascontiguousarray(T[sy0:sy1, sx0:sx1]), np.ascontiguousarray(D), cv2.TM_CCORR_NORMED)
    _, _, _, loc = cv2.minMaxLoc(res)
    ox, oy = sx0 + loc[0], sy0 + loc[1]
    h, w = D.shape
    h = min(h, tgt.shape[0] - oy)
    region = T[oy:oy + h, ox:ox + w]
    keep = np.where(region > 0.6, region, 0)          # keep only the solid parts of what was there
    T[oy:oy + h, ox:ox + w] = np.maximum(keep, D[:h])
    tgt[..., 3] = T * 255
    tgt[..., :3] = np.median(don[..., :3][don[..., 3] > 220], axis=0)   # one even ink colour
    im = Image.fromarray(np.clip(tgt, 0, 255).astype(np.uint8), "RGBA")
    save_img(im, TEXT / "s5-names-2.png", optimize=True)
    save_img(im, WEB / "text-s5-names-2.webp", quality=90, method=6)
    save_img(im, WEB / "text-s5-names-2.png", optimize=True)
    print("  replaced faded a at", ox, oy)


def even_ink(rgba, cols):
    arr = rgba.astype(np.float32)
    a = arr[..., 3] / 255
    x0, x1 = cols
    outside = np.ones(a.shape, bool)
    outside[:, x0:x1] = False
    strong = (a > 0.85) & outside
    ink = np.median(arr[..., :3][strong], axis=0)
    ref = np.percentile(a[outside & (a > 0.05)], 97)
    # column-by-column: each faded stroke is lifted to the strength of the rest of the word
    gain = np.ones(a.shape[1], np.float32)
    for x in range(x0, x1):
        win = a[:, max(x - 8, 0):x + 9]
        stroke = win[win > 0.04]
        if len(stroke):
            gain[x] = max(1.0, ref / max(np.percentile(stroke, 95), 0.15))
    gain = cv2.GaussianBlur(gain[None, :], (0, 0), 5)[0]   # feathered so it blends in
    a = np.clip(a * gain[None, :], 0, 1)
    arr[..., :3] = ink
    arr[..., 3] = a * 255
    return np.clip(arr, 0, 255).astype(np.uint8)


def plate05():
    """Image 5 with the lettering on the sign removed (the sign paper is smooth)."""
    img = load("05-closing.jpg")
    tm = ink_mask(img, [(170, 668, 925, 1425)], dl=5, dil=3)
    tm[812:928, 378:516] = 255   # the faded "ba" of Deeba is too light to detect: clear it fully
    out = cv2.inpaint(np.clip(img, 0, 255).astype(np.uint8), tm, 6, cv2.INPAINT_TELEA).astype(np.float32)
    inner = poly_mask(img.shape, [(130, 660), (965, 660), (965, 1445), (130, 1445)])
    out = paper_fill(out, cv2.bitwise_and(tm, inner), feather=3)
    keep = np.zeros(img.shape[:2], bool)       # only the sign's text area differs from the original
    keep[668:1425, 170:925] = True
    out[~keep] = img[~keep]
    out[1548:1626, 130:510] = read_clean("05-bg.jpg")[1548:1626, 130:510]   # credit on the lilac
    return out


def locate(cut_name, orig, rows=None, part=None):
    """Find where a cut-out sits in its original image (alpha-masked template match).
    rows: search band (y0, y1); part: template rows (r0, r1) to use when the band is cut by the
    image edge. Returns [x, y, w, h] of the whole cut-out in image pixels."""
    im = cv2.imdecode(np.fromfile(str(CUT / f"{cut_name}.png"), np.uint8), cv2.IMREAD_UNCHANGED)
    tpl, a = im[..., :3].astype(np.float32), im[..., 3].astype(np.float32) / 255
    r0 = 0
    if part:
        r0, r1 = part
        tpl, a = tpl[r0:r1], a[r0:r1]
    y0, y1 = rows or (0, orig.shape[0])
    region = np.ascontiguousarray(orig[y0:y1].astype(np.float32))
    m = np.ascontiguousarray(np.repeat(a[..., None], 3, axis=2))
    res = cv2.matchTemplate(region, np.ascontiguousarray(tpl), cv2.TM_SQDIFF, mask=m)
    _, _, loc, _ = cv2.minMaxLoc(res)
    return [int(loc[0]), int(loc[1] + y0 - r0), int(im.shape[1]), int(im.shape[0])]


def sections_data():
    o1, o3, o4, o5 = (load(n) for n in ("01-envelope.png", "03-save-the-date.jpg", "04-venue.jpg", "05-closing.jpg"))
    lh = Image.open(CUT / "lace-lavender.png").height
    p5 = plate05()
    s5_text = extract_text("s5", o5, p5, S5_TEXT) + extract_text("s5", o5, p5, S5_CREDIT)
    fix_faded_a()
    return {
        "s1t": {"W": 941, "H": 1672, "text": extract_text("s1", o1, read_clean("01-bg.jpg"), S1_TEXT)},
        "s3": {"W": 1080, "H": 1920, "text": extract_text("s3", o3, read_clean("03-bg.jpg"), S3_TEXT),
               "place": {"lace-top": locate("lace-lavender", o3, (600, 1150)),
                         "lace-bottom": locate("lace-lavender", o3, (1480, 1920), (0, 300))}},
        "s4": {"W": 1080, "H": 1920, "text": extract_text("s4", o4, read_clean("04-bg.jpg"), S4_TEXT),
               "place": {"lace-top": locate("lace-lavender", o4, (0, 420), (lh - 330, lh)),
                         "medallion": locate("medallion", o4, (520, 1480)),
                         "lace-bottom": locate("lace-lavender", o4, (1600, 1920), (0, 260))}},
        "s5": {"W": 1080, "H": 1920, "text": s5_text,
               "place": {"lace-top": locate("lace-white", o5, (60, 560)),
                         "sign": locate("sign", o5, (380, 1540)),
                         "lace-bottom": locate("lace-white", o5, (1480, 1920), (0, 260))}},
    }


def write_card():
    # the card that slides out of the envelope is Section 2's artwork (frame and flowers); once
    # it has landed on the page, the invitation's lettering writes itself in
    im = card_composite().convert("RGB")
    save_img(im, WEB / "card-invitation.webp", quality=80, method=6)
    save_img(im, WEB / "card-invitation.jpg", quality=80, optimize=True, progressive=True)


def write_art_data(info):
    import json
    data = {
        "s1": {"W": 941, "H": 1672, "envelope": [130, 775, 843, 1262], "parts": info},
        "s2": {"W": 1080, "H": 1920, "parts": s2_layout(info), "text": s2_text()},
    }
    data.update(sections_data())
    (ROOT / "js" / "art-data.js").write_text(
        "/* generated by tools/prep_assets.py - cut-out positions in source-image pixels */\n"
        "window.ART_DATA = " + json.dumps(data) + ";\n")


if __name__ == "__main__":
    import json
    import sys

    if "--text" in sys.argv:          # quick re-run: only the text pieces + card
        info = json.loads((ROOT / "tools" / "cutout-offsets.json").read_text())
        write_art_data(info)
        write_card()
        sys.exit(0)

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
    write_art_data(info)
    web_versions()
    print(json.dumps(info, indent=1))
