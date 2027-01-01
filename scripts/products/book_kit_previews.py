"""Flattened, watermarked previews of the printable kits (public/product-previews/<id>/).

Manual: needs pdftoppm (poppler) and Pillow. Input: the private PDFs in
$DW_PRODUCTS_DIR/product-builds/releases (default ~/.boss-os/dream-wedding/products; absent = [PRODUCTS_DIR_MISSING]).
Usage: python scripts/products/book_kit_previews.py [kit-id ...]   (no ids = every kit)
"""
import json, os, subprocess, sys, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
KITS = {
    "courthouse-wedding-kit": ("DWB-COURTHOUSE-001_v1.0.0.pdf", "The Courthouse Wedding Kit", [(3, "License steps, in order"), (4, "Questions to call the clerk"), (6, "The courthouse day")]),
    "wedding-vows-workbook": ("DWB-VOWS-001_v1.0.0.pdf", "The Wedding Vows Workbook", [(6, "A five-part structure"), (7, "Fill-in template"), (10, "Length and timing guide")]),
    "maid-of-honor-kit": ("DWB-MOH-001_v1.0.0.pdf", "The Maid of Honor Kit", [(3, "Duties timeline"), (8, "Budget split sheet"), (9, "Speech builder")]),
    "day-of-handoff-pack": ("DWB-HANDOFF-001_v1.0.1.pdf", "The Day-of Handoff and Cue Pack", [(3, "Run of show"), (8, "Cue sheet"), (10, "Say each name right")]),
    "contract-red-flag-pack": ("DWB-CONTRACT-001_v1.0.1.pdf", "The Vendor Contract Red-Flag Pack", [(3, "The 20 checks for every contract"), (5, "Catering and bar"), (11, "Real total and payment tracker")]),
    "closeout-kit": ("DWB-CLOSEOUT-001_v1.0.2.pdf", "The Wedding Closeout Kit", [(2, "The first 90 days, in order"), (3, "Thank-you note tracker"), (7, "Name change: the order that usually works")]),
}
PRICES = {k["id"]: k["price"] for k in json.loads((ROOT / "data/products/book_kits.json").read_text())["kits"]}
WANTED = sys.argv[1:] or list(KITS)
REL = Path(os.environ.get('DW_PRODUCTS_DIR') or Path.home() / '.boss-os/dream-wedding/products') / 'product-builds/releases'
if not REL.is_dir():
    sys.exit(f'[PRODUCTS_DIR_MISSING] book_kit_previews: the paid product files are not at {REL}. They are private and never in this repo. Set DW_PRODUCTS_DIR, then run this again. Nothing was written.')
IVORY, MID, BLUE = (250, 247, 242), (27, 31, 59), (39, 71, 217)

def font(size, bold=False):
    for name in (["Helvetica.ttc", "Arial Bold.ttf", "DejaVuSans-Bold.ttf"] if bold else ["Helvetica.ttc", "Arial.ttf", "DejaVuSans.ttf"]):
        for base in ("/System/Library/Fonts/", "/Library/Fonts/", "/usr/share/fonts/truetype/dejavu/"):
            try:
                # In Helvetica.ttc face 0 is regular and face 1 is bold.
                return ImageFont.truetype(base + name, size, index=1 if bold and name.endswith(".ttc") else 0)
            except OSError:
                pass
    return ImageFont.load_default()

ENV = dict(os.environ)
if sys.platform == "darwin":
    ENV["FONTCONFIG_FILE"] = str(Path(__file__).with_name("preview-fonts.conf"))

for pid, (pdf, name, pages) in ((k, KITS[k]) for k in WANTED):
    out = ROOT / "public/product-previews" / pid
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        for i, (n, label) in enumerate(pages, 1):
            subprocess.run(["pdftoppm", "-r", "90", "-f", str(n), "-l", str(n), "-png", str(REL / pdf), f"{tmp}/p"], check=True, env=ENV)
            page = Image.open(next(Path(tmp).glob("p*.png"))).convert("RGB")
            for f in Path(tmp).glob("p*.png"):
                f.unlink()
            canvas = Image.new("RGB", (1600, 1080), IVORY)
            d = ImageDraw.Draw(canvas)
            label_text = f"LOOK INSIDE · ${PRICES.get(pid, 9)} PDF KIT"
            d.rounded_rectangle((80, 60, 108 + int(d.textlength(label_text, font=font(24, True))) + 28, 116), 28, fill=MID)
            d.text((108, 74), label_text, fill=(255, 255, 255), font=font(24, True))
            d.text((80, 150), name, fill=MID, font=font(56, True))
            d.text((80, 225), label, fill=BLUE, font=font(34))
            page = page.crop((0, 0, page.width, int(page.height * 0.62)))
            scale = 1440 / page.width if page.width > 1440 else 1
            page = page.resize((int(page.width * min(scale, 1)), int(page.height * min(scale, 1))))
            ph = min(page.height, 700)
            page = page.crop((0, 0, page.width, ph))
            x = (1600 - page.width) // 2
            canvas.paste(page, (x, 300))
            wm = Image.new("RGBA", (1600, 1080), (0, 0, 0, 0))
            ImageDraw.Draw(wm).text((360, 560), "PREVIEW", fill=(39, 71, 217, 60), font=font(150, True))
            canvas = Image.alpha_composite(canvas.convert("RGBA"), wm.rotate(18, center=(800, 640))).convert("RGB")
            d = ImageDraw.Draw(canvas)
            d.rectangle((0, 1010, 1600, 1080), fill=IVORY)
            d.text((80, 1025), "Flattened preview of the printable PDF. The purchase includes every page at full size.", fill=MID, font=font(24))
            canvas.save(out / f"{pid}-preview-{i}.png", optimize=True)
    print(pid, len(pages), "previews")
