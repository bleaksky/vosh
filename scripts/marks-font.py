"""Build public/fonts/VoshMarks.ttf, the face that draws the ticks and
dashes of a prompt bar in the page.

The prompt engine writes each tick or dash cell as a character of the
second private use plane (crates/prompt/src/marks.rs), which no other font
holds. The Mac renderer draws those cells itself in
src-tauri/src/native/gpu/marks.rs. This face draws the same shapes from the
same shares of the font size, on a cell 600 units wide like the bundled
JetBrains Mono, so xterm, the pinned prompt and the prompt card draw them
too. Run it with fontTools installed after a change to either file:

    python3 scripts/marks-font.py
"""

from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

EM = 1000
ADVANCE = 600
ASCENT, DESCENT = 1020, 300
FIRST = 0x100000

# Shares of the font size, as in src-tauri/src/native/gpu/marks.rs.
TICK_FOOT, TICK_W = 0.12, 0.12
HEIGHTS = [0.45, 0.65, 0.85]  # short, quarter, last
# Each tick is one of 15 states: its height times 5, plus its level, 0 for
# unlit and 1 to 4 for lit. A cell is the left state times 15 plus the
# right, as in crates/prompt/src/marks.rs.
STATES = 15
# A font draws no part strength, so an unlit tick beside a lit one, which
# the Mac renderer draws at a fifth, draws a third as wide here.
FAINT_W = 1 / 3
DASH_GAP, DASH_THICK, DASH_THIN, DASH_MID = 0.14, 0.2, 0.07, 0.3


def rect(pen, x0, x1, y0, y1):
    """A filled rectangle, clockwise as TrueType wants an outer contour."""
    x0, x1, y0, y1 = (round(v) for v in (x0, x1, y0, y1))
    if x1 <= x0 or y1 <= y0:
        return
    pen.moveTo((x0, y0))
    pen.lineTo((x0, y1))
    pen.lineTo((x1, y1))
    pen.lineTo((x1, y0))
    pen.closePath()


def tick_glyph(left, right):
    """The two ticks of a cell, each a state of STATES."""
    pen = TTGlyphPen(None)
    foot = -TICK_FOOT * EM
    lit = lambda state: state % 5 > 0
    for center, state, other in ((0.25 * ADVANCE, left, right), (0.75 * ADVANCE, right, left)):
        w = TICK_W * EM * (FAINT_W if not lit(state) and lit(other) else 1)
        height = HEIGHTS[state // 5]
        rect(pen, center - w / 2, center + w / 2, foot, foot + height * EM)
    return pen.glyph()


def dash_glyph(quarters):
    pen = TTGlyphPen(None)
    end = ADVANCE - DASH_GAP * EM
    mid = DASH_MID * EM
    thick, thin = DASH_THICK * EM, DASH_THIN * EM
    if quarters in (0, 4):
        rect(pen, 0, end, mid - thick / 2, mid + thick / 2)
    else:
        lit = end * quarters / 4
        rect(pen, 0, lit, mid - thick / 2, mid + thick / 2)
        rect(pen, lit, end, mid - thin / 2, mid + thin / 2)
    return pen.glyph()


def main():
    names = [".notdef"]
    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    cmap = {}
    # The tick cells, a pair of tick states each. The levels of lit ticks
    # draw the same shape, since a font has one strength.
    for n in range(STATES * STATES):
        name = f"tick{n:03d}"
        glyphs[name] = tick_glyph(n // STATES, n % STATES)
        names.append(name)
        cmap[FIRST + n] = name
    for q in range(5):
        name = f"dash{q}"
        glyphs[name] = dash_glyph(q)
        names.append(name)
        cmap[FIRST + STATES * STATES + q] = name

    fb = FontBuilder(EM, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({name: (ADVANCE, 0) for name in names})
    fb.setupHorizontalHeader(ascent=ASCENT, descent=-DESCENT)
    fb.setupNameTable(
        {
            "familyName": "Vosh Marks",
            "styleName": "Regular",
            "copyright": "Copyright James Wright. GPL v3, as Vosh.",
        }
    )
    fb.setupOS2(
        sTypoAscender=ASCENT,
        sTypoDescender=-DESCENT,
        usWinAscent=ASCENT,
        usWinDescent=DESCENT,
        xAvgCharWidth=ADVANCE,
    )
    fb.setupPost(isFixedPitch=1)
    out = Path(__file__).resolve().parent.parent / "public" / "fonts" / "VoshMarks.ttf"
    fb.save(str(out))
    print(f"wrote {out} with {len(cmap)} marks")


if __name__ == "__main__":
    main()
