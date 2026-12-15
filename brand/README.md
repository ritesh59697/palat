# Palat brand kit

Metaphor: palat (Hindi, "flip, turn over") = a coin mid-flip, which is also the game's coin. Mark: a ring split by an elliptical seam, ink half and saffron half (`mark.svg`).

Palette (numbered, used everywhere): 001 paper #F2EADB, 002 cream #FBF6EA, 003 ink #1A1630, 004 saffron #E8531D (only accent; ink text on it, never saffron text on paper below 18px).
Type: Instrument Serif 400 for display, Geist for UI, Geist Mono for anything machine (model ids, ms, diffs, labels).
Art world: halftone engraving (`_design/art-styles.md` "Halftone"), made by `tools/render_coins.py` (original render, no stock or generated imagery) then `dither.py --mode halftone --cell 6`.
Regenerate: `python tools/render_coins.py out.png` then dither.py with `--colors "#F2EADB,#1A1630"`.
