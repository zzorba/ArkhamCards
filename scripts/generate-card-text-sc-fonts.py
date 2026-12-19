"""Build the iOS card text faces with fontTools 4.69.1 and Python 3.12.

Pass NotoSerifSC[wght].ttf from Google Fonts commit
8b0a1d0f5983c89bc2b93f1b5fb55f9e252744b5 as the first argument.
The source and its OFL license are in ofl/notoserifsc at that revision.
"""

import math
from itertools import product
from pathlib import Path
import sys
import unicodedata

from fontTools import subset
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont


def card_text_codepoints(cmap):
    # Some zh-cn cards contain Traditional Chinese. Keep both repertoires and
    # the additional Han characters present in the translated card data.
    han = set("啰嫲衆髙")
    pairs = product(range(0x81, 0xFF), range(0x40, 0xFF))
    for pair in pairs:
        for encoding in ("gb2312", "big5"):
            han.update(bytes(pair).decode(encoding, errors="ignore"))
    return [
        cp for cp in cmap
        if chr(cp) in han or not unicodedata.name(chr(cp), "").startswith("CJK UNIFIED IDEOGRAPH")
    ]


def build_face(source, output_dir, weight, style):
    font = instantiateVariableFont(TTFont(source, recalcTimestamp=False), {"wght": weight})
    options = subset.Options()
    options.hinting = False
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    keep_unicode = subset.Subsetter(options=options)
    keep_unicode.populate(unicodes=card_text_codepoints(font.getBestCmap()))
    keep_unicode.subset(font)

    angle = 12
    shear = math.tan(math.radians(angle))
    transform = (1, 0, shear, 1, 0, 0)
    glyph_set = font.getGlyphSet()
    new_outlines = {}
    for glyph_name in font.getGlyphOrder():
        # Rebuild composites from their source outlines before replacing glyf.
        outline = DecomposingRecordingPen(glyph_set)
        glyph_set[glyph_name].draw(outline)
        pen = TTGlyphPen(glyph_set)
        outline.replay(TransformPen(pen, transform))
        new_outlines[glyph_name] = pen.glyph()
    font["glyf"].glyphs.update(new_outlines)
    # Keep advance widths and update the left side bearings to the new outlines.
    for glyph_name, glyph in new_outlines.items():
        if glyph.numberOfContours:
            glyph.recalcBounds(font["glyf"])
            width, _ = font["hmtx"][glyph_name]
            font["hmtx"][glyph_name] = (width, glyph.xMin)

    font["post"].italicAngle = -angle
    font["hhea"].caretSlopeRise = 1000
    font["hhea"].caretSlopeRun = round(shear * 1000)
    bold = weight >= 700
    font["head"].macStyle = 0b10 | int(bold)
    os2 = font["OS/2"]
    os2.usWeightClass = weight
    os2.fsSelection &= ~0b1100001
    os2.fsSelection |= 0b1 | (int(bold) << 5)

    family = "Arkham Text SC"
    postscript_name = f"ArkhamTextSC-{style.replace(' ', '')}"
    names = font["name"]
    for name_id, value in {
        1: family, 2: style, 3: f"{postscript_name};1.0", 4: f"{family} {style}",
        6: postscript_name, 16: family, 17: style,
    }.items():
        names.removeNames(nameID=name_id)
        names.setName(value, name_id, 3, 1, 0x409)
    for name_id in (18, 20, 21, 22, 25):
        names.removeNames(nameID=name_id)
    license_text = (output_dir / "OFL.txt").read_text(encoding="utf-8")
    names.setName(license_text, 13, 3, 1, 0x409)
    font.save(output_dir / f"{postscript_name}.ttf")


if __name__ == "__main__":
    source = Path(sys.argv[1])
    output_dir = Path(__file__).resolve().parents[1] / "assets" / "card-text-sc"
    build_face(source, output_dir, 400, "Italic")
    build_face(source, output_dir, 700, "Bold Italic")
