"""Build every PWA / app icon for kcymayroor.in.

Usage:
    python3 tools/make-icons.py                 # placeholder icons (gold KCYM on maroon)
    python3 tools/make-icons.py path/to/logo.png  # real icons from the KCYM logo

Writes into assets/icons/. Needs Pillow (pip install pillow).
The logo should be square-ish, ideally a transparent PNG of 512px or more.
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "icons"
MAROON = (107, 26, 26, 255)   # #6B1A1A — hero colour on the site
GOLD = (245, 197, 24, 255)    # #F5C518
WHITE = (255, 255, 255, 255)
BLACK = (0, 0, 0, 255)

FONT_CANDIDATES = [
    "/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat[wght].ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
]


def font(size):
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            f = ImageFont.truetype(path, size)
            try:
                f.set_variation_by_name("Black")
            except Exception:
                pass
            return f
    return ImageFont.load_default()


def placeholder_mark(size):
    """Gold 'KCYM' wordmark on a transparent square."""
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    f = font(int(size * 0.30))
    box = d.textbbox((0, 0), "KCYM", font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((size - w) / 2 - box[0], (size - h) / 2 - box[1]), "KCYM", font=f, fill=GOLD)
    return img


def fit(logo, size):
    """Scale the logo to fit inside size x size, centred, on transparent."""
    logo = logo.copy()
    logo.thumbnail((size, size), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    canvas.paste(logo, ((size - logo.width) // 2, (size - logo.height) // 2), logo)
    return canvas


def compose(mark_fn, size, bg, scale, radius=0):
    """Background square with the mark scaled to `scale` of the icon."""
    base = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bg_layer = Image.new("RGBA", (size, size), bg)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, size - 1, size - 1), radius=radius, fill=255)
    base.paste(bg_layer, (0, 0), mask)
    inner = int(size * scale)
    mark = mark_fn(inner)
    base.alpha_composite(mark, ((size - inner) // 2, (size - inner) // 2))
    return base


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    if len(sys.argv) > 1:
        logo = Image.open(sys.argv[1]).convert("RGBA")
        bbox = logo.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
        if bbox:
            logo = logo.crop(bbox)  # trim transparent padding so sizing is predictable
        mark_fn = lambda s: fit(logo, s)
        bg = BLACK
        # Transparent logo for the in-app launch splash (black page, logo + "KCYM Ayroor")
        fit(logo, 512).save(OUT / "splash-logo.png")
        scale_any, scale_mask, scale_apple, scale_fav = 0.72, 0.58, 0.74, 0.92
        print("Building icons from", sys.argv[1])
    else:
        mark_fn = placeholder_mark
        bg = MAROON
        scale_any, scale_mask, scale_apple, scale_fav = 0.86, 0.62, 0.80, 0.90
        print("No logo given: building placeholder icons")

    # "any" icons: rounded square, mark fills most of it
    for s in (192, 512):
        compose(mark_fn, s, bg, scale_any, radius=int(s * 0.22)).save(OUT / f"icon-{s}.png")
    # maskable: full-bleed background, mark inside the 80% safe zone
    for s in (192, 512):
        compose(mark_fn, s, bg, scale_mask).save(OUT / f"icon-maskable-{s}.png")
    # iOS home screen (no transparency allowed)
    compose(mark_fn, 180, bg, scale_apple).convert("RGB").save(OUT / "apple-touch-icon.png")
    # favicon-sized
    compose(mark_fn, 32, bg, scale_fav, radius=6).save(OUT / "favicon-32.png")
    print("Wrote", sorted(p.name for p in OUT.iterdir()))


if __name__ == "__main__":
    main()
