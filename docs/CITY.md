# The city: real New York, renamed

The map follows a real place so that streets feel true. Start: Lower East Side / Alphabet City, Manhattan, around
40.7237 N, 73.9800 W. Real plots, heights, street widths and trees; invented name, shops, signs and people. Shops use satirical near-miss names
(see ALIVE.md, "Brand names"). No real business names, logos, artworks or recognisable private interiors.

Sources, checked by the lead 2026-12-22 (public city data; record terms and attribution in `docs/ASSETS.md`):
- Building outlines, roof height (feet), construction year: data.cityofnewyork.us dataset `5zhs-2jue` (`within_circle` works)
- Street trees with species, trunk diameter, position: dataset `uvpi-gqnh`
- OpenStreetMap only for checking. Its share-alike database licence means we do not ship data derived from it.

How it is used: an offline importer turns outlines, height and year into plots; the facade kit dresses them (year and height
choose the style); people and art direction finish them. Map data gives truth of layout, never the final look.
The approval block is one real corner from this data. After approval, growing the map means importing the next blocks.
2226 is built on the same plots.
