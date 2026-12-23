# Art v2 (real vintage artwork)

- `pond/` — the living pond kit, all WebP:
  - `stage-a`, `stage-b`: the two painted stage sets (2400x1000; banks are baked in, slots live in `POND` in `pure.js`)
  - `stage-<a|b>-boil-a|b|c`: the three boil frames cycled over each stage's water
  - `<pose>-far|mid|near`: duck sprites, separation (ink contour plus value lift) baked per depth tier
  - `<pose>-refl|rip-back|rip-front` (plus `-b`/`-c` ripple frames): each floating pose's reflection and contact ripples
  - `reeds-a`, `reeds-c`, `tuft`, `mist-far`, `mist-near`: scenery that moves with the wind and haze
  - `wavelet.webp`: the small water-surface wavelet tile
  - `leaf-1` to `leaf-5`: the leaves that drift over the far water
- `plate-<role>.jpg` — book plates for story pages; sources and licences in `SOURCES.md`
- `leather.jpg`, `kraft.jpg`, `paper.jpg`, `tab-manila.jpg` — book chrome textures
- `pocket-card*.png`, `pocket-leather-front.png`, `pocket-leather-back.png`, `fountain-pen.png`, `pen-edge-green.png` — closed-folio pocket and pen
- `tooling-9slice.png`, `tooling-rule-9slice.png` — gold tooling borders
- `bug-jar.png`, `bug-jar-ink.png` — the bug jar on the pond and the back cover
- `book-button.webp` — the book button on the pond
- `stamp-breaks.svg` — used directly (BREAKS stamp)
- `duck-*.svg`, `goose-breaking.svg` — fallbacks when a plate JPG is missing
